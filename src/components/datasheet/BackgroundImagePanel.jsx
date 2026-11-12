import React, { useEffect, useState } from "react";
import { Eye, EyeOff, Image as ImageIcon, Lock, LockOpen, Ruler, Sparkles, Trash2, X, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { tr } from "@/lib/i18n";
import { bgScale } from "@/lib/bgImage";

const fmt = (v) => String(Math.round(v * 10) / 10);
const parse = (text) => Number(String(text).replace(",", ".").trim());

// Размер числом: Enter или уход с поля применяет, пропорции сохраняются.
function SizeField({ label, value, onCommit }) {
  const [text, setText] = useState(fmt(value));
  useEffect(() => setText(fmt(value)), [value]);
  const commit = () => {
    const v = parse(text);
    if (v > 0 && Math.abs(v - value) > 0.05) onCommit(v);
    else setText(fmt(value));
  };
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-0.5 text-[11px] text-zinc-500">
      {label}
      <input
        type="text"
        inputMode="decimal"
        value={text}
        aria-label={label}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") commit();
          if (e.key === "Escape") setText(fmt(value));
        }}
        className="h-7 w-full rounded-md border border-zinc-300 px-2 text-sm text-zinc-900"
      />
    </label>
  );
}

// Прозрачность числом: Enter или уход с поля применяет (0–90 %).
function TransparencyField({ value, onCommit }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  const commit = () => {
    const v = parse(text);
    if (Number.isFinite(v) && v >= 0) onCommit(v);
    else setText(String(value));
  };
  return (
    <label className="flex shrink-0 items-center gap-0.5">
      <input
        type="text" inputMode="numeric" value={text}
        aria-label={tr("Прозрачность, %")}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") commit(); if (e.key === "Escape") setText(String(value)); }}
        className="h-6 w-10 rounded border border-zinc-300 px-1 text-right text-xs text-zinc-900"
      />
      <span className="text-zinc-700">%</span>
    </label>
  );
}

// Картинки-подложки листа. Ничего не выделено — список всех картинок (показать /
// скрыть, выделить). Выделена одна — её панель: размер, прозрачность, масштаб
// по двум точкам, закрепление, вопрос AI, удаление.
export default function BackgroundImagePanel({ images = [], bg, calibrating, onChange, onToggleHidden, onSelect, onDelete, onCalibrateStart, onCalibrateCancel, onAskAi }) {
  if (!images.length) return null;
  if (!bg && !calibrating) {
    return (
      <div className="absolute bottom-3 right-3 z-20 flex max-h-[45%] w-[260px] flex-col items-end gap-1 overflow-y-auto">
        {images.map((b) => (
          <div key={b.id} className="flex w-full items-center gap-1 rounded-full border border-zinc-200 bg-white/95 py-0.5 pl-3 pr-1 text-xs shadow">
            <ImageIcon className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            <button type="button" className={`min-w-0 flex-1 truncate text-left hover:text-zinc-900 ${b.hidden ? "text-zinc-400" : "text-zinc-700"}`} onClick={() => onSelect(b.id)} title={tr("Настроить картинку")}>
              {b.name || tr("Картинка")}
            </button>
            <Button
              size="icon" variant="ghost" className="h-7 w-7 shrink-0"
              onClick={() => onToggleHidden(b.id)}
              title={b.hidden ? tr("Показать картинку") : tr("Скрыть картинку")}
              aria-label={b.hidden ? tr("Показать картинку") : tr("Скрыть картинку")}
            >
              {b.hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={() => onSelect(b.id)} title={tr("Настроить картинку")} aria-label={tr("Настроить картинку")}>
              <Settings2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>
    );
  }
  if (!bg) return null;
  const eye = (
    <Button
      size="icon" variant="ghost" className="h-7 w-7 shrink-0"
      onClick={() => onChange({ hidden: !bg.hidden })}
      title={bg.hidden ? tr("Показать картинку") : tr("Скрыть картинку")}
      aria-label={bg.hidden ? tr("Показать картинку") : tr("Скрыть картинку")}
    >
      {bg.hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </Button>
  );

  if (calibrating) {
    return (
      <div className="absolute bottom-3 right-3 z-20 w-[300px] rounded-lg border border-red-200 bg-white p-3 text-xs text-zinc-700 shadow-lg">
        <div className="mb-2 flex items-center gap-2 font-semibold text-red-700"><Ruler className="h-4 w-4" />{tr("Масштаб по двум точкам")}</div>
        <p>{tr("Щёлкните на картинке начало и конец размера, который вы знаете (например, длину стороны). Затем введите его в миллиметрах.")}</p>
        <Button size="sm" variant="outline" className="mt-2 w-full" onClick={onCalibrateCancel}>{tr("Отмена")}</Button>
      </div>
    );
  }

  const opacity = Math.round((Number.isFinite(bg.opacity) ? bg.opacity : 0.6) * 100);
  // Прозрачность в процентах: 0 — картинка как есть, 90 — едва видна.
  const transparency = 100 - opacity;
  const setTransparency = (t) => {
    const v = Math.min(90, Math.max(0, Math.round(Number(t))));
    if (Number.isFinite(v)) onChange({ opacity: (100 - v) / 100 });
  };
  return (
    <div className="absolute bottom-3 right-3 z-20 w-[300px] space-y-2 rounded-lg border border-blue-200 bg-white p-3 text-xs shadow-lg" onMouseDown={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-1.5">
        <ImageIcon className="h-4 w-4 shrink-0 text-blue-600" />
        <div className="min-w-0 flex-1 truncate font-semibold text-zinc-900" title={bg.name}>{bg.name || tr("Картинка")}</div>
        {eye}
        <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0" onClick={() => onSelect(null)} title={tr("Закрыть")} aria-label={tr("Закрыть")}>
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="flex gap-2">
        <SizeField label={tr("Ширина, мм")} value={bg.w} onCommit={(w) => onChange({ ...bgScale(bg, w), calibrated: false })} />
        <SizeField label={tr("Высота, мм")} value={bg.h} onCommit={(h) => onChange({ ...bgScale(bg, (h * bg.w) / bg.h), calibrated: false })} />
      </div>
      <div className="flex items-center gap-2 text-[11px] text-zinc-500">
        <span className="shrink-0">{tr("Прозрачность")}</span>
        <input
          type="range" min={0} max={90} step={5} value={transparency}
          aria-label={tr("Прозрачность")}
          onChange={(e) => setTransparency(e.target.value)}
          className="min-w-0 flex-1"
        />
        <TransparencyField value={transparency} onCommit={setTransparency} />
      </div>
      <div className="flex gap-1.5">
        <Button size="sm" variant="outline" className="h-8 flex-1 gap-1 px-2 text-xs" onClick={onCalibrateStart} title={tr("Задать масштаб: две точки на картинке и их реальное расстояние")}>
          <Ruler className="h-3.5 w-3.5" />{tr("По двум точкам")}
        </Button>
        <Button
          size="sm" variant={bg.locked ? "secondary" : "outline"} className="h-8 gap-1 px-2 text-xs"
          onClick={() => onChange({ locked: !bg.locked })}
          title={bg.locked ? tr("Открепить: картинку можно двигать") : tr("Закрепить: картинка не двигается мышью")}
        >
          {bg.locked ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
          {bg.locked ? tr("Закреплена") : tr("Закрепить")}
        </Button>
        <Button size="icon" variant="outline" className="h-8 w-8 shrink-0 text-destructive hover:text-destructive" onClick={onDelete} title={tr("Удалить картинку")} aria-label={tr("Удалить картинку")}>
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
      <Button size="sm" className="h-8 w-full gap-1.5 text-xs" onClick={onAskAi}>
        <Sparkles className="h-3.5 w-3.5 text-[#FCD757]" />{tr("Спросить AI по картинке")}
      </Button>
      <p className="text-[11px] leading-tight text-zinc-500">
        {bg.calibrated ? tr("Масштаб задан по двум точкам.") : tr("Масштаб примерный — задайте «По двум точкам» для точных размеров.")}{" "}
        {bg.locked ? "" : tr("Выделенную картинку можно тянуть мышью, за углы — менять размер.")}
      </p>
    </div>
  );
}
