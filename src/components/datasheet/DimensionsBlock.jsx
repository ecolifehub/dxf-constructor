import React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Plus, Minus, RotateCcw } from "lucide-react";
import CollapsibleRows from "./CollapsibleRows";
import { computeLinearMeters, regularPolygon } from "@/lib/construction";
import { tr } from "@/lib/i18n";

const MIN_SIDES = 1;
const MAX_SIDES = 10;
const POLY_MIN = 3;

function Field({ label, children }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

// Единый блок сторон для «Линейный» и «Многогранник».
// 1 сторона — линейный (без углов); нажатие «+» расширяет до 3+ сторон и
// переключает тип на «Многогранник»; «−» возвращает к 1 стороне (линейный).
function UnifiedSides({ data, set }) {
  const num = (v) => (v === "" || v === null ? "" : Number(v));
  const sides = Array.isArray(data.side_lengths) ? data.side_lengths : [];
  const angles = Array.isArray(data.angles) ? data.angles : [];
  const isLinear = (data.construction_type || "linear") === "linear";
  const auto = data.equilateral !== false;
  const linM = computeLinearMeters(data);

  const switchToPolygon = (count) => {
    const base = Number(sides[0]) || Number(data.length_mm) || 400;
    const poly = regularPolygon(count, base);
    set("construction_type", "polygon");
    set("side_lengths", poly.side_lengths);
    set("angles", poly.angles);
    set("faces", count);
    set("equilateral", true);
  };
  const switchToLinear = () => {
    const s = Number(sides[0]) || 400;
    set("construction_type", "linear");
    set("side_lengths", [s]);
    set("angles", []);
    set("length_mm", s);
    set("faces", 1);
    set("equilateral", true);
  };

  const addSide = () => {
    if (sides.length >= MAX_SIDES) return;
    if (sides.length < POLY_MIN) { switchToPolygon(POLY_MIN); return; }
    if (auto) {
      const n = sides.length + 1;
      const poly = regularPolygon(n, Number(sides[0]) || 400);
      set("side_lengths", poly.side_lengths);
      set("angles", poly.angles);
      set("faces", n);
      set("equilateral", true);
    } else {
      set("side_lengths", [...sides, sides[sides.length - 1] || 0]);
      set("angles", [...angles, 120]);
    }
  };
  const removeSide = () => {
    if (sides.length <= MIN_SIDES) return;
    if (sides.length === POLY_MIN) { switchToLinear(); return; }
    if (auto) {
      const n = sides.length - 1;
      const poly = regularPolygon(n, Number(sides[0]) || 400);
      set("side_lengths", poly.side_lengths);
      set("angles", poly.angles);
      set("faces", n);
      set("equilateral", true);
    } else {
      set("side_lengths", sides.slice(0, -1));
      set("angles", angles.slice(0, -1));
    }
  };

  const onSide = (i, v) => {
    if (isLinear) {
      set("side_lengths", [v]);
      set("length_mm", v);
      return;
    }
    if (i === 0 && auto) {
      set("side_lengths", Array(sides.length).fill(v));
      set("angles", regularPolygon(sides.length, v).angles);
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
    const poly = regularPolygon(sides.length, Number(sides[0]) || 400);
    set("equilateral", true);
    set("side_lengths", poly.side_lengths);
    set("angles", poly.angles);
  };

  const statusText = isLinear
    ? tr("Линейный (1 сторона)")
    : auto
      ? tr("Авто: первая сторона заполняет все")
      : tr("Ручной режим");

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] text-muted-foreground">{statusText}</span>
        <div className="flex items-center gap-1">
          {!isLinear && !auto && (
            <Button size="sm" variant="ghost" className="h-7 text-[11px] px-2" onClick={resetAuto} title={tr("Вернуть авто-режим")}>
              <RotateCcw className="w-3 h-3 mr-1" /> {tr("Авто")}
            </Button>
          )}
          <Button size="icon" variant="outline" className="h-7 w-7" onClick={removeSide} disabled={sides.length <= MIN_SIDES}><Minus className="w-3.5 h-3.5" /></Button>
          <Button size="icon" variant="outline" className="h-7 w-7" onClick={addSide} disabled={sides.length >= MAX_SIDES}><Plus className="w-3.5 h-3.5" /></Button>
        </div>
      </div>

      {isLinear ? (
        <div className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">{tr("Сторона 1 (С1)")}</Label>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-muted-foreground w-8">{tr("С1")}</span>
            <Input type="number" value={sides[0] ?? data.length_mm ?? ""} onChange={(e) => onSide(0, num(e.target.value))} />
          </div>
        </div>
      ) : (
        <>
          <CollapsibleRows
            label={tr("Стороны, мм")}
            items={sides}
            renderItem={(s, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="text-[11px] text-muted-foreground w-8">{tr("С")}{i + 1}</span>
                <Input type="number" value={s ?? ""} onChange={(e) => onSide(i, num(e.target.value))} />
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
                  <Input type="number" value={a ?? ""} onChange={(e) => onAngle(i, num(e.target.value))} />
                </div>
              )}
            />
          )}

          <div className="grid grid-cols-2 gap-3">
            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
              <Checkbox checked={!!data.rounded_corners} onCheckedChange={(v) => set("rounded_corners", !!v)} />
              {tr("Скруглённые углы")}
            </label>
            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
              <Checkbox checked={!!data.filled} onCheckedChange={(v) => set("filled", !!v)} />
              {tr("Заполнение")}
            </label>
          </div>
          {data.rounded_corners && (
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">{tr("Радиус скругления, мм")}</Label>
              <Input type="number" min={0} value={data.corner_radius_mm ?? ""} onChange={(e) => set("corner_radius_mm", num(e.target.value))} />
            </div>
          )}
        </>
      )}

      <div className="flex justify-between rounded-md bg-zinc-100 border border-zinc-200 px-3 py-2 text-xs">
        <span className="text-muted-foreground">{tr("Погонные метры")}</span>
        <span className="font-medium">{linM.toFixed(2)} {tr("м")}</span>
      </div>
    </div>
  );
}

export default function DimensionsBlock({ data, set }) {
  const num = (v) => (v === "" || v === null ? "" : Number(v));
  const type = data.construction_type || "linear";
  const unified = type === "linear" || type === "polygon";

  if (type === "ellipse" || type === "ovoid") {
    return (
      <div>
        <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-3">{tr("Габариты, мм")}</div>
        <div className={`grid ${data.filled ? "grid-cols-1" : "grid-cols-2"} gap-3`}>
          {!data.filled && (
            <Field label={tr("Толщина стенки (W)")}>
              <Input type="number" value={data.width_mm ?? ""} onChange={(e) => set("width_mm", num(e.target.value))} />
            </Field>
          )}
          <Field label={tr("Высота (H)")}>
            <Input type="number" value={data.height_mm ?? ""} onChange={(e) => set("height_mm", num(e.target.value))} />
          </Field>
        </div>
      </div>
    );
  }

  if (!unified) {
    // Прочие типы — без изменений: W, H, L в три колонки.
    return (
      <div>
        <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-3">{tr("Габариты, мм")}</div>
        <div className="grid grid-cols-3 gap-3">
          <Field label={tr("Ширина (W)")}>
            <Input type="number" value={data.width_mm ?? ""} onChange={(e) => set("width_mm", num(e.target.value))} />
          </Field>
          <Field label={tr("Высота (H)")}>
            <Input type="number" value={data.height_mm ?? ""} onChange={(e) => set("height_mm", num(e.target.value))} />
          </Field>
          <Field label={tr("Длина (L)")}>
            <Input type="number" value={data.length_mm ?? ""} onChange={(e) => set("length_mm", num(e.target.value))} />
          </Field>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-3">{tr("Габариты, мм")}</div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={tr("Ширина (W)")}>
          <Input type="number" value={data.width_mm ?? ""} onChange={(e) => set("width_mm", num(e.target.value))} />
        </Field>
        <Field label={tr("Высота (H)")}>
          <Input type="number" value={data.height_mm ?? ""} onChange={(e) => set("height_mm", num(e.target.value))} />
        </Field>
      </div>
      <div className="mt-3">
        <UnifiedSides data={data} set={set} />
      </div>
    </div>
  );
}