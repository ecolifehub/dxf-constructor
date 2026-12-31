// Вспомогательные надписи режима рисования: измерение расстояния (длина и угол
// между двумя точками плана) и включённые размеры объектов (длины рёбер,
// полуоси эллипса, диаметр окружности). Надписи — спрайты, поэтому всегда
// развёрнуты к камере и не тонут в геометрии.
import * as THREE from "three";
import { arcFromBulge, edgePathPoints, getFullCircle } from "./contourArcs";
import { ellipseAxes } from "./drawEllipse";
import { tr } from "@/lib/i18n";

export const fmtMm = (v) => (Math.round((Number(v) || 0) * 10) / 10).toFixed(1);

export function measureInfo(p1, p2) {
  const dx = (Number(p2?.x) || 0) - (Number(p1?.x) || 0);
  const dy = (Number(p2?.y) || 0) - (Number(p1?.y) || 0);
  let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (angle <= -180) angle += 360;
  return { len: Math.hypot(dx, dy), angle };
}

export function measureText(p1, p2) {
  return tr("{0} мм", fmtMm(measureInfo(p1, p2).len));
}

// Надпись с фоном. Текст перерисовывается в тот же canvas, поэтому живое
// значение при протягивании не создаёт новых спрайтов.
export function makeTextSprite(text, { height = 10, color = "#0f172a", bg = "rgba(255,255,255,0.92)", border = "#0f172a" } = {}) {
  const canvas = document.createElement("canvas");
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true }));
  sprite.userData.label = { canvas, texture, height, color, bg, border };
  drawLabel(sprite, text);
  return sprite;
}

export function drawLabel(sprite, text) {
  const cfg = sprite.userData?.label;
  if (!cfg) return;
  const { canvas, height, color, bg, border } = cfg;
  const font = "bold 40px sans-serif";
  const ctx = canvas.getContext("2d");
  ctx.font = font;
  const w = Math.max(56, Math.ceil(ctx.measureText(text).width) + 30);
  const h = 64;
  // Размер текстуры в WebGL неизменяем: если надпись стала длиннее или короче,
  // старая текстура не примет новую картинку и на экране останется прежнее
  // значение (например, при протягивании измерения). Тогда текстура пересоздаётся.
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
    if (sprite.material.map) {
      sprite.material.map.dispose();
      cfg.texture = new THREE.CanvasTexture(canvas);
      sprite.material.map = cfg.texture;
      sprite.material.needsUpdate = true;
    }
  } else {
    ctx.clearRect(0, 0, w, h);
  }
  const { texture } = cfg;
  ctx.font = font;
  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 3;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(2, 2, w - 4, h - 4, 14);
  else ctx.rect(2, 2, w - 4, h - 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, w / 2, h / 2 + 2);
  texture.needsUpdate = true;
  sprite.scale.set((height * w) / h, height, 1);
}

// Середина ребра по его ломаной: у дуги это середина дуги, а не хорды.
function midpointOf(path) {
  let total = 0;
  for (let i = 0; i < path.length - 1; i++) total += Math.hypot(path[i + 1].x - path[i].x, path[i + 1].y - path[i].y);
  let acc = 0;
  const half = total / 2;
  for (let i = 0; i < path.length - 1; i++) {
    const seg = Math.hypot(path[i + 1].x - path[i].x, path[i + 1].y - path[i].y);
    if (acc + seg >= half) {
      const t = seg ? (half - acc) / seg : 0;
      return {
        x: path[i].x + (path[i + 1].x - path[i].x) * t,
        y: path[i].y + (path[i + 1].y - path[i].y) * t,
        dir: { x: (path[i + 1].x - path[i].x) / (seg || 1), y: (path[i + 1].y - path[i].y) / (seg || 1) },
      };
    }
    acc += seg;
  }
  const last = path[path.length - 1] || { x: 0, y: 0 };
  return { x: last.x, y: last.y, dir: { x: 1, y: 0 } };
}

// Надписи размеров видимых объектов. offsetMm отводит надпись от линии, чтобы
// она не закрывала саму геометрию. ax/ay — точка привязки на контуре (середина
// ребра, вершина угла, точка окружности): отодвинутая надпись соединяется с ней выноской.
// Прямоугольник: 4 прямых ребра под прямыми углами.
function isPlainRect(pts) {
  if (pts.length !== 4 || pts.some((p) => Math.abs(Number(p.bulge) || 0) > 1e-9)) return false;
  for (let i = 0; i < 4; i++) {
    const a = pts[(i + 3) % 4], b = pts[i], c = pts[(i + 1) % 4];
    const ux = a.x - b.x, uy = a.y - b.y, vx = c.x - b.x, vy = c.y - b.y;
    const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    if (!(lu > 0 && lv > 0) || Math.abs(ux * vx + uy * vy) / (lu * lv) > 1e-3) return false;
  }
  return true;
}

// Контур одного объекта ломаной (дуги разбиты) — для проверки вложенности.
function objectRing(o) {
  const pts = (o && o.points) || [];
  const ring = [];
  for (let i = 0; i < pts.length; i++) ring.push(...edgePathPoints(pts[i], pts[(i + 1) % pts.length]).slice(0, -1));
  return ring;
}
function inRing(p, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function dimensionLabels(objects = [], offsetMm = 3, minLen = 0.5) {
  const out = [];
  // Вложенные контуры (внутренний контур рамки, вырез): их подписи — внутрь,
  // а радиусы внешнего — наружу, чтобы подписи двух контуров не налезали.
  const closed = objects.filter((o) => o && !o.hidden && o.closed && !o.ellipse && (o.points || []).length >= 2);
  const rings = new Map(closed.map((o) => [o, objectRing(o)]));
  const nested = new Set(), parents = new Set();
  for (const o of closed) {
    const p0 = (o.points || [])[0];
    for (const q of closed) {
      if (q === o || !p0) continue;
      if (inRing(p0, rings.get(q))) { nested.add(o); parents.add(q); break; }
    }
  }
  for (const o of objects) {
    if (!o || o.hidden) continue;
    const pts = o.points || [];
    if (o.ellipse) {
      const a = ellipseAxes(pts);
      if (!a) continue;
      out.push({ key: `${o.id}:rx`, text: `Rx ${fmtMm(a.rx)}`, x: a.cx + a.U.x / 2, y: a.cy + a.U.y / 2, ax: a.cx + a.U.x, ay: a.cy + a.U.y });
      out.push({ key: `${o.id}:ry`, text: `Ry ${fmtMm(a.ry)}`, x: a.cx + a.V.x / 2, y: a.cy + a.V.y / 2, ax: a.cx + a.V.x, ay: a.cy + a.V.y });
      continue;
    }
    if (pts.length < 2) continue;
    const full = getFullCircle(pts);
    if (full) {
      out.push({ key: `${o.id}:dia`, text: `⌀ ${fmtMm(full.r * 2)}`, x: full.cx + full.r / 2, y: full.cy, ax: full.cx + full.r, ay: full.cy });
      continue;
    }
    const n = pts.length;
    const count = o.closed ? n : n - 1;
    const cx = pts.reduce((s, p) => s + p.x, 0) / n;
    const cy = pts.reduce((s, p) => s + p.y, 0) / n;
    for (let i = 0; i < count; i++) {
      const path = edgePathPoints(pts[i], pts[(i + 1) % n]);
      let len = 0;
      for (let k = 0; k < path.length - 1; k++) len += Math.hypot(path[k + 1].x - path[k].x, path[k + 1].y - path[k].y);
      if (len < minLen) continue;
      const mid = midpointOf(path);
      // У замкнутого контура надпись уходит наружу от центра, у отрезка — вбок.
      const nx = o.closed ? mid.x - cx : -mid.dir.y;
      const ny = o.closed ? mid.y - cy : mid.dir.x;
      const nl = (Math.hypot(nx, ny) || 1) * (nested.has(o) ? -1 : 1);
      // Длина дуги — с буквой S, чтобы не путать с длиной прямой.
      const isArc = Math.abs(Number(pts[i].bulge) || 0) > 1e-9;
      out.push({ key: `${o.id}:s${i}`, text: isArc ? `S ${fmtMm(len)}` : fmtMm(len), x: mid.x + (nx / nl) * offsetMm, y: mid.y + (ny / nl) * offsetMm, ax: mid.x, ay: mid.y });
      // Дуга: радиус — на середине дуги, со стороны центра.
      const arc = arcFromBulge(pts[i], pts[(i + 1) % n], pts[i].bulge);
      if (arc) {
        const dx = arc.cx - mid.x, dy = arc.cy - mid.y;
        const dl = (Math.hypot(dx, dy) || 1) * (parents.has(o) && !nested.has(o) ? -1 : 1);
        const step = Math.min(offsetMm * 3.5, arc.r * 0.6);
        out.push({ key: `${o.id}:r${i}`, text: `R ${fmtMm(arc.r)}`, x: mid.x + (dx / dl) * step, y: mid.y + (dy / dl) * step, ax: mid.x, ay: mid.y });
      }
    }
    // Непрямоугольное изделие — ещё и габариты (ширина снизу, высота справа).
    if (o.closed && !nested.has(o) && !isPlainRect(pts)) {
      const ring = rings.get(o) || objectRing(o);
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of ring) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
      if (x1 - x0 > minLen && y1 - y0 > minLen) {
        const g = offsetMm * 4;
        out.push({ key: `${o.id}:bw`, text: `↔ ${fmtMm(x1 - x0)}`, x: (x0 + x1) / 2, y: y0 - g, ax: (x0 + x1) / 2, ay: y0, overall: true });
        out.push({ key: `${o.id}:bh`, text: `↕ ${fmtMm(y1 - y0)}`, x: x1 + g, y: (y0 + y1) / 2, ax: x1, ay: (y0 + y1) / 2, overall: true });
      }
    }
    for (const a of vertexAngles(o)) {
      out.push({ key: `${o.id}:a${a.index}`, text: `${fmtDeg(a.deg)}°`, x: a.x, y: a.y, bx: a.bx, by: a.by, room: a.room, angle: true, offset: offsetMm });
    }
  }
  return out.map((l) => {
    if (!l.angle) return l;
    // Угол — внутри угла по биссектрисе; на коротких рёбрах ближе к вершине,
    // чтобы надписи соседних углов не налезали друг на друга.
    const d = Math.min(l.offset * 3, l.room * 0.3);
    return { key: l.key, text: l.text, x: l.x + l.bx * d, y: l.y + l.by * d, ax: l.x, ay: l.y, angle: true };
  });
}

export const fmtDeg = (v) => {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
};

// Касательная ребра a→b в начале (at = 0) или в конце (at = 1); у дуги — по bulge.
function edgeTangent(a, b, at) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return null;
  const theta = 4 * Math.atan(Number(a.bulge) || 0);
  const rot = at === 0 ? -theta / 2 : theta / 2;
  const c = Math.cos(rot), s = Math.sin(rot);
  return { x: (dx * c - dy * s) / len, y: (dx * s + dy * c) / len };
}

// Углы в вершинах объекта (между соседними рёбрами, с учётом дуг). Плавные стыки
// (180°, например прямая и касательная дуга) не показываются. У замкнутого
// контура — внутренний угол (может быть больше 180°), у ломаной — меньший.
export function vertexAngles(obj) {
  const pts = (obj && obj.points) || [];
  const n = pts.length;
  if (!obj || obj.ellipse || n < 2 || (!obj.closed && n < 3)) return [];
  if (getFullCircle(pts)) return [];
  // Направление обхода замкнутого контура (по ломаной с дугами).
  let area = 0;
  if (obj.closed) {
    const ring = [];
    for (let i = 0; i < n; i++) ring.push(...edgePathPoints(pts[i], pts[(i + 1) % n]).slice(0, -1));
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      area += p.x * q.y - q.x * p.y;
    }
  }
  const orient = area < 0 ? -1 : 1;
  const out = [];
  for (let i = 0; i < n; i++) {
    if (!obj.closed && (i === 0 || i === n - 1)) continue;
    const prev = pts[(i - 1 + n) % n], cur = pts[i], next = pts[(i + 1) % n];
    const tin = edgeTangent(prev, cur, 1);
    const tout = edgeTangent(cur, next, 0);
    if (!tin || !tout) continue;
    const turn = (Math.atan2(tin.x * tout.y - tin.y * tout.x, tin.x * tout.x + tin.y * tout.y) * 180) / Math.PI;
    const deg = obj.closed ? 180 - orient * turn : 180 - Math.abs(turn);
    if (Math.abs(deg - 180) < 0.5 || deg < 0.05) continue;
    // Биссектриса меньшего из двух углов между рёбрами.
    let bx = -tin.x + tout.x, by = -tin.y + tout.y;
    let bl = Math.hypot(bx, by);
    if (bl < 1e-9) { bx = -tin.y; by = tin.x; bl = 1; }
    bx /= bl; by /= bl;
    // Угол больше 180° подписан со стороны выреза: внутри материала его
    // надпись налезла бы на надпись противоположного угла.
    const room = Math.min(Math.hypot(cur.x - prev.x, cur.y - prev.y), Math.hypot(next.x - cur.x, next.y - cur.y));
    out.push({ index: i, deg, x: cur.x, y: cur.y, bx, by, room });
  }
  return out;
}

// Надпись под курсором. Спрайты не участвуют в обычном рейкасте удобно, поэтому
// попадание считаем по прямоугольнику надписи на экране (последняя — верхняя).
export function pickLabelSprite(sprites = [], camera, rect, px, py, pad = 3) {
  const edge = new THREE.Vector3();
  const project = (p) => {
    const q = p.clone().project(camera);
    return { x: (q.x * 0.5 + 0.5) * rect.width, y: (-q.y * 0.5 + 0.5) * rect.height };
  };
  for (let i = sprites.length - 1; i >= 0; i--) {
    const s = sprites[i];
    if (!s.userData?.labelBase) continue;
    const center = project(s.position);
    edge.set(s.scale.x / 2, 0, 0).applyQuaternion(camera.quaternion);
    const halfW = Math.abs(project(s.position.clone().add(edge)).x - center.x) + pad;
    edge.set(0, s.scale.y / 2, 0).applyQuaternion(camera.quaternion);
    const halfH = Math.abs(project(s.position.clone().add(edge)).y - center.y) + pad;
    if (Math.abs(px - center.x) <= halfW && Math.abs(py - center.y) <= halfH) return s;
  }
  return null;
}