import React, { useMemo, useState } from 'react';
import { LayoutGrid, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { autoNest } from '@/lib/autoNest';
import { tr } from "@/lib/i18n";

const nameOf = (figure, index) => figure.data?.model || figure.data?.name || tr("Фигура {0}", index + 1);
export default function AutoNestDialog({ figures, activeIndex, onApply }) {
  const targets = useMemo(() => figures.map((figure, index) => ({ figure, index })).filter(({ index }) => index !== activeIndex), [figures, activeIndex]);
  const [open, setOpen] = useState(false), [targetIndex, setTargetIndex] = useState(''), [gap, setGap] = useState(2), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const run = async () => {
    setBusy(true); setError('');
    try {
      await new Promise((resolve) => setTimeout(resolve, 30));
      const placements = autoNest(figures[activeIndex], figures[Number(targetIndex)], gap);
      onApply(placements, Number(targetIndex));
      setOpen(false);
    } catch (e) { setError(e.message || tr("Не удалось выполнить раскладку.")); }
    finally { setBusy(false); }
  };
  return <Dialog open={open} onOpenChange={(value) => { if (!busy) { setOpen(value); setError(''); if (value) setTargetIndex(targets[0] ? String(targets[0].index) : ''); } }}>
    <DialogTrigger asChild><Button variant="outline" className="gap-1.5" disabled={figures.length < 2}><LayoutGrid className="w-4 h-4" />{tr("Заполнить")}</Button></DialogTrigger>
    <DialogContent className="max-w-md"><DialogHeader><DialogTitle>{tr("Заполнить другой контур")}</DialogTitle><DialogDescription>{tr("Активная фигура будет автоматически размещена максимальное число раз с поворотом 0°/90°.")}</DialogDescription></DialogHeader>
      <div className="space-y-2"><Label htmlFor="nest-target">{tr("Фигура-основа")}</Label><select id="nest-target" value={targetIndex} onChange={(e) => setTargetIndex(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">{targets.map(({ figure, index }) => <option key={figure.id} value={index}>{index + 1}. {nameOf(figure, index)}</option>)}</select></div>
      <div className="space-y-2"><Label htmlFor="nest-gap">{tr("Зазор между деталями, мм")}</Label><Input id="nest-gap" type="number" min="0" value={gap} onChange={(e) => setGap(e.target.value)} /></div>
      <p className="text-xs text-muted-foreground">{tr("После раскладки каждая копия станет отдельной фигурой: её можно выбрать, перетащить, изменить угол или удалить.")}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button disabled={busy || targetIndex === ''} onClick={run}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}{busy ? tr("Раскладка…") : tr("Заполнить фигуру")}</Button>
    </DialogContent>
  </Dialog>;
}