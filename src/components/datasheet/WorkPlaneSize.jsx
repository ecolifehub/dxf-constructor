import React, { useState } from "react";
import { Check, ChevronDown, MoveRight, Pencil, Plus, X } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useStoredState } from "@/hooks/use-stored-state";
import { PLANE_CUSTOM_KEY, PLANE_DEFAULT_KEY, FALLBACK_PLANE, planeKey, planeList, samePlane, validPlane } from "@/lib/planeSizes";
import { tr } from "@/lib/i18n";
import { CalcInput } from "@/components/ui/calc-input";

const fmt = (p) => `${p.width} × ${p.height}`;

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
  const activeWs = workspaces?.list.find((w) => w.id === workspaces.activeId);
  const fields = compact ? (
    <div className="flex h-9 items-center rounded-md border border-input bg-background px-3 text-sm font-medium" title={tr("Рабочая область: размер плоскости, мм")}>
      <span className="max-w-[220px] truncate">{activeWs ? `${activeWs.name} ${plane.width}x${plane.height}` : `${tr("Лист")} ${plane.width}x${plane.height}`}</span>
    </div>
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
        {compact && workspaces && (
          <button type="button" onClick={workspaces.onAdd} className="flex h-9 shrink-0 items-center gap-1 rounded-md border border-input bg-background px-2 text-sm text-zinc-700 hover:bg-zinc-50" title={tr("Добавить макет")} aria-label={tr("Добавить макет")}>
            <Plus className="h-4 w-4" />{tr("Макет")}
          </button>
        )}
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
          <PopoverContent align="end" className="w-[22rem] p-2">
            {workspaces && (
              <div className="mb-2 border-b border-zinc-200 pb-2">
                <div className="mb-1 grid grid-cols-[1fr_64px_64px_auto] items-center gap-1 px-1 text-[11px] text-muted-foreground">
                  <span>{tr("Макеты")}</span><span className="text-center">{tr("Ширина")}</span><span className="text-center">{tr("Высота")}</span><span />
                </div>
                <div className="max-h-64 space-y-0.5 overflow-y-auto">
                  {workspaces.list.map((w) => {
                    const current = w.id === workspaces.activeId;
                    return (
                      <div key={w.id} className={`group grid grid-cols-[1fr_64px_64px_auto] items-center gap-1 rounded px-1 py-0.5 ${current ? "bg-zinc-100" : "hover:bg-zinc-50"}`}>
                        <button type="button" className="min-w-0 truncate py-1 text-left text-sm" onClick={() => { workspaces.onSwitch(w.id); setOpen(false); }} title={current ? tr("Открытый макет") : tr("Открыть")}>
                          {current && <Check className="mr-1 inline h-3.5 w-3.5" />}{w.name}
                        </button>
                        <CalcInput className="h-7 px-1 text-center text-xs" value={w.plane.width} onChange={(e) => workspaces.onSize(w.id, { ...w.plane, width: Number(e.target.value) || 0 })} aria-label={tr("Ширина")} />
                        <CalcInput className="h-7 px-1 text-center text-xs" value={w.plane.height} onChange={(e) => workspaces.onSize(w.id, { ...w.plane, height: Number(e.target.value) || 0 })} aria-label={tr("Высота")} />
                        <span className="flex items-center">
                          {!current && workspaces.selected > 0 && (
                            <button type="button" className="flex items-center gap-0.5 rounded px-1 py-0.5 text-[11px] text-blue-600 hover:bg-blue-50" onClick={() => { setOpen(false); workspaces.onTransfer(w.id); }} title={tr("Перенести выделенные фигуры в этот макет")}>
                              <MoveRight className="h-3.5 w-3.5" />{workspaces.selected}
                            </button>
                          )}
                          <button type="button" className="rounded p-1 text-zinc-400 hover:text-zinc-800" onClick={() => { setOpen(false); workspaces.onRename(w.id); }} title={tr("Переименовать")} aria-label={tr("Переименовать")}>
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {workspaces.list.length > 1 && (
                            <button type="button" className="rounded p-1 text-zinc-400 hover:text-red-600" onClick={() => { setOpen(false); workspaces.onDelete(w.id); }} title={tr("Удалить макет")} aria-label={tr("Удалить макет")}>
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <button type="button" className="mt-1 flex w-full items-center gap-1.5 rounded border border-dashed border-zinc-300 px-2 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50" onClick={() => { setOpen(false); workspaces.onAdd(); }}>
                  <Plus className="h-3.5 w-3.5" />{tr("Добавить макет")}
                </button>
                <p className="mt-1.5 px-1 text-[10px] leading-snug text-zinc-400">{tr("Макеты видны рядом: щелчок по макету открывает его, фигуру можно перетащить на другой макет.")}</p>
              </div>
            )}
            <div className="mb-1 flex items-center justify-between px-1 text-[11px] text-muted-foreground">
              <span>{tr("Размер, мм (применить к открытому макету)")}</span>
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
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
