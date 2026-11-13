import React, { forwardRef, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Input } from "@/components/ui/input";
import { evalNumber, formatCalc, hasExpr, isPlainNumber } from "@/lib/calc";
import { tr } from "@/lib/i18n";

const fakeEvent = (value) => ({ target: { value }, currentTarget: { value } });

// Поле числа с калькулятором — замена <Input type="number">: можно ввести
// «2450+2450», «(600-20)*2», «12,5*4»; по Enter или при уходе с поля
// подставляется результат. Обычное число уходит в onChange сразу, как раньше.
// onChange получает { target: { value } } со строкой числа (точка — разделитель).
// as — компонент поля (по умолчанию Input, для простого поля — "input").
export const CalcInput = forwardRef(function CalcInput(
  { as: Comp = Input, value, onChange, onKeyDown, onBlur, onFocus, step, min, max, title, ...rest },
  ref,
) {
  const [text, setText] = useState(null); // null — поле не редактируется, показываем value
  const latest = useRef({});
  latest.current = { onKeyDown, onBlur };
  const own = useRef(false);
  const emit = (s) => {
    // Своё изменение value не должно перебивать набираемый текст.
    own.current = true;
    setTimeout(() => { own.current = false; }, 0);
    onChange?.(fakeEvent(s));
  };
  // Значение поменяли снаружи (колесо, перетаскивание) во время правки —
  // показываем новое, если в поле не набирается выражение.
  useEffect(() => {
    if (own.current) return;
    setText((t) => (t == null || hasExpr(t) || evalNumber(t) === Number(value) ? t : String(value ?? "")));
  }, [value]);

  const commit = () => {
    if (text == null || !hasExpr(text)) return;
    const v = evalNumber(text);
    if (!Number.isFinite(v)) return;
    const s = formatCalc(v);
    // Синхронно: обработчик Enter у родителя увидит уже посчитанное значение.
    flushSync(() => {
      setText(s);
      emit(s);
    });
  };

  const stepBy = (dir) => {
    const cur = evalNumber(text ?? value ?? 0);
    if (!Number.isFinite(cur)) return;
    const st = Number(step) > 0 ? Number(step) : 1;
    let next = Math.round((cur + dir * st) * 1e6) / 1e6;
    if (min != null && min !== "" && next < Number(min)) next = Number(min);
    if (max != null && max !== "" && next > Number(max)) next = Number(max);
    const s = String(next);
    setText(s);
    emit(s);
  };

  return (
    <Comp
      ref={ref}
      type="text"
      inputMode="decimal"
      data-calc-own=""
      autoComplete="off"
      title={title ?? tr("Можно считать: 2450+2450, (600-20)*2, 1000/3")}
      {...rest}
      value={text ?? value ?? ""}
      onFocus={(e) => {
        setText(String(value ?? ""));
        onFocus?.(e);
      }}
      onChange={(e) => {
        const t = e.target.value;
        setText(t);
        if (t.trim() === "") emit("");
        else if (isPlainNumber(t) && Number.isFinite(Number(t.replace(",", ".")))) emit(t.replace(",", ".").trim());
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && !hasExpr(text ?? "")) {
          e.preventDefault();
          stepBy(e.key === "ArrowUp" ? 1 : -1);
        }
        latest.current.onKeyDown?.(e);
      }}
      onBlur={(e) => {
        commit();
        setText(null);
        latest.current.onBlur?.(e);
      }}
    />
  );
});
