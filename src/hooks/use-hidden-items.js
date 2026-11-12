import { useStoredState } from "@/hooks/use-stored-state";

// Скрытые элементы списка — личная настройка этого браузера: элемент пропадает
// из списка, но не удаляется (вернуть — «Скрытые: N»).
export function useHiddenItems(section) {
  const [hidden, setHidden] = useStoredState(`dxf.hidden.${section}`, [], Array.isArray);
  const [showHidden, setShowHidden] = useStoredState(`dxf.hidden.${section}.show`, false, (v) => typeof v === "boolean");
  const isHidden = (id) => hidden.includes(String(id));
  return {
    hidden,
    isHidden,
    showHidden,
    setShowHidden,
    hide: (id) => setHidden((prev) => (prev.includes(String(id)) ? prev : [...prev, String(id)])),
    unhide: (id) => setHidden((prev) => prev.filter((x) => x !== String(id))),
    unhideAll: () => { setHidden([]); setShowHidden(false); },
    // Сколько из существующих элементов скрыто (удалённые не считаются).
    countIn: (ids) => ids.filter((id) => hidden.includes(String(id))).length,
  };
}
