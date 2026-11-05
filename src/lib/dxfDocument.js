import { tr } from "@/lib/i18n";
export const field = (record, code, fallback = '') => record.values.find(([c]) => c === code)?.[1] ?? fallback;
export function numberField(record, code, fallback = 0) {
  const n = Number(field(record, code, fallback));
  if (!Number.isFinite(n)) throw new Error(tr("В DXF обнаружена некорректная координата."));
  return n;
}
export function readDxfDocument(text) {
  if (text.startsWith('AutoCAD Binary DXF') || text.includes('\0')) throw new Error(tr("Бинарный DXF не поддерживается. Сохраните чертёж как ASCII DXF."));
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  while (lines.length && !lines.at(-1).trim()) lines.pop();
  if (lines.length % 2) throw new Error(tr("Неверная структура DXF: неполная пара данных."));
  const pairs = [];
  for (let i = 0; i < lines.length; i += 2) {
    const code = Number(lines[i].trim());
    if (!Number.isInteger(code)) throw new Error(tr("Файл не является текстовым DXF."));
    pairs.push([code, lines[i + 1].trim()]);
  }
  let section = '', current = null, units = 0;
  const sections = { ENTITIES: [], BLOCKS: [] };
  for (let i = 0; i < pairs.length; i++) {
    const [code, value] = pairs[i];
    if (code === 0 && value === 'SECTION') { section = pairs[++i]?.[1]; current = null; continue; }
    if (code === 0 && value === 'ENDSEC') { section = ''; current = null; continue; }
    if (section === 'HEADER' && code === 9 && value === '$INSUNITS') units = Number(pairs[i + 1]?.[1]) || 0;
    if (!sections[section]) continue;
    if (code === 0) { current = { type: value, values: [] }; sections[section].push(current); }
    else if (current) current.values.push([code, value]);
  }
  const pack = (records) => {
    const result = [];
    for (let i = 0; i < records.length; i++) {
      const record = records[i];
      if (record.type === 'POLYLINE') {
        record.vertices = [];
        while (records[i + 1]?.type === 'VERTEX') record.vertices.push(records[++i]);
        if (records[i + 1]?.type === 'SEQEND') i++;
      }
      result.push(record);
    }
    return result;
  };
  const blocks = new Map();
  let block = null;
  for (const record of pack(sections.BLOCKS)) {
    if (record.type === 'BLOCK') { block = { header: record, entities: [] }; blocks.set(field(record, 2), block); }
    else if (record.type === 'ENDBLK') block = null;
    else if (block) block.entities.push(record);
  }
  if (!sections.ENTITIES.length) throw new Error(tr("В файле нет объектов в разделе ENTITIES."));
  return { entities: pack(sections.ENTITIES), blocks, units };
}