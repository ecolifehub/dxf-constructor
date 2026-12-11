import React, { useEffect, useRef, useState } from "react";
import { Undo2, Eraser, X } from "lucide-react";
import { tr } from "@/lib/i18n";

// «Перо» — пометки поверх всего экрана (для скриншота): обвести нужное место
// мышью, пером или пальцем, затем снять экран средствами Windows / Android.
// В модель и в файлы ничего не попадает; закрытие (✕ или Esc) стирает пометки.
const COLORS = ["#ef4444", "#f59e0b", "#22c55e", "#2563eb", "#111827"];
const WIDTHS = [3, 6, 12];

export default function ScreenPen({ open, onClose }) {
  const canvasRef = useRef(null);
  const strokesRef = useRef([]);
  const curRef = useRef(null);
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(WIDTHS[1]);
  const [count, setCount] = useState(0);

  const redraw = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    const ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const s of [...strokesRef.current, curRef.current].filter(Boolean)) {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      s.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (s.pts.length === 1) ctx.lineTo(s.pts[0][0] + 0.01, s.pts[0][1]);
      ctx.stroke();
    }
  };

  const resize = () => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(window.innerWidth * dpr);
    cv.height = Math.round(window.innerHeight * dpr);
    redraw();
  };

  const undo = () => { strokesRef.current = strokesRef.current.slice(0, -1); setCount(strokesRef.current.length); redraw(); };
  const clear = () => { strokesRef.current = []; setCount(0); redraw(); };

  useEffect(() => {
    if (!open) { strokesRef.current = []; curRef.current = null; setCount(0); return undefined; }
    resize();
    window.addEventListener("resize", resize);
    // Esc и Ctrl+Z, пока перо открыто, относятся к пометкам, а не к чертежу.
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose?.(); }
      else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === "KeyZ") { e.preventDefault(); e.stopPropagation(); undo(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => { window.removeEventListener("resize", resize); window.removeEventListener("keydown", onKey, true); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  const down = (e) => {
    if (e.button != null && e.button > 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    curRef.current = { color, width, pts: [[e.clientX, e.clientY]] };
    redraw();
  };
  const move = (e) => {
    if (!curRef.current) return;
    const evs = e.nativeEvent.getCoalescedEvents?.() || [e.nativeEvent];
    for (const ev of evs) curRef.current.pts.push([ev.clientX, ev.clientY]);
    redraw();
  };
  const up = () => {
    if (!curRef.current) return;
    strokesRef.current = [...strokesRef.current, curRef.current];
    curRef.current = null;
    setCount(strokesRef.current.length);
    redraw();
  };

  const btn = "flex h-8 w-8 items-center justify-center rounded-md text-zinc-700 hover:bg-zinc-100 disabled:opacity-30";
  return (
    <div className="fixed inset-0 z-[200]" data-screen-pen>
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full cursor-crosshair"
        style={{ touchAction: "none" }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onContextMenu={(e) => e.preventDefault()}
      />
      <div className="absolute left-1/2 top-2 flex -translate-x-1/2 items-center gap-1 rounded-lg border border-zinc-300 bg-white/95 px-2 py-1 shadow-lg">
        <span className="mr-1 text-xs font-semibold text-zinc-700">{tr("Перо")}</span>
        {COLORS.map((c) => (
          <button key={c} type="button" title={tr("Цвет")} onClick={() => setColor(c)}
            className={`h-6 w-6 rounded-full border-2 ${color === c ? "border-zinc-900" : "border-white"}`} style={{ background: c }} />
        ))}
        <span className="mx-1 h-6 w-px bg-zinc-200" />
        {WIDTHS.map((w) => (
          <button key={w} type="button" title={tr("Толщина линии")} onClick={() => setWidth(w)}
            className={`flex h-8 w-8 items-center justify-center rounded-md ${width === w ? "bg-zinc-200" : "hover:bg-zinc-100"}`}>
            <span className="rounded-full" style={{ width: w + 2, height: w + 2, background: color }} />
          </button>
        ))}
        <span className="mx-1 h-6 w-px bg-zinc-200" />
        <button type="button" className={btn} onClick={undo} disabled={!count} title={tr("Убрать последнюю линию (Ctrl+Z)")}><Undo2 className="h-4 w-4" /></button>
        <button type="button" className={btn} onClick={clear} disabled={!count} title={tr("Стереть всё")}><Eraser className="h-4 w-4" /></button>
        <button type="button" className={btn} onClick={onClose} title={tr("Закрыть перо (Esc) — пометки стираются")}><X className="h-4 w-4" /></button>
      </div>
    </div>
  );
}
