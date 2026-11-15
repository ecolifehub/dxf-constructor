import React, { useState } from 'react';
import { BookmarkPlus, FileUp, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog';
import DxfImportReport from '@/components/datasheet/DxfImportReport';
import { importDxf } from '@/lib/importDxf';
import { importPlt } from '@/lib/importPlt';
import { tr } from "@/lib/i18n";
import { readAttachment } from '@/lib/aiAttachments';
import { pictureFromFile } from '@/lib/pictureFile';
import { BOOK_FILE_LIMIT, isBookFileName, parseBookFile } from '@/lib/bookFile';

const PLT_EXT = /\.(plt|hpgl|hpg)$/i;
const DXF_EXT = /\.dxf$/i;
const DWG_EXT = /\.dwg$/i;
const IMG_EXT = /\.(png|jpe?g|webp|gif|bmp|pdf)$/i;

// Картинка (или 1-я страница PDF) → подложка: data URL и размер в пикселях.
// Картинка — без изменений (большая только уменьшается, прозрачность остаётся);
// PDF — первая страница картинкой.
export async function readPicture(file) {
  const name = file.name.replace(/\.[^.]+$/, '');
  if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
    const att = await readAttachment(file);
    const src = att.images?.[0]?.preview;
    if (!src) throw new Error(tr("Не удалось прочитать файл."));
    const blob = await (await fetch(src)).blob();
    return { ...(await pictureFromFile(blob)), name };
  }
  return { ...(await pictureFromFile(file)), name };
}

export default function DxfImportDialog({ workPlane, onImport, onImportImage, onSaveTemplate, onImportBook }) {
  const [open, setOpen] = useState(false), [file, setFile] = useState(null), [units, setUnits] = useState('auto'), [pen, setPen] = useState('all');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [result, setResult] = useState(null), [expand, setExpand] = useState(false);
  const isPlt = !!file && PLT_EXT.test(file.name);
  // .dxf / .dwg браузер отдаёт как image/vnd.dxf, image/vnd.dwg — это чертежи, не картинки.
  const isCad = !!file && (DXF_EXT.test(file.name) || DWG_EXT.test(file.name) || PLT_EXT.test(file.name));
  const isPic = !!file && !isCad && (IMG_EXT.test(file.name) || (file.type || '').startsWith('image/'));
  const isBook = !!file && isBookFileName(file.name);
  const reset = () => { setFile(null); setResult(null); setError(''); setExpand(false); };
  const read = async () => {
    setBusy(true); setError(''); setResult(null);
    try {
      if (!file) throw new Error(tr("Выберите файл .dxf или .plt."));
      if (isPic) {
        const pic = await readPicture(file);
        onImportImage?.(pic);
        setOpen(false);
        reset();
        return;
      }
      if (isBookFileName(file.name)) {
        if (file.size > BOOK_FILE_LIMIT) throw new Error(tr("Файл книги слишком большой."));
        const book = parseBookFile(await file.text());
        onImportBook?.(book);
        setOpen(false);
        reset();
        return;
      }
      if (DWG_EXT.test(file.name)) throw new Error(tr("DWG пока не поддерживается. Сохраните чертёж как DXF (в AutoCAD / nanoCAD: «Сохранить как» → DXF) и импортируйте DXF."));
      // Файл книги без своего расширения (переименован) — узнаётся по содержимому.
      if (!DXF_EXT.test(file.name) && !PLT_EXT.test(file.name) && file.size < BOOK_FILE_LIMIT) {
        const head = await file.slice(0, 200).text();
        if (head.trimStart().startsWith('{') && head.includes('dxf-constructor/book')) {
          onImportBook?.(parseBookFile(await file.text()));
          setOpen(false);
          reset();
          return;
        }
      }
      if (!DXF_EXT.test(file.name) && !PLT_EXT.test(file.name)) throw new Error(tr("Поддерживаются файлы .dxf, .plt (HPGL), картинки и PDF."));
      if (file.size > 10 * 1024 * 1024) throw new Error(tr("Максимальный размер файла — 10 МБ."));
      const text = await file.text();
      await new Promise((resolve) => setTimeout(resolve, 30));
      setResult(PLT_EXT.test(file.name) ? importPlt(text, pen) : importDxf(text, units));
    } catch (e) { setError(e.message || tr("Не удалось прочитать файл.")); }
    finally { setBusy(false); }
  };
  const baseName = () => file.name.replace(/\.(dxf|plt|hpgl|hpg)$/i, '');
  const add = () => { onImport(result, baseName(), expand); setOpen(false); reset(); };
  // В шаблоны — только DXF и только один объект (контур, вырезы внутри можно).
  const objects = result?.custom_contour?.polygons?.length || 0;
  const canTemplate = !!result && !result.open && !!file && DXF_EXT.test(file.name) && !!onSaveTemplate;
  const saveTemplate = async () => {
    setBusy(true);
    try {
      if (await onSaveTemplate(result, baseName())) { setOpen(false); reset(); }
    } finally { setBusy(false); }
  };
  return <Dialog open={open} onOpenChange={(v) => { if (!busy) { setOpen(v); if (v) reset(); } }}>
    <DialogTrigger asChild><Button variant="outline" className="gap-1.5" title={tr("Импорт DXF / PLT, картинки (подложка) или DXF в шаблоны")}><FileUp className="w-4 h-4" />{tr("Импорт")}</Button></DialogTrigger>
    <DialogContent className="max-w-lg"><DialogHeader><DialogTitle>{tr("Импорт чертежа")}</DialogTitle><DialogDescription>{tr("DXF / PLT — контур отдельной фигурой в центр площадки, без изменения масштаба. Картинка (PNG, JPG, PDF) — подложка под рисунком: по ней можно обводить и спрашивать AI. DXF с одним объектом можно сохранить в «Готовые шаблоны».")}</DialogDescription></DialogHeader>
      <div className="space-y-2"><Label htmlFor="import-file">{tr("Файл DXF, PLT или картинка")}</Label><Input id="import-file" type="file" accept=".dxf,.dwg,.plt,.hpgl,.hpg,image/*,.pdf,.json,.dxfbook" disabled={busy} onChange={(e) => { setFile(e.target.files?.[0] || null); setResult(null); setError(''); }} /></div>
      {isPic ? null : isPlt
        ? <div className="space-y-2"><Label htmlFor="import-pen">{tr("Перо")}</Label><select id="import-pen" value={pen} disabled={busy} onChange={(e) => { setPen(e.target.value); setResult(null); setError(''); }} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="all">{tr("Все перья")}</option><option value="1">{tr("Перо 1")}</option><option value="2">{tr("Перо 2")}</option><option value="3">{tr("Перо 3")}</option><option value="4">{tr("Перо 4")}</option></select></div>
        : <div className="space-y-2"><Label htmlFor="import-units">{tr("Единицы чертежа")}</Label><select id="import-units" value={units} disabled={busy} onChange={(e) => { setUnits(e.target.value); setResult(null); setError(''); }} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="auto">{tr("Из файла (если не заданы — мм)")}</option><option value="1">{tr("Миллиметры")}</option><option value="10">{tr("Сантиметры")}</option><option value="1000">{tr("Метры")}</option><option value="25.4">{tr("Дюймы")}</option><option value="304.8">{tr("Футы")}</option></select></div>}
      <p className="text-xs text-muted-foreground">{isBook
        ? tr("Файл книги (.dxfbook.json): откроется отдельной книгой со всеми листами и сам сохранится в «Книги».")
        : isPic
        ? tr("Картинка ляжет под рисунок: первая — по центру листа, следующие — рядом. Размер, видимость и масштаб по двум точкам — в панели картинки справа внизу. Скриншот или скопированную картинку можно вставить прямо на лист: Ctrl+V.")
        : isPlt
        ? tr("PLT (HPGL): линии PU/PD и окружности CI, 1 единица = 0,025 мм. Если файл нарисован несколькими перьями, выберите нужное — незамкнутые линии не сшиваются.")
        : tr("ASCII DXF: линии, полилинии, дуги, окружности, эллипсы и блоки. Замкнутые границы становятся фигурой, вложенные контуры — вырезами. Если есть незамкнутые линии, чертёж откроется в «Рисовании», где его можно замкнуть и сгладить. SPLINE и 3D-объекты нужно преобразовать в плоские полилинии в CAD.")}</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {result && <DxfImportReport result={result} workPlane={workPlane} expand={expand} onExpand={setExpand} />}
      <Button disabled={!file || busy} onClick={result ? add : read}>{busy && <Loader2 className="w-4 h-4 animate-spin" />}{busy ? tr("Чтение файла…") : result ? (result.open ? tr("Открыть в «Рисовании»") : tr("Добавить в рабочую область")) : isPic ? tr("Добавить картинку") : isBook ? tr("Открыть книгу") : tr("Прочитать файл")}</Button>
      {canTemplate && (
        <div className="space-y-1">
          <Button variant="outline" className="w-full gap-1.5" disabled={busy || objects !== 1} onClick={saveTemplate}>
            <BookmarkPlus className="w-4 h-4" />{tr("Сохранить в шаблоны")}
          </Button>
          <p className={`text-[11px] ${objects === 1 ? 'text-muted-foreground' : 'text-amber-700'}`}>{objects === 1
            ? tr("Шаблон хранится как DXF и появится в «Готовых шаблонах» у всех; щелчок по нему кладёт объект на лист.")
            : tr("В шаблон сохраняется только один объект, а в файле их {0}. Оставьте в DXF один контур (вырезы внутри можно).", objects)}</p>
        </div>
      )}
    </DialogContent>
  </Dialog>;
}