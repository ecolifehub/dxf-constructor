// Калькулятор для полей размеров: «2450+2450», «1000/3», «(600-20)*2», «12,5*4».
// Свой разбор (без eval/Function): числа (запятая или точка), + - * / (× ÷ :),
// скобки, унарный минус. Пробелы внутри чисел игнорируются: «2 450» = 2450.

const OPS = { "×": "*", "÷": "/", ":": "/" };

function tokenize(text) {
  const s = String(text ?? "").replace(/[\s ]+/g, "");
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = OPS[s[i]] || s[i];
    if (/[0-9.,]/.test(c)) {
      let j = i;
      while (j < s.length && /[0-9.,]/.test(s[j])) j++;
      const raw = s.slice(i, j).replace(",", ".");
      if (!/^(\d+\.?\d*|\.\d+)$/.test(raw)) return null;
      out.push(Number(raw));
      i = j;
    } else if ("+-*/()".includes(c)) {
      out.push(c);
      i++;
    } else return null;
  }
  return out;
}

// Текст → число или NaN (пустой текст и ошибка — NaN).
export function evalNumber(text) {
  if (typeof text === "number") return text;
  const t = tokenize(text);
  if (!t || !t.length) return NaN;
  let p = 0;
  const peek = () => t[p];
  const fail = () => { throw new Error("calc"); };
  const primary = () => {
    const k = t[p++];
    if (typeof k === "number") return k;
    if (k === "-") return -primary();
    if (k === "+") return primary();
    if (k === "(") {
      const v = sum();
      if (t[p++] !== ")") fail();
      return v;
    }
    return fail();
  };
  const product = () => {
    let v = primary();
    while (peek() === "*" || peek() === "/") {
      const op = t[p++];
      const r = primary();
      v = op === "*" ? v * r : v / r;
    }
    return v;
  };
  function sum() {
    let v = product();
    while (peek() === "+" || peek() === "-") {
      const op = t[p++];
      const r = product();
      v = op === "+" ? v + r : v - r;
    }
    return v;
  }
  try {
    const v = sum();
    return p === t.length && Number.isFinite(v) ? v : NaN;
  } catch {
    return NaN;
  }
}

// Есть ли в тексте вычисление (а не просто число, в том числе отрицательное).
export const hasExpr = (text) => /[+*/×÷:()]|.-/.test(String(text ?? "").trim());

// Просто число (или его начало при наборе): «», «-», «12», «12,», «,5».
export const isPlainNumber = (text) => /^\s*-?\d*([.,]\d*)?\s*$/.test(String(text ?? ""));

// Результат для подстановки в поле: без хвоста 0.30000000000000004.
export const formatCalc = (v) => String(Math.round(v * 1e4) / 1e4);
