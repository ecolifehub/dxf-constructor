import React, { useState, useEffect } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandInput, CommandList, CommandItem, CommandGroup, CommandEmpty } from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Check, Plus, ChevronsUpDown, Trash2, UserCheck, Save } from "lucide-react";
import { base44 } from "@/api/base44Client";

const DEFAULT_MANAGERS = [
  { name: "Менеджер 1", phones: ["+994 50 123-45-67"] },
];

function loadManagers() {
  try {
    const raw = localStorage.getItem("list:managers");
    if (raw) return JSON.parse(raw);
  } catch {}
  return DEFAULT_MANAGERS;
}
function saveManagers(list) {
  localStorage.setItem("list:managers", JSON.stringify(list));
}

export default function ManagerPhoneSelect({ managerValue, phoneValue, onManagerChange, onPhoneChange, onUpdate }) {
  const [managers, setManagers] = useState(loadManagers);
  const [users, setUsers] = useState([]);
  const [mOpen, setMOpen] = useState(false);
  const [pOpen, setPOpen] = useState(false);
  const [mQuery, setMQuery] = useState("");
  const [pQuery, setPQuery] = useState("");
  const [bindOpen, setBindOpen] = useState(false);
  const [uQuery, setUQuery] = useState("");

  useEffect(() => {
    setManagers(loadManagers());
    base44.entities.User.list()
      .then((res) => setUsers(Array.isArray(res) ? res : []))
      .catch(() => setUsers([]));
  }, []);

  const persist = (next) => { setManagers(next); saveManagers(next); };
  const current = managers.find((m) => m.name === managerValue);
  const phones = current ? current.phones : [];

  const findUserByName = (name) => {
    const n = name.trim().toLowerCase();
    return users.find((u) => (u.full_name || "").trim().toLowerCase() === n);
  };

  const filteredM = managers.filter((m) => m.name.toLowerCase().includes(mQuery.toLowerCase().trim()));
  const mExists = managers.some((m) => m.name.toLowerCase() === mQuery.toLowerCase().trim());
  const canAddM = mQuery.trim() && !mExists;
  const matchedUser = canAddM ? findUserByName(mQuery) : null;

  const addManager = () => {
    const name = mQuery.trim();
    if (!name) return;
    const user = findUserByName(name);
    const entry = { name, phones: [] };
    if (user) {
      entry.user_id = user.id;
      entry.user_email = user.email;
    }
    persist([...managers, entry]);
    if (onUpdate) onUpdate(name, "");
    else { onManagerChange(name); onPhoneChange(""); }
    setMQuery("");
    setMOpen(false);
  };

  const selectManager = (m) => {
    if (onUpdate) onUpdate(m.name, m.phones[0] || "");
    else { onManagerChange(m.name); onPhoneChange(m.phones[0] || ""); }
    setMOpen(false);
  };

  // Если введено имя, которого нет в списке — показываем подсказку о сохранении
  const isNewName = managerValue && !managers.some((m) => m.name === managerValue);

  const removeManager = (name) => {
    persist(managers.filter((m) => m.name !== name));
    if (managerValue === name) { onManagerChange(""); onPhoneChange(""); }
  };

  const filteredP = phones.filter((p) => p.toLowerCase().includes(pQuery.toLowerCase().trim()));
  const pExists = phones.some((p) => p === pQuery.trim());
  const canAddP = current && pQuery.trim() && !pExists;
  const addPhone = () => {
    if (!current || !pQuery.trim()) return;
    const ph = pQuery.trim();
    persist(managers.map((m) => (m.name === current.name ? { ...m, phones: [...m.phones, ph] } : m)));
    onPhoneChange(ph);
    setPQuery("");
    setPOpen(false);
  };

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className="space-y-1.5">
        <Label className="text-xs text-muted-foreground">Менеджер заказа</Label>
        <Popover open={mOpen} onOpenChange={setMOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" role="combobox" className="w-full justify-between font-normal h-9">
              <span className={managerValue ? "" : "text-muted-foreground"}>{managerValue || "Выбрать…"}</span>
              <ChevronsUpDown className="w-4 h-4 opacity-50 shrink-0" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[280px] p-0" align="start">
            <Command shouldFilter={false}>
              <CommandInput placeholder="Поиск / новый менеджер…" value={mQuery} onValueChange={setMQuery} />
              <CommandList className="max-h-64">
                <CommandEmpty>Не найдено</CommandEmpty>
                <CommandGroup>
                  {filteredM.map((m) => (
                    <div key={m.name} className="group flex items-center pr-1">
                      <CommandItem onSelect={() => selectManager(m)} className="flex-1">
                        <Check className={m.name === managerValue ? "w-4 h-4 opacity-100" : "w-4 h-4 opacity-0"} />
                        <span className="truncate">{m.name}</span>
                        {m.user_id && (
                          <UserCheck className="w-3 h-3 text-emerald-600 ml-auto shrink-0" />
                        )}
                      </CommandItem>
                      <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive opacity-0 group-hover:opacity-100" onClick={() => removeManager(m.name)} title="Удалить">
                        <Trash2 className="w-3 h-3" />
                      </Button>
                    </div>
                  ))}
                </CommandGroup>
                {canAddM && (
                  <CommandGroup>
                    <CommandItem onSelect={addManager}>
                      <Plus className="w-4 h-4" />
                      <span>Сохранить: «{mQuery.trim()}»</span>
                    </CommandItem>
                    {matchedUser && (
                      <div className="px-2 py-1 text-[10px] text-emerald-600 flex items-center gap-1">
                        <UserCheck className="w-3 h-3" />
                        Найден пользователь системы: {matchedUser.email}
                      </div>
                    )}
                  </CommandGroup>
                )}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
        {isNewName && (
          <div className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5">
            <Save className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span className="text-[11px] text-amber-700 flex-1">Сохранить «{managerValue}» в список?</span>
            <Button
              size="sm"
              variant="outline"
              className="h-6 px-2 text-[11px] border-amber-300 text-amber-700 hover:bg-amber-100"
              onClick={() => {
                const user = findUserByName(managerValue);
                const entry = { name: managerValue, phones: phoneValue ? [phoneValue] : [] };
                if (user) { entry.user_id = user.id; entry.user_email = user.email; }
                persist([...managers, entry]);
              }}
            >
              Сохранить
            </Button>
          </div>
        )}
        {current?.user_id ? (
          <Badge variant="outline" className="text-[10px] text-emerald-700 border-emerald-300 bg-emerald-50 w-fit">
            <UserCheck className="w-3 h-3 mr-1" />
            {current.user_email || "Привязан к пользователю системы"}
          </Badge>
        ) : managerValue ? (
          <Popover open={bindOpen} onOpenChange={setBindOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="h-6 px-2 text-[11px] text-blue-700 border-blue-300 hover:bg-blue-50 w-fit">
                <UserCheck className="w-3 h-3 mr-1" />
                Привязать к пользователю
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[280px] p-0" align="start">
              <Command shouldFilter={false}>
                <CommandInput placeholder="Поиск пользователя…" value={uQuery} onValueChange={setUQuery} />
                <CommandList className="max-h-56">
                  <CommandEmpty>Не найдено</CommandEmpty>
                  <CommandGroup>
                    {users
                      .filter((u) => (u.full_name || u.email || "").toLowerCase().includes(uQuery.toLowerCase().trim()))
                      .map((u) => (
                        <CommandItem
                          key={u.id}
                          onSelect={() => {
                            persist(
                              managers.map((m) =>
                                m.name === managerValue
                                  ? { ...m, user_id: u.id, user_email: u.email }
                                  : m
                              )
                            );
                            setBindOpen(false);
                            setUQuery("");
                          }}
                        >
                          <div className="flex flex-col">
                            <span className="truncate">{u.full_name || u.email}</span>
                            {u.full_name && u.email && (
                              <span className="text-[10px] text-muted-foreground truncate">{u.email}</span>
                            )}
                          </div>
                        </CommandItem>
                      ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs text-muted-foreground">Контактный тел</Label>
        <Popover open={pOpen} onOpenChange={setPOpen}>
          <PopoverTrigger asChild>
            <Button variant="outline" role="combobox" className="w-full justify-between font-normal h-9" disabled={!managerValue}>
              <span className={phoneValue ? "" : "text-muted-foreground"}>{phoneValue || "Выбрать…"}</span>
              <ChevronsUpDown className="w-4 h-4 opacity-50 shrink-0" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[280px] p-0" align="start">
            <Command shouldFilter={false}>
              <CommandInput placeholder="Поиск / новый телефон…" value={pQuery} onValueChange={setPQuery} />
              <CommandList className="max-h-64">
                <CommandEmpty>Не найдено</CommandEmpty>
                <CommandGroup>
                  {filteredP.map((p) => (
                    <CommandItem key={p} onSelect={() => { onPhoneChange(p); setPOpen(false); }}>
                      <Check className={p === phoneValue ? "w-4 h-4 opacity-100" : "w-4 h-4 opacity-0"} />
                      <span className="truncate">{p}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
                {canAddP && (
                  <CommandGroup>
                    <CommandItem onSelect={addPhone}>
                      <Plus className="w-4 h-4" />
                      <span>Добавить: «{pQuery.trim()}»</span>
                    </CommandItem>
                  </CommandGroup>
                )}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}