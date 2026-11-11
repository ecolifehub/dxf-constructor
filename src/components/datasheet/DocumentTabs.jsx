import React, { useEffect, useRef } from "react";
import { FileText, Plus, X } from "lucide-react";
import { tr } from "@/lib/i18n";

// Açıq sənədlərin vərəqləri: hər sənəd ayrıca lövhə (artboard) və iş sahəsidir.
// Klik — sənədə keçid, iki dəfə klik — adını dəyişmək, × — bağlamaq, + — yeni sənəd.
export default function DocumentTabs({ docs, activeId, onSelect, onClose, onNew, onRename, compact = false }) {
  const activeRef = useRef(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [activeId]);

  return (
    <div
      role="tablist"
      aria-label={tr("Документы")}
      className={`ui-panel shrink-0 flex items-end gap-0.5 overflow-x-auto border-b border-zinc-200 bg-zinc-100 ${compact ? "px-1 pt-1" : "px-2 pt-1"}`}
      data-testid="document-tabs"
    >
      {docs.map((doc) => {
        const active = doc.id === activeId;
        return (
          <div
            key={doc.id}
            ref={active ? activeRef : null}
            role="tab"
            aria-selected={active}
            tabIndex={0}
            title={doc.title}
            onClick={() => !active && onSelect(doc.id)}
            onDoubleClick={() => onRename(doc.id)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(doc.id); } }}
            onAuxClick={(e) => { if (e.button === 1) { e.preventDefault(); onClose(doc.id); } }}
            className={`group flex shrink-0 cursor-pointer select-none items-center gap-1.5 rounded-t-md border border-b-0 text-xs ${compact ? "h-7 max-w-[150px] pl-2 pr-1" : "h-8 max-w-[220px] pl-3 pr-1.5"} ${
              active
                ? "relative -mb-px border-zinc-200 bg-white font-medium text-zinc-900"
                : "border-transparent text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-800"
            }`}
          >
            <FileText className={`h-3.5 w-3.5 shrink-0 ${active ? "text-blue-600" : "text-zinc-400"}`} />
            <span className="truncate">{doc.title}</span>
            <button
              type="button"
              aria-label={tr("Закрыть документ «{0}»", doc.title)}
              title={tr("Закрыть")}
              onClick={(e) => { e.stopPropagation(); onClose(doc.id); }}
              className={`ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded text-zinc-400 hover:bg-zinc-200 hover:text-zinc-800 ${active || compact ? "" : "opacity-0 group-hover:opacity-100 focus:opacity-100"}`}
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        );
      })}
      <button
        type="button"
        onClick={onNew}
        title={tr("Новый документ")}
        aria-label={tr("Новый документ")}
        className={`mb-0.5 ml-1 flex shrink-0 items-center justify-center rounded text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 ${compact ? "h-6 w-6" : "h-7 w-7"}`}
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}
