import * as THREE from 'three';
import { DEFAULT_FIGURE_COLOR_HEX } from '@/lib/figureColors';
import { tessellateContour } from '@/lib/contourArcs';

// thickness > 0 — деталь выдавливается на толщину листа (мм), иначе плоская.
export function buildCustomContourGroup(contour, color, thickness = 0) {
  const T = Number(thickness) > 0 ? Number(thickness) : 0;
  const group = new THREE.Group();
  const trace = (path, points) => {
    points.forEach((p, i) => i ? path.lineTo(p.x, -p.y) : path.moveTo(p.x, -p.y));
    path.closePath();
    return path;
  };
  for (const region of contour?.polygons || []) {
    const outer = tessellateContour(region.outer || []);
    if (outer.length < 3) continue;
    const shape = trace(new THREE.Shape(), outer);
    shape.holes = (region.holes || [])
      .map((ring) => tessellateContour(ring || []))
      .filter((ring) => ring.length >= 3)
      .map((ring) => trace(new THREE.Path(), ring));
    const mesh = T
      ? new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: false, curveSegments: 1 }), new THREE.MeshStandardMaterial({ color: color ?? DEFAULT_FIGURE_COLOR_HEX, metalness: 0, roughness: 0.85 }))
      : new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: color ?? DEFAULT_FIGURE_COLOR_HEX, side: THREE.DoubleSide }));
    mesh.rotation.x = -Math.PI / 2;
    if (T) mesh.position.y = -T / 2;
    group.add(mesh);
  }
  group.userData.labels = [];
  return group;
}