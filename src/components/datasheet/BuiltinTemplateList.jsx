import React, { useRef, useState } from "react";
import { FilePlus2, PenLine } from "lucide-react";
import { builtinDxfTemplates } from "@/lib/dxfTemplates";
import { tr } from "@/lib/i18n";
import { useHiddenItems } from "@/hooks/use-hidden-items";
import { HiddenFooter, ItemActions, RenameInput } from "@/components/datasheet/library/ItemActions";

// Название готового шаблона: своё (переименован для всех) или стандартное.
export function builtinName(template, presets = {}) {
  return presets[template.id]?.name || tr(template.label);
}

// Готовые шаблоны — только DXF: встроенные и загруженные через «Импорт».
// Щелчок кладёт шаблон на текущий лист. Переименование и удаление — общие для
// всех (встроенные — через «Preset», загруженные — сама запись DxfTemplate),
// скрытие — только в этом браузере.
export default function BuiltinTemplateList({ onLoad, presets = {}, onRename, onDelete, onRestoreDeleted, userTemplates = [], onRenameUser, onDeleteUser, onEdit, onImportFiles, onFromDrawing }) {
  const fileRef = useRef(null);
  const hid = useHiddenItems("builtin");
  const [editing, setEditing] = useState(null);
  const builtins = builtinDxfTemplates();
  const alive = builtins.filter((t) => !presets[t.id]?.deleted);
  const deleted = builtins.length - alive.length;
  const items = [
    ...alive.map((t) => ({ key: t.id, template: t, name: builtinName(t, presets), user: false })),
    ...userTemplates.map((t) => ({ key: t.id, template: t, name: t.name || tr("Шаблон"), user: true })),
  ];
  const visible = items.filter((it) => hid.showHidden || !hid.isHidden(it.key));
  const load = (it) => editing !== it.key && onLoad({ ...it.template, name: it.name });
  return (
    <div>
      <div className="grid grid-cols-2 gap-1.5">
        {visible.map((it) => {
          const hidden = hid.isHidden(it.key);
          return (
            <div
              key={it.key}
              role="button"
              tabIndex={0}
              title={tr("Добавить на лист")}
              onClick={() => load(it)}
              onKeyDown={(e) => { if (e.key === "Enter") load(it); }}
              className={`group relative flex min-h-[34px] cursor-pointer items-start gap-1 rounded-md border bg-white px-2 py-1.5 text-left text-[11px] leading-tight hover:border-zinc-400 ${hidden ? "border-dashed border-zinc-300 text-zinc-400" : "border-zinc-200 text-zinc-700"}`}
            >
              {editing === it.key ? (
                <RenameInput
                  value={it.name}
                  onCommit={(v) => { setEditing(null); (it.user ? onRenameUser : onRename)?.(it.template, v); }}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <span className="min-w-0 flex-1 break-words">
                  {it.name}
                  {it.user && it.template.width > 0 && (
                    <span className="block text-[10px] text-zinc-400">{Math.round(it.template.width)}×{Math.round(it.template.height)} {tr("мм")}</span>
                  )}
                </span>
              )}
              {editing !== it.key && (
                <ItemActions
                  className="absolute right-0.5 top-0.5 rounded bg-white/95"
                  hidden={hidden}
                  onRename={(it.user ? onRenameUser : onRename) ? () => setEditing(it.key) : null}
                  onEdit={onEdit ? () => onEdit(it.template, it.name, it.user) : null}
                  editTitle={tr("Изменить форму: шаблон откроется в «Рисовании» на новой вкладке")}
                  onToggleHidden={() => (hidden ? hid.unhide(it.key) : hid.hide(it.key))}
                  onDelete={(it.user ? onDeleteUser : onDelete) ? () => (it.user ? onDeleteUser : onDelete)(it.template, it.name) : null}
                  deleteTitle={it.user ? tr("Удалить шаблон для всех") : tr("Удалить для всех (можно восстановить)")}
                />
              )}
            </div>
          );
        })}
      </div>
      {!visible.length && <div className="py-2 text-center text-[11px] text-zinc-400">{tr("Все готовые шаблоны скрыты.")}</div>}
      {(onImportFiles || onFromDrawing) && (
        <div className="mt-1.5 flex gap-1.5">
          {onImportFiles && (
            <>
              <input ref={fileRef} type="file" accept=".dxf,.dwg" multiple className="hidden" onChange={(e) => { const files = [...(e.target.files || [])]; e.target.value = ""; if (files.length) onImportFiles(files); }} />
              <button type="button" onClick={() => fileRef.current?.click()} className="flex flex-1 items-center justify-center gap-1 rounded-md border border-dashed border-zinc-300 px-2 py-1 text-[11px] text-zinc-600 hover:border-zinc-400 hover:bg-zinc-50" title={tr("Загрузить один или несколько DXF / DWG в шаблоны")}>
                <FilePlus2 className="h-3.5 w-3.5" /> {tr("Из DXF / DWG")}
              </button>
            </>
          )}
          {onFromDrawing && (
            <button type="button" onClick={onFromDrawing} className="flex flex-1 items-center justify-center gap-1 rounded-md border border-dashed border-zinc-300 px-2 py-1 text-[11px] text-zinc-600 hover:border-zinc-400 hover:bg-zinc-50" title={tr("Замкнутые контуры текущего рисунка — новым шаблоном")}>
              <PenLine className="h-3.5 w-3.5" /> {tr("Из рисунка")}
            </button>
          )}
        </div>
      )}
      <p className="mt-1.5 text-[10px] leading-snug text-zinc-400">{tr("Шаблоны хранятся как DXF. Щелчок — на лист; значок пера — изменить форму в «Рисовании».")}</p>
      <HiddenFooter
        count={hid.countIn(items.map((it) => it.key))}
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
