import React from "react";
import { Button } from "@/components/ui/button";
import { ArrowUp, ArrowDown, X, Plus } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getFieldLabel, getAvailableToAdd } from "@/lib/luminaireTypes";

// Редактор видимых полей даташита с сортировкой по приоритету
export default function FieldConfigEditor({ visibleFields, onChange, lang = "ru", typeDef, data }) {
  const available = getAvailableToAdd(typeDef, visibleFields);
  const [adding, setAdding] = React.useState("");

  const moveUp = (idx) => {
    if (idx === 0) return;
    const next = [...visibleFields];
    [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
    onChange(next);
  };

  const moveDown = (idx) => {
    if (idx === visibleFields.length - 1) return;
    const next = [...visibleFields];
    [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
    onChange(next);
  };

  const remove = (key) => {
    onChange(visibleFields.filter((f) => f !== key));
  };

  const add = (key) => {
    if (!key || visibleFields.includes(key)) return;
    onChange([...visibleFields, key]);
    setAdding("");
  };

  return (
    <div className="space-y-2">
      <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
        Поля даташита ({visibleFields.length})
      </div>
      <div className="space-y-1">
        {visibleFields.map((key, idx) => (
          <div key={key} className="flex items-center gap-1.5 bg-zinc-50 border border-zinc-200 rounded-md px-2 py-1.5">
            <span className="text-[10px] text-zinc-400 w-5 text-center">{idx + 1}</span>
            <span className="text-xs flex-1 truncate">{getFieldLabel(key, lang, data)}</span>
            <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => moveUp(idx)} disabled={idx === 0}>
              <ArrowUp className="w-3 h-3" />
            </Button>
            <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => moveDown(idx)} disabled={idx === visibleFields.length - 1}>
              <ArrowDown className="w-3 h-3" />
            </Button>
            <Button size="icon" variant="ghost" className="h-6 w-6 text-destructive" onClick={() => remove(key)}>
              <X className="w-3 h-3" />
            </Button>
          </div>
        ))}
      </div>
      {available.length > 0 && (
        <div className="flex items-center gap-2 pt-1">
          <Select value={adding} onValueChange={setAdding}>
            <SelectTrigger size="sm" className="h-8 flex-1">
              <Plus className="w-3.5 h-3.5 mr-1" />
              <SelectValue placeholder="Добавить поле" />
            </SelectTrigger>
            <SelectContent>
              {available.map((key) => (
                <SelectItem key={key} value={key}>{getFieldLabel(key, lang, data)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {adding && (
            <Button size="sm" className="h-8" onClick={() => add(adding)}>
              Добавить
            </Button>
          )}
        </div>
      )}
    </div>
  );
}