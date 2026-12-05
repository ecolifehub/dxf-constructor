import React from "react";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Wrench, FileText, Save, Plus, Eye, EyeOff, Pencil, Download, FilePlus2, BookPlus, Eraser } from "lucide-react";
import { tr } from "@/lib/i18n";

const TABS = [
  { id: "work", label: tr("Работа"), icon: Wrench },
  { id: "templates", label: tr("Шаблоны"), icon: FileText },
  { id: "export", label: tr("Экспорт"), icon: Download },
];

export default function MobileTabBar({ activeTab, onTabChange, viewMode, setViewMode, onNew, onNewBook, onClearSheet, onSave, saving }) {
  return (
    <nav className="shrink-0 bg-white border-t border-zinc-200 flex items-stretch relative z-30">
      {TABS.map((t) => {
        const Icon = t.icon;
        const active = activeTab === t.id;
        return (
          <button
            key={t.id}
            onClick={() => onTabChange(active ? null : t.id)}
            className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-2 transition-colors ${
              active ? "text-blue-600" : "text-zinc-500"
            }`}
          >
            <Icon className="w-5 h-5" />
            <span className="text-[10px] font-medium">{t.label}</span>
          </button>
        );
      })}
      <div className="w-px bg-zinc-200 my-1.5" />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            className="flex-1 flex flex-col items-center justify-center gap-0.5 py-2 text-zinc-500"
            title={tr("Режим отображения")}
          >
            {viewMode === "draw" ? <Pencil className="w-5 h-5" /> : viewMode === "model" ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
            <span className="text-[10px] font-medium">{tr("Вид")}</span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top">
          <DropdownMenuItem onClick={() => setViewMode("model")} className="gap-2"><Eye className="w-4 h-4" /> {tr("3D модель")}</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setViewMode("all")} className="gap-2"><EyeOff className="w-4 h-4" /> {tr("2D модель")}</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setViewMode("draw")} className="gap-2"><Pencil className="w-4 h-4" /> {tr("Рисование")}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {/* «Новый»: новый лист или этот лист заново. */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="flex-1 flex flex-col items-center justify-center gap-0.5 py-2 text-zinc-500" title={tr("Новый")}>
            <Plus className="w-5 h-5" />
            <span className="text-[10px] font-medium">{tr("Новый")}</span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" side="top">
          <DropdownMenuItem onClick={onNew} className="gap-2"><FilePlus2 className="w-4 h-4 text-blue-600" /> {tr("Новый лист")}</DropdownMenuItem>
          {onNewBook && <DropdownMenuItem onClick={onNewBook} className="gap-2"><BookPlus className="w-4 h-4 text-emerald-600" /> {tr("Новая книга")}</DropdownMenuItem>}
          {onClearSheet && <DropdownMenuItem onClick={onClearSheet} className="gap-2"><Eraser className="w-4 h-4 text-amber-600" /> {tr("Этот лист заново")}</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      <button
        onClick={onSave}
        disabled={saving}
        className="flex-1 flex flex-col items-center justify-center gap-0.5 py-2 text-zinc-500 disabled:opacity-50"
        title={tr("Сохранить")}
      >
        <Save className="w-5 h-5" />
        <span className="text-[10px] font-medium">{saving ? "…" : tr("Сохр.")}</span>
      </button>
    </nav>
  );
}