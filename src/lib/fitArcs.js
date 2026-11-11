// Дуга, разложенная в ломаную (разрезание, импорт DXF, старый рисунок), снова
// становится дугой: прогон мелких отрезков, лежащих на одной окружности,
// заменяется одним ребром с bulge. Контур остаётся кривой — как в Corel, а не
// цепочкой из десятков отрезков с узлами на каждом шаге.

const TOL_RATIO = 0.001; // допуск по радиусу (0,1 %, не меньше 0,02 мм): прямые и многоугольники не подходят
const TOL_MM = 0.02; // координаты хранятся с точностью 0,01 мм — меньший допуск недостижим
const MIN_POINTS = 4; // в дуге не меньше четырёх точек — случайный изгиб не сработает
const MIN_BULGE = 0.05; // дуга короче ~11° ничего не меняет
const MAX_BULGE = 3.5; // развёртка до ~290°: почти полный круг — это уже окружность
const MAX_STEP = 0.45; // шаг между точками до ~26°: у разбитой дуги шаг мелкий
const MAX_CHORD_RATIO = 2.5; // у разбитой дуги шаги почти равны; длинная прямая рядом с дугой — не её часть

// Окружность через три точки прогона (начало, середину, конец): для разбитой
// дуги она совпадает с исходной, поэтому дуга восстанавливается точно.
function fitCircle(pts) {
  const n = pts.length;
  const a = pts[0], b = pts[Math.floor(n / 2)], c = pts[n - 1];
  const d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(d) < 1e-9) return null; // точки на одной прямой — это не дуга
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  const cx = (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / d;
  const cy = (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / d;
  const r = Math.hypot(a.x - cx, a.y - cy);
  if (!(r > 1e-6) || r > 1e7) return null; // почти прямая линия — не дуга
  return { cx, cy, r };
}

// Развёртка прогона вокруг центра: знак задаёт направление дуги.
function sweepOf(pts, c) {
  let sum = 0;
  let prev = Math.atan2(pts[0].y - c.cy, pts[0].x - c.cx);
  for (let i = 1; i < pts.length; i++) {
    const ang = Math.atan2(pts[i].y - c.cy, pts[i].x - c.cx);
    let d = ang - prev;
    while (d <= -Math.PI) d += Math.PI * 2;
    while (d > Math.PI) d -= Math.PI * 2;
    sum += d;
    prev = ang;
  }
  return sum;
}

// Угол между соседними ребрами в вершине: по нему находится самый резкий угол.
function turnAt(pts, i) {
  const n = pts.length;
  const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n];
  const d1 = Math.atan2(b.y - a.y, b.x - a.x);
  const d2 = Math.atan2(c.y - b.y, c.x - b.x);
  let t = Math.abs(d2 - d1) % (Math.PI * 2);
  if (t > Math.PI) t = Math.PI * 2 - t;
  return t;
}

// Замкнутый контур начинается с самого резкого угла: шов разбора попадает на
// угол, поэтому дуги не рвутся на нём.
function sharpestIndex(pts) {
  let best = 0, bestTurn = -1;
  for (let i = 0; i < pts.length; i++) {
    const t = turnAt(pts, i);
    if (t > bestTurn) { bestTurn = t; best = i; }
  }
  return best;
}

function longestEdgeStart(pts) {
  let best = 0, bestLen = -1;
  for (let i = 0; i < pts.length; i++) {
    const q = pts[(i + 1) % pts.length];
    const len = Math.hypot(q.x - pts[i].x, q.y - pts[i].y);
    if (len > bestLen) { bestLen = len; best = i; }
  }
  return best;
}

// points — точки объекта (без дуг). Возвращает точки, где прогоны дуг заменены
// одним ребром с bulge; если дуг нет, возвращает исходные точки.
export function fitArcsInPolyline(points, { closed = true } = {}) {
  const src = (points || []).map((p) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 }));
  const count = src.length;
  // Уже кривая или слишком короткая ломаная — не трогаем.
  if ((points || []).some((p) => Number(p && p.bulge)) || count < MIN_POINTS + 1) return points;

  let pts = src;
  let seamTurn = 0;
  if (closed) {
    let s = sharpestIndex(src);
    seamTurn = turnAt(src, s);
    // Острого угла нет (скруглённый прямоугольник, паз): шов ставится в начало
    // самой длинной стороны — это стык прямой и дуги, и дуга не рвётся на шве.
    if (seamTurn <= 0.6) s = longestEdgeStart(src);
    if (s > 0) pts = [...src.slice(s), ...src.slice(0, s)];
  }
  // Шов на настоящем углу: тогда дуга может занимать весь контур, а замыкающее
  // ребро остаётся отдельным (например, отрезок-хорда у разрезанной окружности).
  const seamIsCorner = closed && seamTurn > 0.6;

  const out = [];
  let i = 0;
  while (i < count) {
    // Прогон растёт, пока все его точки лежат на одной окружности.
    let best = null;
    // Прогон не выходит за пределы массива: иначе дуга заворачивалась бы через
    // шов и развёртка считалась бы дважды.
    // У замкнутого контура последняя дуга может закончиться в точке шва.
    const maxLen = !closed ? count - i : (i === 0 ? (seamIsCorner ? count : count - 1) : count + 1 - i);
    for (let len = MIN_POINTS; len <= maxLen; len++) {
      const run = [];
      for (let k = 0; k < len; k++) run.push(pts[(i + k) % count]);
      const c = fitCircle(run);
      if (!c) break;
      const tol = Math.max(c.r * TOL_RATIO, TOL_MM);
      let onCircle = true;
      for (const p of run) {
        if (Math.abs(Math.hypot(p.x - c.cx, p.y - c.cy) - c.r) > tol) { onCircle = false; break; }
      }
      if (!onCircle) break;
      const bulge = Math.tan(sweepOf(run, c) / 4);
      if (!(Math.abs(bulge) >= MIN_BULGE)) {
        // Короткий прямой прогон — пробуем удлинить его, дугой он не станет.
        if (len === MIN_POINTS) continue;
        break;
      }
      if (Math.abs(bulge) > MAX_BULGE) break;
      let maxStep = 0;
      for (let k = 1; k < len; k++) maxStep = Math.max(maxStep, Math.abs(sweepOf([run[k - 1], run[k]], c)));
      if (maxStep > MAX_STEP) break; // крупные шаги — это угол многоугольника, а не разбитая дуга
      // Длинная прямая сторона, касательная к дуге (скруглённый прямоугольник,
      // паз), иначе попала бы в одну огромную дугу вместе со скруглением.
      let minChord = Infinity, maxChord = 0;
      for (let k = 1; k < len; k++) {
        const ch = Math.hypot(run[k].x - run[k - 1].x, run[k].y - run[k - 1].y);
        minChord = Math.min(minChord, ch);
        maxChord = Math.max(maxChord, ch);
      }
      if (maxChord > minChord * MAX_CHORD_RATIO) break;
      best = { len, bulge };
    }
    if (best) {
      out.push({ x: pts[i].x, y: pts[i].y, bulge: Math.round(best.bulge * 1e6) / 1e6 });
      i += best.len - 1;
    } else {
      out.push({ x: pts[i].x, y: pts[i].y });
      i += 1;
    }
  }
  return out;
}