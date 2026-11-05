import React from "react";
import { Button } from "@/components/ui/button";
import { objectMetrics } from "@/lib/drawObjects";
import { tr } from "@/lib/i18n";

const n1 = (v) => (Math.round((Number(v) || 0) * 10) / 10).toFixed(1);

export default function ObjectDimensions({ object, index = 0, selectedVertex = null, onSplit }) {
  if (!object) {
    return (
      <div className="text-[11px] leading-relaxed text-zinc-400">
        {tr("Выберите контур или отрезок — здесь появятся его размеры.")}
      </div>
    );
  }

  const m = objectMetrics(object);
  const canSplit = !object.closed
    && selectedVertex != null
    && selectedVertex > 0
    && selectedVertex < (object.points || []).length - 1;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <span className="text-[11px] uppercase tracking-[0.15em] text-muted-foreground">
          {object.ellipse ? tr("Эллипс {0}", index + 1) : m.circle ? tr("Окружность {0}", index + 1) : object.closed ? tr("Контур {0}", index + 1) : tr("Отрезок {0}", index + 1)}
        </span>
        <span className="font-mono text-[10px] text-zinc-400">{(object.ellipse || m.circle) ? tr("кривая") : tr("{0} отр.", m.segments)}</span>
      </div>

      <div className="flex flex-wrap gap-1">
        {object.ellipse && (
          <>
            <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-700">
              <span className="text-zinc-400">Rx:</span> {n1(m.rx)}
            </span>
            <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-700">
              <span className="text-zinc-400">Ry:</span> {n1(m.ry)}
            </span>
          </>
        )}
        {m.circle && (
          <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-700">
            <span className="text-zinc-400">Ø:</span> {n1(m.d)}
          </span>
        )}
        {!object.ellipse && !m.circle && m.segLengths.map((len, i) => (
          <span key={i} className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-700">
            <span className="text-zinc-400">{i + 1}:</span> {n1(len)}
          </span>
        ))}
      </div>

      {m.angles.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {m.angles.map((a, i) => (
            <span key={i} className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-zinc-600">
              <span className="text-zinc-400">∠{i + 1}:</span> {n1(a)}°
            </span>
          ))}
        </div>
      )}

      <div className="space-y-0.5 border-t border-zinc-200 pt-2 font-mono text-[11px] text-zinc-700">
        <div className="flex justify-between">
          <span className="text-zinc-400">{tr("Габарит")}</span>
          <span>{n1(m.width)}×{n1(m.height)} {tr("мм")}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-zinc-400">{object.closed ? tr("Периметр") : tr("Длина")}</span>
          <span>{n1(m.total)} {tr("мм")}</span>
        </div>
        {object.closed && (
          <div className="flex justify-between">
            <span className="text-zinc-400">{tr("Площадь")}</span>
            <span>{(m.area / 100).toFixed(2)} {tr("см²")}</span>
          </div>
        )}
      </div>

      {onSplit && !object.ellipse && !m.circle && (
        <Button
          size="sm"
          variant="outline"
          className="w-full h-7 text-[11px]"
          disabled={!canSplit}
          onClick={onSplit}
          title={tr("Разделить отрезок в выбранной вершине")}
        >
          {tr("Разделить на два")}
        </Button>
      )}
    </div>
  );
}