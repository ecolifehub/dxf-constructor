import React, { useEffect, useRef } from "react";

// Меню по правому щелчку на чертеже. items: [{ label, icon, onClick, disabled, hint }].
// Закрывается щелчком мимо, Escape и после выбора пункта.
export default function CanvasContextMenu({ menu, items, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!menu) return undefined;
    const away = (e) => { if (!ref.current?.contains(e.target)) onClose(); };
    const key = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("mousedown", away, true);
    window.addEventListener("keydown", key);
    window.addEventListener("wheel", onClose, { passive: true });
    return () => {
      window.removeEventListener("mousedown", away, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("wheel", onClose);
    };
  }, [menu, onClose]);
  if (!menu) return null;
  return (
    <div
      ref={ref}
      role="menu"
      className="absolute z-40 min-w-[200px] rounded-md border border-zinc-200 bg-white py-1 text-sm shadow-lg"
      style={{ left: menu.x, top: menu.y }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((it) => {
        const Icon = it.icon;
        return (
          <button
            key={it.label}
            type="button"
            role="menuitem"
            disabled={it.disabled}
            onClick={() => { onClose(); it.onClick(); }}
            className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-zinc-100 disabled:cursor-not-allowed disabled:text-zinc-300 disabled:hover:bg-transparent"
          >
            {Icon && <Icon className="h-4 w-4 shrink-0" />}
            <span className="flex-1">{it.label}</span>
            {it.hint && <span className="text-[11px] text-zinc-400">{it.hint}</span>}
          </button>
        );
      })}
    </div>
  );
}
