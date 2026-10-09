import React from "react";

const PROFILE_STYLES = {
  rectangular: { corner: 0, diffInset: 8 },
  rounded: { corner: 10, diffInset: 10 },
  asymmetric: { corner: 2, diffInset: 8, slope: 14 },
  recessed: { corner: 0, diffInset: 6, flange: 10 },
  pendant: { corner: 8, diffInset: 8, stem: 26 },
};

function dimArrow(x1, y1, x2, y2, label, id) {
  const midX = (x1 + x2) / 2;
  const midY = (y1 + y2) / 2;
  return (
    <g stroke="hsl(var(--foreground))" strokeWidth="0.9" fill="none">
      <line x1={x1} y1={y1} x2={x2} y2={y2} markerStart={`url(#arrow-${id})`} markerEnd={`url(#arrow-${id})`} />
      <g transform={`translate(${midX} ${midY})`}>
        <rect x={-(String(label).length * 5.2 + 8)} y={-11} width={String(label).length * 10.4 + 16} height={22} rx={3} fill="hsl(var(--background))" stroke="none" />
        <text x={0} y={6} textAnchor="middle" fontSize={16} fontWeight={700} fill="#d32f2f" strokeWidth={0}>{label}</text>
      </g>
    </g>
  );
}

export default function ContourDrawing({ width_mm, height_mm, profile_type }) {
  const W = Number(width_mm) || 1;
  const H = Number(height_mm) || 1;
  const style = PROFILE_STYLES[profile_type] || PROFILE_STYLES.rectangular;

  const pad = 70;
  const availW = 460;
  const availH = 260;
  const scale = Math.min(availW / W, availH / H);
  const drawW = W * scale;
  const drawH = H * scale;
  const ox = pad + (availW - drawW) / 2;
  const oy = pad + (availH - drawH) / 2;

  const inset = style.diffInset;
  const corner = Math.min(style.corner, drawH / 2);
  let housingPath;
  if (profile_type === "asymmetric") {
    const slope = Math.min(style.slope, drawH / 2);
    housingPath = `M ${ox} ${oy + drawH} L ${ox + drawW} ${oy + slope} L ${ox + drawW} ${oy + drawH} Z`;
  } else if (profile_type === "recessed") {
    const fl = 6 * scale;
    const earH = 2 * scale;
    const wallT = 1 * scale;
    housingPath = `M ${ox} ${oy} L ${ox + drawW} ${oy} L ${ox + drawW} ${oy + drawH - earH} L ${ox + drawW + fl} ${oy + drawH - earH} L ${ox + drawW + fl} ${oy + drawH} L ${ox - fl} ${oy + drawH} L ${ox - fl} ${oy + drawH - earH} L ${ox} ${oy + drawH - earH} Z M ${ox + wallT} ${oy + wallT} L ${ox + wallT} ${oy + drawH} L ${ox + drawW - wallT} ${oy + drawH} L ${ox + drawW - wallT} ${oy + wallT} Z`;
  } else if (profile_type === "pendant") {
    const wallT = 1 * scale;
    housingPath = `M ${ox} ${oy + drawH} L ${ox} ${oy + corner} A ${corner} ${corner} 0 0 1 ${ox + corner} ${oy} L ${ox + drawW - corner} ${oy} A ${corner} ${corner} 0 0 1 ${ox + drawW} ${oy + corner} L ${ox + drawW} ${oy + drawH} Z M ${ox + wallT} ${oy + drawH} L ${ox + wallT} ${oy + wallT} L ${ox + drawW - wallT} ${oy + wallT} L ${ox + drawW - wallT} ${oy + drawH} Z`;
  } else {
    housingPath = corner > 0
      ? `M ${ox + corner} ${oy} L ${ox + drawW - corner} ${oy} A ${corner} ${corner} 0 0 1 ${ox + drawW} ${oy + corner} L ${ox + drawW} ${oy + drawH - corner} A ${corner} ${corner} 0 0 1 ${ox + drawW - corner} ${oy + drawH} L ${ox + corner} ${oy + drawH} A ${corner} ${corner} 0 0 1 ${ox} ${oy + drawH - corner} L ${ox} ${oy + corner} A ${corner} ${corner} 0 0 1 ${ox + corner} ${oy} Z`
      : `M ${ox} ${oy} L ${ox + drawW} ${oy} L ${ox + drawW} ${oy + drawH} L ${ox} ${oy + drawH} Z`;
  }

  const diffW = drawW - inset * 2;
  const diffH = Math.min(drawH / 3, 14);
  const diffX = ox + inset;
  const diffY = oy + (drawH - diffH) / 2;

  const stemX = ox + drawW / 2;
  const stemTopY = oy - style.stem;

  return (
    <svg viewBox="0 0 600 400" className="w-full h-full" role="img" aria-label="2D контур профиля">
      <defs>
        <marker id="arrow-a" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto">
          <path d="M1,1 L7,4 L1,7" fill="none" stroke="hsl(var(--foreground))" strokeWidth="0.9" />
        </marker>
        <marker id="arrow-b" markerWidth="8" markerHeight="8" refX="4" refY="4" orient="auto-start-reverse">
          <path d="M1,1 L7,4 L1,7" fill="none" stroke="hsl(var(--foreground))" strokeWidth="0.9" />
        </marker>
        <linearGradient id="housing-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#dfe3ea" />
          <stop offset="100%" stopColor="#b6bdca" />
        </linearGradient>
        <linearGradient id="diffuser-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f4f6fb" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#e2e7f1" stopOpacity="0.8" />
        </linearGradient>
      </defs>

      <rect x="0" y="0" width="600" height="400" fill="hsl(var(--background))" />

      {profile_type === "pendant" && (
        <g stroke="#9aa3b2" strokeWidth="2">
          <line x1={stemX} y1={stemTopY} x2={stemX} y2={oy} />
          <line x1={stemX - 18} y1={stemTopY} x2={stemX + 18} y2={stemTopY} />
        </g>
      )}

      <g fill="url(#housing-grad)" stroke="#5b6473" strokeWidth={profile_type === "recessed" ? 2.6 : 1.4}>
        <path d={housingPath} fillRule="evenodd" />
      </g>

      {profile_type !== "pendant" && (
        <>
          <g fill="url(#diffuser-grad)" stroke="#aeb6c6" strokeWidth="0.8">
            <rect x={diffX} y={diffY} width={diffW} height={diffH} rx={2} />
          </g>
          <line x1={diffX + 4} y1={diffY + diffH / 2} x2={diffX + diffW - 4} y2={diffY + diffH / 2} stroke="#c9d0dd" strokeWidth="1.2" strokeDasharray="3 3" />
        </>
      )}

      {dimArrow(ox, oy + drawH + 28, ox + drawW, oy + drawH + 28, `${W} мм`, "a")}
      {dimArrow(ox - 28, oy, ox - 28, oy + drawH, `${H} мм`, "b")}
      <g stroke="#5b6473" strokeWidth="0.6">
        <line x1={ox} y1={oy + drawH} x2={ox} y2={oy + drawH + 28} />
        <line x1={ox + drawW} y1={oy + drawH} x2={ox + drawW} y2={oy + drawH + 28} />
        <line x1={ox} y1={oy} x2={ox - 28} y2={oy} />
        <line x1={ox} y1={oy + drawH} x2={ox - 28} y2={oy + drawH} />
      </g>
    </svg>
  );
}