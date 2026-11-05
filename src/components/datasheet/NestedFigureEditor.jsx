import React from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { tr } from "@/lib/i18n";

export default function NestedFigureEditor({ figure, onUpdate, onDelete }) {
  if (!figure?.nestingGroup) return null;
  const transform = figure.transform || {};
  const field = (key) => <Input type="number" className="h-8" value={Number(transform[key]) || 0} onChange={(e) => onUpdate({ [key]: Number(e.target.value) || 0 })} />;
  return <div className="mb-4 pb-3 border-b border-zinc-200 space-y-2">
    <div className="flex items-center justify-between"><div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">{tr("Деталь раскладки")}</div><Button type="button" size="sm" variant="ghost" className="h-7 text-destructive" onClick={onDelete}><Trash2 className="w-3.5 h-3.5" />{tr("Удалить")}</Button></div>
    <div className="grid grid-cols-3 gap-2"><div className="space-y-1"><Label className="text-[11px] text-muted-foreground">{tr("X, мм")}</Label>{field('offsetX')}</div><div className="space-y-1"><Label className="text-[11px] text-muted-foreground">{tr("Y, мм")}</Label>{field('offsetY')}</div><div className="space-y-1"><Label className="text-[11px] text-muted-foreground">{tr("Угол, °")}</Label>{field('angle')}</div></div>
  </div>;
}