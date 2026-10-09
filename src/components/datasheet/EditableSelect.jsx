import React, { useState, useEffect } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandInput, CommandList, CommandItem, CommandGroup, CommandEmpty } from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Check, Pencil, Trash2, Plus, ChevronsUpDown } from "lucide-react";

const DEFAULTS = {
  diffuser: ["Молочный опаловый", "Призматический", "Прозрачный", "Колотый лёд", "Сатин", "Микропризма"],
  model: ["ECOLIFE LINEAR", "LINEAR LUMINAIRE", "ECOLIFE PRO", "LINEAR OFFICE", "INDUSTRIAL LINEAR"],
  chip_type: ["SMD 2835", "SMD 3030", "SMD 3528", "SMD 5050", "SMD 5630", "SMD 5730", "COB", "EMC 3030", "FCOB"],
};

function loadList(key) {
  try {
    const raw = localStorage.getItem(`list:${key}`);
    if (raw) return JSON.parse(raw);
  } catch {}
  return DEFAULTS[key] || [];
}
function saveList(key, list) {
  localStorage.setItem(`list:${key}`, JSON.stringify(list));
}

export default function EditableSelect({ value, onChange, storageKey, placeholder = "Выбрать…" }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(() => loadList(storageKey));
  const [query, setQuery] = useState("");
  const [editingVal, setEditingVal] = useState(null);
  const [editText, setEditText] = useState("");

  useEffect(() => { setList(loadList(storageKey)); }, [storageKey]);

  const persist = (next) => { setList(next); saveList(storageKey, next); };

  const filtered = list.filter((o) => o.toLowerCase().includes(query.toLowerCase().trim()));
  const exactExists = list.some((o) => o.toLowerCase() === query.toLowerCase().trim());
  const canAdd = query.trim() && !exactExists;

  const addOption = () => {
    const v = query.trim();
    if (!v) return;
    persist([...list, v]);
    onChange(v);
    setQuery("");
    setOpen(false);
  };

  const saveEdit = () => {
    const v = editText.trim();
    if (!v) { setEditingVal(null); return; }
    persist(list.map((o) => (o === editingVal ? v : o)));
    if (value === editingVal) onChange(v);
    setEditingVal(null);
  };
  const removeOption = (o) => persist(list.filter((x) => x !== o));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" className="w-full justify-between font-normal h-9">
          <span className={value ? "" : "text-muted-foreground"}>{value || placeholder}</span>
          <ChevronsUpDown className="w-4 h-4 opacity-50 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[280px] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Поиск…" value={query} onValueChange={setQuery} />
          <CommandList className="max-h-64">
            <CommandEmpty>Не найдено</CommandEmpty>
            <CommandGroup>
              {filtered.map((o) => (
                <div key={o} className="group flex items-center pr-1">
                  {editingVal === o ? (
                    <div className="flex items-center gap-1 flex-1 px-2 py-1">
                      <Input
                        value={editText}
                        onChange={(e) => setEditText(e.target.value)}
                        className="h-7"
                        autoFocus
                        onKeyDown={(e) => { if (e.key === "Enter") saveEdit(); if (e.key === "Escape") setEditingVal(null); }}
                      />
                      <Button size="icon" className="h-7 w-7 shrink-0" onClick={saveEdit}><Check className="w-3.5 h-3.5" /></Button>
                    </div>
                  ) : (
                    <>
                      <CommandItem onSelect={() => { onChange(o); setOpen(false); }} className="flex-1">
                        <Check className={o === value ? "w-4 h-4 opacity-100" : "w-4 h-4 opacity-0"} />
                        <span className="truncate">{o}</span>
                      </CommandItem>
                      <div className="flex opacity-0 group-hover:opacity-100 transition-opacity">
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => { setEditingVal(o); setEditText(o); }} title="Редактировать">
                          <Pencil className="w-3 h-3" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => removeOption(o)} title="Удалить">
                          <Trash2 className="w-3 h-3" />
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </CommandGroup>
            {canAdd && (
              <CommandGroup>
                <CommandItem onSelect={addOption}>
                  <Plus className="w-4 h-4" />
                  <span>Добавить: «{query.trim()}»</span>
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}