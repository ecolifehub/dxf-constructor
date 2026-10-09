import React, { useState } from 'react';
import { FileUp, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog';
import DxfImportReport from '@/components/datasheet/DxfImportReport';
import { importDxf } from '@/lib/importDxf';
import { importPlt } from '@/lib/importPlt';

const PLT_EXT = /\.(plt|hpgl|hpg)$/i;
const DXF_EXT = /\.dxf$/i;

export default function DxfImportDialog({ workPlane, onImport }) {
  const [open, setOpen] = useState(false), [file, setFile] = useState(null), [units, setUnits] = useState('auto'), [pen, setPen] = useState('all');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [result, setResult] = useState(null), [expand, setExpand] = useState(false);
  const isPlt = !!file && PLT_EXT.test(file.name);
  const reset = () => { setFile(null); setResult(null); setError(''); setExpand(false); };
  const read = async () => {
    setBusy(true); setError(''); setResult(null);
    try {
      if (!file) throw new Error('Выберите файл .dxf или .plt.');
      if (!DXF_EXT.test(file.name) && !PLT_EXT.test(file.name)) throw new Error('Поддерживаются файлы .dxf и .plt (HPGL).');
      if (file.size > 10 * 1024 * 1024) throw new Error('Максимальный размер файла — 10 МБ.');
      const text = await file.text();
      await new Promise((resolve) => setTimeout(resolve, 30));
      setResult(PLT_EXT.test(file.name) ? importPlt(text, pen) : importDxf(text, units));
    } catch (e) { setError(e.message || 'Не удалось прочитать файл.'); }
    finally { setBusy(false); }
  };
  const add = () => { onImport(result, file.name.replace(/\.(dxf|plt|hpgl|hpg)$/i, ''), expand); setOpen(false); reset(); };
  return <Dialog open={open} onOpenChange={(v) => { if (!busy) { setOpen(v); if (v) reset(); } }}>
    <DialogTrigger asChild><Button variant="outline" className="gap-1.5"><FileUp className="w-4 h-4" />Импорт DXF / PLT</Button></DialogTrigger>
    <DialogContent className="max-w-lg"><DialogHeader><DialogTitle>Импорт чертежа</DialogTitle><DialogDescription>Добавить контур отдельной фигурой в центр площадки, без изменения масштаба.</DialogDescription></DialogHeader>
      <div className="space-y-2"><Label htmlFor="import-file">Файл DXF или PLT</Label><Input id="import-file" type="file" accept=".dxf,.plt,.hpgl,.hpg" disabled={busy} onChange={(e) => { setFile(e.target.files?.[0] || null); setResult(null); setError(''); }} /></div>
      {isPlt
        ? <div className="space-y-2"><Label htmlFor="import-pen">Перо</Label><select id="import-pen" value={pen} disabled={busy} onChange={(e) => { setPen(e.target.value); setResult(null); setError(''); }} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="all">Все перья</option><option value="1">Перо 1</option><option value="2">Перо 2</option><option value="3">Перо 3</option><option value="4">Перо 4</option></select></div>
        : <div className="space-y-2"><Label htmlFor="import-units">Единицы чертежа</Label><select id="import-units" value={units} disabled={busy} onChange={(e) => { setUnits(e.target.value); setResult(null); setError(''); }} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="auto">Из файла (если не заданы — мм)</option><option value="1">Миллиметры</option><option value="10">Сантиметры</option><option value="1000">Метры</option><option value="25.4">Дюймы</option><option value="304.8">Футы</option></select></div>}
      <p className="text-xs text-muted-foreground">{isPlt
        ? 'PLT (HPGL): линии PU/PD и окружности CI, 1 единица = 0,025 мм. Если файл нарисован несколькими перьями, выберите нужное — незамкнутые линии не сшиваются.'
        : 'ASCII DXF: линии, полилинии, дуги, окружности, эллипсы и блоки. Границы должны быть замкнутыми; вложенные контуры становятся вырезами. Кривые преобразуются в отрезки. SPLINE и 3D-объекты нужно преобразовать в плоские полилинии в CAD.'}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {result && <DxfImportReport result={result} workPlane={workPlane} expand={expand} onExpand={setExpand} />}
      <Button disabled={!file || busy} onClick={result ? add : read}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}{busy ? 'Чтение файла…' : result ? 'Добавить в рабочую область' : 'Прочитать файл'}</Button>
    </DialogContent>
  </Dialog>;
}