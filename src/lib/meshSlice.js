// Своя 3D-модель (STL / OBJ) → параллельные срезы для раскроя из листового материала.
// Чистая математика без three: разбор файла, сварка вершин, сечение плоскостью, сборка контуров
// (внешний + отверстия), кодирование для библиотеки.

export const MAX_MESH_TRIANGLES = 400000;

const weld = (raw) => {
  // raw: Float32Array/Array троек вершин треугольников (по 9 чисел на треугольник) → индексированная сетка.
  const map = new Map();
  const verts = [];
  const idx = new Uint32Array(raw.length / 3);
  for (let i = 0; i < raw.length; i += 3) {
    const k = `${Math.round(raw[i] * 1e4)}|${Math.round(raw[i + 1] * 1e4)}|${Math.round(raw[i + 2] * 1e4)}`;
    let id = map.get(k);
    if (id === undefined) { id = verts.length / 3; map.set(k, id); verts.push(raw[i], raw[i + 1], raw[i + 2]); }
    idx[i / 3] = id;
  }
  return { verts: Float32Array.from(verts), idx };
};

function finish(raw, name) {
  const tris = raw.length / 9;
  if (!(tris >= 1)) throw new Error("В файле нет треугольников.");
  if (tris > MAX_MESH_TRIANGLES) throw new Error(`Слишком подробная модель (${Math.round(tris / 1000)} тыс. треугольников, предел ${MAX_MESH_TRIANGLES / 1000} тыс.): упростите её в CAD.`);
  const mesh = weld(raw);
  mesh.name = name || "";
  return mesh;
}

// STL: двоичный или текстовый.
export function parseStl(buf, name = "") {
  const bytes = buf instanceof ArrayBuffer ? buf : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const dv = new DataView(bytes);
  if (bytes.byteLength >= 84) {
    const n = dv.getUint32(80, true);
    if (84 + n * 50 === bytes.byteLength) {
      const raw = new Float32Array(n * 9);
      for (let i = 0; i < n; i++) {
        const o = 84 + i * 50 + 12;
        for (let k = 0; k < 9; k++) raw[i * 9 + k] = dv.getFloat32(o + k * 4, true);
      }
      return finish(raw, name);
    }
  }
  const text = new TextDecoder().decode(bytes);
  const nums = [];
  const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/gi;
  let m;
  while ((m = re.exec(text))) nums.push(+m[1], +m[2], +m[3]);
  if (!nums.length || nums.length % 9 || nums.some((x) => !Number.isFinite(x))) throw new Error("Не удалось прочитать STL.");
  return finish(Float32Array.from(nums), name);
}

// OBJ: вершины v, грани f (многоугольники режутся веером).
export function parseObj(text, name = "") {
  const v = [];
  const raw = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.charCodeAt(0) === 118 && line.charCodeAt(1) === 32) {            // "v "
      const p = line.trim().split(/\s+/);
      v.push([+p[1], +p[2], +p[3]]);
    } else if (line.charCodeAt(0) === 102 && line.charCodeAt(1) === 32) {     // "f "
      const ids = line.trim().split(/\s+/).slice(1).map((s) => {
        const i = parseInt(s, 10);
        return i < 0 ? v.length + i : i - 1;
      });
      for (let k = 1; k + 1 < ids.length; k++) {
        for (const id of [ids[0], ids[k], ids[k + 1]]) {
          const p = v[id];
          if (!p) throw new Error("Не удалось прочитать OBJ.");
          raw.push(p[0], p[1], p[2]);
        }
      }
    }
  }
  if (raw.some((x) => !Number.isFinite(x))) throw new Error("Не удалось прочитать OBJ.");
  return finish(Float32Array.from(raw), name);
}

export async function readMeshFile(file) {
  const name = file.name || "model";
  if (file.size > 60 * 1024 * 1024) throw new Error("Файл слишком большой (больше 60 МБ).");
  if (/\.obj$/i.test(name)) return parseObj(await file.text(), name);
  if (/\.stl$/i.test(name)) return parseStl(await file.arrayBuffer(), name);
  if (/\.(step|stp|igs|iges|3dm|fbx|dwg)$/i.test(name)) throw new Error("Этот формат не поддерживается: сохраните модель в CAD как STL или OBJ.");
  throw new Error("Поддерживаются файлы STL и OBJ.");
}

export function meshBounds(mesh) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  const v = mesh.verts;
  for (let i = 0; i < v.length; i += 3) for (let k = 0; k < 3; k++) { if (v[i + k] < min[k]) min[k] = v[i + k]; if (v[i + k] > max[k]) max[k] = v[i + k]; }
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

// Сечение плоскостью (координата axis = d): список замкнутых ломаных [{a,b}] в двух других осях
// (x — следующая ось по кругу, y — через одну). Незамкнутые цепочки отбрасываются.
export function sliceLoops(mesh, axis, d) {
  const { verts: v, idx } = mesh;
  const A = (axis + 1) % 3, B = (axis + 2) % 3;
  const segs = [];
  const cut = (i, j) => {
    const zi = v[i * 3 + axis] - d, zj = v[j * 3 + axis] - d;
    const t = zi / (zi - zj);
    return [v[i * 3 + A] + (v[j * 3 + A] - v[i * 3 + A]) * t, v[i * 3 + B] + (v[j * 3 + B] - v[i * 3 + B]) * t];
  };
  for (let f = 0; f < idx.length; f += 3) {
    const t = [idx[f], idx[f + 1], idx[f + 2]];
    const z = t.map((i) => v[i * 3 + axis] - d);
    // Вершина ровно на плоскости считается «выше» (≥ 0 с эпсилоном), чтобы не терять сегменты.
    const s = z.map((x) => (x > 1e-9 ? 1 : 0));
    const sum = s[0] + s[1] + s[2];
    if (sum === 0 || sum === 3) continue;
    const lone = sum === 1 ? s.indexOf(1) : s.indexOf(0);
    const o1 = t[(lone + 1) % 3], o2 = t[(lone + 2) % 3], l = t[lone];
    segs.push([cut(l, o1), cut(l, o2)]);
  }
  // Цепочки по общим концам (округление до 1e-3 мм исходных единиц).
  const key = (p) => `${Math.round(p[0] * 1e3)}|${Math.round(p[1] * 1e3)}`;
  const ends = new Map();
  segs.forEach((sg, i) => { for (const p of sg) { const k = key(p); if (!ends.has(k)) ends.set(k, []); ends.get(k).push(i); } });
  const used = new Array(segs.length).fill(false);
  const loops = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    const pts = [segs[i][0], segs[i][1]];
    const startKey = key(segs[i][0]);
    let guard = 0;
    for (;;) {
      const last = pts[pts.length - 1];
      const lk = key(last);
      if (lk === startKey && pts.length > 2) { pts.pop(); loops.push(pts.map((p) => ({ x: p[0], y: p[1] }))); break; }
      const next = (ends.get(lk) || []).find((j) => !used[j]);
      if (next === undefined || ++guard > segs.length + 4) break;
      used[next] = true;
      pts.push(key(segs[next][0]) === lk ? segs[next][1] : segs[next][0]);
    }
  }
  return loops;
}

const area = (pts) => pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p.x * q.y - q.x * p.y; }, 0) / 2;
const inPoly = (poly, x, y) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    if ((poly[i].y > y) !== (poly[j].y > y) && x < ((poly[j].x - poly[i].x) * (y - poly[i].y)) / (poly[j].y - poly[i].y) + poly[i].x) c = !c;
  }
  return c;
};

// Ломаные → области { outer, holes }: вложенность по чётности (чётная — внешний контур, нечётная — отверстие).
export function loopsToRegions(loops, minArea = 1) {
  const L = loops.map((l) => ({ pts: l, area: Math.abs(area(l)) })).filter((l) => l.area >= minArea);
  const parentOf = L.map((l, i) => {
    let best = -1;
    L.forEach((o, j) => { if (j !== i && o.area > l.area && inPoly(o.pts, l.pts[0].x, l.pts[0].y) && (best < 0 || o.area < L[best].area)) best = j; });
    return best;
  });
  const depth = (i) => { let d = 0; for (let p = parentOf[i]; p >= 0; p = parentOf[p]) d++; return d; };
  const regions = [];
  const at = new Map();
  L.forEach((l, i) => { if (depth(i) % 2 === 0) { const r = { outer: l.pts, holes: [] }; at.set(i, r); regions.push(r); } });
  L.forEach((l, i) => { if (depth(i) % 2 === 1) at.get(parentOf[i])?.holes.push(l.pts); });
  return regions;
}

// Сжатие для библиотеки (base64 от Float32/Uint32).
const toB64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (b64) => { const s = atob(b64); const u8 = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i); return u8; };
export const encodeMesh = (mesh) => ({ name: mesh.name || "", v: toB64(new Uint8Array(mesh.verts.buffer, mesh.verts.byteOffset, mesh.verts.byteLength)), i: toB64(new Uint8Array(mesh.idx.buffer, mesh.idx.byteOffset, mesh.idx.byteLength)) });
export const decodeMesh = (enc) => {
  const v = fromB64(enc.v), i = fromB64(enc.i);
  return { name: enc.name || "", verts: new Float32Array(v.buffer, 0, v.byteLength / 4), idx: new Uint32Array(i.buffer, 0, i.byteLength / 4) };
};
// Короткий признак модели: ключ в браузерном хранилище.
export function meshKey(mesh) {
  let h = 2166136261;
  const v = mesh.verts;
  const step = Math.max(1, Math.floor(v.length / 3000));
  for (let i = 0; i < v.length; i += step) h = Math.imul(h ^ Math.round(v[i] * 1000), 16777619) >>> 0;
  return `${mesh.idx.length / 3}-${v.length / 3}-${h.toString(16)}`;
}
