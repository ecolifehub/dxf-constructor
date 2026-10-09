import React from "react";
import { Button } from "@/components/ui/button";
import { Pencil, Trash2, Eraser, Square, Spline, PenLine, Move, Scissors, Circle, Disc, Divide, MoveHorizontal, Ruler } from "lucide-react";

function ToolButton({ icon: Icon, label, onClick, disabled, active }) {
  return (
    <div className="group relative">
      <Button
        size="icon"
        variant={active ? "default" : "outline"}
        onClick={onClick}
        disabled={disabled}
        className="h-9 w-9"
        title={label}
      >
        <Icon className="w-4 h-4" />
      </Button>
      <span className="pointer-events-none absolute left-full ml-2 top-1/2 -translate-y-1/2 whitespace-nowrap rounded bg-zinc-900 px-2 py-1 text-[11px] text-white opacity-0 group-hover:opacity-100 transition-opacity z-50 shadow-md">
        {label}
      </span>
    </div>
  );
}

export default function ContourDrawToolbar({
  drawTool = null,
  onToolChange,
  onClear,
  onDeleteObject,
  hasSelection = false,
  onAddSquare,
  onAddArc,
  onAddCircle,
  drawOffsetScope = "contour",
  onOffsetScopeChange,
  splitOpen = false,
  onToggleSplit,
  showDims = false,
  onToggleDims,
}) {
  return (
    <div className="absolute top-3 left-3 z-30 flex flex-col items-center gap-1.5 bg-white border border-zinc-300 rounded-lg shadow-lg p-2">
      <div className="flex items-center justify-center pb-1.5 border-b border-zinc-200">
        <Pencil className="w-4 h-4 text-blue-600" />
      </div>
      <ToolButton
        icon={PenLine}
        label="Выделить контур или отрезок одним кликом"
        active={drawTool === "select"}
        onClick={() => onToolChange?.("select")}
      />
      <ToolButton
        icon={Disc}
        label="Вершины: переместить, добавить, удалить (Del)"
        active={drawTool === "vertex"}
        onClick={() => onToolChange?.("vertex")}
      />
      <ToolButton
        icon={Move}
        label="Смещение с копированием: копия рядом с оригиналом (Δ мм)"
        active={drawTool === "edge"}
        onClick={() => onToolChange?.("edge")}
      />
      {drawTool === "edge" && (
        <div className="flex flex-col gap-0.5 w-full">
          <button
            type="button"
            onClick={() => onOffsetScopeChange?.("contour")}
            title="Смещать весь объект целиком"
            className={`text-[10px] leading-tight py-1 rounded border ${drawOffsetScope === "contour" ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-300 hover:bg-zinc-50"}`}
          >
            Контур
          </button>
          <button
            type="button"
            onClick={() => onOffsetScopeChange?.("edge")}
            title="Смещать только отрезок"
            className={`text-[10px] leading-tight py-1 rounded border ${drawOffsetScope === "edge" ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-300 hover:bg-zinc-50"}`}
          >
            Отрезок
          </button>
        </div>
      )}
      <ToolButton
        icon={Scissors}
        label="Обрезать: протяните линию реза"
        active={drawTool === "cut"}
        onClick={() => onToolChange?.("cut")}
      />
      <ToolButton
        icon={Divide}
        label="Разделить на части: линии деления и симметричное деление"
        active={splitOpen}
        onClick={onToggleSplit}
      />
      <ToolButton
        icon={MoveHorizontal}
        label="Измерить расстояние: первый клик — начало, второй — конец"
        active={drawTool === "measure"}
        onClick={() => onToolChange?.("measure")}
      />
      <ToolButton
        icon={Ruler}
        label="Показать размеры: длины рёбер, полуоси, диаметр"
        active={showDims}
        onClick={onToggleDims}
      />
      <div className="w-6 h-px bg-zinc-200 my-0.5" />
      <ToolButton icon={Square} label="Добавить квадрат" onClick={onAddSquare} />
      <ToolButton icon={Spline} label="Добавить дугу (настоящая дуга)" onClick={onAddArc} />
      <ToolButton icon={Circle} label="Добавить окружность" onClick={onAddCircle} />
      <div className="w-6 h-px bg-zinc-200 my-0.5" />
      <ToolButton icon={Trash2} label="Удалить выбранный объект" onClick={onDeleteObject} disabled={!hasSelection} />
      <ToolButton icon={Eraser} label="Очистить всё" onClick={onClear} />
    </div>
  );
}