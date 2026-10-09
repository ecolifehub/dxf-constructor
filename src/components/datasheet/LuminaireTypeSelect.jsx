import React from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LUMINAIRE_TYPES } from "@/lib/luminaireTypes";

export default function LuminaireTypeSelect({ value, onChange, lang = "ru" }) {
  return (
    <Select
      value={value || "linear"}
      onValueChange={(v) => onChange(v)}
    >
      <SelectTrigger size="sm" className="w-[160px]">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {LUMINAIRE_TYPES.map((t) => (
          <SelectItem key={t.value} value={t.value}>
            {t.label.ru}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}