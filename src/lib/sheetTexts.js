// Тексты (надписи) на листе. t = { id, text, x, y, size, figId?, lx?, ly? }
// x, y — точка листа в мм (центр надписи), size — высота шрифта в мм (на листе,
// при увеличении вида растёт вместе с чертежом). Закреплённый текст хранит
// figId и точку в координатах фигуры (lx, ly): двигается и поворачивается с ней.
// la — направление надписи, ° (в координатах фигуры, у свободной — листа):
// метка детали идёт вдоль её линий; нет la — надпись всегда горизонтальна.

import { NUMBER_TEXT_RE } from "./figNo.js";
import { readableAngle } from "./jointLabels.js";

export const TEXT_LIMIT = 2000;
export const TEXT_SIZE_MIN = 1;
export const TEXT_SIZE_MAX = 2000;

let seq = 0;
export const makeTextId = () => `t${Date.now().toString(36)}_${++seq}`;

const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
export const clampTextSize = (v) => Math.min(TEXT_SIZE_MAX, Math.max(TEXT_SIZE_MIN, Math.round(num(v, 20) * 10) / 10));

// Размер по умолчанию — от размера листа (≈ 1/40 меньшей стороны).
export function defaultTextSize(wMm, hMm) {
  const m = Math.min(num(wMm), num(hMm));
  return m > 0 ? clampTextSize(Math.round(m / 40)) : 20;
}

// Метка детали: «52», «9.», «52-5» (+ группа) или «25-3-1» (+ номер фигуры); прежний «52/5» тоже.
// Номера зеркалятся вместе с деталью (цифры не читаются), остальные надписи — нет.
export const isNumberText = (t) => NUMBER_TEXT_RE.test(String(t?.text ?? "").trim());

export function validTexts(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((t) => t && typeof t.id === "string" && typeof t.text === "string" && t.text.length <= TEXT_LIMIT)
    .map((t) => ({
      id: t.id,
      text: t.text,
      x: num(t.x),
      y: num(t.y),
      size: clampTextSize(t.size),
      ...(t.mirror ? { mirror: true } : {}),
      ...(Number.isFinite(t.la) ? { la: t.la } : {}),
      ...(t.figId != null ? { figId: t.figId, lx: num(t.lx), ly: num(t.ly) } : {}),
      ...(Number.isInteger(t.figIdx) && t.figIdx >= 0 ? { figIdx: t.figIdx, lx: num(t.lx), ly: num(t.ly) } : {}),
    }));
}

// Точка фигуры (lx, ly) → точка листа и обратно (transform: offsetX/offsetY/angle).
export function figureToPlan(t, lx, ly) {
  const a = (num(t?.angle) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return { x: lx * c - ly * s + num(t?.offsetX), y: lx * s + ly * c + num(t?.offsetY) };
}
export function planToFigure(t, x, y) {
  const a = (num(t?.angle) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const dx = x - num(t?.offsetX), dy = y - num(t?.offsetY);
  return { x: dx * c + dy * s, y: -dx * s + dy * c };
}

// Где текст сейчас на листе: закреплённый — по своей фигуре (если она есть).
export function textPlanPoint(t, figures = []) {
  if (t.figId != null) {
    const f = figures.find((g) => g.id === t.figId);
    if (f) return figureToPlan(f.transform, num(t.lx), num(t.ly));
  }
  return { x: num(t.x), y: num(t.y) };
}

// Угол надписи на листе, ° (не вверх ногами).
export function textPlanAngle(t, figures = []) {
  if (!Number.isFinite(t?.la)) return 0;
  const f = t.figId != null ? figures.find((g) => g.id === t.figId) : null;
  return readableAngle(t.la + num(f?.transform?.angle));
}

// Закрепить на фигуре / открепить (точка остаётся на месте).
export function pinText(t, fig) {
  const p = textPlanPoint(t, []);
  const l = planToFigure(fig.transform, p.x, p.y);
  return { ...t, figId: fig.id, lx: l.x, ly: l.y, ...(Number.isFinite(t.la) ? { la: textPlanAngle({ la: t.la }) - num(fig.transform?.angle) } : {}) };
}
export function unpinText(t, figures = []) {
  const p = textPlanPoint(t, figures);
  const { figId: _f, lx: _x, ly: _y, ...rest } = t;
  return { ...rest, x: p.x, y: p.y, ...(Number.isFinite(t.la) ? { la: textPlanAngle(t, figures) } : {}) };
}

// Сохранение: id фигур при чтении создаются заново, поэтому привязка пишется
// номером фигуры в списке (figIdx); x, y — текущее место надписи на листе.
// Надпись, закреплённая на удалённой фигуре, не сохраняется: иначе после
// перезагрузки она всплыла бы свободной цифрой («нет объекта — нет цифры»).
export function textsToSaved(list = [], figures = []) {
  return (list || []).filter((t) => t.figId == null || figures.some((f) => f.id === t.figId)).map((t) => {
    const p = textPlanPoint(t, figures);
    const { figId, figIdx: _i, ...rest } = t;
    const idx = figId != null ? figures.findIndex((f) => f.id === figId) : -1;
    return idx >= 0 ? { ...rest, x: p.x, y: p.y, figIdx: idx } : { ...rest, x: p.x, y: p.y, lx: undefined, ly: undefined };
  }).map((t) => JSON.parse(JSON.stringify(t)));
}
// Чтение: figIdx → id фигуры прочитанного списка (нет фигуры — надпись свободная).
export function textsFromSaved(list = [], figures = []) {
  return (list || []).map((t) => {
    const { figIdx, figId: _f, ...rest } = t;
    const f = Number.isInteger(figIdx) ? figures[figIdx] : null;
    if (f) return { ...rest, figId: f.id };
    const { lx: _x, ly: _y, ...free } = rest;
    return free;
  });
}
