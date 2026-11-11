import React, { useState } from "react";
import { Trash2, FileText, Copy, Pencil, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { LUMINAIRE_TYPES } from "@/lib/luminaireTypes";
import { tr } from "@/lib/i18n";

const PROFILE_SHORT = {
  rectangular: tr("Прям."), rounded: tr("Скругл."), asymmetric: tr("Асимм."), recessed: tr("Встр."), pendant: tr("Подвес."),
};

const TYPE_LABELS = LUMINAIRE_TYPES.reduce((acc, t) => {
  acc[t.value] = t.label.ru;
  return acc;
}, {});

function TemplateItem({ t, editingId, editName, setEditName, startEdit, commitEdit, cancelEdit, onLoad, onDelete, onDuplicate, isAdmin, can, selected, onToggleSelect }) {
  return (
    <div
      className={`group rounded-lg border bg-card p-3 hover:border-zinc-400 transition-colors cursor-pointer ${selected ? "border-blue-400 ring-1 ring-blue-200" : "border-border"}`}
      onClick={() => onLoad(t)}
    >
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
              <span className="text-zinc-700 font-medium">{t.model || t.name || "—"}</span>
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
                  title={tr("Редактировать модель")}
                >
                  <Pencil className="w-3 h-3" />
                </Button>
              )}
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

export default function TemplateList({ templates, onLoad, onDelete, onDuplicate, onRename, loading, isAdmin, can, selectedIds = [], onToggleSelect }) {
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");

  if (loading) {
    return <div className="text-xs text-muted-foreground p-4">{tr("Загрузка шаблонов…")}</div>;
  }
  if (!templates.length) {
    return (
      <div className="text-xs text-muted-foreground p-6 text-center">
        <FileText className="w-6 h-6 mx-auto mb-2 opacity-40" />
        {tr("Нет сохранённых шаблонов.")}<br />{tr("Настройте параметры и сохраните.")}
      </div>
    );
  }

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
            <div key={key}>
              <div className="flex items-center gap-2 px-1 mb-1.5">
                <span className="text-xs font-bold uppercase tracking-wider text-blue-700 truncate">{tr(key)}</span>
                <span className="text-[10px] font-semibold text-blue-400">{groups[key].length}</span>
                <div className="flex-1 border-b border-border/60" />
              </div>
              <div className="space-y-2">
                {groups[key].map((t) => (
                  <TemplateItem
                    key={t.id} t={t} editingId={editingId} editName={editName}
                    setEditName={setEditName} startEdit={startEdit} commitEdit={commitEdit} cancelEdit={cancelEdit}
                    onLoad={onLoad} onDelete={onDelete} onDuplicate={onDuplicate} onRename={onRename} isAdmin={isAdmin} can={can}
                    selected={selectedIds.includes(t.id)} onToggleSelect={onToggleSelect}
                  />
                ))}
              </div>
            </div>
          ))
        ) : (
          <div className="space-y-2">
            {[...templates]
              .sort((a, b) => (a.model || "").localeCompare(b.model || "", undefined, { numeric: true, sensitivity: "base" }))
              .map((t) => (
              <TemplateItem
                key={t.id} t={t} editingId={editingId} editName={editName}
                setEditName={setEditName} startEdit={startEdit} commitEdit={commitEdit} cancelEdit={cancelEdit}
                onLoad={onLoad} onDelete={onDelete} onDuplicate={onDuplicate} onRename={onRename} isAdmin={isAdmin} can={can}
                selected={selectedIds.includes(t.id)} onToggleSelect={onToggleSelect}
              />
            ))}
          </div>
        )}
      </div>
    </ScrollArea>
  );
}