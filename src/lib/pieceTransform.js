export function pieceCentroid(piece) {
  const pts = piece.points || piece.outer;
  if (!pts || !pts.length) return { x: 0, y: 0 };
  let cx = 0, cy = 0;
  for (const p of pts) { cx += p.x; cy += p.y; }
  return { x: cx / pts.length, y: cy / pts.length };
}

export function transformPoint(p, centroid, t) {
  if (!t) return p;
  const dx = p.x - centroid.x;
  const dy = p.y - centroid.y;
  const ang = ((t.angle || 0) * Math.PI) / 180;
  const cos = Math.cos(ang), sin = Math.sin(ang);
  return {
    x: centroid.x + dx * cos - dy * sin + (t.offsetX || 0),
    y: centroid.y + dx * sin + dy * cos + (t.offsetY || 0),
  };
}

export function transformPiece(piece, t) {
  if (!t) return piece;
  const centroid = pieceCentroid(piece);
  const points = (piece.points || piece.outer || []).map((p) => transformPoint(p, centroid, t));
  const innerHoles = (piece.innerHoles || []).map((h) => h.map((p) => transformPoint(p, centroid, t)));
  const holes = (piece.holes || []).map((h) => {
    const tc = transformPoint({ x: h.cx, y: h.cy }, centroid, t);
    // Квадрат/шестигранник поворачивается вместе с деталью.
    return { ...h, cx: tc.x, cy: tc.y, ...(h.shape ? { angle: (Number(h.angle) || 0) + (Number(t.angle) || 0) } : {}) };
  });
  return { ...piece, points, innerHoles, holes };
}