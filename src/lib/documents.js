// Sənədlər: hər sənəd öz lövhəsi (artboard), fiqurları, rəsmi və geri al tarixçəsi
// olan ayrıca iş sahəsidir. Aktiv sənədin vəziyyəti səhifənin state-indədir,
// qalanları isə burada təsvir olunan "snapshot" kimi saxlanılır.

export const DEFAULT_WORK_PLANE = { width: 1222, height: 2444 };

export function emptyDrawHistory() {
  return { past: [], future: [], last: null, skip: false };
}

// Fiqurun konturu yoxdursa (ilk açılış, "Yeni") o, boş sayılır.
export function isEmptyFigure(figure) {
  const data = figure?.data || {};
  return data.construction_type === "custom" && !(data.custom_contour?.polygons || []).length;
}

export function isDocumentEmpty(state) {
  const figures = state?.figures || [];
  return figures.every(isEmptyFigure) && !(state?.drawObjects || []).length;
}

// Vərəqdə görünən ad: istifadəçinin verdiyi ad, saxlanmış layihənin adı, aktiv
// fiqurun modeli. Heç biri yoxdursa null qaytarılır — çağıran "Sənəd N" yazır.
export function documentTitle(doc, state, templates = []) {
  const own = String(doc?.name || "").trim();
  if (own) return own;
  const projectId = state?.projectTemplateId;
  if (projectId) {
    const project = templates.find((t) => t.id === projectId);
    const name = String(project?.model || project?.name || "").trim();
    if (name) return name;
  }
  const figures = (state?.figures || []).filter((f) => !isEmptyFigure(f));
  const active = state?.figures?.[state?.activeIndex];
  const pick = [active, ...figures].find((f) => f && !isEmptyFigure(f) && String(f.data?.model || f.data?.name || "").trim());
  return pick ? String(pick.data.model || pick.data.name).trim() : null;
}

// Sənəd bağlananda hansı sənəd aktiv olur: sağdakı, yoxdursa soldakı.
export function neighbourAfterClose(docs, closingId) {
  const idx = docs.findIndex((d) => d.id === closingId);
  if (idx < 0) return null;
  const rest = docs.filter((d) => d.id !== closingId);
  if (!rest.length) return null;
  return rest[Math.min(idx, rest.length - 1)].id;
}

export function nextDocumentNumber(docs) {
  return docs.reduce((max, d) => Math.max(max, Number(d.number) || 0), 0) + 1;
}
