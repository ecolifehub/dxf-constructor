import * as THREE from "three";

// Правка скопированного отрезка: длина меняется вдоль его направления,
// угол — поворотом относительно второго конца.

export function segLen(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function segAngle(a, b) {
  return ((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 360) % 360;
}

// Тянем конец вдоль отрезка — направление сохраняется, меняется длина.
export function stretchEndpoint(pivot, moved, target) {
  const dx = moved.x - pivot.x;
  const dy = moved.y - pivot.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const t = Math.max((target.x - pivot.x) * ux + (target.y - pivot.y) * uy, 5);
  return { x: pivot.x + ux * t, y: pivot.y + uy * t };
}

// Поворот относительно второго конца: длина та же, направление — на цель.
export function rotateEndpoint(pivot, length, target) {
  const dx = target.x - pivot.x;
  const dy = target.y - pivot.y;
  const len = Math.hypot(dx, dy) || 1;
  const l = Math.max(length || 0, 5);
  return { x: pivot.x + (dx / len) * l, y: pivot.y + (dy / len) * l };
}

// Конец по заданному углу (числом с макета).
export function angleEndpoint(pivot, length, angleDeg) {
  const r = (angleDeg * Math.PI) / 180;
  const l = Math.max(length || 0, 5);
  return { x: pivot.x + Math.cos(r) * l, y: pivot.y + Math.sin(r) * l };
}

// Превью копии при смещении: сам контур (или отрезок), стрелки направления
// и активные концы отрезка.
export function createOffsetPreview(parent, { count = 2, closed = true, arrows = 1, color = 0xea580c } = {}) {
  const group = new THREE.Group();
  const n = Math.max(count, 2);
  const lineMat = new THREE.LineBasicMaterial({ color });
  const geom = new THREE.BufferGeometry().setFromPoints(new Array(n).fill(0).map(() => new THREE.Vector3()));
  const line = closed ? new THREE.LineLoop(geom, lineMat) : new THREE.Line(geom, lineMat);
  group.add(line);

  const arrowMat = new THREE.LineBasicMaterial({ color });
  const coneGeom = new THREE.ConeGeometry(1.8, 5.5, 10);
  const coneMat = new THREE.MeshBasicMaterial({ color });
  const arrowItems = [];
  for (let i = 0; i < arrows; i++) {
    const l = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      arrowMat
    );
    const c = new THREE.Mesh(coneGeom, coneMat);
    c.visible = false;
    group.add(l);
    group.add(c);
    arrowItems.push({ line: l, cone: c });
  }

  const handleGeom = new THREE.SphereGeometry(3, 12, 12);
  const handleMat = new THREE.MeshBasicMaterial({ color });
  const handles = [0, 1].map(() => {
    const h = new THREE.Mesh(handleGeom, handleMat);
    h.visible = false;
    group.add(h);
    return h;
  });

  parent?.add(group);
  return { group, line, arrows: arrowItems, handles };
}

export function updateOffsetPreview(preview, { points = [], arrows = [], handles = [] } = {}) {
  if (!preview) return;
  if (points.length >= 2) {
    // setFromPoints не растит буфер: при другом числе точек (дуги копии —
    // другой радиус, другая плотность) линия обрезалась бы и петляла.
    const pos = preview.line.geometry.getAttribute("position");
    if (!pos || pos.count !== points.length) {
      preview.line.geometry.dispose();
      preview.line.geometry = new THREE.BufferGeometry().setFromPoints(points);
    } else {
      preview.line.geometry.setFromPoints(points);
      pos.needsUpdate = true;
    }
  }
  for (let i = 0; i < preview.arrows.length; i++) {
    const a = preview.arrows[i];
    const seg = arrows[i];
    if (!seg) {
      a.line.visible = false;
      a.cone.visible = false;
      continue;
    }
    a.line.visible = true;
    a.line.geometry.setFromPoints([seg.from, seg.to]);
    a.line.geometry.attributes.position.needsUpdate = true;
    const dir = new THREE.Vector3(seg.to.x - seg.from.x, 0, seg.to.z - seg.from.z);
    const len = dir.length();
    if (len < 1) {
      a.cone.visible = false;
    } else {
      a.cone.visible = true;
      a.cone.position.copy(seg.to);
      a.cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    }
  }
  for (let i = 0; i < preview.handles.length; i++) {
    const p = handles[i];
    if (!p) {
      preview.handles[i].visible = false;
      continue;
    }
    preview.handles[i].visible = true;
    preview.handles[i].position.copy(p);
  }
}

export function disposeOffsetPreview(preview, parent) {
  if (!preview) return;
  parent?.remove(preview.group);
  preview.group.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  });
}