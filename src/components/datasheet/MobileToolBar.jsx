import React from "react";
import { Shapes, FilePlus2, CircleDot, Puzzle, Scissors, Info, Eraser } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import StartShapes from "./StartShapes";
import { tr } from "@/lib/i18n";

// Нижняя панель телефона — всё, что нужно для простейшей модели:
// «+ Фигура», «+ Новый» (лист), «Отверстия», «Шип-паз», «Разделение», «Свойства», «Очистить».
const btn = "flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-2 transition-colors";

function Tool({ icon: Icon, label, active, onClick, danger }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={!!active}
      className={`${btn} ${active ? "bg-blue-50 text-blue-600" : danger ? "text-amber-600 active:bg-zinc-100" : "text-zinc-600 active:bg-zinc-100"}`}
    >
      <Icon className="h-5 w-5" />
      <span className="max-w-full truncate text-[10px] font-medium leading-none">{label}</span>
    </button>
  );
}

export default function MobileToolBar({ panel, onPanel, onAddShape, onNewSheet, onClear }) {
  const [shapesOpen, setShapesOpen] = React.useState(false);
  return (
    <nav className="relative z-30 flex shrink-0 items-stretch border-t border-zinc-200 bg-white pb-[env(safe-area-inset-bottom)]">
      <Popover open={shapesOpen} onOpenChange={setShapesOpen}>
        <PopoverTrigger asChild>
          <button type="button" className={`${btn} ${shapesOpen ? "bg-blue-50 text-blue-600" : "text-zinc-600 active:bg-zinc-100"}`}>
            <Shapes className="h-5 w-5" />
            <span className="max-w-full truncate text-[10px] font-medium leading-none">{tr("Фигура")}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent side="top" align="start" sideOffset={8} className="max-h-[70vh] w-[calc(100vw-16px)] overflow-auto p-3">
          <div className="text-sm font-semibold text-zinc-900">{tr("Добавить фигуру на лист")}</div>
          <StartShapes onCreate={(data, name) => { setShapesOpen(false); onAddShape(data, name); }} />
        </PopoverContent>
      </Popover>
      <Tool icon={FilePlus2} label={tr("Новый")} onClick={onNewSheet} />
      <Tool icon={CircleDot} label={tr("Отверстия")} active={panel === "holes"} onClick={() => onPanel("holes")} />
      <Tool icon={Puzzle} label={tr("Шип-паз")} active={panel === "joint"} onClick={() => onPanel("joint")} />
      <Tool icon={Scissors} label={tr("Разделить")} active={panel === "split"} onClick={() => onPanel("split")} />
      <Tool icon={Info} label={tr("Свойства")} active={panel === "props"} onClick={() => onPanel("props")} />
      <Tool icon={Eraser} label={tr("Очистить")} danger onClick={onClear} />
    </nav>
  );
}
