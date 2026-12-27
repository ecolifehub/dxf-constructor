import React, { useState, useMemo, useRef, useCallback, useEffect } from "react";
import { Button } from "@/components/ui/button";

import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { symmetryRays } from "@/lib/symSplit";
import { gridCuts, roundCuts, contourArcs } from "@/lib/roundSplit";
import { createPortal } from "react-dom";
import { notify } from "@/lib/dialogs";
import { Wrench, Trash2, Scissors, Undo2, Redo2, Group, Ungroup } from "lucide-react";
import HoleSettings, { HoleChamfer } from "./HoleSettings";
import ExportMenu from "./ExportMenu";
import { collectFiles } from "@/lib/fileOut";
import { getPreviewData, generateHoles, holeGuides, holeParams, baseHoles, holeEditsKey, holeHandlePos, cutHoleOpts, projectOnHoleRow, holeShapeOf } from "@/lib/dxfHoles";
import { getSplittablePolygon, splitBySegments, buildSplitPieces, pointInPolygon, jointSkipMap } from "@/lib/dxfSplit";
import { pieceCentroid, transformPiece } from "@/lib/pieceTransform";
import { pieceGroups } from "@/lib/pieceGroups";
import { labelText } from "@/lib/figNo";
import { tr } from "@/lib/i18n";
import { useIsMobile } from "@/hooks/use-mobile";
import { CalcInput } from "@/components/ui/calc-input";
import { evalNumber } from "@/lib/calc";

let lineSeq = 0;
// Опции режима деления: их изменение снова показывает новые разделители,
// скрытые признаком фигуры es.splitHold (детали после «Создать детали»,
// очищенный список) — признак хранится в фигуре, а не в памяти страницы.
const SPLIT_OPT_KEYS = ["splitMode", "symCount", "symMode", "freeStart", "freeMove", "roundStraight"];

export const DEFAULT_EXPORT_STATE = {
  addHoles: false,
  // Отверстия: по умолчанию всё 0 — пользователь задаёт сам.
  edgeOffset: 0,
  step: 0,
  diameter: 0,
  split: false,
  cutLines: [],
  cutLinesPast: [],
  cutLinesFuture: [],
  gap: 20,
  jointEnabled: false,
  jointShape: "circle",
  jointSize: 10,
  jointHandle: 5,
  jointCount: 1,
  jointRatio: 0.5,
  useLayoutForExport: false,
  symMode: "midpoints",
  symSegments: 4,
  pieceTransforms: [],
  hiddenPieces: [],
  optimizeHoles: false,
  optEdgeMargin: 3,
  optAddInset: 4,
  pltPens: "flat",
  // Разделитель: режим (симметрия / свободный), отступ при «Применить»,
  // нумерация деталей, видимость линий.
  splitMode: "sym",
  symCount: null,
  freeStart: "center",
  freeMove: 0,
  gapOn: false,
  splitNumbers: false,
  numGroups: false,
  numFig: false,
  showCuts: true,
};

// Начало свободного разделителя: центр — вертикальный или горизонтальный через
// центр, верх/низ — горизонтальный у края, левый/правый — вертикальный у края.
export const FREE_STARTS = [["center", "Центр, вертикаль"], ["centerH", "Центр, горизонталь"], ["top", "Верх"], ["bottom", "Низ"], ["right", "Правый"], ["left", "Левый"]];
const START_AXIS = { center: "x", centerH: "y", left: "x", right: "x", top: "y", bottom: "y" };
const START_SIDE = { centerH: "center" };
// Перемещение разделителя от его начала: от края (Верх, Низ, Левый, Правый) —
// внутрь фигуры («Верх 200» — на 200 мм ниже верхнего края); от центра —
// + вправо/вверх, − влево/вниз (у горизонтали: + вверх). Это и есть shiftInput.
export const lineMoveOf = (l) => Math.round((Number(evalNumber(l.shiftInput)) || 0) * 100) / 100;
export const shiftForMove = (_side, m) => String(Math.round((Number(m) || 0) * 100) / 100);
export const lineLenOf = (l) => Math.round(Math.abs((Number(evalNumber(l.end2)) || 0) - (Number(evalNumber(l.end1)) || 0)) * 100) / 100;

function distToSeg(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

// Поле сдвига и концов линии реза: число или выражение («600/2-20»).
function evalExpr(s) {
  const v = evalNumber(s);
  return Number.isFinite(v) ? v : 0;
}

function bboxOf(pts) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  if (!isFinite(minX)) return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  return { minX, maxX, minY, maxY };
}

const SIDE_LABELS = {
  left: tr("Слева"), right: tr("Справа"), center: tr("Центр"),
  top: tr("Сверху"), bottom: tr("Снизу"),
};

export default function DxfExportPanel({ data, onSplitTab, onExport, onVizChange, onExportReady, interactionRef, state, onChange, figureId, workPlane, figureTransform, interactionMode = "select", onInteractionModeChange, copyCount = 1, onCopyCountChange, copyStep = 100, onCopyStepChange, copyDirX = null, onCopyDirXChange, copyDirY = null, onCopyDirYChange, onHistoryState, onExportBook, bookSheets = 0, multiCount = 0, noTarget = false, onPieceJointMode = null, selection = null, onDetachPieces = null, onGroup = null, onUngroup = null, toolsSlot = null, onOpenTools = null, detachRef = null, onDetachAvail = null, holesLocked = false, figNo = 0 }) {
  // toolsSlot: { split, joint, holes } — узлы окон панели инструментов.
  const slots = toolsSlot || {};
  const es = { ...DEFAULT_EXPORT_STATE, ...(state || {}) };
  const set = useCallback((patch) => onChange?.(
    es.splitHold && !("splitHold" in patch) && SPLIT_OPT_KEYS.some((k) => k in patch) ? { ...patch, splitHold: false } : patch,
  ), [onChange, es.splitHold]);

  const diameter = es.diameter;
  const split = es.split;
  const cutLines = es.cutLines || [];
  const gap = es.gap;
  const jointEnabled = es.jointEnabled;
  const jointSize = es.jointSize;
  const useLayoutForExport = es.useLayoutForExport;
  const symMode = es.symMode;
  const splitMode = ["free", "round"].includes(es.splitMode) ? es.splitMode : "sym";
  // Отступ (разнос частей) — только если включён.
  const gapEff = es.gapOn ? Math.max(0, Number(gap) || 0) : 0;

  // transient UI state (not persisted per figure)
  const [selectedPieces, setSelectedPieces] = useState([]);
  // Выделенное отверстие (номер): подсветка, перетаскивание и поворот мышью.
  const [selHole, setSelHole] = useState(null);
  useEffect(() => { setSelHole(null); }, [figureId]);
  // Delete — удалить выделенное (разгруппированное) отверстие, а не фигуру.
  const delHoleRef = useRef(null);
  useEffect(() => {
    if (selHole == null) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") { setSelHole(null); return; }
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable) return;
      if (!delHoleRef.current?.(selHole)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setSelHole(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [selHole]);
  const [selectedLineId, setSelectedLineId] = useState(null);
  const [pieceTransforms, setPieceTransforms] = useState(() => es.pieceTransforms || []);
  const [orthoMode, setOrthoMode] = useState(false);
  const [selectedPieceIndex, setSelectedPieceIndex] = useState(null);
  // interactionMode + copy params are controlled from DatasheetConstructor so the
  // mobile tool rail can drive them on the workspace; setters alias the prop callbacks.
  const setInteractionMode = onInteractionModeChange || (() => {});
  const setCopyCount = onCopyCountChange || (() => {});
  const setCopyStep = onCopyStepChange || (() => {});
  const setCopyDirX = onCopyDirXChange || (() => {});
  const setCopyDirY = onCopyDirYChange || (() => {});
  const [pieceTransformsPast, setPieceTransformsPast] = useState([]);
  const [pieceTransformsFuture, setPieceTransformsFuture] = useState([]);
  const pieceTransformsRef = useRef(pieceTransforms);
  pieceTransformsRef.current = pieceTransforms;
  // Auto-copy batch: the source piece is fixed when a direction is activated so
  // selecting another piece doesn't regenerate (and wipe) the copies. Each batch
  // is one undo step (snapshot at activation); count/step tweaks replace the
  // current batch without adding undo steps.
  const autoSrcIdxRef = useRef(null);
  const batchIdRef = useRef(0);

  // Какая история менялась последней: Ctrl+Z в режимах DXF отменяет её первой.
  const lastKindRef = useRef("pieces");
  const snapshotPieceTransforms = useCallback(() => {
    lastKindRef.current = "pieces";
    setPieceTransformsPast((prev) => [...prev, pieceTransformsRef.current]);
    setPieceTransformsFuture([]);
  }, []);

  const undoPieceTransforms = useCallback(() => {
    if (!pieceTransformsPast.length) return;
    const previous = pieceTransformsPast[pieceTransformsPast.length - 1];
    setPieceTransformsFuture((prev) => [pieceTransformsRef.current, ...prev]);
    setPieceTransformsPast((prev) => prev.slice(0, -1));
    pieceTransformsRef.current = previous;
    setPieceTransforms(previous);
    set({ pieceTransforms: previous });
  }, [pieceTransformsPast, set]);

  const redoPieceTransforms = useCallback(() => {
    if (!pieceTransformsFuture.length) return;
    const next = pieceTransformsFuture[0];
    setPieceTransformsPast((prev) => [...prev, pieceTransformsRef.current]);
    setPieceTransformsFuture((prev) => prev.slice(1));
    pieceTransformsRef.current = next;
    setPieceTransforms(next);
    set({ pieceTransforms: next });
  }, [pieceTransformsFuture, set]);

  const snapshotCutLines = useCallback(() => {
    lastKindRef.current = "lines";
    set({ cutLinesPast: [...(es.cutLinesPast || []), es.cutLines || []], cutLinesFuture: [] });
  }, [es.cutLines, es.cutLinesPast, set]);
  const setCutLinesLive = useCallback((updater) => {
    const present = es.cutLines || [];
    const next = typeof updater === "function" ? updater(present) : updater;
    if (next === present) return;
    set({ cutLines: next });
  }, [es.cutLines, set]);
  const commitCutLines = useCallback((updater) => {
    const present = es.cutLines || [];
    const next = typeof updater === "function" ? updater(present) : updater;
    if (next === present) return;
    lastKindRef.current = "lines";
    set({ cutLines: next, cutLinesPast: [...(es.cutLinesPast || []), present], cutLinesFuture: [] });
  }, [es.cutLines, es.cutLinesPast, set]);
  const undoCutLines = useCallback(() => {
    const past = es.cutLinesPast || [];
    if (!past.length) return;
    const previous = past[past.length - 1];
    set({ cutLines: previous, cutLinesPast: past.slice(0, -1), cutLinesFuture: [(es.cutLines || []), ...(es.cutLinesFuture || [])] });
  }, [es.cutLines, es.cutLinesPast, es.cutLinesFuture, set]);
  const redoCutLines = useCallback(() => {
    const future = es.cutLinesFuture || [];
    if (!future.length) return;
    const next = future[0];
    set({ cutLines: next, cutLinesPast: [...(es.cutLinesPast || []), es.cutLines || []], cutLinesFuture: future.slice(1) });
  }, [es.cutLines, es.cutLinesPast, es.cutLinesFuture, set]);

  // reset cut lines when construction_type changes within the SAME figure (not on figure switch)
  const lastFigRef = useRef(figureId);
  const lastCtRef = useRef(data.construction_type);
  useEffect(() => {
    if (lastFigRef.current === figureId && lastCtRef.current !== data.construction_type) {
      set({ cutLines: [], cutLinesPast: [], cutLinesFuture: [] });
      setSelectedLineId(null);
    }
    lastFigRef.current = figureId;
    lastCtRef.current = data.construction_type;
     
  }, [figureId, data.construction_type]);

  // clear transient selection on figure switch — reset pieceTransforms from the
  // newly active figure's persisted exportState so stale transforms/copies from the
  // previous figure don't bleed into the new one (caused "stacking at origin" ghosting).
  useEffect(() => {
    setSelectedLineId(null);
    setSelectedPieceIndex(null);
    setInteractionMode("select");
    setPieceTransformsPast([]);
    setPieceTransformsFuture([]);
    autoSrcIdxRef.current = null;
    const raw = Array.isArray(es.pieceTransforms) ? es.pieceTransforms : [];
    pieceTransformsRef.current = raw;
    setPieceTransforms(raw);
    setCopyDirX(null);
    setCopyDirY(null);
    setSelectedPieces([]);
     
  }, [figureId]);

  // Убранные у деталей соединения (папа / мама / все) — пока линии реза те же.
  const jointSkipKey = JSON.stringify(jointSkipMap(es));
  const jointSkip = useMemo(() => JSON.parse(jointSkipKey), [jointSkipKey]);
  // Ключ параметров отверстий: пересчёт только при их изменении.
  const holeKey = JSON.stringify(holeParams(es));
  const params = useMemo(() => JSON.parse(holeKey), [holeKey]);

  const preview = useMemo(() => getPreviewData(data, params), [data, params]);
  const { holes, bbox } = preview;

  const geomW = Math.max(bbox.maxX - bbox.minX, 1);
  const geomH = Math.max(bbox.maxY - bbox.minY, 1);
  const midX = (bbox.minX + bbox.maxX) / 2;
  const midY = (bbox.minY + bbox.maxY) / 2;

  const splittable = useMemo(() => getSplittablePolygon(data), [data]);

  const lineValue = useCallback((l) => {
    const s = evalExpr(l.shiftInput);
    if (l.side === "left") return bbox.minX + s;
    if (l.side === "right") return bbox.maxX - s;
    if (l.side === "top") return bbox.maxY - s;
    if (l.side === "bottom") return bbox.minY + s;
    return (l.axis === "y" ? midY : midX) + s;
  }, [bbox, midX, midY]);

  const shiftFromValue = useCallback((l, value) => {
    if (l.side === "left") return value - bbox.minX;
    if (l.side === "right") return bbox.maxX - value;
    if (l.side === "top") return bbox.maxY - value;
    if (l.side === "bottom") return value - bbox.minY;
    return value - (l.axis === "y" ? midY : midX);
  }, [bbox, midX, midY]);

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

  // Отрезок линии деления: у симметричных линий это «вершина → центр», у остальных —
  // сама линия. По нему видно, совпадают ли две линии.
  const lineSeg = useCallback((l) => {
    if (l.symVertex && l.symCentroid) return { p1: l.symVertex, p2: l.symCentroid };
    return cutLineForSplit(l);
  }, [cutLineForSplit]);

  const sameSeg = (a, b) => {
    const near = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.5;
    return (near(a.p1, b.p1) && near(a.p2, b.p2)) || (near(a.p1, b.p2) && near(a.p2, b.p1));
  };

  // Повторное деление не клонирует разделители: линия, совпадающая с уже
  // проведённой, не добавляется — иначе разделители ложатся друг на друга.
  const addCutLines = useCallback((added) => {
    commitCutLines((prev) => {
      const next = prev.slice();
      for (const l of added) {
        const seg = lineSeg(l);
        if (next.some((e) => sameSeg(lineSeg(e), seg))) continue;
        next.push(l);
      }
      return next.length === prev.length ? prev : next;
    });
  }, [commitCutLines, lineSeg]);

  const segments = useMemo(() => cutLines.map((l) => lineSeg(l)), [cutLines, lineSeg]);

  const piecesBase = useMemo(() => {
    if (!split || !splittable || !cutLines.length) return [];
    return splitBySegments(splittable, segments);
  }, [split, splittable, cutLines, segments]);

  // Отступ — только на шаге «Разделить на детали»: до этого разделители лишь
  // размечают фигуру, детали не раздвигаются.
  const [creating, setCreating] = useState(false);
  // Вкладка окна «Разделить на части»: split / holes / joint.
  const [splitTab, setSplitTab] = useState("split");
  useEffect(() => { onSplitTab?.(splitTab); }, [splitTab]); // eslint-disable-line react-hooks/exhaustive-deps
  const isMobile = useIsMobile();
  const viewGap = creating ? gapEff : 0;

  const piecesPreview = useMemo(() => {
    if (!piecesBase.length) return [];
    const hArr = generateHoles(data, params);
    const optimizeOpts = cutHoleOpts(es);
    const built = buildSplitPieces(data, segments, hArr, viewGap, {
      enabled: jointEnabled, size: Number(jointSize) || 0, ratio: Number(es.jointRatio), count: Number(es.jointCount) || 1, skip: jointSkip,
    }, optimizeOpts);
    return built || [];
  }, [piecesBase, data, segments, viewGap, params, diameter, jointEnabled, jointSize, jointSkip, es.jointRatio, es.optimizeHoles, es.optEdgeMargin, es.optAddInset, es.optDiameter, es.optHoleShape, es.holeShape]);

  // Тот же набор деталей (поменялись только соединения, отверстия…) —
  // выделение остаётся; новые линии реза — выделяются все детали.
  const piecesCountRef = useRef(-1);
  useEffect(() => {
    const sameSet = piecesCountRef.current === piecesPreview.length;
    piecesCountRef.current = piecesPreview.length;
    if (!sameSet) setSelectedPieces(piecesPreview.map((_, i) => i));
    const prev = pieceTransformsRef.current;
    const originals = piecesPreview.map((_, i) => prev[i] || { offsetX: 0, offsetY: 0, angle: 0 });
    const copies = prev.slice(piecesPreview.length).filter((t) => t && t.copyOf != null && t.copyOf < piecesPreview.length);
    const next = [...originals, ...copies];
    pieceTransformsRef.current = next;
    setPieceTransforms(next);
    if (!sameSet) setSelectedPieceIndex(null);
  }, [piecesPreview]);

  // Resolve a valid source piece index: if the selected index is a copy, fall
  // back to the original it was copied from; otherwise clamp to originals range.
  const resolveSrcIdx = useCallback(() => {
    let srcIdx = selectedPieceIndex != null ? selectedPieceIndex : 0;
    if (srcIdx >= piecesPreview.length) {
      const t = pieceTransformsRef.current[srcIdx];
      srcIdx = t && t.copyOf != null ? t.copyOf : 0;
    }
    if (srcIdx >= piecesPreview.length) srcIdx = 0;
    return srcIdx;
  }, [selectedPieceIndex, piecesPreview.length]);

  // Direction toggles are mutually exclusive: only one of ±X/±Y can be active at
  // a time. Pressing the active button again turns it off; pressing another
  // button turns the previous one off and activates the new one.
  // The source piece is captured when a batch is STARTED (no live batch yet),
  // so selecting another piece later doesn't regenerate/wipe the copies.
  const setDir = useCallback((axis, sign) => {
    const cur = axis === "x" ? copyDirX : copyDirY;
    const newSign = cur === sign ? null : sign;
    const otherNull = (axis === "x" ? copyDirY : copyDirX) == null;
    if (newSign != null && autoSrcIdxRef.current == null) {
      // starting a fresh batch → fix source + one undo snapshot
      autoSrcIdxRef.current = resolveSrcIdx();
      batchIdRef.current = batchIdRef.current + 1;
      snapshotPieceTransforms();
    }
    if (newSign == null && otherNull) {
      // both directions off → lock the batch (copies stay permanent)
      autoSrcIdxRef.current = null;
    }
    if (axis === "x") { setCopyDirX(newSign); setCopyDirY(null); }
    else { setCopyDirY(newSign); setCopyDirX(null); }
  }, [copyDirX, copyDirY, resolveSrcIdx, snapshotPieceTransforms]);

  // Live batch regeneration: while a batch is live (autoSrcIdxRef set) and a
  // direction is active, copies are regenerated from the FIXED source using
  // copyCount + copyStep. Count/step tweaks replace the current batch without
  // adding undo steps (the snapshot was taken at activation). Copies are clamped
  // to the work plane frame.
  useEffect(() => {
    if (interactionMode !== "copy" || !piecesPreview.length) return;
    const srcIdx = autoSrcIdxRef.current;
    if (srcIdx == null || srcIdx >= piecesPreview.length) return;
    const dirActive = copyDirX != null || copyDirY != null;
    if (!dirActive) return;
    const bid = batchIdRef.current;
    const base = pieceTransformsRef.current.filter((t) => !(t && t.batch === bid));
    const srcT = base[srcIdx] || { offsetX: 0, offsetY: 0, angle: 0 };
    const n = Math.max(1, Number(copyCount) || 1);
    const stepVal = Math.max(1, Number(copyStep) || 100);
    const signX = copyDirX === "+" ? 1 : copyDirX === "-" ? -1 : 0;
    const signY = copyDirY === "+" ? 1 : copyDirY === "-" ? -1 : 0;

    // Source piece bbox in figure-local mm space (after its own transform).
    const srcPiece = piecesPreview[srcIdx];
    const srcTransformed = transformPiece(srcPiece, srcT);
    const sb = bboxOf(srcTransformed.points);

    // Work plane bounds in figure-local mm (angle≈0 mapping). Copies must keep
    // their bbox inside [localMin, localMax] so they don't cross the frame.
    const wp = workPlane || {};
    const wpW = Number(wp.width) || 0;
    const wpH = Number(wp.height) || 0;
    const ft = figureTransform || {};
    const fOffX = Number(ft.offsetX) || 0;
    const fOffY = Number(ft.offsetY) || 0;
    let maxI = Infinity;
    if (wpW > 0 && wpH > 0) {
      const localMaxX = wpW / 2 - fOffX;
      const localMinX = -wpW / 2 - fOffX;
      const localMaxY = wpH / 2 - fOffY;
      const localMinY = -wpH / 2 - fOffY;
      if (signX > 0) maxI = Math.min(maxI, Math.floor((localMaxX - sb.maxX) / stepVal));
      else if (signX < 0) maxI = Math.min(maxI, Math.floor((sb.minX - localMinX) / stepVal));
      if (signY > 0) maxI = Math.min(maxI, Math.floor((localMaxY - sb.maxY) / stepVal));
      else if (signY < 0) maxI = Math.min(maxI, Math.floor((sb.minY - localMinY) / stepVal));
    }
    const limit = Math.max(0, Math.min(n, isFinite(maxI) && maxI >= 0 ? maxI : 0));

    const newCopies = [];
    for (let i = 1; i <= limit; i++) {
      newCopies.push({
        ...srcT,
        batch: bid,
        copyOf: srcIdx,
        offsetX: (srcT.offsetX || 0) + signX * stepVal * i,
        offsetY: (srcT.offsetY || 0) + signY * stepVal * i,
      });
    }
    const next = [...base, ...newCopies];
    pieceTransformsRef.current = next;
    setPieceTransforms(next);
    set({ pieceTransforms: next });
  }, [interactionMode, copyDirX, copyDirY, copyCount, copyStep, piecesPreview, workPlane, figureTransform, set]);

  // Leaving copy mode: lock any live batch (copies stay permanent) and reset
  // direction toggles so re-entering copy mode starts a fresh batch.
  useEffect(() => {
    if (interactionMode === "copy") return;
    setCopyDirX(null);
    setCopyDirY(null);
    autoSrcIdxRef.current = null;
  }, [interactionMode]);

  const updatePieceTransform = useCallback((idx, patch) => {
    const next = pieceTransformsRef.current.map((t, i) => (i === idx ? { ...t, ...patch } : t));
    pieceTransformsRef.current = next;
    setPieceTransforms(next);
    set({ pieceTransforms: next });
  }, [set]);

  const addFreeCopy = useCallback(() => {
    const srcIdx = resolveSrcIdx();
    if (srcIdx >= piecesPreview.length) return;
    const srcT = pieceTransformsRef.current[srcIdx] || { offsetX: 0, offsetY: 0, angle: 0 };
    snapshotPieceTransforms();
    const newCopy = { ...srcT, copyOf: srcIdx, offsetX: (srcT.offsetX || 0) + 10, offsetY: (srcT.offsetY || 0) + 10 };
    const newIdx = pieceTransformsRef.current.length;
    const next = [...pieceTransformsRef.current, newCopy];
    pieceTransformsRef.current = next;
    setPieceTransforms(next);
    set({ pieceTransforms: next });
    setSelectedPieces((prev) => [...prev, newIdx]);
    setSelectedPieceIndex(newIdx);
  }, [resolveSrcIdx, piecesPreview.length, set, snapshotPieceTransforms]);

  const deleteCopy = useCallback((idx) => {
    if (idx < piecesPreview.length) return;
    snapshotPieceTransforms();
    const next = pieceTransformsRef.current.filter((_, i) => i !== idx);
    for (let i = piecesPreview.length; i < next.length; i++) {
      if (next[i].copyOf != null && next[i].copyOf >= idx) {
        next[i] = { ...next[i], copyOf: next[i].copyOf - 1 };
      }
    }
    pieceTransformsRef.current = next;
    setPieceTransforms(next);
    set({ pieceTransforms: next });
    setSelectedPieces((prev) => prev.filter((x) => x !== idx).map((x) => (x > idx ? x - 1 : x)));
    setSelectedPieceIndex(null);
  }, [piecesPreview.length, set, snapshotPieceTransforms]);

  // Hide/show an original piece (persists in exportState.hiddenPieces).
  const toggleHidePiece = useCallback((idx) => {
    const cur = es.hiddenPieces || [];
    const next = cur.includes(idx) ? cur.filter((x) => x !== idx) : [...cur, idx];
    set({ hiddenPieces: next });
    setSelectedPieces((prev) => prev.filter((x) => x !== idx));
    setSelectedPieceIndex(null);
  }, [es.hiddenPieces, set]);

  // Delete any piece: copies are removed, originals are hidden.
  const deletePiece = useCallback((idx) => {
    if (idx == null) return;
    if (idx >= piecesPreview.length) deleteCopy(idx);
    else toggleHidePiece(idx);
  }, [piecesPreview.length, deleteCopy, toggleHidePiece]);

  useEffect(() => {
    const handler = (e) => {
      if (e.key === "F8") {
        e.preventDefault();
        setOrthoMode((v) => !v);
        return;
      }
      if (e.key !== "Delete") return;
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable) return;
      if (selectedPieceIndex != null) {
        e.preventDefault();
        deletePiece(selectedPieceIndex);
        return;
      }
      if (!selectedLineId) return;
      e.preventDefault();
      commitCutLines((prev) => prev.filter((l) => l.id !== selectedLineId));
      setSelectedLineId(null);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [selectedLineId, commitCutLines, selectedPieceIndex, piecesPreview.length, deletePiece]);

  const transformedPieces = useMemo(() => {
    const base = piecesPreview.map((p, i) => (pieceTransforms[i] ? transformPiece(p, pieceTransforms[i]) : p));
    // copies: pieceTransforms entries beyond piecesPreview.length with copyOf field
    const copies = [];
    for (let i = piecesPreview.length; i < pieceTransforms.length; i++) {
      const t = pieceTransforms[i];
      if (t && t.copyOf != null && t.copyOf < piecesPreview.length) {
        copies.push(transformPiece(piecesPreview[t.copyOf], t));
      }
    }
    return [...base, ...copies];
  }, [piecesPreview, pieceTransforms]);

  const selectedPieceAngle =
    selectedPieceIndex != null && pieceTransforms[selectedPieceIndex]
      ? pieceTransforms[selectedPieceIndex].angle
      : null;


  const togglePiece = (i) => {
    setSelectedPieces((prev) =>
      prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]
    );
  };

  const addLine = (axis, side) => {
    const half = (axis === "y" ? geomW : geomH) / 2;
    const line = {
      id: ++lineSeq, axis, side, shiftInput: "0", angle: 0,
      end1: String(Math.round(-half * 100) / 100),
      end2: String(Math.round(half * 100) / 100),
    };
    addCutLines([line]);
    setSelectedLineId(line.id);
  };

  const removeLine = (id) => {
    commitCutLines((prev) => prev.filter((l) => l.id !== id));
    if (selectedLineId === id) setSelectedLineId(null);
  };

  // Симметричная линия (луч «центр → вершина») при правке становится обычной:
  // концы — от центра до края, положение и угол те же.
  const plainLine = (l) => {
    if (!l.symVertex || !l.symCentroid) return l;
    const { symVertex: V, symCentroid: C, ...rest } = l;
    const g = lineGeom(l);
    const ec = (C.x - g.mx) * g.dx + (C.y - g.my) * g.dy;
    const ev = (V.x - g.mx) * g.dx + (V.y - g.my) * g.dy;
    const ext = Math.max(geomW, geomH) * 0.03;
    const [e1, e2] = ev >= ec ? [ec, ev + ext] : [ev - ext, ec];
    return { ...rest, end1: String(Math.round(e1 * 100) / 100), end2: String(Math.round(e2 * 100) / 100) };
  };
  // Тот же разделитель (начало — Верх/Центр…), но через точку P в направлении u:
  // пересчитываются только перемещение и угол; концы задаёт вызывающий.
  const placeLine = (l, P, u) => {
    // Линия стала поперёк своей оси — считаем её от центра по другой оси.
    if ((l.axis === "y" && Math.abs(u.x) < 1e-3) || (l.axis !== "y" && Math.abs(u.y) < 1e-3)) {
      l = { ...l, axis: l.axis === "y" ? "x" : "y", side: "center" };
    }
    const d0 = l.axis === "y" ? { x: 1, y: 0 } : { x: 0, y: 1 };
    const angle = Math.atan2(d0.x * u.y - d0.y * u.x, d0.x * u.x + d0.y * u.y) * 180 / Math.PI;
    let value;
    if (l.axis === "y") {
      if (Math.abs(u.x) < 1e-6) return null;
      value = P.y - (P.x - midX) * u.y / u.x;
    } else {
      if (Math.abs(u.y) < 1e-6) return null;
      value = P.x - (P.y - midY) * u.x / u.y;
    }
    const { symVertex: _v, symCentroid: _c, ...rest } = l;
    return { ...rest, angle: Math.round(angle * 100) / 100, shiftInput: String(Math.round(shiftFromValue(l, value) * 100) / 100) };
  };
  const updateLine = (id, patch) => {
    commitCutLines((prev) => prev.map((l) => (l.id === id ? { ...plainLine(l), ...patch } : l)));
  };
  const updateLineLive = useCallback((id, patch) => {
    setCutLinesLive((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  }, [setCutLinesLive]);

  const selectedLine = cutLines.find((l) => l.id === selectedLineId) || null;
  const lineMove = lineMoveOf;
  const lineLen = (l) => { const g = lineSeg(l); return Math.round(Math.hypot(g.p2.x - g.p1.x, g.p2.y - g.p1.y) * 100) / 100; };
  const setLineMove = (id, m) => {
    const l0 = cutLines.find((x) => x.id === id);
    if (!l0) return;
    const l = plainLine(l0);
    updateLine(id, { shiftInput: shiftForMove(l.side, m) });
  };
  const setLineLen = (id, mm) => {
    const len = Math.max(1, Number(mm) || 0);
    const l0 = cutLines.find((x) => x.id === id);
    if (!l0) return;
    const l = plainLine(l0);
    // Длина меняется от середины разделителя — он остаётся на месте.
    const c = (evalExpr(l.end1) + evalExpr(l.end2)) / 2;
    updateLine(id, { end1: String(Math.round((c - len / 2) * 100) / 100), end2: String(Math.round((c + len / 2) * 100) / 100) });
  };
  // Свободный разделитель: начало + перемещение. Длина — через всю фигуру.
  const freeLine = (start, move, id = ++lineSeq) => {
    const axis = START_AXIS[start] || "x";
    const half = (axis === "y" ? geomW : geomH) / 2 + Math.max(geomW, geomH) * 0.03;
    return {
      id, axis, side: START_SIDE[start] || start, shiftInput: shiftForMove(start, move), angle: 0,
      end1: String(Math.round(-half * 100) / 100),
      end2: String(Math.round(half * 100) / 100),
    };
  };
  const symRecommendation = useMemo(() => {
    if (!splittable || !splittable.outer || splittable.outer.length < 3) return null;
    const n = splittable.outer.length;
    if (["circle", "ring", "ellipse", "ovoid"].includes(data.construction_type) || n >= 24) return { mode: "vertices", label: tr("на {0} частей", Number(es.symSegments) || 4) };
    const sym = symmetryRays(splittable.outer, "vertices");
    if (sym.kind === "axes") return { mode: "vertices", label: tr("по осям симметрии на {0} части", sym.rays.length) };
    if (sym.kind === "none") return null;
    if (sym.rays.length === 3) return { mode: "vertices", label: tr("по вершинам на 3 части") };
    return { mode: "vertices", label: tr("по вершинам на {0} частей", sym.rays.length) };
  }, [splittable, data.construction_type, es.symSegments]);

  const makeLineThrough = useCallback((px, py, angleDeg) => {
    const ang = angleDeg * Math.PI / 180;
    const cosA = Math.cos(ang), sinA = Math.sin(ang);
    let axis, side, shift, mx, my, lineAngle;
    if (Math.abs(cosA) >= Math.abs(sinA)) {
      axis = "y"; side = "center"; lineAngle = angleDeg;
      shift = py - midY - (px - midX) * Math.tan(ang);
      mx = midX; my = midY + shift;
    } else {
      axis = "x"; side = "center"; lineAngle = angleDeg - 90;
      shift = px - midX - (py - midY) / Math.tan(ang);
      mx = midX + shift; my = midY;
    }
    const corners = [
      { x: bbox.minX, y: bbox.minY }, { x: bbox.maxX, y: bbox.minY },
      { x: bbox.minX, y: bbox.maxY }, { x: bbox.maxX, y: bbox.maxY },
    ];
    let minE = Infinity, maxE = -Infinity;
    for (const c of corners) {
      const e = (c.x - mx) * cosA + (c.y - my) * sinA;
      if (e < minE) minE = e;
      if (e > maxE) maxE = e;
    }
    const pad = Math.max(geomW, geomH) * 0.05;
    return {
      axis, side,
      shiftInput: String(Math.round(shift * 100) / 100),
      angle: Math.round(lineAngle * 100) / 100,
      end1: String(Math.round((minE - pad) * 100) / 100),
      end2: String(Math.round((maxE + pad) * 100) / 100),
    };
  }, [midX, midY, bbox, geomW, geomH]);

  const makeLineFromTo = useCallback((ax, ay, bx, by) => {
    const angleDeg = Math.atan2(by - ay, bx - ax) * 180 / Math.PI;
    const base = makeLineThrough(ax, ay, angleDeg);
    const ang = base.angle * Math.PI / 180;
    const cos = Math.cos(ang), sin = Math.sin(ang);
    const shift = evalExpr(base.shiftInput);
    let mx, my, d0x, d0y;
    if (base.axis === "y") { mx = midX; my = midY + shift; d0x = 1; d0y = 0; }
    else { mx = midX + shift; my = midY; d0x = 0; d0y = 1; }
    const dx = d0x * cos - d0y * sin;
    const dy = d0x * sin + d0y * cos;
    const e1 = (ax - mx) * dx + (ay - my) * dy;
    const e2 = (bx - mx) * dx + (by - my) * dy;
    return {
      axis: base.axis,
      side: base.side,
      shiftInput: base.shiftInput,
      angle: base.angle,
      end1: String(Math.round(e1 * 100) / 100),
      end2: String(Math.round(e2 * 100) / 100),
    };
  }, [makeLineThrough, midX, midY]);

  // ── Новые разделители (предпросмотр) строятся из опций режима и в список
  // не попадают, пока не нажать «Применить»; список копится из любых режимов.
  //  • Симметрия: 4 — крест («По центру») или диагонали («С углов») из центра
  //    габарита; иное число — равные части вертикальными / горизонтальными
  //    линиями вдоль длинной стороны; круг, кольцо, эллипс — веер лучей.
  //  • Свободный: «Начало» + «Перемещение».
  //  • Скругления: рез на прямой у каждой дуги, «Прямой участок» от сопряжения.
  const outerPts = splittable?.outer || [];
  const arcInfo = useMemo(() => contourArcs(outerPts), [outerPts]);
  const roundish = ["circle", "ring", "ellipse", "ovoid"].includes(data.construction_type) || !!arcInfo.full;
  const hasCorners = !roundish;
  const symModeEff = symMode === "vertices" && hasCorners ? "vertices" : "midpoints";
  const clampCount = (v) => Math.max(2, Math.min(36, Math.round(Number(v) || 2)));
  const symCount = clampCount(Number(es.symCount) || 4);
  const gridMode = (n) => !roundish && n !== 4;
  const bb = useMemo(() => {
    if (!outerPts.length) return null;
    const xs = outerPts.map((p) => p.x), ys = outerPts.map((p) => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    return { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: maxX - minX, h: maxY - minY };
  }, [outerPts]);
  // Направление слева направо (снизу вверх): угол показывается 0°, а не 180°.
  const segLines = useCallback((segs) => segs.map((c) => {
    const [p, q] = c.b.x < c.a.x - 1e-6 || (Math.abs(c.b.x - c.a.x) <= 1e-6 && c.b.y < c.a.y) ? [c.b, c.a] : [c.a, c.b];
    return { id: ++lineSeq, ...makeLineFromTo(p.x, p.y, q.x, q.y) };
  }), [makeLineFromTo]);
  const roundStraight = Math.max(0, Number(es.roundStraight) || 0);
  const freeStart = es.freeStart || "center";
  const freeMove = Number(es.freeMove) || 0;
  const pendingLines = useMemo(() => {
    if (!splittable || outerPts.length < 3 || !bb) return [];
    if (splitMode === "free") return [freeLine(freeStart, freeMove)];
    if (splitMode === "round") return segLines(roundCuts(outerPts, splittable.holes || [], roundStraight));
    if (gridMode(symCount)) return segLines(gridCuts(outerPts, symCount));
    // Лучи из центра габарита (среднее точек смещается к густо разбитым дугам).
    const { cx, cy } = bb;
    const rr = Math.hypot(bb.w, bb.h) * 0.6;
    let angles;
    if (roundish) angles = Array.from({ length: symCount }, (_, i) => (2 * Math.PI * i) / symCount);
    else if (symModeEff === "vertices") angles = [[bb.maxX, bb.maxY], [bb.minX, bb.maxY], [bb.minX, bb.minY], [bb.maxX, bb.minY]].map(([x, y]) => Math.atan2(y - cy, x - cx));
    else angles = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];
    return angles.map((a) => {
      const far = { x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr };
      return { id: ++lineSeq, ...makeLineFromTo(cx, cy, far.x, far.y), symVertex: far, symCentroid: { x: cx, y: cy } };
    });
  }, [splittable, outerPts, bb, splitMode, freeStart, freeMove, roundStraight, symCount, symModeEff, roundish, segLines, makeLineFromTo]); // eslint-disable-line react-hooks/exhaustive-deps
  const hasRoundings = (arcInfo.arcs || []).length > 0;
  // Новые, которых ещё нет в списке (повторное «Применить» не дублирует).
  const optSig = `${splitMode}|${freeStart}|${freeMove}|${roundStraight}|${symCount}|${es.symMode || ""}`;
  // Детали после «Создать детали» и фигура с очищенным списком не предлагают
  // новых разделителей, пока не изменить режим / параметры или не нажать кнопку.
  const held = !!es.splitHold;
  // Взятый мышью новый разделитель уходит в список и не предлагается заново на
  // старом месте — пока не сменят режим/параметры (новый набор pendingLines).
  const takenRef = useRef({ for: null, sigs: new Set() });
  const lineSig = (l) => { const g = lineSeg(l); return [g.p1.x, g.p1.y, g.p2.x, g.p2.y].map((v) => Math.round(v * 10)).join(","); };
  const pendingNew = useMemo(() => held ? [] : pendingLines.filter((l) => {
    const sg = lineSeg(l);
    if (takenRef.current.for === pendingLines && takenRef.current.sigs.has(lineSig(l))) return false;
    return !cutLines.some((e) => sameSeg(lineSeg(e), sg));
  }), [pendingLines, cutLines, lineSeg, held]); // eslint-disable-line react-hooks/exhaustive-deps
  const panelOpen = !!slots.split;
  // «Разделить на детали» → шаг с отступом и нумерацией → «Создать детали».
  useEffect(() => { setCreating(false); }, [figureId, panelOpen]);
  // Совпадающий с новым разделителем из списка (для подсказки и выделения).
  const dupLine = useMemo(() => {
    if (held || pendingNew.length || !pendingLines.length) return null;
    const sg = lineSeg(pendingLines[0]);
    return cutLines.find((e) => sameSeg(lineSeg(e), sg)) || null;
  }, [held, pendingNew, pendingLines, cutLines, lineSeg]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (selectedLineId == null) return;
    document.querySelector(`[data-line-id="${selectedLineId}"]`)?.scrollIntoView({ block: "nearest" });
  }, [selectedLineId]);
  const addPending = () => {
    if (!pendingNew.length) {
      // Такой разделитель уже есть — показать его в списке, а не молчать.
      if (dupLine) setSelectedLineId(dupLine.id);
      notify(tr("Такой разделитель уже в списке (выделен). Измените «Перемещение» или «Начало», чтобы добавить новый."), "info");
      return;
    }
    lastKindRef.current = "lines";
    set({ split: true, cutLines: [...cutLines, ...pendingNew], cutLinesPast: [...(es.cutLinesPast || []), cutLines], cutLinesFuture: [] });
    setSelectedLineId(null);
  };

  useEffect(() => {
    const fullHoles = params ? generateHoles(data, { ...params, keepDeleted: true }) : [];
    const holesArr = fullHoles.filter((h) => !h.deleted);
    // Номер выделенного среди оставшихся (удалённые выпадают из списка).
    const selH = selHole != null && selHole < fullHoles.length && !fullHoles[selHole].deleted
      ? fullHoles.slice(0, selHole).filter((h) => !h.deleted).length : null;
    // Во время работы — только фигура и тонкие линии разделителей: детали не
    // закрашиваются и не разносятся (они появятся после «Применить»).
    const appliedShown = !!(split && splittable && cutLines.length && es.showCuts !== false);
    const linesArr = [
      ...(appliedShown ? cutLines.map(lineSeg) : []),
      // Новые (ещё не в списке) — такие же разделители, пока окно открыто.
      ...(panelOpen && splittable ? pendingNew.map((l) => ({ ...lineSeg(l), pending: true })) : []),
    ];
    const piecesArr = [];
    const selLine = cutLines.find((l) => l.id === selectedLineId);
    onVizChange?.({
      holes: holesArr, cutLines: linesArr, pieces: piecesArr, selectedPieces,
      // Индекс — в массиве cutLines выше (применённые показаны не всегда).
      selectedLineIndex: appliedShown ? cutLines.findIndex((l) => l.id === selectedLineId) : -1,
      selectedLineAngle: selLine ? selLine.angle : null,
      selectedLineLength: selLine ? (() => { const g = lineSeg(selLine); return Math.round(Math.hypot(g.p2.x - g.p1.x, g.p2.y - g.p1.y) * 100) / 100; })() : null,
      // Положение линии от центра фигуры: X — у вертикальной, Y — у горизонтальной.
      selectedLinePos: selLine ? { axis: selLine.axis === "y" ? "Y" : "X", value: lineMoveOf(selLine) } : null,
      selectedPieceIndex: interactionMode !== "select" ? selectedPieceIndex : null,
      interactionMode,
      pieceTransforms,
      hiddenPieces: es.hiddenPieces || [],
      selectedPieceAngle: interactionMode !== "select" ? selectedPieceAngle : null,
      orthoMode,
      selectedHole: selH,
      holeGuides: es.holeGuide !== false ? holeGuides(data, params) : [],
    });
  }, [panelOpen, pendingNew, es.holeGuide, es.showCuts, selHole, params, split, splittable, cutLines, data, onVizChange, cutLineForSplit, lineSeg, piecesPreview, selectedPieces, selectedLineId, transformedPieces, selectedPieceIndex, interactionMode, pieceTransforms, selectedPieceAngle, figureId, es.hiddenPieces, orthoMode]);

  // Метка детали: какие части включены и как она будет выглядеть (пример).
  const anyLabel = (!!es.numFig && figNo > 0) || !!es.splitNumbers || !!es.numGroups;
  const labelPreview = anyLabel ? labelText({ fig: figNo, serial: 3, group: 1 }, { fig: !!es.numFig && figNo > 0, serial: !!es.splitNumbers, group: !!es.numGroups }) : "";
  // «Применить»: части — отдельные фигуры (с отступом, шип-пазом, отверстиями).
  // Нумерация — против часовой стрелки, первая — деталь у начала фигуры.
  const applySplit = () => {
    const list = detachList();
    if (list.length < 2 || !onDetachPieces) return;
    let numbers = null;
    // Метка детали: фигура-порядковый-группа (25-3-1) — каждая часть своей галочкой.
    const parts = { fig: !!es.numFig && figNo > 0, serial: !!es.splitNumbers, group: !!es.numGroups };
    if (parts.fig || parts.serial || parts.group) {
      const cents = list.map((p) => {
        const pts = p.points || [];
        return { x: pts.reduce((a, q) => a + q.x, 0) / (pts.length || 1), y: pts.reduce((a, q) => a + q.y, 0) / (pts.length || 1) };
      });
      const c = { x: cents.reduce((a, q) => a + q.x, 0) / cents.length, y: cents.reduce((a, q) => a + q.y, 0) / cents.length };
      const start = outerPts[0] || c;
      let first = 0, best = Infinity;
      list.forEach((p, i) => {
        const d = (p.points || []).reduce((m, q) => Math.min(m, Math.hypot(q.x - start.x, q.y - start.y)), Infinity);
        if (d < best - 1e-6) { best = d; first = i; }
      });
      const ang = (q) => Math.atan2(q.y - c.y, q.x - c.x);
      const a0 = ang(cents[first]);
      const order = list.map((_, i) => i).sort((i, j) => {
        const ai = i === first ? -1 : (ang(cents[i]) - a0 + 4 * Math.PI) % (2 * Math.PI);
        const aj = j === first ? -1 : (ang(cents[j]) - a0 + 4 * Math.PI) % (2 * Math.PI);
        return ai - aj;
      });
      numbers = list.map(() => 0);
      order.forEach((idx, k) => { numbers[idx] = k + 1; });
    }
    // Номер — у стыка детали: те же детали без отступа (стыки лежат на линиях
    // реза) и сдвиг каждой детали отступом.
    let zero = null;
    if (numbers) {
      const hidden = es.hiddenPieces || [];
      const idx = transformedPieces.map((_, i) => i).filter((i) => !(i < piecesPreview.length && hidden.includes(i)));
      const z0 = buildSplitPieces(data, segments, generateHoles(data, params), 0, {
        enabled: jointEnabled, size: Number(jointSize) || 0, ratio: Number(es.jointRatio), count: Number(es.jointCount) || 1, skip: jointSkip,
      }, cutHoleOpts(es)) || [];
      const cen = (pts) => ({ x: pts.reduce((a, q) => a + q.x, 0) / (pts.length || 1), y: pts.reduce((a, q) => a + q.y, 0) / (pts.length || 1) });
      zero = idx.map((i, k) => {
        const z = i < piecesPreview.length ? z0[i] : null;
        if (!z?.points?.length || !list[k]?.points?.length) return null;
        const a = cen(list[k].points), b = cen(z.points);
        return { points: z.points, innerHoles: z.innerHoles || [], holes: z.holes || [], flat: z.jointVariants?.all || null, dx: a.x - b.x, dy: a.y - b.y };
      });
    }
    onDetachPieces(list, numbers, {
      edge: Math.max(0, Number(evalExpr(es.numEdge ?? 10)) || 0), scale: Math.max(0.1, (Number(evalExpr(es.numScale ?? 100)) || 100) / 100),
      zero, cuts: segments, jointTol: (jointEnabled ? Number(jointSize) || 0 : 0) + 0.6,
      // Одинаковые детали — общая группа: «25-3-1» (3 — номер детали, 1 — группа).
      parts,
      groups: numbers && parts.group ? pieceGroups(list) : null,
    });
  };

  const exportHoles = useMemo(() => generateHoles(data, params), [data, params]);
  // Экспорт — все детали (кроме скрытых); выбор «Экспорт: Дет. N» убран:
  // часть листа выгружается галочкой «Только выделенное» или после
  // «Детали — отдельными фигурами».
  const allPieceIdx = useMemo(() => transformedPieces.map((_, i) => i), [transformedPieces]);
  // Разделённая фигура — как группа: «Разгруппировать» делает детали отдельными фигурами.
  const detachList = () => transformedPieces.filter((_, i) => !(i < piecesPreview.length && (es.hiddenPieces || []).includes(i)));
  if (detachRef) detachRef.current = transformedPieces.length > 1 && onDetachPieces ? () => onDetachPieces(detachList()) : null;
  const detachAvail = transformedPieces.length > 1 && !!onDetachPieces;
  useEffect(() => { onDetachAvail?.(detachAvail); }, [detachAvail]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { onDetachAvail?.(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const exportSplitOpts = useMemo(() => {
    const splitGap = viewGap;
    return (split && splittable && cutLines.length)
      ? { cutLines: segments, gap: splitGap, selectedIndices: allPieceIdx, pieceTransforms, hiddenPieces: es.hiddenPieces || [], useLayout: useLayoutForExport, copies: pieceTransforms.slice(piecesPreview.length).filter((t) => t && t.copyOf != null), jointOpts: { enabled: jointEnabled, size: Number(jointSize) || 0, ratio: Number(es.jointRatio), count: Number(es.jointCount) || 1, skip: jointSkip }, optimizeOpts: cutHoleOpts(es) }
      : null;
  }, [split, splittable, cutLines, viewGap, allPieceIdx, segments, pieceTransforms, useLayoutForExport, jointEnabled, jointSize, jointSkip, es.jointRatio, es.optimizeHoles, es.optEdgeMargin, es.optAddInset, es.optDiameter, es.optHoleShape, es.holeShape, diameter]);
  const handleExport = (format = "dxf", onlySelected = false) => onExport(exportHoles, exportSplitOpts, format, onlySelected);

  useEffect(() => {
    onExportReady?.(exportHoles, exportSplitOpts);
  }, [exportHoles, exportSplitOpts, onExportReady]);

  // Общие Ctrl+Z / кнопки в шапке: детали (перенос, копии) и линии деления.
  const canUndoPieces = pieceTransformsPast.length > 0, canRedoPieces = pieceTransformsFuture.length > 0;
  const canUndoLines = (es.cutLinesPast || []).length > 0, canRedoLines = (es.cutLinesFuture || []).length > 0;
  useEffect(() => {
    onHistoryState?.({ canUndo: canUndoPieces || canUndoLines, canRedo: canRedoPieces || canRedoLines });
  }, [onHistoryState, canUndoPieces, canUndoLines, canRedoPieces, canRedoLines]);
  useEffect(() => () => onHistoryState?.({ canUndo: false, canRedo: false }), [onHistoryState]);
  if (interactionRef) {
    interactionRef.current.undo = () => {
      if (lastKindRef.current === "lines" && canUndoLines) undoCutLines();
      else if (canUndoPieces) undoPieceTransforms();
      else if (canUndoLines) undoCutLines();
      else return false;
      return true;
    };
    interactionRef.current.redo = () => {
      if (lastKindRef.current === "lines" && canRedoLines) redoCutLines();
      else if (canRedoPieces) redoPieceTransforms();
      else if (canRedoLines) redoCutLines();
      else return false;
      return true;
    };
    interactionRef.current.setDir = (axis, sign) => setDir?.(axis, sign);
    interactionRef.current.addLine = (axis, side) => addLine?.(axis, side);
    interactionRef.current.applySymmetric = () => addPending();
    interactionRef.current.clearCutLines = () => { commitCutLines?.([]); setSelectedLineId?.(null); };
    interactionRef.current.addFreeCopy = () => addFreeCopy?.();
    interactionRef.current.updateAngle = (newAngle) => {
      if (selectedLineId) updateLine(selectedLineId, { angle: Math.round(newAngle * 100) / 100 });
    };
    interactionRef.current.updateLinePos = (mm) => {
      if (selectedLineId) setLineMove(selectedLineId, Number(mm) || 0);
    };
    interactionRef.current.updateLineLength = (mm) => {
      if (selectedLineId) setLineLen(selectedLineId, mm);
    };
    interactionRef.current.updatePieceAngle = (newAngle) => {
      if (selectedPieceIndex != null) updatePieceTransform(selectedPieceIndex, { angle: Math.round(newAngle * 100) / 100 });
    };
    interactionRef.current.snapshotPieceTransforms = snapshotPieceTransforms;
    // Перетаскивание отдельного отверстия: сдвиг от его автоматического места
    // хранится в holeEdits (пока параметры отверстий те же).
    // pickMm — допуск попадания (≈ 8 пикселей экрана в мм).
    interactionRef.current.onHoleDown = (mmX, mmY, pickMm = 0) => {
      if (!params || interactionMode !== "select") return null;
      const shown = generateHoles(data, { ...params, keepDeleted: true });
      const base = baseHoles(data, params);
      if (!shown.length || shown.length !== base.length) return null;
      const key = holeEditsKey(params);
      // Поворот выделенного квадрата/шестигранника — за синюю точку рядом с ним.
      const sh = selHole != null ? shown[selHole] : null;
      if (sh && sh.shape && !holesLocked) {
        const hp = holeHandlePos(sh);
        if (Math.hypot(hp.x - mmX, hp.y - mmY) <= Math.max(pickMm * 1.5, sh.r * 0.4)) {
          interactionRef.current.holeDrag = { index: selHole, base, key, rotate: true };
          return "drag-hole";
        }
      }
      let best = -1, bd = Infinity;
      shown.forEach((h, i) => { if (h.deleted) return; const d = Math.hypot(h.cx - mmX, h.cy - mmY); if (d < bd) { bd = d; best = i; } });
      const tolMm = Math.max((shown[best]?.r || 0) * ((shown[best]?.shape ? 1.3 : 1) * 1.2), pickMm || Math.max(geomW, geomH) * 0.006);
      if (best < 0 || bd > tolMm) { if (selHole != null) setSelHole(null); return null; }
      // Отверстия сгруппированы с фигурой (по умолчанию) или фигура в группе:
      // отверстия не двигаются (правка — в «Рисование» или после «Разгруппировать»);
      // щелчок идёт фигуре/группе.
      if (holesLocked) {
        if (selHole != null) setSelHole(null);
        const now = Date.now();
        if (now - (interactionRef.current.lockedNoteAt || 0) > 4000) {
          interactionRef.current.lockedNoteAt = now;
          notify(tr("Отверстия сгруппированы с фигурой — по одному не двигаются. Разгруппируйте (Ctrl+Shift+G) или правьте в «Рисование»."), "info");
        }
        return null;
      }
      const h = shown[best];
      setSelHole(best);
      interactionRef.current.holeDrag = { index: best, base, grab: { x: mmX - h.cx, y: mmY - h.cy }, key };
      return "drag-hole";
    };
    // Правый щелчок на отверстии: номер и тип (только разгруппированные).
    interactionRef.current.holeAt = (mmX, mmY, pickMm = 0) => {
      if (!params || holesLocked) return null;
      const shown = generateHoles(data, { ...params, keepDeleted: true });
      let best = -1, bd = Infinity;
      shown.forEach((h, i) => { if (h.deleted) return; const d = Math.hypot(h.cx - mmX, h.cy - mmY); if (d < bd) { bd = d; best = i; } });
      if (best < 0) return null;
      const h = shown[best];
      if (bd > Math.max((Number(h.reach) || Number(h.r) || 0) * 1.1, pickMm)) return null;
      setSelHole(best);
      return { index: best, shape: holeShapeOf(h.shape) };
    };
    // Правка одного отверстия: { shape } — тип, { del } — удалить, { reset } — вернуть.
    interactionRef.current.holeEdit = (index, patch) => {
      if (!params || holesLocked) return;
      const base = baseHoles(data, params);
      if (index == null || index >= base.length) return;
      const key = holeEditsKey(params);
      const cur = es.holeEdits;
      const same = cur && cur.key === key && cur.count === base.length;
      const pick = (k) => ({ ...(same ? cur[k] || {} : {}) });
      const moves = pick("moves"), rots = pick("rots"), dels = pick("dels"), shapes = pick("shapes");
      if (patch.reset) { delete moves[index]; delete rots[index]; delete dels[index]; delete shapes[index]; }
      if (patch.del) dels[index] = 1;
      if (patch.shape) {
        if (patch.shape === holeShapeOf(base[index].shape)) delete shapes[index]; else shapes[index] = patch.shape;
        delete rots[index];
      }
      set({ holeEdits: { key, count: base.length, moves, rots, dels, shapes } });
      if (patch.del) setSelHole(null);
    };
    delHoleRef.current = (index) => {
      if (!params || holesLocked) return false;
      const base = baseHoles(data, params);
      if (index == null || index >= base.length) return false;
      const key = holeEditsKey(params);
      const cur = es.holeEdits;
      const same = cur && cur.key === key && cur.count === base.length;
      set({ holeEdits: { key, count: base.length, moves: same ? { ...(cur.moves || {}) } : {}, rots: same ? { ...(cur.rots || {}) } : {}, dels: { ...(same ? cur.dels || {} : {}), [index]: 1 }, shapes: same ? { ...(cur.shapes || {}) } : {} } });
      return true;
    };
    interactionRef.current.onHoleDrag = (mmX, mmY, shiftKey = false) => {
      const hd = interactionRef.current.holeDrag;
      if (!hd) return;
      const b = hd.base[hd.index];
      const cur = es.holeEdits;
      const same = cur && cur.key === hd.key && cur.count === hd.base.length;
      const moves = same ? { ...(cur.moves || {}) } : {};
      const rots = same ? { ...(cur.rots || {}) } : {};
      const dels = same ? { ...(cur.dels || {}) } : {};
      const shapes = same ? { ...(cur.shapes || {}) } : {};
      const r2 = (v) => Math.round(v * 100) / 100;
      if (hd.rotate) {
        const m = moves[hd.index] || { dx: 0, dy: 0 };
        const c = { x: b.cx + m.dx, y: b.cy + m.dy };
        let deg = (Math.atan2(mmY - c.y, mmX - c.x) * 180) / Math.PI;
        deg = shiftKey ? Math.round(deg / 15) * 15 : Math.round(deg);
        // Точка-ручка стоит по направлению стороны: угол ручки = угол отверстия.
        const rel = deg - (b.angle || 0);
        rots[hd.index] = Math.round((((rel % 360) + 540) % 360 - 180) * 100) / 100;
        if (!rots[hd.index]) delete rots[hd.index];
      } else {
        let tx = mmX - hd.grab.x, ty = mmY - hd.grab.y;
        // «Двигать по контуру»: только вдоль линии своего ряда.
        if (es.holeAlong !== false) {
          const q = projectOnHoleRow(data, params, b, { x: tx, y: ty });
          if (q) { tx = q.x; ty = q.y; }
        }
        moves[hd.index] = { dx: r2(tx - b.cx), dy: r2(ty - b.cy) };
      }
      set({ holeEdits: { key: hd.key, count: hd.base.length, moves, rots, dels, shapes } });
    };
    interactionRef.current.onModelDown = (mmX, mmY, ctrlKey) => {
      interactionRef.current.draggingLineId = null;
      interactionRef.current.draggingLine = null;
      interactionRef.current.draggingEndpoint = null;
      interactionRef.current.draggingMode = null;
      interactionRef.current.rotateCenter = null;
      interactionRef.current.draggingPieceIndex = null;
      interactionRef.current.draggingPieceMode = null;
      interactionRef.current.pieceDragStart = null;
      interactionRef.current.pieceRotateCenter = null;
      interactionRef.current.draggingPieceIndices = null;
      interactionRef.current.pieceDragStarts = null;
      const tol = Math.max(geomW, geomH) * 0.03;
      const mode = interactionMode;
      if ((mode === "move" || mode === "copy") && split && splittable && transformedPieces.length > 0) {
        // Ctrl+click: toggle piece in multi-selection
        if (ctrlKey) {
          for (let i = 0; i < transformedPieces.length; i++) {
            if (pointInPolygon({ x: mmX, y: mmY }, transformedPieces[i].points) && !(transformedPieces[i].innerHoles || []).some((ring) => pointInPolygon({ x: mmX, y: mmY }, ring))) {
              setSelectedPieces((prev) => prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]);
              return "toggle-piece";
            }
          }
          return null;
        }
        // Check rotate handle for selected piece
        if (selectedPieceIndex != null && pieceTransforms[selectedPieceIndex]) {
          const piece = transformedPieces[selectedPieceIndex];
          const centroid = pieceCentroid(piece);
          const t = pieceTransforms[selectedPieceIndex];
          const ang = ((t.angle || 0) * Math.PI) / 180;
          const handleOffset = Math.max(geomW, geomH) * 0.08;
          const handleX = centroid.x + Math.cos(ang) * handleOffset;
          const handleY = centroid.y + Math.sin(ang) * handleOffset;
          if (Math.hypot(mmX - handleX, mmY - handleY) < tol) {
            if (mode === "copy") {
              // Create a copy and rotate it
              snapshotPieceTransforms();
              const srcT = pieceTransformsRef.current[selectedPieceIndex] || { offsetX: 0, offsetY: 0, angle: 0 };
              const newCopy = { ...srcT, copyOf: selectedPieceIndex, offsetX: srcT.offsetX || 0, offsetY: srcT.offsetY || 0 };
              const newIdx = pieceTransformsRef.current.length;
              const next = [...pieceTransformsRef.current, newCopy];
              pieceTransformsRef.current = next;
              setPieceTransforms(next);
              set({ pieceTransforms: next });
              interactionRef.current.draggingPieceIndex = newIdx;
              interactionRef.current.draggingPieceMode = "rotate";
              interactionRef.current.pieceRotateCenter = centroid;
              return "drag-piece";
            }
            interactionRef.current.draggingPieceIndex = selectedPieceIndex;
            interactionRef.current.draggingPieceMode = "rotate";
            interactionRef.current.pieceRotateCenter = centroid;
            return "drag-piece";
          }
        }
        // Click on piece body
        for (let i = 0; i < transformedPieces.length; i++) {
          if (pointInPolygon({ x: mmX, y: mmY }, transformedPieces[i].points) && !(transformedPieces[i].innerHoles || []).some((ring) => pointInPolygon({ x: mmX, y: mmY }, ring))) {
            setSelectedPieceIndex(i);
            const sel = selectedPieces.includes(i) ? selectedPieces : [i];
            if (mode === "copy") {
              // Create a single copy of the clicked piece — drag places it freely
              snapshotPieceTransforms();
              const curT = pieceTransformsRef.current;
              const newCopy = {
                ...curT[i],
                copyOf: i,
                offsetX: curT[i]?.offsetX || 0,
                offsetY: curT[i]?.offsetY || 0,
              };
              const newIdx = pieceTransformsRef.current.length;
              const next = [...pieceTransformsRef.current, newCopy];
              pieceTransformsRef.current = next;
              setPieceTransforms(next);
              set({ pieceTransforms: next });
              interactionRef.current.draggingPieceIndex = newIdx;
              interactionRef.current.draggingPieceMode = "move";
              interactionRef.current.draggingPieceIndices = [newIdx];
              interactionRef.current.pieceDragStarts = [{
                idx: newIdx,
                mmX, mmY,
                offsetX: curT[i]?.offsetX || 0,
                offsetY: curT[i]?.offsetY || 0,
              }];
            } else {
              // Move mode: drag all selected pieces together
              snapshotPieceTransforms();
              interactionRef.current.draggingPieceIndex = i;
              interactionRef.current.draggingPieceMode = "move";
              const curT2 = pieceTransformsRef.current;
              interactionRef.current.draggingPieceIndices = sel;
              interactionRef.current.pieceDragStarts = sel.map((idx) => ({
                idx,
                mmX, mmY,
                offsetX: curT2[idx]?.offsetX || 0,
                offsetY: curT2[idx]?.offsetY || 0,
              }));
              interactionRef.current.pieceDragStart = { mmX, mmY, offsetX: curT2[i]?.offsetX || 0, offsetY: curT2[i]?.offsetY || 0 };
            }
            return "drag-piece";
          }
        }
        setSelectedPieceIndex(null);
        return null;
      }
      // Line interactions (all modes). Новые (ещё не добавленные) разделители тоже
      // активны: первый щелчок/перетаскивание добавляет такой в список.
      for (const l0 of [...cutLines, ...pendingNew]) {
        const isPending = !cutLines.includes(l0);
        const g = lineSeg(l0);
        const d1 = Math.hypot(mmX - g.p1.x, mmY - g.p1.y);
        const d2 = Math.hypot(mmX - g.p2.x, mmY - g.p2.y);
        const onEnd = d1 < tol || d2 < tol;
        const onBody = !onEnd && distToSeg({ x: mmX, y: mmY }, g.p1, g.p2) < tol;
        if (!onEnd && !onBody) continue;
        let l = l0;
        if (isPending) {
          l = { ...plainLine(l0), id: ++lineSeq };
          const same = takenRef.current.for === pendingLines ? takenRef.current.sigs : new Set();
          takenRef.current = { for: pendingLines, sigs: new Set([...same, lineSig(l0)]) };
          lastKindRef.current = "lines";
          set({ split: true, cutLines: [...cutLines, l], cutLinesPast: [...(es.cutLinesPast || []), cutLines], cutLinesFuture: [] });
        }
        // Конец разделителя — тянется за мышью: длина и наклон меняются,
        // второй конец стоит на месте.
        if (onEnd) {
          const pl = plainLine(l);
          const pg = lineGeom(pl);
          setSelectedLineId(l.id);
          interactionRef.current.draggingLineId = l.id;
          interactionRef.current.draggingLine = pl;
          interactionRef.current.draggingMode = "end";
          interactionRef.current.endName = d1 < d2 ? "end1" : "end2";
          interactionRef.current.fixedPt = d1 < d2 ? pg.p2 : pg.p1;
          if (!isPending) snapshotCutLines();
          return "drag-line";
        }
        // Сам разделитель — тянется в любую сторону (по горизонтали и вертикали);
        // с Ctrl тянется копия, исходный остаётся на месте.
        let target = l;
        if (ctrlKey && !isPending) {
          target = { ...plainLine(l), id: ++lineSeq };
          commitCutLines((prev) => [...prev, target]);
        } else if (!isPending) {
          snapshotCutLines();
        }
        setSelectedLineId(target.id);
        interactionRef.current.draggingLineId = target.id;
        interactionRef.current.draggingLine = plainLine(target);
        interactionRef.current.draggingMode = "move";
        interactionRef.current.dragFrom = { x: mmX, y: mmY };
        return "drag-line";
      }
      if (selectedLine) {
        const g = lineGeom(selectedLine);
        const lineMid = { x: (g.p1.x + g.p2.x) / 2, y: (g.p1.y + g.p2.y) / 2 };
        const lineDx = g.p2.x - g.p1.x, lineDy = g.p2.y - g.p1.y;
        const lineLen = Math.hypot(lineDx, lineDy) || 1;
        const perpX = -lineDy / lineLen, perpY = lineDx / lineLen;
        const handleOffset = Math.max(geomW, geomH) * 0.08;
        const handleX = lineMid.x + perpX * handleOffset;
        const handleY = lineMid.y + perpY * handleOffset;
        if (Math.hypot(mmX - handleX, mmY - handleY) < tol) {
          interactionRef.current.draggingLineId = selectedLine.id;
          interactionRef.current.draggingMode = "rotate";
          interactionRef.current.rotateCenter = lineMid;
          snapshotCutLines();
          return "drag-line";
        }
      }
      // Щелчок мимо разделителей — выделение снимается.
      if (selectedLineId != null) setSelectedLineId(null);
      return null;
    };
    interactionRef.current.onModelDrag = (mmX, mmY) => {
      const pieceIdx = interactionRef.current.draggingPieceIndex;
      if (pieceIdx != null) {
        const mode = interactionRef.current.draggingPieceMode;
        if (mode === "move") {
          // Group move: move all selected pieces together
          const starts = interactionRef.current.pieceDragStarts;
          const applyOrtho = (dx, dy) => {
            if (!orthoMode) return { dx, dy };
            return Math.abs(dx) > Math.abs(dy) ? { dx, dy: 0 } : { dx: 0, dy };
          };
          if (starts && starts.length) {
            const o = applyOrtho(mmX - starts[0].mmX, mmY - starts[0].mmY);
            for (const s of starts) {
              updatePieceTransform(s.idx, { offsetX: Math.round((s.offsetX + o.dx) * 100) / 100, offsetY: Math.round((s.offsetY + o.dy) * 100) / 100 });
            }
            return;
          }
          const start = interactionRef.current.pieceDragStart;
          if (!start) return;
          const o = applyOrtho(mmX - start.mmX, mmY - start.mmY);
          updatePieceTransform(pieceIdx, { offsetX: Math.round((start.offsetX + o.dx) * 100) / 100, offsetY: Math.round((start.offsetY + o.dy) * 100) / 100 });
        } else if (mode === "rotate") {
          const center = interactionRef.current.pieceRotateCenter;
          const newAngle = (Math.atan2(mmY - center.y, mmX - center.x) * 180) / Math.PI;
          updatePieceTransform(pieceIdx, { angle: Math.round(newAngle * 100) / 100 });
        }
        return;
      }
      const lineId = interactionRef.current.draggingLineId;
      if (!lineId) return;
      const l = cutLines.find((c) => c.id === lineId) || interactionRef.current.draggingLine;
      if (!l) return;
      if (interactionRef.current.draggingMode === "end") {
        const base = interactionRef.current.draggingLine;
        const F = interactionRef.current.fixedPt;
        const len = Math.hypot(mmX - F.x, mmY - F.y);
        if (len < 1) return;
        const u = { x: (mmX - F.x) / len, y: (mmY - F.y) / len };
        const endName = interactionRef.current.endName;
        // Направление линии — от end1 к end2.
        const dir = endName === "end2" ? u : { x: -u.x, y: -u.y };
        const nl = placeLine(base, F, dir);
        if (!nl) return;
        const g0 = lineGeom({ ...nl, end1: "0", end2: "0" });
        const e = (P2) => Math.round(((P2.x - g0.mx) * g0.dx + (P2.y - g0.my) * g0.dy) * 100) / 100;
        const eF = e(F), eM = e({ x: mmX, y: mmY });
        const ends = endName === "end2" ? { end1: String(eF), end2: String(eM) } : { end1: String(eM), end2: String(eF) };
        setCutLinesLive((prev) => prev.map((x) => (x.id === lineId ? { ...nl, ...ends } : x)));
        return;
      }
      if (interactionRef.current.draggingMode === "move") {
        const base = interactionRef.current.draggingLine;
        const from = interactionRef.current.dragFrom;
        const tx = mmX - from.x, ty = mmY - from.y;
        const g0 = lineGeom(base);
        const P1 = { x: g0.p1.x + tx, y: g0.p1.y + ty }, P2 = { x: g0.p2.x + tx, y: g0.p2.y + ty };
        const nl = placeLine(base, P1, { x: g0.dx, y: g0.dy });
        if (!nl) return;
        const g1 = lineGeom({ ...nl, end1: "0", end2: "0" });
        const e = (Q) => String(Math.round(((Q.x - g1.mx) * g1.dx + (Q.y - g1.my) * g1.dy) * 100) / 100);
        setCutLinesLive((prev) => prev.map((x) => (x.id === lineId ? { ...nl, end1: e(P1), end2: e(P2) } : x)));
        return;
      }
      if (interactionRef.current.draggingMode === "rotate-end") {
        const c = interactionRef.current.rotateCenter;
        let deg = Math.atan2(mmY - c.y, mmX - c.x) * 180 / Math.PI;
        if (interactionRef.current.rotateEnd === "end1") deg += 180;
        const half = (interactionRef.current.rotateLen || 0) / 2;
        const base = makeLineThrough(c.x, c.y, deg);
        // Концы — на прежнем расстоянии от середины.
        const gl = lineGeom({ ...base, end1: "0", end2: "0" });
        const t = (c.x - gl.mx) * gl.dx + (c.y - gl.my) * gl.dy;
        const plain = plainLine(l);
        setCutLinesLive((prev) => prev.map((x) => (x.id === lineId ? { ...plain, ...base, end1: String(Math.round((t - half) * 100) / 100), end2: String(Math.round((t + half) * 100) / 100) } : x)));
        return;
      }
      if (interactionRef.current.draggingMode === "rotate") {
        const center = interactionRef.current.rotateCenter;
        const newAngleDeg = Math.atan2(mmY - center.y, mmX - center.x) * 180 / Math.PI - 90;
        updateLineLive(lineId, makeLineThrough(center.x, center.y, newAngleDeg));
        return;
      }
      const endpoint = interactionRef.current.draggingEndpoint;
      if (endpoint) {
        const g = lineGeom(l);
        const newEnd = (mmX - g.mx) * g.dx + (mmY - g.my) * g.dy;
        updateLineLive(lineId, { [endpoint]: String(Math.round(newEnd * 100) / 100) });
        return;
      }
      let newShift;
      if (l.axis === "x") {
        if (l.side === "left") newShift = mmX - bbox.minX;
        else if (l.side === "right") newShift = bbox.maxX - mmX;
        else newShift = mmX - midX;
      } else {
        if (l.side === "top") newShift = bbox.maxY - mmY;
        else if (l.side === "bottom") newShift = mmY - bbox.minY;
        else newShift = mmY - midY;
      }
      // Симметричная линия при сдвиге становится обычной (без привязки к центру).
      const plainL = plainLine(l);
      setCutLinesLive((prev) => prev.map((x) => (x.id === lineId ? { ...plainL, shiftInput: String(Math.round(newShift * 100) / 100) } : x)));
    };
    interactionRef.current.onInteractionEnd = () => {
      // keep current interaction mode active so user can continue moving/copying
      // other objects until they explicitly switch back to "select" mode
    };
  }

  const holesBody = (
    <div className="text-sm">
      {noTarget ? (
        <div className="mb-2 rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
          {tr("Фигура не выбрана. Щёлкните по фигуре (несколько — с Ctrl или рамкой), к которой применить отверстия.")}
        </div>
      ) : multiCount > 1 ? (
        <div className="mb-2 text-[11px] text-blue-700">{tr("Применяется к выделенным фигурам: {0}", multiCount)}</div>
      ) : null}
      <div className={noTarget ? "pointer-events-none select-none opacity-40" : ""} aria-disabled={noTarget || undefined}>
        <HoleSettings es={es} set={set} data={data} split={!!(split && splittable)} idPrefix="dxf-holes" noTitle />
      </div>
    </div>
  );
  // Готовая деталь: убрать или вернуть её папу/маму. Видно и в окне «Разделить»
  // (вкладка «Шип/паз»), и в отдельном инструменте «Шип-паз».
  const pieceJointBlock = es.pieceJoints?.outers ? (() => {
    const cur = es.pieceJoints.mode || "none";
    const opts = [["none", "Папа и мама"], ["papa", "Без папы"], ["mama", "Без мамы"], ["all", "Без шипов"]];
    return (
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium">{multiCount > 1 ? tr("Соединения выделенных деталей: {0}", multiCount) : tr("Соединения детали")}</div>
        <div className="grid grid-cols-2 gap-1">
          {opts.map(([v, label]) => (
            <button
              key={v} type="button" onClick={() => onPieceJointMode?.(v)}
              className={`rounded border px-1.5 py-1 text-[11px] ${cur === v ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50"}`}
            >{tr(label)}</button>
          ))}
        </div>
        <p className="text-[10px] text-muted-foreground">{tr("Папа — выступ (шип), мама — паз. Вернуть — «Папа и мама».")}</p>
      </div>
    );
  })() : null;
  // Шип-паз по разделителям: соединяет соседние детали по линиям реза, виден на
  // листе сразу.
  const jointBody = (
    <div className="space-y-1.5 text-sm">
      {!noTarget && pieceJointBlock && <div className="border-b border-zinc-200 pb-2">{pieceJointBlock}</div>}
      {!splittable ? (
        <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded p-2">{tr("Разделение недоступно для этого типа контура.")}</p>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <Checkbox id="joint" checked={!!jointEnabled} onCheckedChange={(v) => set({ jointEnabled: v === true })} />
            <Label htmlFor="joint" className="text-xs cursor-pointer">{tr("Шип-паз (мама/папа)")}</Label>
          </div>
          <div className={`grid grid-cols-3 items-end gap-2 ${jointEnabled ? "" : "pointer-events-none opacity-40"}`}>
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">{tr("Размер (диаметр), мм")}</Label>
              <CalcInput className="h-8" value={jointSize} onChange={(e) => set({ jointSize: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">{tr("Доля площади")}</Label>
              <CalcInput min={0} max={1} step={0.1} className="h-8" value={es.jointRatio ?? 0.5} onChange={(e) => set({ jointRatio: Number(e.target.value) })} />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] text-muted-foreground">{tr("Кол-во шипов")}</Label>
              <CalcInput min={1} max={10} className="h-8" value={es.jointCount ?? 1} onChange={(e) => set({ jointCount: Number(e.target.value) || 1 })} />
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground">
            {tr("Доля: 0,5 = полукруг, 0,7 = 70% площади круга. Размер задаёт номинальный диаметр круга.")}
          </p>
          {!cutLines.length && (
            <p className="text-[10px] text-amber-700">{tr("Шипы ставятся на разделители: добавьте их на вкладке «Разделить».")}</p>
          )}
          {!pieceJointBlock && <p className="text-[10px] text-muted-foreground">{tr("Убрать папу или маму у готовой детали — выделите её и откройте эту вкладку.")}</p>}
        </>
      )}
    </div>
  );

  return (
    <div className="space-y-2">
      {multiCount > 1 && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs text-blue-800">
          {tr("Выбрано фигур: {0}. Деление, шип-паз и отверстия применяются ко всем сразу.", multiCount)}
        </div>
      )}
      <ExportMenu
        formats={["dxf", "plt", "pdf", "xlsx", "book"]}
        bookSheets={bookSheets}
        pltPens={es.pltPens}
        onPltPensChange={(v) => set({ pltPens: v })}
        selection={selection}
        onExport={({ scope, formats, onlySelected }) => (scope === "book" ? onExportBook?.(formats) : handleExport(formats, onlySelected))}
        collect={({ scope, formats }) => collectFiles(async () => (scope === "book" ? onExportBook?.(formats) : handleExport(formats)))}
        modelName={data.model}
      />

      {(onGroup || onUngroup) && (
        <div className="flex items-center gap-1">
          {onUngroup ? (
            <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={onUngroup} title={tr("Каждая фигура снова отдельно (Ctrl+Shift+G)")}>
              <Ungroup className="h-3.5 w-3.5" /> {tr("Разгруппировать")}
            </Button>
          ) : (
            <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={() => onGroup?.()} title={tr("Объединить выделенные фигуры в группу (Ctrl+G)")}>
              <Group className="h-3.5 w-3.5" /> {tr("Группировать")}
            </Button>
          )}
        </div>
      )}

      {/* Отверстия, деление и шип-паз живут в панели «Инструменты» (портал):
          правая часть — для шаблонов и книг. Состояние панели остаётся здесь. */}
      {slots.split && createPortal(
        <div className="space-y-2 text-sm" data-split-panel>
          {/* Три вкладки: всё, что задано в них, сразу видно на листе (без
              отступов); «Разделить на детали» внизу — общая для всех вкладок. */}
          {/* Вкладки и кнопка «Разделить на детали» прилипают к краям окна:
              на телефоне содержимое прокручивается между ними. */}
          <div className="sticky top-0 z-10 bg-white pt-2 pb-1">
          <div className="flex overflow-hidden rounded-md border border-zinc-200" role="tablist">
            {[["split", tr("Разделить")], ["holes", tr("Отверстия")], ["joint", tr("Шип/паз")]].map(([v, l]) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={splitTab === v}
                data-split-tab={v}
                onClick={() => setSplitTab(v)}
                className={`flex-1 h-8 text-xs ${splitTab === v ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 hover:bg-zinc-50"}`}
              >{l}</button>
            ))}
          </div>
          </div>
          {splitTab === "holes" ? holesBody : splitTab === "joint" ? jointBody : !splittable ? (
            <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded p-2">
              {tr("Разделение недоступно для этого типа контура.")}
            </p>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <Label className="text-xs text-muted-foreground whitespace-nowrap">{tr("Режим")}</Label>
                <select
                  className="h-8 flex-1 rounded-md border border-zinc-200 bg-white px-2 text-xs"
                  value={splitMode}
                  onChange={(e) => set({ splitMode: e.target.value })}
                >
                  <option value="sym">{tr("Симметрия")}</option>
                  <option value="free">{tr("Свободный")}</option>
                  <option value="round">{tr("Скругления")}</option>
                </select>
              </div>

              {splitMode === "round" ? (
                <div key="round" className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Label className="text-xs text-muted-foreground whitespace-nowrap" title={tr("Сколько прямого участка оставить у скругления от точки сопряжения")}>{tr("Прямой участок")}</Label>
                    <CalcInput className="h-8 w-20 text-xs" value={roundStraight} onChange={(e) => set({ roundStraight: Math.max(0, Number(e.target.value) || 0) })} />
                    <span className="text-[10px] text-muted-foreground">{tr("мм")}</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground">{hasRoundings ? tr("Скруглений: {0} — каждое отделяется резом на прямой.", arcInfo.arcs.length) : tr("У фигуры нет скруглений на прямых.")}</p>
                </div>
              ) : splitMode === "sym" ? (
                <div key="sym" className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Label className="text-xs text-muted-foreground whitespace-nowrap">{tr("Количество")}</Label>
                    <CalcInput
                      className="h-8 w-16 text-xs"
                      value={symCount}
                      onChange={(e) => set({ symCount: clampCount(e.target.value) })}
                    />
                    <div className="flex flex-1 overflow-hidden rounded-md border border-zinc-200">
                      {[["midpoints", tr("По центру")], ["vertices", tr("С углов")]].map(([v, l]) => (
                        <button
                          key={v}
                          type="button"
                          disabled={!hasCorners || gridMode(symCount)}
                          title={gridMode(symCount) ? tr("Не 4 части — равные части вертикальными или горизонтальными линиями") : !hasCorners ? tr("У фигуры нет углов — лучи из центра") : v === "vertices" ? tr("Линии идут к углам") : tr("Линии идут к серединам сторон")}
                          onClick={() => set({ symMode: v })}
                          className={`flex-1 h-8 text-[11px] ${symModeEff === v && hasCorners && !gridMode(symCount) ? "bg-blue-100 text-blue-700" : "bg-white text-zinc-600 hover:bg-zinc-50"} disabled:opacity-40`}
                        >{l}</button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div key="free" className="flex items-center gap-1.5">
                  <select
                    className="h-8 rounded-md border border-zinc-200 bg-white px-1.5 text-xs"
                    value={es.freeStart || "center"}
                    onChange={(e) => set({ freeStart: e.target.value })}
                    title={tr("Начало разделителя")}
                  >
                    {FREE_STARTS.map(([v, l]) => <option key={v} value={v}>{tr(l)}</option>)}
                  </select>
                  <CalcInput
                    className="h-8 w-20 text-xs"
                    value={es.freeMove ?? 0}
                    title={tr("От края — внутрь фигуры, мм; от центра: + вправо/вверх, − влево/вниз")}
                    onChange={(e) => set({ freeMove: Number(e.target.value) || 0 })}
                  />
                  <span className="text-[10px] text-muted-foreground">{tr("мм")}</span>
                </div>
              )}

              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-full gap-1.5 border-blue-300 text-blue-700"
                disabled={!pendingLines.length && !held}
                onClick={held ? () => set({ splitHold: false }) : addPending}
                title={tr("Добавить эти разделители в список. Потом можно добавить ещё из любого режима.")}
              >
                {held ? tr("Предложить разделители") : <>+ {tr("Применить")}{pendingNew.length ? ` (${pendingNew.length})` : ""}</>}
              </Button>
              {held && <p className="text-[10px] text-muted-foreground">{tr("Новые разделители скрыты. Чтобы делить дальше — измените режим или параметры или нажмите кнопку.")}</p>}
              {dupLine && <p className="text-[10px] text-amber-700">{tr("Такой разделитель уже в списке — измените «Перемещение» или «Начало».")}</p>}
              {!pendingLines.length && (
                <p className="text-[10px] text-amber-700">
                  {splitMode === "round" ? tr("У фигуры нет скруглений на прямых.") : tr("Разделитель не помещается на фигуре.")}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-zinc-200 pt-2">
                <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                  <Checkbox checked={es.showCuts !== false} onCheckedChange={(v) => set({ showCuts: v === true })} />
                  {tr("Показать разделители")}
                </label>
              </div>

              {cutLines.length > 0 && <div className="text-[11px] font-medium text-zinc-600">{tr("Список разделителей")}</div>}
              {cutLines.length > 0 && (
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {cutLines.map((l) => {
                    const isSel = l.id === selectedLineId;
                    return (
                      <div
                        key={l.id}
                        data-line-id={l.id}
                        onClick={() => setSelectedLineId(l.id)}
                        className={`rounded border px-1.5 py-1 text-[11px] cursor-pointer ${isSel ? "border-blue-400 bg-blue-50" : "border-zinc-200 bg-white"}`}
                      >
                        <div className="flex items-center gap-1">
                          <span className="flex-1 truncate text-muted-foreground">
                            {l.symVertex ? tr("Симметрия") : (l.side === "center" ? tr(l.axis === "y" ? "Центр, горизонталь" : "Центр, вертикаль") : SIDE_LABELS[l.side])} · {lineMove(l) >= 0 ? "+" : ""}{lineMove(l)} · ∠{l.symVertex ? (() => { const g = lineSeg(l); return Math.round(Math.atan2(g.p1.y - g.p2.y, g.p1.x - g.p2.x) * 1800 / Math.PI) / 10; })() : Math.round((Number(l.angle) || 0) * 10) / 10}° · L {lineLen(l)} {tr("мм")}
                          </span>
                          <Button size="icon" variant="ghost" className="h-5 w-5 shrink-0" title={tr("Удалить разделитель")} onClick={(e) => { e.stopPropagation(); removeLine(l.id); }}>
                            <Trash2 className="w-3 h-3 text-red-500" />
                          </Button>
                        </div>
                        {isSel && (
                          <div className="mt-1 grid grid-cols-3 gap-1" onClick={(e) => e.stopPropagation()}>
                            <label className="space-y-0.5"><span className="block text-[10px] text-muted-foreground">{tr("Перемещение")}</span>
                              <CalcInput className="h-7 text-xs" value={lineMove(l)} onChange={(e) => setLineMove(l.id, Number(e.target.value) || 0)} /></label>
                            <label className="space-y-0.5"><span className="block text-[10px] text-muted-foreground">{tr("Угол, °")}</span>
                              <CalcInput className="h-7 text-xs" value={Number(l.angle) || 0} onChange={(e) => updateLine(l.id, { angle: Number(e.target.value) || 0 })} /></label>
                            <label className="space-y-0.5"><span className="block text-[10px] text-muted-foreground">{tr("Длина")}</span>
                              <CalcInput className="h-7 text-xs" value={lineLen(l)} onChange={(e) => setLineLen(l.id, Number(e.target.value) || 0)} /></label>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center gap-1">
                <span className="text-[10px] text-muted-foreground">{tr("Разделителей: {0} · Деталей: {1}", cutLines.length, Math.max(1, piecesPreview.length))}</span>
                <div className="ml-auto flex gap-1">
                  <Button type="button" size="sm" variant="outline" className="h-7 w-7 p-0" disabled={!cutLines.length} onClick={() => { commitCutLines([]); set({ splitHold: true }); setSelectedLineId(null); }} title={tr("Убрать все разделители")}>
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="h-7 w-7 p-0" disabled={!(es.cutLinesPast || []).length} onClick={() => { undoCutLines(); }} title={tr("Отменить")}>
                    <Undo2 className="w-3.5 h-3.5" />
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="h-7 w-7 p-0" disabled={!(es.cutLinesFuture || []).length} onClick={() => { redoCutLines(); }} title={tr("Вернуть")}>
                    <Redo2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>

            </>
          )}
          {splittable && (
            <div className="sticky bottom-0 z-10 space-y-2 border-t border-zinc-200 bg-white pt-2 pb-1">
              {/* Отступ и нумерация задаются только при создании деталей. */}
              {creating && piecesPreview.length > 1 ? (
                <div className="space-y-2 rounded-md border border-zinc-300 bg-zinc-50 p-2">
                  <div className="text-[11px] font-medium text-zinc-700">{tr("Детали: {0}", piecesPreview.length)}</div>
                  <div className="flex items-center gap-2" title={tr("На сколько развести детали после разделения")}>
                    <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                      <Checkbox checked={!!es.gapOn} onCheckedChange={(v) => set({ gapOn: v === true })} />
                      {tr("Отступ между деталями")}
                    </label>
                    <CalcInput className="h-7 w-16 text-xs" disabled={!es.gapOn} value={gap} onChange={(e) => set({ gap: e.target.value })} />
                    <span className="text-[10px] text-muted-foreground">{tr("мм")}</span>
                  </div>
                  {es.gapOn && jointEnabled && <p className="text-[10px] leading-snug text-muted-foreground">{tr("Считается от кончика шипа до соседней детали: шип полностью выходит из паза.")}</p>}
                  <div className="text-[11px] font-medium text-zinc-700" title={tr("Метка детали собирается из отмеченных частей через «-»: фигура-порядковый-группа, например 25-3-1")}>{tr("Метка детали")}{labelPreview ? ` · ${labelPreview}` : ""}</div>
                  <label className={`flex items-center gap-1.5 pl-2 text-xs ${figNo > 0 ? "cursor-pointer" : "opacity-60"}`} title={figNo > 0 ? tr("Постоянный номер фигуры (клеймо) — виден в «Свойствах», переходит всем деталям") : tr("У этой фигуры нет номера: она создана раньше. Номер получают только новые фигуры.")}>
                    <Checkbox checked={!!es.numFig && figNo > 0} disabled={!(figNo > 0)} onCheckedChange={(v) => set({ numFig: v === true })} />
                    {figNo > 0 ? tr("Номер фигуры ({0})", figNo) : tr("Номер фигуры (нет)")}
                  </label>
                  <label className="flex items-center gap-1.5 pl-2 text-xs cursor-pointer" title={tr("Номера деталей против часовой стрелки, от начала фигуры")}>
                    <Checkbox checked={!!es.splitNumbers} onCheckedChange={(v) => set({ splitNumbers: v === true })} />
                    {tr("Порядковый номер")}
                  </label>
                  <label className="flex items-center gap-1.5 pl-2 text-xs cursor-pointer" title={tr("Одинаковые детали (повёрнутые копии) входят в одну группу; порядок групп произвольный.")}>
                    <Checkbox checked={!!es.numGroups} onCheckedChange={(v) => set({ numGroups: v === true })} />
                    {tr("Группа одинаковых деталей")}
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-muted-foreground" title={tr("Расстояние от метки до края детали; метки соседних деталей разносятся как можно дальше друг от друга")}>{tr("от края")}</span>
                    <CalcInput className="h-7 w-14 text-xs" disabled={!anyLabel} value={es.numEdge ?? 10} onChange={(e) => set({ numEdge: e.target.value })} />
                    <span className="text-[10px] text-muted-foreground">{tr("мм")}</span>
                    <span className="ml-auto text-[10px] text-muted-foreground" title={tr("Размер цифр: 100% — подобранный по ширине детали")}>{tr("Масштаб")}</span>
                    <CalcInput className="h-7 w-14 text-xs" disabled={!anyLabel} value={es.numScale ?? 100} onChange={(e) => set({ numScale: e.target.value })} />
                    <span className="text-[10px] text-muted-foreground">%</span>
                  </div>
                  <div className="flex gap-1.5">
                    <Button type="button" size="sm" className="flex-1 gap-1.5" onClick={() => { setCreating(false); applySplit(); }}>
                      <Scissors className="h-3.5 w-3.5" /> {tr("Создать детали")}
                    </Button>
                    <Button type="button" size="sm" variant="outline" onClick={() => setCreating(false)}>{tr("Отмена")}</Button>
                  </div>
                </div>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  className="w-full gap-1.5"
                  disabled={!(piecesPreview.length > 1 && onDetachPieces)}
                  onClick={() => setCreating(true)}
                  title={tr("Разрезать по всем разделителям из списка: каждая часть станет отдельной фигурой. Отменить — Ctrl+Z.")}
                >
                  <Scissors className="h-3.5 w-3.5" /> {tr("Разделить на детали")}
                </Button>
              )}
              {piecesPreview.length < 2 && (
                <p className="text-[10px] text-amber-700">
                  {cutLines.length
                    ? tr("Разделители из списка не режут фигуру — измените перемещение (от края — внутрь).")
                    : tr("Список пуст: выберите режим и нажмите «+ Применить».")}
                </p>
              )}
            </div>
          )}
        </div>,
        slots.split,
      )}
      {slots.joint && createPortal(
        <div className="space-y-2 text-sm">
          {noTarget ? (
            <div className="rounded-md border border-amber-300 bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
              {tr("Фигура не выбрана. Щёлкните по детали (несколько — с Ctrl или рамкой).")}
            </div>
          ) : pieceJointBlock ?? (
            <p className="text-xs text-muted-foreground">{tr("У этой фигуры нет шип-паз. Шип-паз задаётся в окне «Разделить» на вкладке «Шип/паз» перед «Разделить на детали»; потом здесь у отдельной детали можно убрать папу или маму.")}</p>
          )}
        </div>,
        slots.joint,
      )}
      {slots.holes && createPortal(
        holesBody,
        slots.holes,
      )}
      {slots.chamfer && createPortal(
        <div className="text-sm">
          <HoleChamfer es={es} set={set} data={data} />
        </div>,
        slots.chamfer,
      )}
      {!slots.split && !slots.joint && !slots.holes && onOpenTools ? (
        <button type="button" onClick={onOpenTools} className="flex w-full items-center gap-1.5 rounded-md border border-dashed border-zinc-300 px-2.5 py-1.5 text-left text-xs text-zinc-600 hover:bg-zinc-50">
          <Wrench className="h-3.5 w-3.5 shrink-0" /> {tr("Отверстия, деление и шип-паз — на панели инструментов")}
        </button>
      ) : null}

    </div>
  );
}