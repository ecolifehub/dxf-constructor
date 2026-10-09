import React, { useState, useEffect } from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { ListChecks, Wand2, RotateCcw } from "lucide-react";
import {
  FIELD_OPTIONS,
  buildTechDescFromFields,
  buildDefaultTechDesc,
  detectFieldsFromValue,
  getDefaultFields,
} from "@/lib/techDescFields";

export {
  FIELD_OPTIONS,
  buildTechDescFromFields,
  buildDefaultTechDesc,
  getDefaultFields,
  setDefaultFields,
} from "@/lib/techDescFields";

export default function ItemTechDescEditor({ item, qty, value, onChange }) {
  const [selected, setSelected] = useState(() =>
    value ? detectFieldsFromValue(item, qty, value) : getDefaultFields()
  );

  useEffect(() => {
    setSelected(value ? detectFieldsFromValue(item, qty, value) : getDefaultFields());
  }, [value, item, qty]);

  const toggle = (key) => {
    setSelected((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const generate = () => {
    onChange(buildTechDescFromFields(item, qty, selected));
  };

  const reset = () => {
    onChange("");
    setSelected([]);
  };

  return (
    <div className="flex items-start gap-1">
      <div className="text-[11px] text-muted-foreground leading-snug whitespace-pre-line flex-1">
        {value || buildDefaultTechDesc(item, qty)}
      </div>
      <Popover>
        <PopoverTrigger asChild>
          <Button size="sm" variant="ghost" className="h-6 w-6 p-0 shrink-0">
            <ListChecks className="w-3.5 h-3.5" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-64 p-0" align="start">
          <div className="p-3 max-h-64 overflow-y-auto space-y-2">
            <div className="text-xs font-medium text-muted-foreground mb-1">
              Выберите поля
            </div>
            {FIELD_OPTIONS.map((opt) => {
              const val = opt.get(item, qty);
              return (
                <label key={opt.key} className="flex items-center gap-2 text-xs cursor-pointer">
                  <Checkbox
                    checked={selected.includes(opt.key)}
                    onCheckedChange={() => toggle(opt.key)}
                    disabled={!val}
                  />
                  <span className={val ? "" : "text-muted-foreground/50"}>
                    {opt.label}
                  </span>
                </label>
              );
            })}
          </div>
          <div className="p-2 border-t border-zinc-100 flex gap-1.5">
            <Button size="sm" className="h-7 text-xs flex-1" onClick={generate} disabled={!selected.length}>
              <Wand2 className="w-3.5 h-3.5 mr-1" />
              Применить
            </Button>
            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={reset} title="Сбросить к авто">
              <RotateCcw className="w-3.5 h-3.5" />
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}