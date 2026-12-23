// Номер фигуры — «вечное клеймо». Присваивается при создании (сквозной по
// книге), хранится в фигуре (`figNo`) и наследуется всеми деталями при делении,
// зеркале и «Заполнить»: по нему на резке отличают детали разных фигур.
// Старые фигуры (созданные до введения номера) помечаются 0 и не нумеруются.
//
// Метка детали: «фигура-порядковый-группа», например 25-3-1; в неё входят
// только отмеченные части.

// Наибольший номер среди фигур.
export const maxFigNo = (list = []) => list.reduce((m, f) => Math.max(m, Number(f?.figNo) || 0), 0);

// Нужен ли фигуре новый номер: он ещё не присвоен (undefined), у фигуры есть
// контур, это не вспомогательная рамка и не копия «Заполнить» (копия несёт
// номер исходной детали).
export function needsFigNo(f, isEmpty) {
  if (!f || f.figNo !== undefined) return false;
  if (f.nestFrame || f.nestSourceId != null) return false;
  return !isEmpty(f);
}

// Номера для новых фигур: от `floor` + 1 по порядку. → Map(id → номер).
export function assignFigNos(list, floor, isEmpty) {
  const out = new Map();
  let n = Math.max(Number(floor) || 0, maxFigNo(list));
  for (const f of list) if (needsFigNo(f, isEmpty)) out.set(f.id, ++n);
  return out;
}

// Цифры с точкой, если в них есть 9 (чтобы отличить от 6): 9 → «9.».
export const labelPart = (n) => (/9/.test(String(n)) ? `${n}.` : String(n));

// Части метки в порядке «фигура, порядковый, группа»: только включённые и
// только те, что есть. parts — { fig, serial, group } (числа или null),
// flags — { fig, serial, group } (что показывать).
export function labelText(parts = {}, flags = {}) {
  const out = [];
  for (const k of ["fig", "serial", "group"]) {
    const v = Number(parts[k]);
    if (flags[k] && v > 0) out.push(labelPart(v));
  }
  return out.join("-");
}

// Какие части метки есть у детали (деление записывает их в `label.parts`).
export const labelFlagsOf = (f) => {
  const p = new Set(f?.label?.parts || []);
  return { fig: p.has("fig"), serial: p.has("serial"), group: p.has("group") };
};

// Метка надписи листа: «52», «9.», «52-5», «25-3-1» (допустим и прежний «52/5»).
export const NUMBER_TEXT_RE = /^\d+\.?(?:[-/]\d+\.?){0,2}$/;
