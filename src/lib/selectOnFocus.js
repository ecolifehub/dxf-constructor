// Первый щелчок по полю ввода выделяет всё его содержимое (число или текст),
// чтобы новое значение можно было сразу набрать поверх. Второй щелчок по уже
// активному полю ставит курсор как обычно. Многострочные поля (textarea) —
// примечания, надписи — не трогаем: там щелчок должен ставить курсор.

const SKIP_TYPES = new Set([
  "checkbox", "radio", "range", "color", "file", "button", "submit", "reset", "image", "hidden",
  "date", "time", "datetime-local", "month", "week",
]);

export function isSelectableInput(el) {
  if (!el || el.tagName !== "INPUT") return false;
  if (el.disabled || el.dataset?.noSelectAll != null) return false;
  return !SKIP_TYPES.has((el.type || "text").toLowerCase());
}

function selectAll(el) {
  try { el.select(); } catch { /* тип поля без выделения */ }
}

export function installSelectOnFocus(doc = document) {
  let pending = null; // поле, получившее фокус этим нажатием мыши
  doc.addEventListener("pointerdown", (e) => {
    const t = e.target;
    pending = isSelectableInput(t) && doc.activeElement !== t ? t : null;
  }, true);
  doc.addEventListener("focusin", (e) => {
    const t = e.target;
    if (!isSelectableInput(t)) return;
    selectAll(t);
  }, true);
  // Отпускание кнопки мыши снимает выделение и ставит курсор — для поля,
  // только что получившего фокус, это отменяем и выделяем снова.
  doc.addEventListener("mouseup", (e) => {
    const t = pending;
    pending = null;
    if (!t || e.target !== t) return;
    // Если пользователь тянул мышью и выделил часть текста — не мешаем.
    if (t.selectionStart != null && t.selectionEnd != null && t.selectionEnd - t.selectionStart > 0
      && !(t.selectionStart === 0 && t.selectionEnd === t.value.length)) return;
    e.preventDefault();
    selectAll(t);
  }, true);
}
