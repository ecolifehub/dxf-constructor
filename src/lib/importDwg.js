// DWG (AutoCAD R10 … 2018 и новее) → тот же импорт, что у DXF. Файл читается в
// браузере, на сервер не отправляется. Библиотека (@node-projects/acad-ts, MIT)
// подгружается только при открытии DWG.
import { importCadDocument, importDxf } from "@/lib/importDxf";
import { tr } from "@/lib/i18n";

export const CAD_EXT = /\.(dxf|dwg)$/i;
export const DWG_EXT = /\.dwg$/i;
const DEG = 180 / Math.PI;
const FROZEN = 1;

const VERSIONS = { AC1006: "R10", AC1009: "R12", AC1012: "R13", AC1014: "R14", AC1015: "2000", AC1018: "2004", AC1021: "2007", AC1024: "2010", AC1027: "2013", AC1032: "2018" };

// Объект DWG → запись, как у прочитанного DXF: { type, values: [[код, значение]] }.
function record(e, blockName) {
  const values = [];
  const add = (code, v) => values.push([code, v]);
  const pt = (code, p) => { add(code, p.x); add(code + 10, p.y); add(code + 20, p.z || 0); };
  if (e.normal) { add(210, e.normal.x); add(220, e.normal.y); add(230, e.normal.z); }
  const done = (type, extra) => ({ type, values, ...extra });
  switch (e.objectName) {
    case "LINE": pt(10, e.startPoint); pt(11, e.endPoint); return done("LINE");
    case "ARC": pt(10, e.center); add(40, e.radius); add(50, e.startAngle * DEG); add(51, e.endAngle * DEG); return done("ARC");
    case "CIRCLE": pt(10, e.center); add(40, e.radius); return done("CIRCLE");
    case "ELLIPSE": pt(10, e.center); pt(11, e.majorAxisEndPoint); add(40, e.radiusRatio); add(41, e.startParameter); add(42, e.endParameter); return done("ELLIPSE");
    case "LWPOLYLINE":
      add(70, e.isClosed ? 1 : 0);
      for (const v of e.vertices) { add(10, v.location.x); add(20, v.location.y); if (v.bulge) add(42, v.bulge); }
      return done("LWPOLYLINE");
    case "SPLINE":
      add(70, Number(e.flags) || 0); add(71, e.degree);
      for (const k of e.knots || []) add(40, k);
      for (const w of e.weights || []) add(41, w);
      for (const p of e.controlPoints || []) { add(10, p.x); add(20, p.y); add(30, p.z || 0); }
      for (const p of e.fitPoints || []) { add(11, p.x); add(21, p.y); add(31, p.z || 0); }
      if (e.startTangent) { add(12, e.startTangent.x); add(22, e.startTangent.y); }
      if (e.endTangent) { add(13, e.endTangent.x); add(23, e.endTangent.y); }
      add("knotParam", [1, 2].includes(Number(e.knotParametrization)) ? Number(e.knotParametrization) : 0);
      return done("SPLINE");
    case "INSERT":
      if (!e.block) return done("INSERT");
      add(2, blockName(e.block)); pt(10, e.insertPoint);
      add(41, e.xScale); add(42, e.yScale); add(50, (e.rotation || 0) * DEG);
      add(70, e.columnCount || 1); add(71, e.rowCount || 1); add(44, e.columnSpacing || 0); add(45, e.rowSpacing || 0);
      return done("INSERT");
    case "POLYLINE": {
      add(70, Number(e.flags) || 0);
      const vertices = [...(e.vertices || [])].filter((v) => v.location).map((v) => ({ type: "VERTEX", values: [[10, v.location.x], [20, v.location.y], [30, v.location.z || 0], [42, v.bulge || 0], [70, Number(v.flags) || 0]] }));
      return done("POLYLINE", { vertices });
    }
    default: return done(e.objectName || e.constructor.name);
  }
}

// Документ библиотеки → { entities, blocks, units, skipped }.
export function dwgToDocument(doc) {
  const blocks = new Map(), names = new Map();
  let hidden = 0;
  const seen = (e) => {
    const off = e.isInvisible || (e.layer && (e.layer.isOn === false || (Number(e.layer.layerFlags) & FROZEN)));
    if (off) hidden++;
    return !off;
  };
  // Блок читается один раз, при первой вставке (внутри бывают вставки других блоков).
  const blockName = (block) => {
    const had = names.get(block);
    if (had) return had;
    const name = `${block.name || "BLOCK"}#${names.size}`;
    names.set(block, name);
    const base = block.blockEntity?.basePoint || { x: 0, y: 0 };
    const entry = { header: { type: "BLOCK", values: [[2, name], [10, base.x || 0], [20, base.y || 0]] }, entities: [] };
    blocks.set(name, entry);
    entry.entities = list(block.entities);
    return name;
  };
  const list = (entities) => [...(entities || [])].filter(seen).map((e) => record(e, blockName));
  let entities = list(doc.modelSpace?.entities || doc.entities);
  // Чертёж только на листе (в модели пусто) — берётся лист.
  if (!entities.length) entities = list(doc.paperSpace?.entities);
  return { entities, blocks, units: Number(doc.header?.insUnits) || 0, skipped: hidden ? new Map([[tr("Скрытые слои и объекты"), hidden]]) : new Map() };
}

export async function importDwg(buffer, units = "auto") {
  const head = new TextDecoder("latin1").decode(new Uint8Array(buffer, 0, Math.min(22, buffer.byteLength)));
  if (!/^(AC\d|AC\d\.\d|MC0)/.test(head)) {
    // DXF, переименованный в .dwg.
    const text = new TextDecoder().decode(buffer);
    if (/^\s*(0\s+SECTION|999\s)/.test(text)) return importDxf(text, units);
    throw new Error(tr("Это не файл DWG или он повреждён."));
  }
  let doc;
  const { DwgReader } = await import("@node-projects/acad-ts");
  try {
    doc = new DwgReader(buffer).read();
  } catch (e) {
    console.error("DWG:", e);
    const code = head.slice(0, 6);
    throw new Error(tr("Не удалось прочитать этот DWG (версия {0}). Сохраните чертёж в AutoCAD / nanoCAD как DXF и импортируйте DXF.", VERSIONS[code] || code));
  }
  const document = dwgToDocument(doc);
  if (!document.entities.length) throw new Error(tr("В чертеже DWG нет видимых объектов."));
  return importCadDocument(document, units, "DWG");
}

// Файл .dxf или .dwg → результат импорта.
export async function importCadFile(file, units = "auto") {
  return DWG_EXT.test(file.name || "") ? importDwg(await file.arrayBuffer(), units) : importDxf(await file.text(), units);
}
