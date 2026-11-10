// Вспомогательные надписи режима рисования: измерение расстояния (длина и угол
// между двумя точками плана) и включённые размеры объектов (длины рёбер,
// полуоси эллипса, диаметр окружности). Надписи — спрайты, поэтому всегда
// развёрнуты к камере и не тонут в геометрии.
import * as THREE from "three";
import { edgePathPoints, getFullCircle } from "./contourArcs";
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
// она не закрывала саму геометрию.
export function dimensionLabels(objects = [], offsetMm = 3, minLen = 0.5) {
  const out = [];
  for (const o of objects) {
    if (!o || o.hidden) continue;
    const pts = o.points || [];
    if (o.ellipse) {
      const a = ellipseAxes(pts);
      if (!a) continue;
      out.push({ key: `${o.id}:rx`, text: `Rx ${fmtMm(a.rx)}`, x: a.cx + a.U.x / 2, y: a.cy + a.U.y / 2 });
      out.push({ key: `${o.id}:ry`, text: `Ry ${fmtMm(a.ry)}`, x: a.cx + a.V.x / 2, y: a.cy + a.V.y / 2 });
      continue;
    }
    if (pts.length < 2) continue;
    const full = getFullCircle(pts);
    if (full) {
      out.push({ key: `${o.id}:dia`, text: `⌀ ${fmtMm(full.r * 2)}`, x: full.cx + full.r / 2, y: full.cy });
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
      const nl = Math.hypot(nx, ny) || 1;
      out.push({ key: `${o.id}:s${i}`, text: fmtMm(len), x: mid.x + (nx / nl) * offsetMm, y: mid.y + (ny / nl) * offsetMm });
    }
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