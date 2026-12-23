import React from "react";
import { Undo2, Redo2, Trash2, Download, ChevronDown, Plus, Check, Loader2, AlertCircle, LayoutGrid } from "lucide-react";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { SITE, SITE_COLOR } from "@/lib/siteStage";
import { tr } from "@/lib/i18n";
import { inHub, openHubSwitcher } from "@/lib/hub";

// Верхняя панель телефона: лист книги (переключение и новый лист), состояние
// автосохранения, отмена / повтор и «Экспорт». Всё в одну строку высотой 44 px.
export default function MobileTopBar({ sheets = [], activeId, onActivate, onAddSheet, onDeleteSheet, onUndo, onRedo, canUndo, canRedo, onExport, autoState, languageSwitch = null, planeSize = null }) {
  const status = autoState?.status;
  const iconBtn = "flex h-10 w-7 shrink-0 items-center justify-center rounded-md text-zinc-700 active:bg-zinc-100 disabled:opacity-30";
  return (
    <header className="flex h-11 shrink-0 items-center gap-0.5 border-b border-zinc-200 bg-white px-1">
      {inHub && (
        <button type="button" onClick={openHubSwitcher} aria-label={tr("Приложения")} className="flex h-10 w-9 shrink-0 items-center justify-center rounded-md text-zinc-700 active:bg-zinc-100">
          <LayoutGrid className="h-5 w-5" />
        </button>
      )}
      {SITE.stage !== "live" && (
        <span className="shrink-0 rounded px-1.5 py-px text-[10px] font-bold uppercase text-white" style={{ background: SITE_COLOR }}>
          {SITE.stage === "test" ? (SITE.pr ? `#${SITE.pr}` : tr("Тест")) : "DEV"}
        </span>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button type="button" className="flex h-10 w-8 shrink-0 items-center justify-center rounded-md text-zinc-700 active:bg-zinc-100" aria-label={tr("Листы книги")}>
            <ChevronDown className="h-5 w-5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-[60vh] w-64 overflow-auto">
          {sheets.map((x) => (
            <div key={x.id} className="flex items-center">
              <DropdownMenuItem onSelect={() => onActivate(x.id)} className="min-w-0 flex-1 gap-2">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-zinc-300" style={{ background: x.color || "transparent" }} />
                <span className="flex-1 truncate">{x.name}</span>
                {x.id === activeId && <Check className="h-4 w-4 text-zinc-500" />}
              </DropdownMenuItem>
              {onDeleteSheet && (
                <button type="button" aria-label={tr("Удалить лист")} onClick={() => onDeleteSheet(x.id)} className="mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded text-zinc-400 active:bg-zinc-100 active:text-red-600">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
          <DropdownMenuItem onSelect={onAddSheet} className="gap-2 border-t border-zinc-100 text-zinc-600">
            <Plus className="h-4 w-4" /> {tr("Новый лист")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <button type="button" className="flex h-10 w-9 shrink-0 items-center justify-center rounded-md text-zinc-700 active:bg-zinc-100" onClick={onAddSheet} aria-label={tr("Новый лист")}><Plus className="h-6 w-6" /></button>
      <span className="min-w-0 flex-1" />
      <span className="flex w-3 shrink-0 justify-center" title={status === "error" ? tr("Не сохранено") : status === "saving" ? tr("Сохраняется…") : tr("Сохранено")}>
        {status === "saving" ? <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-400" />
          : status === "error" ? <AlertCircle className="h-3.5 w-3.5 text-red-600" />
          : status === "saved" ? <span className="h-2 w-2 rounded-full bg-emerald-500" /> : null}
      </span>
      <button type="button" className={iconBtn} onClick={onUndo} disabled={!canUndo} aria-label={tr("Отменить (Ctrl+Z)")}><Undo2 className="h-5 w-5" /></button>
      <button type="button" className={iconBtn} onClick={onRedo} disabled={!canRedo} aria-label={tr("Вернуть (Ctrl+Shift+Z)")}><Redo2 className="h-5 w-5" /></button>
      {planeSize}
      {languageSwitch}
      <button type="button" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-white active:bg-zinc-700" onClick={onExport} aria-label={tr("Экспорт")}>
        <Download className="h-4 w-4" />
      </button>
    </header>
  );
}
