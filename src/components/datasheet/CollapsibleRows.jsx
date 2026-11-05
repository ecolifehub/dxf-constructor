import React, { useState } from "react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { ChevronDown, ChevronUp } from "lucide-react";
import { tr } from "@/lib/i18n";

// Показывает только первые defaultVisible строк; остальные раскрываются кнопкой.
// items — массив значений; renderItem(value, index) — рендер одной строки.
export default function CollapsibleRows({ label, items, renderItem, defaultVisible = 1 }) {
  const [expanded, setExpanded] = useState(false);
  if (!items || items.length === 0) return null;
  const hasMore = items.length > defaultVisible;
  const count = expanded ? items.length : Math.min(defaultVisible, items.length);
  return (
    <div className="space-y-2">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {items.slice(0, count).map((item, i) => renderItem(item, i))}
      {hasMore && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 text-[11px] w-full text-muted-foreground"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? (
            <><ChevronUp className="w-3 h-3 mr-1" />{tr("Свернуть")}</>
          ) : (
            <><ChevronDown className="w-3 h-3 mr-1" />{tr("Ещё (")}{items.length - defaultVisible})</>
          )}
        </Button>
      )}
    </div>
  );
}