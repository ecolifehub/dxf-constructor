import React from 'react';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';

export default function DxfImportReport({ result, workPlane, expand, onExpand }) {
  const polygons = result.custom_contour.polygons;
  const oversized = result.width > workPlane.width || result.height > workPlane.height;
  return <div className="space-y-2 rounded-md border border-border bg-muted p-3 text-xs">
    <div className="font-medium">Размер: {result.width.toFixed(2)} × {result.height.toFixed(2)} мм</div>
    <div>Областей: {polygons.length} · Вырезов: {polygons.reduce((sum, p) => sum + p.holes.length, 0)} · Точек: {result.points}</div>
    {result.assumedUnits && <p className="text-muted-foreground">Единицы в файле не указаны: принято 1 единица = 1 мм.</p>}
    {result.skipped && <p className="text-muted-foreground">Не импортируются подписи, размеры, штриховки и объекты листа: {result.skipped}.</p>}
    {result.pens?.length > 1 && <p className="text-muted-foreground">Перья в файле: {result.pens.join(', ')}. Можно оставить только одно перо.</p>}
    {oversized && <div className="space-y-2"><p>Чертёж больше текущей площадки.</p><div className="flex items-center gap-2"><Checkbox id="expand-dxf-plane" checked={expand} onCheckedChange={(v) => onExpand(v === true)} /><Label htmlFor="expand-dxf-plane" className="text-xs">Увеличить площадку под чертёж</Label></div></div>}
  </div>;
}