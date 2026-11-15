// Готовые шаблоны хранятся только как DXF: встроенные (BUILTIN_TEMPLATES
// переводятся в DXF один раз) и загруженные пользователями (сущность
// DxfTemplate: { id, name, dxf, width, height }). При вызове DXF читается
// обычным импортом и ложится на лист отдельным объектом.
import { BUILTIN_TEMPLATES } from "./builtinTemplates";
import { buildDxf } from "./exportDxf";
import { importDxf } from "./importDxf";
import { tr } from "@/lib/i18n";

export const DXF_TEMPLATE_LIMIT = 400 * 1024;

let builtinCache = null;
export function builtinDxfTemplates() {
  if (!builtinCache) builtinCache = BUILTIN_TEMPLATES.map((t) => ({ id: t.id, label: t.label, builtin: true, dxf: buildDxf(t.data) }));
  return builtinCache;
}

// DXF шаблона → контур. В шаблоне — ровно один объект: один внешний контур
// (вырезы внутри него допускаются).
export function readTemplateDxf(text, units = "auto") {
  const result = importDxf(text, units);
  if (result.open) throw new Error(tr("Для шаблона нужен замкнутый контур. Откройте файл в «Рисовании», замкните его («Замкнуть и сгладить») и экспортируйте DXF."));
  const n = result.custom_contour.polygons.length;
  if (n !== 1) throw new Error(tr("В файле объектов: {0}. В шаблон сохраняется только один объект — один замкнутый контур (вырезы внутри можно).", n));
  return result;
}

// Данные фигуры для листа из прочитанного шаблона.
export function templateFigureData(result, name) {
  return {
    construction_type: "custom",
    custom_contour: result.custom_contour,
    side_lengths: [],
    angles: [],
    filled: true,
    name,
    model: name,
  };
}

// Найти шаблон по названию (AI, поиск): встроенные — по русскому и текущему
// названию, пользовательские — по имени.
export function findDxfTemplate(name, userTemplates = []) {
  const q = String(name || "").trim().toLowerCase();
  if (!q) return null;
  const builtin = builtinDxfTemplates().find((t) => tr(t.label).toLowerCase() === q || t.label.toLowerCase() === q);
  if (builtin) return { ...builtin, name: tr(builtin.label) };
  return (userTemplates || []).find((t) => String(t.name || "").toLowerCase() === q) || null;
}
