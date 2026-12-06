import * as THREE from "three";
import { DEFAULT_FIGURE_COLOR_HEX } from "./figureColors";
import { buildSnakePath, ovoidPolygon } from "./construction";
import { buildCustomContourGroup } from '@/lib/customContour3d';
import { arcSteps } from "./contourArcs";
// Круг/эллипс на экране — столько отрезков, чтобы прогиб был ≤ 0,05 мм (не видно ломаной при увеличении).
const roundSegs = (rMm) => arcSteps(Math.max(Number(rMm) || 0, 1), Math.PI * 2);

export function buildPath(sides, angles) {
  const pts = [];
  let x = 0, y = 0, dir = 0;
  pts.push({ x, y });
  for (let i = 0; i < sides.length; i++) {
    const len = Number(sides[i]) || 0;
    x += len * Math.cos(dir);
    y += len * Math.sin(dir);
    pts.push({ x, y });
    if (i < angles.length) {
      dir += Math.PI - (Number(angles[i]) || 0) * Math.PI / 180;
    }
  }
  return pts;
}

function fillRoundedPath(path, pts, n, cr) {
  if (cr <= 0) {
    path.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < n; i++) path.lineTo(pts[i].x, pts[i].y);
    path.closePath();
    return path;
  }
  let cxC = 0, cyC = 0;
  for (let i = 0; i < n; i++) { cxC += pts[i].x; cyC += pts[i].y; }
  cxC /= n; cyC /= n;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const ux = p0.x - p1.x, uy = p0.y - p1.y;
    const vx = p2.x - p1.x, vy = p2.y - p1.y;
    const l1 = Math.hypot(ux, uy), l2 = Math.hypot(vx, vy);
    if (l1 < 1e-6 || l2 < 1e-6) {
      if (i === 0) path.moveTo(p1.x, p1.y);
      else path.lineTo(p1.x, p1.y);
      continue;
    }
    const unx = ux / l1, uny = uy / l1;
    const vnx = vx / l2, vny = vy / l2;
    const dot = Math.max(-1, Math.min(1, unx * vnx + uny * vny));
    const theta = Math.acos(dot);
    const half = theta / 2;
    const tanHalf = Math.tan(half);
    const sinHalf = Math.sin(half);
    const rMax = (Math.min(l1, l2) / 2) * tanHalf;
    const r = Math.min(cr, rMax);
    const tDist = r / tanHalf;
    const t1x = p1.x + unx * tDist, t1y = p1.y + uny * tDist;
    const t2x = p1.x + vnx * tDist, t2y = p1.y + vny * tDist;
    if (i === 0) path.moveTo(t1x, t1y);
    else path.lineTo(t1x, t1y);
    let bx = unx + vnx, by = uny + vny;
    const bl = Math.hypot(bx, by) || 1;
    bx /= bl; by /= bl;
    if ((p1.x - cxC) * bx + (p1.y - cyC) * by > 0) { bx = -bx; by = -by; }
    const cxp = p1.x + bx * (r / sinHalf);
    const cyp = p1.y + by * (r / sinHalf);
    const a1 = Math.atan2(t1y - cyp, t1x - cxp);
    const a2 = Math.atan2(t2y - cyp, t2x - cxp);
    let delta = a2 - a1;
    while (delta > Math.PI) delta -= 2 * Math.PI;
    while (delta < -Math.PI) delta += 2 * Math.PI;
    path.absarc(cxp, cyp, r, a1, a2, delta < 0);
  }
  path.closePath();
  return path;
}

function buildTruncatedAnnulusShape(shape, ro, ri, startAng, endAng, cr) {
  if (cr <= 0) {
    shape.absarc(0, 0, ro, startAng, endAng, false);
    shape.absarc(0, 0, ri, endAng, startAng, true);
    shape.closePath();
  } else {
    const midR = (ro + ri) / 2;
    const capR = (ro - ri) / 2;
    shape.absarc(0, 0, ro, startAng, endAng, false);
    const cx = midR * Math.cos(endAng), cy = midR * Math.sin(endAng);
    shape.absarc(cx, cy, capR, endAng, endAng + Math.PI, false);
    shape.absarc(0, 0, ri, endAng, startAng, true);
    const cx2 = midR * Math.cos(startAng), cy2 = midR * Math.sin(startAng);
    shape.absarc(cx2, cy2, capR, startAng + Math.PI, startAng + 2 * Math.PI, false);
    shape.closePath();
  }
  return shape;
}

export function buildConstructionGroup({ type, sides = [], angles = [], radius = 0, length = 0, width = 0, height = 0, lightDirection = "down", roundedCorners = false, cornerRadius = 0, filled = false, circleTruncated = false, truncationMode = "angle", truncationAngle = 0, truncationChord = 0, truncationArc = 0, truncationRound = false, truncationRoundRadius = 0, ellipseRx = 0, ellipseRy = 0, eggWidth = 0, eggHeight = 0, eggK = 0, viewAngle = "iso", bodyColor = null, customContour = null, thickness = 0 }) {
  if (type === 'custom') return buildCustomContourGroup(customContour, bodyColor, thickness);
  // Толщина листа (thickness_mm): плоская деталь точной толщины, без подсветки
  // и без минимальной высоты светильника.
  const exactT = Number(thickness) > 0 && ["circle", "ellipse", "ovoid", "polygon"].includes(type);
  if (exactT) height = Number(thickness);
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor || DEFAULT_FIGURE_COLOR_HEX, metalness: 0, roughness: 0.85 });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.95, roughness: 0.3 });
  const t = type || "linear";
  const ld = (viewAngle === "top" || exactT) ? "none" : (lightDirection || "down");

  const addStrip = (geo, pos, rotY) => {
    const s = new THREE.Mesh(geo, lightMat);
    s.position.copy(pos);
    s.rotation.y = rotY;
    group.add(s);
  };

  if (t === "ring") {
    const R = 130;
    const body = new THREE.Mesh(new THREE.TorusGeometry(R, 7, 18, 80), bodyMat);
    body.rotation.x = Math.PI / 2;
    group.add(body);
    const mkStrip = (stripR, y) => {
      const s = new THREE.Mesh(new THREE.TorusGeometry(stripR, 1.6, 12, 80), lightMat);
      s.rotation.x = Math.PI / 2;
      s.position.y = y;
      group.add(s);
    };
    if (ld === "down") mkStrip(R, -4);
    else if (ld === "down_up") { mkStrip(R, -4); mkStrip(R, 4); }
    else if (ld === "side_in") mkStrip(Math.max(R - 4, 10), 0);
    else if (ld === "side_out") mkStrip(R + 4, 0);
    group.userData.labels = [{ pos: [0, 0.5, 0], text: "R" + Math.round(Number(radius) || 0) }];
  } else if (t === "circle") {
    const R_outer_mm = Math.max(Number(radius) || 0, 10);
    // Eni 0 olan dairə dolu diskdir (DXF-də də belədir): daxili deşik çəkilmir.
    const solidDisc = !(Number(width) > 0);
    const w_mm = Math.max(Number(width) || 0, 4);
    const h_mm = (exactT ? Number(height) : Math.max(Number(height) || 0, 4));
    const scale = 75 / R_outer_mm;
    const Ro = R_outer_mm * scale;
    const Ri = solidDisc ? 0 : Math.max((R_outer_mm - w_mm) * scale, Ro * 0.15);
    const H = (exactT ? h_mm * scale : Math.max(h_mm * scale, 2));
    const computeTruncAngleRad = (R_mm, mode, ang, ch, ar) => {
      if (R_mm <= 0) return 0;
      if (mode === "angle") return (ang || 0) * Math.PI / 180;
      if (mode === "chord") { const c = ch || 0; if (c <= 0 || c > 2 * R_mm) return 0; return 2 * Math.asin(c / (2 * R_mm)); }
      if (mode === "arc") { const a = ar || 0; if (a <= 0) return 0; return Math.min(a / R_mm, 2 * Math.PI); }
      return 0;
    };
    const theta = circleTruncated ? computeTruncAngleRad(R_outer_mm, truncationMode, truncationAngle, truncationChord, truncationArc) : 0;
    const truncated = theta > 0.001 && theta < 2 * Math.PI - 0.001;
    const startAng = theta / 2;
    const endAng = Math.PI * 2 - theta / 2;
    const cr = (truncated && truncationRound) ? 1 : 0;
    const makeAnnulus = (ro, ri, depth, mat, useRound = false) => {
      const shape = new THREE.Shape();
      if (!truncated) {
        shape.absarc(0, 0, ro, 0, Math.PI * 2, false);
        if (ri > 0) {
          const hole = new THREE.Path();
          hole.absarc(0, 0, ri, 0, Math.PI * 2, true);
          shape.holes.push(hole);
        }
      } else {
        buildTruncatedAnnulusShape(shape, ro, Math.max(ri, ro * 0.15), startAng, endAng, useRound ? cr : 0);
      }
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: roundSegs(R_outer_mm) }), mat);
      m.rotation.x = -Math.PI / 2;
      return m;
    };
    const body = makeAnnulus(Ro, Ri, H, bodyMat, true);
    body.position.y = -H / 2;
    group.add(body);
    const mkLight = (ro, ri, y, useRound = false) => {
      const light = makeAnnulus(ro, ri, 1.4, lightMat, useRound);
      light.position.y = y;
      group.add(light);
    };
    if (ld === "down") mkLight(Ro, Ri, -H / 2 - 1, true);
    else if (ld === "down_up") { mkLight(Ro, Ri, -H / 2 - 1, true); mkLight(Ro, Ri, H / 2 + 1, true); }
    else if (ld === "side_in" && Ri > 0) mkLight(Ri + 3, Ri, 0);
    else if (ld === "side_out") mkLight(Ro, Ro - 3, 0);
    group.userData.labels = [{ pos: [0, 0.5, 0], text: "R" + Math.round(R_outer_mm) }];
  } else if (t === "ellipse") {
    const rx_mm = Math.max(Number(ellipseRx) || 0, 10);
    const ry_mm = Math.max(Number(ellipseRy) || 0, 10);
    const w_mm = Math.max(Number(width) || 0, 0);
    const h_mm = (exactT ? Number(height) : Math.max(Number(height) || 0, 4));
    const scale = 150 / Math.max(rx_mm, ry_mm);
    const ax = rx_mm * scale, ay = ry_mm * scale;
    const isFilled = !!filled;
    const bx = Math.max((rx_mm - w_mm) * scale, ax * 0.15);
    const by = Math.max((ry_mm - w_mm) * scale, ay * 0.15);
    const H = (exactT ? h_mm * scale : Math.max(h_mm * scale, 2));
    const makeShape = (rxo, ryo, rxi, ryi) => {
      const s = new THREE.Shape();
      s.absellipse(0, 0, rxo, ryo, 0, Math.PI * 2, false, 0);
      if (rxi > 0 && ryi > 0) {
        const h = new THREE.Path();
        h.absellipse(0, 0, rxi, ryi, 0, Math.PI * 2, true, 0);
        s.holes.push(h);
      }
      return s;
    };
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(makeShape(ax, ay, isFilled ? 0 : bx, isFilled ? 0 : by), { depth: H, bevelEnabled: false, curveSegments: roundSegs(Math.max(rx_mm, ry_mm)) }), bodyMat);
    body.rotation.x = -Math.PI / 2;
    body.position.y = -H / 2;
    group.add(body);
    const mkLight = (rxo, ryo, rxi, ryi, y) => {
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(makeShape(rxo, ryo, rxi, ryi), { depth: 1.4, bevelEnabled: false, curveSegments: roundSegs(Math.max(rx_mm, ry_mm)) }), lightMat);
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      group.add(m);
    };
    if (ld === "down") {
      if (isFilled) mkLight(ax * 0.82, ay * 0.82, 0, 0, -H / 2 - 1);
      else mkLight(ax, ay, bx, by, -H / 2 - 1);
    } else if (ld === "down_up") {
      if (isFilled) { mkLight(ax * 0.82, ay * 0.82, 0, 0, -H / 2 - 1); mkLight(ax * 0.82, ay * 0.82, 0, 0, H / 2 + 1); }
      else { mkLight(ax, ay, bx, by, -H / 2 - 1); mkLight(ax, ay, bx, by, H / 2 + 1); }
    } else if (ld === "side_in") {
      if (isFilled) mkLight(ax * 0.7, ay * 0.7, 0, 0, 0);
      else mkLight(bx + 3, by + 3, bx, by, 0);
    } else if (ld === "side_out") {
      if (isFilled) mkLight(ax * 0.95, ay * 0.95, 0, 0, 0);
      else mkLight(ax, ay, Math.max(ax - 3, 1), Math.max(ay - 3, 1), 0);
    }
    group.userData.labels = [
      { pos: [ax + 10, 0.5, 0], text: "Rx" + Math.round(rx_mm) },
      { pos: [0, 0.5, -(ay + 10)], text: "Ry" + Math.round(ry_mm) },
    ];
  } else if (t === "ovoid") {
    const W_mm = Math.max(Number(eggWidth) || 0, 10);
    const H_mm = Math.max(Number(eggHeight) || 0, 10);
    const K = Number(eggK) || 0;
    const w_mm = Math.max(Number(width) || 0, 0);
    const h_mm = (exactT ? Number(height) : Math.max(Number(height) || 0, 4));
    const scale = 150 / Math.max(W_mm, H_mm);
    const makePoly = (W, H) => ovoidPolygon(W, H, K, 128).map((p) => ({ x: p.x * scale, y: p.y * scale }));
    const outerPts = makePoly(W_mm, H_mm);
    const isFilled = !!filled;
    const H = (exactT ? h_mm * scale : Math.max(h_mm * scale, 2));
    const makeShape = (poly) => {
      const s = new THREE.Shape();
      s.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) s.lineTo(poly[i].x, poly[i].y);
      s.closePath();
      return s;
    };
    const innerW = Math.max(W_mm - 2 * w_mm, W_mm * 0.15);
    const innerH = Math.max(H_mm - 2 * w_mm, H_mm * 0.15);
    const innerPts = makePoly(innerW, innerH);
    const buildExtrude = (shape, depth, mat) => {
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 96 }), mat);
      m.rotation.x = -Math.PI / 2;
      return m;
    };
    const bodyShape = makeShape(outerPts);
    if (!isFilled && w_mm > 0) bodyShape.holes.push(makeShape(innerPts));
    const body = buildExtrude(bodyShape, H, bodyMat);
    body.position.y = -H / 2;
    group.add(body);
    const mkLight = (y) => {
      const ls = makeShape(outerPts);
      if (!isFilled && w_mm > 0) ls.holes.push(makeShape(innerPts));
      const m = buildExtrude(ls, 1.4, lightMat);
      m.position.y = y;
      group.add(m);
    };
    if (ld === "down") mkLight(-H / 2 - 1);
    else if (ld === "down_up") { mkLight(-H / 2 - 1); mkLight(H / 2 + 1); }
    else if (ld === "side_in") {
      const s = makeShape(innerPts);
      const m = buildExtrude(s, H * 0.8, lightMat);
      m.position.y = -H * 0.4;
      group.add(m);
    } else if (ld === "side_out") {
      const s = makeShape(outerPts);
      const inner = makeShape(innerPts);
      s.holes.push(inner);
      const m = buildExtrude(s, H * 0.8, lightMat);
      m.position.y = -H * 0.4;
      group.add(m);
    }
    group.userData.labels = [
      { pos: [outerPts[0].x + 10, 0.5, 0], text: "W" + Math.round(W_mm) },
      { pos: [0, 0.5, -(outerPts[0].y + 12)], text: "H" + Math.round(H_mm) },
    ];
  } else if (t === "polygon") {
    const sidesArr = (sides && sides.length >= 3) ? sides.slice(0, sides.length) : [];
    if (sidesArr.length >= 3) {
      const n = sidesArr.length;
      const raw = buildPath(sidesArr, angles);
      let verts = raw.slice(0, n).map((p) => ({ x: p.x, y: p.y }));
      const xs = verts.map((p) => p.x), ys = verts.map((p) => p.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs);
      const minY = Math.min(...ys), maxY = Math.max(...ys);
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
      const bw = Math.max(maxX - minX, 1), bh = Math.max(maxY - minY, 1);
      const scale = 200 / Math.max(bw, bh);
      verts = verts.map((p) => ({ x: (p.x - cx) * scale, y: (p.y - cy) * scale }));

      const _cxC = verts.reduce((s, p) => s + p.x, 0) / n;
      const _cyC = verts.reduce((s, p) => s + p.y, 0) / n;
      const _hasRound = !!roundedCorners && Number(cornerRadius) > 0;
      group.userData.labels = [];
      for (let i = 0; i < n; i++) {
        const a = verts[i], b = verts[(i + 1) % n];
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        let ox = mx - _cxC, oy = my - _cyC;
        const ol = Math.hypot(ox, oy) || 1; ox /= ol; oy /= ol;
        group.userData.labels.push({ pos: [mx + ox * 16, 0.5, -(my + oy * 16)], text: String(Math.round(Number(sidesArr[i]) || 0)) });
      }
      if (_hasRound) {
        const _cr = Math.round(Number(cornerRadius) || 0);
        for (let i = 0; i < n; i++) {
          const p = verts[i];
          let ox = p.x - _cxC, oy = p.y - _cyC;
          const ol = Math.hypot(ox, oy) || 1; ox /= ol; oy /= ol;
          group.userData.labels.push({ pos: [p.x + ox * 12, 0.5, -(p.y + oy * 12)], text: "R" + _cr });
        }
      }

      const H = exactT ? Number(height) * scale : 7;
      const rounded = !!roundedCorners && Number(cornerRadius) > 0;
      const cr = rounded ? Math.max(Number(cornerRadius) || 0, 0) * scale : 0;
      const shape = fillRoundedPath(new THREE.Shape(), verts, n, rounded ? cr : 0);

      if (filled) {
        const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: H, bevelEnabled: false }), bodyMat);
        body.rotation.x = -Math.PI / 2;
        body.position.y = -H / 2;
        group.add(body);
        const mkLight = (sy, y) => {
          const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 1.4, bevelEnabled: false }), lightMat);
          m.rotation.x = -Math.PI / 2;
          m.scale.set(sy, 1, sy);
          m.position.y = y;
          group.add(m);
        };
        if (ld === "down") mkLight(0.82, -H / 2 - 0.7);
        else if (ld === "down_up") { mkLight(0.82, -H / 2 - 0.7); mkLight(0.82, H / 2 + 0.7); }
        else if (ld === "side_in") mkLight(0.7, 0);
        else if (ld === "side_out") mkLight(0.95, 0);
      } else {
        const wScene = Math.max(Number(width) * scale, 2);
        const hScene = (exactT ? Number(height) * scale : Math.max(Number(height) * scale, 2));
        const cxC = verts.reduce((s, p) => s + p.x, 0) / n;
        const cyC = verts.reduce((s, p) => s + p.y, 0) / n;
        const outBis = [], sinHalf = [];
        for (let i = 0; i < n; i++) {
          const pPrev = verts[(i - 1 + n) % n], pCur = verts[i], pNext = verts[(i + 1) % n];
          const epx = pCur.x - pPrev.x, epy = pCur.y - pPrev.y;
          const enx = pNext.x - pCur.x, eny = pNext.y - pCur.y;
          const el1 = Math.hypot(epx, epy) || 1, el2 = Math.hypot(enx, eny) || 1;
          let bx = epx / el1 - enx / el2, by = epy / el1 - eny / el2;
          const bl = Math.hypot(bx, by) || 1;
          bx /= bl; by /= bl;
          if ((pCur.x - cxC) * bx + (pCur.y - cyC) * by < 0) { bx = -bx; by = -by; }
          outBis.push({ x: bx, y: by });
          const v1x = pPrev.x - pCur.x, v1y = pPrev.y - pCur.y;
          const v2x = pNext.x - pCur.x, v2y = pNext.y - pCur.y;
          const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
          let sh = 1;
          if (l1 > 1e-6 && l2 > 1e-6) {
            const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
            sh = Math.sin(Math.acos(dot) / 2);
          }
          sinHalf.push(Math.max(sh, 1e-6));
        }
        const offsetPts = (sign, dist) => verts.map((p, i) => ({
          x: p.x + sign * outBis[i].x * dist / sinHalf[i],
          y: p.y + sign * outBis[i].y * dist / sinHalf[i],
        }));
        const outerPts = verts;
        const innerPts = offsetPts(-1, wScene);
        const _wMid0 = { x: (outerPts[0].x + outerPts[1].x + innerPts[0].x + innerPts[1].x) / 4, y: (outerPts[0].y + outerPts[1].y + innerPts[0].y + innerPts[1].y) / 4 };
        group.userData.labels.push({ pos: [_wMid0.x, 0.5, -_wMid0.y], text: String(Math.round(Number(width) || 0)) });
        const crO = rounded ? cr : 0;
        const crI = rounded ? Math.max(cr - wScene, 0) : 0;
        const frameShape = (outer, inner, cO = 0, cI = 0) => {
          const s = fillRoundedPath(new THREE.Shape(), outer, n, cO);
          const h = fillRoundedPath(new THREE.Path(), inner, n, cI);
          s.holes.push(h);
          return s;
        };
        const body = new THREE.Mesh(new THREE.ExtrudeGeometry(frameShape(outerPts, innerPts, crO, crI), { depth: hScene, bevelEnabled: false }), bodyMat);
        body.rotation.x = -Math.PI / 2;
        body.position.y = -hScene / 2;
        group.add(body);
        const mkLightFrame = (sy, y) => {
          const lo = outerPts.map((p) => ({ x: p.x * sy, y: p.y * sy }));
          const li = innerPts.map((p) => ({ x: p.x * sy, y: p.y * sy }));
          const m = new THREE.Mesh(new THREE.ExtrudeGeometry(frameShape(lo, li, crO * sy, crI * sy), { depth: 1.4, bevelEnabled: false }), lightMat);
          m.rotation.x = -Math.PI / 2;
          m.position.y = y;
          group.add(m);
        };
        const mkSideBand = (outline, yCenter, cOut) => {
          const bandW = 2.5;
          const ro = outline.map((p, i) => ({ x: p.x + outBis[i].x * (bandW / 2) / sinHalf[i], y: p.y + outBis[i].y * (bandW / 2) / sinHalf[i] }));
          const ri = outline.map((p, i) => ({ x: p.x - outBis[i].x * (bandW / 2) / sinHalf[i], y: p.y - outBis[i].y * (bandW / 2) / sinHalf[i] }));
          const s = frameShape(ro, ri, cOut, Math.max(cOut - bandW, 0));
          const bandH = hScene * 0.8;
          const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: bandH, bevelEnabled: false }), lightMat);
          m.rotation.x = -Math.PI / 2;
          m.position.y = yCenter - bandH / 2;
          group.add(m);
        };
        if (ld === "down") mkLightFrame(0.82, -hScene / 2 - 0.7);
        else if (ld === "down_up") { mkLightFrame(0.82, -hScene / 2 - 0.7); mkLightFrame(0.82, hScene / 2 + 0.7); }
        else if (ld === "side_in") mkSideBand(innerPts, 0, crI);
        else if (ld === "side_out") mkSideBand(outerPts, 0, crO);
      }
    }
  } else if (t === "snake") {
    const sn = buildSnakePath(sides, angles);
    const pts2D = sn.pts;
    const segBounds = sn.segBounds;
    const n = pts2D.length;
    if (n >= 2) {
      const xs = pts2D.map((p) => p.x), ys = pts2D.map((p) => p.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs);
      const minY = Math.min(...ys), maxY = Math.max(...ys);
      const bw = Math.max(maxX - minX, 1), bh = Math.max(maxY - minY, 1);
      const scale = 200 / Math.max(bw, bh);
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
      const wScene = Math.max(Number(width) * scale, 0) || 7;
      const hScene = Math.max(Number(height) * scale, 0) || 7;
      const stripW = Math.max(wScene * 0.45, 1.5);
      const tans = [];
      for (let i = 0; i < n; i++) {
        let tx, ty;
        if (i === 0) { tx = pts2D[1].x - pts2D[0].x; ty = pts2D[1].y - pts2D[0].y; }
        else if (i === n - 1) { tx = pts2D[n - 1].x - pts2D[n - 2].x; ty = pts2D[n - 1].y - pts2D[n - 2].y; }
        else { tx = pts2D[i + 1].x - pts2D[i - 1].x; ty = pts2D[i + 1].y - pts2D[i - 1].y; }
        const tl = Math.hypot(tx, ty) || 1;
        tans.push({ nx: -(ty / tl), ny: tx / tl });
      }
      const sp = pts2D.map((p) => ({ x: (p.x - cx) * scale, y: (p.y - cy) * scale }));
      const halfW = wScene / 2;
      const makeShape = (hw) => {
        const outer = sp.map((p, i) => ({ x: p.x + tans[i].nx * hw, y: p.y + tans[i].ny * hw }));
        const inner = sp.map((p, i) => ({ x: p.x - tans[i].nx * hw, y: p.y - tans[i].ny * hw }));
        const s = new THREE.Shape();
        s.moveTo(outer[0].x, outer[0].y);
        for (let i = 1; i < n; i++) s.lineTo(outer[i].x, outer[i].y);
        for (let i = n - 1; i >= 0; i--) s.lineTo(inner[i].x, inner[i].y);
        s.closePath();
        return s;
      };
      const body = new THREE.Mesh(new THREE.ExtrudeGeometry(makeShape(halfW), { depth: hScene, bevelEnabled: false }), bodyMat);
      body.rotation.x = -Math.PI / 2;
      body.position.y = -hScene / 2;
      group.add(body);
      const stripH = 1.4;
      const mkFlatStrip = (y) => {
        const m = new THREE.Mesh(new THREE.ExtrudeGeometry(makeShape(stripW / 2), { depth: stripH, bevelEnabled: false }), lightMat);
        m.rotation.x = -Math.PI / 2;
        m.position.y = y;
        group.add(m);
      };
      const mkSideStrip = (sign) => {
        const o = sp.map((p, i) => ({ x: p.x + tans[i].nx * sign * halfW, y: p.y + tans[i].ny * sign * halfW }));
        const ii = sp.map((p, i) => ({ x: p.x + tans[i].nx * sign * Math.max(halfW - 2.5, 0), y: p.y + tans[i].ny * sign * Math.max(halfW - 2.5, 0) }));
        const s = new THREE.Shape();
        s.moveTo(o[0].x, o[0].y);
        for (let i = 1; i < n; i++) s.lineTo(o[i].x, o[i].y);
        for (let i = n - 1; i >= 0; i--) s.lineTo(ii[i].x, ii[i].y);
        s.closePath();
        const bandH = hScene * 0.8;
        const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: bandH, bevelEnabled: false }), lightMat);
        m.rotation.x = -Math.PI / 2;
        m.position.y = -bandH / 2;
        group.add(m);
      };
      if (ld === "down") mkFlatStrip(-hScene / 2 - stripH / 2);
      else if (ld === "down_up") { mkFlatStrip(-hScene / 2 - stripH / 2); mkFlatStrip(hScene / 2); }
      else if (ld === "side_in") mkSideStrip(-1);
      else if (ld === "side_out") mkSideStrip(1);
      group.userData.labels = [];
      const pts3D = sp.map((p) => new THREE.Vector3(p.x, 0, p.y));
      for (const sb of segBounds) {
        const a = pts3D[sb.startIdx], b = pts3D[sb.endIdx];
        const segLen = a.distanceTo(b);
        if (segLen < 0.1) continue;
        const mid = a.clone().add(b).multiplyScalar(0.5);
        const dx = (b.x - a.x) / segLen, dz = (b.z - a.z) / segLen;
        let ox = dz, oz = -dx;
        const dot = mid.x * ox + mid.z * oz;
        if (Math.abs(dot) < 0.001) { ox = 0; oz = 1; }
        else if (dot < 0) { ox = -ox; oz = -oz; }
        group.userData.labels.push({ pos: [mid.x + ox * 14, 0.5, mid.z + oz * 14], text: String(Math.round(sb.arcLen)) });
      }
    }
  } else if (t === "zigzag") {
    const sidesArr = Array.isArray(sides) ? sides : [];
    const anglesArr = Array.isArray(angles) ? angles : [];
    const pts2D = buildPath(sidesArr, anglesArr);
    const n = pts2D.length;
    if (n >= 2) {
      const xs = pts2D.map((p) => p.x), ys = pts2D.map((p) => p.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs);
      const minY = Math.min(...ys), maxY = Math.max(...ys);
      const bw = Math.max(maxX - minX, 1), bh = Math.max(maxY - minY, 1);
      const scale = 200 / Math.max(bw, bh);
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
      const wScene = Math.max(Number(width) * scale, 0) || 7;
      const hScene = Math.max(Number(height) * scale, 0) || 7;
      const stripW = Math.max(wScene * 0.45, 1.5);
      const sp = pts2D.map((p) => ({ x: (p.x - cx) * scale, y: (p.y - cy) * scale }));
      const tans = [];
      for (let i = 0; i < n; i++) {
        let tx, ty;
        if (i === 0) { tx = sp[1].x - sp[0].x; ty = sp[1].y - sp[0].y; }
        else if (i === n - 1) { tx = sp[n - 1].x - sp[n - 2].x; ty = sp[n - 1].y - sp[n - 2].y; }
        else { tx = sp[i + 1].x - sp[i - 1].x; ty = sp[i + 1].y - sp[i - 1].y; }
        const tl = Math.hypot(tx, ty) || 1;
        tans.push({ nx: -(ty / tl), ny: tx / tl });
      }
      const halfW = wScene / 2;
      const makeShape = (hw) => {
        const outer = sp.map((p, i) => ({ x: p.x + tans[i].nx * hw, y: p.y + tans[i].ny * hw }));
        const inner = sp.map((p, i) => ({ x: p.x - tans[i].nx * hw, y: p.y - tans[i].ny * hw }));
        const s = new THREE.Shape();
        s.moveTo(outer[0].x, outer[0].y);
        for (let i = 1; i < n; i++) s.lineTo(outer[i].x, outer[i].y);
        for (let i = n - 1; i >= 0; i--) s.lineTo(inner[i].x, inner[i].y);
        s.closePath();
        return s;
      };
      const body = new THREE.Mesh(new THREE.ExtrudeGeometry(makeShape(halfW), { depth: hScene, bevelEnabled: false }), bodyMat);
      body.rotation.x = -Math.PI / 2;
      body.position.y = -hScene / 2;
      group.add(body);
      const stripH = 1.4;
      const mkFlatStrip = (y) => {
        const m = new THREE.Mesh(new THREE.ExtrudeGeometry(makeShape(stripW / 2), { depth: stripH, bevelEnabled: false }), lightMat);
        m.rotation.x = -Math.PI / 2;
        m.position.y = y;
        group.add(m);
      };
      const mkSideStrip = (sign) => {
        const o = sp.map((p, i) => ({ x: p.x + tans[i].nx * sign * halfW, y: p.y + tans[i].ny * sign * halfW }));
        const ii = sp.map((p, i) => ({ x: p.x + tans[i].nx * sign * Math.max(halfW - 2.5, 0), y: p.y + tans[i].ny * sign * Math.max(halfW - 2.5, 0) }));
        const s = new THREE.Shape();
        s.moveTo(o[0].x, o[0].y);
        for (let i = 1; i < n; i++) s.lineTo(o[i].x, o[i].y);
        for (let i = n - 1; i >= 0; i--) s.lineTo(ii[i].x, ii[i].y);
        s.closePath();
        const bandH = hScene * 0.8;
        const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: bandH, bevelEnabled: false }), lightMat);
        m.rotation.x = -Math.PI / 2;
        m.position.y = -bandH / 2;
        group.add(m);
      };
      if (ld === "down") mkFlatStrip(-hScene / 2 - stripH / 2);
      else if (ld === "down_up") { mkFlatStrip(-hScene / 2 - stripH / 2); mkFlatStrip(hScene / 2); }
      else if (ld === "side_in") mkSideStrip(-1);
      else if (ld === "side_out") mkSideStrip(1);
      group.userData.labels = [];
      for (let i = 0; i < n - 1; i++) {
        const a = sp[i], b = sp[i + 1];
        const segLen = Math.hypot(b.x - a.x, b.y - a.y);
        if (segLen < 0.1) continue;
        const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const dx = (b.x - a.x) / segLen, dz = (b.y - a.y) / segLen;
        let ox = dz, oz = -dx;
        const dot = mid.x * ox + mid.y * oz;
        if (Math.abs(dot) < 0.001) { ox = 0; oz = 1; }
        else if (dot < 0) { ox = -ox; oz = -oz; }
        group.userData.labels.push({ pos: [mid.x + ox * 14, 0.5, -(mid.y + oz * 14)], text: String(Math.round(Number(sidesArr[i]) || 0)) });
      }
    }
  } else {
    let pts2D;
    if (t === "linear") {
      pts2D = [{ x: 0, y: 0 }, { x: Number(length) || 0, y: 0 }];
    } else {
      pts2D = buildPath(sides, angles);
    }
    const xs = pts2D.map((p) => p.x), ys = pts2D.map((p) => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const bw = Math.max(maxX - minX, 1), bh = Math.max(maxY - minY, 1);
    const scale = 200 / Math.max(bw, bh);
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const pts = pts2D.map((p) => new THREE.Vector3((p.x - cx) * scale, 0, (p.y - cy) * scale));
    const wScene = Math.max(Number(width) * scale, 0) || 7;
    const hScene = Math.max(Number(height) * scale, 0) || 7;
    const stripW = Math.max(wScene * 0.45, 1.5);
    group.userData.labels = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const segLen = a.distanceTo(b);
      if (segLen < 0.1) continue;
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const dx = (b.x - a.x) / segLen, dz = (b.z - a.z) / segLen;
      const ang = Math.atan2(dz, dx);
      const body = new THREE.Mesh(new THREE.BoxGeometry(segLen, hScene, wScene), bodyMat);
      body.position.copy(mid);
      body.rotation.y = -ang;
      group.add(body);
      let ox = dz, oz = -dx;
      const dot = mid.x * ox + mid.z * oz;
      if (Math.abs(dot) < 0.001) { ox = 0; oz = 1; }
      else if (dot < 0) { ox = -ox; oz = -oz; }
      const _labLen = (t === "linear") ? Math.round(Number(length) || 0) : Math.round(Number(sides[i]) || 0);
      group.userData.labels.push({ pos: [mid.x + ox * 14, 0.5, mid.z + oz * 14], text: String(_labLen) });
      const stripGeo = new THREE.BoxGeometry(segLen, 1.2, stripW);
      if (ld === "down") addStrip(stripGeo, mid.clone().add(new THREE.Vector3(0, -4, 0)), -ang);
      else if (ld === "down_up") { addStrip(stripGeo, mid.clone().add(new THREE.Vector3(0, -4, 0)), -ang); addStrip(stripGeo, mid.clone().add(new THREE.Vector3(0, 4, 0)), -ang); }
      else if (ld === "side_in") addStrip(stripGeo, mid.clone().add(new THREE.Vector3(-ox, 0, -oz).multiplyScalar(4)), -ang);
      else if (ld === "side_out") addStrip(stripGeo, mid.clone().add(new THREE.Vector3(ox, 0, oz).multiplyScalar(4)), -ang);
    }
  }
  return group;
}