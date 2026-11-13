import React, { useState } from "react";
import { RotateCcw, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { objectMetrics } from "@/lib/drawObjects";
import { arcFromBulge } from "@/lib/contourArcs";
import { vertexAngles } from "@/lib/measureLabels";
import { tr } from "@/lib/i18n";
import { CalcInput } from "@/components/ui/calc-input";
import { evalNumber } from "@/lib/calc";

const n1 = (v) => (Math.round((Number(v) || 0) * 10) / 10).toFixed(1);

// Значение размера: щелчок открывает поле, Enter применяет (как в CAD).
function EditableChip({ label, value, suffix = "", onCommit, title }) {
  const [edit, setEdit] = useState(null);
  const [error, setError] = useState("");
  const base = "rounded border px-1.5 py-0.5 font-mono text-[10px]";
  if (!onCommit) {
    return (
      <span className={`${base} border-zinc-200 bg-zinc-50 text-zinc-700`}>
        <span className="text-zinc-400">{label}</span> {n1(value)}{suffix}
      </span>
    );
  }
  if (edit !== null) {
    return (
      <form
        className="relative inline-flex"
        onSubmit={(e) => {
          e.preventDefault();
          const err = onCommit(evalNumber(edit));
          if (err) setError(err);
          else { setEdit(null); setError(""); }
        }}
      >
        <span className={`${base} border-blue-600 bg-white text-zinc-700 flex items-center gap-0.5`}>
          <span className="text-zinc-400">{label}</span>
          <input
            autoFocus
            onFocus={(e) => e.target.select()}
            value={edit}
            onChange={(e) => { setEdit(e.target.value); setError(""); }}
            onKeyDown={(e) => { if (e.key === "Escape") { setEdit(null); setError(""); } }}
            onBlur={() => { setEdit(null); setError(""); }}
            inputMode="decimal"
            className="w-14 bg-transparent text-right focus:outline-none"
          />
          {suffix}
        </span>
        {error && <span className="absolute left-0 top-full z-10 mt-0.5 whitespace-nowrap rounded bg-red-600 px-1.5 py-0.5 text-[10px] text-white">{error}</span>}
      </form>
    );
  }
  return (
    <button
      type="button"
      title={title || tr("Щёлкните, чтобы изменить")}
      onClick={() => setEdit(n1(value))}
      className={`${base} border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-blue-400 hover:bg-blue-50`}
    >
      <span className="text-zinc-400">{label}</span> {n1(value)}{suffix}
    </button>
  );
}

// Поворот выделенного: угол в градусах (+ — против часовой стрелки) и ±90°.
function RotateRow({ onRotate }) {
  const [deg, setDeg] = useState(15);
  return (
    <div className="flex items-center gap-1 border-t border-zinc-200 pt-2 text-[11px]">
      <span className="text-zinc-400">{tr("Поворот")}</span>
      <button type="button" title={tr("Повернуть на 90° по часовой")} onClick={() => onRotate(-90)} className="rounded border border-zinc-300 p-1 hover:bg-zinc-50">
        <RotateCw className="h-3 w-3" />
      </button>
      <button type="button" title={tr("Повернуть на 90° против часовой")} onClick={() => onRotate(90)} className="rounded border border-zinc-300 p-1 hover:bg-zinc-50">
        <RotateCcw className="h-3 w-3" />
      </button>
      <CalcInput
        as="input"
        value={deg}
        step={1}
        onChange={(e) => setDeg(Number(e.target.value))}
        onKeyDown={(e) => { if (e.key === "Enter" && Number.isFinite(deg)) onRotate(deg); }}
        title={tr("Угол, °: плюс — против часовой стрелки")}
        className="w-14 rounded border border-zinc-300 px-1 py-0.5 text-right font-mono"
      />
      <span>°</span>
      <button type="button" onClick={() => Number.isFinite(deg) && onRotate(deg)} className="ml-auto rounded border border-zinc-300 px-2 py-0.5 hover:bg-zinc-50">
        {tr("Повернуть")}
      </button>
    </div>
  );
}

export default function ObjectDimensions({ object, index = 0, selectedVertex = null, onSplit, onRotate, onEditDimension }) {
  if (!object) {
    return (
      <div className="text-[11px] leading-relaxed text-zinc-400">
        {tr("Выберите контур или отрезок — здесь появятся его размеры.")}
      </div>
    );
  }

  const m = objectMetrics(object);
  // Настоящие углы в вершинах (по касательным; плавные стыки с дугами не считаются).
  const angles = (object.ellipse || m.circle) ? [] : vertexAngles(object);
  // Радиусы дуг по рёбрам (у прямого ребра — null).
  const pts = object.points || [];
  const arcs = pts.map((p, i) => {
    const arc = Number(p.bulge) && pts.length > 1 ? arcFromBulge(p, pts[(i + 1) % pts.length], p.bulge) : null;
    return arc ? arc.r : null;
  });
  const edit = onEditDimension || null;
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
            <EditableChip label="Rx:" value={m.rx} onCommit={edit ? (v) => edit("rx", 0, v) : null} />
            <EditableChip label="Ry:" value={m.ry} onCommit={edit ? (v) => edit("ry", 0, v) : null} />
          </>
        )}
        {m.circle && <EditableChip label="Ø:" value={m.d} onCommit={edit ? (v) => edit("dia", 0, v) : null} />}
        {!object.ellipse && !m.circle && m.segLengths.map((len, i) => (
          arcs[i]
            ? <EditableChip key={i} label={`${i + 1}: R`} value={arcs[i]} onCommit={edit ? (v) => edit("r", i, v) : null} title={tr("Радиус дуги: щёлкните, чтобы изменить")} />
            : <EditableChip key={i} label={`${i + 1}:`} value={len} onCommit={edit ? (v) => edit("s", i, v) : null} />
        ))}
      </div>

      {angles.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {angles.map((a) => (
            <EditableChip key={a.index} label={`∠${a.index + 1}:`} value={a.deg} suffix="°" onCommit={edit ? (v) => edit("a", a.index, v) : null} />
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

      {onRotate && !m.circle && <RotateRow onRotate={onRotate} />}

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