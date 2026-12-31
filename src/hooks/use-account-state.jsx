import { useContext, useEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import AuthContext from "@/lib/AuthContext";
import { useStoredState } from "@/hooks/use-stored-state";

// Как useStoredState, но значение ещё и хранится в учётной записи на сервере
// (сущность UserPref, id = ключ:пользователь): переживает смену браузера,
// компьютера и очистку браузера. Браузерная копия — для быстрого старта.
export function useAccountState(key, initial, isValid = () => true) {
  const [value, setValue] = useStoredState(key, initial, isValid);
  const { user } = useContext(AuthContext) || {};
  const name = user?.email || user?.full_name || "";
  const id = name ? `${key}:${name}`.replace(/[^A-Za-z0-9_.:-]/g, "_").slice(0, 80) : "";
  const sync = useRef({ id: "", loaded: false, sent: null, exists: false });
  const [loadedId, setLoadedId] = useState("");

  // Загрузка: значение из учётной записи главнее браузерного.
  useEffect(() => {
    if (!id) return undefined;
    let alive = true;
    sync.current = { id, loaded: false, sent: null, exists: false };
    base44.entities.UserPref.get(id).then((item) => {
      if (!alive) return;
      const v = item?.value;
      sync.current.exists = !!item;
      if (v !== undefined && isValid(v)) { sync.current.sent = JSON.stringify(v); setValue(v); }
    }).catch(() => {}).finally(() => { if (alive) { sync.current.loaded = true; setLoadedId(id); } });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Сохранение: после загрузки каждое изменение уходит в учётную запись.
  useEffect(() => {
    const s = sync.current;
    if (!id || s.id !== id || !s.loaded || loadedId !== id) return undefined;
    const raw = JSON.stringify(value);
    if (raw === s.sent) return undefined;
    const t = setTimeout(() => {
      s.sent = raw;
      const repo = base44.entities.UserPref;
      (s.exists ? repo.update(id, { value }) : repo.create({ id, value }))
        .then(() => { s.exists = true; })
        .catch(() => { s.sent = null; });
    }, 600);
    return () => clearTimeout(t);
  }, [id, value, loadedId]);

  return [value, setValue];
}
