import React, { useState } from "react";
import { Layers, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import StartShapes from "./StartShapes";
import { tr } from "@/lib/i18n";

// «+ Фигура» в шапке: те же фигуры, что в «С чего начать», и ниже —
// «Нарисовать контур» и «Форма из панелей (3D)».
export default function AddFigureMenu({ onAddShape, onDraw, onOpenRibs }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className="gap-1.5" title={tr("Добавить фигуру")}>
          <Plus className="w-4 h-4" />
          {tr("Фигура")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[360px] p-3">
        <div className="text-sm font-semibold text-zinc-900">{tr("Добавить фигуру на лист")}</div>
        <StartShapes onCreate={(data, name) => { setOpen(false); onAddShape(data, name); }} />
        <div className="mt-3 space-y-2">
          {onDraw && (
            <Button className="w-full gap-1.5" size="sm" onClick={() => { setOpen(false); onDraw(); }}>
              <Pencil className="h-3.5 w-3.5" /> {tr("Нарисовать контур")}
            </Button>
          )}
          {onOpenRibs && (
            <Button variant="outline" className="w-full gap-1.5" size="sm" onClick={() => { setOpen(false); onOpenRibs(); }}>
              <Layers className="h-3.5 w-3.5" /> {tr("Форма из панелей (3D)")}
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
