import React, { useState } from "react";
import { Square } from "lucide-react";
import { tr } from "@/lib/i18n";
import { useHiddenItems } from "@/hooks/use-hidden-items";
import { HiddenFooter, ItemActions, RenameInput } from "@/components/datasheet/library/ItemActions";

const KIND_LABEL = { filled: tr("Заполненный"), ring: tr("Между контурами") };

export default function LayoutList({ layouts = [], loading = false, onLoad, onDelete, onRename }) {
  const hid = useHiddenItems("layouts");
  const [editing, setEditing] = useState(null);
  if (loading) {
    return <div className="px-3 py-6 text-center text-[11px] text-muted-foreground">{tr("Загрузка макетов…")}</div>;
  }

  if (!layouts.length) {
    return (
      <div className="px-3 py-6 text-center text-[11px] leading-relaxed text-muted-foreground">
        {tr("Автосохранённых макетов нет. В режиме «Рисование» выделите контур и нажмите «Создать макет».")}
      </div>
    );
  }

  const visible = layouts.filter((l) => hid.showHidden || !hid.isHidden(l.id));
  return (
    <div>
      <div className="space-y-1">
        {visible.map((l) => {
          const holes = (l.polygons || []).reduce((s, p) => s + (p.holes || []).length, 0);
          const points = (l.polygons || []).reduce((s, p) => s + (p.outer || []).length, 0);
          const hidden = hid.isHidden(l.id);
          return (
            <div
              key={l.id}
              className={`group flex items-center gap-2 rounded-md border bg-white px-2 py-1.5 hover:bg-zinc-50 ${hidden ? "border-dashed border-zinc-300 opacity-60" : "border-zinc-200"}`}
            >
              <div
                role="button"
                tabIndex={0}
                onClick={() => editing !== l.id && onLoad?.(l)}
                onKeyDown={(e) => { if (e.key === "Enter" && editing !== l.id) onLoad?.(l); }}
                className="min-w-0 flex-1 cursor-pointer text-left"
                title={tr("Загрузить макет в работу")}
              >
                <div className="flex items-center gap-1.5">
                  <Square className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                  {editing === l.id ? (
                    <RenameInput value={l.name} onCommit={(v) => { setEditing(null); onRename?.(l, v); }} onCancel={() => setEditing(null)} />
                  ) : (
                    <span className="truncate text-xs font-medium text-zinc-800">{l.name}</span>
                  )}
                </div>
                <div className="truncate text-[10px] text-zinc-500">
                  {KIND_LABEL[l.kind] || KIND_LABEL.filled} · {points} {tr("точек")}{holes ? tr(" · отверстий {0}", holes) : ""}
                </div>
              </div>
              <ItemActions
                hidden={hidden}
                onRename={onRename ? () => setEditing(l.id) : null}
                onToggleHidden={() => (hidden ? hid.unhide(l.id) : hid.hide(l.id))}
                onDelete={onDelete ? () => onDelete(l) : null}
                deleteTitle={tr("Удалить макет")}
              />
            </div>
          );
        })}
      </div>
      {!visible.length && <div className="py-2 text-center text-[11px] text-zinc-400">{tr("Все макеты скрыты.")}</div>}
      <HiddenFooter
        count={hid.countIn(layouts.map((l) => l.id))}
        show={hid.showHidden}
        onToggle={() => hid.setShowHidden(!hid.showHidden)}
        onRestoreAll={hid.unhideAll}
      />
    </div>
  );
}
