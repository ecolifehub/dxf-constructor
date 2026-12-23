// Тексты на листе (инструмент «Текст»): надписи поверх чертежа в координатах
// листа. Перетаскиваются мышью; отпущенная на фигуре надпись предлагает
// закрепиться (замок) — тогда двигается вместе с фигурой. Рядом с выделенной
// надписью: замок (закрепить/открепить), правка, шрифт меньше/больше, удаление.
import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { Lock, LockOpen, Pencil, Trash2, AArrowDown, AArrowUp } from "lucide-react";
import { tr } from "@/lib/i18n";
import { notify } from "@/lib/dialogs";
import { getContours } from "@/lib/dxfHoles";
import { clampTextSize, defaultTextSize, figureToPlan, makeTextId, pinText, planToFigure, textPlanAngle, textPlanPoint, unpinText } from "@/lib/sheetTexts";

const inPoly = (pts, x, y) => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y || 1e-12) + a.x) inside = !inside;
  }
  return inside;
};

// Фигура под точкой листа (последняя нарисованная — сверху).
export function figureAtPlan(figures, x, y) {
  for (let i = figures.length - 1; i >= 0; i--) {
    const f = figures[i];
    if (!f?.data) continue;
    const l = planToFigure(f.transform, x, y);
    let cs = [];
    try { cs = getContours(f.data); } catch { cs = []; }
    for (const c of cs) {
      if (c.role === "inner") continue;
      if (c.kind === "circle" ? Math.hypot(l.x - c.cx, l.y - c.cy) <= c.r : (c.points?.length >= 3 && inPoly(c.points, l.x, l.y))) return f;
    }
  }
  return null;
}

// Контуры фигуры (свои координаты) — кэш по data, чтобы не пересчитывать каждый кадр.
const contourCache = new WeakMap();
const outerContours = (data) => {
  if (!data) return [];
  if (contourCache.has(data)) return contourCache.get(data);
  let cs = [];
  try { cs = getContours(data).filter((c) => c.role !== "inner"); } catch { cs = []; }
  contourCache.set(data, cs);
  return cs;
};

// Ближайшая к (x, y) точка контура фигуры (свои координаты); null — точка внутри фигуры.
export function anchorOnFigure(data, x, y) {
  let best = null, bd = Infinity;
  for (const c of outerContours(data)) {
    if (c.kind === "circle") {
      const dx = x - c.cx, dy = y - c.cy, d = Math.hypot(dx, dy);
      if (d <= c.r) return null;
      if (d - c.r < bd) { bd = d - c.r; best = { x: c.cx + (dx / d) * c.r, y: c.cy + (dy / d) * c.r }; }
      continue;
    }
    const pts = c.points || [];
    if (pts.length < 3) continue;
    if (inPoly(pts, x, y)) return null;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const vx = b.x - a.x, vy = b.y - a.y, L = vx * vx + vy * vy;
      const t = L > 0 ? Math.max(0, Math.min(1, ((x - a.x) * vx + (y - a.y) * vy) / L)) : 0;
      const px = a.x + vx * t, py = a.y + vy * t, d = Math.hypot(x - px, y - py);
      if (d < bd) { bd = d; best = { x: px, y: py }; }
    }
  }
  return best;
}

const figName = (f) => f?.data?.model || f?.data?.name || tr("фигура");

export default function SheetTexts({ texts = [], onChange, figures = [], stateRef, placing = false, onPlaced }) {
  const els = useRef(new Map());
  const leaders = useRef(new Map()); // линии привязки: id текста → <line>
  const drag = useRef(null);
  const [sel, setSel] = useState(null);
  const [editing, setEditing] = useState(null); // { id, value, isNew }
  const [offer, setOffer] = useState(null); // { id, figId }
  const live = useRef({ texts, figures });
  live.current = { texts, figures };

  // Точка листа → экран (px от угла вида) и масштаб px/мм.
  const screenOf = (p) => {
    const st = stateRef.current;
    const cam = st.camera, el = st.renderer?.domElement;
    const cs = st.commonScale || 1;
    if (!cam || !el) return null;
    const w = el.clientWidth, h = el.clientHeight;
    const y = 0; // та же плоскость, что и в screenToScene
    const a = new THREE.Vector3(p.x * cs, y, p.y * cs).project(cam);
    const b = new THREE.Vector3((p.x + 100) * cs, y, p.y * cs).project(cam);
    const sx = (a.x * 0.5 + 0.5) * w, sy = (-a.y * 0.5 + 0.5) * h;
    const bx = (b.x * 0.5 + 0.5) * w, by = (-b.y * 0.5 + 0.5) * h;
    return { x: sx, y: sy, ppm: Math.hypot(bx - sx, by - sy) / 100 };
  };
  const planOf = (e) => {
    const st = stateRef.current;
    const s = st.screenToScene?.(e);
    const cs = st.commonScale || 1;
    return s ? { x: s.x / cs, y: s.z / cs } : null;
  };

  // Каждый кадр: место и размер надписей (вид двигается без перерисовки React).
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const { texts: list, figures: figs } = live.current;
      for (const t of list) {
        const el = els.current.get(t.id);
        if (!el) continue;
        const d = drag.current;
        const p = d && d.id === t.id && d.plan ? d.plan : textPlanPoint(t, figs);
        const s = screenOf(p);
        if (!s) continue;
        el.style.left = `${s.x}px`;
        el.style.top = `${s.y}px`;
        el.style.fontSize = `${Math.max(1, t.size * s.ppm)}px`;
        el.style.display = "block";
        // Мелкие надписи (вид отдалён): замки скрыты — иначе закрывают детали.
        el.style.setProperty("--lock", t.size * s.ppm < 9 ? "none" : "flex");
        // Направление надписи — по экрану (вид может быть повёрнут).
        const ang = (textPlanAngle(t, figs) * Math.PI) / 180;
        const e = ang ? screenOf({ x: p.x + Math.cos(ang) * 100, y: p.y + Math.sin(ang) * 100 }) : null;
        const sa = e ? Math.atan2(e.y - s.y, e.x - s.x) : 0;
        el.style.setProperty("--ta", `${sa}rad`);
        // Закреплённая надпись вне своей фигуры — линия от края фигуры до текста.
        const ln = leaders.current.get(t.id);
        if (!ln) continue;
        const fig = t.figId != null ? figs.find((f) => f.id === t.figId) : null;
        const lp = fig ? planToFigure(fig.transform, p.x, p.y) : null;
        const an = lp ? anchorOnFigure(fig.data, lp.x, lp.y) : null;
        const a = an ? screenOf(figureToPlan(fig.transform, an.x, an.y)) : null;
        const g = ln.parentNode;
        if (!a) { g.style.display = "none"; continue; }
        // Конец линии — на рамке надписи, а не в её центре.
        const cw = el.offsetWidth / 2, ch = el.offsetHeight / 2, ca = Math.abs(Math.cos(sa)), si = Math.abs(Math.sin(sa));
        const hw = cw * ca + ch * si + 2, hh = cw * si + ch * ca + 2;
        const dx = a.x - s.x, dy = a.y - s.y;
        const k = Math.min(Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : Infinity, Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : Infinity);
        if (!(k < 1)) { g.style.display = "none"; continue; }
        ln.setAttribute("x1", a.x); ln.setAttribute("y1", a.y);
        ln.setAttribute("x2", s.x + dx * k); ln.setAttribute("y2", s.y + dy * k);
        const dot = ln.nextSibling;
        if (dot) { dot.setAttribute("cx", a.x); dot.setAttribute("cy", a.y); }
        g.style.display = "";
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Щелчок мимо надписи снимает выделение и предложение замка.
  useEffect(() => {
    const down = (e) => { if (!e.target.closest?.("[data-sheet-text]")) { setSel(null); setOffer(null); } };
    window.addEventListener("pointerdown", down, true);
    return () => window.removeEventListener("pointerdown", down, true);
  }, []);

  const update = (id, fn) => onChange(texts.map((t) => (t.id === id ? fn(t) : t)));
  const remove = (id) => { onChange(texts.filter((t) => t.id !== id)); setSel(null); setOffer(null); };
  // Delete / Backspace удаляет выделенную надпись (фигуры при этом не трогаются).
  const removeRef = useRef(remove);
  removeRef.current = remove;
  useEffect(() => {
    if (!sel || editing) return undefined;
    const key = (e) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || document.activeElement?.isContentEditable) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      removeRef.current(sel);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [sel, editing]);

  const place = (e) => {
    const p = planOf(e);
    if (!p) return;
    const pc = stateRef.current.planeCorner;
    const t = { id: makeTextId(), text: "", x: p.x, y: p.y, size: defaultTextSize(pc?.wMm, pc?.hMm) };
    onChange([...texts, t]);
    setSel(t.id);
    setEditing({ id: t.id, value: "", isNew: true });
    onPlaced?.();
  };

  const commitEdit = () => {
    if (!editing) return;
    const v = editing.value.replace(/\s+$/, "");
    if (!v.trim()) remove(editing.id);
    else update(editing.id, (t) => ({ ...t, text: v }));
    setEditing(null);
  };
  const cancelEdit = () => {
    if (editing?.isNew) remove(editing.id);
    setEditing(null);
  };

  const onDown = (e, t) => {
    if (e.button !== 0 || editing?.id === t.id) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const start = planOf(e);
    drag.current = { id: t.id, start, base: textPlanPoint(t, figures), plan: null, cx: e.clientX, cy: e.clientY, moved: false };
    setSel(t.id);
    setOffer(null);
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d || !d.start) return;
    if (!d.moved && Math.hypot(e.clientX - d.cx, e.clientY - d.cy) < 3) return;
    d.moved = true;
    const p = planOf(e);
    if (p) d.plan = { x: d.base.x + p.x - d.start.x, y: d.base.y + p.y - d.start.y };
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || !d.moved || !d.plan) return;
    const t = texts.find((x) => x.id === d.id);
    if (!t) return;
    const fig = t.figId != null ? figures.find((f) => f.id === t.figId) : null;
    if (fig) {
      // Закреплённая надпись остаётся на своей фигуре — сдвигается по ней.
      const l = planToFigure(fig.transform, d.plan.x, d.plan.y);
      update(t.id, (x) => ({ ...x, lx: l.x, ly: l.y, x: d.plan.x, y: d.plan.y }));
      return;
    }
    const moved = { ...unpinText(t, figures), x: d.plan.x, y: d.plan.y };
    update(t.id, () => moved);
    const under = figureAtPlan(figures, d.plan.x, d.plan.y);
    if (under) setOffer({ id: t.id, figId: under.id });
  };

  const toggleLock = (t) => {
    if (t.figId != null && figures.some((f) => f.id === t.figId)) {
      update(t.id, (x) => unpinText(x, figures));
      setOffer(null);
      return;
    }
    const p = textPlanPoint(t, figures);
    const under = figureAtPlan(figures, p.x, p.y);
    if (!under) { notify(tr("Перетащите текст на фигуру — тогда его можно закрепить."), "info"); return; }
    update(t.id, (x) => pinText(unpinText(x, figures), under));
    setOffer(null);
  };
  const pinOffer = () => {
    const f = figures.find((g) => g.id === offer?.figId);
    if (f) update(offer.id, (x) => pinText(x, f));
    setOffer(null);
  };
  const resize = (t, k) => update(t.id, (x) => ({ ...x, size: clampTextSize(x.size * k) }));

  const btn = "flex h-6 w-6 items-center justify-center rounded hover:bg-zinc-100";
  return (
    <>
      {placing && (
        <div
          className="absolute inset-0 z-20"
          style={{ cursor: "text" }}
          onPointerDown={(e) => { if (e.button === 0) { e.preventDefault(); place(e); } }}
          title={tr("Щёлкните, где поставить текст (Esc — отмена)")}
        />
      )}
      <svg className="pointer-events-none absolute inset-0 z-20 h-full w-full overflow-visible">
        {texts.filter((t) => t.figId != null && figures.some((f) => f.id === t.figId)).map((t) => (
          <g key={t.id} style={{ display: "none" }}>
            <line
              ref={(el) => { if (el) leaders.current.set(t.id, el); else leaders.current.delete(t.id); }}
              stroke="#d97706" strokeWidth="1.25" strokeDasharray="4 3"
            />
            <circle r="3" fill="#d97706" />
          </g>
        ))}
      </svg>
      {texts.map((t) => {
        const pinned = t.figId != null && figures.some((f) => f.id === t.figId);
        const isSel = sel === t.id;
        const isEdit = editing?.id === t.id;
        return (
          <div
            key={t.id}
            data-sheet-text=""
            ref={(el) => { if (el) els.current.set(t.id, el); else els.current.delete(t.id); }}
            className="absolute z-20"
            style={{ display: "none", transform: "translate(-50%, -50%)", lineHeight: 1.15 }}
          >
            {/* Надпись и её замок поворачиваются вдоль линий детали. */}
            <div className="relative" style={isEdit ? undefined : { transform: "rotate(var(--ta, 0rad))" }}>
            {isEdit ? (
              <textarea
                // Надпись видна только после первого кадра — фокус чуть позже.
                ref={(el) => { if (el && !el.dataset.f) { el.dataset.f = "1"; requestAnimationFrame(() => requestAnimationFrame(() => { el.focus(); el.select(); })); } }}
                value={editing.value}
                placeholder={tr("Текст")}
                rows={Math.max(1, editing.value.split("\n").length)}
                onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); commitEdit(); }
                  else if (e.key === "Escape") { e.preventDefault(); cancelEdit(); }
                }}
                onBlur={commitEdit}
                className="block resize-none rounded border border-blue-400 bg-white/90 px-1 font-semibold text-zinc-900 outline-none"
                style={{ fontSize: "1em", lineHeight: 1.15, minWidth: "4em", width: `${Math.max(4, ...editing.value.split("\n").map((l) => l.length + 1))}ch`, fontFamily: "inherit" }}
              />
            ) : (
              <div
                onPointerDown={(e) => onDown(e, t)}
                onPointerMove={onMove}
                onPointerUp={onUp}
                onDoubleClick={(e) => { e.stopPropagation(); setEditing({ id: t.id, value: t.text, isNew: false }); }}
                className={`select-none whitespace-pre rounded px-0.5 font-semibold text-zinc-900 ${isSel ? "outline outline-1 outline-blue-500" : ""}`}
                style={{ cursor: "move", ...(t.mirror ? { transform: "scaleX(-1)" } : {}) }}
                title={t.mirror ? tr("Цифры отзеркалены вместе с деталью. Перетащите; двойной щелчок — править") : tr("Перетащите; двойной щелчок — править")}
              >
                {t.text}
              </div>
            )}
            {/* Замок у закреплённой надписи — всегда виден, щелчок открепляет. */}
            {pinned && !isSel && !isEdit && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => toggleLock(t)}
                className="absolute -right-5 top-1/2 h-4 w-4 -translate-y-1/2 items-center justify-center rounded-full bg-amber-100 text-amber-700 shadow"
                style={{ fontSize: 12, display: "var(--lock, flex)" }}
                title={tr("Закреплено на фигуре — щёлкните, чтобы открепить")}
              >
                <Lock className="h-2.5 w-2.5" />
              </button>
            )}
            </div>
            {isSel && !isEdit && (
              <div
                className="absolute left-1/2 top-0 z-30 flex -translate-x-1/2 -translate-y-full items-center gap-0.5 rounded-md border border-zinc-200 bg-white p-0.5 text-zinc-700 shadow"
                style={{ fontSize: 12, marginTop: -4 }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button type="button" className={`${btn} ${pinned ? "text-amber-700" : ""}`} onClick={() => toggleLock(t)} title={pinned ? tr("Открепить от фигуры") : tr("Закрепить на фигуре под текстом")}>
                  {pinned ? <Lock className="h-3.5 w-3.5" /> : <LockOpen className="h-3.5 w-3.5" />}
                </button>
                <button type="button" className={btn} onClick={() => setEditing({ id: t.id, value: t.text, isNew: false })} title={tr("Изменить текст")}>
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={btn} onClick={() => resize(t, 1 / 1.2)} title={tr("Шрифт меньше")}>
                  <AArrowDown className="h-3.5 w-3.5" />
                </button>
                <span className="px-0.5 tabular-nums text-[10px] text-zinc-500">{Math.round(t.size * 10) / 10}</span>
                <button type="button" className={btn} onClick={() => resize(t, 1.2)} title={tr("Шрифт больше")}>
                  <AArrowUp className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={`${btn} text-red-600`} onClick={() => remove(t.id)} title={tr("Удалить текст (Delete)")}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            {offer?.id === t.id && !isEdit && (
              <div
                className="absolute left-1/2 top-full z-30 mt-1 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-amber-800 shadow"
                style={{ fontSize: 12 }}
                onPointerDown={(e) => e.stopPropagation()}
              >
                <button type="button" className="flex items-center gap-1 font-medium hover:underline" onClick={pinOffer}>
                  <Lock className="h-3.5 w-3.5" />
                  {tr("Закрепить на «{0}»?", figName(figures.find((f) => f.id === offer.figId)))}
                </button>
                <button type="button" className="px-1 text-zinc-500 hover:text-zinc-800" onClick={() => setOffer(null)} title={tr("Не закреплять")}>✕</button>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}
