import React, { useState } from "react";
import { BUILTIN_TEMPLATES } from "@/lib/builtinTemplates";
import { tr } from "@/lib/i18n";
import { useHiddenItems } from "@/hooks/use-hidden-items";
import { HiddenFooter, ItemActions, RenameInput } from "@/components/datasheet/library/ItemActions";

// Название готового шаблона: своё (переименован для всех) или стандартное.
export function builtinName(template, presets = {}) {
  return presets[template.id]?.name || tr(template.label);
}

// Готовые формы: клик загружает шаблон. Переименование и удаление — общие для
// всех (хранятся в «Preset»), скрытие — только в этом браузере.
export default function BuiltinTemplateList({ onLoad, presets = {}, onRename, onDelete, onRestoreDeleted }) {
  const hid = useHiddenItems("builtin");
  const [editing, setEditing] = useState(null);
  const alive = BUILTIN_TEMPLATES.filter((t) => !presets[t.id]?.deleted);
  const deleted = BUILTIN_TEMPLATES.length - alive.length;
  const visible = alive.filter((t) => hid.showHidden || !hid.isHidden(t.id));
  return (
    <div>
      <div className="grid grid-cols-2 gap-1.5">
        {visible.map((template) => {
          const name = builtinName(template, presets);
          const hidden = hid.isHidden(template.id);
          return (
            <div
              key={template.id}
              role="button"
              tabIndex={0}
              onClick={() => editing !== template.id && onLoad({ ...template, label: name })}
              onKeyDown={(e) => { if (e.key === "Enter" && editing !== template.id) onLoad({ ...template, label: name }); }}
              className={`group relative flex min-h-[34px] cursor-pointer items-start gap-1 rounded-md border bg-white px-2 py-1.5 text-left text-[11px] leading-tight hover:border-zinc-400 ${hidden ? "border-dashed border-zinc-300 text-zinc-400" : "border-zinc-200 text-zinc-700"}`}
            >
              {editing === template.id ? (
                <RenameInput
                  value={name}
                  onCommit={(v) => { setEditing(null); onRename?.(template, v); }}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <span className="min-w-0 flex-1 break-words">{name}</span>
              )}
              {editing !== template.id && (
                <ItemActions
                  className="absolute right-0.5 top-0.5 rounded bg-white/95"
                  hidden={hidden}
                  onRename={onRename ? () => setEditing(template.id) : null}
                  onToggleHidden={() => (hidden ? hid.unhide(template.id) : hid.hide(template.id))}
                  onDelete={onDelete ? () => onDelete(template, name) : null}
                  deleteTitle={tr("Удалить для всех (можно восстановить)")}
                />
              )}
            </div>
          );
        })}
      </div>
      {!visible.length && <div className="py-2 text-center text-[11px] text-zinc-400">{tr("Все готовые шаблоны скрыты.")}</div>}
      <HiddenFooter
        count={hid.countIn(alive.map((t) => t.id))}
        show={hid.showHidden}
        onToggle={() => hid.setShowHidden(!hid.showHidden)}
        onRestoreAll={hid.unhideAll}
        extra={deleted > 0 && onRestoreDeleted ? (
          <>
            <span>{tr("Удалённые: {0}", deleted)}</span>
            <button type="button" className="text-blue-600 hover:underline" onClick={onRestoreDeleted}>{tr("восстановить")}</button>
          </>
        ) : null}
      />
    </div>
  );
}
