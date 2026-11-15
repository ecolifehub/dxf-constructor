import React, { useMemo, useState } from 'react';
import { LayoutGrid, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { NEST_WARN_COUNT, autoNest, autoNestMulti } from '@/lib/autoNest';
import { tr } from "@/lib/i18n";
import { CalcInput } from "@/components/ui/calc-input";
import { evalNumber } from "@/lib/calc";

const nameOf = (figure, index) => figure.data?.model || figure.data?.name || tr("Фигура {0}", index + 1);

// «Заполнить»: в фигуру-основу раскладываются один или несколько макетов,
// у каждого — своё количество (пусто — сколько поместится).
export default function AutoNestDialog({ figures, activeIndex, onApply }) {
  // Копии прошлых раскладок в списке не показываются — это те же макеты.
  const all = useMemo(() => figures.map((figure, index) => ({ figure, index })).filter(({ figure }) => !figure.nestingGroup), [figures]);
  const [open, setOpen] = useState(false);
  const [targetIndex, setTargetIndex] = useState('');
  const [picked, setPicked] = useState({}); // index → { on, count }
  const [gap, setGap] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sources = all.filter(({ index }) => String(index) !== targetIndex);
  const chosen = sources.filter(({ index }) => picked[index]?.on);

  const init = () => {
    const active = figures[activeIndex] && !figures[activeIndex].nestingGroup ? activeIndex : null;
    const target = all.find(({ index }) => index !== active) || all[0];
    setTargetIndex(target ? String(target.index) : '');
    setPicked(active != null && target && active !== target.index ? { [active]: { on: true, count: '' } } : {});
    setError('');
  };
  const setItem = (index, patch) => setPicked((p) => ({ ...p, [index]: { on: false, count: '', ...p[index], ...patch } }));

  const run = async () => {
    setBusy(true); setError('');
    try {
      await new Promise((resolve) => setTimeout(resolve, 30));
      const target = figures[Number(targetIndex)];
      const items = chosen.map(({ figure, index }) => ({ figure, index, count: evalNumber(picked[index]?.count) }));
      let results;
      if (items.length === 1 && !(items[0].count > 0)) {
        // Один макет «сколько поместится» — лучший из вариантов поворота.
        results = [{ index: items[0].index, transforms: autoNest(items[0].figure, target, gap), wanted: null }];
      } else {
        results = autoNestMulti(items, target, gap).map((r, i) => ({ ...r, index: items[i].index }));
      }
      const total = results.reduce((n, r) => n + r.transforms.length, 0);
      if (!total) throw new Error(tr("Выбранные макеты не помещаются в доступную область основы."));
      const notes = [];
      for (const r of results) {
        if (r.wanted && r.transforms.length < r.wanted) notes.push(tr("«{0}»: поместилось {1} из {2}.", nameOf(figures[r.index], r.index), r.transforms.length, r.wanted));
      }
      if (total > NEST_WARN_COUNT) notes.push(tr("Размещено {0} деталей — работа с листом может замедлиться.", total));
      onApply(results, Number(targetIndex), notes);
      setOpen(false);
    } catch (e) { setError(e.message || tr("Не удалось выполнить раскладку.")); }
    finally { setBusy(false); }
  };

  return <Dialog open={open} onOpenChange={(value) => { if (!busy) { setOpen(value); if (value) init(); } }}>
    <DialogTrigger asChild><Button variant="outline" className="gap-1.5" disabled={figures.length < 2}><LayoutGrid className="w-4 h-4" />{tr("Заполнить")}</Button></DialogTrigger>
    <DialogContent className="max-w-md"><DialogHeader><DialogTitle>{tr("Заполнить другой контур")}</DialogTitle><DialogDescription>{tr("Выбранные макеты раскладываются в фигуру-основу с поворотом 0°/90°. Количество пусто — сколько поместится.")}</DialogDescription></DialogHeader>
      <div className="space-y-2"><Label htmlFor="nest-target">{tr("Фигура-основа")}</Label>
        <select id="nest-target" value={targetIndex} onChange={(e) => setTargetIndex(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
          {all.map(({ figure, index }) => <option key={figure.id} value={index}>{index + 1}. {nameOf(figure, index)}</option>)}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label>{tr("Макеты и количество")}</Label>
        <div className="max-h-56 space-y-1 overflow-auto rounded-md border border-input p-1.5">
          {sources.map(({ figure, index }) => {
            const it = picked[index] || {};
            return (
              <div key={figure.id} className="flex items-center gap-2 rounded px-1 py-0.5 hover:bg-zinc-50">
                <Checkbox id={`nest-src-${index}`} checked={!!it.on} onCheckedChange={(v) => setItem(index, { on: v === true })} />
                <label htmlFor={`nest-src-${index}`} className="min-w-0 flex-1 truncate text-sm">{index + 1}. {nameOf(figure, index)}</label>
                <CalcInput
                  aria-label={tr("Количество: {0}", nameOf(figure, index))}
                  placeholder={tr("макс.")}
                  value={it.count ?? ''}
                  onChange={(e) => setItem(index, { count: e.target.value, on: true })}
                  className="h-7 w-20 text-right text-xs"
                />
              </div>
            );
          })}
          {!sources.length && <p className="px-1 py-2 text-xs text-muted-foreground">{tr("Нет других фигур для раскладки.")}</p>}
        </div>
      </div>
      <div className="space-y-2"><Label htmlFor="nest-gap">{tr("Зазор между деталями, мм")}</Label><CalcInput id="nest-gap" min="0" value={gap} onChange={(e) => setGap(e.target.value)} /></div>
      <p className="text-xs text-muted-foreground">{tr("После раскладки каждая копия станет отдельной фигурой: её можно выбрать, перетащить, изменить угол или удалить.")}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button disabled={busy || targetIndex === '' || !chosen.length} onClick={run}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}{busy ? tr("Раскладка…") : tr("Заполнить фигуру")}</Button>
    </DialogContent>
  </Dialog>;
}
