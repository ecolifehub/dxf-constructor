import React from "react";
import { BUILTIN_TEMPLATES } from "@/lib/builtinTemplates";
import { tr } from "@/lib/i18n";

// Готовые формы: клик загружает шаблон в выбранную фигуру.
export default function BuiltinTemplateList({ onLoad }) {
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {BUILTIN_TEMPLATES.map((template) => (
        <button
          key={template.id}
          type="button"
          onClick={() => onLoad(template)}
          className="rounded-md border border-zinc-200 bg-white px-2 py-1.5 text-left text-[11px] leading-tight text-zinc-700 hover:border-zinc-400"
        >
          {tr(template.label)}
        </button>
      ))}
    </div>
  );
}
