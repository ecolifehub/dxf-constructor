import React from "react";
import { Button } from "@/components/ui/button";
import { tr } from "@/lib/i18n";

const W = 26;
const H = 18;
const PAD = 1.5;

// Мини-схема: контур объекта + линия реза на выбранной стороне.
function SideIcon({ axis, side }) {
  const frac = side === "center" ? 0.5 : side === "left" || side === "top" ? 0.2 : 0.8;
  const pos = PAD + frac * ((axis === "x" ? W : H) - 2 * PAD);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="shrink-0">
      <rect x={PAD} y={PAD} width={W - 2 * PAD} height={H - 2 * PAD} rx={2} fill="#fafafa" stroke="#a1a1aa" strokeWidth={1} />
      {axis === "x" ? (
        <line x1={pos} y1={PAD} x2={pos} y2={H - PAD} stroke="#2563eb" strokeWidth={1.5} />
      ) : (
        <line x1={PAD} y1={pos} x2={W - PAD} y2={pos} stroke="#2563eb" strokeWidth={1.5} />
      )}
    </svg>
  );
}

const LABELS = {
  top: tr("Сверху"), center: tr("Центр"), bottom: tr("Снизу"),
  left: tr("Слева"), right: tr("Справа"),
};

const GROUPS = [
  { label: tr("Горизонтальная линия"), axis: "y", sides: ["top", "center", "bottom"] },
  { label: tr("Вертикальная линия"), axis: "x", sides: ["left", "center", "right"] },
];

export default function SplitLineButtons({ onAdd }) {
  return (
    <div className="space-y-2">
      {GROUPS.map((g) => (
        <div key={g.axis} className="space-y-1">
          <span className="text-[11px] text-muted-foreground">{g.label}</span>
          <div className="grid grid-cols-3 gap-1.5">
            {g.sides.map((side) => (
              <Button
                key={side}
                size="sm"
                variant="outline"
                className="h-9 text-xs gap-1.5 px-1 justify-center"
                onClick={() => onAdd(g.axis, side)}
              >
                <SideIcon axis={g.axis} side={side} />
                {LABELS[side]}
              </Button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}