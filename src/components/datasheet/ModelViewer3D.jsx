import React, { useRef, useEffect, useState, useCallback } from "react";
import SheetTexts from "./SheetTexts";
import PlaneHeads from "./PlaneHeads";
import { draggedSheets, isSheetDrag } from "@/lib/sheetDrag";
import { Ruler, StickyNote, Crosshair, CircleDot, Focus, Spline } from "lucide-react";
import * as THREE from "three";
import { buildConstructionGroup } from "@/lib/construction3d";
import { notchedData } from "@/lib/edgeNotches";
import { generateHoles, getContours, holeParams, holeOutline, holeShapeOf, holeHandlePos, roundedContourPoints } from "@/lib/dxfHoles";
import { chamferSpecs, holeChamfer } from "@/lib/holeChamfer";
import { figureRegions } from "@/lib/reverseContour";
import { figureBounds } from "@/lib/placement";
import { computeFigurePieces, cutGuides, figureGuides } from "@/lib/figurePieces";
import { transformPiece } from "@/lib/pieceTransform";
import { pointInPolygon } from "@/lib/dxfSplit";
import { arcSteps, copyContourPoint, edgePathPoints, getFullCircle } from "@/lib/contourArcs";
import { ellipsePolygon } from "@/lib/construction";
import { objectPolyline, objectBounds, offsetObjectPoints } from "@/lib/drawObjects";
import { ellipseAxisPoints, ellipsePolyline, resizeEllipseHandle } from "@/lib/drawEllipse";
import { openEnds } from "@/lib/drawCloseSmooth";
import { guideTargets, objectBox, snapBox, snapPoint } from "@/lib/drawAlign";
import { arcThrough, bulgeThrough, circleFromDrag, edgeMidpoint, ellipseFromDrag, parseDimensionKey, pointsCenter, polygonFromDrag, polygonUnit, rectFromDrag, rotatePoints, setArcRadius } from "@/lib/drawShapes";
import {
  createOffsetPreview,
  updateOffsetPreview,
  disposeOffsetPreview,
} from "@/lib/offsetCopy";
import ViewerChips from "./ViewerChips";
import { makeTextSprite, drawLabel, measureText, measureInfo, dimensionLabels, pickLabelSprite, fmtMm } from "@/lib/measureLabels";
import { tr } from "@/lib/i18n";
import { bgAt, bgContains, bgCornerAt, bgCorners, bgResize } from "@/lib/bgImage";
import { useStoredState } from "@/hooks/use-stored-state";
import { evalNumber } from "@/lib/calc";
import { cutTool, figureTool, hasEdgeTools } from "@/lib/cutTools";
import { computeBridges, toLocal } from "@/lib/bridges";

// Маркер (узел, ручка) постоянного размера на экране: px — радиус в пикселях,
// r0 — радиус геометрии. Масштаб пересчитывается в каждом кадре.
// Поворот фигур модели вокруг общего центра (cx, cy) на a градусов:
// смещение каждой фигуры поворачивается вокруг центра, угол прибавляется.
function rotateFigureSet(figs, cx, cy, a, update) {
  const r = (a * Math.PI) / 180, c = Math.cos(r), sn = Math.sin(r);
  for (const f of figs) {
    const dx = f.ox - cx, dy = f.oy - cy;
    let ang = (((f.ang + a) % 360) + 360) % 360;
    if (ang > 180) ang -= 360;
    update(f.i, {
      offsetX: Math.round((cx + dx * c - dy * sn) * 100) / 100,
      offsetY: Math.round((cy + dx * sn + dy * c) * 100) / 100,
      angle: Math.round(ang * 100) / 100,
    });
  }
}

// Наибольшая высота подписи размера на экране, px.
const LABEL_MAX_PX = 26;

// Раскладка подписей размеров: надписи не налезают друг на друга. Подпись,
// которой мешают, отходит от своей точки привязки в свободное место (по
// направлению «точка привязки → надпись», затем вбок), выноска-пунктир
// показывает, к чему она относится. Сдвинутые мышью и измерения стоят на месте.
// Считается в экранном масштабе: пересчёт только при смене увеличения/набора.
function layoutDimLabels(st, pxPerUnit, rect) {
  const sprites = (st.labelSprites || []).filter((sp) => sp.userData && sp.userData.home && sp.parent);
  if (!sprites.length) return;
  const key = `${Math.round(pxPerUnit * 1000)}|${sprites.length}|${Math.round(rect.width)}x${Math.round(rect.height)}`;
  if (st.labelLayoutKey === key) return;
  st.labelLayoutKey = key;
  const pad = 3 / pxPerUnit;
  const k = st.commonScale || 1;
  const placed = [];
  const box = (sp, x, z) => ({ x0: x - sp.scale.x / 2 - pad, x1: x + sp.scale.x / 2 + pad, z0: z - sp.scale.y / 2 - pad, z1: z + sp.scale.y / 2 + pad });
  const hit = (b) => placed.some((q) => b.x0 < q.x1 && b.x1 > q.x0 && b.z0 < q.z1 && b.z1 > q.z0);
  const fixed = sprites.filter((sp) => sp.userData.userMoved || !sp.userData.leader);
  const free = sprites.filter((sp) => !(sp.userData.userMoved || !sp.userData.leader));
  for (const sp of fixed) placed.push(box(sp, sp.position.x, sp.position.z));
  for (const sp of free) {
    const h = sp.userData.home, ld = sp.userData.leader;
    let dx = h.x - ld.anchor.x, dz = h.z - ld.anchor.z;
    let dl = Math.hypot(dx, dz);
    if (dl < 1e-9) { dx = 0; dz = -1; dl = 1; }
    dx /= dl; dz /= dl;
    const step = sp.scale.y * 1.15;
    const cands = [[0, 0]];
    for (let n = 1; n <= 14; n++) {
      cands.push([dx * step * n, dz * step * n]);
      for (const s of [1, -1]) cands.push([dx * step * n - dz * s * step * n * 0.8, dz * step * n + dx * s * step * n * 0.8]);
    }
    let pick = cands[0];
    for (const c of cands) { if (!hit(box(sp, h.x + c[0], h.z + c[1]))) { pick = c; break; } }
    const x = h.x + pick[0], z = h.z + pick[1];
    sp.position.set(x, sp.position.y, z);
    const toMm = st.sceneToMm;
    if (toMm) { const p1 = toMm(x, z), p0 = toMm(h.x, h.z); sp.userData.auto = { dx: p1.x - p0.x, dy: p1.y - p0.y }; }
    else sp.userData.auto = { dx: pick[0] / k, dy: pick[1] / k };
    placed.push(box(sp, x, z));
    const shown = Math.hypot(pick[0], pick[1]) > 1e-9;
    ld.line.geometry.setFromPoints([new THREE.Vector3(ld.anchor.x, ld.y, ld.anchor.z), new THREE.Vector3(x, ld.y, z)]);
    ld.line.computeLineDistances();
    ld.line.visible = shown; ld.dot.visible = shown;
  }
}

const screenSized = (mesh, px, r0) => {
  mesh.userData.px = px;
  mesh.userData.r0 = r0;
  return mesh;
};

// Красные точки на концах незамкнутых линий (разрывы контура), постоянного
// размера на экране.
function addGapDots(group, objects, toScene) {
  const gaps = openEnds(objects);
  if (!gaps.length) return;
  const geom = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color: 0xdc2626, depthTest: false, depthWrite: false, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
  for (const p of gaps) {
    const m = screenSized(new THREE.Mesh(geom, mat), 4, 1);
    m.position.copy(toScene(p));
    m.renderOrder = 5;
    group.add(m);
  }
}

function makeNumberSprite(num, color) {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const hex = "#" + color.toString(16).padStart(6, "0");
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.beginPath();
  ctx.arc(32, 32, 27, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = hex;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = hex;
  ctx.font = "bold 34px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(num), 32, 33);
  const texture = new THREE.CanvasTexture(canvas);
  const spriteMat = new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true });
  const sprite = new THREE.Sprite(spriteMat);
  sprite.scale.set(14, 14, 1);
  return sprite;
}

// Значок замка на сгруппированных фигурах.
function makeLockSprite() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "rgba(255,255,255,0.95)";
  ctx.strokeStyle = "#7c3aed";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(32, 32, 29, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(32, 27, 9, Math.PI, 0);
  ctx.lineTo(41, 31);
  ctx.moveTo(23, 31);
  ctx.lineTo(23, 27);
  ctx.stroke();
  ctx.fillStyle = "#7c3aed";
  ctx.fillRect(18, 30, 28, 20);
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(32, 39, 3.5, 0, Math.PI * 2);
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true }));
  sprite.renderOrder = 24;
  return sprite;
}

// Пунктирный контур области «Куда» (точки — мм плана), поверх всего.
function makeAreaLine(pts, k, y, closed = true) {
  const list = closed && pts.length > 2 ? [...pts, pts[0]] : pts;
  const geom = new THREE.BufferGeometry().setFromPoints(list.map((p) => new THREE.Vector3(p.x * k, y, p.y * k)));
  const line = new THREE.Line(geom, new THREE.LineDashedMaterial({ color: 0x9333ea, dashSize: 3, gapSize: 2, depthTest: false, transparent: true }));
  line.computeLineDistances();
  line.renderOrder = 25;
  return line;
}

function distToSeg(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

// Расстояние до ребра контура: у дуги считаем по её ломаной.
function distToEdge(p, a, b) {
  const path = edgePathPoints(a, b);
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    best = Math.min(best, distToSeg(p, path[i], path[i + 1]));
  }
  return best;
}

// Ортогональный вид (2D, рисунок) можно увеличивать сильнее — до долей миллиметра.
const MAX_ZOOM_IN = 200;
const MAX_ZOOM_IN_2D = 5000;
const MAX_ZOOM_OUT = 8;

const VIEW_ANGLES = {
  iso: { pos: [0, 220, 315], ortho: false },
  iso2d: { pos: [0, 220, 315], ortho: true },
  top: { pos: [0, -920, 0.5], ortho: true },
  front: { pos: [0, 75, 350], ortho: false },
  side: { pos: [350, 75, 0], ortho: false },
};

const FLIP_TYPES = new Set(["polygon", "circle", "ring", "snake", "zigzag", "ellipse", "ovoid"]);

function dataToBuildParams(data) {
  return {
    type: data.construction_type, sides: data.side_lengths || [], angles: data.angles || [],
    radius: Number(data.ring_radius_mm) || 0, length: Number(data.length_mm) || 0,
    width: Number(data.width_mm) || 0, height: Number(data.height_mm) || 0,
    lightDirection: data.light_direction, roundedCorners: !!data.rounded_corners,
    cornerRadius: Number(data.corner_radius_mm) || 0, filled: !!data.filled,
    circleTruncated: !!data.circle_truncated, truncationMode: data.truncation_mode || "angle",
    truncationAngle: Number(data.truncation_angle) || 0, truncationChord: Number(data.truncation_chord) || 0,
    truncationArc: Number(data.truncation_arc) || 0, truncationRound: !!data.truncation_round,
    truncationRoundRadius: Number(data.truncation_round_radius) || 0,
    ellipseRx: Number(data.ellipse_rx_mm) || 0, ellipseRy: Number(data.ellipse_ry_mm) || 0,
    eggWidth: Number(data.egg_width_mm) || 0, eggHeight: Number(data.egg_height_mm) || 0, eggK: Number(data.egg_sharpness_k) || 0,
    viewAngle: data.view_angle || "iso",
    customContour: data.custom_contour,
    thickness: Number(data.thickness_mm) || 0,
  };
}

function getMmBounds(data) {
  if (!data) return { minX: 0, maxX: 1, minY: 0, maxY: 1 };
  const contours = getContours(data);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const c of contours) {
    if (c.kind === "circle") {
      minX = Math.min(minX, c.cx - c.r); maxX = Math.max(maxX, c.cx + c.r);
      minY = Math.min(minY, c.cy - c.r); maxY = Math.max(maxY, c.cy + c.r);
    } else if (c.points) {
      for (const p of c.points) {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      }
    }
  }
  if (!isFinite(minX)) return { minX: 0, maxX: 1, minY: 0, maxY: 1 };
  return { minX, maxX, minY, maxY };
}

// Рамка выделения (мм): window — все точки объекта внутри; crossing — объект
// задевает рамку (точка внутри или ребро пересекает её сторону).
function objectInBox(pts, r, crossing, closed) {
  if (!pts.length) return false;
  const inside = (p) => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1;
  if (!crossing) return pts.every(inside);
  if (pts.some(inside)) return true;
  const segHits = (a, b, c, d) => {
    const den = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
    if (Math.abs(den) < 1e-12) return false;
    const t = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / den;
    const u = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1;
  };
  const corners = [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }];
  const n = pts.length;
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    for (let k = 0; k < 4; k++) if (segHits(a, b, corners[k], corners[(k + 1) % 4])) return true;
  }
  return false;
}

// Точки нарисованной фигуры по введённым размерам: начальная точка протяжки
// (угол или центр) остаётся на месте, направление протяжки сохраняется.
// Поворот готовой фигуры вокруг центра её габарита (поле «Поворот, °»).
function turnBy(points, deg) {
  if (!Number.isFinite(deg) || !deg) return points;
  const b = pointsCenter(points);
  return rotatePoints(points, { x: b.x, y: b.y }, deg);
}
function promptPoints(meta, v) {
  const { tool, p0, sx, sy, fromCenter } = meta;
  if (tool === "polygon" && meta.unit) {
    // Правильный: масштаб по последнему изменённому полю (они пересчитаны в ShapeSizePrompt).
    const u = meta.unit, key = [v._key, "s", "w", "h", "d"].find((k) => k && u[k] && v[k] > 0);
    if (!key) return null;
    const k = v[key] / u[key];
    if (fromCenter) {
      const a0 = Number.isFinite(v.rot) ? (v.rot * Math.PI) / 180 : meta.a0;
      return { points: polygonFromDrag(p0, { x: p0.x + Math.cos(a0) * k, y: p0.y + Math.sin(a0) * k }, { fromCenter: true, sides: meta.sides }).points };
    }
    const p1 = { x: p0.x + sx * u.w * k, y: p0.y + sy * u.h * k };
    return { points: turnBy(polygonFromDrag(p0, p1, { fromCenter: false, sides: meta.sides }).points, v.rot) };
  }
  if (tool === "rect" || tool === "ellipse" || (tool === "polygon" && !fromCenter)) {
    const w = v.w, h = v.h;
    const p1 = fromCenter ? { x: p0.x + w / 2, y: p0.y + h / 2 } : { x: p0.x + sx * w, y: p0.y + sy * h };
    if (tool === "rect") return { points: turnBy(rectFromDrag(p0, p1, { fromCenter }).points, v.rot) };
    if (tool === "ellipse") {
      const el = ellipseFromDrag(p0, p1, { fromCenter });
      return { points: ellipseAxisPoints(el.cx, el.cy, el.rx, el.ry) };
    }
    return { points: polygonFromDrag(p0, p1, { fromCenter: false, sides: meta.sides }).points };
  }
  if (tool === "circle") {
    const d = v.d;
    const p1 = fromCenter ? { x: p0.x + d / 2, y: p0.y } : { x: p0.x + sx * d, y: p0.y + sy * d };
    return { points: circleFromDrag(p0, p1, { fromCenter }).points };
  }
  if (tool === "polygon") {
    const r = v.d / 2;
    return { points: polygonFromDrag(p0, { x: p0.x + Math.cos(meta.a0) * r, y: p0.y + Math.sin(meta.a0) * r }, { fromCenter: true, sides: meta.sides }).points };
  }
  if (tool === "rotate") return { points: rotatePoints(meta.base, { x: meta.cx, y: meta.cy }, v.ang) };
  if (tool === "arc") {
    const a = { x: meta.start.x, y: meta.start.y };
    const b = { x: Math.round((a.x + meta.dir.x * v.c) * 100) / 100, y: Math.round((a.y + meta.dir.y * v.c) * 100) / 100 };
    if (!meta.bulge) return { points: [a, b] };
    const pts = [{ ...a, bulge: meta.bulge }, b];
    if (v.r === undefined) return { points: pts };
    const out = setArcRadius(pts, false, 0, v.r);
    return out ? { points: out } : { error: tr("Радиус меньше половины хорды") };
  }
  return null;
}

// Поля размеров после протяжки: Enter — следующее поле, на последнем — готово;
// Tab — между полями; Esc — оставить как нарисовано.
function ShapeSizePrompt({ prompt, onApply, onClose }) {
  const [values, setValues] = useState(() => Object.fromEntries(prompt.fields.map((f) => [f.key, String(f.value)])));
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const refs = useRef([]);
  const lastKey = useRef(null); // какое поле правили последним (у связанных полей — от него масштаб)
  useEffect(() => {
    const el = refs.current[step];
    if (el) { el.focus(); el.select(); }
  }, [step]);
  // Поля после текущего, помеченные later (радиус дуги), ещё не применяются:
  // новая хорда сначала сохраняет изгиб, радиус задают следующим шагом.
  const numbers = (upTo) => Object.fromEntries(prompt.fields
    .filter((f, i) => !(f.later && i > upTo))
    .map((f) => [f.key, evalNumber(values[f.key])]));
  const apply = (upTo = prompt.fields.length - 1) => {
    const nums = numbers(upTo);
    const bad = prompt.fields.some((f) => f.key in nums && (f.signed ? !Number.isFinite(nums[f.key]) : !(nums[f.key] > 0)));
    if (bad) { setError(tr("Введите положительное число")); return false; }
    if (lastKey.current && lastKey.current in nums) nums._key = lastKey.current;
    const err = onApply(nums);
    if (err) { setError(err); return false; }
    return true;
  };
  return (
    <div
      className="absolute z-30 flex items-center gap-1.5 rounded-lg border border-blue-300 bg-white px-2 py-1.5 shadow-lg"
      style={{ left: prompt.x + 14, top: prompt.y + 14 }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {prompt.fields.map((f, i) => (
        <label key={f.key} className={`flex items-center gap-1 text-[11px] ${i === step ? "text-blue-700" : "text-zinc-500"}`}>
          {f.label}
          <input
            ref={(el) => { refs.current[i] = el; }}
            value={values[f.key]}
            inputMode="decimal"
            onFocus={() => setStep(i)}
            onChange={(e) => {
              const text = e.target.value;
              const next = { ...values, [f.key]: text };
              lastKey.current = f.key;
              // Правильный многоугольник: грань, ширина, высота, диаметр связаны.
              const u = prompt.meta?.unit;
              const num = evalNumber(text);
              if (u && u[f.key] && num > 0) {
                const k = num / u[f.key];
                for (const g of prompt.fields) if (g.key !== f.key && u[g.key]) next[g.key] = String(Math.round(u[g.key] * k * 10) / 10);
              }
              setValues(next);
              setError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (!apply(i)) return;
              // У дуги новая хорда при том же изгибе меняет и радиус — показываем его.
              if (prompt.meta?.tool === "arc" && f.key === "c" && prompt.meta.bulge && values.r !== undefined) {
                const c = evalNumber(values.c);
                const r = c / (2 * Math.sin(2 * Math.atan(Math.abs(prompt.meta.bulge))));
                setValues((v) => ({ ...v, r: String(Math.round(r * 10) / 10) }));
              }
              if (i < prompt.fields.length - 1) setStep(i + 1);
              else onClose();
            }}
            className={`w-20 rounded border px-1.5 py-0.5 text-right font-mono text-xs focus:outline-none ${i === step ? "border-blue-600 ring-1 ring-blue-600" : "border-zinc-300"}`}
          />
          <span className="text-zinc-400">{f.unit || tr("мм")}</span>
        </label>
      ))}
      <button type="button" title={tr("Готово")} onClick={() => { if (apply()) onClose(); }} className="rounded bg-blue-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-blue-700">↵</button>
      <button type="button" title={tr("Оставить как нарисовано (Esc)")} onClick={onClose} className="rounded px-1 text-zinc-400 hover:text-zinc-700">✕</button>
      {error && <span className="absolute left-0 top-full mt-1 whitespace-nowrap rounded bg-red-600 px-2 py-0.5 text-[11px] text-white">{error}</span>}
    </div>
  );
}

export default function ModelViewer3D({
  minimal = false, // телефон: без линеек, сетки, осей, плашки справа и шапки листа
  planeHeads = null,
  collapsedPlanes = [],
  onPlaneMinimize = null,
  onPlaneOpen = null,
  onPlaneClose = null,
  onPlaneRestore = null,
  onReturnToModel = null,
  texts = null,
  onTextsChange = null,
  textPlacing = false,
  onTextPlaced = null,
  onAddNote = null,
  areaPick = false,
  onAreaPicked = null,
  nestArea = null,
  figures = [],
  overlapInfo = null,
  activeIndex = 0,
  holes: vizHoles = [], holeGuides: vizGuides = null, cutLines: vizCutLines = [], pieces: vizPieces = [], selectedPieces: vizSelectedPieces = [],
  selectedLineIndex = null,
  selectedHole = null,
  // Вкладка ряда в окне «Отверстия»: отверстия этого ряда активной фигуры подсвечены.
  holeRowHighlight = null, cutRowHighlight = null,
  selectedLineAngle = null,
  selectedLineLength = null,
  selectedLinePos = null,
  selectedPieceIndex = null,
  selectedPieceAngle = null,
  interactionMode = "select",
  pieceTransforms = [],
  hiddenPieces = [],
  orthoMode = false,
  interactionRef = null,
  onSelectFigure = () => {},
  selectedFigureIds = [],
  onPickFigure = null,
  onPickFigures = null,
  onUpdateTransform = () => {},
  onUpdateWorkPlane = () => {},
  workPlane = { width: 1222, height: 2444 },
  hideModel = false,
  dxfScope = "active",
  onCustomViewChange,
  viewResetVersion = 0,
  drawMode = false,
  drawObjects = null,
  underlayObjects = null,
  drawSelectedId = null,
  drawSelectedIds = [],
  edgePickOnly = false,
  onSelectObject = () => {},
  onEditObject = () => {},
  onMoveObjects = null,
  onContextMenu = null,
  onCopyObjects = null,
  onCreateObject = () => {},
  onTrimAt = () => {},
  onPaintAt = null,
  nestMarks = [],
  // Подсветка фигур (панель «Заполнить»: щелчок по строке) — заливка, контур, рамка.
  highlightFigureIds = [],
  drawSelectedVertex = null,
  onSelectVertex,
  drawTool = null,
  onToolChange = () => {},
  drawOffsetScope = "contour",
  onOffsetScopeChange,
  measurements = [],
  showDims = false,
  onAddMeasurement = () => {},
  selectedMeasureId = null,
  onSelectMeasure = null,
  onHideDim = null,
  figureHoles = false,
  hiddenDims = [],
  dimOnlyIds = null,
  drawShapeOptions = { from: "corner", sides: 6 },
  // «2D модель»: фигура протяжкой сразу становится новой фигурой листа.
  dxfShapeTool = null,
  onCreateFigureShape = null,
  onEditFigureShape = null,
  onFilletAt = () => {},
  onEditDimension = null,
  onShapeDrawn = null,
  // Другие рабочие области рядом с этой: [{ id, name, x, w, h, rings }] (x — центр по оси X, мм).
  sidePlanes = null,
  onSidePlaneClick = null,
  onDropSheets = null,
  workPlaneName = "",
  bgImages = [],
  bgSelectedId = null,
  onBgChange = () => {},
  onBgSelect = () => {},
  bgCalibrating = false,
  onBgCalibrate = () => {},
}) {
  const mountRef = useRef(null);
  const overlayRef = useRef(null);
  const topRulerRef = useRef(null);
  const leftRulerRef = useRef(null);
  const rulerCornerRef = useRef(null);
  const selectBoxRef = useRef(null);
  const offsetOverlayRef = useRef(null);
  const [offsetChip, setOffsetChip] = useState(null);
  // Правка размера щелчком по его подписи: поле ввода на месте подписи.
  const [labelEdit, setLabelEdit] = useState(null);
  // Размеры только что нарисованной фигуры: поля по очереди, Enter — дальше.
  const [shapePrompt, setShapePrompt] = useState(null);
  // Сетка рабочей плоскости в реальных единицах: "mm" (клетка 1 мм), "cm" (1 см) или выключена.
  const [gridUnit, setGridUnit] = useStoredState(minimal ? "dxf.m.gridUnit" : "dxf.gridUnit.v2", minimal ? null : "cm", (v) => v === null || v === "mm" || v === "cm");
  // Центральные оси листа (начало координат «Свойств» — их пересечение).
  const [showAxes, setShowAxes] = useStoredState(minimal ? "dxf.m.centerAxes" : "dxf.centerAxes", !minimal, (v) => typeof v === "boolean");
  // Линии рисунка листа (незамкнутые: профили, надписи импорта) поверх модели.
  const [showUnderlay, setShowUnderlay] = useStoredState("dxf.drawUnderlay", true, (v) => typeof v === "boolean");
  const hasUnderlay = !drawMode && !!(underlayObjects && underlayObjects.length);
  // Отверстия в 3D: false — красные контуры (как в DXF), true — сквозные в металле.
  const [holes3d, setHoles3d] = useStoredState("dxf.holes3d", true, (v) => typeof v === "boolean");
  // Линейки вдоль верхнего и левого края рабочей плоскости (в см) — только в виде сверху.
  const [showRuler, setShowRuler] = useStoredState(minimal ? "dxf.m.showRuler" : "dxf.showRuler.v2", !minimal, (v) => typeof v === "boolean");

  // Картинка-подложка: плоскость с текстурой между рабочей плоскостью и сеткой,
  // поэтому она всегда под рисунком и моделью. Выделенная — с рамкой и углами.
  const rebuildBg = () => {
    const st = stateRef.current;
    const scene = st.scene;
    const back = st.backScene;
    if (!scene || !back) return;
    if (st.bgFrameGroup) {
      scene.remove(st.bgFrameGroup);
      st.bgFrameGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      st.bgFrameGroup = null;
    }
    if (st.bgGroup) {
      back.remove(st.bgGroup);
      st.bgGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      st.bgGroup = null;
    }
    const pc = st.planeCorner;
    const cs = st.commonScale;
    // Перетаскиваемая картинка рисуется с живыми координатами.
    const live = st.bgLive;
    const list = (st.bgImages || []).map((b) => (live && b.id === live.id ? live : b)).filter((b) => b && !b.hidden && b.src);
    // Текстуры — по src: лишние освобождаются.
    st.bgTex = st.bgTex instanceof Map ? st.bgTex : new Map();
    const want = new Set(list.map((b) => b.src));
    for (const [src, tex] of st.bgTex) if (!want.has(src)) { tex.dispose(); st.bgTex.delete(src); }
    if (!list.length || !pc || !cs) return;
    const y = -60 + 0.15;
    const group = new THREE.Group();
    list.forEach((b, i) => {
      if (!st.bgTex.has(b.src)) {
        const tex = new THREE.TextureLoader().load(b.src);
        tex.colorSpace = THREE.SRGBColorSpace;
        st.bgTex.set(b.src, tex);
      }
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: st.bgTex.get(b.src), transparent: true, opacity: Number.isFinite(b.opacity) ? b.opacity : 0.6, side: THREE.DoubleSide, depthTest: false, depthWrite: false })
      );
      mesh.rotation.x = -Math.PI / 2;
      // Верх картинки — к верху экрана, правый край — вправо (как у сетки и линеек).
      mesh.scale.set(b.w * cs * pc.dirX, b.h * cs * pc.dirZ, 1);
      mesh.position.set(b.x * cs, y, b.y * cs);
      // Порядок в списке — порядок наложения: последняя сверху.
      mesh.renderOrder = -0.9 + i * 0.001;
      group.add(mesh);
    });
    const bg = list.find((b) => b.id === st.bgSelectedId);
    // Рамка и углы выделенной картинки — поверх всего (в основной сцене).
    const frameGroup = new THREE.Group();
    if (bg) {
      const pts = bgCorners(bg).map((c) => new THREE.Vector3(c.x * cs, y + 0.5, c.y * cs));
      const frame = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x2563eb, depthTest: false, depthWrite: false }));
      frame.renderOrder = 13;
      frameGroup.add(frame);
      if (!bg.locked) {
        const handles = new THREE.Points(new THREE.BufferGeometry().setFromPoints(pts), new THREE.PointsMaterial({ color: 0x2563eb, size: 9, sizeAttenuation: false, depthTest: false, depthWrite: false }));
        handles.renderOrder = 14;
        frameGroup.add(handles);
      }
    }
    group.renderOrder = -0.8;
    back.add(group);
    st.bgGroup = group;
    scene.add(frameGroup);
    st.bgFrameGroup = frameGroup;
  };
  useEffect(() => {
    rebuildBg();
     
  }, [bgImages, bgSelectedId]);
  // «Заполнить»: голубой кружок — что раскладываем, фиолетовый — куда.
  // Отдельная группа: метки меняются без перестройки чертежа и камеры.
  useEffect(() => {
    const st = stateRef.current;
    const scene = st.scene;
    if (!scene) return;
    if (st.nestGroup) {
      scene.remove(st.nestGroup);
      st.nestGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } });
      st.nestGroup = null;
    }
    if (!nestMarks.length) return;
    const group = new THREE.Group();
    group.renderOrder = 20;
    const k = st.commonScale || 1;
    const y = (st.topY || 0) + 2;
    for (const m of nestMarks) {
      if (m.kind === "lock") {
        const lock = makeLockSprite();
        lock.position.set(m.x * k, y, m.y * k);
        lock.userData.mm = { x: m.x, y: m.y };
        screenSized(lock, 26, 1);
        group.add(lock);
        continue;
      }
      const color = m.kind === "target" ? 0x9333ea : 0x0ea5e9;
      const marker = new THREE.Group();
      const disc = new THREE.Mesh(new THREE.CircleGeometry(6, 32), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.95 }));
      const ring = new THREE.Mesh(new THREE.RingGeometry(6, 10, 40), new THREE.MeshBasicMaterial({ color, depthTest: false, side: THREE.DoubleSide }));
      const dot = new THREE.Mesh(new THREE.CircleGeometry(m.kind === "target" ? 2.5 : 3.5, 24), new THREE.MeshBasicMaterial({ color, depthTest: false }));
      for (const [mesh, order] of [[disc, 21], [ring, 22], [dot, 23]]) {
        mesh.rotation.x = -Math.PI / 2;
        mesh.renderOrder = order;
        marker.add(mesh);
      }
      marker.position.set(m.x * k, y, m.y * k);
      marker.userData.mm = { x: m.x, y: m.y };
      screenSized(marker, 9, 10);
      group.add(marker);
    }
    scene.add(group);
    st.nestGroup = group;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(nestMarks)]);
  useEffect(() => {
    const st = stateRef.current;
    const drawArea = () => {
      if (st.areaLine) { st.scene?.remove(st.areaLine); st.areaLine.geometry.dispose(); st.areaLine.material.dispose(); st.areaLine = null; }
      if (!st.scene || !st.nestArea || st.nestArea.length < 3) return;
      st.areaLine = makeAreaLine(st.nestArea, st.commonScale || 1, (st.topY || 0) + 3);
      st.areaLineScale = st.commonScale || 1;
      st.scene.add(st.areaLine);
    };
    st.nestArea = nestArea;
    st.drawArea = drawArea;
    drawArea();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(nestArea)]);

  // Масштаб по двум точкам: отмена убирает начатую линию.
  useEffect(() => {
    if (bgCalibrating) return;
    const st = stateRef.current;
    st.calibA = null;
    if (st.calibLine) {
      st.scene?.remove(st.calibLine);
      st.calibLine.geometry.dispose();
      st.calibLine.material.dispose();
      st.calibLine = null;
    }
  }, [bgCalibrating]);
  const stateRef = useRef({ renderer: null, scene: null, camera: null, figGroups: [], raf: null, azimuth: 0, polar: 0, dragging: false, lastX: 0, lastY: 0, dragMode: null, sceneToMm: null, mmToScene: null, topY: 0, handlePos: null, commonScale: 1, orbitCenter: null, orbitRadius: 600, orthoHalfH: 200, fitCamera: null, applyCamera: null, draggingFigure: null });

  const activeData = figures[activeIndex]?.data || figures[0]?.data || null;
  const viewChangeRef = useRef(onCustomViewChange);
  viewChangeRef.current = onCustomViewChange;
  stateRef.current.hideModel = hideModel;
  stateRef.current.areaPick = areaPick;
  stateRef.current.onAreaPicked = onAreaPicked;
  stateRef.current.dxfScope = dxfScope;
  stateRef.current.drawMode = drawMode;
  stateRef.current.drawTool = drawTool;
  stateRef.current.drawOffsetScope = drawOffsetScope;
  stateRef.current.onOffsetScopeChange = onOffsetScopeChange;
  stateRef.current.onToolChange = onToolChange;
  stateRef.current.drawObjects = drawObjects;
  stateRef.current.drawSelectedId = drawSelectedId;
  stateRef.current.drawSelectedIds = drawSelectedIds;
  stateRef.current.edgePickOnly = edgePickOnly;
  stateRef.current.drawSelected = (drawObjects || []).find((o) => o.id === drawSelectedId) || null;
  stateRef.current.onSelectObject = onSelectObject;
  stateRef.current.onCreateObject = onCreateObject;
  stateRef.current.onTrimAt = onTrimAt;
  stateRef.current.onPaintAt = onPaintAt;
  stateRef.current.onAddMeasurement = onAddMeasurement;
  stateRef.current.onSelectMeasure = onSelectMeasure;
  stateRef.current.measurements = measurements;
  stateRef.current.selectedMeasureId = selectedMeasureId;
  stateRef.current.drawShapeOptions = drawShapeOptions;
  stateRef.current.dxfShapeTool = drawMode ? null : dxfShapeTool;
  stateRef.current.onCreateFigureShape = onCreateFigureShape;
  stateRef.current.onFilletAt = onFilletAt;
  stateRef.current.onEditDimension = onEditDimension;
  stateRef.current.onShapeDrawn = onShapeDrawn;
  stateRef.current.bgImages = bgImages;
  stateRef.current.sidePlanes = sidePlanes;
  stateRef.current.onSidePlaneClick = onSidePlaneClick;
  stateRef.current.bgSelectedId = bgSelectedId;
  stateRef.current.onBgChange = onBgChange;
  stateRef.current.onBgSelect = onBgSelect;
  stateRef.current.bgCalibrating = bgCalibrating;
  stateRef.current.onBgCalibrate = onBgCalibrate;
  stateRef.current.setLabelEdit = setLabelEdit;
  stateRef.current.setShapePrompt = setShapePrompt;
  // Смещения надписей и сами надписи: смещения живут до конца сеанса рисования.
  if (!stateRef.current.labelOffsets) stateRef.current.labelOffsets = {};
  if (!stateRef.current.labelSprites) stateRef.current.labelSprites = [];
  stateRef.current.activeIndex = activeIndex;

  // Размер надписи в единицах сцены: она остаётся читаемой при любом масштабе.
  const labelHeight = () => Math.max((stateRef.current.commonScale || 1) * 45, 4);

  // Предпросмотр рисуемой фигуры (прямоугольник, окружность, дуга...) и её размер.
  const clearShapePreview = useCallback(() => {
    const st = stateRef.current;
    for (const key of ["shapePreviewLine", "shapeLabel", "groupPreview"]) {
      const obj = st[key];
      if (obj && st.overlayGroup) st.overlayGroup.remove(obj);
      if (obj?.geometry) obj.geometry.dispose();
      if (obj?.material) obj.material.dispose();
      st[key] = null;
    }
    st.shapeLabelText = null;
  }, []);

  const cancelShapeDraft = useCallback(() => {
    const st = stateRef.current;
    st.shapeDraft = null;
    st.arcDraft = null;
    clearShapePreview();
  }, [clearShapePreview]);

  // Начатое измерение живёт до смены инструмента или объекта.
  const clearMeasurePreview = useCallback(() => {
    const st = stateRef.current;
    if (st.measurePreviewLine && st.overlayGroup) {
      st.overlayGroup.remove(st.measurePreviewLine);
      st.measurePreviewLine.geometry.dispose();
      st.measurePreviewLine.material.dispose();
    }
    st.measurePreviewLine = null;
    st.measureStart = null;
    st.measureLabel = null;
    st.measureLabelText = null;
  }, []);

  const clearDrawOffset = useCallback(() => {
    const st = stateRef.current;
    if (st.offsetPreview) {
      disposeOffsetPreview(st.offsetPreview, st.overlayGroup);
      st.offsetPreview = null;
    }
    st.offsetBase = null;
    st.offsetDrag = null;
    st.offsetCand = null;
    st.offsetAnchorScene = null;
    st.offsetValue = 0;
    setOffsetChip(null);
  }, []);

  // Копия показывается превью поверх макета: стрелки — куда она смещается,
  // Δ — на сколько. Сам объект при этом не меняется.
  const renderOffsetCopy = useCallback((value) => {
    const st = stateRef.current;
    const base = st.offsetBase;
    const preview = st.offsetPreview;
    if (!base || !preview || !st.mmToScene) return;
    const cand = offsetObjectPoints(base.object, value, base.scope, base.edgeIndex);
    if (!cand) return;
    // Дуги и эллипс в превью — гладкие кривые, а не хорды между опорными точками.
    const isEllipse = !!base.object.ellipse;
    const denseCand = isEllipse ? ellipsePolyline(cand) : objectPolyline({ points: cand, closed: base.closed });
    const from = base.from;
    const topY = st.topY || 0;
    const toScene = (p) => {
      const s = st.mmToScene(p.x, p.y);
      return new THREE.Vector3(s.x, topY + 0.6, s.z);
    };
    const arrows = [];
    const n = preview.arrows.length;
    const mid = (list) => (list.length === 2
      ? { x: (list[0].x + list[1].x) / 2, y: (list[0].y + list[1].y) / 2 }
      : list[Math.floor(list.length / 2)]);
    if (n === 1) {
      arrows.push({ from: toScene(mid(from)), to: toScene(mid(denseCand)) });
    } else {
      // Стрелки по контуру показывают, куда ставится копия.
      const last = base.closed ? from.length : from.length - 1;
      // Стрелка — от точки контура к ближайшей точке копии (по нормали):
      // число точек у копии другое, по номеру они не совпадают.
      const nearest = (p) => {
        let best = denseCand[0], bd = Infinity;
        const m = denseCand.length, segs = base.closed ? m : m - 1;
        for (let j = 0; j < segs; j++) {
          const a = denseCand[j], b = denseCand[(j + 1) % m];
          const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1e-12;
          const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2));
          const q = { x: a.x + dx * t, y: a.y + dy * t };
          const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
          if (d < bd) { bd = d; best = q; }
        }
        return best;
      };
      for (let i = 0; i < n; i++) {
        const k = Math.min(from.length - 1, Math.round((i * last) / (base.closed ? n : n - 1)));
        arrows.push({ from: toScene(from[k]), to: toScene(nearest(from[k])) });
      }
    }
    updateOffsetPreview(preview, {
      points: denseCand.map(toScene),
      arrows,
      handles: base.closed ? [] : [toScene(cand[0]), toScene(cand[cand.length - 1])],
    });
    const anchor = base.closed
      ? { x: from.reduce((s, p) => s + p.x, 0) / from.length, y: from.reduce((s, p) => s + p.y, 0) / from.length }
      : mid(denseCand);
    const a = st.mmToScene(anchor.x, anchor.y);
    st.offsetAnchorScene = new THREE.Vector3(a.x, topY + 1, a.z);
    st.offsetValue = value;
    st.offsetCand = cand;
    setOffsetChip({ value: Math.round(value * 10) / 10 });
  }, []);

  // Копия становится новым объектом — оригинал остаётся на месте.
  const commitOffsetCopy = useCallback(() => {
    const st = stateRef.current;
    const cand = st.offsetCand;
    const base = st.offsetBase?.object || null;
    const closed = !!st.offsetBase?.closed;
    const value = st.offsetValue || 0;
    clearDrawOffset();
    // Копия эллипса остаётся эллипсом.
    if (cand && Math.abs(value) >= 0.5) st.onCreateObject?.(cand, closed, base && base.ellipse ? { ellipse: true } : null);
  }, [clearDrawOffset]);

  useEffect(() => {
    stateRef.current.showRuler = showRuler;
    stateRef.current.rulerKey = null;
  }, [showRuler]);

  // Смена инструмента или объекта не должна тянуть за собой начатую копию.
  useEffect(() => {
    // Объект, выделенный самим смещением (клик по невыделенному), копию не сбрасывает.
    const keep = stateRef.current.offsetKeepId;
    stateRef.current.offsetKeepId = null;
    if (keep && keep === drawSelectedId && drawTool === "edge") return;
    clearDrawOffset();
    clearMeasurePreview();
     
  }, [drawTool, drawSelectedId, drawMode]);

  // Начатая фигура сбрасывается при смене инструмента и по Esc.
  useEffect(() => {
    cancelShapeDraft();
  }, [drawTool, drawMode, dxfShapeTool, cancelShapeDraft]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      const st = stateRef.current;
      // Первый Esc — сбросить начатую фигуру/замер; инструмент остаётся (второй Esc — выход).
      if (st.shapeDraft || st.arcDraft) { cancelShapeDraft(); e.preventDefault(); }
      else if (st.measureStart) { clearMeasurePreview(); e.preventDefault(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [cancelShapeDraft, clearMeasurePreview]);

  // Линейки рабочей плоскости: экранные координаты её левого верхнего угла и масштаб
  // (px на мм) берутся из камеры. Перерисовка — только когда вид изменился.
  const updateRulers = useCallback((camera, rect) => {
    const st = stateRef.current;
    const top = topRulerRef.current, left = leftRulerRef.current;
    if (!top || !left) return;
    const pc = st.planeCorner;
    const isTop = camera.isOrthographicCamera && Math.abs(st.polar || 0) < 1e-6;
    const show = !!st.showRuler && !!pc && isTop;
    if (!show) {
      top.style.display = "none";
      left.style.display = "none";
      if (rulerCornerRef.current) rulerCornerRef.current.style.display = "none";
      st.rulerKey = null;
      return;
    }
    const toScreen = (x, z) => {
      const v = new THREE.Vector3(x, pc.y, z).project(camera);
      return { x: (v.x * 0.5 + 0.5) * rect.width, y: (-v.y * 0.5 + 0.5) * rect.height };
    };
    const o = toScreen(pc.x, pc.z);
    const ax = toScreen(pc.x + pc.dirX * 100 * pc.scale, pc.z);
    const az = toScreen(pc.x, pc.z + pc.dirZ * 100 * pc.scale);
    // Какая ось плоскости идёт по экрану горизонтально.
    const xHoriz = Math.abs(ax.x - o.x) >= Math.abs(az.x - o.x);
    const h = xHoriz ? { d: (ax.x - o.x) / 100, len: pc.wMm } : { d: (az.x - o.x) / 100, len: pc.hMm };
    const v = xHoriz ? { d: (az.y - o.y) / 100, len: pc.hMm } : { d: (ax.y - o.y) / 100, len: pc.wMm };
    const key = [o.x, o.y, h.d, v.d, rect.width, rect.height].map((n) => Math.round(n * 100)).join(",");
    if (key === st.rulerKey) return;
    st.rulerKey = key;
    const SIZE = 20;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // Лист на экране. Линейки стоят вплотную к его верхнему и левому краю и
    // занимают только его длину; край вне экрана — линейка прижимается к краю вида.
    const sx0 = Math.min(o.x, o.x + h.d * h.len), sx1 = Math.max(o.x, o.x + h.d * h.len);
    const sy0 = Math.min(o.y, o.y + v.d * v.len), sy1 = Math.max(o.y, o.y + v.d * v.len);
    const clamp = (val, lo, hi) => Math.max(lo, Math.min(hi, val));
    const topY = clamp(sy0 - SIZE, 0, rect.height - SIZE);
    const leftX = clamp(sx0 - SIZE, 0, rect.width - SIZE);
    const tx0 = clamp(sx0, leftX + SIZE, rect.width), tx1 = clamp(sx1, leftX + SIZE, rect.width);
    const ly0 = clamp(sy0, topY + SIZE, rect.height), ly1 = clamp(sy1, topY + SIZE, rect.height);
    const draw = (canvas, pos, start, length, origin, pxPerMm, vertical) => {
      if (length < 2) { canvas.style.display = "none"; return; }
      const w = vertical ? SIZE : length, hh = vertical ? length : SIZE;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(hh * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${hh}px`;
      canvas.style.left = `${vertical ? pos : start}px`;
      canvas.style.top = `${vertical ? start : pos}px`;
      const ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, hh);
      ctx.strokeStyle = "#cbd5e1";
      ctx.strokeRect(0.5, 0.5, w - 1, hh - 1);
      const pxPerCm = Math.abs(pxPerMm) * 10;
      if (!(pxPerCm > 0)) return;
      const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
      const labelStep = steps.find((cm) => cm * pxPerCm >= 50) || 1000;
      const tickStep = steps.find((cm) => cm * pxPerCm >= 6) || labelStep;
      const midStep = steps.find((cm) => cm >= tickStep && labelStep % cm === 0 && cm * 2 <= labelStep && cm * pxPerCm >= 12) || tickStep;
      const o0 = origin - start; // ноль листа в координатах линейки
      const cmAt = (p) => (p - o0) / (pxPerMm * 10);
      const c0 = cmAt(0), c1 = cmAt(length);
      const from = Math.ceil(Math.min(c0, c1) / tickStep) * tickStep;
      const to = Math.max(c0, c1);
      ctx.strokeStyle = "#94a3b8";
      ctx.fillStyle = "#475569";
      ctx.font = "9px ui-sans-serif, system-ui, sans-serif";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let cm = from; cm <= to + 1e-9; cm += tickStep) {
        const p = Math.round(o0 + cm * 10 * pxPerMm) + 0.5;
        const isLabel = Math.abs(cm / labelStep - Math.round(cm / labelStep)) < 1e-9;
        const isMid = !isLabel && Math.abs(cm / midStep - Math.round(cm / midStep)) < 1e-9;
        const t = isLabel ? SIZE : isMid ? SIZE * 0.45 : SIZE * 0.25;
        if (vertical) { ctx.moveTo(SIZE - t, p); ctx.lineTo(SIZE, p); }
        else { ctx.moveTo(p, SIZE - t); ctx.lineTo(p, SIZE); }
        if (isLabel) {
          const text = String(Math.round(cm));
          if (vertical) {
            ctx.save();
            ctx.translate(9, p + 2);
            ctx.rotate(-Math.PI / 2);
            ctx.fillText(text, 0, 0);
            ctx.restore();
          } else {
            ctx.fillText(text, p + 2, 9);
          }
        }
      }
      ctx.stroke();
    };
    top.style.display = "block";
    left.style.display = "block";
    draw(top, topY, tx0, tx1 - tx0, o.x, h.d, false);
    draw(left, leftX, ly0, ly1 - ly0, o.y, v.d, true);
    const corner = rulerCornerRef.current;
    if (corner) {
      corner.style.display = "block";
      corner.style.left = `${leftX}px`;
      corner.style.top = `${topY}px`;
    }
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const W = mount.clientWidth || 800;
    const H = mount.clientHeight || 600;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf4f4f5);

    const effectiveViewAngle = hideModel ? "top" : (activeData?.view_angle || "iso");
    const va = VIEW_ANGLES[effectiveViewAngle] || VIEW_ANGLES.iso;
    let camera;
    if (va.ortho) {
      const aspect = W / H;
      const halfH = 200;
      camera = new THREE.OrthographicCamera(-halfH * aspect, halfH * aspect, halfH, -halfH, 0.1, 5000);
    } else {
      camera = new THREE.PerspectiveCamera(35, W / H, 0.1, 5000);
    }

    const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true });
    renderer.setSize(W, H);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    mount.innerHTML = "";
    mount.appendChild(renderer.domElement);

    // Свет: небо/земля мягко, основной направленный — объём и блики, подсветка
    // с другой стороны и снизу (вид сверху смотрит на модель снизу) — без тёмных граней.
    scene.add(new THREE.HemisphereLight(0xffffff, 0xffffff, 1.9));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.0);
    keyLight.position.set(500, 800, 700);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.4);
    fillLight.position.set(-700, 300, -500);
    scene.add(fillLight);
    const underLight = new THREE.DirectionalLight(0xffffff, 0.8);
    underLight.position.set(400, -800, 500);
    scene.add(underLight);

    // Сетка есть только на рабочей плоскости (кнопки «мм»/«см»), фоновой сетки на весь экран нет.

    stateRef.current.renderer = renderer;
    stateRef.current.scene = scene;
    // Задний слой: рабочая плоскость и картинки-подложки. Рисуется первым, а
    // всё остальное (фигуры, линии DXF, рисунок) — поверх него.
    stateRef.current.backScene = new THREE.Scene();
    // Фон — у заднего слоя: основная сцена рисуется поверх без очистки.
    stateRef.current.backScene.background = scene.background;
    scene.background = null;
    stateRef.current.camera = camera;

    const basePos = va.pos;
    stateRef.current.azimuth = Math.atan2(basePos[2], basePos[0]) * 180 / Math.PI;
    stateRef.current.polar = effectiveViewAngle === "top" ? 0 : Math.atan2(Math.hypot(basePos[0], basePos[2]), basePos[1]) * 180 / Math.PI;
    stateRef.current.customView = false;
    viewChangeRef.current?.(false);
    const curAspect = () => (mount.clientWidth || W) / (mount.clientHeight || H);
    const applyCamera = () => {
      const { azimuth, polar, orbitCenter, orbitRadius, orthoHalfH } = stateRef.current;
      const center = orbitCenter || new THREE.Vector3(0, 0, 0);
      if (camera.isOrthographicCamera) {
        // Пропорции — по текущему размеру сцены, а не по размеру при создании:
        // иначе после изменения окна/панелей любое приближение растягивало вид
        // (круг выглядел эллипсом).
        const aspect = curAspect();
        const halfH = orthoHalfH || 200;
        camera.left = -halfH * aspect;
        camera.right = halfH * aspect;
        camera.top = halfH;
        camera.bottom = -halfH;
        camera.updateProjectionMatrix();
        const r = 600;
        const theta = (polar * Math.PI) / 180;
        const phi = (azimuth * Math.PI) / 180;
        camera.position.set(
          center.x + r * Math.sin(theta) * Math.cos(phi),
          basePos[1] + r * Math.cos(theta) * 0.5,
          center.z + r * Math.sin(theta) * Math.sin(phi)
        );
      } else {
        const r = orbitRadius || Math.hypot(...basePos);
        const theta = (polar * Math.PI) / 180;
        const phi = (azimuth * Math.PI) / 180;
        camera.position.set(
          center.x + r * Math.sin(theta) * Math.cos(phi),
          center.y + r * Math.cos(theta) * 0.5 + 40,
          center.z + r * Math.sin(theta) * Math.sin(phi)
        );
      }
      camera.up.set(0, Math.abs(polar) < 0.000001 ? 0 : 1, Math.abs(polar) < 0.000001 ? 1 : 0);
      camera.lookAt(center.x, 0, center.z);
      if (camera.isPerspectiveCamera) {
        // Дальняя плоскость растёт с отдалением, иначе модель обрезается.
        camera.far = Math.max(5000, (orbitRadius || 0) * 4);
        camera.updateProjectionMatrix();
      }
      camera.updateMatrixWorld();
    };
    stateRef.current.applyCamera = applyCamera;
    applyCamera();

    // keep — пользователь сам приблизил/сдвинул/повернул вид: он сохраняется
    // (с поправкой на масштаб сцены), пересчитываются только пределы зума.
    const fitCamera = (box, keep = false) => {
      if (!box || !isFinite(box.min.x)) return;
      const st = stateRef.current;
      const cx = (box.min.x + box.max.x) / 2;
      const cz = (box.min.z + box.max.z) / 2;
      const bw = Math.max(box.max.x - box.min.x, 1);
      const bh = Math.max(box.max.z - box.min.z, 1);
      const fitZoom = camera.isOrthographicCamera ? Math.max(bh, bw / curAspect()) / 2 * 1.15 : Math.max(bw, bh) * 2.2 + 120;
      const ratio = st.viewScale && st.commonScale ? st.commonScale / st.viewScale : 1;
      st.viewScale = st.commonScale;
      st.fitZoom = fitZoom;
      if (keep && st.orbitCenter) {
        if (ratio !== 1) {
          st.orbitCenter = st.orbitCenter.clone().multiplyScalar(ratio);
          if (camera.isOrthographicCamera) st.orthoHalfH *= ratio; else st.orbitRadius *= ratio;
        }
        applyCamera();
        return;
      }
      st.orbitCenter = new THREE.Vector3(cx, 0, cz);
      if (camera.isOrthographicCamera) st.orthoHalfH = fitZoom; else st.orbitRadius = fitZoom;
      applyCamera();
    };
    stateRef.current.fitCamera = fitCamera;

    const animate = () => {
      stateRef.current.raf = requestAnimationFrame(animate);
      const rect = renderer.domElement.getBoundingClientRect();
      // Сетка в мм/см: мелкие линии видны, только когда клетка на экране ≥ 4 px,
      // каждая 10-я — когда её шаг ≥ 4 px; каждая 100-я видна всегда.
      const ug = stateRef.current.unitGrid;
      if (ug) {
        ug.a.set(0, ug.y, 0).project(camera);
        ug.b.set(ug.step, ug.y, 0).project(camera);
        ug.c.set(0, ug.y, ug.step).project(camera);
        const px = Math.max(
          Math.hypot((ug.b.x - ug.a.x) * rect.width / 2, (ug.b.y - ug.a.y) * rect.height / 2),
          Math.hypot((ug.c.x - ug.a.x) * rect.width / 2, (ug.c.y - ug.a.y) * rect.height / 2),
        );
        ug.minor.visible = px >= 4;
        ug.major.visible = px * 10 >= 4;
      }
      // Узлы и ручки — одного размера на экране при любом масштабе.
      if (stateRef.current.areaLine && stateRef.current.areaLineScale !== (stateRef.current.commonScale || 1)) stateRef.current.drawArea?.();
      const og = stateRef.current.overlayGroup;
      const ng = stateRef.current.nestGroup;
      if ((og || ng) && rect.height > 0) {
        const y = stateRef.current.topY || 0;
        const a = (stateRef.current.pxA ||= new THREE.Vector3()).set(0, y, 0).project(camera);
        const b = (stateRef.current.pxB ||= new THREE.Vector3()).set(1, y, 0).project(camera);
        const pxPerUnit = Math.hypot((b.x - a.x) * rect.width / 2, (b.y - a.y) * rect.height / 2);
        if (pxPerUnit > 0) {
          // Метки «Заполнить» привязаны к мм листа — масштаб сцены мог измениться.
          if (ng) {
            const k = stateRef.current.commonScale || 1, yy = (stateRef.current.topY || 0) + 2;
            for (const m of ng.children) if (m.userData.mm) m.position.set(m.userData.mm.x * k, yy, m.userData.mm.y * k);
          }
          // Подписи размеров (дуга, прямоугольник, измерения): не крупнее
          // LABEL_MAX_PX на экране — при сильном увеличении не закрывают чертёж.
          if (og) for (const m of og.children) {
            const cfg = m.isSprite && m.userData && m.userData.label;
            if (!cfg || !(m.scale.y > 0)) continue;
            const hh = Math.min(cfg.height, LABEL_MAX_PX / pxPerUnit);
            if (Math.abs(m.scale.y - hh) > hh * 1e-3) m.scale.set((m.scale.x / m.scale.y) * hh, hh, 1);
          }
          if (og && !stateRef.current.draggingLabel) layoutDimLabels(stateRef.current, pxPerUnit, rect);
          for (const m of [...(og ? og.children : []), ...(ng ? ng.children : [])]) {
            if (!m.userData || !m.userData.px) continue;
            m.scale.setScalar(m.userData.px / pxPerUnit / m.userData.r0);
          }
        }
      }
      renderer.autoClear = false;
      renderer.clear();
      if (stateRef.current.backScene) {
        renderer.render(stateRef.current.backScene, camera);
        renderer.clearDepth();
      }
      renderer.render(scene, camera);
      updateRulers(camera, rect);
      const overlay = overlayRef.current;
      const hp = stateRef.current.handlePos;
      if (overlay && hp) {
        const v = hp.clone().project(camera);
        overlay.style.left = `${(v.x * 0.5 + 0.5) * rect.width + 12}px`;
        overlay.style.top = `${(-v.y * 0.5 + 0.5) * rect.height - 14}px`;
        overlay.style.display = "block";
      } else if (overlay) {
        overlay.style.display = "none";
      }
      const chip = offsetOverlayRef.current;
      const anchor = stateRef.current.offsetAnchorScene;
      if (chip && anchor) {
        const cv = anchor.clone().project(camera);
        chip.style.left = `${(cv.x * 0.5 + 0.5) * rect.width - 44}px`;
        chip.style.top = `${(-cv.y * 0.5 + 0.5) * rect.height - 40}px`;
        chip.style.display = "block";
      } else if (chip) {
        chip.style.display = "none";
      }
    };
    animate();

    const screenToScene = (e, cam = camera) => {
      const rect = renderer.domElement.getBoundingClientRect();
      const mouse = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(mouse, cam);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      const intersection = new THREE.Vector3();
      if (!raycaster.ray.intersectPlane(plane, intersection)) return null;
      return { x: intersection.x, z: intersection.z, raycaster };
    };
    stateRef.current.screenToScene = screenToScene;

    const screenToMm = (e) => {
      if (!stateRef.current.sceneToMm) return null;
      const s = screenToScene(e);
      if (!s) return null;
      return stateRef.current.sceneToMm(s.x, s.z);
    };
    // Точка для отверстий — всегда в координатах активной фигуры.
    const holeMm = (e) => {
      const p = screenToMm(e);
      if (!p || !(stateRef.current.drawMode && stateRef.current.figureHoles) || !stateRef.current.planToActive) return p;
      return stateRef.current.planToActive(p.x, p.y);
    };

    // Точка измерения цепляется к вершине объекта, если вершина рядом.
    const snapMeasurePoint = (mm) => {
      if (!mm) return null;
      const tol = Math.max(stateRef.current.drawTolMm || 2, 2);
      let best = null, bestD = tol;
      for (const o of (stateRef.current.drawObjects || [])) {
        if (o.hidden || o.ellipse) continue;
        for (const p of (o.points || [])) {
          const d = Math.hypot(mm.x - p.x, mm.y - p.y);
          if (d <= bestD) { bestD = d; best = { x: p.x, y: p.y }; }
        }
      }
      return best || mm;
    };

    // Умные направляющие: допуск ~7 px экрана; Ctrl временно отключает прилипание.
    const guideTol = (e, mm) => {
      const b = screenToMm({ clientX: e.clientX + 7, clientY: e.clientY });
      return b && mm ? Math.hypot(b.x - mm.x, b.y - mm.y) : 2;
    };
    const sheetOf = () => {
      const wp = stateRef.current.workPlane || {};
      return { width: Number(wp.width) || 0, height: Number(wp.height) || 0 };
    };
    const clearGuides = () => {
      const st = stateRef.current;
      if (st.guideLines && st.overlayGroup) {
        st.overlayGroup.remove(st.guideLines);
        st.guideLines.geometry.dispose();
        st.guideLines.material.dispose();
      }
      st.guideLines = null;
    };
    // Пунктир через весь лист по направляющей, к которой прилипли.
    const renderGuides = (gx, gy) => {
      const st = stateRef.current;
      clearGuides();
      if ((gx === null || gx === undefined) && (gy === null || gy === undefined)) return;
      if (!st.overlayGroup || !st.mmToScene) return;
      const sh = sheetOf();
      const W = sh.width / 2 || 2000, H = sh.height / 2 || 2000;
      const y = (st.topY || 0) + 1.2;
      const v = (mx, my) => {
        const sp = st.mmToScene(mx, my);
        return new THREE.Vector3(sp.x, y, sp.z);
      };
      const pts = [];
      if (gx !== null && gx !== undefined) pts.push(v(gx, -H), v(gx, H));
      if (gy !== null && gy !== undefined) pts.push(v(-W, gy), v(W, gy));
      const h = labelHeight();
      const mat = new THREE.LineDashedMaterial({ color: 0xdb2777, dashSize: h * 0.35, gapSize: h * 0.25, depthTest: false });
      st.guideLines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), mat);
      st.guideLines.computeLineDistances();
      st.guideLines.renderOrder = 12;
      st.overlayGroup.add(st.guideLines);
    };
    // Точка рисования: сначала точное попадание в вершину, иначе — по осям.
    const snapDrawPoint = (mm, e, exclude) => {
      const exact = snapMeasurePoint(mm);
      if (exact !== mm || (e && e.ctrlKey)) { renderGuides(null, null); return exact; }
      const st = stateRef.current;
      if (!st.pointTargets) st.pointTargets = guideTargets(st.drawObjects || [], { exclude: exclude || (() => false), sheet: sheetOf() });
      const sp = snapPoint(mm, st.pointTargets, guideTol(e, mm));
      renderGuides(sp.gx, sp.gy);
      return { x: sp.x, y: sp.y };
    };

    // Протягивание измерения: линия до курсора и живая длина на её середине.
    const renderMeasurePreview = (mm) => {
      const st = stateRef.current;
      const start = st.measureStart;
      if (!start || !st.overlayGroup || !st.mmToScene) return;
      const topY = st.topY || 0;
      const h = labelHeight();
      const s1 = st.mmToScene(start.x, start.y);
      const s2 = st.mmToScene(mm.x, mm.y);
      const a = new THREE.Vector3(s1.x, topY + 1, s1.z);
      const b = new THREE.Vector3(s2.x, topY + 1, s2.z);
      if (!st.measurePreviewLine) {
        st.measurePreviewLine = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([a, b]),
          new THREE.LineBasicMaterial({ color: 0x0d9488 })
        );
        st.overlayGroup.add(st.measurePreviewLine);
      } else {
        st.measurePreviewLine.geometry.setFromPoints([a, b]);
      }
      const text = measureText(start, mm);
      if (!st.measureLabel) {
        st.measureLabel = makeTextSprite(text, { height: h, border: "#0d9488" });
        st.measureLabelText = text;
        st.overlayGroup.add(st.measureLabel);
      } else if (text !== st.measureLabelText) {
        drawLabel(st.measureLabel, text);
        st.measureLabelText = text;
      }
      st.measureLabel.position.set((a.x + b.x) / 2, topY + h * 1.1, (a.z + b.z) / 2);
    };

    // Предпросмотр фигуры при протягивании: контур и его размер у курсора.
    const renderShapePreview = (shape, labelAt, plan = false) => {
      const st = stateRef.current;
      if (!st.overlayGroup || !st.mmToScene || !shape) return;
      const cs = st.commonScale || 1;
      const toScene = plan ? (x, y) => ({ x: x * cs, z: y * cs }) : st.mmToScene;
      const topY = st.topY || 0;
      const h = labelHeight();
      const poly = objectPolyline({ points: shape.points, closed: shape.closed, ellipse: !!shape.ellipse });
      const pts = poly.map((p) => {
        const sp = toScene(p.x, p.y);
        return new THREE.Vector3(sp.x, topY + 1, sp.z);
      });
      if (shape.closed && pts.length) pts.push(pts[0].clone());
      if (!st.shapePreviewLine) {
        st.shapePreviewLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x2563eb, depthTest: false }));
        st.shapePreviewLine.renderOrder = 11;
        st.overlayGroup.add(st.shapePreviewLine);
      } else {
        st.shapePreviewLine.geometry.dispose();
        st.shapePreviewLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      }
      if (shape.label && labelAt) {
        if (!st.shapeLabel) {
          st.shapeLabel = makeTextSprite(shape.label, { height: h, color: "#1d4ed8", border: "#2563eb" });
          st.shapeLabelText = shape.label;
          st.shapeLabel.renderOrder = 12;
          st.overlayGroup.add(st.shapeLabel);
        } else if (shape.label !== st.shapeLabelText) {
          drawLabel(st.shapeLabel, shape.label);
          st.shapeLabelText = shape.label;
        }
        const lp = toScene(labelAt.x, labelAt.y);
        st.shapeLabel.position.set(lp.x, topY + h * 1.2, lp.z);
      }
    };

    // Перенос / копия нескольких объектов: их контуры на новом месте.
    const renderGroupPreview = (objs, dx, dy) => {
      const st = stateRef.current;
      if (!st.overlayGroup || !st.mmToScene) return;
      const topY = st.topY || 0;
      const pos = [];
      for (const o of objs) {
        const poly = objectPolyline(o);
        const n = poly.length;
        const count = o.closed ? n : n - 1;
        for (let i = 0; i < count; i++) {
          const a = st.mmToScene(poly[i].x + dx, poly[i].y + dy);
          const b = st.mmToScene(poly[(i + 1) % n].x + dx, poly[(i + 1) % n].y + dy);
          pos.push(a.x, topY + 1, a.z, b.x, topY + 1, b.z);
        }
      }
      const geom = new THREE.BufferGeometry();
      geom.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      if (!st.groupPreview) {
        st.groupPreview = new THREE.LineSegments(geom, new THREE.LineBasicMaterial({ color: 0xea580c, depthTest: false }));
        st.groupPreview.renderOrder = 11;
        st.overlayGroup.add(st.groupPreview);
      } else {
        st.groupPreview.geometry.dispose();
        st.groupPreview.geometry = geom;
      }
    };

    // Фигура по протяжке p0 → p1. Alt меняет «от угла» / «от центра», Shift —
    // квадрат, окружность, правильный многоугольник без растяжения.
    // Многоугольник из центра поворачивается за курсором: угол прилипает к
    // положениям, где вершина или грань стоит горизонтально / вертикально
    // (допуск 6°, Ctrl — без прилипания).
    const snapShapeEnd = (tool, p0, p1, e) => {
      const opts = stateRef.current.drawShapeOptions || {};
      const fromCenter = (opts.from === "center") !== !!(e && e.altKey);
      if (tool !== "polygon" || !fromCenter || (e && (e.ctrlKey || e.metaKey))) return p1;
      const r = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      if (!(r > 0)) return p1;
      const n = Math.max(3, Math.min(64, Math.round(opts.sides) || 6));
      const a = (Math.atan2(p1.y - p0.y, p1.x - p0.x) * 180) / Math.PI;
      const step = 360 / n;
      const cands = [];
      for (let k = 0; k < 4; k++) cands.push(k * 90);
      // Грань горизонтальна: вершина на 90° ± половина шага.
      for (let k = 0; k < n; k++) { cands.push(90 + step / 2 + k * step); cands.push(step / 2 + k * step); }
      let best = null, bestD = 6;
      for (const c of cands) {
        const d = Math.abs(((a - c + 540) % 360) - 180);
        if (d < bestD) { bestD = d; best = c; }
      }
      if (best == null) return p1;
      const t = (best * Math.PI) / 180;
      return { x: p0.x + r * Math.cos(t), y: p0.y + r * Math.sin(t) };
    };
    const shapeFromDrag = (tool, p0, p1, e) => {
      const opts = stateRef.current.drawShapeOptions || {};
      const fromCenter = (opts.from === "center") !== !!(e && e.altKey);
      const square = !!(e && e.shiftKey);
      const f = (v) => fmtMm(v).replace(/\.0$/, "");
      if (tool === "rect") {
        const r = rectFromDrag(p0, p1, { fromCenter, square });
        return { points: r.points, closed: true, label: `${f(r.width)} × ${f(r.height)}` };
      }
      if (tool === "circle") {
        const c = circleFromDrag(p0, p1, { fromCenter });
        return { points: c.points, closed: true, label: `⌀ ${f(c.r * 2)}` };
      }
      if (tool === "ellipse") {
        const el = ellipseFromDrag(p0, p1, { fromCenter, square });
        return { points: ellipseAxisPoints(el.cx, el.cy, el.rx, el.ry), closed: true, ellipse: true, label: `${f(el.rx * 2)} × ${f(el.ry * 2)}` };
      }
      if (tool === "polygon") {
        const pg = polygonFromDrag(p0, p1, { fromCenter, square, sides: opts.sides || 6 });
        const b = pointsCenter(pg.points);
        return { points: pg.points, closed: true, label: `${pg.sides}: ${f(b.maxX - b.minX)} × ${f(b.maxY - b.minY)}` };
      }
      return null;
    };

    // После протяжки — поля размеров у курсора (как в Shapr 3D / Fusion):
    // сначала одна сторона, Enter, затем другая, Enter — готово.
    const openShapePrompt = (id, tool, p0, p1, e, dxf = false) => {
      const opts = stateRef.current.drawShapeOptions || {};
      const fromCenter = (opts.from === "center") !== !!(e && e.altKey);
      const square = !!(e && e.shiftKey);
      const sx = Math.sign(p1.x - p0.x) || 1, sy = Math.sign(p1.y - p0.y) || 1;
      const meta = { tool, p0, sx, sy, fromCenter, sides: opts.sides || 6, a0: Math.atan2(p1.y - p0.y, p1.x - p0.x), dxf };
      const r1 = (v) => Math.round(v * 10) / 10;
      let fields;
      if (tool === "rect") {
        const r = rectFromDrag(p0, p1, { fromCenter, square });
        fields = [{ key: "w", label: tr("Ширина"), value: r1(r.width) }, { key: "h", label: tr("Высота"), value: r1(r.height) }, { key: "rot", label: tr("Поворот"), value: 0, unit: "°", signed: true }];
      } else if (tool === "ellipse") {
        const el = ellipseFromDrag(p0, p1, { fromCenter, square });
        fields = [{ key: "w", label: tr("Ширина"), value: r1(el.rx * 2) }, { key: "h", label: tr("Высота"), value: r1(el.ry * 2) }];
      } else if (tool === "circle") {
        fields = [{ key: "d", label: tr("Диаметр"), value: r1(circleFromDrag(p0, p1, { fromCenter }).r * 2) }];
      } else if (tool === "polygon") {
        const pg = polygonFromDrag(p0, p1, { fromCenter, square, sides: meta.sides });
        // Поля связаны (meta.unit): фигура остаётся правильной, грань — отдельным полем.
        const u = polygonUnit(meta.sides);
        meta.unit = u;
        if (fromCenter) {
          const k = pg.r;
          fields = [{ key: "s", label: tr("Грань"), value: r1(u.s * k) }, { key: "d", label: tr("Диаметр описанной окружности"), value: r1(u.d * k) }, { key: "rot", label: tr("Поворот"), value: r1((meta.a0 * 180) / Math.PI), unit: "°", signed: true }];
        } else {
          const b = pointsCenter(pg.points);
          const k = (b.maxX - b.minX) / u.w;
          fields = [{ key: "s", label: tr("Грань"), value: r1(u.s * k) }, { key: "w", label: tr("Ширина"), value: r1(u.w * k) }, { key: "h", label: tr("Высота"), value: r1(u.h * k) }, { key: "rot", label: tr("Поворот"), value: 0, unit: "°", signed: true }];
        }
      } else return;
      const rect = renderer.domElement.getBoundingClientRect();
      stateRef.current.setShapePrompt?.({ id, meta, fields, step: 0, x: e.clientX - rect.left, y: e.clientY - rect.top });
    };

    const openArcPrompt = (id, pts, e) => {
      const a = pts[0], b = pts[1];
      const chord = Math.hypot(b.x - a.x, b.y - a.y);
      const bulge = Number(a.bulge) || 0;
      const r1 = (v) => Math.round(v * 10) / 10;
      const fields = [{ key: "c", label: tr("Хорда"), value: r1(chord) }];
      if (bulge) fields.push({ key: "r", label: tr("Радиус"), value: r1(chord / (2 * Math.sin(2 * Math.atan(Math.abs(bulge))))), later: true });
      const meta = { tool: "arc", start: { x: a.x, y: a.y }, dir: { x: (b.x - a.x) / (chord || 1), y: (b.y - a.y) / (chord || 1) }, bulge };
      const rect = renderer.domElement.getBoundingClientRect();
      stateRef.current.setShapePrompt?.({ id, meta, fields, step: 0, x: e.clientX - rect.left, y: e.clientY - rect.top });
    };

    const arcLabel = (pts) => {
      const b = Number(pts[0].bulge) || 0;
      const chord = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (!b) return fmtMm(chord);
      const theta = 4 * Math.atan(Math.abs(b));
      return `R ${fmtMm(chord / (2 * Math.sin(theta / 2)))}`;
    };

    const splitActive = () => {
      const cl = stateRef.current.vizCutLines;
      const pc = stateRef.current.vizPieces;
      return (cl && cl.some((c) => !c.pending)) || (pc && pc.length > 0);
    };

    // Точность попадания в пикселях экрана, а не от габарита чертежа: на любом
    // масштабе клик по отрезку выделяет именно его.
    const pickTolMm = (e, mm) => {
      const base = stateRef.current.drawTolMm || 2;
      const b = mm ? screenToMm({ clientX: e.clientX + 8, clientY: e.clientY }) : null;
      if (!mm || !b) return base;
      const pxMm = Math.hypot(b.x - mm.x, b.y - mm.y) / 8;
      return Math.min(Math.max(pxMm * 7, 0.4), base);
    };

    // Подложка: точки в мм плана (без переноса активной фигуры).
    const planMm = (e) => {
      const s = screenToScene(e);
      const cs = stateRef.current.commonScale || 1;
      return s ? { x: s.x / cs, y: s.z / cs } : null;
    };
    // Выделенная видимая картинка (её тянут и масштабируют).
    const bgVisible = () => {
      const st = stateRef.current;
      const b = (st.bgImages || []).find((x) => x.id === st.bgSelectedId);
      return b && !b.hidden ? b : null;
    };
    const bgUnder = (p) => (p ? bgAt(stateRef.current.bgImages, p) : null);
    // Точка фигуры (её мм, без переноса) лежит на материале: внутри внешнего
    // контура и не в вырезе — по чётности вложенных контуров. Пустую середину
    // рамки или кольца мышью не взять.
    const onFigureMaterial = (data, q) => {
      let inside = 0;
      for (const c of getContours(data)) {
        const hit = c.kind === "circle"
          ? Math.hypot(q.x - c.cx, q.y - c.cy) <= c.r
          : !!(c.points && c.points.length >= 3 && pointInPolygon(q, c.points));
        if (hit) inside++;
      }
      return inside % 2 === 1;
    };
    // Щелчок по фигуре: Ctrl — добавить/убрать из выделения; по одной из
    // выделенных — тянутся все выделенные; иначе — только она.
    const startFigurePick = (fi, e, startScene) => {
      const st = stateRef.current;
      const figs = st.figures || figures;
      const ids = st.selectedFigureIds || [];
      if ((e.ctrlKey || e.metaKey) && st.onPickFigure) { st.onPickFigure(fi, "toggle"); return; }
      const inGroup = ids.length > 1 && ids.includes(figs[fi]?.id);
      if (st.onPickFigure) st.onPickFigure(fi, inGroup ? "keep" : "single");
      else onSelectFigure(fi);
      const group = inGroup ? figs.map((f, i) => (ids.includes(f.id) ? i : -1)).filter((i) => i >= 0) : [fi];
      st.draggingFigure = {
        index: fi,
        startScene,
        starts: group.map((i) => ({ i, x: Number(figs[i]?.transform?.offsetX) || 0, y: Number(figs[i]?.transform?.offsetY) || 0 })),
      };
    };
    // Фигура макета под точкой плана (мм): верхняя — последняя в списке.
    const figureIndexAt = (pm) => {
      if (!pm) return -1;
      const figs = stateRef.current.figures || [];
      for (let fi = figs.length - 1; fi >= 0; fi--) {
        const t = figs[fi].transform || {};
        const ang = (Number(t.angle) || 0) * Math.PI / 180;
        const cos = Math.cos(ang), sin = Math.sin(ang);
        const sx = pm.x - (Number(t.offsetX) || 0), sy = pm.y - (Number(t.offsetY) || 0);
        const q = { x: sx * cos + sy * sin, y: -sx * sin + sy * cos };
        if (onFigureMaterial(figs[fi].data, q)) return fi;
      }
      return -1;
    };
    // Угол выделенной подложки — масштаб (пропорции сохраняются).
    const startBgCorner = (e, p) => {
      const st = stateRef.current;
      const bg = bgVisible();
      if (!bg || !p || bg.locked) return false;
      const q = planMm({ clientX: e.clientX + 10, clientY: e.clientY });
      const tol = q ? Math.hypot(q.x - p.x, q.y - p.y) : 10;
      const corner = bgCornerAt(bg, p, tol);
      if (!corner) return false;
      st.bgDrag = { kind: "resize", corner, base: bg };
      return true;
    };
    // Выделенная подложка переносится протягиванием.
    const startBgMove = (p) => {
      const st = stateRef.current;
      const bg = bgVisible();
      // Тянется выделенная, если она под курсором верхняя (иначе щелчок выделит другую).
      if (!bg || !p || bg.locked || !bgContains(bg, p) || bgUnder(p)?.id !== bg.id) return false;
      st.bgDrag = { kind: "move", start: p, base: bg };
      return true;
    };
    const deselectBg = () => {
      if (stateRef.current.bgSelectedId) stateRef.current.onBgSelect?.(null);
    };

    // Длина объекта — его «вес» при выборе: короткий отрезок важнее длинной детали.
    const objectLength = (o) => {
      const poly = (o.ellipse || (o.points || []).some((p) => Number(p.bulge))) ? objectPolyline(o) : (o.points || []);
      if (poly.length < 2) return 0;
      const count = (o.closed || o.ellipse) ? poly.length : poly.length - 1;
      let sum = 0;
      for (let i = 0; i < count; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        sum += Math.hypot(b.x - a.x, b.y - a.y);
      }
      return sum;
    };

    // Объект под точкой (мм): ближайшее ребро; если рядом рёбер нет, но точка
    // внутри замкнутого контура — это тоже он. Рёбра разных объектов могут
    // совпадать (разделитель лежит на границе детали), поэтому при равном
    // расстоянии побеждает более короткий объект: клик по разделителю всегда
    // даёт разделитель, а не всю деталь.
    const pickObjectAtMm = (mm, tolOverride) => {
      const objs = (stateRef.current.drawObjects || []).filter((o) => !o.hidden && (o.points || []).length >= 2);
      const tol = tolOverride || stateRef.current.drawTolMm || 2;
      const ranked = objs.slice().sort((a, b) => objectLength(a) - objectLength(b));
      let best = null, bestD = Infinity;
      for (const o of ranked) {
        // Кривые (эллипс, окружность, дуги) ловим по самой кривой, а не по
        // хордам между опорными точками.
        const pts = (o.ellipse || (o.points || []).some((p) => Number(p.bulge))) ? objectPolyline(o) : (o.points || []);
        if (pts.length < 2) continue;
        const count = (o.closed || o.ellipse) ? pts.length : pts.length - 1;
        for (let i = 0; i < count; i++) {
          const d = distToEdge(mm, pts[i], pts[(i + 1) % pts.length]);
          if (d < bestD - 0.5) { bestD = d; best = { id: o.id, edgeIndex: i }; }
        }
      }
      if (best && bestD <= tol) return best;
      // «Рисование»: тел нет, только контуры — объект берётся только за линию.
      if (stateRef.current.edgePickOnly) return null;
      // Клик внутри замкнутого контура: из содержащих берём самый маленький.
      let inside = null, insideLen = Infinity;
      for (const o of objs) {
        if (!o.closed && !o.ellipse) continue;
        const poly = objectPolyline(o);
        if (poly.length < 3 || !pointInPolygon(mm, poly)) continue;
        const len = objectLength(o);
        if (len < insideLen) { insideLen = len; inside = { id: o.id, edgeIndex: null }; }
      }
      return inside;
    };





    const onDown = (e) => {
      // «Заполнить» → «Куда: область»: левая кнопка — прямоугольник, правая — лассо.
      if (stateRef.current.areaPick && (e.button === 0 || e.button === 2)) {
        const p = planMm(e);
        if (!p) return;
        e.preventDefault();
        stateRef.current.areaDraft = { lasso: e.button === 2, start: p, pts: [p] };
        return;
      }
      // Масштаб подложки по двум точкам: два щелчка, затем размер числом.
      if (e.button === 0 && stateRef.current.bgCalibrating) {
        const st = stateRef.current;
        const p = planMm(e);
        if (!p) return;
        if (!st.calibA) {
          st.calibA = p;
        } else {
          const a = st.calibA;
          st.calibA = null;
          if (st.calibLine) {
            st.scene?.remove(st.calibLine);
            st.calibLine.geometry.dispose();
            st.calibLine.material.dispose();
            st.calibLine = null;
          }
          st.onBgCalibrate?.(a, p);
        }
        return;
      }
      // Средняя кнопка (нажатое колесо) — сдвиг всей плоскости во всех режимах;
      // в «2D модель» с Shift — перенос всех фигур.
      if (e.button === 1) {
        e.preventDefault();
        const s = screenToScene(e);
        if (!s) return;
        if (e.shiftKey && stateRef.current.hideModel && stateRef.current.dxfScope === "all") {
          const figs = stateRef.current.figures || [];
          stateRef.current.moveAll = {
            startScene: { x: s.x, z: s.z },
            startOffsets: figs.map((f) => ({
              offsetX: Number(f?.transform?.offsetX) || 0,
              offsetY: Number(f?.transform?.offsetY) || 0,
            })),
          };
        } else {
          // Точка под курсором считается камерой на момент нажатия: она идёт
          // за мышью точно, без «дрожания» от сдвига самой камеры.
          stateRef.current.pan = {
            startScene: { x: s.x, z: s.z },
            startCenter: (stateRef.current.orbitCenter || new THREE.Vector3(0, 0, 0)).clone(),
            camera: camera.clone(),
          };
        }
        return;
      }
      if (e.button === 2) {
        e.preventDefault();
        // Правый щелчок без протяжки — контекстное меню (копировать / вставить).
        stateRef.current.ctxStart = { x: e.clientX, y: e.clientY };
        // Рисование и «2D модель» — строго сверху: вид не вращается.
        if (stateRef.current.drawMode || stateRef.current.hideModel) return;
        stateRef.current.dragging = true;
        stateRef.current.lastX = e.clientX;
        stateRef.current.lastY = e.clientY;
        return;
      }
      // «2D модель» с инструментом фигуры: протяжка в мм листа, без привязок рисунка.
      if (!stateRef.current.drawMode && stateRef.current.dxfShapeTool && e.button === 0) {
        stateRef.current.setShapePrompt?.(null);
        const pm = planMm(e);
        if (!pm) return;
        stateRef.current.shapeDraft = { tool: stateRef.current.dxfShapeTool, start: pm, startClient: { x: e.clientX, y: e.clientY }, plan: true };
        return;
      }
      if (stateRef.current.drawMode && e.button === 0) {
        // Щелчок по холсту закрывает поля размеров (введённое уже применено).
        stateRef.current.setShapePrompt?.(null);
        stateRef.current.setLabelEdit?.(null);
        const mm = screenToMm(e);
        if (!mm) return;
        const tool0 = stateRef.current.drawTool || "none";
        // Щелчок внутри отверстия фигуры — само отверстие, даже если над ним надпись размера.
        if ((tool0 === "none" || tool0 === "select") && stateRef.current.figureHoles && interactionRef?.current?.onHoleDown) {
          const hm = holeMm(e);
          if (hm && interactionRef.current.onHoleDown(hm.x, hm.y, 0) === "drag-hole") { stateRef.current.dragMode = "hole"; return; }
        }
        // Надпись значения под курсором тянется мышью — так её уводят с контура.
        const rect = renderer.domElement.getBoundingClientRect();
        const hitLabel = pickLabelSprite(
          stateRef.current.labelSprites || [],
          camera,
          rect,
          e.clientX - rect.left,
          e.clientY - rect.top
        );
        // Размер выбирается кликом по надписи или по линии (Delete — удалить).
        const hitKey = hitLabel ? String(hitLabel.userData.labelKey || "") : "";
        let measureHit = hitKey.startsWith("m:") ? hitKey.split(":")[1] : null;
        if (!hitLabel && stateRef.current.drawTool !== "measure" && (stateRef.current.measurements || []).length) {
          const tol = pickTolMm(e, mm) * 1.2;
          for (const m of stateRef.current.measurements) {
            if (!m?.p1 || !m?.p2) continue;
            const dx = m.p2.x - m.p1.x, dy = m.p2.y - m.p1.y;
            const L2 = dx * dx + dy * dy || 1;
            const t = Math.max(0, Math.min(1, ((mm.x - m.p1.x) * dx + (mm.y - m.p1.y) * dy) / L2));
            if (Math.hypot(mm.x - (m.p1.x + t * dx), mm.y - (m.p1.y + t * dy)) <= tol) { measureHit = m.id; break; }
          }
          if (measureHit) { stateRef.current.onSelectMeasure?.(measureHit); return; }
        }
        if (measureHit || stateRef.current.selectedMeasureId) stateRef.current.onSelectMeasure?.(measureHit);
        if (hitLabel) {
          const key = hitLabel.userData.labelKey;
          stateRef.current.draggingLabel = {
            sprite: hitLabel,
            startClient: { x: e.clientX, y: e.clientY },
            moved: false,
            key,
            base: hitLabel.userData.labelBase,
            startMm: mm,
            startOffset: (() => {
              const o = (stateRef.current.labelOffsets || {})[key] || { dx: 0, dy: 0 };
              const a = hitLabel.userData.auto || { dx: 0, dy: 0 };
              return { dx: o.dx + a.dx, dy: o.dy + a.dy };
            })(),
          };
          return;
        }
        const tool = stateRef.current.drawTool || "none";

        // Правка контуров в «2D модель»: отверстие фигуры берётся мышью
        // (за край или изнутри), как и без правки контуров.
        if ((tool === "none" || tool === "select") && stateRef.current.figureHoles && interactionRef?.current?.onHoleDown) {
          const hm = holeMm(e);
          const b8 = hm ? holeMm({ clientX: e.clientX + 8, clientY: e.clientY }) : null;
          const tol8 = hm && b8 ? Math.hypot(b8.x - hm.x, b8.y - hm.y) : 0;
          if (hm && interactionRef.current.onHoleDown(hm.x, hm.y, tol8) === "drag-hole") { stateRef.current.dragMode = "hole"; return; }
        }

        // Фигуры рисуются протягиванием: начало — точка нажатия (с привязкой к
        // вершинам), размер виден у курсора, фигура появляется при отпускании.
        if (tool === "rect" || tool === "circle" || tool === "ellipse" || tool === "polygon") {
          stateRef.current.pointTargets = null;
          stateRef.current.shapeDraft = { tool, start: snapDrawPoint(mm, e), startClient: { x: e.clientX, y: e.clientY } };
          return;
        }

        // Дуга по трём точкам, как в CAD: начало → точка на дуге → конец.
        // Первые две точки можно протянуть или щёлкнуть. Esc — отмена.
        if (tool === "arc") {
          const st = stateRef.current;
          if (!st.arcDraft) st.pointTargets = null;
          const p = snapDrawPoint(mm, e);
          const d = st.arcDraft;
          const near = (q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.5;
          if (d && d.phase === "end") {
            if (near(d.start) || near(d.mid)) return;
            const pts = arcThrough(d.start, p, d.mid);
            st.arcDraft = null;
            clearShapePreview();
            // Иначе браузер после нажатия заберёт фокус у полей размеров.
            e.preventDefault();
            const id = st.onCreateObject?.(pts, false);
            if (id) openArcPrompt(id, pts, e);
            return;
          }
          if (d && d.phase === "awaitMid") {
            if (near(d.start)) return;
            st.arcDraft = { ...d, mid: p, phase: "end" };
            return;
          }
          st.arcDraft = { start: p, startClient: { x: e.clientX, y: e.clientY }, phase: "drag" };
          return;
        }

        // Скругление: щелчок по углу контура скругляет его заданным радиусом.
        if (tool === "fillet") {
          const tol = pickTolMm(e, mm) * 1.6;
          let best = null, bestD = tol;
          for (const o of (stateRef.current.drawObjects || [])) {
            if (o.hidden || o.ellipse || getFullCircle(o.points)) continue;
            (o.points || []).forEach((p, i) => {
              const d = Math.hypot(p.x - mm.x, p.y - mm.y);
              if (d <= bestD) { bestD = d; best = { id: o.id, index: i }; }
            });
          }
          if (best) stateRef.current.onFilletAt?.(best.id, best.index);
          return;
        }

        // Измерить расстояние: первый клик — начало, второй — конец. Снятые
        // размеры остаются на плане, пока их не снимут.
        if (tool === "measure") {
          const start = stateRef.current.measureStart;
          const snapped = snapMeasurePoint(mm);
          if (!start) {
            stateRef.current.measureStart = snapped;
            return;
          }
          if (measureInfo(start, snapped).len >= 0.5) stateRef.current.onAddMeasurement?.(start, snapped);
          clearMeasurePreview();
          return;
        }

        // Обрезать (CAD Trim): клик по линии или дуге удаляет участок между
        // ближайшими пересечениями. Тянуть мышью не нужно.
        if (tool === "cut") {
          stateRef.current.onTrimAt?.(mm, pickTolMm(e, mm));
          return;
        }
        // Раскраска: щелчок по ребру — инструмент ребра, Shift — весь контур.
        if (tool === "paint") {
          stateRef.current.onPaintAt?.(mm, pickTolMm(e, mm), e.shiftKey);
          return;
        }

        // Смещение с копированием: 1 клик — отрезок, 2 клика — весь контур.
        // Оригинал остаётся на месте, рядом строится копия (превью + стрелки).
        if (tool === "edge") {
          // «Новая фигура»: щелчок только выделяет контур (с его группой) —
          // фигура строится кнопкой «Создать фигуру».
          if (stateRef.current.drawOffsetScope === "figure") {
            const hit = pickObjectAtMm(mm, pickTolMm(e, mm));
            const allObjs = stateRef.current.drawObjects || [];
            const hitObj = hit && allObjs.find((o) => o.id === hit.id);
            if (!hitObj) { stateRef.current.onSelectObject?.(null); return; }
            const gids = hitObj.group ? allObjs.filter((o) => o.group === hitObj.group).map((o) => o.id) : [hitObj.id];
            stateRef.current.onSelectObject?.(gids.length > 1 ? gids : hitObj.id, !!(e.ctrlKey || e.metaKey));
            stateRef.current.onSelectVertex?.(null);
            return;
          }
          // Незавершённое смещение (протянуто, но не подтверждено) создаётся
          // перед новым щелчком — набранное значение не теряется.
          if (stateRef.current.offsetCand && Math.abs(stateRef.current.offsetValue || 0) >= 0.5 && !stateRef.current.offsetDrag) {
            commitOffsetCopy();
            return;
          }
          // Объект под курсором выделяется сразу — отдельно выделять не нужно.
          let sel = stateRef.current.drawSelected;
          const hit = pickObjectAtMm(mm, pickTolMm(e, mm));
          if (hit && hit.id !== sel?.id) {
            sel = (stateRef.current.drawObjects || []).find((o) => o.id === hit.id) || null;
            if (sel) {
              stateRef.current.offsetKeepId = sel.id;
              stateRef.current.onSelectObject?.(sel.id);
              stateRef.current.onSelectVertex?.(null);
            }
          }
          if (!sel || (sel.points || []).length < 2) {
            clearDrawOffset();
            return;
          }
          // «Контур» — копия всего объекта параллельно ему (замкнутого или
          // открытого), «Отрезок» — копия ближайшего участка. Оригинал не меняется.
          const scope = stateRef.current.drawOffsetScope || "contour";
          const asContour = !!sel.ellipse || scope !== "edge";
          const closed = asContour && (!!sel.closed || !!sel.ellipse);
          const pts = sel.points;
          const n = pts.length;
          let nx = 0, ny = 0, edgeIdx = 0;
          if (closed) {
            const cx = pts.reduce((s, p) => s + p.x, 0) / n;
            const cy = pts.reduce((s, p) => s + p.y, 0) / n;
            nx = mm.x - cx;
            ny = mm.y - cy;
          } else {
            // Ближайший участок; у замкнутого объекта — и замыкающий.
            const segs = sel.closed ? n : n - 1;
            let at = 0, nd = Infinity;
            for (let i = 0; i < segs; i++) {
              const path = edgePathPoints(pts[i], pts[(i + 1) % n]);
              for (let k = 0; k < path.length - 1; k++) {
                const d = distToSeg(mm, path[k], path[k + 1]);
                if (d < nd) { nd = d; at = i; }
              }
            }
            const a = pts[at], b = pts[(at + 1) % n];
            const ex = b.x - a.x, ey = b.y - a.y;
            const el = Math.hypot(ex, ey) || 1;
            nx = ey / el;
            ny = -ex / el;
            edgeIdx = at;
          }
          const dl = Math.hypot(nx, ny) || 1;
          const st1 = stateRef.current;
          clearDrawOffset();
          const from = asContour
            ? objectPolyline({ ...sel, closed })
            : edgePathPoints(pts[edgeIdx], pts[(edgeIdx + 1) % n]);
          st1.offsetBase = {
            object: sel,
            closed,
            scope: asContour ? "contour" : "edge",
            edgeIndex: edgeIdx,
            from,
          };
          st1.offsetDrag = { startMm: mm, dir: { x: nx / dl, y: ny / dl } };
          st1.offsetPreview = createOffsetPreview(st1.overlayGroup, {
            count: from.length,
            closed,
            arrows: 0,
          });
          renderOffsetCopy(0);
          return;
        }

        // Перо — выделение объекта одним кликом: клик ничего не двигает, повторное
        // нажатие на уже выделенном объекте переносит его целиком. Узлы правятся
        // отдельным инструментом. Клик по пустому месту снимает выделение.
        if (tool === "none" || tool === "select") {
          // Маркер поворота над выделенным объектом: тянуть по кругу (Shift — шаг 15°).
          const rh = stateRef.current.rotateHandle;
          if (rh && Math.hypot(mm.x - rh.x, mm.y - rh.y) <= pickTolMm(e, mm) * 1.8) {
            const obj = (stateRef.current.drawObjects || []).find((o) => o.id === rh.id);
            if (obj) {
              stateRef.current.draggingObject = {
                id: obj.id,
                closed: obj.closed,
                base: obj.points.map(copyContourPoint),
                startMm: { x: mm.x, y: mm.y },
                startClient: { x: e.clientX, y: e.clientY },
                active: true,
                wasSelected: true,
                rotate: { cx: rh.cx, cy: rh.cy, a0: Math.atan2(mm.y - rh.cy, mm.x - rh.cx), handle: { x: rh.x, y: rh.y } },
              };
              return;
            }
          }
          const additive = !!(e.ctrlKey || e.metaKey);
          const pm = planMm(e);
          if (startBgCorner(e, pm)) return;
          const hit = pickObjectAtMm(mm, pickTolMm(e, mm));
          if (!hit) {
            if (startBgMove(pm)) return;
            if (!additive) {
              stateRef.current.onSelectObject?.(null);
              stateRef.current.onSelectVertex?.(null);
            }
            // Щелчок по картинке-подложке выделяет её; вне её — снимает выделение.
            const onBg = bgUnder(pm);
            if (!onBg) deselectBg();
            // Протягивание с пустого места — выделение рамкой.
            stateRef.current.boxSelect = { startClient: { x: e.clientX, y: e.clientY }, startMm: mm, additive, active: false, bgClick: onBg?.id || null };
            return;
          }
          deselectBg();
          // Группа (контуры одной фигуры и т.п.) выделяется и тянется целиком.
          const allObjs = stateRef.current.drawObjects || [];
          const hitObj = allObjs.find((o) => o.id === hit.id);
          const gids = hitObj?.group ? allObjs.filter((o) => o.group === hitObj.group).map((o) => o.id) : [hit.id];
          // Несколько выделенных объектов тянутся вместе; с Alt — копия на новом
          // месте (оригиналы остаются). Клик без протяжки выделяет один объект.
          const sel = stateRef.current.drawSelectedIds || [];
          const inSel = sel.includes(hit.id);
          if (!additive && (e.altKey || (inSel && sel.length > 1) || gids.length > 1)) {
            const ids = inSel ? [...new Set([...sel, ...gids])] : gids;
            if (!inSel) {
              clearDrawOffset();
              stateRef.current.onSelectObject?.(gids.length > 1 ? gids : hit.id, false);
              stateRef.current.onSelectVertex?.(null);
            }
            const objs = (stateRef.current.drawObjects || []).filter((o) => ids.includes(o.id) && (o.points || []).length >= 2);
            if (objs.length && stateRef.current.onMoveObjects) {
              stateRef.current.groupDrag = {
                ids: objs.map((o) => o.id), objs, hitId: hit.id, clickIds: gids.length > 1 ? gids : null, copy: !!e.altKey,
                startMm: { x: mm.x, y: mm.y }, startClient: { x: e.clientX, y: e.clientY }, active: false, dx: 0, dy: 0,
              };
              return;
            }
          }
          // Клик выделяет объект и не меняет геометрию: перенос включается только
          // после заметного протягивания, поэтому дрожание мыши ничего не сдвигает.
          const wasSelected = !additive && hit.id === stateRef.current.drawSelectedId;
          if (!wasSelected) {
            clearDrawOffset();
            if (additive && gids.length > 1) {
              // Ctrl+клик по группе: добавить её целиком или целиком убрать.
              if (gids.every((x) => sel.includes(x))) gids.forEach((x) => stateRef.current.onSelectObject?.(x, true));
              else stateRef.current.onSelectObject?.(gids, true);
            } else stateRef.current.onSelectObject?.(hit.id, additive);
            stateRef.current.onSelectVertex?.(null);
          }
          const grabbed = !additive ? (stateRef.current.drawObjects || []).find((o) => o.id === hit.id) : null;
          if (grabbed && (grabbed.points || []).length >= 2) {
            stateRef.current.circleDragCenter = null;
            stateRef.current.draggingObject = {
              id: grabbed.id,
              closed: grabbed.closed,
              base: grabbed.points.map(copyContourPoint),
              startMm: { x: mm.x, y: mm.y },
              startClient: { x: e.clientX, y: e.clientY },
              active: false,
              wasSelected,
            };
          }
          return;
        }

        const verts = stateRef.current.drawVerts || [];
        const tol = stateRef.current.drawTolMm || 10;
        let hit = -1;
        for (let i = 0; i < verts.length; i++) {
          if (Math.hypot(mm.x - verts[i].x, mm.y - verts[i].y) < tol) { hit = i; break; }
        }
        const fullCircle = getFullCircle(verts);
        stateRef.current.circleDragCenter = fullCircle ? { x: fullCircle.cx, y: fullCircle.cy } : null;
        if (hit >= 0) {
          stateRef.current.draggingVertex = hit;
          stateRef.current.onSelectVertex?.(hit);
          return;
        }
        // Ручка изгиба на середине ребра: дугу выгибают, прямую превращают в дугу.
        const bh = stateRef.current.bulgeHandles || [];
        const bulgeTol = Math.max(pickTolMm(e, mm) * 1.6, tol);
        for (const h of bh) {
          if (Math.hypot(mm.x - h.x, mm.y - h.y) <= bulgeTol) {
            stateRef.current.draggingBulge = h.edge;
            return;
          }
        }
        // Клик по другому объекту делает его выбранным целиком.
        const other = pickObjectAtMm(mm, pickTolMm(e, mm));
        const additive = !!(e.ctrlKey || e.metaKey);
        if (other && (other.id !== stateRef.current.drawSelectedId || additive)) {
          clearDrawOffset();
          stateRef.current.onSelectObject?.(other.id, additive);
          if (!additive) stateRef.current.onSelectVertex?.(null);
          return;
        }
        // Клик по выбранному объекту добавляет вершину — сразу за ближайшим ребром.
        const obj = stateRef.current.drawSelected;
        if (!obj) return;
        // У эллипса и окружности узлов нет: форму задают оси и радиус.
        if (obj.ellipse || getFullCircle(obj.points)) return;
        const basePts = (obj.points || []).map(copyContourPoint);
        const newPt = { x: Math.round(mm.x * 100) / 100, y: Math.round(mm.y * 100) / 100 };
        let at = basePts.length;
        let nd = Infinity;
        const segCount = obj.closed ? basePts.length : basePts.length - 1;
        for (let i = 0; i < segCount; i++) {
          const d = distToSeg(mm, basePts[i], basePts[(i + 1) % basePts.length]);
          if (d < nd) { nd = d; at = i + 1; }
        }
        if (basePts.length < 2) at = basePts.length;
        basePts.splice(at, 0, newPt);
        stateRef.current.onEditObject?.(obj.id, basePts, obj.closed);
        stateRef.current.draggingVertex = at;
        stateRef.current.onSelectVertex?.(at);
        return;
      }
      const viewAngle = hideModel ? "top" : (activeData?.view_angle || "iso");
      if (viewAngle === "top") {
        // Отверстие можно перетащить мышью (без деления на части).
        if (!splitActive() && interactionRef?.current?.onHoleDown && !(stateRef.current.interactionMode && stateRef.current.interactionMode !== "select")) {
          const mm = screenToMm(e);
          const b8 = mm ? screenToMm({ clientX: e.clientX + 8, clientY: e.clientY }) : null;
          const tol8 = mm && b8 ? Math.hypot(b8.x - mm.x, b8.y - mm.y) : 0;
          if (mm && interactionRef.current.onHoleDown(mm.x, mm.y, tol8) === "drag-hole") { stateRef.current.dragMode = "hole"; return; }
        }
        // Новые (ещё не добавленные) разделители тоже активны: их можно взять мышью.
        if (splitActive() || (stateRef.current.vizCutLines || []).length) {
          const mm = screenToMm(e);
          if (mm && interactionRef?.current?.onModelDown) {
            const result = interactionRef.current.onModelDown(mm.x, mm.y, e.ctrlKey || e.metaKey);
            if (result === "drag-line") { stateRef.current.dragMode = "line"; return; }
            if (result === "drag-piece") { stateRef.current.dragMode = "piece"; return; }
            if (result === "toggle-piece") return;
          }
          // In move mode, don't fall through to figure drag
          if (stateRef.current.interactionMode && stateRef.current.interactionMode !== "select") return;
          // клик не попал по линии/детали — переходим к выбору фигуры
        }
        // figure pick + drag — point-in-polygon for all top view cases (reliable for flat contours)
        const s = screenToScene(e);
        if (!s) return;
        const cs = stateRef.current.commonScale || 1;
        const pm = { x: s.x / cs, y: s.z / cs };
        // Маркер поворота выделенных фигур («2D модель»).
        const frh = stateRef.current.figRotateHandle;
        if (frh && e.button === 0) {
          const q = planMm({ clientX: e.clientX + 8, clientY: e.clientY });
          const tol = q ? Math.hypot(q.x - pm.x, q.y - pm.y) * 1.3 : 3;
          if (Math.hypot(pm.x - frh.x, pm.y - frh.y) <= tol) {
            stateRef.current.setShapePrompt?.(null);
            stateRef.current.figRotate = { ...frh, a0: Math.atan2(pm.y - frh.cy, pm.x - frh.cx), angle: 0 };
            return;
          }
        }
        if (startBgCorner(e, pm)) return;
        const figs = stateRef.current.figures || figures;
        for (let fi = figs.length - 1; fi >= 0; fi--) {
          const fig = figs[fi];
          const t = fig.transform || {};
          const ang = (Number(t.angle) || 0) * Math.PI / 180;
          const cos = Math.cos(ang), sin = Math.sin(ang);
          const ox = Number(t.offsetX) || 0;
          const oy = Number(t.offsetY) || 0;
          const sxx = s.x / cs - ox;
          const syy = s.z / cs - oy;
          const mmX = sxx * cos + syy * sin;
          const mmY = -sxx * sin + syy * cos;
          if (onFigureMaterial(fig.data, { x: mmX, y: mmY })) {
            deselectBg();
            startFigurePick(fi, e, { x: s.x, z: s.z });
            return;
          }
        }
        // Пустое место: выделенная картинка-подложка тянется; иначе — рамка
        // выделения фигур (щелчок без протяжки выделяет картинку или снимает выделение).
        if (startBgMove(pm)) return;
        const hitBg = bgUnder(pm);
        if (!hitBg) deselectBg();
        stateRef.current.figBox = { startClient: { x: e.clientX, y: e.clientY }, startPm: pm, additive: !!(e.ctrlKey || e.metaKey), bgClick: hitBg?.id || null, active: false };
        return;
      }
      // 3D iso/front/side: try figure pick first, then orbit on empty space
      const s3 = screenToScene(e);
      if (s3) {
        const hits = s3.raycaster.intersectObjects(stateRef.current.figGroups || [], true);
        if (hits.length) {
          let obj = hits[0].object;
          let fi = null;
          while (obj) {
            if (obj.userData && obj.userData.figureIndex != null) { fi = obj.userData.figureIndex; break; }
            obj = obj.parent;
          }
          if (fi != null) {
            startFigurePick(fi, e, { x: s3.x, z: s3.z });
            return;
          }
        }
      }
      stateRef.current.dragging = true;
      stateRef.current.lastX = e.clientX;
      stateRef.current.lastY = e.clientY;
    };
    const onMove = (e) => {
      const ad = stateRef.current.areaDraft;
      if (ad) {
        const p = planMm(e);
        if (!p) return;
        const st = stateRef.current;
        if (ad.lasso) {
          const last = ad.pts[ad.pts.length - 1];
          if (Math.hypot(p.x - last.x, p.y - last.y) > 2 / (st.commonScale || 1)) ad.pts.push(p);
        } else {
          ad.pts = [ad.start, { x: p.x, y: ad.start.y }, p, { x: ad.start.x, y: p.y }];
        }
        if (st.areaDraftLine) { st.scene.remove(st.areaDraftLine); st.areaDraftLine.geometry.dispose(); st.areaDraftLine.material.dispose(); }
        st.areaDraftLine = ad.pts.length > 1 ? makeAreaLine(ad.pts, st.commonScale || 1, (st.topY || 0) + 3, !ad.lasso) : null;
        if (st.areaDraftLine) st.scene.add(st.areaDraftLine);
        return;
      }
      const bd = stateRef.current.bgDrag;
      if (bd) {
        const p = planMm(e);
        if (!p) return;
        const r2 = (v) => Math.round(v * 100) / 100;
        stateRef.current.bgLive = bd.kind === "move"
          ? { ...bd.base, x: r2(bd.base.x + p.x - bd.start.x), y: r2(bd.base.y + p.y - bd.start.y) }
          : bgResize(bd.base, bd.corner, p);
        rebuildBg();
        return;
      }
      if (stateRef.current.bgCalibrating && stateRef.current.calibA) {
        const st = stateRef.current;
        const p = planMm(e);
        const cs = st.commonScale || 1;
        if (p && st.scene) {
          const pts = [new THREE.Vector3(st.calibA.x * cs, 1, st.calibA.y * cs), new THREE.Vector3(p.x * cs, 1, p.y * cs)];
          if (!st.calibLine) {
            st.calibLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xdc2626, depthTest: false, depthWrite: false }));
            st.calibLine.renderOrder = 15;
            st.scene.add(st.calibLine);
          } else {
            st.calibLine.geometry.setFromPoints(pts);
          }
        }
        return;
      }
      // Рамка выделения: слева направо — сплошная (объекты целиком внутри),
      // справа налево — пунктир (всё, что рамка задевает), как в CAD.
      const fb = stateRef.current.figBox;
      if (fb) {
        const dx = e.clientX - fb.startClient.x, dy = e.clientY - fb.startClient.y;
        if (!fb.active && Math.hypot(dx, dy) < 4) return;
        fb.active = true;
        const box = selectBoxRef.current;
        if (box) {
          const r = renderer.domElement.getBoundingClientRect();
          const crossing = dx < 0;
          box.style.display = "block";
          box.style.left = `${Math.min(e.clientX, fb.startClient.x) - r.left}px`;
          box.style.top = `${Math.min(e.clientY, fb.startClient.y) - r.top}px`;
          box.style.width = `${Math.abs(dx)}px`;
          box.style.height = `${Math.abs(dy)}px`;
          box.style.borderStyle = crossing ? "dashed" : "solid";
          box.style.borderColor = crossing ? "#16a34a" : "#2563eb";
          box.style.background = crossing ? "rgba(22,163,74,0.08)" : "rgba(37,99,235,0.08)";
        }
        return;
      }
      const bs = stateRef.current.boxSelect;
      if (bs) {
        const dx = e.clientX - bs.startClient.x, dy = e.clientY - bs.startClient.y;
        if (!bs.active && Math.hypot(dx, dy) < 4) return;
        bs.active = true;
        const box = selectBoxRef.current;
        if (box) {
          const r = renderer.domElement.getBoundingClientRect();
          const x0 = Math.min(e.clientX, bs.startClient.x) - r.left;
          const y0 = Math.min(e.clientY, bs.startClient.y) - r.top;
          const crossing = dx < 0;
          box.style.display = "block";
          box.style.left = `${x0}px`;
          box.style.top = `${y0}px`;
          box.style.width = `${Math.abs(dx)}px`;
          box.style.height = `${Math.abs(dy)}px`;
          box.style.borderStyle = crossing ? "dashed" : "solid";
          box.style.borderColor = crossing ? "#16a34a" : "#2563eb";
          box.style.background = crossing ? "rgba(22,163,74,0.08)" : "rgba(37,99,235,0.08)";
        }
        return;
      }
      // Перетаскивание надписи значения: она уходит туда, куда её отвели мышью.
      if (stateRef.current.draggingLabel) {
        const d = stateRef.current.draggingLabel;
        if (!d.moved && Math.hypot(e.clientX - d.startClient.x, e.clientY - d.startClient.y) < 4) return;
        d.moved = true;
        const mm = screenToMm(e);
        if (mm) {
          const off = {
            dx: d.startOffset.dx + (mm.x - d.startMm.x),
            dy: d.startOffset.dy + (mm.y - d.startMm.y),
          };
          stateRef.current.labelOffsets[d.key] = off;
          const pos = stateRef.current.mmToScene(d.base.x + off.dx, d.base.y + off.dy);
          d.sprite.position.set(pos.x, d.sprite.position.y, pos.z);
          const ld = d.sprite.userData.leader;
          if (ld) {
            ld.line.geometry.setFromPoints([
              new THREE.Vector3(ld.anchor.x, ld.y, ld.anchor.z), new THREE.Vector3(pos.x, ld.y, pos.z),
            ]);
            ld.line.computeLineDistances();
            ld.line.visible = true; ld.dot.visible = true;
          }
        }
        return;
      }
      if (!stateRef.current.drawMode && stateRef.current.shapeDraft?.plan) {
        const d = stateRef.current.shapeDraft;
        const pm = planMm(e);
        if (pm) { const p1 = snapShapeEnd(d.tool, d.start, pm, e); renderShapePreview(shapeFromDrag(d.tool, d.start, p1, e), p1, true); }
        return;
      }
      // Рисуемая фигура: контур и размер у курсора.
      if (stateRef.current.drawMode && stateRef.current.shapeDraft) {
        const d = stateRef.current.shapeDraft;
        const mm = screenToMm(e);
        if (!mm) return;
        const p1 = snapShapeEnd(d.tool, d.start, snapDrawPoint(mm, e), e);
        renderShapePreview(shapeFromDrag(d.tool, d.start, p1, e), p1);
        return;
      }
      if (stateRef.current.drawMode && stateRef.current.arcDraft) {
        const d = stateRef.current.arcDraft;
        const mm = screenToMm(e);
        if (!mm) return;
        const p = snapDrawPoint(mm, e);
        if (d.phase === "end") {
          const pts = arcThrough(d.start, p, d.mid);
          renderShapePreview({ points: pts, closed: false, label: arcLabel(pts) }, p);
        } else {
          const pts = [d.start, p];
          renderShapePreview({ points: pts, closed: false, label: fmtMm(Math.hypot(p.x - d.start.x, p.y - d.start.y)) }, p);
        }
        return;
      }
      // Изгиб ребра за ручку: дуга проходит через курсор.
      if (stateRef.current.draggingBulge != null) {
        const st = stateRef.current;
        const mm = screenToMm(e);
        if (!mm) return;
        const verts = st.drawVerts || [];
        const n = verts.length;
        const i = st.draggingBulge;
        if (i >= n) return;
        const a = verts[i], b = verts[(i + 1) % n];
        const bulge = bulgeThrough(a, b, mm);
        const next = { ...copyContourPoint(a) };
        if (bulge) next.bulge = bulge; else delete next.bulge;
        verts[i] = next;
        const topY = st.topY || 0;
        const path = edgePathPoints(verts[i], b);
        for (const [lines, yOff] of [[st.drawEdges, 0.4], [st.drawBodyLines, 0]]) {
          const line = (lines || [])[i];
          if (!line) continue;
          line.geometry.setFromPoints(path.map((p) => {
            const sp = st.mmToScene(p.x, p.y);
            return new THREE.Vector3(sp.x, topY + yOff, sp.z);
          }));
          line.geometry.attributes.position.needsUpdate = true;
        }
        const h = (st.bulgeHandles || []).find((x) => x.edge === i);
        if (h) {
          const mid = edgeMidpoint(verts[i], b);
          const sp = st.mmToScene(mid.x, mid.y);
          h.mesh.position.set(sp.x, topY + 0.7, sp.z);
        }
        renderShapePreview({ points: [], closed: false, label: bulge ? arcLabel([verts[i], b]) : tr("прямая") }, mm);
        return;
      }
      if (stateRef.current.drawMode) {
        const st = stateRef.current;
        const busy = st.dragging || st.draggingFigure || st.figRotate || st.draggingVertex != null || st.draggingObject != null || st.groupDrag || st.figBox || st.measureStart || st.offsetDrag || st.pan || st.moveAll;
        if (!busy) {
          const dom = renderer.domElement;
          const rect = dom.getBoundingClientRect();
          const hit = pickLabelSprite(st.labelSprites || [], camera, rect, e.clientX - rect.left, e.clientY - rect.top);
          if (hit && dom.style.cursor !== "move") dom.style.cursor = "move";
          else if (!hit && dom.style.cursor === "move") dom.style.cursor = "crosshair";
        }
      }
      if (stateRef.current.measureStart) {
        const mm = screenToMm(e);
        if (mm) renderMeasurePreview(snapMeasurePoint(mm));
        return;
      }
      if (stateRef.current.offsetDrag) {
        const mm = screenToMm(e);
        if (!mm) return;
        const d = stateRef.current.offsetDrag;
        const proj = (mm.x - d.startMm.x) * d.dir.x + (mm.y - d.startMm.y) * d.dir.y;
        renderOffsetCopy(proj);
        return;
      }
      if (stateRef.current.draggingVertex != null) {
        const mm = screenToMm(e);
        if (!mm) return;
        const idx = stateRef.current.draggingVertex;
        // Эллипс тянется за оси: форма остаётся гладкой кривой.
        if (stateRef.current.drawSelected && stateRef.current.drawSelected.ellipse) {
          const axisPts = resizeEllipseHandle(stateRef.current.drawSelected.points, idx, { x: mm.x, y: mm.y });
          stateRef.current.drawVerts = axisPts;
          const axisHandles = stateRef.current.drawHandles || [];
          const handleY = (stateRef.current.topY || 0) + 0.6;
          axisPts.forEach((p, k) => {
            const sp = stateRef.current.mmToScene(p.x, p.y);
            if (axisHandles[k]) axisHandles[k].position.set(sp.x, handleY, sp.z);
          });
          return;
        }
        const verts = stateRef.current.drawVerts || [];
        if (idx >= verts.length) return;
        // Вершина прилипает к осям других вершин, краёв и центров (Ctrl — без этого).
        let vp = { x: mm.x, y: mm.y };
        if (!e.ctrlKey && !stateRef.current.circleDragCenter) {
          const st = stateRef.current;
          if (!st.vertexTargets) {
            st.vertexTargets = guideTargets(st.drawObjects || [], {
              exclude: (o, i) => o.id === st.drawSelectedId && (i === -1 ? false : i === idx),
              sheet: sheetOf(),
            });
          }
          const sp = snapPoint(vp, st.vertexTargets, guideTol(e, mm));
          vp = { x: sp.x, y: sp.y };
          renderGuides(sp.gx, sp.gy);
        } else {
          clearGuides();
        }
        verts[idx] = { ...copyContourPoint(verts[idx]), x: Math.round(vp.x * 100) / 100, y: Math.round(vp.y * 100) / 100 };
        // У окружности противоположная точка идёт следом — контур остаётся окружностью.
        const cc = stateRef.current.circleDragCenter;
        if (cc && verts.length === 2) {
          const other = 1 - idx;
          verts[other] = { ...copyContourPoint(verts[other]), x: 2 * cc.x - verts[idx].x, y: 2 * cc.y - verts[idx].y };
        }
        const topY = stateRef.current.topY || 0;
        const handles = stateRef.current.drawHandles || [];
        const setHandle = (k) => {
          const h = handles[k];
          if (!h) return;
          const p = stateRef.current.mmToScene(verts[k].x, verts[k].y);
          h.position.set(p.x, topY + 0.6, p.z);
        };
        setHandle(idx);
        if (cc && verts.length === 2) setHandle(1 - idx);
        const n = verts.length;
        const edges = stateRef.current.drawEdges || [];
        const updateEdge = (edge, a, b) => {
          if (!edge) return;
          const pts = edgePathPoints(a, b).map((p) => {
            const s = stateRef.current.mmToScene(p.x, p.y);
            return new THREE.Vector3(s.x, topY + 0.4, s.z);
          });
          edge.geometry.setFromPoints(pts);
          edge.geometry.attributes.position.needsUpdate = true;
        };
        updateEdge(edges[(idx - 1 + n) % n], verts[(idx - 1 + n) % n], verts[idx]);
        updateEdge(edges[idx % n], verts[idx], verts[(idx + 1) % n]);
        return;
      }
      // Перенос объекта целиком: он едет за курсором, а геометрия записывается
      // по отпусканию мыши. Пока курсор не сдвинулся, объект не трогаем —
      // обычный клик не должен сдвигать фигуру.
      if (stateRef.current.groupDrag) {
        const mm = screenToMm(e);
        if (!mm) return;
        const g = stateRef.current.groupDrag;
        if (!g.active) {
          if (Math.hypot(e.clientX - g.startClient.x, e.clientY - g.startClient.y) < 5) return;
          g.active = true;
        }
        let dx = mm.x - g.startMm.x;
        let dy = mm.y - g.startMm.y;
        // Габарит группы прилипает к краям/центрам остальных объектов и листа.
        if (!e.ctrlKey) {
          if (!g.snap) {
            const st = stateRef.current;
            const box = g.objs.map((o) => objectBox(o)).reduce((a, b) => ({
              minX: Math.min(a.minX, b.minX), maxX: Math.max(a.maxX, b.maxX), minY: Math.min(a.minY, b.minY), maxY: Math.max(a.maxY, b.maxY),
            }));
            g.snap = {
              box: { ...box, x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 },
              targets: guideTargets(st.drawObjects || [], { exclude: (o) => g.ids.includes(o.id), sheet: sheetOf() }),
            };
          }
          const b = g.snap.box;
          const sb = snapBox({ minX: b.minX + dx, x: b.x + dx, maxX: b.maxX + dx, minY: b.minY + dy, y: b.y + dy, maxY: b.maxY + dy }, g.snap.targets, guideTol(e, mm));
          dx += sb.dx;
          dy += sb.dy;
          renderGuides(sb.gx, sb.gy);
        } else {
          clearGuides();
        }
        g.dx = Math.round(dx * 100) / 100;
        g.dy = Math.round(dy * 100) / 100;
        g.copyNow = g.copy || e.altKey;
        renderGroupPreview(g.objs, g.dx, g.dy);
        const f = (v) => fmtMm(v).replace(/\.0$/, "");
        renderShapePreview({ points: [], closed: false, label: `${g.copyNow ? tr("Копия") + ": " : ""}Δ ${f(g.dx)}; ${f(g.dy)}` }, mm);
        return;
      }
      if (stateRef.current.draggingObject) {
        const mm = screenToMm(e);
        if (!mm) return;
        const d = stateRef.current.draggingObject;
        if (!d.active) {
          // Свежий клик по объекту — это его выбор, а не перенос: сдвиг начинается
          // только при явном протягивании. Уже выделенный объект отзывается раньше.
          const need = d.wasSelected ? 5 : 10;
          if (Math.hypot(e.clientX - d.startClient.x, e.clientY - d.startClient.y) < need) return;
          d.active = true;
        }
        let moved;
        if (d.rotate) {
          // Поворот вокруг центра габарита; Shift — шаг 15°.
          let deg = ((Math.atan2(mm.y - d.rotate.cy, mm.x - d.rotate.cx) - d.rotate.a0) * 180) / Math.PI;
          while (deg > 180) deg -= 360;
          while (deg <= -180) deg += 360;
          deg = e.shiftKey ? Math.round(deg / 15) * 15 : Math.round(deg * 10) / 10;
          moved = rotatePoints(d.base, { x: d.rotate.cx, y: d.rotate.cy }, deg);
          d.angle = deg;
          renderShapePreview({ points: [], closed: false, label: `${deg > 0 ? "+" : ""}${deg}°` }, mm);
        } else {
          let dx = mm.x - d.startMm.x;
          let dy = mm.y - d.startMm.y;
          // Габарит переносимого объекта прилипает к краям/центрам других и листа.
          if (!e.ctrlKey) {
            if (!d.snap) {
              const st = stateRef.current;
              const src = (st.drawObjects || []).find((o) => o.id === d.id);
              d.snap = {
                box: objectBox({ points: d.base, closed: d.closed, ellipse: !!src?.ellipse }),
                targets: guideTargets(st.drawObjects || [], { exclude: (o) => o.id === d.id, sheet: sheetOf() }),
              };
            }
            const b = d.snap.box;
            const sb = snapBox({ minX: b.minX + dx, x: b.x + dx, maxX: b.maxX + dx, minY: b.minY + dy, y: b.y + dy, maxY: b.maxY + dy }, d.snap.targets, guideTol(e, mm));
            dx += sb.dx;
            dy += sb.dy;
            renderGuides(sb.gx, sb.gy);
          } else {
            clearGuides();
          }
          moved = d.base.map((p) => ({ ...copyContourPoint(p), x: Math.round((p.x + dx) * 100) / 100, y: Math.round((p.y + dy) * 100) / 100 }));
        }
        stateRef.current.drawVerts = moved;
        const topY = stateRef.current.topY || 0;
        const handles = stateRef.current.drawHandles || [];
        moved.forEach((p, k) => {
          const h = handles[k];
          if (!h) return;
          const sp = stateRef.current.mmToScene(p.x, p.y);
          h.position.set(sp.x, topY + 0.6, sp.z);
        });
        const drawSet = (lines, yOff) => {
          const arr = lines || [];
          for (let i = 0; i < moved.length; i++) {
            const edge = arr[i];
            if (!edge) continue;
            const pts = edgePathPoints(moved[i], moved[(i + 1) % moved.length]).map((p) => {
              const s = stateRef.current.mmToScene(p.x, p.y);
              return new THREE.Vector3(s.x, topY + yOff, s.z);
            });
            edge.geometry.setFromPoints(pts);
            edge.geometry.attributes.position.needsUpdate = true;
          }
        };
        drawSet(stateRef.current.drawEdges, 0.4);
        drawSet(stateRef.current.drawBodyLines, 0);
        const ebody = stateRef.current.drawEllipseBody;
        if (ebody) {
          const pts = ellipsePolyline(moved).map((p) => {
            const s = stateRef.current.mmToScene(p.x, p.y);
            return new THREE.Vector3(s.x, topY, s.z);
          });
          ebody.geometry.setFromPoints(pts);
          ebody.geometry.attributes.position.needsUpdate = true;
        }
        return;
      }
      if (stateRef.current.pan) {
        const p = stateRef.current.pan;
        const s = screenToScene(e, p.camera);
        if (!s) return;
        const dx = s.x - p.startScene.x;
        const dz = s.z - p.startScene.z;
        stateRef.current.orbitCenter = new THREE.Vector3(
          p.startCenter.x - dx, 0, p.startCenter.z - dz
        );
        if (dx || dz) stateRef.current.userView = true;
        applyCamera();
        return;
      }
      if (stateRef.current.moveAll) {
        const s = screenToScene(e);
        if (!s) return;
        const m = stateRef.current.moveAll;
        const cs = stateRef.current.commonScale || 1;
        const dxmm = (s.x - m.startScene.x) / cs;
        const dzmm = (s.z - m.startScene.z) / cs;
        const figs = stateRef.current.figures || [];
        // Фигуры можно уносить за пределы листа (без ограничения).
        for (let i = 0; i < figs.length; i++) {
          const so = m.startOffsets[i] || { offsetX: 0, offsetY: 0 };
          const nx = so.offsetX + dxmm;
          const ny = so.offsetY + dzmm;
          onUpdateTransform(i, {
            offsetX: Math.round(nx * 100) / 100,
            offsetY: Math.round(ny * 100) / 100,
          });
        }
        return;
      }
      if (stateRef.current.figRotate) {
        const fr = stateRef.current.figRotate;
        const pm = planMm(e);
        if (!pm) return;
        let a = ((Math.atan2(pm.y - fr.cy, pm.x - fr.cx) - fr.a0) * 180) / Math.PI;
        a = ((a + 540) % 360) - 180;
        a = e.shiftKey ? Math.round(a / 15) * 15 : Math.round(a * 10) / 10;
        fr.angle = a;
        rotateFigureSet(fr.figs, fr.cx, fr.cy, a, onUpdateTransform);
        return;
      }
      if (stateRef.current.draggingFigure) {
        const s = screenToScene(e);
        if (!s) return;
        const df = stateRef.current.draggingFigure;
        const cs = stateRef.current.commonScale || 1;
        const dx = (s.x - df.startScene.x) / cs;
        const dz = (s.z - df.startScene.z) / cs;
        // За пределы листа — можно: взаимное расположение группы не меняется.
        for (const so of df.starts) {
          const nx = so.x + dx, ny = so.y + dz;
          onUpdateTransform(so.i, { offsetX: Math.round(nx * 100) / 100, offsetY: Math.round(ny * 100) / 100 });
        }
        return;
      }
      if (stateRef.current.dragMode === "hole") {
        const mm = holeMm(e);
        if (mm) interactionRef?.current?.onHoleDrag?.(mm.x, mm.y, e.shiftKey);
        return;
      }
      if (stateRef.current.dragMode === "line" || stateRef.current.dragMode === "piece") {
        const mm = screenToMm(e);
        if (mm && interactionRef?.current?.onModelDrag) interactionRef.current.onModelDrag(mm.x, mm.y);
        return;
      }
      if (!stateRef.current.dragging) return;
      if (stateRef.current.hideModel || stateRef.current.drawMode) { stateRef.current.dragging = false; return; }
      const dx = e.clientX - stateRef.current.lastX;
      const dy = e.clientY - stateRef.current.lastY;
      stateRef.current.lastX = e.clientX;
      stateRef.current.lastY = e.clientY;
      if (!dx && !dy) return;
      stateRef.current.userView = true;
      stateRef.current.azimuth -= dx * 0.4;
      stateRef.current.polar = Math.max(-80, Math.min(80, stateRef.current.polar - dy * 0.3));
      if (!stateRef.current.customView) {
        stateRef.current.customView = true;
        viewChangeRef.current?.(true);
      }
      applyCamera();
    };
    const onUp = (e) => {
      const areaD = stateRef.current.areaDraft;
      if (areaD) {
        const st = stateRef.current;
        st.areaDraft = null;
        st.ctxStart = null;
        if (st.areaDraftLine) { st.scene.remove(st.areaDraftLine); st.areaDraftLine.geometry.dispose(); st.areaDraftLine.material.dispose(); st.areaDraftLine = null; }
        const pts = areaD.pts;
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const q of pts) { minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x); minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y); }
        if (pts.length >= 3 && maxX - minX > 1 && maxY - minY > 1) st.onAreaPicked?.(pts.map((q) => ({ x: Math.round(q.x * 10) / 10, y: Math.round(q.y * 10) / 10 })));
        return;
      }
      const cs0 = stateRef.current.ctxStart;
      if (e.button === 2 && cs0) {
        stateRef.current.ctxStart = null;
        if (Math.hypot(e.clientX - cs0.x, e.clientY - cs0.y) < 5) {
          const st = stateRef.current;
          const rect = renderer.domElement.getBoundingClientRect();
          const pm = planMm(e);
          let hit = null;
          if (st.drawMode) {
            const mm = screenToMm(e);
            const o = mm ? pickObjectAtMm(mm, pickTolMm(e, mm)) : null;
            if (o) hit = { kind: "object", id: o.id };
          }
          // Разгруппированное отверстие под курсором — своё меню (тип, удалить).
          if (!hit && (!st.drawMode || st.figureHoles) && interactionRef?.current?.holeAt) {
            const hm = holeMm(e);
            const b8 = hm ? holeMm({ clientX: e.clientX + 8, clientY: e.clientY }) : null;
            const tol8 = hm && b8 ? Math.hypot(b8.x - hm.x, b8.y - hm.y) : 0;
            const hh = hm ? interactionRef.current.holeAt(hm.x, hm.y, tol8) : null;
            if (hh) hit = { kind: "hole", ...hh };
          }
          if (!hit && !st.drawMode) {
            const fi = figureIndexAt(pm);
            if (fi >= 0) hit = { kind: "figure", index: fi };
          }
          st.onContextMenu?.({ x: e.clientX - rect.left, y: e.clientY - rect.top, mm: pm, hit });
        }
      }
      if (stateRef.current.bgDrag) {
        const st = stateRef.current;
        st.bgDrag = null;
        const live = st.bgLive;
        st.bgLive = null;
        if (live) st.onBgChange?.(live);
        return;
      }
      const fb = stateRef.current.figBox;
      if (fb) {
        const st = stateRef.current;
        st.figBox = null;
        if (selectBoxRef.current) selectBoxRef.current.style.display = "none";
        const end = fb.active ? planMm(e) : null;
        if (end && fb.startPm) {
          // Слева направо — фигуры целиком внутри, справа налево — все задетые.
          const crossing = e.clientX < fb.startClient.x;
          const r0 = { x0: Math.min(fb.startPm.x, end.x), x1: Math.max(fb.startPm.x, end.x), y0: Math.min(fb.startPm.y, end.y), y1: Math.max(fb.startPm.y, end.y) };
          const picked = [];
          (st.figures || figures).forEach((f, i) => {
            const b = figureBounds(f);
            if (!b) return;
            const inside = b.minX >= r0.x0 && b.maxX <= r0.x1 && b.minY >= r0.y0 && b.maxY <= r0.y1;
            const touch = b.maxX >= r0.x0 && b.minX <= r0.x1 && b.maxY >= r0.y0 && b.minY <= r0.y1;
            if (crossing ? touch : inside) picked.push(i);
          });
          st.onPickFigures?.(picked, fb.additive);
        } else if (fb.bgClick) {
          st.onBgSelect?.(fb.bgClick);
        } else if (!fb.additive) {
          st.onPickFigure?.(null, "clear");
        }
        return;
      }
      const bs = stateRef.current.boxSelect;
      if (bs) {
        stateRef.current.boxSelect = null;
        if (selectBoxRef.current) selectBoxRef.current.style.display = "none";
        if (!bs.active && bs.bgClick) stateRef.current.onBgSelect?.(bs.bgClick);
        const end = bs.active ? screenToMm(e) : null;
        if (end) {
          const rect = {
            x0: Math.min(bs.startMm.x, end.x), x1: Math.max(bs.startMm.x, end.x),
            y0: Math.min(bs.startMm.y, end.y), y1: Math.max(bs.startMm.y, end.y),
          };
          const crossing = e.clientX < bs.startClient.x;
          const all = stateRef.current.drawObjects || [];
          const boxed = all.filter((o) => !o.hidden && objectInBox(objectPolyline(o), rect, crossing, !!o.closed));
          // Задетый объект группы приводит с собой всю группу.
          const grp = new Set(boxed.map((o) => o.group).filter(Boolean));
          const ids = [...new Set([...boxed.map((o) => o.id), ...all.filter((o) => o.group && grp.has(o.group)).map((o) => o.id)])];
          if (ids.length) {
            stateRef.current.onSelectObject?.(ids, bs.additive);
            stateRef.current.onSelectVertex?.(null);
          }
        }
        return;
      }
      // Фигура создаётся при отпускании протяжки.
      const sd = stateRef.current.shapeDraft;
      if (sd) {
        stateRef.current.shapeDraft = null;
        clearShapePreview();
        if (sd.plan) {
          const pm0 = planMm(e);
          if (Math.hypot(e.clientX - sd.startClient.x, e.clientY - sd.startClient.y) < 4 || !pm0) return;
          const pm = snapShapeEnd(sd.tool, sd.start, pm0, e);
          const shape = shapeFromDrag(sd.tool, sd.start, pm, e);
          if (!shape) return;
          const id = stateRef.current.onCreateFigureShape?.(shape.points, { ellipse: !!shape.ellipse, tool: sd.tool });
          if (id) openShapePrompt(id, sd.tool, sd.start, pm, e, true);
          return;
        }
        const mm = screenToMm(e);
        // Простой щелчок ничего не создаёт: фигуру задают протяжкой.
        if (Math.hypot(e.clientX - sd.startClient.x, e.clientY - sd.startClient.y) < 4 || !mm) return;
        const end = snapShapeEnd(sd.tool, sd.start, snapDrawPoint(mm, e), e);
        clearGuides();
        const shape = shapeFromDrag(sd.tool, sd.start, end, e);
        if (!shape) return;
        const id = stateRef.current.onCreateObject?.(shape.points, true, shape.ellipse ? { ellipse: true } : null);
        if (id) openShapePrompt(id, sd.tool, sd.start, end, e);
        return;
      }
      const ad = stateRef.current.arcDraft;
      if (ad && ad.phase === "drag") {
        const mm = screenToMm(e);
        const moved = Math.hypot(e.clientX - ad.startClient.x, e.clientY - ad.startClient.y) >= 4;
        if (moved && mm) stateRef.current.arcDraft = { ...ad, mid: snapDrawPoint(mm, e), phase: "end" };
        else stateRef.current.arcDraft = { ...ad, phase: "awaitMid" };
        clearGuides();
        return;
      }
      if (stateRef.current.draggingBulge != null) {
        stateRef.current.draggingBulge = null;
        clearShapePreview();
        const verts = stateRef.current.drawVerts || [];
        const id = stateRef.current.drawSelectedId;
        if (id) stateRef.current.onEditObject?.(id, verts.map(copyContourPoint));
        return;
      }
      clearGuides();
      stateRef.current.vertexTargets = null;
      stateRef.current.pointTargets = null;
      const wasVertexDrag = stateRef.current.draggingVertex != null;
      const wasObjectDrag = stateRef.current.draggingObject != null;
      const g = stateRef.current.groupDrag;
      if (g) {
        stateRef.current.groupDrag = null;
        clearShapePreview();
        clearGuides();
        if (g.active && (g.dx || g.dy)) {
          if (g.copy || e.altKey) stateRef.current.onCopyObjects?.(g.ids, g.dx, g.dy, 1);
          else stateRef.current.onMoveObjects?.(g.ids, g.dx, g.dy);
        } else if (!g.active) {
          // Простой клик по одному из выделенных — выделить только его (или его группу).
          stateRef.current.onSelectObject?.(g.clickIds || g.hitId, false);
        }
        return;
      }
      const wasOffsetCopy = stateRef.current.offsetDrag != null;
      // Правка вершин записывается в объект только по отпусканию мыши.
      if (wasVertexDrag) {
        const verts = stateRef.current.drawVerts || [];
        const id = stateRef.current.drawSelectedId;
        if (id) {
          stateRef.current.onEditObject?.(
            id,
            verts.map((p) => ({ ...copyContourPoint(p), x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 }))
          );
        }
      }
      // Перенос объекта: новая геометрия записывается в объект по отпусканию
      // мыши — только если объект действительно сдвинули.
      if (wasObjectDrag) {
        const d = stateRef.current.draggingObject;
        if (d?.rotate) {
          clearShapePreview();
          // Поворот подтверждается углом: поле с текущим значением, Enter — точно.
          if (d.angle !== undefined) {
            const r = renderer.domElement.getBoundingClientRect();
            stateRef.current.setShapePrompt?.({
              id: d.id,
              meta: { tool: "rotate", base: d.base, cx: d.rotate.cx, cy: d.rotate.cy },
              fields: [{ key: "ang", label: tr("Угол поворота"), value: d.angle, signed: true, unit: "°" }],
              x: e.clientX - r.left,
              y: e.clientY - r.top,
            });
          }
        }
        const verts = stateRef.current.drawVerts || [];
        if (d && d.active && d.id && verts.length) {
          stateRef.current.onEditObject?.(
            d.id,
            verts.map((p) => ({ ...copyContourPoint(p), x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 })),
            d.closed
          );
        }
        stateRef.current.draggingObject = null;
      }
      // Протянутое смещение сразу создаёт копию; клик только показывает превью,
      // чтобы значение можно было задать числом.
      // После протяжки превью остаётся: значение можно поправить числом,
      // Enter / ✓ — создать копию, Esc / ✕ — отмена, клик дальше — тоже создаёт.
      if (wasOffsetCopy) {
        stateRef.current.offsetDrag = null;
        setTimeout(() => offsetOverlayRef.current?.querySelector("input")?.focus(), 0);
      }
      stateRef.current.draggingVertex = null;
      stateRef.current.draggingObject = null;
      stateRef.current.circleDragCenter = null;
      // Щелчок по подписи размера (без протяжки) открывает её правку.
      const dl = stateRef.current.draggingLabel;
      if (dl && !dl.moved && stateRef.current.onEditDimension && parseDimensionKey(dl.key)) {
        const r = renderer.domElement.getBoundingClientRect();
        const v = dl.sprite.position.clone().project(camera);
        const value = (String(dl.sprite.userData.labelText || "").match(/-?\d+(?:[.,]\d+)?/) || [""])[0].replace(",", ".");
        stateRef.current.setLabelEdit?.({ key: dl.key, value, x: (v.x * 0.5 + 0.5) * r.width, y: (-v.y * 0.5 + 0.5) * r.height, error: "" });
      }
      stateRef.current.draggingLabel = null;
      const wasPieceDrag = stateRef.current.dragMode === "piece";
      stateRef.current.dragging = false;
      stateRef.current.dragMode = null;
      stateRef.current.draggingFigure = null;
      // Поворот фигур подтверждается углом: поле с текущим значением, Enter — точно.
      const frDone = stateRef.current.figRotate;
      if (frDone) {
        stateRef.current.figRotate = null;
        const r = renderer.domElement.getBoundingClientRect();
        stateRef.current.setShapePrompt?.({
          id: "figrot",
          meta: { tool: "figRotate", figs: frDone.figs, cx: frDone.cx, cy: frDone.cy },
          fields: [{ key: "ang", label: tr("Угол поворота"), value: frDone.angle, signed: true, unit: "°" }],
          x: e.clientX - r.left,
          y: e.clientY - r.top,
        });
      }
      stateRef.current.pan = null;
      stateRef.current.moveAll = null;
      if (interactionRef?.current) {
        interactionRef.current.draggingLineId = null;
        interactionRef.current.draggingEndpoint = null;
        interactionRef.current.draggingMode = null;
        interactionRef.current.rotateCenter = null;
        interactionRef.current.draggingPieceIndex = null;
        interactionRef.current.draggingPieceMode = null;
        interactionRef.current.pieceDragStart = null;
        interactionRef.current.pieceRotateCenter = null;
        interactionRef.current.draggingPieceIndices = null;
        interactionRef.current.pieceDragStarts = null;
        interactionRef.current.holeDrag = null;
        if (wasPieceDrag && interactionRef.current.onInteractionEnd) {
          interactionRef.current.onInteractionEnd();
        }
      }
    };
    const onWheel = (e) => {
      e.preventDefault();
      // World point under the cursor before zoom (on the y=0 work plane).
      const before = screenToScene(e);
      const factor = e.deltaY > 0 ? 1.1 : 1 / 1.1;
      // Масштаб сцены зависит от размера фигур, поэтому пределы считаются от вида «всё на экране».
      const zoomKey = camera.isOrthographicCamera ? "orthoHalfH" : "orbitRadius";
      const current = stateRef.current[zoomKey] || (camera.isOrthographicCamera ? 200 : 600);
      const fit = stateRef.current.fitZoom || current;
      stateRef.current[zoomKey] = Math.max(fit / (camera.isOrthographicCamera ? MAX_ZOOM_IN_2D : MAX_ZOOM_IN), Math.min(fit * MAX_ZOOM_OUT, current * factor));
      stateRef.current.userView = true;
      applyCamera();
      // Keep the point under the cursor fixed: after zoom the same screen point
      // maps to a new world point Q; shift the orbit center by (P - Q) so P stays
      // under the cursor.
      if (before) {
        const after = screenToScene(e);
        if (after) {
          const center = stateRef.current.orbitCenter || new THREE.Vector3(0, 0, 0);
          stateRef.current.orbitCenter = new THREE.Vector3(
            center.x + (before.x - after.x),
            0,
            center.z + (before.z - after.z)
          );
          applyCamera();
        }
      }
    };
    const dom = renderer.domElement;
    // Простой щелчок по соседней рабочей области открывает её.
    let clickAt = null;
    const sideDown = (e) => { clickAt = e.button === 0 ? { x: e.clientX, y: e.clientY } : null; };
    const sideUp = (e) => {
      const c = clickAt;
      clickAt = null;
      const st = stateRef.current;
      if (!c || !st.sidePlanes?.length || !st.onSidePlaneClick || Math.hypot(e.clientX - c.x, e.clientY - c.y) > 4) return;
      // Координаты листа (не активной фигуры — она может быть сдвинута/повёрнута).
      const sc = screenToScene(e);
      if (!sc) return;
      const k = st.commonScale || 1;
      const mm = { x: sc.x / k, y: sc.z / k };
      const hit = st.sidePlanes.find((p) => Math.abs(mm.x - p.x) <= p.w / 2 && Math.abs(mm.y) <= p.h / 2);
      if (hit) st.onSidePlaneClick(hit.id);
    };
    dom.addEventListener("mousedown", sideDown);
    dom.addEventListener("mouseup", sideUp);
    dom.addEventListener("mousedown", onDown);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    dom.addEventListener("wheel", onWheel, { passive: false });
    // Сенсорный экран: два пальца — масштаб и сдвиг листа (страница не масштабируется).
    dom.style.touchAction = "none";
    let pinch = null;
    const twoTouch = (e) => {
      const [a, b] = [e.touches[0], e.touches[1]];
      return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
    };
    const onTouchStart = (e) => {
      if (e.touches.length === 2) { e.preventDefault(); pinch = twoTouch(e); } else pinch = null;
    };
    const onTouchMove = (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const now = twoTouch(e);
      const before = screenToScene({ clientX: pinch.x, clientY: pinch.y });
      const zoomKey = camera.isOrthographicCamera ? "orthoHalfH" : "orbitRadius";
      const current = stateRef.current[zoomKey] || (camera.isOrthographicCamera ? 200 : 600);
      const fit = stateRef.current.fitZoom || current;
      stateRef.current[zoomKey] = Math.max(fit / (camera.isOrthographicCamera ? MAX_ZOOM_IN_2D : MAX_ZOOM_IN), Math.min(fit * MAX_ZOOM_OUT, current * (pinch.d / now.d)));
      stateRef.current.userView = true;
      applyCamera();
      // Точка листа под серединой пальцев остаётся под ней (и при сдвиге двумя пальцами).
      const after = screenToScene({ clientX: now.x, clientY: now.y });
      if (before && after) {
        const center = stateRef.current.orbitCenter || new THREE.Vector3(0, 0, 0);
        stateRef.current.orbitCenter = new THREE.Vector3(center.x + (before.x - after.x), 0, center.z + (before.z - after.z));
        applyCamera();
      }
      pinch = now;
    };
    const onTouchEnd = (e) => { if (e.touches.length < 2) pinch = null; };
    dom.addEventListener("touchstart", onTouchStart, { passive: false });
    dom.addEventListener("touchmove", onTouchMove, { passive: false });
    dom.addEventListener("touchend", onTouchEnd);
    dom.addEventListener("touchcancel", onTouchEnd);
    dom.addEventListener("contextmenu", (e) => e.preventDefault());
    dom.style.cursor = (hideModel || activeData?.view_angle === "top") ? "crosshair" : "grab";

    const onResize = () => {
      const w = mount.clientWidth || 800;
      const h = mount.clientHeight || 600;
      renderer.setSize(w, h);
      if (camera.isPerspectiveCamera) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      } else {
        const aspect = w / h;
        const halfH = stateRef.current.orthoHalfH || 200;
        camera.left = -halfH * aspect;
        camera.right = halfH * aspect;
        camera.updateProjectionMatrix();
      }
      // Вид не трогали руками — после изменения размера (окно инструмента на
      // телефоне сжало лист) всё снова целиком на экране.
      const st = stateRef.current;
      if (!st.userView && !st.customView && st.lastBox) st.fitCamera?.(st.lastBox);
    };
    window.addEventListener("resize", onResize);
    // Ширину сцены меняет не только окно, но и перетаскивание боковой панели.
    const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => onResize()) : null;
    resizeObserver?.observe(mount);

    return () => {
      if (stateRef.current.raf) cancelAnimationFrame(stateRef.current.raf);
      dom.removeEventListener("mousedown", onDown);
      dom.removeEventListener("mousedown", sideDown);
      dom.removeEventListener("mouseup", sideUp);
      dom.removeEventListener("wheel", onWheel);
      dom.removeEventListener("touchstart", onTouchStart);
      dom.removeEventListener("touchmove", onTouchMove);
      dom.removeEventListener("touchend", onTouchEnd);
      dom.removeEventListener("touchcancel", onTouchEnd);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("resize", onResize);
      resizeObserver?.disconnect();
      renderer.dispose();
      mount.innerHTML = "";
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose();
      });
    };
  }, [activeData?.view_angle, hideModel]);

  useEffect(() => {
    const view = hideModel ? "top" : (activeData?.view_angle || "iso");
    const pos = (VIEW_ANGLES[view] || VIEW_ANGLES.iso).pos;
    stateRef.current.azimuth = Math.atan2(pos[2], pos[0]) * 180 / Math.PI;
    stateRef.current.polar = view === "top" ? 0 : Math.atan2(Math.hypot(pos[0], pos[2]), pos[1]) * 180 / Math.PI;
    stateRef.current.customView = false;
    viewChangeRef.current?.(false);
    // Явный сброс (другой лист, импорт, смена режима) — весь лист на экране.
    stateRef.current.userView = false;
    if (stateRef.current.lastBox) stateRef.current.fitCamera?.(stateRef.current.lastBox);
    else stateRef.current.applyCamera?.();
  }, [viewResetVersion, activeData?.view_angle, hideModel]);
  // Кнопка «По центру»: вид по умолчанию — весь лист на экране, без поворота.
  const resetView = () => {
    const st = stateRef.current;
    const view = hideModel ? "top" : (activeData?.view_angle || "iso");
    const pos = (VIEW_ANGLES[view] || VIEW_ANGLES.iso).pos;
    st.azimuth = Math.atan2(pos[2], pos[0]) * 180 / Math.PI;
    st.polar = view === "top" ? 0 : Math.atan2(Math.hypot(pos[0], pos[2]), pos[1]) * 180 / Math.PI;
    st.customView = false;
    st.userView = false;
    viewChangeRef.current?.(false);
    if (st.lastBox) st.fitCamera?.(st.lastBox); else st.applyCamera?.();
  };

  // Rebuild groups when geometry/figures change
  useEffect(() => {
    const { scene, fitCamera } = stateRef.current;
    // Объекты рисования работают только в самом режиме «Рисование»: после выхода
    // из него они не должны подменять обычную отрисовку макетов (иначе пустой вид).
    const hasObjects = drawMode && !!(drawObjects && drawObjects.length);
    if (!scene || (!figures.length && !hasObjects)) return;

    stateRef.current.figures = figures;
    stateRef.current.vizCutLines = vizCutLines;
    stateRef.current.vizPieces = vizPieces;
    stateRef.current.interactionMode = interactionMode;
    stateRef.current.vizSelectedPieces = vizSelectedPieces;
    stateRef.current.hiddenPieces = hiddenPieces;

    // dispose old
    for (const g of (stateRef.current.figGroups || [])) {
      scene.remove(g);
      g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    }
    stateRef.current.figGroups = [];
    if (stateRef.current.overlayGroup) {
      scene.remove(stateRef.current.overlayGroup);
      stateRef.current.overlayGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    }
    const overlayGroup = new THREE.Group();
    scene.add(overlayGroup);
    stateRef.current.overlayGroup = overlayGroup;
    // То же для начатого измерения: точка старта живёт в stateRef, а линия и
    // надпись пересоздаются при следующем движении мыши.
    stateRef.current.measurePreviewLine = null;
    stateRef.current.measureLabel = null;
    stateRef.current.measureLabelText = null;
    stateRef.current.shapePreviewLine = null;
    stateRef.current.guideLines = null;
    stateRef.current.shapeLabel = null;
    stateRef.current.shapeLabelText = null;
    // Надписи пересоздаются ниже — вместе со своими смещениями.
    stateRef.current.labelSprites = [];

    // common scale
    let maxMmDim = 0;
    if (hasObjects) {
      for (const o of drawObjects) {
        const b = objectBounds(o);
        maxMmDim = Math.max(maxMmDim, b.maxX - b.minX, b.maxY - b.minY);
      }
    } else {
      for (const f of figures) {
        const b = getMmBounds(f.data);
        maxMmDim = Math.max(maxMmDim, b.maxX - b.minX, b.maxY - b.minY);
      }
    }
    // Пустой проект: масштаб берётся от рабочей плоскости, иначе она становится огромной.
    const fallbackDim = Math.max(Number(workPlane.width) || 0, Number(workPlane.height) || 0, 1);
    const commonScale = 200 / (maxMmDim > 1 ? maxMmDim : fallbackDim);
    stateRef.current.commonScale = commonScale;
    stateRef.current.workPlane = workPlane;

    // work plane boundary (material sheet)
    if (stateRef.current.workPlaneGroup) {
      (stateRef.current.backScene || scene).remove(stateRef.current.workPlaneGroup);
      stateRef.current.workPlaneGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    }
    const wpGroup = new THREE.Group();
    const wpW = Math.max(Number(workPlane.width) || 0, 1) * commonScale;
    const wpH = Math.max(Number(workPlane.height) || 0, 1) * commonScale;
    const wpY = -60;
    const fill = new THREE.Mesh(
      new THREE.PlaneGeometry(wpW, wpH),
      // Непрозрачная: прозрачные объекты three.js рисует после фигур, и
      // полупрозрачная плоскость ложилась на них белёсой пеленой.
      new THREE.MeshBasicMaterial({ color: 0xfafafa, side: THREE.DoubleSide, depthWrite: false })
    );
    fill.rotation.x = -Math.PI / 2;
    fill.position.set(0, wpY + 0.1, 0);
    wpGroup.add(fill);
    const border = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-wpW / 2, wpY + 0.2, -wpH / 2),
        new THREE.Vector3(wpW / 2, wpY + 0.2, -wpH / 2),
        new THREE.Vector3(wpW / 2, wpY + 0.2, wpH / 2),
        new THREE.Vector3(-wpW / 2, wpY + 0.2, wpH / 2),
      ]),
      new THREE.LineBasicMaterial({ color: 0x334155 })
    );
    wpGroup.add(border);
    // Work plane also sits at y=-60 (between the below-camera and the model);
    // render it behind everything so it never occludes the figures/overlay.
    fill.material.depthTest = false; fill.material.depthWrite = false;
    border.material.depthTest = false; border.material.depthWrite = false;
    // Соседние рабочие области: лист, рамка, подпись и контуры их фигур (только показ).
    if (sidePlanes && sidePlanes.length) {
      const label = (text, w) => {
        const cv = document.createElement("canvas");
        cv.width = 512; cv.height = 64;
        const g = cv.getContext("2d");
        g.font = "600 34px system-ui, sans-serif";
        g.fillStyle = "#475569";
        g.textBaseline = "middle";
        g.fillText(text.slice(0, 28), 4, 34);
        const tex = new THREE.CanvasTexture(cv);
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true }));
        sp.scale.set(w, w / 8, 1);
        sp.center.set(0, 0);
        sp.renderOrder = 5;
        return sp;
      };
      const addLabel = (text, cx, w, h) => {
        if (!text) return;
        const lw = Math.max(Math.min(w * 0.6, 260 * commonScale * 6), 40);
        const sp = label(text, lw);
        sp.position.set(cx - w / 2, wpY + 0.5, -h / 2 - lw / 8 * 0.2);
        wpGroup.add(sp);
      };
      addLabel(workPlaneName, 0, wpW, wpH);
      for (const sp of sidePlanes) {
        const w = Math.max(Number(sp.w) || 0, 1) * commonScale, h = Math.max(Number(sp.h) || 0, 1) * commonScale;
        const cx = (Number(sp.x) || 0) * commonScale;
        const f2 = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0xf1f5f9, side: THREE.DoubleSide, depthTest: false, depthWrite: false }));
        f2.rotation.x = -Math.PI / 2;
        f2.position.set(cx, wpY + 0.1, 0);
        wpGroup.add(f2);
        const b2 = new THREE.LineLoop(
          new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(cx - w / 2, wpY + 0.2, -h / 2), new THREE.Vector3(cx + w / 2, wpY + 0.2, -h / 2),
            new THREE.Vector3(cx + w / 2, wpY + 0.2, h / 2), new THREE.Vector3(cx - w / 2, wpY + 0.2, h / 2),
          ]),
          new THREE.LineBasicMaterial({ color: 0x94a3b8, depthTest: false, depthWrite: false })
        );
        wpGroup.add(b2);
        for (const reg of sp.fills || []) {
          try {
            const shape = new THREE.Shape(reg.outer.map((q) => new THREE.Vector2(q.x, q.y)));
            shape.holes = (reg.holes || []).map((h) => new THREE.Path(h.map((q) => new THREE.Vector2(q.x, q.y))));
            const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: new THREE.Color(reg.color || "#3b82f6"), side: THREE.DoubleSide, depthTest: false, depthWrite: false }));
            mesh.rotation.x = Math.PI / 2;
            mesh.scale.set(commonScale, commonScale, 1);
            mesh.position.set(cx, wpY + 0.3, 0);
            mesh.renderOrder = 1;
            wpGroup.add(mesh);
          } catch { /* контур без площади */ }
        }
        const lm = new THREE.LineBasicMaterial({ color: sp.plain ? 0x334155 : 0x2563eb, depthTest: false, depthWrite: false });
        const redLine = (sp.rings || []).some((r) => r.red) ? new THREE.LineBasicMaterial({ color: 0xdc2626, depthTest: false, depthWrite: false }) : null;
        for (const ring of sp.rings || []) {
          if (ring.length < 2) continue;
          const ln = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ring.map((q) => new THREE.Vector3(cx + q.x * commonScale, wpY + 0.4, q.y * commonScale))), ring.red ? redLine : lm);
          ln.renderOrder = 2;
          wpGroup.add(ln);
        }
        addLabel(sp.name, cx, w, h);
      }
    }
    wpGroup.renderOrder = -1;
    (stateRef.current.backScene || scene).add(wpGroup);
    stateRef.current.workPlaneGroup = wpGroup;

    // Угол рабочей плоскости, который на экране левый верхний: от него идут сетка
    // и линейки (ноль). Вид сверху не вращается, поэтому угол считается один раз.
    {
      const cam = stateRef.current.camera;
      const gy0 = wpY + 0.3;
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([kx, kz]) => {
        const v = new THREE.Vector3(kx * wpW / 2, gy0, kz * wpH / 2);
        if (cam) v.project(cam);
        return { kx, kz, score: cam ? v.x - v.y : kx + kz };
      });
      const best = corners.reduce((a, b) => (b.score < a.score ? b : a));
      stateRef.current.planeCorner = {
        x: best.kx * wpW / 2, z: best.kz * wpH / 2, y: gy0,
        dirX: -best.kx, dirZ: -best.kz, scale: commonScale,
        wMm: Math.max(Number(workPlane.width) || 0, 1), hMm: Math.max(Number(workPlane.height) || 0, 1),
      };
    }

    // Сетка в реальных единицах по рабочей плоскости: линии идут от левого верхнего
    // угла с шагом 1 мм или 1 см, каждая 10-я и 100-я линия темнее. Самые
    // крупные (100 клеток) видны всегда, мелкие — при достаточном увеличении.
    if (stateRef.current.unitGrid) {
      scene.remove(stateRef.current.unitGrid.group);
      stateRef.current.unitGrid.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      stateRef.current.unitGrid = null;
    }
    if (gridUnit === "mm" || gridUnit === "cm") {
      const stepMm = gridUnit === "cm" ? 10 : 1;
      const pc = stateRef.current.planeCorner;
      const gy = pc.y;
      const minorPos = [], majorPos = [], superPos = [];
      const pick = (k) => (k % 100 === 0 ? superPos : k % 10 === 0 ? majorPos : minorPos);
      for (let k = 0; k * stepMm <= pc.wMm + 1e-6; k++) {
        const x = pc.x + pc.dirX * k * stepMm * commonScale;
        pick(k).push(x, gy, -wpH / 2, x, gy, wpH / 2);
      }
      for (let k = 0; k * stepMm <= pc.hMm + 1e-6; k++) {
        const z = pc.z + pc.dirZ * k * stepMm * commonScale;
        pick(k).push(-wpW / 2, gy, z, wpW / 2, gy, z);
      }
      const makeLines = (pos, color) => {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
        // Непрозрачный материал: прозрачные рисуются после всего остального и
        // закрывали бы линии рисунка, которые совпадают с линиями сетки.
        const mat = new THREE.LineBasicMaterial({ color, depthTest: false, depthWrite: false });
        const lines = new THREE.LineSegments(geo, mat);
        lines.renderOrder = -0.5;
        return lines;
      };
      const group = new THREE.Group();
      const minor = makeLines(minorPos, 0xe4e9f0);
      const major = makeLines(majorPos, 0xc5cfdc);
      const superLines = makeLines(superPos, 0xa3b1c4);
      group.add(minor, major, superLines);
      group.renderOrder = -0.5;
      scene.add(group);
      stateRef.current.unitGrid = {
        group, minor, major, step: stepMm * commonScale, y: gy,
        a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(),
      };
    }

    // Центральные оси листа: пунктир через середину плоскости, чуть за её края.
    if (stateRef.current.axesGroup) {
      scene.remove(stateRef.current.axesGroup);
      stateRef.current.axesGroup.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
      stateRef.current.axesGroup = null;
    }
    if (showAxes) {
      const gy = (stateRef.current.planeCorner?.y ?? 0) + 0.001;
      const ext = 0.04 * Math.max(wpW, wpH);
      const dash = Math.max(wpW, wpH) / 120;
      const mat = new THREE.LineDashedMaterial({ color: 0xf97316, dashSize: dash, gapSize: dash * 0.6, depthTest: false, depthWrite: false });
      const axis = (a, b) => {
        const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), mat);
        l.computeLineDistances();
        l.renderOrder = -0.4;
        return l;
      };
      const g = new THREE.Group();
      g.add(axis(new THREE.Vector3(0, gy, -wpH / 2 - ext), new THREE.Vector3(0, gy, wpH / 2 + ext)));
      g.add(axis(new THREE.Vector3(-wpW / 2 - ext, gy, 0), new THREE.Vector3(wpW / 2 + ext, gy, 0)));
      g.renderOrder = -0.4;
      scene.add(g);
      stateRef.current.axesGroup = g;
    }

    // Незамкнутые линии рисунка листа (импорт: профили, надписи) — серым поверх
    // плоскости, в «2D модель» и 3D. Это не фигуры: в экспорт не идут.
    if (hasUnderlay && showUnderlay) {
      const gy = (stateRef.current.planeCorner?.y ?? 0) + 0.002;
      const mat = new THREE.LineBasicMaterial({ color: 0x64748b, depthTest: false, depthWrite: false });
      for (const o of underlayObjects) {
        if (o.hidden || (o.points || []).length < 2) continue;
        const pts = o.ellipse ? ellipsePolyline(o.points) : objectPolyline(o);
        if (pts.length < 2) continue;
        const geom = new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(p.x * commonScale, gy, p.y * commonScale)));
        const line = o.closed ? new THREE.LineLoop(geom, mat) : new THREE.Line(geom, mat);
        line.renderOrder = -0.3;
        overlayGroup.add(line);
      }
      addGapDots(overlayGroup, underlayObjects, (p) => new THREE.Vector3(p.x * commonScale, gy + 0.001, p.y * commonScale));
    }

    const overallBox = new THREE.Box3();
    overallBox.union(new THREE.Box3().setFromObject(wpGroup));
    let activeParent = null;

    for (let fi = 0; !hasObjects && fi < figures.length; fi++) {
      const f = figures[fi];
      const figColor = f.color ? parseInt(f.color.slice(1), 16) : null;
      // Выемки от отверстий на краю — фигура строится по вырезанному контуру.
      const child = buildConstructionGroup({ ...dataToBuildParams(notchedData(f.data)), bodyColor: figColor });
      if (FLIP_TYPES.has(notchedData(f.data).construction_type)) child.scale.set(1, 1, -1);

      const rawBox = new THREE.Box3().setFromObject(child);
      const sceneMax = Math.max(rawBox.max.x - rawBox.min.x, rawBox.max.z - rawBox.min.z, 0.001);
      const mmBox = getMmBounds(f.data);
      const mmMax = Math.max(mmBox.maxX - mmBox.minX, mmBox.maxY - mmBox.minY, 0.001);
      const autoScale = sceneMax / mmMax;
      const k = commonScale / autoScale;

      const parent = new THREE.Group();
      parent.add(child);
      parent.scale.set(k, k, k);
      parent.userData.figureIndex = fi;
      const t = f.transform || {};
      const a = (Number(t.angle) || 0) * Math.PI / 180;
      parent.rotation.y = -a;
      // Порядок наложения (на задний / передний план): чуть выше — позже в списке,
      // чтобы перекрывающиеся фигуры не мерцали и верхняя была видна (0,01 мм).
      parent.position.set((Number(t.offsetX) || 0) * commonScale, fi * 0.01 * commonScale, (Number(t.offsetY) || 0) * commonScale);
      parent.visible = !hideModel;
      if (!hideModel && fi !== activeIndex && !selectedFigureIds.includes(f.id)) {
        parent.traverse((o) => {
          if (o.material) {
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            mats.forEach((m) => {
              const em = m.emissive;
              if (em && (em.r + em.g + em.b) > 0) return;
              m.transparent = true; m.opacity = 0.3;
            });
          }
        });
      }
      scene.add(parent);
      stateRef.current.figGroups.push(parent);
      overallBox.union(new THREE.Box3().setFromObject(parent));
      if (fi === activeIndex) activeParent = parent;
    }

    if (hasObjects) {
      let oMinX = Infinity, oMaxX = -Infinity, oMinY = Infinity, oMaxY = -Infinity;
      for (const o of drawObjects) {
        if (o.hidden) continue;
        for (const p of objectPolyline(o)) {
          if (p.x < oMinX) oMinX = p.x;
          if (p.x > oMaxX) oMaxX = p.x;
          if (p.y < oMinY) oMinY = p.y;
          if (p.y > oMaxY) oMaxY = p.y;
        }
      }
      if (isFinite(oMinX)) {
        overallBox.union(new THREE.Box3(
          new THREE.Vector3(oMinX * commonScale, 0, oMinY * commonScale),
          new THREE.Vector3(oMaxX * commonScale, 0, oMaxY * commonScale)
        ));
      }
    }

    // No auto-layout — figures always stay at their manual transform positions
    const layoutOffsets = [];
    stateRef.current.layoutOffsets = layoutOffsets;

    // active figure mm<->scene mapping (consistent y->+z)
    const aData = figures[activeIndex]?.data || figures[0]?.data;
    const aT = figures[activeIndex]?.transform || {};
    const aAng = (Number(aT.angle) || 0) * Math.PI / 180;
    const aCos = Math.cos(aAng), aSin = Math.sin(aAng);
    const aLayoutOffset = (dxfScope === "all") ? (layoutOffsets[activeIndex] || { x: 0, y: 0 }) : { x: 0, y: 0 };
    const aOx = (Number(aT.offsetX) || 0) + aLayoutOffset.x, aOy = (Number(aT.offsetY) || 0) + aLayoutOffset.y;
    const makeMmToScene = (fig, extraOffset) => {
      const t = (fig && fig.transform) || {};
      const ang = (Number(t.angle) || 0) * Math.PI / 180;
      const cos = Math.cos(ang), sin = Math.sin(ang);
      const ox = (Number(t.offsetX) || 0) + (extraOffset?.x || 0);
      const oy = (Number(t.offsetY) || 0) + (extraOffset?.y || 0);
      return (x, y) => {
        const rx = x * cos - y * sin + ox;
        const ry = x * sin + y * cos + oy;
        return { x: rx * commonScale, z: ry * commonScale };
      };
    };
    // Сквозные отверстия в 3D: цилиндр-маска пишет трафарет (рисуется первым,
    // без цвета), металл фигуры там не рисуется — видно лист под деталью;
    // внутренняя стенка отверстия — открытый цилиндр изнанкой.
    const holes3dOn = holes3d && !hideModel && !drawMode && !hasObjects;
    if (holes3dOn) {
      for (const parent of stateRef.current.figGroups) {
        const fi = parent.userData.figureIndex;
        const fig = figures[fi];
        if (!fig) continue;
        const es = fig.exportState || {};
        if (es.split && es.cutLines && es.cutLines.length) continue;
        const holes = fi === activeIndex && vizHoles ? vizHoles : generateHoles(fig.data, holeParams(es));
        if (!holes || !holes.length) continue;
        parent.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(parent);
        if (!isFinite(box.min.y)) continue;
        const y0 = box.min.y, y1 = box.max.y, hgt = Math.max(0.01, y1 - y0);
        parent.traverse((o) => {
          if (!o.material) return;
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
            m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = THREE.NotEqualStencilFunc;
            m.stencilFail = THREE.KeepStencilOp; m.stencilZFail = THREE.KeepStencilOp; m.stencilZPass = THREE.KeepStencilOp;
          });
        });
        const base = new THREE.Color(fig.color || "#3b82f6").multiplyScalar(0.55);
        const maskMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false, depthWrite: false, depthTest: false, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp });
        const wallMat = new THREE.MeshBasicMaterial({ color: base, side: THREE.BackSide });
        const edgeMat = new THREE.LineBasicMaterial({ color: new THREE.Color(fig.color || "#3b82f6").multiplyScalar(0.35) });
        // Лате-стенка фаски: обход профиля снизу вверх даёт нормали наружу — видна изнанка.
        const wallMatCh = new THREE.MeshBasicMaterial({ color: base, side: THREE.FrontSide });
        const toScene = makeMmToScene(fig, layoutOffsets[fi]);
        const chSpecs = chamferSpecs(es);
        for (const h of holes) {
          const c = toScene(h.cx, h.cy), rs = h.r * commonScale;
          if (!(rs > 0)) continue;
          // Фаска сверху: конус от радиуса фаски на поверхности до отверстия на глубине.
          const ch = holeChamfer(h, chSpecs);
          const top = hgt / 2, bot = -hgt / 2;
          let maskGeo, wallGeo;
          if (ch) {
            const Rs = ch.R * commonScale, ds = ch.d * commonScale;
            const prof = ds >= hgt
              ? [[Rs - (Rs - rs) * (hgt / ds), bot], [Rs, top]]
              : [[rs, bot], [rs, top - ds], [Rs, top]];
            maskGeo = new THREE.LatheGeometry([[0, bot], ...prof, [0, top]].map(([x, y]) => new THREE.Vector2(x, y)), 48);
            wallGeo = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 48);
          } else if (holeShapeOf(h.shape) !== "circle") {
            // Квадрат/шестигранник: призма по контуру отверстия (оси фигуры).
            const outl = holeOutline(h).map((q) => toScene(q.x, q.y)).map((q) => ({ x: q.x - c.x, z: q.z - c.z }));
            const prism = (closedEnds) => {
              const pos = [], idx = [], n = outl.length;
              for (const q of outl) pos.push(q.x, bot, q.z, q.x, top, q.z);
              for (let k = 0; k < n; k++) {
                const a = 2 * k, b = 2 * ((k + 1) % n);
                idx.push(a, b, a + 1, b, b + 1, a + 1);
              }
              if (closedEnds) for (let k = 1; k < n - 1; k++) { idx.push(0, 2 * k, 2 * (k + 1)); idx.push(1, 2 * (k + 1) + 1, 2 * k + 1); }
              const g = new THREE.BufferGeometry();
              g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
              g.setIndex(idx);
              g.computeVertexNormals();
              return g;
            };
            maskGeo = prism(true);
            wallGeo = prism(false);
          } else {
            maskGeo = new THREE.CylinderGeometry(rs, rs, hgt, 48);
            wallGeo = new THREE.CylinderGeometry(rs, rs, hgt, 48, 1, true);
          }
          const mask = new THREE.Mesh(maskGeo, maskMat);
          mask.position.copy(parent.worldToLocal(new THREE.Vector3(c.x, (y0 + y1) / 2, c.z)));
          // Группа фигуры масштабирована — маска в мировых размерах.
          mask.scale.set(1 / parent.scale.x, 1 / parent.scale.y, 1 / parent.scale.z);
          // и без поворота группы: призма квадрата/шестигранника уже в осях листа
          mask.rotation.y = -parent.rotation.y;
          // внутри группы фигуры: порядок отрисовки сравнивается внутри группы,
          // маска должна попасть в трафарет раньше металла
          mask.renderOrder = -10;
          mask.raycast = () => {};
          mask.userData.holeMask = true;
          parent.add(mask);
          const wall = new THREE.Mesh(wallGeo, ch ? wallMatCh : wallMat);
          wall.position.set(c.x, (y0 + y1) / 2, c.z);
          overlayGroup.add(wall);
          // Кромка отверстия (и фаски) на поверхности — линия не тоньше пикселя:
          // мелкие отверстия видны и на общем виде листа.
          const edgeR = ch ? ch.R : h.r;
          const ePts = holeOutline(h, 48, edgeR).map((q0) => { const q = toScene(q0.x, q0.y); return new THREE.Vector3(q.x, y1 + 0.001, q.z); });
          overlayGroup.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ePts), edgeMat));
        }
      }
    }

    // В режиме рисования объекты — уже в общих миллиметрах плана: без переносов
    // фигур. И пока рисунок пуст — иначе первый объект рисовался бы относительно
    // сдвинутой фигуры модели и после создания перескакивал на её сдвиг.
    const planCoords = hasObjects || drawMode;
    const mmToScene = planCoords
      ? (x, y) => ({ x: x * commonScale, z: y * commonScale })
      : (x, y) => {
          const rx = x * aCos - y * aSin + aOx;
          const ry = x * aSin + y * aCos + aOy;
          return { x: rx * commonScale, z: ry * commonScale };
        };
    const sceneToMm = planCoords
      ? (X, Z) => ({ x: X / commonScale, y: Z / commonScale })
      : (X, Z) => {
          const sxx = X / commonScale - aOx;
          const syy = Z / commonScale - aOy;
          return { x: sxx * aCos + syy * aSin, y: -sxx * aSin + syy * aCos };
        };
    stateRef.current.mmToScene = mmToScene;
    stateRef.current.sceneToMm = sceneToMm;
    // Точка листа → координаты активной фигуры (отверстия при правке контуров).
    stateRef.current.planToActive = (x, y) => {
      const sxx = x - aOx, syy = y - aOy;
      return { x: sxx * aCos + syy * aSin, y: -sxx * aSin + syy * aCos };
    };
    stateRef.current.figureHoles = figureHoles;

    const aBox = activeParent ? new THREE.Box3().setFromObject(activeParent) : new THREE.Box3();
    const topY = hasObjects ? 0.8 : ((activeParent && isFinite(aBox.max.y)) ? aBox.max.y + 0.8 : 0.5);
    stateRef.current.topY = topY;

    const aMmBox = getMmBounds(aData);
    const mmW = Math.max(aMmBox.maxX - aMmBox.minX, 1);
    const mmH = Math.max(aMmBox.maxY - aMmBox.minY, 1);

    const viewAngle = hideModel ? "top" : (aData?.view_angle || "iso");
    const showHoles = viewAngle === "iso" || viewAngle === "iso2d" || viewAngle === "top";
    const showSplit = viewAngle === "top";
    stateRef.current.cutHandle = false;
    const hasHoles = vizHoles && vizHoles.length > 0;
    const hasCuts = vizCutLines && vizCutLines.length > 0;
    const hasPieces = vizPieces && vizPieces.length > 0;
    // Отверстие — красный контур точно в размер (не пятно): окружность радиуса r
    // в координатах фигуры, через toScene (поворот и сдвиг фигуры).
    const holeRing = (h, toScene, y, color = 0xdc2626, faint = false) => {
      const pts = holeOutline(h, 48).map((q) => { const pos = toScene(q.x, q.y); return new THREE.Vector3(pos.x, y, pos.z); });
      return new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial(faint ? { color, transparent: true, opacity: 0.45 } : { color }));
    };

    if (activeParent && !hideModel && ((showHoles && hasHoles) || (showSplit && (hasCuts || hasPieces)))) {
      if (showSplit && hasPieces) {
        for (let i = 0; i < vizPieces.length; i++) {
          const p = vizPieces[i];
          const pts = p.points || p.outer;
          if (!pts || pts.length < 3) continue;
          if (hiddenPieces.includes(i)) continue;
          const isSel = !vizSelectedPieces || vizSelectedPieces.length === 0 || vizSelectedPieces.includes(i);
          const customColor = (pieceTransforms || [])[i]?.color;
          const pieceColor = customColor ? parseInt(customColor.slice(1), 16) : 0x2563eb;

          if (isSel) {
            const shape = new THREE.Shape();
            for (let j = 0; j < pts.length; j++) {
              const pos = mmToScene(pts[j].x, pts[j].y);
              if (j === 0) shape.moveTo(pos.x, -pos.z);
              else shape.lineTo(pos.x, -pos.z);
            }
            shape.closePath();
            if (p.innerHoles) {
              for (const hole of p.innerHoles) {
                if (!hole || hole.length < 3) continue;
                const path = new THREE.Path();
                for (let j = 0; j < hole.length; j++) {
                  const pos = mmToScene(hole[j].x, hole[j].y);
                  if (j === 0) path.moveTo(pos.x, -pos.z);
                  else path.lineTo(pos.x, -pos.z);
                }
                path.closePath();
                shape.holes.push(path);
              }
            }
            const geom = new THREE.ShapeGeometry(shape);
            const mat = new THREE.MeshBasicMaterial({ color: pieceColor, transparent: true, opacity: 0.15, side: THREE.DoubleSide });
            const mesh = new THREE.Mesh(geom, mat);
            mesh.rotation.x = -Math.PI / 2;
            mesh.position.y = topY;
            overlayGroup.add(mesh);
            // selection outline for selected pieces
            const selLinePts = [];
            for (let j = 0; j < pts.length; j++) {
              const pos = mmToScene(pts[j].x, pts[j].y);
              selLinePts.push(new THREE.Vector3(pos.x, topY + 0.6, pos.z));
            }
            const selLineGeom = new THREE.BufferGeometry().setFromPoints(selLinePts);
            const selLine = new THREE.LineLoop(selLineGeom, new THREE.LineBasicMaterial({ color: 0x16a34a, linewidth: 3 }));
            overlayGroup.add(selLine);
          } else {
            const linePts = [];
            for (let j = 0; j < pts.length; j++) {
              const pos = mmToScene(pts[j].x, pts[j].y);
              linePts.push(new THREE.Vector3(pos.x, topY, pos.z));
            }
            const lineGeom = new THREE.BufferGeometry().setFromPoints(linePts);
            const line = new THREE.LineLoop(lineGeom, new THREE.LineBasicMaterial({ color: 0x94a3b8 }));
            overlayGroup.add(line);
          }

          let pcx = 0, pcy = 0;
          for (const pt of pts) { pcx += pt.x; pcy += pt.y; }
          pcx /= pts.length; pcy /= pts.length;
          const labelPos = mmToScene(pcx, pcy);
          const sprite = makeNumberSprite(i + 1, isSel ? pieceColor : 0x94a3b8);
          sprite.position.set(labelPos.x, topY + 1, labelPos.z);
          overlayGroup.add(sprite);

          if (p.holes && p.holes.length) {
            for (const h of p.holes) overlayGroup.add(holeRing(h, mmToScene, topY + 0.5));
          }
        }
      }

      if (showSplit && hasCuts) {
        const lineMat = new THREE.LineBasicMaterial({ color: 0x2563eb });
        const endMat = new THREE.MeshBasicMaterial({ color: 0x2563eb });
        const endGeom = new THREE.SphereGeometry(2.5, 12, 12);
        for (const cl of vizCutLines) {
          if (!cl.p1 || !cl.p2) continue;
          const p1 = mmToScene(cl.p1.x, cl.p1.y);
          const p2 = mmToScene(cl.p2.x, cl.p2.y);
          const geom = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(p1.x, topY + 0.5, p1.z),
            new THREE.Vector3(p2.x, topY + 0.5, p2.z),
          ]);
          overlayGroup.add(new THREE.Line(geom, lineMat));
          const s1 = screenSized(new THREE.Mesh(endGeom, endMat), 3.5, 2.5); s1.position.set(p1.x, topY + 0.5, p1.z); overlayGroup.add(s1);
          const s2 = screenSized(new THREE.Mesh(endGeom, endMat), 3.5, 2.5); s2.position.set(p2.x, topY + 0.5, p2.z); overlayGroup.add(s2);
        }
        stateRef.current.handlePos = null;
        stateRef.current.cutHandle = false;
        if (selectedLineIndex != null && vizCutLines[selectedLineIndex]) {
          stateRef.current.cutHandle = true;
          const cl = vizCutLines[selectedLineIndex];
          const midXmm = (cl.p1.x + cl.p2.x) / 2;
          const midYmm = (cl.p1.y + cl.p2.y) / 2;
          const ddx = cl.p2.x - cl.p1.x, ddy = cl.p2.y - cl.p1.y;
          const dlen = Math.hypot(ddx, ddy) || 1;
          const perpX = -ddy / dlen, perpY = ddx / dlen;
          const handleOffset = Math.max(mmW, mmH) * 0.08;
          const handleX = midXmm + perpX * handleOffset;
          const handleY = midYmm + perpY * handleOffset;
          const midScene = mmToScene(midXmm, midYmm);
          const handleScene = mmToScene(handleX, handleY);
          const handleLineGeom = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(midScene.x, topY + 0.5, midScene.z),
            new THREE.Vector3(handleScene.x, topY + 0.5, handleScene.z),
          ]);
          overlayGroup.add(new THREE.Line(handleLineGeom, new THREE.LineBasicMaterial({ color: 0xf59e0b })));
          const handleMesh = screenSized(new THREE.Mesh(new THREE.SphereGeometry(3.5, 12, 12), new THREE.MeshBasicMaterial({ color: 0xf59e0b })), 5, 3.5);
          handleMesh.position.set(handleScene.x, topY + 0.5, handleScene.z);
          overlayGroup.add(handleMesh);
          stateRef.current.handlePos = new THREE.Vector3(handleScene.x, topY + 0.5, handleScene.z);
        }
      }
    }

    if (interactionMode !== "select" && selectedPieceIndex != null && vizPieces[selectedPieceIndex]) {
      const piece = vizPieces[selectedPieceIndex];
      const pts = piece.points || piece.outer;
      if (pts && pts.length >= 3) {
        let pcx = 0, pcy = 0;
        for (const pt of pts) { pcx += pt.x; pcy += pt.y; }
        pcx /= pts.length; pcy /= pts.length;
        const t = (pieceTransforms || [])[selectedPieceIndex] || { angle: 0 };
        const ang = ((t.angle || 0) * Math.PI) / 180;
        const handleOffset = Math.max(mmW, mmH) * 0.08;
        const handleX = pcx + Math.cos(ang) * handleOffset;
        const handleY = pcy + Math.sin(ang) * handleOffset;
        const midScene = mmToScene(pcx, pcy);
        const handleScene = mmToScene(handleX, handleY);
        const handleLineGeom = new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(midScene.x, topY + 0.5, midScene.z),
          new THREE.Vector3(handleScene.x, topY + 0.5, handleScene.z),
        ]);
        overlayGroup.add(new THREE.Line(handleLineGeom, new THREE.LineBasicMaterial({ color: 0xf59e0b })));
        const handleMesh = screenSized(new THREE.Mesh(new THREE.SphereGeometry(3.5, 12, 12), new THREE.MeshBasicMaterial({ color: 0xf59e0b })), 5, 3.5);
        handleMesh.position.set(handleScene.x, topY + 0.5, handleScene.z);
        overlayGroup.add(handleMesh);
        stateRef.current.handlePos = new THREE.Vector3(handleScene.x, topY + 0.5, handleScene.z);
      }
    }

    // Линии рядов отверстий — пунктир (галочка «Линия ряда»).
    const drawRowGuides = (guides, fig, toScene, color) => {
      if (!guides.length) return;
      const cs = stateRef.current.commonScale || 1;
      const fb = getMmBounds(fig.data);
      const dash = Math.min(40, Math.max(1.5, Math.max(fb.maxX - fb.minX, fb.maxY - fb.minY) / 120)) * cs;
      for (const g of guides) {
        const pts = g.pts.map((q) => { const pos = toScene(q.x, q.y); return new THREE.Vector3(pos.x, topY + 0.55, pos.z); });
        const line = new (g.closed ? THREE.LineLoop : THREE.Line)(new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineDashedMaterial({ color, dashSize: dash, gapSize: dash * 0.7, transparent: true, opacity: 0.7 }));
        line.computeLineDistances();
        overlayGroup.add(line);
      }
    };
    // Подсветка ряда у линий реза (выбранная вкладка, если рядов больше одного).
    const cutRowColor = (h, es, isActive, base) => (h.cut == null || cutRowHighlight == null || !isActive || !(es.optRows || []).length
      ? base : h.cut === cutRowHighlight ? 0x2563eb : 0xfca5a5);

    // Отверстия вдоль контура — часть фигуры: у всех фигур и во всех видах
    // (3D модель, DXF, «2D модель» с правкой контуров), кроме «Рисования».
    // У разделённой фигуры отверстия рисуют её части.
    // В «2D модель» при правке контуров (слой linkObjects, figureHoles) фигуры
    // не строятся, но их отверстия всё равно видны.
    if ((figureHoles || (activeParent && !drawMode)) && (hideModel || showHoles) && !holes3dOn) {
      for (let fi = 0; fi < figures.length; fi++) {
        const fig = figures[fi];
        const isActive = fi === activeIndex;
        if (hideModel && dxfScope === "active" && !isActive) continue;
        const es = fig.exportState || {};
        // В «2D модель» размеченную фигуру рисуют её детали (с отверстиями у
        // линий реза) — отверстия целой фигуры поверх не повторяем.
        const split = isActive && dxfScope !== "all" ? hasPieces : !!(es.split && es.cutLines && es.cutLines.length);
        if (split && (hideModel || showSplit)) continue;
        const holes = isActive ? vizHoles : generateHoles(fig.data, holeParams(es));
        if (!holes || !holes.length) continue;
        const ht = figureTool(fig.data, "holes");
        const color = ht ? parseInt(cutTool(ht).hex.slice(1), 16) : 0xdc2626;
        const toScene = makeMmToScene(fig, layoutOffsets[fi]);
        const chSpecs = chamferSpecs(es);
        drawRowGuides(isActive && vizGuides ? vizGuides : figureGuides(fig.data, es), fig, toScene, color);
        // Подсветка ряда выбранной вкладки (если у фигуры больше одного ряда).
        const rowHi = isActive && holeRowHighlight != null && (es.holeRows || []).length > 0 ? holeRowHighlight : null;
        holes.forEach((h, hi) => {
          const sel = isActive && hi === selectedHole;
          const inRow = rowHi != null && (h.row || 0) === rowHi;
          const ringColor = sel ? 0x2563eb : h.cut != null ? cutRowColor(h, es, isActive, color) : rowHi == null ? color : inRow ? 0x2563eb : 0xfca5a5;
          overlayGroup.add(holeRing(h, toScene, topY + 0.6, ringColor));
          if (sel) {
            // Выделенное — синий контур (без второго кольца), у квадрата/шестигранника — ручка поворота.
            if (h.shape) {
              const hp = holeHandlePos(h);
              const a = toScene(h.cx, h.cy), b = toScene(hp.x, hp.y);
              overlayGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x, topY + 0.6, a.z), new THREE.Vector3(b.x, topY + 0.6, b.z)]), new THREE.LineBasicMaterial({ color: 0x2563eb })));
              const dot = screenSized(new THREE.Mesh(new THREE.SphereGeometry(1, 12, 12), new THREE.MeshBasicMaterial({ color: 0x2563eb, depthTest: false })), 5, 1);
              dot.position.set(b.x, topY + 0.7, b.z);
              overlayGroup.add(dot);
            }
          }
          // Фаска — бледное кольцо радиуса фаски.
          const ch = holeChamfer(h, chSpecs);
          if (ch) overlayGroup.add(holeRing({ ...h, r: ch.R }, toScene, topY + 0.5, color, true));
        });
      }
    }

    // Центр изделия (галочка «Центр изделия» в окне отверстий): крестик и кружок
    // в центре габарита фигуры.
    if (activeParent && !drawMode) {
      for (let fi = 0; fi < figures.length; fi++) {
        const fig = figures[fi];
        if (!fig.exportState?.showCenter) continue;
        const b = getMmBounds(fig.data);
        if (!b || !Number.isFinite(b.minX)) continue;
        const toScene = makeMmToScene(fig, layoutOffsets[fi]);
        const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
        const arm = Math.max(5, Math.min(60, Math.max(b.maxX - b.minX, b.maxY - b.minY) * 0.06));
        const mat = new THREE.LineBasicMaterial({ color: 0x16a34a, depthTest: false });
        const seg = (x1, y1, x2, y2) => {
          const a = toScene(x1, y1), c = toScene(x2, y2);
          const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x, topY + 0.8, a.z), new THREE.Vector3(c.x, topY + 0.8, c.z)]), mat);
          ln.renderOrder = 30;
          overlayGroup.add(ln);
        };
        seg(cx - arm, cy, cx + arm, cy);
        seg(cx, cy - arm, cx, cy + arm);
        const ring = holeRing({ cx, cy, r: arm * 0.35 }, toScene, topY + 0.8, 0x16a34a);
        ring.renderOrder = 30;
        overlayGroup.add(ring);
      }
    }

    // Перемычки между деталями (из «Заполнить»): полоски через зазор цветом
    // контура фигуры (инструмент станка, цвет фигуры или обычный контур).
    if (activeParent && !drawMode && figures.some((f) => f.exportState?.bridges)) {
      const net = computeBridges(figures);
      if (net.list.length) {
        const mats = new Map();
        const matsFor = (fig) => {
          const tool = figureTool(fig.data, "outer");
          const hex = tool ? parseInt(cutTool(tool).hex.slice(1), 16) : fig.color ? parseInt(fig.color.slice(1), 16) : (hideModel ? 0x334155 : 0x3b82f6);
          if (!mats.has(hex)) mats.set(hex, { fill: new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide, depthTest: false }), line: new THREE.LineBasicMaterial({ color: hex, depthTest: false }) });
          return mats.get(hex);
        };
        for (const br of net.list) {
          const fig = figures[br.ia];
          const m = matsFor(fig);
          if (hideModel && dxfScope === "active" && br.ia !== activeIndex && br.ib !== activeIndex) continue;
          const toScene = makeMmToScene(fig, layoutOffsets[br.ia]);
          const pts = br.quad.map((p) => { const l = toLocal(p, fig.transform); const q = toScene(l.x, l.y); return new THREE.Vector3(q.x, topY + 0.6, q.z); });
          const geom = new THREE.BufferGeometry().setFromPoints([pts[0], pts[1], pts[2], pts[0], pts[2], pts[3]]);
          const mesh = new THREE.Mesh(geom, m.fill);
          mesh.renderOrder = 20;
          overlayGroup.add(mesh);
          overlayGroup.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), m.line));
        }
      }
    }

    if (hideModel && activeParent && !hasObjects && !drawMode) {
      const innerMat = new THREE.LineBasicMaterial({ color: 0x94a3b8 });
      const drawContoursFor = (fig, figMmToScene, outerColor, innerColor) => {
        const contours = getContours(fig.data);
        // Контур с инструментом станка — цветом инструмента.
        const toolHex = (role) => { const t = figureTool(fig.data, role); return t ? parseInt(cutTool(t).hex.slice(1), 16) : null; };
        // Зеркальная фигура (красный контур) цветом инструмента не перекрашивается.
        const isMir = outerColor === 0xdc2626;
        const outerMat = new THREE.LineBasicMaterial({ color: (isMir ? null : toolHex("outer")) ?? outerColor });
        const figInnerMat = new THREE.LineBasicMaterial({ color: (isMir ? null : toolHex("inner")) ?? (innerColor != null ? innerColor : 0x94a3b8) });
        // Рёбра со своими инструментами (раскраска) — каждое ребро своим цветом.
        if (hasEdgeTools(fig.data)) {
          const edgeMats = new Map();
          const matFor = (tool, fallback) => {
            if (!tool) return fallback;
            if (!edgeMats.has(tool)) edgeMats.set(tool, new THREE.LineBasicMaterial({ color: parseInt(cutTool(tool).hex.slice(1), 16) }));
            return edgeMats.get(tool);
          };
          for (const c of getContours(fig.data, true)) {
            const base = c.role === "inner" ? figInnerMat : outerMat;
            const pts = c.kind === "circle" ? null : c.points;
            if (!pts || pts.length < 2) continue;
            const n = pts.length;
            for (let i = 0; i < n; i++) {
              const path = edgePathPoints(pts[i], pts[(i + 1) % n]).map((p) => {
                const pos = figMmToScene(p.x, p.y);
                return new THREE.Vector3(pos.x, topY, pos.z);
              });
              overlayGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(path), matFor(pts[i].tool, base)));
            }
          }
          return;
        }
        for (const c of contours) {
          const mat = c.role === "inner" ? figInnerMat : outerMat;
          if (c.kind === "circle") {
            // Отрезков столько, чтобы прогиб ≤ 0,05 мм — при увеличении круг остаётся гладким.
            const segs = arcSteps(c.r, Math.PI * 2);
            const pts = [];
            for (let i = 0; i <= segs; i++) {
              const ang = (i / segs) * Math.PI * 2;
              const pos = figMmToScene(c.cx + Math.cos(ang) * c.r, c.cy + Math.sin(ang) * c.r);
              pts.push(new THREE.Vector3(pos.x, topY, pos.z));
            }
            overlayGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
          } else if (c.points && c.points.length >= 2) {
            // Скругления углов — как в DXF-файле.
            // Эллипс — гуще, чем в расчётах (96 точек), чтобы не был ломаным при увеличении.
            const src = c.ellipse && c.points.length === 96 ? ellipsePolygon(c.ellipse.rx, c.ellipse.ry, arcSteps(Math.max(c.ellipse.rx, c.ellipse.ry), Math.PI * 2))
              : (c.rounded && c.radius > 0) ? roundedContourPoints(c.points, c.radius) : c.points;
            const pts = src.map((p) => {
              const pos = figMmToScene(p.x, p.y);
              return new THREE.Vector3(pos.x, topY, pos.z);
            });
            if (c.closed === false) {
              overlayGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
            } else {
              overlayGroup.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), mat));
            }
          }
        }
      };
      stateRef.current.figRotateHandle = null;
      if (dxfScope === "all") {
        const drawPiecesFor = (fig, figMmToScene, figColor) => {
          const es = fig.exportState || {};
          if (!es.split || !es.cutLines || !es.cutLines.length) return false;
          const rawPieces = computeFigurePieces(fig.data, es);
          if (!rawPieces || !rawPieces.length) return false;
          const figHidden = new Set(es.hiddenPieces || []);
          const transforms = es.pieceTransforms || [];
          const pieces = rawPieces.map((p, i) => transforms[i] ? transformPiece(p, transforms[i]) : p);
          // add copies
          for (let i = rawPieces.length; i < transforms.length; i++) {
            const ct = transforms[i];
            if (ct && ct.copyOf != null && ct.copyOf < rawPieces.length) {
              pieces.push(transformPiece(rawPieces[ct.copyOf], ct));
            }
          }
          const lineMat = new THREE.LineBasicMaterial({ color: figColor });
          for (let i = 0; i < pieces.length; i++) {
            const p = pieces[i];
            const pts = p.points || p.outer;
            if (!pts || pts.length < 3) continue;
            if (i < rawPieces.length && figHidden.has(i)) continue;
            // Пока фигура размечена (детали ещё не созданы) — только контуры
            // деталей с шипами и отверстиями, без заливки и отступов.
            const linePts = [];
            for (let j = 0; j < pts.length; j++) {
              const pos = figMmToScene(pts[j].x, pts[j].y);
              linePts.push(new THREE.Vector3(pos.x, topY, pos.z));
            }
            overlayGroup.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(linePts), lineMat));
            for (const hole of p.innerHoles || []) {
              if (!hole || hole.length < 3) continue;
              const hp = hole.map((q) => { const pos = figMmToScene(q.x, q.y); return new THREE.Vector3(pos.x, topY, pos.z); });
              overlayGroup.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(hp), lineMat));
            }
            // holes (drilling)
            if (p.holes && p.holes.length) {
              for (const h of p.holes) overlayGroup.add(holeRing(h, figMmToScene, topY + 0.5, cutRowColor(h, es, fig === figures[activeIndex], undefined)));
            }
          }
          drawRowGuides(cutGuides(fig.data, es), fig, figMmToScene, 0xdc2626);
          return true;
        };
        for (let fi = 0; fi < figures.length; fi++) {
          const fig = figures[fi];
          const fc = fig.color ? parseInt(fig.color.slice(1), 16) : null;
          const isActive = fi === activeIndex || selectedFigureIds.includes(fig.id);
          // В режиме рисования контуры всех фигур рисуем одинаково ярко: смена
          // активной фигуры (например, после смещения) не гасит оригинал.
          const sameTone = drawMode && fc == null;
          // Зеркальная фигура — красный контур (видно, что деталь перевёрнута).
          const mirrored = !!fig.mirrored;
          const outer = mirrored ? 0xdc2626 : fc != null ? fc : (sameTone || isActive ? 0x2563eb : 0x334155);
          const inner = mirrored ? 0xdc2626 : fc != null ? fc : (sameTone || isActive ? 0x2563eb : 0x94a3b8);
          const figMmToScene = makeMmToScene(fig, layoutOffsets[fi]);
          const outerTool = figureTool(fig.data, "outer");
          const hasSplitPieces = drawPiecesFor(fig, figMmToScene, outerTool ? parseInt(cutTool(outerTool).hex.slice(1), 16) : outer);
          if (!hasSplitPieces) {
            drawContoursFor(fig, figMmToScene, outer, inner);
          }
        }
        // «2D модель», инструмент «Выделить»: маркер поворота над выделенными
        // фигурами (как у объектов рисунка) — тянуть по кругу, Shift — шаг 15°.
        const toolNow = drawTool || "none";
        const rotIdx = figures.map((f, i) => ((selectedFigureIds.length ? selectedFigureIds.includes(f.id) : i === activeIndex) ? i : -1)).filter((i) => i >= 0);
        if (hideModel && !drawMode && !dxfShapeTool && (toolNow === "none" || toolNow === "select") && rotIdx.length) {
          let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
          for (const fi of rotIdx) {
            const m = makeMmToScene(figures[fi], layoutOffsets[fi]);
            for (const c of getContours(figures[fi].data)) {
              const pts = c.kind === "circle"
                ? [{ x: c.cx - c.r, y: c.cy }, { x: c.cx + c.r, y: c.cy }, { x: c.cx, y: c.cy - c.r }, { x: c.cx, y: c.cy + c.r }]
                : (c.points || []);
              for (const p of pts) {
                const q = m(p.x, p.y);
                const x = q.x / commonScale, y = q.z / commonScale;
                if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
              }
            }
          }
          if (Number.isFinite(bx0)) {
            const viewH = (stateRef.current.renderer?.domElement?.clientHeight) || 600;
            const pxMm = ((stateRef.current.orthoHalfH || 200) * 2) / viewH / (commonScale || 1);
            const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2;
            // Y плана на экране смотрит вверх: маркер над фигурой.
            const hy = by1 + 26 * pxMm;
            const v3 = (x, y, dy) => new THREE.Vector3(x * commonScale, topY + dy, y * commonScale);
            overlayGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([v3(cx, by1, 0.7), v3(cx, hy, 0.7)]), new THREE.LineBasicMaterial({ color: 0x16a34a })));
            const ball = screenSized(new THREE.Mesh(new THREE.SphereGeometry(3.5, 14, 14), new THREE.MeshBasicMaterial({ color: 0x16a34a })), 5, 3.5);
            ball.position.copy(v3(cx, hy, 0.8));
            overlayGroup.add(ball);
            stateRef.current.figRotateHandle = {
              x: cx, y: hy, cx, cy,
              figs: rotIdx.map((i) => ({ i, ox: Number(figures[i].transform?.offsetX) || 0, oy: Number(figures[i].transform?.offsetY) || 0, ang: Number(figures[i].transform?.angle) || 0 })),
            };
          }
        }
      } else if (dxfScope === "active" && !hasPieces) {
        const fig = figures[activeIndex] || figures[0];
        const color = fig.data.construction_type === 'custom' && fig.color ? parseInt(fig.color.slice(1), 16) : null;
        drawContoursFor(fig, mmToScene, color ?? 0x334155, color ?? 0x94a3b8);
      }
    }

    if (drawMode && hasObjects) {
      const toVec = (p, dy) => {
        const s = mmToScene(p.x, p.y);
        return new THREE.Vector3(s.x, topY + (dy || 0), s.z);
      };
      // Точки разрыва незамкнутых контуров — красным.
      if (drawTool !== "paint") addGapDots(overlayGroup, drawObjects.filter((o) => !o.hidden), (p) => toVec(p, 0.4));
      // Допуск попадания — от габарита самих объектов.
      let oMinX = Infinity, oMaxX = -Infinity, oMinY = Infinity, oMaxY = -Infinity;
      for (const o of drawObjects) {
        for (const p of objectPolyline(o)) {
          if (p.x < oMinX) oMinX = p.x;
          if (p.x > oMaxX) oMaxX = p.x;
          if (p.y < oMinY) oMinY = p.y;
          if (p.y > oMaxY) oMaxY = p.y;
        }
      }
      stateRef.current.drawTolMm = Math.max(Math.max(oMaxX - oMinX, oMaxY - oMinY, 1) * 0.01, 1.5);

      // Все объекты одинаково яркие; выделенные (одним или несколькими кликами)
      // подсвечены оранжевым целиком.
      // В «Раскраске» узлы и рёбра выделенного не рисуются — видны цвета инструментов.
      const selObj = drawTool === "paint" ? null : drawObjects.find((o) => o.id === drawSelectedId) || null;
      const selIds = (Array.isArray(drawSelectedIds) && drawSelectedIds.length)
        ? drawSelectedIds
        : (drawSelectedId ? [drawSelectedId] : []);
      // Линии выбранного объекта запоминаем: при переносе мышью они едут вместе
      // с объектом, а не остаются на прежнем месте.
      const bodyLines = [];
      let ellipseBody = null;
      for (const o of drawObjects) {
        if (o.hidden || (o.points || []).length < 2) continue;
        // В «Раскраске» видны цвета инструментов, а не оранжевое выделение.
        const isSel = selIds.includes(o.id) && drawTool !== "paint";
        const color = isSel ? 0xea580c : (o.color ? parseInt(o.color.slice(1), 16) : 0x334155);
        const ellTool = !isSel && o.ellipse && o.points?.[0]?.tool ? cutTool(o.points[0].tool) : null;
        const mat = new THREE.LineBasicMaterial({ color: ellTool ? parseInt(ellTool.hex.slice(1), 16) : color });
        // Эллипс рисуется одной гладкой кривой — как в Corel.
        if (o.ellipse) {
          const dense = ellipsePolyline(o.points);
          if (dense.length > 2) {
            const geom = new THREE.BufferGeometry().setFromPoints(dense.map((p) => toVec(p, 0)));
            const line = o.closed ? new THREE.LineLoop(geom, mat) : new THREE.Line(geom, mat);
            overlayGroup.add(line);
            if (isSel) ellipseBody = line;
            continue;
          }
        }
        const pts = o.points;
        const count = o.closed ? pts.length : pts.length - 1;
        for (let i = 0; i < count; i++) {
          const path = edgePathPoints(pts[i], pts[(i + 1) % pts.length]);
          // Ребро, покрашенное инструментом станка, — своим цветом (кроме выделенного).
          const tc = !isSel && pts[i].tool ? cutTool(pts[i].tool) : null;
          const edgeMatl = tc ? new THREE.LineBasicMaterial({ color: parseInt(tc.hex.slice(1), 16) }) : mat;
          const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(path.map((p) => toVec(p, 0))), edgeMatl);
          overlayGroup.add(line);
          if (isSel) bodyLines.push(line);
        }
      }
      stateRef.current.drawBodyLines = bodyLines;
      stateRef.current.drawEllipseBody = ellipseBody;

      // Вершины и рёбра выбранного объекта — за них тянем мышью.
      // Полная окружность — цельная: узлов у неё нет, размер задаёт радиус.
      const selVerts = selObj && !getFullCircle(selObj.points) ? (selObj.points || []).map(copyContourPoint) : [];
      stateRef.current.drawVerts = selVerts;
      stateRef.current.drawSelected = selObj;
      const handleGeom = new THREE.SphereGeometry(3, 12, 12);
      const handleMat = new THREE.MeshBasicMaterial({ color: 0xea580c });
      const dragMat = new THREE.MeshBasicMaterial({ color: 0x2563eb });
      const handles = [];
      // В «2D модель» узлы не показываются (там фигуры, а не контуры) — только
      // инструментом «Вершины», где за них тянут.
      const showVerts = !figureHoles || drawTool === "vertex";
      for (let i = 0; showVerts && i < selVerts.length; i++) {
        const pos = mmToScene(selVerts[i].x, selVerts[i].y);
        const m = screenSized(new THREE.Mesh(handleGeom, i === drawSelectedVertex ? dragMat : handleMat), 4, 3);
        m.position.set(pos.x, topY + 0.6, pos.z);
        overlayGroup.add(m);
        handles.push(m);
      }
      const edgeMat = new THREE.LineBasicMaterial({ color: 0xea580c });
      const edges = [];
      // У эллипса рёбер нет: кривая уже выделена оранжевым целиком.
      const edgeCount = (selObj && !selObj.ellipse)
        ? (selObj.closed ? selVerts.length : Math.max(selVerts.length - 1, 0))
        : 0;
      for (let i = 0; i < edgeCount; i++) {
        const path = edgePathPoints(selVerts[i], selVerts[(i + 1) % selVerts.length]);
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(path.map((p) => toVec(p, 0.4))), edgeMat);
        overlayGroup.add(line);
        edges.push(line);
      }
      stateRef.current.drawHandles = handles;
      stateRef.current.drawEdges = edges;

      // Размер экранного пикселя в мм — для маркеров постоянного размера.
      const viewH = (stateRef.current.renderer?.domElement?.clientHeight) || 600;
      const pxMm = ((stateRef.current.orthoHalfH || 200) * 2) / viewH / (commonScale || 1);
      const tool = drawTool || "none";

      // Ручки изгиба (инструмент «Вершины»): ромб на середине каждого ребра.
      stateRef.current.bulgeHandles = [];
      if (tool === "vertex" && selObj && !selObj.ellipse && !getFullCircle(selVerts)) {
        const bulgeGeom = new THREE.BoxGeometry(4, 4, 4);
        const bulgeMat = new THREE.MeshBasicMaterial({ color: 0x7c3aed });
        for (let i = 0; i < edgeCount; i++) {
          const mid = edgeMidpoint(selVerts[i], selVerts[(i + 1) % selVerts.length]);
          const sp = mmToScene(mid.x, mid.y);
          const m = new THREE.Mesh(bulgeGeom, bulgeMat);
          m.rotation.y = Math.PI / 4;
          m.position.set(sp.x, topY + 0.7, sp.z);
          overlayGroup.add(m);
          stateRef.current.bulgeHandles.push({ edge: i, x: mid.x, y: mid.y, mesh: m });
        }
      }

      // Маркер поворота над единственным выделенным объектом (инструмент «Выделить»).
      stateRef.current.rotateHandle = null;
      if ((tool === "none" || tool === "select") && selObj && selIds.length === 1 && !selObj.hidden && !getFullCircle(selObj.points || [])) {
        const box = pointsCenter(objectPolyline(selObj));
        const hy = box.maxY + 26 * pxMm;
        const top = toVec({ x: box.x, y: box.maxY }, 0.5);
        const handlePt = toVec({ x: box.x, y: hy }, 0.5);
        overlayGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([top, handlePt]), new THREE.LineBasicMaterial({ color: 0x16a34a })));
        const ring = screenSized(new THREE.Mesh(new THREE.SphereGeometry(3.5, 14, 14), new THREE.MeshBasicMaterial({ color: 0x16a34a })), 5, 3.5);
        ring.position.copy(handlePt);
        overlayGroup.add(ring);
        stateRef.current.rotateHandle = { id: selObj.id, x: box.x, y: hy, cx: box.x, cy: box.y };
      }

      // Инструмент «Скругление»: углы, которые можно скруглить, отмечены точками.
      if (tool === "fillet") {
        const dotGeom = new THREE.SphereGeometry(2.2, 10, 10);
        const dotMat = new THREE.MeshBasicMaterial({ color: 0x7c3aed });
        for (const o of drawObjects) {
          if (o.hidden || o.ellipse || getFullCircle(o.points)) continue;
          const pts = o.points || [];
          const n = pts.length;
          pts.forEach((p, i) => {
            if (!o.closed && (i === 0 || i === n - 1)) return;
            const prev = pts[(i - 1 + n) % n];
            if (Number(prev.bulge) || Number(p.bulge)) return;
            const m = screenSized(new THREE.Mesh(dotGeom, dotMat), 3, 2.2);
            m.position.copy(toVec(p, 0.7));
            overlayGroup.add(m);
          });
        }
      }

      // Отрезок рисунка так же активен, как линия реза: показатели угла и длины
      // показываются рядом с его серединой. Выбранная линия реза (её значок
      // поставлен выше) не сбрасывается — иначе в «2D модель» нет её ∠/L/X.
      if (!stateRef.current.cutHandle) stateRef.current.handlePos = null;
      if (selObj && !selObj.ellipse && !selObj.closed && (selObj.points || []).length === 2 && !Number(selObj.points[0].bulge)) {
        const midX = (selObj.points[0].x + selObj.points[1].x) / 2;
        const midY = (selObj.points[0].y + selObj.points[1].y) / 2;
        const pos = mmToScene(midX, midY);
        stateRef.current.handlePos = new THREE.Vector3(pos.x, topY + 1, pos.z);
      }
    }

    // «2D модель»: разделители — тонкие линии с двумя активными концами,
    // выбранный — оранжевый. Детали не закрашиваются.
    if (hideModel && activeParent && !drawMode && vizCutLines && vizCutLines.length) {
      const y = (stateRef.current.topY || 0) + 0.8;
      const endGeom = new THREE.SphereGeometry(2.5, 12, 12);
      vizCutLines.forEach((cl, i) => {
        if (!cl?.p1 || !cl?.p2) return;
        const sel = i === selectedLineIndex;
        const color = sel && !cl.pending ? 0xf59e0b : 0x2563eb;
        const p1 = mmToScene(cl.p1.x, cl.p1.y), p2 = mmToScene(cl.p2.x, cl.p2.y);
        const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(p1.x, y, p1.z), new THREE.Vector3(p2.x, y, p2.z)]), new THREE.LineBasicMaterial({ color }));
        ln.renderOrder = 20;
        overlayGroup.add(ln);
        for (const p of [p1, p2]) {
          const m = screenSized(new THREE.Mesh(endGeom, new THREE.MeshBasicMaterial({ color })), sel ? 5 : 4, 2.5);
          m.position.set(p.x, y, p.z);
          m.renderOrder = 21;
          overlayGroup.add(m);
        }
      });
    }

    // «2D модель»: выбранная линия реза (её значок рисуется только в 3D) —
    // показатели ∠ / перемещение / L у её середины.
    // Положение пересчитывается при каждой перестройке — блок идёт за линией,
    // пока её тянут; нет выбранной линии — блока нет.
    if (hideModel && !drawMode && !stateRef.current.cutHandle) {
      stateRef.current.handlePos = null;
      const cl = selectedLineIndex != null && selectedLineIndex >= 0 ? vizCutLines?.[selectedLineIndex] : null;
      if (cl?.p1 && cl?.p2) {
        const pos = mmToScene((cl.p1.x + cl.p2.x) / 2, (cl.p1.y + cl.p2.y) / 2);
        stateRef.current.handlePos = new THREE.Vector3(pos.x, (stateRef.current.topY || 0) + 1, pos.z);
      }
    }

    // Зеркальные фигуры: область пересечения закрашена красным, пары ближе зазора
    // отмечены красным пунктиром между ближайшими точками.
    if (hideModel && !drawMode && overlapInfo && (overlapInfo.zones.length || overlapInfo.near.length)) {
      const cs = stateRef.current.commonScale || 1;
      const zoneMat = new THREE.MeshBasicMaterial({ color: 0xdc2626, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthTest: false });
      for (const rg of overlapInfo.zones) {
        const shape = new THREE.Shape();
        rg.outer.forEach((p, j) => (j ? shape.lineTo(p.x * cs, -p.y * cs) : shape.moveTo(p.x * cs, -p.y * cs)));
        shape.closePath();
        for (const h of rg.holes || []) {
          if (!h || h.length < 3) continue;
          const path = new THREE.Path();
          h.forEach((p, j) => (j ? path.lineTo(p.x * cs, -p.y * cs) : path.moveTo(p.x * cs, -p.y * cs)));
          path.closePath();
          shape.holes.push(path);
        }
        const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), zoneMat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = topY + 0.9;
        mesh.renderOrder = 25;
        overlayGroup.add(mesh);
      }
      const dash = 1.5 * cs;
      for (const n of overlapInfo.near) {
        const ln = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(n.a.x * cs, topY + 0.9, n.a.y * cs), new THREE.Vector3(n.b.x * cs, topY + 0.9, n.b.y * cs)]),
          new THREE.LineDashedMaterial({ color: 0xdc2626, dashSize: dash, gapSize: dash * 0.6, depthTest: false })
        );
        ln.computeLineDistances();
        ln.renderOrder = 25;
        overlayGroup.add(ln);
        for (const p of [n.a, n.b]) {
          const m = screenSized(new THREE.Mesh(new THREE.SphereGeometry(1, 10, 10), new THREE.MeshBasicMaterial({ color: 0xdc2626, depthTest: false })), 3.5, 1);
          m.position.set(p.x * cs, topY + 0.95, p.y * cs);
          overlayGroup.add(m);
        }
      }
    }

    // Измерения и включённые размеры — вспомогательные надписи рисования.
    if (drawMode && hasObjects && (measurements.length || showDims)) {
      const h = labelHeight();
      const offsets = stateRef.current.labelOffsets || {};
      const labels = [];
      // Надпись ставится со своим смещением: сдвинутое мышью значение остаётся
      // на месте и после пересборки оверлея.
      // Выноска: надпись размера привязана к своему ребру/вершине — если её
      // отвели от места, от точки привязки к ней идёт пунктир с точкой (как у текста).
      const leaderMat = new THREE.LineDashedMaterial({ color: 0x64748b, dashSize: h * 0.3, gapSize: h * 0.2, depthTest: false, depthWrite: false });
      const leaderDot = new THREE.MeshBasicMaterial({ color: 0x64748b, depthTest: false, depthWrite: false });
      const leaderDotGeom = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
      const addLabel = (key, base, text, opts, y) => {
        const off = offsets[key] || { dx: 0, dy: 0 };
        const pos = mmToScene(base.x + off.dx, base.y + off.dy);
        const sprite = makeTextSprite(text, opts);
        sprite.userData.labelKey = key;
        sprite.userData.labelText = text;
        sprite.userData.labelBase = { x: base.x, y: base.y };
        sprite.position.set(pos.x, y, pos.z);
        overlayGroup.add(sprite);
        labels.push(sprite);
        if (Number.isFinite(base.ax) && Number.isFinite(base.ay)) {
          const anchor = mmToScene(base.ax, base.ay);
          const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(anchor.x, y - 0.05, anchor.z), new THREE.Vector3(pos.x, y - 0.05, pos.z),
          ]), leaderMat);
          line.computeLineDistances();
          line.renderOrder = 40;
          const dot = screenSized(new THREE.Mesh(leaderDotGeom, leaderDot), 3, Math.max(h * 0.12, 0.5));
          dot.position.set(anchor.x, y - 0.05, anchor.z);
          dot.renderOrder = 40;
          overlayGroup.add(line, dot);
          sprite.userData.leader = { line, dot, anchor, y: y - 0.05 };
          const moved = Math.hypot(off.dx, off.dy) > 0.01;
          line.visible = moved; dot.visible = moved;
          sprite.userData.userMoved = moved;
        }
        // Исходное место — от него раскладка отодвигает надписи, чтобы не налезали.
        sprite.userData.home = { x: pos.x, z: pos.z };
        sprite.userData.auto = { dx: 0, dy: 0 };
        return sprite;
      };
      const dotGeom = measurements.length ? new THREE.SphereGeometry(Math.max(h * 0.16, 1), 10, 10) : null;
      const dotMat = measurements.length ? new THREE.MeshBasicMaterial({ color: 0x0d9488 }) : null;
      const selDotMat = measurements.length ? new THREE.MeshBasicMaterial({ color: 0xf97316 }) : null;
      for (const m of measurements) {
        if (!m || !m.p1 || !m.p2) continue;
        const sel = m.id === selectedMeasureId;
        const s1 = mmToScene(m.p1.x, m.p1.y);
        const s2 = mmToScene(m.p2.x, m.p2.y);
        const a = new THREE.Vector3(s1.x, topY + 1, s1.z);
        const b = new THREE.Vector3(s2.x, topY + 1, s2.z);
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([a, b]),
          new THREE.LineDashedMaterial({ color: sel ? 0xf97316 : 0x0d9488, dashSize: h * 0.45, gapSize: h * 0.3 })
        );
        line.computeLineDistances();
        overlayGroup.add(line);
        for (const v of [a, b]) {
          const dot = screenSized(new THREE.Mesh(dotGeom, sel ? selDotMat : dotMat), 4, Math.max(h * 0.16, 1));
          dot.position.copy(v);
          overlayGroup.add(dot);
        }
        const info = measureInfo(m.p1, m.p2);
        // На середине — расстояние; начало и конец отмечены кружками.
        addLabel(`m:${m.id}:len`, { x: (m.p1.x + m.p2.x) / 2, y: (m.p1.y + m.p2.y) / 2 }, tr("{0} мм", fmtMm(info.len)), sel ? { height: h, border: "#f97316", color: "#c2410c" } : { height: h, border: "#0d9488" }, topY + h * 1.2);
      }
      if (showDims) {
        const dimOffsetMm = Math.max((h / (commonScale || 1)) * 0.7, 2);
        const dimObjs = dimOnlyIds ? drawObjects.filter((o) => dimOnlyIds.includes(o.id)) : drawObjects;
        for (const l of dimensionLabels(dimObjs, dimOffsetMm)) {
          if (hiddenDims.includes(l.key)) continue;
          // Углы — мельче и другим цветом, чтобы отличались от длин.
          const style = l.angle ? { height: h * 0.7, color: "#7c3aed", border: "#ddd6fe" } : l.overall ? { height: h * 0.85, color: "#0369a1", border: "#bae6fd" } : { height: h * 0.85, color: "#334155", border: "#cbd5e1" };
          addLabel(l.key, l, l.text, style, topY + 0.8);
        }
      }
      stateRef.current.labelSprites = labels;
      stateRef.current.labelLayoutKey = null;
    }

    // Превью копии живёт в оверлее — при пересборке создаём его заново,
    // иначе выбор отрезка/контура «терял» бы показанную копию.
    if (stateRef.current.offsetBase) {
      const ob = stateRef.current.offsetBase;
      const baseCount = (ob.object && ob.object.points ? ob.object.points.length : 2);
      stateRef.current.offsetPreview = createOffsetPreview(overlayGroup, {
        count: ob.closed ? baseCount : 2,
        closed: !!ob.closed,
        arrows: 0,
      });
      renderOffsetCopy(stateRef.current.offsetValue || 0);
    }


    if (highlightFigureIds.length && !drawMode && !hasObjects) {
      const HL = 0xf59e0b;
      const fillMat = new THREE.MeshBasicMaterial({ color: HL, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
      const lineMat = new THREE.LineBasicMaterial({ color: 0xd97706, depthTest: false });
      const y = topY + 0.9;
      const toV = (p) => new THREE.Vector3(p.x * commonScale, y, p.y * commonScale);
      for (const f of figures) {
        if (!highlightFigureIds.includes(f.id)) continue;
        let regions = [];
        try { regions = figureRegions(f); } catch { regions = []; }
        if (!regions.length) continue;
        for (const r of regions) {
          const shape = new THREE.Shape(r.outer.map((p) => new THREE.Vector2(p.x, p.y)));
          shape.holes = (r.holes || []).map((h) => new THREE.Path(h.map((p) => new THREE.Vector2(p.x, p.y))));
          const fill = new THREE.Mesh(new THREE.ShapeGeometry(shape), fillMat);
          fill.rotation.x = Math.PI / 2;
          fill.scale.set(commonScale, commonScale, 1);
          fill.position.y = y;
          fill.renderOrder = 30;
          overlayGroup.add(fill);
          for (const ring of [r.outer, ...(r.holes || [])]) {
            const ln = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(ring.map(toV)), lineMat);
            ln.renderOrder = 31;
            overlayGroup.add(ln);
          }
        }
      }
    }

    // Top view looks from below; the overlay (at topY, +Y) is behind the model,
    // so in top view render it on top without depth testing to keep it visible.
    if (viewAngle === "top") {
      overlayGroup.traverse((o) => {
        if (o.material) {
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          ms.forEach((m) => { m.depthTest = false; });
        }
      });
      overlayGroup.renderOrder = 10;
    }

    rebuildBg();
    // Пока фигуру тащат, вид не подстраивается: иначе за краем листа фигура
    // «убегает» от курсора.
    stateRef.current.lastBox = overallBox.clone();
    if (fitCamera && !stateRef.current.draggingFigure && !stateRef.current.moveAll) fitCamera(overallBox, !!stateRef.current.userView);
     
  }, [JSON.stringify(figures.map((f) => ({ d: f.data, t: f.transform, c: f.color, m: !!f.mirrored, r: f.isReverse, h: (f.exportState && f.exportState.hiddenPieces) || [] }))), activeIndex, JSON.stringify(vizHoles), JSON.stringify(vizGuides), selectedHole, holeRowHighlight, cutRowHighlight, JSON.stringify(figures.map((f) => [holeParams(f.exportState || {}), f.exportState?.holeGuide, f.exportState?.optGuide, !!f.exportState?.showCenter, !!f.exportState?.split, (f.exportState?.cutLines || []).length])), JSON.stringify(vizCutLines), JSON.stringify(vizPieces), JSON.stringify(vizSelectedPieces), selectedLineIndex, JSON.stringify(pieceTransforms), JSON.stringify(hiddenPieces), selectedPieceIndex, interactionMode, workPlane.width, workPlane.height, sidePlanes, workPlaneName, gridUnit, showAxes, showUnderlay, JSON.stringify(hasUnderlay ? underlayObjects : null), holes3d, hideModel, dxfScope, drawMode, drawSelectedVertex, drawSelectedId, JSON.stringify(drawSelectedIds), JSON.stringify(drawObjects), JSON.stringify(measurements), selectedMeasureId, JSON.stringify(hiddenDims), JSON.stringify(dimOnlyIds), figureHoles, showDims, drawTool, JSON.stringify(selectedFigureIds), JSON.stringify(highlightFigureIds), overlapInfo]);

  useEffect(() => {
    stateRef.current.onUpdateWorkPlane = onUpdateWorkPlane;
    stateRef.current.onEditObject = onEditObject;
    stateRef.current.onContextMenu = onContextMenu;
    stateRef.current.selectedFigureIds = selectedFigureIds;
    stateRef.current.onPickFigure = onPickFigure;
    stateRef.current.onPickFigures = onPickFigures;
    stateRef.current.onMoveObjects = onMoveObjects;
    stateRef.current.onCopyObjects = onCopyObjects;
    stateRef.current.onSelectVertex = onSelectVertex;
  });

  // Отрезок рисунка правится как линия реза в 3D-модели: угол и длина задаются
  // числами, тянуть можно за концы.
  const drawSeg = (() => {
    if (!drawMode) return null;
    const o = (drawObjects || []).find((x) => x.id === drawSelectedId);
    // Дуга правится ручкой изгиба: правка угла и длины выпрямила бы её.
    if (!o || o.ellipse || o.closed || (o.points || []).length !== 2 || Number(o.points[0].bulge)) return null;
    const [a, b] = o.points;
    return {
      id: o.id,
      start: { x: a.x, y: a.y },
      ang: Math.round(Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI * 100) / 100,
      len: Math.round(Math.hypot(b.x - a.x, b.y - a.y) * 100) / 100,
    };
  })();

  // Вкладка листа, брошенная на рабочую область, встаёт рядом с открытым листом;
  // после этого вид отдаляется так, чтобы был виден весь ряд.
  const [sheetOver, setSheetOver] = useState(false);
  const fitRowRef = useRef(false);
  useEffect(() => {
    if (!fitRowRef.current) return;
    fitRowRef.current = false;
    const st = stateRef.current, k = st.commonScale || 1;
    const all = [{ x: 0, w: workPlane.width, h: workPlane.height }, ...(sidePlanes || [])];
    st.userView = false;
    st.fitCamera?.({
      min: { x: Math.min(...all.map((p) => p.x - p.w / 2)) * k, z: -Math.max(...all.map((p) => p.h)) * k / 2 },
      max: { x: Math.max(...all.map((p) => p.x + p.w / 2)) * k, z: Math.max(...all.map((p) => p.h)) * k / 2 },
    });
    st.userView = true;
  }, [sidePlanes]); // eslint-disable-line react-hooks/exhaustive-deps
  const sheetDrop = onDropSheets ? {
    onDragOver: (e) => { if (!isSheetDrag(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; setSheetOver(true); },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setSheetOver(false); },
    onDrop: (e) => {
      if (!isSheetDrag(e)) return;
      e.preventDefault();
      setSheetOver(false);
      const st = stateRef.current;
      const s = st.screenToScene?.(e);
      fitRowRef.current = onDropSheets(draggedSheets(e), s ? s.x / (st.commonScale || 1) : Infinity) === true;
    },
  } : {};

  const setDrawSeg = (patch) => {
    if (!drawSeg) return;
    const deg = patch.ang != null ? patch.ang : drawSeg.ang;
    const len = patch.len != null ? Math.max(0.1, patch.len) : drawSeg.len;
    const rad = (deg * Math.PI) / 180;
    const p1 = { ...drawSeg.start };
    onEditObject?.(drawSeg.id, [
      p1,
      { x: Math.round((p1.x + Math.cos(rad) * len) * 100) / 100, y: Math.round((p1.y + Math.sin(rad) * len) * 100) / 100 },
    ]);
  };

  return (
    <div className="relative w-full h-full overflow-hidden" {...sheetDrop}>
      {sheetOver && (
        <div className="pointer-events-none absolute inset-1 z-40 flex items-start justify-center rounded-lg border-2 border-dashed border-blue-500 bg-blue-50/30 pt-16">
          <span className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white shadow">{tr("Отпустите — лист встанет рядом с открытым")}</span>
        </div>
      )}
      <div ref={mountRef} className="w-full h-full overflow-hidden" />
      {planeHeads && !minimal && (
        <PlaneHeads heads={planeHeads} collapsed={collapsedPlanes} stateRef={stateRef} onMinimize={onPlaneMinimize} onOpen={onPlaneOpen} onClose={onPlaneClose} onRestore={onPlaneRestore} onReturnToModel={onReturnToModel} />
      )}
      {onTextsChange && (
        (() => {
          // Надпись закреплена на фигуре, которой нет (отменена раскладка,
          // удалена фигура), — не показывается; вернётся с фигурой (Ctrl+Y).
          const ids = new Set((figures || []).map((f) => f.id));
          const orphan = (t) => t.figId != null && !ids.has(t.figId);
          const all = texts || [];
          const shown = all.filter((t) => !orphan(t));
          return <SheetTexts texts={shown} onChange={(next) => onTextsChange([...next, ...all.filter(orphan)])} figures={figures} stateRef={stateRef} placing={textPlacing} onPlaced={onTextPlaced} />;
        })()
      )}
      {orthoMode && (
        <div className={`absolute top-2 left-2 z-20 px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-700 text-[11px] font-medium pointer-events-none`}>
          {tr("ОРТО (F8)")}
        </div>
      )}
      <canvas ref={topRulerRef} className="absolute top-0 left-0 z-10 pointer-events-none" style={{ display: "none" }} />
      <canvas ref={leftRulerRef} className="absolute top-0 left-0 z-10 pointer-events-none" style={{ display: "none" }} />
      <div ref={selectBoxRef} className="absolute z-20 border pointer-events-none" style={{ display: "none" }} />
      {shapePrompt && (
        <ShapeSizePrompt
          key={`${shapePrompt.id}`}
          prompt={shapePrompt}
          onApply={(values) => {
            if (shapePrompt.meta?.tool === "figRotate") {
              const a = Number(values.ang);
              if (!Number.isFinite(a)) return tr("Введите число");
              const m = shapePrompt.meta;
              rotateFigureSet(m.figs, m.cx, m.cy, a, onUpdateTransform);
              return null;
            }
            const res = promptPoints(shapePrompt.meta, values);
            if (!res) return tr("Этот размер нельзя изменить");
            if (res.error) return res.error;
            if (shapePrompt.meta?.dxf) onEditFigureShape?.(shapePrompt.id, res.points, { ellipse: shapePrompt.meta.tool === "ellipse" });
            else onEditObject?.(shapePrompt.id, res.points);
            return null;
          }}
          onClose={() => setShapePrompt(null)}
        />
      )}
      {labelEdit && (
        <form
          className="absolute z-30 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
          style={{ left: labelEdit.x, top: labelEdit.y }}
          onSubmit={(e) => {
            e.preventDefault();
            const value = evalNumber(labelEdit.value);
            const error = onEditDimension?.(labelEdit.key, value);
            if (error) setLabelEdit({ ...labelEdit, error });
            else setLabelEdit(null);
          }}
        >
          <input
            autoFocus
            onFocus={(e) => e.target.select()}
            value={labelEdit.value}
            onChange={(e) => setLabelEdit({ ...labelEdit, value: e.target.value, error: "" })}
            onKeyDown={(e) => { if (e.key === "Escape") setLabelEdit(null); }}
            onBlur={() => setLabelEdit(null)}
            inputMode="decimal"
            className="w-24 rounded-md border-2 border-blue-600 bg-white px-2 py-1 text-center font-mono text-sm shadow-lg focus:outline-none"
          />
          {onHideDim && !String(labelEdit.key || "").startsWith("m:") && (
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onHideDim(labelEdit.key); setLabelEdit(null); }}
              className="mt-1 whitespace-nowrap rounded border border-zinc-300 bg-white px-2 py-0.5 text-[11px] text-zinc-700 shadow hover:border-red-400 hover:text-red-600">
              ✕ {tr("Убрать размер")}
            </button>
          )}
          {labelEdit.error && <span className="mt-1 whitespace-nowrap rounded bg-red-600 px-2 py-0.5 text-[11px] text-white">{labelEdit.error}</span>}
        </form>
      )}
      <div ref={rulerCornerRef} className="absolute z-10 w-5 h-5 bg-slate-100 border border-slate-300 pointer-events-none" style={{ display: "none" }} />
      {!minimal && <div className={`absolute top-2 right-2 z-20 flex items-center gap-1 rounded-md border border-zinc-200 bg-white/90 px-1.5 py-1 shadow-sm text-[11px]`}>
        <button
          type="button"
          onClick={() => setShowRuler(!showRuler)}
          title={tr("Линейки сверху и слева в сантиметрах (в виде сверху)")}
          aria-pressed={showRuler}
          aria-label={tr("Линейка")}
          className={`flex h-[22px] w-[26px] items-center justify-center rounded border ${showRuler ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-300 hover:bg-zinc-50"}`}
        >
          <Ruler className="h-3.5 w-3.5" />
        </button>
        {onAddNote && (
          <button
            type="button"
            onClick={onAddNote}
            title={tr("Добавить примечание: текстовое поле на листе (можно вставить таблицу)")}
            className="flex items-center gap-1 rounded border border-zinc-300 bg-white px-1.5 py-0.5 font-medium text-zinc-600 hover:bg-zinc-50"
          >
            <StickyNote className="h-3 w-3" />{tr("Примечание")}
          </button>
        )}
        <button
          type="button"
          onClick={() => setShowAxes(!showAxes)}
          title={tr("Центральные оси листа — начало координат (0, 0) в «Свойствах»")}
          aria-pressed={showAxes}
          className={`flex items-center justify-center rounded border px-1.5 py-0.5 ${showAxes ? "border-orange-500 bg-orange-500 text-white" : "border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-50"}`}
        >
          <Crosshair className="h-3.5 w-3.5" />
        </button>
        {hasUnderlay && (
          <button
            type="button"
            onClick={() => setShowUnderlay(!showUnderlay)}
            title={tr("Линии рисунка, которые не стали фигурами (незамкнутые: профили, надписи импорта): показать / скрыть")}
            aria-pressed={showUnderlay}
            className={`flex items-center justify-center rounded border px-1.5 py-0.5 ${showUnderlay ? "border-slate-600 bg-slate-600 text-white" : "border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-50"}`}
          >
            <Spline className="h-3.5 w-3.5" />
          </button>
        )}
        {!hideModel && (
          <button
            type="button"
            onClick={() => setHoles3d(!holes3d)}
            title={holes3d ? tr("Отверстия в 3D: сквозные (нажмите — показать контурами)") : tr("Отверстия в 3D: контуры (нажмите — показать сквозными)")}
            aria-pressed={holes3d}
            className={`flex items-center justify-center rounded border px-1.5 py-0.5 ${holes3d ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-50"}`}
          >
            <CircleDot className="h-3.5 w-3.5" />
          </button>
        )}
        {["mm", "cm"].map((u) => (
          <button
            key={u}
            type="button"
            onClick={() => setGridUnit(gridUnit === u ? null : u)}
            title={u === "mm" ? tr("Сетка: клетка 1 мм, крупная — 10 мм (ещё раз — убрать сетку)") : tr("Сетка: клетка 1 см, крупная — 10 см (ещё раз — убрать сетку)")}
            aria-pressed={gridUnit === u}
            className={`min-w-[30px] rounded px-1.5 py-0.5 font-medium border ${gridUnit === u ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-300 hover:bg-zinc-50"}`}
          >
            {u === "mm" ? tr("мм") : tr("см")}
          </button>
        ))}
      </div>}
      <button
        type="button"
        onClick={resetView}
        onPointerDown={(e) => e.stopPropagation()}
        title={tr("По центру: вернуть вид листа по умолчанию (масштаб и положение)")}
        aria-label={tr("По центру")}
        className={`absolute right-3 z-30 flex items-center justify-center rounded-md border border-zinc-300 bg-white text-zinc-700 shadow hover:bg-zinc-50 ${minimal ? "top-3 h-11 w-11" : "bottom-3 h-9 w-9"}`}
      >
        <Focus className="h-4 w-4" />
      </button>
      <ViewerChips
        overlayRef={overlayRef}
        offsetOverlayRef={offsetOverlayRef}
        selectedPieceAngle={selectedPieceAngle}
        selectedLineAngle={selectedLineAngle}
        selectedLineLength={selectedLineLength}
        selectedLinePos={selectedLinePos}
        interactionRef={interactionRef}
        drawSeg={drawSeg}
        setDrawSeg={setDrawSeg}
        offsetChip={offsetChip}
        onOffsetValue={(text) => {
          // Значение можно набирать с минусом (внутрь) и запятой.
          const v = evalNumber(text);
          if (Number.isFinite(v)) renderOffsetCopy(v);
          setOffsetChip({ value: Number.isFinite(v) ? v : 0, text });
        }}
        onOffsetCommit={commitOffsetCopy}
        onOffsetCancel={clearDrawOffset}
      />
    </div>
  );
}