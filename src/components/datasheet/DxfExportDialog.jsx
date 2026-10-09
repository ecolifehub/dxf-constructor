import React, { useState, useMemo, useRef, useCallback, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { MoveHorizontal, MoveVertical, Trash2, Scissors } from "lucide-react";
import { getPreviewData, generateHoles, roundedClosedPath } from "@/lib/dxfHoles";
import SplitLineButtons from "./SplitLineButtons";
import { getSplittablePolygon, splitBySegments, pieceAnnotations, buildSplitPieces } from "@/lib/dxfSplit";

const PREVIEW_W = 360;
const PREVIEW_H = 240;
const PADDING = 16;

let lineSeq = 0;

// Вычисление арифметического выражения вроде "200/4-1". Безопасно: только цифры и операторы.
function evalExpr(s) {
  const str = String(s ?? "").trim();
  if (!str) return 0;
  if (!/^[-+/*().\d\s]+$/.test(str)) {
    const n = Number(str);
    return isFinite(n) ? n : 0;
  }
  try {
    const v = Function('"use strict"; return (' + str + ')')();
    return isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

const SIDE_LABELS = {
  left: "Слева", right: "Справа", center: "Центр",
  top: "Сверху", bottom: "Снизу",
};

export default function DxfExportDialog({ open, onOpenChange, data, onExport }) {
  const [addHoles, setAddHoles] = useState(false);
  const [edgeOffset, setEdgeOffset] = useState(4);
  const [step, setStep] = useState(50);
  const [diameter, setDiameter] = useState(2);

  const [split, setSplit] = useState(false);
  const [cutLines, setCutLines] = useState([]);
  const [gap, setGap] = useState(20);
  const [showDims, setShowDims] = useState(true);
  const [selectedLineId, setSelectedLineId] = useState(null);
  const [selectedPieces, setSelectedPieces] = useState([]);
  const [drag, setDrag] = useState(null); // { id, mode: 'body' | 'end1' | 'end2' }
  const svgRef = useRef(null);

  const params = addHoles
    ? { edgeOffset: Number(edgeOffset) || 0, step: Number(step) || 0, diameter: Number(diameter) || 0 }
    : null;

  const preview = useMemo(() => getPreviewData(data, params), [data, params]);
  const { contours, holes, bbox } = preview;

  const geomW = Math.max(bbox.maxX - bbox.minX, 1);
  const geomH = Math.max(bbox.maxY - bbox.minY, 1);
  const scale = Math.min((PREVIEW_W - 2 * PADDING) / geomW, (PREVIEW_H - 2 * PADDING) / geomH);
  const ox = (PREVIEW_W - geomW * scale) / 2 - bbox.minX * scale;
  const oy = (PREVIEW_H - geomH * scale) / 2 - bbox.minY * scale;
  const sx = (x) => ox + x * scale;
  const sy = (y) => PREVIEW_H - (oy + y * scale);
  const midX = (bbox.minX + bbox.maxX) / 2;
  const midY = (bbox.minY + bbox.maxY) / 2;

  const splittable = useMemo(() => getSplittablePolygon(data), [data]);

  // Базовая координата линии по стороне (без сдвига).
  const baseFor = useCallback((side) => {
    if (side === "left") return bbox.minX;
    if (side === "right") return bbox.maxX;
    if (side === "top") return bbox.maxY;
    if (side === "bottom") return bbox.minY;
    return null; // center — определяется по оси
  }, [bbox]);

  // Значение линии (мм) с учётом стороны и выражения сдвига.
  const lineValue = useCallback((l) => {
    const s = evalExpr(l.shiftInput);
    if (l.side === "left") return bbox.minX + s;
    if (l.side === "right") return bbox.maxX - s;
    if (l.side === "top") return bbox.maxY - s;
    if (l.side === "bottom") return bbox.minY + s;
    return (l.axis === "y" ? midY : midX) + s;
  }, [bbox, midX, midY]);

  // Обратный пересчёт: из значения в строку сдвига (для перетаскивания мышью).
  const shiftFromValue = useCallback((l, value) => {
    if (l.side === "left") return value - bbox.minX;
    if (l.side === "right") return bbox.maxX - value;
    if (l.side === "top") return bbox.maxY - value;
    if (l.side === "bottom") return value - bbox.minY;
    return value - (l.axis === "y" ? midY : midX);
  }, [bbox, midX, midY]);

  // Полная геометрия линии реза: центр (mx,my), единичное направление (dx,dy),
  // единичная нормаль (nx,ny) и концы отрезка p1/p2.
  // Угол angle — поворот от базового направления (0° = горизонт, 90° = вертикаль).
  const lineGeom = useCallback((l) => {
    const val = lineValue(l);
    const ang = (Number(l.angle) || 0) * Math.PI / 180;
    const cos = Math.cos(ang), sin = Math.sin(ang);
    let mx, my, d0x, d0y;
    if (l.axis === "y") { mx = midX; my = val; d0x = 1; d0y = 0; }
    else { mx = val; my = midY; d0x = 0; d0y = 1; }
    const dx = d0x * cos - d0y * sin;
    const dy = d0x * sin + d0y * cos;
    const e1 = evalExpr(l.end1), e2 = evalExpr(l.end2);
    const p1 = { x: mx + e1 * dx, y: my + e1 * dy };
    const p2 = { x: mx + e2 * dx, y: my + e2 * dy };
    return { mx, my, dx, dy, nx: -dy, ny: dx, p1, p2 };
  }, [lineValue, midX, midY]);

  const cutLineForSplit = useCallback((l) => {
    const g = lineGeom(l);
    return { p1: g.p1, p2: g.p2 };
  }, [lineGeom]);

  const segments = useMemo(
    () => cutLines.map(cutLineForSplit),
    [cutLines, cutLineForSplit]
  );

  // Базовые детали (без зазора) — для корректного расчёта размеров и углов резов.
  const piecesBase = useMemo(() => {
    if (!split || !splittable || !cutLines.length) return [];
    return splitBySegments(splittable, segments);
  }, [split, splittable, cutLines, segments]);

  // Финальные детали с зазором — как в DXF (превью перед сохранением).
  const piecesPreview = useMemo(() => {
    if (!piecesBase.length) return [];
    const built = buildSplitPieces(data, segments, [], Number(gap) || 0);
    return built || [];
  }, [piecesBase, data, segments, gap]);

  // Аннотации считаются по базовым (несмещещённым) деталям, затем сдвигаются
  // вместе с деталями на зазор — чтобы углы резов корректно определялись.
  const annotations = useMemo(() => {
    if (!piecesBase.length || !piecesPreview.length) return [];
    const base = pieceAnnotations(piecesBase, segments);
    return base.map((a, i) => {
      const p = piecesPreview[i];
      const dx = p ? p.dx : 0, dy = p ? p.dy : 0;
      return {
        ...a,
        minX: a.minX + dx, maxX: a.maxX + dx,
        minY: a.minY + dy, maxY: a.maxY + dy,
        cutEdges: a.cutEdges.map((ce) => ({ ...ce, mx: ce.mx + dx, my: ce.my + dy })),
      };
    });
  }, [piecesBase, segments, piecesPreview]);

  // Сброс выбора деталей при изменении разбиения.
  useEffect(() => {
    setSelectedPieces(piecesPreview.map((_, i) => i));
  }, [piecesPreview]);

  const togglePiece = (i) => {
    setSelectedPieces((prev) =>
      prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]
    );
  };

  const clientToMm = useCallback((clientX, clientY) => {
    const rect = svgRef.current.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * PREVIEW_W;
    const py = ((clientY - rect.top) / rect.height) * PREVIEW_H;
    return { x: (px - ox) / scale, y: (PREVIEW_H - py - oy) / scale };
  }, [ox, oy, scale]);

  useEffect(() => {
    if (!drag) return;
    const onMove = (e) => {
      const { x, y } = clientToMm(e.clientX, e.clientY);
      setCutLines((prev) => prev.map((l) => {
        if (l.id !== drag.id) return l;
        if (drag.mode === "body") {
          const v = l.axis === "y" ? y : x;
          return { ...l, shiftInput: String(Math.round(shiftFromValue(l, v) * 100) / 100) };
        }
        const g = lineGeom(l);
        if (drag.mode === "rotate") {
          const angDeg = Math.atan2(y - g.my, x - g.mx) * 180 / Math.PI;
          const baseAng = l.axis === "y" ? 0 : 90;
          return { ...l, angle: Math.round((angDeg - baseAng) * 100) / 100 };
        }
        // end1/end2 — проекция мыши на направление линии (знаковое расстояние от центра).
        const proj = g.dx * (x - g.mx) + g.dy * (y - g.my);
        return { ...l, [drag.mode]: String(Math.round(proj * 100) / 100) };
      }));
    };
    const onUp = () => setDrag(null);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [drag, clientToMm, shiftFromValue, lineGeom]);

  const addLine = (axis, side) => {
    const defaultShift = "0";
    // Концы — знаковые расстояния от центра вдоль линии; по умолчанию на краях bbox.
    const half = (axis === "y" ? geomW : geomH) / 2;
    const line = {
      id: ++lineSeq, axis, side, shiftInput: defaultShift, angle: 0,
      end1: String(Math.round(-half * 100) / 100),
      end2: String(Math.round(half * 100) / 100),
    };
    setCutLines((prev) => [...prev, line]);
    setSelectedLineId(line.id);
  };

  const removeLine = (id) => {
    setCutLines((prev) => prev.filter((l) => l.id !== id));
    if (selectedLineId === id) setSelectedLineId(null);
  };

  const updateLine = (id, patch) => {
    setCutLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const selectedLine = cutLines.find((l) => l.id === selectedLineId) || null;

  const handleExport = () => {
    const holesArr = addHoles ? generateHoles(data, params) : [];
    const splitGap = Number(gap) > 0 ? Number(gap) : 20;
    const splitOpts = (split && splittable && cutLines.length)
      ? { cutLines: cutLines.map(cutLineForSplit), gap: splitGap, selectedIndices: selectedPieces }
      : null;
    onExport(holesArr, splitOpts);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Экспорт DXF</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 max-h-[68vh] overflow-y-auto pr-1">
          <div className="flex items-center gap-2">
            <Checkbox id="add-holes" checked={addHoles} onCheckedChange={(v) => setAddHoles(v === true)} />
            <Label htmlFor="add-holes" className="text-sm cursor-pointer">
              Добавить отверстия вдоль контура
            </Label>
          </div>

          {addHoles && (
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">От края, мм</Label>
                <Input type="number" value={edgeOffset} onChange={(e) => setEdgeOffset(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Шаг, мм</Label>
                <Input type="number" value={step} onChange={(e) => setStep(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Диаметр, мм</Label>
                <Input type="number" value={diameter} onChange={(e) => setDiameter(e.target.value)} />
              </div>
            </div>
          )}

          <div className="border-t border-zinc-200 pt-3 space-y-3">
            <div className="flex items-center gap-2">
              <Checkbox id="split" checked={split} onCheckedChange={(v) => setSplit(v === true)} />
              <Label htmlFor="split" className="text-sm cursor-pointer flex items-center gap-1.5">
                <Scissors className="w-3.5 h-3.5" /> Разделить на части
              </Label>
            </div>

            {split && !splittable && (
              <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded p-2">
                Разделение недоступно для этого типа контура.
              </p>
            )}

            {split && splittable && (
              <>
                <SplitLineButtons onAdd={addLine} />
                <div className="flex items-center gap-3 pt-1">
                  <div className="flex items-center gap-1.5">
                    <Label className="text-xs text-muted-foreground whitespace-nowrap">Зазор, мм</Label>
                    <Input type="number" className="w-20 h-8" value={gap} onChange={(e) => setGap(e.target.value)} />
                  </div>
                  <label className="flex items-center gap-1.5 cursor-pointer ml-auto">
                    <Checkbox checked={showDims} onCheckedChange={(v) => setShowDims(v === true)} />
                    <span className="text-xs text-muted-foreground">Размеры и углы</span>
                  </label>
                </div>

                <div className="rounded-md border border-zinc-200 bg-zinc-50 p-2">
                  <svg
                    ref={svgRef}
                    width={PREVIEW_W}
                    height={PREVIEW_H}
                    viewBox={`0 0 ${PREVIEW_W} ${PREVIEW_H}`}
                    className="w-full h-auto select-none"
                  >
                    {contours.map((c, i) => {
                      if (c.kind === "circle") {
                        return (
                          <circle key={`c${i}`} cx={sx(c.cx)} cy={sy(c.cy)} r={c.r * scale} fill="none" stroke="#52525b" strokeWidth={1} />
                        );
                      }
                      if (c.closed && c.rounded && c.radius > 0) {
                        const path = roundedClosedPath(c.points.map((p) => ({ x: sx(p.x), y: sy(p.y) })), c.radius * scale);
                        return <path key={`c${i}`} d={path} fill="none" stroke="#52525b" strokeWidth={1} />;
                      }
                      const ptsStr = c.points.map((p) => `${sx(p.x)},${sy(p.y)}`).join(" ");
                      return c.closed ? (
                        <polygon key={`c${i}`} points={ptsStr} fill="none" stroke="#52525b" strokeWidth={1} />
                      ) : (
                        <polyline key={`c${i}`} points={ptsStr} fill="none" stroke="#52525b" strokeWidth={1} />
                      );
                    })}

                    {piecesPreview.map((p, i) => {
                      const pts = (p.points || p.outer || p).map((pt) => `${sx(pt.x)},${sy(pt.y)}`).join(" ");
                      const isSel = selectedPieces.includes(i);
                      return (
                        <polygon
                          key={`p${i}`}
                          points={pts}
                          fill={isSel ? "#16a34a" : "#cbd5e1"}
                          fillOpacity={isSel ? 0.12 : 0.04}
                          stroke={isSel ? "#16a34a" : "#94a3b8"}
                          strokeWidth={isSel ? 1.2 : 0.8}
                          className="cursor-pointer"
                          onClick={() => togglePiece(i)}
                        />
                      );
                    })}
                    {piecesPreview.flatMap((p, i) =>
                      (p.innerHoles || p.holes || []).map((h, j) => {
                        const pts = h.map((pt) => `${sx(pt.x)},${sy(pt.y)}`).join(" ");
                        return (
                          <polygon key={`ph${i}_${j}`} points={pts} fill="none" stroke="#16a34a" strokeWidth={1} />
                        );
                      })
                    )}

                    {showDims && annotations.map((a, i) => {
                      if (a.w < 1e-6 && a.h < 1e-6) return null;
                      const off = 8 / scale;
                      // Горизонтальная размерная линия (ширина) под деталью
                      const yW = a.minY - off;
                      const x1 = sx(a.minX), x2 = sx(a.maxX), yw = sy(yW);
                      // Вертикальная размерная линия (высота) слева от детали
                      const xH = a.minX - off;
                      const yh1 = sy(a.minY), yh2 = sy(a.maxY), xh = sx(xH);
                      return (
                        <g key={`dim${i}`} className="pointer-events-none">
                          <line x1={x1} y1={yw} x2={x2} y2={yw} stroke="#0ea5e9" strokeWidth={0.8} />
                          <line x1={x1} y1={yw - 3} x2={x1} y2={yw + 3} stroke="#0ea5e9" strokeWidth={0.8} />
                          <line x1={x2} y1={yw - 3} x2={x2} y2={yw + 3} stroke="#0ea5e9" strokeWidth={0.8} />
                          <text x={(x1 + x2) / 2} y={yw - 3} textAnchor="middle" fontSize={9} fill="#0369a1">
                            {Math.round(a.w)}
                          </text>
                          <line x1={xh} y1={yh1} x2={xh} y2={yh2} stroke="#0ea5e9" strokeWidth={0.8} />
                          <line x1={xh - 3} y1={yh1} x2={xh + 3} y2={yh1} stroke="#0ea5e9" strokeWidth={0.8} />
                          <line x1={xh - 3} y1={yh2} x2={xh + 3} y2={yh2} stroke="#0ea5e9" strokeWidth={0.8} />
                          <text x={xh - 4} y={(yh1 + yh2) / 2} textAnchor="middle" fontSize={9} fill="#0369a1"
                            transform={`rotate(-90 ${xh - 4} ${(yh1 + yh2) / 2})`}>
                            {Math.round(a.h)}
                          </text>
                          {a.cutEdges.map((ce, j) => (
                            <text key={`ce${i}_${j}`} x={sx(ce.mx)} y={sy(ce.my) - 4} textAnchor="middle" fontSize={9} fill="#b45309" fontWeight={600}>
                              ∠{ce.angleDeg}°
                            </text>
                          ))}
                        </g>
                      );
                    })}

                    {holes.map((h, i) => (
                      <circle key={`h${i}`} cx={sx(h.cx)} cy={sy(h.cy)} r={Math.max(h.r * scale, 2.5)} fill="#dc2626" stroke="#dc2626" strokeWidth={1} />
                    ))}

                    {cutLines.map((l) => {
                      const isSel = l.id === selectedLineId;
                      const stroke = isSel ? "#1d4ed8" : "#2563eb";
                      const g = lineGeom(l);
                      const x1 = sx(g.p1.x), y1 = sy(g.p1.y);
                      const x2 = sx(g.p2.x), y2 = sy(g.p2.y);
                      const startDrag = (mode) => (e) => {
                        e.preventDefault();
                        if (mode !== "body") e.stopPropagation();
                        setDrag({ id: l.id, mode });
                        setSelectedLineId(l.id);
                      };
                      // Ручка поворота — отступ по нормали от центра линии.
                      const off = 16 / scale;
                      const rx = sx(g.mx + off * g.nx), ry = sy(g.my + off * g.ny);
                      return (
                        <g key={l.id} className="cursor-pointer">
                          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} strokeWidth={isSel ? 2 : 1.5}
                            onMouseDown={startDrag("body")} onClick={() => setSelectedLineId(l.id)} />
                          <circle cx={x1} cy={y1} r={5} fill={stroke} stroke="#fff" strokeWidth={1}
                            onMouseDown={startDrag("end1")} />
                          <circle cx={x2} cy={y2} r={5} fill={stroke} stroke="#fff" strokeWidth={1}
                            onMouseDown={startDrag("end2")} />
                          {isSel && (
                            <>
                              <line x1={sx(g.mx)} y1={sy(g.my)} x2={rx} y2={ry} stroke="#d97706" strokeWidth={1} strokeDasharray="2 2" />
                              <circle cx={rx} cy={ry} r={6} fill="#fff" stroke="#d97706" strokeWidth={2}
                                className="cursor-grab" onMouseDown={startDrag("rotate")} />
                            </>
                          )}
                        </g>
                      );
                    })}
                  </svg>
                  <div className="text-[10px] text-muted-foreground text-center mt-1">
                    {cutLines.length > 0 ? `Линий: ${cutLines.length} · Деталей: ${Math.max(1, piecesPreview.length)}` : "Линий реза нет"}
                  </div>
                  {piecesPreview.length > 1 && (
                    <div className="flex flex-wrap gap-1.5 mt-2 justify-center">
                      <span className="text-[10px] text-muted-foreground self-center">Экспорт:</span>
                      {piecesPreview.map((_, i) => {
                        const isSel = selectedPieces.includes(i);
                        return (
                          <button
                            key={`sel${i}`}
                            type="button"
                            onClick={() => togglePiece(i)}
                            className={`px-2 py-0.5 rounded text-[10px] border transition-colors ${
                              isSel
                                ? "bg-green-600 text-white border-green-600"
                                : "bg-white text-muted-foreground border-zinc-300 hover:border-zinc-400"
                            }`}
                          >
                            Деталь {i + 1}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setSelectedPieces(piecesPreview.map((_, i) => i))}
                        className="px-2 py-0.5 rounded text-[10px] border border-zinc-300 text-muted-foreground hover:border-zinc-400"
                      >
                        Все
                      </button>
                    </div>
                  )}
                </div>

                {selectedLine && (
                  <div className="grid grid-cols-2 gap-3 p-2 rounded-md bg-blue-50 border border-blue-200">
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">
                        Сдвиг ({SIDE_LABELS[selectedLine.side]}), мм
                      </Label>
                      <Input
                        type="text"
                        inputMode="text"
                        className="h-8"
                        value={selectedLine.shiftInput}
                        onChange={(e) => updateLine(selectedLine.id, { shiftInput: e.target.value })}
                        placeholder="напр. 200/4-1"
                      />
                      <span className="text-[10px] text-blue-600">= {Math.round(evalExpr(selectedLine.shiftInput) * 100) / 100} мм</span>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">Угол, °</Label>
                      <Input
                        type="number"
                        className="h-8"
                        value={selectedLine.angle}
                        onChange={(e) => updateLine(selectedLine.id, { angle: Number(e.target.value) || 0 })}
                      />
                      <span className="text-[10px] text-blue-600">поворот вокруг центра</span>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">Конец 1, мм</Label>
                      <Input
                        type="text"
                        className="h-8"
                        value={selectedLine.end1}
                        onChange={(e) => updateLine(selectedLine.id, { end1: e.target.value })}
                      />
                      <span className="text-[10px] text-blue-600">= {Math.round(evalExpr(selectedLine.end1) * 100) / 100}</span>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">Конец 2, мм</Label>
                      <Input
                        type="text"
                        className="h-8"
                        value={selectedLine.end2}
                        onChange={(e) => updateLine(selectedLine.id, { end2: e.target.value })}
                      />
                      <span className="text-[10px] text-blue-600">= {Math.round(evalExpr(selectedLine.end2) * 100) / 100}</span>
                    </div>
                  </div>
                )}

                {cutLines.length > 0 && (
                  <div className="space-y-1.5 max-h-32 overflow-y-auto">
                    {cutLines.map((l) => {
                      const isSel = l.id === selectedLineId;
                      const Icon = l.axis === "y" ? MoveHorizontal : MoveVertical;
                      const val = lineValue(l);
                      return (
                        <div
                          key={l.id}
                          onClick={() => setSelectedLineId(l.id)}
                          className={`flex items-center gap-2 px-2 py-1.5 rounded border cursor-pointer text-xs ${
                            isSel ? "border-blue-400 bg-blue-50" : "border-zinc-200 bg-white"
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 text-blue-600" />
                          <span className="text-muted-foreground">
                            {SIDE_LABELS[l.side]} · {l.shiftInput} = {Math.round(val)} · ∠{Math.round(Number(l.angle) || 0)}°
                          </span>
                          <Button
                            size="icon" variant="ghost" className="h-6 w-6 ml-auto"
                            onClick={(e) => { e.stopPropagation(); removeLine(l.id); }}
                          >
                            <Trash2 className="w-3.5 h-3.5 text-red-500" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Выход</Button>
          <Button
            onClick={handleExport}
            disabled={split && splittable && cutLines.length > 0 && selectedPieces.length === 0}
          >
            Экспорт DXF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}