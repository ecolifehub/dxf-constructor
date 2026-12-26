import React from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { tr } from "@/lib/i18n";

export default function DxfImportReport({ result, workPlane, expand, onExpand }) {
  const polygons = result.custom_contour?.polygons || [];
  const oversized = result.width > workPlane.width || result.height > workPlane.height;
  return <div className="space-y-2 rounded-md border border-border bg-muted p-3 text-xs">
    <div className="font-medium">{tr("Размер:")} {result.width.toFixed(2)} × {result.height.toFixed(2)} {tr("мм")}</div>
    {result.open ? (
      <div className="space-y-1 rounded border border-amber-300 bg-amber-50 p-2 text-amber-900">
        <div className="font-medium">{tr("Незамкнутых контуров: {0} (всего объектов: {1})", result.openCount, result.drawPaths.length)}</div>
        {result.reason && <p className="text-amber-800/80">{result.reason}</p>}
        <p>{tr("Чертёж откроется в «Рисовании» как есть, дуги останутся дугами. Замкните контуры инструментом «Замкнуть и сгладить».")}</p>
      </div>
    ) : (
      <div>{tr("Областей:")} {polygons.length} {tr("· Вырезов:")} {polygons.reduce((sum, p) => sum + p.holes.length, 0)} {tr("· Точек:")} {result.points}</div>
    )}
    {result.assumedUnits && <p className="text-muted-foreground">{tr("Единицы в файле не указаны: принято 1 единица = 1 мм.")}</p>}
    {!result.assumedUnits && Math.abs(result.scale - 1) > 1e-9 && !result.pens && <p className="text-muted-foreground">{tr("1 единица чертежа = {0} мм. Если размер неверный, выберите единицы вручную.", Number(result.scale.toFixed(4)))}</p>}
    {result.skipped && <p className="text-muted-foreground">{tr("Пропущено (надписи, размеры, штриховки, 3D, скрытое и объекты листа):")} {result.skipped}.</p>}
    {result.pens?.length > 1 && <p className="text-muted-foreground">{tr("Перья в файле:")} {result.pens.join(', ')}{tr(". Можно оставить только одно перо.")}</p>}
    {oversized && <div className="space-y-2"><p>{tr("Чертёж больше текущей площадки.")}</p><div className="flex items-center gap-2"><Checkbox id="expand-dxf-plane" checked={expand} onCheckedChange={(v) => onExpand(v === true)} /><Label htmlFor="expand-dxf-plane" className="text-xs">{tr("Увеличить площадку под чертёж")}</Label></div></div>}
  </div>;
}