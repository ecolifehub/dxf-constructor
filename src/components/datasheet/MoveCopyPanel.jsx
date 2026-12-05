import React, { useState } from "react";
import { Copy, Move } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { tr } from "@/lib/i18n";
import { evalNumber } from "@/lib/calc";

const num = (v) => (String(v ?? "").trim() === "" ? 0 : evalNumber(v));

// Выделенные объекты рисунка: перенос на ΔX/ΔY, копия (с переносом) и копии
// с интервалом — копия k встаёт на k·(ΔX, ΔY). Мышью: тянуть выделенные,
// с Alt — копия.
export default function MoveCopyPanel({ count, onMove, onCopy, hint }) {
  const [dx, setDx] = useState("100");
  const [dy, setDy] = useState("0");
  const [n, setN] = useState("1");
  const [error, setError] = useState("");
  if (!count) return null;
  const read = () => {
    const x = num(dx), y = num(dy), k = Math.round(num(n));
    if (!Number.isFinite(x) || !Number.isFinite(y)) { setError(tr("Введите числа")); return null; }
    if (!x && !y) { setError(tr("Задайте сдвиг по X или Y")); return null; }
    if (!(k >= 1 && k <= 500)) { setError(tr("Копий: от 1 до 500")); return null; }
    setError("");
    return { x, y, k };
  };
  const field = (label, value, set, title) => (
    <label className="min-w-0 space-y-0.5" title={title}>
      <span className="block truncate text-[11px] text-muted-foreground">{label}</span>
      <Input inputMode="decimal" className="h-8 px-2" value={value} onChange={(e) => { set(e.target.value); setError(""); }} />
    </label>
  );
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <div className="text-xs font-medium">{tr("Перемещение и копии")}</div>
        <div className="text-[11px] text-muted-foreground">{tr("выделено: {0}", count)}</div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {field(tr("ΔX, мм"), dx, setDx, tr("Сдвиг вправо (минус — влево)"))}
        {field(tr("ΔY, мм"), dy, setDy, tr("Сдвиг вверх (минус — вниз)"))}
        {field(tr("Копий"), n, setN, tr("Сколько копий: каждая следующая сдвинута ещё на ΔX, ΔY"))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => { const v = read(); if (v) onMove(v.x, v.y); }} title={tr("Сдвинуть выделенные объекты на ΔX, ΔY")}>
          <Move className="h-3.5 w-3.5" />{tr("Переместить")}
        </Button>
        <Button size="sm" className="gap-1.5" onClick={() => { const v = read(); if (v) onCopy(v.x, v.y, v.k); }} title={tr("Копии с интервалом ΔX, ΔY; оригиналы остаются")}>
          <Copy className="h-3.5 w-3.5" />{tr("Копировать")}
        </Button>
      </div>
      {error
        ? <p className="text-[11px] text-red-600">{error}</p>
        : <p className="text-[11px] leading-snug text-muted-foreground">{hint || tr("Мышью: тяните выделенные объекты; с Alt — копия на новом месте.")}</p>}
    </div>
  );
}
