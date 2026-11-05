import React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { MousePointer, Move, Copy, LayoutGrid, CircleDot, Wand2, Scissors, MoreHorizontal, X } from "lucide-react";
import SplitLineButtons from "./SplitLineButtons";
import { tr } from "@/lib/i18n";

const TOOLS = [
  { id: "select", label: tr("Выделить"), icon: MousePointer },
  { id: "move", label: tr("Переместить"), icon: Move },
  { id: "copy", label: tr("Копировать"), icon: Copy },
  { id: "layout", label: tr("Раскладка"), icon: LayoutGrid },
  { id: "holes", label: tr("Отверстия"), icon: CircleDot },
  { id: "optimize", label: tr("Оптимизировать"), icon: Wand2 },
  { id: "split", label: tr("Разделить"), icon: Scissors },
  { id: "more", label: tr("Доп."), icon: MoreHorizontal },
];

function isToolActive(id, interactionMode, es) {
  if (id === "select") return interactionMode === "select";
  if (id === "move") return interactionMode === "move";
  if (id === "copy") return interactionMode === "copy";
  if (id === "layout") return !!es.useLayoutForExport;
  if (id === "holes") return !!es.addHoles;
  if (id === "optimize") return !!es.optimizeHoles;
  if (id === "split") return !!es.split;
  if (id === "more") return !!es.jointEnabled;
  return false;
}

export function MobileToolRail({
  activeTool, setActiveTool,
  interactionMode, setInteractionMode,
  es, set, data, splittable,
  copyCount, setCopyCount, copyStep, setCopyStep,
  copyDirX, setCopyDirX, copyDirY, setCopyDirY,
  interactionRef,
}) {
  const handleTap = (id) => {
    if (activeTool === id) { setActiveTool(null); return; }
    setActiveTool(id);
    if (id === "select") setInteractionMode("select");
    else if (id === "move") setInteractionMode("move");
    else if (id === "copy") setInteractionMode("copy");
    else if (id === "layout") set({ useLayoutForExport: !es.useLayoutForExport });
    else if (id === "holes") set({ addHoles: !es.addHoles });
    else if (id === "optimize") set({ optimizeHoles: !es.optimizeHoles });
    else if (id === "split") set({ split: !es.split });
    else if (id === "more") set({ jointEnabled: !es.jointEnabled });
  };

  return (
    <div className="absolute right-2 top-1/2 -translate-y-1/2 z-20 flex flex-col gap-1 p-1 rounded-lg bg-white/90 backdrop-blur border border-zinc-200 shadow-sm">
      {TOOLS.map((t) => {
        const Icon = t.icon;
        const active = isToolActive(t.id, interactionMode, es);
        const open = activeTool === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => handleTap(t.id)}
            className={`w-9 h-9 rounded-md flex items-center justify-center transition-colors ${
              open ? "ring-2 ring-blue-400" : ""
            } ${active ? "bg-blue-600 text-white" : "text-zinc-600 hover:bg-zinc-100"}`}
            title={t.label}
          >
            <Icon className="w-5 h-5" />
          </button>
        );
      })}
    </div>
  );
}

export function MobileToolPanel({
  activeTool, setActiveTool,
  interactionMode, setInteractionMode,
  es, set, data, splittable,
  copyCount, setCopyCount, copyStep, setCopyStep,
  copyDirX, setCopyDirX, copyDirY, setCopyDirY,
  interactionRef,
}) {
  if (!activeTool) return null;
  const tool = TOOLS.find((t) => t.id === activeTool);
  if (!tool) return null;
  const Icon = tool.icon;
  const setDir = (axis, sign) => interactionRef?.current?.setDir?.(axis, sign);
  const dirBtn = (axis, sign, label) => (
    <button
      type="button"
      onClick={() => setDir(axis, sign)}
      className={`flex-1 h-7 rounded text-[10px] border ${
        (axis === "x" ? copyDirX : copyDirY) === sign
          ? "bg-blue-100 text-blue-700 border-blue-300"
          : "bg-white text-muted-foreground border-zinc-200"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="shrink-0 bg-white border-t border-zinc-200 px-3 py-2 z-30">
      <div className="flex items-center gap-2 mb-1.5">
        <Icon className="w-4 h-4 text-blue-600" />
        <span className="text-xs font-semibold text-zinc-800">{tool.label}</span>
        <button type="button" onClick={() => setActiveTool(null)} className="ml-auto text-zinc-400 hover:text-zinc-600">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="text-[11px]">
        {activeTool === "select" && (
          <p className="text-muted-foreground">{tr("Кликните деталь на модели, чтобы выделить её. Delete — удалить выделенную.")}</p>
        )}
        {activeTool === "move" && (
          <p className="text-muted-foreground">{tr("Перетащите выделенную деталь для перемещения.")}</p>
        )}
        {activeTool === "copy" && (
          <div className="space-y-1.5">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-0.5">
                <Label className="text-[10px] text-muted-foreground">{tr("Кол-во копий")}</Label>
                <Input type="number" min={1} className="h-7 text-xs" value={copyCount} onChange={(e) => setCopyCount(Number(e.target.value) || 1)} />
              </div>
              <div className="space-y-0.5">
                <Label className="text-[10px] text-muted-foreground">{tr("Шаг, мм")}</Label>
                <Input type="number" className="h-7 text-xs" value={copyStep} onChange={(e) => setCopyStep(Number(e.target.value) || 100)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex gap-0.5">{dirBtn("x", "-", "− X")}{dirBtn("x", "+", "+ X")}</div>
              <div className="flex gap-0.5">{dirBtn("y", "-", "− Y")}{dirBtn("y", "+", "+ Y")}</div>
            </div>
            <Button type="button" size="sm" variant="outline" className="w-full h-7 text-xs gap-1" onClick={() => interactionRef?.current?.addFreeCopy?.()}>
              <Copy className="w-3 h-3" /> {tr("Свободная копия")}
            </Button>
          </div>
        )}
        {activeTool === "layout" && (
          <div className="flex items-center gap-2">
            <Checkbox id="rail-layout" checked={!!es.useLayoutForExport} onCheckedChange={(v) => set({ useLayoutForExport: v === true })} />
            <Label htmlFor="rail-layout" className="text-xs cursor-pointer">{tr("Учитывать раскладку при экспорте")}</Label>
          </div>
        )}
        {activeTool === "holes" && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Checkbox id="rail-holes" checked={!!es.addHoles} onCheckedChange={(v) => set({ addHoles: v === true })} />
              <Label htmlFor="rail-holes" className="text-xs cursor-pointer">{tr("Добавить отверстия вдоль контура")}</Label>
            </div>
            {es.addHoles && (
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-0.5">
                  <Label className="text-[10px] text-muted-foreground">{tr("От края")}</Label>
                  <Input type="number" className="h-7 text-xs" value={es.edgeOffset} onChange={(e) => set({ edgeOffset: e.target.value })} />
                </div>
                <div className="space-y-0.5">
                  <Label className="text-[10px] text-muted-foreground">{tr("Шаг")}</Label>
                  <Input type="number" className="h-7 text-xs" value={es.step} onChange={(e) => set({ step: e.target.value })} />
                </div>
                <div className="space-y-0.5">
                  <Label className="text-[10px] text-muted-foreground">{tr("Диаметр")}</Label>
                  <Input type="number" className="h-7 text-xs" value={es.diameter} onChange={(e) => set({ diameter: e.target.value })} />
                </div>
              </div>
            )}
          </div>
        )}
        {activeTool === "optimize" && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Checkbox id="rail-opt" checked={!!es.optimizeHoles} onCheckedChange={(v) => set({ optimizeHoles: v === true })} />
              <Label htmlFor="rail-opt" className="text-xs cursor-pointer">{tr("Оптимизировать отверстия")}</Label>
            </div>
            {es.optimizeHoles && (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-0.5">
                  <Label className="text-[10px] text-muted-foreground">{tr("Ближе чем, мм")}</Label>
                  <Input type="number" min={0} className="h-7 text-xs" value={es.optEdgeMargin} onChange={(e) => set({ optEdgeMargin: Number(e.target.value) || 0 })} />
                </div>
                <div className="space-y-0.5">
                  <Label className="text-[10px] text-muted-foreground">{tr("Отступ от реза")}</Label>
                  <Input type="number" min={0} className="h-7 text-xs" value={es.optAddInset} onChange={(e) => set({ optAddInset: Number(e.target.value) || 0 })} />
                </div>
              </div>
            )}
          </div>
        )}
        {activeTool === "split" && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Checkbox id="rail-split" checked={!!es.split} onCheckedChange={(v) => set({ split: v === true })} />
              <Label htmlFor="rail-split" className="text-xs cursor-pointer">{tr("Разделить на части")}</Label>
            </div>
            {es.split && !splittable && (
              <p className="text-[11px] text-amber-600">{tr("Разделение недоступно для этого контура.")}</p>
            )}
            {es.split && splittable && (
              <>
                <SplitLineButtons onAdd={(axis, side) => interactionRef?.current?.addLine?.(axis, side)} />
                <div className="flex items-center gap-2">
                  <Label className="text-[10px] text-muted-foreground whitespace-nowrap">{tr("Зазор, мм")}</Label>
                  <Input type="number" className="w-20 h-7 text-xs" value={es.gap} onChange={(e) => set({ gap: e.target.value })} />
                  <Button type="button" size="sm" variant="outline" className="h-7 text-xs ml-auto" onClick={() => interactionRef?.current?.applySymmetric?.()}>{tr("Симметрия")}</Button>
                  <Button type="button" size="sm" variant="outline" className="h-7 text-xs" onClick={() => interactionRef?.current?.clearCutLines?.()}>{tr("Очистить")}</Button>
                </div>
              </>
            )}
          </div>
        )}
        {activeTool === "more" && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Checkbox id="rail-joint" checked={!!es.jointEnabled} onCheckedChange={(v) => set({ jointEnabled: v === true })} />
              <Label htmlFor="rail-joint" className="text-xs cursor-pointer">{tr("Шип-паз (мама/папа)")}</Label>
            </div>
            {es.jointEnabled && (
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-0.5">
                  <Label className="text-[10px] text-muted-foreground">{tr("Размер, мм")}</Label>
                  <Input type="number" className="h-7 text-xs" value={es.jointSize} onChange={(e) => set({ jointSize: e.target.value })} />
                </div>
                <div className="space-y-0.5">
                  <Label className="text-[10px] text-muted-foreground">{tr("Доля")}</Label>
                  <Input type="number" min={0} max={1} step={0.1} className="h-7 text-xs" value={es.jointRatio ?? 0.5} onChange={(e) => set({ jointRatio: Number(e.target.value) })} />
                </div>
                <div className="space-y-0.5">
                  <Label className="text-[10px] text-muted-foreground">{tr("Кол-во")}</Label>
                  <Input type="number" min={1} max={10} className="h-7 text-xs" value={es.jointCount ?? 1} onChange={(e) => set({ jointCount: Number(e.target.value) || 1 })} />
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default MobileToolRail;