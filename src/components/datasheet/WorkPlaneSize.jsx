import React, { useState } from "react";
import { Check, ChevronDown, MoveRight, Pencil, Plus, X } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useStoredState } from "@/hooks/use-stored-state";
import { PLANE_CUSTOM_KEY, PLANE_DEFAULT_KEY, FALLBACK_PLANE, planeKey, planeList, samePlane, validPlane } from "@/lib/planeSizes";
import { tr } from "@/lib/i18n";
import { CalcInput } from "@/components/ui/calc-input";

const fmt = (p) => `${p.width} × ${p.height}`;

// Названия рабочих областей в шапке (когда их больше одной): переключение и цель
// для перетаскивания фигур (data-ws-drop читает DatasheetConstructor).
export function WorkspaceChips({ workspaces, activeId, onSwitch }) {
  if (!workspaces || workspaces.length < 2) return null;
  return (
    <div className="flex max-w-[34vw] items-center gap-1 overflow-x-auto" role="tablist" aria-label={tr("Рабочие области")}>
      {workspaces.map((w) => (
        <button
          key={w.id}
          type="button"
          role="tab"
          aria-selected={w.id === activeId}
          data-ws-drop={w.id === activeId ? undefined : w.id}
          onClick={() => onSwitch(w.id)}
          title={w.id === activeId ? tr("Открытая рабочая область") : tr("Открыть. Перетащите сюда фигуру, чтобы перенести её в эту область.")}
          className={`h-8 max-w-[160px] shrink-0 truncate rounded-md border px-2 text-xs ${w.id === activeId ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-200 bg-white text-zinc-700 hover:border-blue-400 hover:bg-blue-50"}`}
        >
          {w.name}
        </button>
      ))}
    </div>
  );
}

// Рабочая область: ширина и высота вручную или выбором из списка размеров.
// Галочка в строке списка — этот размер по умолчанию (новые листы, первый запуск).
// compact — в шапке рядом с режимами: «Лист» Ш × В и список одной строкой.
export default function WorkPlaneSize({ plane, onChange, compact = false, workspaces = null }) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useStoredState(PLANE_CUSTOM_KEY, [], Array.isArray);
  const [def, setDef] = useStoredState(PLANE_DEFAULT_KEY, FALLBACK_PLANE, validPlane);
  const list = planeList(custom);
  const inList = list.some((p) => samePlane(p, plane));
  const pick = (p) => { onChange({ width: p.width, height: p.height }); setOpen(false); };
  const removeCustom = (p) => {
    setCustom((prev) => prev.filter((x) => !samePlane(x, p)));
    if (samePlane(def, p)) setDef(FALLBACK_PLANE);
  };
  const fields = compact ? (
    <>
      <span className="max-w-[110px] truncate text-[11px] text-muted-foreground" title={tr("Рабочая область: размер плоскости, мм")}>{workspaces ? (workspaces.list.find((w) => w.id === workspaces.activeId)?.name || tr("Рабочая область")) : tr("Лист")}</span>
      <CalcInput className="h-9 w-[68px] px-2 text-center" value={plane.width} onChange={(e) => onChange({ ...plane, width: Number(e.target.value) || 0 })} title={tr("Ширина рабочей плоскости, мм")} aria-label={tr("Ширина")} />
      <span className="text-xs text-zinc-400">×</span>
      <CalcInput className="h-9 w-[68px] px-2 text-center" value={plane.height} onChange={(e) => onChange({ ...plane, height: Number(e.target.value) || 0 })} title={tr("Высота рабочей плоскости, мм")} aria-label={tr("Высота")} />
    </>
  ) : (
    <>
      <div className="min-w-0 flex-1 space-y-1">
        <Label className="text-[11px] text-muted-foreground">{tr("Ширина")}</Label>
        <CalcInput value={plane.width} onChange={(e) => onChange({ ...plane, width: Number(e.target.value) || 0 })} />
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <Label className="text-[11px] text-muted-foreground">{tr("Высота")}</Label>
        <CalcInput value={plane.height} onChange={(e) => onChange({ ...plane, height: Number(e.target.value) || 0 })} />
      </div>
    </>
  );
  return (
    <div className={compact ? "" : "space-y-1"}>
      <div className={compact ? "flex items-center gap-1.5" : "flex items-end gap-2"}>
        {fields}
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-input bg-background text-zinc-600 hover:bg-zinc-50"
              title={tr("Выбрать размер из списка")}
              aria-label={tr("Выбрать размер из списка")}
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 p-2">
            <div className="mb-1 flex items-center justify-between px-1 text-[11px] text-muted-foreground">
              <span>{tr("Размер, мм")}</span>
              <span>{tr("По умолчанию")}</span>
            </div>
            <div className="max-h-64 space-y-0.5 overflow-y-auto">
              {list.map((p) => {
                const isDef = samePlane(def, p);
                const current = samePlane(plane, p);
                return (
                  <div key={planeKey(p)} className={`group flex items-center gap-1 rounded px-1 py-0.5 ${current ? "bg-zinc-100" : "hover:bg-zinc-50"}`}>
                    <button type="button" className="min-w-0 flex-1 truncate py-1 text-left font-mono text-sm" onClick={() => pick(p)} title={tr("Применить к листу")}>
                      {fmt(p)}
                    </button>
                    {!p.preset && (
                      <button type="button" className="rounded p-1 text-zinc-400 opacity-0 hover:text-red-600 group-hover:opacity-100" onClick={() => removeCustom(p)} title={tr("Убрать из списка")} aria-label={tr("Убрать из списка")}>
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isDef}
                      aria-label={tr("По умолчанию: {0}", fmt(p))}
                      title={isDef ? tr("Размер по умолчанию") : tr("Сделать размером по умолчанию")}
                      onClick={() => setDef({ width: p.width, height: p.height })}
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${isDef ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white"}`}
                    >
                      {isDef && <Check className="h-3 w-3" />}
                    </button>
                  </div>
                );
              })}
            </div>
            {!inList && validPlane(plane) && (
              <button
                type="button"
                className="mt-1 flex w-full items-center gap-1.5 rounded border border-dashed border-zinc-300 px-2 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50"
                onClick={() => setCustom((prev) => [...prev, { width: Number(plane.width), height: Number(plane.height) }])}
              >
                <Plus className="h-3.5 w-3.5" />{tr("Добавить {0} в список", fmt(plane))}
              </button>
            )}
            <p className="mt-1.5 px-1 text-[10px] leading-snug text-zinc-400">{tr("Галочка — размер для новых листов и при открытии программы.")}</p>
            {workspaces && (
              <div className="mt-2 border-t border-zinc-200 pt-2">
                <div className="mb-1 px-1 text-[11px] text-muted-foreground">{tr("Рабочие области")}</div>
                <div className="max-h-48 space-y-0.5 overflow-y-auto">
                  {workspaces.list.map((w) => {
                    const current = w.id === workspaces.activeId;
                    return (
                      <div key={w.id} className={`group flex items-center gap-1 rounded px-1 py-0.5 ${current ? "bg-zinc-100" : "hover:bg-zinc-50"}`}>
                        <button type="button" className="min-w-0 flex-1 truncate py-1 text-left text-sm" onClick={() => { workspaces.onSwitch(w.id); setOpen(false); }} title={current ? tr("Открытая рабочая область") : tr("Открыть")}>
                          {current && <Check className="mr-1 inline h-3.5 w-3.5" />}{w.name}
                        </button>
                        {!current && workspaces.selected > 0 && (
                          <button type="button" className="flex items-center gap-0.5 rounded px-1 py-0.5 text-[11px] text-blue-600 hover:bg-blue-50" onClick={() => { setOpen(false); workspaces.onTransfer(w.id); }} title={tr("Перенести выделенные фигуры в эту область")}>
                            <MoveRight className="h-3.5 w-3.5" />{workspaces.selected}
                          </button>
                        )}
                        <button type="button" className="rounded p-1 text-zinc-400 opacity-0 hover:text-zinc-800 group-hover:opacity-100" onClick={() => { setOpen(false); workspaces.onRename(w.id); }} title={tr("Переименовать")} aria-label={tr("Переименовать")}>
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {workspaces.list.length > 1 && (
                          <button type="button" className="rounded p-1 text-zinc-400 opacity-0 hover:text-red-600 group-hover:opacity-100" onClick={() => { setOpen(false); workspaces.onDelete(w.id); }} title={tr("Удалить область")} aria-label={tr("Удалить область")}>
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
                <button type="button" className="mt-1 flex w-full items-center gap-1.5 rounded border border-dashed border-zinc-300 px-2 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50" onClick={() => { setOpen(false); workspaces.onAdd(); }}>
                  <Plus className="h-3.5 w-3.5" />{tr("Добавить рабочую область")}
                </button>
                <p className="mt-1.5 px-1 text-[10px] leading-snug text-zinc-400">{tr("У каждой области свои книги и листы. Фигуру можно перетащить на название области в шапке или перенести кнопкой со стрелкой.")}</p>
              </div>
            )}
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
