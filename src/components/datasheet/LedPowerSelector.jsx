import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { Plus, Trash2, Pencil, Check, X, Zap, Layers, ChevronDown, ChevronRight } from "lucide-react";

const STORAGE_KEY = "list:ledPowerModels";

const DEFAULT_LIST = [
  { id: "d1", model: "Osram 2835 0.2W", wattsPerMeter: 10 },
  { id: "d2", model: "Osram 2835 0.5W", wattsPerMeter: 15 },
  { id: "d3", model: "Samsung LM301B", wattsPerMeter: 12 },
];

function loadList() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return DEFAULT_LIST;
}
function saveList(list) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}
function uid() {
  return Math.random().toString(36).slice(2, 9);
}

export default function LedPowerSelector({ data, onApply }) {
  const [list, setList] = useState(() => loadList());
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [applied, setApplied] = useState(false);

  const [adding, setAdding] = useState(false);
  const [newModel, setNewModel] = useState("");
  const [newWatts, setNewWatts] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editModel, setEditModel] = useState("");
  const [editWatts, setEditWatts] = useState("");

  useEffect(() => { saveList(list); }, [list]);

  const lengthM = (Number(data.length_mm) || 0) / 1000;
  const selected = list.find((x) => x.id === selectedId);
  const qty = Number(quantity) || 0;
  const wattsPerMeter = selected ? (Number(selected.wattsPerMeter) || 0) * qty : 0;
  const totalWatts = lengthM > 0 ? Math.round(wattsPerMeter * lengthM) : 0;

  const handleApply = () => {
    if (totalWatts > 0) {
      onApply("power_w", totalWatts);
      setApplied(true);
      setTimeout(() => setApplied(false), 1500);
    }
  };

  const commitAdd = () => {
    const m = newModel.trim();
    const w = Number(newWatts) || 0;
    if (!m || w <= 0) return;
    const entry = { id: uid(), model: m, wattsPerMeter: w };
    setList([...list, entry]);
    setSelectedId(entry.id);
    setNewModel("");
    setNewWatts("");
    setAdding(false);
  };

  const startEdit = (e) => {
    setEditingId(e.id);
    setEditModel(e.model);
    setEditWatts(String(e.wattsPerMeter));
  };
  const commitEdit = () => {
    const m = editModel.trim();
    const w = Number(editWatts) || 0;
    if (!m || w <= 0) { setEditingId(null); return; }
    setList(list.map((x) => (x.id === editingId ? { ...x, model: m, wattsPerMeter: w } : x)));
    setEditingId(null);
  };
  const removeEntry = (id) => {
    setList(list.filter((x) => x.id !== id));
    if (selectedId === id) setSelectedId("");
  };

  return (
    <div className="mt-3 rounded-md bg-violet-50/60 border border-violet-200 p-3 space-y-2.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 text-xs font-medium text-violet-900 w-full"
      >
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        <Zap className="w-3.5 h-3.5" />
        <span className="flex-1 text-left">Расчёт мощности по LED-модели</span>
        {selectedId && !open && (
          <span className="text-[11px] font-normal text-muted-foreground truncate">
            {list.find((x) => x.id === selectedId)?.model}
          </span>
        )}
      </button>

      {open && (
        <div className="space-y-2.5">
          {/* List of models */}
          <div className="space-y-1.5">
            {list.map((e) => (
              <div key={e.id} className="flex items-center gap-1.5 rounded-md bg-white border border-violet-100 px-2 py-1.5">
                {editingId === e.id ? (
                  <>
                    <Input
                      value={editModel}
                      onChange={(ev) => setEditModel(ev.target.value)}
                      className="h-7 text-xs flex-1"
                      autoFocus
                      placeholder="Модель"
                    />
                    <Input
                      type="number"
                      value={editWatts}
                      onChange={(ev) => setEditWatts(ev.target.value)}
                      className="h-7 text-xs w-20"
                      placeholder="Вт/м"
                    />
                    <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={commitEdit} title="Сохранить">
                      <Check className="w-3.5 h-3.5" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={() => setEditingId(null)} title="Отмена">
                      <X className="w-3.5 h-3.5" />
                    </Button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setSelectedId(e.id)}
                      className={`flex-1 flex items-center gap-2 text-left text-xs min-w-0 ${selectedId === e.id ? "font-semibold text-violet-900" : "text-foreground"}`}
                    >
                      <span className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center shrink-0 ${selectedId === e.id ? "bg-violet-600 border-violet-600" : "border-zinc-300"}`}>
                        {selectedId === e.id && <Check className="w-2.5 h-2.5 text-white" />}
                      </span>
                      <span className="truncate">{e.model}</span>
                      <span className="text-muted-foreground shrink-0">· {e.wattsPerMeter} Вт/м</span>
                    </button>
                    <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={() => startEdit(e)} title="Редактировать">
                      <Pencil className="w-3 h-3" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0 text-destructive hover:text-destructive" onClick={() => removeEntry(e.id)} title="Удалить">
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </>
                )}
              </div>
            ))}
          </div>

          {/* Add new entry */}
          {adding ? (
            <div className="flex items-center gap-1.5 rounded-md border border-dashed border-violet-300 px-2 py-1.5">
              <Input
                value={newModel}
                onChange={(e) => setNewModel(e.target.value)}
                className="h-7 text-xs flex-1"
                autoFocus
                placeholder="Модель светодиода"
              />
              <Input
                type="number"
                value={newWatts}
                onChange={(e) => setNewWatts(e.target.value)}
                className="h-7 text-xs w-20"
                placeholder="Вт/м"
              />
              <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={commitAdd} title="Добавить">
                <Check className="w-3.5 h-3.5" />
              </Button>
              <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={() => setAdding(false)} title="Отмена">
                <X className="w-3.5 h-3.5" />
              </Button>
            </div>
          ) : (
            <Button type="button" size="sm" variant="outline" className="h-7 w-full text-xs border-dashed" onClick={() => setAdding(true)}>
              <Plus className="w-3.5 h-3.5 mr-1" /> Добавить модель
            </Button>
          )}

          {/* Quantity + result */}
          <div className="space-y-1.5 pt-1 border-t border-violet-200/60">
            <Label className="text-xs text-muted-foreground flex items-center gap-1">
              <Layers className="w-3 h-3" /> Количество рядов на 1 м
            </Label>
            <Input
              type="number"
              min="1"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              disabled={!selectedId}
            />
          </div>
          <div className="flex items-center gap-2 rounded-md bg-white border border-violet-100 px-3 py-2">
            <div className="flex-1 text-xs space-y-0.5">
              <div>
                <span className="text-muted-foreground">Вт/м: </span>
                <span className="font-semibold text-violet-900">{wattsPerMeter > 0 ? `${wattsPerMeter} Вт/м` : "—"}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Итого ({lengthM > 0 ? `${lengthM} м` : "L?"}): </span>
                <span className="font-semibold text-violet-900">{totalWatts > 0 ? `${totalWatts} Вт` : "—"}</span>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              className="h-7 text-xs"
              disabled={totalWatts <= 0}
              onClick={handleApply}
            >
              {applied ? <Check className="w-3.5 h-3.5 mr-1" /> : null}
              {applied ? "Готово" : "Применить"}
            </Button>
          </div>
          {!selectedId && (
            <p className="text-[11px] text-muted-foreground">Выберите модель светодиода из списка.</p>
          )}
        </div>
      )}
    </div>
  );
}