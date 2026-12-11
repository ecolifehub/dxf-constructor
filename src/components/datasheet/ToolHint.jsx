import React, { useState } from "react";
import { CircleHelp, Maximize2, Minus, X } from "lucide-react";
import { appUrl } from "@/lib/appUrl";
import { tr } from "@/lib/i18n";
import { useStoredState } from "@/hooks/use-stored-state";

// Подсказка активного инструмента рисования: как с ним работать и короткое
// видео (public/hints/*.webm, записаны скриптом scripts/hint-videos.cjs).
export const TOOL_HINTS = {
  select: {
    title: "Выделить",
    text: "Щёлкните по объекту — он выделится. Рамка с пустого места: слева направо — объекты целиком внутри, справа налево — всё задетое; Ctrl — добавить. Выделенные объекты тяните мышью (с Alt — копия); зелёный маркер сверху — поворот (Shift — шаг 15°), затем можно ввести точный угол. Delete — удалить.",
    video: "select",
  },
  vertex: {
    title: "Вершины",
    text: "Тяните оранжевую вершину. Фиолетовый ромб на середине ребра — изгиб: дуга меняет форму, прямая становится дугой. Щелчок по ребру добавляет вершину, Delete удаляет выбранную.",
    video: "vertex",
  },
  edge: {
    title: "Смещение с копированием",
    text: "Потяните от объекта: рядом появится параллельная копия, скругления остаются скруглениями. «Контур» — весь объект, «Отрезок» — одна сторона. Щелчок без протяжки — ввести расстояние числом (минус — внутрь), Enter.",
    video: "edge",
  },
  cut: {
    title: "Обрезать",
    text: "Щёлкните по участку линии между пересечениями — он удалится. Оставшиеся куски, если замыкаются, снова становятся одним контуром.",
    video: "cut",
  },
  split: {
    title: "Разделить на части",
    text: "Задайте линии деления или симметричное деление в панели, затем примените. Без выделения делится весь рисунок.",
    video: null,
  },
  measure: {
    title: "Измерить",
    text: "Щёлкните начало и конец — расстояние останется на плане. Точки прилипают к вершинам.",
    video: "measure",
  },
  rect: {
    title: "Прямоугольник",
    text: "Нажмите и протяните мышью. Отпустите — введите ширину, Enter, высоту, Enter. «Из угла / Из центра» — справа от кнопки (Alt — временно), Shift — квадрат.",
    video: "rect",
  },
  circle: {
    title: "Окружность",
    text: "Протяните мышью и отпустите, затем введите диаметр и Enter. «Из угла / Из центра» — справа от кнопки (Alt — временно).",
    video: "circle",
  },
  ellipse: {
    title: "Эллипс",
    text: "Протяните мышью и отпустите, затем введите ширину, Enter, высоту, Enter. Shift — равные оси.",
    video: "ellipse",
  },
  polygon: {
    title: "Многоугольник",
    text: "Число сторон — справа от кнопки. Протяните мышью: из центра одна вершина смотрит на курсор, так фигуру сразу и поворачивают. Затем введите размер и Enter.",
    video: "polygon",
  },
  arc: {
    title: "Дуга по трём точкам",
    text: "Щёлкните начало, затем точку, через которую идёт дуга, затем конец. Введите хорду, Enter, радиус, Enter. Esc — отмена.",
    video: "arc",
  },
  fillet: {
    title: "Скругление углов",
    text: "Радиус R — справа от кнопки. Щёлкните по углу (фиолетовая точка) — он скруглится. «Скруглить все» — все углы выделенных объектов.",
    video: "fillet",
  },
};

export default function ToolHint({ tool }) {
  const [open, setOpen] = useStoredState("dxf.toolHints", true, (v) => typeof v === "boolean");
  const [big, setBig] = useState(false);
  const hint = TOOL_HINTS[tool];
  if (!hint) return null;
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={tr("Показать подсказку инструмента")}
        className="absolute left-1/2 top-9 z-20 -translate-x-1/2 flex items-center gap-1 rounded-full border border-zinc-200 bg-white/95 px-2.5 py-1 text-[11px] text-zinc-600 shadow-sm hover:bg-white"
      >
        <CircleHelp className="h-3.5 w-3.5" /> {tr(hint.title)}
      </button>
    );
  }
  return (
    <div className="absolute left-1/2 top-9 z-20 w-[min(600px,calc(100%-340px))] -translate-x-1/2 flex gap-3 rounded-xl border border-zinc-200 bg-white/95 p-2.5 shadow-md backdrop-blur">
      {hint.video && (
        <button type="button" onClick={() => setBig(true)} title={tr("Увеличить видео")} className="group relative shrink-0">
          <video
            key={hint.video}
            src={appUrl(`/hints/${hint.video}.webm`)}
            autoPlay
            muted
            loop
            playsInline
            className="h-[138px] w-[180px] rounded-md border border-zinc-200 bg-zinc-50 object-cover"
          />
          <Maximize2 className="absolute right-1 top-1 h-4 w-4 rounded bg-white/80 p-0.5 text-zinc-600 opacity-0 group-hover:opacity-100" />
        </button>
      )}
      {big && hint.video && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-white/40 backdrop-blur-[3px]" onClick={() => setBig(false)}>
          <div className="relative rounded-xl bg-white p-2 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <video key={`big-${hint.video}`} src={appUrl(`/hints/${hint.video}.webm`)} autoPlay muted loop playsInline className="h-[368px] w-[480px] rounded-md" />
            <div className="mt-1 flex items-center justify-between px-1 text-sm font-medium text-zinc-800">
              {tr(hint.title)}
              <button type="button" onClick={() => setBig(false)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100" aria-label={tr("Закрыть")}>
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <span className="text-sm font-semibold text-zinc-900">{tr(hint.title)}</span>
          <button type="button" onClick={() => setOpen(false)} title={tr("Свернуть подсказки")} className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700">
            <Minus className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1 text-[12px] leading-snug text-zinc-600">{tr(hint.text)}</p>
      </div>
    </div>
  );
}
