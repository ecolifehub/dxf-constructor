import React from "react";

// Заголовок группы в панелях: «Автосохранённые», «Шаблоны», группы шаблонов —
// прописными, жирным и синим, чтобы разделы читались с первого взгляда.
export default function GroupHeading({ count, className = "", children }) {
  return (
    <div className={`flex items-center justify-between ${className}`}>
      <h3 className="text-sm font-bold uppercase tracking-wide text-blue-700">{children}</h3>
      {count != null && <span className="text-[11px] font-semibold text-blue-400">{count}</span>}
    </div>
  );
}