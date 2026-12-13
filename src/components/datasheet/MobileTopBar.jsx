import React from "react";
import { Undo2, Redo2, Download, ChevronDown, Plus, Check, Loader2, AlertCircle } from "lucide-react";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { SITE, SITE_COLOR } from "@/lib/siteStage";
import { tr } from "@/lib/i18n";

// Верхняя панель телефона: лист книги (переключение и новый лист), состояние
// автосохранения, отмена / повтор и «Экспорт». Всё в одну строку высотой 44 px.
export default function MobileTopBar({ sheets = [], activeId, onActivate, onAddSheet, onUndo, onRedo, canUndo, canRedo, onExport, autoState, languageSwitch = null }) {
  const current = sheets.find((x) => x.id === activeId);
  const status = autoState?.status;
  const iconBtn = "flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-zinc-700 active:bg-zinc-100 disabled:opacity-30";
  return (
    <header className="flex h-11 shrink-0 items-center gap-1 border-b border-zinc-200 bg-white px-1.5">
      {SITE.stage !== "live" && (
        <span className="shrink-0 rounded px-1.5 py-px text-[10px] font-bold uppercase text-white" style={{ background: SITE_COLOR }}>
          {SITE.stage === "test" ? `${tr("Тест")} ${SITE.pr ? `#${SITE.pr}` : ""}`.trim() : "DEV"}
        </span>
      )}
      <span className="shrink-0 pl-1 text-[13px] font-extrabold leading-none tracking-tight text-zinc-900">Fast<span className="rounded bg-[#FCD757] px-1 py-0.5 ml-0.5">DXF</span></span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className="flex min-w-0 flex-1 items-center gap-1 rounded-md px-2 py-1.5 text-left text-sm font-medium text-zinc-900 active:bg-zinc-100" aria-label={tr("Листы книги")}>
            <span className="truncate">{current?.name || tr("Лист")}</span>
            <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-[60vh] w-64 overflow-auto">
          {sheets.map((x) => (
            <DropdownMenuItem key={x.id} onSelect={() => onActivate(x.id)} className="gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-zinc-300" style={{ background: x.color || "transparent" }} />
              <span className="flex-1 truncate">{x.name}</span>
              {x.id === activeId && <Check className="h-4 w-4 text-zinc-500" />}
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onSelect={onAddSheet} className="gap-2 border-t border-zinc-100 text-zinc-600">
            <Plus className="h-4 w-4" /> {tr("Новый лист")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="flex w-5 shrink-0 justify-center" title={status === "error" ? tr("Не сохранено") : status === "saving" ? tr("Сохраняется…") : tr("Сохранено")}>
        {status === "saving" ? <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400" />
          : status === "error" ? <AlertCircle className="h-3.5 w-3.5 text-red-600" />
          : status === "saved" ? <span className="h-2 w-2 rounded-full bg-emerald-500" /> : null}
      </span>
      <button type="button" className={iconBtn} onClick={onUndo} disabled={!canUndo} aria-label={tr("Отменить (Ctrl+Z)")}><Undo2 className="h-5 w-5" /></button>
      <button type="button" className={iconBtn} onClick={onRedo} disabled={!canRedo} aria-label={tr("Вернуть (Ctrl+Shift+Z)")}><Redo2 className="h-5 w-5" /></button>
      {languageSwitch}
      <button type="button" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-white active:bg-zinc-700" onClick={onExport} aria-label={tr("Экспорт")}>
        <Download className="h-4 w-4" />
      </button>
    </header>
  );
}
