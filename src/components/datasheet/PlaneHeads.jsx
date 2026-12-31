// Шапки рабочих областей (макетов) поверх вида: над каждым макетом — книга и лист,
// в правом верхнем углу — «свернуть», «открыть / по центру», «закрыть».
// Свёрнутые макеты — плашки внизу слева, щелчок разворачивает.
import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import { ArrowLeft, Minus, Square, X } from "lucide-react";
import { tr } from "@/lib/i18n";

export default function PlaneHeads({ heads = [], collapsed = [], stateRef, onMinimize, onOpen, onClose, onRestore, onReturnToModel }) {
  const els = useRef(new Map());
  const live = useRef(heads);
  live.current = heads;

  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const st = stateRef.current;
      const cam = st.camera, dom = st.renderer?.domElement;
      const cs = st.commonScale || 1;
      if (cam && dom) {
        const W = dom.clientWidth, H = dom.clientHeight;
        for (const p of live.current) {
          const el = els.current.get(p.id);
          if (!el) continue;
          // Прямоугольник листа на экране (по четырём углам — годится и для 3D-вида).
          let x0 = Infinity, x1 = -Infinity, y0 = Infinity;
          for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            const v = new THREE.Vector3((p.x + (sx * p.w) / 2) * cs, 0, ((sy * p.h) / 2) * cs).project(cam);
            const X = (v.x * 0.5 + 0.5) * W, Y = (-v.y * 0.5 + 0.5) * H;
            x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y);
          }
          const w = x1 - x0;
          const off = !(w > 40) || x1 < 0 || x0 > W || y0 > H || y0 < -200;
          el.style.display = off ? "none" : "flex";
          if (off) continue;
          el.style.left = `${x0}px`;
          el.style.top = `${y0}px`;
          el.style.width = `${w}px`;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const btn = "flex h-5 w-6 items-center justify-center rounded text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 disabled:opacity-30 disabled:hover:bg-transparent";
  const many = heads.filter((p) => !p.sheetId).length + collapsed.length > 1;
  return (
    <>
      {heads.map((p) => (
        <div
          key={p.id}
          ref={(el) => { if (el) els.current.set(p.id, el); else els.current.delete(p.id); }}
          className="pointer-events-none absolute z-20 items-end justify-between gap-2"
          // Над открытым макетом — выше линейки (она прилегает к верхнему краю листа).
          style={{ display: "none", transform: `translateY(calc(-100% - ${p.active ? 26 : 4}px))` }}
        >
          <div
            className={`pointer-events-auto min-w-0 truncate rounded px-1 text-[11px] leading-5 ${p.active ? "bg-blue-50 font-semibold text-blue-800" : "bg-white/80 text-zinc-600"}`}
            title={`${p.book} · ${p.sheet}`}
          >
            {p.book} · {p.sheet}
          </div>
          {p.active && onReturnToModel && (
            <button
              type="button"
              onClick={onReturnToModel}
              className="pointer-events-auto flex shrink-0 items-center gap-1 rounded border border-blue-300 bg-white/90 px-1.5 text-[11px] leading-5 text-blue-700 shadow-sm hover:bg-blue-50"
              title={tr("Вернуться в 3D конструктор к параметрам модели (правки деталей на листе учитываются)")}
            >
              <ArrowLeft className="h-3 w-3" /> {tr("К модели")}
            </button>
          )}
          <div className="pointer-events-auto flex shrink-0 items-center rounded border border-zinc-200 bg-white/90 shadow-sm">
            <button type="button" className={btn} disabled={!many || !!p.sheetId} onClick={() => onMinimize?.(p.id)} title={tr("Свернуть макет")}>
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button type="button" className={btn} onClick={() => onOpen?.(p.id)} title={p.active ? tr("По центру") : (p.sheetId ? tr("Открыть лист") : tr("Открыть макет"))}>
              <Square className="h-3 w-3" />
            </button>
            <button type="button" className={`${btn} hover:!bg-red-500 hover:!text-white`} disabled={!many && !p.inRow} onClick={() => onClose?.(p.id)} title={p.inRow ? tr("Убрать с рабочей области (лист остаётся в книге)") : tr("Закрыть (удалить) макет")}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ))}
      {collapsed.length > 0 && (
        <div className="absolute bottom-2 left-2 z-20 flex flex-wrap gap-1">
          {collapsed.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onRestore?.(c.id)}
              className="flex items-center gap-1 rounded border border-zinc-300 bg-white px-2 py-0.5 text-[11px] text-zinc-700 shadow-sm hover:bg-zinc-50"
              title={tr("Развернуть макет")}
            >
              <Square className="h-3 w-3" /> {c.name}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
