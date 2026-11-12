import React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { tr } from "@/lib/i18n";

// Один блок «Отверстия»: вдоль контура и у линий реза (бывшая «оптимизация»).
// Диаметр общий для обоих видов.
function Field({ label, title, value, onChange, small }) {
  return (
    <div className="min-w-0 space-y-0.5" title={title}>
      <Label className="block truncate text-[11px] text-muted-foreground">{label}</Label>
      <Input type="number" min={0} className={small ? "h-7 px-2 text-xs" : "h-8 px-2"} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export default function HoleSettings({ es, set, split, idPrefix = "holes", small = false }) {
  const contour = !!es.addHoles;
  const atCuts = !!es.optimizeHoles;
  const text = small ? "text-xs" : "text-sm";
  const diameter = (
    <Field small={small} label={tr("Ø, мм")} title={tr("Диаметр отверстий")} value={es.diameter} onChange={(v) => set({ diameter: v })} />
  );
  return (
    <div className="space-y-2">
      <div className={`${text} font-medium`}>{tr("Отверстия")}</div>

      <div className="flex items-center gap-2">
        <Checkbox id={`${idPrefix}-contour`} checked={contour} onCheckedChange={(v) => set({ addHoles: v === true })} />
        <Label htmlFor={`${idPrefix}-contour`} className={`${text} cursor-pointer`}>{tr("Вдоль контура")}</Label>
      </div>
      {contour && (
        <div className="grid grid-cols-3 gap-2 pl-6">
          <Field small={small} label={tr("От края, мм")} title={tr("От края контура до центра отверстия")} value={es.edgeOffset} onChange={(v) => set({ edgeOffset: v })} />
          <Field small={small} label={tr("Шаг, мм")} title={tr("Расстояние между центрами отверстий")} value={es.step} onChange={(v) => set({ step: v })} />
          {diameter}
        </div>
      )}

      <div className="flex items-center gap-2">
        <Checkbox id={`${idPrefix}-cuts`} checked={atCuts} onCheckedChange={(v) => set({ optimizeHoles: v === true })} />
        <Label htmlFor={`${idPrefix}-cuts`} className={`${text} cursor-pointer`}>{tr("У линий реза")}</Label>
      </div>
      {atCuts && (
        <div className="space-y-1.5 pl-6">
          <div className="grid grid-cols-3 gap-2">
            <Field
              small={small} label={tr("Отступ, мм")}
              title={tr("Новые отверстия: от линии реза и от конца реза до центра отверстия")}
              value={es.optAddInset} onChange={(v) => set({ optAddInset: v })}
            />
            <Field
              small={small} label={tr("Зазор, мм")}
              title={tr("Отверстия, край которых ближе этого к линии реза, убираются")}
              value={es.optEdgeMargin} onChange={(v) => set({ optEdgeMargin: v })}
            />
            {!contour && diameter}
          </div>
          <p className="text-[11px] leading-snug text-muted-foreground">
            {split
              ? tr("По 2 отверстия у концов каждого реза; отверстия ближе зазора к резу убираются.")
              : tr("Работает при «Разделить на части».")}
          </p>
        </div>
      )}
    </div>
  );
}
