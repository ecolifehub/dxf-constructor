import React, { useEffect, useMemo, useRef, useState } from "react";
import { rememberThickness } from "@/lib/thickness";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { Maximize2, Minimize2, Pause, Play, Trash2, ArrowUp, ArrowDown, Wand2, Copy, MoveVertical, Scan } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CalcInput } from "@/components/ui/calc-input";
import { tr } from "@/lib/i18n";
import { notify } from "@/lib/dialogs";
import { evalNumber } from "@/lib/calc";
import {
  autoBendLines, bendMaterial, bendAllowance, bendRegions, bendSnapPoints, bendCuts, clipLineAt, faceStrips,
  foldFacePoint, foldModel, foldedBounds, lineNormalSign, nearestOnContour, newBendId, onSeam, sameBendLine, shiftLine, bendZoneStart, bendChecks, cutReliefs, bendDeduction, foldedSize, stripRef,
} from "@/lib/bend";
import { DEFAULT_FIGURE_COLOR_HEX } from "@/lib/figureColors";

// «Гибка (3D)»: линии гиба на развёртке слева, согнутая деталь в 3D справа.
// Данные в фигуре: data.bends = [{ id, a, b, angle }], data.bend_t — толщина,
// data.bend_r — внутренний радиус, data.bend_k — K-фактор, data.bend_base — основание.

let fsExitAt = 0;
const escapeIsForFullscreen = () => !!document.fullscreenElement || Date.now() - fsExitAt < 500;
const r2 = (v) => Math.round(v * 100) / 100;
const fmt = (v) => String(r2(v)).replace(".", ",");
const SNAP_LABEL = { end: "Конец", mid: "Середина", center: "Центр", x: "Пересечение", edge: "На контуре" };

function dropSeamWalls(geo, seams) {
  if (!seams.length) return geo;
  const pos = geo.attributes.position.array;
  const keep = [];
  for (let i = 0; i < pos.length; i += 9) {
    const pts = [0, 3, 6].map((k) => ({ x: pos[i + k], y: pos[i + k + 1] }));
    const wall = seams.some((s) => pts.every((p) => onSeam(p, [s])));
    if (!wall) keep.push(i / 3);
  }
  if (keep.length * 3 === pos.length / 3) return geo;
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(geo.attributes)) {
    const a = geo.attributes[name];
    const arr = new a.array.constructor(keep.length * 3 * a.itemSize);
    keep.forEach((v, j) => { for (let k = 0; k < 3; k++) for (let c = 0; c < a.itemSize; c++) arr[(j * 3 + k) * a.itemSize + c] = a.array[(v + k) * a.itemSize + c]; });
    out.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
  }
  geo.dispose();
  return out;
}

// Рёбра согнутой грани (как EdgesGeometry, порог 20°), но без кромок по швам:
// стык с соседней гранью по линии гиба и стыки полосок — это один лист,
// а не ребро («слом» посреди дуги на видах).
function foldEdges(geo, flat, seams, deg = 20) {
  const pos = geo.attributes.position.array;
  const q = (i) => `${Math.round(pos[i] * 1e4)},${Math.round(pos[i + 1] * 1e4)},${Math.round(pos[i + 2] * 1e4)}`;
  const map = new Map();
  const cosT = Math.cos((deg * Math.PI) / 180);
  const cosThick = Math.cos((60 * Math.PI) / 180);
  const v = (i) => new THREE.Vector3(pos[i], pos[i + 1], pos[i + 2]);
  for (let i = 0; i < pos.length; i += 9) {
    const a = v(i), b = v(i + 3), c = v(i + 6);
    const n = new THREE.Vector3().subVectors(c, b).cross(new THREE.Vector3().subVectors(a, b));
    if (n.lengthSq() < 1e-20) continue;
    n.normalize();
    for (const [x, y] of [[i, i + 3], [i + 3, i + 6], [i + 6, i]]) {
      const kx = q(x), ky = q(y);
      if (kx === ky) continue;
      const key = kx < ky ? kx + "|" + ky : ky + "|" + kx;
      const e = map.get(key);
      if (e) e.n.push(n);
      else map.set(key, { x, y, n: [n] });
    }
  }
  const out = [];
  for (const e of map.values()) {
    if (e.n.length === 1) {
      const p1 = { x: flat[e.x], y: flat[e.x + 1] }, p2 = { x: flat[e.y], y: flat[e.y + 1] };
      if (seams.length && seams.some((sm) => onSeam(p1, [sm]) && onSeam(p2, [sm]))) continue;
    } else if (e.n.length === 2) {
      const d = e.n[0].dot(e.n[1]);
      // Рёбра по толщине (торец) на скруглениях — дуги разгрузок, отверстий —
      // давали «штриховку»: рисуются только настоящие углы торца (> 60°).
      const thick = Math.abs(flat[e.x] - flat[e.y]) < 1e-6 && Math.abs(flat[e.x + 1] - flat[e.y + 1]) < 1e-6;
      if (d > (thick ? cosThick : cosT)) continue;
      // Границы полосок внутри дуги гиба — гладкая поверхность, не ребро:
      // при 180° (подгиб) шаг полоски > 20° и дуга рисовалась «штриховкой».
      if (!thick && seams.length) {
        const p1 = { x: flat[e.x], y: flat[e.x + 1] }, p2 = { x: flat[e.y], y: flat[e.y + 1] };
        if (seams.some((sm) => onSeam(p1, [sm]) && onSeam(p2, [sm]))) continue;
      }
    }
    out.push(pos[e.x], pos[e.x + 1], pos[e.x + 2], pos[e.y], pos[e.y + 1], pos[e.y + 2]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  return g;
}

// Плоская деталь → three.js: x вправо, толщина вверх (Y), y развёртки — вглубь (−Z).
const toScene = (q) => new THREE.Vector3(q.x, q.z, -q.y);

// 2D-виды (чертёж): направление взгляда (откуда смотрим, в координатах сцены:
// Y — вверх, Z — к зрителю «спереди»), вектор «вверх», оси габарита.
// Сетка 4×2; восьмая клетка — общий габарит.
const ORTHO_VIEWS = [
  { key: "front", label: "Спереди", dir: [0, 0, 1], up: [0, 1, 0], axes: ["x", "y"] },
  { key: "back", label: "Сзади", dir: [0, 0, -1], up: [0, 1, 0], axes: ["x", "y"] },
  { key: "left", label: "Слева", dir: [-1, 0, 0], up: [0, 1, 0], axes: ["z", "y"] },
  { key: "right", label: "Справа", dir: [1, 0, 0], up: [0, 1, 0], axes: ["z", "y"] },
  { key: "top", label: "Сверху", dir: [0, 1, 0], up: [0, 0, -1], axes: ["x", "z"] },
  { key: "bottom", label: "Снизу", dir: [0, -1, 0], up: [0, 0, -1], axes: ["x", "z"] },
  { key: "iso", label: "Изометрия", dir: [1, 0.82, 1], up: [0, 1, 0], iso: true },
];
const VIEW_COLS = 4, VIEW_ROWS = 2;
const fmtMm = (v) => String(Math.round(v * 10) / 10).replace(".", ",");

function FoldPreview({ model, progress, color }) {
  const ref = useRef(null);
  const sceneRef = useRef(null);
  const viewRef = useRef(null);
  const [full, setFull] = useState(false);
  // 2D-виды: null — 3D; иначе { single, zoom, px, py, dims } (общий объект с ref,
  // его меняют и обработчики мыши без перерисовки React).
  const [views, setViews] = useState(null);
  const viewsRef = useRef(null);
  const [dims, setDims] = useState(null);
  const [showDims, setShowDims] = useState(() => { try { return localStorage.getItem("dxf.bendDims") !== "0"; } catch { return true; } });
  useEffect(() => {
    const onChange = () => {
      const on = document.fullscreenElement === ref.current;
      if (!on) fsExitAt = Date.now();
      setFull(on);
    };
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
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
    scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const d1 = new THREE.DirectionalLight(0xffffff, 0.9);
    d1.position.set(1, 2, 1.5);
    scene.add(d1);
    const d2 = new THREE.DirectionalLight(0xffffff, 0.35);
    d2.position.set(-1.5, -1, -1);
    scene.add(d2);
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.15, side: THREE.DoubleSide });
    const baseMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.72), roughness: 0.5, metalness: 0.15, side: THREE.DoubleSide });
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x1e293b });
    // Для 2D-видов: белые грани (закрывают невидимые рёбра) и чёрные линии.
    const paperMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const inkMat = new THREE.LineBasicMaterial({ color: 0x0f172a });
    const hiddenMat = new THREE.LineBasicMaterial({ color: 0xb6c0cf, depthFunc: THREE.GreaterDepth, depthWrite: false });
    const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1e7);
    const t = model.mat?.t || 1;
    // Грань → полоски по зонам гиба → одна геометрия; вершины гнутся на каждом шаге.
    const items = [];
    model.faces.forEach((f, i) => {
      const strips = faceStrips(f, 8);
      const geos = strips.map((sp) => {
        const shape = new THREE.Shape();
        sp.outer.forEach((p, k) => (k ? shape.lineTo(p.x, p.y) : shape.moveTo(p.x, p.y)));
        shape.closePath();
        for (const hole of sp.holes || []) {
          const path = new THREE.Path();
          hole.forEach((p, k) => (k ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)));
          path.closePath();
          shape.holes.push(path);
        }
        const eg = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 1 });
        // Центр полоски у каждой вершины: у конца линии общая вершина гнётся
        // вместе со своей полоской, а не с соседним плоским металлом.
        const r = stripRef(sp), n = eg.attributes.position.count, ref = new Float32Array(n * 2);
        for (let k = 0; k < n; k++) { ref[k * 2] = r.x; ref[k * 2 + 1] = r.y; }
        eg.setAttribute("ref", new THREE.BufferAttribute(ref, 2));
        return eg;
      });
      if (!geos.length) return;
      const merged = geos.length > 1 ? mergeGeometries(geos) : geos[0];
      if (geos.length > 1) geos.forEach((g) => g.dispose());
      if (!merged) return;
      // Без внутренних стенок: треугольник, все вершины которого на одном шве.
      const geo = dropSeamWalls(merged, strips.seams || []);
      const flat = geo.attributes.position.array.slice();
      const mesh = new THREE.Mesh(geo, i === model.base ? baseMat : mat);
      const edges = new THREE.LineSegments(new THREE.BufferGeometry(), edgeMat);
      scene.add(mesh, edges);
      items.push({ face: f, geo, flat, ref: geo.attributes.ref?.array, edges, mesh, mat: mesh.material, seams: strips.seams || [] });
    });
    const st = { scene, camera, renderer, items, mount, place: () => {}, openView: (key) => setViewsState({ single: key }) };
    sceneRef.current = st;
    const fb = model.faces.length ? foldedBounds(model, 1) : { minX: -50, maxX: 50, minY: -50, maxY: 50, minZ: 0, maxZ: 10 };
    const c = toScene({ x: (fb.minX + fb.maxX) / 2, y: (fb.minY + fb.maxY) / 2, z: (fb.minZ + fb.maxZ) / 2 });
    const size = Math.max(fb.maxX - fb.minX, fb.maxY - fb.minY, fb.maxZ - fb.minZ, 1);
    const home = { yaw: -0.6, pitch: 0.55, dist: size * 1.9, tx: c.x, ty: c.y, tz: c.z };
    const view = (viewRef.current && Math.abs(viewRef.current.size - size) < 1e-6) ? viewRef.current : (viewRef.current = { ...home, size });
    const bg = scene.background;
    // 2D-виды: ортогональные проекции в одном масштабе (изометрия — своём).
    // viewsRef.current = { single: ключ вида | null, zoom, px, py, dims }.
    const basis = (v) => {
      const dir = new THREE.Vector3(...v.dir).normalize();
      const up = new THREE.Vector3(...v.up);
      const right = new THREE.Vector3().crossVectors(up, dir).normalize();
      return { dir, right, up: new THREE.Vector3().crossVectors(dir, right) };
    };
    const thick = model.mat?.t || 1;
    const placeViews = () => {
      const vs = viewsRef.current;
      const cw = mount.clientWidth, ch = mount.clientHeight;
      if (!cw || !ch) return;
      const box = new THREE.Box3();
      for (const it of items) { it.geo.computeBoundingBox(); box.union(it.geo.boundingBox); }
      if (box.isEmpty()) return;
      const size3 = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
      const corners = [];
      for (let i = 0; i < 8; i++) corners.push(new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(center));
      const extent = (bs) => {
        let r0 = Infinity, r1 = -Infinity, u0 = Infinity, u1 = -Infinity;
        for (const p of corners) { const r = p.dot(bs.right), u = p.dot(bs.up); r0 = Math.min(r0, r); r1 = Math.max(r1, r); u0 = Math.min(u0, u); u1 = Math.max(u1, u); }
        return { r0, r1, u0, u1, w: r1 - r0, h: u1 - u0 };
      };
      const single = vs.single ? ORTHO_VIEWS.find((v) => v.key === vs.single) : null;
      const list = single ? [single] : ORTHO_VIEWS;
      const cols = single ? 1 : VIEW_COLS, rows = single ? 1 : VIEW_ROWS;
      const cellW = cw / cols, cellH = ch / rows;
      // Общий масштаб ортогональных видов в сетке; отдельный вид — по себе.
      let common = Infinity;
      for (const v of ORTHO_VIEWS) {
        if (v.iso) continue;
        const e = extent(basis(v));
        common = Math.min(common, (cellW * 0.7) / Math.max(e.w, 1e-6), (cellH * 0.5) / Math.max(e.h, 1e-6));
      }
      const far = size3.length() * 4 + 10;
      // Точки рёбер — для цепных размеров.
      const edgePts = [];
      if (single && vs.dims && !single.iso) {
        for (const it of items) {
          const arr = it.edges.geometry.attributes.position?.array || [];
          for (let i = 0; i < arr.length; i += 3) edgePts.push(new THREE.Vector3(arr[i], arr[i + 1], arr[i + 2]).sub(center));
        }
      }
      for (const it of items) { it.mesh.material = paperMat; it.edges.material = inkMat; }
      scene.background = null; // фон — clearColor (белый), иначе второй проход стирает первый
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, cw, ch);
      renderer.setClearColor(0xffffff, 1);
      renderer.clear();
      renderer.setScissorTest(true);
      const overlay = [];
      list.forEach((v, k) => {
        const col = k % cols, row = Math.floor(k / cols);
        const x = col * cellW, yTop = row * cellH, y = ch - (row + 1) * cellH;
        const bs = basis(v);
        const e = extent(bs);
        let sc;
        if (single) sc = Math.min((cellW * 0.7) / Math.max(e.w, 1e-6), (cellH * 0.62) / Math.max(e.h, 1e-6)) * vs.zoom;
        else if (v.iso) sc = Math.min((cellW * 0.84) / Math.max(e.w, 1e-6), (cellH * 0.62) / Math.max(e.h, 1e-6));
        else sc = common;
        const px = single ? vs.px : 0, py = single ? vs.py : 0;
        const lift = single ? 0 : cellH * 0.06; // в сетке — выше середины, внизу подпись
        // Окно камеры (мм): точка (r, u) → пиксель клетки x = cellW/2 + px + r·sc,
        // y (сверху) = cellH/2 + py − lift − u·sc.
        ortho.left = (-cellW / 2 - px) / sc; ortho.right = (cellW / 2 - px) / sc;
        ortho.top = (cellH / 2 + py - lift) / sc; ortho.bottom = (-cellH / 2 + py - lift) / sc;
        ortho.near = 0.1; ortho.far = far * 2;
        ortho.position.copy(center).addScaledVector(bs.dir, far);
        ortho.up.copy(bs.up);
        ortho.lookAt(center);
        ortho.updateProjectionMatrix();
        renderer.setViewport(x, y, cellW, cellH);
        renderer.setScissor(x, y, cellW, cellH);
        // Видимое (белый металл + чёрные рёбра), затем невидимые рёбра —
        // светлые, только там, где они за металлом (GreaterDepth).
        renderer.render(scene, ortho);
        renderer.autoClear = false;
        for (const it of items) { it.mesh.visible = false; it.edges.material = hiddenMat; }
        renderer.render(scene, ortho);
        // Видимые рёбра ещё раз поверх: у тонкого листа скрытое ребро
        // (внутренняя грань) лежит в тех же пикселях.
        for (const it of items) it.edges.material = inkMat;
        renderer.render(scene, ortho);
        for (const it of items) it.mesh.visible = true;
        renderer.autoClear = true;
        const X = (r) => x + cellW / 2 + px + r * sc, Y = (u) => yTop + cellH / 2 + py - lift - u * sc;
        const cell = { key: v.key, label: v.label, x, y: yTop, w: cellW, h: cellH, text: v.iso ? null : `${fmtMm(e.w)} × ${fmtMm(e.h)}`, hd: [], vd: [] };
        if (vs.dims && !v.iso) {
          const box2 = { l: X(e.r0), r: X(e.r1), t: Y(e.u1), b: Y(e.u0) };
          cell.box = box2;
          // Цепочка: координаты рёбер, сгруппированные (толщина листа и дуги гиба — одна группа).
          const chain = (vals, lo, hi) => {
            if (!vals.length) return [];
            vals.sort((p, q) => p - q);
            const tol = thick * 1.05 + 0.05;
            const groups = [[vals[0]]];
            for (let i = 1; i < vals.length; i++) {
              if (vals[i] - vals[i - 1] <= tol) groups[groups.length - 1].push(vals[i]);
              else groups.push([vals[i]]);
            }
            const marks = groups.map((g, i) => (i === 0 ? lo : i === groups.length - 1 ? hi : g.reduce((s0, q) => s0 + q, 0) / g.length));
            if (marks.length < 3 || marks.length > 14) return [];
            const out = [];
            for (let i = 1; i < marks.length; i++) out.push([marks[i - 1], marks[i]]);
            return out;
          };
          const rs = edgePts.map((q) => q.dot(bs.right)), us = edgePts.map((q) => q.dot(bs.up));
          const cr = chain(rs, e.r0, e.r1), cu = chain(us, e.u0, e.u1);
          const gapPx = single ? 18 : 12;
          let off = gapPx;
          if (cr.length) { for (const [a0, a1] of cr) cell.hd.push({ x1: X(a0), x2: X(a1), y: box2.b + off, v: fmtMm(a1 - a0) }); off += gapPx; }
          cell.hd.push({ x1: box2.l, x2: box2.r, y: box2.b + off, v: fmtMm(e.w), main: true });
          off = gapPx;
          if (cu.length) { for (const [a0, a1] of cu) cell.vd.push({ y1: Y(a1), y2: Y(a0), x: box2.r + off, v: fmtMm(a1 - a0) }); off += gapPx; }
          cell.vd.push({ y1: box2.t, y2: box2.b, x: box2.r + off, v: fmtMm(e.h), main: true });
        }
        overlay.push(cell);
      });
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, cw, ch);
      for (const it of items) { it.mesh.material = it.mat; it.edges.material = edgeMat; }
      scene.background = bg;
      const total = `${fmtMm(size3.x)} × ${fmtMm(size3.z)} × ${fmtMm(size3.y)}`;
      const next = { cells: overlay, total, cols, rows };
      const key = JSON.stringify(next);
      if (st.dimsKey !== key) { st.dimsKey = key; setDims(next); }
    };
    const place = () => {
      if (viewsRef.current) { placeViews(); return; }
      const { yaw, pitch, dist, tx, ty, tz } = view;
      camera.position.set(tx + dist * Math.sin(yaw) * Math.cos(pitch), ty + dist * Math.sin(pitch), tz + dist * Math.cos(yaw) * Math.cos(pitch));
      camera.lookAt(tx, ty, tz);
      renderer.render(scene, camera);
    };
    st.place = place;
    const resize = () => {
      const cw = mount.clientWidth, ch = mount.clientHeight;
      if (!cw || !ch) return;
      // Новый размер окна (полный экран) — отдельный вид заново вписывается.
      const vs = viewsRef.current;
      if (vs && (st.lastW !== cw || st.lastH !== ch) && st.lastW) { vs.zoom = 1; vs.px = 0; vs.py = 0; }
      st.lastW = cw; st.lastH = ch;
      renderer.setSize(cw, ch, false);
      camera.aspect = cw / ch;
      camera.updateProjectionMatrix();
      place();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(mount);
    let drag = null;
    const el = renderer.domElement;
    const local = (e) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const down = (e) => {
      drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, pan: e.button === 2 || e.shiftKey };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      const vs = viewsRef.current;
      if (vs) {
        // Виды: в сетке не двигается; отдельный вид — сдвиг мышью.
        if (vs.single) { vs.px += dx; vs.py += dy; }
      } else if (drag.pan) {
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
    const up = (e) => {
      const d = drag;
      drag = null;
      const vs = viewsRef.current;
      // Щелчок по виду в сетке — открыть его отдельно.
      if (vs && !vs.single && d && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 5) {
        const p = local(e);
        const k = Math.floor(p.y / (mount.clientHeight / VIEW_ROWS)) * VIEW_COLS + Math.floor(p.x / (mount.clientWidth / VIEW_COLS));
        if (ORTHO_VIEWS[k]) st.openView?.(ORTHO_VIEWS[k].key);
      }
    };
    const wheel = (e) => {
      const vs = viewsRef.current;
      if (vs) {
        if (!vs.single) return;
        e.preventDefault();
        // Масштаб к курсору: точка под мышью остаётся на месте.
        const p = local(e);
        const mx = p.x - mount.clientWidth / 2, my = p.y - mount.clientHeight / 2;
        const z = Math.min(200, Math.max(0.2, vs.zoom * (e.deltaY > 0 ? 0.89 : 1.12)));
        const f = z / vs.zoom;
        vs.px = mx - (mx - vs.px) * f;
        vs.py = my - (my - vs.py) * f;
        vs.zoom = z;
        place();
        return;
      }
      e.preventDefault(); view.dist = Math.min(size * 200, Math.max(size * 0.005, view.dist * (e.deltaY > 0 ? 1.12 : 0.89))); place();
    };
    const menu = (e) => e.preventDefault();
    const reset = () => {
      const vs = viewsRef.current;
      if (vs) { if (vs.single) { vs.zoom = 1; vs.px = 0; vs.py = 0; place(); } return; }
      Object.assign(view, home); place();
    };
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
      [mat, baseMat, edgeMat, paperMat, inkMat, hiddenMat].forEach((m) => m.dispose());
      mount.removeChild(el);
      sceneRef.current = null;
    };
  }, [model, color]);
  // Изгиб на долю progress: каждая вершина — по своей грани (зона гиба — по дуге).
  useEffect(() => {
    const st = sceneRef.current;
    if (!st) return;
    const mat = model.mat;
    for (const it of st.items) {
      const pos = it.geo.attributes.position.array;
      for (let i = 0; i < pos.length; i += 3) {
        const r = it.ref ? { x: it.ref[(i / 3) * 2], y: it.ref[(i / 3) * 2 + 1] } : undefined;
        const q = foldFacePoint(it.face, { x: it.flat[i], y: it.flat[i + 1], z: it.flat[i + 2] }, mat, progress, r);
        pos[i] = q.x; pos[i + 1] = q.z; pos[i + 2] = -q.y;
      }
      it.geo.attributes.position.needsUpdate = true;
      it.geo.computeVertexNormals();
      it.geo.computeBoundingSphere();
      it.edges.geometry.dispose();
      it.edges.geometry = foldEdges(it.geo, it.flat, it.seams);
    }
    st.place();
  }, [model, color, progress]);
  function setViewsState(patch) {
    if (patch === null) viewsRef.current = null;
    else {
      const cur = viewsRef.current || { single: null, zoom: 1, px: 0, py: 0, dims: showDims };
      viewsRef.current = Object.assign(cur, patch, "single" in patch ? { zoom: 1, px: 0, py: 0 } : {});
    }
    setViews(viewsRef.current ? { ...viewsRef.current } : null);
    sceneRef.current?.place();
  }
  const showViews = (on) => setViewsState(on ? { single: null } : null);
  const toggleDims = (on) => {
    setShowDims(on);
    try { localStorage.setItem("dxf.bendDims", on ? "1" : "0"); } catch { /* нет хранилища */ }
    if (viewsRef.current) setViewsState({ dims: on });
  };
  const single = views?.single ? ORTHO_VIEWS.find((v) => v.key === views.single) : null;
  const arrowId = useMemo(() => `dimArrow${Math.random().toString(36).slice(2, 8)}`, []);
  const toggleFull = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else ref.current?.requestFullscreen?.();
  };
  return (
    <div ref={ref} className={`relative h-[260px] w-full overflow-hidden ${views && !views.single ? "cursor-pointer" : "cursor-grab"} rounded-md border border-zinc-200 bg-[#f1f4f9] sm:h-[400px] [&:fullscreen]:h-screen [&:fullscreen]:w-screen [&:fullscreen]:rounded-none`}>
      {document.fullscreenEnabled !== false && (
        <button type="button" onClick={toggleFull} title={full ? tr("Выйти из полного экрана (Esc)") : tr("На весь экран")} className="absolute right-2 top-2 z-20 rounded-md border border-zinc-200 bg-white/90 p-1.5 text-zinc-600 hover:text-zinc-900">
          {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
        </button>
      )}
      <div className="absolute left-2 right-12 top-2 z-10 flex flex-wrap items-center gap-1.5 text-[11px] pointer-events-none [&>*]:pointer-events-auto">
        <div className="flex overflow-hidden rounded-md border border-zinc-300 bg-white/90">
          {[[false, "3D"], [true, "Виды 2D"]].map(([on, label]) => (
            <button
              key={label} type="button" onClick={() => showViews(on)}
              title={on ? tr("Проекции со всех сторон в одном масштабе — проверить, правильно ли согнуто") : tr("Вращаемая 3D-модель")}
              className={`px-2 py-0.5 ${!!views === on ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100"}`}
            >{tr(label)}</button>
          ))}
        </div>
        {views && (
          <label className="flex cursor-pointer items-center gap-1 rounded-md border border-zinc-300 bg-white/90 px-1.5 py-0.5 text-zinc-700">
            <input type="checkbox" className="h-3 w-3" checked={showDims} onChange={(e) => toggleDims(e.target.checked)} />
            {tr("Размеры")}
          </label>
        )}
        {single && (
          <>
            <button type="button" onClick={() => setViewsState({ single: null })} className="rounded-md border border-zinc-300 bg-white/90 px-2 py-0.5 text-zinc-700 hover:bg-zinc-100">← {tr("Все виды")}</button>
            <div className="flex overflow-hidden rounded-md border border-zinc-300 bg-white/90">
              {ORTHO_VIEWS.map((v) => (
                <button key={v.key} type="button" onClick={() => setViewsState({ single: v.key })}
                  className={`border-l border-zinc-200 px-1.5 py-0.5 first:border-l-0 ${views.single === v.key ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100"}`}
                >{tr(v.label)}</button>
              ))}
            </div>
          </>
        )}
      </div>
      {views ? (
        <>
          <svg className="pointer-events-none absolute inset-0 z-[5] h-full w-full" style={{ fontFamily: "inherit" }}>
            <defs>
              <marker id={arrowId} viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 1.5 L10 5 L0 8.5 Z" fill="#2563eb" />
              </marker>
            </defs>
            {(dims?.cells || []).map((c) => (
              <g key={c.key}>
                {!single && <rect x={c.x} y={c.y} width={c.w} height={c.h} fill="none" stroke="#e4e4e7" />}
                {c.box && c.hd.map((d, i) => (
                  <g key={`h${i}`} stroke="#2563eb" strokeWidth="0.8" fill="none">
                    <path d={`M${d.x1} ${c.box.b + 2} V${d.y + 3} M${d.x2} ${c.box.b + 2} V${d.y + 3}`} strokeOpacity="0.45" />
                    <line x1={d.x1} y1={d.y} x2={d.x2} y2={d.y} markerStart={`url(#${arrowId})`} markerEnd={`url(#${arrowId})`} />
                    <text x={(d.x1 + d.x2) / 2} y={d.y - 2.5} textAnchor="middle" fontSize={single ? 11 : 9} fill="#1d4ed8" stroke="white" strokeWidth="3" paintOrder="stroke" fontWeight={d.main ? 600 : 400}>{d.v}</text>
                  </g>
                ))}
                {c.box && c.vd.map((d, i) => (
                  <g key={`v${i}`} stroke="#2563eb" strokeWidth="0.8" fill="none">
                    <path d={`M${c.box.r + 2} ${d.y1} H${d.x + 3} M${c.box.r + 2} ${d.y2} H${d.x + 3}`} strokeOpacity="0.45" />
                    <line x1={d.x} y1={d.y1} x2={d.x} y2={d.y2} markerStart={`url(#${arrowId})`} markerEnd={`url(#${arrowId})`} />
                    <text x={d.x - 2.5} y={(d.y1 + d.y2) / 2} textAnchor="middle" fontSize={single ? 11 : 9} fill="#1d4ed8" stroke="white" strokeWidth="3" paintOrder="stroke" fontWeight={d.main ? 600 : 400} transform={`rotate(-90 ${d.x - 2.5} ${(d.y1 + d.y2) / 2})`}>{d.v}</text>
                  </g>
                ))}
              </g>
            ))}
          </svg>
          <div className="pointer-events-none absolute inset-0 z-[6]">
            {(dims?.cells || []).filter(() => !single).map((c) => (
              <div key={c.key} className="absolute text-center text-[10px] leading-tight text-zinc-600" style={{ left: c.x, width: c.w, top: c.y + c.h - 28 }}>
                <div className="font-medium">{tr(c.label)}</div>
                {c.text && <div className="tabular-nums text-zinc-500">{c.text} {tr("мм")}</div>}
              </div>
            ))}
            {!single && dims && (
              <div className="absolute text-center text-[10px] leading-tight text-zinc-600" style={{ left: `${((VIEW_COLS * VIEW_ROWS - 1) % VIEW_COLS) * (100 / VIEW_COLS)}%`, width: `${100 / VIEW_COLS}%`, top: "75%" }}>
                <div className="font-medium">{tr("Габарит")}</div>
                <div className="tabular-nums text-zinc-500">{dims.total} {tr("мм")}</div>
              </div>
            )}
          </div>
          <div className={`pointer-events-none absolute z-10 rounded bg-white/80 px-2 py-0.5 text-right text-[10px] text-zinc-500 ${single ? "bottom-2 right-2" : "right-11 top-2.5"}`}>
            {single && dims?.cells?.[0]?.text && <div className="tabular-nums text-zinc-700">{tr(single.label)}: {dims.cells[0].text} {tr("мм")}</div>}
            {single ? tr("Колесо — масштаб · тянуть — сдвиг · 2×клик — сброс") : tr("Щёлкните вид — открыть отдельно")}
          </div>
        </>
      ) : (
        <div className="pointer-events-none absolute bottom-2 left-2 z-10 rounded bg-white/80 px-2 py-0.5 text-[10px] text-zinc-500">{tr("Вращать · ПКМ/Shift — сдвиг · колесо — масштаб · 2×клик — сброс")}</div>
      )}
    </div>
  );
}

// Маркер точки привязки: конец — квадрат, середина — треугольник, центр — круг с крестом, пересечение — ×.
function SnapMark({ p, px, hot }) {
  const s = px * (hot ? 5 : 3.2);
  const col = hot ? "#ea580c" : "#64748b";
  const sw = px * (hot ? 1.6 : 1);
  const x = p.x, y = -p.y;
  if (p.kind === "mid") return <path d={`M${x} ${y - s} L${x + s} ${y + s * 0.8} L${x - s} ${y + s * 0.8} Z`} fill={hot ? col : "white"} stroke={col} strokeWidth={sw} />;
  if (p.kind === "center") return <g stroke={col} strokeWidth={sw} fill="none"><circle cx={x} cy={y} r={s} fill={hot ? "#fed7aa" : "white"} /><path d={`M${x - s * 1.6} ${y} H${x + s * 1.6} M${x} ${y - s * 1.6} V${y + s * 1.6}`} /></g>;
  if (p.kind === "x") return <path d={`M${x - s} ${y - s} L${x + s} ${y + s} M${x - s} ${y + s} L${x + s} ${y - s}`} stroke={col} strokeWidth={sw * 1.4} />;
  if (p.kind === "edge") return <circle cx={x} cy={y} r={s * 0.8} fill={col} />;
  return <rect x={x - s} y={y - s} width={2 * s} height={2 * s} fill={hot ? col : "white"} stroke={col} strokeWidth={sw} />;
}

const lineKind = (l) => {
  const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y;
  if (Math.abs(dy) < 1e-6 * Math.max(1, Math.abs(dx))) return "h";
  if (Math.abs(dx) < 1e-6 * Math.max(1, Math.abs(dy))) return "v";
  return "o";
};

// Развёртка: линии гиба и зоны гиба, точки привязки, размеры выбранной линии.
// Колесо — масштаб у курсора, ПКМ/средняя кнопка — сдвиг.
function FlatView({ regions, lines, model, mode, selected, snaps, origin, onPick, onSelect, onMoveLine, checks = null }) {
  const svgRef = useRef(null);
  const [first, setFirst] = useState(null);
  const [hover, setHover] = useState(null); // { p, snap }
  const [drag, setDragState] = useState(null); // перенос линии: { id, l, d, copy }
  const dragRef = useRef(null);
  const setDrag = (v) => { dragRef.current = v; setDragState(v); };
  useEffect(() => { setFirst(null); setDrag(null); }, [mode]);
  const home = useMemo(() => {
    const pts = regions.flatMap((r) => r.outer);
    if (!pts.length) return { x: 0, y: 0, w: 100, h: 100 };
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const pad = Math.max(maxX - minX, maxY - minY) * 0.16 + 1;
    return { x: minX - pad, y: -maxY - pad, w: maxX - minX + 2 * pad, h: maxY - minY + 2 * pad, minX, maxX, minY, maxY };
  }, [regions]);
  const [vb, setVb] = useState(home);
  useEffect(() => { setVb(home); }, [home]);
  const cw = svgRef.current?.clientWidth || 500;
  const ch = svgRef.current?.clientHeight || 320;
  const px = Math.max(vb.w / cw, vb.h / ch); // мм на пиксель
  const toLocal = (e) => {
    const ctm = svgRef.current?.getScreenCTM();
    if (!ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: -p.y };
  };
  // Привязка: точки (≤ 10 px), иначе — ближайшая точка контура (≤ 6 px).
  const snapAt = (p) => {
    let best = null, bd = px * 10;
    for (const s of snaps) { const d = Math.hypot(s.x - p.x, s.y - p.y); if (d < bd) { bd = d; best = s; } }
    if (best) return { p: { x: best.x, y: best.y }, snap: best };
    const e = nearestOnContour(regions, p);
    if (e && e.dist < px * 6) return { p: { x: e.x, y: e.y }, snap: { x: e.x, y: e.y, kind: "edge" } };
    return { p, snap: null };
  };
  const lineN = (l) => {
    const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, L = Math.hypot(dx, dy) || 1;
    return { x: -dy / L, y: dx / L };
  };
  const down = (e) => {
    if (e.button === 1 || e.button === 2) {
      e.preventDefault();
      const start = { cx: e.clientX, cy: e.clientY, vb };
      const mv = (ev) => {
        const k = vb.w / (svgRef.current?.clientWidth || 500);
        setVb({ ...start.vb, x: start.vb.x - (ev.clientX - start.cx) * k, y: start.vb.y - (ev.clientY - start.cy) * k });
      };
      const upH = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", upH); };
      window.addEventListener("pointermove", mv);
      window.addEventListener("pointerup", upH);
    }
  };
  const move = (e) => {
    const p = toLocal(e);
    if (!p) return;
    const dr = dragRef.current;
    if (dr) {
      const s = snapAt(p);
      const n = lineN(dr.l);
      const base = s.snap ? s.p : p;
      let d = (base.x - dr.l.a.x) * n.x + (base.y - dr.l.a.y) * n.y;
      if (!s.snap) d = Math.round(d * 2) / 2; // шаг 0,5 мм без привязки
      setDrag({ ...dr, d, copy: e.altKey || e.ctrlKey });
      setHover({ p: base, snap: s.snap });
      return;
    }
    setHover(snapAt(p));
  };
  const click = (e) => {
    if (dragRef.current) return;
    const p = toLocal(e);
    if (!p) return;
    const s = snapAt(p);
    if (mode === "two") {
      if (!first) { setFirst(s.p); return; }
      if (Math.hypot(s.p.x - first.x, s.p.y - first.y) > px) onPick({ kind: "two", a: first, b: s.p });
      setFirst(null);
      return;
    }
    if (mode === "select") { onSelect(null); return; }
    onPick({ kind: mode, p: mode === "base" ? p : s.p });
  };
  const startDrag = (e, l) => {
    if (mode !== "select" || e.button !== 0) return;
    e.stopPropagation();
    onSelect(l.id);
    setDrag({ id: l.id, l, d: 0, copy: e.altKey || e.ctrlKey });
    const upH = (ev) => {
      window.removeEventListener("pointerup", upH);
      const cur = dragRef.current;
      // Клик после отпускания не должен снимать выделение.
      setTimeout(() => setDrag(null), 0);
      if (cur && Math.abs(cur.d) > 1e-6) onMoveLine(cur.id, cur.d, ev.altKey || ev.ctrlKey);
    };
    window.addEventListener("pointerup", upH);
  };
  const wheel = (e) => {
    const p = toLocal(e);
    if (!p) return;
    const k = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    const sx = p.x, sy = -p.y;
    setVb((v) => ({ ...v, x: sx - (sx - v.x) * k, y: sy - (sy - v.y) * k, w: v.w * k, h: v.h * k }));
  };
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return undefined;
    const h = (e) => e.preventDefault();
    el.addEventListener("wheel", h, { passive: false });
    return () => el.removeEventListener("wheel", h);
  }, []);

  const ring = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${p.x} ${-p.y}`).join(" ") + " Z";
  const mat = model.mat;
  const sel = lines.find((l) => l.id === selected) || null;
  const hint = mode === "h" ? tr("Щёлкните — горизонтальная линия от края до края (прилипает к точкам)")
    : mode === "v" ? tr("Щёлкните — вертикальная линия от края до края (прилипает к точкам)")
      : mode === "two" ? (first ? tr("Второй конец линии (прилипает к точкам и контуру)") : tr("Первый конец линии (прилипает к точкам и контуру)"))
        : mode === "select" ? tr("Тяните линию — перенос, с Alt или Ctrl — копия. Колесо — масштаб, ПКМ — сдвиг вида")
          : tr("Щёлкните по грани, которая остаётся на месте");
  const cur = hover?.p;
  // Предпросмотр новой линии в режимах «Горизонталь» / «Вертикаль».
  const preview = cur && (mode === "h" || mode === "v") ? clipLineAt(regions, cur, mode === "h" ? { x: 1, y: 0 } : { x: 0, y: 1 }) : null;
  const dragLine = drag ? shiftLine(regions, drag.l, drag.d) : null;
  // Размеры выбранной горизонтали/вертикали до краёв габарита.
  const dims = [];
  if (sel && !drag) {
    const kind = lineKind(sel);
    if (kind === "h") {
      const y = sel.a.y, x = home.maxX + px * 18;
      dims.push({ x1: x, y1: home.minY, x2: x, y2: y, v: y - home.minY }, { x1: x, y1: y, x2: x, y2: home.maxY, v: home.maxY - y });
    } else if (kind === "v") {
      const x = sel.a.x, y = home.minY - px * 18;
      dims.push({ x1: home.minX, y1: y, x2: x, y2: y, v: x - home.minX }, { x1: x, y1: y, x2: home.maxX, y2: y, v: home.maxX - x });
    }
  }
  const fs = px * 11;
  return (
    <div className="space-y-1">
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          preserveAspectRatio="xMidYMid meet"
          className={`h-[260px] w-full rounded-md border border-zinc-200 bg-white sm:h-[340px] ${mode === "select" ? "cursor-default" : "cursor-crosshair"}`}
          onClick={click}
          onPointerDown={down}
          onPointerMove={move}
          onPointerLeave={() => { if (!drag) setHover(null); }}
          onWheel={wheel}
          onContextMenu={(e) => e.preventDefault()}
        >
          {/* Оси через центр детали */}
          <path d={`M${home.minX - px * 30} ${-origin.y} H${home.maxX + px * 30} M${origin.x} ${-home.minY + px * 30} V${-home.maxY - px * 30}`} stroke="#f97316" strokeWidth={px * 0.8} strokeDasharray={`${px * 6} ${px * 4}`} opacity="0.6" />
          {model.faces.map((f, i) => (
            <path key={i} d={ring(f.outer) + (f.holes || []).map(ring).join(" ")} fill={i === model.base ? "rgba(37,99,235,0.24)" : "rgba(37,99,235,0.08)"} fillRule="evenodd" stroke="none" />
          ))}
          {/* Зоны гиба: полоса BA, в которой металл гнётся по дуге */}
          {lines.map((l) => {
            const ba = bendAllowance(l.angle, mat);
            if (!(ba > 0)) return null;
            // Сторона дочерней грани — из модели (зона может быть не по центру линии).
            const bend = model.faces.map((f) => f.own).find((b) => b && model.lines[b.li]?.id === l.id);
            const n = bend ? bend.n : lineN(l);
            const z0 = bendZoneStart(ba, mat, (Math.abs(Number(l.angle) || 0) * Math.PI) / 180), z1 = z0 + ba;
            // Полоса — только там, где линия идёт по металлу.
            return bendCuts(regions, l).flatMap((cc) => cc.parts).map((c, ci) => {
              const pts = [{ x: c.a.x + n.x * z0, y: c.a.y + n.y * z0 }, { x: c.b.x + n.x * z0, y: c.b.y + n.y * z0 }, { x: c.b.x + n.x * z1, y: c.b.y + n.y * z1 }, { x: c.a.x + n.x * z1, y: c.a.y + n.y * z1 }];
              return <path key={"z" + l.id + "-" + ci} d={ring(pts)} fill={(Number(l.angle) || 0) >= 0 ? "rgba(37,99,235,0.18)" : "rgba(220,38,38,0.16)"} stroke="none" />;
            });
          })}
          {/* Ошибки гибки: зоны двух гибов пересекаются в металле — красная штриховка;
              металл, который уберёт разгрузка угла, — красный пунктир. */}
          {checks && (checks.overlaps.length > 0 || checks.corners.some((c) => c.need) || checks.ends.length > 0) && (
            <>
              <defs>
                <pattern id="bendErrHatch" width={px * 6} height={px * 6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <rect width={px * 6} height={px * 6} fill="rgba(220,38,38,0.18)" />
                  <line x1="0" y1="0" x2="0" y2={px * 6} stroke="#dc2626" strokeWidth={px * 1.2} />
                </pattern>
                <clipPath id="bendMetalClip">
                  <path d={regions.map((r) => ring(r.outer) + (r.holes || []).map(ring).join(" ")).join(" ")} fillRule="evenodd" clipRule="evenodd" />
                </clipPath>
              </defs>
              <g clipPath="url(#bendMetalClip)">
                {checks.corners.filter((c) => c.need).map((c, i) => (
                  <path key={"rl" + i} d={ring(c.ring)} fill="rgba(220,38,38,0.12)" stroke="#dc2626" strokeWidth={px * 1.2} strokeDasharray={`${px * 4} ${px * 3}`} />
                ))}
                {checks.ends.map((e, i) => (
                  <path key={"en" + i} d={ring(e.ring)} fill="rgba(220,38,38,0.25)" stroke="#dc2626" strokeWidth={px * 1.2} strokeDasharray={`${px * 4} ${px * 3}`} />
                ))}
                {checks.overlaps.map((o, i) => <path key={"ov" + i} d={ring(o.poly)} fill="url(#bendErrHatch)" stroke="#dc2626" strokeWidth={px} />)}
              </g>
            </>
          )}
          {regions.map((r, i) => (
            <path key={i} d={ring(r.outer) + (r.holes || []).map(ring).join(" ")} fill="none" stroke="#0f172a" strokeWidth={px * 1.4} fillRule="evenodd" />
          ))}
          {regions.flatMap((r) => r.slits || []).map((sl, i) => (
            <line key={"sl" + i} x1={sl.a.x} y1={-sl.a.y} x2={sl.b.x} y2={-sl.b.y} stroke="#0f172a" strokeWidth={px * 1.4} />
          ))}
          {snaps.map((s, i) => <SnapMark key={i} p={s} px={px} hot={false} />)}
          {lines.map((l, i) => {
            const up = (Number(l.angle) || 0) >= 0;
            const col = up ? "#2563eb" : "#dc2626";
            const mx = (l.a.x + l.b.x) / 2, my = -(l.a.y + l.b.y) / 2;
            const isSel = selected === l.id;
            return (
              <g key={l.id || i} onPointerDown={(e) => startDrag(e, l)} onClick={(e) => { if (mode === "base") return; e.stopPropagation(); onSelect(l.id); }} className={mode === "select" ? "cursor-move" : "cursor-pointer"}>
                <line x1={l.a.x} y1={-l.a.y} x2={l.b.x} y2={-l.b.y} stroke="transparent" strokeWidth={px * 14} />
                <line x1={l.a.x} y1={-l.a.y} x2={l.b.x} y2={-l.b.y} stroke={col} strokeWidth={px * (isSel ? 3 : 1.8)} strokeDasharray={`${px * 9} ${px * 5}`} />
                {isSel && [l.a, l.b].map((p, k) => <rect key={k} x={p.x - px * 4} y={-p.y - px * 4} width={px * 8} height={px * 8} fill={col} />)}
                <circle cx={mx} cy={my} r={px * 9} fill="white" stroke={col} strokeWidth={px * 1.5} />
                <text x={mx} y={my + px * 3.8} fontSize={px * 10.5} textAnchor="middle" fill={col} style={{ userSelect: "none", pointerEvents: "none" }}>{i + 1}</text>
              </g>
            );
          })}
          {dims.map((d, i) => {
            const mx = (d.x1 + d.x2) / 2, my = -(d.y1 + d.y2) / 2;
            const vert = Math.abs(d.x1 - d.x2) < 1e-9;
            return (
              <g key={i} stroke="#0f766e" strokeWidth={px} fill="#0f766e">
                <line x1={d.x1} y1={-d.y1} x2={d.x2} y2={-d.y2} />
                {[[d.x1, d.y1], [d.x2, d.y2]].map(([x, y], k) => <line key={k} x1={vert ? x - px * 5 : x} y1={vert ? -y : -y - px * 5} x2={vert ? x + px * 5 : x} y2={vert ? -y : -y + px * 5} />)}
                <text x={vert ? mx + px * 6 : mx} y={vert ? my + px * 4 : my - px * 5} fontSize={fs} stroke="none" textAnchor={vert ? "start" : "middle"} style={{ userSelect: "none" }}>{fmt(d.v)}</text>
              </g>
            );
          })}
          {preview && <line x1={preview.a.x} y1={-preview.a.y} x2={preview.b.x} y2={-preview.b.y} stroke="#f59e0b" strokeWidth={px * 1.5} strokeDasharray={`${px * 6} ${px * 4}`} />}
          {dragLine && (
            <g>
              <line x1={dragLine.a.x} y1={-dragLine.a.y} x2={dragLine.b.x} y2={-dragLine.b.y} stroke="#f59e0b" strokeWidth={px * 2.2} strokeDasharray={`${px * 6} ${px * 4}`} />
              <text x={(dragLine.a.x + dragLine.b.x) / 2} y={-(dragLine.a.y + dragLine.b.y) / 2 - px * 8} fontSize={fs * 1.1} textAnchor="middle" fill="#b45309" style={{ userSelect: "none" }}>{`${drag.copy ? tr("копия") + " " : ""}Δ ${fmt(drag.d * lineNormalSign(drag.l))}`}</text>
            </g>
          )}
          {first && <circle cx={first.x} cy={-first.y} r={px * 4} fill="#f59e0b" />}
          {first && cur && (
            <g>
              <line x1={first.x} y1={-first.y} x2={cur.x} y2={-cur.y} stroke="#f59e0b" strokeWidth={px * 1.5} strokeDasharray={`${px * 4} ${px * 3}`} />
              <text x={(first.x + cur.x) / 2} y={-(first.y + cur.y) / 2 - px * 6} fontSize={fs} textAnchor="middle" fill="#b45309" style={{ userSelect: "none" }}>
                {`${fmt(Math.hypot(cur.x - first.x, cur.y - first.y))} · ${fmt((Math.atan2(cur.y - first.y, cur.x - first.x) * 180) / Math.PI)}°`}
              </text>
            </g>
          )}
          {hover?.snap && <SnapMark p={hover.snap} px={px} hot />}
        </svg>
        <button type="button" onClick={() => setVb(home)} title={tr("Показать всё")} className="absolute right-1.5 top-1.5 rounded border border-zinc-200 bg-white/90 p-1 text-zinc-600 hover:text-zinc-900"><Scan className="h-3.5 w-3.5" /></button>
        {cur && (
          <div className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-white/90 px-1.5 py-0.5 font-mono text-[10px] text-zinc-700">
            X {fmt(cur.x - origin.x)} · Y {fmt(cur.y - origin.y)}{hover?.snap ? ` · ${tr(SNAP_LABEL[hover.snap.kind])}` : ""}
          </div>
        )}
      </div>
      <p className="text-[11px] text-muted-foreground">{hint}</p>
    </div>
  );
}

const POSITIONS = [
  ["center", "По осевой", "Линия — середина зоны гиба"],
  ["inside", "Материал внутри", "Наружная сторона полки — по линии"],
  ["outside", "Материал снаружи", "Внутренняя сторона полки — по линии"],
  ["bendOut", "Гиб снаружи", "Зона гиба начинается на линии"],
];
const MODES = [["select", "Выбор"], ["h", "Горизонталь"], ["v", "Вертикаль"], ["two", "По двум точкам"], ["base", "Основание"]];

// Числовое поле: значение применяется по Enter или при уходе с поля.
function NumBox({ value, onCommit, className = "w-16", title }) {
  const [text, setText] = useState(String(r2(value)));
  const textRef = useRef(text);
  useEffect(() => { setText(String(r2(value))); textRef.current = String(r2(value)); }, [value]);
  const commit = () => {
    const v = evalNumber(textRef.current);
    if (Number.isFinite(v) && Math.abs(v - r2(value)) > 1e-9) onCommit(v);
    else setText(String(r2(value)));
  };
  return <CalcInput title={title} className={`h-7 px-1.5 text-xs ${className}`} value={text} onChange={(e) => { textRef.current = e.target.value; setText(e.target.value); }} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } }} />;
}

export default function BendDialog({ open, onOpenChange, figure, onChange }) {
  const data = figure?.data || null;
  const regions = useMemo(() => (data ? bendRegions(data) : []), [data]);
  const lines = useMemo(() => (Array.isArray(data?.bends) ? data.bends : []), [data]);
  const mat = useMemo(() => bendMaterial(data), [data]);
  const base = data?.bend_base || null;
  const [mode, setMode] = useState("h");
  const [angle, setAngle] = useState("90");
  const [progress, setProgress] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState(null);
  const [shift, setShift] = useState("10");
  const [copies, setCopies] = useState("1");
  const model = useMemo(() => foldModel(regions, lines, { base, ...mat }), [regions, lines, base, mat]);
  const snaps = useMemo(() => (data ? bendSnapPoints(data, regions, lines) : []), [data, regions, lines]);
  const origin = useMemo(() => {
    const pts = regions.flatMap((r) => r.outer);
    if (!pts.length) return { x: 0, y: 0 };
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  }, [regions]);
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
    else {
      // Точка-точка, как нарисовали; гнёт только та часть, что идёт по металлу.
      seg = { a: ev.a, b: ev.b };
      if (!bendCuts(regions, seg).length) { notify(tr("Линия не проходит по металлу — гиба не будет"), "error"); return; }
    }
    if (!seg) return;
    // Такая линия уже есть — выбираем её, второй раз не добавляем.
    const dup = lines.find((m) => sameBendLine(m, seg) || sameBendLine(seg, m));
    if (dup) { setSelected(dup.id); return; }
    const id = newBendId();
    setLines([...lines, { id, a: seg.a, b: seg.b, angle: newAngle() }]);
    setSelected(id);
  };
  const auto = () => {
    const found = autoBendLines(regions);
    const same = (l, m) => Math.hypot(l.a.x - m.a.x, l.a.y - m.a.y) + Math.hypot(l.b.x - m.b.x, l.b.y - m.b.y) < 0.01
      || Math.hypot(l.a.x - m.b.x, l.a.y - m.b.y) + Math.hypot(l.b.x - m.a.x, l.b.y - m.a.y) < 0.01;
    const add = found.filter((l) => !lines.some((m) => same(l, m) || sameBendLine(m, l))).map((l) => ({ id: newBendId(), ...l, angle: newAngle() }));
    if (add.length) setLines([...lines, ...add]);
  };
  const patchLine = (id, patch) => setLines(lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  // Перенос / копия линии на d мм по нормали (d — в своей системе линии).
  const moveLine = (id, d, copy, count = 1) => {
    const l = lines.find((m) => m.id === id);
    if (!l) return;
    if (!copy) {
      const s = shiftLine(regions, l, d);
      if (s) patchLine(id, { a: s.a, b: s.b });
      return;
    }
    const add = [];
    for (let i = 1; i <= count; i++) {
      const s = shiftLine(regions, l, d * i);
      if (s && ![...lines, ...add].some((m) => sameBendLine(m, s) || sameBendLine(s, m))) add.push({ ...l, id: newBendId(), a: s.a, b: s.b });
    }
    if (add.length) { setLines([...lines, ...add]); setSelected(add[add.length - 1].id); }
  };
  // Положение горизонтали (Y) / вертикали (X) от центра детали.
  const setPosition = (l, v) => {
    const kind = lineKind(l);
    const now = kind === "h" ? l.a.y - origin.y : l.a.x - origin.x;
    const delta = v - now;
    moveLine(l.id, delta * lineNormalSign(l), false);
  };
  const sel = lines.find((l) => l.id === selected) || null;
  const fb = model.faces.length ? foldedSize(model, 1) : null;
  // Проверки как в CAD: пересечение зон гиба, зазор между полками в углах.
  const reliefC = Number(data?.bend_relief_c) >= 0 && data?.bend_relief_c !== "" && data?.bend_relief_c != null ? Number(data.bend_relief_c) : Math.round(mat.t * 0.5 * 100) / 100;
  const cornerGap = Number(data?.bend_corner_gap) >= 0 && data?.bend_corner_gap !== "" && data?.bend_corner_gap != null ? Number(data.bend_corner_gap) : 0.3;
  const checks = useMemo(() => (lines.length ? bendChecks(model, { c: reliefC, g: cornerGap }) : null), [model, lines.length, reliefC, cornerGap]);
  const lineNo = (li) => { const l = model.lines[li]; const k = lines.findIndex((x) => x === l || (l && x.id === l.id)); return k >= 0 ? k + 1 : li + 1; };
  const needCorners = checks ? checks.corners.filter((c) => c.need) : [];
  const needEnds = checks ? checks.ends : [];
  const reliefRings = [...needCorners.map((c) => c.ring), ...needEnds.map((e) => e.ring)];
  const autoRelief = data?.bend_auto_relief !== false;
  const applyRelief = (quiet = false) => {
    try {
      const polygons = cutReliefs(data, reliefRings);
      if (!polygons) throw new Error(tr("Не удалось вырезать разгрузку"));
      onChange({ construction_type: "custom", custom_contour: { polygons }, side_lengths: [], angles: [], filled: true, shape_src: undefined });
      notify(tr("Разгрузки вырезаны в контуре (углов: {0}, концов гибов: {1}) — они попадут и в DXF. Отменить — Ctrl+Z.", needCorners.length, needEnds.length), quiet ? "info" : "success");
    } catch (e) {
      notify(e.message || tr("Не удалось вырезать разгрузку"), "error");
    }
  };
  // Авторазгрузка (как в CAD): нужные разгрузки вырезаются сразу; одна попытка
  // на каждое сочетание линий и материала — без зацикливания.
  const autoTried = useRef("");
  useEffect(() => {
    if (!open || !autoRelief || !reliefRings.length) return;
    const key = JSON.stringify([lines, mat, base, reliefC, cornerGap, reliefRings.length]);
    if (autoTried.current === key) return;
    autoTried.current = key;
    applyRelief(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, autoRelief, reliefRings.length, lines, mat, base, reliefC, cornerGap]);
  const angles = [...new Set(lines.map((l) => Math.abs(Number(l.angle) || 0)).filter((a) => a > 0))].sort((a, b) => a - b);
  const loose = model.errors.length;
  const setMat = (patch) => onChange(patch);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[96vh] max-w-6xl overflow-y-auto" onEscapeKeyDown={(e) => { if (escapeIsForFullscreen()) e.preventDefault(); }}>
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
                  <CalcInput className="h-7 w-14 px-1.5 text-xs" value={angle} onChange={(e) => setAngle(e.target.value)} />
                </label>
              </div>
              <FlatView regions={regions} lines={lines} model={model} mode={mode} selected={selected} snaps={snaps} origin={origin} onPick={pick} onSelect={setSelected} onMoveLine={(id, d, copy) => moveLine(id, d, copy)} checks={checks} />
              <div className="flex flex-wrap gap-1.5">
                <Button variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={auto} title={tr("Линии между внутренними углами контура (развёртка коробки)")}><Wand2 className="h-3.5 w-3.5" />{tr("Авто по углам")}</Button>
                <Button variant="outline" size="sm" className="h-7 text-xs" disabled={!lines.length} onClick={() => setLines(lines.map((l) => ({ ...l, angle: -l.angle })))}>{tr("Все наоборот")}</Button>
                <Button variant="outline" size="sm" className="h-7 text-xs" disabled={!lines.length} onClick={() => { setLines([]); setSelected(null); }}>{tr("Очистить")}</Button>
                {base && <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => onChange({ bend_base: null })}>{tr("Основание — самая большая грань")}</Button>}
              </div>
              {sel && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50/60 px-2 py-1.5 text-xs">
                  <span className="font-medium">{tr("Линия {0}", lines.indexOf(sel) + 1)}:</span>
                  <span className="text-zinc-500" title={tr("Перпендикулярно линии: горизонталь — вверх, вертикаль — вправо (минус — обратно)")}>{tr("сдвиг Δ, мм")}</span>
                  <CalcInput className="h-7 w-16 px-1.5 text-xs" value={shift} onChange={(e) => setShift(e.target.value)} />
                  <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => { const d = evalNumber(shift); if (Number.isFinite(d) && d) moveLine(sel.id, d * lineNormalSign(sel), false); }}><MoveVertical className="h-3.5 w-3.5" />{tr("Переместить")}</Button>
                  <span className="text-zinc-500">×</span>
                  <CalcInput className="h-7 w-10 px-1.5 text-xs" value={copies} onChange={(e) => setCopies(e.target.value)} title={tr("Число копий")} />
                  <Button variant="outline" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={() => { const d = evalNumber(shift); const n = Math.max(1, Math.min(100, Math.round(evalNumber(copies) || 1))); if (Number.isFinite(d) && d) moveLine(sel.id, d * lineNormalSign(sel), true, n); }}><Copy className="h-3.5 w-3.5" />{tr("Копировать")}</Button>
                </div>
              )}
              {lines.length > 0 && (
                <div className="max-h-48 space-y-0.5 overflow-y-auto rounded-md border border-zinc-200 p-1">
                  {lines.map((l, i) => {
                    const up = (Number(l.angle) || 0) >= 0;
                    const kind = lineKind(l);
                    const L = Math.hypot(l.b.x - l.a.x, l.b.y - l.a.y);
                    return (
                      <div key={l.id || i} onClick={() => setSelected(l.id)} className={`flex flex-wrap items-center gap-1.5 rounded px-1.5 py-1 text-xs ${selected === l.id ? "bg-blue-50" : ""}`}>
                        <span className={`w-4 text-center font-semibold ${up ? "text-blue-600" : "text-red-600"}`}>{i + 1}</span>
                        {kind === "h" && <><span className="text-zinc-500">Y</span><NumBox value={l.a.y - origin.y} onCommit={(v) => setPosition(l, v)} title={tr("Положение от центра детали, мм")} /></>}
                        {kind === "v" && <><span className="text-zinc-500">X</span><NumBox value={l.a.x - origin.x} onCommit={(v) => setPosition(l, v)} title={tr("Положение от центра детали, мм")} /></>}
                        {kind === "o" && <span className="font-mono text-[10px] text-zinc-500">({fmt(l.a.x - origin.x)}; {fmt(l.a.y - origin.y)}) → ({fmt(l.b.x - origin.x)}; {fmt(l.b.y - origin.y)})</span>}
                        <span className="text-zinc-400" title={tr("Длина линии гиба")}>L {fmt(L)}</span>
                        <NumBox className="w-12" value={Math.abs(l.angle)} onCommit={(v) => patchLine(l.id, { angle: (up ? 1 : -1) * Math.min(180, Math.abs(v)) })} title={tr("Угол гиба, °")} />
                        <span className="text-zinc-400">°</span>
                        <button type="button" onClick={() => patchLine(l.id, { angle: -l.angle })} title={up ? tr("Вверх — сделать вниз") : tr("Вниз — сделать вверх")} className={`flex items-center gap-0.5 rounded border px-1 py-0.5 ${up ? "border-blue-200 text-blue-700" : "border-red-200 text-red-700"}`}>
                          {up ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}{up ? tr("вверх") : tr("вниз")}
                        </button>
                        <span className="text-zinc-400" title={tr("Длина развёртки гиба (зона, где металл гнётся и растягивается)")}>BA {fmt(bendAllowance(l.angle, mat))}</span>
                        {(model.unused || []).includes(l.id) && <span className="rounded bg-amber-100 px-1 text-[10px] text-amber-800" title={tr("Линия не делит деталь на части: должна идти по материалу от края до края")}>{tr("не делит деталь")}</span>}
                        <button type="button" onClick={(e) => { e.stopPropagation(); setLines(lines.filter((m) => m.id !== l.id)); }} className="ml-auto rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label={tr("Удалить")} title={tr("Удалить")}><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="space-y-2">
              <FoldPreview model={model} progress={progress} color={color} />
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" className="h-8 gap-1" disabled={!lines.length} onClick={() => setPlaying((v) => !v)}>{playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}{tr("Согнуть")}</Button>
                <input type="range" min={0} max={100} value={Math.round(progress * 100)} onChange={(e) => { setPlaying(false); setProgress(Number(e.target.value) / 100); }} className="min-w-[120px] flex-1" aria-label={tr("Сгиб, %")} />
                <span className="w-10 text-right text-xs tabular-nums text-zinc-600">{Math.round(progress * 100)}%</span>
              </div>
              <div className="grid grid-cols-3 gap-2 rounded-md border border-zinc-200 p-2">
                <label className="col-span-3 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500" title={tr("Где лежит зона гиба относительно линии (как «Гиб по эскизу» в SolidWorks)")}>
                  <span>{tr("Положение гиба")}</span>
                  <div className="inline-flex flex-wrap overflow-hidden rounded-md border border-zinc-300">
                    {POSITIONS.map(([v, label, hint]) => (
                      <button key={v} type="button" title={tr(hint)} onClick={() => setMat({ bend_pos: v })} className={`border-l border-zinc-300 px-2 py-1 text-xs first:border-l-0 ${mat.pos === v ? "bg-zinc-900 text-white" : "bg-white text-zinc-700 hover:bg-zinc-50"}`}>{tr(label)}</button>
                    ))}
                  </div>
                </label>
                <label className="space-y-0.5 text-[11px] text-zinc-500" title={tr("Толщина материала")}>
                  <span className="block">{tr("Толщина T, мм")}</span>
                  <NumBox className="w-full" value={mat.t} onCommit={(v) => { if (v > 0) { rememberThickness(v); setMat({ bend_t: v, thickness_mm: v, bend_r: undefined, bend_k: undefined }); } }} />
                </label>
                <label className="space-y-0.5 text-[11px] text-zinc-500" title={tr("Внутренний радиус гиба. Не задан — равен толщине; меняется вместе с T")}>
                  <span className="block">{tr("Радиус R внутр., мм")}{mat.autoR && <span className="text-emerald-600"> · {tr("авто")}</span>}</span>
                  <NumBox className="w-full" value={mat.r} onCommit={(v) => { if (v >= 0) setMat({ bend_r: v }); }} />
                </label>
                <label className="space-y-0.5 text-[11px] text-zinc-500" title={tr("Положение нейтрального слоя от внутренней стороны (доля толщины): сталь 0,33–0,5")}>
                  <span className="block">{tr("K-фактор")}{mat.autoK && <span className="text-emerald-600"> · {tr("авто")}</span>}</span>
                  <NumBox className="w-full" value={mat.k} onCommit={(v) => { if (v >= 0 && v <= 1) setMat({ bend_k: v }); }} title={tr("Обычно 0,3–0,5")} />
                </label>
              </div>
              <div className="space-y-0.5 text-xs text-zinc-600">
                {!(mat.autoR && mat.autoK) && (
                  <button type="button" className="text-[11px] text-blue-600 hover:underline" onClick={() => setMat({ bend_r: undefined, bend_k: undefined })} title={tr("R = T, K-фактор по отношению R/T (типичные значения для стали)")}>
                    {tr("R и K по толщине")}
                  </button>
                )}
                <div>{tr("Граней: {0}, линий гиба: {1}", model.faces.length, lines.length)}</div>
                {fb && lines.length > 0 && <div title={tr("Наружный габарит в системе основания (вдоль его длинной кромки), с радиусами гибов")}>{tr("В сборе: {0} × {1} × {2} мм", fmt(fb.x), fmt(fb.y), fmt(fb.z))}</div>}
                {(angles.length ? angles : [90]).map((a) => {
                  const d = bendDeduction(a, mat);
                  return (
                    <div key={a} title={tr("BA — длина зоны гиба на развёртке; OSSB — от вершины виртуального острого угла до начала дуги (снаружи); BD = 2·OSSB − BA — на сколько развёртка короче суммы наружных размеров полок")}>
                      {tr("Гиб {0}°: BA = {1} · BD = {2} · OSSB = {3} мм", fmt(a), fmt(d.ba), fmt(d.bd), fmt(d.ossb))}
                    </div>
                  );
                })}
                {mat.k > 0.5 && <div className="text-amber-700">{tr("K-фактор больше 0,5 — так не бывает (нейтральный слой не дальше середины толщины). Обычно 0,3–0,5.")}</div>}
                {mat.r === 0 && lines.length > 0 && <div className="text-amber-700">{tr("R = 0 — острый гиб: реальный внутренний радиус не меньше толщины инструмента, проверьте по таблице гибки.")}</div>}
                {lines.length > 0 && (
                  <label className="flex items-center gap-1.5 text-[11px] text-zinc-600" title={tr("Как «Автоматическая разгрузка» в SolidWorks: разгрузки углов и концов гибов сразу вырезаются в контуре (и в DXF)")}>
                    <input type="checkbox" className="h-3.5 w-3.5" checked={autoRelief} onChange={(e) => onChange({ bend_auto_relief: e.target.checked })} />
                    {tr("Разгрузки автоматически")}
                  </label>
                )}
                {checks && (checks.overlaps.length > 0 || needCorners.length > 0 || needEnds.length > 0 || checks.corners.some((c) => c.gap != null && c.gap < 0.05)) && (
                  <div className="space-y-1 rounded-md border border-red-200 bg-red-50 p-2 text-[11px] text-red-800">
                    {checks.overlaps.filter((o) => o.parallel).map((o, i) => (
                      <div key={"p" + i}>{tr("Линии {0} и {1}: зоны гиба перекрываются (между линиями {2} мм, нужно не меньше BA) — так согнуть нельзя.", lineNo(o.lines[0]), lineNo(o.lines[1]), fmt(o.dist))}</div>
                    ))}
                    {checks.corners.filter((c) => c.need || (c.gap != null && c.gap < 0.05)).map((c, i) => (
                      <div key={"c" + i}>
                        {tr("Угол (линии {0} и {1}):", lineNo(c.lines[0]), lineNo(c.lines[1]))}{" "}
                        {c.zoneHit && tr("зоны гиба пересекаются в металле — без разгрузки металл в углу рвётся.")}{" "}
                        {c.gap != null && (c.gap < -0.005
                          ? tr("полки заходят друг в друга на {0} мм.", fmt(-c.gap))
                          : c.gap < cornerGap - 1e-6 ? tr("зазор между полками {0} мм (нужно {1}).", fmt(Math.max(0, c.gap)), fmt(cornerGap)) : "")}
                      </div>
                    ))}
                    {checks.overlaps.filter((o) => !o.parallel && !checks.corners.some((c) => c.lines.includes(o.lines[0]) && c.lines.includes(o.lines[1]))).map((o, i) => (
                      <div key={"x" + i}>{tr("Линии {0} и {1}: зоны гиба пересекаются в металле.", lineNo(o.lines[0]), lineNo(o.lines[1]))}</div>
                    ))}
                    {needEnds.map((e, i) => (
                      <div key={"e" + i}>{tr("Линия {0}: гиб кончается в металле — без разгрузки гиба (паз у конца линии) металл там рвётся.", lineNo(e.line))}</div>
                    ))}
                    {reliefRings.length > 0 && (
                      <div className="flex flex-wrap items-end gap-2 pt-1">
                        <label className="space-y-0.5 text-zinc-600" title={tr("Насколько разгрузка выходит за зоны гиба (в CAD обычно 0,5·T)")}>
                          <span className="block">{tr("Запас разгрузки, мм")}</span>
                          <NumBox className="w-16" value={reliefC} onCommit={(v) => { if (v >= 0) onChange({ bend_relief_c: v }); }} />
                        </label>
                        <label className="space-y-0.5 text-zinc-600" title={tr("Зазор между торцами соседних полок в собранном углу")}>
                          <span className="block">{tr("Зазор в углу, мм")}</span>
                          <NumBox className="w-16" value={cornerGap} onCommit={(v) => { if (v >= 0) onChange({ bend_corner_gap: v }); }} />
                        </label>
                        <Button size="sm" className="h-7 text-xs" onClick={() => applyRelief(false)} title={tr("Вырезать в контуре детали разгрузки (как в SolidWorks/Inventor): в углах — металл из пересечения зон гиба, полки укорачиваются до зазора; у концов гибов — паз через всю зону гиба")}>
                          {tr("Добавить разгрузки ({0})", reliefRings.length)}
                        </Button>
                      </div>
                    )}
                  </div>
                )}
                {loose > 0 && <div className="text-amber-700">{tr("Часть граней не связана с основанием линиями гиба ({0})", loose)}</div>}
                <p className="text-[11px] leading-snug text-muted-foreground">{tr("Полоса на развёртке — зона гиба. В ней металл гнётся по радиусу R: нейтральный слой сохраняет длину, наружный растягивается, внутренний сжимается. Тёмная грань — основание (неподвижная).")}</p>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
