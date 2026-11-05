import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Scissors } from "lucide-react";
import SplitLineButtons from "./SplitLineButtons";
import { tr } from "@/lib/i18n";

// Выплывающая панель режима рисования: деление объекта на части.
// Линии деления становятся обычными отрезками рисунка.
export default function DrawSplitPanel({ vertexCount = 4, onAddLine, onApplySymmetric }) {
  const [enabled, setEnabled] = useState(true);
  const [mode, setMode] = useState("vertices");
  const [segments, setSegments] = useState(4);

  const recommended = Math.max(2, Math.min(20, Number(vertexCount) || 4));
  const count = Math.max(2, Math.min(20, Number(segments) || 4));

  return (
    <div className="absolute top-3 left-[72px] z-30 w-[252px] rounded-lg border border-zinc-300 bg-zinc-50 shadow-lg p-3 space-y-3 max-h-[calc(100%-24px)] overflow-y-auto">
      <label className="flex items-center gap-2 cursor-pointer">
        <Checkbox checked={enabled} onCheckedChange={(v) => setEnabled(!!v)} />
        <Scissors className="w-4 h-4 text-blue-600 shrink-0" />
        <span className="text-xs font-medium text-zinc-800">{tr("Разделить на части")}</span>
      </label>

      {enabled && (
        <>
          <SplitLineButtons onAdd={(axis, side) => onAddLine?.(axis, side)} />

          <div className="space-y-2 border-t border-zinc-200 pt-2">
            <span className="text-[11px] text-muted-foreground">{tr("Симметричное деление")}</span>
            <div className="flex gap-1">
              {[
                { v: "vertices", l: tr("Вершинам") },
                { v: "midpoints", l: tr("Середины") },
              ].map((m) => (
                <button
                  key={m.v}
                  type="button"
                  onClick={() => setMode(m.v)}
                  className={`flex-1 px-1 py-1 rounded text-[10px] border transition-colors ${
                    mode === m.v
                      ? "bg-blue-100 text-blue-700 border-blue-300"
                      : "bg-white text-muted-foreground border-zinc-200 hover:border-zinc-300"
                  }`}
                >
                  {m.l}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => { setMode("vertices"); setSegments(recommended); }}
              className="text-[10px] text-blue-600 hover:underline text-left"
            >
              {tr("Рекомендация: на")} {recommended} {tr("частей")}
            </button>
            <div className="flex items-center gap-1.5">
              <Label className="text-[10px] text-muted-foreground whitespace-nowrap">{tr("Сегментов:")}</Label>
              <Input
                type="number"
                min={2}
                max={20}
                className="w-14 h-7 text-xs"
                value={segments}
                onChange={(e) => setSegments(Number(e.target.value) || 4)}
              />
              <span className="text-[10px] text-muted-foreground">{tr("частей:")} {count}</span>
            </div>
            <Button
              onClick={() => onApplySymmetric?.(mode, count)}
              size="sm"
              variant="outline"
              className="w-full h-8 text-xs"
            >
              {tr("Применить симметрию")}
            </Button>
          </div>

          <p className="text-[10px] leading-tight text-zinc-500">
            {tr("Линии деления остаются в рисунке отрезками. Без выделения делится всё видимое.")}
          </p>
        </>
      )}
    </div>
  );
}