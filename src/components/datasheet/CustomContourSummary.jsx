import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { tr } from "@/lib/i18n";
import { tessellateContour } from "@/lib/contourArcs";

export default function CustomContourSummary({ data, onChange }) {
  const polygons = data.custom_contour?.polygons || [];
  // Дуги (bulge) учитываются: у полукруга высота — радиус, а не ноль.
  const pts = polygons.flatMap((p) => tessellateContour(p.outer || []));
  const bounds = pts.reduce((b, p) => ({ minX: Math.min(b.minX, p.x), maxX: Math.max(b.maxX, p.x), minY: Math.min(b.minY, p.y), maxY: Math.max(b.maxY, p.y) }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
  const size = pts.length ? tr("{0} × {1} мм", (bounds.maxX - bounds.minX).toFixed(1), (bounds.maxY - bounds.minY).toFixed(1)) : '—';
  return <div className="space-y-3">
    <div className="space-y-1"><Label className="text-xs text-muted-foreground">{tr("Название контура")}</Label><Input value={data.model || ''} onChange={(e) => onChange((prev) => ({ ...prev, model: e.target.value, name: e.target.value }))} /></div>
    <div className="rounded-md border border-border bg-muted p-3 text-xs space-y-1">
      <div className="font-medium">{size}</div>
      <div className="text-muted-foreground">{tr("Областей материала:")} {polygons.length} {tr("· Вырезов:")} {polygons.reduce((n, p) => n + (p.holes || []).length, 0)}</div>
      <p className="text-muted-foreground">{tr("Контур зафиксирован при создании или импорте. Отверстия и разрезы настраиваются справа; экспортируются все фигуры, а с галочкой «Только выделенное» — только выделенные.")}</p>
    </div>
  </div>;
}