import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { DEFAULT_FIGURE_COLOR, FIGURE_PALETTE } from "@/lib/figureColors";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/AuthContext";
import { isSupabaseConfigured } from "@/lib/supabase";
import { base44 } from "@/api/base44Client";
import BookTrash from "@/components/datasheet/BookTrash";
import { Button } from "@/components/ui/button";
import { Disc, Save, Plus, EyeOff, Eye, ChevronDown, FlipHorizontal2, FlipHorizontal, Users, LogOut, Settings, Undo2, Redo2, Paintbrush, FoldVertical, Puzzle, CircleDot, Flame, X, Highlighter, Layers, Box } from "lucide-react";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import MechanicalParameterForm from "@/components/datasheet/MechanicalParameterForm";
import ModelViewer3D from "@/components/datasheet/ModelViewer3D";
import DxfExportPanel from "@/components/datasheet/DxfExportPanel";
import TemplateList from "@/components/datasheet/TemplateList";
import { piecesToFigures } from "@/lib/detachPieces";
import { buildDrawDxf, buildDxf, exportDxf, exportDxfMulti, exportDrawObjects, exportsAllFigures } from "@/lib/exportDxf";
import { importCadFile } from "@/lib/importDwg";
import { validSheetColor } from "@/lib/sheetColors";
import { SITE, SITE_COLOR } from "@/lib/siteStage";
import { insertAt, loadStashed, stashImages, takeStashed } from "@/lib/imageStash";
import { DXF_TEMPLATE_LIMIT, builtinDxfTemplates, readTemplateDxf, templateFigureData } from "@/lib/dxfTemplates";
import { buildPltDraw, exportPlt, exportPltMulti, savePltFile } from "@/lib/exportPlt";
import { exportDimensionsPdf, exportDimensionsPdfMulti, exportDrawObjectsPdf } from "@/lib/exportDimensionsPdf";
import { dimensionLabels } from "@/lib/measureLabels";
import { collectFiles } from "@/lib/fileOut";
import ExportMenu from "@/components/datasheet/ExportMenu";
import { DEFAULT_EXPORT_STATE } from "@/components/datasheet/DxfExportPanel";
import { createReverseContour, figureOffPlane, figureOnPlane } from '@/lib/reverseContour';
import DxfImportDialog, { readPicture } from '@/components/datasheet/DxfImportDialog';
import NestPanel from '@/components/datasheet/NestPanel';
import CutToolsPanel from '@/components/datasheet/CutToolsPanel';
import { applyBridgeFlags, figureCenter, mirroredCopy, nestMarksFor, nestStatistics, sheetsUse } from '@/lib/nestFill';
import { runNestTask, cancelNestTask } from '@/lib/nestRunner';
import { figureRegions } from '@/lib/reverseContour';
import { NEST_WARN_COUNT } from '@/lib/autoNest';
import NestedFigureEditor from '@/components/datasheet/NestedFigureEditor';
import { useIsMobile } from '@/hooks/use-mobile';
import MobileBottomSheet from '@/components/datasheet/MobileBottomSheet';
import { hubReady, inHub, openHubSwitcher } from '@/lib/hub';
import MobileTopBar from '@/components/datasheet/MobileTopBar';
import ScreenPen from '@/components/datasheet/ScreenPen';
import AddFigureMenu from '@/components/datasheet/AddFigureMenu';
import MobileToolBar from '@/components/datasheet/MobileToolBar';
import MobilePlaneSize from '@/components/datasheet/MobilePlaneSize';
import LayoutThumbnail from '@/components/datasheet/LayoutThumbnail';
import { getSplittablePolygon, pointInPolygon } from '@/lib/dxfSplit';
import { getFullCircle, edgePathPoints } from '@/lib/contourArcs';
import { copyObjectsWithStep, figuresToObjects, makeDrawObject, moveObjects, objectBounds, splitObjectAtVertex, objectPolyline, objectArea, isCircleObject, offsetRegionObjects } from '@/lib/drawObjects';
import { editDimension, filletAll, unfilletAll, filletVertex, parseDimensionKey, pointsCenter, rotatePoints } from '@/lib/drawShapes';
import { bgAiInfo, bgBox, bgCalibrate, bgsForSave, fitBackground, makeBgId, validBg, validBgList } from "@/lib/bgImage";
import { makeNoteId, validNotes } from "@/lib/sheetNotes";
import { validTexts, textPlanPoint, makeTextId, clampTextSize, figureToPlan, textsToSaved, textsFromSaved, isNumberText, textPlanAngle } from "@/lib/sheetTexts";
import SheetNotes from "@/components/datasheet/SheetNotes";
import CanvasContextMenu from "@/components/datasheet/CanvasContextMenu";
import { mirrorFigure, mirrorDrawObjects } from "@/lib/mirrorFigure";
import { figureOverlaps } from "@/lib/overlaps";
import WorkPlaneSize from "@/components/datasheet/WorkPlaneSize";
import { splitByWorkspace, flattenWorkspaces, nextWorkspaceName, regionsFromRings, DEFAULT_WS_NAME, tableRow, putOnTable, takeOffTable } from "@/lib/workspaces";
import { ViewAngleSelect } from "@/components/datasheet/ConstructionShapeEditor";
import { readDefaultPlane, validPlane } from "@/lib/planeSizes";
import { BOOK_FILE_EXT, bookToFile, downloadText } from "@/lib/bookFile";
import MoveCopyPanel from "@/components/datasheet/MoveCopyPanel";
import BackgroundImagePanel from "@/components/datasheet/BackgroundImagePanel";
import { alignObjects, distributeObjects, groupBox, scaleObjects, straightenObjects } from '@/lib/drawAlign';
import { segmentsToObjects, objectsToSegments } from '@/lib/drawSegments';
import { drawingToFigures, drawRegions } from '@/lib/drawToModel';
import { figureLinkObjects, syncLinkedFigures, figureAsCustom, PARAM_ROUNDING, objectsToPolygons, polygonToContour } from '@/lib/dxfLink';
import { objectsInfo } from '@/lib/objectInfo';
import { figureFillState, setFigureFill } from '@/lib/figureFill';
import { shapeEditFields, rebuildShape, truncArcInfo, shapeSource, ringFillInfo } from '@/lib/startShapes';
import { computeFigureExport } from '@/lib/figureExport';
import PropertiesPanel from '@/components/datasheet/PropertiesPanel';
import { scaleObjects as scaleDrawObjects, resizeObjects } from '@/lib/drawAlign';
import { trimAt } from '@/lib/drawTrim';
import { unionDrawObjects } from '@/lib/shapeUnion';
import { closeAndSmoothPaths, openEnds, gapObjects, simplifyPoints } from '@/lib/drawCloseSmooth';
import { removeOverlaps } from '@/lib/drawDedupe';
import { CUT_TOOLS, paintObject, setToolPrefs, validOrder } from '@/lib/cutTools';

// Расстояние от точки до отрезка (мм).
const segDist = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
import { splitObjectsWithLines, splitLineForBox, symmetricCuts } from '@/lib/drawDividers';
import DrawSplitPanel from '@/components/datasheet/DrawSplitPanel';
import ContourObjectsList from '@/components/datasheet/ContourObjectsList';
import ObjectDimensions from '@/components/datasheet/ObjectDimensions';
import { useStoredState } from '@/hooks/use-stored-state';
import ContourDrawToolbar from '@/components/datasheet/ContourDrawToolbar';
import MeasurePanel from '@/components/datasheet/MeasurePanel';
import LibrarySection from "@/components/datasheet/library/LibrarySection";
import RibModelsList from "@/components/datasheet/RibModelsList";
import AiAssistant from "@/components/datasheet/AiAssistant";
import SheetTabs from "@/components/datasheet/SheetTabs";
import StartShapes from "@/components/datasheet/StartShapes";
import RibFormDialog from "@/components/datasheet/RibFormDialog";
import BendDialog from "@/components/datasheet/BendDialog";
import ToolHint from "@/components/datasheet/ToolHint";
import BuiltinTemplateList from "@/components/datasheet/BuiltinTemplateList";
import { applyActions, buildAiContext } from "@/lib/aiActions";
import SettingsDialog from "@/components/datasheet/SettingsDialog";
import { appUrl } from "@/lib/appUrl";
import { LANGUAGES, getLanguage, setLanguage, tr } from "@/lib/i18n";
import { choiceDialog, confirmDialog, notify, promptDialog } from "@/lib/dialogs";
import { placeBeside, placeBox, placeNear, unionBounds, figureBounds } from "@/lib/placement";
import { packRibs, RIB_FORMS, spreadLabelSpots } from "@/lib/ribForm";
import { jointLabelSpots, labelPlace, placeAtSpot } from "@/lib/jointLabels";
import { assignFigNos, needsFigNo, maxFigNo, labelText, labelFlagsOf } from "@/lib/figNo";
import { pieceGroups } from "@/lib/pieceGroups";
import { nestOnSheets, nestSheetName, redoPlan, nestAtOf, movedByHand, denserOrSame, MAX_EXTRA_SHEETS } from "@/lib/nestSheets";
import { encodeMesh } from "@/lib/meshSlice";
import { getMesh } from "@/lib/meshStore";
import { ChevronLeft, ChevronsUpDown, ChevronRight, Pencil, Copy, Scissors, ClipboardPaste, Group, Ungroup, SendToBack, BringToFront, FilePlus2, BookPlus, Eraser, Loader2, AlertCircle, CheckCircle2, Trash2 } from 'lucide-react';
import { evalNumber } from "@/lib/calc";
import { getPreviewData, holeOutline, holeShapeOf, holeParams as holeParamsOf, edgeNotchHoles, generateHoles } from "@/lib/dxfHoles";
import { notchOf, plainData } from "@/lib/edgeNotches";
import { circleContour as holeCircleContour, tessellateContour } from "@/lib/contourArcs";
import { defaultThickness, figureThickness, rememberThickness } from "@/lib/thickness";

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

// Фигура/шаблон/импорт открываются в модели; из «2D модель» режим не меняется
// (иначе пропадает панель инструментов).
const keep2d = (v) => (v === "all" ? "all" : "model");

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
  // Новая фигура — сразу с толщиной листа (для 3D), если её не задали.
  const thickness_mm = Number(data?.thickness_mm) > 0 ? Number(data.thickness_mm) : defaultThickness();
  return { id: ++figureSeq, data: { ...data, thickness_mm }, transform: { offsetX: 0, offsetY: 0, angle: 0 }, color: null, exportState: { ...DEFAULT_EXPORT_STATE } };
}

const LEFT_MIN = 260;
const LEFT_MAX = 760;

// Ширина боковых панелей меняется перетаскиванием их внутренней границы
// (dir = 1 — левая панель, граница справа; dir = -1 — правая, граница слева).
function startPanelResize(e, panel, setWidth, dir = 1) {
  if (e.button !== 0 || !panel) return;
  e.preventDefault();
  const startX = e.clientX;
  const startWidth = panel.getBoundingClientRect().width;
  // Центру (холсту) остаётся не меньше 360 px.
  const others = [...document.querySelectorAll("aside.ui-panel")].filter((x) => x !== panel).reduce((a, x) => a + x.getBoundingClientRect().width, 0);
  const max = Math.min(LEFT_MAX, window.innerWidth - others - 360);
  const move = (ev) => setWidth(Math.round(Math.min(Math.max(startWidth + dir * (ev.clientX - startX), LEFT_MIN), Math.max(LEFT_MIN, max))));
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


const DRAW_GROUP = "Рисование";

// Смена языка перезагружает страницу: проект на это время кладётся в sessionStorage
// и сразу восстанавливается, поэтому работа не теряется.
const LANGUAGE_CARRY_KEY = "dxf.languageCarry";

// Открытая работа (книги, листы, всё на них) пишется в браузер после каждого
// действия и восстанавливается при следующем открытии страницы.
const WORKSPACE_KEY = "dxf.workspace.v1";

function takeLanguageCarry() {
  try {
    const raw = sessionStorage.getItem(LANGUAGE_CARRY_KEY);
    sessionStorage.removeItem(LANGUAGE_CARRY_KEY);
    return parseCarry(raw);
  } catch {
    return null;
  }
}

function takeWorkspace() {
  try {
    return parseCarry(localStorage.getItem(WORKSPACE_KEY));
  } catch {
    return null;
  }
}

// Запись рабочего места; не влезло (картинки) — без картинок, чтобы остальное сохранилось.
function putWorkspace(full) {
  const ws = stashImages(full).ws || full;
  try {
    localStorage.setItem(WORKSPACE_KEY, JSON.stringify(ws));
    return true;
  } catch {
    try {
      const lite = { ...ws, bgImages: [], sheets: (ws.sheets || []).map((x) => (x.project ? { ...x, project: { ...x.project, bgImages: undefined } } : x)) };
      localStorage.setItem(WORKSPACE_KEY, JSON.stringify(lite));
      return true;
    } catch {
      return false;
    }
  }
}

function parseCarry(raw) {
  try {
    if (!raw) return null;
    // Большие картинки лежат в IndexedDB: метки вынимаются, картинки вернутся после загрузки.
    const { ws: carry, wanted } = takeStashed(JSON.parse(raw) || {});
    if (!Array.isArray(carry?.figures) || !carry.figures.length) return null;
    const figures = restoreFigures(carry.figures);
    return {
      figures,
      activeIndex: Math.min(Math.max(Number(carry.activeIndex) || 0, 0), figures.length - 1),
      workPlane: carry.workPlane?.width > 0 && carry.workPlane?.height > 0 ? carry.workPlane : null,
      viewMode: VIEW_MODE_OF(carry.viewMode),
      drawObjects: Array.isArray(carry.drawObjects) ? carry.drawObjects : [],
      drawSynced: carry.drawSynced === true,
      projectTemplateId: carry.projectTemplateId ?? null,
      sheets: Array.isArray(carry.sheets) ? carry.sheets : null,
      books: Array.isArray(carry.books) ? carry.books : null,
      workspaces: Array.isArray(carry.workspaces) ? carry.workspaces : null,
      activeWorkspaceId: carry.activeWorkspaceId ?? null,
      activeSheetId: carry.activeSheetId ?? null,
      bgImages: validBgList(carry.bgImages, carry.bgImage),
      notes: validNotes(carry.notes),
      texts: textsFromSaved(validTexts(carry.texts), figures),
      pendingImages: wanted,
    };
  } catch {
    return null;
  }
}

// В шаблоны и книги картинки уходят, пока их общий размер на листе в этом лимите
// (книга целиком — до ~90 МБ на сервере).
const BG_SAVE_LIMIT = 30 * 1024 * 1024;
// Метка в системном буфере: Ctrl+V вставляет скопированные здесь фигуры, а не картинку.
const CLIP_MARK = "dxf-constructor:clipboard";

// Вкладки: каждая — отдельный проект. Неактивная вкладка хранит снимок
// состояния (snap); активная живёт в обычных состояниях страницы.
const BOOK_GROUP = "Книги";
let sheetSeq = 0;
const makeSheetId = () => `s${Date.now().toString(36)}_${++sheetSeq}`;
// Режимы вида: 3D, все DXF, рисование. Прежние «DXF выбранной» и «Только
// детали» убраны (2026-12-05) — сохранённые листы с ними открываются в «2D модель».
const VIEW_MODES = ["model", "all", "draw"];
const VIEW_MODE_OF = (m) => (VIEW_MODES.includes(m) ? m : m === "active" || m === "pieces" ? "all" : "model");

function restoreFigures(list = []) {
  return list.map((f) => {
    const fig = makeFigure(f.data);
    fig.transform = { offsetX: 0, offsetY: 0, angle: 0, ...(f.transform || {}) };
    fig.color = f.color ?? null;
    fig.exportState = { ...DEFAULT_EXPORT_STATE, ...(f.exportState || {}) };
    fig.isReverse = f.isReverse === true;
    // Номер фигуры (вечное клеймо): в старых данных его нет — 0 (не нумеруются);
    // null — фигура сохранена до получения номера (получит при появлении контура).
    fig.figNo = f.figNo === null ? undefined : Number(f.figNo) > 0 ? Math.floor(Number(f.figNo)) : 0;
    if (f.label) fig.label = f.label;
    if (f.nestFrame) fig.nestFrame = true;
    if (f.mirrored) fig.mirrored = true;
    // Раскрой: ключ исходной детали и её копии (номера фигур при загрузке новые —
    // связь восстанавливается по ключу, linkNestSources).
    if (f.nestKey) fig.nestKey = f.nestKey;
    if (f.nest?.g) { fig.nestingGroup = f.nest.g; fig.nestSourceKey = f.nest.k || null; fig.nestSourceId = null; if (f.nest.at) fig.nestAt = f.nest.at; if (f.nest.b != null) fig.nestBase = f.nest.b; }
      if (f.group) fig.group = f.group;
    // Связь детали с 3D-конструктором («Форма из панелей»): набор, ключ детали и параметры — переживают перезагрузку и смену листа.
    if (f.ribSet) { fig.ribSet = f.ribSet; fig.ribKey = f.ribKey || null; fig.ribMeta = f.ribMeta || null; }
    // Общая фигура вне листов: видна во всех макетах и листах (looseBase — центр макета в ряду).
    if (f.loose) { fig.loose = true; fig.looseBase = Number(f.looseBase) || 0; }
    return fig;
  });
}

// keepLoose — пометка «общая» сохраняется только для открытого рабочего места; копии — обычные фигуры.
// keepNest — связь копий раскроя с исходными деталями (рабочее место и книги, не шаблоны и буфер).
const serializeFigures = (figures = [], keepLoose = false, keepNest = false) => figures.map((f) => ({
  data: f.data, transform: f.transform, color: f.color ?? null, exportState: f.exportState, isReverse: f.isReverse === true, ...(f.nestFrame ? { nestFrame: true } : {}), ...(f.group ? { group: f.group } : {}),
  figNo: f.figNo === undefined ? null : f.figNo, ...(f.label ? { label: f.label } : {}), ...(f.mirrored ? { mirrored: true } : {}),
  ...(keepNest && f.nestKey ? { nestKey: f.nestKey } : {}),
  ...(keepNest && f.nestingGroup ? { nest: { g: f.nestingGroup, k: f.nestSourceKey || null, ...(f.nestAt ? { at: f.nestAt } : {}), ...(f.nestBase != null ? { b: f.nestBase } : {}) } } : {}),
  ...(f.ribSet ? { ribSet: f.ribSet, ribKey: f.ribKey || null, ribMeta: f.ribMeta || null } : {}),
  ...(keepLoose && f.loose ? { loose: true, looseBase: f.looseBase || 0 } : {}),
}));

const MOBILE_MAX_SHEETS = 10; // телефон: сколько листов хранить
const isEmptyFigures = (figures = []) => figures.every((f) => f.data.construction_type === "custom" && !(f.data.custom_contour?.polygons || []).length);

// Сохранённый проект вкладки (книга, шаблон, смена языка) → снимок вкладки.
function snapFromProject(p, fallbackPlane) {
  const figures = Array.isArray(p?.figures) && p.figures.length ? restoreFigures(p.figures) : [makeFigure(EMPTY_DATA)];
  const drawObjects = Array.isArray(p?.drawObjects) ? p.drawObjects : [];
  const viewMode = VIEW_MODE_OF(p?.viewMode);
  return {
    figures,
    activeIndex: Math.min(Math.max(Number(p?.activeIndex) || 0, 0), figures.length - 1),
    workPlane: p?.workPlane?.width > 0 && p?.workPlane?.height > 0 ? p.workPlane : fallbackPlane,
    viewMode: viewMode === "draw" && !drawObjects.length ? "model" : viewMode,
    drawObjects,
    drawSource: { figures: null, objects: null },
    projectTemplateId: p?.projectTemplateId ?? null,
    measurements: [],
    bgImages: validBgList(p?.bgImages, p?.bgImage),
    notes: validNotes(p?.notes),
    texts: textsFromSaved(validTexts(p?.texts), figures),
  };
}

const projectFromSnap = (snap) => ({
  figures: serializeFigures(snap.figures, false, true),
  activeIndex: snap.activeIndex,
  workPlane: snap.workPlane,
  viewMode: snap.viewMode,
  ...(snap.drawObjects?.length ? { drawObjects: snap.drawObjects } : {}),
  ...(() => {
    const list = bgsForSave(snap.bgImages, BG_SAVE_LIMIT);
    return list.length ? { bgImages: list } : {};
  })(),
  ...(snap.notes?.length ? { notes: snap.notes } : {}),
  ...(snap.texts?.length ? { texts: textsToSaved(snap.texts, snap.figures) } : {}),
});

// Книги и листы из сохранения (рабочего места или области) → состояния страницы.
const readBooks = (list = []) => list.filter((x) => x && x.id).map((x) => ({ id: x.id, name: x.name || tr("Книга {0}", 1), auto: x.auto === true, templateId: x.templateId ?? null, ...(Number(x.figSeq) > 0 ? { figSeq: Math.floor(Number(x.figSeq)) } : {}) }));
const readSheets = (list = [], books = []) => {
  const bookIds = new Set(books.map((x) => x.id));
  return list.filter((x) => x && x.id && bookIds.has(x.bookId)).map((x) => ({
    id: x.id, bookId: x.bookId, name: x.name || tr("Лист {0}", 1), auto: x.auto === true, color: validSheetColor(x.color), ...(Number(x.table) > 0 ? { table: Number(x.table) } : {}), ...(x.nestOf ? { nestOf: x.nestOf } : {}),
    snap: x.project ? snapFromProject(x.project, readDefaultPlane()) : null,
  }));
};
// Область: книги и листы (по умолчанию — одна пустая книга с листом).
const readScope = (w) => {
  let books = readBooks(w.books);
  let sheets = readSheets(w.sheets, books);
  if (!books.length || !sheets.length) {
    const book = { id: makeSheetId(), name: tr("Книга {0}", 1), auto: true, templateId: null };
    books = [book];
    sheets = [{ id: makeSheetId(), bookId: book.id, name: tr("Лист {0}", 1), auto: true, snap: null }];
  }
  return { books, sheets, activeSheetId: sheets.some((x) => x.id === w.activeSheetId) ? w.activeSheetId : sheets[0].id, last: {}, sheetNum: sheets.length, bookNum: books.length };
};

// → промис: true — проект (и большие картинки в IndexedDB) сохранён.
function putLanguageCarry(project) {
  const st = stashImages(project);
  try {
    sessionStorage.setItem(LANGUAGE_CARRY_KEY, JSON.stringify(st.ws || project));
    return st.ready.then((ok) => ok || !st.ws);
  } catch {
    return Promise.resolve(false);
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
  const [carry] = useState(() => takeLanguageCarry() || takeWorkspace());
  const [figures, setFigures] = useState(() => carry?.figures || [makeFigure(EMPTY_DATA)]);
  const [activeIndex, setActiveIndex] = useState(() => carry?.activeIndex || 0);
  const [templates, setTemplates] = useState([]);
  // В правой панели — только книги; прежние одиночные шаблоны остаются в базе.
  const bookTemplates = useMemo(() => templates.filter((t) => t.book), [templates]);
  // Bir neçə fiqurlu layihə bütöv şablon kimi saxlanılır; yüklənmiş layihənin id-si.
  const [projectTemplateId, setProjectTemplateId] = useState(() => carry?.projectTemplateId ?? null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [vizData, setVizData] = useState({ holes: [], cutLines: [] });
  const [workPlane, setWorkPlane] = useState(() => carry?.workPlane || readDefaultPlane());
  const [viewMode, setViewMode] = useState(() => carry?.viewMode || "model"); // "model" | "all" | "draw"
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
  // Рисунок листа. В «2D модель» инструменты рисования работают со своим слоем
  // (linkObjects): контуры фигур как объекты рисунка, правки сразу уходят в фигуры.
  const [rawDrawObjects, setRawDrawObjects] = useState(() => carry?.drawObjects || []);
  const [linkObjects, setLinkObjects] = useState(null);
  const linked = linkObjects !== null;
  const drawObjects = linked ? linkObjects : rawDrawObjects;
  // Незамкнутые линии рисунка листа видны и вне «Рисования» (импорт: профили, надписи).
  const underlayObjects = useMemo(() => (linked ? null : gapObjects(rawDrawObjects.filter((o) => !o.closed && !o.ellipse))), [linked, rawDrawObjects]);
  const linkedRef = useRef(false);
  linkedRef.current = linked;
  const setDrawObjects = useCallback((v) => (linkedRef.current ? setLinkObjects : setRawDrawObjects)(v), []);
  // Вкладки внизу экрана в два уровня: книги, под ними — вкладки выбранной книги.
  // «Новый» открывает новую вкладку в текущей книге, старая остаётся.
  // Рабочие области: у каждой свои книги и листы. Открытая область — в состояниях
  // ниже (stash: null), остальные — снимком (stash).
  const [wsInit] = useState(() => {
    const { list, activeId } = splitByWorkspace({ books: carry?.books || [], sheets: carry?.sheets || [], workspaces: carry?.workspaces, activeWorkspaceId: carry?.activeWorkspaceId });
    const active = list.find((w) => w.id === activeId);
    const own = readScope({ ...active, activeSheetId: active.activeSheetId ?? carry?.activeSheetId ?? null });
    const items = list.map((w, i) => ({ id: w.id, name: w.name || (`${DEFAULT_WS_NAME} ${i + 1}`), stash: w.id === activeId ? null : readScope(w), ...(w.collapsed && w.id !== activeId ? { collapsed: true } : {}) }));
    return { items, activeId, own };
  });
  const [workspaces, setWorkspaces] = useState(wsInit.items);
  const [activeWsId, setActiveWsId] = useState(wsInit.activeId);
  const [books, setBooks] = useState(wsInit.own.books);
  const [sheets, setSheets] = useState(wsInit.own.sheets);
  const [activeSheetId, setActiveSheetId] = useState(wsInit.own.activeSheetId);
  const currentSheetId = sheets.some((x) => x.id === activeSheetId) ? activeSheetId : sheets[0].id;
  const currentBookId = sheets.find((x) => x.id === currentSheetId)?.bookId || books[0].id;
  const [selectedSheetIds, setSelectedSheetIds] = useState([]);
  const sheetNumberRef = useRef(sheets.length);
  const bookNumberRef = useRef(books.length);
  // Последняя открытая вкладка каждой книги: к ней возвращает щелчок по книге.
  const bookLastSheetRef = useRef({});
  bookLastSheetRef.current[currentBookId] = currentSheetId;
  // Номер фигуры (вечное клеймо) — сквозной по книге: наибольший выданный номер
  // книги помнится (удалённая фигура не отдаёт номер) и пишется в сохранённую книгу.
  const figSeqRef = useRef({});
  const figNoByIdRef = useRef(new Map());
  const bookSeqField = (book, saved) => {
    const n = Math.max(Number(book?.figSeq) || 0, Number(saved) || 0, figSeqRef.current[book?.id] || 0);
    return n > 0 ? { figSeq: n } : {};
  };
  useEffect(() => {
    const empty = (f) => isEmptyFigures([f]);
    if (!figures.some((f) => needsFigNo(f, empty))) return;
    const others = sheets.filter((x) => x.bookId === currentBookId && x.id !== currentSheetId).flatMap((x) => x.snap?.figures || []);
    const floor = Math.max(figSeqRef.current[currentBookId] || 0, Number(books.find((b) => b.id === currentBookId)?.figSeq) || 0, maxFigNo(others));
    const nums = assignFigNos(figures, floor, empty);
    if (!nums.size) return;
    const top = Math.max(...nums.values());
    figSeqRef.current[currentBookId] = Math.max(figSeqRef.current[currentBookId] || 0, top);
    for (const [id, n] of nums) figNoByIdRef.current.set(id, n);
    setFigures((prev) => prev.map((f) => (nums.has(f.id) && f.figNo === undefined ? { ...f, figNo: nums.get(f.id) } : f)));
    setBooks((prev) => prev.map((b) => (b.id === currentBookId && (Number(b.figSeq) || 0) < top ? { ...b, figSeq: top } : b)));
  }, [figures]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const [paintTool, setPaintTool] = useStoredState("dxf.paintTool", "t1", (v) => v === null || typeof v === "string");
  const [toolLayers, setToolLayers] = useStoredState("dxf.toolLayers", {}, (v) => v && typeof v === "object" && !Array.isArray(v));
  const [shapeFrom, setShapeFrom] = useStoredState("dxf.shapeFrom", "corner", (v) => v === "corner" || v === "center");
  const [polygonSides, setPolygonSides] = useStoredState("dxf.polygonSides", 6, (v) => Number.isInteger(v) && v >= 3 && v <= 64);
  const [filletRadius, setFilletRadius] = useStoredState("dxf.filletRadius", 20, (v) => typeof v === "number" && v > 0);
  const drawShapeOptions = useMemo(() => ({ from: shapeFrom, sides: polygonSides }), [shapeFrom, polygonSides]);
  const [mobileToolbarPos, setMobileToolbarPos] = useStoredState("dxf.drawToolbarPosMobile", { x: 6, y: 6 },
    (v) => v && Number.isFinite(v.x) && Number.isFinite(v.y));
  const aiOpenRef = useRef(null);
  const [toolbarPos, setToolbarPos] = useStoredState("dxf.drawToolbarPos", { x: 12, y: 12 },
    (v) => v && Number.isFinite(v.x) && Number.isFinite(v.y));
  // Боковые панели можно скрыть (вкладки «‹ ›» у краёв листа); выбор запоминается.
  const [leftHidden, setLeftHidden] = useStoredState("dxf.leftHidden", false, (v) => typeof v === "boolean");
  const [rightHidden, setRightHidden] = useStoredState("dxf.rightHidden", false, (v) => typeof v === "boolean");
  const [leftWidth, setLeftWidth] = useStoredState("dxf.leftPanelWidth", null,
    (v) => v === null || (Number.isFinite(v) && v >= LEFT_MIN && v <= LEFT_MAX));
  // Измерения и включённые размеры — вспомогательные пометки режима рисования.
  const [measurements, setMeasurements] = useState([]);
  // Ctrl+Z отменяет последнее действие: размер (линейка) или правку рисунка/модели —
  // что было позже (время последнего размера и последней правки).
  // История размеров для Ctrl+Z: { at, prev } — список до каждой правки.
  const measureAtRef = useRef([]);
  const measurementsRef = useRef([]);
  measurementsRef.current = measurements;
  const [selMeasureId, setSelMeasureId] = useState(null);
  // «Размеры»: убранные надписи (повторное включение возвращает все).
  const [hiddenDims, setHiddenDims] = useState([]);
  const lastEditAtRef = useRef(0);
  const [showDims, setShowDims] = useState(false);
  // «Размеры»: по умолчанию — только выделенный контур; «Все» — все контуры сразу.
  const [dimsMode, setDimsMode] = useStoredState("dxf.dimsMode2", "click", (v) => v === "all" || v === "click");
  const dimIdsRef = useRef(null);
  // Картинка-подложка вкладки (src/lib/bgImage.js), её выделение и масштаб по двум точкам.
  // Несколько картинок на листе; выделена одна — её правит панель справа внизу.
  const [bgImages, setBgImages] = useState(() => carry?.bgImages || []);
  // Свежие книги/вкладки для обработчиков, которые ждут диалог (удаление книги).
  const booksRef = useRef(null);
  const sheetsRef = useRef(null);
  booksRef.current = books;
  sheetsRef.current = sheets;
  const removeSheetsRef = useRef(() => {});
  // Большие картинки рабочего места возвращаются из IndexedDB после загрузки.
  const imagesPendingRef = useRef((carry?.pendingImages || []).length > 0);
  useEffect(() => {
    const wanted = carry?.pendingImages || [];
    if (!wanted.length) return;
    loadStashed([...new Set(wanted.map((w) => w.bg.stash))]).then((found) => {
      const back = wanted
        .map((w) => ({ ...w, bg: validBg({ ...w.bg, src: found[w.bg.stash], stash: undefined }) }))
        .filter((w) => w.bg);
      const current = back.filter((w) => w.sheetId == null);
      if (current.length) setBgImages((list) => insertAt(list, current));
      const bySheet = new Map();
      back.filter((w) => w.sheetId != null).forEach((w) => bySheet.set(w.sheetId, [...(bySheet.get(w.sheetId) || []), w]));
      if (bySheet.size) {
        const fill = (list) => list.map((x) => (bySheet.has(x.id) && x.snap ? { ...x, snap: { ...x.snap, bgImages: insertAt(x.snap.bgImages, bySheet.get(x.id)) } } : x));
        setSheets(fill);
        setWorkspaces((all) => all.map((w) => (w.stash ? { ...w, stash: { ...w.stash, sheets: fill(w.stash.sheets) } } : w)));
      }
      if (back.length < wanted.length) notify(tr("Часть картинок не восстановилась. Откройте книгу заново из «Книги»."), "error");
    }).catch(() => {
      notify(tr("Часть картинок не восстановилась. Откройте книгу заново из «Книги»."), "error");
    }).finally(() => { imagesPendingRef.current = false; });
   
  }, []);
  const [bgSelectedId, setBgSelectedId] = useState(null);
  const bgImage = bgImages.find((b) => b.id === bgSelectedId) || null;
  // Примечания листа: текстовые поля поверх чертежа (src/lib/sheetNotes.js).
  const [notes, setNotes] = useState(() => carry?.notes || []);
  // Надписи на листе (инструмент «Текст»).
  const [texts, setTexts] = useState(() => carry?.texts || []);
  const [textTool, setTextTool] = useState(false);
  const [penOpen, setPenOpen] = useState(false);
  // Листы, где «С чего начать» закрыли (щелчок мимо меню) — показываем пустой лист.
  const [startHidden, setStartHidden] = useState({});
  const [bgCalibrating, setBgCalibrating] = useState(false);
  const aiRequestRef = useRef(null);

  const isMobile = useIsMobile();
  useEffect(hubReady, []);
  const leftPanelRef = useRef(null);
  const rightPanelRef = useRef(null);
  const [rightWidth, setRightWidth] = useStoredState("dxf.rightPanelWidth", null,
    (v) => v === null || (Number.isFinite(v) && v >= LEFT_MIN && v <= LEFT_MAX));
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

  // Несколько выделенных фигур модели (id); пусто — выделена только активная.
  const [figSelIds, setFigSelIds] = useState([]);
  // «Ничего не выделено»: щелчок мимо фигур или только что созданные детали.
  // Активная фигура остаётся (её настройки видны), но окна «Отверстия» и
  // «Шип-паз» не применяют к ней изменения, а просят выбрать фигуру.
  // Хранится id активной фигуры на момент снятия выделения: смена активной
  // (новая фигура, щелчок по другой) сама снимает это состояние.
  const [noSelId, setNoSelId] = useState(null);
  // Сгруппированные фигуры (f.group) выделяются только вместе — пока группу не разгруппируют.
  const selectedFigureIndices = (() => {
    let ids = figSelIds.filter((id) => figures.some((f) => f.id === id));
    if (ids.length <= 1) ids = figures[activeIndex] ? [figures[activeIndex].id] : [];
    const groups = new Set(figures.filter((f) => f.group && ids.includes(f.id)).map((f) => f.group));
    return figures.map((f, i) => (ids.includes(f.id) || (f.group && groups.has(f.group)) ? i : -1)).filter((i) => i >= 0);
  })();
  const selectedFigureIdList = selectedFigureIndices.map((i) => figures[i].id);
  // Для экспорта «Только выделенное»: модель — выделенные фигуры, рисунок — объекты.
  const nothingSelected = !!noSelId && !figSelIds.length && figures[activeIndex]?.id === noSelId;
  const modelSelection = { count: selectedFigureIndices.length, total: figures.length, explicit: selectedFigureIndices.length > 1 };
  // mode: single — только она; toggle — Ctrl; keep — активной, выделение не трогать; clear.
  // Группа (f.group): щелчок по любой фигуре группы выделяет всю группу.
  const withGroups = (ids) => {
    const groups = new Set(figures.filter((f) => ids.includes(f.id) && f.group).map((f) => f.group));
    if (!groups.size) return ids;
    return [...new Set([...ids, ...figures.filter((f) => groups.has(f.group)).map((f) => f.id)])];
  };
  const pickFigure = (fi, mode = "single") => {
    if (mode === "clear") { setFigSelIds([]); setNoSelId(figures[activeIndex]?.id ?? null); return; }
    setNoSelId(null);
    const id = figures[fi]?.id;
    if (!id) return;
    const grp = withGroups([id]);
    if (mode === "toggle") {
      const cur = selectedFigureIdList;
      const next = cur.includes(id) ? cur.filter((x) => !grp.includes(x)) : [...new Set([...cur, ...grp])];
      setFigSelIds(next.length > 1 ? next : []);
      const activeId = cur.includes(id) ? next[next.length - 1] : id;
      const ai = figures.findIndex((f) => f.id === activeId);
      if (ai >= 0) setActiveIndex(ai);
      return;
    }
    if (mode !== "keep") setFigSelIds(grp.length > 1 ? grp : []);
    setActiveIndex(fi);
  };
  // Группировать / разгруппировать выделенные фигуры (Ctrl+G / Ctrl+Shift+G).
  const canGroup = selectedFigureIndices.length > 1 && !(new Set(selectedFigureIndices.map((i) => figures[i].group)).size === 1 && figures[selectedFigureIndices[0]].group);
  // Разделённая фигура (детали деления) — тоже «группа»: разгруппировать = детали отдельными фигурами.
  const detachRef = useRef(null);
  const [detachAvail, setDetachAvail] = useState(false);
  const splitUngroup = selectedFigureIndices.length === 1 && detachAvail && !!figures[activeIndex]?.exportState?.split;
  // Отверстия при создании сгруппированы с фигурой (es.holesFree — разгруппированы):
  // одна фигура с отверстиями — Ctrl+Shift+G освобождает отверстия, Ctrl+G — снова группирует.
  const holeFig = selectedFigureIndices.length <= 1 && !figures[activeIndex]?.group && figures[activeIndex]?.exportState?.addHoles ? figures[activeIndex] : null;
  const holesUngroup = !!holeFig && !holeFig.exportState.holesFree;
  const holesGroup = !!holeFig && !!holeFig.exportState.holesFree;
  const setHolesFree = (free) => {
    const id = holeFig?.id;
    if (!id) return;
    setFigures((prev) => prev.map((f) => (f.id === id ? { ...f, exportState: { ...(f.exportState || {}), holesFree: free } } : f)));
    notify(free ? tr("Отверстия разгруппированы — их можно двигать по одному") : tr("Отверстия сгруппированы с фигурой"), "success");
  };
  // Фигура из нескольких частей (после «Объединить»): «Разгруппировать» — каждая часть отдельной фигурой.
  const multiPart = (f) => {
    if (f?.group || f?.data?.construction_type !== "custom") return false;
    const pg = f.data.custom_contour?.polygons || [];
    return pg.length > 1 || (!!f.data.combined && pg.some((p) => (p.holes || []).length));
  };
  const figCanUngroup = splitUngroup || selectedFigureIndices.some((i) => figures[i]?.group || multiPart(figures[i])) || holesUngroup;
  const figCanGroupAny = canGroup || holesGroup;
  const figGroupSelected = () => {
    if (selectedFigureIndices.length < 2) { if (holesGroup) setHolesFree(false); return; }
    const g = `g${Date.now().toString(36)}`;
    const ids = new Set(selectedFigureIdList);
    setFigures((prev) => prev.map((f) => (ids.has(f.id) ? { ...f, group: g } : f)));
    notify(tr("Сгруппировано фигур: {0}", ids.size), "success");
  };
  // Порядок наложения: фигура в начале списка — на заднем плане, в конце — на
  // переднем (рисуется поверх и первой ловит щелчок). Выделение не меняется.
  const orderSelected = (toBack) => {
    if (drawMode) {
      const ids = new Set(drawSelectedIds);
      if (!ids.size) return;
      setDrawObjects((prev) => {
        const sel = prev.filter((o) => ids.has(o.id)), rest = prev.filter((o) => !ids.has(o.id));
        return toBack ? [...sel, ...rest] : [...rest, ...sel];
      });
      return;
    }
    const ids = new Set(selectedFigureIdList);
    if (!ids.size) return;
    const activeId = figures[activeIndex]?.id;
    const sel = figures.filter((f) => ids.has(f.id)), rest = figures.filter((f) => !ids.has(f.id));
    const next = toBack ? [...sel, ...rest] : [...rest, ...sel];
    setFigures(next);
    const ai = next.findIndex((f) => f.id === activeId);
    if (ai >= 0) setActiveIndex(ai);
    notify(toBack ? tr("На задний план: {0}", ids.size) : tr("На передний план: {0}", ids.size), "success");
  };
  const figUngroupSelected = () => {
    const multi = selectedFigureIndices.map((i) => figures[i]).filter(multiPart);
    if (multi.length && !selectedFigureIndices.some((i) => figures[i]?.group)) {
      const ids = new Set(multi.map((f) => f.id));
      const out = [];
      let made = 0;
      for (const f of figures) {
        if (!ids.has(f.id)) { out.push(f); continue; }
        // Собранная «Объединить» — каждый контур (и вырез) отдельной фигурой.
        const links = figureLinkObjects([f]);
        const regions = f.data.combined
          ? links.filter((o) => o.closed || o.ellipse).flatMap((o) => objectsToPolygons([o]))
          : objectsToPolygons(links);
        if (regions.length < 2) { out.push(f); continue; }
        regions.forEach((rg, i) => {
          const c = polygonToContour(rg);
          // Части объединения — снова обычные фигуры без имени «Объединение».
          const { combined: _c, ...rest } = f.data;
          const base = f.data.combined ? { ...rest, model: "", name: "" } : rest;
          const data = { ...base, construction_type: "custom", custom_contour: c.custom_contour, side_lengths: [], angles: [] };
          out.push(i === 0 ? { ...f, data, transform: c.transform } : { ...makeFigure(data), color: f.color || null, exportState: f.exportState, transform: c.transform });
          made++;
        });
      }
      setFigures(out);
      notify(tr("Разгруппировано: частей {0}", made), "success");
      return;
    }
    if (splitUngroup && !selectedFigureIndices.some((i) => figures[i]?.group)) { detachRef.current?.(); return; }
    if (holesUngroup && !selectedFigureIndices.some((i) => figures[i]?.group)) { setHolesFree(true); return; }
    const ids = new Set(selectedFigureIdList);
    setFigures((prev) => prev.map((f) => {
      if (!ids.has(f.id) || !f.group) return f;
      const { group: _g, ...rest } = f;
      return rest;
    }));
    notify(tr("Группа разгруппирована"), "success");
  };
  const groupKeyRef = useRef(null);
  // «Рисование»: группы контуров (o.group). Группировать — вместе выделяются,
  // двигаются и копируются; Разгруппировать — каждый контур свободен.
  const drawSelObjs = drawMode ? drawObjects.filter((o) => drawSelectedIds.includes(o.id)) : [];
  const drawCanGroup = drawSelObjs.length > 1 && !(drawSelObjs[0].group && drawSelObjs.every((o) => o.group === drawSelObjs[0].group));
  const drawCanUngroup = drawSelObjs.some((o) => o.group);
  const drawGroupSelected = () => {
    if (!drawCanGroup) return;
    const g = `d${Date.now().toString(36)}`;
    const ids = new Set(drawSelectedIds);
    setDrawObjects((prev) => prev.map((o) => (ids.has(o.id) ? { ...o, group: g } : o)));
    notify(tr("Сгруппировано контуров: {0}", ids.size), "success");
  };
  const drawUngroupSelected = () => {
    const groups = new Set(drawSelObjs.map((o) => o.group).filter(Boolean));
    if (!groups.size) return;
    setDrawObjects((prev) => prev.map((o) => {
      if (!o.group || !groups.has(o.group)) return o;
      const { group: _g, ...rest } = o;
      return rest;
    }));
    notify(tr("Группа разгруппирована"), "success");
  };
  const canGroupAny = drawMode ? drawCanGroup : figCanGroupAny;
  const canUngroup = drawMode ? drawCanUngroup : figCanUngroup;
  const groupSelected = drawMode ? drawGroupSelected : figGroupSelected;
  const ungroupSelected = drawMode ? drawUngroupSelected : figUngroupSelected;
  groupKeyRef.current = (shift) => { if (shift) { if (canUngroup) ungroupSelected(); } else if (canGroupAny) groupSelected(); };
  // Детали деления → отдельные фигуры (на месте фигуры, все выделены).
  // numbers — номер каждой детали (против часовой стрелки) или null: номер
  // ставится надписью листа, закреплённой на детали (в экспорт не идёт).
  const detachPieces = (pieces, numbers = null, numOpts = {}) => {
    const src = figures[activeIndex];
    if (!src) return;
    const list = piecesToFigures(pieces, src.transform, { keepDrills: true });
    if (list.length < 2) return;
    const base = src.data?.model || src.data?.name || tr("Деталь");
    const made = list.map((it, i) => {
      const nf = makeFigure({ ...src.data, construction_type: "custom", custom_contour: it.contour, side_lengths: [], angles: [], filled: true, shape_src: undefined, bends: undefined, model: `${base} · ${i + 1}` });
      nf.transform = it.transform;
      nf.color = src.color ?? null;
      nf.exportState = { ...DEFAULT_EXPORT_STATE, splitHold: true, ...(it.drills && it.drills.length ? { fixedHoles: it.drills } : {}), ...(it.joints ? { pieceJoints: it.joints } : {}) };
      // Номер фигуры переходит всем деталям (у старой фигуры его нет — 0); части метки
      // детали запоминаются — по ним «Заполнить» собирает метку копий.
      nf.figNo = src.figNo > 0 ? src.figNo : 0;
      if (numbers && list.length === pieces.length) {
        const pf = numOpts.parts || { serial: true, group: !!numOpts.groups };
        nf.label = { serial: numbers[i] || null, group: numOpts.groups?.[i] || null, parts: ["fig", "serial", "group"].filter((k) => pf[k]) };
      }
      return nf;
    });
    setFigures((prev) => {
      const at = prev.findIndex((f) => f.id === src.id);
      if (at < 0) return prev;
      const figs = prev.slice();
      figs.splice(at, 1, ...made);
      return figs;
    });
    setActiveIndex(Math.max(0, figures.findIndex((f) => f.id === src.id)));
    // Детали — отдельные фигуры: после деления ничего не выделено, отверстия
    // и прочее задаются для выбранной детали (или нескольких с Ctrl).
    setFigSelIds([]);
    setNoSelId(made[0].id);
    if (numbers && list.length === pieces.length) {
      const ang = ((Number(src.transform?.angle) || 0) * Math.PI) / 180;
      const cos = Math.cos(ang), sin = Math.sin(ang);
      const ox = Number(src.transform?.offsetX) || 0, oy = Number(src.transform?.offsetY) || 0;
      const toSheet = (p) => ({ x: p.x * cos - p.y * sin + ox, y: p.x * sin + p.y * cos + oy });
      const sheetOf = (pts) => (pts || []).map(toSheet);
      // Метка детали: «25-3-1» (фигура-порядковый-группа) — только включённые части.
      const flagsOf = numOpts.parts || { serial: true, group: !!numOpts.groups };
      const numText = (i) => labelText({ fig: src.figNo, serial: numbers[i], group: numOpts.groups?.[i] }, flagsOf);
      const spots = spreadLabelSpots(pieces.map((p) => ({ outer: sheetOf(p.points), holes: (p.innerHoles || []).map(sheetOf) })), numOpts.edge ?? 10, numOpts.scale ?? 1);
      // Номер у стыка (на отступе «от края» от линии реза), а не где попало.
      // Отверстия детали: номер на них не ложится.
      const drillsOf = (hs) => (hs || []).map((h) => ({ ...toSheet({ x: h.cx, y: h.cy }), r: Number(h.reach) || Number(h.r) || 0 }));
      const contourOf = (i) => ({ outer: sheetOf(pieces[i].points), holes: (pieces[i].innerHoles || []).map(sheetOf), drills: drillsOf(pieces[i].holes), flat: pieces[i].jointVariants?.all ? sheetOf(pieces[i].jointVariants.all) : null });
      const zero = numOpts.zero || [];
      if (zero.some(Boolean) && numOpts.cuts?.length) {
        const zs = zero.map((z) => (z ? sheetOf(z.points) : []));
        const all = zs.flat();
        const center = all.length ? { x: (Math.min(...all.map((p) => p.x)) + Math.max(...all.map((p) => p.x))) / 2, y: (Math.min(...all.map((p) => p.y)) + Math.max(...all.map((p) => p.y))) / 2 } : null;
        const at = jointLabelSpots(zero.map((z, i) => (z ? { outer: zs[i], holes: (z.innerHoles || []).map(sheetOf), drills: drillsOf(z.holes), flat: z.flat ? sheetOf(z.flat) : null, text: numText(i), size: spots[i].size } : { outer: [] })),
          numOpts.cuts.map((c) => ({ p1: toSheet(c.p1), p2: toSheet(c.p2) })), { edge: numOpts.edge ?? 10, center, tol: numOpts.jointTol ?? 0.6 });
        at.forEach((q, i) => {
          if (!q || !zero[i]) return;
          const dx = zero[i].dx * cos - zero[i].dy * sin, dy = zero[i].dx * sin + zero[i].dy * cos;
          spots[i] = { ...spots[i], x: q.x + dx, y: q.y + dy, size: q.size, angle: q.angle, joint: { ...q.joint, m: { x: q.joint.m.x + dx, y: q.joint.m.y + dy } } };
        });
      }
      const labels = made.map((nf, i) => {
        if (!numText(i)) return null;
        const c = { x: Number(nf.transform.offsetX) || 0, y: Number(nf.transform.offsetY) || 0 };
        // Нет места у стыка — у конца детали или в самом просторном месте; всегда вдоль линий.
        const sp = spots[i].joint ? spots[i] : { ...spots[i], ...labelPlace(contourOf(i), { spot: spots[i], text: numText(i), size: spots[i].size, edge: numOpts.edge ?? 10 }) };
        const j = spots[i].joint;
        nf.label = { ...nf.label, edge: numOpts.edge ?? 10, scale: Math.round((numOpts.scale ?? 1) * 1000) / 10, ...(j ? { at: { m: { x: j.m.x - c.x, y: j.m.y - c.y }, n: j.n, t: j.t, len: j.len } } : {}) };
        const spot = { x: sp.x - c.x, y: sp.y - c.y };
        const p = figureToPlan(nf.transform, spot.x, spot.y);
        return { id: makeTextId(), text: numText(i), x: p.x, y: p.y, size: clampTextSize(sp.size), figId: nf.id, lx: spot.x, ly: spot.y, la: sp.angle || 0 };
      }).filter(Boolean);
      // Номера прежних попыток (их детали уже отменены) убираются — иначе
      // старый номер остаётся висеть поверх новой детали.
      const live = new Set(figures.map((f) => f.id));
      setTexts((prev) => [...prev.filter((t) => t.figId !== src.id && !(t.figId && !live.has(t.figId) && isNumberText(t))), ...labels]);
    }
    notify(tr("Детали стали отдельными фигурами: {0}. Сгруппировать — Ctrl+G, отменить — Ctrl+Z.", made.length), "success");
  };
  const pickFigures = (indices, additive) => {
    const ids = withGroups(indices.map((i) => figures[i]?.id).filter(Boolean));
    const all = additive ? [...new Set([...selectedFigureIdList, ...ids])] : ids;
    if (!all.length) { if (!additive) { setFigSelIds([]); setNoSelId(figures[activeIndex]?.id ?? null); } return; }
    setNoSelId(null);
    setFigSelIds(all.length > 1 ? all : []);
    const ai = figures.findIndex((f) => f.id === all[all.length - 1]);
    if (ai >= 0) setActiveIndex(ai);
  };
  const deleteSelectedRef = useRef(null);
  const colorSelectedFigures = (color) => {
    const ids = new Set(selectedFigureIdList);
    setFigures((prev) => prev.map((f) => (ids.has(f.id) ? { ...f, color } : f)));
  };
  const deleteSelectedFigures = () => {
    if (selectedFigureIndices.length <= 1) { deleteFigure(activeIndex); return; }
    const ids = new Set(selectedFigureIdList);
    setFigures((prev) => {
      const rest = prev.filter((f) => !ids.has(f.id));
      return rest.length ? rest : [makeFigure(EMPTY_DATA)];
    });
    setFigSelIds([]);
    setActiveIndex(0);
  };
  deleteSelectedRef.current = deleteSelectedFigures;

  // «2D модель»: прямоугольник, круг, эллипс, многоугольник протяжкой — сразу новая
  // фигура листа (настройки профиля — как у активной), остальные не трогаются.
  const [dxfDrawTool, setDxfDrawTool] = useState(null);
  const [propsOpen, setPropsOpen] = useState(false);
  // Телефон: какое окно открыто внизу — holes | joint | split | props | null.
  const [mPanel, setMPanel] = useState(null);
  // Телефон: лист подстраивается под модель (по умолчанию) или размер задан явно сверху.
  const [mAutoPlane, setMAutoPlane] = useStoredState("dxf.m.autoPlane", true, (v) => typeof v === "boolean");
  const dxfDrawOn = viewMode === "all";
  useEffect(() => { if (!dxfDrawOn) setDxfDrawTool(null); }, [dxfDrawOn]);

  // Правка фигур инструментами рисования в «2D модель» (слой linkObjects).
  const linkSyncRef = useRef({ figures: null, objects: null });
  const enterLink = () => {
    if (linkedRef.current) return;
    const objs = figureLinkObjects(figures);
    linkSyncRef.current = { figures, objects: objs };
    drawHistoryRef.current = { past: [], future: [], last: null, skip: false };
    // Выделенные фигуры остаются выделенными — к ним сразу применяются
    // «Скруглить все», «Покрасить выделенные», масштаб и т.п.
    const selIds = isEmptyProject ? [] : selectedFigureIdList;
    setDrawSelectedIds(objs.filter((o) => selIds.includes(o.figId)).map((o) => o.id));
    setDrawSelectedVertex(null);
    linkedRef.current = true;
    setLinkObjects(objs);
  };
  const exitLink = () => {
    if (!linkedRef.current) return;
    const open = (linkObjects || []).filter((o) => !o.closed && o.figId == null).length;
    if (open) notify(tr("Незамкнутые линии ({0}) не стали фигурами: замкните их инструментом «Замкнуть».", open), "info");
    linkedRef.current = false;
    drawHistoryRef.current = { past: [], future: [], last: null, skip: false };
    setDrawSelectedIds([]);
    setDrawSelectedVertex(null);
    setLinkObjects(null);
  };
  useEffect(() => { if (!dxfDrawOn) exitLink(); }, [dxfDrawOn]); // eslint-disable-line react-hooks/exhaustive-deps
  // Объекты изменились (инструмент рисования) → фигуры.
  useEffect(() => {
    if (!linked || linkObjects === linkSyncRef.current.objects) return;
    const base = figures[activeIndex] || figures[0] || null;
    const res = syncLinkedFigures(figures, linkSyncRef.current.objects, linkObjects, {
      base,
      newFigure: (c, from) => {
        const f = makeFigure({ ...(from?.data || EMPTY_DATA), construction_type: "custom", custom_contour: c.custom_contour, side_lengths: [], angles: [], cut_tools: from?.data?.cut_tools });
        return { ...f, color: from?.color || null, transform: c.transform };
      },
    });
    // Всё удалено («Очистить всё») — лист остаётся с пустой заготовкой:
    // рабочая плоскость, её размер и вид не пропадают.
    if (!res.figures.length) res.figures = [makeFigure(EMPTY_DATA)];
    linkSyncRef.current = { figures: res.figures, objects: res.objects };
    if (res.figures !== figures) {
      setFigures(res.figures);
      setActiveIndex((i) => Math.min(i, res.figures.length - 1));
    }
    if (res.objects !== linkObjects) setLinkObjects(res.objects);
  }, [linkObjects]); // eslint-disable-line react-hooks/exhaustive-deps
  // Фигуры изменились снаружи (отмена, «Заполнить», панель справа) → объекты заново.
  useEffect(() => {
    if (!linked || figures === linkSyncRef.current.figures) return;
    const keepOpen = (linkObjects || []).filter((o) => !o.closed && o.figId == null);
    const objs = [...figureLinkObjects(figures), ...keepOpen];
    linkSyncRef.current = { figures, objects: objs };
    setDrawSelectedIds([]);
    setDrawSelectedVertex(null);
    setLinkObjects(objs);
  }, [figures]); // eslint-disable-line react-hooks/exhaustive-deps
  // Выделенные объекты → выделенные фигуры (для «Заполнить», «Инструменты»).
  useEffect(() => {
    if (!linked) return;
    const ids = [...new Set((linkObjects || []).filter((o) => drawSelectedIds.includes(o.id) && o.figId != null).map((o) => o.figId))];
    if (!ids.length) return;
    setFigSelIds(ids.length > 1 ? ids : []);
    const ai = figures.findIndex((f) => f.id === ids[ids.length - 1]);
    if (ai >= 0) setActiveIndex(ai);
  }, [drawSelectedIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const SHAPE_TOOLS = ["rect", "circle", "ellipse", "polygon"];
  // Панель в «2D модель»: фигуры протяжкой — сразу новые фигуры; остальные
  // инструменты — правка контуров фигур как в «Рисовании».
  const dxfToolChange = (t) => {
    if (t === "select" && !linked) { setDxfDrawTool(null); return; }
    if (SHAPE_TOOLS.includes(t)) {
      exitLink();
      setDxfDrawTool((prev) => (prev === t ? null : t));
      return;
    }
    setDxfDrawTool(null);
    // «Разделить» в «2D модель» — деление самих фигур (линии, симметрия,
    // зазор, детали отдельными фигурами) в панели «Инструменты», без перехода
    // к правке контуров как в «Рисовании».
    if (t === "split") {
      exitLink();
      openFigureSplit();
      return;
    }
    enterLink();
    handleSelectTool(t);
  };
  const openFigureSplit = () => {
    const fig = figures[activeIndex];
    if (!fig) { notify(tr("Сначала выделите фигуру, которую нужно разделить."), "info"); return; }
    if (!fig.exportState?.split) updateSelectedExportState({ split: true });
    if (isMobile) { setPropsOpen(false); setNestOpen(false); setCutPanelOpen(true); return; }
    toggleFigPanel("split");
  };
  const SHAPE_NAMES = { rect: "Прямоугольник", circle: "Окружность", ellipse: "Эллипс", polygon: "Многоугольник" };
  const shapeFigure = (points, opts, base) => {
    const { figures: made } = drawingToFigures([{ id: "shape", points, closed: true, ellipse: !!opts?.ellipse }], {
      baseData: base?.data || EMPTY_DATA, baseColor: base?.color || null, makeFigure,
    });
    return made[0] || null;
  };
  const createFigureShape = (points, opts) => {
    const fig = shapeFigure(points, opts, figures[activeIndex] || figures[0]);
    if (!fig) return null;
    const name = tr(SHAPE_NAMES[opts?.tool] || "Фигура");
    const named = { ...fig, data: { ...fig.data, model: name, name, cut_tools: undefined } };
    // Пустой лист — фигура встаёт вместо заглушки.
    setFigures((prev) => (isEmptyProject ? [named] : [...prev, named]));
    setFigSelIds([]);
    setActiveIndex(isEmptyProject ? 0 : figures.length);
    return named.id;
  };
  const editFigureShape = (id, points, opts) => {
    setFigures((prev) => prev.map((f) => {
      if (f.id !== id) return f;
      const fig = shapeFigure(points, opts, f);
      return fig ? { ...f, data: { ...f.data, custom_contour: fig.data.custom_contour }, transform: fig.transform } : f;
    }));
  };

  const updateFigureExportState = useCallback((idx, patch) => {
    setFigures((prev) => {
      if (!prev[idx]) return prev;
      const figs = prev.slice();
      figs[idx] = { ...figs[idx], exportState: { ...(figs[idx].exportState || DEFAULT_EXPORT_STATE), ...patch } };
      return figs;
    });
  }, []);

  // «Деление» и шип-паз действуют сразу на все выделенные фигуры: линии реза задаются от
  // габарита каждой фигуры (центр/край + сдвиг), поэтому подходят и фигурам разного размера.
  // История линий реза и положение кусков остаются у каждой фигуры свои.
  const SHARED_SPLIT_KEYS = ["split", "cutLines", "gap", "jointEnabled", "jointShape", "jointSize", "jointCount", "jointRatio", "symMode", "addHoles", "edgeOffset", "step", "diameter", "holeSide", "holeMode", "holeCount", "holeRows", "holeShift", "holeShiftUnit", "holeCorners", "holeFrom", "holeShape", "holeSize2",
    "optimizeHoles", "optAddInset", "optDiameter", "optHoleShape", "optSize2", "optEnd", "optMode", "optStep", "optCount", "optStart", "optEnds", "optShift", "optAcross", "optRows"];
  const figureSize = (figure) => {
    try {
      const { bbox } = getPreviewData(figure.data, null);
      return { w: Math.max(bbox.maxX - bbox.minX, 1), h: Math.max(bbox.maxY - bbox.minY, 1) };
    } catch {
      return null;
    }
  };
  // Концы линии заданы в мм от габарита активной фигуры: другой фигуре их пересчитываем
  // пропорционально её габариту. Симметричное деление (точки привязаны к вершинам) не переносится.
  const adaptCutLines = (lines, from, to) => lines.filter((l) => !(l.symVertex && l.symCentroid)).map((l) => {
    if (!from || !to) return l;
    const k = l.axis === "y" ? to.w / from.w : to.h / from.h;
    const scale = (v) => String(Math.round((evalNumber(v) || 0) * k * 100) / 100);
    return { ...l, end1: scale(l.end1), end2: scale(l.end2) };
  });
  const updateSelectedExportState = (patch) => {
    updateFigureExportState(activeIndex, patch);
    if (selectedFigureIndices.length < 2) return;
    const shared = Object.fromEntries(Object.entries(patch).filter(([k]) => SHARED_SPLIT_KEYS.includes(k)));
    if (!Object.keys(shared).length) return;
    const fromSize = shared.cutLines ? figureSize(figures[activeIndex]) : null;
    for (const i of selectedFigureIndices) {
      if (i === activeIndex) continue;
      updateFigureExportState(i, shared.cutLines ? { ...shared, cutLines: adaptCutLines(shared.cutLines, fromSize, figureSize(figures[i])) } : shared);
    }
  };

  // «Шип-паз» отдельной детали: вариант соединений (none / papa / mama / all)
  // из запомненных при делении контуров — у всех выделенных деталей.
  const setPieceJointMode = (mode) => {
    const ids = new Set(selectedFigureIdList);
    setFigures((prev) => prev.map((f) => {
      const pj = f.exportState?.pieceJoints;
      if (!ids.has(f.id) || !pj || !pj.outers?.[mode]) return f;
      const polys = f.data?.custom_contour?.polygons || [];
      if (!polys.length) return f;
      const nextPolys = polys.map((pg, k) => (k === 0 ? { ...pg, outer: pj.outers[mode] } : pg));
      return { ...f, data: { ...f.data, custom_contour: { ...f.data.custom_contour, polygons: nextPolys } }, exportState: { ...f.exportState, pieceJoints: { ...pj, mode } } };
    }));
  };

  // Yeni fiqur mövcudların üstünə yox, yanındakı boş yerə düşür.
  const addFigure = useCallback(() => {
    const figure = makeFigure(DEFAULT_DATA);
    figure.transform = { ...placeBeside(figures, figure, workPlane), angle: 0 };
    setFigures((prev) => [...prev, figure]);
    setActiveIndex(figures.length);
  }, [figures, workPlane]);

  // «+ Фигура» → меню фигур: выбранная фигура с размерами встаёт рядом с
  // остальными (пустая активная фигура заменяется).
  const addShapeFigure = useCallback((data, name) => {
    const figure = makeFigure({ ...DEFAULT_DATA, ...data, name, model: name });
    const active = figures[activeIndex];
    const emptyActive = active && active.data.construction_type === "custom" && !(active.data.custom_contour?.polygons || []).length;
    const others = emptyActive ? figures.filter((_, i) => i !== activeIndex) : figures;
    // Телефон (Fast DXF): новая фигура сразу в центре листа, а не сбоку от остальных.
    figure.transform = { ...(isMobile ? { offsetX: 0, offsetY: 0 } : placeBeside(others, figure, workPlane)), angle: 0 };
    if (emptyActive) {
      setFigures((prev) => prev.map((f, i) => (i === activeIndex ? figure : f)));
      if (figures.length === 1) nameCurrentSheet(name);
    } else {
      setFigures((prev) => [...prev, figure]);
      setActiveIndex(figures.length);
    }
  }, [figures, activeIndex, workPlane, isMobile]);

  // Фигура из меню в «Рисовании»: её контуры — объекты рисунка на свободном месте.
  const addShapeDraw = (data) => {
    const src = figuresToObjects([{ data: { ...DEFAULT_DATA, ...data } }]);
    if (!src.length) return;
    const box = src.map(objectBounds).reduce((a, b) => ({ minX: Math.min(a.minX, b.minX), maxX: Math.max(a.maxX, b.maxX), minY: Math.min(a.minY, b.minY), maxY: Math.max(a.maxY, b.maxY) }));
    const spot = placeBox(drawObjects.filter((o) => !o.hidden).map(objectBounds), box, workPlane);
    const made = copyObjectsWithStep(src, src.map((o) => o.id), spot.offsetX, spot.offsetY, 1);
    setDrawObjects((prev) => [...prev, ...made]);
    setDrawSelectedIds(made.map((o) => o.id));
    setDrawSelectedVertex(null);
    setDrawTool(null);
  };

  const [ribDialog, setRibDialog] = useState({ open: false, initial: null });
  // «Форма из панелей»: каждая панель — отдельная фигура, рядом с остальными.
  // Детали «Формы из панелей» помечены номером набора (`ribSet`): по ним кнопка «Форма» в шапке возвращает к параметрам,
  // а повторное «Создать» может заменить прежний набор.
  const ribSetSeq = useRef(0);
  const latestRibSet = figures.reduce((m, f) => (f.ribSet > m ? f.ribSet : m), 0);
  const previousRibCount = latestRibSet ? figures.filter((f) => f.ribSet === latestRibSet).length : 0;
  // «Форма» доступна, пока в этой сессии создавались детали (даже если после «Применить к модели» метки на фигурах потерялись).
  const [ribUsed, setRibUsed] = useState(false);
  // Выбрана ровно одна деталь конструктора — кнопка «3D конструктор» открывает модель сразу на ней.
  const ribPartKey = selectedFigureIndices.length === 1 ? figures[selectedFigureIndices[0]]?.ribKey || null : null;
  // Параметры последнего набора (хранятся на фигурах): конструктор вспоминает их после перезагрузки.
  const lastRibMeta = latestRibSet ? figures.find((f) => f.ribSet === latestRibSet && f.ribMeta)?.ribMeta || null : null;
  // Блок «3D модели»: сохранённые конструкции (сущность RibModel — общая для всех, как шаблоны).
  const [ribModels, setRibModels] = useState([]);
  const loadRibModels = useCallback(async () => {
    try {
      const list = await base44.entities.RibModel.list();
      setRibModels((list || []).filter((x) => x && x.id && x.form).sort((a, b) => String(b.created || "").localeCompare(String(a.created || ""))));
    } catch { /* нет доступа к хранилищу — блок остаётся пустым */ }
  }, []);
  useEffect(() => { loadRibModels(); }, [loadRibModels]);
  const saveRibModel = async (snap) => {
    const name = await promptDialog({ title: tr("Сохранить 3D модель"), description: tr("Название — так она будет видна в блоке «3D модели»."), defaultValue: snap.name || tr("3D модель"), confirmText: tr("Сохранить") });
    if (!name || !name.trim()) return;
    try {
      // Сетка своей 3D-модели (мегабайты) лежит отдельной записью RibMesh: список моделей остаётся лёгким.
      const { mesh, ...rest } = snap;
      let meshId = rest.meshId;
      if (mesh) meshId = (await base44.entities.RibMesh.create({ name: mesh.name || "", data: mesh })).id;
      await base44.entities.RibModel.create({ ...rest, ...(meshId ? { meshId } : {}), name: name.trim(), created: new Date().toISOString() });
      await loadRibModels();
      notify(tr("3D модель сохранена."), "success");
    } catch (e) { notify(tr("Не удалось сохранить: ") + (e.message || e), "error"); }
  };
  const saveCurrentRibModel = async () => {
    if (!lastRibMeta) return;
    const spec = RIB_FORMS.find((f) => f.id === lastRibMeta.form);
    let mesh = null;
    if (lastRibMeta.meshKey) {
      const m = await getMesh(lastRibMeta.meshKey);
      if (!m) { notify(tr("Исходный 3D-файл не найден в этом браузере: откройте окно конструктора, загрузите файл заново и сохраните модель оттуда."), "error"); return; }
      mesh = encodeMesh(m);
    }
    saveRibModel({ name: `${spec ? tr(spec.label) : lastRibMeta.form}`, form: lastRibMeta.form, vals: lastRibMeta.vals || {}, src: lastRibMeta.src || null, numbers: lastRibMeta.numbers, nest: true, overrides: {}, count: figures.filter((f) => f.ribSet === latestRibSet).length, ...(mesh ? { mesh } : {}) });
  };
  const openRibModel = async (m) => {
    let mesh = null;
    if (m.meshId) {
      try { mesh = (await base44.entities.RibMesh.get(m.meshId))?.data || null; } catch { mesh = null; }
      if (!mesh) notify(tr("3D-файл этой модели не найден в библиотеке: загрузите его заново в окне конструктора."), "error");
    }
    setRibDialog({ open: true, initial: { form: m.form, params: m.vals || {}, src: m.src || null, numbers: m.numbers, nest: m.nest, overrides: m.overrides || {}, ...(mesh ? { mesh } : {}) }, resume: false, focusKey: null });
  };
  const renameRibModel = async (m, name) => {
    setRibModels((prev) => prev.map((x) => (x.id === m.id ? { ...x, name } : x)));
    try { await base44.entities.RibModel.update(m.id, { name }); } catch (e) { notify(tr("Не удалось сохранить: ") + (e.message || e), "error"); loadRibModels(); }
  };
  const copyRibModel = async (m) => {
    try {
      const { id, ...rest } = m;
      await base44.entities.RibModel.create({ ...rest, name: `${m.name} ${tr("(копия)")}`, created: new Date().toISOString() });
      await loadRibModels();
    } catch (e) { notify(tr("Не удалось сохранить: ") + (e.message || e), "error"); }
  };
  const deleteRibModel = async (m) => {
    if (!await confirmDialog({ title: tr("Удалить 3D модель «{0}»?", m.name), description: tr("Она пропадёт у всех пользователей."), confirmText: tr("Удалить"), destructive: true })) return;
    setRibModels((prev) => prev.filter((x) => x.id !== m.id));
    try {
      await base44.entities.RibModel.delete(m.id);
      // Сетку удаляем, если на неё не ссылается другая модель (копии делят одну сетку).
      if (m.meshId && !ribModels.some((x) => x.id !== m.id && x.meshId === m.meshId)) await base44.entities.RibMesh.delete(m.meshId).catch(() => {});
    } catch (e) { notify(tr("Не удалось удалить: ") + (e.message || e), "error"); loadRibModels(); }
  };
  // Замкнутые области листа для синхронизации с моделью конструктора (считаются только при открытом окне).
  const ribSheetRegions = useMemo(() => {
    if (!ribDialog.open) return null;
    const out = [];
    // Конструктор читает только модель (фигуры): правки из «Рисования» попадают сюда после «Применить к модели».
    for (const f of figures) {
      try { for (const r of drawRegions(figuresToObjects([f]))) out.push({ outer: r.outer, holes: r.holes, figId: f.id, ribKey: f.ribKey || null }); } catch { /* нет контура */ }
    }
    return out;
  }, [ribDialog.open, figures]);
  const addRibFigures = useCallback((items, sheetName, packOpts = {}) => {
    const removeIds = new Set(packOpts.replace ? packOpts.removeFigIds || [] : []);
    const keep = (f) => !(packOpts.replace && ((latestRibSet && f.ribSet === latestRibSet) || removeIds.has(f.id)));
    const base = figures.filter(keep);
    const active = figures[activeIndex];
    const isEmptyFig = (f) => f.data.construction_type === "custom" && !(f.data.custom_contour?.polygons || []).length;
    const emptyActive = active && keep(active) && isEmptyFig(active);
    let acc = emptyActive ? base.filter((f) => f !== active) : base.slice();
    const first = acc.length;
    const { offsets, sheets } = packRibs(items.map((it) => it.contour), workPlane, 10, packOpts);
    // Остальные фигуры листа остаются на месте: новый набор ставим правее них, чтобы не наложиться.
    const bounds = acc.filter((f) => !isEmptyFig(f)).map(figureBounds).filter(Boolean);
    const shiftX = bounds.length ? Math.max(...bounds.map((b) => b.maxX)) + 200 + (Number(workPlane.width) || 1222) / 2 : 0;
    ribSetSeq.current = Math.max(ribSetSeq.current, latestRibSet) + 1;
    const setId = ribSetSeq.current;
    const made = items.map((it, i) => {
      const f = makeFigure({ ...DEFAULT_DATA, construction_type: "custom", custom_contour: { polygons: [{ outer: it.contour.outer, holes: it.contour.holes }] }, model: it.name, name: it.name, side_lengths: [], angles: [], filled: true, ...(Number(it.t) > 0 ? { thickness_mm: Number(it.t) } : {}) });
      f.transform = { ...offsets[i], offsetX: offsets[i].offsetX + shiftX, angle: 0 };
      f.ribSet = setId;
      f.ribKey = it.key || null;
      f.ribMeta = packOpts.meta || null;
      return f;
    });
    acc = [...acc, ...made];
    // Номер детали — надпись листа, закреплённая на фигуре (как инструмент «Текст»): двигается с деталью, в экспорт не идёт.
    // У заменённых деталей прежние надписи удаляются.
    const removedIds = new Set(figures.filter((f) => !keep(f)).map((f) => f.id));
    const labelTexts = made.map((f, i) => {
      const it = items[i];
      if (!it.spot || !it.label) return null;
      const p = figureToPlan(f.transform, it.spot.x, it.spot.y);
      const sp = placeAtSpot(it.contour, it.spot, { text: String(it.label), size: Math.min(24, Math.max(4, Math.floor(it.spot.clearance * 1.5))) });
      return { id: makeTextId(), text: String(it.label), x: p.x, y: p.y, size: clampTextSize(sp.size), figId: f.id, lx: it.spot.x, ly: it.spot.y, la: sp.angle };
    }).filter(Boolean);
    setTexts((prev) => [...prev.filter((t) => !removedIds.has(t.figId)), ...labelTexts]);
    if (sheets > 1) notify(tr("Панели заняли {0} листа(ов) рядом друг с другом", sheets), "info");
    setRibUsed(true);
    setFigures(acc);
    setActiveIndex(first);
    // Созданные детали сразу выделены: «Деление» и шип-паз применятся ко всем сразу.
    setFigSelIds(made.length > 1 ? made.map((f) => f.id) : []);
    if (emptyActive && figures.length === 1 && sheetName) nameCurrentSheet(sheetName);
   
  }, [figures, activeIndex, workPlane, latestRibSet]);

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

  // Панель «Копировать» (2D модель): перенос выделенных фигур на ΔX/ΔY и копии с шагом.
  const moveSelectedFigures = (dx, dy) => {
    const ids = new Set(selectedFigureIdList);
    setFigures((prev) => prev.map((f) => (ids.has(f.id) ? { ...f, transform: { ...f.transform, offsetX: (Number(f.transform?.offsetX) || 0) + dx, offsetY: (Number(f.transform?.offsetY) || 0) + dy } } : f)));
  };
  const copySelectedFigures = (dx, dy, count = 1) => {
    const src = selectedFigureIndices.map((i) => figures[i]).filter((f) => f && !isEmptyFigures([f]));
    if (!src.length) { notify(tr("Сначала выберите фигуру."), "info"); return; }
    const made = [];
    for (let k = 1; k <= count; k++) {
      const regroup = new Map();
      for (const f of restoreFigures(serializeFigures(src))) {
        f.figNo = undefined; // копия — новая фигура: получит свой номер
        delete f.label;
        f.transform = { ...f.transform, offsetX: (Number(f.transform?.offsetX) || 0) + dx * k, offsetY: (Number(f.transform?.offsetY) || 0) + dy * k };
        if (f.group) { if (!regroup.has(f.group)) regroup.set(f.group, `g${Date.now().toString(36)}${k}_${regroup.size}`); f.group = regroup.get(f.group); }
        made.push(f);
      }
    }
    setFigures((prev) => [...prev, ...made]);
    setActiveIndex(figures.length + made.length - 1);
    setFigSelIds(made.length > 1 ? made.map((f) => f.id) : []);
    const off = made.filter((f) => figureOffPlane(f, workPlane)).length;
    if (off) notify(tr("Копий за пределами листа: {0}.", off), "info");
  };

  useEffect(() => {
    const handler = (e) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable) return;
      if (vizData.selectedPieceIndex != null) return;
      if (vizData.selectedLineIndex != null && vizData.selectedLineIndex >= 0) return;
      if (drawMode || linked) return;
      e.preventDefault();
      deleteSelectedRef.current?.();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [vizData.selectedPieceIndex, vizData.selectedLineIndex, drawMode, linked]);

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
  // Список книг и шаблонов меняется на месте, без повторной загрузки всего:
  // list отдаёт книги целиком (со всеми листами и картинками), и на больших
  // книгах перезагрузка после каждого удаления/сохранения вешала страницу.
  const putTemplate = useCallback((item) => {
    if (item && item.id != null) setTemplates((prev) => [item, ...prev.filter((x) => x.id !== item.id)]);
  }, []);
  const patchTemplate = useCallback((id, patch) => setTemplates((prev) => prev.map((x) => (x.id === id ? { ...x, ...patch } : x))), []);
  const [trashKey, setTrashKey] = useState(0);
  const dropTemplate = useCallback((id) => setTemplates((prev) => prev.filter((x) => x.id !== id)), []);

  // Готовые шаблоны: новые названия и удаление — общие для всех (сущность Preset,
  // id = id готового шаблона).
  const [presets, setPresets] = useState({});
  const loadPresets = useCallback(async () => {
    try {
      const list = await base44.entities.Preset.list();
      setPresets(Object.fromEntries((list || []).filter((x) => x && x.id).map((x) => [x.id, x])));
    } catch (e) {
      console.error(e);
    }
  }, []);
  useEffect(() => { loadPresets(); }, [loadPresets]);
  const savePreset = async (id, patch) => {
    const next = { ...(presets[id] || {}), ...patch, id };
    setPresets((prev) => ({ ...prev, [id]: next }));
    try {
      if (presets[id]) await base44.entities.Preset.update(id, next);
      else await base44.entities.Preset.create(next);
    } catch (e) {
      notify(tr("Не удалось сохранить: ") + (e.message || e), "error");
      loadPresets();
    }
  };
  // Стандартное название не храним — тогда оно переводится вместе с языком.
  const renamePreset = (template, name) => savePreset(template.id, { name: name === tr(template.label) ? null : name });
  const deletePreset = async (template, name) => {
    if (!await confirmDialog({
      title: tr("Удалить готовый шаблон «{0}»?", name),
      description: tr("Он пропадёт у всех пользователей. Вернуть можно ссылкой «восстановить» под списком."),
      confirmText: tr("Удалить"),
      destructive: true,
    })) return;
    savePreset(template.id, { deleted: true });
  };
  const restorePresets = async () => {
    const ids = Object.values(presets).filter((x) => x.deleted).map((x) => x.id);
    for (const id of ids) await savePreset(id, { deleted: false });
  };
  // Шаблоны DXF пользователей (через «Импорт» → «Сохранить в шаблоны»): общие для всех.
  const [dxfTemplates, setDxfTemplates] = useState([]);
  const loadDxfTemplates = useCallback(async () => {
    try {
      const list = await base44.entities.DxfTemplate.list();
      setDxfTemplates((list || []).filter((x) => x && x.id && typeof x.dxf === "string"));
    } catch (e) {
      console.error(e);
    }
  }, []);
  useEffect(() => { loadDxfTemplates(); }, [loadDxfTemplates]);
  const saveDxfTemplate = async (result, defaultName) => {
    const name = await promptDialog({ title: tr("Сохранить в шаблоны"), description: tr("Название шаблона — так он будет виден в «Готовых шаблонах»."), defaultValue: defaultName, confirmText: tr("Сохранить") });
    if (!name || !name.trim()) return false;
    // Хранится нормализованный DXF в мм (центр — в нуле): единицы файла больше не важны.
    const dxf = buildDxf(templateFigureData(result, name.trim()));
    if (dxf.length > DXF_TEMPLATE_LIMIT) {
      notify(tr("Контур слишком подробный для шаблона. Упростите его в CAD."), "error");
      return false;
    }
    try {
      await base44.entities.DxfTemplate.create({ name: name.trim(), dxf, width: Math.round(result.width * 10) / 10, height: Math.round(result.height * 10) / 10 });
      await loadDxfTemplates();
      notify(tr("Шаблон «{0}» сохранён в «Готовые шаблоны».", name.trim()), "success");
      return true;
    } catch (e) {
      notify(tr("Не удалось сохранить: ") + (e.message || e), "error");
      return false;
    }
  };
  const renameDxfTemplate = async (t, name) => {
    if (!name || name === t.name) return;
    setDxfTemplates((prev) => prev.map((x) => (x.id === t.id ? { ...x, name } : x)));
    try { await base44.entities.DxfTemplate.update(t.id, { name }); } catch (e) { notify(tr("Не удалось сохранить: ") + (e.message || e), "error"); loadDxfTemplates(); }
  };
  const deleteDxfTemplate = async (t, name) => {
    if (!await confirmDialog({ title: tr("Удалить шаблон «{0}»?", name), description: tr("Он пропадёт у всех пользователей."), confirmText: tr("Удалить"), destructive: true })) return;
    setDxfTemplates((prev) => prev.filter((x) => x.id !== t.id));
    try { await base44.entities.DxfTemplate.delete(t.id); } catch (e) { notify(tr("Не удалось удалить: ") + (e.message || e), "error"); loadDxfTemplates(); }
  };
  // Готовый шаблон из DXF-текста (контуры в мм) → нормализованная запись.
  const templateRecord = (dxfText, name, tTexts = []) => {
    const result = readTemplateDxf(dxfText, "auto", { allowOpen: true });
    // Несколько фигур / незамкнутые линии — DXF сохраняется как есть.
    const dxf = result.open ? dxfText : buildDxf(templateFigureData(result, name));
    if (dxf.length > DXF_TEMPLATE_LIMIT) throw new Error(tr("Контур слишком подробный для шаблона. Упростите его («Замкнуть и сгладить»)."));
    return { name, dxf, width: Math.round(result.width * 10) / 10, height: Math.round(result.height * 10) / 10, ...(tTexts.length ? { texts: tTexts } : {}) };
  };
  // Надписи для шаблона: координаты от центра контуров шаблона (как у его фигуры
  // после чтения DXF). pick(t, p, inBox) — брать ли надпись.
  const templateTexts = (objs, pick) => {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const o of objs) {
      let pts = [];
      try { pts = objectPolyline(o); } catch { pts = []; }
      for (const q of pts) { minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x); minY = Math.min(minY, q.y); maxY = Math.max(maxY, q.y); }
    }
    if (!(maxX >= minX)) return [];
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const inBox = (p) => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY;
    return texts.map((t) => ({ t, p: textPlanPoint(t, figures) }))
      .filter(({ t, p }) => t.text && pick(t, p, inBox))
      .map(({ t, p }) => ({ text: t.text, size: t.size, x: p.x - cx, y: p.y - cy, pin: true, ...(Number.isFinite(t.la) ? { la: textPlanAngle(t, figures) } : {}) }));
  };
  // Надписи шаблона → тексты листа (fig — фигура шаблона на листе, иначе сдвиг dx/dy).
  const placeTemplateTexts = (template, fig, dx = 0, dy = 0) => {
    const list = Array.isArray(template?.texts) ? template.texts.filter((t) => t && typeof t.text === "string" && t.text) : [];
    if (!list.length) return;
    const made = list.map((t) => {
      const x = Number(t.x) || 0, y = Number(t.y) || 0;
      const p = fig ? figureToPlan(fig.transform, x, y) : { x: x + dx, y: y + dy };
      return { id: makeTextId(), text: t.text, size: clampTextSize(t.size), x: p.x, y: p.y, ...(Number.isFinite(t.la) ? { la: t.la } : {}), ...(fig ? { figId: fig.id, lx: x, ly: y } : {}) };
    });
    setTexts((prev) => [...prev, ...made]);
  };
  // «Загрузить DXF» в блоке шаблонов: каждый файл — отдельный шаблон с именем файла.
  const importTemplateFiles = async (files) => {
    let ok = 0;
    const errors = [];
    for (const file of files) {
      const name = file.name.replace(/\.(dxf|dwg)$/i, "");
      try {
        const result = await importCadFile(file);
        // Незамкнутые линии / несколько фигур — шаблон сохраняется как рисунок.
        const dxfText = result.open
          ? buildDrawDxf(result.drawPaths.map((p) => makeDrawObject(p.points, { closed: p.closed })))
          : buildDxf(templateFigureData(result, name));
        await base44.entities.DxfTemplate.create(templateRecord(dxfText, name));
        ok++;
      } catch (e) {
        errors.push(`«${file.name}»: ${e.message || e}`);
      }
    }
    if (ok) await loadDxfTemplates();
    if (ok) notify(tr("Добавлено в «Готовые шаблоны»: {0}.", ok), "success");
    if (errors.length) notify(errors.join("\n"), "error");
  };
  // Замкнутые контуры рисунка → DXF для шаблона.
  const drawingTemplateDxf = () => {
    const all = drawObjects.filter((o) => !o.hidden && (o.points || []).length >= 2);
    if (!all.length) throw new Error(tr("Нет объектов для шаблона."));
    return buildDrawDxf(all);
  };
  // «Из рисунка»: новый шаблон из замкнутых контуров текущего рисунка.
  const templateFromDrawing = async () => {
    if (!drawMode) { notify(tr("Перейдите в «Рисование»: шаблон берётся из замкнутых контуров рисунка."), "info"); return; }
    let dxfText;
    try { dxfText = drawingTemplateDxf(); } catch (e) { notify(e.message || String(e), "error"); return; }
    const name = await promptDialog({ title: tr("Новый шаблон из рисунка"), description: tr("Название шаблона — так он будет виден в «Готовых шаблонах»."), defaultValue: sheets.find((x) => x.id === currentSheetId)?.name || tr("Шаблон"), confirmText: tr("Сохранить") });
    if (!name || !name.trim()) return;
    try {
      await base44.entities.DxfTemplate.create(templateRecord(dxfText, name.trim()));
      await loadDxfTemplates();
      notify(tr("Шаблон «{0}» сохранён в «Готовые шаблоны».", name.trim()), "success");
    } catch (e) {
      notify(tr("Не удалось сохранить: ") + (e.message || e), "error");
    }
  };
  // «Сохранить» → «Выделенное в шаблон»: выделенные фигуры (в «Рисовании» —
  // выделенные объекты, если их нет — весь рисунок) — новый готовый шаблон.
  const selectionTemplate = () => {
    if (drawMode) {
      const pool = drawSelectedIds.length ? drawObjects.filter((o) => drawSelectedIds.includes(o.id)) : drawObjects;
      // В шаблон идёт всё выделенное, и незамкнутые линии тоже.
      const closed = pool.filter((o) => !o.hidden && (o.points || []).length >= 2);
      if (!closed.length) throw new Error(tr("Нет объектов для шаблона."));
      // Закреплённые надписи в габарите выделенных контуров идут в шаблон и в «Рисовании».
      const tTexts = templateTexts(closed, (t, p, inBox) => t.figId != null && inBox(p));
      return { dxf: buildDrawDxf(closed), texts: tTexts, name: closed.length === 1 && closed[0].name ? closed[0].name : sheets.find((x) => x.id === currentSheetId)?.name };
    }
    const figs = isEmptyProject ? [] : selectedFigureIndices.map((i) => figures[i]).filter(Boolean);
    if (!figs.length) throw new Error(tr("Выделите фигуры, которые нужно сохранить в шаблон."));
    // Контуры фигур в координатах листа (с поворотом и сдвигом), дуги — дугами.
    const own = figureLinkObjects(figs).filter((o) => !o.hidden && (o.points || []).length >= 2);
    if (!own.length) throw new Error(tr("У выделенных фигур нет замкнутых контуров."));
    // Незамкнутые линии листа (профили, надписи импорта), задевающие габарит выделенных фигур, — тоже в шаблон.
    const fb = unionBounds(figs.map((f) => figureBounds(f)));
    const inFb = (o) => { const b = objectBounds(o); return b.maxX >= fb.minX - 0.5 && b.minX <= fb.maxX + 0.5 && b.maxY >= fb.minY - 0.5 && b.minY <= fb.maxY + 0.5; };
    const sheetLines = linked ? (linkObjects || []).filter((o) => o.figId == null && !o.closed && !o.ellipse) : (underlayObjects || []);
    const loose = sheetLines.filter((o) => !o.hidden && (o.points || []).length >= 2 && inFb(o));
    const closed = [...own, ...loose];
    const one = figs.length === 1 ? (figs[0].data.model || figs[0].data.name) : "";
    // В шаблон идут только надписи, закреплённые на выделенных фигурах; свободные
    // надписи — примечания листа, остаются только в книге.
    const ids = new Set(figs.map((f) => f.id));
    const tTexts = templateTexts(closed, (t) => t.figId != null && ids.has(t.figId));
    return { dxf: buildDrawDxf(closed), texts: tTexts, name: one || sheets.find((x) => x.id === currentSheetId)?.name };
  };
  const saveSelectionTemplate = async () => {
    let made;
    try { made = selectionTemplate(); } catch (e) { notify(e.message || String(e), "error"); return; }
    const name = await promptDialog({ title: tr("Выделенное — в шаблон"), description: tr("Название шаблона — так он будет виден в «Готовых шаблонах»."), defaultValue: made.name || tr("Шаблон"), confirmText: tr("Сохранить") });
    if (!name || !name.trim()) return;
    try {
      await base44.entities.DxfTemplate.create(templateRecord(made.dxf, name.trim(), made.texts || []));
      await loadDxfTemplates();
      notify(tr("Шаблон «{0}» сохранён в «Готовые шаблоны».", name.trim()), "success");
    } catch (e) {
      notify(tr("Не удалось сохранить: ") + (e.message || e), "error");
    }
  };
  // Изменить форму шаблона: он открывается на новой вкладке в «Рисовании»,
  // сверху — «Сохранить шаблон» / «Отмена».
  const [templateEdit, setTemplateEdit] = useState(null);
  const editTemplate = (template, name, user) => {
    let objs;
    try {
      const result = readTemplateDxf(template.dxf, "auto", { allowOpen: true });
      objs = result.open
        ? result.drawPaths.map((p) => makeDrawObject(p.points, { closed: p.closed }))
        : figuresToObjects([makeFigure({ ...DEFAULT_DATA, ...templateFigureData(result, name) })]);
    } catch (e) {
      notify(tr("Не удалось прочитать шаблон: ") + (e.message || e), "error");
      return;
    }
    const tTexts = (Array.isArray(template.texts) ? template.texts : []).filter((t) => t && t.text)
      .map((t) => ({ id: makeTextId(), text: t.text, size: clampTextSize(t.size), x: Number(t.x) || 0, y: Number(t.y) || 0 }));
    const snap = { ...emptySnap(), viewMode: "draw", drawObjects: objs, texts: tTexts };
    const sheet = newSheet(currentBookId, { name: tr("Шаблон: {0}", name), auto: false, snap });
    goToSheet(sheet.id, [...sheets, sheet]);
    setTemplateEdit({ sheetId: sheet.id, name, user, id: template.id, texts: Array.isArray(template.texts) ? template.texts : [] });
  };
  const saveTemplateEdit = async () => {
    if (!templateEdit) return;
    try {
      // Надписи шаблона (закреплённые на его фигуре) сохраняются как были.
      const rec = templateRecord(drawingTemplateDxf(), templateEdit.name, templateEdit.texts || []);
      if (templateEdit.user) await base44.entities.DxfTemplate.update(templateEdit.id, rec);
      else {
        // Встроенный шаблон: изменённый становится своим, встроенный убирается
        // (вернуть — «восстановить» под списком).
        await base44.entities.DxfTemplate.create(rec);
        await savePreset(templateEdit.id, { deleted: true });
      }
      await loadDxfTemplates();
      notify(tr("Шаблон «{0}» обновлён.", templateEdit.name), "success");
      setTemplateEdit(null);
    } catch (e) {
      notify(tr("Не удалось сохранить: ") + (e.message || e), "error");
    }
  };

  const builtinProps = {
    presets, onRename: renamePreset, onDelete: deletePreset, onRestoreDeleted: restorePresets,
    userTemplates: dxfTemplates, onRenameUser: renameDxfTemplate, onDeleteUser: deleteDxfTemplate,
    onEdit: editTemplate, onImportFiles: importTemplateFiles, onFromDrawing: templateFromDrawing,
  };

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
      const savedDraw = await base44.entities.Datasheet.create({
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
      putTemplate(savedDraw);
      notify(tr("Рисунок сохранён в шаблоны"), "success");
    } catch (e) {
      notify(tr("Не удалось сохранить: ") + (e.message || e), "error");
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    // «Сохранить» сохраняет текущую книгу целиком (все вкладки): в шаблонах
    // остаются только книги.
    const curBook = books.find((x) => x.id === currentBookId);
    const own = sheets.filter((x) => x.bookId === currentBookId);
    if (curBook) {
      await saveSheetsToBook(curBook.id, own.map((x) => x.id), { ask: !curBook.templateId });
      return;
    }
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
            figures: serializeFigures(figures.filter((f) => !f.loose)),
            workPlane,
            activeIndex,
          },
        };
        const saved = current && current.model === name
          ? await base44.entities.Datasheet.update(current.id, payload)
          : await base44.entities.Datasheet.create(payload);
        setProjectTemplateId(saved.id);
        putTemplate(saved);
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
        putTemplate(await base44.entities.Datasheet.update(data.id, payload));
      } else {
        const created = await base44.entities.Datasheet.create(payload);
        setData({ ...created });
        putTemplate(created);
      }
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
          putTemplate(data.id
            ? await base44.entities.Datasheet.update(data.id, payload)
            : await base44.entities.Datasheet.create(payload));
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
      // Фигуры за пределами рабочей области не пропадают — остаются как были.
      const outside = figures.filter((f) => !figureOnPlane(f, workPlane));
      setFigures([...newFigures, ...outside]);
      setActiveIndex(0);
    } catch (e) {
      setReverseError(e.message || tr("Не удалось создать негатив."));
    }
  };

  // «Заполнить» (модель и рисунок): панель с ролями «что» / «куда».
  const [nestOpen, setNestOpen] = useState(false);
  // «Куда» — обведённая на листе область (мм плана) и режим её обводки.
  const [nestArea, setNestArea] = useState(null);
  const [nestAreaPick, setNestAreaPick] = useState(false);
  useEffect(() => { if (!nestOpen) { setNestAreaPick(false); setNestArea(null); } }, [nestOpen]);
  useEffect(() => {
    if (!nestAreaPick) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setNestAreaPick(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [nestAreaPick]);
  // «Гибка (3D)»: окно с линиями гиба активной фигуры.
  const [bendOpen, setBendOpen] = useState(false);
  useEffect(() => { setBendOpen(false); }, [drawMode, currentSheetId]);
  const [nestRoles, setNestRoles] = useState({});
  const [nestCounts, setNestCounts] = useState({});
  const [nestGap, setNestGap] = useStoredState("dxf.nestGap", 2, (v) => typeof v === "number" || typeof v === "string");
  // Перемычки на разложенных деталях (при зазоре > 0): количество и ширина, мм.
  const [nestBridges, setNestBridges] = useStoredState("dxf.nestBridges2", { count: "1", width: "0.5" }, (v) => v && typeof v === "object");
  const [nestBusy, setNestBusy] = useState(false);
  // Куда раскладывать: "sheets" — на новые листы этой книги выбранного размера
  // (детали остаются на своих местах), "here" — на этом листе: в фигуру «Куда»,
  // обведённую область или свободное место.
  const [nestDest, setNestDest] = useStoredState("dxf.nestDest", "sheets", (v) => ["sheets", "here"].includes(v));
  const [nestPlaneSaved, setNestPlane] = useStoredState("dxf.nestPlane", null, (v) => v === null || typeof v === "object");
  const nestPlane = validPlane(nestPlaneSaved) ? { width: Number(nestPlaneSaved.width), height: Number(nestPlaneSaved.height) } : readDefaultPlane();
  // Материал двусторонний — детали можно переворачивать ради плотности.
  const [nestMirror, setNestMirror] = useStoredState("dxf.nestMirror", false, (v) => typeof v === "boolean");
  // «Пересчитать» не трогает детали, передвинутые вручную.
  const [nestKeepMoved, setNestKeepMoved] = useState(true);
  // Листы раскроя помечены nestOf — id листа с деталями. Панель работает и на
  // листе с деталями, и на его листах раскроя (выделить детали и пересчитать).
  const [nestHomeId, setNestHomeId] = useState(null);
  const homeOfSheet = (id) => { const sh = sheets.find((x) => x.id === id); return sh?.nestOf && sheets.some((x) => x.id === sh.nestOf && x.snap && x.bookId === sh.bookId) ? sh.nestOf : id; };
  const nestHome = nestOpen && nestHomeId ? nestHomeId : homeOfSheet(currentSheetId);
  const nestHere = nestHome === currentSheetId;
  const nestHomeSnap = nestHere ? null : sheets.find((x) => x.id === nestHome)?.snap;
  const nestFigures = nestHere ? figures : nestHomeSnap?.figures || [];
  const nestTexts = nestHere ? texts : nestHomeSnap?.texts || [];
  const nestMode = nestHere ? nestDest : "sheets";
  // Лист раскроя без листа с деталями (его удалили) — копии сами служат деталями.
  const nestOrphan = nestHere && !figures.some((f) => !f.nestingGroup && !f.nestFrame && !isEmptyFigures([f]));
  const isNestSource = (f) => !f.nestFrame && (nestOrphan || !f.nestingGroup);
  const [nestSheetNo, setNestSheetNo] = useState(0);
  // Детали, которые не ложатся даже на пустой лист: [{ id, name, w, h, left }].
  const [nestUnfit, setNestUnfit] = useState([]);
  useEffect(() => { setNestUnfit([]); }, [nestOpen, nestPlane.width, nestPlane.height, nestMode]);
  // Листы раскроя этой книги; открытый — с живыми данными.
  const nestExtra = () => sheetsRef.current.filter((x) => x.nestOf === nestHome && x.id !== nestHome && x.bookId === currentBookId && (x.snap || x.id === currentSheetId))
    .map((x) => (x.id === currentSheetId ? { ...x, snap: { ...(x.snap || {}), figures, texts, workPlane, viewMode } } : x));
  // Правка всех листов раскроя: fn(figures, texts) → { figures?, texts? }.
  const updateNestSheets = (fn) => {
    if (sheetsRef.current.some((x) => x.nestOf === nestHome && x.snap && x.id !== currentSheetId)) {
      setSheets((prev) => prev.map((x) => (x.nestOf === nestHome && x.snap && x.id !== currentSheetId ? { ...x, snap: { ...x.snap, ...fn(x.snap.figures, x.snap.texts || []) } } : x)));
    }
    if (!nestHere) {
      const next = fn(figures, texts);
      if (next.figures && next.figures !== figures) setFigures(next.figures);
      if (next.texts) setTexts(next.texts);
    }
  };
  const [nestNumbers, setNestNumbers] = useStoredState("dxf.nestNumbers", true, (v) => typeof v === "boolean");
  // Метка разложенных копий: какие части включены (фигура-порядковый-группа). Части,
  // уже заданные при делении, включаются сами при открытии панели.
  const [nestLabel, setNestLabel] = useStoredState("dxf.nestLabel", { fig: false, serial: true, group: false }, (v) => v && typeof v === "object" && typeof v.serial === "boolean");
  useEffect(() => {
    if (!nestOpen) return;
    const on = { fig: false, serial: false, group: false };
    for (const f of nestFigures) {
      if (f.nestingGroup || f.nestFrame) continue;
      const fl = labelFlagsOf(f);
      on.fig ||= fl.fig; on.serial ||= fl.serial; on.group ||= fl.group;
    }
    if (on.fig || on.serial || on.group) setNestLabel((prev) => ({ ...prev, fig: prev.fig || on.fig, serial: prev.serial || on.serial, group: prev.group || on.group }));
    // «От края» и «Масштаб» — как задано при делении.
    const made = nestFigures.find((f) => !f.nestingGroup && f.label?.edge != null);
    if (made) setNestLabel((prev) => ({ ...prev, edge: made.label.edge, scale: made.label.scale ?? 100 }));
  }, [nestOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  // Количество: "manual" — как в столбце «Кол-во»; "each" — каждого по N;
  // "even" — пропорционально (по очереди, всё место поровну).
  // «Влезет» считается только по галочке (расчёт тяжёлый, нужен не всегда).
  const [nestCapsOn, setNestCapsOn] = useStoredState("dxf.nestCapsOn", false, (v) => typeof v === "boolean");
  const [nestQty, setNestQty] = useStoredState("dxf.nestQty", { mode: "manual", each: "" }, (v) => v && typeof v === "object" && ["manual", "each", "even"].includes(v.mode));
  // Уже разложенное — по копиям, лежащим на листах сейчас (удалённые вручную не
  // считаются): для «Продолжить», «Пересчитать» и статистики.
  const nestLaid = !nestOpen ? [] : (nestMode === "sheets"
    ? nestExtra().map((x) => ({ id: x.id, plane: x.snap.workPlane, figures: x.snap.figures.filter((f) => f.nestingGroup && !f.nestFrame) }))
    : [{ id: nestHome, plane: workPlane, figures: nestOrphan ? [] : figures.filter((f) => f.nestingGroup && !f.nestFrame) }]).filter((x) => x.figures.length);
  const nestSession = (() => {
    const list = nestLaid.flatMap((x) => x.figures);
    if (!list.length) return null;
    const placedBy = {};
    for (const f of list) if (f.nestSourceId != null) placedBy[f.nestSourceId] = (placedBy[f.nestSourceId] || 0) + 1;
    return { groups: [...new Set(list.map((f) => f.nestingGroup))], placed: list.length, placedBy };
  })();
  // Выделение, с которым панель открыли, — это «что раскладывать», а не «что
  // пересчитать»: на листе с деталями учитывается только новое выделение.
  const [nestSelBase, setNestSelBase] = useState("");
  const nestRedo = redoPlan(nestLaid.flatMap((x) => x.figures), {
    selected: !nestOpen || nothingSelected || (nestHere && selectedFigureIdList.join() === nestSelBase) ? [] : selectedFigureIdList, keepMoved: nestKeepMoved,
    sourceIds: nestHere ? nestFigures.filter((f) => nestRoles[f.id] === "source").map((f) => f.id) : [],
  });
  const [nestError, setNestError] = useState("");
  const nestItems = (() => {
    if (!nestOpen || drawMode) return [];
    return nestFigures
      .map((f, i) => ({ f, i }))
      .filter(({ f }) => isNestSource(f))
      .map(({ f, i }) => {
        let area = 0;
        try { area = figureRegions(f).reduce((s, r) => s + Math.abs(polygonArea(r.outer)) - (r.holes || []).reduce((h, x) => h + Math.abs(polygonArea(x)), 0), 0); } catch { /* пусто */ }
        // Номер детали (52, 52/5) виден в списке — понятно, что заполнять.
        const num = nestTexts.find((t) => t.figId === f.id && isNumberText(t));
        return { id: f.id, name: `${num ? String(num.text).trim() : `${i + 1}.`} ${f.data?.model || f.data?.name || tr("Фигура {0}", i + 1)}`, center: figureCenter(f), area };
      })
      // Порядок постоянный — по площади, самая большая сверху; от ролей не зависит.
      .sort((a, b) => b.area - a.area);
  })();
  // Статистика заполнения — по копиям, разложенным панелью (после каждого запуска).
  const nestStats = (() => {
    if (!nestOpen || !nestSession?.groups?.length) return null;
    try {
      const copies = nestLaid.flatMap((x) => x.figures);
      const stats = nestStatistics([...nestFigures.filter((f) => !f.nestingGroup), ...copies], nestSession.groups, workPlane, nestMode === "here" ? figures.filter((f) => nestRoles[f.id] === "target") : [], nestMode === "here" ? nestArea : null, nestLaid.length, nestMode === "sheets" ? nestLaid.map((x) => x.plane) : null);
      const names = Object.fromEntries(nestItems.map((it) => [it.id, it.name]));
      return { ...stats, rows: stats.rows.map((r) => ({ ...r, name: names[r.id] || tr("Деталь") })) };
    } catch { return null; }
  })();
  const nestMarks = nestOpen && nestHere ? nestMarksFor(nestItems, nestRoles) : [];
  // Зеркальные фигуры: пересечения закрашиваются, пары ближе зазора отмечаются.
  const overlapGap = evalNumber(nestGap) || 0;
  const overlapInfo = useMemo(() => {
    if (drawMode || !hideModel || !figures.some((f) => f.mirrored)) return null;
    try { return figureOverlaps(figures, overlapGap); } catch { return null; }
  }, [figures, overlapGap, drawMode, hideModel]);
  // «Отзеркалить» (правый клик, кнопка «Зеркало»): каждая выделенная фигура
  // переворачивается слева направо вокруг своей вертикальной оси — вместе со
  // шип-пазом, отверстиями и закреплёнными надписями; цифры номеров зеркалятся,
  // сопроводительные надписи остаются читаемыми. Контур зеркальной фигуры красный.
  const mirrorSelected = () => {
    if (drawMode) {
      const ids = drawSelectedIds;
      if (!ids.length) { notify(tr("Выделите объекты, которые нужно отзеркалить."), "info"); return; }
      setDrawObjects((prev) => mirrorDrawObjects(prev, ids, objectBounds));
      notify(tr("Отзеркалено объектов: {0}", ids.length), "success");
      return;
    }
    const ids = new Set(selectedFigureIdList);
    const targets = isEmptyProject ? [] : figures.filter((f) => ids.has(f.id));
    if (!targets.length) { notify(tr("Выделите фигуры, которые нужно отзеркалить."), "info"); return; }
    if (linkedRef.current) exitLink();
    let nextTexts = texts;
    const done = new Map();
    let skipped = 0;
    for (const f of targets) {
      const m = mirrorFigure(f, nextTexts);
      if (!m) { skipped++; continue; }
      nextTexts = m.texts;
      done.set(f.id, m.figure);
    }
    if (!done.size) { notify(tr("Эти фигуры нельзя отзеркалить (нет замкнутого контура)."), "info"); return; }
    const nextFigures = figures.map((f) => done.get(f.id) || f);
    setFigures(nextFigures);
    setTexts(nextTexts);
    const rep = (() => { try { return figureOverlaps(nextFigures, overlapGap); } catch { return null; } })();
    const lines = [tr("Отзеркалено фигур: {0}. Контур зеркальных — красный; повторный «Отзеркалить» возвращает как было.", done.size)];
    if (skipped) lines.push(tr("Пропущено без замкнутого контура: {0}.", skipped));
    if (rep?.overlapPairs) lines.push(tr("Пересечений: {0} (область закрашена красным).", rep.overlapPairs));
    if (rep?.nearPairs) lines.push(tr("Ближе зазора {0} мм: {1} пар (красный пунктир).", overlapGap, rep.nearPairs));
    notify(lines.join("\n"), rep?.overlapPairs || rep?.nearPairs ? "info" : "success");
  };
  // Замок на каждой группе (угол её габарита) — группа выделяется и двигается целиком.
  const lockMarks = (() => {
    if (drawMode) return [];
    const boxes = new Map();
    for (const f of figures) {
      if (!f.group) continue;
      let pts = [];
      try { pts = figureRegions(f).flatMap((r) => r.outer || []); } catch { pts = []; }
      for (const p of pts) {
        const b = boxes.get(f.group) || { maxX: -Infinity, maxY: -Infinity };
        b.maxX = Math.max(b.maxX, p.x); b.maxY = Math.max(b.maxY, p.y);
        boxes.set(f.group, b);
      }
    }
    return [...boxes.values()].filter((b) => Number.isFinite(b.maxX)).map((b) => ({ x: b.maxX, y: b.maxY, kind: "lock" }));
  })();
  const viewMarks = lockMarks.length ? [...nestMarks, ...lockMarks] : nestMarks;
  const setNestRole = (id, role) => { if (role === "target") setNestArea(null); setNestRoles((prev) => {
    const next = { ...prev };
    if (role) next[id] = role; else delete next[id];
    return next;
  }); };
  const markNestSelected = (role) => {
    const ids = selectedFigureIdList;
    if (role === "target") setNestArea(null);
    setNestRoles((prev) => {
      const next = { ...prev };
      for (const id of ids) if (nestItems.some((it) => it.id === id)) next[id] = role;
      return next;
    });
  };
  // Копии после загрузки помнят исходную деталь по ключу — находим её номер.
  const linkNestSources = () => {
    const home = homeOfSheet(currentSheetId);
    const src = home === currentSheetId ? figures : sheets.find((x) => x.id === home)?.snap?.figures || [];
    const byKey = new Map(src.filter((f) => f.nestKey).map((f) => [f.nestKey, f.id]));
    const all = [...figures, ...sheets.filter((x) => (x.nestOf === home || x.id === home) && x.snap).flatMap((x) => x.snap.figures)];
    for (const f of all) if (f.nestingGroup && f.nestSourceKey && byKey.has(f.nestSourceKey)) f.nestSourceId = byKey.get(f.nestSourceKey);
    return { home, src };
  };
  const openNest = () => {
    setNestError("");
    const { home, src } = linkNestSources();
    const here = home === currentSheetId;
    const own = src.filter(isNestSource);
    // Выделенные сразу становятся «что раскладывать»; единственная фигура — тоже.
    // На листе раскроя — детали, которые на нём и соседних листах уже разложены.
    const laidIds = new Set(here ? [] : [...figures, ...sheets.filter((x) => x.nestOf === home && x.snap).flatMap((x) => x.snap.figures)].map((f) => f.nestSourceId).filter((id) => id != null));
    const ids = !here ? own.filter((f) => laidIds.has(f.id)).map((f) => f.id)
      : selectedFigureIdList.length ? selectedFigureIdList.filter((id) => own.some((f) => f.id === id)) : (own.length === 1 ? [own[0].id] : []);
    const roles = Object.fromEntries(ids.map((id) => [id, "source"]));
    // «На этом листе» — куда: негативы (после «Реверса») сразу основа; иначе —
    // самая крупная из невыделенных фигур.
    const free = here && nestDest === "here" ? own.filter((f) => !roles[f.id]) : [];
    const negatives = free.filter((f) => f.isReverse);
    if (negatives.length) negatives.forEach((f) => { roles[f.id] = "target"; });
    else if (free.length && ids.length) {
      // Самая крупная — основа, только если она заметно больше деталей
      // (вчетверо по габариту); иначе «Куда» пусто — свободная рабочая плоскость.
      const size = (f) => { try { const pts = figureRegions(f).flatMap((x) => x.outer); const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y); return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)); } catch { return 0; } };
      const big = [...free].sort((p, q) => size(q) - size(p))[0];
      const biggestSource = Math.max(0, ...figures.filter((f) => roles[f.id]).map(size));
      if (big && size(big) >= 4 * biggestSource) roles[big.id] = "target";
    }
    setNestRoles(roles);
    // Та же раскладка (панель закрывали) — количества остаются.
    if (nestHomeId !== home) setNestCounts({});
    setNestHomeId(home);
    setNestSelBase(selectedFigureIdList.join());
    setNestKeepMoved(true);
    setNestOpen(true);
  };
  useEffect(() => {
    // Переход между листом с деталями и его листами раскроя панель не закрывает.
    const home = homeOfSheet(currentSheetId);
    if (drawMode || home !== nestHomeId) setNestOpen(false);
    // На листе раскроя сразу ничего не выделено — «Пересчитать» относится ко всему.
    if (!drawMode && home !== currentSheetId) { setFigSelIds([]); setNoSelId(figures[activeIndex]?.id ?? null); }
    // Ушли с листа — идущий расчёт прерывается (иначе лёг бы на другой лист).
    if (nestTaskRef.current) { nestTaskRef.current.cancel(); nestTaskRef.current = null; setNestBusy(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawMode, currentSheetId]);
  // Пока панель открыта, новая модель на листе (шаблон, «+ Фигура») сразу
  // становится «Что» — так заполнение продолжается по очереди.
  const nestKnownRef = useRef({ sheet: null, ids: new Set() });
  useEffect(() => {
    const ids = figures.filter((f) => !f.nestingGroup && !f.nestFrame).map((f) => f.id);
    if (nestOpen && nestHere && nestKnownRef.current.sheet === currentSheetId) {
      const fresh = ids.filter((id) => !nestKnownRef.current.ids.has(id));
      if (fresh.length) setNestRoles((prev) => ({ ...prev, ...Object.fromEntries(fresh.map((id) => [id, "source"])) }));
    }
    nestKnownRef.current = { sheet: currentSheetId, ids: new Set(ids) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [figures, nestOpen, currentSheetId]);
  // Перемычки: режим и отметки в таблице; после раскладки правка настроек
  // сразу меняет перемычки на листе.
  const [nestBridgeItems, setNestBridgeItems] = useState({});
  const bridgeSettings = () => ({
    count: Math.floor(evalNumber(nestBridges.count) || 0),
    width: evalNumber(nestBridges.width) || 0,
    gap: evalNumber(nestGap) || 0,
    mode: nestBridges.mode || "nest",
    items: nestBridgeItems,
    targetIds: Object.entries(nestRoles).filter(([, r]) => r === "target").map(([id]) => id),
    makeFrame: (data) => makeFigure({ ...data, model: tr("Рамка заполнения") }),
  });
  const bridgeKey = JSON.stringify([nestBridges, nestBridgeItems, nestGap, nestRoles]);
  useEffect(() => {
    if (!nestOpen || !nestSession) return;
    const flag = (list) => {
      const next = applyBridgeFlags(list, bridgeSettings());
      return next.length === list.length && next.every((f, i) => f === list[i]) ? list : next;
    };
    // На листах раскроя или на этом листе — где лежат копии.
    if (nestMode === "sheets") updateNestSheets((figs) => ({ figures: flag(figs) }));
    else setFigures(flag);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bridgeKey]);
  // Аналитика: сколько ещё каждой детали поместится в свободное место при
  // заданных количествах остальных «Что». Пересчёт после каждой правки полей
  // и после раскладки (с задержкой — расчёт тяжёлый).
  const [nestCaps, setNestCaps] = useState({});
  const [nestCapsBusy, setNestCapsBusy] = useState(false);
  const nestCapsKey = nestOpen ? JSON.stringify([nestRoles, nestCounts, nestGap, nestSession?.placedBy || null, nestMode === "here" ? figures.map((f) => [f.id, f.transform?.offsetX, f.transform?.offsetY, f.transform?.angle]) : nestPlane, nestItems.map((it) => it.id), workPlane, nestArea, nestMode, nestMirror]) : "";
  useEffect(() => {
    if (!nestOpen || !nestCapsOn) { setNestCaps({}); setNestCapsBusy(false); return undefined; }
    // Пока идёт раскладка, «Влезет» не считается (не мешает ей).
    if (nestBusy) return undefined;
    const ids = nestItems.filter((it) => nestRoles[it.id] !== "target").map((it) => it.id).slice(0, 10);
    if (!ids.length) { setNestCaps({}); return undefined; }
    setNestCapsBusy(true);
    let task = null, alive = true;
    // Считается в фоновом потоке; новая правка прерывает прежний расчёт.
    const timer = setTimeout(() => {
      const done = nestSession?.placedBy || {};
      const counts = {};
      for (const [k, v] of Object.entries(nestCounts)) {
        const n = evalNumber(v);
        if (Number(n) > 0) { const left = Math.floor(n) - (done[k] || 0); if (left > 0) counts[k] = left; }
      }
      // Новые листы: сколько ляжет на один чистый лист.
      const onSheet = nestMode === "sheets";
      const away = (f) => ({ ...f, transform: { ...(f.transform || {}), offsetX: 1e7, offsetY: 0 } });
      const onlySources = Object.fromEntries(Object.entries(nestRoles).filter(([, v]) => v === "source"));
      task = runNestTask("caps", onSheet
        ? [nestFigures.filter(isNestSource).map(away), onlySources, counts, evalNumber(nestGap), ids, nestPlane, { mirror: nestMirror }]
        : [figures, nestRoles, counts, evalNumber(nestGap), ids, nestArea ? { ...workPlane, area: nestArea } : workPlane, { mirror: nestMirror }]);
      task.promise
        .then((caps) => { if (alive) setNestCaps(caps || {}); }, () => { if (alive) setNestCaps({}); })
        .finally(() => { if (alive) setNestCapsBusy(false); });
    }, 600);
    return () => { alive = false; clearTimeout(timer); task?.cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nestCapsKey, nestBusy, nestCapsOn]);
  // Раскладку можно прервать (кнопка «Остановить»).
  const nestTaskRef = useRef(null);
  const stopNest = () => {
    nestTaskRef.current?.cancel();
    nestTaskRef.current = null;
    setNestBusy(false);
    notify(tr("Раскладка остановлена."), "info");
  };
  // Метки разложенных копий: → (копии) => надписи листа, закреплённые на них.
  const nestLabeler = () => {
    const srcNums = {};
    if (nestNumbers) for (const t of nestTexts) if (t.figId != null && isNumberText(t) && !srcNums[t.figId]) srcNums[t.figId] = t;
    // Метка копии — «фигура-порядковый-группа»: что включено галочками. У исходной
    // детали нет части (не задана при делении) — берётся здесь: порядковый номер из
    // списка «Заполнить», группа одинаковых — по форме исходных деталей.
    const flags = nestLabel;
    const parseLegacy = (t) => { const p = String(t?.text || "").replace(/\./g, "").split(/[-/]/).map(Number); return { serial: p[0] > 0 ? p[0] : 0, group: p.length > 1 && p[1] > 0 ? p[1] : 0 }; };
    const regionOf = (sid) => {
      try {
        const sf = nestFigures.find((f) => f.id === sid);
        const rg = sf ? figureRegions(sf).sort((x, y) => Math.abs(polygonArea(y.outer)) - Math.abs(polygonArea(x.outer)))[0] : null;
        return rg ? { outer: rg.outer, innerHoles: rg.holes || [] } : {};
      } catch { return {}; }
    };
    const groupOfSrc = {};
    if (nestNumbers && flags.group) {
      // По всем «Что», а не по лежащим на листе: группы одинаковы на всех листах.
      const ids = nestFigures.filter((f) => nestRoles[f.id] === "source").map((f) => f.id);
      const gs = pieceGroups(ids.map(regionOf));
      ids.forEach((id, i) => { groupOfSrc[id] = gs[i] || 0; });
    }
    const partsOf = (sid) => {
      const sf = nestFigures.find((f) => f.id === sid);
      const old = srcNums[sid] ? parseLegacy(srcNums[sid]) : null;
      return {
        fig: sf?.figNo,
        serial: sf?.label?.serial || old?.serial || (sf ? nestFigures.indexOf(sf) + 1 : 0),
        group: sf?.label?.group || old?.group || groupOfSrc[sid] || 0,
      };
    };
    // Место метки — у стыка (конца) детали на отступе «от края», цифры вдоль её
    // линий. У исходной детали уже стоит такая же метка — берётся её место.
    const edge = Math.max(0, Number(evalNumber(nestLabel.edge ?? 10)) || 0);
    const scale = Math.max(10, Number(evalNumber(nestLabel.scale ?? 100)) || 100);
    const spotCache = {};
    const spotFor = (sid, text) => {
      if (spotCache[sid] !== undefined) return spotCache[sid];
      const t = srcNums[sid];
      const srcFig = nestFigures.find((f) => f.id === sid);
      const lab = srcFig?.label;
      let res = null;
      if (t && Number.isFinite(t.la) && String(t.text).trim() === text && (lab?.edge ?? 10) === edge && (lab?.scale ?? 100) === scale) {
        res = { lx: Number(t.lx) || 0, ly: Number(t.ly) || 0, la: t.la, size: t.size, mirror: !!t.mirror };
      } else {
        try {
          const rg = srcFig ? figureRegions({ ...srcFig, transform: { offsetX: 0, offsetY: 0, angle: 0 } }).sort((a, b) => Math.abs(polygonArea(b.outer)) - Math.abs(polygonArea(a.outer)))[0] : null;
          if (rg) {
            const hp = holeParamsOf(srcFig.exportState || {});
            const drills = (hp ? generateHoles(srcFig.data, hp) : []).map((h) => ({ x: h.cx, y: h.cy, r: Number(h.reach) || Number(h.r) || 0 }));
            const ct = { outer: rg.outer, holes: rg.holes || [], drills, flat: srcFig.exportState?.pieceJoints?.outers?.all ? tessellateContour(srcFig.exportState.pieceJoints.outers.all, 3) : null };
            const base = spreadLabelSpots([ct], edge, scale / 100)[0];
            const p = labelPlace(ct, { joint: lab?.at || null, spot: base, text, size: base.size, edge });
            if (p) res = { lx: p.x, ly: p.y, la: p.angle, size: clampTextSize(p.size), mirror: !!(t?.mirror || srcFig.mirrored) };
          }
        } catch { res = null; }
      }
      spotCache[sid] = res;
      return res;
    };
    // Зеркальная копия: место и поворот метки — от зеркала исходной детали.
    const mirrorCache = {};
    const mirrorSpot = (sid, sp, base) => {
      const k = `${sid}|${base}`;
      if (mirrorCache[k]) return mirrorCache[k];
      const src = nestFigures.find((f) => f.id === sid);
      const m = src && mirrorFigure({ ...src, transform: { offsetX: 0, offsetY: 0, angle: base } }, [{ id: "m", figId: sid, text: "1", lx: sp.lx, ly: sp.ly, la: sp.la, size: sp.size, ...(sp.mirror ? { mirror: true } : {}) }]);
      const t = m?.texts?.[0];
      return (mirrorCache[k] = t ? { ...sp, lx: t.lx, ly: t.ly, la: t.la, mirror: !!t.mirror } : sp);
    };
    return (list) => (nestNumbers ? list.map((c) => {
      const text = labelText(partsOf(c.nestSourceId), flags);
      const sp0 = text ? spotFor(c.nestSourceId, text) : null;
      if (!sp0) return null;
      const sp = c.nestBase != null ? mirrorSpot(c.nestSourceId, sp0, c.nestBase) : sp0;
      const p = figureToPlan(c.transform, sp.lx, sp.ly);
      return { id: makeTextId(), text, x: p.x, y: p.y, size: sp.size, figId: c.id, lx: sp.lx, ly: sp.ly, la: sp.la, ...(sp.mirror ? { mirror: true } : {}) };
    }).filter(Boolean) : []);
  };
  // Правка меток в панели после раскладки сразу меняет метки всех копий (и на
  // дополнительных листах), сама раскладка не пересчитывается.
  const [relabelTick, setRelabelTick] = useState(0);
  useEffect(() => {
    if (!relabelTick || !nestOpen || !nestSession) return;
    const labelsFor = nestLabeler();
    const redo = (figs, list) => {
      const copies = figs.filter((f) => f.nestingGroup && !f.nestFrame);
      const ids = new Set(copies.map((f) => f.id));
      return [...(list || []).filter((t) => !(ids.has(t.figId) && isNumberText(t))), ...labelsFor(copies)];
    };
    if (nestMode === "sheets") updateNestSheets((figs, list) => ({ texts: redo(figs, list) }));
    else setTexts((prev) => redo(figures, prev));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relabelTick]);
  // mode: "continue" — разложенное остаётся, докладывается недостающее;
  // "redo" — выбранные копии (nestRedo: выделенные вручную или все, кроме
  // передвинутых) убираются и раскладываются заново, поиск дольше.
  // Номер попытки «Пересчитать»: каждое нажатие — новый поиск.
  const nestSeedRef = useRef(0);
  const nestLastRef = useRef(null); // значения последней раскладки — для сравнения «стало ли плотнее»
  const changeNestDest = (v) => { setNestDest(v); setNestError(""); if (v === "sheets") { setNestArea(null); setNestAreaPick(false); } };
  // Записать раскладку на листы раскроя. relay — копии, которые убираются;
  // pages — [{ sheetId | null, figs, texts }]; новые листы занимают опустевшие.
  const applyNestSheets = (relay, pages, { keepEmpty = false } = {}) => {
    const cur = sheetsRef.current;
    const own = nestExtra();
    const restOf = new Map(own.map((x) => [x.id, x.snap.figures.filter((f) => !relay.has(f.id) && !f.nestFrame && !isEmptyFigures([f]))]));
    const other = (x) => (x.snap.notes || []).length || (x.snap.bgImages || []).length || (x.snap.drawObjects || []).length || (x.snap.texts || []).some((t) => t.figId == null);
    const used = new Set(pages.map((p) => p.sheetId).filter(Boolean));
    const slots = own.filter((x) => !restOf.get(x.id).length && !used.has(x.id) && x.snap.viewMode !== "draw").map((x) => x.id);
    const taken = new Set(cur.filter((x) => x.bookId === currentBookId).map((x) => x.name));
    const nameFor = (id) => { if (id) taken.delete(cur.find((x) => x.id === id)?.name); const n = nestSheetName(tr("Раскрой"), nestPlane, taken); taken.add(n); return n; };
    const put = new Map(); // id листа → страницы
    const made = [];
    for (const p of pages) {
      const id = p.sheetId || slots.shift();
      if (id) { if (!put.has(id)) put.set(id, { list: [], fresh: !p.sheetId }); put.get(id).list.push(p); continue; }
      made.push({ id: makeSheetId(), bookId: currentBookId, name: nameFor(null), auto: false, nestOf: nestHome, snap: { ...emptySnap(), figures: applyBridgeFlags(p.figs, bridgeSettings()), workPlane: nestPlane, viewMode: "all", texts: p.texts } });
    }
    let live = null, gone = false;
    const kept = cur.flatMap((x) => {
      const me = own.find((q) => q.id === x.id);
      if (!me) return [x];
      const add = put.get(x.id);
      const removed = me.snap.figures.some((f) => relay.has(f.id));
      if (!add && !removed) return [x];
      const figs = applyBridgeFlags([...restOf.get(x.id), ...(add?.list.flatMap((p) => p.figs) || [])], bridgeSettings());
      const list = [...(me.snap.texts || []).filter((t) => !relay.has(t.figId)), ...(add?.list.flatMap((p) => p.texts) || [])];
      if (!figs.length && !other(me) && !keepEmpty) { if (x.id === currentSheetId) gone = true; return []; }
      const next = { figures: figs.length ? figs : [makeFigure(EMPTY_DATA)], texts: list, workPlane: add?.fresh ? nestPlane : me.snap.workPlane };
      const meta = { ...x, ...(figs.length ? {} : { nestOf: undefined }), ...(add?.fresh ? { name: nameFor(x.id) } : {}) };
      if (x.id === currentSheetId) { live = next; return [meta]; }
      return [{ ...meta, snap: { ...x.snap, ...next, activeIndex: 0, modelHistory: null } }];
    });
    // Новые листы — вкладками сразу за листом с деталями и прежними листами
    // раскроя; первые пять встают рядом на рабочей области.
    let at = kept.findIndex((x) => x.id === nestHome);
    kept.forEach((x, i) => { if (x.nestOf === nestHome) at = Math.max(at, i); });
    let next = [...kept.slice(0, at + 1), ...made, ...kept.slice(at + 1)];
    const shown = kept.filter((x) => x.nestOf === nestHome && (x.table || x.id === currentSheetId)).length;
    const beside = made.slice(0, Math.max(0, 5 - shown)).map((x) => x.id);
    if (beside.length && !isMobile) next = putOnTable(next, gone ? nestHome : currentSheetId, beside);
    dirtyBooksRef.current.add(currentBookId);
    if (gone) goToSheet(nestHome, next, false);
    else {
      setSheets(next);
      if (live) { setFigures(withLoose(live.figures)); setTexts(live.texts); setWorkPlane(live.workPlane); setActiveIndex(0); }
    }
    return { added: made.length, live: gone ? null : live };
  };
  // Убрать раскрой: все разложенные копии и листы, где кроме них ничего нет.
  const removeNest = async () => {
    const copies = nestLaid.flatMap((x) => x.figures);
    if (!copies.length) return;
    const ok = await confirmDialog({
      title: tr("Убрать раскрой?"),
      description: nestMode === "sheets" ? tr("Разложенные детали ({0}) и листы раскроя будут удалены. Исходные детали остаются.", copies.length) : tr("Разложенные детали ({0}) будут удалены. Исходные детали остаются.", copies.length),
      confirmText: tr("Убрать"),
    });
    if (!ok) return;
    const ids = new Set(copies.map((f) => f.id));
    nestLastRef.current = null;
    if (nestMode === "sheets") { applyNestSheets(ids, []); return; }
    setFigures((prev) => { const rest = prev.filter((f) => !ids.has(f.id) && !f.nestFrame); return rest.length ? rest : [makeFigure(EMPTY_DATA)]; });
    setTexts((prev) => prev.filter((t) => !ids.has(t.figId)));
  };
  const runNest = async (mode = "continue") => {
    setNestBusy(true);
    setNestError("");
    setNestSheetNo(0);
    setNestUnfit([]);
    try {
      await new Promise((resolve) => setTimeout(resolve, 30));
      const gap = Math.max(0, Number(evalNumber(nestGap)) || 0);
      const onSheets = nestMode === "sheets";
      const redo = mode === "redo";
      const copies = nestLaid.flatMap((x) => x.figures);
      const relay = redo ? nestRedo.ids : new Set();
      const partial = redo && nestRedo.partial;
      const tally = (list) => { const m = {}; for (const f of list) m[f.nestSourceId ?? f.id] = (m[f.nestSourceId ?? f.id] || 0) + 1; return m; };
      const stay = tally(copies.filter((f) => !relay.has(f.id)));
      const want = Object.fromEntries(Object.entries(nestCounts).map(([k, v]) => [k, evalNumber(v)]));
      if (nestQty.mode === "each" && !partial) {
        const n = evalNumber(nestQty.each);
        if (!(Number(n) > 0)) throw new Error(tr("Укажите, сколько раскладывать каждой детали."));
        for (const f of nestFigures) if (nestRoles[f.id] === "source") want[f.id] = n;
      }
      // Что раскладываем и сколько: заданное количество минус то, что уже лежит.
      const counts = {};
      let sources = nestFigures.filter((f) => nestRoles[f.id] === "source" && isNestSource(f));
      if (partial) {
        const again = copies.filter((f) => relay.has(f.id));
        const n = tally(again);
        // Исходной детали уже нет — образцом служит сама копия.
        sources = Object.keys(n).map((id) => nestFigures.find((f) => String(f.id) === id) || again.find((f) => String(f.nestSourceId ?? f.id) === id));
        sources.forEach((f, i) => { counts[f.id] = n[Object.keys(n)[i]]; });
      } else {
        sources = sources.filter((f) => {
          if (!(Number(want[f.id]) > 0)) return true;
          const left = Math.floor(want[f.id]) - (stay[f.id] || 0);
          if (left > 0) counts[f.id] = left;
          return left > 0;
        });
      }
      if (!sources.length) throw new Error(tr("Заданное количество уже разложено — увеличьте его, добавьте модель или нажмите «Пересчитать»."));
      for (const f of sources) if (!f.nestKey && !f.nestingGroup) f.nestKey = `k${Date.now().toString(36)}_${f.id}`;
      cancelNestTask("caps");
      const seed = redo ? ++nestSeedRef.current : 0;
      const even = nestQty.mode === "even" && !partial;
      // Время поиска: первая раскладка — быстро, «Пересчитать» — думает дольше.
      const t0 = Date.now();
      const thinkMs = () => { const left = (redo ? 60000 : 25000) - (Date.now() - t0); return Math.max(redo ? 2500 : 1500, Math.min(redo ? 15000 : 5000, left / 2)); };
      // Одна раскладка в фоне; null — её прервали.
      const runOne = async (figs, rl, cn, plane, evenly = false) => {
        const task = runNestTask("nest", [figs, rl, cn, gap, plane, { even: evenly, seed, mirror: nestMirror, thinkMs: thinkMs(), ...(redo ? { patience: 160 } : {}) }]);
        nestTaskRef.current = task;
        const out = await task.promise;
        if (nestTaskRef.current !== task) return null;
        nestTaskRef.current = null;
        return out;
      };
      const isTarget = (f) => nestRoles[f.id] === "target";
      let res = null;
      if (onSheets) {
        const existing = nestExtra().filter((x) => x.snap.viewMode !== "draw")
          .map((x) => ({ id: x.id, plane: x.snap.workPlane, figures: x.snap.figures.filter((f) => !relay.has(f.id) && !f.nestFrame && !isEmptyFigures([f])) }))
          .filter((x) => x.figures.length)
          .sort((p, q) => (q.id === currentSheetId) - (p.id === currentSheetId));
        res = await nestOnSheets({ sources, counts, plane: nestPlane, existing, even, run: runOne, onSheet: setNestSheetNo });
      } else {
        const roles = { ...Object.fromEntries(figures.filter(isTarget).map((f) => [f.id, "target"])), ...Object.fromEntries(sources.map((f) => [f.id, "source"])) };
        const one = await runOne([...figures.filter((f) => !relay.has(f.id)), ...sources.filter((f) => relay.has(f.id)).map((f) => ({ ...f, transform: { ...f.transform, offsetX: 1e7 } }))], roles, counts, nestArea ? { ...workPlane, area: nestArea } : workPlane, even);
        res = one && { pages: [{ sheetId: currentSheetId, results: one.results }], left: {}, stop: "" };
      }
      if (!res) return;
      if (res.stop === "nofit") {
        const r0 = (v) => Math.round(v);
        setNestUnfit(Object.entries(res.left).map(([id, n]) => {
          const f = sources.find((x) => String(x.id) === id);
          const pts = f ? figureRegions({ ...f, transform: { offsetX: 0, offsetY: 0, angle: 0 } }).flatMap((r) => r.outer) : [];
          const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
          return { id: f?.id ?? id, name: nestItems.find((it) => String(it.id) === id)?.name || tr("Деталь"), left: n, w: r0(Math.max(...xs) - Math.min(...xs)), h: r0(Math.max(...ys) - Math.min(...ys)) };
        }));
      }
      const total = res.pages.reduce((n, p) => n + p.results.length, 0);
      if (!total && onSheets) throw new Error(tr("Детали не помещаются даже на пустой лист {0} × {1} мм — увеличьте лист или разделите деталь.", nestPlane.width, nestPlane.height));
      if (!total) throw new Error(figures.some(isTarget) ? tr("Выбранные макеты не помещаются в доступную область основы.") : nestArea ? tr("Выбранные макеты не помещаются в обведённую область.") : tr("Выбранные макеты не помещаются в свободное место рабочей плоскости."));
      const group = `nest-${Date.now()}`;
      const byId = {};
      const makeCopies = (list) => list.map((r) => {
        const source = sources.find((f) => f.id === r.sourceId);
        let copy = makeFigure(source.data);
        copy.transform = r.transform;
        copy.color = source.color;
        copy.exportState = { ...(source.exportState || DEFAULT_EXPORT_STATE) };
        if (copy.exportState.bridges?.auto) delete copy.exportState.bridges;
        if (source.mirrored) copy.mirrored = true;
        if (source.label) copy.label = source.label;
        if (r.mirrored) {
          const m = mirroredCopy(copy, r);
          if (m) { copy = m.figure; copy.nestBase = r.base || 0; }
        }
        copy.nestingGroup = group;
        copy.nestSourceId = source.nestingGroup ? source.nestSourceId ?? source.id : source.id;
        copy.nestSourceKey = source.nestingGroup ? source.nestSourceKey || null : source.nestKey;
        copy.nestAt = nestAtOf(copy.transform);
        // Копия — та же деталь: номер фигуры и части метки исходной детали.
        copy.figNo = source.figNo > 0 ? source.figNo : 0;
        copy.nestingTargetId = r.targetId;
        byId[r.sourceId] = (byId[r.sourceId] || 0) + 1;
        return copy;
      });
      const labelsFor = nestLabeler();
      const pages = res.pages.filter((p) => p.results.length).map((p) => { const figs = makeCopies(p.results); return { sheetId: p.sheetId, figs, texts: labelsFor(figs) }; });
      const notes = [];
      let added = 0;
      if (onSheets) {
        // «Пересчитать» всё с теми же значениями: новая раскладка заменяет
        // прежнюю, только если она не хуже (меньше листов или занятая полоса).
        const key = JSON.stringify([counts, gap, nestPlane, nestMirror, sources.map((f) => [f.id, f.transform?.angle || 0])]);
        const pct = (u) => `${Math.round(u.share * 100)}`;
        const was = sheetsUse(nestLaid.map((x) => ({ figures: x.figures, plane: x.plane })));
        const now = sheetsUse(pages.map((p) => ({ figures: p.figs, plane: nestPlane })));
        if (redo && !partial && relay.size === copies.length) {
          if (nestLastRef.current === key && total <= copies.length && !copies.some(movedByHand) && (total < copies.length || !denserOrSame(now, was))) {
            notify(tr("Плотнее не получилось — оставлена прежняя раскладка (листов: {0}, занято {1} %). Нажмите «Пересчитать» ещё раз — поиск пойдёт другим путём.", was.sheets, pct(was)), "info");
            return;
          }
          notes.push(tr("Было: листов {0}, занято {1} %. Стало: листов {2}, занято {3} %.", was.sheets, pct(was), now.sheets, pct(now)));
        }
        nestLastRef.current = partial ? null : key;
        const done = applyNestSheets(relay, pages);
        added = done.added;
        // Пересчитанные вручную выбранные остаются выделенными — можно повторить.
        const mine = partial && done.live ? done.live.figures.filter((f) => f.nestingGroup === group).map((f) => f.id) : [];
        setFigSelIds(mine.length > 1 ? mine : []);
        if (!nestHere && done.live) {
          setNoSelId(mine.length ? null : done.live.figures[0]?.id ?? null);
          if (mine.length) setActiveIndex(done.live.figures.findIndex((f) => f.id === mine[0]));
        }
      } else {
        const figs = pages.flatMap((p) => p.figs);
        setFigures((prev) => applyBridgeFlags([...prev.filter((f) => !relay.has(f.id)), ...figs], bridgeSettings()));
        setTexts((prev) => [...prev.filter((t) => !relay.has(t.figId)), ...pages.flatMap((p) => p.texts)]);
        const mine = partial ? figs.map((f) => f.id) : [];
        if (partial) setFigSelIds(mine.length > 1 ? mine : []);
      }
      if (!partial) setNestSelBase(selectedFigureIdList.join());
      if (added) notes.push(tr("Добавлено листов: {0} — рядом и во вкладках внизу.", added));
      if (partial) notes.push(tr("Пересчитаны только выделенные, остальные на своих местах."));
      if (redo && nestRedo.moved) notes.push(tr("Передвинутые вручную остались на месте: {0}.", nestRedo.moved));
      if (res.stop === "nofit") notes.push(tr("Остаток не помещается даже на пустой лист."));
      if (res.stop === "max") notes.push(tr("Добавлено {0} листов за раз — для остатка нажмите «Продолжить».", MAX_EXTRA_SHEETS));
      for (const f of sources) {
        const need = Number(counts[f.id]) > 0 ? Math.floor(counts[f.id]) : null, got = byId[f.id] || 0;
        const name = nestItems.find((it) => it.id === f.id)?.name || tr("Деталь");
        if (sources.length <= 6 || (need && got < need)) notes.push(need && got < need ? tr("«{0}»: поместилось {1} из {2}.", name, got, need) : `«${name}»: ${got}`);
      }
      const flipped = pages.flatMap((p) => p.figs).filter((f) => f.nestBase != null).length;
      if (flipped) notes.push(tr("Отзеркалено деталей: {0} (красный контур).", flipped));
      if (total > NEST_WARN_COUNT) notes.push(tr("Размещено {0} деталей — работа с листом может замедлиться.", total));
      notify([tr("Размещено деталей: {0}.", total), ...notes].join("\n"), "success");
      // Панель остаётся открытой, роли и количества не сбрасываются.
    } catch (e) {
      setNestError(e.message || tr("Не удалось выполнить раскладку."));
    } finally {
      setNestBusy(false);
      setNestSheetNo(0);
    }
  };
  // Режим DXF: инструменты по контурам фигур и порядок резки.
  const [cutPanelOpen, setCutPanelOpen] = useState(false);
  const [toolOrder, setToolOrder] = useStoredState("dxf.toolOrder", CUT_TOOLS.map((t) => t.id), (v) => Array.isArray(v));
  const [innerFirst, setInnerFirst] = useStoredState("dxf.innerFirst", true, (v) => typeof v === "boolean");
  useEffect(() => { setToolPrefs({ layers: toolLayers, order: validOrder(toolOrder), innerFirst }); }, [toolLayers, toolOrder, innerFirst]);
  useEffect(() => { if (drawMode) setCutPanelOpen(false); }, [drawMode]);
  const assignCutTool = (role, tool) => {
    const ids = selectedFigureIdList;
    setFigures((prev) => prev.map((f) => {
      if (!ids.includes(f.id)) return f;
      const cut = { ...(f.data.cut_tools || {}) };
      if (tool) cut[role] = tool; else delete cut[role];
      return { ...f, data: { ...f.data, cut_tools: Object.keys(cut).length ? cut : undefined } };
    }));
  };
  // Узел внутри «Инструментов», куда DxfExportPanel выводит отверстия / деление / шип-паз.
  // Окна фигур на панели инструментов (компьютер): деление, шип-паз,
  // отверстия, инструменты резки; «all» — всё сразу (кнопка «Инструменты»).
  const [figPanel, setFigPanel] = useState(null);
  // Вкладка окна «Разделить на части» (на «Отверстиях» подсвечивается ряд).
  const [splitTab, setSplitTab] = useState("split");
  const [slotSplit, setSlotSplit] = useState(null);
  const [slotJoint, setSlotJoint] = useState(null);
  const [slotHoles, setSlotHoles] = useState(null);
  const [slotChamfer, setSlotChamfer] = useState(null);
  useEffect(() => { setFigPanel((p) => (p === "copy" ? p : null)); }, [drawMode]);
  // Окно открывается рядом с нажатой кнопкой (справа от панели инструментов,
  // под кнопкой в шапке) и перетаскивается за заголовок.
  const [figPanelPos, setFigPanelPos] = useState(null);
  const lastBtnRef = useRef(null);
  useEffect(() => {
    const onDown = (e) => { const b = e.target?.closest?.("button"); if (b) lastBtnRef.current = b; };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, []);
  const FIG_PANEL_W = 340;
  const clampPanelPos = (x, y) => ({
    x: Math.max(8, Math.min(window.innerWidth - FIG_PANEL_W - 8, x)),
    y: Math.max(8, Math.min(window.innerHeight - 120, y)),
  });
  const toggleFigPanel = (k) => {
    setNestOpen(false);
    setPropsOpen(false);
    const btn = lastBtnRef.current;
    if (figPanel !== k && btn?.isConnected) {
      const r = btn.getBoundingClientRect();
      const inHeader = !!btn.closest("header");
      setFigPanelPos(clampPanelPos(inHeader ? r.left : (btn.closest("[data-draw-toolbar]")?.getBoundingClientRect().right ?? r.right) + 8, inHeader ? r.bottom + 6 : r.top - 6));
    } else if (figPanel !== k) setFigPanelPos(null);
    setFigPanel((prev) => (prev === k ? null : k));
  };
  const startPanelDrag = (e) => {
    if (e.button !== 0 || e.target.closest("button")) return;
    const box = e.currentTarget.parentElement.getBoundingClientRect();
    const dx = e.clientX - box.left, dy = e.clientY - box.top;
    const move = (ev) => setFigPanelPos(clampPanelPos(ev.clientX - dx, ev.clientY - dy));
    const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    e.preventDefault();
  };
  const toolsSlots = drawMode ? null : { split: slotSplit, joint: slotJoint, holes: slotHoles, chamfer: slotChamfer };
  const cutToolsProps = (inline) => ({
    inline,
    selected: figures.filter((f) => selectedFigureIdList.includes(f.id)),
    onAssign: assignCutTool,
    order: validOrder(toolOrder), onOrder: setToolOrder,
    innerFirst, onInnerFirst: setInnerFirst,
    layers: toolLayers, onLayers: setToolLayers,
    onBridges: (bridges) => setFigures((prev) => prev.map((f) => (selectedFigureIdList.includes(f.id) ? { ...f, exportState: { ...(f.exportState || DEFAULT_EXPORT_STATE), bridges: { ...(f.exportState?.bridges || {}), ...bridges } } } : f))),
    onClose: () => setCutPanelOpen(false),
  });
  const slotDivs = (kinds) => (
    <>
      {kinds.includes("split") && <div ref={setSlotSplit} className="border-b border-zinc-200 pb-3 last:border-0 last:pb-0" />}
      {kinds.includes("joint") && <div ref={setSlotJoint} className="border-b border-zinc-200 pb-3 last:border-0 last:pb-0" />}
      {kinds.includes("holes") && <div ref={setSlotHoles} className="border-b border-zinc-200 pb-3 last:border-0 last:pb-0" />}
      {kinds.includes("chamfer") && <div ref={setSlotChamfer} className="border-b border-zinc-200 pb-3 last:border-0 last:pb-0" />}
    </>
  );
  // Телефон — плавающая панель со всем сразу.
  const cutPanel = isMobile && cutPanelOpen && !drawMode ? (
    <CutToolsPanel {...cutToolsProps(false)}>{slotDivs(["split", "joint", "holes", "chamfer"])}</CutToolsPanel>
  ) : null;
  const FIG_PANEL_TITLES = { split: "Разделить на части", joint: "Шип-паз", holes: "Отверстия", chamfer: "Фаска отверстий", cut: "Инструменты и порядок резки", all: "Инструменты", copy: "Копировать" };
  const FIG_PANEL_ICONS = { split: Scissors, joint: Puzzle, holes: CircleDot, chamfer: Disc, cut: Flame, all: Paintbrush, copy: Copy };
  const figPanelEl = !isMobile && figPanel && (!drawMode || figPanel === "copy") ? (() => {
    const Icon = FIG_PANEL_ICONS[figPanel];
    const kinds = figPanel === "all" ? ["split", "joint", "holes", "chamfer"] : [figPanel];
    const pos = figPanelPos;
    return createPortal(
      <div
        className={`${pos ? "fixed" : "fixed right-3 top-16"} z-40 flex w-[340px] flex-col rounded-lg border border-zinc-200 bg-white text-xs shadow-xl`}
        style={pos ? { left: pos.x, top: pos.y, maxHeight: `calc(100vh - ${Math.round(pos.y) + 12}px)` } : { maxHeight: "calc(100vh - 80px)" }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="flex cursor-move select-none items-center gap-2 border-b border-zinc-100 px-3 py-2" onPointerDown={startPanelDrag} onDoubleClick={() => setFigPanelPos(null)} title={tr("Перетащите окно за заголовок")}>
          <Icon className="h-4 w-4" />
          <span className="flex-1 font-semibold">{tr(FIG_PANEL_TITLES[figPanel])}</span>
          <button type="button" onClick={() => setFigPanel(null)} className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label={tr("Закрыть")}><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3 overflow-auto px-3 py-2">
          {figPanel === "copy" ? (drawMode ? (
            drawSelectedIds.length
              ? <MoveCopyPanel count={drawSelectedIds.length} onMove={(dx, dy) => moveDrawObjects(drawSelectedIds, dx, dy)} onCopy={(dx, dy, k) => copyDrawObjects(drawSelectedIds, dx, dy, k)} />
              : <p className="text-[11px] text-zinc-500">{tr("Выделите объекты на листе.")}</p>
          ) : (
            selectedFigureIndices.some((i) => figures[i] && !isEmptyFigures([figures[i]]))
              ? <MoveCopyPanel count={selectedFigureIndices.length} onMove={moveSelectedFigures} onCopy={copySelectedFigures} hint={tr("Правый щелчок → «Копировать» / «Вставить» — копия встаёт рядом с местом щелчка, на свободное место листа.")} />
              : <p className="text-[11px] text-zinc-500">{tr("Выделите фигуру на листе.")}</p>
          )) : (<>
          {!figures[activeIndex] && <p className="text-[11px] text-zinc-500">{tr("Выделите фигуру на листе.")}</p>}
          {slotDivs(kinds)}
          {(figPanel === "cut" || figPanel === "all") && <CutToolsPanel {...cutToolsProps(true)} />}
          </>)}
        </div>
      </div>,
      document.body,
    );
  })() : null;

  const nestPanel = nestOpen ? (
    <NestPanel
      items={nestItems} roles={nestRoles} counts={nestCounts}
      onRole={setNestRole} onCount={(id, v) => setNestCounts((prev) => ({ ...prev, [id]: v }))}
      onMarkSelected={markNestSelected}
      selectedCount={selectedFigureIdList.length}
      selectedIds={selectedFigureIdList}
      onPick={(id, add) => {
        // На листе раскроя выделяются копии этой детали — их можно пересчитать отдельно.
        if (!nestHere) { const own = figures.filter((f) => f.nestSourceId === id).map((f) => f.id); setFigSelIds((prev) => (add ? [...new Set([...prev, ...own])] : own)); return; }
        const fi = figures.findIndex((f) => f.id === id); if (fi >= 0) pickFigure(fi, add ? "toggle" : "single");
      }}
      gap={nestGap} onGap={setNestGap}
      bridges={nestBridges} onBridges={setNestBridges}
      bridgeItems={nestBridgeItems} onBridgeItem={(id, on) => setNestBridgeItems((prev) => ({ ...prev, [id]: on }))}
      busy={nestBusy} error={nestError} onRun={runNest} onStop={stopNest} session={nestSession}
      caps={nestCaps} capsBusy={nestCapsBusy} onClose={() => setNestOpen(false)}
      area={nestArea} areaPick={nestAreaPick}
      dest={nestMode} onDest={nestHere ? changeNestDest : undefined} sheetPlane={nestPlane} onSheetPlane={setNestPlane}
      mirror={nestMirror} onMirror={setNestMirror} redo={nestRedo} movedCount={nestLaid.flatMap((x) => x.figures).filter(movedByHand).length} keepMoved={nestKeepMoved} onKeepMoved={setNestKeepMoved}
      onRemove={removeNest} home={nestHere}
      sheetNo={nestSheetNo} unfit={nestUnfit} plane={nestMode === "sheets" ? nestPlane : workPlane}
      numbers={nestNumbers} onNumbers={(v) => { setNestNumbers(v); setRelabelTick((n) => n + 1); }} label={nestLabel} onLabel={(patch) => { setNestLabel((prev) => ({ ...prev, ...patch })); setRelabelTick((n) => n + 1); }} hasFigNo={nestFigures.some((f) => f.figNo > 0 && !f.nestingGroup)}
      capsOn={nestCapsOn} onCapsOn={setNestCapsOn} stats={nestStats}
      qty={nestQty} onQty={(patch) => setNestQty((prev) => ({ ...prev, ...patch }))}
      onAreaPick={() => setNestAreaPick((v) => !v)}
      onAreaClear={() => setNestArea(null)}
    />
  ) : null;
  // Заполнение — только в модели (DXF); в «Рисовании» кнопки нет.
  // Одной фигуры достаточно: без «Куда» она раскладывается по рабочей плоскости.
  const nestButtonDisabled = drawMode || !(nestHere ? figures : nestFigures).some(isNestSource);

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
    // Layihə şablonu: bütün fiqurlar öz yerləri ilə bərpa olunur.
    if (t?.project?.figures?.length) {
      const restored = t.project.figures.map((f) => {
        const fig = makeFigure(f.data);
        fig.transform = { offsetX: 0, offsetY: 0, angle: 0, ...(f.transform || {}) };
        fig.color = f.color ?? null;
        fig.exportState = { ...DEFAULT_EXPORT_STATE, ...(f.exportState || {}) };
        fig.isReverse = f.isReverse === true;
      if (f.nestFrame) fig.nestFrame = true;
      if (f.group) fig.group = f.group;
        return fig;
      });
      setFigures(restored);
      setActiveIndex(Math.min(Number(t.project.activeIndex) || 0, restored.length - 1));
      if (t.project.workPlane) setWorkPlane(t.project.workPlane);
      setProjectTemplateId(t.id);
      // Вкладка, сохранённая в рисовании, открывается своим рисунком.
      if (t.project.viewMode === "draw" && t.project.drawObjects?.length) {
        drawSourceRef.current = { figures: null, objects: null };
        setDrawObjects(t.project.drawObjects);
        setViewMode("draw");
      } else if (drawMode) setDrawObjects(figuresToObjects(restored));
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
    setViewMode(keep2d);
    setViewResetVersion((v) => v + 1);
    setCustomView(false);
  }, [updateActiveData, drawMode, openAsDrawing, figures, activeIndex, workPlane, updateTransform]);

  const handleDxfImport = (result, name, expandPlane) => {
    // Незамкнутые контуры — в «Рисование» как есть (дуги остаются дугами).
    if (result.open) {
      const created = result.drawPaths.map((p) => makeDrawObject(p.points, { closed: p.closed }));
      setDrawObjects((prev) => [...prev, ...created]);
      setDrawSelectedIds(created.map((o) => o.id));
      setDrawSelectedVertex(null);
      if (expandPlane) setWorkPlane((prev) => ({ width: Math.max(prev.width, Math.ceil(result.width)), height: Math.max(prev.height, Math.ceil(result.height)) }));
      setViewMode('draw');
      setViewResetVersion((v) => v + 1);
      const openLeft = created.filter((o) => !o.closed).length;
      notify(openLeft
        ? tr("«{0}»: незамкнутых контуров {1}. Выделены — нажмите «Замкнуть и сгладить».", name, openLeft)
        : tr("«{0}» открыт в «Рисовании»: все контуры замкнулись сами.", name), openLeft ? "info" : "success");
      return;
    }
    const figure = makeFigure({ ...DEFAULT_DATA, construction_type: 'custom', custom_contour: result.custom_contour, model: name, name, side_lengths: [], angles: [], filled: true });
    figure.transform = { ...placeBeside(figures, figure, workPlane), angle: 0 };
    setFigures((prev) => {
      setActiveIndex(prev.length);
      return [...prev, figure];
    });
    if (expandPlane) setWorkPlane((prev) => ({ width: Math.max(prev.width, Math.ceil(result.width)), height: Math.max(prev.height, Math.ceil(result.height)) }));
    setViewMode(keep2d);
    setViewResetVersion((v) => v + 1);
    setCustomView(false);
    setReverseError('');
  };

  // Картинка из «Импорта» или Ctrl+V добавляется подложкой к уже лежащим:
  // первая — по центру на 90 % листа, следующие — в половину листа и на свободное место.
  const handleImportImage = async (pic) => {
    const id = makeBgId();
    setBgImages((prev) => {
      let place = fitBackground(pic.pxW, pic.pxH, workPlane);
      if (prev.length) {
        const half = fitBackground(pic.pxW, pic.pxH, { width: workPlane.width / 2, height: workPlane.height / 2 });
        const spot = placeBox(prev.map(bgBox), { minX: -half.w / 2, maxX: half.w / 2, minY: -half.h / 2, maxY: half.h / 2 }, workPlane);
        place = { ...half, x: spot.offsetX, y: spot.offsetY };
      }
      return [...prev, { id, src: pic.src, name: pic.name, ...place, opacity: 1, hidden: false, locked: false, calibrated: false }];
    });
    setBgSelectedId(id);
    setViewResetVersion((v) => v + 1);
    notify(tr("Картинка «{0}» добавлена подложкой. Задайте масштаб «По двум точкам», чтобы размеры были точными.", pic.name), "success");
  };
  const updateBg = (id, patch) => setBgImages((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  const changeBg = (patch) => { if (bgSelectedId) updateBg(bgSelectedId, patch); };
  // Ctrl+V с картинкой в буфере (скриншот, копия из браузера или Word) — подложка
  // на лист, как через «Импорт». Поля ввода, примечания и чат AI вставляют сами.
  // Буфер фигур и объектов: «Копировать» / «Вырезать» на одном листе, «Вставить»
  // на любом (правый щелчок на чертеже или Ctrl+C / Ctrl+X / Ctrl+V).
  const clipRef = useRef(null);
  const [clipInfo, setClipInfo] = useState(null);
  const [ctxMenu, setCtxMenu] = useState(null);
  const pasteClipRef = useRef(null);
  const copyRef = useRef(null);
  copyRef.current = (cut = false) => {
    let count = 0;
    if (drawMode) {
      const objs = drawObjects.filter((o) => drawSelectedIds.includes(o.id));
      if (!objs.length) { notify(tr("Сначала выделите объекты."), "info"); return; }
      clipRef.current = { kind: "objects", objects: objs.map((o) => ({ ...o, points: o.points.map((p) => ({ ...p })) })) };
      count = objs.length;
      if (cut) {
        setDrawObjects((prev) => prev.filter((o) => !drawSelectedIds.includes(o.id)));
        setDrawSelectedIds([]);
        setDrawSelectedVertex(null);
      }
    } else {
      const figs = selectedFigureIndices.map((i) => figures[i]).filter((f) => f && !isEmptyFigures([f]));
      if (!figs.length) { notify(tr("Сначала выберите фигуру."), "info"); return; }
      clipRef.current = { kind: "figures", figures: serializeFigures(figs) };
      count = figs.length;
      if (cut) deleteSelectedFigures();
    }
    setClipInfo({ kind: clipRef.current.kind, count });
    try { navigator.clipboard?.writeText(CLIP_MARK).catch(() => {}); } catch { /* буфер ОС недоступен — вставка из меню всё равно работает */ }
    notify(cut
      ? tr("Вырезано: {0}. Вставьте на нужном листе: правый щелчок → «Вставить» или Ctrl+V.", count)
      : tr("Скопировано: {0}. Вставьте на нужном листе: правый щелчок → «Вставить» или Ctrl+V.", count), "success");
  };
  // at — точка плана (мм), куда встаёт центр вставки; null — свободное место.
  pasteClipRef.current = (at) => {
    const clip = clipRef.current;
    if (!clip) return;
    if (drawMode) {
      const src = clip.kind === "objects" ? clip.objects : figuresToObjects(restoreFigures(clip.figures));
      if (!src.length) return;
      const box = src.map(objectBounds).reduce((a, b) => ({ minX: Math.min(a.minX, b.minX), maxX: Math.max(a.maxX, b.maxX), minY: Math.min(a.minY, b.minY), maxY: Math.max(a.maxY, b.maxY) }));
      // Рядом с точкой щелчка (Ctrl+V — рядом с оригиналом), на листе и не поверх других.
      const { dx, dy } = placeNear(drawObjects.filter((o) => !o.hidden).map(objectBounds), box, workPlane, at);
      const made = copyObjectsWithStep(src, src.map((o) => o.id), dx, dy, 1);
      setDrawObjects((prev) => [...prev, ...made]);
      setDrawSelectedIds(made.map((o) => o.id));
      setDrawSelectedVertex(null);
      return;
    }
    const list = clip.kind === "figures"
      ? restoreFigures(clip.figures).map((f) => { f.figNo = undefined; delete f.label; return f; })
      : drawingToFigures(clip.objects, { baseData: DEFAULT_DATA, makeFigure }).figures;
    if (!list.length) { notify(tr("В буфере нет замкнутых контуров — в модель вставить нечего."), "info"); return; }
    const keep = isEmptyFigures(figures) ? [] : figures;
    // Вставка целиком, без изменений: рядом с точкой щелчка (Ctrl+V — рядом
    // с оригиналом), на листе и не поверх других фигур.
    const own = unionBounds(list.map(figureBounds));
    const { dx, dy } = placeNear(keep.map(figureBounds).filter(Boolean), own, workPlane, at);
    const regroup = new Map();
    const placed = list.map((f) => {
      const nf = { ...f, transform: { ...f.transform, offsetX: (Number(f.transform?.offsetX) || 0) + dx, offsetY: (Number(f.transform?.offsetY) || 0) + dy } };
      if (f.group) { if (!regroup.has(f.group)) regroup.set(f.group, `g${Date.now().toString(36)}${regroup.size}`); nf.group = regroup.get(f.group); }
      return nf;
    });
    setFigures([...keep, ...placed]);
    setActiveIndex(keep.length + placed.length - 1);
    setFigSelIds(placed.length > 1 ? placed.map((f) => f.id) : []);
    setReverseError("");
  };
  // Правый щелчок на чертеже: объект/фигура под курсором выделяется, меню у курсора.
  const handleCanvasMenu = ({ x, y, mm, hit }) => {
    if (hit?.kind === "hole") { setCtxMenu({ x, y, mm, hole: hit }); return; }
    let hasSel;
    if (drawMode) {
      if (hit?.kind === "object" && !drawSelectedIds.includes(hit.id)) {
        // Правый щелчок по контуру группы выделяет всю группу.
        const g = drawObjects.find((o) => o.id === hit.id)?.group;
        setDrawSelectedIds(g ? drawObjects.filter((o) => o.group === g).map((o) => o.id) : [hit.id]);
      }
      hasSel = !!hit || drawSelectedIds.length > 0;
    } else {
      if (hit?.kind === "figure") pickFigure(hit.index, selectedFigureIdList.includes(figures[hit.index]?.id) ? "keep" : "single");
      hasSel = hit?.kind === "figure" || !isEmptyFigures([figures[activeIndex]].filter(Boolean));
    }
    setCtxMenu({ x, y, mm, hasSel });
  };
  // Ctrl+C / Ctrl+X — копировать / вырезать выделенное (не в полях ввода).
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "g" || k === "п") {
        const t = e.target, tag = (t?.tagName || "").toLowerCase();
        if (tag === "input" || tag === "textarea" || t?.isContentEditable) return;
        e.preventDefault();
        groupKeyRef.current?.(e.shiftKey);
        return;
      }
      if (e.shiftKey) return;
      if (k !== "c" && k !== "x" && k !== "с" && k !== "ч") return;
      const t = e.target;
      const tag = (t?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || t?.isContentEditable) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      if (window.getSelection?.()?.toString()) return;
      e.preventDefault();
      copyRef.current?.(k === "x" || k === "ч");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pasteImageRef = useRef(null);
  pasteImageRef.current = async (file) => {
    try {
      const pic = await readPicture(file);
      if (!file.name || /^image\.(png|jpe?g|gif|webp|bmp)$/i.test(file.name)) pic.name = tr("Картинка из буфера");
      await handleImportImage(pic);
    } catch (e) {
      notify(tr("Не удалось вставить картинку: ") + (e.message || e), "error");
    }
  };
  useEffect(() => {
    const onPaste = (e) => {
      const t = e.target;
      const tag = (t?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || t?.isContentEditable) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const file = [...(e.clipboardData?.items || [])].find((it) => it.kind === "file" && it.type.startsWith("image/"))?.getAsFile();
      // Скопированные здесь фигуры/объекты: в системном буфере — наша метка.
      const text = e.clipboardData?.getData("text/plain") || "";
      if (clipRef.current && (text === CLIP_MARK || (!file && !text))) {
        e.preventDefault();
        pasteClipRef.current?.(null);
        return;
      }
      if (!file) return;
      e.preventDefault();
      pasteImageRef.current?.(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);
  // Новое примечание — внизу справа (над плашкой картинки), курсор сразу в нём.
  const addNote = () => {
    const id = makeNoteId();
    setNotes((list) => [...list, { id, html: "", right: 12 + list.length * 16, bottom: (bgImages.length ? 52 : 12) + list.length * 16, w: 300, h: 150, cw: 0, ch: 0 }]);
    setTimeout(() => document.querySelector(`[data-note="${id}"] [role=textbox]`)?.focus(), 50);
  };

  const deleteBg = async () => {
    if (!bgImage) return;
    if (!(await confirmDialog({ title: tr("Удалить картинку?"), description: tr("Картинка «{0}» будет убрана с листа.", bgImage.name || ""), confirmText: tr("Удалить") }))) return;
    const id = bgImage.id;
    setBgImages((prev) => prev.filter((b) => b.id !== id));
    setBgSelectedId(null);
    setBgCalibrating(false);
  };
  const handleBgCalibrate = async (a, b) => {
    setBgCalibrating(false);
    const measured = Math.hypot(b.x - a.x, b.y - a.y);
    if (!(measured > 0.5)) {
      notify(tr("Точки слишком близко — выберите две разные точки."), "info");
      return;
    }
    const text = await promptDialog({
      title: tr("Масштаб по двум точкам"),
      description: tr("Сейчас между точками {0} мм. Сколько это на самом деле, мм?", Math.round(measured * 10) / 10),
      defaultValue: String(Math.round(measured)),
      confirmText: tr("Применить"),
    });
    if (!text) return;
    const real = evalNumber(text);
    const next = bgImage && bgCalibrate(bgImage, a, b, real);
    if (!next) {
      notify(tr("Введите расстояние числом больше нуля."), "error");
      return;
    }
    updateBg(next.id, next);
    setBgSelectedId(next.id);
    notify(tr("Масштаб картинки задан: ширина {0} мм.", Math.round(next.w)), "success");
  };
  // Выделенная картинка уходит в AI-помощник вложением; AI знает, где она лежит.
  const askAiAboutBg = () => {
    if (!bgImage) return;
    const data = bgImage.src.slice(bgImage.src.indexOf(",") + 1);
    const media = bgImage.src.slice(5, bgImage.src.indexOf(";"));
    aiRequestRef.current?.({
      attachment: { kind: "image", name: bgImage.name || tr("Картинка"), images: [{ media, data, preview: bgImage.src }], background: bgAiInfo(bgImage) },
      text: tr("Создай объекты по картинке-подложке (обведи контуры поверх неё). Сначала спроси размеры, которые непонятны."),
    });
  };

  useEffect(() => {
    if (!textTool) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setTextTool(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [textTool]);
  useEffect(() => {
    if (!bgCalibrating) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setBgCalibrating(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bgCalibrating]);

  // «Новый» открывает новую вкладку; старая остаётся внизу. На телефоне вкладок нет.
  // «Новый»: новый лист (вкладка) или этот лист заново.
  // Телефон: «Свойства» и обычное окно свойств — одно и то же; телефон всегда в «2D модель».
  useEffect(() => { if (isMobile) setPropsOpen(mPanel === "props"); }, [isMobile, mPanel]);

  const handleNew = () => addSheet();
  // «Этот лист заново»: фигуры и рисунок удаляются (Ctrl+Z вернёт фигуры);
  // размер плоскости, примечания и картинки-подложки остаются.
  const clearThisSheet = async () => {
    const ok = await confirmDialog({
      title: tr("Начать этот лист заново?"),
      description: tr("Фигуры и рисунок этого листа будут удалены. Размер рабочей плоскости, примечания и картинки останутся."),
      confirmText: tr("Очистить лист"),
    });
    if (!ok) return;
    linkedRef.current = false;
    setLinkObjects(null);
    setFigures(withLoose([makeFigure(EMPTY_DATA)]));
    setActiveIndex(0);
    setFigSelIds([]);
    setProjectTemplateId(null);
    setRawDrawObjects([]);
    setDrawSelectedIds([]);
    setMeasurements([]);
    setNestOpen(false);
    setPropsOpen(false);
  };

  // Готовый шаблон (DXF) ложится на текущий лист отдельным объектом рядом с
  // тем, что уже есть, и выделяется — его можно сразу перетащить.
  // Шаблон из нескольких фигур / с незамкнутыми линиями. В «Рисовании» — объектами;
  // в модели замкнутые области становятся фигурами, остальные линии — рисунком листа.
  const placeOpenTemplate = (template, result, name) => {
    let objs = result.drawPaths.map((p) => makeDrawObject(p.points, { closed: p.closed }));
    const nb = objs.map(objectBounds).reduce((a, b) => ({ minX: Math.min(a.minX, b.minX), maxX: Math.max(a.maxX, b.maxX), minY: Math.min(a.minY, b.minY), maxY: Math.max(a.maxY, b.maxY) }));
    const own = drawMode ? drawObjects.filter((o) => !o.hidden).map(objectBounds) : [
      ...(isEmptyProject ? [] : figures.map((f) => figureBounds(f))),
      ...rawDrawObjects.filter((o) => !o.hidden).map(objectBounds),
    ];
    const spot = own.length ? placeBox(own, nb, workPlane) : { offsetX: 0, offsetY: 0 };
    objs = moveObjects(objs, objs.map((o) => o.id), spot.offsetX, spot.offsetY);
    if (drawMode) {
      setDrawObjects((prev) => [...prev, ...objs]);
      setDrawSelectedIds(objs.map((o) => o.id));
      setDrawSelectedVertex(null);
      placeTemplateTexts(template, null, spot.offsetX, spot.offsetY);
      notify(tr("«{0}» добавлен на лист и выделен — его можно перетащить.", name), "success");
      return;
    }
    const { figures: made } = drawingToFigures(objs, { baseData: { ...DEFAULT_DATA, name, model: name }, baseColor: null, makeFigure });
    const lines = gapObjects(objs);
    if (isEmptyProject) nameCurrentSheet(name);
    if (made.length) {
      setFigures((prev) => {
        const keep = isEmptyProject ? prev.filter((f) => f.loose) : prev;
        setActiveIndex(keep.length);
        return [...keep, ...made];
      });
    }
    if (lines.length) setRawDrawObjects((prev) => [...prev, ...lines]);
    placeTemplateTexts(template, null, spot.offsetX, spot.offsetY);
    notify(tr("«{0}» добавлен на лист: фигур — {1}, линий — {2}.", name, made.length, lines.length), "success");
  };
  const handleLoadBuiltin = (template) => {
    const name = template.name || tr(template.label || "") || tr("Шаблон");
    let result;
    try {
      result = readTemplateDxf(template.dxf, "auto", { allowOpen: true });
    } catch (e) {
      notify(tr("Не удалось прочитать шаблон: ") + (e.message || e), "error");
      return;
    }
    if (result.open) { placeOpenTemplate(template, result, name); return; }
    const data = { ...DEFAULT_DATA, ...templateFigureData(result, name) };
    if (drawMode) {
      const fig = makeFigure(data);
      let objs = figuresToObjects([fig]);
      const visible = drawObjects.filter((o) => !o.hidden);
      if (visible.length) {
        const nb = objs.map(objectBounds).reduce((a, b) => ({ minX: Math.min(a.minX, b.minX), maxX: Math.max(a.maxX, b.maxX), minY: Math.min(a.minY, b.minY), maxY: Math.max(a.maxY, b.maxY) }));
        // Свободное место на листе рядом с рисунком (как у новых фигур макета).
        const spot = placeBox(visible.map(objectBounds), nb, workPlane);
        objs = moveObjects(objs, objs.map((o) => o.id), spot.offsetX, spot.offsetY);
        placeTemplateTexts(template, null, spot.offsetX, spot.offsetY);
      } else placeTemplateTexts(template, null);
      setDrawObjects((prev) => [...prev, ...objs]);
      setDrawSelectedIds(objs.map((o) => o.id));
      setDrawSelectedVertex(null);
    } else if (isEmptyProject) {
      nameCurrentSheet(name);
      const figure = makeFigure(data);
      figure.transform = { offsetX: 0, offsetY: 0, angle: 0 };
      setFigures(withLoose([figure]));
      setActiveIndex(0);
      setViewResetVersion((v) => v + 1);
      placeTemplateTexts(template, figure);
    } else {
      const figure = makeFigure(data);
      // Активная фигура пуста (только что «+ Фигура») — шаблон встаёт на её место.
      const active = figures[activeIndex];
      const emptyActive = active && active.data.construction_type === "custom" && !(active.data.custom_contour?.polygons || []).length;
      const others = emptyActive ? figures.filter((_, i) => i !== activeIndex) : figures;
      figure.transform = { ...placeBeside(others, figure, workPlane), angle: 0 };
      placeTemplateTexts(template, figure);
      if (emptyActive) {
        setFigures((prev) => prev.map((f, i) => (i === activeIndex ? figure : f)));
      } else {
        setFigures((prev) => {
          setActiveIndex(prev.length);
          return [...prev, figure];
        });
      }
    }
    setReverseError("");
    notify(drawMode
      ? tr("«{0}» добавлен на лист и выделен — его можно перетащить.", name)
      : tr("«{0}» добавлен на лист. Перетащите его в «2D модель» или в виде сверху.", name), "success");
  };

  // Всё открытое: текущий лист — живыми данными, остальные — снимками.
  const workspaceSnapshot = () => ({
    figures: serializeFigures(figures, true, true),
    activeIndex, workPlane, viewMode, drawObjects: rawDrawObjects, projectTemplateId,
    drawSynced: rawDrawObjects.length > 0 && rawDrawObjects === drawSourceRef.current.objects,
    ...(() => {
      const pack = (list) => list.map((x) => ({
        id: x.id, bookId: x.bookId, name: x.name, auto: x.auto, ...(x.color ? { color: x.color } : {}), ...(x.table ? { table: x.table } : {}), ...(x.nestOf ? { nestOf: x.nestOf } : {}),
        project: x.id === currentSheetId ? null : projectFromSnap(x.snap || emptySnap()),
      }));
      const flat = flattenWorkspaces(workspaces.map((w) => (w.id === activeWsId
        ? { id: w.id, name: w.name, activeSheetId: currentSheetId, books, sheets: pack(sheets) }
        : { id: w.id, name: w.name, collapsed: !!w.collapsed, activeSheetId: w.stash.activeSheetId, books: w.stash.books, sheets: pack(w.stash.sheets) })));
      return { ...flat, activeWorkspaceId: activeWsId };
    })(),
    activeSheetId: currentSheetId,
    bgImages: bgsForSave(bgImages, BG_SAVE_LIMIT),
    notes,
    texts: textsToSaved(texts, figures),
  });

  const changeLanguage = (value) => {
    if (value === getLanguage()) return;
    // Проект переживает перезагрузку через sessionStorage; если он туда не влез —
    // предупреждаем, что несохранённое пропадёт.
    putLanguageCarry(workspaceSnapshot()).then((saved) => {
      if (saved) { setLanguage(value); return; }
      confirmDialog({
      title: tr("Сменить язык?"),
      description: tr("Страница перезагрузится, несохранённые фигуры будут потеряны. Продолжить?"),
        confirmText: tr("Продолжить"),
      }).then((ok) => { if (ok) setLanguage(value); });
    });
  };

  // Переключатель языка AZ / RU — виден в шапке, а не только в настройках.
  const languageSwitch = (
    <div role="group" aria-label={tr("Язык")} className="flex items-center rounded-md border border-zinc-200 bg-zinc-50 p-0.5 text-[11px] font-semibold">
      {LANGUAGES.map((l) => (
        <button
          key={l.value}
          type="button"
          title={l.label}
          aria-pressed={l.value === getLanguage()}
          onClick={() => changeLanguage(l.value)}
          className={`rounded px-1.5 py-1 ${l.value === getLanguage() ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-200"}`}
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
        background: attachment.background,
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
    const snapshot = { figures, activeIndex, workPlane, viewMode, drawObjects };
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
    setAiEffects(next.effects);
    return snapshot;
  };

  const undoAiActions = (snapshot) => {
    setFigures(snapshot.figures);
    setActiveIndex(snapshot.activeIndex);
    setWorkPlane(snapshot.workPlane);
    setViewMode(snapshot.viewMode);
    if (snapshot.drawObjects) setDrawObjects(snapshot.drawObjects);
  };

  const handleDuplicate = async (t) => {
    const model = await promptDialog({ title: tr("Название копии модели:"), defaultValue: tr("{0} (копия)", t.model || ""), confirmText: tr("Копировать") });
    if (!model) return;
    const { id, created_date, updated_date, created_by_id, ...rest } = t;
    const dup = { ...rest, model: model.trim(), is_template: true };
    try {
      putTemplate(await base44.entities.Datasheet.create(dup));
    } catch (e) {
      notify(tr("Не удалось дублировать: ") + (e.message || e), "error");
    }
  };

  // Удалить несколько книг одним подтверждением. → true, если удаляли.
  const handleDeleteMany = async (list) => {
    if (!list?.length) return false;
    if (list.length === 1) { await handleDelete(list[0]); return true; }
    const sheetsCount = list.reduce((n, t) => n + ((t.book?.sheets || []).length), 0);
    const openCount = list.filter((t) => t.book && books.some((x) => x.templateId === t.id)).length;
    const ok = await confirmDialog({
      title: tr("Удалить книги: {0}?", list.length),
      description: [
        tr("Листов в них: {0}. Книги удалятся для всех пользователей и 30 дней будут лежать в «Корзине» — оттуда их можно восстановить.", sheetsCount),
        openCount ? tr("Открытых внизу: {0} — их вкладки тоже закроются.", openCount) : "",
      ].filter(Boolean).join(" "),
      confirmText: tr("Удалить книги"),
      destructive: true,
    });
    if (!ok) return false;
    let failed = 0;
    for (const t of list) {
      try { await removeTemplate(t); } catch { failed += 1; }
    }
    if (failed) notify(tr("Не удалось удалить: {0}", failed), "error");
    return true;
  };

  const removeTemplate = async (t) => {
    await base44.entities.Datasheet.delete(t.id);
    if (data.id === t.id) handleNew();
    const tab = t.book ? booksRef.current.find((x) => x.templateId === t.id) : null;
    if (tab) {
      dirtyBooksRef.current.delete(tab.id);
      removeSheetsRef.current(sheetsRef.current.filter((x) => x.bookId === tab.id).map((x) => x.id), { dropBook: tab.id });
    }
    dropTemplate(t.id);
    setTrashKey((k) => k + 1);
  };

  const handleDelete = async (t) => {
    // Книга, открытая внизу, удаляется вместе со своими вкладками — иначе
    // автосохранение записало бы её снова.
    const openBookTab = t.book ? books.find((x) => x.templateId === t.id) : null;
    const ok = await confirmDialog(t.book
      ? {
        title: tr("Удалить книгу «{0}»?", t.model || t.name),
        description: [
          tr("Листов в книге: {0}. Книга удалится для всех пользователей и 30 дней будет лежать в «Корзине» — оттуда её можно восстановить.", (t.book.sheets || []).length),
          openBookTab ? tr("Книга открыта внизу — её вкладки тоже закроются.") : "",
        ].filter(Boolean).join(" "),
        confirmText: tr("Удалить книгу"),
        destructive: true,
      }
      : { title: tr("Удалить шаблон «{0}»?", t.model || t.name), confirmText: tr("Удалить"), destructive: true });
    if (!ok) return;
    try {
      await removeTemplate(t);
    } catch (e) {
      notify(tr("Не удалось удалить: ") + (e.message || e), "error");
    }
  };

  const handleRename = async (t, newModel) => {
    try {
      await base44.entities.Datasheet.update(t.id, { model: newModel });
      if (data.id === t.id) setData({ ...data, model: newModel });
      // Открытая книга этого шаблона получает то же имя во вкладке.
      if (t.book) setBooks((prev) => prev.map((x) => (x.templateId === t.id ? { ...x, name: newModel, auto: false } : x)));
      patchTemplate(t.id, { model: newModel });
    } catch (e) {
      notify(tr("Не удалось изменить модель: ") + (e.message || e), "error");
    }
  };

  // Экспорт текущего листа. format — строка («dxf», «plt», «both»; PDF всегда,
  // как раньше — для AI) или набор форматов из меню { dxf, plt, pdf, xlsx }.
  const drawSelection = { count: drawSelectedIds.length, total: drawObjects.filter((o) => !o.hidden).length, explicit: true };
  // Размеры в PDF — «как на экране»: снятые измерения и включённые подписи
  // (координаты плана). Для одной фигуры — в её собственные координаты.
  const pdfMeasureOpts = useCallback((fig = null) => {
    let list = measurements.map((m) => ({ p1: m.p1, p2: m.p2 }));
    const dimSrc = dimIdsRef.current ? drawObjects.filter((o) => dimIdsRef.current.includes(o.id)) : drawObjects;
    let labels = showDims && (drawMode || linked) ? dimensionLabels(dimSrc, 3).filter((l) => !hiddenDims.includes(l.key)) : [];
    if (fig) {
      const t = fig.transform || {};
      const a = (-(Number(t.angle) || 0) * Math.PI) / 180;
      const c = Math.cos(a), sn = Math.sin(a);
      const inv = (p) => {
        const x = p.x - (Number(t.offsetX) || 0), y = p.y - (Number(t.offsetY) || 0);
        return { x: x * c - y * sn, y: x * sn + y * c };
      };
      list = list.map((m) => ({ p1: inv(m.p1), p2: inv(m.p2) }));
      labels = labels.map((l) => ({ ...l, ...inv(l) }));
    }
    return { measurements: list, dimLabels: labels };
  }, [measurements, showDims, drawMode, linked, drawObjects, hiddenDims]);

  const handleConfirmExport = async (holes, splitOpts, format = "dxf", onlySelected = false) => {
    try {
      const baseName = `datasheet_${data.model || "export"}`;
      const want = typeof format === "string"
        ? { dxf: format === "dxf" || format === "both", plt: format === "plt" || format === "both", pdf: true }
        : (format || { dxf: true, pdf: true });
      const pltOpts = { pens: activeFigure?.exportState?.pltPens === "pens" ? "pens" : "flat" };
      // «Только выделенное»: выделенные фигуры (одна — как отдельная фигура).
      const picked = onlySelected ? figures.filter((f) => selectedFigureIdList.includes(f.id)) : figures;
      // Фигуры целиком за листом (исходник, вынесенный в сторону) в файл не
      // идут: иначе чертёж шире листа и станок его не принимает.
      const onSheet = picked.filter((f) => !figureOffPlane(f, workPlane));
      const sel = onSheet.length && onSheet.length < picked.length ? onSheet : picked;
      const dropped = picked.length - sel.length;
      if (dropped && (want.dxf || want.plt || want.pdf)) notify(tr("Фигуры за пределами листа не выгружены: {0}.", dropped), "info");
      const one = sel.length === 1 && sel[0] === activeFigure;
      // «Номера деталей» (галочка в «Скачать»): номера, закреплённые на
      // выгружаемых фигурах, — трафаретными цифрами в DXF/PLT.
      let withNums = false;
      try { withNums = JSON.parse(localStorage.getItem("dxf.exportNumbers") || "false") === true; } catch { withNums = false; }
      const numsFor = (list, local) => {
        if (!withNums) return null;
        const byId = new Map(list.map((f) => [f.id, f]));
        return texts
          .filter((t) => t.figId != null && byId.has(t.figId) && isNumberText(t))
          .map((t) => {
            const p = local ? { x: Number(t.lx) || 0, y: Number(t.ly) || 0 } : figureToPlan(byId.get(t.figId).transform, Number(t.lx) || 0, Number(t.ly) || 0);
            return { text: String(t.text).trim(), x: p.x, y: p.y, size: t.size, mirror: !!t.mirror, angle: textPlanAngle(t, local ? [] : list) };
          });
      };
      if (!one && (dropped || sel.length > 1) && (dropped || exportsAllFigures(viewMode, sel.length))) {
        const ai = sel.indexOf(activeFigure);
        const nums = numsFor(sel, false);
        if (want.dxf) exportDxfMulti(sel, `${baseName}.dxf`, holes, ai, nums);
        if (want.plt) exportPltMulti(sel, `${baseName}.plt`, holes, ai, { ...pltOpts, numbers: nums });
        if (want.pdf) await exportDimensionsPdfMulti(sel, holes, ai, `${baseName}.pdf`, { notes, ...pdfMeasureOpts() });
      } else {
        // Цвет фигуры — в DXF/PLT своим слоем и цветом.
        const colored = activeFigure?.color ? { ...(splitOpts || {}), color: activeFigure.color } : splitOpts;
        const nums = activeFigure ? numsFor([activeFigure], true) : null;
        if (want.dxf) exportDxf(data, `${baseName}.dxf`, holes, colored, nums);
        if (want.plt) exportPlt(data, `${baseName}.plt`, holes, colored, { ...pltOpts, numbers: nums });
        if (want.pdf) await exportDimensionsPdf(data, holes, splitOpts, `${baseName}.pdf`, activeFigure?.color, { notes, ...pdfMeasureOpts(activeFigure) });
      }
      if (want.xlsx) await exportSheetsXlsx(false, baseName);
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
        if (effect.type === "rib_form") setRibDialog({ open: true, initial: { form: effect.form, params: effect.params } });
        if (effect.type === "export") await handleConfirmExport(exportReadyRef.current.holes, exportReadyRef.current.splitOpts, effect.format);
        if (effect.type === "save_template") {
          const { id, created_date, updated_date, created_by_id, ...rest } = effect.data;
          putTemplate(await base44.entities.Datasheet.create({ ...rest, name: effect.name, model: effect.name, is_template: true }));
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

  // Перенос и копии нескольких объектов (мышью — с Alt копия; панель — с шагом).
  const moveDrawObjects = useCallback((ids, dx, dy) => {
    if (!ids?.length || (!dx && !dy)) return;
    setDrawObjects((prev) => moveObjects(prev, ids, dx, dy));
    setDrawSelectedVertex(null);
  }, []);
  const copyDrawObjects = useCallback((ids, dx, dy, count = 1) => {
    if (!ids?.length) return;
    const made = copyObjectsWithStep(drawObjects, ids, dx, dy, count);
    if (!made.length) return;
    setDrawObjects((prev) => [...prev, ...made]);
    // Выделяются новые копии — их можно сразу тянуть дальше.
    setDrawSelectedIds(made.map((o) => o.id));
    setDrawSelectedVertex(null);
  }, [drawObjects]);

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

  // «Очистить всё»: в «Рисовании» — весь рисунок; в модели — весь лист: фигуры,
  // рисунок листа, размеры и надписи. Размер рабочей плоскости, примечания и
  // картинки остаются; общие фигуры (вне листов) не трогаются. Ctrl+Z вернёт
  // фигуры и рисунок.
  const clearDrawObjects = async () => {
    const own = figures.filter((f) => !f.loose && !(f.data.construction_type === "custom" && !(f.data.custom_contour?.polygons || []).length));
    const lines = drawMode ? drawObjects.length : rawDrawObjects.length + (linked ? (linkObjects || []).filter((o) => o.figId == null).length : 0);
    const figs = drawMode ? 0 : own.length;
    if (!figs && !lines && !measurements.length && !texts.length) return;
    const parts = [
      figs && tr("фигуры: {0}", figs),
      lines && tr("линии рисунка: {0}", lines),
      measurements.length && tr("размеры: {0}", measurements.length),
      texts.length && tr("надписи: {0}", texts.length),
    ].filter(Boolean).join(", ");
    const ok = await confirmDialog({
      title: drawMode ? tr("Очистить весь рисунок?") : tr("Очистить всю рабочую плоскость?"),
      description: tr("Будет удалено: {0}. Размер плоскости, примечания и картинки останутся. Фигуры и линии вернёт «Отменить» (Ctrl+Z).", parts),
      confirmText: tr("Очистить"),
      destructive: true,
    });
    if (!ok) return;
    if (drawMode) {
      setDrawObjects([]);
    } else {
      linkedRef.current = false;
      setLinkObjects(null);
      setFigures(withLoose([makeFigure(EMPTY_DATA)]));
      setActiveIndex(0);
      setFigSelIds([]);
      setRawDrawObjects([]);
      setNestOpen(false);
      setPropsOpen(false);
      setFigPanel(null);
    }
    setDrawSelectedIds([]);
    setDrawSelectedVertex(null);
    setMeasurements([]);
    setTexts([]);
  };

  // Экспорт книги: PDF — страница на лист, Excel — сводка и лист на каждый лист.
  const fileSafe = (name) => String(name || "").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "book";
  const bookEntries = (all) => {
    const own = sheets.filter((x) => x.bookId === currentBookId);
    const list = all ? own : own.filter((x) => x.id === currentSheetId);
    return list.map((x) => ({ name: x.name, snap: sheetSnap(x) }));
  };
  const exportSheetsXlsx = async (all, baseName) => {
    const bookName = books.find((b) => b.id === currentBookId)?.name || "";
    const { exportBookXlsx } = await import("@/lib/exportBook");
    await exportBookXlsx(bookEntries(all), { bookName, filename: `${fileSafe(baseName || bookName)}.xlsx` });
  };
  const handleExportBook = async (formats) => {
    try {
      const bookName = books.find((b) => b.id === currentBookId)?.name || "";
      if (formats.pdf) {
        const { exportBookPdf } = await import("@/lib/exportBook");
        await exportBookPdf(bookEntries(true), { bookName, filename: `${fileSafe(bookName)}.pdf` });
      }
      if (formats.xlsx) await exportSheetsXlsx(true);
      if (formats.book) {
        const own = sheets.filter((x) => x.bookId === currentBookId && !snapIsEmpty(sheetSnap(x)));
        if (!own.length) { notify(tr("Во вкладках нечего сохранять."), "info"); return; }
        downloadText(bookToFile(bookName, own.map((x) => ({ name: x.name, ...(x.color ? { color: x.color } : {}), ...nestPageLink(x), project: projectFromSnap(sheetSnap(x)) }))), `${fileSafe(bookName)}${BOOK_FILE_EXT}`);
      }
    } catch (e) {
      notify(tr("Ошибка экспорта: ") + (e.message || e), "error");
    }
  };
  const bookSheetCount = sheets.filter((x) => x.bookId === currentBookId).length;

  // Экспорт из режима рисования: всё видимое уходит независимыми объектами.
  const exportDrawDxf = useCallback((objs = drawObjects) => {
    exportDrawObjects(objs, `datasheet_${data.model || "draw"}.dxf`, { layers: toolLayers });
  }, [drawObjects, data.model, toolLayers]);

  const exportDrawPdf = useCallback(async (objs = drawObjects) => {
    try {
      await exportDrawObjectsPdf(objs, `datasheet_${data.model || "draw"}.pdf`, { notes, ...pdfMeasureOpts() });
    } catch (e) {
      notify(tr("Ошибка экспорта: ") + (e.message || e), "error");
    }
  }, [drawObjects, data.model, notes, pdfMeasureOpts]);
  const handleDrawExport = async ({ scope, formats, onlySelected }) => {
    if (scope === "book") { await handleExportBook(formats); return; }
    const objs = onlySelected && drawSelectedIds.length ? drawObjects.filter((o) => drawSelectedIds.includes(o.id)) : drawObjects;
    if (formats.dxf) exportDrawDxf(objs);
    if (formats.plt) {
      try { savePltFile(buildPltDraw(objs, { layers: toolLayers }), `datasheet_${data.model || "draw"}.plt`); } catch (e) { notify(tr("Ошибка экспорта: ") + (e.message || e), "error"); }
    }
    if (formats.pdf) await exportDrawPdf(objs);
    if (formats.xlsx) {
      try { await exportSheetsXlsx(false, `datasheet_${data.model || "draw"}`); } catch (e) { notify(tr("Ошибка экспорта: ") + (e.message || e), "error"); }
    }
  };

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
  // «2D модель». Настройки профиля берутся у первой фигуры. После применения рисунок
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
      description: tr("Фигуры 3D-модели и «2D модель» будут заменены замкнутыми областями рисунка (фигур: {0}).", drawRegionCount),
      confirmText: tr("Применить"),
    });
    if (ok) applyDrawingToModel();
  }, [applyDrawingToModel, drawRegionCount]);

  // «Рисование» — такой же режим, как 3D-модель или все DXF: при входе макеты
  // раскладываются на независимые контуры и отрезки (переносы и повороты учтены),
  // дальше работа идёт только с ними — понятий «фигура» и «внутренний контур» нет.
  // Rəsm macetlərdən qurulur. Macetlər dəyişməyibsə əvvəlki rəsm olduğu kimi qalır;
  // dəyişibsə və rəsmdə öz düzəlişlər varsa, istifadəçidən soruşulur — rəsm səssizcə silinmir.
  const handleViewMode = useCallback(async (mode0) => {
    const mode = VIEW_MODE_OF(mode0);
    // Выход из правки фигур в «2D модель»: дальше setDrawObjects — снова рисунок листа.
    if (linkedRef.current) { linkedRef.current = false; setLinkObjects(null); }
    // Выход из рисования с неприменёнными правками: спросить, переносить ли их в модель.
    if (viewMode === "draw" && mode !== "draw" && drawChangedSinceSync()) {
      const openGaps = openEnds(drawObjects.filter((o) => !o.hidden)).length;
      const ok = await confirmDialog({
        title: tr("Применить изменения рисунка к модели?"),
        description: tr("Рисунок отличается от 3D-модели. Фигуры модели будут заменены замкнутыми областями рисунка (фигур: {0}).", drawRegionCount)
          + (openGaps ? " " + tr("Незамкнутые контуры фигурами не станут — точки разрыва отмечены красными точками (разрывов: {0}). Чтобы они стали фигурами, сначала замкните их инструментом «Замкнуть».", openGaps) : ""),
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
        // Отверстия фигур переходят в рисунок отдельными объектами (круг —
        // окружностью, квадрат/шестигранник — контуром): их можно выделять,
        // двигать и поворачивать, как любой объект.
        const holesOf = (f) => {
          const es = f.exportState || {};
          if (es.split && (es.cutLines || []).length) return [];
          let hs = [];
          try { hs = computeFigureExport(f.data, es).holes || []; } catch { hs = []; }
          const t = f.transform || {};
          const a = ((Number(t.angle) || 0) * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
          const tp = (p) => ({ ...p, x: p.x * c - p.y * sn + (Number(t.offsetX) || 0), y: p.x * sn + p.y * c + (Number(t.offsetY) || 0) });
          return hs.filter((h) => h.r > 0).map((h) => makeDrawObject(
            (holeShapeOf(h.shape) === "circle" ? holeCircleContour(h.cx, h.cy, h.r) : holeOutline(h)).map(tp),
            { closed: true, color: f.color || null }));
        };
        // «Рисование» — только контуры, без тел. Контуры каждой фигуры (с её
        // отверстиями) приходят сгруппированными, сгруппированные фигуры — одной
        // группой; «Разгруппировать» освобождает каждый контур.
        const perFig = figures.map((f) => ({ key: f.group ? `fg_${f.group}` : `f_${f.id}`, objs: [...figuresToObjects([f]), ...holesOf(f)] }));
        const counts = new Map();
        for (const p of perFig) counts.set(p.key, (counts.get(p.key) || 0) + p.objs.length);
        const stamp = Date.now().toString(36);
        const figObjs = perFig.flatMap((p) => (counts.get(p.key) > 1 ? p.objs.map((o) => ({ ...o, group: `${p.key}_${stamp}` })) : p.objs));
        // Незамкнутые линии листа (импорт, шаблоны) не теряются при перестройке.
        const objects = [...figObjs, ...gapObjects(rawDrawObjects.filter((o) => !o.closed && !o.ellipse))];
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
  }, [figures, drawObjects, rawDrawObjects, viewMode, drawChangedSinceSync, applyDrawingToModel, drawRegionCount]);
  // Телефон, «Авто»: лист = габарит всех фигур от центра листа + поле 50 мм со всех сторон.
  useEffect(() => {
    if (!isMobile || !mAutoPlane || isEmptyProject) return undefined;
    const t = setTimeout(() => {
      let hx = 0, hy = 0;
      for (const f of figures) {
        const b = figureBounds(f);
        if (!b) continue;
        hx = Math.max(hx, Math.abs(b.minX), Math.abs(b.maxX));
        hy = Math.max(hy, Math.abs(b.minY), Math.abs(b.maxY));
      }
      if (!(hx > 0 && hy > 0)) return;
      const next = { width: Math.ceil(2 * (hx + 50)), height: Math.ceil(2 * (hy + 50)) };
      setWorkPlane((prev) => (Math.abs(prev.width - next.width) < 1 && Math.abs(prev.height - next.height) < 1 ? prev : next));
    }, 250);
    return () => clearTimeout(t);
  }, [isMobile, mAutoPlane, isEmptyProject, figures]);
  // Телефон: двойной тап не должен увеличивать страницу (кнопки уезжают за экран).
  useEffect(() => {
    if (!isMobile) return undefined;
    const meta = document.querySelector('meta[name="viewport"]');
    const old = meta?.getAttribute("content");
    meta?.setAttribute("content", "width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no");
    document.documentElement.style.touchAction = "manipulation";
    return () => { if (meta && old) meta.setAttribute("content", old); document.documentElement.style.touchAction = ""; };
  }, [isMobile]);
  // Телефон работает только в «2D модель» (минимальный режим для простых моделей).
  useEffect(() => { if (isMobile && viewMode !== "all") handleViewMode("all"); }, [isMobile, viewMode, handleViewMode]);

  // Rəsmdə geri al / irəli al: hər dəyişiklik (trim, union, bölmə, təpə, silmə) bir addımdır.
  const drawHistoryRef = useRef({ past: [], future: [], last: null, skip: false });
  const [drawHistoryVersion, setDrawHistoryVersion] = useState(0);
  useEffect(() => {
    const h = drawHistoryRef.current;
    if (h.skip) {
      h.skip = false;
    } else if (h.last && h.last !== drawObjects) {
      lastEditAtRef.current = Date.now();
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
  // Modeldə geri al / irəli al: макеты, активный макет и рабочая плоскость.
  // Быстрые подряд изменения (ввод числа, перетаскивание) — один шаг.
  const modelHistoryRef = useRef({ past: [], future: [], last: null, skip: false, at: 0 });
  // Настройки и правка отверстий (в т.ч. перетаскивание) — шаги истории модели.
  const holeKeyOf = (k) => /^(hole|opt)/.test(k) || k === "addHoles" || k === "edgeOffset" || k === "step" || k === "diameter";
  const holeState = (es) => Object.fromEntries(Object.entries(es || {}).filter(([k]) => holeKeyOf(k)));
  const holeSig = (es) => JSON.stringify(holeState(es));
  const [modelHistoryVersion, setModelHistoryVersion] = useState(0);
  // Отверстия на краю вырезают выемки в контуре (data.edge_notches), а сами
  // исчезают. Пересчёт — когда меняется контур или настройки отверстий.
  const notchCacheRef = useRef(new WeakMap());
  useEffect(() => {
    const cache = notchCacheRef.current;
    const updates = new Map();
    for (const f of figures) {
      if (!f || !f.data) continue;
      const es = f.exportState || {};
      const sig = holeSig(es) + JSON.stringify(es.fixedHoles || null);
      let c = cache.get(f.data);
      if (!c || c.sig !== sig) {
        let notches = [];
        try {
          const p = holeParamsOf(es);
          notches = p ? edgeNotchHoles(f.data, p).map(notchOf) : [];
        } catch { notches = []; }
        c = { sig, notches };
        cache.set(f.data, c);
      }
      if (JSON.stringify(f.data.edge_notches || []) === JSON.stringify(c.notches)) continue;
      const base = plainData(f.data);
      const data = c.notches.length ? { ...base, edge_notches: c.notches } : base;
      cache.set(data, c);
      updates.set(f.id, { from: f.data, data });
    }
    if (!updates.size) return;
    setFigures((prev) => prev.map((f) => {
      const u = updates.get(f.id);
      return u && f.data === u.from ? { ...f, data: u.data } : f;
    }));
  }, [figures]);
  useEffect(() => {
    const h = modelHistoryRef.current;
    const now = Date.now();
    // exportState (настройки экспорта, обновляются сами) — не шаг истории.
    const sameFigures = (a, b) => a === b || (a.length === b.length && a.every((f, i) => {
      const g = b[i];
      return f === g || (f.data === g.data && f.transform === g.transform && f.color === g.color && f.isReverse === g.isReverse && f.id === g.id
        && (f.exportState === g.exportState || holeSig(f.exportState) === holeSig(g.exportState)));
    }));
    const changed = h.last && (!sameFigures(h.last.figures, figures) || h.last.workPlane !== workPlane);
    if (h.skip) {
      h.skip = false;
    } else if (changed) {
      lastEditAtRef.current = now;
      if (now - h.at > 700) {
        h.past.push(h.last);
        if (h.past.length > 100) h.past.shift();
      }
      h.future = [];
      h.at = now;
    }
    h.last = { figures, activeIndex, workPlane, texts: textsRef.current };
    if (changed) setModelHistoryVersion((v) => v + 1);
  }, [figures, activeIndex, workPlane]);
  // Надписи, закреплённые на фигурах, — часть шага истории (отмена зеркала или
  // деления возвращает и номера); свободные надписи отмена не трогает.
  const textsRef = useRef(texts);
  textsRef.current = texts;
  useEffect(() => { const h = modelHistoryRef.current; if (h.last) h.last = { ...h.last, texts }; }, [texts]);
  const restoreModel = useCallback((snap) => {
    const h = modelHistoryRef.current;
    h.skip = snap.figures !== figures || snap.workPlane !== workPlane;
    h.at = 0;
    // Детали и линии деления (exportState) у них своя история — остаются текущими.
    const current = new Map(figures.map((f) => [f.id, f]));
    setFigures(snap.figures.map((f0) => {
      // Номер фигуры не откатывается: снимок мог быть сделан до его присвоения.
      const f = f0.figNo === undefined && (current.get(f0.id)?.figNo !== undefined || figNoByIdRef.current.has(f0.id))
        ? { ...f0, figNo: current.get(f0.id)?.figNo ?? figNoByIdRef.current.get(f0.id) } : f0;
      const cur = current.get(f.id);
      if (!cur || cur.exportState === f.exportState) return f;
      // Отверстия — из снимка, остальное (деление, детали) — текущее.
      const rest = Object.fromEntries(Object.entries(cur.exportState || {}).filter(([k]) => !holeKeyOf(k)));
      return { ...f, exportState: { ...rest, ...holeState(f.exportState) } };
    }));
    setActiveIndex(Math.min(snap.activeIndex, Math.max(snap.figures.length - 1, 0)));
    setWorkPlane(snap.workPlane);
    if (snap.texts) {
      const ids = new Set(snap.figures.map((f) => f.id));
      setTexts((prev) => [...prev.filter((t) => t.figId == null), ...snap.texts.filter((t) => t.figId != null && ids.has(t.figId))]);
    }
    setModelHistoryVersion((v) => v + 1);
  }, [figures, workPlane]);
  const undoModel = useCallback(() => {
    const h = modelHistoryRef.current;
    if (!h.past.length) return;
    h.future.push({ figures, activeIndex, workPlane, texts });
    restoreModel(h.past.pop());
  }, [figures, activeIndex, workPlane, texts, restoreModel]);
  const redoModel = useCallback(() => {
    const h = modelHistoryRef.current;
    if (!h.future.length) return;
    h.past.push({ figures, activeIndex, workPlane, texts });
    restoreModel(h.future.pop());
  }, [figures, activeIndex, workPlane, texts, restoreModel]);
  const canUndoModel = modelHistoryVersion >= 0 && modelHistoryRef.current.past.length > 0;
  const canRedoModel = modelHistoryVersion >= 0 && modelHistoryRef.current.future.length > 0;

  // Режимы DXF: сначала отменяются правки деталей и линий деления (панель справа),
  // затем — изменения макетов.
  const [dxfHistory, setDxfHistory] = useState({ canUndo: false, canRedo: false });
  const dxfMode = !drawMode && viewMode !== "model";
  const undoEdit = drawMode ? undoDraw : () => { if (!(dxfMode && interactionRef.current.undo?.())) undoModel(); };
  const undoAny = () => {
    const ma = measureAtRef.current;
    if (ma.length && ma[ma.length - 1].at >= lastEditAtRef.current) {
      setMeasurements(ma.pop().prev);
      setSelMeasureId(null);
      return;
    }
    undoEdit();
  };
  const redoAny = drawMode ? redoDraw : () => { if (!(dxfMode && interactionRef.current.redo?.())) redoModel(); };
  const canUndoAny = measureAtRef.current.length > 0 || (drawMode ? canUndoDraw : canUndoModel || (dxfMode && dxfHistory.canUndo));
  const canRedoAny = drawMode ? canRedoDraw : canRedoModel || (dxfMode && dxfHistory.canRedo);

  // ---- Вкладки и книги ----
  // Общие фигуры (брошены в пустое место вне листов) живут в фигурах открытого
  // листа с пометкой loose; в снимок листа не входят и переходят на любой лист/макет.
  const ownFigures = (list) => {
    const own = list.filter((f) => !f.loose);
    return own.length ? own : [makeFigure(EMPTY_DATA)];
  };
  const withLoose = (list) => {
    const loose = figures.filter((f) => f.loose);
    return loose.length ? [...(list || []).filter((f) => !f.loose), ...loose] : list;
  };
  const captureSheet = () => ({
    figures: ownFigures(figures), activeIndex: Math.min(activeIndex, ownFigures(figures).length - 1), workPlane, viewMode, drawObjects: rawDrawObjects,
    drawSource: drawSourceRef.current, projectTemplateId, measurements, bgImages, notes, texts,
    modelHistory: modelHistoryRef.current, drawHistory: drawHistoryRef.current,
  });
  const emptySnap = () => ({
    // Новый лист — с размером плоскости по умолчанию (галочка в списке размеров).
    figures: [makeFigure(EMPTY_DATA)], activeIndex: 0, workPlane: readDefaultPlane(), viewMode: viewMode === "all" ? "all" : "model", drawObjects: [],
    drawSource: { figures: null, objects: null }, projectTemplateId: null, measurements: [], bgImages: [], notes: [], texts: [],
  });
  const snapIsEmpty = (snap) => !snap || (isEmptyFigures(snap.figures) && !(snap.drawObjects || []).length && !(snap.bgImages || []).length && !(snap.notes || []).length && !(snap.texts || []).length);
  const nestPageLink = (x) => { const home = x.nestOf ? sheets.find((q) => q.id === x.nestOf && q.bookId === x.bookId) : null; return home ? { nestOf: home.name } : {}; };
  const sheetSnap = (sheet) => (sheet.id === currentSheetId ? captureSheet() : sheet.snap || emptySnap());
  const applySheetSnap = (snap) => {
    const x = snap || emptySnap();
    // У каждой вкладки своя история отмены.
    modelHistoryRef.current = x.modelHistory || { past: [], future: [], last: null, skip: false, at: 0 };
    drawHistoryRef.current = x.drawHistory || { past: [], future: [], last: null, skip: false };
    drawSourceRef.current = x.drawSource || { figures: null, objects: null };
    setFigures(withLoose(x.figures));
    setActiveIndex(x.activeIndex);
    setWorkPlane(x.workPlane);
    setViewMode(x.viewMode);
    setLinkObjects(null);
    setRawDrawObjects(x.drawObjects);
    setProjectTemplateId(x.projectTemplateId ?? null);
    setMeasurements(x.measurements || []);
    measureAtRef.current = [];
    setSelMeasureId(null);
    setBgImages(x.bgImages || []);
    setNotes(x.notes || []);
    setTexts(x.texts || []);
    setFigSelIds([]);
    setBgSelectedId(null);
    setBgCalibrating(false);
    setDrawSelectedIds([]);
    setDrawSelectedVertex(null);
    setDrawTool(null);
    setInteractionMode("select");
    setReverseError("");
    setCustomView(false);
    setViewResetVersion((v) => v + 1);
    setModelHistoryVersion((v) => v + 1);
    setDrawHistoryVersion((v) => v + 1);
  };
  const nextSheetName = () => tr("Лист {0}", ++sheetNumberRef.current);
  const nextBookName = () => tr("Книга {0}", ++bookNumberRef.current);
  const newSheet = (bookId, extra = {}) => ({ id: makeSheetId(), bookId, name: nextSheetName(), auto: true, snap: null, ...extra });

  // Переход на другую вкладку: текущая запоминает своё состояние (snap).
  // nextSheets — уже изменённый список вкладок (закрытие, добавление).
  const goToSheet = (id, nextSheets = sheets, keepCurrent = true) => {
    const target = nextSheets.find((x) => x.id === id);
    if (!target) return;
    const snap = keepCurrent ? captureSheet() : null;
    setSheets(nextSheets.map((x) => (keepCurrent && x.id === currentSheetId ? { ...x, snap } : x)));
    setSelectedSheetIds([]);
    if (id !== currentSheetId) applySheetSnap(target.snap);
    setActiveSheetId(id);
  };
  const activateSheet = (id) => { if (id !== currentSheetId) goToSheet(id); };
  const activateBook = (bookId) => {
    if (bookId === currentBookId) return;
    const own = sheets.filter((x) => x.bookId === bookId);
    const last = own.find((x) => x.id === bookLastSheetRef.current[bookId]) || own[0];
    if (last) goToSheet(last.id);
  };
  const addSheet = () => {
    const sheet = newSheet(currentBookId);
    let next = [...sheets, sheet];
    // Телефон: хранятся последние 10 листов — самые старые удаляются.
    if (isMobile) {
      const own = next.filter((x) => x.bookId === currentBookId);
      const drop = own.slice(0, Math.max(0, own.length - MOBILE_MAX_SHEETS)).map((x) => x.id);
      if (drop.length) {
        const names = next.filter((x) => drop.includes(x.id)).map((x) => x.name).join(", ");
        next = next.filter((x) => !drop.includes(x.id));
        notify(tr("Удалены старые листы: {0}. Хранятся последние {1}.", names, MOBILE_MAX_SHEETS), "info");
      }
    }
    goToSheet(sheet.id, next);
  };
  // Телефон: удалить ненужный лист (с подтверждением); последний лист — очищается.
  const deleteSheetMobile = async (id) => {
    const sheet = sheets.find((x) => x.id === id);
    if (!sheet) return;
    const ok = await confirmDialog({
      title: tr("Удалить лист «{0}»?", sheet.name),
      description: tr("Лист и его фигуры будут удалены."),
      confirmText: tr("Удалить"),
    });
    if (ok) removeSheets([id]);
  };
  const addBook = () => {
    const book = { id: makeSheetId(), name: nextBookName(), auto: true, templateId: null };
    const sheet = newSheet(book.id);
    setBooks((prev) => [...prev, book]);
    goToSheet(sheet.id, [...sheets, sheet]);
  };

  // ---- Рабочие области ----
  // Переход: открытая область уходит в снимок, целевая разворачивается; её
  // последняя открытая вкладка снова становится живой. list — список областей,
  // уже содержащий целевую (новую) область.
  const wsNumberRef = useRef(workspaces.length);
  // Ряд плоскостей: макеты по порядку, у каждого — открытый лист и листы, которые
  // перетащили на рабочую область. Открытый лист всегда в центре (x = 0), остальные
  // сдвинуты относительно него. id: макет — его id, дополнительный лист — "sh:" + id листа.
  const planeRow = useMemo(() => {
    const GAP = 300;
    const row = [];
    let pos = 0;
    for (const w of workspaces) {
      const here = w.id === activeWsId;
      if (w.collapsed && !here) continue;
      const own = here ? sheets : w.stash.sheets;
      const cur = here ? currentSheetId : (own.find((x) => x.id === w.stash.activeSheetId) || own[0])?.id;
      const list = tableRow(own, cur);
      for (const sh of list) {
        const main = sh.id === cur;
        const plane = here && main ? workPlane : (sh.snap?.workPlane || readDefaultPlane());
        const width = Number(plane.width) || 0;
        const book = (here ? books : w.stash.books).find((b) => b.id === sh.bookId);
        row.push({ id: main ? w.id : `sh:${sh.id}`, wsId: w.id, sheetId: sh.id, main, active: here && main, inRow: list.length > 1, name: main ? w.name : "", plane, width, center: pos + width / 2, snap: sh.snap, book: book?.name || "", sheet: sh.name || "" });
        pos += width + GAP;
      }
    }
    const zero = row.find((p) => p.active)?.center || 0;
    return row.map((p) => ({ ...p, x: p.center - zero }));
  }, [workspaces, activeWsId, workPlane, sheets, books, currentSheetId]);
  const sideShapesRef = useRef(new WeakMap()); // снимок листа → его контуры (без пересчёта)
  const sidePlanes = useMemo(() => {
    if (planeRow.length < 2) return null;
    const shapesOf = (snap) => {
      if (!snap) return { rings: [], fills: [] };
      const ready = sideShapesRef.current.get(snap);
      if (ready) return ready;
      const rings = [];
      // Отзеркаленные — красным, как на своём листе.
      const flipped = (snap.figures || []).filter((f) => f.mirrored);
      const lists = snap.viewMode === "draw" ? [[snap.drawObjects || [], false]]
        : [[figuresToObjects((snap.figures || []).filter((f) => !f.mirrored)), false], [flipped.length ? figuresToObjects(flipped) : [], true]];
      for (const [shown, red] of lists) for (const o of shown) {
        if (o.hidden) continue;
        try { const pts = objectPolyline(o); if (pts.length > 1) { if (red) pts.red = true; rings.push(pts); } } catch { /* пропуск */ }
      }
      // Фигуры модели — залитые, своим цветом (как на своём листе); рисунок — только контуры.
      const fills = [];
      if (snap.viewMode !== "draw") {
        for (const f of snap.figures || []) {
          const own = [];
          for (const o of figuresToObjects([f])) {
            if (o.hidden) continue;
            try { const pts = objectPolyline(o); if (pts.length > 2) own.push(pts); } catch { /* пропуск */ }
          }
          for (const r of regionsFromRings(own)) fills.push({ ...r, color: f.color || "#3b82f6" });
        }
      }
      const made = { rings, fills };
      sideShapesRef.current.set(snap, made);
      return made;
    };
    return planeRow.filter((p) => !p.active).map((p) => ({ id: p.id, name: p.name, x: p.x, w: p.width, h: Number(p.plane.height) || 0, ...shapesOf(p.snap), ...(p.inRow && viewMode === "all" ? { fills: [], plain: true } : {}) })); // «2D модель» — контуры, как на открытом листе
  }, [planeRow, viewMode]);
  // Таблица макетов: у каждого название и размер листа (открытого — живой, остальных — из снимка).
  const planeOfWs = (w) => {
    if (w.id === activeWsId) return workPlane;
    const st = w.stash;
    const sh = st.sheets.find((x) => x.id === st.activeSheetId) || st.sheets[0];
    return sh?.snap?.workPlane || readDefaultPlane();
  };
  const wsList = workspaces.map((w) => ({ id: w.id, name: w.name, plane: planeOfWs(w) }));
  const setWsSize = (id, plane) => {
    if (id === activeWsId) { setWorkPlane(plane); return; }
    setWorkspaces((prev) => prev.map((w) => {
      if (w.id !== id || !w.stash) return w;
      return { ...w, stash: { ...w.stash, sheets: w.stash.sheets.map((x) => (x.id === w.stash.activeSheetId ? { ...x, snap: { ...(x.snap || emptySnap()), workPlane: plane } } : x)) } };
    }));
  };
  // Центр открытого макета в общем ряду: общие фигуры хранят координаты от него
  // (looseBase) и при смене макета/ширины листа остаются на своём месте ряда.
  const hereX = planeRow.find((p) => p.active)?.center || 0;
  const hereXRef = useRef(hereX);
  hereXRef.current = hereX;
  useEffect(() => {
    setFigures((prev) => (prev.some((f) => f.loose && f.looseBase !== hereX)
      ? prev.map((f) => (f.loose && f.looseBase !== hereX
        ? { ...f, looseBase: hereX, transform: { ...f.transform, offsetX: (Number(f.transform?.offsetX) || 0) + (f.looseBase || 0) - hereX } }
        : f))
      : prev));
  }, [hereX, figures]);
  const sidePlanesRef = useRef(null);
  sidePlanesRef.current = sidePlanes;
  const enterWorkspace = (id, list = workspaces) => {
    const target = list.find((w) => w.id === id);
    if (!target?.stash || id === activeWsId) return;
    const st = target.stash;
    const live = sheets.map((x) => (x.id === currentSheetId ? { ...x, snap: captureSheet() } : x));
    const leaving = { books, sheets: live, activeSheetId: currentSheetId, last: { ...bookLastSheetRef.current }, sheetNum: sheetNumberRef.current, bookNum: bookNumberRef.current };
    setWorkspaces(list.map((w) => (w.id === activeWsId ? { ...w, stash: leaving } : w.id === id ? { ...w, stash: null, collapsed: false } : w)));
    setActiveWsId(id);
    setBooks(st.books);
    setSheets(st.sheets);
    setActiveSheetId(st.activeSheetId);
    bookLastSheetRef.current = { ...st.last };
    sheetNumberRef.current = st.sheetNum;
    bookNumberRef.current = st.bookNum;
    setSelectedSheetIds([]);
    setNestOpen(false);
    setPropsOpen(false);
    const cur = st.sheets.find((x) => x.id === st.activeSheetId) || st.sheets[0];
    applySheetSnap(cur.snap);
  };
  // Шапки макетов: над каждым — книга и лист; кнопки «свернуть / открыть / закрыть».
  const planeHeads = planeRow.map((p) => ({ id: p.id, x: p.x, w: p.width, h: Number(p.plane.height) || 0, active: p.active, name: p.name, book: p.book, sheet: p.sheet, inRow: p.inRow, ...(p.main ? {} : { sheetId: p.sheetId }) }));
  // Щелчок по соседней плоскости: макет или лист из ряда открывается.
  const openPlane = (id) => {
    const p = planeRow.find((x) => x.id === id);
    if (!p || p.main) { openWorkspace(id); return; }
    if (p.wsId === activeWsId) { goToSheet(p.sheetId); return; }
    enterWorkspace(p.wsId, workspaces.map((w) => (w.id === p.wsId ? { ...w, stash: { ...w.stash, activeSheetId: p.sheetId } } : w)));
  };
  // «×» у листа из ряда — убрать с рабочей области (лист остаётся в книге); у макета — удалить.
  const closePlane = (id) => {
    const p = planeRow.find((x) => x.id === id);
    if (!p?.inRow) { deleteWorkspace(id); return; }
    const mates = planeRow.filter((x) => x.wsId === p.wsId);
    const i = mates.indexOf(p);
    const near = mates[i + 1] || mates[i - 1];
    if (p.wsId === activeWsId) {
      const next = takeOffTable(sheets, p.sheetId);
      if (p.active) goToSheet(near.sheetId, next); else setSheets(next);
      return;
    }
    setWorkspaces((prev) => prev.map((w) => (w.id === p.wsId && w.stash
      ? { ...w, stash: { ...w.stash, sheets: takeOffTable(w.stash.sheets, p.sheetId), ...(p.main ? { activeSheetId: near.sheetId } : {}) } } : w)));
  };
  // Вкладки брошены на рабочую область (xMm — место от центра открытого листа):
  // листы встают в ряд слева или справа, книга и вкладки не меняются.
  const dropSheetsOnTable = (ids, xMm) => {
    const mates = planeRow.filter((p) => p.wsId === activeWsId && !ids.includes(p.sheetId));
    const next = putOnTable(sheets, currentSheetId, ids, mates.filter((p) => p.x < xMm).length);
    if (next === sheets) { notify(tr("Этот лист уже открыт. Перетащите вкладку другого листа — он встанет рядом."), "info"); return false; }
    setSheets(next);
    return true;
  };
  const collapsedPlanes = workspaces.filter((w) => w.collapsed && w.id !== activeWsId).map((w) => ({ id: w.id, name: w.name }));
  const minimizeWorkspace = (id) => {
    if (id !== activeWsId) { setWorkspaces((prev) => prev.map((w) => (w.id === id ? { ...w, collapsed: true } : w))); return; }
    // Открытый макет сворачивается — открываем соседний (развёрнутый, если есть).
    const others = workspaces.filter((w) => w.id !== id);
    const next = others.find((w) => !w.collapsed) || others[0];
    if (!next) return;
    enterWorkspace(next.id, workspaces.map((w) => (w.id === id ? { ...w, collapsed: true } : w)));
  };
  const openWorkspace = (id) => {
    if (id === activeWsId) { setCustomView(false); setViewResetVersion((v) => v + 1); return; }
    enterWorkspace(id);
  };
  const restoreWorkspace = (id) => setWorkspaces((prev) => prev.map((w) => (w.id === id ? { ...w, collapsed: false } : w)));
  const addWorkspace = () => {
    const book = { id: makeSheetId(), name: tr("Книга {0}", 1), auto: true, templateId: null };
    const sheet = { id: makeSheetId(), bookId: book.id, name: tr("Лист {0}", 1), auto: true, snap: null };
    wsNumberRef.current = Math.max(wsNumberRef.current, workspaces.length);
    const name = nextWorkspaceName(workspaces.map((w) => w.name), DEFAULT_WS_NAME);
    const id = `ws${Date.now().toString(36)}${++wsNumberRef.current}`;
    const ws = { id, name, stash: { books: [book], sheets: [sheet], activeSheetId: sheet.id, last: {}, sheetNum: 1, bookNum: 1 } };
    enterWorkspace(id, [...workspaces, ws]);
  };
  const renameWorkspace = async (id) => {
    const w = workspaces.find((x) => x.id === id);
    if (!w) return;
    const name = (await promptDialog({ title: tr("Название макета"), defaultValue: w.name, confirmText: tr("Сохранить") }))?.trim();
    if (name) setWorkspaces((prev) => prev.map((x) => (x.id === id ? { ...x, name } : x)));
  };
  const deleteWorkspace = async (id) => {
    const w = workspaces.find((x) => x.id === id);
    if (!w || workspaces.length < 2) return;
    const ok = await confirmDialog({
      title: tr("Удалить макет «{0}»?", w.name),
      description: tr("Закроются все её книги и листы. Книги, сохранённые в «Книги», останутся там."),
      confirmText: tr("Удалить"), destructive: true,
    });
    if (!ok) return;
    const rest = workspaces.filter((x) => x.id !== id);
    if (id === activeWsId) {
      // Сначала переходим в соседнюю область, потом убираем эту (её снимок не нужен).
      const next = rest[Math.max(0, workspaces.findIndex((x) => x.id === id) - 1)] || rest[0];
      const st = next.stash;
      setWorkspaces(rest.map((x) => (x.id === next.id ? { ...x, stash: null } : x)));
      setActiveWsId(next.id);
      setBooks(st.books);
      setSheets(st.sheets);
      setActiveSheetId(st.activeSheetId);
      bookLastSheetRef.current = { ...st.last };
      sheetNumberRef.current = st.sheetNum;
      bookNumberRef.current = st.bookNum;
      setSelectedSheetIds([]);
      applySheetSnap((st.sheets.find((x) => x.id === st.activeSheetId) || st.sheets[0]).snap);
    } else {
      setWorkspaces(rest);
    }
  };
  // Фигуры в другую область: ложатся на её открытый лист рядом с тем, что там есть.
  // ids — какие фигуры (перетаскивание); без ids — выделенные.
  const transferFigures = async (targetId, ids = null, drop = null) => {
    // Цель — макет (его открытый лист) или отдельный лист из ряда.
    const sid = String(targetId).startsWith("sh:") ? String(targetId).slice(3) : null;
    const inHere = !!sid && sheets.some((x) => x.id === sid);
    const ws = workspaces.find((w) => (sid ? w.stash?.sheets.some((x) => x.id === sid) : w.id === targetId));
    if (!inHere && (!ws?.stash || targetId === activeWsId)) return;
    const picked = ids ? figures.filter((f) => ids.includes(f.id)) : selectedFigureIndices.map((i) => figures[i]);
    const real = picked.filter((f) => f && !isEmptyFigures([f]));
    if (!real.length) { notify(tr("Сначала выберите фигуру."), "info"); return; }
    const sheet = (inHere ? sheets : ws.stash.sheets).find((x) => x.id === (sid || ws.stash.activeSheetId)) || ws.stash.sheets[0];
    const target = { name: sid ? sheet.name : ws.name };
    const choice = await choiceDialog({
      title: tr("Фигур: {0} → «{1}»", real.length, target.name),
      description: sid ? "" : tr("Фигуры лягут на лист «{0}» этой области.", sheet.name),
      choices: [
        { value: "move", label: sid ? tr("Переместить — убрать с этого листа") : tr("Переместить — убрать из этой области"), primary: true },
        { value: "copy", label: tr("Копировать — оставить и здесь") },
      ],
    });
    if (!choice) return;
    if (linkedRef.current) exitLink();
    // Брошенная на область фигура ложится туда, где её отпустили (координаты области — от её центра).
    const list = restoreFigures(serializeFigures(real.map((f) => (drop?.at?.has(f.id) && drop.shiftX != null
      ? { ...f, transform: { ...drop.at.get(f.id), offsetX: (Number(drop.at.get(f.id).offsetX) || 0) - drop.shiftX } }
      : f)), false, choice === "move"));
    // При переносе закреплённые надписи (номера деталей, подписи) уходят вместе с фигурой.
    const newId = new Map(real.map((f, i) => [f.id, list[i].id]));
    const carried = choice === "move" ? texts.filter((t) => newId.has(t.figId)).map((t) => ({ ...t, id: makeTextId(), figId: newId.get(t.figId) })) : [];
    // Копия — новая фигура (свой номер); перенос оставляет номер.
    if (choice === "copy") for (const f of list) { f.figNo = undefined; delete f.label; }
    const regroup = new Map();
    const fresh = list.map((f) => {
      if (!f.group) return f;
      if (!regroup.has(f.group)) regroup.set(f.group, `g${Date.now().toString(36)}${regroup.size}`);
      return { ...f, group: regroup.get(f.group) };
    });
    dirtyBooksRef.current.add(sheet.bookId);
    const putInto = (list) => list.map((x) => {
        if (x.id !== sheet.id) return x;
        const snap = x.snap || emptySnap();
        const keep = isEmptyFigures(snap.figures) ? [] : snap.figures;
        const own = unionBounds(fresh.map(figureBounds));
        const { dx, dy } = drop && drop.shiftX != null ? { dx: 0, dy: 0 } : placeNear(keep.map(figureBounds).filter(Boolean), own, snap.workPlane, null);
        const placed = fresh.map((f) => ({ ...f, transform: { ...f.transform, offsetX: (Number(f.transform?.offsetX) || 0) + dx, offsetY: (Number(f.transform?.offsetY) || 0) + dy } }));
        const figs = [...keep, ...placed];
        const next = { ...snap, figures: figs, activeIndex: figs.length - 1, texts: [...(snap.texts || []), ...carried], modelHistory: null };
        // Лист открыт в «Рисование»: фигуры ложатся в рисунок (иначе их не видно), рисунок считается согласованным.
        if (snap.viewMode === "draw") {
          const objs = [...(snap.drawObjects || []), ...figuresToObjects(placed)];
          next.drawObjects = objs;
          next.drawSource = { figures: figs, objects: objs };
          next.drawHistory = null;
        }
        return { ...x, snap: next };
      });
    if (inHere) setSheets(putInto);
    else setWorkspaces((prev) => prev.map((w) => (w.id === ws.id && w.stash ? { ...w, stash: { ...w.stash, sheets: putInto(w.stash.sheets) } } : w)));
    if (choice === "move") {
      const gone = new Set(real.map((f) => f.id));
      setFigures((prev) => {
        const rest = prev.filter((f) => !gone.has(f.id));
        return rest.length ? rest : [makeFigure(EMPTY_DATA)];
      });
      setFigSelIds([]);
      setActiveIndex(0);
    }
    notify(choice === "copy" ? tr("Скопировано в «{0}»: {1}", target.name, real.length) : tr("Перемещено в «{0}»: {1}", target.name, real.length), "success");
  };
  const transferRef = useRef(null);
  transferRef.current = transferFigures;
  // Перетаскивание фигуры мышью на название области в шапке: фигура возвращается
  // на место, а что с ней сделать — спрашивает окно (переместить / копировать).
  const figuresRef = useRef(figures);
  figuresRef.current = figures;
  const workPlaneRef = useRef(workPlane);
  workPlaneRef.current = workPlane;
  useEffect(() => {
    let start = null;
    const down = (e) => {
      start = e.target?.tagName === "CANVAS" && e.button === 0
        ? new Map(figuresRef.current.map((f) => [f.id, { ...f.transform }]))
        : null;
    };
    const up = (e) => {
      const was = start;
      start = null;
      if (!was) return;
      const chip = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-ws-drop]");
      const moved = figuresRef.current.filter((f) => {
        const o = was.get(f.id);
        return o && (o.offsetX !== f.transform?.offsetX || o.offsetY !== f.transform?.offsetY || o.angle !== f.transform?.angle);
      });
      if (!moved.length) return;
      // Брошена на соседнюю область (она видна рядом) или на её название в шапке.
      let target = chip ? { id: chip.getAttribute("data-ws-drop"), shiftX: null } : null;
      if (!target) {
        const b = moved.map(figureBounds).filter(Boolean);
        if (b.length) {
          const u = unionBounds(b);
          const cx = (u.minX + u.maxX) / 2, cy = (u.minY + u.maxY) / 2;
          const hit = (sidePlanesRef.current || []).find((p) => Math.abs(cx - p.x) <= p.w / 2 && Math.abs(cy) <= p.h / 2);
          if (hit) target = { id: hit.id, shiftX: hit.x };
        }
      }
      if (!target) {
        // Брошена в пустое место вне листа — фигура становится общей (видна во всех
        // макетах и листах, годится, например, для «Заполнить»); вернули на лист — снова своя.
        const plane = workPlaneRef.current;
        const flip = new Map(moved.map((f) => [f.id, figureOffPlane(f, plane)]).filter(([id, off]) => !!figuresRef.current.find((f) => f.id === id)?.loose !== off));
        if (!flip.size) return;
        setFigures((prev) => prev.map((f) => {
          if (!flip.has(f.id)) return f;
          if (flip.get(f.id)) return { ...f, loose: true, looseBase: hereXRef.current };
          const { loose: _l, looseBase: _b, ...own } = f;
          return own;
        }));
        const nowLoose = [...flip.values()].filter(Boolean).length;
        if (nowLoose) notify(tr("Фигура вне листа стала общей: она видна во всех макетах и листах (например, для «Заполнить»). Верните её на лист — снова станет фигурой этого листа."), "info");
        return;
      }
      setFigures((prev) => prev.map((f) => (was.has(f.id) && moved.some((m) => m.id === f.id) ? { ...f, transform: was.get(f.id) } : f)));
      // Фигура уже стоит на новом месте: переносим её с тем же положением (ставим «как брошена»).
      const drop = { ids: moved.map((f) => f.id), shiftX: target.shiftX, at: new Map(moved.map((f) => [f.id, { ...f.transform }])) };
      transferRef.current?.(target.id, drop.ids, drop);
    };
    window.addEventListener("mousedown", down, true);
    window.addEventListener("mouseup", up, true);
    return () => { window.removeEventListener("mousedown", down, true); window.removeEventListener("mouseup", up, true); };
  }, []);

  const renameSheet = (id, name) => setSheets((prev) => prev.map((x) => (x.id === id ? { ...x, name, auto: false } : x)));
  // Цветной флажок вкладки (null — без цвета); для выбранных вкладок — всем сразу.
  const colorSheets = (ids, color) => setSheets((prev) => prev.map((x) => (ids.includes(x.id) ? { ...x, color: validSheetColor(color) } : x)));
  // Сохранённая книга переименовывается и в шаблонах.
  const renameBook = async (id, name) => {
    const book = books.find((x) => x.id === id);
    setBooks((prev) => prev.map((x) => (x.id === id ? { ...x, name, auto: false } : x)));
    const linked = book?.templateId ? templates.find((t) => t.id === book.templateId && t.book) : null;
    if (!linked || (linked.model || "") === name) return;
    try {
      await base44.entities.Datasheet.update(linked.id, { model: name });
      patchTemplate(linked.id, { model: name });
    } catch (e) {
      notify(tr("Не удалось изменить модель: ") + (e.message || e), "error");
    }
  };
  // Шаблон, открытый во вкладке с именем по умолчанию, даёт ей своё имя.
  const nameCurrentSheet = (name) => {
    if (!name) return;
    setSheets((prev) => prev.map((x) => (x.id === currentSheetId && x.auto ? { ...x, name } : x)));
  };

  // Вкладки книги → одна запись в шаблонах (группа «Книги»). Сохранённая книга
  // обновляется; если сохраняются все её вкладки — состав книги заменяется,
  // иначе листы с теми же названиями заменяются, остальные добавляются.
  const saveSheetsToBook = async (bookId, ids, { ask = true } = {}) => {
    const book = books.find((x) => x.id === bookId);
    const own = sheets.filter((x) => x.bookId === bookId);
    const chosen = own.filter((x) => ids.includes(x.id) && !snapIsEmpty(sheetSnap(x)));
    if (!book || !chosen.length) {
      notify(tr("Во вкладках нечего сохранять."), "info");
      return false;
    }
    const linked = book.templateId ? templates.find((t) => t.id === book.templateId && t.book) : null;
    let name = book.name;
    if (ask || !linked) {
      name = (await promptDialog({
        title: tr("Сохранить книгу"),
        description: chosen.length === own.length
          ? tr("Все вкладки книги ({0}) сохранятся одной книгой в шаблонах.", chosen.length)
          : tr("Вкладок: {0}. Листы с теми же названиями в книге заменятся, остальные добавятся.", chosen.length),
        defaultValue: book.name,
        confirmText: tr("Сохранить"),
      }))?.trim();
      if (!name) return false;
    }
    setSaving(true);
    try {
      const pages = chosen.map((x) => ({ name: x.name, ...(x.color ? { color: x.color } : {}), ...nestPageLink(x), project: projectFromSnap(sheetSnap(x)) }));
      const existing = linked || templates.find((t) => t.book && (t.model || "").trim() === name);
      let saved;
      if (existing) {
        const names = new Set(pages.map((pg) => pg.name));
        const whole = existing === linked && chosen.length === own.length;
        const merged = whole ? pages : [...(existing.book.sheets || []).filter((pg) => !names.has(pg.name)), ...pages];
        saved = await base44.entities.Datasheet.update(existing.id, { model: name, book: { sheets: merged, ...bookSeqField(book, existing.book?.figSeq) } });
      } else {
        saved = await base44.entities.Datasheet.create({
          ...DEFAULT_DATA, construction_type: "custom", custom_contour: { polygons: [] }, side_lengths: [], angles: [],
          name: BOOK_GROUP, model: name, is_template: true, book: { sheets: pages, ...bookSeqField(book) },
        });
      }
      setBooks((prev) => prev.map((x) => (x.id === bookId ? { ...x, name, auto: false, templateId: saved?.id ?? existing?.id ?? null } : x)));
      putTemplate(saved);
      notify(tr("Книга «{0}»: сохранено вкладок — {1}", name, chosen.length), "success");
      return true;
    } catch (e) {
      const msg = String(e?.message || e);
      notify(tr("Не удалось сохранить: ") + (msg.includes("413") || msg.includes("too_large") ? tr("книга слишком большая, сохраните меньше вкладок") : msg), "error");
      return false;
    } finally {
      setSaving(false);
    }
  };

  // ---- Автосохранение ----
  // 1) Всё открытое пишется в браузер через ~0,7 с после любого действия.
  // 2) Изменённая книга через ~2,5 с сама сохраняется в «Книги» (новая — под своим
  //    названием, если такое занято — с номером). Пустые листы не сохраняются.
  const [autoState, setAutoState] = useState({ status: "idle", at: null });
  const dirtyBooksRef = useRef(new Set());
  const autoSaveRef = useRef(null);
  const autoBusyRef = useRef(false);
  const autoTimerRef = useRef(null);
  const firstAutoRef = useRef(true);
  // Книга может быть и в другой (неоткрытой) области: правка успела уйти на переключение.
  const patchBook = (bookId, patch) => {
    setBooks((prev) => prev.map((x) => (x.id === bookId ? { ...x, ...patch } : x)));
    setWorkspaces((prev) => prev.map((w) => (w.stash ? { ...w, stash: { ...w.stash, books: w.stash.books.map((x) => (x.id === bookId ? { ...x, ...patch } : x)) } } : w)));
  };
  autoSaveRef.current = async (bookId) => {
    const inOther = books.some((x) => x.id === bookId) ? null : workspaces.find((w) => w.stash && w.stash.books.some((x) => x.id === bookId));
    const book = inOther ? inOther.stash.books.find((x) => x.id === bookId) : books.find((x) => x.id === bookId);
    if (!book) return true;
    const chosen = (inOther ? inOther.stash.sheets : sheets).filter((x) => x.bookId === bookId && !snapIsEmpty(sheetSnap(x)));
    if (!chosen.length) return true;
    const pages = chosen.map((x) => ({ name: x.name, ...(x.color ? { color: x.color } : {}), ...nestPageLink(x), project: projectFromSnap(sheetSnap(x)) }));
    let id = book.templateId;
    let name = book.name;
    if (id) {
      try {
        putTemplate(await base44.entities.Datasheet.update(id, { model: name, book: { sheets: pages, ...bookSeqField(book, templates.find((t) => t.id === id)?.book?.figSeq) } }));
        return true;
      } catch (e) {
        if (!/404|not.?found|tapılmadı/i.test(String(e?.message || e))) throw e;
        id = null; // книгу удалили — сохраняется заново
      }
    }
    const taken = new Set(templates.filter((t) => t.book).map((t) => (t.model || "").trim()));
    for (let n = 2; taken.has(name); n++) name = `${book.name} (${n})`;
    const saved = await base44.entities.Datasheet.create({
      ...DEFAULT_DATA, construction_type: "custom", custom_contour: { polygons: [] }, side_lengths: [], angles: [],
      name: BOOK_GROUP, model: name, is_template: true, book: { sheets: pages, ...bookSeqField(book) },
    });
    patchBook(bookId, { name, templateId: saved?.id ?? null });
    putTemplate(saved);
    return true;
  };
  const flushAutoSave = async () => {
    // Пока картинки рабочего места не вернулись из IndexedDB, книгу не пишем —
    // иначе она сохранилась бы без них.
    if (imagesPendingRef.current) { autoTimerRef.current = setTimeout(flushAutoSave, 1000); return; }
    if (autoBusyRef.current) { autoTimerRef.current = setTimeout(flushAutoSave, 1000); return; }
    const ids = [...dirtyBooksRef.current];
    if (!ids.length) return;
    dirtyBooksRef.current = new Set();
    autoBusyRef.current = true;
    setAutoState((s0) => ({ ...s0, status: "saving" }));
    try {
      for (const id of ids) await autoSaveRef.current(id);
      setAutoState({ status: "saved", at: new Date() });
    } catch (e) {
      ids.forEach((id) => dirtyBooksRef.current.add(id));
      setAutoState({ status: "error", at: new Date(), message: String(e?.message || e) });
    } finally {
      autoBusyRef.current = false;
    }
  };
  useEffect(() => {
    // Первый рендер (загрузка/восстановление) — не изменение.
    if (firstAutoRef.current) { firstAutoRef.current = false; return undefined; }
    dirtyBooksRef.current.add(currentBookId);
    const local = setTimeout(() => putWorkspace(workspaceSnapshot()), 700);
    clearTimeout(autoTimerRef.current);
    autoTimerRef.current = setTimeout(flushAutoSave, 2500);
    return () => clearTimeout(local);
   
  }, [figures, activeIndex, workPlane, viewMode, rawDrawObjects, bgImages, notes, texts, books, sheets, currentSheetId, workspaces, activeWsId]);
  // Закрытие страницы: открытое — в браузер сразу, без ожидания.
  const flushLocalRef = useRef(null);
  flushLocalRef.current = () => putWorkspace(workspaceSnapshot());
  useEffect(() => {
    const onHide = () => flushLocalRef.current?.();
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  // Убрать вкладки из списка. Если среди них текущая — открыть соседнюю в той же
  // книге, иначе соседнюю книгу; если ничего не осталось — пустую книгу.
  removeSheetsRef.current = (...args) => removeSheets(...args);
  const removeSheets = (ids, { dropBook = null } = {}) => {
    let rest = sheets.filter((x) => !ids.includes(x.id));
    let restBooks = dropBook ? books.filter((x) => x.id !== dropBook) : books;
    if (!rest.some((x) => x.bookId === currentBookId) && currentBookId !== dropBook && ids.includes(currentSheetId)) {
      // Закрыта последняя вкладка книги: книга остаётся с новой пустой вкладкой.
      rest = [...rest, newSheet(currentBookId)];
    }
    if (!restBooks.length || !rest.length) {
      const book = { id: makeSheetId(), name: nextBookName(), auto: true, templateId: null };
      restBooks = [book];
      rest = [newSheet(book.id)];
    }
    setBooks(restBooks);
    setSelectedSheetIds((prev) => prev.filter((x) => !ids.includes(x)));
    if (!ids.includes(currentSheetId)) {
      setSheets(rest);
      return;
    }
    const order = sheets.map((x) => x.id);
    const i = order.indexOf(currentSheetId);
    const sameBook = rest.filter((x) => x.bookId === currentBookId);
    const pick = sameBook.find((x) => order.indexOf(x.id) > i) || [...sameBook].reverse().find((x) => order.indexOf(x.id) < i) || sameBook[0]
      || rest.find((x) => x.id === bookLastSheetRef.current[restBooks[0].id]) || rest.find((x) => x.bookId === restBooks[0].id) || rest[0];
    goToSheet(pick.id, rest, false);
  };

  // Перетаскивание вкладок в другую книгу (или на «+ Книга» — в новую).
  // Вкладки встают последними в книге; можно переместить или скопировать —
  // тогда они остаются и в исходной книге. Открытая вкладка остаётся открытой.
  const moveSheetsToBook = async (ids, targetBookId) => {
    const moving = sheets.filter((x) => ids.includes(x.id) && x.bookId !== targetBookId);
    if (!moving.length) return;
    const source = books.find((x) => x.id === moving[0].bookId);
    const target = books.find((x) => x.id === targetBookId);
    const targetName = target ? target.name : tr("новую книгу");
    const choice = await choiceDialog({
      title: moving.length > 1
        ? tr("Перенести вкладки ({0}) в «{1}»?", moving.length, targetName)
        : tr("Перенести вкладку «{0}» в «{1}»?", moving[0].name, targetName),
      description: tr("Вкладка встанет последней в книге."),
      choices: [
        { value: "move", label: tr("Переместить"), primary: true },
        { value: "copy", label: tr("Копировать — оставить и в «{0}»", source?.name || "") },
      ],
    });
    if (!choice) return;
    let bookId = targetBookId;
    let nextBooks = books;
    if (!target) {
      const book = { id: makeSheetId(), name: nextBookName(), auto: true, templateId: null };
      nextBooks = [...books, book];
      bookId = book.id;
    }
    // Состояние открытой вкладки — в её snap, чтобы его можно было скопировать.
    const live = sheets.map((x) => (x.id === currentSheetId ? { ...x, snap: captureSheet() } : x));
    const movingIds = moving.map((x) => x.id);
    let next;
    if (choice === "copy") {
      const copies = live.filter((x) => movingIds.includes(x.id)).map((x) => {
        // У копии своя (пустая) история отмены.
        const snap = x.snap ? { ...x.snap, modelHistory: null, drawHistory: null } : null;
        return { ...x, id: makeSheetId(), bookId, snap, table: undefined };
      });
      next = [...live, ...copies];
    } else {
      next = [
        ...live.filter((x) => !movingIds.includes(x.id)),
        ...live.filter((x) => movingIds.includes(x.id)).map((x) => ({ ...x, bookId })),
      ];
      // Опустевшая книга остаётся с новой пустой вкладкой.
      for (const b of nextBooks) {
        if (!next.some((x) => x.bookId === b.id)) next.push(newSheet(b.id));
      }
    }
    setBooks(nextBooks);
    setSelectedSheetIds([]);
    setSheets(next);
    const where = target ? target.name : nextBooks[nextBooks.length - 1].name;
    notify(choice === "copy" ? tr("Скопировано в «{0}»: {1}", where, moving.length) : tr("Перемещено в «{0}»: {1}", where, moving.length), "success");
  };

  // Перестановка вкладок внутри книги: перетащенные встают перед или после
  // вкладки, на которую их бросили. Порядок сохраняется в книге.
  const reorderSheets = (ids, targetId, where) => {
    const target = sheets.find((x) => x.id === targetId);
    if (!target) return;
    const moving = sheets.filter((x) => ids.includes(x.id) && x.bookId === target.bookId && x.id !== targetId);
    if (!moving.length) return;
    const movingIds = moving.map((x) => x.id);
    const rest = sheets.filter((x) => !movingIds.includes(x.id));
    const at = rest.findIndex((x) => x.id === targetId) + (where === "after" ? 1 : 0);
    const next = [...rest.slice(0, at), ...moving, ...rest.slice(at)];
    if (next.every((x, i) => x.id === sheets[i].id)) return;
    setSheets(next);
  };

  // Закрытие вкладки: пустая закрывается сразу, иначе — что с ней сделать.
  const closeSheet = async (id) => {
    const sheet = sheets.find((x) => x.id === id);
    if (!sheet) return;
    if (!snapIsEmpty(sheetSnap(sheet))) {
      const book = books.find((x) => x.id === sheet.bookId);
      const choice = await choiceDialog({
        title: tr("Закрыть вкладку «{0}»?", sheet.name),
        description: tr("Что сделать с вкладкой перед закрытием?"),
        choices: [
          { value: "book", label: tr("Сохранить в книгу «{0}» и закрыть", book?.name || ""), primary: true },
          { value: "drop", label: tr("Закрыть без сохранения"), destructive: true },
        ],
      });
      if (!choice) return;
      if (choice === "book" && !(await saveSheetsToBook(sheet.bookId, [id], { ask: false }))) return;
    }
    removeSheets([id]);
  };

  // Закрытие книги вместе со всеми её вкладками.
  const closeBook = async (bookId) => {
    const book = books.find((x) => x.id === bookId);
    const own = sheets.filter((x) => x.bookId === bookId);
    if (!book) return;
    if (own.some((x) => !snapIsEmpty(sheetSnap(x)))) {
      const choice = await choiceDialog({
        title: tr("Закрыть книгу «{0}»?", book.name),
        description: tr("Вкладок в книге: {0}. Что сделать перед закрытием?", own.length),
        choices: [
          { value: "save", label: tr("Сохранить книгу и закрыть"), primary: true },
          { value: "drop", label: tr("Закрыть без сохранения"), destructive: true },
        ],
      });
      if (!choice) return;
      if (choice === "save" && !(await saveSheetsToBook(bookId, own.map((x) => x.id), { ask: !book.templateId }))) return;
    }
    removeSheets(own.map((x) => x.id), { dropBook: bookId });
  };

  // Книга из шаблонов открывается отдельной книгой со своими вкладками.
  // Уже открытая — просто становится текущей; пустая текущая книга заменяется.
  const openBook = (t) => {
    const pages = t.book?.sheets || [];
    if (!pages.length) {
      notify(tr("Книга пуста."), "info");
      return;
    }
    const open = t.id ? books.find((x) => x.templateId === t.id) : null;
    if (open) {
      activateBook(open.id);
      return;
    }
    const book = { id: makeSheetId(), name: t.model || tr("Книга"), auto: false, templateId: t.id ?? null, ...(Number(t.book?.figSeq) > 0 ? { figSeq: Math.floor(Number(t.book.figSeq)) } : {}) };
    const added = pages.map((pg) => ({ id: makeSheetId(), bookId: book.id, name: pg.name || nextSheetName(), auto: false, color: validSheetColor(pg.color), snap: snapFromProject(pg.project, workPlane) }));
    pages.forEach((pg, i) => { const home = pg.nestOf ? pages.findIndex((q) => q.name === pg.nestOf) : -1; if (home >= 0 && home !== i) added[i].nestOf = added[home].id; });
    const own = sheets.filter((x) => x.bookId === currentBookId);
    const curBook = books.find((x) => x.id === currentBookId);
    const replace = curBook?.auto && !curBook.templateId && own.every((x) => snapIsEmpty(sheetSnap(x)));
    const rest = replace ? sheets.filter((x) => x.bookId !== currentBookId) : sheets;
    setBooks((prev) => [...(replace ? prev.filter((x) => x.id !== currentBookId) : prev), book]);
    goToSheet(added[0].id, [...rest, ...added], !replace);
    notify(tr("Книга «{0}» открыта: вкладок — {1}", book.name, pages.length), "success");
  };
  const handleLoadAnyTemplate = (t) => {
    if (t?.book) {
      openBook(t);
      return;
    }
    nameCurrentSheet(t?.model || t?.name);
    handleLoadTemplate(t);
  };
  useEffect(() => {
    const handler = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      // В полях ввода Ctrl+Z отменяет набранный текст (как обычно в браузере).
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable) return;
      if (document.querySelector('[role="dialog"]')) return;
      const key = e.key.toLowerCase();
      const code = e.code;
      const isZ = key === "z" || key === "я" || code === "KeyZ";
      const isY = key === "y" || key === "н" || code === "KeyY";
      if (isZ && !e.shiftKey) { e.preventDefault(); undoAny(); }
      else if ((isZ && e.shiftKey) || isY) { e.preventDefault(); redoAny(); }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [undoAny, redoAny]);
  // Esc — выйти из инструмента (назад к «Выделить»). Незаконченную фигуру
  // первым нажатием сбрасывает сам холст (он гасит событие).
  const escToolRef = useRef(null);
  escToolRef.current = () => {
    if (drawMode) { if (drawTool && drawTool !== "select") { setDrawTool("select"); setDrawSelectedVertex(null); return true; } return false; }
    if (dxfDrawTool) { setDxfDrawTool(null); return true; }
    if (linked && drawTool && drawTool !== "select") { setDrawTool("select"); setDrawSelectedVertex(null); return true; }
    return false;
  };
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]')) return;
      escToolRef.current?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Повторное нажатие на ту же пиктограмму выключает инструмент.
  // Активен всегда один инструмент: выбор нового выключает предыдущий
  // (панель «Разделить на части» — тоже инструмент).
  const handleSelectTool = (tool) => {
    if (tool === "measure" && drawTool === "measure") clearMeasurements();
    setDrawTool((prev) => (prev === tool ? null : tool));
    setDrawSelectedVertex(null);
  };
  const splitPanelOpen = drawTool === "split";

  const changeOffsetScope = useCallback((scope) => {
    setDrawOffsetScope(scope);
  }, []);

  // «Смещение → новая фигура»: копия выделенного со смещёнными контурами рядом
  // с оригиналом. «Наружу» — внешний контур больше на d, вырез меньше; «Внутрь» — наоборот.
  const offsetAsFigure = ({ d, dir }) => {
    const dist = Math.abs(Number(d) || 0);
    if (!(dist > 0)) { notify(tr("Задайте величину смещения, мм."), "info"); return; }
    const grow = dir !== "in";
    const tag = `${grow ? "+" : "−"}${dist}`;
    if (drawMode) {
      const sel = drawObjects.filter((o) => drawSelectedIds.includes(o.id) && !o.hidden);
      if (!sel.length) { notify(tr("Выделите контур (или группу контуров), от которого строить новую фигуру."), "info"); return; }
      const off = offsetRegionObjects(sel, dist, grow);
      if (!off.length) { notify(tr("Смещение на {0} мм не помещается в контуры — уменьшите значение.", dist), "info"); return; }
      const group = `g${Date.now().toString(36)}`;
      const made = off.map((o) => makeDrawObject(o.points, { closed: true, color: o.color, ellipse: !!o.ellipse, group }));
      const box = made.map(objectBounds).reduce((a, b) => ({ minX: Math.min(a.minX, b.minX), maxX: Math.max(a.maxX, b.maxX), minY: Math.min(a.minY, b.minY), maxY: Math.max(a.maxY, b.maxY) }));
      const { dx, dy } = placeNear(drawObjects.filter((o) => !o.hidden).map(objectBounds), box, workPlane, null);
      const placed = copyObjectsWithStep(made, made.map((o) => o.id), dx, dy, 1).map((o) => ({ ...o, group }));
      setDrawObjects((prev) => [...prev, ...placed]);
      setDrawSelectedIds(placed.map((o) => o.id));
      setDrawSelectedVertex(null);
      return;
    }
    // В «2D модель» с правкой контуров выделены контуры — берём их фигуры.
    const linkFig = new Set((linkObjects || []).filter((o) => drawSelectedIds.includes(o.id)).map((o) => o.figId));
    const srcFigs = figures.filter((f) => (selectedFigureIdList.includes(f.id) || linkFig.has(f.id)) && !isEmptyFigures([f]));
    if (!srcFigs.length) { notify(tr("Выделите фигуру, от которой строить новую."), "info"); return; }
    const made = [];
    for (const f of srcFigs) {
      const off = offsetRegionObjects(figureLinkObjects([f]), dist, grow);
      const cf = off.length ? figureAsCustom(f, undefined, off) : null;
      if (!cf) continue;
      const nm = String(f.data?.model || f.data?.name || tr("Фигура")).replace(/(\s[+−]\d+(?:[.,]\d+)?)+$/, "");
      const base = makeFigure({ ...plainData(cf.data), model: `${nm} ${tag}`, name: `${nm} ${tag}` });
      made.push({ ...base, transform: cf.transform, color: f.color || null });
    }
    if (!made.length) { notify(tr("Смещение на {0} мм не помещается в контуры — уменьшите значение.", dist), "info"); return; }
    const own = unionBounds(made.map(figureBounds));
    const { dx, dy } = placeNear(figures.map(figureBounds).filter(Boolean), own, workPlane, null);
    const placed = made.map((f) => ({ ...f, transform: { ...f.transform, offsetX: (Number(f.transform?.offsetX) || 0) + dx, offsetY: (Number(f.transform?.offsetY) || 0) + dy } }));
    setFigures((prev) => [...prev, ...placed]);
    setActiveIndex(figures.length + placed.length - 1);
    setFigSelIds(placed.length > 1 ? placed.map((f) => f.id) : []);
  };

  const setMeasuresUndoable = useCallback((next) => {
    measureAtRef.current.push({ at: Date.now(), prev: measurementsRef.current });
    setMeasurements(next);
  }, []);

  const addMeasurement = useCallback((p1, p2) => {
    setMeasuresUndoable([...measurementsRef.current, { id: `m${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, p1, p2 }]);
  }, [setMeasuresUndoable]);

  const deleteMeasurement = useCallback((id) => {
    if (!measurementsRef.current.some((m) => m.id === id)) return;
    setMeasuresUndoable(measurementsRef.current.filter((m) => m.id !== id));
    setSelMeasureId(null);
  }, [setMeasuresUndoable]);

  // Все размеры снимаются кнопкой «Очистить все» и повторным нажатием на
  // инструмент «Измерить»; Ctrl+Z возвращает их.
  const clearMeasurements = useCallback(() => {
    if (measurementsRef.current.length) setMeasuresUndoable([]);
    setSelMeasureId(null);
  }, [setMeasuresUndoable]);

  // «Размеры» в «2D модель» считаются по контурам фигур — нужен слой правки
  // контуров (пока не рисуется новая фигура протяжкой).
  useEffect(() => {
    if (showDims && dxfDrawOn && !linked && !dxfDrawTool) enterLink();
  }, [showDims, dxfDrawOn, linked, dxfDrawTool]); // eslint-disable-line react-hooks/exhaustive-deps

  // Выбранный размер удаляется клавишей Delete (раньше удаления объектов).
  useEffect(() => {
    if (!selMeasureId) return;
    const handler = (e) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      const tag = (e.target?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      deleteMeasurement(selMeasureId);
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [selMeasureId, deleteMeasurement]);

  // «Обрезать» (CAD Trim): клик удаляет участок линии или дуги между ближайшими
  // точками пересечения с другими объектами.
  // «Раскраска»: инструмент станка для ребра (Shift — для всего контура).
  const handlePaintAt = useCallback((point, tol, whole) => {
    let best = null;
    for (const o of drawObjects) {
      if (o.hidden || (o.points || []).length < 2) continue;
      if (o.ellipse) {
        const d = Math.min(...objectPolyline(o).map((p, i, a) => (i ? segDist(point, a[i - 1], p) : Infinity)));
        if (!best || d < best.d) best = { d, id: o.id, edge: null };
        continue;
      }
      const pts = o.points, count = o.closed ? pts.length : pts.length - 1;
      for (let i = 0; i < count; i++) {
        const path = edgePathPoints(pts[i], pts[(i + 1) % pts.length]);
        let d = Infinity;
        for (let k = 1; k < path.length; k++) d = Math.min(d, segDist(point, path[k - 1], path[k]));
        if (!best || d < best.d) best = { d, id: o.id, edge: i };
      }
    }
    if (!best || best.d > tol * 2) return;
    setDrawObjects((prev) => prev.map((o) => (o.id === best.id ? paintObject(o, paintTool, whole || best.edge == null ? null : best.edge) : o)));
  }, [drawObjects, paintTool]);
  const handlePaintSelected = useCallback(() => {
    if (!drawSelectedIds.length) return;
    setDrawObjects((prev) => prev.map((o) => (drawSelectedIds.includes(o.id) ? paintObject(o, paintTool) : o)));
  }, [drawSelectedIds, paintTool]);

  const handleTrimAt = useCallback((point, tol) => {
    setDrawObjects((prev) => trimAt(prev, point, tol) || prev);
    setDrawSelectedIds([]);
    setDrawSelectedVertex(null);
  }, []);

  // «Объединить» (Boolean Union): выделенные замкнутые контуры (без выделения — все
  // видимые) сливаются, внутренние линии исчезают.
  const handleUnionObjects = useCallback(() => {
    try {
      // «2D модель»: фигуры, выделенные щелчком (Ctrl), — их контуры; контур внутри
      // другого остаётся вырезом общей фигуры.
      let ids = drawSelectedIds;
      if (!drawMode) {
        // В «2D модель» объединяются фигуры целиком (все их контуры), а не
        // отдельные контуры: у рамки внешний и внутренний — одна фигура.
        const figSet = new Set(selectedFigureIdList);
        for (const o of drawObjects) if (ids.includes(o.id) && o.figId != null) figSet.add(o.figId);
        if (figSet.size < 2) {
          notify(tr("Для объединения выделите минимум две фигуры (Ctrl+щелчок или рамкой)."), "info");
          return;
        }
        ids = drawObjects.filter((o) => o.figId != null && figSet.has(o.figId)).map((o) => o.id);
      }
      const result = unionDrawObjects(drawObjects, ids, drawMode ? { keepInner: true } : { keepInner: true, groupBy: (o) => o.figId });
      if (!result) {
        notify(tr("Для объединения выделите минимум два замкнутых контура"), "info");
        return;
      }
      // «2D модель»: результат — одна фигура (первой из объединённых), даже если
      // части не касаются; разделить её — только «Разгруппировать».
      let objs = result.objects;
      if (!drawMode) {
        const fid = drawObjects.find((o) => ids.includes(o.id) && o.figId != null)?.figId ?? drawObjects.find((o) => o.figId != null && (o.closed || o.ellipse))?.figId;
        const made = new Set(result.created);
        if (fid != null) objs = objs.map((o) => (made.has(o.id) ? { ...o, figId: fid, keepParts: true } : o));
      }
      setDrawObjects(objs);
      setDrawSelectedIds(result.created);
      setDrawSelectedVertex(null);
    } catch (e) {
      notify(tr("Не удалось объединить контуры") + ": " + (e.message || e), "error");
    }
  }, [drawObjects, drawSelectedIds, drawMode, selectedFigureIdList]);

  // «Объединить → Убрать наложения»: совпадающие линии — одной линией.
  const handleRemoveOverlaps = useCallback(() => {
    try {
      const result = removeOverlaps(drawObjects, drawSelectedIds);
      if (!result) { notify(tr("Нет объектов для обработки."), "info"); return; }
      if (!result.removed) { notify(tr("Наложенных линий не найдено."), "info"); return; }
      setDrawObjects(result.objects);
      setDrawSelectedIds(result.created);
      setDrawSelectedVertex(null);
      notify(tr("Убрано наложений: {0}. Объектов было {1}, стало {2}.", result.removed, result.before, result.created.length), "success");
    } catch (e) {
      notify(tr("Не удалось убрать наложения") + ": " + (e.message || e), "error");
    }
  }, [drawObjects, drawSelectedIds]);

  // «Замкнуть и сгладить»: выделенные объекты (без выделения — все незамкнутые).
  const handleCloseSmooth = useCallback(({ tol = 1, close = true, precision = 0.05 } = {}) => {
    const targets = drawSelectedIds.length
      ? drawObjects.filter((o) => drawSelectedIds.includes(o.id) && !o.ellipse)
      : drawObjects.filter((o) => !o.closed && !o.ellipse);
    if (!targets.length) {
      notify(tr("Нет незамкнутых объектов. Выделите объекты, которые нужно сгладить."), "info");
      return;
    }
    try {
      const result = closeAndSmoothPaths(targets.map((o) => ({ points: o.points, closed: o.closed })), { tol, close, precision });
      const color = targets.find((o) => o.color)?.color || null;
      const created = result.map((r) => makeDrawObject(r.points, { closed: r.closed, color }));
      const ids = new Set(targets.map((o) => o.id));
      const first = drawObjects.findIndex((o) => ids.has(o.id));
      const rest = drawObjects.filter((o) => !ids.has(o.id));
      setDrawObjects([...rest.slice(0, first), ...created, ...rest.slice(first)]);
      setDrawSelectedIds(created.map((o) => o.id));
      setDrawSelectedVertex(null);
      const stillOpen = created.filter((o) => !o.closed).length;
      notify(stillOpen
        ? tr("Готово: контуров {0}, незамкнутых осталось {1}. Увеличьте допуск или включите замыкание.", created.length, stillOpen)
        : tr("Готово: замкнутых контуров {0}, узлов {1} (было {2}). Линии сплошные.", created.length, created.reduce((n, o) => n + o.points.length, 0), targets.reduce((n, o) => n + o.points.length, 0)), stillOpen ? "info" : "success");
    } catch (e) {
      notify(tr("Не удалось замкнуть контуры") + ": " + (e.message || e), "error");
    }
  }, [drawObjects, drawSelectedIds]);

  // «Убрать лишние узлы»: выделенные объекты (без выделения — все), форма та же.
  // Объекты для «Лишних узлов»: выделенные контуры, в «2D модель» — контуры
  // выделенных фигур.
  const simplifyTargets = useCallback(() => {
    if (drawSelectedIds.length) return drawSelectedIds;
    if (linked && selectedFigureIdList.length) {
      const set = new Set(selectedFigureIdList);
      return drawObjects.filter((o) => set.has(o.figId)).map((o) => o.id);
    }
    return [];
  }, [drawSelectedIds, linked, selectedFigureIdList, drawObjects]);
  // «По клику»: только выделенные контуры. Активная фигура в 2D выделена всегда,
  // поэтому берём выделение контуров (оранжевое) или несколько выделенных фигур.
  const dimOnlyIds = showDims && dimsMode === "click"
    ? (drawSelectedIds.length ? drawSelectedIds
      : linked && figSelIds.length > 1 ? drawObjects.filter((o) => figSelIds.includes(o.figId)).map((o) => o.id) : [])
    : null;
  dimIdsRef.current = dimOnlyIds;

  const handleSimplify = useCallback((targetIds) => {
    const ids = new Set(targetIds || []);
    if (!ids.size) { notify(tr("Сначала выберите объект."), "info"); return; }
    // Узлы для счёта: у цельной окружности их нет.
    const nodes = (pts) => (getFullCircle(pts) ? 0 : pts.length);
    let before = 0, after = 0;
    const next = drawObjects.map((o) => {
      if (!ids.has(o.id) || o.ellipse || o.hidden || (o.points || []).length < 2) return o;
      if (getFullCircle(o.points)) return o;
      let src = o.points, closed = !!o.closed;
      // Незамкнутый контур, концы которого совпадают, — на деле замкнутый.
      if (!closed && src.length > 2) {
        const f = src[0], l = src[src.length - 1];
        if (Math.hypot(f.x - l.x, f.y - l.y) < 0.05) { src = src.slice(0, -1); closed = true; }
      }
      const pts = simplifyPoints(src, closed);
      if (!pts || nodes(pts) >= nodes(o.points)) return o;
      before += nodes(o.points); after += nodes(pts);
      return { ...o, points: pts, closed };
    });
    if (!before) { notify(tr("Лишних узлов нет."), "info"); return; }
    setDrawObjects(next);
    setDrawSelectedVertex(null);
    notify(tr("Убрано узлов: {0} (было {1}, стало {2}).", before - after, before, after), "success");
  }, [drawObjects]);

  // «Лишние узлы» — как команда CAD: кнопка включает команду, объекты
  // выбираются (или уже выбраны), Enter — выполнить, Esc — отмена.
  const [simplifyArmed, setSimplifyArmed] = useState(false);
  const simplifyCount = simplifyArmed ? simplifyTargets().length : 0;
  const armSimplify = useCallback(() => {
    // Фокус с кнопки снимаем — иначе Enter снова нажал бы её.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    setSimplifyArmed((v) => !v);
    if (drawMode || linked) { setDrawTool("select"); setDrawSelectedVertex(null); }
  }, [drawMode, linked]);
  const runSimplify = useCallback(() => {
    const ids = simplifyTargets();
    if (!ids.length) { notify(tr("Сначала выберите объект."), "info"); return; }
    handleSimplify(ids);
    setSimplifyArmed(false);
  }, [simplifyTargets, handleSimplify]);
  useEffect(() => { if (!drawMode && !linked) setSimplifyArmed(false); }, [drawMode, linked]);
  useEffect(() => {
    if (!simplifyArmed) return undefined;
    const onKey = (e) => {
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); runSimplify(); }
      else if (e.key === "Escape") setSimplifyArmed(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [simplifyArmed, runSimplify]);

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

  // Масштаб: выделенные объекты (контуры). В «Рисовании» без выделения — весь
  // видимый рисунок; в «2D модель» — только контуры выделенных фигур (другие
  // фигуры листа не трогаются), ничего не выделено — масштабировать нечего.
  const scaleIds = useMemo(() => {
    if (drawSelectedIds.length) return drawSelectedIds;
    if (drawMode) return drawObjects.filter((o) => !o.hidden).map((o) => o.id);
    const figIds = new Set(selectedFigureIdList);
    return drawObjects.filter((o) => !o.hidden && o.figId && figIds.has(o.figId)).map((o) => o.id);
  }, [drawSelectedIds, drawObjects, drawMode, selectedFigureIdList.join("|")]);
  const scaleBox = useMemo(() => {
    const b = groupBox(drawObjects, scaleIds);
    return b ? { w: b.maxX - b.minX, h: b.maxY - b.minY } : null;
  }, [drawObjects, scaleIds]);
  const handleScale = useCallback((k, base, ky = k) => {
    if (!scaleIds.length) {
      notify(drawMode ? tr("В рисунке нет объектов.") : tr("Выделите фигуру или контур."), "error");
      return;
    }
    setDrawObjects((prev) => (k === ky ? scaleObjects(prev, scaleIds, k, base) : resizeObjects(prev, scaleIds, k, ky, base)));
    setDrawSelectedVertex(null);
    const r4 = (v) => Math.round(v * 10000) / 10000;
    notify(tr("Масштаб ×{0}: объектов {1}", k === ky ? r4(k) : `${r4(k)} × ${r4(ky)}`, scaleIds.length), "success");
  }, [scaleIds]);

  // Поворот выделенных объектов на угол (против часовой) вокруг общего центра.
  const rotateSelectedObjects = useCallback((deg) => {
    if (!deg || !drawSelectedIds.length) return;
    const selected = drawObjects.filter((o) => drawSelectedIds.includes(o.id));
    const c = pointsCenter(selected.flatMap((o) => objectPolyline(o)));
    setDrawObjects((prev) => prev.map((o) => (drawSelectedIds.includes(o.id) ? { ...o, points: rotatePoints(o.points, c, deg) } : o)));
    setDrawSelectedVertex(null);
  }, [drawObjects, drawSelectedIds]);

  useEffect(() => {
    if (!drawMode && !linked) return;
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
  }, [drawMode, linked, drawSelectedVertex, handleDeleteVertex, drawSelectedIds, deleteSelectedObjects]);

  // «Свойства»: сведения о выделенном и правка (фигуры — в модели и «2D модель»,
  // объекты — в рисунке и при правке контуров в «2D модель»).
  const propsPanel = (() => {
    if (!propsOpen) return null;
    const close = () => { setPropsOpen(false); if (isMobile) setMPanel(null); };
    // Координаты — от центра листа (пересечение центральных осей): X вправо, Y вверх, как в DXF.
    const onSheet = (inf) => (inf ? { ...inf, cx: Math.round(inf.cx * 100) / 100, cy: Math.round(inf.cy * 100) / 100 } : inf);
    // Несколько выделенных: количество и типы (по названию, одинаковые — вместе).
    const groupOf = (names) => {
      if (names.length < 2) return null;
      const m = new Map();
      for (const n of names) m.set(n, (m.get(n) || 0) + 1);
      return { count: names.length, types: [...m].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)) };
    };
    const figName = (f) => f.data?.model || f.data?.name || tr("Фигура");
    if (drawMode || linked) {
      const ids = drawSelectedIds;
      const sel = drawObjects.filter((o) => ids.includes(o.id));
      const figIds = [...new Set(sel.map((o) => o.figId).filter((x) => x != null))];
      const fi = linked && figIds.length === 1 ? figures.findIndex((f) => f.id === figIds[0]) : -1;
      const fig = fi >= 0 ? figures[fi] : null;
      const es = fig ? { ...DEFAULT_EXPORT_STATE, ...(fig.exportState || {}) } : null;
      return (
        <PropertiesPanel
          compact={isMobile}
          title={sel.length > 1 ? tr("Объектов: {0}", sel.length) : fig ? (fig.data?.model || fig.data?.name || tr("Фигура")) : tr("Объект")}
          info={sel.length ? onSheet(objectsInfo(sel)) : null}
          rotation={null}
          onRotate={(deg) => rotateSelectedObjects(deg)}
          onMove={(dx, dy) => moveDrawObjects(ids, dx, dy)}
          onScale={(k, ky = k) => setDrawObjects((prev) => (k === ky ? scaleDrawObjects(prev, ids, k, "center") : resizeObjects(prev, ids, k, ky, "center")))}
          onFillet={(r) => setDrawObjects((prev) => prev.map((o) => (ids.includes(o.id) && o.closed && !o.ellipse
            ? { ...o, points: r > 0 ? filletAll(o.points, true, r) : unfilletAll(o.points, true) }
            : o)))}
          group={figIds.length > 1
            ? groupOf(figIds.map((id) => figures.find((f) => f.id === id)).filter(Boolean).map(figName))
            : !linked ? groupOf(sel.map((o) => (isCircleObject(o) ? tr("Окружность") : o.ellipse ? tr("Эллипс") : o.closed ? tr("Замкнутый контур") : tr("Линия")))) : null}
          holes={fig ? { es, data: fig.data, enabled: !!es.addHoles, edgeOffset: es.edgeOffset, step: es.step, diameter: es.diameter, mode: es.holeMode || "step", holeCount: es.holeCount ?? 8, side: es.holeSide || "both", corners: !!es.holeCorners, from: es.holeFrom === "center" ? "center" : "edge", rows: (es.holeRows || []).length, count: es.addHoles ? (computeFigureExport(fig.data, es).holes || []).length : 0 } : null}
          onHoles={(patch) => fi >= 0 && updateFigureExportState(fi, patch)}
          onClose={close}
        />
      );
    }
    const idxs = isEmptyProject ? [] : selectedFigureIndices;
    const figs = idxs.map((i) => figures[i]).filter(Boolean);
    const one = figs.length === 1 ? figs[0] : null;
    const oneIdx = one ? idxs[0] : -1;
    const info = figs.length ? objectsInfo(figureLinkObjects(figs)) : null;
    const es = one ? { ...DEFAULT_EXPORT_STATE, ...(one.exportState || {}) } : null;
    // Фигура из меню фигур: её параметры (скос, внутренний скос, вырезы, зубья…).
    const oneShape = one ? shapeEditFields(one.data) : null;
    const ringFill = one ? ringFillInfo(one.data) : null;
    // Кольцо: W меньше радиуса, иначе внутреннего диаметра не остаётся.
    const ringFits = (d, w) => {
      if (w < d / 2) return true;
      notify(tr("Ширина кольца W должна быть меньше радиуса: не более {0} мм.", Math.round((d / 2 - 0.01) * 100) / 100), "error");
      return false;
    };
    const applyShapePatch = (patch) => {
      const res = rebuildShape(one.data, patch);
      if (!res || !res.data) return false;
      // Название — новое, если его не меняли вручную.
      const cur = one.data.model || one.data.name;
      const nm = !cur || cur === one.data.shape_src?.name ? res.name : cur;
      setFigures((prev) => prev.map((f) => {
        if (f.id !== one.id) return f;
        const base = { ...f.data };
        for (const k of one.data.shape_src?.keys || []) delete base[k];
        return { ...f, data: { ...base, ...res.data, model: nm, name: nm } };
      }));
      return true;
    };
    // Масштаб фигур вокруг общего центра: контур — точками (дуги остаются дугами).
    // Без пропорций (k ≠ ky): фигура из меню с длиной/высотой — новые размеры
    // (скругления, рамка, отверстия считаются заново), иначе контур растягивается
    // (resizeObjects: прямые удлиняются, радиусы дуг сохраняются).
    const scaleFigures = (k, ky = k) => {
      if (!info || !(k > 0) || !(ky > 0)) return;
      const c = { x: info.cx, y: info.cy };
      const ids = new Set(figs.map((f) => f.id));
      if (k === ky) {
        setFigures((prev) => prev.map((f) => (ids.has(f.id) ? figureAsCustom(f, (p) => ({ x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k })) || f : f)));
        return;
      }
      const src = one ? shapeSource(one.data) : null;
      const ang = one ? (((Math.round(Number(one.transform?.angle) || 0) % 180) + 180) % 180) : -1;
      const pair = src && (ang === 0 || ang === 90) ? [["length", "height"], ["width", "height"]].find(([a, b]) => src.values[a] > 0 && src.values[b] > 0) : null;
      if (pair) {
        const [ax, ay] = ang === 90 ? [ky, k] : [k, ky];
        const r2 = (v) => Math.round(v * 1000) / 1000;
        if (applyShapePatch({ [pair[0]]: r2(src.values[pair[0]] * ax), [pair[1]]: r2(src.values[pair[1]] * ay) })) return;
      }
      const all = figs.flatMap((f) => figureLinkObjects([f]).map((o, i) => ({ ...o, id: `${f.id}::${i}`, _fid: f.id })));
      const res = resizeObjects(all, all.map((o) => o.id), k, ky, "center");
      setFigures((prev) => prev.map((f) => (ids.has(f.id) ? figureAsCustom(f, undefined, res.filter((o) => o._fid === f.id)) || f : f)));
    };
    return (
      <PropertiesPanel
        compact={isMobile}
        title={one ? (one.data?.model || one.data?.name || tr("Фигура")) : figs.length ? tr("Фигур: {0}", figs.length) : tr("Свойства")}
        info={onSheet(info)}
        group={groupOf(figs.map(figName))}
        name={one ? (one.data?.model || one.data?.name || "") : null}
        figNo={one && !one.nestFrame ? (one.figNo > 0 ? one.figNo : 0) : null}
        pieceLabel={one && one.label ? labelText({ fig: one.figNo, serial: one.label.serial, group: one.label.group }, labelFlagsOf(one)) : ""}
        onName={one ? (v) => setFigures((prev) => prev.map((f) => (f.id === one.id ? { ...f, data: { ...f.data, model: v, name: v } } : f))) : null}
        rotation={one ? Number(one.transform?.angle) || 0 : null}
        onRotate={one ? (deg) => updateTransform(oneIdx, { angle: deg }) : null}
        onMove={(dx, dy) => { const ids = new Set(figs.map((f) => f.id)); setFigures((prev) => prev.map((f) => (ids.has(f.id) ? { ...f, transform: { ...f.transform, offsetX: (Number(f.transform?.offsetX) || 0) + dx, offsetY: (Number(f.transform?.offsetY) || 0) + dy } } : f))); }}
        onScale={scaleFigures}
        round={one && one.data?.construction_type === "circle" ? (() => {
          const R = Number(one.data.ring_radius_mm) || 0, W = Number(one.data.width_mm) || 0;
          return { R, r: W > 0 && W < R ? R - W : 0 };
        })() : null}
        arc={one ? truncArcInfo(one.data) : null}
        onRound={(R, r) => {
          // Круг / кольцо: внешний и внутренний радиус (0 — сплошной круг).
          if (!(R > 0)) return false;
          if (r >= R) { notify(tr("Внутренний радиус должен быть меньше внешнего."), "error"); return false; }
          const W = r > 0 ? R - r : 0;
          if (oneShape && applyShapePatch({ d: 2 * R, fill: !(W > 0), w: W })) return;
          setFigures((prev) => prev.map((f) => (f.id === one.id ? { ...f, data: { ...f.data, ring_radius_mm: R, width_mm: W, filled: !(W > 0) } } : f)));
        }}
        thickness={figs.length ? figureThickness(figs[0].data) : 0}
        onThickness={figs.length ? (v) => { rememberThickness(v); const ids = new Set(figs.map((f) => f.id)); setFigures((prev) => prev.map((f) => (ids.has(f.id) ? { ...f, data: { ...f.data, thickness_mm: v } } : f))); } : null}
        shape={oneShape}
        onShape={oneShape ? (patch) => {
          if (ringFill && !ringFill.filled && patch.d > 0 && !ringFits(patch.d, ringFill.w)) return false;
          return applyShapePatch(patch);
        } : null}
        fill={ringFill || (one && figureFillState(one.data).supported ? figureFillState(one.data) : null)}
        onFill={(filled, w) => {
          if (ringFill && !filled && !ringFits(ringFill.d, w)) return false;
          if (oneShape && applyShapePatch({ fill: filled, w })) return;
          const res = setFigureFill(one.data, filled, w);
          if (res.error) { notify(res.error === "too_wide" ? tr("Рамка шире фигуры — уменьшите W.") : tr("Для этой фигуры заливка не меняется."), "error"); return; }
          setFigures((prev) => prev.map((f) => (f.id === one.id ? { ...f, data: res.data } : f)));
        }}
        onFillet={(r) => {
          // Фигура из меню — перестраивается со своим радиусом (минус — внутрь).
          if (oneShape && oneShape.roundMax != null && r > oneShape.roundMax) {
            notify(tr("Скругление не больше {0} мм: дальше концы уже полностью круглые или не помещается.", oneShape.roundMax), "error");
            return false;
          }
          if (oneShape && oneShape.round != null && applyShapePatch({ radius: r })) return;
          // Параметрическая фигура — её «Скругление углов»; произвольный контур — дугами в углах.
          const ids = new Set(figs.map((f) => f.id));
          const ring = (pts) => (r > 0 ? filletAll(pts, true, r) : unfilletAll(pts, true));
          setFigures((prev) => prev.map((f) => {
            if (!ids.has(f.id)) return f;
            if (PARAM_ROUNDING(f.data)) return { ...f, data: { ...f.data, rounded_corners: r > 0, corner_radius_mm: r > 0 ? r : f.data.corner_radius_mm } };
            // Зигзаг, змейка и т.п. — сначала в контур, потом дуги в углах.
            const g = f.data?.construction_type === "custom" ? f : figureAsCustom(f);
            if (!g) return f;
            const polys = (g.data.custom_contour?.polygons || []).map((pg) => ({ outer: ring(pg.outer || []), holes: (pg.holes || []).map(ring) }));
            return { ...g, data: { ...g.data, custom_contour: { ...g.data.custom_contour, polygons: polys } } };
          }));
        }}
        holes={one ? { es, data: one.data, enabled: !!es.addHoles, edgeOffset: es.edgeOffset, step: es.step, diameter: es.diameter, mode: es.holeMode || "step", holeCount: es.holeCount ?? 8, side: es.holeSide || "both", corners: !!es.holeCorners, from: es.holeFrom === "center" ? "center" : "edge", rows: (es.holeRows || []).length, count: es.addHoles ? (computeFigureExport(one.data, es).holes || []).length : 0 } : null}
        onHoles={(patch) => oneIdx >= 0 && updateFigureExportState(oneIdx, patch)}
        splits={one && es.split ? { lines: es.cutLines || [], show: es.showCuts !== false } : null}
        onSplits={(patch) => {
          if (oneIdx < 0) return;
          const cur = es.cutLines || [];
          updateFigureExportState(oneIdx, patch.cutLines ? { ...patch, cutLinesPast: [...(es.cutLinesPast || []), cur], cutLinesFuture: [] } : patch);
        }}
        onClose={close}
      />
    );
  })();

  // Панель рисования (рисунок и «2D модель») — общая для компьютера и телефона;
  // на телефоне компактная: одни значки, своя позиция, без видео-подсказки.
  const drawToolsBlock = (mobile) => (
            <>
              {!mobile && (drawMode || linked) && <ToolHint tool={drawTool} />}
              {simplifyArmed && (drawMode || linked) && (
                <div className="fixed left-1/2 top-24 z-40 -translate-x-1/2 flex items-center gap-2 rounded-lg border border-orange-300 bg-white/95 px-3 py-2 text-sm shadow-lg" data-simplify-bar>
                  <span>
                    <b>{tr("Лишние узлы")}:</b>{" "}
                    {simplifyCount
                      ? tr("выбрано объектов: {0} — нажмите Enter", simplifyCount)
                      : tr("выберите объекты и нажмите Enter")}
                  </span>
                  <Button size="sm" className="h-7" disabled={!simplifyCount} onClick={runSimplify}>{tr("Применить (Enter)")}</Button>
                  <Button size="sm" variant="ghost" className="h-7" onClick={() => setSimplifyArmed(false)}>{tr("Отмена (Esc)")}</Button>
                </div>
              )}
              {showDims && (drawMode || linked) && !simplifyArmed && (
                <div className="fixed left-1/2 top-24 z-40 -translate-x-1/2 flex items-center gap-2 rounded-lg border border-zinc-300 bg-white/95 px-3 py-1.5 text-sm shadow-lg" data-dims-bar>
                  <b>{tr("Размеры")}:</b>
                  <div className="flex overflow-hidden rounded-md border border-zinc-300">
                    {[["all", tr("Все")], ["click", tr("По клику")]].map(([k, l]) => (
                      <button key={k} type="button" onClick={() => setDimsMode(k)} className={`px-2.5 py-1 text-xs ${dimsMode === k ? "bg-zinc-900 text-white" : "bg-white text-zinc-700 hover:bg-zinc-50"}`}>{l}</button>
                    ))}
                  </div>
                  {dimsMode === "click" && <span className="text-xs text-zinc-500">{dimOnlyIds && dimOnlyIds.length ? tr("размеры выделенного контура") : tr("щёлкните по контуру — появятся его размеры")}</span>}
                  <Button size="sm" variant="ghost" className="h-7" onClick={() => setShowDims(false)}>{tr("Скрыть")}</Button>
                </div>
              )}
              <ContourDrawToolbar
                drawTool={drawMode ? drawTool : linked ? (drawTool || "select") : (dxfDrawTool || "select")}
                onToolChange={drawMode ? handleSelectTool : dxfToolChange}
                onPanel={drawMode ? undefined : enterLink}
                propsOpen={propsOpen}
                onProps={() => { setNestOpen(false); setCutPanelOpen(false); setFigPanel(null); setPropsOpen((v) => !v); }}
                onAddShape={drawMode ? addShapeDraw : addShapeFigure}
                figurePanel={drawMode ? null : figPanel}
                copyActive={figPanel === "copy"}
                groupState={canGroupAny ? "group" : canUngroup ? "ungroup" : null}
                onReverse={drawMode ? undefined : handleReverseAction}
                onMirror={mirrorSelected}
                nestActive={nestOpen}
                onNest={drawMode || isMobile ? undefined : () => { if (nestButtonDisabled && !nestOpen) return; setCutPanelOpen(false); setFigPanel(null); setPropsOpen(false); if (nestOpen) setNestOpen(false); else openNest(); }}
                figColor={activeFigure?.color ?? null}
                onFigColor={drawMode ? undefined : colorSelectedFigures}
                onGroupToggle={() => (canGroupAny ? groupSelected() : canUngroup ? ungroupSelected() : null)}
                onCopyPanel={isMobile ? undefined : () => toggleFigPanel("copy")}
                onFigurePanel={drawMode ? undefined : (k) => (isMobile ? (setNestOpen(false), setPropsOpen(false), setCutPanelOpen(true)) : toggleFigPanel(k))}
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
                onScale={handleScale}
                scaleBox={scaleBox}
                scaleCount={scaleIds.length}
                drawOffsetScope={drawOffsetScope}
                onOffsetScopeChange={changeOffsetScope}
                onOffsetFigure={offsetAsFigure}
                onUnion={handleUnionObjects}
                onRemoveOverlaps={handleRemoveOverlaps}
                paintTool={paintTool}
                onPaintTool={drawMode ? setPaintTool : undefined}
                toolLayers={toolLayers}
                onToolLayers={setToolLayers}
                onPaintSelected={handlePaintSelected}
                onCloseSmooth={handleCloseSmooth}
                onSimplify={armSimplify}
                simplifyActive={simplifyArmed}
                closeCount={drawSelectedIds.length}
                openCount={drawObjects.filter((o) => !o.closed).length}
                onUndo={undoDraw}
                onRedo={redoDraw}
                canUndo={canUndoDraw}
                canRedo={canRedoDraw}
                position={mobile ? mobileToolbarPos : toolbarPos}
                onMove={mobile ? setMobileToolbarPos : setToolbarPos}
                compact={mobile}
                showDims={showDims}
                onToggleDims={() => { if (!showDims) setHiddenDims([]); setShowDims((v) => !v); }}
                textActive={textTool}
                onTextTool={() => setTextTool((v) => !v)}
                penActive={penOpen}
                onPenTool={() => setPenOpen((v) => !v)}
              />
              {splitPanelOpen && (
                <DrawSplitPanel
                  anchor={mobile ? mobileToolbarPos : toolbarPos}
                  onClose={() => handleSelectTool("split")}
                  vertexCount={splitVertexCount}
                  onAddLine={handleSplitAddLine}
                  onApplySymmetric={handleSplitSymmetric}
                />
              )}
              {(drawTool === "measure" || measurements.length > 0) && (
                <MeasurePanel
                  measurements={measurements}
                  selectedId={selMeasureId}
                  onSelect={setSelMeasureId}
                  onDelete={deleteMeasurement}
                  onClear={clearMeasurements}
                />
              )}
            </>);
  // «С чего начать» на пустом листе.
  const hideStart = () => setStartHidden((m) => ({ ...m, [currentSheetId]: true }));
  // Щелчок или колесо мимо меню — меню закрывается, а сам щелчок проходит дальше
  // (например, открывает соседний макет).
  const startShown = !drawMode && !dxfDrawTool && isEmptyProject && !bgImages.length && !startHidden[currentSheetId];
  const hideStartRef = useRef(hideStart);
  hideStartRef.current = hideStart;
  useEffect(() => {
    if (!startShown) return undefined;
    const off = (e) => {
      if (e.target?.tagName !== "CANVAS") return;
      hideStartRef.current();
    };
    window.addEventListener("pointerdown", off, true);
    window.addEventListener("wheel", off, true);
    return () => { window.removeEventListener("pointerdown", off, true); window.removeEventListener("wheel", off, true); };
  }, [startShown]);
  const startOverlay = (
            <div className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none">
              <div data-start-card="" className="pointer-events-auto relative w-[380px] max-w-[calc(100%-32px)] rounded-xl border border-zinc-200 bg-white/95 p-5 shadow-lg backdrop-blur">
                <button type="button" onClick={hideStart} className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" title={tr("Закрыть — пустой лист")}>✕</button>
                <h2 className="text-base font-semibold text-zinc-900">{tr("С чего начать")}</h2>
                <p className="mt-1 text-xs leading-relaxed text-zinc-500">
                  {isMobile
                    ? tr("Выберите фигуру и задайте её размеры, нарисуйте контур или спросите AI (кнопка вверху). Импорт DXF/PLT — во вкладке «Работа».")
                    : tr("Выберите фигуру и задайте её размеры, нарисуйте контур или попросите AI-помощника слева. Импорт DXF/PLT — кнопка вверху.")}
                </p>
                <StartShapes onCreate={(data, name) => { nameCurrentSheet(name); handleLoadTemplate({ ...DEFAULT_DATA, ...data, name, model: name }); }} />
                <Button className="mt-2 w-full gap-1.5" size="sm" onClick={() => handleViewMode("draw")}>
                  <Pencil className="h-3.5 w-3.5" /> {tr("Нарисовать контур")}
                </Button>
                {!isMobile && (
                  <Button variant="outline" className="mt-2 w-full gap-1.5" size="sm" onClick={() => setRibDialog({ open: true, initial: null, resume: false, focusKey: null })}>
                    <Layers className="h-3.5 w-3.5" /> {tr("3D конструктор")}
                  </Button>
                )}
              </div>
            </div>
          );

  const can = { delete: true, rename: true };

  return (
    <>
      <div className={isMobile ? "h-[100dvh] w-screen flex flex-col bg-zinc-100 overflow-hidden" : "hidden"}>
        {isMobile && (
          <MobileTopBar
            sheets={sheets.filter((x) => x.bookId === currentBookId)}
            activeId={currentSheetId}
            onActivate={activateSheet}
            onAddSheet={addSheet}
            onDeleteSheet={deleteSheetMobile}
            onUndo={undoAny}
            onRedo={redoAny}
            canUndo={canUndoAny}
            canRedo={canRedoAny}
            onExport={() => setActiveTab(activeTab === 'export' ? null : 'export')}
            autoState={autoState}
            languageSwitch={languageSwitch}
            planeSize={<MobilePlaneSize plane={workPlane} auto={mAutoPlane} onAuto={setMAutoPlane} onSize={(p) => { setMAutoPlane(false); setWorkPlane(p); }} />}
          />
        )}
        <main className="flex-1 min-h-0 relative overflow-hidden bg-zinc-100">
          {reverseError && <div role="alert" className="absolute top-3 left-3 right-3 z-20 rounded-md border border-destructive bg-background p-3 text-xs text-destructive">{reverseError}</div>}
          {isMobile && activeTab ? (
            <div className="absolute left-0 right-0 top-0 z-10" style={{ bottom: '66vh' }}>
              <LayoutThumbnail figures={figures} workPlane={workPlane} activeIndex={activeIndex} />
            </div>
          ) : isMobile && (
            <ModelViewer3D
              minimal
              interactionRef={interactionRef}
              onCustomViewChange={setCustomView}
              texts={texts}
              onTextsChange={setTexts}
              textPlacing={textTool}
              onTextPlaced={() => setTextTool(false)}
              bgImages={bgImages}
              bgSelectedId={bgSelectedId}
              onBgChange={(next) => next?.id && updateBg(next.id, next)}
              onBgSelect={setBgSelectedId}
              bgCalibrating={bgCalibrating}
              onBgCalibrate={handleBgCalibrate}
              viewResetVersion={viewResetVersion}
              figures={figures}
              activeIndex={activeIndex}
              overlapInfo={overlapInfo}
              onSelectFigure={(i) => { setNoSelId(null); setActiveIndex(i); }}
              selectedFigureIds={selectedFigureIndices.length > 1 ? selectedFigureIdList : []}
              onPickFigure={pickFigure}
              onPickFigures={pickFigures}
              onUpdateTransform={updateTransform}
              onUpdateWorkPlane={updateWorkPlane}
              holes={vizData.holes}
              holeGuides={vizData.holeGuides}
              cutLines={vizData.cutLines}
              pieces={vizData.pieces || []}
              selectedPieces={vizData.selectedPieces || []}
              selectedLineIndex={vizData.selectedLineIndex}
              selectedHole={vizData.selectedHole}
              holeRowHighlight={figPanel === "holes" || figPanel === "all" || (figPanel === "split" && splitTab === "holes") ? (Number(activeFigure?.exportState?.holeTab) || 0) : null}
              cutRowHighlight={figPanel === "holes" || figPanel === "all" || (figPanel === "split" && splitTab === "holes") ? (Number(activeFigure?.exportState?.optTab) || 0) : null}
              selectedLineAngle={vizData.selectedLineAngle}
              selectedLineLength={vizData.selectedLineLength}
              selectedLinePos={vizData.selectedLinePos}
              selectedPieceIndex={vizData.selectedPieceIndex}
              selectedPieceAngle={vizData.selectedPieceAngle}
              interactionMode={vizData.interactionMode}
              pieceTransforms={vizData.pieceTransforms}
              hiddenPieces={vizData.hiddenPieces || []}
              orthoMode={vizData.orthoMode}
              workPlane={workPlane}
              hideModel={hideModel}
              sidePlanes={sidePlanes}
              planeHeads={planeHeads}
              collapsedPlanes={collapsedPlanes}
              onPlaneMinimize={minimizeWorkspace}
              onPlaneOpen={openPlane}
              onPlaneClose={closePlane}
              onPlaneRestore={restoreWorkspace}
              onReturnToModel={ribUsed || previousRibCount > 0 ? () => setRibDialog({ open: true, initial: null, resume: true, focusKey: null, direct: true }) : null}
              onSidePlaneClick={openPlane}
              onDropSheets={isMobile ? null : dropSheetsOnTable}
              workPlaneName={workspaces.find((w) => w.id === activeWsId)?.name || ""}
              dxfScope={dxfScope}
              dxfShapeTool={dxfDrawOn && !linked ? dxfDrawTool : null}
              onCreateFigureShape={createFigureShape}
              onEditFigureShape={editFigureShape}
              drawMode={drawMode || linked}
              figureHoles={linked && !drawMode}
              drawObjects={drawObjects}
              underlayObjects={underlayObjects}
              drawSelectedId={drawSelectedId}
              drawSelectedIds={drawSelectedIds}
              edgePickOnly={drawMode}
              onSelectObject={selectDrawObject}
              onEditObject={updateDrawObject}
              onMoveObjects={moveDrawObjects}
              onCopyObjects={copyDrawObjects}
              onCreateObject={addDrawObject}
              onTrimAt={handleTrimAt}
              onPaintAt={handlePaintAt}
              nestMarks={viewMarks}
              highlightFigureIds={nestOpen ? selectedFigureIdList : []}
              areaPick={nestOpen && nestAreaPick}
              nestArea={nestOpen && !Object.values(nestRoles).includes("target") ? nestArea : null}
              onAreaPicked={(pts) => {
                setNestArea(pts);
                setNestAreaPick(false);
                setNestRoles((prev) => Object.fromEntries(Object.entries(prev).filter(([, r]) => r !== "target")));
              }}
              drawSelectedVertex={drawSelectedVertex}
              onSelectVertex={setDrawSelectedVertex}
              drawTool={drawTool}
              onToolChange={handleSelectTool}
              drawOffsetScope={drawOffsetScope}
              onOffsetScopeChange={changeOffsetScope}
              onOffsetFigure={offsetAsFigure}
              measurements={measurements}
              showDims={showDims}
              onAddMeasurement={addMeasurement}
              selectedMeasureId={selMeasureId}
              onSelectMeasure={setSelMeasureId}
              onHideDim={(k) => setHiddenDims((h) => (h.includes(k) ? h : [...h, k]))}
              hiddenDims={hiddenDims}
              dimOnlyIds={dimOnlyIds}
              drawShapeOptions={drawShapeOptions}
              onFilletAt={handleFilletAt}
              onEditDimension={handleEditDimensionLabel}
            />
          )}
        </main>
        {/* Телефон: «Свойства» — тоже под листом, чтобы фигура была видна во время правки. */}
        {isMobile && !activeTab && mPanel === "props" && propsPanel}
        {/* Телефон: окно инструмента («Разделить» с вкладками «Отверстия» и «Шип/паз») — под листом,
            а не поверх: лист сжимается и фигура остаётся видна. */}
        {isMobile && !activeTab && mPanel === "split" && (
          <div className="relative z-30 flex max-h-[52dvh] shrink-0 flex-col border-t border-zinc-200 bg-white text-sm shadow-[0_-4px_12px_rgba(0,0,0,0.06)] [&_input]:text-base" onPointerDown={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 border-b border-zinc-100 px-3 py-1.5">
              <span className="flex-1 font-semibold">{tr(FIG_PANEL_TITLES[mPanel])}</span>
              <button type="button" onClick={() => setMPanel(null)} className="rounded p-1 text-zinc-400 active:bg-zinc-100" aria-label={tr("Закрыть")}><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-3 overflow-auto overscroll-contain px-3" data-mobile-tool-scroll>
              {!figures[activeIndex] || isEmptyFigures([figures[activeIndex]]) ? <p className="text-xs text-zinc-500">{tr("Выделите фигуру на листе.")}</p> : null}
              {slotDivs([mPanel])}
            </div>
          </div>
        )}
        <MobileToolBar
          panel={mPanel}
          onPanel={(k) => setMPanel((cur) => (cur === k ? null : k))}
          onAddShape={addShapeFigure}
          onClear={clearThisSheet}
        />

        {/* Экспорт на телефоне: галочки форматов (DXF, PLT, PDF…) и «Скачать». */}
        <MobileBottomSheet open={activeTab === 'export'} onClose={() => setActiveTab(null)} title={tr("Экспорт")}>
          <ExportMenu
            inline
            formats={["dxf", "plt"]}
            bookSheets={0}
            pltPens={drawMode ? undefined : activeFigure?.exportState?.pltPens}
            onPltPensChange={drawMode ? undefined : (v) => updateFigureExportState(activeIndex, { pltPens: v })}
            selection={drawMode ? drawSelection : modelSelection}
            onExport={async (req) => {
              setActiveTab(null);
              if (drawMode) await handleDrawExport(req);
              else if (req.scope === "book") await handleExportBook(req.formats);
              else await handleConfirmExport(exportReadyRef.current.holes, exportReadyRef.current.splitOpts, req.formats, req.onlySelected);
            }}
            modelName={data.model}
          />
          <p className="mt-3 text-[11px] leading-snug text-zinc-500">
            {drawMode ? tr("В файл уходят все видимые контуры и отрезки как независимые объекты.") : tr("Выгружается текущий вид листа: фигуры, отверстия и деление на части.")}
          </p>
        </MobileBottomSheet>
      </div>

      <div className={isMobile ? "hidden" : "h-screen w-screen flex flex-col bg-zinc-100 overflow-hidden"}>
      <header className="shrink-0 border-b border-zinc-200 bg-white/90 backdrop-blur px-4 py-1.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {inHub ? (
            <button type="button" onClick={openHubSwitcher} title={tr("Приложения")} aria-label={tr("Приложения")} aria-haspopup="dialog" className="-m-1 flex items-center gap-1.5 rounded-lg p-1 hover:bg-zinc-100">
              <img src={appUrl("/dxf-favicon.png?v=2")} alt="" className="h-8 w-8 flex-none" />
              <ChevronsUpDown className="h-4 w-4 text-zinc-400" />
            </button>
          ) : (
            <img src={appUrl("/ecolife-logo.png")} alt="Ecolife" className="h-8 w-auto" />
          )}
          <div className="border-l border-zinc-200 pl-3">
            <h1 className="flex items-center gap-1.5 whitespace-nowrap text-base font-semibold leading-tight text-zinc-900">
              {tr("DXF Конструктор")}
              {SITE.stage !== "live" && (
                <span
                  className="rounded px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-white"
                  style={{ background: SITE_COLOR }}
                  title={SITE.stage === "test" ? tr("Тестовый сайт{0}", SITE.branch ? ` · ${SITE.branch}` : "") : tr("Локальная версия")}
                >
                  {SITE.stage === "test" ? `${tr("Тест")} ${SITE.pr ? `#${SITE.pr}` : ""}`.trim() : "DEV"}
                </span>
              )}
            </h1>
            <p className="hidden whitespace-nowrap text-[11px] leading-tight text-zinc-500 2xl:block">{tr("Модель · механические параметры")}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center">
            <Button variant="ghost" size="icon" className="h-9 w-9" onClick={undoAny} disabled={!canUndoAny} title={tr("Отменить (Ctrl+Z)")} aria-label={tr("Отменить (Ctrl+Z)")}>
              <Undo2 className="w-4 h-4" />
            </Button>
            <Button variant="ghost" size="icon" className="h-9 w-9" onClick={redoAny} disabled={!canRedoAny} title={tr("Вернуть (Ctrl+Shift+Z)")} aria-label={tr("Вернуть (Ctrl+Shift+Z)")}>
              <Redo2 className="w-4 h-4" />
            </Button>
          </div>
          <DropdownMenu open={viewMenuOpen} onOpenChange={setViewMenuOpen}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                className="gap-1.5 border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 hover:text-blue-800"
                title={tr("Режим отображения: 3D-модель или плоское DXF-превью")}
              >
                {viewMode === "draw" ? <Pencil className="w-4 h-4" /> : viewMode === "model" ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                {viewMode === "draw" ? tr("Рисование") : viewMode === "model" ? tr("3D модель") : tr("2D модель")}
                <ChevronDown className="w-3.5 h-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => handleViewMode("model")} className="gap-2">
                <Eye className="w-4 h-4" /> {tr("3D модель")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleViewMode("all")} className="gap-2">
                <EyeOff className="w-4 h-4" /> {tr("2D модель")}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleViewMode("draw")} className="gap-2">
                <Pencil className="w-4 h-4" /> {tr("Рисование")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <WorkPlaneSize plane={workPlane} onChange={setWorkPlane} compact workspaces={{ list: wsList, onSize: setWsSize, activeId: activeWsId, onSwitch: (id) => enterWorkspace(id), onAdd: addWorkspace, onRename: renameWorkspace, onDelete: deleteWorkspace, selected: drawMode ? 0 : selectedFigureIndices.filter((i) => figures[i] && !isEmptyFigures([figures[i]])).length, onTransfer: (id) => transferFigures(id) }} />
          {viewMode === "model" && <ViewAngleSelect value={data.view_angle} customView={customView} onChange={selectViewAngle} />}

          {!drawMode && <Button variant={figPanel === "all" ? "default" : "outline"} className="gap-1.5" onClick={() => toggleFigPanel("all")} title={tr("Отверстия, деление, шип-паз, инструменты станка и порядок резки")}><Paintbrush className="w-4 h-4" />{tr("Инструменты")}</Button>}
          {!drawMode && <Button variant="outline" className="gap-1.5" disabled={!figures[activeIndex]} onClick={() => setBendOpen(true)} title={tr("Гибка (3D): линии гиба и согнутая деталь")}><FoldVertical className="w-4 h-4" />{tr("Гибка")}</Button>}
          <Button variant={penOpen ? "default" : "outline"} size="icon" onClick={() => setPenOpen((v) => !v)} title={tr("Перо: обвести место на экране для скриншота (Esc — закрыть)")}><Highlighter className="w-4 h-4" /></Button>
          <DxfImportDialog workPlane={workPlane} onImport={handleDxfImport} onImportImage={handleImportImage} onSaveTemplate={saveDxfTemplate} onImportBook={(b) => openBook({ id: null, model: b.name, book: { sheets: b.sheets } })} />
          {(ribUsed || previousRibCount > 0) && (
            <>
              <Button variant="outline" className="gap-1.5" onClick={() => setRibDialog({ open: true, initial: null, resume: true, focusKey: null })} title={tr("3D конструктор: выбор типа конструкции; последняя созданная — выделена, правки деталей на листе учитываются")}>
                <Layers className="w-4 h-4" />{tr("3D конструктор")}
              </Button>
              {ribPartKey && (
                <Button variant="default" size="icon" onClick={() => setRibDialog({ open: true, initial: null, resume: true, focusKey: ribPartKey })} title={tr("Открыть выбранную деталь в 3D конструкторе: она будет выделена в модели")}>
                  <Box className="w-4 h-4" />
                </Button>
              )}
            </>
          )}
          {!drawMode && (
            <AddFigureMenu
              onAddShape={addShapeFigure}
              onDraw={() => handleViewMode("draw")}
              onOpenRibs={() => setRibDialog({ open: true, initial: null, resume: false, focusKey: null })}
            />
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="gap-1.5" title={tr("Новый лист, новая книга или этот лист заново")}>
                <Plus className="w-4 h-4" />
                {tr("Новый")}
                <ChevronDown className="w-3.5 h-3.5 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              <DropdownMenuItem onSelect={handleNew} className="items-start gap-2.5 py-2">
                <FilePlus2 className="mt-0.5 h-5 w-5 shrink-0 text-blue-600" />
                <span className="flex flex-col">
                  <span className="font-medium">{tr("Новый лист")}</span>
                  <span className="text-[11px] text-zinc-500">{tr("Новая вкладка в этой книге — текущая остаётся")}</span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={addBook} className="items-start gap-2.5 py-2">
                <BookPlus className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                <span className="flex flex-col">
                  <span className="font-medium">{tr("Новая книга")}</span>
                  <span className="text-[11px] text-zinc-500">{tr("Пустая книга с одним листом — рядом с текущей")}</span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={clearThisSheet} className="items-start gap-2.5 py-2">
                <Eraser className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                <span className="flex flex-col">
                  <span className="font-medium">{tr("Этот лист заново")}</span>
                  <span className="text-[11px] text-zinc-500">{tr("Очистить фигуры и рисунок текущего листа")}</span>
                </span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <span
            className={`hidden min-w-[92px] items-center gap-1 text-[11px] lg:flex ${autoState.status === "error" ? "text-red-600" : "text-zinc-500"}`}
            title={autoState.status === "error" ? tr("Автосохранение не удалось: {0}. Повтор при следующем изменении.", autoState.message || "") : tr("Всё сохраняется автоматически: в браузер сразу, книга — в «Книги» через пару секунд")}
            aria-live="polite"
          >
            {autoState.status === "saving" ? <><Loader2 className="h-3 w-3 animate-spin" />{tr("Сохраняется…")}</>
              : autoState.status === "error" ? <><AlertCircle className="h-3 w-3" />{tr("Не сохранено")}</>
              : autoState.status === "saved" ? <><CheckCircle2 className="h-3 w-3 text-emerald-600" />{tr("Сохранено")}</>
              : <><CheckCircle2 className="h-3 w-3" />{tr("Автосохранение")}</>}
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button disabled={saving} className="gap-1.5" title={tr("Сохранить книгу или выделенные фигуры в шаблон")}>
                <Save className="w-4 h-4" />
                {saving ? tr("Сохранение…") : tr("Сохранить")}
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-72">
              <DropdownMenuItem onSelect={handleSave} className="flex-col items-start gap-0">
                <span className="font-medium">{tr("Книгу")}</span>
                <span className="text-[11px] text-zinc-500">{tr("Вся книга со всеми листами — в «Книги»")}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={saveSelectionTemplate} className="flex-col items-start gap-0">
                <span className="font-medium">{tr("Выделенное — в шаблон")}</span>
                <span className="text-[11px] text-zinc-500">{drawMode ? tr("Выделенные контуры рисунка (нет выделения — весь рисунок) — в «Готовые шаблоны»") : tr("Выделенные фигуры (Ctrl+клик, рамка) — в «Готовые шаблоны»")}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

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

      <div className="flex-1 flex min-h-0">
        <aside
          ref={leftPanelRef}
          style={leftWidth ? { width: leftWidth } : undefined}
          className={`ui-panel relative shrink-0 border-r border-zinc-200 bg-white flex-col min-h-0 ${leftHidden ? "hidden" : "flex"}`}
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
                {drawSelectedIds.length > 0 && (
                  <div className="mt-3 border-t border-zinc-200 pt-3">
                    <MoveCopyPanel
                      count={drawSelectedIds.length}
                      onMove={(dx, dy) => moveDrawObjects(drawSelectedIds, dx, dy)}
                      onCopy={(dx, dy, k) => copyDrawObjects(drawSelectedIds, dx, dy, k)}
                    />
                  </div>
                )}
              </div>
            </>
          ) : (
          <div className="ui-cards-scroll flex-1 min-h-0 overflow-y-auto p-3">
          {viewMode === "model" && (<>
          <div className="ui-card mb-3 pb-3 border-b border-zinc-200">
            <Button onClick={handleReverseAction} variant="outline" className="w-full gap-1.5 border-amber-300 bg-amber-50 text-amber-700 hover:bg-amber-100 hover:text-amber-800">
              <FlipHorizontal2 className="w-4 h-4" />
              {tr("Реверс (негатив)")}
            </Button>
          </div>
          <div className="ui-card mb-3 pb-3 border-b border-zinc-200">
            <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-2">{tr("Цвет фигуры")} {activeIndex + 1}</div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => colorSelectedFigures(null)}
                className={`w-6 h-6 rounded-full border-2 ${activeFigure?.color == null ? "border-zinc-900 ring-2 ring-zinc-300" : "border-zinc-200"}`}
                style={{ background: "repeating-conic-gradient(#e5e7eb 0% 25%, #ffffff 0% 50%) 50% / 8px 8px" }}
                title={tr("Авто")}
              />
              {FIGURE_PALETTE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => colorSelectedFigures(c)}
                  className={`w-6 h-6 rounded-full border-2 ${activeFigure?.color === c ? "border-zinc-900 ring-2 ring-zinc-300" : "border-white"}`}
                  style={{ background: c }}
                  title={c}
                />
              ))}
              <input
                type="color"
                value={activeFigure?.color || DEFAULT_FIGURE_COLOR}
                onChange={(e) => colorSelectedFigures(e.target.value)}
                className="w-7 h-7 rounded border border-zinc-300 cursor-pointer p-0 bg-white"
                title={tr("Свой цвет")}
              />
            </div>
          </div>
          </>)}
          <NestedFigureEditor
            figure={activeFigure}
            onUpdate={(patch) => updateTransform(activeIndex, patch)}
            onDelete={() => deleteFigure(activeIndex)}
          />
          <MechanicalParameterForm
              hideViewAngle
            data={data}
            onChange={setData}
            figures={figures}
            activeIndex={activeIndex}
            onSelectFigure={(i, e) => pickFigure(i, e && (e.ctrlKey || e.metaKey) ? "toggle" : "single")}
            selectedFigureIds={selectedFigureIndices.length > 1 ? selectedFigureIdList : []}
            onAddFigure={addFigure}
            onAddShape={addShapeFigure}
              onOpenRibs={() => setRibDialog({ open: true, initial: null, resume: false, focusKey: null })}
            onDeleteFigure={deleteFigure}
            onDuplicateFigure={duplicateFigure}
            customView={customView}
            onViewAngleChange={selectViewAngle}
          />
          </div>
          )}
          {!isMobile && <AiAssistant docked requestRef={aiRequestRef} getContext={getAiContext} onApply={applyAiActions} onUndo={undoAiActions} />}
        </aside>

        <main className="flex-1 min-w-0 relative bg-zinc-100">
          {[["left", leftHidden, setLeftHidden], ["right", rightHidden, setRightHidden]].map(([side, hid, setHid]) => {
            const Icon = (side === "left") === hid ? ChevronRight : ChevronLeft;
            return (
              <button
                key={side}
                type="button"
                onClick={() => setHid(!hid)}
                onPointerDown={(e) => e.stopPropagation()}
                title={hid ? tr("Показать панель") : tr("Скрыть панель")}
                aria-label={hid ? tr("Показать панель") : tr("Скрыть панель")}
                className={`absolute top-1/2 z-30 flex h-14 w-3 -translate-y-1/2 items-center justify-center border border-zinc-300 bg-white text-zinc-500 shadow-sm hover:bg-zinc-50 hover:text-zinc-800 ${side === "left" ? "left-0 rounded-r-md border-l-0" : "right-0 rounded-l-md border-r-0"}`}
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            );
          })}
          {reverseError && <div role="alert" className="absolute top-3 left-3 right-3 z-20 rounded-md border border-destructive bg-background p-3 text-xs text-destructive">{reverseError}</div>}
          {!isMobile && (
            <ModelViewer3D
              interactionRef={interactionRef}
              onCustomViewChange={setCustomView}
              texts={texts}
              onTextsChange={setTexts}
              textPlacing={textTool}
              onTextPlaced={() => setTextTool(false)}
              onAddNote={addNote}
              onContextMenu={handleCanvasMenu}
              bgImages={bgImages}
              bgSelectedId={bgSelectedId}
              onBgChange={(next) => next?.id && updateBg(next.id, next)}
              onBgSelect={setBgSelectedId}
              bgCalibrating={bgCalibrating}
              onBgCalibrate={handleBgCalibrate}
              viewResetVersion={viewResetVersion}
              figures={figures}
              activeIndex={activeIndex}
              overlapInfo={overlapInfo}
              onSelectFigure={(i) => { setNoSelId(null); setActiveIndex(i); }}
              selectedFigureIds={selectedFigureIndices.length > 1 ? selectedFigureIdList : []}
              onPickFigure={pickFigure}
              onPickFigures={pickFigures}
              onUpdateTransform={updateTransform}
              onUpdateWorkPlane={updateWorkPlane}
              holes={vizData.holes}
              holeGuides={vizData.holeGuides}
              cutLines={vizData.cutLines}
              pieces={vizData.pieces || []}
              selectedPieces={vizData.selectedPieces || []}
              selectedLineIndex={vizData.selectedLineIndex}
              selectedHole={vizData.selectedHole}
              holeRowHighlight={figPanel === "holes" || figPanel === "all" || (figPanel === "split" && splitTab === "holes") ? (Number(activeFigure?.exportState?.holeTab) || 0) : null}
              cutRowHighlight={figPanel === "holes" || figPanel === "all" || (figPanel === "split" && splitTab === "holes") ? (Number(activeFigure?.exportState?.optTab) || 0) : null}
              selectedLineAngle={vizData.selectedLineAngle}
              selectedLineLength={vizData.selectedLineLength}
              selectedLinePos={vizData.selectedLinePos}
              selectedPieceIndex={vizData.selectedPieceIndex}
              selectedPieceAngle={vizData.selectedPieceAngle}
              interactionMode={vizData.interactionMode}
              pieceTransforms={vizData.pieceTransforms}
              hiddenPieces={vizData.hiddenPieces || []}
              orthoMode={vizData.orthoMode}
              workPlane={workPlane}
              hideModel={hideModel}
              sidePlanes={sidePlanes}
              planeHeads={planeHeads}
              collapsedPlanes={collapsedPlanes}
              onPlaneMinimize={minimizeWorkspace}
              onPlaneOpen={openPlane}
              onPlaneClose={closePlane}
              onPlaneRestore={restoreWorkspace}
              onReturnToModel={ribUsed || previousRibCount > 0 ? () => setRibDialog({ open: true, initial: null, resume: true, focusKey: null, direct: true }) : null}
              onSidePlaneClick={openPlane}
              onDropSheets={isMobile ? null : dropSheetsOnTable}
              workPlaneName={workspaces.find((w) => w.id === activeWsId)?.name || ""}
              dxfScope={dxfScope}
              dxfShapeTool={dxfDrawOn && !linked ? dxfDrawTool : null}
              onCreateFigureShape={createFigureShape}
              onEditFigureShape={editFigureShape}
              drawMode={drawMode || linked}
              figureHoles={linked && !drawMode}
              drawObjects={drawObjects}
              underlayObjects={underlayObjects}
              drawSelectedId={drawSelectedId}
              drawSelectedIds={drawSelectedIds}
              edgePickOnly={drawMode}
              onSelectObject={selectDrawObject}
              onEditObject={updateDrawObject}
              onMoveObjects={moveDrawObjects}
              onCopyObjects={copyDrawObjects}
              onCreateObject={addDrawObject}
              onTrimAt={handleTrimAt}
              onPaintAt={handlePaintAt}
              nestMarks={viewMarks}
              highlightFigureIds={nestOpen ? selectedFigureIdList : []}
              areaPick={nestOpen && nestAreaPick}
              nestArea={nestOpen && !Object.values(nestRoles).includes("target") ? nestArea : null}
              onAreaPicked={(pts) => {
                setNestArea(pts);
                setNestAreaPick(false);
                setNestRoles((prev) => Object.fromEntries(Object.entries(prev).filter(([, r]) => r !== "target")));
              }}
              drawSelectedVertex={drawSelectedVertex}
              onSelectVertex={setDrawSelectedVertex}
              drawTool={drawTool}
              onToolChange={handleSelectTool}
              drawOffsetScope={drawOffsetScope}
              onOffsetScopeChange={changeOffsetScope}
              onOffsetFigure={offsetAsFigure}
              measurements={measurements}
              showDims={showDims}
              onAddMeasurement={addMeasurement}
              selectedMeasureId={selMeasureId}
              onSelectMeasure={setSelMeasureId}
              onHideDim={(k) => setHiddenDims((h) => (h.includes(k) ? h : [...h, k]))}
              hiddenDims={hiddenDims}
              dimOnlyIds={dimOnlyIds}
              drawShapeOptions={drawShapeOptions}
              onFilletAt={handleFilletAt}
              onEditDimension={handleEditDimensionLabel}
            />
          )}
          {!drawMode && !dxfDrawTool && isEmptyProject && !bgImages.length && !startHidden[currentSheetId] && startOverlay}
          <SheetNotes notes={notes} onChange={setNotes} />
          <CanvasContextMenu
            menu={ctxMenu}
            onClose={() => setCtxMenu(null)}
            items={ctxMenu?.hole ? [
              ...[["circle", "Круг"], ["square", "Квадрат"], ["hex", "Шестигранник"], ["rect", "Прямоугольник"], ["keyhole", "Подвес"]].map(([v, l]) => ({
                label: `${ctxMenu.hole.shape === v ? "✓ " : ""}${tr("Отверстие: {0}", tr(l))}`,
                disabled: ctxMenu.hole.shape === v,
                onClick: () => interactionRef.current?.holeEdit?.(ctxMenu.hole.index, { shape: v }),
              })),
              { label: tr("Вернуть на место"), icon: Undo2, onClick: () => interactionRef.current?.holeEdit?.(ctxMenu.hole.index, { reset: true }) },
              { label: tr("Удалить отверстие"), icon: Trash2, hint: "Delete", onClick: () => interactionRef.current?.holeEdit?.(ctxMenu.hole.index, { del: true }) },
            ] : [
              { label: tr("Копировать"), icon: Copy, hint: "Ctrl+C", disabled: !ctxMenu?.hasSel, onClick: () => copyRef.current?.(false) },
              { label: tr("Вырезать"), icon: Scissors, hint: "Ctrl+X", disabled: !ctxMenu?.hasSel, onClick: () => copyRef.current?.(true) },
              {
                label: clipInfo ? tr("Вставить ({0})", clipInfo.count) : tr("Вставить"),
                icon: ClipboardPaste, hint: "Ctrl+V", disabled: !clipInfo,
                onClick: () => pasteClipRef.current?.(ctxMenu?.mm || null),
              },
              { label: tr("На задний план"), icon: SendToBack, disabled: !ctxMenu?.hasSel, onClick: () => orderSelected(true) },
              { label: tr("На передний план"), icon: BringToFront, disabled: !ctxMenu?.hasSel, onClick: () => orderSelected(false) },
              { label: tr("Отзеркалить"), icon: FlipHorizontal, hint: tr("слева направо"), disabled: !ctxMenu?.hasSel, onClick: mirrorSelected },
              { label: tr("Группировать"), icon: Group, hint: "Ctrl+G", disabled: !canGroupAny, onClick: groupSelected },
              { label: tr("Разгруппировать"), icon: Ungroup, hint: "Ctrl+Shift+G", disabled: !canUngroup, onClick: ungroupSelected },
            ]}
          />
          <BackgroundImagePanel
            images={bgImages}
            bg={bgImage}
            calibrating={bgCalibrating}
            onChange={changeBg}
            onToggleHidden={(id) => updateBg(id, { hidden: !bgImages.find((b) => b.id === id)?.hidden })}
            onSelect={setBgSelectedId}
            onDelete={deleteBg}
            onCalibrateStart={() => setBgCalibrating(true)}
            onCalibrateCancel={() => setBgCalibrating(false)}
            onAskAi={askAiAboutBg}
          />
          {nestPanel}
          {!nestOpen && figPanelEl}
          {!nestOpen && !figPanel && propsPanel}
          {drawMode && templateEdit && templateEdit.sheetId === currentSheetId && (
            <div className="absolute left-1/2 top-2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-md border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs text-blue-900 shadow">
              <span>{tr("Редактирование шаблона «{0}»", templateEdit.name)}</span>
              <button type="button" onClick={saveTemplateEdit} className="rounded bg-blue-600 px-2 py-1 font-medium text-white hover:bg-blue-700">{tr("Сохранить шаблон")}</button>
              <button type="button" onClick={() => setTemplateEdit(null)} className="rounded px-2 py-1 hover:bg-blue-100">{tr("Отмена")}</button>
            </div>
          )}
          {(drawMode || dxfDrawOn) && drawToolsBlock(false)}
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 text-[11px] text-zinc-500 pointer-events-none">
            {drawMode
              ? tr("Вид сверху · ЛКМ — выделить или изменить · нажатое колесо — сдвиг листа")
              : hideModel ? tr("ЛКМ — перетащить фигуру · нажатое колесо — сдвиг · Ctrl или рамка — несколько фигур") : data.view_angle === "top" ? tr("ЛКМ — перетащить фигуру · линии/детали · ПКМ — вращение вида · нажатое колесо — сдвиг · Ctrl или рамка — несколько фигур") : tr("Перетащите мышью для вращения модели · нажатое колесо — сдвиг")}
          </div>
        </main>

        <div className={`relative shrink-0 ${rightHidden ? "hidden" : "flex"}`}>
        <div
          role="separator"
          aria-orientation="vertical"
          title={tr("Потяните, чтобы изменить ширину панели. Двойной клик — исходная ширина")}
          onPointerDown={(e) => startPanelResize(e, rightPanelRef.current, setRightWidth, -1)}
          onDoubleClick={() => setRightWidth(null)}
          className="absolute inset-y-0 -left-1 z-40 w-2 cursor-col-resize hover:bg-blue-400/40 active:bg-blue-500/50"
        />
        <aside
          ref={rightPanelRef}
          style={rightWidth ? { width: rightWidth } : undefined}
          className="ui-panel shrink-0 border-l border-zinc-200 bg-white overflow-y-auto"
        >
          <div className="ui-card p-3 border-b border-zinc-200">
            {drawMode ? (
              <div className="space-y-2">
                <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">{tr("Экспорт всего видимого")}</div>
                <ExportMenu formats={["dxf", "plt", "pdf", "xlsx", "book"]} bookSheets={bookSheetCount} selection={drawSelection} onExport={handleDrawExport} collect={(req) => collectFiles(() => handleDrawExport(req))} modelName={data.model} />
                <p className="text-[11px] leading-tight text-zinc-500">
                  {tr("В файл уходят все видимые контуры и отрезки как независимые объекты.")}
                </p>
              </div>
            ) : (
            <DxfExportPanel
              key={activeFigure?.id}
              holesLocked={!!activeFigure?.group || !activeFigure?.exportState?.holesFree}
              data={data}
              onExport={handleConfirmExport}
              onExportBook={handleExportBook}
              bookSheets={bookSheetCount}
              onVizChange={setVizData}
              interactionRef={interactionRef}
              state={activeFigure?.exportState || DEFAULT_EXPORT_STATE}
              onChange={updateSelectedExportState}
                multiCount={selectedFigureIndices.length > 1 ? selectedFigureIndices.length : 0}
                noTarget={nothingSelected}
                onPieceJointMode={setPieceJointMode}
                selection={modelSelection}
                onDetachPieces={detachPieces}
                detachRef={detachRef}
                onDetachAvail={setDetachAvail}
                onGroup={canGroupAny ? groupSelected : null}
                onUngroup={canUngroup ? ungroupSelected : null}
                toolsSlot={toolsSlots}
                onSplitTab={setSplitTab}
                onOpenTools={() => { if (isMobile) { setNestOpen(false); setCutPanelOpen(true); } else toggleFigPanel("all"); }}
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
              figNo={activeFigure?.figNo > 0 ? activeFigure.figNo : 0}
              workPlane={workPlane}
              figureTransform={activeFigure?.transform}
              onHistoryState={setDxfHistory}
            />
            )}
          </div>
          <LibrarySection id="builtin" className="border-t border-zinc-200" title={tr("Готовые шаблоны")} count={builtinDxfTemplates().filter((t) => !presets[t.id]?.deleted).length + dxfTemplates.length}>
            <BuiltinTemplateList {...builtinProps} onLoad={handleLoadBuiltin} />
          </LibrarySection>
          <LibrarySection id="templates" title={tr("Книги")} count={bookTemplates.length}>
            <BookTrash refreshKey={trashKey} onRestored={(item) => putTemplate(item)} />
            <TemplateList
              templates={bookTemplates}
              loading={loading}
              isAdmin={false}
              can={can}
              onLoad={handleLoadAnyTemplate}
              onDelete={handleDelete}
              onDeleteMany={handleDeleteMany}
              onDuplicate={handleDuplicate}
              onRename={handleRename}
              activeId={books.find((x) => x.id === currentBookId)?.templateId ?? null}
              openIds={books.map((x) => x.templateId).filter(Boolean)}
            />
          </LibrarySection>
          <LibrarySection id="ribmodels" title={tr("3D модели")} count={ribModels.length}>
            <RibModelsList models={ribModels} canSaveCurrent={!!lastRibMeta} onSaveCurrent={saveCurrentRibModel} onOpen={openRibModel} onRename={renameRibModel} onCopy={copyRibModel} onDelete={deleteRibModel} />
          </LibrarySection>
        </aside>
        </div>
      </div>
      <SheetTabs
        books={books}
        sheets={sheets}
        activeBookId={currentBookId}
        activeId={currentSheetId}
        selectedIds={selectedSheetIds}
        onActivate={activateSheet}
        onActivateBook={activateBook}
        onSelect={setSelectedSheetIds}
        onAdd={addSheet}
        onAddBook={addBook}
        onClose={closeSheet}
        onCloseBook={closeBook}
        onRename={renameSheet}
        onColor={colorSheets}
        onRenameBook={renameBook}
        onSaveBook={(ids) => saveSheetsToBook(currentBookId, ids)}
        onMoveSheets={moveSheetsToBook}
        onReorderSheets={reorderSheets}
        saving={saving}
      />
    </div>
    <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} onLanguageChange={changeLanguage} isAdmin={user?.role === "admin"} />
    <ScreenPen open={penOpen} onClose={() => setPenOpen(false)} />
    <BendDialog open={bendOpen && !!figures[activeIndex]} onOpenChange={setBendOpen} figure={figures[activeIndex] || null} onChange={(patch) => updateActiveData((prev) => ({ ...prev, ...patch }))} />
    <RibFormDialog workPlane={workPlane} previousCount={previousRibCount} resume={!!ribDialog.resume} focusKey={ribDialog.focusKey || null} direct={!!ribDialog.direct} lastMeta={lastRibMeta} sheetRegions={ribSheetRegions} readOnly={drawMode} drawPending={drawMode && drawChangedSinceSync()} onApplyDrawing={applyDrawingToModel} onSaveModel={saveRibModel} onPen={() => setPenOpen((v) => !v)} penActive={penOpen} open={ribDialog.open} initial={ribDialog.initial} onOpenChange={(open) => setRibDialog((d) => ({ ...d, open }))} onCreate={addRibFigures} />
    {isMobile && <AiAssistant openRef={aiOpenRef} getContext={getAiContext} onApply={applyAiActions} onUndo={undoAiActions} />}
    </>
  );
}