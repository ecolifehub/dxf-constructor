import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Maximize2, Minimize2, Pause, Play, Trash2, ArrowUp, ArrowDown, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CalcInput } from "@/components/ui/calc-input";
import { tr } from "@/lib/i18n";
import { evalNumber } from "@/lib/calc";
import { autoBendLines, bendRegions, clipLineAt, extendToEdges, foldModel, foldedBounds, newBendId } from "@/lib/bend";
import { DEFAULT_FIGURE_COLOR_HEX } from "@/lib/figureColors";

// «Гибка (3D)»: линии гиба на развёртке слева, согнутая деталь в 3D справа.
// Данные в фигуре: data.bends = [{ id, a, b, angle }], data.bend_t — толщина,
// data.bend_base — точка основания (грань, которая остаётся на месте).

let fsExitAt = 0;
const escapeIsForFullscreen = () => !!document.fullscreenElement || Date.now() - fsExitAt < 500;
const r1 = (v) => Math.round(v * 10) / 10;

// Плоская деталь → three.js: x вправо, толщина вверх (Y), y развёртки — вглубь (−Z).
const FLAT_TO_3D = new THREE.Matrix4().makeRotationX(-Math.PI / 2);

function chainMatrix(chain, progress) {
  const m = new THREE.Matrix4();
  for (const c of chain) {
    const o = new THREE.Vector3(c.o.x, c.o.y, c.o.z);
    const step = new THREE.Matrix4().makeTranslation(o.x, o.y, o.z)
      .multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(c.k.x, c.k.y, c.k.z), c.angle * progress))
      .multiply(new THREE.Matrix4().makeTranslation(-o.x, -o.y, -o.z));
    m.multiply(step);
  }
  return m;
}

function FoldPreview({ model, t, progress, color }) {
  const ref = useRef(null);
  const sceneRef = useRef(null);
  const viewRef = useRef(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const onChange = () => {
      const on = document.fullscreenElement === ref.current;
      if (!on) fsExitAt = Date.now();
      setFull(on);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  // Сцена и меши — при смене граней/толщины; поворот граней — при смене progress.
  useEffect(() => {
    const mount = ref.current;
    if (!mount) return undefined;
    const w = mount.clientWidth || 480, h = mount.clientHeight || 360;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf1f4f9);
    const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 1e6);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
    mount.appendChild(renderer.domElement);
    scene.add(new THREE.AmbientLight(0xffffff, 0.65));
    const d1 = new THREE.DirectionalLight(0xffffff, 0.85);
    d1.position.set(1, 2, 1.5);
    scene.add(d1);
    const d2 = new THREE.DirectionalLight(0xffffff, 0.35);
    d2.position.set(-1.5, -1, -1);
    scene.add(d2);
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide });
    const baseMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.75), roughness: 0.55, metalness: 0.1, side: THREE.DoubleSide });
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x1e293b });
    const depth = Math.max(Number(t) || 0, 0.01);
    const items = model.faces.map((f, i) => {
      const shape = new THREE.Shape();
      f.outer.forEach((p, k) => (k ? shape.lineTo(p.x, p.y) : shape.moveTo(p.x, p.y)));
      shape.closePath();
      for (const hole of f.holes || []) {
        const path = new THREE.Path();
        hole.forEach((p, k) => (k ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
        path.closePath();
        shape.holes.push(path);
      }
      const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
      const mesh = new THREE.Mesh(geo, i === model.base ? baseMat : mat);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), edgeMat);
      const holder = new THREE.Group();
      holder.add(mesh, edges);
      holder.matrixAutoUpdate = false;
      scene.add(holder);
      return { holder, chain: f.chain };
    });
    const st = { scene, camera, renderer, items, mount };
    sceneRef.current = st;
    // Камера смотрит на согнутую деталь целиком.
    const fb = model.faces.length ? foldedBounds(model, 1, depth) : { minX: -50, maxX: 50, minY: -50, maxY: 50, minZ: 0, maxZ: 10 };
    const center = new THREE.Vector3((fb.minX + fb.maxX) / 2, (fb.minY + fb.maxY) / 2, (fb.minZ + fb.maxZ) / 2).applyMatrix4(FLAT_TO_3D);
    const size = Math.max(fb.maxX - fb.minX, fb.maxY - fb.minY, fb.maxZ - fb.minZ, 1);
    const home = { yaw: -0.6, pitch: 0.55, dist: size * 1.9, tx: center.x, ty: center.y, tz: center.z };
    const view = (viewRef.current && viewRef.current.size === size) ? viewRef.current : (viewRef.current = { ...home, size });
    const place = () => {
      const { yaw, pitch, dist, tx, ty, tz } = view;
      camera.position.set(tx + dist * Math.sin(yaw) * Math.cos(pitch), ty + dist * Math.sin(pitch), tz + dist * Math.cos(yaw) * Math.cos(pitch));
      camera.lookAt(tx, ty, tz);
      renderer.render(scene, camera);
    };
    st.place = place;
    const resize = () => {
      const cw = mount.clientWidth, ch = mount.clientHeight;
      if (!cw || !ch) return;
      renderer.setSize(cw, ch, false);
      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
      place();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    let drag = null;
    const el = renderer.domElement;
    const down = (e) => { drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey }; el.setPointerCapture(e.pointerId); };
    const move = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (drag.pan) {
        const k = view.dist * 0.0011;
        view.tx -= dx * Math.cos(view.yaw) * k;
        view.tz += dx * Math.sin(view.yaw) * k;
        view.ty += dy * k;
      } else {
        view.yaw -= dx * 0.01;
        view.pitch = Math.min(1.55, Math.max(-1.55, view.pitch + dy * 0.01));
      }
      drag.x = e.clientX; drag.y = e.clientY;
      place();
    };
    const up = () => { drag = null; };
    const wheel = (e) => { e.preventDefault(); view.dist = Math.min(size * 200, Math.max(size * 0.01, view.dist * (e.deltaY > 0 ? 1.12 : 0.89))); place(); };
    const menu = (e) => e.preventDefault();
    const reset = () => { Object.assign(view, home); place(); };
    el.addEventListener("dblclick", reset);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("contextmenu", menu);
    return () => {
      ro.disconnect();
      renderer.dispose();
      scene.traverse((o) => o.geometry?.dispose());
      [mat, baseMat, edgeMat].forEach((m) => m.dispose());
      mount.removeChild(el);
      sceneRef.current = null;
    };
  }, [model, t, color]);
  useEffect(() => {
    const st = sceneRef.current;
    if (!st) return;
    for (const it of st.items) it.holder.matrix.copy(FLAT_TO_3D.clone().multiply(chainMatrix(it.chain, progress)));
    st.place();
  }, [model, t, color, progress]);
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else ref.current?.requestFullscreen?.();
  };
  return (
    <div ref={ref} className="relative h-[260px] w-full cursor-grab overflow-hidden rounded-md border border-zinc-200 bg-[#f1f4f9] sm:h-[420px] [&:fullscreen]:h-screen [&:fullscreen]:w-screen [&:fullscreen]:rounded-none">
      {document.fullscreenEnabled !== false && (
        <button type="button" onClick={toggleFull} title={full ? tr("Выйти из полного экрана (Esc)") : tr("На весь экран")} className="absolute right-2 top-2 z-10 rounded-md border border-zinc-200 bg-white/90 p-1.5 text-zinc-600 hover:text-zinc-900">
          {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
      )}
      <div className="pointer-events-none absolute bottom-2 left-2 z-10 rounded bg-white/80 px-2 py-0.5 text-[10px] text-zinc-500">{tr("Вращать · ПКМ/Shift — сдвиг · колесо — масштаб · 2×клик — сброс")}</div>
    </div>
  );
}

// Развёртка: линии гиба, щелчок добавляет линию (режим) или выбирает основание.
function FlatView({ regions, lines, model, mode, selected, onPick, onSelect }) {
  const svgRef = useRef(null);
  const [first, setFirst] = useState(null);
  const [hover, setHover] = useState(null);
  useEffect(() => { setFirst(null); }, [mode]);
  const box = useMemo(() => {
    const pts = regions.flatMap((r) => r.outer);
    if (!pts.length) return { x: 0, y: 0, w: 100, h: 100 };
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const pad = Math.max(maxX - minX, maxY - minY) * 0.06 + 1;
    return { x: minX - pad, y: minY - pad, w: maxX - minX + 2 * pad, h: maxY - minY + 2 * pad };
  }, [regions]);
  const px = box.w / 400; // ~1 px экрана в мм (для толщины линий и привязки)
  const vertices = useMemo(() => regions.flatMap((r) => [r.outer, ...(r.holes || [])]).flat(), [regions]);
  const toLocal = (e) => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: -p.y };
  };
  // Привязка к вершинам контура (в пределах ~8 px).
  const snap = (p) => {
    const tol = (svgRef.current ? box.w / svgRef.current.clientWidth : px) * 8;
    let best = null, bd = tol;
    for (const v of vertices) { const d = Math.hypot(v.x - p.x, v.y - p.y); if (d < bd) { bd = d; best = v; } }
    return best ? { x: best.x, y: best.y } : p;
  };
  const click = (e) => {
    const p = toLocal(e);
    if (!p) return;
    if (mode === "two") {
      const q = snap(p);
      if (!first) { setFirst(q); return; }
      if (Math.hypot(q.x - first.x, q.y - first.y) > px) onPick({ kind: "two", a: first, b: q });
      setFirst(null);
      return;
    }
    onPick({ kind: mode, p });
  };
  const faceColor = (i) => (i === model.base ? "rgba(37,99,235,0.28)" : "rgba(37,99,235,0.10)");
  const ring = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${p.x} ${-p.y}`).join(" ") + " Z";
  const hint = mode === "h" ? tr("Щёлкните по детали — горизонтальная линия от края до края")
    : mode === "v" ? tr("Щёлкните по детали — вертикальная линия от края до края")
      : mode === "two" ? (first ? tr("Второй конец линии (прилипает к вершинам)") : tr("Первый конец линии (прилипает к вершинам)"))
        : tr("Щёлкните по грани, которая остаётся на месте");
  return (
    <div className="space-y-1">
      <svg
        ref={svgRef}
        viewBox={`${box.x} ${-box.y - box.h} ${box.w} ${box.h}`}
        className="h-[240px] w-full cursor-crosshair rounded-md border border-zinc-200 bg-white sm:h-[320px]"
        onClick={click}
        onMouseMove={(e) => { if (mode === "two" && first) { const p = toLocal(e); if (p) setHover(snap(p)); } }}
        onMouseLeave={() => setHover(null)}
      >
        {model.faces.map((f, i) => (
          <path key={i} d={ring(f.outer) + (f.holes || []).map(ring).join(" ")} fill={faceColor(i)} fillRule="evenodd" stroke="none" />
        ))}
        {regions.map((r, i) => (
          <path key={i} d={ring(r.outer) + (r.holes || []).map(ring).join(" ")} fill="none" stroke="#1e293b" strokeWidth={px * 1.4} fillRule="evenodd" />
        ))}
        {lines.map((l, i) => {
          const up = (Number(l.angle) || 0) >= 0;
          const mx = (l.a.x + l.b.x) / 2, my = -(l.a.y + l.b.y) / 2;
          return (
            <g key={l.id || i} onClick={(e) => { if (mode === "base") return; e.stopPropagation(); onSelect(l.id); }} className="cursor-pointer">
              <line x1={l.a.x} y1={-l.a.y} x2={l.b.x} y2={-l.b.y} stroke="transparent" strokeWidth={px * 12} />
              <line x1={l.a.x} y1={-l.a.y} x2={l.b.x} y2={-l.b.y} stroke={up ? "#2563eb" : "#dc2626"} strokeWidth={px * (selected === l.id ? 3.5 : 2)} strokeDasharray={`${px * 8} ${px * 5}`} />
              <circle cx={mx} cy={my} r={px * 9} fill="white" stroke={up ? "#2563eb" : "#dc2626"} strokeWidth={px * 1.5} />
              <text x={mx} y={my + px * 3.5} fontSize={px * 10} textAnchor="middle" fill={up ? "#2563eb" : "#dc2626"} style={{ userSelect: "none" }}>{i + 1}</text>
            </g>
          );
        })}
        {first && <circle cx={first.x} cy={-first.y} r={px * 4} fill="#f59e0b" />}
        {first && hover && <line x1={first.x} y1={-first.y} x2={hover.x} y2={-hover.y} stroke="#f59e0b" strokeWidth={px * 1.5} strokeDasharray={`${px * 4} ${px * 3}`} />}
      </svg>
      <p className="text-[11px] text-muted-foreground">{hint}</p>
    </div>
  );
}

const MODES = [["h", "Горизонталь"], ["v", "Вертикаль"], ["two", "По двум точкам"], ["base", "Основание"]];

export default function BendDialog({ open, onOpenChange, figure, onChange }) {
  const data = figure?.data || null;
  const regions = useMemo(() => (data ? bendRegions(data) : []), [data]);
  const lines = useMemo(() => (Array.isArray(data?.bends) ? data.bends : []), [data]);
  const t = Number(data?.bend_t) > 0 ? Number(data.bend_t) : 3;
  const base = data?.bend_base || null;
  const [mode, setMode] = useState("h");
  const [angle, setAngle] = useState("90");
  const [progress, setProgress] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState(null);
  const model = useMemo(() => foldModel(regions, lines, { base, t }), [regions, lines, base, t]);
  const color = figure?.color ? parseInt(figure.color.slice(1), 16) : DEFAULT_FIGURE_COLOR_HEX;

  // Анимация «Согнуть»: 0 → 100 % за 1,5 с.
  useEffect(() => {
    if (!playing) return undefined;
    let raf = 0;
    const start = performance.now();
    const tick = (now) => {
      const k = Math.min(1, (now - start) / 1500);
      setProgress(k);
      if (k < 1) raf = requestAnimationFrame(tick); else setPlaying(false);
    };
    setProgress(0);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const setLines = (next) => onChange({ bends: next });
  const newAngle = () => { const v = evalNumber(angle); return Number.isFinite(v) ? Math.max(-180, Math.min(180, v)) : 90; };
  const pick = (ev) => {
    if (ev.kind === "base") { onChange({ bend_base: ev.p }); return; }
    let seg = null;
    if (ev.kind === "h") seg = clipLineAt(regions, ev.p, { x: 1, y: 0 });
    else if (ev.kind === "v") seg = clipLineAt(regions, ev.p, { x: 0, y: 1 });
    else seg = extendToEdges(regions, ev.a, ev.b);
    if (!seg) return;
    const id = newBendId();
    setLines([...lines, { id, a: seg.a, b: seg.b, angle: newAngle() }]);
    setSelected(id);
  };
  const auto = () => {
    const found = autoBendLines(regions);
    const same = (l, m) => Math.hypot(l.a.x - m.a.x, l.a.y - m.a.y) + Math.hypot(l.b.x - m.b.x, l.b.y - m.b.y) < 0.01
      || Math.hypot(l.a.x - m.b.x, l.a.y - m.b.y) + Math.hypot(l.b.x - m.a.x, l.b.y - m.a.y) < 0.01;
    const add = found.filter((l) => !lines.some((m) => same(l, m))).map((l) => ({ id: newBendId(), ...l, angle: newAngle() }));
    if (add.length) setLines([...lines, ...add]);
  };
  const patchLine = (id, patch) => setLines(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const fb = model.faces.length ? foldedBounds(model, 1, t) : null;
  const loose = model.errors.length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[95vh] max-w-6xl overflow-y-auto" onEscapeKeyDown={(e) => { if (escapeIsForFullscreen()) e.preventDefault(); }}>
        <DialogHeader><DialogTitle>{tr("Гибка (3D)")}{figure?.data?.name ? ` · ${figure.data.name}` : ""}</DialogTitle></DialogHeader>
        {!regions.length ? (
          <p className="text-sm text-muted-foreground">{tr("У этой фигуры нет замкнутого контура для гибки.")}</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="inline-flex overflow-hidden rounded-md border border-zinc-300">
                  {MODES.map(([v, label]) => (
                    <button key={v} type="button" onClick={() => setMode(v)} className={`border-l border-zinc-300 px-2 py-1 text-xs first:border-l-0 ${mode === v ? "bg-zinc-900 text-white" : "bg-white text-zinc-700 hover:bg-zinc-50"}`}>{tr(label)}</button>
                  ))}
                </div>
                <label className="flex items-center gap-1 text-xs text-zinc-600" title={tr("Угол новой линии: плюс — вверх, минус — вниз")}>
                  {tr("Угол, °")}
                  <CalcInput className="h-7 w-16 px-2 text-xs" value={angle} onChange={(e) => setAngle(e.target.value)} />
                </label>
              </div>
              <FlatView regions={regions} lines={lines} model={model} mode={mode} selected={selected} onPick={pick} onSelect={setSelected} />
              <div className="flex flex-wrap gap-1.5">
                <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={auto} title={tr("Линии между внутренними углами контура (развёртка коробки)")}><Wand2 className="h-3.5 w-3.5" />{tr("Авто по углам")}</Button>
                <Button variant="outline" size="sm" className="h-7 text-xs" disabled={!lines.length} onClick={() => setLines(lines.map((l) => ({ ...l, angle: -l.angle })))}>{tr("Все наоборот")}</Button>
                <Button variant="outline" size="sm" className="h-7 text-xs" disabled={!lines.length} onClick={() => { setLines([]); setSelected(null); }}>{tr("Очистить")}</Button>
                {base && <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => onChange({ bend_base: null })}>{tr("Основание — самая большая грань")}</Button>}
              </div>
              {lines.length > 0 && (
                <div className="max-h-44 space-y-1 overflow-y-auto rounded-md border border-zinc-200 p-1.5">
                  {lines.map((l, i) => {
                    const up = (Number(l.angle) || 0) >= 0;
                    return (
                      <div key={l.id || i} onClick={() => setSelected(l.id)} className={`flex items-center gap-2 rounded px-1.5 py-1 text-xs ${selected === l.id ? "bg-blue-50" : ""}`}>
                        <span className={`w-5 text-center font-semibold ${up ? "text-blue-600" : "text-red-600"}`}>{i + 1}</span>
                        <span className="w-20 text-zinc-500">{r1(Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y))} {tr("мм")}</span>
                        <CalcInput className="h-7 w-16 px-2 text-xs" value={Math.abs(l.angle)} onChange={(e) => { const v = evalNumber(e.target.value); if (Number.isFinite(v)) patchLine(l.id, { angle: (up ? 1 : -1) * Math.min(180, Math.abs(v)) }); }} />
                        <span className="text-zinc-400">°</span>
                        <button type="button" onClick={() => patchLine(l.id, { angle: -l.angle })} title={up ? tr("Вверх — сделать вниз") : tr("Вниз — сделать вверх")} className={`flex items-center gap-0.5 rounded border px-1.5 py-0.5 ${up ? "border-blue-200 text-blue-700" : "border-red-200 text-red-700"}`}>
                          {up ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}{up ? tr("вверх") : tr("вниз")}
                        </button>
                        <button type="button" onClick={(e) => { e.stopPropagation(); setLines(lines.filter((m) => m.id !== l.id)); }} className="ml-auto rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label={tr("Удалить")} title={tr("Удалить")}><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="space-y-2">
              <FoldPreview model={model} t={t} progress={progress} color={color} />
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" className="h-8 gap-1" disabled={!lines.length} onClick={() => setPlaying((v) => !v)}>{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}{tr("Согнуть")}</Button>
                <input type="range" min={0} max={100} value={Math.round(progress * 100)} onChange={(e) => { setPlaying(false); setProgress(Number(e.target.value) / 100); }} className="min-w-[120px] flex-1" aria-label={tr("Сгиб, %")} />
                <span className="w-10 text-right text-xs tabular-nums text-zinc-600">{Math.round(progress * 100)}%</span>
                <label className="flex items-center gap-1 text-xs text-zinc-600" title={tr("Толщина материала")}>
                  {tr("Толщина, мм")}
                  <CalcInput className="h-7 w-16 px-2 text-xs" value={t} onChange={(e) => { const v = evalNumber(e.target.value); if (v > 0) onChange({ bend_t: v }); }} />
                </label>
              </div>
              <div className="space-y-0.5 text-xs text-zinc-600">
                <div>{tr("Граней: {0}, линий гиба: {1}", model.faces.length, lines.length)}</div>
                {fb && lines.length > 0 && <div>{tr("В сборе: {0} × {1} × {2} мм", r1(fb.maxX - fb.minX), r1(fb.maxY - fb.minY), r1(fb.maxZ - fb.minZ))}</div>}
                {loose > 0 && <div className="text-amber-700">{tr("Часть граней не связана с основанием линиями гиба ({0})", loose)}</div>}
                <p className="text-[11px] leading-snug text-muted-foreground">{tr("Эмуляция: грани поворачиваются вокруг линий без радиуса гиба и растяжения материала. Тёмная грань — основание. Линии и углы сохраняются в фигуре.")}</p>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
