import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ListChecks, Wand2, Save } from "lucide-react";
import {
  FIELD_OPTIONS,
  getDefaultFields,
  setDefaultFields,
  buildTechDescFromFields,
} from "@/lib/techDescFields";

export default function TechDescPresetBar({ items, itemEdits, onApplyAll }) {
  const [selected, setSelected] = useState(getDefaultFields);

  const toggle = (key) => {
    setSelected((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const applyToAll = () => {
    const updates = {};
    (items || []).forEach((i) => {
      const qty = Number(itemEdits[i.id]?.quantity) || i.quantity || 0;
      updates[i.id] = {
        ...itemEdits[i.id],
        tech_desc: buildTechDescFromFields(i, qty, selected),
      };
    });
    onApplyAll(updates);
  };

  const saveDefault = () => {
    setDefaultFields(selected);
  };

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <Popover>
        <PopoverTrigger asChild>
          <Button size="sm" variant="outline" className="h-7 text-xs">
            <ListChecks className="w-3.5 h-3.5 mr-1" />
            Поля тех. описания
            {selected.length > 0 && (
              <span className="ml-1 rounded bg-zinc-200 px-1 text-[10px]">
                {selected.length}
              </span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-64 p-0" align="start">
          <div className="p-3 max-h-64 overflow-y-auto space-y-2">
            <div className="text-xs font-medium text-muted-foreground mb-1">
              Выберите поля для всех позиций
            </div>
            {FIELD_OPTIONS.map((opt) => (
              <label
                key={opt.key}
                className="flex items-center gap-2 text-xs cursor-pointer"
              >
                <Checkbox
                  checked={selected.includes(opt.key)}
                  onCheckedChange={() => toggle(opt.key)}
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
        </PopoverContent>
      </Popover>
      <Button
        size="sm"
        className="h-7 text-xs"
        onClick={applyToAll}
        disabled={!selected.length}
        title="Применить выбранные поля ко всем позициям заказа"
      >
        <Wand2 className="w-3.5 h-3.5 mr-1" />
        Применить ко всем
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="h-7 text-xs"
        onClick={saveDefault}
        title="Сохранить выбранные поля как набор по умолчанию для будущих заказов"
      >
        <Save className="w-3.5 h-3.5 mr-1" />
        По умолчанию
      </Button>
    </div>
  );
}