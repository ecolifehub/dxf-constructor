import React, { useState } from "react";
import { ChevronDown, Download, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useStoredState } from "@/hooks/use-stored-state";
import { tr } from "@/lib/i18n";
import EmailDialog from "./EmailDialog";

const LABELS = { dxf: "DXF", plt: "PLT", pdf: "PDF", xlsx: "Excel", book: tr("Файл книги") };
// Книгу можно выгрузить в PDF, Excel и файлом книги (перенос на другой сайт,
// резервная копия); DXF/PLT — чертёж одного листа.
const BOOK_FORMATS = ["pdf", "xlsx", "book"];
const BOOK_ONLY = ["book"];
const DEFAULT_CHOICE = { scope: "sheet", dxf: true, plt: false, pdf: true, xlsx: false };
const validChoice = (v) => v && typeof v === "object" && (v.scope === "sheet" || v.scope === "book");

// Меню экспорта: что выгружать (лист или вся книга) и в каких форматах.
// formats — форматы, доступные для листа; выбор запоминается в браузере.
// inline — без всплывающего окна: галочки и «Скачать» прямо на месте (телефон).
// selection — { count, total }: выделено фигур/объектов из всех на листе;
// если выделена часть — предлагается выгрузить только выделенное.
export default function ExportMenu({ formats = ["dxf", "pdf", "xlsx"], bookSheets = 0, pltPens, onPltPensChange, disabled, onExport, inline = false, collect, modelName = "", selection = null }) {
  const [open, setOpen] = useState(false);
  const [mailOpen, setMailOpen] = useState(false);
  const [choice, setChoice] = useStoredState("dxf.exportChoice", DEFAULT_CHOICE, validChoice);
  // Номера деталей — трафаретными цифрами в DXF/PLT (читается при выгрузке).
  const [withNumbers, setWithNumbers] = useStoredState("dxf.exportNumbers", false, (v) => typeof v === "boolean");
  const scope = bookSheets > 0 ? choice.scope : "sheet";
  const allowed = (f) => formats.includes(f) && (scope === "sheet" ? !BOOK_ONLY.includes(f) : BOOK_FORMATS.includes(f));
  const picked = formats.filter((f) => allowed(f) && choice[f]);
  const toggle = (f, on) => setChoice((c) => ({ ...c, [f]: on }));
  // По умолчанию галочка стоит, если выделение сделано явно (несколько фигур
  // или объекты рисунка); одна активная фигура — выгружается весь лист.
  const [selOverride, setSelOverride] = useState(null);
  const onlySel = selOverride ?? !!selection?.explicit;
  const setOnlySel = setSelOverride;
  const selKey = selection ? `${selection.count}/${selection.total}/${selection.explicit ? 1 : 0}` : "";
  React.useEffect(() => { setSelOverride(null); }, [selKey]);
  const canSel = scope === "sheet" && selection && selection.count > 0 && selection.count < selection.total;
  const onlySelected = !!(canSel && onlySel);
  const run = () => {
    if (!picked.length) return;
    setOpen(false);
    onExport?.({ scope, onlySelected, formats: Object.fromEntries(picked.map((f) => [f, true])) });
  };
  const seg = (value, label) => (
    <button
      type="button"
      onClick={() => setChoice((c) => ({ ...c, scope: value }))}
      className={`flex-1 rounded px-2 py-1 text-xs transition-colors ${scope === value ? "bg-white font-medium text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800"}`}
    >
      {label}
    </button>
  );

  const body = (
    <>
        {bookSheets > 0 && (
          <div className="flex gap-1 rounded-md bg-zinc-100 p-0.5" role="group" aria-label={tr("Что выгружать")}>
            {seg("sheet", tr("Текущий лист"))}
            {seg("book", tr("Вся книга ({0})", bookSheets))}
          </div>
        )}
        {canSel && (
          <label className="flex cursor-pointer items-center gap-2 rounded-md border border-blue-200 bg-blue-50 px-2 py-1.5 text-sm text-blue-800">
            <Checkbox checked={onlySel} onCheckedChange={(v) => setOnlySel(v === true)} aria-label={tr("Только выделенное")} />
            {tr("Только выделенное ({0} из {1})", selection.count, selection.total)}
          </label>
        )}
        <div className="grid grid-cols-2 gap-x-3 gap-y-2">
          {formats.map((f) => {
            const ok = allowed(f);
            return (
              <label
                key={f}
                className={`flex cursor-pointer items-center gap-2 text-sm ${ok ? "" : "text-zinc-400"}`}
                title={ok ? (f === "book" ? tr("Вся книга одним файлом: перенос на другой сайт, резервная копия. Открыть — «Импорт».") : "") : f === "book" ? tr("Файл книги — для всей книги: щелчок переключит на «Вся книга»") : tr("Для одного листа: щелчок переключит на «Текущий лист»")}
              >
                {/* Формат другого режима не мёртвый: щелчок сам переключает
                    «Текущий лист» / «Вся книга» и отмечает формат. */}
                <Checkbox
                  checked={ok && !!choice[f]}
                  onCheckedChange={(v) => (ok
                    ? toggle(f, v === true)
                    : setChoice((c) => ({ ...c, scope: BOOK_ONLY.includes(f) ? "book" : "sheet", [f]: true })))}
                  aria-label={LABELS[f]}
                />
                {LABELS[f]}
              </label>
            );
          })}
        </div>
        {scope === "sheet" && ((allowed("dxf") && choice.dxf) || (allowed("plt") && choice.plt)) && (
          <label
            className="flex cursor-pointer items-center gap-2 text-sm"
            title={tr("Номера деталей (закреплённые на деталях) уходят в DXF/PLT слоем NUMBERS: трафаретные цифры, у 0, 4, 6, 8, 9 петли с перемычками — середина не выпадает при резке.")}
          >
            <Checkbox checked={!!withNumbers} onCheckedChange={(v) => setWithNumbers(v === true)} aria-label={tr("Номера деталей (трафарет)")} />
            {tr("Номера деталей (трафарет)")}
          </label>
        )}
        {allowed("plt") && choice.plt && onPltPensChange && (
          <button
            type="button"
            onClick={() => onPltPensChange(pltPens === "pens" ? "flat" : "pens")}
            className={`h-6 w-full rounded border text-[11px] transition-colors ${pltPens === "pens" ? "border-amber-300 bg-amber-100 text-amber-700" : "border-zinc-200 bg-white text-muted-foreground hover:border-zinc-300"}`}
            title={tr("Запись PLT: как DXF (одно перо) или с разбивкой по перьям")}
          >
            PLT: {pltPens === "pens" ? tr("перья 1/2/3") : tr("как DXF")}
          </button>
        )}
        <p className="text-[11px] leading-snug text-muted-foreground">
          {scope === "book"
            ? tr("PDF — страница на каждый лист книги. Excel — сводка и отдельный лист на каждый лист книги. Файл книги — вся книга для «Импорта» на другом сайте.")
            : onlySelected ? tr("Выгружается только выделенное. Каждый формат — отдельным файлом.") : tr("Каждый формат скачивается отдельным файлом.")}
        </p>
        <Button className="w-full gap-1.5" onClick={run} disabled={!picked.length}>
          <Download className="h-4 w-4" />
          {picked.length ? tr("Скачать") : tr("Выберите формат")}
        </Button>
    </>
  );
  // Почта — отдельное действие: окно с форматами, адресами, темой, текстом и предпросмотром.
  const mail = collect && (
    <>
      <Button type="button" variant="outline" className="gap-1.5" disabled={disabled} onClick={() => setMailOpen(true)} title={tr("Отправить на почту")}>
        <Mail className="h-4 w-4" />
        {tr("Почта")}
      </Button>
      {mailOpen && <EmailDialog open={mailOpen} onOpenChange={setMailOpen} collect={collect} formats={formats} bookSheets={bookSheets} modelName={modelName} />}
    </>
  );
  if (inline) {
    return (
      <div className={`space-y-4 ${disabled ? "pointer-events-none opacity-50" : ""}`}>
        {body}
        {mail && <div className="flex [&>button]:w-full">{mail}</div>}
      </div>
    );
  }
  return (
    <div className="flex gap-1.5">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button className="min-w-0 flex-1 gap-1.5" disabled={disabled}>
            <Download className="h-4 w-4 shrink-0" />
            {tr("Скачать")}
            <span className="truncate text-[11px] font-normal opacity-70">{picked.map((f) => LABELS[f]).join(" + ")}</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-64 space-y-3 p-3">
          {body}
        </PopoverContent>
      </Popover>
      {mail}
    </div>
  );
}
