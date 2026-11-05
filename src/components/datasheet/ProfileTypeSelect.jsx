import React, { useState, useEffect } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandInput, CommandList, CommandItem, CommandGroup, CommandEmpty } from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Check, Pencil, Trash2, Plus, ChevronsUpDown } from "lucide-react";
import { tr } from "@/lib/i18n";

const DEFAULT_OPTIONS = [
  { value: "rectangular", label: tr("Прямоугольный") },
  { value: "rounded", label: tr("Скруглённый") },
  { value: "asymmetric", label: tr("Асимметричный") },
  { value: "recessed", label: tr("Встраиваемый") },
  { value: "pendant", label: tr("Подвесной") },
];

const STORAGE_KEY = "list:profile_type";

function loadList() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return DEFAULT_OPTIONS;
}
function saveList(list) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

function slugify(label) {
  return label.toLowerCase().trim().replace(/[^a-z0-9а-я]+/gi, "_").replace(/^_|_$/g, "");
}

export default function ProfileTypeSelect({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(loadList);
  const [query, setQuery] = useState("");
  const [editingVal, setEditingVal] = useState(null);
  const [editText, setEditText] = useState("");

  useEffect(() => { setList(loadList()); }, []);

  const persist = (next) => { setList(next); saveList(next); };

  const filtered = list.filter((o) => o.label.toLowerCase().includes(query.toLowerCase().trim()));
  const exactExists = list.some((o) => o.label.toLowerCase() === query.toLowerCase().trim());
  const canAdd = query.trim() && !exactExists;

  const selectedLabel = list.find((o) => o.value === value)?.label || tr("Не выбирать");

  const addOption = () => {
    const label = query.trim();
    if (!label) return;
    const val = slugify(label);
    persist([...list, { value: val, label }]);
    onChange(val);
    setQuery("");
    setOpen(false);
  };

  const saveEdit = () => {
    const label = editText.trim();
    if (!label) { setEditingVal(null); return; }
    persist(list.map((o) => (o.value === editingVal ? { ...o, label } : o)));
    setEditingVal(null);
  };

  const removeOption = (val) => {
    persist(list.filter((o) => o.value !== val));
    if (value === val) onChange("");
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" className="w-full justify-between font-normal h-9">
          <span className={value ? "" : "text-muted-foreground"}>{selectedLabel}</span>
          <ChevronsUpDown className="w-4 h-4 opacity-50 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[280px] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder={tr("Поиск…")} value={query} onValueChange={setQuery} />
          <CommandList className="max-h-64">
            <CommandEmpty>{tr("Не найдено")}</CommandEmpty>
            <CommandGroup>
              <CommandItem onSelect={() => { onChange(""); setOpen(false); }}>
                <Check className={value === "" ? "w-4 h-4 opacity-100" : "w-4 h-4 opacity-0"} />
                <span className="truncate text-muted-foreground">{tr("Не выбирать")}</span>
              </CommandItem>
              {filtered.map((o) => (
                <div key={o.value} className="group flex items-center pr-1">
                  {editingVal === o.value ? (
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
                      <CommandItem onSelect={() => { onChange(o.value); setOpen(false); }} className="flex-1">
                        <Check className={o.value === value ? "w-4 h-4 opacity-100" : "w-4 h-4 opacity-0"} />
                        <span className="truncate">{o.label}</span>
                      </CommandItem>
                      <div className="flex opacity-0 group-hover:opacity-100 transition-opacity">
                        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => { setEditingVal(o.value); setEditText(o.label); }} title={tr("Редактировать")}>
                          <Pencil className="w-3 h-3" />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => removeOption(o.value)} title={tr("Удалить")}>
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
                  <span>{tr("Добавить: «")}{query.trim()}»</span>
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}