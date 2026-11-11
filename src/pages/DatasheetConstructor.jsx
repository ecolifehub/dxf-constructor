import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/AuthContext";
import { isSupabaseConfigured } from "@/lib/supabase";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Save, Plus, EyeOff, Eye, ChevronDown, FlipHorizontal2, Users, LogOut, Settings } from "lucide-react";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import MechanicalParameterForm from "@/components/datasheet/MechanicalParameterForm";
import ModelViewer3D from "@/components/datasheet/ModelViewer3D";
import DxfExportPanel from "@/components/datasheet/DxfExportPanel";
import TemplateList from "@/components/datasheet/TemplateList";
import { exportDxf, exportDxfMulti, exportDrawObjects, exportsAllFigures } from "@/lib/exportDxf";
import { exportPlt, exportPltMulti } from "@/lib/exportPlt";
import { exportDimensionsPdf, exportDimensionsPdfMulti, exportDrawObjectsPdf } from "@/lib/exportDimensionsPdf";
import { DEFAULT_EXPORT_STATE } from "@/components/datasheet/DxfExportPanel";
import { createReverseContour } from '@/lib/reverseContour';
import DxfImportDialog from '@/components/datasheet/DxfImportDialog';
import AutoNestDialog from '@/components/datasheet/AutoNestDialog';
import NestedFigureEditor from '@/components/datasheet/NestedFigureEditor';
import { useIsMobile } from '@/hooks/use-mobile';
import MobileBottomSheet from '@/components/datasheet/MobileBottomSheet';
import MobileTabBar from '@/components/datasheet/MobileTabBar';
import LayoutThumbnail from '@/components/datasheet/LayoutThumbnail';
import { MobileToolRail, MobileToolPanel } from '@/components/datasheet/MobileToolRail';
import { getSplittablePolygon, pointInPolygon } from '@/lib/dxfSplit';
import { getFullCircle } from '@/lib/contourArcs';
import { figuresToObjects, makeDrawObject, splitObjectAtVertex, objectPolyline, objectArea } from '@/lib/drawObjects';
import { editDimension, filletAll, filletVertex, parseDimensionKey, pointsCenter, rotatePoints } from '@/lib/drawShapes';
import { alignObjects, distributeObjects, straightenObjects } from '@/lib/drawAlign';
import { segmentsToObjects, objectsToSegments } from '@/lib/drawSegments';
import { drawingToFigures, drawRegions } from '@/lib/drawToModel';
import { trimAt } from '@/lib/drawTrim';
import { unionDrawObjects } from '@/lib/shapeUnion';
import { splitObjectsWithLines, splitLineForBox, symmetricCuts } from '@/lib/drawDividers';
import DrawSplitPanel from '@/components/datasheet/DrawSplitPanel';
import ContourObjectsList from '@/components/datasheet/ContourObjectsList';
import LayoutList from '@/components/datasheet/LayoutList';
import ObjectDimensions from '@/components/datasheet/ObjectDimensions';
import { useStoredState } from '@/hooks/use-stored-state';
import ContourDrawToolbar from '@/components/datasheet/ContourDrawToolbar';
import MeasurePanel from '@/components/datasheet/MeasurePanel';
import GroupHeading from "@/components/datasheet/GroupHeading";
import AiAssistant from "@/components/datasheet/AiAssistant";
import BuiltinTemplateList from "@/components/datasheet/BuiltinTemplateList";
import { applyActions, buildAiContext } from "@/lib/aiActions";
import SettingsDialog from "@/components/datasheet/SettingsDialog";
import { appUrl } from "@/lib/appUrl";
import { LANGUAGES, getLanguage, setLanguage, tr } from "@/lib/i18n";
import { confirmDialog, notify, promptDialog } from "@/lib/dialogs";
import { placeBeside } from "@/lib/placement";
import { BUILTIN_TEMPLATES } from "@/lib/builtinTemplates";
import { Pencil, Square as SquareIcon, Box } from 'lucide-react';
import DocumentTabs from "@/components/datasheet/DocumentTabs";
import { DEFAULT_WORK_PLANE, emptyDrawHistory, isDocumentEmpty, documentTitle, neighbourAfterClose, nextDocumentNumber } from "@/lib/documents";

const DEFAULT_DATA = {
  luminaire_type: "linear",
  profile_type: "rectangular", construction_type: "polygon",
  side_lengths: [400, 400, 400, 400, 400, 400], angles: [120, 120, 120, 120, 120, 120], ring_radius_mm: 0, equilateral: true, light_direction: "down",
  faces: 6, rounded_corners: false, corner_radius_mm: 0, filled: false,
  width_mm: 50, height_mm: 80, length_mm: 1000,
  view_angle: "top",
  circle_truncated: false, truncation_mode: "angle", truncation_angle: 0,
  truncation_chord: 0, truncation_arc: 0, truncation_round: false, truncation_round_radius: 0,
  ellipse_rx_mm: 500, ellipse_ry_mm: 300,
  model: "", name: "",
};

const EMPTY_DATA = {
  ...DEFAULT_DATA,
  construction_type: "custom",
  custom_contour: { polygons: [] },
  side_lengths: [],
  angles: [],
  model: "",
  name: "",
};

let figureSeq = 0;

function makeFigure(data) {
  return { id: ++figureSeq, data: { ...data }, transform: { offsetX: 0, offsetY: 0, angle: 0 }, color: null, exportState: { ...DEFAULT_EXPORT_STATE } };
}

const LEFT_MIN = 260;
const LEFT_MAX = 760;

// Ширина левой панели меняется перетаскиванием её правой границы.
function startPanelResize(e, panel, setWidth) {
  if (e.button !== 0 || !panel) return;
  e.preventDefault();
  const startX = e.clientX;
  const startWidth = panel.getBoundingClientRect().width;
  const max = Math.min(LEFT_MAX, window.innerWidth - 420);
  const move = (ev) => setWidth(Math.round(Math.min(Math.max(startWidth + ev.clientX - startX, LEFT_MIN), Math.max(LEFT_MIN, max))));
  const up = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
  };
  document.body.style.cursor = "col-resize";
  document.body.style.userSelect = "none";
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
}

const FIGURE_PALETTE = ["#8b95a6", "#2563eb", "#16a34a", "#dc2626", "#ea580c", "#ca8a04", "#0891b2", "#7c3aed", "#db2777", "#0f172a"];

// Макет из режима рисования: один выделенный замкнутый контур даёт заполненный
// макет, два (один внутри другого) — макет между внешним и внутренним контурами.
// Точки переносятся в собственные координаты макета (центр — в нуле).
function polygonArea(pts = []) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

function buildLayoutDraft(objects = [], selectedIds = []) {
  const closed = objects
    .filter((o) => selectedIds.includes(o.id) && o.closed && (o.points || []).length >= 2)
    .map((o) => objectPolyline(o))
    .filter((pts) => pts.length >= 3);
  let outer = null, inner = null, kind = "filled";
  if (closed.length === 1) {
    outer = closed[0];
  } else if (closed.length === 2) {
    const [a, b] = closed;
    const aInB = pointInPolygon(a[0], b);
    const bInA = pointInPolygon(b[0], a);
    if (aInB && !bInA) { outer = b; inner = a; }
    else if (bInA && !aInB) { outer = a; inner = b; }
    else if (aInB && bInA) { outer = polygonArea(a) >= polygonArea(b) ? a : b; inner = outer === a ? b : a; }
    else return null;
    kind = "ring";
  } else {
    return null;
  }
  const cx = outer.reduce((s, p) => s + p.x, 0) / outer.length;
  const cy = outer.reduce((s, p) => s + p.y, 0) / outer.length;
  const shift = (pts) => pts.map((p) => ({ x: Math.round((p.x - cx) * 100) / 100, y: Math.round((p.y - cy) * 100) / 100 }));
  return { kind, polygons: [{ outer: shift(outer), holes: inner ? [shift(inner)] : [] }] };
}

const DRAW_GROUP = "Рисование";

// Смена языка перезагружает страницу: проект на это время кладётся в sessionStorage
// и сразу восстанавливается, поэтому работа не теряется.
const LANGUAGE_CARRY_KEY = "dxf.languageCarry";

function takeLanguageCarry() {
  try {
    const raw = sessionStorage.getItem(LANGUAGE_CARRY_KEY);
    sessionStorage.removeItem(LANGUAGE_CARRY_KEY);
    if (!raw) return null;
    const carry = JSON.parse(raw);
    if (!Array.isArray(carry?.figures) || !carry.figures.length) return null;
    const figures = carry.figures.map((f) => {
      const fig = makeFigure(f.data);
      fig.transform = { offsetX: 0, offsetY: 0, angle: 0, ...(f.transform || {}) };
      fig.color = f.color ?? null;
      fig.exportState = { ...DEFAULT_EXPORT_STATE, ...(f.exportState || {}) };
      fig.isReverse = f.isReverse === true;
      return fig;
    });
    return {
      figures,
      activeIndex: Math.min(Math.max(Number(carry.activeIndex) || 0, 0), figures.length - 1),
      workPlane: carry.workPlane?.width > 0 && carry.workPlane?.height > 0 ? carry.workPlane : null,
      viewMode: ["model", "all", "active", "pieces", "draw"].includes(carry.viewMode) ? carry.viewMode : "model",
      drawObjects: Array.isArray(carry.drawObjects) ? carry.drawObjects : [],
      drawSynced: carry.drawSynced === true,
      projectTemplateId: carry.projectTemplateId ?? null,
    };
  } catch {
    return null;
  }
}

function putLanguageCarry(project) {
  try {
    sessionStorage.setItem(LANGUAGE_CARRY_KEY, JSON.stringify(project));
    return true;
  } catch {
    return false;
  }
}
// Bir neçə fiqurlu layihələr şablon siyahısında ayrıca qrupdadır.
const PROJECT_GROUP = "Проекты";

// Сохранение рисунка целиком: замкнутые контуры становятся контурами макета,
// вложенный контур — отверстием внешнего. Центр макета — в нуле координат.
function buildDrawRegions(objects = []) {
  const rings = objects
    .filter((o) => !o.hidden && o.closed && (o.points || []).length >= 2)
    .map((o) => objectPolyline(o))
    .filter((pts) => pts.length >= 3)
    .map((pts) => ({ pts, area: polygonArea(pts) }))
    .sort((a, b) => b.area - a.area);
  const depth = rings.map(() => 0);
  const parent = rings.map(() => -1);
  for (let i = 0; i < rings.length; i++) {
    for (let j = i - 1; j >= 0; j--) {
      if (pointInPolygon(rings[i].pts[0], rings[j].pts)) {
        parent[i] = j;
        depth[i] = depth[j] + 1;
        break;
      }
    }
  }
  const regions = [];
  const regionOf = rings.map(() => -1);
  rings.forEach((r, i) => {
    if (depth[i] % 2 === 0) {
      regionOf[i] = regions.length;
      regions.push({ outer: r.pts, holes: [] });
    } else if (parent[i] >= 0 && regionOf[parent[i]] >= 0) {
      regions[regionOf[parent[i]]].holes.push(r.pts);
    }
  });
  if (!regions.length) return [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const expand = (pts) => pts.forEach((p) => {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  });
  regions.forEach((r) => { expand(r.outer); r.holes.forEach(expand); });
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const shift = (pts) => pts.map((p) => ({ x: Math.round((p.x - cx) * 100) / 100, y: Math.round((p.y - cy) * 100) / 100 }));
  return regions.map((r) => ({ outer: shift(r.outer), holes: r.holes.map(shift) }));
}

export default function DatasheetConstructor() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [carry] = useState(takeLanguageCarry);
  const [figures, setFigures] = useState(() => carry?.figures || [makeFigure(EMPTY_DATA)]);
  const [activeIndex, setActiveIndex] = useState(() => carry?.activeIndex || 0);
  const [templates, setTemplates] = useState([]);
  // Bir neçə fiqurlu layihə bütöv şablon kimi saxlanılır; yüklənmiş layihənin id-si.
  const [projectTemplateId, setProjectTemplateId] = useState(() => carry?.projectTemplateId ?? null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [vizData, setVizData] = useState({ holes: [], cutLines: [] });
  const [workPlane, setWorkPlane] = useState(() => carry?.workPlane || DEFAULT_WORK_PLANE);
  // Açıq sənədlər (vərəqlər). Aktiv sənədin vəziyyəti aşağıdakı state-lərdədir,
  // qalanlarının vəziyyəti isə öz "snapshot"-ındadır.
  const [docs, setDocs] = useState(() => [{ id: 1, number: 1, name: "", snapshot: null }]);
  const [activeDocId, setActiveDocId] = useState(1);
  const [viewMode, setViewMode] = useState(() => carry?.viewMode || "model"); // "model" | "all" | "active"
  const [customView, setCustomView] = useState(false);
  const [viewResetVersion, setViewResetVersion] = useState(0);
  const [reverseError, setReverseError] = useState('');
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState(null);
  const [interactionMode, setInteractionMode] = useState("select");
  const [copyCount, setCopyCount] = useState(1);
  const [copyStep, setCopyStep] = useState(100);
  const [copyDirX, setCopyDirX] = useState(null);
  const [copyDirY, setCopyDirY] = useState(null);
  const [activeTool, setActiveTool] = useState(null);
  const [drawObjects, setDrawObjects] = useState(() => carry?.drawObjects || []);
  // Rəsm hansı macetlərdən qurulub: macetlər dəyişməyibsə rəsm yenidən qurulmur.
  const drawSourceRef = useRef(carry?.drawSynced ? { figures, objects: drawObjects } : { figures: null, objects: null });
  const [drawSelectedIds, setDrawSelectedIds] = useState([]);
  // Основной объект — последний выбранный: у него показываются вершины и размеры.
  const drawSelectedId = drawSelectedIds.length ? drawSelectedIds[drawSelectedIds.length - 1] : null;
  const setDrawSelectedId = useCallback((id) => setDrawSelectedIds(id ? [id] : []), []);
  const [drawSelectedVertex, setDrawSelectedVertex] = useState(null);
  const [drawTool, setDrawTool] = useState(null);
  const [drawOffsetScope, setDrawOffsetScope] = useState("contour");
  // Панель инструментов рисования перетаскивается; положение и ширина левой панели запоминаются.
  // Фигуры протяжкой: от угла или от центра; число сторон многоугольника; радиус скругления.
  const [shapeFrom, setShapeFrom] = useStoredState("dxf.shapeFrom", "corner", (v) => v === "corner" || v === "center");
  const [polygonSides, setPolygonSides] = useStoredState("dxf.polygonSides", 6, (v) => Number.isInteger(v) && v >= 3 && v <= 64);
  const [filletRadius, setFilletRadius] = useStoredState("dxf.filletRadius", 20, (v) => typeof v === "number" && v > 0);
  const drawShapeOptions = useMemo(() => ({ from: shapeFrom, sides: polygonSides }), [shapeFrom, polygonSides]);
  const [toolbarPos, setToolbarPos] = useStoredState("dxf.drawToolbarPos", { x: 12, y: 12 },
    (v) => v && Number.isFinite(v.x) && Number.isFinite(v.y));
  const [leftWidth, setLeftWidth] = useStoredState("dxf.leftPanelWidth", null,
    (v) => v === null || (Number.isFinite(v) && v >= LEFT_MIN && v <= LEFT_MAX));
  // Измерения и включённые размеры — вспомогательные пометки режима рисования.
  const [measurements, setMeasurements] = useState([]);
  const [showDims, setShowDims] = useState(false);
  const [layouts, setLayouts] = useState([]);
  const [layoutsLoading, setLayoutsLoading] = useState(true);
  const isMobile = useIsMobile();
  const leftPanelRef = useRef(null);
  const exportReadyRef = useRef({ holes: [], splitOpts: null });
  const handleExportReady = useCallback((holes, splitOpts) => {
    exportReadyRef.current = { holes, splitOpts };
  }, []);
  const drawMode = viewMode === "draw";
  const hideModel = viewMode !== "model";
  const dxfScope = viewMode === "all" ? "all" : viewMode === "pieces" ? "pieces" : "active";
  const interactionRef = useRef({});
  const updateWorkPlane = useCallback((patch) => setWorkPlane((p) => ({ ...p, ...patch })), []);

  const activeFigure = figures[activeIndex] || figures[0];
  // Layihədə heç bir kontur yoxdur: ilk açılış və ya "Yeni".
  const isEmptyProject = figures.length === 1 && figures[0].data.construction_type === "custom" && !(figures[0].data.custom_contour?.polygons || []).length;
  const data = activeFigure?.data || DEFAULT_DATA;
  const splittable = getSplittablePolygon(data);
  const selectedDrawObject = drawObjects.find((o) => o.id === drawSelectedId) || null;
  const selectedDrawIndex = Math.max(drawObjects.findIndex((o) => o.id === drawSelectedId), 0);
  // Попап «Разделить на части»: линии деления становятся отрезками рисунка.
  // Делим выделенные объекты, а без выделения — всё видимое.
  const splitTargets = drawSelectedIds.length
    ? drawObjects.filter((o) => drawSelectedIds.includes(o.id))
    : drawObjects.filter((o) => !o.hidden);
  const splitVertexCount = (() => {
    const first = splitTargets[0];
    if (!first) return 4;
    return first.ellipse ? 4 : Math.max(2, Math.min(20, (first.points || []).length));
  })();

  const updateActiveData = useCallback((updater) => {
    setFigures((prev) => {
      const idx = activeIndex;
      if (!prev[idx]) return prev;
      const next = typeof updater === "function" ? updater(prev[idx].data) : updater;
      const figs = prev.slice();
      figs[idx] = { ...figs[idx], data: typeof next === "object" && next !== null ? { ...next } : prev[idx].data };
      return figs;
    });
  }, [activeIndex]);

  const setData = updateActiveData;
  const selectViewAngle = (view_angle) => {
    setData((prev) => ({ ...prev, view_angle }));
    setCustomView(false);
    setViewResetVersion((v) => v + 1);
  };

  const updateTransform = useCallback((idx, patch) => {
    setFigures((prev) => {
      if (!prev[idx]) return prev;
      const figs = prev.slice();
      figs[idx] = { ...figs[idx], transform: { ...figs[idx].transform, ...patch } };
      return figs;
    });
  }, []);

  const updateFigureColor = useCallback((idx, color) => {
    setFigures((prev) => {
      if (!prev[idx]) return prev;
      const figs = prev.slice();
      figs[idx] = { ...figs[idx], color };
      return figs;
    });
  }, []);

  const updateFigureExportState = useCallback((idx, patch) => {
    setFigures((prev) => {
      if (!prev[idx]) return prev;
      const figs = prev.slice();
      figs[idx] = { ...figs[idx], exportState: { ...(figs[idx].exportState || DEFAULT_EXPORT_STATE), ...patch } };
      return figs;
    });
  }, []);

  // Yeni fiqur mövcudların üstünə yox, yanındakı boş yerə düşür.
  const addFigure = useCallback(() => {
    const figure = makeFigure(DEFAULT_DATA);
    figure.transform = { ...placeBeside(figures, figure, workPlane), angle: 0 };
    setFigures((prev) => [...prev, figure]);
    setActiveIndex(figures.length);
  }, [figures, workPlane]);

  const deleteFigure = useCallback((idx) => {
    setFigures((prev) => {
      if (prev.length <= 1) return [makeFigure(EMPTY_DATA)];
      const figs = prev.slice();
      figs.splice(idx, 1);
      return figs;
    });
    setActiveIndex((prev) => (figures.length <= 1 ? 0 : idx < prev ? Math.max(0, prev - 1) : Math.min(prev, figures.length - 2)));
  }, [figures.length]);

  const duplicateFigure = useCallback((idx) => {
    setFigures((prev) => {
      const src = prev[idx];
      if (!src) return prev;
      const nf = makeFigure(src.data);
      nf.transform = { ...src.transform, ...placeBeside(prev, { ...src, transform: { offsetX: 0, offsetY: 0, angle: src.transform?.angle || 0 } }, workPlane) };
      nf.color = src.color;
      nf.isReverse = src.isReverse === true;
      nf.nestingGroup = src.nestingGroup;
      nf.nestingTargetId = src.nestingTargetId;
      nf.exportState = { ...(src.exportState || DEFAULT_EXPORT_STATE) };
      const figs = prev.slice();
      figs.splice(idx + 1, 0, nf);
      return figs;
    });
    setActiveIndex(idx + 1);
  }, [workPlane]);

  useEffect(() => {
    const handler = (e) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable) return;
      if (vizData.selectedPieceIndex != null) return;
      if (vizData.selectedLineIndex != null && vizData.selectedLineIndex >= 0) return;
      if (drawMode) return;
      e.preventDefault();
      deleteFigure(activeIndex);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [vizData.selectedPieceIndex, vizData.selectedLineIndex, activeIndex, deleteFigure, drawMode]);

  const loadTemplates = useCallback(async () => {
    try {
      const list = await base44.entities.Datasheet.list("-updated_date", 200);
      setTemplates(list);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadTemplates(); }, [loadTemplates]);

  const loadLayouts = useCallback(async () => {
    try {
      setLayouts(await base44.entities.Layout.list("-created_date", 100));
    } catch (e) {
      console.error(e);
    } finally {
      setLayoutsLoading(false);
    }
  }, []);

  useEffect(() => { loadLayouts(); }, [loadLayouts]);

  // Сохранение в режиме рисования: рисунок уходит одним шаблоном в группу
  // «Рисование» — потом его можно загрузить как обычный макет.
  const handleSaveDrawing = async () => {
    const regions = buildDrawRegions(drawObjects);
    const segments = objectsToSegments(drawObjects);
    if (!regions.length && !segments.length) {
      notify(tr("В рисунке нечего сохранять — нарисуйте контуры или отрезки."), "info");
      return;
    }
    setSaving(true);
    try {
      const { id, created_date, updated_date, created_by_id, ...rest } = data;
      const groupCount = templates.filter((t) => t.name === DRAW_GROUP).length;
      await base44.entities.Datasheet.create({
        ...rest,
        name: DRAW_GROUP,
        model: `${tr(DRAW_GROUP)} ${groupCount + 1}`,
        construction_type: "custom",
        custom_contour: { polygons: regions },
        draw_segments: segments,
        side_lengths: [],
        angles: [],
        filled: true,
        is_template: true,
      });
      await loadTemplates();
      notify(tr("Рисунок сохранён в шаблоны"), "success");
    } catch (e) {
      notify(tr("Не удалось сохранить: ") + (e.message || e), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (drawMode) {
      await handleSaveDrawing();
      return;
    }
    const realFigures = figures.filter((f) => !(f.data.construction_type === "custom" && !(f.data.custom_contour?.polygons || []).length));
    // Bir neçə fiqur — bütöv layihə: hamısı, yerləri, rəngləri və lövhə bir şablonda.
    if (realFigures.length > 1) {
      const current = projectTemplateId ? templates.find((t) => t.id === projectTemplateId) : null;
      const name = await promptDialog({
        title: tr("Сохранить проект"),
        description: tr("Все фигуры ({0}), их положение и рабочая плоскость сохранятся одним шаблоном.", realFigures.length),
        defaultValue: current?.model || tr("Проект {0}", templates.filter((t) => t.project).length + 1),
        confirmText: tr("Сохранить"),
      });
      if (!name) return;
      setSaving(true);
      try {
        const { id: _ignored, ...activeData } = data;
        const payload = {
          ...activeData,
          name: PROJECT_GROUP,
          model: name,
          is_template: true,
          project: {
            figures: figures.map((f) => ({ data: f.data, transform: f.transform, color: f.color ?? null, exportState: f.exportState, isReverse: f.isReverse === true })),
            workPlane,
            activeIndex,
          },
        };
        const saved = current && current.model === name
          ? await base44.entities.Datasheet.update(current.id, payload)
          : await base44.entities.Datasheet.create(payload);
        setProjectTemplateId(saved.id);
        await loadTemplates();
        notify(tr("Проект «{0}» сохранён", name), "success");
      } catch (e) {
        notify(tr("Не удалось сохранить: ") + (e.message || e), "error");
      } finally {
        setSaving(false);
      }
      return;
    }
    const name = (data.name?.trim() || data.model?.trim() || tr("Шаблон"));
    if (!data.name?.trim()) setData((prev) => ({ ...prev, name }));
    setSaving(true);
    try {
      const payload = { ...data, name, is_template: true };
      if (data.id) {
        await base44.entities.Datasheet.update(data.id, payload);
      } else {
        const created = await base44.entities.Datasheet.create(payload);
        setData({ ...created });
      }
      await loadTemplates();
      notify(tr("Шаблон «{0}» сохранён", data.model?.trim() || name), "success");
    } catch (e) {
      notify(tr("Не удалось сохранить: ") + (e.message || e), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleReverseAction = async () => {
    // After activating reverse, offer to save the source as a template
    const keep = await confirmDialog({
      title: tr("Создать негатив"),
      description: tr("Сохранить исходник как шаблон перед созданием негатива?"),
      confirmText: tr("Сохранить и продолжить"),
      cancelText: tr("Без сохранения"),
    });
    if (keep) {
      const name = await promptDialog({ title: tr("Название шаблона:"), defaultValue: data.model || data.name || tr("Исходник"), confirmText: tr("Сохранить") });
      if (name && name.trim()) {
        try {
          const payload = { ...data, name: name.trim(), model: name.trim(), is_template: true };
          if (data.id) {
            await base44.entities.Datasheet.update(data.id, payload);
          } else {
            await base44.entities.Datasheet.create(payload);
          }
          await loadTemplates();
        } catch (e) {
          notify(tr("Не удалось сохранить исходник: ") + (e.message || e), "error");
        }
      }
    }
    // Create the reverse — one figure per non-intersecting region, each independently movable
    try {
      const { polygons } = createReverseContour(figures, workPlane);
      const baseNum = figures.filter((f) => f.data.construction_type === 'custom').length + 1;
      const newFigures = polygons.map((poly, i) => {
        const name = tr("Негатив {0}", baseNum + i);
        const fig = makeFigure({ ...DEFAULT_DATA, construction_type: 'custom', custom_contour: { polygons: [poly] }, model: name, name, side_lengths: [], angles: [], filled: true });
        fig.isReverse = true;
        return fig;
      });
      setFigures(newFigures);
      setActiveIndex(0);
      setViewResetVersion((v) => v + 1);
      setCustomView(false);
    } catch (e) {
      setReverseError(e.message || tr("Не удалось создать негатив."));
    }
  };

  const handleAutoNest = (placements, targetIndex) => {
    const source = figures[activeIndex];
    const group = `nest-${Date.now()}`;
    const copies = placements.map((transform) => {
      const copy = makeFigure(source.data);
      copy.transform = transform;
      copy.color = source.color;
      copy.exportState = { ...(source.exportState || DEFAULT_EXPORT_STATE) };
      copy.nestingGroup = group;
      copy.nestingTargetId = figures[targetIndex]?.id;
      return copy;
    });
    setFigures((prev) => [...prev, ...copies]);
    setActiveIndex(figures.length);
    setViewMode('model');
    setViewResetVersion((v) => v + 1);
    setCustomView(false);
  };

  // Сохранённое из рисования открывается обратно в рисовании: контуры снова
  // становятся независимыми объектами, режим не переключается на 3D-модель.
  const openAsDrawing = useCallback((figureData) => {
    setDrawObjects([
      ...figuresToObjects([{ data: figureData }]),
      ...segmentsToObjects(figureData?.draw_segments),
    ]);
    setDrawSelectedId(null);
    setDrawSelectedVertex(null);
    setDrawTool(null);
    setViewResetVersion((v) => v + 1);
  }, []);

  const handleLoadTemplate = useCallback((t) => {
    // Layihə və rəsm şablonları ayrıca sənəddir: indiki sənəddə iş varsa,
    // yeni vərəqdə açılır, indiki sənəd toxunulmaz qalır.
    if ((t?.project?.figures?.length || t?.name === DRAW_GROUP) && !isDocumentEmpty({ figures, drawObjects })) {
      docApiRef.current.openTemplateInNewDocument(t);
      return;
    }
    // Layihə şablonu: bütün fiqurlar öz yerləri ilə bərpa olunur.
    if (t?.project?.figures?.length) {
      const restored = t.project.figures.map((f) => {
        const fig = makeFigure(f.data);
        fig.transform = { offsetX: 0, offsetY: 0, angle: 0, ...(f.transform || {}) };
        fig.color = f.color ?? null;
        fig.exportState = { ...DEFAULT_EXPORT_STATE, ...(f.exportState || {}) };
        fig.isReverse = f.isReverse === true;
        return fig;
      });
      setFigures(restored);
      setActiveIndex(Math.min(Number(t.project.activeIndex) || 0, restored.length - 1));
      if (t.project.workPlane) setWorkPlane(t.project.workPlane);
      setProjectTemplateId(t.id);
      if (drawMode) setDrawObjects(figuresToObjects(restored));
      setViewResetVersion((v) => v + 1);
      setCustomView(false);
      notify(tr("Проект «{0}» загружен", t.model || t.name), "success");
      return;
    }
    updateActiveData({ ...t });
    // Başqa fiqurlar varsa, yüklənən şablon onların üstünə düşməsin.
    if (!drawMode && t?.name !== DRAW_GROUP && figures.length > 1) {
      const others = figures.filter((_, i) => i !== activeIndex);
      const self = { ...figures[activeIndex], data: { ...figures[activeIndex]?.data, ...t } };
      updateTransform(activeIndex, placeBeside(others, self, workPlane));
    }

    // Шаблоны группы «Рисование» — это рисунки: они всегда открываются в рисовании,
    // независимо от того, из какого режима их выбрали, иначе 3D-модель затирает
    // замкнутые контуры, которые нужно сохранять.
    if (drawMode || t?.name === DRAW_GROUP) {
      setViewMode("draw");
      setCustomView(false);
      openAsDrawing(t);
      return;
    }
    setViewMode("model");
    setViewResetVersion((v) => v + 1);
    setCustomView(false);
  }, [updateActiveData, drawMode, openAsDrawing, figures, drawObjects, activeIndex, workPlane, updateTransform]);

  const handleDxfImport = (result, name, expandPlane) => {
    const figure = makeFigure({ ...DEFAULT_DATA, construction_type: 'custom', custom_contour: result.custom_contour, model: name, name, side_lengths: [], angles: [], filled: true });
    figure.transform = { ...placeBeside(figures, figure, workPlane), angle: 0 };
    setFigures((prev) => {
      setActiveIndex(prev.length);
      return [...prev, figure];
    });
    if (expandPlane) setWorkPlane((prev) => ({ width: Math.max(prev.width, Math.ceil(result.width)), height: Math.max(prev.height, Math.ceil(result.height)) }));
    setViewMode('model');
    setViewResetVersion((v) => v + 1);
    setCustomView(false);
    setReverseError('');
  };

  // Aktiv sənədi təmizləyir (məs. yüklənmiş şablon silinəndə).
  const resetDocument = () => {
    setFigures([makeFigure(EMPTY_DATA)]);
    setActiveIndex(0);
    setProjectTemplateId(null);
  };
  // "Yeni" — ayrıca vərəqdə yeni boş sənəd.
  const handleNew = () => docApiRef.current.newDocument();

  const handleLoadBuiltin = (template) => {
    const name = tr(template.label);
    handleLoadTemplate({ ...DEFAULT_DATA, ...template.data, name, model: name });
  };

  const changeLanguage = (value) => {
    if (value === getLanguage()) return;
    // Проект переживает перезагрузку через sessionStorage; если он туда не влез —
    // предупреждаем, что несохранённое пропадёт.
    const saved = putLanguageCarry({
      figures: figures.map((f) => ({ data: f.data, transform: f.transform, color: f.color, exportState: f.exportState, isReverse: f.isReverse })),
      activeIndex, workPlane, viewMode, drawObjects, projectTemplateId,
      drawSynced: drawObjects.length > 0 && drawObjects === drawSourceRef.current.objects,
    });
    // Yenilənmədən yalnız aktiv sənəd keçir; başqa açıq sənədlər bağlanır.
    const othersOpen = docs.some((d) => d.id !== activeDocId && d.snapshot && !isDocumentEmpty(d.snapshot));
    if (saved && !othersOpen) {
      setLanguage(value);
      return;
    }
    confirmDialog({
      title: tr("Сменить язык?"),
      description: saved
        ? tr("Страница перезагрузится: останется только текущий документ, остальные открытые документы закроются без сохранения. Продолжить?")
        : tr("Страница перезагрузится, несохранённые фигуры будут потеряны. Продолжить?"),
      confirmText: tr("Продолжить"),
    }).then((ok) => { if (ok) setLanguage(value); });
  };

  // Переключатель языка AZ / RU — виден в шапке, а не только в настройках.
  const languageSwitch = (
    <div role="group" aria-label={tr("Язык")} className="flex items-center gap-0.5 rounded-md border border-zinc-200 bg-zinc-50 p-0.5 text-[11px] font-semibold">
      {LANGUAGES.map((l) => (
        <button
          key={l.value}
          type="button"
          title={l.label}
          aria-pressed={l.value === getLanguage()}
          onClick={() => changeLanguage(l.value)}
          className={`rounded px-2 py-1 ${l.value === getLanguage() ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-200"}`}
        >
          {l.value.toUpperCase()}
        </button>
      ))}
    </div>
  );

  // Рисунок, с которым работает AI: в рисовании — сам рисунок, иначе тот, что
  // получится при входе в рисование (из макетов).
  const aiDrawBase = () => (drawMode ? drawObjects : figuresToObjects(figures));

  // attachment: { kind, name, actions } — контуры CAD-файла добавляются к рисунку
  // ещё до ответа модели, чтобы она видела их номера.
  // draftActions — ещё не применённый ответ, который пользователь уточняет
  // следующим сообщением: модель видит его результат и правит его.
  const getAiContext = (attachment = null, draftActions = []) => {
    const draft = draftActions.length > 0;
    const usesDrawing = drawMode || !!attachment || draftActions.some((a) => a.type.startsWith("draw_"));
    let state = { figures, activeIndex, workPlane, viewMode, drawObjects: usesDrawing ? aiDrawBase() : drawObjects };
    const before = state.drawObjects.length;
    if (draft) {
      state = applyActions(state, draftActions, { makeFigure, baseData: DEFAULT_DATA, emptyData: EMPTY_DATA, exportDefaults: DEFAULT_EXPORT_STATE, templates });
    }
    const afterDraft = state.drawObjects.length;
    let info;
    if (attachment) {
      if (attachment.actions?.length) state = applyActions(state, attachment.actions, {});
      info = {
        kind: attachment.kind,
        name: attachment.name,
        objects: attachment.actions?.length ? [afterDraft + 1, state.drawObjects.length] : undefined,
        size: attachment.width ? { width: attachment.width, height: attachment.height } : undefined,
      };
    }
    const context = buildAiContext({ ...state, viewMode: usesDrawing ? "draw" : viewMode, templates, lang: getLanguage(), drawSelectedIds: drawMode ? drawSelectedIds : [], attachment: info });
    if (draft) context.draft = { applied: false };
    if (draft && context.drawing) context.drawing.draft = { applied: false, newObjects: afterDraft > before ? [before + 1, afterDraft] : undefined };
    return context;
  };

  // «Применить» в AI-помощнике: проект меняется целиком, поэтому отмена — один снимок.
  const applyAiActions = (actions) => {
    const snapshot = { docId: activeDocId, figures, activeIndex, workPlane, viewMode, drawObjects };
    const touchesDrawing = actions.some((a) => a.type.startsWith("draw_"));
    const base = touchesDrawing ? aiDrawBase() : drawObjects;
    const next = applyActions({ ...snapshot, drawObjects: base }, actions, {
      makeFigure, baseData: DEFAULT_DATA, emptyData: EMPTY_DATA, exportDefaults: DEFAULT_EXPORT_STATE, templates,
    });
    setFigures(next.figures);
    setActiveIndex(next.activeIndex);
    setWorkPlane(next.workPlane);
    // В режиме рисования результат AI сразу виден: рисунок пересобирается из макетов
    // (отмена возвращает прежний рисунок).
    // Действия draw_* меняют сам рисунок: он не пересобирается, вид не сбрасывается.
    if (next.drawChanged) {
      // Вне рисования (вложение в AI) открываем рисование с результатом; рисунок
      // считается не перенесённым в модель.
      if (!drawMode) {
        drawSourceRef.current = { figures: next.figures, objects: base };
        setViewMode("draw");
      }
      setDrawObjects(next.drawObjects);
      setDrawSelectedIds([]);
      setDrawSelectedVertex(null);
    } else if (drawMode && next.viewMode === "draw") {
      const objects = figuresToObjects(next.figures);
      drawSourceRef.current = { figures: next.figures, objects };
      setDrawObjects(objects);
      setDrawSelectedIds([]);
      setDrawSelectedVertex(null);
    }
    if (!next.drawChanged || next.figures !== figures) {
      setViewResetVersion((v) => v + 1);
      setCustomView(false);
    }
    setAiEffects(next.effects);
    return snapshot;
  };

  const undoAiActions = (snapshot) => {
    // AI dəyişikliyi başqa sənədə tətbiq olunubsa, onu bu sənədin üstünə qaytarmırıq.
    if (snapshot.docId != null && snapshot.docId !== activeDocId) {
      throw new Error(tr("Откат возможен только в документе, где применён ответ AI."));
    }
    setFigures(snapshot.figures);
    setActiveIndex(snapshot.activeIndex);
    setWorkPlane(snapshot.workPlane);
    setViewMode(snapshot.viewMode);
    if (snapshot.drawObjects) setDrawObjects(snapshot.drawObjects);
    setViewResetVersion((v) => v + 1);
  };

  const handleDuplicate = async (t) => {
    const model = await promptDialog({ title: tr("Название копии модели:"), defaultValue: tr("{0} (копия)", t.model || ""), confirmText: tr("Копировать") });
    if (!model) return;
    const { id, created_date, updated_date, created_by_id, ...rest } = t;
    const dup = { ...rest, model: model.trim(), is_template: true };
    try {
      await base44.entities.Datasheet.create(dup);
      await loadTemplates();
    } catch (e) {
      notify(tr("Не удалось дублировать: ") + (e.message || e), "error");
    }
  };

  const handleDelete = async (t) => {
    if (!await confirmDialog({ title: tr("Удалить шаблон «{0}»?", t.model || t.name), confirmText: tr("Удалить"), destructive: true })) return;
    try {
      await base44.entities.Datasheet.delete(t.id);
      if (data.id === t.id) resetDocument();
      await loadTemplates();
    } catch (e) {
      notify(tr("Не удалось удалить: ") + (e.message || e), "error");
    }
  };

  const handleRename = async (t, newModel) => {
    try {
      await base44.entities.Datasheet.update(t.id, { model: newModel });
      if (data.id === t.id) setData({ ...data, model: newModel });
      await loadTemplates();
    } catch (e) {
      notify(tr("Не удалось изменить модель: ") + (e.message || e), "error");
    }
  };

  const handleConfirmExport = async (holes, splitOpts, format = "dxf") => {
    try {
      const baseName = `datasheet_${data.model || "export"}`;
      const wantDxf = format === "dxf" || format === "both";
      const wantPlt = format === "plt" || format === "both";
      const pltOpts = { pens: activeFigure?.exportState?.pltPens === "pens" ? "pens" : "flat" };
      if (exportsAllFigures(viewMode, figures.length)) {
        if (wantDxf) exportDxfMulti(figures, `${baseName}.dxf`, holes, activeIndex);
        if (wantPlt) exportPltMulti(figures, `${baseName}.plt`, holes, activeIndex, pltOpts);
        await exportDimensionsPdfMulti(figures, holes, activeIndex, `${baseName}.pdf`);
      } else {
        if (wantDxf) exportDxf(data, `${baseName}.dxf`, holes, splitOpts);
        if (wantPlt) exportPlt(data, `${baseName}.plt`, holes, splitOpts, pltOpts);
        await exportDimensionsPdf(data, holes, splitOpts, `${baseName}.pdf`, activeFigure?.color);
      }
    } catch (e) {
      notify(tr("Ошибка экспорта: ") + (e.message || e), "error");
    }
  };

  const handleHeaderExport = useCallback(() => {
    handleConfirmExport(exportReadyRef.current.holes, exportReadyRef.current.splitOpts);
  }, [handleConfirmExport]);

  // Сохранение, смена вида и экспорт идут после применения: им нужен уже обновлённый проект.
  const [aiEffects, setAiEffects] = useState([]);
  useEffect(() => {
    if (!aiEffects.length) return;
    const effects = aiEffects;
    setAiEffects([]);
    (async () => {
      for (const effect of effects) {
        if (effect.type === "set_view") handleViewMode(effect.mode);
        if (effect.type === "export") await handleConfirmExport(exportReadyRef.current.holes, exportReadyRef.current.splitOpts, effect.format);
        if (effect.type === "save_template") {
          const { id, created_date, updated_date, created_by_id, ...rest } = effect.data;
          await base44.entities.Datasheet.create({ ...rest, name: effect.name, model: effect.name, is_template: true });
          await loadTemplates();
        }
      }
    })().catch((e) => notify(tr("Ошибка экспорта: ") + (e.message || e), "error"));
  }, [aiEffects]);

  // Режим рисования работает с независимыми объектами: выбранный объект
  // выделяется целиком, правки пишутся в него.
  // Ctrl+клик добавляет объект к выделению — так выбирается несколько контуров
  // и/или отрезков сразу.
  const selectDrawObject = useCallback((id, additive = false) => {
    // Выделение рамкой приходит списком: без Ctrl заменяет выделение, с Ctrl добавляет.
    if (Array.isArray(id)) {
      setDrawSelectedIds((prev) => (additive ? [...prev, ...id.filter((x) => !prev.includes(x))] : id));
      setDrawSelectedVertex(null);
      return;
    }
    if (!id) {
      if (!additive) setDrawSelectedIds([]);
      setDrawSelectedVertex(null);
      return;
    }
    setDrawSelectedIds((prev) => {
      if (!additive) return [id];
      return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
    });
    setDrawSelectedVertex(null);
  }, []);

  // Правка одного объекта не трогает остальные: соединённые концами отрезки
  // остаются отдельными строками, и клик выделяет ровно один отрезок.
  const updateDrawObject = useCallback((id, points, closed) => {
    setDrawObjects((prev) => prev.map((o) => (o.id === id ? { ...o, points: points.map((p) => ({ ...p })), closed: closed ?? o.closed } : o)));
  }, []);

  const addDrawObject = useCallback((points, closed, extra) => {
    const obj = makeDrawObject(points, { closed, ...(extra || {}) });
    setDrawObjects((prev) => [...prev, obj]);
    setDrawSelectedId(obj.id);
    setDrawSelectedVertex(null);
    return obj.id;
  }, []);

  const deleteDrawObject = useCallback((id) => {
    setDrawObjects((prev) => prev.filter((o) => o.id !== id));
    setDrawSelectedIds((prev) => prev.filter((x) => x !== id));
    setDrawSelectedVertex(null);
  }, []);

  const deleteSelectedObjects = useCallback(() => {
    setDrawObjects((prev) => prev.filter((o) => !drawSelectedIds.includes(o.id)));
    setDrawSelectedIds([]);
    setDrawSelectedVertex(null);
  }, [drawSelectedIds]);

  const toggleDrawObjectHidden = useCallback((id) => {
    setDrawObjects((prev) => prev.map((o) => (o.id === id ? { ...o, hidden: !o.hidden } : o)));
  }, []);

  const colorDrawObject = useCallback((id, color) => {
    setDrawObjects((prev) => prev.map((o) => (o.id === id ? { ...o, color } : o)));
  }, []);

  const clearDrawObjects = useCallback(async () => {
    if (!drawObjects.length) return;
    const ok = await confirmDialog({
      title: tr("Очистить весь рисунок?"),
      description: tr("Будут удалены все контуры и отрезки ({0}). Вернуть можно кнопкой «Отменить» (Ctrl+Z).", drawObjects.length),
      confirmText: tr("Очистить"),
      destructive: true,
    });
    if (!ok) return;
    setDrawObjects([]);
    setDrawSelectedId(null);
    setDrawSelectedVertex(null);
  }, [drawObjects.length]);

  const layoutDraft = buildLayoutDraft(drawObjects, drawSelectedIds);

  // Создать макет из выделения — он сразу сохраняется в автосохранённые.
  const handleCreateLayout = useCallback(async () => {
    const draft = buildLayoutDraft(drawObjects, drawSelectedIds);
    if (!draft) return;
    try {
      await base44.entities.Layout.create({
        name: tr("Макет {0}", layouts.length + 1),
        kind: draft.kind,
        polygons: draft.polygons,
      });
      await loadLayouts();
      notify(tr("Макет сохранён в «Автосохранённые»"), "success");
    } catch (e) {
      notify(tr("Не удалось сохранить макет: ") + (e.message || e), "error");
    }
  }, [drawObjects, drawSelectedIds, layouts.length, loadLayouts]);

  const handleLoadLayout = useCallback((layout) => {
    const next = {
      ...data,
      construction_type: "custom",
      custom_contour: { polygons: layout.polygons || [] },
      model: layout.name,
      name: layout.name,
      side_lengths: [],
      angles: [],
      filled: true,
    };
    setData(next);
    if (drawMode) {
      openAsDrawing(next);
      return;
    }
    setViewMode("model");
    setViewResetVersion((v) => v + 1);
    setCustomView(false);
  }, [data, setData, drawMode, openAsDrawing]);

  const handleDeleteLayout = useCallback(async (layout) => {
    if (!await confirmDialog({ title: tr("Удалить макет «{0}»?", layout.name), confirmText: tr("Удалить"), destructive: true })) return;
    try {
      await base44.entities.Layout.delete(layout.id);
      await loadLayouts();
    } catch (e) {
      notify(tr("Не удалось удалить макет: ") + (e.message || e), "error");
    }
  }, [loadLayouts]);

  // Экспорт из режима рисования: всё видимое уходит независимыми объектами.
  const exportDrawDxf = useCallback(() => {
    exportDrawObjects(drawObjects, `datasheet_${data.model || "draw"}.dxf`);
  }, [drawObjects, data.model]);

  const exportDrawPdf = useCallback(async () => {
    try {
      await exportDrawObjectsPdf(drawObjects, `datasheet_${data.model || "draw"}.pdf`);
    } catch (e) {
      notify(tr("Ошибка экспорта: ") + (e.message || e), "error");
    }
  }, [drawObjects, data.model]);

  // «Разделить на части»: построенные линии становятся отрезками рисунка, а всё,
  // что они пересекают, делится на части.
  const applySplitLines = useCallback((lines) => {
    if (!lines.length) return;
    const next = splitObjectsWithLines(drawObjects, lines);
    if (!next) return;
    setDrawObjects(next);
    setDrawSelectedIds([]);
    setDrawSelectedVertex(null);
  }, [drawObjects]);

  // Без выделения весь видимый рисунок делится как одно целое: одна линия по общему
  // габариту (а не по линии на каждый объект), веер — от самого крупного контура.
  const handleSplitAddLine = useCallback((axis, side) => {
    if (drawSelectedIds.length) {
      applySplitLines(splitTargets.map((o) => splitLineForBox(objectPolyline(o), axis, side)));
      return;
    }
    // Габарит — по деталям (замкнутым контурам); прежние линии деления выходят за
    // деталь и сдвигали бы новую линию.
    const closed = splitTargets.filter((o) => o.closed || o.ellipse);
    const all = (closed.length ? closed : splitTargets).flatMap((o) => objectPolyline(o));
    if (all.length) applySplitLines([splitLineForBox(all, axis, side)]);
  }, [splitTargets, drawSelectedIds, applySplitLines]);

  const handleSplitSymmetric = useCallback((mode, segments) => {
    const closed = splitTargets.filter((o) => o.closed || o.ellipse);
    const targets = drawSelectedIds.length
      ? closed
      : closed.slice().sort((a, b) => Math.abs(objectArea(b)) - Math.abs(objectArea(a))).slice(0, 1);
    applySplitLines(targets.flatMap((o) => symmetricCuts(objectPolyline(o), mode, segments)));
  }, [splitTargets, drawSelectedIds, applySplitLines]);

  // Соединённый отрезок можно снова разделить в выбранной вершине.
  const handleSplitDrawObject = useCallback(() => {
    const obj = drawObjects.find((o) => o.id === drawSelectedId);
    const parts = splitObjectAtVertex(obj, drawSelectedVertex);
    if (!parts) return;
    setDrawObjects((prev) => {
      const idx = prev.findIndex((o) => o.id === drawSelectedId);
      if (idx < 0) return prev;
      const next = prev.slice();
      next.splice(idx, 1, ...parts);
      return next;
    });
    setDrawSelectedId(parts[0].id);
    setDrawSelectedVertex(null);
  }, [drawObjects, drawSelectedId, drawSelectedVertex]);

  // «Применить к модели»: замкнутые контуры рисунка заменяют фигуры 3D-модели и
  // «Все DXF». Настройки профиля берутся у первой фигуры. После применения рисунок
  // считается совпадающим с моделью — при возврате в рисование он не пересобирается.
  const drawDeclinedRef = useRef(null);
  // Сколько фигур получится в модели из рисунка (замкнутые области).
  const drawRegionCount = useMemo(() => {
    if (!drawMode) return 0;
    try { return drawRegions(drawObjects).length; } catch { return 0; }
  }, [drawMode, drawObjects]);
  const drawChangedSinceSync = useCallback(() => {
    if (!drawObjects.length || drawObjects === drawSourceRef.current.objects || drawObjects === drawDeclinedRef.current) return false;
    return drawRegionCount > 0;
  }, [drawObjects, drawRegionCount]);

  const applyDrawingToModel = useCallback(() => {
    const base = figures[0] || makeFigure(EMPTY_DATA);
    const { figures: next } = drawingToFigures(drawObjects, {
      baseData: base.data, baseColor: base.color, makeFigure,
    });
    if (!next.length) {
      notify(tr("В рисунке нет замкнутых контуров — модель не изменена."), "info");
      return false;
    }
    setFigures(next);
    setActiveIndex(0);
    drawSourceRef.current = { figures: next, objects: drawObjects };
    drawDeclinedRef.current = null;
    notify(tr("Модель обновлена: фигур — {0}.", next.length), "success");
    return true;
  }, [figures, drawObjects]);

  const handleApplyDrawing = useCallback(async () => {
    const ok = await confirmDialog({
      title: tr("Применить рисунок к модели?"),
      description: tr("Фигуры 3D-модели и «Все DXF» будут заменены замкнутыми областями рисунка (фигур: {0}).", drawRegionCount),
      confirmText: tr("Применить"),
    });
    if (ok) applyDrawingToModel();
  }, [applyDrawingToModel, drawRegionCount]);

  // «Рисование» — такой же режим, как 3D-модель или все DXF: при входе макеты
  // раскладываются на независимые контуры и отрезки (переносы и повороты учтены),
  // дальше работа идёт только с ними — понятий «фигура» и «внутренний контур» нет.
  // Rəsm macetlərdən qurulur. Macetlər dəyişməyibsə əvvəlki rəsm olduğu kimi qalır;
  // dəyişibsə və rəsmdə öz düzəlişlər varsa, istifadəçidən soruşulur — rəsm səssizcə silinmir.
  const handleViewMode = useCallback(async (mode) => {
    // Выход из рисования с неприменёнными правками: спросить, переносить ли их в модель.
    if (viewMode === "draw" && mode !== "draw" && drawChangedSinceSync()) {
      const ok = await confirmDialog({
        title: tr("Применить изменения рисунка к модели?"),
        description: tr("Рисунок отличается от 3D-модели. Фигуры модели будут заменены замкнутыми областями рисунка (фигур: {0}).", drawRegionCount),
        confirmText: tr("Применить"),
        cancelText: tr("Оставить модель без изменений"),
      });
      if (ok) applyDrawingToModel();
      else drawDeclinedRef.current = drawObjects;
    }
    if (mode === "draw" && viewMode !== "draw") {
      const source = drawSourceRef.current;
      const edited = drawObjects.length > 0 && drawObjects !== source.objects;
      let rebuild = source.figures !== figures || !drawObjects.length;
      if (rebuild && edited) {
        rebuild = await confirmDialog({
          title: tr("Макеты изменились"),
          description: tr("Перестроить рисунок по текущим макетам? Правки в рисунке будут заменены (их можно вернуть кнопкой «Отменить»)."),
          confirmText: tr("Перестроить"),
          cancelText: tr("Оставить рисунок"),
        });
      }
      if (rebuild) {
        const objects = figuresToObjects(figures);
        drawSourceRef.current = { figures, objects };
        setDrawObjects(objects);
        setMeasurements([]);
      }
      setDrawSelectedId(null);
      setDrawSelectedVertex(null);
      setDrawTool(null);
      setShowDims(false);
      setCustomView(false);
      setViewResetVersion((v) => v + 1);
    }
    setViewMode(mode);
  }, [figures, drawObjects, viewMode, drawChangedSinceSync, applyDrawingToModel, drawRegionCount]);

  // Rəsmdə geri al / irəli al: hər dəyişiklik (trim, union, bölmə, təpə, silmə) bir addımdır.
  const drawHistoryRef = useRef({ past: [], future: [], last: null, skip: false });
  const [drawHistoryVersion, setDrawHistoryVersion] = useState(0);
  useEffect(() => {
    const h = drawHistoryRef.current;
    if (h.skip) {
      h.skip = false;
    } else if (h.last && h.last !== drawObjects) {
      h.past.push(h.last);
      if (h.past.length > 100) h.past.shift();
      h.future = [];
    }
    h.last = drawObjects;
    setDrawHistoryVersion((v) => v + 1);
  }, [drawObjects]);
  const undoDraw = useCallback(() => {
    const h = drawHistoryRef.current;
    if (!h.past.length) return;
    h.future.push(drawObjects);
    h.skip = true;
    setDrawObjects(h.past.pop());
    setDrawSelectedIds([]);
    setDrawSelectedVertex(null);
  }, [drawObjects]);
  const redoDraw = useCallback(() => {
    const h = drawHistoryRef.current;
    if (!h.future.length) return;
    h.past.push(drawObjects);
    h.skip = true;
    setDrawObjects(h.future.pop());
    setDrawSelectedIds([]);
    setDrawSelectedVertex(null);
  }, [drawObjects]);
  const canUndoDraw = drawHistoryVersion >= 0 && drawHistoryRef.current.past.length > 0;
  const canRedoDraw = drawHistoryVersion >= 0 && drawHistoryRef.current.future.length > 0;
  useEffect(() => {
    if (!drawMode) return;
    const handler = (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) { e.preventDefault(); undoDraw(); }
      else if ((key === "z" && e.shiftKey) || key === "y") { e.preventDefault(); redoDraw(); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [drawMode, undoDraw, redoDraw]);

  // ── Sənədlər ───────────────────────────────────────────────────────────────
  // Aktiv sənədin bütün vəziyyəti bir obyektdə: vərəqdən çıxanda saxlanılır.
  const captureDocument = () => ({
    figures, activeIndex, workPlane, viewMode, drawObjects, measurements, showDims,
    projectTemplateId, customView,
    drawHistory: drawHistoryRef.current,
    drawSource: drawSourceRef.current,
  });

  const blankDocument = (mode = viewMode) => ({
    figures: [makeFigure(EMPTY_DATA)], activeIndex: 0, workPlane: { ...DEFAULT_WORK_PLANE },
    viewMode: mode, drawObjects: [], measurements: [], showDims: false,
    projectTemplateId: null, customView: false,
    drawHistory: emptyDrawHistory(), drawSource: { figures: null, objects: null },
  });

  const restoreDocument = (snap) => {
    const history = snap.drawHistory || emptyDrawHistory();
    // Bərpa olunan rəsm geri al tarixçəsinə yeni addım kimi yazılmasın.
    history.skip = snap.drawObjects !== drawObjects;
    drawHistoryRef.current = history;
    drawSourceRef.current = snap.drawSource || { figures: null, objects: null };
    setFigures(snap.figures);
    setActiveIndex(snap.activeIndex || 0);
    setWorkPlane(snap.workPlane || { ...DEFAULT_WORK_PLANE });
    setViewMode(snap.viewMode || "model");
    setDrawObjects(snap.drawObjects || []);
    setMeasurements(snap.measurements || []);
    setShowDims(!!snap.showDims);
    setProjectTemplateId(snap.projectTemplateId ?? null);
    setCustomView(!!snap.customView);
    setDrawSelectedIds([]);
    setDrawSelectedVertex(null);
    setDrawTool(null);
    setReverseError("");
    setViewResetVersion((v) => v + 1);
  };

  // Aktiv sənəd saxlanılır, verilən sənəd açılır. `extra` — yeni yaranan sənəd.
  const activateDocument = (targetId, extra = null) => {
    const snap = extra?.id === targetId ? extra.snapshot : docs.find((d) => d.id === targetId)?.snapshot;
    if (!snap) return;
    const current = captureDocument();
    setDocs((prev) => (extra ? [...prev, extra] : prev).map((d) => {
      if (d.id === activeDocId) return { ...d, snapshot: current };
      if (d.id === targetId) return { ...d, snapshot: null };
      return d;
    }));
    restoreDocument(snap);
    setActiveDocId(targetId);
  };

  const newDocument = (snapshot = null, name = "") => {
    const id = Math.max(0, ...docs.map((d) => d.id)) + 1;
    const doc = { id, number: nextDocumentNumber(docs), name, snapshot: snapshot || blankDocument() };
    activateDocument(id, doc);
  };

  const selectDocument = (id) => {
    if (id === activeDocId) return;
    activateDocument(id);
  };

  const closeDocument = async (id) => {
    const doc = docs.find((d) => d.id === id);
    if (!doc) return;
    const state = id === activeDocId ? { figures, drawObjects } : doc.snapshot;
    if (!isDocumentEmpty(state)) {
      const ok = await confirmDialog({
        title: tr("Закрыть документ «{0}»?", docTitleOf(doc)),
        description: tr("Несохранённые изменения этого документа будут потеряны."),
        confirmText: tr("Закрыть"),
        destructive: true,
      });
      if (!ok) return;
    }
    // Son sənəd bağlananda yerinə boş sənəd açılır.
    if (docs.length === 1) {
      const fresh = { id: id + 1, number: 1, name: "", snapshot: null };
      restoreDocument(blankDocument());
      setDocs([fresh]);
      setActiveDocId(fresh.id);
      return;
    }
    if (id !== activeDocId) {
      setDocs((prev) => prev.filter((d) => d.id !== id));
      return;
    }
    const nextId = neighbourAfterClose(docs, id);
    const next = docs.find((d) => d.id === nextId);
    setDocs((prev) => prev.filter((d) => d.id !== id).map((d) => (d.id === nextId ? { ...d, snapshot: null } : d)));
    if (next?.snapshot) restoreDocument(next.snapshot);
    setActiveDocId(nextId);
  };

  const renameDocument = async (id) => {
    const doc = docs.find((d) => d.id === id);
    if (!doc) return;
    const name = await promptDialog({
      title: tr("Название документа"),
      defaultValue: docTitleOf(doc),
      confirmText: tr("Сохранить"),
    });
    if (name == null) return;
    setDocs((prev) => prev.map((d) => (d.id === id ? { ...d, name: name.trim() } : d)));
  };

  // Layihə və ya rəsm şablonu yeni sənəddə: vəziyyət birbaşa şablondan qurulur.
  const openTemplateInNewDocument = (t) => {
    const name = t.model || t.name || "";
    if (t?.project?.figures?.length) {
      const restored = t.project.figures.map((f) => {
        const fig = makeFigure(f.data);
        fig.transform = { offsetX: 0, offsetY: 0, angle: 0, ...(f.transform || {}) };
        fig.color = f.color ?? null;
        fig.exportState = { ...DEFAULT_EXPORT_STATE, ...(f.exportState || {}) };
        fig.isReverse = f.isReverse === true;
        return fig;
      });
      const snap = blankDocument();
      snap.figures = restored;
      snap.activeIndex = Math.min(Number(t.project.activeIndex) || 0, restored.length - 1);
      if (t.project.workPlane) snap.workPlane = t.project.workPlane;
      snap.projectTemplateId = t.id;
      if (drawMode) {
        snap.drawObjects = figuresToObjects(restored);
        snap.drawSource = { figures: restored, objects: snap.drawObjects };
      }
      newDocument(snap);
      notify(tr("Проект «{0}» открыт в новом документе", name), "success");
      return;
    }
    // Rəsm şablonu: həmişə rəsm rejimində açılır.
    const figure = makeFigure({ ...EMPTY_DATA, ...t });
    const snap = blankDocument("draw");
    snap.figures = [figure];
    snap.drawObjects = [
      ...figuresToObjects([{ data: t }]),
      ...segmentsToObjects(t?.draw_segments),
    ];
    newDocument(snap);
  };

  const docApiRef = useRef({});
  docApiRef.current = { newDocument: () => newDocument(), openTemplateInNewDocument };

  const docTitleOf = (doc) => {
    const state = doc.id === activeDocId ? { figures, activeIndex, projectTemplateId, drawObjects } : doc.snapshot;
    return documentTitle(doc, state, templates) || tr("Документ {0}", doc.number);
  };
  const docTabs = docs.map((doc) => ({
    id: doc.id,
    title: docTitleOf(doc),
  }));
  const documentTabs = (compact) => (
    <DocumentTabs
      compact={compact}
      docs={docTabs}
      activeId={activeDocId}
      onSelect={selectDocument}
      onClose={closeDocument}
      onNew={() => newDocument()}
      onRename={renameDocument}
    />
  );

  // Повторное нажатие на ту же пиктограмму выключает инструмент.
  // Активен всегда один инструмент: выбор нового выключает предыдущий
  // (панель «Разделить на части» — тоже инструмент).
  const handleSelectTool = (tool) => {
    setDrawTool((prev) => (prev === tool ? null : tool));
    setDrawSelectedVertex(null);
  };
  const splitPanelOpen = drawTool === "split";

  const changeOffsetScope = useCallback((scope) => {
    setDrawOffsetScope(scope);
  }, []);

  const addMeasurement = useCallback((p1, p2) => {
    setMeasurements((prev) => [...prev, { id: `m${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, p1, p2 }]);
  }, []);

  const deleteMeasurement = useCallback((id) => {
    setMeasurements((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const clearMeasurements = useCallback(() => setMeasurements([]), []);

  // «Обрезать» (CAD Trim): клик удаляет участок линии или дуги между ближайшими
  // точками пересечения с другими объектами.
  const handleTrimAt = useCallback((point, tol) => {
    setDrawObjects((prev) => trimAt(prev, point, tol) || prev);
    setDrawSelectedIds([]);
    setDrawSelectedVertex(null);
  }, []);

  // «Объединить» (Boolean Union): выделенные замкнутые контуры (без выделения — все
  // видимые) сливаются, внутренние линии исчезают.
  const handleUnionObjects = useCallback(() => {
    try {
      const result = unionDrawObjects(drawObjects, drawSelectedIds);
      if (!result) {
        notify(tr("Для объединения выделите минимум два замкнутых контура"), "info");
        return;
      }
      setDrawObjects(result.objects);
      setDrawSelectedIds(result.created.slice(0, 1));
      setDrawSelectedVertex(null);
    } catch (e) {
      notify(tr("Не удалось объединить контуры") + ": " + (e.message || e), "error");
    }
  }, [drawObjects, drawSelectedIds]);

  const handleDeleteVertex = () => {
    if (drawSelectedVertex == null || !drawSelectedId) return;
    const obj = drawObjects.find((o) => o.id === drawSelectedId);
    if (!obj) return;
    // У эллипса и окружности вершин нет — их форму задают оси и радиус.
    if (obj.ellipse || getFullCircle(obj.points)) return;
    updateDrawObject(drawSelectedId, obj.points.filter((_, i) => i !== drawSelectedVertex));
    setDrawSelectedVertex(null);
  };

  // Скругление угла инструментом: щелчок по вершине.
  const handleFilletAt = useCallback((id, index) => {
    const obj = drawObjects.find((o) => o.id === id);
    if (!obj) return;
    const pts = filletVertex(obj.points, obj.closed, index, filletRadius);
    if (!pts) {
      notify(tr("Этот угол нельзя скруглить: нужен угол между двумя прямыми рёбрами."), "error");
      return;
    }
    updateDrawObject(id, pts);
    setDrawSelectedIds([id]);
    setDrawSelectedVertex(null);
  }, [drawObjects, filletRadius, updateDrawObject]);

  const handleFilletAll = useCallback(() => {
    if (!drawSelectedIds.length) {
      notify(tr("Выберите объект, у которого нужно скруглить углы."), "error");
      return;
    }
    setDrawObjects((prev) => prev.map((o) => (drawSelectedIds.includes(o.id) && !o.ellipse
      ? { ...o, points: filletAll(o.points, o.closed, filletRadius) }
      : o)));
    setDrawSelectedVertex(null);
  }, [drawSelectedIds, filletRadius]);

  // Правка размера (сторона, угол, радиус, диаметр, полуось) любого объекта:
  // со щелчка по подписи на холсте или по значению в левой панели.
  const editObjectDimension = useCallback((id, kind, index, value) => {
    const obj = drawObjects.find((o) => o.id === id);
    if (!obj) return tr("Объект не найден");
    if (!(value > 0)) return tr("Введите положительное число");
    const pts = editDimension(obj, kind, index, value);
    if (!pts) {
      if (kind === "r") return tr("Радиус меньше половины хорды дуги");
      if (kind === "a") return tr("Угол меняется только между прямыми рёбрами");
      if (kind === "s") return tr("Длину дуги задайте её радиусом");
      return tr("Этот размер нельзя изменить");
    }
    updateDrawObject(id, pts);
    return null;
  }, [drawObjects, updateDrawObject]);

  const handleEditDimensionLabel = useCallback((key, value) => {
    const k = parseDimensionKey(key);
    return k ? editObjectDimension(k.id, k.kind, k.index, value) : tr("Этот размер нельзя изменить");
  }, [editObjectDimension]);

  // Выравнивание и распределение выделенных объектов (Ctrl+Z возвращает).
  const handleAlign = useCallback((mode, ref) => {
    const need = ref === "sheet" ? 1 : 2;
    if (drawSelectedIds.length < need) {
      notify(ref === "sheet" ? tr("Выделите объекты для выравнивания.") : tr("Выделите два и больше объектов (рамкой или с Ctrl) или выберите «листа»."), "error");
      return;
    }
    setDrawObjects((prev) => alignObjects(prev, drawSelectedIds, mode, ref, workPlane));
  }, [drawSelectedIds, workPlane]);

  const handleDistribute = useCallback((axis, gap) => {
    const need = gap === null ? 3 : 2;
    if (drawSelectedIds.length < need) {
      notify(gap === null ? tr("Для равных промежутков выделите три и больше объектов или задайте зазор.") : tr("Выделите два и больше объектов."), "error");
      return;
    }
    if (gap !== null && !Number.isFinite(gap)) {
      notify(tr("Зазор — число в мм."), "error");
      return;
    }
    setDrawObjects((prev) => distributeObjects(prev, drawSelectedIds, axis, gap));
  }, [drawSelectedIds]);

  const handleStraighten = useCallback((maxDeg) => {
    const ids = drawSelectedIds.length ? drawSelectedIds : drawObjects.filter((o) => !o.hidden).map((o) => o.id);
    const res = straightenObjects(drawObjects, ids, maxDeg);
    if (!res.count) {
      notify(tr("Перекошенных объектов (до {0}°) нет.", maxDeg));
      return;
    }
    setDrawObjects(res.objects);
    notify(tr("Выпрямлено объектов: {0}", res.count), "success");
  }, [drawObjects, drawSelectedIds]);

  // Поворот выделенных объектов на угол (против часовой) вокруг общего центра.
  const rotateSelectedObjects = useCallback((deg) => {
    if (!deg || !drawSelectedIds.length) return;
    const selected = drawObjects.filter((o) => drawSelectedIds.includes(o.id));
    const c = pointsCenter(selected.flatMap((o) => objectPolyline(o)));
    setDrawObjects((prev) => prev.map((o) => (drawSelectedIds.includes(o.id) ? { ...o, points: rotatePoints(o.points, c, deg) } : o)));
    setDrawSelectedVertex(null);
  }, [drawObjects, drawSelectedIds]);

  useEffect(() => {
    if (!drawMode) return;
    const handler = (e) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
      // Выбрана вершина — удаляется вершина; иначе — все выделенные объекты
      // (кликом или рамкой). Вернуть можно Ctrl+Z.
      if (drawSelectedVertex != null) {
        e.preventDefault();
        handleDeleteVertex();
      } else if (drawSelectedIds.length) {
        e.preventDefault();
        deleteSelectedObjects();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [drawMode, drawSelectedVertex, handleDeleteVertex, drawSelectedIds, deleteSelectedObjects]);

  const can = { delete: true, rename: true };

  return (
    <>
      <div className={isMobile ? "h-screen w-screen flex flex-col bg-zinc-100 overflow-hidden" : "hidden"}>
        {documentTabs(true)}
        <main className="flex-1 min-h-0 relative overflow-hidden bg-zinc-100">
          {reverseError && <div role="alert" className="absolute top-3 left-3 right-3 z-20 rounded-md border border-destructive bg-background p-3 text-xs text-destructive">{reverseError}</div>}
          {isMobile && activeTab ? (
            <div className="absolute left-0 right-0 top-0 z-10" style={{ bottom: '66vh' }}>
              <LayoutThumbnail figures={figures} workPlane={workPlane} activeIndex={activeIndex} />
            </div>
          ) : isMobile && (
            <ModelViewer3D
              interactionRef={interactionRef}
              onCustomViewChange={setCustomView}
              viewResetVersion={viewResetVersion}
              figures={figures}
              activeIndex={activeIndex}
              onSelectFigure={setActiveIndex}
              onUpdateTransform={updateTransform}
              onUpdateWorkPlane={updateWorkPlane}
              holes={vizData.holes}
              cutLines={vizData.cutLines}
              pieces={vizData.pieces || []}
              selectedPieces={vizData.selectedPieces || []}
              selectedLineIndex={vizData.selectedLineIndex}
              selectedLineAngle={vizData.selectedLineAngle}
              selectedLineLength={vizData.selectedLineLength}
              selectedPieceIndex={vizData.selectedPieceIndex}
              selectedPieceAngle={vizData.selectedPieceAngle}
              interactionMode={vizData.interactionMode}
              pieceTransforms={vizData.pieceTransforms}
              hiddenPieces={vizData.hiddenPieces || []}
              orthoMode={vizData.orthoMode}
              workPlane={workPlane}
              hideModel={hideModel}
              dxfScope={dxfScope}
              drawMode={drawMode}
              drawObjects={drawObjects}
              drawSelectedId={drawSelectedId}
              drawSelectedIds={drawSelectedIds}
              onSelectObject={selectDrawObject}
              onEditObject={updateDrawObject}
              onCreateObject={addDrawObject}
              onTrimAt={handleTrimAt}
              drawSelectedVertex={drawSelectedVertex}
              onSelectVertex={setDrawSelectedVertex}
              drawTool={drawTool}
              onToolChange={handleSelectTool}
              drawOffsetScope={drawOffsetScope}
              onOffsetScopeChange={changeOffsetScope}
              measurements={measurements}
              showDims={showDims}
              onAddMeasurement={addMeasurement}
              drawShapeOptions={drawShapeOptions}
              onFilletAt={handleFilletAt}
              onEditDimension={handleEditDimensionLabel}
            />
          )}
          {!activeTab && (
            <MobileToolRail
              activeTool={activeTool} setActiveTool={setActiveTool}
              interactionMode={interactionMode} setInteractionMode={setInteractionMode}
              es={activeFigure?.exportState || DEFAULT_EXPORT_STATE}
              set={(patch) => updateFigureExportState(activeIndex, patch)}
              data={data}
              splittable={splittable}
              copyCount={copyCount} setCopyCount={setCopyCount}
              copyStep={copyStep} setCopyStep={setCopyStep}
              copyDirX={copyDirX} setCopyDirX={setCopyDirX}
              copyDirY={copyDirY} setCopyDirY={setCopyDirY}
              interactionRef={interactionRef}
            />
          )}
          <div className="absolute top-3 left-1/2 -translate-x-1/2 text-[11px] text-zinc-500 pointer-events-none whitespace-nowrap">
            {(hideModel || data.view_angle === "top") ? tr("Перетащить фигуру · линии/детали") : tr("Поверните для вращения")}
          </div>
        </main>
        {!activeTab && (
          <MobileToolPanel
            activeTool={activeTool} setActiveTool={setActiveTool}
            interactionMode={interactionMode} setInteractionMode={setInteractionMode}
            es={activeFigure?.exportState || DEFAULT_EXPORT_STATE}
            set={(patch) => updateFigureExportState(activeIndex, patch)}
            data={data}
            splittable={splittable}
            copyCount={copyCount} setCopyCount={setCopyCount}
            copyStep={copyStep} setCopyStep={setCopyStep}
            copyDirX={copyDirX} setCopyDirX={setCopyDirX}
            copyDirY={copyDirY} setCopyDirY={setCopyDirY}
            interactionRef={interactionRef}
          />
        )}
        <MobileTabBar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          viewMode={viewMode}
          setViewMode={handleViewMode}
          onNew={handleNew}
          onSave={handleSave}
          saving={saving}
        />

        <MobileBottomSheet open={activeTab === 'work'} onClose={() => setActiveTab(null)} title={drawMode ? tr("Контуры и отрезки") : tr("Работа")}>
          <div className="space-y-4">
            {drawMode ? (
              <>
                <ContourObjectsList
                  objects={drawObjects}
                  selectedId={drawSelectedId}
                  selectedIds={drawSelectedIds}
                  onSelect={selectDrawObject}
                  onToggleHidden={toggleDrawObjectHidden}
                  onDelete={deleteDrawObject}
                  onColorChange={colorDrawObject}
                />
                <div className="border-t border-zinc-200 pt-3">
                  <ObjectDimensions
                    object={selectedDrawObject}
                    index={selectedDrawIndex}
                    selectedVertex={drawSelectedVertex}
                    onSplit={handleSplitDrawObject}
                    onRotate={rotateSelectedObjects}
                    onEditDimension={(kind, index, value) => editObjectDimension(selectedDrawObject?.id, kind, index, value)}
                  />
                </div>
                <div className="space-y-2 border-t border-zinc-200 pt-3">
                  <Button className="w-full gap-1.5" onClick={handleCreateLayout} disabled={!layoutDraft}>
                    <SquareIcon className="w-4 h-4" />
                    {tr("Создать макет")}
                  </Button>
                  <p className="text-[11px] leading-tight text-zinc-500">
                    {layoutDraft
                      ? (layoutDraft.kind === "ring" ? tr("Макет между контурами.") : tr("Заполненный макет по контуру."))
                      : tr("Выделите один замкнутый контур либо два — один внутри другого.")}
                  </p>
                  <Button variant="outline" className="w-full gap-1.5" onClick={handleApplyDrawing} disabled={!drawRegionCount} title={tr("Замкнутые контуры рисунка заменят фигуры 3D-модели и «Все DXF»")}>
                    <Box className="w-4 h-4" />
                    {tr("Применить к модели")}
                  </Button>
                  <p className="text-[11px] leading-tight text-zinc-500">
                    {drawRegionCount
                      ? tr("Замкнутых областей в рисунке: {0} — столько фигур будет в модели.", drawRegionCount)
                      : tr("В рисунке нет замкнутых областей.")}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <Button variant="outline" onClick={exportDrawDxf}>DXF</Button>
                    <Button onClick={exportDrawPdf}>PDF</Button>
                  </div>
                </div>
                <div className="border-t border-zinc-200 pt-3">
                  <GroupHeading count={layouts.length} className="mb-2">{tr("Автосохранённые")}</GroupHeading>
                  <LayoutList
                    layouts={layouts}
                    loading={layoutsLoading}
                    onLoad={handleLoadLayout}
                    onDelete={handleDeleteLayout}
                  />
                </div>
              </>
            ) : (
              <>
            <NestedFigureEditor
              figure={activeFigure}
              onUpdate={(patch) => updateTransform(activeIndex, patch)}
              onDelete={() => deleteFigure(activeIndex)}
            />
            <div className="pb-3 border-b border-zinc-200">
              <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-2">{tr("Рабочая плоскость, мм")}</div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">{tr("Ширина")}</Label>
                  <Input type="number" value={workPlane.width} onChange={(e) => setWorkPlane((p) => ({ ...p, width: Number(e.target.value) || 0 }))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">{tr("Высота")}</Label>
                  <Input type="number" value={workPlane.height} onChange={(e) => setWorkPlane((p) => ({ ...p, height: Number(e.target.value) || 0 }))} />
                </div>
              </div>
              <Button onClick={handleReverseAction} variant="outline" className="w-full mt-2 gap-1.5 border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 hover:text-amber-800">
                <FlipHorizontal2 className="w-4 h-4" />
                {tr("Реверс (негатив)")}
              </Button>
              <div className="grid grid-cols-2 gap-2 mt-2">
                <DxfImportDialog workPlane={workPlane} onImport={handleDxfImport} />
                <AutoNestDialog figures={figures} activeIndex={activeIndex} onApply={handleAutoNest} />
              </div>
            </div>
            <MechanicalParameterForm
              data={data}
              onChange={setData}
              figures={figures}
              activeIndex={activeIndex}
              onSelectFigure={setActiveIndex}
              onAddFigure={addFigure}
              onDeleteFigure={deleteFigure}
              onDuplicateFigure={duplicateFigure}
              customView={customView}
              onViewAngleChange={selectViewAngle}
            />
            <div className="border-t border-zinc-200 pt-3">
              <DxfExportPanel
                key={activeFigure?.id}
                data={data}
                onExport={handleConfirmExport}
                onExportReady={handleExportReady}
                onVizChange={setVizData}
                interactionRef={interactionRef}
                state={activeFigure?.exportState || DEFAULT_EXPORT_STATE}
                onChange={(patch) => updateFigureExportState(activeIndex, patch)}
                interactionMode={interactionMode}
                onInteractionModeChange={setInteractionMode}
                copyCount={copyCount}
                onCopyCountChange={setCopyCount}
                copyStep={copyStep}
                onCopyStepChange={setCopyStep}
                copyDirX={copyDirX}
                onCopyDirXChange={setCopyDirX}
                copyDirY={copyDirY}
                onCopyDirYChange={setCopyDirY}
                figureId={activeFigure?.id}
                workPlane={workPlane}
                figureTransform={activeFigure?.transform}
              />
            </div>
              </>
            )}
          </div>
        </MobileBottomSheet>

        <MobileBottomSheet open={activeTab === 'templates'} onClose={() => setActiveTab(null)} title={tr("Шаблоны")}>
          <div className="mb-4 flex items-center gap-2">
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setSettingsOpen(true)}>
              <Settings className="w-3.5 h-3.5" /> {tr("Настройки")}
            </Button>
            {languageSwitch}
            <Button size="sm" variant="outline" className="ml-auto gap-1.5 text-destructive" onClick={() => logout(true)}>
              <LogOut className="w-3.5 h-3.5" /> {tr("Выход")}
            </Button>
          </div>
          <div className="mb-4"><BuiltinTemplateList onLoad={(template) => { handleLoadBuiltin(template); setActiveTab(null); }} /></div>
          <TemplateList
            templates={templates}
            loading={loading}
            isAdmin={true}
            can={can}
            onLoad={handleLoadTemplate}
            onDelete={handleDelete}
            onDuplicate={handleDuplicate}
            onRename={handleRename}
          />
          <div className="mt-4 border-t border-zinc-200 pt-3">
            <GroupHeading count={layouts.length} className="mb-2">{tr("Автосохранённые")}</GroupHeading>
            <LayoutList
              layouts={layouts}
              loading={layoutsLoading}
              onLoad={handleLoadLayout}
              onDelete={handleDeleteLayout}
            />
          </div>
        </MobileBottomSheet>
      </div>

      <div className={isMobile ? "hidden" : "h-screen w-screen flex flex-col bg-zinc-100 overflow-hidden"}>
      <header className="shrink-0 border-b border-zinc-200 bg-white/90 backdrop-blur px-4 py-1.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <img src={appUrl("/ecolife-logo.png")} alt="Ecolife" className="h-8 w-auto" />
          <div className="border-l border-zinc-200 pl-3">
            <h1 className="text-base font-semibold leading-tight text-zinc-900">{tr("DXF Конструктор")}</h1>
            <p className="text-[11px] text-zinc-500 leading-tight">{tr("Модель · механические параметры")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <DropdownMenu open={viewMenuOpen} onOpenChange={setViewMenuOpen}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                className="gap-1.5 border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 hover:text-blue-800"
                title={tr("Режим отображения: 3D-модель или плоское DXF-превью")}
              >
                {viewMode === "draw" ? <Pencil className="w-4 h-4" /> : viewMode === "model" ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                {viewMode === "draw" ? tr("Рисование") : viewMode === "model" ? tr("3D модель") : viewMode === "all" ? tr("Все DXF") : viewMode === "pieces" ? tr("Только детали") : tr("DXF модели")}
                <ChevronDown className="w-3.5 h-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => handleViewMode("model")} className="gap-2">
                <Eye className="w-4 h-4" /> {tr("3D модель")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleViewMode("all")} className="gap-2">
                <EyeOff className="w-4 h-4" /> {tr("Все DXF")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleViewMode("active")} className="gap-2">
                <EyeOff className="w-4 h-4" /> {tr("DXF выбранной")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleViewMode("pieces")} className="gap-2">
                <EyeOff className="w-4 h-4" /> {tr("Только детали")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleViewMode("draw")} className="gap-2">
                <Pencil className="w-4 h-4" /> {tr("Рисование")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <AutoNestDialog figures={figures} activeIndex={activeIndex} onApply={handleAutoNest} />
          <DxfImportDialog workPlane={workPlane} onImport={handleDxfImport} />
          <Button onClick={handleNew} variant="outline" className="gap-1.5">
            <Plus className="w-4 h-4" />
            {tr("Новый")}
          </Button>
          <Button onClick={handleSave} disabled={saving} className="gap-1.5">
            <Save className="w-4 h-4" />
            {saving ? tr("Сохранение…") : tr("Сохранить")}
          </Button>

          <div className="h-6 w-px bg-zinc-200 mx-1" />
          {languageSwitch}

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-2 text-xs font-normal border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 h-9 px-2.5">
                <div className="w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center text-[10px] font-bold uppercase">
                  {user?.first_name ? user.first_name[0] : (user?.email ? user.email[0] : 'U')}
                </div>
                <span className="max-w-[120px] truncate font-medium text-zinc-700">{user?.full_name || user?.email || tr("Пользователь")}</span>
                <ChevronDown className="w-3 h-3 text-zinc-400" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <div className="px-3 py-2 border-b border-zinc-100">
                <p className="text-xs font-semibold text-zinc-800 truncate">{user?.full_name || tr("Пользователь")}</p>
                <p className="text-[11px] text-zinc-500 truncate">{user?.email}</p>
                <span className="inline-block mt-1 px-1.5 py-0.5 text-[10px] font-medium bg-emerald-50 text-emerald-700 rounded border border-emerald-200 capitalize">
                  {user?.role === "admin" ? tr("Администратор") : tr("Дизайнер")}
                </span>
              </div>
              {isSupabaseConfigured && user?.role === "admin" && (
                <DropdownMenuItem onClick={() => navigate("/users")} className="gap-2 cursor-pointer">
                  <Users className="w-4 h-4 text-zinc-600" />
                  {tr("Управление пользователями")}
                </DropdownMenuItem>
              )}
              {isSupabaseConfigured && (
                <DropdownMenuItem onClick={() => navigate("/register")} className="gap-2 cursor-pointer">
                  <Plus className="w-4 h-4 text-zinc-600" />
                  {tr("Добавить пользователя")}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onClick={() => setSettingsOpen(true)} className="gap-2 cursor-pointer">
                <Settings className="w-4 h-4 text-zinc-600" />
                {tr("Настройки")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => logout(true)} className="gap-2 text-destructive cursor-pointer">
                <LogOut className="w-4 h-4" />
                {tr("Выход")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      {documentTabs(false)}

      <div className="flex-1 flex min-h-0">
        <aside
          ref={leftPanelRef}
          style={leftWidth ? { width: leftWidth } : undefined}
          className="ui-panel relative shrink-0 border-r border-zinc-200 bg-white flex flex-col min-h-0"
        >
          <div
            role="separator"
            aria-orientation="vertical"
            title={tr("Потяните, чтобы изменить ширину панели. Двойной клик — исходная ширина")}
            onPointerDown={(e) => startPanelResize(e, leftPanelRef.current, setLeftWidth)}
            onDoubleClick={() => setLeftWidth(null)}
            className="absolute inset-y-0 -right-1 z-40 w-2 cursor-col-resize hover:bg-blue-400/40 active:bg-blue-500/50"
          />
          {drawMode ? (
            <>
              <div className="shrink-0 px-4 py-3 border-b border-zinc-200">
                <div className="flex items-baseline justify-between">
                  <h3 className="text-sm font-semibold text-zinc-900">{tr("Контуры и отрезки")}</h3>
                  <span className="text-[11px] text-zinc-400">{drawObjects.length}</span>
                </div>
                <p className="mt-1 text-[11px] leading-tight text-zinc-500">
                  {tr("Клик по объекту выделяет его целиком; соединённые концами отрезки сливаются в одну строку.")}
                </p>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto p-2">
                <ContourObjectsList
                  objects={drawObjects}
                  selectedId={drawSelectedId}
                  selectedIds={drawSelectedIds}
                  onSelect={selectDrawObject}
                  onToggleHidden={toggleDrawObjectHidden}
                  onDelete={deleteDrawObject}
                  onColorChange={colorDrawObject}
                />
              </div>
              <div className="shrink-0 border-t border-zinc-200 p-3">
                <ObjectDimensions
                  object={selectedDrawObject}
                  index={selectedDrawIndex}
                  selectedVertex={drawSelectedVertex}
                  onSplit={handleSplitDrawObject}
                  onRotate={rotateSelectedObjects}
                  onEditDimension={(kind, index, value) => editObjectDimension(selectedDrawObject?.id, kind, index, value)}
                />
              </div>
            </>
          ) : (
          <div className="ui-cards-scroll flex-1 min-h-0 overflow-y-auto p-3">
          <div className="ui-card mb-3 pb-3 border-b border-zinc-200">
            <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-2">{tr("Рабочая плоскость, мм")}</div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">{tr("Ширина")}</Label>
                <Input type="number" value={workPlane.width} onChange={(e) => setWorkPlane((p) => ({ ...p, width: Number(e.target.value) || 0 }))} />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] text-muted-foreground">{tr("Высота")}</Label>
                <Input type="number" value={workPlane.height} onChange={(e) => setWorkPlane((p) => ({ ...p, height: Number(e.target.value) || 0 }))} />
              </div>
            </div>
            <Button onClick={handleReverseAction} variant="outline" className="w-full mt-2 gap-1.5 border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 hover:text-amber-800">
              <FlipHorizontal2 className="w-4 h-4" />
              {tr("Реверс (негатив)")}
            </Button>
          </div>
          <div className="ui-card mb-3 pb-3 border-b border-zinc-200">
            <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-2">{tr("Цвет фигуры")} {activeIndex + 1}</div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => updateFigureColor(activeIndex, null)}
                className={`w-6 h-6 rounded-full border-2 ${activeFigure?.color == null ? "border-zinc-900 ring-2 ring-zinc-300" : "border-zinc-200"}`}
                style={{ background: "repeating-conic-gradient(#e5e7eb 0% 25%, #ffffff 0% 50%) 50% / 8px 8px" }}
                title={tr("Авто")}
              />
              {FIGURE_PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => updateFigureColor(activeIndex, c)}
                  className={`w-6 h-6 rounded-full border-2 ${activeFigure?.color === c ? "border-zinc-900 ring-2 ring-zinc-300" : "border-white"}`}
                  style={{ background: c }}
                  title={c}
                />
              ))}
              <input
                type="color"
                value={activeFigure?.color || "#8b95a6"}
                onChange={(e) => updateFigureColor(activeIndex, e.target.value)}
                className="w-7 h-7 rounded border border-zinc-300 cursor-pointer p-0 bg-white"
                title={tr("Свой цвет")}
              />
            </div>
          </div>
          <NestedFigureEditor
            figure={activeFigure}
            onUpdate={(patch) => updateTransform(activeIndex, patch)}
            onDelete={() => deleteFigure(activeIndex)}
          />
          <MechanicalParameterForm
            data={data}
            onChange={setData}
            figures={figures}
            activeIndex={activeIndex}
            onSelectFigure={setActiveIndex}
            onAddFigure={addFigure}
            onDeleteFigure={deleteFigure}
            onDuplicateFigure={duplicateFigure}
            customView={customView}
            onViewAngleChange={selectViewAngle}
          />
          </div>
          )}
          {!isMobile && <AiAssistant docked getContext={getAiContext} onApply={applyAiActions} onUndo={undoAiActions} />}
        </aside>

        <main className="flex-1 min-w-0 relative bg-zinc-100">
          {reverseError && <div role="alert" className="absolute top-3 left-3 right-3 z-20 rounded-md border border-destructive bg-background p-3 text-xs text-destructive">{reverseError}</div>}
          {!isMobile && (
            <ModelViewer3D
              interactionRef={interactionRef}
              onCustomViewChange={setCustomView}
              viewResetVersion={viewResetVersion}
              figures={figures}
              activeIndex={activeIndex}
              onSelectFigure={setActiveIndex}
              onUpdateTransform={updateTransform}
              onUpdateWorkPlane={updateWorkPlane}
              holes={vizData.holes}
              cutLines={vizData.cutLines}
              pieces={vizData.pieces || []}
              selectedPieces={vizData.selectedPieces || []}
              selectedLineIndex={vizData.selectedLineIndex}
              selectedLineAngle={vizData.selectedLineAngle}
              selectedLineLength={vizData.selectedLineLength}
              selectedPieceIndex={vizData.selectedPieceIndex}
              selectedPieceAngle={vizData.selectedPieceAngle}
              interactionMode={vizData.interactionMode}
              pieceTransforms={vizData.pieceTransforms}
              hiddenPieces={vizData.hiddenPieces || []}
              orthoMode={vizData.orthoMode}
              workPlane={workPlane}
              hideModel={hideModel}
              dxfScope={dxfScope}
              drawMode={drawMode}
              drawObjects={drawObjects}
              drawSelectedId={drawSelectedId}
              drawSelectedIds={drawSelectedIds}
              onSelectObject={selectDrawObject}
              onEditObject={updateDrawObject}
              onCreateObject={addDrawObject}
              onTrimAt={handleTrimAt}
              drawSelectedVertex={drawSelectedVertex}
              onSelectVertex={setDrawSelectedVertex}
              drawTool={drawTool}
              onToolChange={handleSelectTool}
              drawOffsetScope={drawOffsetScope}
              onOffsetScopeChange={changeOffsetScope}
              measurements={measurements}
              showDims={showDims}
              onAddMeasurement={addMeasurement}
              drawShapeOptions={drawShapeOptions}
              onFilletAt={handleFilletAt}
              onEditDimension={handleEditDimensionLabel}
            />
          )}
          {!drawMode && isEmptyProject && (
            <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
              <div className="pointer-events-auto w-[380px] max-w-[calc(100%-32px)] rounded-xl border border-zinc-200 bg-white/95 p-5 shadow-lg backdrop-blur">
                <h2 className="text-base font-semibold text-zinc-900">{tr("С чего начать")}</h2>
                <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                  {tr("Выберите готовую форму, нарисуйте контур или попросите AI-помощника слева. Импорт DXF/PLT — кнопка вверху.")}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {BUILTIN_TEMPLATES.filter((t) => ["rect", "square", "disc", "frame"].includes(t.id)).map((t) => (
                    <Button key={t.id} variant="outline" size="sm" className="h-auto whitespace-normal py-2 text-xs" onClick={() => handleLoadBuiltin(t)}>
                      {tr(t.label)}
                    </Button>
                  ))}
                </div>
                <Button className="mt-2 w-full gap-1.5" size="sm" onClick={() => handleViewMode("draw")}>
                  <Pencil className="h-3.5 w-3.5" /> {tr("Нарисовать контур")}
                </Button>
              </div>
            </div>
          )}
          {drawMode && (
            <>
              <ContourDrawToolbar
                drawTool={drawTool}
                onToolChange={handleSelectTool}
                onClear={clearDrawObjects}
                onDeleteObject={deleteSelectedObjects}
                hasSelection={drawSelectedIds.length > 0}
                shapeFrom={shapeFrom}
                onShapeFromChange={setShapeFrom}
                polygonSides={polygonSides}
                onPolygonSidesChange={setPolygonSides}
                filletRadius={filletRadius}
                onFilletRadiusChange={setFilletRadius}
                onFilletAll={handleFilletAll}
                onAlign={handleAlign}
                onDistribute={handleDistribute}
                onStraighten={handleStraighten}
                drawOffsetScope={drawOffsetScope}
                onOffsetScopeChange={changeOffsetScope}
                onUnion={handleUnionObjects}
                onUndo={undoDraw}
                onRedo={redoDraw}
                canUndo={canUndoDraw}
                canRedo={canRedoDraw}
                position={toolbarPos}
                onMove={setToolbarPos}
                showDims={showDims}
                onToggleDims={() => setShowDims((v) => !v)}
              />
              {splitPanelOpen && (
                <DrawSplitPanel
                  anchor={toolbarPos}
                  onClose={() => handleSelectTool("split")}
                  vertexCount={splitVertexCount}
                  onAddLine={handleSplitAddLine}
                  onApplySymmetric={handleSplitSymmetric}
                />
              )}
              {(drawTool === "measure" || measurements.length > 0) && (
                <MeasurePanel
                  measurements={measurements}
                  onDelete={deleteMeasurement}
                  onClear={clearMeasurements}
                />
              )}
            </>
          )}
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 text-[11px] text-zinc-500 pointer-events-none">
            {drawMode
              ? tr("Вид сверху · ЛКМ — выделить или изменить · значение размера можно перетащить")
              : (hideModel || data.view_angle === "top") ? tr("ЛКМ — перетащить фигуру · линии/детали · ПКМ — вращение вида") : tr("Перетащите мышью для вращения модели")}
          </div>
        </main>

        <aside className="ui-panel shrink-0 border-l border-zinc-200 bg-white overflow-y-auto">
          <div className="ui-card p-3 border-b border-zinc-200">
            {drawMode ? (
              <div className="space-y-2">
                <Button
                  className="w-full gap-1.5"
                  onClick={handleCreateLayout}
                  disabled={!layoutDraft}
                  title={tr("Выделите один замкнутый контур или два — один внутри другого")}
                >
                  <SquareIcon className="w-4 h-4" />
                  {tr("Создать макет")}
                </Button>
                <p className="text-[11px] leading-tight text-zinc-500">
                  {layoutDraft
                    ? (layoutDraft.kind === "ring"
                      ? tr("Макет между контурами: заполнится область между внешним и внутренним.")
                      : tr("Заполненный макет по выделенному замкнутому контуру."))
                    : tr("Выделите один замкнутый контур либо два — один внутри другого.")}
                </p>
                <Button variant="outline" className="w-full gap-1.5" onClick={handleApplyDrawing} disabled={!drawRegionCount} title={tr("Замкнутые контуры рисунка заменят фигуры 3D-модели и «Все DXF»")}>
                  <Box className="w-4 h-4" />
                  {tr("Применить к модели")}
                </Button>
                <p className="text-[11px] leading-tight text-zinc-500">
                  {drawRegionCount
                    ? tr("Замкнутых областей в рисунке: {0} — столько фигур будет в модели.", drawRegionCount)
                    : tr("В рисунке нет замкнутых областей.")}
                </p>
                <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground pt-1">{tr("Экспорт всего видимого")}</div>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" onClick={exportDrawDxf}>DXF</Button>
                  <Button onClick={exportDrawPdf}>PDF</Button>
                </div>
                <p className="text-[11px] leading-tight text-zinc-500">
                  {tr("В файл уходят все видимые контуры и отрезки как независимые объекты.")}
                </p>
              </div>
            ) : (
            <DxfExportPanel
              key={activeFigure?.id}
              data={data}
              onExport={handleConfirmExport}
              onVizChange={setVizData}
              interactionRef={interactionRef}
              state={activeFigure?.exportState || DEFAULT_EXPORT_STATE}
              onChange={(patch) => updateFigureExportState(activeIndex, patch)}
              interactionMode={interactionMode}
              onInteractionModeChange={setInteractionMode}
              copyCount={copyCount}
              onCopyCountChange={setCopyCount}
              copyStep={copyStep}
              onCopyStepChange={setCopyStep}
              copyDirX={copyDirX}
              onCopyDirXChange={setCopyDirX}
              copyDirY={copyDirY}
              onCopyDirYChange={setCopyDirY}
              figureId={activeFigure?.id}
              workPlane={workPlane}
              figureTransform={activeFigure?.transform}
            />
            )}
          </div>
          <div className="ui-card p-3 border-t border-zinc-200">
            <GroupHeading count={layouts.length} className="mb-2">{tr("Автосохранённые")}</GroupHeading>
            <LayoutList
              layouts={layouts}
              loading={layoutsLoading}
              onLoad={handleLoadLayout}
              onDelete={handleDeleteLayout}
            />
          </div>
          <div className="ui-card p-3">
            <GroupHeading className="mb-2">{tr("Готовые шаблоны")}</GroupHeading>
            <BuiltinTemplateList onLoad={handleLoadBuiltin} />
          </div>
          <div className="ui-card p-3">
            <GroupHeading count={templates.length} className="mb-2">{tr("Шаблоны")}</GroupHeading>
            <TemplateList
              templates={templates}
              loading={loading}
              isAdmin={true}
              can={can}
              onLoad={handleLoadTemplate}
              onDelete={handleDelete}
              onDuplicate={handleDuplicate}
              onRename={handleRename}
            />
          </div>
        </aside>
      </div>
    </div>
    <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} onLanguageChange={changeLanguage} />
    {isMobile && <AiAssistant getContext={getAiContext} onApply={applyAiActions} onUndo={undoAiActions} />}
    </>
  );
}