// Действия AI-помощника. Ответ модели — недоверенные данные: всё проверяется здесь,
// выполняется только список ниже и только после нажатия «Применить».
import { createReverseContour } from "@/lib/reverseContour";
import { autoNest } from "@/lib/autoNest";
import { BUILTIN_TEMPLATES } from "@/lib/builtinTemplates";
import { findDxfTemplate, readTemplateDxf, templateFigureData } from "@/lib/dxfTemplates";
import { cutHolesInFigure, figureLocalBox, unionFigures } from "@/lib/shapeUnion";
import { figuresToObjects, objectBounds } from "@/lib/drawObjects";
import { tr } from "@/lib/i18n";
import { RIB_FORMS, ribFields } from "@/lib/ribForm";
import { FACE_IDS } from "@/lib/acousticCut";
import { applyDrawAction, buildDrawContext, cleanDrawAction, describeDrawAction } from "@/lib/aiDraw";

const MAX_MM = 100000;
const MAX_ACTIONS = 40;
const MAX_POINTS = 5000;
const MAX_FIGURES = 200;
const TYPES = ["polygon", "circle", "ellipse", "ovoid", "zigzag", "snake", "custom"];
const VIEWS = ["model", "all", "active", "pieces", "draw"];
const FORMATS = ["dxf", "plt", "both"];
const COLOR = /^#[0-9a-fA-F]{6}$/;
const NUMBER_FIELDS = {
  width_mm: [0, MAX_MM], height_mm: [0, MAX_MM], length_mm: [0, MAX_MM], ring_radius_mm: [0, MAX_MM],
  corner_radius_mm: [0, MAX_MM], ellipse_rx_mm: [0, MAX_MM], ellipse_ry_mm: [0, MAX_MM],
  egg_width_mm: [0, MAX_MM], egg_height_mm: [0, MAX_MM], egg_sharpness_k: [0, 0.6], faces: [3, 200],
};
const BOOLEAN_FIELDS = ["filled", "rounded_corners", "equilateral"];
const TEXT_FIELDS = ["name", "model"];

const isNumber = (value, min = -MAX_MM, max = MAX_MM) => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const isIndex = (value) => Number.isInteger(value) && value >= 1 && value <= MAX_FIGURES;
const cleanText = (value) => String(value).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 120);

function cleanRing(ring) {
  if (!Array.isArray(ring) || ring.length < 2 || ring.length > MAX_POINTS) return null;
  const out = [];
  for (const point of ring) {
    if (!point || !isNumber(point.x) || !isNumber(point.y)) return null;
    const next = { x: point.x, y: point.y };
    if (point.bulge !== undefined) {
      if (!isNumber(point.bulge, -10, 10)) return null;
      if (point.bulge) next.bulge = point.bulge;
    }
    out.push(next);
  }
  // Две точки образуют контур только дугами (окружность).
  return out.length >= 3 || out.every((p) => p.bulge) ? out : null;
}

function cleanContour(contour) {
  const polygons = contour?.polygons;
  if (!Array.isArray(polygons) || !polygons.length || polygons.length > 200) return null;
  const out = [];
  for (const polygon of polygons) {
    const outer = cleanRing(polygon?.outer);
    if (!outer) return null;
    const holes = [];
    for (const ring of polygon.holes || []) {
      const hole = cleanRing(ring);
      if (!hole) return null;
      holes.push(hole);
    }
    out.push({ outer, holes });
  }
  return { polygons: out };
}

// Возвращает только известные поля; неверное значение отклоняет всё действие.
function cleanData(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const out = {};
  for (const [key, value] of Object.entries(data)) {
    if (key === "construction_type") {
      if (!TYPES.includes(value)) return null;
      out[key] = value;
    } else if (key in NUMBER_FIELDS) {
      if (!isNumber(value, ...NUMBER_FIELDS[key])) return null;
      out[key] = value;
    } else if (BOOLEAN_FIELDS.includes(key)) {
      if (typeof value !== "boolean") return null;
      out[key] = value;
    } else if (TEXT_FIELDS.includes(key)) {
      if (typeof value !== "string") return null;
      out[key] = cleanText(value);
    } else if (key === "side_lengths" || key === "angles") {
      if (!Array.isArray(value) || value.length > 200 || !value.every((v) => isNumber(v, 0, MAX_MM))) return null;
      out[key] = value;
    } else if (key === "custom_contour") {
      const contour = cleanContour(value);
      if (!contour) return null;
      out[key] = contour;
    }
  }
  if (out.construction_type === "polygon" && (!out.side_lengths || out.side_lengths.length < 3 || out.side_lengths.length !== out.angles?.length)) return null;
  if (out.construction_type === "custom" && !out.custom_contour) return null;
  return out;
}

const optional = (value, check) => value === undefined || check(value);

function cleanAction(raw) {
  if (!raw || typeof raw !== "object") return null;
  const { type } = raw;
  if (typeof type === "string" && type.startsWith("draw_")) return cleanDrawAction(raw);
  const index = optional(raw.index, isIndex) ? raw.index : null;
  if (index === null) return null;
  switch (type) {
    case "new_project":
    case "reverse":
      return { type };
    case "set_work_plane":
      return isNumber(raw.width, 1) && isNumber(raw.height, 1) ? { type, width: raw.width, height: raw.height } : null;
    case "add_figure": {
      const data = cleanData(raw.data);
      if (!data || !data.construction_type) return null;
      if (!optional(raw.color, (c) => COLOR.test(c)) || ![raw.offsetX, raw.offsetY].every((v) => optional(v, isNumber)) || !optional(raw.angle, (a) => isNumber(a, -3600, 3600))) return null;
      return { type, data, color: raw.color, offsetX: raw.offsetX, offsetY: raw.offsetY, angle: raw.angle };
    }
    case "update_figure": {
      const data = cleanData(raw.data);
      return data ? { type, index, data } : null;
    }
    case "delete_figure":
    case "duplicate_figure":
    case "select_figure":
      return isIndex(raw.index) ? { type, index } : null;
    case "clear_split":
      return { type, index };
    case "transform_figure":
      if (![raw.offsetX, raw.offsetY].every((v) => optional(v, isNumber)) || !optional(raw.angle, (a) => isNumber(a, -3600, 3600))) return null;
      return { type, index, offsetX: raw.offsetX, offsetY: raw.offsetY, angle: raw.angle };
    case "set_figure_color":
      return COLOR.test(raw.color) ? { type, index, color: raw.color } : null;
    case "set_holes":
      if (typeof raw.enabled !== "boolean") return null;
      if (![raw.step, raw.diameter].every((v) => optional(v, (n) => isNumber(n, 0.1, 10000)))) return null;
      if (!optional(raw.edgeOffset, (n) => isNumber(n, 0, 10000))) return null;
      // Kənardan 0 mm mənasızdır (deşik kənarı kəsər): standart məsafə saxlanılır.
      return { type, index, enabled: raw.enabled, edgeOffset: raw.edgeOffset || undefined, step: raw.step, diameter: raw.diameter };
    case "split_figure": {
      if (!optional(raw.gap, (g) => isNumber(g, 0, 10000))) return null;
      // Bərabər hissələr: xətlərin yerini model yox, kod hesablayır.
      if (raw.parts !== undefined) {
        if (!Number.isInteger(raw.parts) || raw.parts < 2 || raw.parts > 50 || !["x", "y"].includes(raw.axis)) return null;
        return { type, index, axis: raw.axis, parts: raw.parts, gap: raw.gap };
      }
      if (!Array.isArray(raw.lines) || !raw.lines.length || raw.lines.length > 100) return null;
      if (!raw.lines.every((l) => l && ["x", "y"].includes(l.axis) && isNumber(l.offset))) return null;
      if (!optional(raw.gap, (g) => isNumber(g, 0, 10000))) return null;
      return { type, index, lines: raw.lines.map((l) => ({ axis: l.axis, offset: l.offset })), gap: raw.gap };
    }
    case "cut_hole": {
      if (!Array.isArray(raw.holes) || !raw.holes.length || raw.holes.length > 50) return null;
      const holes = [];
      for (const h of raw.holes) {
        if (!h || !optional(h.x, isNumber) || !optional(h.y, isNumber)) return null;
        if (h.shape === "rect") {
          if (!isNumber(h.width, 0.5) || !isNumber(h.height, 0.5)) return null;
          holes.push({ shape: "rect", x: h.x || 0, y: h.y || 0, width: h.width, height: h.height });
        } else if (h.shape === undefined || h.shape === "circle") {
          if (!isNumber(h.diameter, 0.5)) return null;
          holes.push({ shape: "circle", x: h.x || 0, y: h.y || 0, diameter: h.diameter });
        } else return null;
      }
      return { type, index, holes };
    }
    case "union_figures": {
      if (!Array.isArray(raw.indices) || !raw.indices.every(isIndex)) return null;
      const indices = [...new Set(raw.indices)];
      return indices.length >= 2 ? { type, indices } : null;
    }
    case "rib_form": {
      // Форма из панелей: открывает окно с параметрами (3D-вид и создание — там).
      const spec = RIB_FORMS.find((f) => f.id === raw.form);
      if (!spec || !raw.params || typeof raw.params !== "object") return null;
      const params = {};
      for (const [key, , , o] of ribFields(spec)) {
        const v = raw.params[key];
        if (v === undefined) continue;
        if (!isNumber(v, o?.min ?? 0, o?.max ?? MAX_MM) || (o?.integer && !Number.isInteger(v))) return null;
        params[key] = v;
      }
      return { type, form: spec.id, params };
    }
    case "acoustic_box": {
      // Акустическая коробка: открывает окно раскроя с параметрами.
      const p = raw.params;
      if (!p || typeof p !== "object") return null;
      const out = {};
      for (const key of ["A", "B", "H", "t", "r", "rimAngle"]) {
        if (p[key] === undefined) continue;
        if (!isNumber(p[key], key === "r" ? 0 : 0.1, key === "rimAngle" ? 79 : MAX_MM)) return null;
        out[key] = p[key];
      }
      const choices = { layout: ["strip", "separate"], rim: ["straight", "bevel"], vJoint: ["fold", "miter"], lidHinge: ["fold", "miter"], seam: ["miter", "butt"], lidJoin: ["miter", "butt"] };
      for (const [key, list] of Object.entries(choices)) {
        if (p[key] === undefined) continue;
        if (!list.includes(p[key])) return null;
        out[key] = p[key];
      }
      if (p.off !== undefined) {
        if (!Array.isArray(p.off) || !p.off.every((f) => FACE_IDS.includes(f))) return null;
        out.off = p.off;
      }
      if (p.on !== undefined) {
        if (!Array.isArray(p.on) || !p.on.every((f) => FACE_IDS.includes(f))) return null;
        out.on = p.on;
      }
      return { type, params: out };
    }
    case "auto_nest":
      if (!isIndex(raw.source) || !isIndex(raw.target) || raw.source === raw.target || !optional(raw.gap, (g) => isNumber(g, 0, 10000))) return null;
      return { type, source: raw.source, target: raw.target, gap: raw.gap };
    case "load_template":
    case "save_template":
      return typeof raw.name === "string" && cleanText(raw.name) ? { type, name: cleanText(raw.name) } : null;
    case "set_view":
      return VIEWS.includes(raw.mode) ? { type, mode: raw.mode } : null;
    case "export":
      return FORMATS.includes(raw.format) ? { type, format: raw.format } : null;
    default:
      return null;
  }
}

export function validateActions(raw) {
  const list = Array.isArray(raw) ? raw.slice(0, MAX_ACTIONS) : [];
  const actions = [];
  let rejected = Array.isArray(raw) ? Math.max(raw.length - MAX_ACTIONS, 0) : 0;
  for (const item of list) {
    const action = cleanAction(item);
    if (action) actions.push(action);
    else rejected++;
  }
  return { actions, rejected };
}

// Модель видит свои прошлые ответы в том же JSON-формате: на голом тексте она начинает
// отвечать текстом без действий. Лимит чуть ниже MAX_MESSAGE_CHARS на сервере, иначе JSON обрежется.
const MAX_HISTORY_CHARS = 3900;

export function historyContent(message) {
  if (message.role !== "assistant") return message.content;
  const { content: reply = "", steps = [], actions = [], options = [] } = message;
  if (!reply && !actions.length) return "";
  // Что стало с действиями ответа: модель не должна ссылаться на объекты
  // отменённого или не применённого ответа — их нет в рисунке.
  const status = actions.length ? historyStatus(message) : undefined;
  const extra = status ? { status } : {};
  const full = JSON.stringify({ reply, steps, actions, options, ...extra });
  if (full.length <= MAX_HISTORY_CHARS) return full;
  return JSON.stringify({ reply: reply.slice(0, 2000), steps: [], actions: actions.map(({ type }) => ({ type })), options, ...extra });
}

function historyStatus(message) {
  if (message.error && message.state === "ready") return "failed";
  return { applied: "applied", undone: "undone", merged: "merged", stale: "failed", ready: "not_applied" }[message.state];
}

export function describeAction(action) {
  if (action.type.startsWith("draw_")) return describeDrawAction(action);
  const n = action.index ? ` №${action.index}` : "";
  switch (action.type) {
    case "new_project": return tr("Новый проект");
    case "reverse": return tr("Создать негатив");
    case "set_work_plane": return `${tr("Рабочая плоскость")}: ${action.width}×${action.height}`;
    case "add_figure": return `${tr("Добавить фигуру")}: ${action.data.name || action.data.construction_type}`;
    case "update_figure": return `${tr("Изменить фигуру")}${n}`;
    case "delete_figure": return `${tr("Удалить фигуру")}${n}`;
    case "duplicate_figure": return `${tr("Копировать фигуру")}${n}`;
    case "select_figure": return `${tr("Выбрать фигуру")}${n}`;
    case "transform_figure": return `${tr("Переместить фигуру")}${n}`;
    case "set_figure_color": return `${tr("Цвет фигуры")}${n}`;
    case "set_holes": return `${tr("Отверстия вдоль контура")}${n}`;
    case "split_figure": return `${tr("Разделить на части")}${n}`;
    case "clear_split": return `${tr("Убрать разделение")}${n}`;
    case "cut_hole": return `${tr("Вырез в фигуре")}${n}: ${action.holes.map((h) => (h.shape === "rect" ? `${h.width}×${h.height}` : `Ø${h.diameter}`)).join(", ")}`;
    case "union_figures": return `${tr("Объединить фигуры")}: ${action.indices.join(", ")}`;
    case "rib_form": return `${tr("Форма из панелей")}: ${tr((RIB_FORMS.find((f) => f.id === action.form) || {}).label || action.form)}`;
    case "acoustic_box": return `${tr("Раскрой акустики (коробка)")}: ${["A", "B", "H"].map((k) => action.params[k]).filter(Boolean).join("×")}`;
    case "auto_nest": return `${tr("Автораскладка")}: ${action.source} → ${action.target}`;
    case "load_template": return `${tr("Загрузить шаблон")}: ${action.name}`;
    case "save_template": return `${tr("Сохранить шаблон")}: ${action.name}`;
    case "set_view": return `${tr("Режим просмотра")}: ${action.mode}`;
    case "export": return `${tr("Экспорт")}: ${action.format.toUpperCase()}`;
    default: return action.type;
  }
}

// lenient: layihədə tək fiqur varsa və model tarixçədən sayıb №2 yazıbsa, "bu fiqur"
// həmin fiqurdur. Yalnız silməyən/birləşdirməyən əməliyyatlarda işlədilir.
function pickFigure(state, index, lenient = false) {
  if (lenient && index === 2 && state.figures.length === 1) return 0;
  const position = index ? index - 1 : state.activeIndex;
  if (!state.figures[position]) throw new Error(`${tr("Фигура не найдена")}: ${index ?? position + 1}`);
  return position;
}

const patchFigure = (state, position, patch) => {
  state.figures = state.figures.map((f, i) => (i === position ? { ...f, ...patch } : f));
};

function applyOne(state, action, deps) {
  const { makeFigure, baseData, emptyData, exportDefaults, templates } = deps;
  if (action.type.startsWith("draw_")) {
    state.drawObjects = applyDrawAction(state.drawObjects || [], action);
    state.drawChanged = true;
    return;
  }
  switch (action.type) {
    case "new_project":
      state.figures = [makeFigure(emptyData)];
      state.activeIndex = 0;
      break;
    case "set_work_plane":
      state.workPlane = { width: action.width, height: action.height };
      break;
    case "add_figure": {
      const figure = makeFigure({ ...baseData, ...action.data });
      figure.transform = { offsetX: action.offsetX || 0, offsetY: action.offsetY || 0, angle: action.angle || 0 };
      if (action.color) figure.color = action.color;
      // Пустая стартовая фигура заменяется, а не остаётся лишней строкой.
      const onlyEmpty = state.figures.length === 1 && state.figures[0].data.construction_type === "custom"
        && !(state.figures[0].data.custom_contour?.polygons || []).length;
      state.figures = onlyEmpty ? [figure] : [...state.figures, figure];
      state.activeIndex = state.figures.length - 1;
      break;
    }
    case "update_figure": {
      const position = pickFigure(state, action.index, true);
      patchFigure(state, position, { data: { ...state.figures[position].data, ...action.data } });
      break;
    }
    case "delete_figure": {
      const position = pickFigure(state, action.index);
      const figures = state.figures.filter((_, i) => i !== position);
      state.figures = figures.length ? figures : [makeFigure(emptyData)];
      state.activeIndex = Math.min(state.activeIndex, state.figures.length - 1);
      break;
    }
    case "duplicate_figure": {
      const position = pickFigure(state, action.index);
      const source = state.figures[position];
      const copy = { ...makeFigure(source.data), transform: { ...source.transform }, color: source.color, exportState: { ...source.exportState } };
      state.figures = [...state.figures.slice(0, position + 1), copy, ...state.figures.slice(position + 1)];
      state.activeIndex = position + 1;
      break;
    }
    case "select_figure":
      state.activeIndex = pickFigure(state, action.index, true);
      break;
    case "transform_figure": {
      const position = pickFigure(state, action.index, true);
      const next = { ...state.figures[position].transform };
      for (const key of ["offsetX", "offsetY", "angle"]) if (action[key] !== undefined) next[key] = action[key];
      patchFigure(state, position, { transform: next });
      break;
    }
    case "set_figure_color":
      patchFigure(state, pickFigure(state, action.index, true), { color: action.color });
      break;
    case "set_holes": {
      const position = pickFigure(state, action.index, true);
      const next = { ...exportDefaults, ...state.figures[position].exportState, addHoles: action.enabled };
      for (const key of ["edgeOffset", "step", "diameter"]) if (action[key] !== undefined) next[key] = action[key];
      patchFigure(state, position, { exportState: next });
      break;
    }
    case "split_figure": {
      const position = pickFigure(state, action.index, true);
      const stamp = Date.now();
      const source = state.figures[position];
      let lines = action.lines;
      if (action.parts) {
        const box = figureLocalBox(source);
        const size = action.axis === "x" ? box.width : box.height;
        lines = Array.from({ length: action.parts - 1 }, (_, k) => ({ axis: action.axis, offset: Math.round((-size / 2 + (size * (k + 1)) / action.parts) * 100) / 100 }));
      }
      const cutLines = lines.map((line, i) => ({
        id: stamp + i, axis: line.axis, side: "center", shiftInput: String(line.offset), angle: 0, end1: String(-MAX_MM), end2: String(MAX_MM),
      }));
      const current = { ...exportDefaults, ...state.figures[position].exportState };
      patchFigure(state, position, {
        exportState: { ...current, split: true, cutLines, pieceTransforms: [], hiddenPieces: [], gap: action.gap ?? current.gap },
      });
      break;
    }
    case "clear_split": {
      const position = pickFigure(state, action.index, true);
      patchFigure(state, position, { exportState: { ...exportDefaults, ...state.figures[position].exportState, split: false, cutLines: [], pieceTransforms: [], hiddenPieces: [] } });
      break;
    }
    case "reverse": {
      const { polygons } = createReverseContour(state.figures, state.workPlane);
      state.figures = polygons.map((polygon, i) => {
        const name = `${tr("Негатив")} ${i + 1}`;
        const figure = makeFigure({ ...baseData, construction_type: "custom", custom_contour: { polygons: [polygon] }, model: name, name, side_lengths: [], angles: [], filled: true });
        figure.isReverse = true;
        return figure;
      });
      state.activeIndex = 0;
      break;
    }
    case "cut_hole": {
      const position = pickFigure(state, action.index, true);
      const source = state.figures[position];
      const polygons = cutHolesInFigure(source, action.holes);
      const name = source.data.name || source.data.model || tr("Фигура");
      patchFigure(state, position, {
        data: { ...source.data, construction_type: "custom", custom_contour: { polygons }, side_lengths: [], angles: [], filled: true, name, model: source.data.model || name },
      });
      break;
    }
    case "union_figures": {
      const positions = action.indices.map((index) => pickFigure(state, index));
      const sources = positions.map((p) => state.figures[p]);
      const { polygons, transform } = unionFigures(sources);
      const name = tr("Объединение");
      const figure = makeFigure({ ...baseData, construction_type: "custom", custom_contour: { polygons }, model: name, name, side_lengths: [], angles: [], filled: true });
      figure.transform = transform;
      figure.color = sources[0].color ?? null;
      const first = Math.min(...positions);
      const rest = state.figures.filter((_, i) => !positions.includes(i));
      rest.splice(first, 0, figure);
      state.figures = rest;
      state.activeIndex = first;
      break;
    }
    case "auto_nest": {
      const source = state.figures[pickFigure(state, action.source)];
      const target = state.figures[pickFigure(state, action.target)];
      const group = `nest-${Date.now()}`;
      const copies = autoNest(source, target, action.gap ?? 2).map((transform) => ({
        ...makeFigure(source.data), transform, color: source.color, exportState: { ...source.exportState }, nestingGroup: group, nestingTargetId: target.id,
      }));
      state.figures = [...state.figures, ...copies];
      break;
    }
    case "load_template": {
      const name = action.name.toLowerCase();
      // Готовые шаблоны — DXF: контур читается так же, как при щелчке в списке.
      const builtin = findDxfTemplate(name);
      const saved = templates.find((t) => [t.name, t.model].some((v) => (v || "").toLowerCase() === name));
      if (!builtin && !saved) throw new Error(`${tr("Шаблон не найден")}: ${action.name}`);
      const data = builtin ? { ...baseData, ...templateFigureData(readTemplateDxf(builtin.dxf), builtin.name) } : { ...saved };
      patchFigure(state, state.activeIndex, { data });
      break;
    }
    case "rib_form":
      state.effects.push({ type: "rib_form", form: action.form, params: action.params });
      break;
    case "acoustic_box":
      state.effects.push({ type: "acoustic_box", params: action.params });
      break;
    case "save_template":
      state.effects.push({ type: "save_template", name: action.name, data: state.figures[state.activeIndex].data });
      break;
    case "set_view":
      state.viewMode = action.mode;
      state.effects.push({ type: "set_view", mode: action.mode });
      break;
    case "export":
      state.effects.push({ type: "export", format: action.format });
      break;
    default:
      throw new Error(action.type);
  }
}

// Чистая функция: при ошибке любого шага текущий проект не меняется.
export function applyActions(snapshot, actions, deps) {
  const state = { ...snapshot, effects: [] };
  for (const action of actions) applyOne(state, action, deps);
  return state;
}

const FIGURE_FIELDS = ["construction_type", "side_lengths", "angles", "filled", "rounded_corners", "corner_radius_mm", "ring_radius_mm", "ellipse_rx_mm", "ellipse_ry_mm", "egg_width_mm", "egg_height_mm", "egg_sharpness_k", "width_mm"];

// Габарит фигуры на плане (мм, после переноса и поворота): по нему модель видит,
// где фигуры лежат и пересекаются ли они.
function worldBounds(figure) {
  try {
    const objects = figuresToObjects([figure]);
    if (!objects.length) return undefined;
    const b = objects.map(objectBounds).reduce((a, c) => ({
      minX: Math.min(a.minX, c.minX), maxX: Math.max(a.maxX, c.maxX), minY: Math.min(a.minY, c.minY), maxY: Math.max(a.maxY, c.maxY),
    }));
    const r = (v) => Math.round(v * 10) / 10 + 0;
    return { minX: r(b.minX), minY: r(b.minY), maxX: r(b.maxX), maxY: r(b.maxY) };
  } catch {
    return undefined;
  }
}

export function buildAiContext({ figures, activeIndex, workPlane, viewMode, templates, lang, drawObjects, drawSelectedIds, attachment }) {
  return {
    lang,
    workPlane,
    viewMode,
    attachment,
    drawing: viewMode === "draw" || attachment ? buildDrawContext(drawObjects || [], drawSelectedIds || []) : undefined,
    selectedFigure: activeIndex + 1,
    figures: figures.slice(0, 60).map((figure, i) => {
      const data = {};
      for (const key of FIGURE_FIELDS) if (figure.data[key] !== undefined) data[key] = figure.data[key];
      const polygons = figure.data.custom_contour?.polygons;
      return {
        index: i + 1,
        name: figure.data.model || figure.data.name || "",
        data,
        customRegions: polygons ? polygons.length : undefined,
        transform: figure.transform,
        bounds: worldBounds(figure),
        color: figure.color,
        holes: Boolean(figure.exportState?.addHoles),
        cutLines: (figure.exportState?.cutLines || []).length,
      };
    }),
    builtinTemplates: BUILTIN_TEMPLATES.map((t) => tr(t.label)),
    savedTemplates: (templates || []).slice(0, 100).map((t) => t.model || t.name).filter(Boolean),
  };
}
