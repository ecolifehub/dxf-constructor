import React, { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Pencil, Trash2, Eraser, Square, Spline, PenLine, Move, Scissors, Circle, Disc, Divide, MoveHorizontal, Ruler, GripHorizontal, Combine, Undo2, Redo2 } from "lucide-react";
import { tr } from "@/lib/i18n";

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

function IconMini({ icon: Icon, label, onClick, disabled }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className="flex h-7 w-[17px] items-center justify-center rounded text-zinc-600 hover:bg-zinc-100 disabled:opacity-30 disabled:hover:bg-transparent"
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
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
  onUnion,
  showDims = false,
  onToggleDims,
  position = { x: 12, y: 12 },
  onMove,
  onUndo,
  onRedo,
  canUndo = false,
  canRedo = false,
}) {
  const boxRef = useRef(null);

  // Панель перетаскивается за ручку сверху и не выходит за пределы рабочей области.
  const startDrag = (e) => {
    if (e.button !== 0) return;
    const box = boxRef.current;
    const parent = box?.offsetParent;
    if (!box || !parent) return;
    e.preventDefault();
    const start = { x: e.clientX, y: e.clientY, left: position.x, top: position.y };
    const move = (ev) => {
      const maxX = Math.max(0, parent.clientWidth - box.offsetWidth);
      const maxY = Math.max(0, parent.clientHeight - box.offsetHeight);
      onMove?.({
        x: Math.min(maxX, Math.max(0, start.left + ev.clientX - start.x)),
        y: Math.min(maxY, Math.max(0, start.top + ev.clientY - start.y)),
      });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return (
    <div
      ref={boxRef}
      style={{ left: position.x, top: position.y }}
      className="absolute z-30 flex flex-col items-center gap-1.5 bg-white border border-zinc-300 rounded-lg shadow-lg p-2"
    >
      <div
        onPointerDown={startDrag}
        title={tr("Перетащите панель")}
        className="flex w-full cursor-grab touch-none select-none items-center justify-center gap-1 pb-1.5 border-b border-zinc-200 active:cursor-grabbing"
      >
        <Pencil className="w-3.5 h-3.5 text-blue-600" />
        <GripHorizontal className="w-3.5 h-3.5 text-zinc-400" />
      </div>
      <div className="flex gap-1">
        <IconMini icon={Undo2} label={tr("Отменить (Ctrl+Z)")} onClick={onUndo} disabled={!canUndo} />
        <IconMini icon={Redo2} label={tr("Вернуть (Ctrl+Shift+Z)")} onClick={onRedo} disabled={!canRedo} />
      </div>
      <ToolButton
        icon={PenLine}
        label={tr("Выделить: клик по объекту или рамка мышью (слева направо — целиком внутри, справа налево — всё задетое; Ctrl — добавить)")}
        active={drawTool === "select"}
        onClick={() => onToolChange?.("select")}
      />
      <ToolButton
        icon={Disc}
        label={tr("Вершины: переместить, добавить, удалить (Del)")}
        active={drawTool === "vertex"}
        onClick={() => onToolChange?.("vertex")}
      />
      <ToolButton
        icon={Move}
        label={tr("Смещение с копированием: копия рядом с оригиналом (Δ мм)")}
        active={drawTool === "edge"}
        onClick={() => onToolChange?.("edge")}
      />
      {drawTool === "edge" && (
        <div className="flex flex-col gap-0.5 w-full">
          <button
            type="button"
            onClick={() => onOffsetScopeChange?.("contour")}
            title={tr("Смещать весь объект целиком")}
            className={`text-[10px] leading-tight py-1 rounded border ${drawOffsetScope === "contour" ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-300 hover:bg-zinc-50"}`}
          >
            {tr("Контур")}
          </button>
          <button
            type="button"
            onClick={() => onOffsetScopeChange?.("edge")}
            title={tr("Смещать только отрезок")}
            className={`text-[10px] leading-tight py-1 rounded border ${drawOffsetScope === "edge" ? "bg-zinc-900 text-white border-zinc-900" : "bg-white text-zinc-600 border-zinc-300 hover:bg-zinc-50"}`}
          >
            {tr("Отрезок")}
          </button>
        </div>
      )}
      <ToolButton
        icon={Scissors}
        label={tr("Обрезать: клик по линии между пересечениями")}
        active={drawTool === "cut"}
        onClick={() => onToolChange?.("cut")}
      />
      <ToolButton
        icon={Divide}
        label={tr("Разделить на части: линии деления и симметричное деление")}
        active={drawTool === "split"}
        onClick={() => onToolChange?.("split")}
      />
      <ToolButton
        icon={MoveHorizontal}
        label={tr("Измерить расстояние: первый клик — начало, второй — конец")}
        active={drawTool === "measure"}
        onClick={() => onToolChange?.("measure")}
      />
      <ToolButton
        icon={Ruler}
        label={tr("Показать размеры: длины рёбер, углы, радиусы дуг, полуоси, диаметр")}
        active={showDims}
        onClick={onToggleDims}
      />
      <div className="w-6 h-px bg-zinc-200 my-0.5" />
      <ToolButton icon={Square} label={tr("Добавить квадрат")} onClick={onAddSquare} />
      <ToolButton icon={Spline} label={tr("Добавить дугу (настоящая дуга)")} onClick={onAddArc} />
      <ToolButton icon={Circle} label={tr("Добавить окружность")} onClick={onAddCircle} />
      <ToolButton icon={Combine} label={tr("Объединить: замкнутые контуры в один, внутренние линии удаляются")} onClick={onUnion} />
      <div className="w-6 h-px bg-zinc-200 my-0.5" />
      <ToolButton icon={Trash2} label={tr("Удалить выбранный объект")} onClick={onDeleteObject} disabled={!hasSelection} />
      <ToolButton icon={Eraser} label={tr("Очистить всё")} onClick={onClear} />
    </div>
  );
}