import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Download, Pencil, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { tr } from "@/lib/i18n";
import { evalNumber } from "@/lib/calc";
import { objectPolyline } from "@/lib/drawObjects";
import { BOX_FIELDS, DEFAULT_BOX, FACE_IDS, FACE_LABELS, THICKNESSES, TOOLS, buildBoxNet, buildCutDxf, buildCutPlt, cutSummary, cutTable, foldMatrices, pieceSolid, validateBox } from "@/lib/acousticCut";

const TOOL_COLOR = { straight: "#dc2626", bevel: "#16a34a", vgroove: "#2563eb" };

function download(content, name, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Многогранник детали из 8 вершин (низ — наружная грань, верх — внутренняя).
function solidGeometry(p, t) {
  const { bottom, top } = pieceSolid(p, t);
  const v = [...bottom, ...top];
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const pos = [];
  for (const [a, b, c, d] of quads) for (const i of [a, b, c, a, c, d]) pos.push(...v[i]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

function FoldPreview({ net, k }) {
  const ref = useRef(null);
  const state = useRef({ yaw: -0.8, pitch: 0.5, dist: 0 });
  const kRef = useRef(k);
  const redraw = useRef(() => {});
  kRef.current = k;
  useEffect(() => {
    const mount = ref.current;
    const w = mount.clientWidth || 460, h = mount.clientHeight || 300;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf1f4f9);
    const camera = new THREE.PerspectiveCamera(34, w / h, 1, 100000);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h, false);
    renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
    mount.appendChild(renderer.domElement);
    scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const dl = new THREE.DirectionalLight(0xffffff, 0.9);
    dl.position.set(1, 2, 1.5);
    scene.add(dl);
    const colors = { wall: 0x7aa7f7, lid: 0xf59e0b };
    const meshes = net.pieces.map((p) => {
      const mesh = new THREE.Mesh(solidGeometry(p, net.v.t), new THREE.MeshStandardMaterial({ color: colors[p.kind], roughness: 0.6, side: THREE.DoubleSide }));
      mesh.matrixAutoUpdate = false;
      scene.add(mesh);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry), new THREE.LineBasicMaterial({ color: 0x1e3a8a }));
      mesh.add(edges);
      return { p, mesh };
    });
    const size = Math.max(net.v.A, net.v.B, net.v.H) * 1.6;
    const st = state.current;
    st.dist ||= size * 3.2;
    const place = () => {
      const M = foldMatrices(net, kRef.current);
      // Матрица строчная 4×4 → three (по столбцам).
      for (const { p, mesh } of meshes) mesh.matrix.set(...M[p.id]);
      const unfolded = 1 - kRef.current;
      // Центр: собранная коробка (A/2, H/2, B/2) → плоская полоса сдвигается к центру листа.
      const cx = net.v.A / 2 + unfolded * (net.width / 2 - net.v.A / 2), cy = net.v.H / 2 + unfolded * ((net.bbox.y0 + net.bbox.y1) / 2 - net.v.H / 2), cz = (net.v.B / 2) * kRef.current;
      camera.position.set(cx + st.dist * Math.sin(st.yaw) * Math.cos(st.pitch), cy + st.dist * Math.sin(st.pitch), cz + st.dist * Math.cos(st.yaw) * Math.cos(st.pitch));
      camera.lookAt(cx, cy, cz);
      renderer.render(scene, camera);
    };
    redraw.current = place;
    place();
    let drag = null;
    const el = renderer.domElement;
    const down = (e) => { drag = { x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); };
    const move = (e) => { if (!drag) return; st.yaw -= (e.clientX - drag.x) * 0.01; st.pitch = Math.min(1.55, Math.max(-1.55, st.pitch + (e.clientY - drag.y) * 0.01)); drag = { x: e.clientX, y: e.clientY }; place(); };
    const up = () => { drag = null; };
    const wheel = (e) => { e.preventDefault(); st.dist = Math.max(size * 0.3, st.dist * (e.deltaY > 0 ? 1.12 : 0.89)); place(); };
    el.addEventListener("pointerdown", down); el.addEventListener("pointermove", move); el.addEventListener("pointerup", up); el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      renderer.dispose();
      meshes.forEach(({ mesh }) => { mesh.geometry.dispose(); mesh.material.dispose(); });
      mount.removeChild(el);
    };
  }, [net]);
  useEffect(() => { redraw.current(); }, [k]);
  return <div ref={ref} className="relative h-[280px] w-full cursor-grab overflow-hidden rounded-md border border-zinc-200 bg-[#f1f4f9]" />;
}

function NetView({ net, extras = [] }) {
  const pad = 30;
  const { x0, y0, width, height } = { ...net.bbox, width: net.width, height: net.height };
  const vb = `${x0 - pad} ${-(y0 + height) - pad} ${width + 2 * pad} ${height + 2 * pad}`;
  const fy = (y) => -y; // ось Y вверх
  return (
    <svg viewBox={vb} className="h-[220px] w-full rounded-md border border-zinc-200 bg-white">
      {net.pieces.map((p) => (
        <g key={p.id}>
          <rect x={p.rect.x0} y={fy(p.rect.y1)} width={p.rect.x1 - p.rect.x0} height={p.rect.y1 - p.rect.y0} fill={p.kind === "lid" ? "#fef3c7" : "#eff6ff"} stroke="#a1a1aa" strokeWidth={Math.max(width, height) / 900} strokeDasharray="6 4" />
          <text x={p.rect.x0 + 8} y={fy(p.rect.y1) + Math.max(width, height) / 22} fontSize={Math.max(width, height) / 30} fill="#52525b">{p.label}</text>
        </g>
      ))}
      {extras.map((o) => (
        <polyline key={o.id} points={(o.points || []).map((p) => `${p.x},${fy(p.y)}`).join(" ") + (o.closed ? ` ${o.points[0].x},${fy(o.points[0].y)}` : "")} fill="none" stroke={o.color || "#0f172a"} strokeWidth={Math.max(width, height) / 450} />
      ))}
      {net.lines.map((l) => (
        <line key={l.id} x1={l.p1[0]} y1={fy(l.p1[1])} x2={l.p2[0]} y2={fy(l.p2[1])} stroke={TOOL_COLOR[l.tool]} strokeWidth={Math.max(width, height) / 450} />
      ))}
    </svg>
  );
}

export default function AcousticCutDialog({ open, onOpenChange, onToDrawing, initial = null, restore = null, extras = [] }) {
  const [vals, setVals] = useState({});
  const [opt, setOpt] = useState({ faces: DEFAULT_BOX.faces, layout: DEFAULT_BOX.layout, rim: DEFAULT_BOX.rim, vJoint: DEFAULT_BOX.vJoint, lidHinge: DEFAULT_BOX.lidHinge, seam: DEFAULT_BOX.seam, lidJoin: DEFAULT_BOX.lidJoin, passes: DEFAULT_BOX.passes });
  const [k, setK] = useState(1);
  // Возврат из рисования: параметры коробки и дорисованные объекты.
  useEffect(() => {
    if (!open || !restore) return;
    setVals(restore.vals || {});
    setOpt(restore.opt || {});
  }, [open, restore]);
  // Параметры от AI: подставляются при открытии окна.
  useEffect(() => {
    if (!open || !initial) return;
    const { off = [], on = [], ...rest } = initial;
    setVals((s) => ({ ...s, ...Object.fromEntries(["A", "B", "H", "t", "r", "rimAngle"].filter((k) => rest[k] !== undefined).map((k) => [k, String(rest[k])])) }));
    setOpt((s) => {
      const faces = { ...s.faces };
      for (const f of off) faces[f] = false;
      for (const f of on) faces[f] = true;
      const next = { ...s, faces };
      for (const k of ["layout", "rim", "vJoint", "lidHinge", "seam", "lidJoin"]) if (rest[k] !== undefined) next[k] = rest[k];
      return next;
    });
  }, [open, initial]);
  const get = (key) => vals[key] ?? String(DEFAULT_BOX[key]);
  const num = (key) => { const n = evalNumber(get(key)); return Number.isFinite(n) ? n : NaN; };
  const v = { A: num("A"), B: num("B"), H: num("H"), t: num("t"), r: num("r"), rimAngle: num("rimAngle"), ...opt };
  const error = validateBox(v);
  const net = useMemo(() => (error ? null : buildBoxNet(v)), [error, v.A, v.B, v.H, v.t, v.r, opt]); // eslint-disable-line react-hooks/exhaustive-deps
  const sum = net ? cutSummary(net) : null;
  const flatExtras = useMemo(() => extras.map((o) => ({ ...o, points: objectPolyline(o) })), [extras]);
  const table = useMemo(() => (net ? cutTable(net) : []), [net]);
  const fileName = `acoustic_${v.A}x${v.B}x${v.H}_t${v.t}`;
  const Num = ({ id, label, unit = tr("мм") }) => (
    <label className="flex items-center justify-between gap-3 text-xs text-zinc-600">{tr(label)}
      <span className="flex items-center gap-1">
        <input value={get(id)} inputMode="decimal" onChange={(e) => setVals((s) => ({ ...s, [id]: e.target.value }))} className="w-20 rounded-md border border-zinc-300 px-2 py-1 text-right font-mono text-sm focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600" />
        <span className="w-5 text-zinc-400">{unit}</span>
      </span>
    </label>
  );
  const Choice = ({ id, label, options }) => (
    <div className="flex items-center justify-between gap-2 text-xs text-zinc-600">{tr(label)}
      <span className="flex gap-1">
        {options.map(([val, text]) => (
          <button key={String(val)} type="button" onClick={() => setOpt((s) => ({ ...s, [id]: val }))} className={`rounded border px-2 py-0.5 ${opt[id] === val ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 hover:border-zinc-300"}`}>{tr(text)}</button>
        ))}
      </span>
    </div>
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
        <DialogHeader><DialogTitle>{tr("Раскрой акустики: коробка")}</DialogTitle></DialogHeader>
        <div className="grid gap-4 md:grid-cols-[280px_minmax(0,1fr)]">
          <div className="space-y-2">
            <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">{tr("Наружные размеры")}</div>
            {BOX_FIELDS.map(([id, label]) => <Num key={id} id={id} label={label} />)}
            <div className="flex items-center justify-between gap-2 text-xs text-zinc-600">{tr("Толщина панели, мм")}
              <span className="flex gap-1">{THICKNESSES.map((m) => (
                <button key={m} type="button" onClick={() => setVals((s) => ({ ...s, t: String(m) }))} className={`rounded border px-2 py-0.5 ${v.t === m ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 hover:border-zinc-300"}`}>{m}</button>
              ))}</span>
            </div>
            <Num id="t" label="Толщина (вручную)" />
            <Num id="r" label="Остаток шарнира" />
            <div className="space-y-1.5 border-t border-zinc-100 pt-2">
              <div className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">{tr("Грани (нажмите, чтобы убрать)")}</div>
              <div className="flex flex-wrap gap-1">
                {FACE_IDS.map((id) => (
                  <button key={id} type="button" onClick={() => setOpt((s) => ({ ...s, faces: { ...s.faces, [id]: !s.faces[id] } }))} className={`rounded border px-2 py-0.5 text-xs ${opt.faces[id] ? "border-zinc-900 bg-zinc-900 text-white" : "border-dashed border-zinc-300 text-zinc-400 line-through"}`}>{tr(FACE_LABELS[id])}</button>
                ))}
              </div>
              <Choice id="layout" label="Раскрой" options={[["strip", "выкройка"], ["separate", "отдельные панели"]]} />
              <Choice id="rim" label="Открытые края" options={[["straight", "прямой рез"], ["bevel", "под углом"]]} />
              {opt.rim === "bevel" && <Num id="rimAngle" label="Угол реза края" unit="°" />}
              {opt.layout === "strip" && <Choice id="vJoint" label="Углы стенок" options={[["fold", "сгиб"], ["miter", "ус 45°"]]} />}
              <Choice id="seam" label="Замыкающий шов" options={[["miter", "ус 45°"], ["butt", "прямой"]]} />
              <Choice id="lidJoin" label="Тип крышек" options={[["miter", "ус 45°"], ["butt", "вставные"]]} />
              {opt.layout === "strip" && opt.lidJoin === "miter" && <Choice id="lidHinge" label="Шарнир крышки" options={[["fold", "сгиб"], ["miter", "ус 45°"]]} />}
              {opt.layout === "strip" && <Choice id="passes" label="Паз 90° ножом" options={[[2, "один нож ×2"], [1, "два ножа"]]} />}
            </div>
            <div className="rounded-md bg-zinc-50 px-2.5 py-1.5 text-[11px] text-zinc-500">{tr("Лист лежит наружной стороной вниз, нож входит сверху. Линии реза — на верхней (внутренней) поверхности. «Остаток» — тонкий слой наружной стороны, который остаётся в пазу и работает шарниром.")}</div>
          </div>
          <div className="min-w-0 space-y-2">
            {net ? (
              <>
                <FoldPreview net={net} k={k} />
                <label className="flex items-center gap-2 text-xs text-zinc-600">{tr("Развёрнуто")}
                  <input type="range" min="0" max="1" step="0.01" value={k} onChange={(e) => setK(Number(e.target.value))} className="flex-1" />
                  {tr("Собрано")}
                </label>
                <NetView net={net} extras={flatExtras} />
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-600">
                  {Object.values(TOOLS).map((tool) => <span key={tool.id} className="flex items-center gap-1"><i className="inline-block h-2 w-4 rounded-sm" style={{ background: TOOL_COLOR[tool.id] }} />{tr(tool.label)} — {sum.by[tool.id].n} {tr("линий")}, {Math.round(sum.by[tool.id].mm)} {tr("мм")}</span>)}
                </div>
                <div className="rounded-md bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-600">
                  <div>{tr("Деталей: {0} · развёртка {1}×{2} мм · паз: глубина {3} мм, остаток {4} мм", sum.pieceCount, sum.width, sum.height, sum.depthGroove, v.r)}</div>
                  {opt.passes === 2 && <div className="text-zinc-500">{tr("Паз 90° — два прохода: нож 45° слева и справа от оси сгиба.")}</div>}
                </div>
                <details className="text-xs text-zinc-600">
                  <summary className="cursor-pointer text-blue-700">{tr("Таблица проходов для оператора")}</summary>
                  <table className="mt-1 w-full border-collapse text-[11px]">
                    <thead><tr className="text-left text-zinc-400"><th>#</th><th>{tr("Нож")}</th><th>{tr("Угол")}</th><th>{tr("Наклон")}</th><th>{tr("Глубина")}</th><th>{tr("Длина")}</th><th>{tr("Слой")}</th></tr></thead>
                    <tbody>{table.map((r) => (<tr key={r.n} className="border-t border-zinc-100"><td>{r.n}</td><td>{r.tool === "straight" ? 1 : r.tool === "bevel" ? 2 : 3}</td><td>{r.angle}°</td><td>{r.tilt || "—"}</td><td>{r.depth}</td><td>{r.length}</td><td className="font-mono">{r.layer}</td></tr>))}</tbody>
                  </table>
                </details>
                <div className="flex justify-end gap-2">
                  {onToDrawing && <Button size="sm" variant="outline" className="gap-1.5" onClick={() => { onToDrawing(net, { vals, opt }, extras); onOpenChange(false); }}><Pencil className="h-3.5 w-3.5" />{tr("В рисование (отверстия, вырезы)")}</Button>}
                  <Button size="sm" variant="outline" className="gap-1.5" onClick={() => download(buildCutPlt(net), `${fileName}.plt`, "application/vnd.hp-HPGL")}><Download className="h-3.5 w-3.5" />PLT</Button>
                  <Button size="sm" className="gap-1.5" onClick={() => download(buildCutDxf(net, flatExtras), `${fileName}.dxf`, "application/dxf")}><Scissors className="h-3.5 w-3.5" />{tr("Развёртка DXF")}</Button>
                </div>
              </>
            ) : <div className="flex h-[300px] items-center justify-center rounded-md border border-dashed border-zinc-300 px-4 text-center text-xs text-destructive">{tr(error)}</div>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
