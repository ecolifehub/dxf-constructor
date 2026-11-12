import React from "react";
import { ChevronDown } from "lucide-react";
import { useStoredState } from "@/hooks/use-stored-state";

// Блок правой панели: заголовок сворачивает и разворачивает содержимое
// (положение запоминается).
export default function LibrarySection({ id, title, count, className = "", children }) {
  const [open, setOpen] = useStoredState(`dxf.section.${id}`, true, (v) => typeof v === "boolean");
  return (
    <section className={`ui-card p-3 ${className}`}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 text-left"
      >
        <span className="flex items-center gap-1">
          <ChevronDown className={`h-4 w-4 text-blue-500 transition-transform ${open ? "" : "-rotate-90"}`} />
          <h3 className="text-sm font-bold uppercase tracking-wide text-blue-700">{title}</h3>
        </span>
        {count != null && <span className="text-[11px] font-semibold text-blue-400">{count}</span>}
      </button>
      {open && <div className="mt-2">{children}</div>}
    </section>
  );
}
