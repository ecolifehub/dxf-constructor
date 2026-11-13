import React, { useState } from "react";
import { Trash2, FileText, Copy, Pencil, Check, X, Eye, EyeOff, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { LUMINAIRE_TYPES } from "@/lib/luminaireTypes";
import { tr } from "@/lib/i18n";
import { useHiddenItems } from "@/hooks/use-hidden-items";
import { useStoredState } from "@/hooks/use-stored-state";
import { HiddenFooter } from "@/components/datasheet/library/ItemActions";

const PROFILE_SHORT = {
  rectangular: tr("Прям."), rounded: tr("Скругл."), asymmetric: tr("Асимм."), recessed: tr("Встр."), pendant: tr("Подвес."),
};

const TYPE_LABELS = LUMINAIRE_TYPES.reduce((acc, t) => {
  acc[t.value] = t.label.ru;
  return acc;
}, {});

function TemplateItem({ t, editingId, editName, setEditName, startEdit, commitEdit, cancelEdit, onLoad, onDelete, onDuplicate, can, selected, onToggleSelect, hidden, onToggleHidden, active = false, open = false }) {
  return (
    <div
      className={`group relative rounded-lg border p-3 transition-colors cursor-pointer ${active
        ? "border-blue-500 bg-blue-50 ring-1 ring-blue-300"
        : selected ? "border-blue-400 bg-card ring-1 ring-blue-200" : hidden ? "border-dashed border-zinc-300 bg-card opacity-60" : "border-border bg-card hover:border-zinc-400"}`}
      onClick={() => onLoad(t)}
      aria-current={active ? "true" : undefined}
      title={active ? tr("Эта книга сейчас открыта") : open ? tr("Книга открыта во вкладках внизу") : undefined}
    >
      {active && <span className="absolute inset-y-1.5 left-0 w-1 rounded-r bg-blue-600" />}
      <div className="flex items-center gap-2">
        {can?.batchExport && (
          <Checkbox
            checked={selected}
            onCheckedChange={() => onToggleSelect(t.id)}
            onClick={(e) => e.stopPropagation()}
            className="data-[state=checked]:bg-blue-600 shrink-0"
          />
        )}
        {editingId === t.id ? (
          <div className="flex items-center gap-1 flex-1 min-w-0" onClick={(e) => e.stopPropagation()}>
            <Input
              autoFocus
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitEdit(t);
                if (e.key === "Escape") cancelEdit();
              }}
              className="h-7 text-sm px-1.5"
            />
            <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={() => commitEdit(t)} title={tr("Сохранить")}>
              <Check className="w-3.5 h-3.5" />
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={cancelEdit} title={tr("Отмена")}>
              <X className="w-3.5 h-3.5" />
            </Button>
          </div>
        ) : (
          <>
            <div className="text-[11px] text-muted-foreground truncate min-w-0 flex-1">
              {(active || open) && (
                <span className={`mr-1 inline-block h-2 w-2 rounded-full align-middle ${active ? "bg-blue-600" : "border border-blue-500"}`} />
              )}
              <span className={active ? "font-semibold text-blue-800" : "text-zinc-700 font-medium"}>{t.model || t.name || "—"}</span>
              {" · "}
              {t.book
                ? tr("листов: {0}", (t.book.sheets || []).length)
                : <>{PROFILE_SHORT[t.profile_type] || "—"} · {t.width_mm}×{t.height_mm}×{t.length_mm}</>}
            </div>
            <div className="flex gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
              {can?.rename && (
                <Button
                  size="icon" variant="outline" className="h-6 w-6 border-zinc-200"
                  onClick={() => startEdit(t)}
                  title={tr("Переименовать")}
                >
                  <Pencil className="w-3 h-3" />
                </Button>
              )}
              <Button
                size="icon" variant="outline" className="h-6 w-6 border-zinc-200"
                onClick={onToggleHidden}
                title={hidden ? tr("Показать снова") : tr("Скрыть (только у вас, можно вернуть)")}
                aria-label={hidden ? tr("Показать снова") : tr("Скрыть")}
              >
                {hidden ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
              </Button>
              <Button
                size="icon" variant="outline" className="h-6 w-6 border-zinc-200"
                onClick={() => onDuplicate(t)}
                title={tr("Дублировать")}
              >
                <Copy className="w-3 h-3" />
              </Button>
              {can?.delete && (
                <Button
                  size="icon" variant="outline" className="h-6 w-6 border-zinc-200 text-destructive hover:text-destructive"
                  onClick={() => onDelete(t)}
                  title={tr("Удалить")}
                >
                  <Trash2 className="w-3 h-3" />
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// Группа шаблонов («Книги», «Проекты» …) сворачивается щелчком по заголовку.
function TemplateGroup({ name, count, children }) {
  const [open, setOpen] = useStoredState(`dxf.tgroup.${name}`, true, (v) => typeof v === "boolean");
  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="mb-1.5 flex w-full items-center gap-2 px-1 text-left">
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-blue-500 transition-transform ${open ? "" : "-rotate-90"}`} />
        <span className="text-xs font-bold uppercase tracking-wider text-blue-700 truncate">{tr(name)}</span>
        <span className="text-[10px] font-semibold text-blue-400">{count}</span>
        <div className="flex-1 border-b border-border/60" />
      </button>
      {open && <div className="space-y-2">{children}</div>}
    </div>
  );
}

export default function TemplateList({ templates: all, onLoad, onDelete, onDuplicate, onRename, loading, isAdmin, can, selectedIds = [], onToggleSelect, activeId = null, openIds = [] }) {
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const hid = useHiddenItems("templates");

  if (loading) {
    return <div className="text-xs text-muted-foreground p-4">{tr("Загрузка шаблонов…")}</div>;
  }
  if (!all.length) {
    return (
      <div className="text-xs text-muted-foreground p-6 text-center">
        <FileText className="w-6 h-6 mx-auto mb-2 opacity-40" />
        {tr("Нет сохранённых книг.")}<br />{tr("«Сохранить» вверху сохраняет текущую книгу со всеми листами.")}
      </div>
    );
  }

  const templates = all.filter((t) => hid.showHidden || !hid.isHidden(t.id));
  // Group by template name (admin only)
  const groups = {};
  if (isAdmin) {
    templates.forEach((t) => {
      const key = t.name || "—";
      if (!groups[key]) groups[key] = [];
      groups[key].push(t);
    });
    Object.values(groups).forEach((arr) =>
      arr.sort((a, b) => (a.model || "").localeCompare(b.model || "", undefined, { numeric: true, sensitivity: "base" }))
    );
  }
  const groupKeys = Object.keys(groups).sort();

  const startEdit = (t) => {
    setEditingId(t.id);
    setEditName(t.model || "");
  };
  const cancelEdit = () => {
    setEditingId(null);
    setEditName("");
  };
  const commitEdit = (t) => {
    const name = editName.trim();
    if (!name) {
      cancelEdit();
      return;
    }
    if (name !== t.model) {
      onRename(t, name);
    }
    cancelEdit();
  };

  return (
    <ScrollArea className="h-[calc(100vh-220px)]">
      <div className="space-y-3 pr-1">
        {isAdmin ? (
          groupKeys.map((key) => (
            <TemplateGroup key={key} name={key} count={groups[key].length}>
              {groups[key].map((t) => (
                <TemplateItem
                  key={t.id} t={t} editingId={editingId} editName={editName}
                  setEditName={setEditName} startEdit={startEdit} commitEdit={commitEdit} cancelEdit={cancelEdit}
                  onLoad={onLoad} onDelete={onDelete} onDuplicate={onDuplicate} can={can}
                  selected={selectedIds.includes(t.id)} onToggleSelect={onToggleSelect}
                  active={activeId != null && t.id === activeId} open={openIds.includes(t.id)}
                  hidden={hid.isHidden(t.id)} onToggleHidden={() => (hid.isHidden(t.id) ? hid.unhide(t.id) : hid.hide(t.id))}
                />
              ))}
            </TemplateGroup>
          ))
        ) : (
          <div className="space-y-2">
            {[...templates]
              .sort((a, b) => (a.model || "").localeCompare(b.model || "", undefined, { numeric: true, sensitivity: "base" }))
              .map((t) => (
              <TemplateItem
                key={t.id} t={t} editingId={editingId} editName={editName}
                setEditName={setEditName} startEdit={startEdit} commitEdit={commitEdit} cancelEdit={cancelEdit}
                onLoad={onLoad} onDelete={onDelete} onDuplicate={onDuplicate} can={can}
                selected={selectedIds.includes(t.id)} onToggleSelect={onToggleSelect}
                  active={activeId != null && t.id === activeId} open={openIds.includes(t.id)}
                hidden={hid.isHidden(t.id)} onToggleHidden={() => (hid.isHidden(t.id) ? hid.unhide(t.id) : hid.hide(t.id))}
              />
            ))}
          </div>
        )}
        <HiddenFooter
          count={hid.countIn(all.map((t) => t.id))}
          show={hid.showHidden}
          onToggle={() => hid.setShowHidden(!hid.showHidden)}
          onRestoreAll={hid.unhideAll}
        />
      </div>
    </ScrollArea>
  );
}