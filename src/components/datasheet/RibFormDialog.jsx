import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { tr } from "@/lib/i18n";
import { evalNumber } from "@/lib/calc";
import { RIB_FORMS, RIB_COMMON_FIELDS, buildRibs, validateRibs, ribContour, ribName, ribSummary } from "@/lib/ribForm";
import { DEFAULT_FIGURE_COLOR_HEX } from "@/lib/figureColors";

// 3D-сборка: рёбра по очереди вдоль оси Z, тянется мышью (поворот), колесо — масштаб.
function RibPreview({ ribs, W, L }) {
  const ref = useRef(null);
  useEffect(() => {
    const mount = ref.current;
    if (!mount) return undefined;
    const w = mount.clientWidth || 480, h = 300;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf1f4f9);
    const camera = new THREE.PerspectiveCamera(34, w / h, 1, 100000);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);
    scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const d1 = new THREE.DirectionalLight(0xffffff, 0.9);
    d1.position.set(1, 2, 1.5);
    scene.add(d1);
    const group = new THREE.Group();
    const mats = [new THREE.MeshStandardMaterial({ color: DEFAULT_FIGURE_COLOR_HEX, roughness: 0.6 }), new THREE.MeshStandardMaterial({ color: 0x7aa7f7, roughness: 0.6 })];
    for (const rib of ribs) {
      const shape = new THREE.Shape();
      rib.outline.forEach((p, i) => (i ? shape.lineTo(p.x, p.y) : shape.moveTo(p.x, p.y)));
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: rib.t, bevelEnabled: false });
      const mesh = new THREE.Mesh(geo, mats[(rib.index + (rib.kind === "B" ? 1 : 0)) % 2]);
      if (rib.kind === "B") {
        // Поперечное ребро: контур в плоскости (u, y), толщина вдоль x.
        mesh.rotation.y = -Math.PI / 2;
        mesh.position.set(rib.x + rib.t - L / 2, 0, -W / 2);
      } else mesh.position.set(-L / 2, 0, rib.z - W / 2);
      group.add(mesh);
    }
    scene.add(group);
    const size = Math.max(W, L, ...ribs.map((r) => r.height), 1);
    const cy = Math.max(...ribs.map((r) => r.height), 1) / 2;
    let yaw = -0.7, pitch = 0.45, dist = size * 2.8;
    const place = () => {
      camera.position.set(dist * Math.sin(yaw) * Math.cos(pitch), dist * Math.sin(pitch) + cy, dist * Math.cos(yaw) * Math.cos(pitch));
      camera.lookAt(0, cy, 0);
      renderer.render(scene, camera);
    };
    place();
    let drag = null;
    const el = renderer.domElement;
    const down = (e) => { drag = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId); };
    const move = (e) => {
      if (!drag) return;
      yaw -= (e.clientX - drag[0]) * 0.01;
      pitch = Math.min(1.4, Math.max(-0.2, pitch + (e.clientY - drag[1]) * 0.01));
      drag = [e.clientX, e.clientY];
      place();
    };
    const up = () => { drag = null; };
    const wheel = (e) => { e.preventDefault(); dist = Math.min(size * 8, Math.max(size * 0.8, dist * (e.deltaY > 0 ? 1.1 : 0.9))); place(); };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      renderer.dispose();
      group.traverse((o) => o.geometry?.dispose());
      mats.forEach((m) => m.dispose());
      mount.removeChild(el);
    };
  }, [ribs, W, L]);
  return <div ref={ref} className="h-[300px] w-full cursor-grab overflow-hidden rounded-md border border-zinc-200 bg-[#f1f4f9]" />;
}

// Окно «Форма из панелей»: параметры, 3D-превью, число панелей. «Создать»
// кладёт каждую панель отдельной фигурой на лист (дальше — раскладка и экспорт).
export default function RibFormDialog({ open, onOpenChange, onCreate, initial = null, workPlane }) {
  const [form, setForm] = useState("bench");
  const [vals, setVals] = useState({});
  // Параметры от AI: форма и размеры подставляются при открытии.
  useEffect(() => {
    if (!open || !initial) return;
    setForm(initial.form);
    setVals(Object.fromEntries(Object.entries(initial.params || {}).map(([k, v]) => [`${initial.form}.${k}`, String(v)])));
  }, [open, initial]);
  const spec = RIB_FORMS.find((f) => f.id === form);
  const rows = [...spec.fields, ...RIB_COMMON_FIELDS];
  const get = (k, def) => (vals[`${form}.${k}`] ?? String(def));
  const parsed = useMemo(() => {
    const v = {};
    for (const [k, , def, o] of rows) {
      const n = evalNumber(get(k, def));
      v[k] = Number.isFinite(n) ? n : NaN;
      if (o?.integer && !Number.isInteger(v[k])) v[k] = NaN;
    }
    return v;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vals, form]);
  const error = validateRibs(form, parsed);
  const built = useMemo(() => {
    if (error) return null;
    const b = buildRibs(form, parsed);
    return { ...b, ribs: b.ribs.map((r) => ({ ...r, t: parsed.t })) };
  }, [error, form, parsed]);

  const summary = useMemo(() => (built ? ribSummary(built.ribs.map(ribContour), workPlane) : null), [built, workPlane]);
  const create = () => {
    if (!built) return;
    const name = `${tr(spec.label)} ${parsed.W}×${parsed.L}`;
    onCreate(built.ribs.map((r) => ({ name: ribName(r, built.total, built.totalCross), contour: ribContour(r) })), name);
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{tr("Форма из панелей")}</DialogTitle></DialogHeader>
        <p className="text-xs text-zinc-500">{tr("Набор параллельных панелей: контур каждой следует поверхности формы. Каждая панель ляжет на лист отдельной фигурой для резки.")}</p>
        <div className="flex flex-wrap gap-1.5">
          {RIB_FORMS.map((f) => (
            <button key={f.id} type="button" onClick={() => setForm(f.id)} className={`rounded-md border px-2.5 py-1 text-xs ${form === f.id ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 text-zinc-600 hover:border-zinc-300"}`}>{tr(f.label)}</button>
          ))}
        </div>
        <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {rows.map(([k, label, def]) => (
            <label key={k} className="flex items-center justify-between gap-3 text-xs text-zinc-600">
              {tr(label)}
              <span className="flex items-center gap-1">
                <input value={get(k, def)} inputMode="decimal" onChange={(e) => setVals({ ...vals, [`${form}.${k}`]: e.target.value })}
                  className="w-24 rounded-md border border-zinc-300 px-2 py-1 text-right font-mono text-sm focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600" />
                <span className="w-6 text-zinc-400">{k === "k" || k === "nCross" ? "" : tr("мм")}</span>
              </span>
            </label>
          ))}
        </div>
        {built ? <RibPreview ribs={built.ribs} W={parsed.W} L={parsed.L} /> : <div className="flex h-[300px] items-center justify-center rounded-md border border-dashed border-zinc-300 text-xs text-destructive">{error}</div>}
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-zinc-500">{summary ? tr("Панелей: {0} · материал {1} м² · листов: {2}", summary.count, summary.areaM2, summary.sheets) : ""}</span>
          <Button size="sm" className="gap-1.5" disabled={!built} onClick={create}><Layers className="h-3.5 w-3.5" />{tr("Создать панели на листе")}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
