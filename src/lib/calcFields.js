// Поля размеров со своим разбором (inputmode="decimal" / "numeric"): по Enter
// и при уходе с поля выражение «2450+2450» заменяется результатом. Само
// значение эти поля считают через evalNumber; здесь — только показ результата.
// Поля CalcInput (data-calc-own) делают это сами.
import { evalNumber, formatCalc, hasExpr } from "@/lib/calc";

const setter = typeof HTMLInputElement !== "undefined" ? Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set : null;

function replaceWithResult(el) {
  if (!(el instanceof HTMLInputElement) || el.dataset.calcOwn != null || el.readOnly || el.disabled) return;
  const mode = el.getAttribute("inputmode");
  if (mode !== "decimal" && mode !== "numeric" && el.dataset.calc == null) return;
  if (!hasExpr(el.value)) return;
  const v = evalNumber(el.value);
  if (!Number.isFinite(v) || !setter) return;
  // Через «родной» сеттер и событие input — React увидит это как ввод.
  setter.call(el, formatCalc(v));
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

export function installCalcFields() {
  if (typeof window === "undefined" || window.__calcFields) return;
  window.__calcFields = true;
  // Перехват раньше обработчиков React, чтобы Enter уже видел результат.
  window.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) replaceWithResult(e.target); }, true);
  window.addEventListener("focusout", (e) => replaceWithResult(e.target), true);
}
