import React from "react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Plus, Minus, RotateCcw } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import ConstructionType3D from "./ConstructionType3D";
import CollapsibleRows from "./CollapsibleRows";
import { CONSTRUCTION_CONFIG, computeLinearMeters } from "@/lib/construction";
import { tr } from "@/lib/i18n";
import { CalcInput } from "@/components/ui/calc-input";

const LIGHT_DIR_OPTIONS = [
  { value: "down", label: tr("Вниз") },
  { value: "down_up", label: tr("Вниз и вверх") },
  { value: "side_in", label: tr("Бок внутрь") },
  { value: "side_out", label: tr("Бок наружу") },
];

function LightDirectionField({ data, set }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{tr("Направление света")}</Label>
      <Select value={data.light_direction || "down"} onValueChange={(v) => set("light_direction", v)}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          {LIGHT_DIR_OPTIONS.map((o) => (
            <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

const VIEW_ANGLE_OPTIONS = [
  { value: "iso", label: tr("Изометрия") },
  { value: "iso2d", label: tr("Изометрия 2D") },
  { value: "top", label: tr("Сверху") },
  { value: "front", label: tr("Спереди") },
  { value: "side", label: tr("Сбоку") },
];

// Ракурс в шапке рядом с режимами (компьютер): без подписи, одной строкой.
export function ViewAngleSelect({ value, customView = false, onChange }) {
  return (
    <Select value={customView ? "custom" : (value || "iso")} onValueChange={onChange}>
      <SelectTrigger className="h-9 w-[150px]" title={tr("Ракурс 3D-вида и PDF")}><SelectValue /></SelectTrigger>
      <SelectContent>
        {customView && <SelectItem value="custom" disabled>{tr("Произвольный")}</SelectItem>}
        {VIEW_ANGLE_OPTIONS.map((o) => (
          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ViewAngleField({ data, set, customView, onViewAngleChange, hidden = false }) {
  if (hidden) return null;
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{tr("Ракурс для PDF")}</Label>
      <Select value={customView ? "custom" : (data.view_angle || "iso")} onValueChange={(v) => onViewAngleChange ? onViewAngleChange(v) : set("view_angle", v)}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          {customView && <SelectItem value="custom" disabled>{tr("Произвольный")}</SelectItem>}
          {VIEW_ANGLE_OPTIONS.map((o) => (
            <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export default function ConstructionShapeEditor({ data, set, customView = false, onViewAngleChange, hideViewAngle = false }) {
  const type = data.construction_type || "linear";
  const cfg = CONSTRUCTION_CONFIG[type] || CONSTRUCTION_CONFIG.linear;
  const sides = Array.isArray(data.side_lengths) ? data.side_lengths : [];
  const angles = Array.isArray(data.angles) ? data.angles : [];
  const linM = computeLinearMeters(data);
  const num = (v) => (v === "" || v === null ? "" : Number(v));
  const auto = data.equilateral !== false;

  const onSide = (i, v) => {
    if (i === 0 && auto) {
      set("side_lengths", Array(sides.length).fill(v));
      set("angles", [...cfg.defaultAngles]);
    } else {
      const next = [...sides];
      next[i] = v;
      set("side_lengths", next);
      if (auto) set("equilateral", false);
    }
  };
  const onAngle = (i, v) => {
    const next = [...angles];
    next[i] = v;
    set("angles", next);
    if (auto) set("equilateral", false);
  };
  const resetAuto = () => {
    set("equilateral", true);
    set("side_lengths", Array(sides.length).fill(sides[0] || 0));
    set("angles", [...cfg.defaultAngles]);
  };
  const addSegment = () => {
    set("side_lengths", [...sides, sides[0] || 0]);
    set("angles", [...angles, 120]);
  };
  const removeSegment = () => {
    if (sides.length <= 2) return;
    set("side_lengths", sides.slice(0, -1));
    set("angles", angles.slice(0, -1));
  };

  if (type === 'custom') return <ViewAngleField data={data} set={set} customView={customView} onViewAngleChange={onViewAngleChange} hidden={hideViewAngle} />;

  if (type === "ovoid") {
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">{tr("Общая ширина, мм")}</Label>
            <CalcInput value={data.egg_width_mm ?? ""} onChange={(e) => set("egg_width_mm", num(e.target.value))} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">{tr("Общая высота, мм")}</Label>
            <CalcInput value={data.egg_height_mm ?? ""} onChange={(e) => set("egg_height_mm", num(e.target.value))} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">{tr("Заострённость (K)")}</Label>
          <CalcInput step="0.01" min="-0.5" max="0.5" value={data.egg_sharpness_k ?? ""} onChange={(e) => set("egg_sharpness_k", num(e.target.value))} />
          <p className="text-[10px] text-muted-foreground">{tr("Искажает эллипс, делая один конец острым. K=0 — эллипс.")}</p>
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
          <Checkbox checked={!!data.filled} onCheckedChange={(v) => set("filled", !!v)} />
          {tr("Заполнение (сплошной овоид)")}
        </label>
        <div className="flex justify-between rounded-md bg-zinc-100 border border-zinc-200 px-3 py-2 text-xs">
          <span className="text-muted-foreground">{tr("Погонные метры")}</span>
          <span className="font-medium">{linM.toFixed(2)} {tr("м")}</span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <LightDirectionField data={data} set={set} />
          <ViewAngleField data={data} set={set} customView={customView} onViewAngleChange={onViewAngleChange} hidden={hideViewAngle} />
        </div>
        <ConstructionType3D type="ovoid" eggWidth={Number(data.egg_width_mm) || 0} eggHeight={Number(data.egg_height_mm) || 0} eggK={Number(data.egg_sharpness_k) || 0} profileW={Number(data.width_mm) || 0} profileH={Number(data.height_mm) || 0} lightDirection={data.light_direction || "down"} filled={!!data.filled} />
      </div>
    );
  }

  if (type === "ellipse") {
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">{tr("Радиус X, мм")}</Label>
            <CalcInput value={data.ellipse_rx_mm ?? ""} onChange={(e) => set("ellipse_rx_mm", num(e.target.value))} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">{tr("Радиус Y, мм")}</Label>
            <CalcInput value={data.ellipse_ry_mm ?? ""} onChange={(e) => set("ellipse_ry_mm", num(e.target.value))} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
          <Checkbox checked={!!data.filled} onCheckedChange={(v) => set("filled", !!v)} />
          {tr("Заполнение (сплошной эллипс)")}
        </label>
        <div className="flex justify-between rounded-md bg-zinc-100 border border-zinc-200 px-3 py-2 text-xs">
          <span className="text-muted-foreground">{tr("Погонные метры")}</span>
          <span className="font-medium">{linM.toFixed(2)} {tr("м")}</span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <LightDirectionField data={data} set={set} />
          <ViewAngleField data={data} set={set} customView={customView} onViewAngleChange={onViewAngleChange} hidden={hideViewAngle} />
        </div>
        <ConstructionType3D type="ellipse" ellipseRx={Number(data.ellipse_rx_mm) || 0} ellipseRy={Number(data.ellipse_ry_mm) || 0} profileW={Number(data.width_mm) || 0} profileH={Number(data.height_mm) || 0} lightDirection={data.light_direction || "down"} filled={!!data.filled} />
      </div>
    );
  }

  if (type === "ring") {
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">{tr("Радиус, мм")}</Label>
            <CalcInput value={data.ring_radius_mm ?? ""} onChange={(e) => set("ring_radius_mm", num(e.target.value))} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">{tr("Погонные метры")}</Label>
            <div className="h-9 flex items-center px-3 rounded-md border border-zinc-200 bg-zinc-50 text-sm font-medium">{linM.toFixed(2)} {tr("м")}</div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <LightDirectionField data={data} set={set} />
          <ViewAngleField data={data} set={set} customView={customView} onViewAngleChange={onViewAngleChange} hidden={hideViewAngle} />
        </div>
        <ConstructionType3D type="ring" radius={Number(data.ring_radius_mm) || 0} lightDirection={data.light_direction || "down"} />
      </div>
    );
  }

  if (type === "linear") {
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <LightDirectionField data={data} set={set} />
          <ViewAngleField data={data} set={set} customView={customView} onViewAngleChange={onViewAngleChange} hidden={hideViewAngle} />
        </div>
        <ConstructionType3D type="linear" length={Number(data.length_mm) || 0} lightDirection={data.light_direction || "down"} />
      </div>
    );
  }

  if (type === "circle") {
    const trunc = !!data.circle_truncated;
    const truncMode = data.truncation_mode || "angle";
    const roundTrunc = !!data.truncation_round;
    const truncField = `truncation_${truncMode}`;
    const truncLabel = truncMode === "angle" ? tr("Угол, °") : truncMode === "chord" ? tr("Хорда, мм") : tr("Длина дуги, мм");
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">{tr("Внешний радиус, мм")}</Label>
            <CalcInput value={data.ring_radius_mm ?? ""} onChange={(e) => set("ring_radius_mm", num(e.target.value))} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">{tr("Погонные метры")}</Label>
            <div className="h-9 flex items-center px-3 rounded-md border border-zinc-200 bg-zinc-50 text-sm font-medium">{linM.toFixed(2)} {tr("м")}</div>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
          <Checkbox checked={trunc} onCheckedChange={(v) => set("circle_truncated", !!v)} />
          {tr("Усечённая окружность")}
        </label>

        {trunc && (
          <div className="space-y-3 rounded-md border border-zinc-200 p-3 bg-zinc-50/50">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">{tr("Способ усечения")}</Label>
                <Select value={truncMode} onValueChange={(v) => set("truncation_mode", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="angle">{tr("Угол")}</SelectItem>
                    <SelectItem value="chord">{tr("Хорда")}</SelectItem>
                    <SelectItem value="arc">{tr("Длина дуги")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">{truncLabel} {tr("(внеш. периметр)")}</Label>
                <CalcInput
                  value={data[truncField] ?? ""}
                  onChange={(e) => set(truncField, num(e.target.value))}
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
              <Checkbox checked={roundTrunc} onCheckedChange={(v) => set("truncation_round", !!v)} />
              {tr("Закруглить углы усечения (полукруг Ø = ширина профиля)")}
            </label>
          </div>
        )}

        <div className="rounded-md bg-zinc-50 border border-zinc-200 px-3 py-2 text-[11px] text-muted-foreground">
          {tr("Ширина и высота профиля задаются в разделе «Габариты, мм».")}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <LightDirectionField data={data} set={set} />
          <ViewAngleField data={data} set={set} customView={customView} onViewAngleChange={onViewAngleChange} hidden={hideViewAngle} />
        </div>
        <ConstructionType3D
          type="circle"
          radius={Number(data.ring_radius_mm) || 0}
          profileW={Number(data.width_mm) || 0}
          profileH={Number(data.height_mm) || 0}
          lightDirection={data.light_direction || "down"}
          circleTruncated={trunc}
          truncationMode={truncMode}
          truncationAngle={Number(data.truncation_angle) || 0}
          truncationChord={Number(data.truncation_chord) || 0}
          truncationArc={Number(data.truncation_arc) || 0}
          truncationRound={roundTrunc}
          truncationRoundRadius={Number(data.truncation_round_radius) || 0}
        />
      </div>
    );
  }

  if (type === "zigzag") {
    const MAX_SEG = 10;
    const addSeg = () => {
      if (sides.length >= MAX_SEG) return;
      const lastLen = sides[sides.length - 1] || 0;
      const lastAng = angles[angles.length - 1] ?? 120;
      set("side_lengths", [...sides, lastLen]);
      set("angles", [...angles, lastAng]);
    };
    const removeSeg = () => {
      if (sides.length <= 2) return;
      set("side_lengths", sides.slice(0, -1));
      set("angles", angles.slice(0, -1));
    };
    const onSideZ = (i, v) => {
      const next = [...sides];
      next[i] = v;
      set("side_lengths", next);
    };
    const onAngleZ = (i, v) => {
      const next = [...angles];
      next[i] = v;
      set("angles", next);
    };
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-muted-foreground">{tr("Элементов:")} {sides.length} / {MAX_SEG}</span>
          <div className="flex items-center gap-1">
            <Button size="icon" variant="outline" className="h-7 w-7" onClick={removeSeg} disabled={sides.length <= 2}><Minus className="w-3.5 h-3.5" /></Button>
            <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" onClick={addSeg} disabled={sides.length >= MAX_SEG}><Plus className="w-3.5 h-3.5" /> {tr("Добавить элемент")}</Button>
          </div>
        </div>

        <div className="space-y-2">
          <Label className="text-xs text-muted-foreground">{tr("Линия 1, мм")}</Label>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-muted-foreground w-8">L1</span>
            <CalcInput value={sides[0] ?? ""} onChange={(e) => onSideZ(0, num(e.target.value))} />
          </div>
        </div>

        {sides.slice(1).map((s, idx) => (
          <React.Fragment key={idx}>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">{tr("Угол поворота")} {idx + 1}, °</Label>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-muted-foreground w-8">∠{idx + 1}</span>
                <CalcInput value={angles[idx] ?? ""} onChange={(e) => onAngleZ(idx, num(e.target.value))} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">{tr("Линия")} {idx + 2}{tr(", мм")}</Label>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-muted-foreground w-8">L{idx + 2}</span>
                <CalcInput value={s ?? ""} onChange={(e) => onSideZ(idx + 1, num(e.target.value))} />
              </div>
            </div>
          </React.Fragment>
        ))}

        <div className="flex justify-between rounded-md bg-zinc-100 border border-zinc-200 px-3 py-2 text-xs">
          <span className="text-muted-foreground">{tr("Погонные метры")}</span>
          <span className="font-medium">{linM.toFixed(2)} {tr("м")}</span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <LightDirectionField data={data} set={set} />
          <ViewAngleField data={data} set={set} customView={customView} onViewAngleChange={onViewAngleChange} hidden={hideViewAngle} />
        </div>
        <ConstructionType3D type="zigzag" sides={sides} angles={angles} lightDirection={data.light_direction || "down"} />
      </div>
    );
  }

  if (type === "snake") {
    const MAX_SEG = 10;
    const mode = data.truncation_mode || "angle";
    const modeLabel = mode === "angle" ? tr("Угол, °") : mode === "chord" ? tr("Хорда, мм") : tr("Длина дуги, мм");
    const getDisplayValue = (i) => {
      const R = Number(sides[i]) || 0;
      const ang = Number(angles[i]) || 0;
      const absAng = Math.abs(ang);
      if (mode === "angle") return ang;
      if (mode === "chord") return R > 0 ? 2 * R * Math.sin(absAng * Math.PI / 360) : 0;
      return R * absAng * Math.PI / 180;
    };
    const setDisplayValue = (i, v) => {
      const R = Number(sides[i]) || 0;
      const sign = (Number(angles[i]) || 0) >= 0 ? 1 : -1;
      let ang;
      if (mode === "angle") ang = v;
      else if (mode === "chord") ang = (R > 0 && v > 0 && v <= 2 * R) ? 2 * Math.asin(v / (2 * R)) * 180 / Math.PI : 0;
      else ang = (R > 0 && v > 0) ? v / R * 180 / Math.PI : 0;
      const next = [...angles];
      next[i] = ang * sign;
      set("angles", next);
    };
    const setRadius = (i, v) => {
      const next = [...sides];
      next[i] = v;
      set("side_lengths", next);
    };
    const toggleDir = (i) => {
      const next = [...angles];
      next[i] = -((Number(next[i]) || 0));
      set("angles", next);
    };
    const addSeg = () => {
      if (sides.length >= MAX_SEG) return;
      const lastR = sides[sides.length - 1] || 500;
      const lastAng = angles[angles.length - 1] ?? 90;
      set("side_lengths", [...sides, lastR]);
      set("angles", [...angles, lastAng]);
    };
    const removeSeg = () => {
      if (sides.length <= 1) return;
      set("side_lengths", sides.slice(0, -1));
      set("angles", angles.slice(0, -1));
    };
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] text-muted-foreground">{tr("Сегментов:")} {sides.length} / {MAX_SEG}</span>
          <div className="flex items-center gap-1">
            <Button size="icon" variant="outline" className="h-7 w-7" onClick={removeSeg} disabled={sides.length <= 1}><Minus className="w-3.5 h-3.5" /></Button>
            <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" onClick={addSeg} disabled={sides.length >= MAX_SEG}><Plus className="w-3.5 h-3.5" /> {tr("Добавить сегмент")}</Button>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">{tr("Способ задания дуги")}</Label>
          <Select value={mode} onValueChange={(v) => set("truncation_mode", v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="angle">{tr("Угол")}</SelectItem>
              <SelectItem value="chord">{tr("Хорда")}</SelectItem>
              <SelectItem value="arc">{tr("Длина дуги")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {sides.map((s, i) => {
          const isLeft = (Number(angles[i]) || 0) >= 0;
          const R = Number(s) || 0;
          const absAng = Math.abs(Number(angles[i]) || 0);
          const arcLen = R > 0 && absAng > 0 ? R * absAng * Math.PI / 180 : 0;
          const chord = R > 0 && absAng > 0 ? 2 * R * Math.sin(absAng * Math.PI / 360) : 0;
          const fmt = (v) => v > 0 ? tr("{0} мм", Math.round(v)) : "—";
          return (
            <div key={i} className="space-y-2 rounded-md border border-zinc-200 p-2.5 bg-zinc-50/50">
              <div className="text-[11px] font-medium text-muted-foreground">{tr("Сегмент")} {i + 1}</div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-[10px] text-muted-foreground">{tr("Радиус, мм")}</Label>
                  <CalcInput value={s ?? ""} onChange={(e) => setRadius(i, num(e.target.value))} />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] text-muted-foreground">{modeLabel}</Label>
                  <CalcInput value={Math.round(getDisplayValue(i) * 100) / 100} onChange={(e) => setDisplayValue(i, num(e.target.value))} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-[10px]">
                <div className="flex justify-between rounded bg-white border border-zinc-200 px-2 py-1">
                  <span className="text-muted-foreground">{tr("Длина сегмента")}</span>
                  <span className="font-medium">{fmt(arcLen)}</span>
                </div>
                <div className="flex justify-between rounded bg-white border border-zinc-200 px-2 py-1">
                  <span className="text-muted-foreground">{tr("Начало–конец")}</span>
                  <span className="font-medium">{fmt(chord)}</span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Label className="text-[10px] text-muted-foreground">{tr("Поворот:")}</Label>
                <Button size="sm" variant={isLeft ? "default" : "outline"} className="h-7 text-[11px]" onClick={() => { if (!isLeft) toggleDir(i); }}>{tr("Влево")}</Button>
                <Button size="sm" variant={!isLeft ? "default" : "outline"} className="h-7 text-[11px]" onClick={() => { if (isLeft) toggleDir(i); }}>{tr("Вправо")}</Button>
              </div>
            </div>
          );
        })}

        <div className="flex justify-between rounded-md bg-zinc-100 border border-zinc-200 px-3 py-2 text-xs">
          <span className="text-muted-foreground">{tr("Погонные метры")}</span>
          <span className="font-medium">{linM.toFixed(2)} {tr("м")}</span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <LightDirectionField data={data} set={set} />
          <ViewAngleField data={data} set={set} customView={customView} onViewAngleChange={onViewAngleChange} hidden={hideViewAngle} />
        </div>
        <ConstructionType3D type="snake" sides={sides} angles={angles} profileW={Number(data.width_mm) || 0} profileH={Number(data.height_mm) || 0} lightDirection={data.light_direction || "down"} />
      </div>
    );
  }

  if (type === "polygon") {
    // Стороны/углы/чекбоксы/погонные метры перенесены в единый блок «Габариты, мм».
    return (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <LightDirectionField data={data} set={set} />
          <ViewAngleField data={data} set={set} customView={customView} onViewAngleChange={onViewAngleChange} hidden={hideViewAngle} />
        </div>
        <ConstructionType3D type="polygon" sides={sides} angles={angles} lightDirection={data.light_direction || "down"} roundedCorners={!!data.rounded_corners} cornerRadius={Number(data.corner_radius_mm) || 0} filled={!!data.filled} profileW={Number(data.width_mm) || 0} profileH={Number(data.height_mm) || 0} />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] text-muted-foreground">
          {auto ? tr("Авто: первая сторона заполняет все") : tr("Ручной режим")}
        </span>
        <div className="flex items-center gap-1">
          {!auto && (
            <Button size="sm" variant="ghost" className="h-7 text-[11px] px-2" onClick={resetAuto} title={tr("Вернуть авто-режим")}>
              <RotateCcw className="w-3 h-3 mr-1" /> {tr("Авто")}
            </Button>
          )}
          {cfg.variable && (
            <>
              <Button size="icon" variant="outline" className="h-7 w-7" onClick={removeSegment} disabled={sides.length <= 2}><Minus className="w-3.5 h-3.5" /></Button>
              <Button size="icon" variant="outline" className="h-7 w-7" onClick={addSegment}><Plus className="w-3.5 h-3.5" /></Button>
            </>
          )}
        </div>
      </div>

      <CollapsibleRows
        label={tr("Стороны, мм")}
        items={sides}
        renderItem={(s, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="text-[11px] text-muted-foreground w-8">{tr("С")}{i + 1}</span>
            <CalcInput value={s ?? ""} onChange={(e) => onSide(i, num(e.target.value))} />
          </div>
        )}
      />

      {angles.length > 0 && (
        <CollapsibleRows
          label={tr("Углы между сторонами, °")}
          items={angles}
          renderItem={(a, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="text-[11px] text-muted-foreground w-8">∠{i + 1}</span>
              <CalcInput value={a ?? ""} onChange={(e) => onAngle(i, num(e.target.value))} />
            </div>
          )}
        />
      )}

      <div className="flex justify-between rounded-md bg-zinc-100 border border-zinc-200 px-3 py-2 text-xs">
        <span className="text-muted-foreground">{tr("Погонные метры")}</span>
        <span className="font-medium">{linM.toFixed(2)} {tr("м")}</span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <LightDirectionField data={data} set={set} />
        <ViewAngleField data={data} set={set} customView={customView} onViewAngleChange={onViewAngleChange} hidden={hideViewAngle} />
      </div>
      <ConstructionType3D type={type} sides={sides} angles={angles} lightDirection={data.light_direction || "down"} />
    </div>
  );
}