import React, { useEffect, useState } from "react";
import { Ruler } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { evalNumber } from "@/lib/calc";
import { tr } from "@/lib/i18n";

// Размер листа на телефоне — в верхней панели. «Авто»: лист подстраивается под модель
// (габарит всех фигур + поля), иначе Ш × В задаются явно.
export default function MobilePlaneSize({ plane, auto, onAuto, onSize }) {
  const [open, setOpen] = useState(false);
  const [w, setW] = useState(String(plane.width));
  const [h, setH] = useState(String(plane.height));
  useEffect(() => { setW(String(plane.width)); setH(String(plane.height)); }, [plane.width, plane.height, open]);
  const apply = () => {
    const nw = evalNumber(w), nh = evalNumber(h);
    if (!(nw > 0 && nh > 0 && nw <= 100000 && nh <= 100000)) { setW(String(plane.width)); setH(String(plane.height)); return; }
    onSize({ width: Math.round(nw * 100) / 100, height: Math.round(nh * 100) / 100 });
  };
  const field = (label, value, set) => (
    <label className="flex min-w-0 flex-1 flex-col gap-0.5 text-[11px] text-zinc-500">
      {label}
      <input
        value={value}
        inputMode="decimal"
        onChange={(e) => set(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
        className="w-full rounded border border-zinc-300 px-2 py-1.5 text-right font-mono text-base text-zinc-900 focus:border-blue-600 focus:outline-none"
      />
    </label>
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={tr("Размер листа")} className="flex h-9 shrink-0 items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 px-1.5 text-[11px] font-medium leading-none text-zinc-700 active:bg-zinc-100">
          <Ruler className="h-3.5 w-3.5 text-zinc-400" />
          <span className="flex flex-col items-end font-mono leading-[1.1]"><span>{Math.round(plane.width)}</span><span>{Math.round(plane.height)}</span></span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 space-y-3 p-3">
        <div className="text-sm font-semibold text-zinc-900">{tr("Размер листа, мм")}</div>
        <label className="flex items-center gap-2 text-sm text-zinc-700">
          <input type="checkbox" checked={auto} onChange={(e) => onAuto(e.target.checked)} className="h-4 w-4" />
          {tr("Авто: по размеру модели")}
        </label>
        <div className="flex gap-2">
          {field(tr("Ширина"), w, setW)}
          {field(tr("Высота"), h, setH)}
        </div>
        <p className="text-[11px] leading-snug text-zinc-500">{auto ? tr("Лист подгоняется под фигуры. Введите размер — авто выключится.") : tr("Размер задан вручную.")}</p>
      </PopoverContent>
    </Popover>
  );
}
