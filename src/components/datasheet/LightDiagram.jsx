import React from "react";

function curvePoints(halfAngle, R, cx, cy) {
  const sigma = Math.max(halfAngle, 1) / Math.sqrt(Math.log(2));
  const pts = [];
  for (let a = -90; a <= 90; a += 1.5) {
    const r = Math.exp(-Math.pow(Math.abs(a) / sigma, 2)) * R;
    const rad = (a * Math.PI) / 180;
    pts.push(`${(cx + r * Math.sin(rad)).toFixed(1)},${(cy + r * Math.cos(rad)).toFixed(1)}`);
  }
  return pts.join(" ");
}

export default function LightDiagram({ beam_angle, width = 360, height = 360 }) {
  const cx = width / 2;
  const cy = height / 2;
  const R = Math.min(width, height) / 2 - 26;
  const beam = Number(beam_angle) || 120;
  const transverse = beam / 2;
  const longitudinal = Math.min(beam * 1.6, 160) / 2;

  const rings = [0.25, 0.5, 0.75, 1];
  const spokes = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-full" role="img" aria-label="Light distribution">
      <rect x="0" y="0" width={width} height={height} fill="hsl(var(--background))" />
      {rings.map((f) => (
        <circle key={f} cx={cx} cy={cy} r={R * f} fill="none" stroke="#d4d8e0" strokeWidth="0.7" />
      ))}
      {spokes.map((s) => {
        const rad = (s * Math.PI) / 180;
        return (
          <line key={s} x1={cx} y1={cy} x2={cx + R * Math.sin(rad)} y2={cy + R * Math.cos(rad)} stroke="#d4d8e0" strokeWidth="0.7" />
        );
      })}
      <polyline points={curvePoints(longitudinal, R, cx, cy)} fill="rgba(245,158,11,0.10)" stroke="#f59e0b" strokeWidth="1.4" />
      <polyline points={curvePoints(transverse, R, cx, cy)} fill="rgba(37,99,235,0.12)" stroke="#2563eb" strokeWidth="1.6" />
      <text x={cx} y={cy + R + 16} textAnchor="middle" fontSize="9" fill="#9aa0aa">0°</text>
      <text x={cx + R + 8} y={cy + 3} fontSize="9" fill="#9aa0aa">90°</text>
      <text x={cx - R - 14} y={cy + 3} textAnchor="middle" fontSize="9" fill="#9aa0aa">270°</text>
      <text x={cx} y={cy - R - 6} textAnchor="middle" fontSize="9" fill="#9aa0aa">180°</text>
    </svg>
  );
}