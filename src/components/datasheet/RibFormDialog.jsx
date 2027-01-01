import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Highlighter, Layers, Maximize2, Minimize2, Sparkles } from "lucide-react";
import RibAiHelper from "./RibAiHelper";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { tr } from "@/lib/i18n";
import { evalNumber, formatCalc, hasExpr } from "@/lib/calc";
import { readMeshFile, meshBounds, meshKey, encodeMesh, decodeMesh } from "@/lib/meshSlice";
import { putMesh, getMesh } from "@/lib/meshStore";
import { RIB_FORMS, RIB_GROUPS, MATERIAL_THICKNESS, meshDims, ribFields, buildRibs, validateRibs, ribContour, ribName, ribSummary, crateDims, crateSpan, crateCellOf, ribKey, ribBounds, applyRibOverrides, syncRibsWithSheet, labelSpot } from "@/lib/ribForm";
import { DEFAULT_FIGURE_COLOR_HEX } from "@/lib/figureColors";
import { useAccountState } from "@/hooks/use-account-state";

// Поле размера с черновиком: пока вы печатаете, расчёт не идёт; значение принимается по Enter или при выходе
// из поля (тогда и запускается моделирование). Esc — отмена правки. Можно вводить выражение: 2450+2450.
function DraftInput({ value, onCommit, className, title }) {
  const [text, setText] = useState(null); // null — поле не правится, показываем value
  const cancelled = useRef(false); // Esc: уход с поля после отмены не должен принимать черновик
  const finish = (accept) => {
    if (text == null) return;
    const t = text.trim();
    setText(null);
    if (!accept || t === String(value)) return;
    const v = hasExpr(t) ? evalNumber(t) : NaN;
    onCommit(Number.isFinite(v) ? formatCalc(v) : t);
  };
  return (
    <input
      value={text ?? value}
      inputMode="decimal"
      autoComplete="off"
      title={title}
      className={className}
      data-draft={text != null ? "1" : undefined}
      onFocus={(e) => { setText(String(value)); e.target.select(); }}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); finish(true); e.currentTarget.blur(); }
        else if (e.key === "Escape" && text != null) { e.preventDefault(); e.stopPropagation(); cancelled.current = true; finish(false); e.currentTarget.blur(); }
      }}
      onBlur={() => { if (cancelled.current) { cancelled.current = false; return; } finish(true); }}
    />
  );
}

// Толщина материала — выпадающий список (стандартные размеры) и пункт «Своя толщина…»: свои запоминаются
// в учётной записи, текущую свою можно убрать из списка крестиком.
function ThicknessSelect({ value, onPick, custom, onCustom, disabled = false }) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const list = [...new Set([...MATERIAL_THICKNESS, ...custom, ...(Number.isFinite(value) ? [value] : [])])].sort((a, b) => a - b);
  const mine = custom.includes(value) && !MATERIAL_THICKNESS.includes(value);
  const add = () => {
    const n = evalNumber(text);
    if (!Number.isFinite(n) || n < 0.5 || n > 100) return;
    const r = Math.round(n * 100) / 100;
    if (!list.includes(r)) onCustom([...custom, r]);
    onPick(r);
    setAdding(false);
    setText("");
  };
  return (
    <span className={`flex items-center justify-end gap-1 ${disabled ? "pointer-events-none opacity-40" : ""}`}>
      {adding ? (
        <span className="inline-flex items-center gap-1">
          <input autoFocus value={text} inputMode="decimal" placeholder={tr("мм")} data-draft="1" onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setAdding(false); } }}
            className="w-16 rounded-md border border-zinc-300 px-1.5 py-1 text-right font-mono text-xs focus:border-blue-600 focus:outline-none" />
          <button type="button" onClick={add} className="rounded-md border border-zinc-300 px-2 py-1 text-xs hover:border-zinc-400">✓</button>
          <button type="button" onClick={() => setAdding(false)} className="rounded-md px-1.5 py-1 text-xs text-zinc-400 hover:text-zinc-700">✕</button>
        </span>
      ) : (
        <>
          <select
            value={Number.isFinite(value) ? String(value) : ""}
            onChange={(e) => (e.target.value === "__add" ? setAdding(true) : onPick(Number(e.target.value)))}
            className="h-7 rounded-md border border-zinc-300 bg-white px-1.5 text-xs focus:border-blue-600 focus:outline-none"
          >
            {list.map((m) => <option key={m} value={m}>{m} {tr("мм")}</option>)}
            <option value="__add">+ {tr("Своя толщина…")}</option>
          </select>
          {mine && <button type="button" title={tr("Убрать эту толщину из списка")} onClick={() => onCustom(custom.filter((c) => c !== value))} className="px-1 text-xs text-zinc-400 hover:text-zinc-700">×</button>}
        </>
      )}
    </span>
  );
}

// 3D-сборка: рёбра по очереди вдоль оси Z, тянется мышью (поворот), колесо — масштаб.
// Esc выходит из полного экрана и не должен заодно закрывать окно.
let fsExitAt = 0;
const escapeIsForFullscreen = () => !!document.fullscreenElement || Date.now() - fsExitAt < 500;

// Окна «2D виды»: сверху, спереди, сбоку и 3D в одном холсте (scissor).
const VIEW_DEFS = [
  { key: "top", label: "Сверху", dir: [0, 1, 0], up: [0, 0, -1], col: 0, row: 0, w: "x", h: "z" },
  { key: "front", label: "Спереди", dir: [0, 0, 1], up: [0, 1, 0], col: 1, row: 0, w: "x", h: "y" },
  { key: "side", label: "Сбоку", dir: [1, 0, 0], up: [0, 1, 0], col: 0, row: 1, w: "z", h: "y" },
];
const ISO_CELL = { col: 1, row: 1 };

// Превью сборки. Один рендерер на всё время жизни окна, меши пересобираются при смене данных.
// 3D: вращение (мышь), ПКМ/Shift — сдвиг, колесо — масштаб, 2×клик — сброс. Клик по детали — выбрать (onPick).
// «2D виды»: 4 окна; клик работает в каждом. Выбранная деталь оранжевая; isolated — остальные скрыты.
function RibPreview({ ribs, W, L, mode = "3d", selectedKeys = [], isolated = false, onPick }) {
  const selSig = selectedKeys.join("\n");
  const ref = useRef(null);
  const viewRef = useRef(null);
  const S = useRef({});
  const [full, setFull] = useState(false);
  const modeRef = useRef(mode);
  const pickRef = useRef(onPick);
  modeRef.current = mode;
  pickRef.current = onPick;
  useEffect(() => {
    const onChange = () => {
      const on = document.fullscreenElement === ref.current;
      if (!on) fsExitAt = Date.now();
      setFull(on);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else ref.current?.requestFullscreen?.();
  };

  // 1) Сцена, рендерер, камеры, события — один раз.
  useEffect(() => {
    const mount = ref.current;
    if (!mount) return undefined;
    const w0 = mount.clientWidth || 480, h0 = mount.clientHeight || 300;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf1f4f9);
    const persp = new THREE.PerspectiveCamera(34, w0 / h0, 1, 200000);
    const ortho = Object.fromEntries(VIEW_DEFS.map((v) => [v.key, new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400000)]));
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w0, h0, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    // Холст не влияет на раскладку: занимает контейнер целиком (иначе после полного экрана раздувает окно).
    renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
    mount.appendChild(renderer.domElement);
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const d1 = new THREE.DirectionalLight(0xffffff, 0.9);
    d1.position.set(1, 2, 1.5);
    scene.add(d1);
    const group = new THREE.Group();
    scene.add(group);
    const st = S.current;
    Object.assign(st, { scene, persp, ortho, renderer, group, bounds: new THREE.Box3(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 1, 1)), meshes: [] });

    const view = () => viewRef.current;
    // Один квадрант: viewport/scissor в пикселях CSS (setSize с updateStyle=false работает в CSS-пикселях).
    const cell = (col, row, cw, ch) => ({ x: (col * cw) / 2, y: ((1 - row) * ch) / 2, w: cw / 2, h: ch / 2 });
    const fitOrtho = (v, cam, q) => {
      const bx = st.bounds.getSize(new THREE.Vector3());
      const c = st.bounds.getCenter(new THREE.Vector3());
      const ext = { x: bx.x, y: bx.y, z: bx.z };
      let hw = (ext[v.w] / 2) * 1.18 || 1, hh = (ext[v.h] / 2) * 1.18 || 1;
      const aspect = q.w / q.h;
      if (hw / hh < aspect) hw = hh * aspect; else hh = hw / aspect;
      cam.left = -hw; cam.right = hw; cam.top = hh; cam.bottom = -hh;
      const R = Math.max(bx.x, bx.y, bx.z, 1) * 3;
      cam.position.set(c.x + v.dir[0] * R, c.y + v.dir[1] * R, c.z + v.dir[2] * R);
      cam.up.set(...v.up);
      cam.lookAt(c);
      cam.updateProjectionMatrix();
    };
    const placeIso = (aspect) => {
      const { yaw, pitch, dist, tx, ty } = view();
      persp.aspect = aspect;
      persp.updateProjectionMatrix();
      persp.position.set(tx + dist * Math.sin(yaw) * Math.cos(pitch), ty + dist * Math.sin(pitch), dist * Math.cos(yaw) * Math.cos(pitch));
      persp.lookAt(tx, ty, 0);
    };
    const place = () => {
      if (!view()) return;
      const cw = mount.clientWidth, ch = mount.clientHeight;
      if (!cw || !ch) return;
      if (modeRef.current === "views") {
        renderer.setScissorTest(true);
        for (const v of VIEW_DEFS) {
          const q = cell(v.col, v.row, cw, ch);
          fitOrtho(v, ortho[v.key], q);
          renderer.setViewport(q.x, q.y, q.w, q.h);
          renderer.setScissor(q.x, q.y, q.w, q.h);
          renderer.render(scene, ortho[v.key]);
        }
        const q = cell(ISO_CELL.col, ISO_CELL.row, cw, ch);
        placeIso(q.w / q.h);
        renderer.setViewport(q.x, q.y, q.w, q.h);
        renderer.setScissor(q.x, q.y, q.w, q.h);
        renderer.render(scene, persp);
        renderer.setScissorTest(false);
      } else {
        renderer.setScissorTest(false);
        renderer.setViewport(0, 0, cw, ch);
        placeIso(cw / ch);
        renderer.render(scene, persp);
      }
    };
    st.place = place;
    const resize = () => {
      const cw = mount.clientWidth, ch = mount.clientHeight;
      if (!cw || !ch) return;
      renderer.setSize(cw, ch, false);
      place();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    // Какой квадрант и камера под курсором (для выбора детали).
    const camAt = (x, y) => {
      const cw = mount.clientWidth, ch = mount.clientHeight;
      if (modeRef.current !== "views") return { cam: persp, q: { x: 0, y: 0, w: cw, h: ch } };
      const col = x >= cw / 2 ? 1 : 0, row = y >= ch / 2 ? 1 : 0;
      const q = { x: (col * cw) / 2, y: (row * ch) / 2, w: cw / 2, h: ch / 2 };   // y здесь — сверху вниз
      const v = VIEW_DEFS.find((d) => d.col === col && d.row === row);
      return { cam: v ? ortho[v.key] : persp, q };
    };
    const raycaster = new THREE.Raycaster();
    const pick = (e) => {
      const r = renderer.domElement.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      const { cam, q } = camAt(x, y);
      const ndc = new THREE.Vector2(((x - q.x) / q.w) * 2 - 1, -(((y - q.y) / q.h) * 2 - 1));
      raycaster.setFromCamera(ndc, cam);
      const hit = raycaster.intersectObjects(st.meshes.filter((m) => m.visible), false)[0];
      pickRef.current?.(hit ? hit.object.userData.key : null, e.ctrlKey || e.metaKey);
    };

    let drag = null;
    const el = renderer.domElement;
    const down = (e) => { drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, pan: e.button === 2 || e.shiftKey, moved: false, button: e.button }; el.setPointerCapture(e.pointerId); };
    const move = (e) => {
      if (!drag || !view()) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) drag.moved = true;
      if (!drag.moved) return;
      const v = view();
      if (drag.pan) {
        const k = v.dist * 0.0011;
        v.tx -= dx * Math.cos(v.yaw) * k;
        v.ty += dy * k;
      } else {
        v.yaw -= dx * 0.01;
        v.pitch = Math.min(1.55, Math.max(-1.55, v.pitch + dy * 0.01));
      }
      drag.x = e.clientX; drag.y = e.clientY;
      place();
    };
    const up = (e) => {
      if (drag && !drag.moved && drag.button === 0 && !drag.pan) pick(e);
      drag = null;
    };
    const wheel = (e) => {
      e.preventDefault();
      const v = view();
      if (!v) return;
      const size = st.size || 1;
      v.dist = Math.min(size * 200, Math.max(size * 0.01, v.dist * (e.deltaY > 0 ? 1.12 : 0.89)));
      place();
    };
    const dbl = () => { const v = view(); if (!v || !st.defaults) return; Object.assign(v, st.defaults); place(); };
    const menu = (e) => e.preventDefault();
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("dblclick", dbl);
    el.addEventListener("contextmenu", menu);
    return () => {
      ro.disconnect();
      group.traverse((o) => { o.geometry?.dispose(); });
      st.mats?.forEach((m) => m.dispose());
      renderer.dispose();
      mount.removeChild(el);
      S.current = {};
    };
  }, []);

  // 2) Детали: пересборка мешей при смене данных, выбора, изоляции.
  useEffect(() => {
    const st = S.current;
    if (!st.group) return;
    st.group.traverse((o) => { o.geometry?.dispose(); });
    st.mats?.forEach((m) => m.dispose());
    st.group.clear();
    const mats = [new THREE.MeshStandardMaterial({ color: DEFAULT_FIGURE_COLOR_HEX, roughness: 0.6 }), new THREE.MeshStandardMaterial({ color: 0x7aa7f7, roughness: 0.6 })];
    const selSet = new Set(selSig ? selSig.split("\n") : []);
    const selMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5, emissive: 0x7a3d00, emissiveIntensity: 0.35 });
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x0a1f5c, transparent: true, opacity: 0.55 });
    st.mats = [...mats, selMat, edgeMat];
    st.meshes = [];
    for (const rib of ribs) {
      const key = ribKey(rib);
      const shape = new THREE.Shape();
      rib.outline.forEach((p, i) => (i ? shape.lineTo(p.x, p.y) : shape.moveTo(p.x, p.y)));
      shape.closePath();
      (rib.holes || []).forEach((h) => { const path = new THREE.Path(); h.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y))); path.closePath(); shape.holes.push(path); });
      const geo = new THREE.ExtrudeGeometry(shape, { depth: rib.t, bevelEnabled: false });
      const mesh = new THREE.Mesh(geo, selSet.has(key) ? selMat : mats[(rib.index + (rib.kind === "B" ? 1 : 0)) % 2]);
      mesh.userData.key = key;
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), edgeMat));
      mesh.visible = !rib.hidden && !(isolated && selSet.size && !selSet.has(key));
      st.meshes.push(mesh);
      if (rib.kind === "R") {
        // Кольцо: контур в плоскости XZ, толщина вверх, закрутка вокруг вертикали.
        const holder = new THREE.Group();
        mesh.rotation.x = -Math.PI / 2;
        holder.add(mesh);
        holder.position.set(0, rib.y, 0);
        holder.rotation.y = rib.twist;
        holder.visible = mesh.visible;
        st.group.add(holder);
        continue;
      }
      if (rib.kind === "P") {
        // Плита: контур в плоскости XZ (ось y контура — к −z), толщина вверх от пола.
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(-L / 2, 0, W / 2);
        st.group.add(mesh);
        continue;
      }
      if (rib.kind === "B") {
        // Поперечное ребро: контур в плоскости (u, y), толщина вдоль x; y0 — высота нулевой линии контура (шипы под ней).
        mesh.rotation.y = -Math.PI / 2;
        mesh.position.set(rib.x + rib.t - L / 2, rib.y0 || 0, -W / 2);
      } else mesh.position.set(-L / 2, 0, rib.z - W / 2);
      st.group.add(mesh);
    }
    // Габарит сцены — по всем деталям (скрытые тоже), чтобы кадр не прыгал при изоляции.
    st.group.visible = true;
    const all = new THREE.Box3();
    st.group.children.forEach((c) => { const v = c.visible; c.visible = true; c.updateMatrixWorld(true); all.expandByObject(c); c.visible = v; });
    if (!all.isEmpty()) st.bounds = all;
    const size = Math.max(W, L, ...ribs.map((r) => r.height), 1);
    const cy = Math.max(...ribs.map((r) => r.height), 1) / 2;
    st.size = size;
    st.defaults = { yaw: -0.7, pitch: 0.45, dist: size * 2.8, tx: 0, ty: cy };
    if (!viewRef.current) viewRef.current = { ...st.defaults };
    st.place?.();
  }, [ribs, W, L, selSig, isolated]);

  // Режим (3D / 2D виды) меняет раскладку холста.
  useEffect(() => { S.current.place?.(); }, [mode]);

  return (
    <div ref={ref} className={`relative w-full cursor-pointer overflow-hidden rounded-md border border-zinc-200 bg-[#f1f4f9] [&:fullscreen]:h-screen [&:fullscreen]:w-screen [&:fullscreen]:rounded-none ${mode === "views" ? "h-[380px]" : "h-[300px]"}`}>
      {document.fullscreenEnabled !== false && (
        <button type="button" onClick={toggleFull} title={full ? tr("Выйти из полного экрана (Esc)") : tr("На весь экран")} className="absolute right-2 top-2 z-10 rounded-md border border-zinc-200 bg-white/90 p-1.5 text-zinc-600 hover:text-zinc-900">
          {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
      )}
      {mode === "views" && (
        <>
          <div className="pointer-events-none absolute left-1/2 top-0 z-[5] h-full w-px bg-zinc-300" />
          <div className="pointer-events-none absolute left-0 top-1/2 z-[5] h-px w-full bg-zinc-300" />
          {[["Сверху", "left-2 top-1.5"], ["Спереди", "left-[calc(50%+8px)] top-1.5"], ["Сбоку", "left-2 top-[calc(50%+6px)]"], ["3D", "left-[calc(50%+8px)] top-[calc(50%+6px)]"]].map(([label, pos]) => (
            <span key={label} className={`pointer-events-none absolute z-[5] rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 ${pos}`}>{tr(label)}</span>
          ))}
        </>
      )}
      <div className="pointer-events-none absolute bottom-2 left-2 z-10 rounded bg-white/80 px-2 py-0.5 text-[10px] text-zinc-500">{tr("Клик — выбрать деталь, Ctrl+клик — несколько · Вращать · ПКМ/Shift — сдвиг · колесо — масштаб · 2×клик — сброс")}</div>
    </div>
  );
}

// Окно «Форма из панелей»: выбрали форму — задали размеры — «Создать».
// Толщина, зазор, отверстия и допуск — в «Дополнительно» с готовыми значениями.
// Каждая панель ляжет на лист отдельной фигурой (дальше — раскладка и экспорт).
export default function RibFormDialog({ open, onOpenChange, onCreate, initial = null, workPlane, onPen, penActive = false, previousCount = 0, resume = false, sheetRegions = null, readOnly = false, drawPending = false, onApplyDrawing = null, onSaveModel = null, focusKey = null, direct = false, lastMeta = null }) {
  const [form, setForm] = useState("drop");
  // Сначала — только список типов; выбрали тип — раскрываются параметры и превью. null — тип ещё не выбран.
  const [chosen, setChosen] = useState(null);
  const [listOpen, setListOpen] = useState(false);
  const [vals, setVals] = useState({});
  const [more, setMore] = useState(false);
  // Свои толщины материала — общие для всех форм и строк, хранятся в учётной записи.
  const [customT, setCustomT] = useAccountState("dxf.customThickness", [], (v) => Array.isArray(v) && v.every((n) => typeof n === "number" && n > 0));
  // Клетка: что задано рукой по каждой оси — общий размер или размер ячейки (второе считается).
  const [crateSrc, setCrateSrc] = useState({ x: "total", z: "total" });
  // Оптимизация раскладки: вложение малых деталей в большие и номера на деталях.
  const [nest, setNest] = useState(true);
  // Номер по порядку — надпись листа на детали («Текст»), в DXF/PLT не попадает; прорезей на деталях нет.
  const [numbers, setNumbers] = useState(true);
  // Повторное «Создать» заменяет детали, созданные ранее (иначе получатся дубли).
  const [replace, setReplace] = useState(true);
  // Просмотр и правка отдельных деталей готового проекта: 3D / 2D виды, выбранная деталь, изоляция, правки.
  const [viewMode, setViewMode] = useState("3d");
  const [selKeys, setSelKeys] = useState([]);                       // выбранные детали (Ctrl+клик — несколько)
  const selKey = selKeys.length === 1 ? selKeys[0] : null;
  const setSelKey = (k) => setSelKeys(k ? [k] : []);
  const [isolated, setIsolated] = useState(false);
  const [lastForm, setLastForm] = useState(null);   // тип последней созданной на листе конструкции
  const [syncInfo, setSyncInfo] = useState(null);   // итог синхронизации с листом: удалено/изменено/посторонние
  const syncedRef = useRef(false);
  const pendingOv = useRef(null);
  const [meshData, setMeshData] = useState(null);   // загруженная 3D-модель (STL/OBJ) для типа «Своя 3D модель»
  const [meshErr, setMeshErr] = useState("");
  const [meshNote, setMeshNote] = useState("");
  const meshFile = useRef(null);
  const pendingFocus = useRef(null);   // деталь, на которую открыли конструктор: выделяется после синхронизации
  const [overrides, setOverrides] = useState({});   // { [ключ детали]: { deleted, hidden, trimL, trimR } }
  // Параметры от AI: форма и размеры подставляются при открытии.
  useEffect(() => {
    if (!open || !initial) return;
    setForm(initial.form);
    setChosen(initial.form);
    const p = initial.params || {};
    setCrateSrc({ x: p.cx > 0 && !(p.L > 0) ? "cell" : "total", z: p.cz > 0 && !(p.W > 0) ? "cell" : "total" });
    setVals(Object.fromEntries(Object.entries(initial.params || {}).map(([k, v]) => [`${initial.form}.${k}`, String(v)])));
    if (initial.mesh) { try { setMeshData(decodeMesh(initial.mesh)); } catch { setMeshErr(tr("Не удалось прочитать сохранённую 3D-модель.")); } }
    if (initial.src) setCrateSrc(initial.src);
    if (typeof initial.numbers === "boolean") setNumbers(initial.numbers);
    if (typeof initial.nest === "boolean") setNest(initial.nest);
    // Правки деталей сохранённой модели: сброс по смене параметров ([sig]) их не должен стирать.
    pendingOv.current = initial.overrides && Object.keys(initial.overrides).length ? initial.overrides : null;
    setOverrides(pendingOv.current || {});
    if (pendingOv.current) setTimeout(() => { pendingOv.current = null; }, 400);
  }, [open, initial]);
  // 3D-конструктор всегда открывается на экране выбора типа («+ Фигура» и кнопка «3D конструктор» в шапке).
  useEffect(() => { if (open && !initial) { setChosen(null); setListOpen(false); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // Возврат из листа («3D конструктор»): параметры и тип берутся с деталей листа (переживают перезагрузку).
  // Если открыли на конкретной детали — экран выбора типа пропускается, деталь выделится в модели.
  useEffect(() => {
    if (!open || !resume || !lastMeta) return;
    setLastForm(lastMeta.form);
    setVals((v) => ({ ...v, ...Object.fromEntries(Object.entries(lastMeta.vals || {}).map(([k, x]) => [`${lastMeta.form}.${k}`, String(x)])) }));
    if (lastMeta.src) setCrateSrc(lastMeta.src);
    if (lastMeta.meshKey) getMesh(lastMeta.meshKey).then((m) => { if (m) setMeshData(m); else setMeshErr(tr("Исходный 3D-файл не найден в этом браузере: загрузите его заново (детали на листе остаются).")); });
    if (typeof lastMeta.numbers === "boolean") setNumbers(lastMeta.numbers);
    if (focusKey) pendingFocus.current = focusKey;
    if (focusKey || direct) { setForm(lastMeta.form); setChosen(lastMeta.form); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // AI-помощник внутри окна: подставляет тип и размеры из ответа (rib_form) и умеет откатить.
  const [aiOpen, setAiOpen] = useState(false);
  const aiCurrent = () => ({
    form: chosen ? form : null,
    params: chosen ? Object.fromEntries(Object.entries(vals).filter(([k]) => k.startsWith(`${form}.`)).map(([k, x]) => [k.slice(form.length + 1), x])) : {},
    sheetHasModel: previousCount > 0,
  });
  const [autoCreate, setAutoCreate] = useState(false);   // AI попросили дать развёртку: после подстановки детали создаются на листе
  const aiApply = ({ form: f, params, unfold }) => {
    const before = { chosen, form, vals, crateSrc, overrides };
    setForm(f); setChosen(f); setListOpen(false);
    setCrateSrc({ x: params.cx > 0 && !(params.L > 0) ? "cell" : "total", z: params.cz > 0 && !(params.W > 0) ? "cell" : "total" });
    setVals((v) => ({ ...Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith(`${f}.`))), ...Object.fromEntries(Object.entries(params).map(([k, x]) => [`${f}.${k}`, String(x)])) }));
    if (unfold && !readOnly) setAutoCreate(true);
    return before;
  };
  const aiUndo = (b) => { setForm(b.form); setChosen(b.chosen); setVals(b.vals); setCrateSrc(b.crateSrc); pendingOv.current = b.overrides || null; };
  const importMesh = async (file) => {
    setMeshErr("");
    if (!file) return;
    if (!readOnly) { setForm("mesh"); setChosen("mesh"); setListOpen(false); }
    try {
      const m = await readMeshFile(file);
      setMeshData(m);
      putMesh(meshKey(m), m);
      // Подбор по форме файла: плоская модель (плита, накладка, логотип) режется слоями по толщине материала,
      // объёмная — стоячими панелями. Размер — как в файле (если он в миллиметрах).
      const b = meshBounds(m), big = Math.max(...b.size) || 1;
      const thin = b.size.indexOf(Math.min(...b.size));
      const t = Number(evalNumber(get("t", 6))) || 6;
      const patch = {};
      if (big >= 5) patch["mesh.S"] = String(Math.round(big * 10) / 10);
      if (b.size[thin] / big < 0.3) {
        const H = b.size[thin] * (big >= 5 ? 1 : 600 / big);
        patch["mesh.up"] = String(thin + 1);
        patch["mesh.dir"] = "0";
        patch["mesh.n"] = String(Math.min(200, Math.max(2, Math.floor(H / t + 1e-6))));
        setMeshNote(tr("Модель плоская: выбраны горизонтальные слои по толщине материала. Число слоёв можно поменять."));
      } else setMeshNote("");
      setVals((v) => ({ ...v, ...patch }));
    } catch (e) { setMeshErr(tr(e.message || "Не удалось прочитать файл.")); }
  };
  const [dragOver, setDragOver] = useState(false);
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  const onDragOver = (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setDragOver(true); };
  const onDrop = (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); setDragOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f) importMesh(f);
  };
  // Ctrl+V: файл, скопированный в проводнике (вне полей ввода), загружается как 3D-модель.
  const importRef = useRef(null);
  importRef.current = importMesh;
  useEffect(() => {
    if (!open) return undefined;
    const onPaste = (e) => {
      const t = e.target, tag = (t?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || t?.isContentEditable) return;
      const f = [...(e.clipboardData?.files || [])][0];
      if (!f) return;
      e.preventDefault();
      importRef.current?.(f);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open]);
  const spec = RIB_FORMS.find((f) => f.id === form);
  const all = ribFields(spec);
  const main = spec.fields;
  // У клетки толщина решётки и внешнего контура выбираются отдельно (могут быть разные материалы) — они на виду.
  const extra = all.filter(([k]) => !main.some(([m]) => m === k) && !(spec.family === "crate" && (k === "tw" || k === "outer")) && !(spec.family === "tenon" && k === "tb") && !(spec.family === "mesh" && (k === "up" || k === "dir" || k === "nb")));
  const get = (k, def) => vals[`${form}.${k}`] ?? String(spec.defaults?.[k] ?? def);
  const set = (k, value) => setVals((v) => ({ ...v, [`${form}.${k}`]: value }));
  const isCrate = spec.family === "crate";
  const isTenon = spec.family === "tenon";
  const isMesh = spec.family === "mesh";
  const parsed = useMemo(() => {
    const v = {};
    for (const [k, , def, o] of all) {
      const n = evalNumber(get(k, def));
      v[k] = Number.isFinite(n) ? n : NaN;
      if (o?.integer && !Number.isInteger(v[k])) v[k] = NaN;
    }
    if (isCrate) {
      // Общий размер = n·ячейка + (n+1)·толщина: что не задано рукой, то считается.
      for (const [n, total, cell, src] of [["nx", "L", "cx", crateSrc.x], ["nz", "W", "cz", crateSrc.z]]) {
        if (src === "total") v[cell] = crateCellOf(v[total], v[n], v);
        else v[total] = crateSpan(v[n], v[cell], v);
      }
    }
    return v;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vals, form, crateSrc]);
  const error = validateRibs(form, parsed, { mesh: meshData });
  const built = useMemo(() => {
    if (error) return null;
    const b = buildRibs(form, parsed, { mesh: meshData });
    return { ...b, ribs: b.ribs.map((r) => ({ ...r, t: r.t ?? parsed.t })) };
  }, [error, form, parsed, meshData]);
  // Габарит для превью и названия: у клетки считается от ячеек, у своей модели — от срезов, у остальных берётся из полей.
  const dims = isMesh && built ? built.dims : isCrate && !error ? crateDims(parsed) : { W: parsed.W ?? parsed.D, L: parsed.L ?? parsed.D };
  // Правки деталей сбрасываются при любой смене формы/размеров: номера и геометрия деталей уже другие.
  const sig = JSON.stringify([form, parsed]);
  useEffect(() => { setOverrides(pendingOv.current || {}); pendingOv.current = null; setSelKey(null); setIsolated(false); setSyncInfo(null); }, [sig]);
  // Возврат к конструктору («Форма»): сравниваем детали на листе с моделью. Что удалили или изменили в «Рисовании» /
  // «2D модель» — переносим в модель (один раз за открытие; после смены размеров правки сбрасываются).
  useEffect(() => { if (!open) { syncedRef.current = false; setSyncInfo(null); } }, [open]);
  useEffect(() => { syncedRef.current = false; }, [chosen, sheetRegions]);
  useEffect(() => {
    // Только для того типа, что создавался (другой тип не соответствует деталям на листе), и только если хоть одна деталь нашлась.
    if (!open || !resume || syncedRef.current || !chosen || chosen !== lastForm || !built || !sheetRegions) return;
    syncedRef.current = true;
    const tagged = sheetRegions.filter((r) => r.ribKey);
    const res = syncRibsWithSheet(built.ribs, tagged.length ? tagged : sheetRegions);
    if (res.deleted >= built.ribs.length) return;   // на листе нет деталей этой модели
    setOverrides(res.overrides);
    setSyncInfo(res);
    if (pendingFocus.current) { setSelKey(pendingFocus.current); pendingFocus.current = null; }
  }, [open, resume, chosen, lastForm, built, sheetRegions]);
  const edited = useMemo(() => (built ? applyRibOverrides(built.ribs, overrides) : null), [built, overrides]);
  const finalRibs = edited?.ribs ?? null;
  const sel = finalRibs?.find((r) => ribKey(r) === selKey) ?? null;
  const deleteSelected = () => {
    if (!selKeys.length) return;
    setOverrides((o) => { const n = { ...o }; for (const k of selKeys) n[k] = { ...n[k], deleted: true }; return n; });
    setSelKeys([]); setIsolated(false);
  };
  const delRef = useRef(null);
  delRef.current = deleteSelected;
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== "Delete" || readOnly) return;
      const t = e.target, tag = (t?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || t?.isContentEditable) return;
      e.preventDefault(); e.stopPropagation();
      delRef.current?.();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, readOnly]);
  const setOv = (key, patch) => setOverrides((o) => ({ ...o, [key]: { ...o[key], ...patch } }));
  const summary = useMemo(() => {
    if (!finalRibs) return null;
    const contours = finalRibs.map(ribContour);
    const withNest = ribSummary(contours, workPlane, { nest });
    // Что даёт вложение, если оно включено: листов без него.
    return { ...withNest, sheetsFlat: nest ? ribSummary(contours, workPlane, { nest: false }).sheets : withNest.sheets };
  }, [finalRibs, workPlane, nest]);

  const typeList = (
    <div className="space-y-3">
      {RIB_GROUPS.map((g) => (
        <div key={g}>
          <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-zinc-400">{tr(g)}</div>
          <div className="flex flex-wrap gap-1.5">
            {RIB_FORMS.filter((f) => f.group === g).map((f) => (
              <button key={f.id} type="button" onClick={() => { setForm(f.id); setChosen(f.id); setListOpen(false); }} title={lastForm === f.id ? tr("Последняя созданная на листе конструкция") : undefined} className={`rounded-md border px-2 py-1 text-xs ${chosen === f.id ? "border-zinc-900 bg-zinc-900 text-white" : lastForm === f.id ? "border-blue-500 bg-blue-50 text-blue-800" : "border-zinc-200 text-zinc-600 hover:border-zinc-300"}`}>{tr(f.label)}{lastForm === f.id && chosen !== f.id ? " ●" : ""}</button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );

  // Сколько деталей на листе соответствует модели: помеченные (набор) или найденные по форме при возврате.
  const prevCount = Math.max(previousCount, syncInfo?.figIds?.length || 0);
  const modelName = !built ? "" : isMesh ? `${meshData?.name ? meshData.name.replace(/\.[^.]+$/, "") : tr(spec.label)} · ${parsed.S} · ${parsed.n}` : isTenon ? `${tr(spec.label)} ${parsed.L}×${parsed.W}×${parsed.H} · ${parsed.n}` : isCrate ? `${tr(spec.label)} ${parsed.nx}×${parsed.nz} · ${dims.L}×${dims.W}×${parsed.H}` : `${tr(spec.label)} ${parsed.W ?? parsed.D}×${parsed.L ?? parsed.H}`;
  const snapshot = () => ({ name: modelName, form, vals: Object.fromEntries(Object.entries(vals).filter(([k]) => k.startsWith(`${form}.`)).map(([k, x]) => [k.slice(form.length + 1), x])), src: crateSrc, numbers, nest, overrides, count: finalRibs?.length || 0, ...(isMesh && meshData ? { mesh: encodeMesh(meshData) } : {}) });
  const create = () => {
    if (!built || !finalRibs?.length) return;
    const name = modelName;
    onCreate(finalRibs.map((r) => ({ name: ribName(r, built.total, built.totalCross), contour: ribContour(r), t: r.t, key: ribKey(r), label: String(finalRibs.indexOf(r) + 1), spot: numbers ? labelSpot(ribContour(r)) : null })), name, { nest, replace: replace && prevCount > 0, removeFigIds: syncInfo?.figIds || [], meta: { form, vals: Object.fromEntries(Object.entries(vals).filter(([k]) => k.startsWith(`${form}.`)).map(([k, x]) => [k.slice(form.length + 1), x])), src: crateSrc, numbers, meshKey: isMesh && meshData ? meshKey(meshData) : undefined } });
    setLastForm(form);
    onOpenChange(false);
  };
  useEffect(() => {
    if (!autoCreate) return;
    setAutoCreate(false);
    if (built && finalRibs?.length) create();
  }, [autoCreate]); // eslint-disable-line react-hooks/exhaustive-deps
  const unit = (k) => (["k", "p", "e", "nCross", "holes", "nx", "nz", "outer", "n"].includes(k) ? "" : k === "tw" ? "°" : tr("мм"));
  // У клетки одно из пары «общий размер / ячейка» по оси считается: показываем результат, ввод в поле делает его заданным.
  const CRATE_AXIS = { L: ["x", "total"], cx: ["x", "cell"], W: ["z", "total"], cz: ["z", "cell"] };
  const derivedKey = (k) => isCrate && CRATE_AXIS[k] && crateSrc[CRATE_AXIS[k][0]] !== CRATE_AXIS[k][1];
  const fmt = (x) => (Number.isFinite(x) ? String(Math.round(x * 100) / 100) : "");
  // Не компонент, а функция: компонент, объявленный внутри окна, пересоздаётся при каждой перерисовке и теряет фокус.
  const field = (f) => (
    <label key={f[0]} className="flex items-center justify-between gap-3 text-xs text-zinc-600">
      {tr(f[1])}
      <span className="flex items-center gap-1">
        <DraftInput
          value={derivedKey(f[0]) ? fmt(parsed[f[0]]) : get(f[0], f[2])}
          title={derivedKey(f[0]) ? tr("Считается из остальных размеров; введите своё значение, чтобы задать вручную") : undefined}
          onCommit={(value) => {
            set(f[0], value);
            if (isCrate && CRATE_AXIS[f[0]]) setCrateSrc((s) => ({ ...s, [CRATE_AXIS[f[0]][0]]: CRATE_AXIS[f[0]][1] }));
          }}
          className={`w-20 rounded-md border border-zinc-300 px-2 py-1 text-right font-mono text-sm focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600 ${derivedKey(f[0]) ? "bg-zinc-50 text-zinc-500" : ""}`}
        />
        <span className="w-5 text-zinc-400">{unit(f[0])}</span>
      </span>
    </label>
  );
  const thickness = all.find(([k]) => k === "t");
  const isRings = spec.family === "rings";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl" onDragOver={onDragOver} onDragLeave={(e) => { if (e.currentTarget === e.target) setDragOver(false); }} onDrop={onDrop} onEscapeKeyDown={(e) => { if (escapeIsForFullscreen() || e.target?.dataset?.draft) e.preventDefault(); }}>
        {dragOver && <div className="pointer-events-none absolute inset-2 z-50 flex items-center justify-center rounded-lg border-2 border-dashed border-blue-500 bg-blue-50/80 text-sm font-medium text-blue-800">{tr("Отпустите файл 3D-модели (STL / OBJ / 3MF)")}</div>}
        <DialogHeader className="flex-row items-center justify-between space-y-0 pr-8">
          <DialogTitle>{tr("Форма из панелей")}</DialogTitle>
          <div className="flex items-center gap-1.5">
          <Button type="button" size="sm" variant={aiOpen ? "default" : "outline"} className="h-7 gap-1 px-2 text-xs" onClick={() => setAiOpen((v) => !v)} title={tr("AI помощник: покажите образец и напишите, что изменить — он подберёт тип и размеры")}>
            <Sparkles className="h-3.5 w-3.5 text-amber-500" />{tr("AI помощник")}
          </Button>
          {onPen && (
            <Button type="button" size="icon" variant={penActive ? "default" : "outline"} className="h-7 w-7" onClick={onPen} title={tr("Перо: обвести деталь на экране для скриншота (Esc — закрыть)")}>
              <Highlighter className="h-3.5 w-3.5" />
            </Button>
          )}
          </div>
        </DialogHeader>
        {aiOpen && <RibAiHelper current={aiCurrent()} onApply={aiApply} onUndoTo={aiUndo} onClose={() => setAiOpen(false)} />}
        {!chosen ? (
          <div className="space-y-3">
            <p className="text-xs text-zinc-500">{tr("Выберите тип конструкции — затем откроются размеры, материал и 3D-превью.")}</p>
            {lastForm && resume && <p className="text-xs text-blue-700">{tr("● — последняя конструкция на листе. Выберите её, чтобы вернуться к параметрам: правки деталей на листе будут учтены.")}</p>}
            {typeList}
          </div>
        ) : (
        <div className="grid gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
          <div className="space-y-3">
            <div className="space-y-2">
              <button type="button" onClick={() => { setChosen(null); setListOpen(false); }} className="text-xs text-blue-700 hover:underline">{tr("← К началу (выбор типа)")}</button>
              <button type="button" onClick={() => setListOpen((v) => !v)} className="flex w-full items-center justify-between gap-2 rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-left text-sm hover:border-zinc-400">
                <span><span className="text-xs text-zinc-400">{tr("Тип")}: </span><span className="font-medium text-zinc-900">{tr(spec.label)}</span></span>
                <span className="text-xs text-zinc-400">{listOpen ? "▴" : "▾"}</span>
              </button>
              {listOpen && typeList}
            </div>
            {isMesh && (
              <div className="space-y-1.5 border-t border-zinc-100 pt-3 text-xs">
                <input ref={meshFile} type="file" className="hidden" onChange={(e) => { importMesh(e.target.files?.[0]); e.target.value = ""; }} />
                <Button type="button" size="sm" variant={meshData ? "outline" : "default"} className="w-full" onClick={() => meshFile.current?.click()}>{meshData ? tr("Заменить файл (STL / OBJ / 3MF)") : tr("Загрузить 3D-файл (STL / OBJ / 3MF)")}</Button>
                {meshData && (() => { const b = meshBounds(meshData); return <div className="text-zinc-500">{meshData.name || tr("Модель")}: {tr("треугольников")} {meshData.idx.length / 3}, {tr("размер файла")} {b.size.map((x) => Math.round(x * 10) / 10).join(" × ")}</div>; })()}
                {!meshData && <div className="rounded border border-dashed border-zinc-300 px-2 py-2 text-center text-zinc-500">{tr("Перетащите файл сюда, выберите кнопкой или вставьте Ctrl+V (STL, OBJ, 3MF)")}</div>}
                {meshErr && <div className="text-red-600">{meshErr}</div>}
                <label className="flex items-center justify-between gap-2 text-zinc-600">{tr("Вертикаль модели")}
                  <select className="rounded border border-zinc-300 px-1 py-0.5" value={get("up", 3)} onChange={(e) => set("up", e.target.value)}>
                    <option value="1">X</option><option value="2">Y</option><option value="3">Z</option>
                  </select>
                </label>
                <label className="flex items-center justify-between gap-2 text-zinc-600">{tr("Как резать")}
                  <select className="w-40 rounded border border-zinc-300 px-1 py-0.5" value={get("dir", 1)} onChange={(e) => set("dir", e.target.value)}>
                    <option value="1">{tr("Панели вдоль 1-й оси")}</option>
                    <option value="2">{tr("Панели вдоль 2-й оси")}</option>
                    <option value="0">{tr("Горизонтальные слои")}</option>
                    <option value="3">{tr("Вафельная сетка (в обе стороны)")}</option>
                  </select>
                </label>
                {String(get("dir", 1)) === "3" && (
                  <>
                    {field(ribFields(spec).find(([k]) => k === "nb"))}
                    <div className="rounded bg-blue-50 px-2 py-1 text-blue-800">{tr("Срезы идут в двух направлениях и вставляются друг в друга пазами до середины: у продольных паз сверху, у поперечных снизу. «Число срезов» — продольные, «Срезов поперёк» — поперечные. Допуск паза — в «Дополнительно».")}</div>
                    {built?.slotFailed > 0 && <div className="text-amber-700">{tr("У {0} деталей пазы не удалось вырезать: модель с самопересечениями. Упростите модель или измените число срезов.", built.slotFailed)}</div>}
                  </>
                )}
                {meshNote && <div className="rounded bg-blue-50 px-2 py-1 text-blue-800">{meshNote}</div>}
                {meshData && String(get("dir", 1)) === "0" && (
                  <Button type="button" size="sm" variant="outline" className="w-full" onClick={() => {
                    const mm = meshDims(meshData, parsed);
                    set("n", String(Math.min(200, Math.max(2, Math.floor(mm.H / (parsed.t || 6) + 1e-6)))));
                  }}>{tr("Число слоёв по толщине материала")}</Button>
                )}
              </div>
            )}
            <div className="space-y-1.5 border-t border-zinc-100 pt-3">
              {main.map((f) => field(f))}
            </div>
            {thickness && (
              <div className="flex items-center justify-between gap-2 text-xs text-zinc-600">
                {isCrate ? tr("Решётка, мм") : isTenon ? tr("Рёбра (папа), мм") : tr("Материал, мм")}
                <ThicknessSelect value={parsed.t} onPick={(m) => set("t", String(m))} custom={customT} onCustom={setCustomT} />
              </div>
            )}
            {isTenon && (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs text-zinc-600">
                  {tr("Плита (мама), мм")}
                  <ThicknessSelect value={parsed.tb} onPick={(m) => set("tb", String(m))} custom={customT} onCustom={setCustomT} />
                </div>
                <p className="text-[11px] text-zinc-400">{tr("Шип длиной в толщину плиты проходит сквозь паз заподлицо. Плита и рёбра — разные детали (раскрой раздельный), толщины выбираются отдельно.")}</p>
              </div>
            )}
            {isCrate && (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs text-zinc-600">
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={get("outer", 1) !== "0"} onChange={(e) => set("outer", e.target.checked ? "1" : "0")} />
                    {tr("Внешний контур, мм")}
                  </label>
                  <ThicknessSelect value={parsed.tw} onPick={(m) => set("tw", String(m))} custom={customT} onCustom={setCustomT} disabled={get("outer", 1) === "0"} />
                </div>
                <p className="text-[11px] text-zinc-400">{tr("Толщина решётки и внешнего контура выбирается отдельно: они могут быть из разных материалов и раскраиваются на разных листах.")}</p>
              </div>
            )}
            <button type="button" onClick={() => setMore(!more)} className="text-xs text-blue-700 hover:underline">{more ? tr("Скрыть дополнительные") : tr("Дополнительно")}</button>
            {more && (
              <div className="space-y-1.5">
                {extra.map((f) => (f[0] === "outer" ? (
                  <label key="outer" className="flex items-center justify-between gap-3 text-xs text-zinc-600">
                    {tr("Внешние стенки")}
                    <input type="checkbox" checked={get("outer", 1) !== "0"} onChange={(e) => set("outer", e.target.checked ? "1" : "0")} />
                  </label>
                ) : field(f)))}
              </div>
            )}
          </div>
          <div className="min-w-0 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-md border border-zinc-200 p-0.5 text-xs">
                {[["3d", "3D"], ["views", "2D виды"]].map(([id, label]) => (
                  <button key={id} type="button" onClick={() => setViewMode(id)} className={`rounded px-2 py-0.5 ${viewMode === id ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"}`}>{tr(label)}</button>
                ))}
              </div>
              <span className="text-[11px] text-zinc-400">{tr("Клик по детали — выбрать, изолировать, править")}</span>
            </div>
            {built ? (
              <RibPreview ribs={finalRibs} W={dims.W} L={dims.L} mode={viewMode} selectedKeys={selKeys} isolated={isolated} onPick={(key, add) => { if (add) { if (key) setSelKeys((a) => (a.includes(key) ? a.filter((x) => x !== key) : [...a, key])); return; } setSelKey(key); if (!key) setIsolated(false); }} />
            ) : <div className="flex h-[300px] items-center justify-center rounded-md border border-dashed border-zinc-300 px-4 text-center text-xs text-destructive">{error}</div>}
            {selKeys.length > 1 && (
              <div className="space-y-1.5 rounded-md border border-amber-300 bg-amber-50/70 px-2.5 py-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-zinc-800">{tr("Выбрано деталей")}: {selKeys.length}</span>
                  <button type="button" title={tr("Снять выбор")} onClick={() => { setSelKeys([]); setIsolated(false); }} className="text-zinc-400 hover:text-zinc-700">✕</button>
                </div>
                <div className="text-zinc-500">{tr("Ctrl+клик — добавить или убрать деталь. Delete — удалить выбранные.")}</div>
                <div className="flex flex-wrap gap-1.5">
                  <Button type="button" size="sm" variant={isolated ? "default" : "outline"} className="h-7 px-2 text-xs" onClick={() => setIsolated((v) => !v)}>{isolated ? tr("Показать все") : tr("Изолировать")}</Button>
                  <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setOverrides((o) => { const n = { ...o }; for (const k of selKeys) n[k] = { ...n[k], hidden: true }; return n; })}>{tr("Скрыть")}</Button>
                  <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs text-red-600" onClick={deleteSelected}>{tr("Удалить")} ({selKeys.length})</Button>
                </div>
              </div>
            )}
            {sel && (
              <div className="space-y-1.5 rounded-md border border-amber-300 bg-amber-50/70 px-2.5 py-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-zinc-800">{ribName(sel, built.total, built.totalCross)}</span>
                  <button type="button" title={tr("Снять выбор")} onClick={() => { setSelKey(null); setIsolated(false); }} className="text-zinc-400 hover:text-zinc-700">✕</button>
                </div>
                <div className="text-zinc-500">
                  {(() => { const b = ribBounds(sel); return `${fmt(b.maxX - b.minX)}×${fmt(b.maxY - b.minY)} ${tr("мм")}`; })()} · {tr("толщина")} {sel.t} {tr("мм")}{sel.group ? ` · ${tr(sel.group)}` : ""}
                  {sel.edited ? ` · ${tr("изменена на листе")}` : ""}{sel.trim ? ` · ${tr("обрезано")}: ${fmt(sel.trim.left)} / ${fmt(sel.trim.right)} ${tr("мм")}` : ""}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button type="button" size="sm" variant={isolated ? "default" : "outline"} className="h-7 px-2 text-xs" onClick={() => setIsolated((v) => !v)}>{isolated ? tr("Показать все") : tr("Изолировать")}</Button>
                  <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setOv(selKey, { hidden: !sel.hidden })}>{sel.hidden ? tr("Показать") : tr("Скрыть")}</Button>
                  <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs text-red-600" onClick={() => { setOv(selKey, { deleted: true }); setSelKey(null); setIsolated(false); }}>{tr("Удалить")}</Button>
                </div>
                {(sel.kind === "A" || sel.kind === "B") && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-zinc-600">{tr("Обрезать, мм")}:</span>
                    {[["trimL", "слева"], ["trimR", "справа"]].map(([k, label]) => (
                      <label key={k} className="flex items-center gap-1 text-zinc-500">
                        {tr(label)}
                        <DraftInput value={String(overrides[selKey]?.[k] ?? 0)} onCommit={(v) => { const n = evalNumber(v); setOv(selKey, { [k]: Number.isFinite(n) && n > 0 ? n : 0 }); }}
                          className="w-14 rounded-md border border-zinc-300 px-1.5 py-0.5 text-right font-mono text-xs focus:border-blue-600 focus:outline-none" />
                      </label>
                    ))}
                  </div>
                )}
                {edited?.errors.includes(selKey) && <div className="text-destructive">{tr("Обрезка больше самой детали — не применена")}</div>}
                {overrides[selKey] && <button type="button" className="text-blue-700 hover:underline" onClick={() => setOverrides((o) => { const n = { ...o }; delete n[selKey]; return n; })}>{tr("Сбросить правки детали")}</button>}
              </div>
            )}
            {syncInfo && (syncInfo.deleted + syncInfo.edited > 0 || syncInfo.extras > 0) && (
              <div className="space-y-0.5 rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs text-blue-900">
                {syncInfo.deleted + syncInfo.edited > 0 && <div>{tr("С листом синхронизировано: удалено деталей {0}, изменено {1}.", syncInfo.deleted, syncInfo.edited)}</div>}
                {syncInfo.extras > 0 && <div className="text-blue-700">{tr("На листе контуров, не относящихся к модели: {0} — они остаются на листе.", syncInfo.extras)}</div>}
                {syncInfo.deleted + syncInfo.edited > 0 && <button type="button" className="text-blue-700 underline" onClick={() => { setOverrides({}); setSelKey(null); setIsolated(false); }}>{tr("Вернуть исходную модель")}</button>}
              </div>
            )}
            {(edited?.deleted > 0 || finalRibs?.some((r) => r.hidden)) && (
              <div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
                <span>{edited.deleted > 0 ? `${tr("Удалено деталей")}: ${edited.deleted}` : ""}{edited.deleted > 0 && finalRibs.some((r) => r.hidden) ? " · " : ""}{finalRibs.some((r) => r.hidden) ? `${tr("скрыто")}: ${finalRibs.filter((r) => r.hidden).length}` : ""}</span>
                <button type="button" className="text-blue-700 hover:underline" onClick={() => { setOverrides({}); setSelKey(null); setIsolated(false); }}>{tr("Вернуть всё")}</button>
              </div>
            )}
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-700">
              {isRings && (
                <label className="flex items-center gap-1.5"><input type="checkbox" checked={nest} onChange={(e) => setNest(e.target.checked)} />{tr("Вкладывать малые детали в большие")}</label>
              )}
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={numbers} onChange={(e) => setNumbers(e.target.checked)} />{tr("Номера деталей на листе (надпись, в экспорт не идёт)")}</label>
            </div>
            {summary && (
              <div className="space-y-1 rounded-md bg-zinc-50 px-2.5 py-1.5 text-xs text-zinc-600">
                <div>{tr("Деталей: {0} · материал {1} м² · листов: {2}", summary.count, summary.areaM2, summary.sheets)}</div>
                {summary.groups?.length > 1 && summary.groups.map((g) => (
                  <div key={g.group} className="text-zinc-500">{tr(g.group)} · {finalRibs.find((r) => r.group === g.group)?.t} {tr("мм")}: {tr("Деталей: {0} · материал {1} м² · листов: {2}", g.count, g.areaM2, g.sheets)}</div>
                ))}
                {summary.nested > 0 && <div className="text-emerald-700">{tr("Вложено деталей: {0} — листов {1} вместо {2}", summary.nested, summary.sheets, summary.sheetsFlat)}</div>}
                {summary.tooBig > 0 && <div className="text-amber-700">{tr("Деталей больше листа: {0}. После создания они выделены — разделите их инструментом «Деление» (шип-паз рядом): он применится ко всем сразу.", summary.tooBig)}</div>}
                {isRings && nest && summary.nested > 0 && <div className="text-zinc-500">{tr("Вложенные кольца не делятся: чтобы разделить детали, снимите «Вкладывать».")}</div>}
                {isTenon && <div className="text-zinc-500">{tr("Плита {0}×{1} мм со сквозными пазами ({2} шт.), рёбер {3}: шипов на ребре {4}, длина шипа {5} мм.", parsed.L, parsed.W, parsed.n * parsed.k, parsed.n, parsed.k, parsed.tb)}</div>}
                {isCrate && <div className="text-zinc-500">{tr("Габарит клетки: {0}×{1}×{2} мм, ячейка {3}×{4} мм в свету. Детали вставляются друг в друга пазами: у продольных паз сверху, у поперечных снизу.", dims.L, dims.W, parsed.H, fmt(parsed.cx), fmt(parsed.cz))}</div>}
                <div className="text-zinc-400">{tr("Нумерация: 1 — самая нижняя деталь, дальше вверх.")}</div>
              </div>
            )}
            {!readOnly && prevCount > 0 && (
              <label className="flex items-center gap-1.5 text-xs text-zinc-700">
                <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
                {tr("Заменить ранее созданные детали ({0})", prevCount)}
              </label>
            )}
            {readOnly && (
              <div className="space-y-1 rounded-md bg-zinc-100 px-2.5 py-1.5 text-xs text-zinc-600">
                {drawPending && (
                  <div className="space-y-1.5 text-amber-700">
                    <div>{tr("В рисунке есть правки, не применённые к модели: нажмите «Применить к модели» — тогда они попадут в конструктор.")}</div>
                    {onApplyDrawing && <Button type="button" size="sm" variant="outline" className="border-amber-400 text-amber-800 hover:bg-amber-100" onClick={onApplyDrawing}>{tr("Применить к модели")}</Button>}
                  </div>
                )}
                <div>{tr("Идёт «Рисование»: здесь можно только смотреть модель. Чтобы пересоздать детали, перейдите в «2D модель» или «3D модель».")}</div>
              </div>
            )}
            <div className="flex justify-end gap-2">
              {onSaveModel && <Button size="sm" variant="outline" className="gap-1.5" disabled={!built || !finalRibs?.length} onClick={() => onSaveModel(snapshot())} title={tr("Сохранить эту модель (тип, размеры, правки деталей) в блок «3D модели» правой панели")}>{tr("Сохранить модель")}</Button>}
              <Button size="sm" className="gap-1.5" disabled={readOnly || !built || !finalRibs?.length} onClick={create}><Layers className="h-3.5 w-3.5" />{tr("Создать детали на листе")}</Button>
            </div>
          </div>
        </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
