import React, { useState, useMemo, useRef, useCallback, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { symmetryRays } from "@/lib/symSplit";
import { createPortal } from "react-dom";
import { notify } from "@/lib/dialogs";
import { Wrench, Trash2, Scissors, Undo2, Redo2, Copy, Group, Ungroup } from "lucide-react";
import HoleSettings, { HoleChamfer } from "./HoleSettings";
import ExportMenu from "./ExportMenu";
import { collectFiles } from "@/lib/fileOut";
import { getPreviewData, generateHoles, holeGuides, holeParams, baseHoles, holeEditsKey, holeHandlePos, cutHoleOpts, projectOnHoleRow, holeShapeOf } from "@/lib/dxfHoles";
import SplitLineButtons from "./SplitLineButtons";
import { getSplittablePolygon, splitBySegments, buildSplitPieces, pointInPolygon, jointSkipMap, cutLinesKey } from "@/lib/dxfSplit";
import { pieceCentroid, transformPiece } from "@/lib/pieceTransform";
import { tr } from "@/lib/i18n";
import { CalcInput } from "@/components/ui/calc-input";
import { evalNumber } from "@/lib/calc";

let lineSeq = 0;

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
  symMode: "vertices",
  symSegments: 4,
  pieceTransforms: [],
  hiddenPieces: [],
  optimizeHoles: false,
  optEdgeMargin: 3,
  optAddInset: 4,
  pltPens: "flat",
};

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

export default function DxfExportPanel({ data, onExport, onVizChange, onExportReady, interactionRef, state, onChange, figureId, workPlane, figureTransform, interactionMode = "select", onInteractionModeChange, copyCount = 1, onCopyCountChange, copyStep = 100, onCopyStepChange, copyDirX = null, onCopyDirXChange, copyDirY = null, onCopyDirYChange, onHistoryState, onExportBook, bookSheets = 0, multiCount = 0, selection = null, onDetachPieces = null, onGroup = null, onUngroup = null, toolsSlot = null, onOpenTools = null, detachRef = null, onDetachAvail = null, holesLocked = false }) {
  // toolsSlot: { split, joint, holes } — узлы окон панели инструментов.
  const slots = toolsSlot || {};
  const es = { ...DEFAULT_EXPORT_STATE, ...(state || {}) };
  const set = useCallback((patch) => onChange?.(patch), [onChange]);

  const diameter = es.diameter;
  const split = es.split;
  const cutLines = es.cutLines || [];
  const gap = es.gap;
  const jointEnabled = es.jointEnabled;
  const jointSize = es.jointSize;
  const useLayoutForExport = es.useLayoutForExport;
  const symMode = es.symMode;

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

  const piecesPreview = useMemo(() => {
    if (!piecesBase.length) return [];
    const hArr = generateHoles(data, params);
    const optimizeOpts = cutHoleOpts(es);
    const built = buildSplitPieces(data, segments, hArr, Number(gap) || 0, {
      enabled: jointEnabled, size: Number(jointSize) || 0, ratio: Number(es.jointRatio), count: Number(es.jointCount) || 1, skip: jointSkip,
    }, optimizeOpts);
    return built || [];
  }, [piecesBase, data, segments, gap, params, diameter, jointEnabled, jointSize, jointSkip, es.jointRatio, es.optimizeHoles, es.optEdgeMargin, es.optAddInset, es.optDiameter, es.optHoleShape, es.holeShape]);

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

  useEffect(() => {
    const fullHoles = params ? generateHoles(data, { ...params, keepDeleted: true }) : [];
    const holesArr = fullHoles.filter((h) => !h.deleted);
    // Номер выделенного среди оставшихся (удалённые выпадают из списка).
    const selH = selHole != null && selHole < fullHoles.length && !fullHoles[selHole].deleted
      ? fullHoles.slice(0, selHole).filter((h) => !h.deleted).length : null;
    const linesArr = (split && splittable && cutLines.length) ? cutLines.map(cutLineForSplit) : [];
    const piecesArr = (split && splittable && cutLines.length) ? transformedPieces : [];
    const selLine = cutLines.find((l) => l.id === selectedLineId);
    onVizChange?.({
      holes: holesArr, cutLines: linesArr, pieces: piecesArr, selectedPieces,
      selectedLineIndex: cutLines.findIndex((l) => l.id === selectedLineId),
      selectedLineAngle: selLine ? selLine.angle : null,
      selectedLineLength: selLine ? Math.round(Math.abs(evalExpr(selLine.end2) - evalExpr(selLine.end1)) * 100) / 100 : null,
      // Положение линии от центра фигуры: X — у вертикальной, Y — у горизонтальной.
      selectedLinePos: selLine ? { axis: selLine.axis === "y" ? "Y" : "X", value: Math.round((lineValue(selLine) - (selLine.axis === "y" ? midY : midX)) * 100) / 100 } : null,
      selectedPieceIndex: interactionMode !== "select" ? selectedPieceIndex : null,
      interactionMode,
      pieceTransforms,
      hiddenPieces: es.hiddenPieces || [],
      selectedPieceAngle: interactionMode !== "select" ? selectedPieceAngle : null,
      orthoMode,
      selectedHole: selH,
      holeGuides: es.holeGuide !== false ? holeGuides(data, params) : [],
    });
  }, [es.holeGuide, selHole, params, split, splittable, cutLines, data, onVizChange, cutLineForSplit, piecesPreview, selectedPieces, selectedLineId, transformedPieces, selectedPieceIndex, interactionMode, pieceTransforms, selectedPieceAngle, figureId, es.hiddenPieces, orthoMode, lineValue, midX, midY]);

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

  const updateLine = (id, patch) => {
    commitCutLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };
  const updateLineLive = useCallback((id, patch) => {
    setCutLinesLive((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  }, [setCutLinesLive]);

  const selectedLine = cutLines.find((l) => l.id === selectedLineId) || null;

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

  const applySymmetric = () => {
    const newLines = [];
    if (splittable && splittable.outer && splittable.outer.length >= 3) {
      const pts = splittable.outer;
      const n = pts.length;
      const ccx = pts.reduce((s, p) => s + p.x, 0) / n;
      const ccy = pts.reduce((s, p) => s + p.y, 0) / n;
      const ext = Math.max(geomW, geomH) * 0.08;
      // Контур из точек кривой (ломаная окружность, дуга) делим веером на заданное
      // число частей: иначе разделители строились бы на каждую точку и ложились
      // друг на друга.
      if (["circle", "ring", "ellipse", "ovoid"].includes(data.construction_type) || n >= 24) {
        const segCount = Math.max(2, Math.min(20, Number(es.symSegments) || 4));
        const angleStep = 360 / segCount;
        const r = Math.max(geomW, geomH) * 0.55;
        for (let i = 0; i < segCount; i++) {
          const angleDeg = angleStep * i;
          const ang = angleDeg * Math.PI / 180;
          const ex = ccx + Math.cos(ang) * r;
          const ey = ccy + Math.sin(ang) * r;
          newLines.push({ id: ++lineSeq, ...makeLineFromTo(ccx, ccy, ex, ey) });
        }
      } else {
        // Выпуклый — к вершинам / серединам; невыпуклый — по осям симметрии.
        const { rays } = symmetryRays(pts, symMode === "midpoints" ? "midpoints" : "vertices");
        for (const r of rays) {
          const v = r.vertex, cc = r.centroid;
          const dirX = v.x - cc.x, dirY = v.y - cc.y;
          const dist = Math.hypot(dirX, dirY) || 1;
          const ux = dirX / dist, uy = dirY / dist;
          newLines.push({ id: ++lineSeq, ...makeLineFromTo(v.x - ux * ext, v.y - uy * ext, v.x + ux * ext, v.y + uy * ext), symVertex: { x: v.x, y: v.y }, symCentroid: { x: cc.x, y: cc.y } });
        }
      }
    }
    if (newLines.length === 0) { notify(tr("Симметрию не нашли — добавьте линии деления вручную"), "info"); return; }
    if (!split) set({ split: true });
    addCutLines(newLines);
    setSelectedLineId(null);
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
    const splitGap = Number(gap) > 0 ? Number(gap) : 20;
    return (split && splittable && cutLines.length)
      ? { cutLines: segments, gap: splitGap, selectedIndices: allPieceIdx, pieceTransforms, hiddenPieces: es.hiddenPieces || [], useLayout: useLayoutForExport, copies: pieceTransforms.slice(piecesPreview.length).filter((t) => t && t.copyOf != null), jointOpts: { enabled: jointEnabled, size: Number(jointSize) || 0, ratio: Number(es.jointRatio), count: Number(es.jointCount) || 1, skip: jointSkip }, optimizeOpts: cutHoleOpts(es) }
      : null;
  }, [split, splittable, cutLines, gap, allPieceIdx, segments, pieceTransforms, useLayoutForExport, jointEnabled, jointSize, jointSkip, es.jointRatio, es.optimizeHoles, es.optEdgeMargin, es.optAddInset, es.optDiameter, es.optHoleShape, es.holeShape, diameter]);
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
    interactionRef.current.applySymmetric = () => applySymmetric?.();
    interactionRef.current.clearCutLines = () => { commitCutLines?.([]); setSelectedLineId?.(null); };
    interactionRef.current.addFreeCopy = () => addFreeCopy?.();
    interactionRef.current.updateAngle = (newAngle) => {
      if (selectedLineId) updateLine(selectedLineId, { angle: Math.round(newAngle * 100) / 100 });
    };
    interactionRef.current.updateLinePos = (mm) => {
      const l = cutLines.find((x) => x.id === selectedLineId);
      if (!l) return;
      const v = (l.axis === "y" ? midY : midX) + (Number(mm) || 0);
      updateLine(l.id, { shiftInput: String(Math.round(shiftFromValue(l, v) * 100) / 100) });
    };
    interactionRef.current.updateLineLength = (mm) => {
      const len = Math.max(1, Number(mm) || 0);
      if (selectedLineId) {
        updateLine(selectedLineId, {
          end1: String(Math.round(-len / 2 * 100) / 100),
          end2: String(Math.round(len / 2 * 100) / 100),
        });
      }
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
      // Line interactions (all modes)
      for (const l of cutLines) {
        const g = lineGeom(l);
        const d1 = Math.hypot(mmX - g.p1.x, mmY - g.p1.y);
        const d2 = Math.hypot(mmX - g.p2.x, mmY - g.p2.y);
        if (d1 < tol) {
          setSelectedLineId(l.id);
          interactionRef.current.draggingLineId = l.id;
          interactionRef.current.draggingEndpoint = "end1";
          interactionRef.current.draggingLine = l;
          snapshotCutLines();
          return "drag-line";
        }
        if (d2 < tol) {
          setSelectedLineId(l.id);
          interactionRef.current.draggingLineId = l.id;
          interactionRef.current.draggingEndpoint = "end2";
          interactionRef.current.draggingLine = l;
          snapshotCutLines();
          return "drag-line";
        }
        if (distToSeg({ x: mmX, y: mmY }, g.p1, g.p2) < tol) {
          setSelectedLineId(l.id);
          interactionRef.current.draggingLineId = l.id;
          interactionRef.current.draggingLine = l;
          snapshotCutLines();
          return "drag-line";
        }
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
      // Select mode: toggle piece selection and mark as active for delete/hide
      if (mode === "select" && split && splittable && transformedPieces.length > 0) {
        for (let i = 0; i < transformedPieces.length; i++) {
          if (pointInPolygon({ x: mmX, y: mmY }, transformedPieces[i].points) && !(transformedPieces[i].innerHoles || []).some((ring) => pointInPolygon({ x: mmX, y: mmY }, ring))) {
            togglePiece(i);
            setSelectedPieceIndex(i);
            return "toggle-piece";
          }
        }
        setSelectedPieceIndex(null);
      }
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
      updateLineLive(lineId, { shiftInput: String(Math.round(newShift * 100) / 100) });
    };
    interactionRef.current.onInteractionEnd = () => {
      // keep current interaction mode active so user can continue moving/copying
      // other objects until they explicitly switch back to "select" mode
    };
  }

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
        <div className="space-y-2 text-sm">
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <Checkbox id="split" checked={split} onCheckedChange={(v) => set({ split: v === true })} />
          <Label htmlFor="split" className="text-sm cursor-pointer flex items-center gap-1.5">
            <Scissors className="w-3.5 h-3.5" /> {tr("Разделить на части")}
          </Label>
        </div>

        {split && !splittable && (
          <p className="text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded p-2">
            {tr("Разделение недоступно для этого типа контура.")}
          </p>
        )}

        {split && splittable && (
          <>
            <SplitLineButtons onAdd={addLine} />

            <div className="border-t border-zinc-200 pt-2 space-y-1.5">
              <div className="text-[11px] font-medium text-zinc-700">{tr("Симметричное деление")}</div>
              <div className="flex gap-1">
                {[
                  { v: "vertices", l: tr("Вершинам") },
                  { v: "midpoints", l: tr("Середины") },
                ].map((m) => (
                  <button
                    key={m.v}
                    type="button"
                    onClick={() => set({ symMode: m.v })}
                    className={`flex-1 px-1 py-1 rounded text-[10px] border transition-colors ${
                      symMode === m.v
                        ? "bg-blue-100 text-blue-700 border-blue-300"
                        : "bg-white text-muted-foreground border-zinc-200 hover:border-zinc-300"
                    }`}
                  >
                    {m.l}
                  </button>
                ))}
              </div>
              {symRecommendation && (
                <button
                  type="button"
                  onClick={() => set({ symMode: symRecommendation.mode })}
                  className="text-[10px] text-blue-600 hover:underline text-left"
                >
                  {tr("Рекомендация:")} {symRecommendation.label}
                </button>
              )}
              {(["circle", "ring", "ellipse", "ovoid"].includes(data.construction_type) || (splittable?.outer || []).length >= 24) && (
                <div className="flex items-center gap-1.5">
                  <Label className="text-[10px] text-muted-foreground whitespace-nowrap">{tr("Сегментов:")}</Label>
                  <CalcInput
                    min={2}
                    max={20}
                    className="w-14 h-7 text-xs"
                    value={es.symSegments ?? 4}
                    onChange={(e) => set({ symSegments: Number(e.target.value) || 4 })}
                  />
                  <span className="text-[10px] text-muted-foreground">{tr("частей:")} {Math.max(2, Math.min(20, Number(es.symSegments) || 4))}</span>
                </div>
              )}
              <Button onClick={applySymmetric} size="sm" variant="outline" className="w-full h-8 text-xs">
                {tr("Применить симметрию")}
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <div className="flex items-center gap-1.5">
                <Label className="text-xs text-muted-foreground whitespace-nowrap">{tr("Зазор, мм")}</Label>
                <CalcInput className="w-20 h-8" value={gap} onChange={(e) => set({ gap: e.target.value })} />
              </div>
              {cutLines.length > 0 && (
                <div className="flex gap-1 ml-auto">
                  <Button type="button" size="sm" variant="outline" className="h-8 text-xs gap-1" onClick={() => { commitCutLines([]); setSelectedLineId(null); }} title={tr("Очистить разделители")}>
                    <Trash2 className="w-3 h-3" /> {tr("Очистить")}
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="h-8 w-8 p-0" disabled={!(es.cutLinesPast || []).length} onClick={undoCutLines} title={tr("Отменить")}>
                    <Undo2 className="w-3.5 h-3.5" />
                  </Button>
                  <Button type="button" size="sm" variant="outline" className="h-8 w-8 p-0" disabled={!(es.cutLinesFuture || []).length} onClick={redoCutLines} title={tr("Вернуть")}>
                    <Redo2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              )}
            </div>

            <div className="text-[10px] text-muted-foreground text-center">
              {cutLines.length > 0
                ? tr("Линий: {0} · Деталей: {1}", cutLines.length, Math.max(1, piecesPreview.length))
                : tr("Линий реза нет — визуализация на 3D-модели")}
            </div>

            {transformedPieces.length > 1 && onDetachPieces && (
              <Button
                type="button"
                size="sm"
                className="w-full gap-1.5"
                onClick={() => onDetachPieces(detachList())}
                title={tr("Каждая деталь (с шип-пазом и отверстиями) станет отдельной фигурой на своём месте: её можно двигать, выделять и экспортировать отдельно. Отменить — Ctrl+Z.")}
              >
                <Scissors className="h-3.5 w-3.5" />
                {tr("Детали — отдельными фигурами ({0})", transformedPieces.length - (es.hiddenPieces || []).filter((i) => i < piecesPreview.length).length)}
              </Button>
            )}
            {(es.hiddenPieces || []).length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] text-muted-foreground">
                {tr("Скрыто деталей: {0}", (es.hiddenPieces || []).length)}
                <button
                  type="button"
                  onClick={() => set({ hiddenPieces: [] })}
                  className="px-2 py-0.5 rounded text-[10px] border border-amber-300 text-amber-700 hover:bg-amber-50"
                  title={tr("Восстановить все скрытые")}
                >
                  {tr("Восст. все")}
                </button>
              </div>
            )}

            {piecesPreview.length > 0 && (
              <button
                type="button"
                onClick={() => setOrthoMode((v) => !v)}
                className={`w-full h-6 rounded text-[10px] border flex items-center justify-center gap-1 transition-colors ${
                  orthoMode
                    ? "bg-amber-100 text-amber-700 border-amber-300"
                    : "bg-white text-muted-foreground border-zinc-200 hover:border-zinc-300"
                }`}
                title={tr("Ортогональный режим (F8)")}
              >
                {tr("ОРТО")} {orthoMode ? tr("ВКЛ") : tr("ВЫКЛ")} · F8
              </button>
            )}

            {interactionMode !== "select" && selectedPieceIndex != null && (
              <div className="flex items-center gap-1 pt-1">
                <Label className="text-xs text-muted-foreground whitespace-nowrap">{tr("Угол, °")}</Label>
                <CalcInput
                  className="w-16 h-7"
                  value={pieceTransforms[selectedPieceIndex]?.angle || 0}
                  onFocus={() => snapshotPieceTransforms()}
                  onChange={(e) => updatePieceTransform(selectedPieceIndex, { angle: Number(e.target.value) || 0 })}
                />
                <input
                  type="color"
                  className="w-7 h-7 rounded border border-zinc-300 cursor-pointer p-0 bg-white"
                  title={tr("Цвет детали")}
                  value={pieceTransforms[selectedPieceIndex]?.color || "#2563eb"}
                  onFocus={() => snapshotPieceTransforms()}
                  onChange={(e) => updatePieceTransform(selectedPieceIndex, { color: e.target.value })}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs px-2"
                  onClick={() => { snapshotPieceTransforms(); updatePieceTransform(selectedPieceIndex, { offsetX: 0, offsetY: 0, angle: 0, color: null }); }}
                >
                  {tr("Сброс")}
                </Button>
              </div>
            )}

            {interactionMode === "copy" && piecesPreview.length > 0 && (
              <div className="border-t border-zinc-200 pt-2 space-y-1.5">
                <div className="text-[11px] font-medium text-zinc-700 flex items-center gap-1">
                  <Copy className="w-3 h-3" /> {tr("Копирование деталей")}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <div className="space-y-0.5">
                    <Label className="text-[10px] text-muted-foreground">{tr("Кол-во копий")}</Label>
                    <CalcInput min={1} className="h-7 text-xs" value={copyCount} onChange={(e) => setCopyCount(Number(e.target.value) || 1)} />
                  </div>
                  <div className="space-y-0.5">
                    <Label className="text-[10px] text-muted-foreground">{tr("Шаг, мм")}</Label>
                    <CalcInput className="h-7 text-xs" value={copyStep} onChange={(e) => setCopyStep(Number(e.target.value) || 100)} />
                  </div>
                  <div className="space-y-0.5">
                    <Label className="text-[10px] text-muted-foreground">{tr("Горизонталь")}</Label>
                    <div className="flex gap-0.5">
                      <button
                        type="button"
                        onClick={() => setDir("x", "-")}
                        className={`flex-1 h-7 rounded text-[10px] border flex items-center justify-center ${
                          copyDirX === "-" ? "bg-blue-100 text-blue-700 border-blue-300" : "bg-white text-muted-foreground border-zinc-200"
                        }`}
                      >
                        − X
                      </button>
                      <button
                        type="button"
                        onClick={() => setDir("x", "+")}
                        className={`flex-1 h-7 rounded text-[10px] border flex items-center justify-center ${
                          copyDirX === "+" ? "bg-blue-100 text-blue-700 border-blue-300" : "bg-white text-muted-foreground border-zinc-200"
                        }`}
                      >
                        + X
                      </button>
                    </div>
                  </div>
                  <div className="space-y-0.5">
                    <Label className="text-[10px] text-muted-foreground">{tr("Вертикаль")}</Label>
                    <div className="flex gap-0.5">
                      <button
                        type="button"
                        onClick={() => setDir("y", "-")}
                        className={`flex-1 h-7 rounded text-[10px] border flex items-center justify-center ${
                          copyDirY === "-" ? "bg-blue-100 text-blue-700 border-blue-300" : "bg-white text-muted-foreground border-zinc-200"
                        }`}
                      >
                        − Y
                      </button>
                      <button
                        type="button"
                        onClick={() => setDir("y", "+")}
                        className={`flex-1 h-7 rounded text-[10px] border flex items-center justify-center ${
                          copyDirY === "+" ? "bg-blue-100 text-blue-700 border-blue-300" : "bg-white text-muted-foreground border-zinc-200"
                        }`}
                      >
                        + Y
                      </button>
                    </div>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="w-full h-7 text-xs gap-1"
                  onClick={addFreeCopy}
                  disabled={selectedPieceIndex == null || selectedPieceIndex >= piecesPreview.length || copyDirX != null || copyDirY != null}
                >
                  <Copy className="w-3 h-3" /> {tr("Свободная копия")}
                </Button>
                {pieceTransforms.length > piecesPreview.length && (
                  <div className="space-y-0.5 max-h-20 overflow-y-auto">
                    {pieceTransforms.slice(piecesPreview.length).map((t, i) => {
                      const idx = piecesPreview.length + i;
                      const isSel = selectedPieceIndex === idx;
                      return (
                        <div
                          key={`copy${idx}`}
                          onClick={() => setSelectedPieceIndex(idx)}
                          className={`flex items-center gap-1 px-1.5 py-0.5 rounded border cursor-pointer text-[10px] ${
                            isSel ? "border-blue-400 bg-blue-50" : "border-zinc-200 bg-white"
                          }`}
                        >
                          <span className="text-muted-foreground flex-1 truncate">
                            {tr("Копия дет.")}{(t.copyOf ?? 0) + 1} · X:{Math.round(t.offsetX || 0)} Y:{Math.round(t.offsetY || 0)}
                          </span>
                          <Button
                            size="icon" variant="ghost" className="h-5 w-5 shrink-0"
                            onClick={(e) => { e.stopPropagation(); deleteCopy(idx); }}
                          >
                            <Trash2 className="w-3 h-3 text-red-500" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {selectedLine && (
              <div className="grid grid-cols-2 gap-2 p-2 rounded-md bg-blue-50 border border-blue-200">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">
                    {tr("Сдвиг (")}{SIDE_LABELS[selectedLine.side]}{tr("), мм")}
                  </Label>
                  <Input
                    type="text"
                    className="h-8"
                    value={selectedLine.shiftInput}
                    onChange={(e) => updateLine(selectedLine.id, { shiftInput: e.target.value })}
                    placeholder={tr("напр. 200/4-1")}
                  />
                  <span className="text-[10px] text-blue-600">= {Math.round(evalExpr(selectedLine.shiftInput) * 100) / 100} {tr("мм")}</span>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">{tr("Угол, °")}</Label>
                  <CalcInput
                    className="h-8"
                    value={selectedLine.angle}
                    onChange={(e) => updateLine(selectedLine.id, { angle: Number(e.target.value) || 0 })}
                  />
                  <span className="text-[10px] text-blue-600">{tr("поворот вокруг центра")}</span>
                </div>
                <div className="space-y-1 col-span-2">
                  <Label className="text-xs text-muted-foreground">{tr("Длина, мм")}</Label>
                  <CalcInput
                    className="h-8"
                    value={Math.round(Math.abs(evalExpr(selectedLine.end2) - evalExpr(selectedLine.end1)) * 100) / 100}
                    onChange={(e) => {
                      const len = Math.max(1, Number(e.target.value) || 0);
                      updateLine(selectedLine.id, {
                        end1: String(Math.round(-len / 2 * 100) / 100),
                        end2: String(Math.round(len / 2 * 100) / 100),
                      });
                    }}
                  />
                  <span className="text-[10px] text-blue-600">{tr("удлинение от середины")}</span>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">{tr("Конец 1, мм")}</Label>
                  <Input
                    type="text"
                    className="h-8"
                    value={selectedLine.end1}
                    onChange={(e) => updateLine(selectedLine.id, { end1: e.target.value })}
                  />
                  <span className="text-[10px] text-blue-600">= {Math.round(evalExpr(selectedLine.end1) * 100) / 100}</span>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">{tr("Конец 2, мм")}</Label>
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
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {cutLines.map((l) => {
                  const isSel = l.id === selectedLineId;
                  const val = lineValue(l);
                  const len = Math.round(Math.abs(evalExpr(l.end2) - evalExpr(l.end1)) * 100) / 100;
                  return (
                    <div
                      key={l.id}
                      onClick={() => setSelectedLineId(l.id)}
                      className={`flex items-center gap-2 px-2 py-1 rounded border cursor-pointer text-xs ${
                        isSel ? "border-blue-400 bg-blue-50" : "border-zinc-200 bg-white"
                      }`}
                    >
                      <span className="text-muted-foreground flex-1 truncate">
                        {SIDE_LABELS[l.side]} · {l.shiftInput} = {Math.round(val)} · ∠{Math.round(Number(l.angle) || 0)}° · L {len} {tr("мм")}
                      </span>
                      <Button
                        size="icon" variant="ghost" className="h-6 w-6 shrink-0"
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

      {split && splittable && cutLines.length > 0 && piecesPreview.length > 0 && (
        <div className="flex items-center gap-2">
          <Checkbox
            id="use-layout"
            checked={useLayoutForExport}
            onCheckedChange={(v) => set({ useLayoutForExport: v === true })}
          />
          <Label htmlFor="use-layout" className="text-xs cursor-pointer">
            {tr("Учитывать раскладку при экспорте")}
          </Label>
        </div>
      )}

        </div>,
        slots.split,
      )}
      {slots.joint && createPortal(
        <div className="space-y-2 text-sm">
          {split && splittable && cutLines.length > 0 ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Checkbox id="joint" checked={jointEnabled} onCheckedChange={(v) => set({ jointEnabled: v === true })} />
                <Label htmlFor="joint" className="text-xs cursor-pointer">
                  {tr("Шип-паз (мама/папа)")}
                </Label>
              </div>
              {jointEnabled && (
                <div className="grid grid-cols-2 gap-2">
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
              )}
              {jointEnabled && piecesPreview.length > 1 && (() => {
                // Выделенная деталь (копия — по своему оригиналу): какие соединения убрать.
                const sel = selectedPieceIndex == null ? null
                  : selectedPieceIndex < piecesPreview.length ? selectedPieceIndex : pieceTransforms[selectedPieceIndex]?.copyOf ?? null;
                const cur = sel != null ? jointSkip[sel] || "none" : null;
                const setSkip = (v) => {
                  const map = { ...jointSkip };
                  if (v === "none") delete map[sel]; else map[sel] = v;
                  set({ jointSkip: { key: cutLinesKey(cutLines), map } });
                };
                const opts = [["none", "Папа и мама"], ["papa", "Без папы"], ["mama", "Без мамы"], ["all", "Без шипов"]];
                const changed = Object.keys(jointSkip).length;
                return (
                  <div className="space-y-1 rounded-md border border-zinc-200 p-2">
                    <div className="text-[11px] font-medium">
                      {sel != null ? tr("Деталь {0}: соединения", sel + 1) : tr("Выделите деталь, чтобы убрать у неё папу или маму")}
                    </div>
                    {sel != null && (
                      <div className="grid grid-cols-2 gap-1">
                        {opts.map(([v, label]) => (
                          <button
                            key={v} type="button" onClick={() => setSkip(v)}
                            className={`rounded border px-1.5 py-1 text-[11px] ${cur === v ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-50"}`}
                          >{tr(label)}</button>
                        ))}
                      </div>
                    )}
                    {changed > 0 && (
                      <button type="button" onClick={() => set({ jointSkip: null })} className="text-[11px] text-blue-700 hover:underline">
                        {tr("Вернуть все соединения ({0})", changed)}
                      </button>
                    )}
                  </div>
                );
              })()}
              {jointEnabled && (
                <p className="text-[10px] text-muted-foreground">
                  {tr("Доля: 0,5 = полукруг, 0,7 = 70% площади круга. Размер задаёт номинальный диаметр круга.")}
                </p>
              )}
            </div>

          ) : (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">{tr("Шип-паз соединяет детали после деления. Сначала разделите фигуру линиями.")}</p>
              {!split && (
                <Button type="button" size="sm" variant="outline" className="w-full h-8 text-xs gap-1.5" onClick={() => set({ split: true })}>
                  <Scissors className="w-3.5 h-3.5" /> {tr("Разделить на части")}
                </Button>
              )}
            </div>
          )}
        </div>,
        slots.joint,
      )}
      {slots.holes && createPortal(
        <div className="text-sm">
          <HoleSettings es={es} set={set} data={data} split={!!(split && splittable)} idPrefix="dxf-holes" noTitle />
        </div>,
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