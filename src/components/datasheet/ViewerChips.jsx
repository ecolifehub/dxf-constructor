import React from "react";
import { tr } from "@/lib/i18n";
import { CalcInput } from "@/components/ui/calc-input";

// Показатели в окне просмотра: у выбранной линии реза в 3D-модели и у выбранного
// отрезка в режиме рисования — угол и длина, рядом с деталью — угол поворота,
// а у копии смещения — величина Δ.
export default function ViewerChips({
  overlayRef,
  offsetOverlayRef,
  selectedPieceAngle,
  selectedLineAngle,
  selectedLineLength,
  selectedLinePos,
  interactionRef,
  drawSeg,
  setDrawSeg,
  offsetChip,
  onOffsetCancel,
  onOffsetValue,
  onOffsetCommit,
}) {
  const wheelStep = (e) => (e.deltaY > 0 ? -1 : 1) * (e.shiftKey ? 5 : 1);

  return (
    <>
      <div ref={overlayRef} className="absolute z-10" style={{ display: "none", pointerEvents: "auto" }}>
        {selectedPieceAngle != null && (
          <div className="flex items-center gap-0.5 bg-white border border-amber-400 rounded shadow-md px-1 py-0.5">
            <span className="text-[10px] text-amber-600 font-medium">∠</span>
            <CalcInput
              as="input"
              value={selectedPieceAngle}
              onFocus={() => interactionRef?.current?.snapshotPieceTransforms?.()}
              onChange={(e) => interactionRef?.current?.updatePieceAngle?.(Number(e.target.value) || 0)}
              onWheel={(e) => {
                e.preventDefault();
                if (!interactionRef?.current?._wheelSnapshotted) {
                  interactionRef?.current?.snapshotPieceTransforms?.();
                  if (interactionRef?.current) interactionRef.current._wheelSnapshotted = true;
                }
                interactionRef?.current?.updatePieceAngle?.((selectedPieceAngle || 0) + wheelStep(e));
              }}
              onBlur={() => { if (interactionRef?.current) interactionRef.current._wheelSnapshotted = false; }}
              className="w-14 h-7 text-xs text-center border-0 outline-none bg-transparent"
            />
            <span className="text-[10px] text-zinc-400">°</span>
          </div>
        )}

        {selectedLineAngle != null && selectedPieceAngle == null && (
          <div className="flex items-center gap-0.5 bg-white border border-amber-400 rounded shadow-md px-1 py-0.5">
            <span className="text-[10px] text-amber-600 font-medium">∠</span>
            <CalcInput
              as="input"
              value={selectedLineAngle}
              onChange={(e) => interactionRef?.current?.updateAngle?.(Number(e.target.value) || 0)}
              onWheel={(e) => {
                e.preventDefault();
                interactionRef?.current?.updateAngle?.((selectedLineAngle || 0) + wheelStep(e));
              }}
              className="w-14 h-7 text-xs text-center border-0 outline-none bg-transparent"
            />
            <span className="text-[10px] text-zinc-400">°</span>
            {selectedLineLength != null && (
              <>
                <span className="text-[10px] text-amber-600 font-medium pl-1 ml-0.5 border-l border-zinc-200">L</span>
                <CalcInput
                  as="input"
                  value={selectedLineLength}
                  onChange={(e) => interactionRef?.current?.updateLineLength?.(Number(e.target.value) || 0)}
                  onWheel={(e) => {
                    e.preventDefault();
                    interactionRef?.current?.updateLineLength?.((selectedLineLength || 0) + wheelStep(e));
                  }}
                  className="w-16 h-7 text-xs text-center border-0 outline-none bg-transparent"
                />
                <span className="text-[10px] text-zinc-400">{tr("мм")}</span>
              </>
            )}
            {selectedLinePos != null && (
              <>
                <span
                  className="text-[10px] text-amber-600 font-medium pl-1 ml-0.5 border-l border-zinc-200"
                  title={tr("Положение линии от центра фигуры, мм: + вправо/вверх, − влево/вниз")}
                >{selectedLinePos.axis === "Y" ? "↕ Y" : "↔ X"}</span>
                <CalcInput
                  as="input"
                  value={selectedLinePos.value}
                  title={tr("Положение линии от центра фигуры, мм: + вправо/вверх, − влево/вниз")}
                  onChange={(e) => interactionRef?.current?.updateLinePos?.(Number(e.target.value) || 0)}
                  onWheel={(e) => {
                    e.preventDefault();
                    interactionRef?.current?.updateLinePos?.((selectedLinePos.value || 0) + wheelStep(e));
                  }}
                  className="w-16 h-7 text-xs text-center border-0 outline-none bg-transparent"
                />
                <span className="text-[10px] text-zinc-400">{tr("мм")}</span>
              </>
            )}
          </div>
        )}

        {drawSeg && (
          <div className="flex items-center gap-0.5 bg-white border border-amber-400 rounded shadow-md px-1 py-0.5">
            <span className="text-[10px] text-amber-600 font-medium">∠</span>
            <CalcInput
              as="input"
              value={drawSeg.ang}
              onChange={(e) => setDrawSeg({ ang: Number(e.target.value) || 0 })}
              onWheel={(e) => {
                e.preventDefault();
                setDrawSeg({ ang: Math.round(((drawSeg.ang || 0) + wheelStep(e)) * 100) / 100 });
              }}
              className="w-14 h-7 text-xs text-center border-0 outline-none bg-transparent"
            />
            <span className="text-[10px] text-zinc-400">°</span>
            <span className="text-[10px] text-amber-600 font-medium pl-1 ml-0.5 border-l border-zinc-200">L</span>
            <CalcInput
              as="input"
              value={drawSeg.len}
              onChange={(e) => setDrawSeg({ len: Number(e.target.value) || 0 })}
              onWheel={(e) => {
                e.preventDefault();
                setDrawSeg({ len: Math.round(Math.max(0.1, (drawSeg.len || 0) + wheelStep(e)) * 100) / 100 });
              }}
              className="w-16 h-7 text-xs text-center border-0 outline-none bg-transparent"
            />
            <span className="text-[10px] text-zinc-400">{tr("мм")}</span>
          </div>
        )}
      </div>

      <div ref={offsetOverlayRef} className="absolute z-20" style={{ display: "none" }}>
        {offsetChip != null && (
          <div className="flex items-center gap-0.5 bg-white border border-amber-400 rounded shadow-md px-1 py-0.5">
            <span className="text-[10px] text-amber-600 font-medium">Δ</span>
            <input
              type="text"
              inputMode="decimal"
              aria-label={tr("Смещение, мм")}
              value={offsetChip.text ?? String(offsetChip.value)}
              onChange={(e) => onOffsetValue?.(e.target.value)}
              onFocus={(e) => e.target.select()}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === "Enter") { e.preventDefault(); onOffsetCommit?.(); }
                if (e.key === "Escape") { e.preventDefault(); onOffsetCancel?.(); }
              }}
              className="w-16 h-7 text-xs text-center border-0 outline-none bg-transparent"
            />
            <span className="text-[10px] text-zinc-400">{tr("мм")}</span>
            <button type="button" className="ml-0.5 h-6 w-6 rounded bg-amber-500 text-white text-xs font-bold hover:bg-amber-600" title={tr("Создать копию (Enter)")} onPointerDown={(e) => e.stopPropagation()} onClick={() => onOffsetCommit?.()}>✓</button>
            <button type="button" className="h-6 w-6 rounded text-zinc-500 text-xs hover:bg-zinc-100" title={tr("Отмена (Esc)")} onPointerDown={(e) => e.stopPropagation()} onClick={() => onOffsetCancel?.()}>✕</button>
          </div>
        )}
      </div>
    </>
  );
}