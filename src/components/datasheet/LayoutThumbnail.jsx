import React, { useMemo } from "react";
import { DEFAULT_FIGURE_COLOR } from "@/lib/figureColors";
import { getContours } from "@/lib/dxfHoles";

function circleToPts(cx, cy, r, steps = 64) {
  const pts = [];
  for (let i = 0; i < steps; i++) {
    const a = (2 * Math.PI * i) / steps;
    pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return pts;
}

function contourPoints(c) {
  if (c.kind === "circle") return circleToPts(c.cx, c.cy, c.r);
  return (c.points || []).map((p) => ({ x: p.x, y: p.y }));
}

function transformPts(pts, t) {
  const ang = ((Number(t?.angle) || 0) * Math.PI) / 180;
  const cos = Math.cos(ang), sin = Math.sin(ang);
  const ox = Number(t?.offsetX) || 0, oy = Number(t?.offsetY) || 0;
  return pts.map((p) => ({
    x: p.x * cos - p.y * sin + ox,
    y: p.x * sin + p.y * cos + oy,
  }));
}

export default function LayoutThumbnail({ figures, workPlane, activeIndex }) {
  const { paths, viewBox } = useMemo(() => {
    const wpW = Number(workPlane?.width) || 0;
    const wpH = Number(workPlane?.height) || 0;
    const figPaths = [];
    const allPts = [];

    // work plane corners
    if (wpW > 0 && wpH > 0) {
      const corners = [
        { x: -wpW / 2, y: -wpH / 2 }, { x: wpW / 2, y: -wpH / 2 },
        { x: wpW / 2, y: wpH / 2 }, { x: -wpW / 2, y: wpH / 2 },
      ];
      allPts.push(...corners);
    }

    figures.forEach((fig, i) => {
      const contours = getContours(fig.data || {});
      const color = fig.color || (i === activeIndex ? "#2563eb" : DEFAULT_FIGURE_COLOR);
      contours.forEach((c) => {
        const raw = contourPoints(c);
        if (!raw.length) return;
        const pts = transformPts(raw, fig.transform);
        allPts.push(...pts);
        figPaths.push({
          pts,
          closed: c.closed !== false,
          role: c.role,
          color,
          active: i === activeIndex,
        });
      });
    });

    let minX = -10, maxX = 10, minY = -10, maxY = 10;
    if (allPts.length) {
      minX = Math.min(...allPts.map((p) => p.x));
      maxX = Math.max(...allPts.map((p) => p.x));
      minY = Math.min(...allPts.map((p) => p.y));
      maxY = Math.max(...allPts.map((p) => p.y));
    }
    const pad = Math.max((maxX - minX), (maxY - minY)) * 0.06 || 20;
    const vb = {
      x: minX - pad, y: -(maxY + pad),
      w: (maxX - minX) + pad * 2,
      h: (maxY - minY) + pad * 2,
    };
    return { paths: figPaths, viewBox: vb };
  }, [figures, workPlane, activeIndex]);

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-zinc-100">
      <svg
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-full"
      >
        {/* work plane */}
        {Number(workPlane?.width) > 0 && Number(workPlane?.height) > 0 && (
          <rect
            x={-workPlane.width / 2}
            y={-workPlane.height / 2}
            width={workPlane.width}
            height={workPlane.height}
            fill="none"
            stroke="#94a3b8"
            strokeWidth={Math.max(viewBox.w, viewBox.h) * 0.004}
            strokeDasharray={`${viewBox.w * 0.012} ${viewBox.w * 0.008}`}
          />
        )}
        {paths.map((p, i) => {
          const d = p.pts.map((pt, j) => `${j === 0 ? "M" : "L"}${pt.x},${pt.y}`).join(" ") + (p.closed ? " Z" : "");
          return (
            <path
              key={i}
              d={d}
              fill={p.role === "inner" ? "none" : (p.active ? "rgba(37,99,235,0.08)" : "rgba(0,0,0,0.03)")}
              stroke={p.color}
              strokeWidth={Math.max(viewBox.w, viewBox.h) * (p.active ? 0.006 : 0.004)}
              strokeLinejoin="round"
            />
          );
        })}
      </svg>
    </div>
  );
}