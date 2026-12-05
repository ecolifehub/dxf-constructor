import React from "react";
import { Label } from "@/components/ui/label";
import ProfileTypeSelect from "./ProfileTypeSelect";
import DimensionsBlock from "./DimensionsBlock";
import ConstructionShapeEditor from "./ConstructionShapeEditor";
import NonLinearParamsForm from "./NonLinearParamsForm";
import FigureList from "./FigureList";
import CustomContourSummary from '@/components/datasheet/CustomContourSummary';
import { initConstruction } from "@/lib/construction";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { tr } from "@/lib/i18n";

const CONSTRUCTION_OPTIONS = [
  { value: "polygon", label: tr("Многогранник") },
  { value: "circle", label: tr("Окружность") },
  { value: "ellipse", label: tr("Эллипс") },
  { value: "ovoid", label: tr("Яйцо (овоид)") },
  { value: "zigzag", label: tr("Зигзаг") },
  { value: "snake", label: tr("Змейка") },
];

function Field({ label, children }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

export default function MechanicalParameterForm({ data, onChange, figures, activeIndex, onSelectFigure, selectedFigureIds = [], onAddFigure, onAddShape, onOpenRibs, onDeleteFigure, onDuplicateFigure, customView, onViewAngleChange , hideViewAngle = false}) {
  const set = (key, value) => onChange((prev) => ({ ...prev, [key]: value }));

  return (
    <div className="space-y-4">
      <div className="ui-card">
        <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-3">{tr("Конструкция")}</div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={tr("Тип профиля")}>
            <ProfileTypeSelect value={data.profile_type || ""} onChange={(v) => set("profile_type", v)} />
          </Field>
          <Field label={tr("Тип конструкции")}>
            <Select disabled={data.construction_type === 'custom' && (data.custom_contour?.polygons?.length || 0) > 0} value={data.construction_type || "polygon"} onValueChange={(v) => {
              const init = initConstruction(v, data.length_mm || 1200, data.faces || 6);
              onChange({ ...data, ...init, construction_type: v });
            }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {data.construction_type === 'custom' && <SelectItem value="custom">{tr("Произвольный контур")}</SelectItem>}
                {CONSTRUCTION_OPTIONS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
        {figures && figures.length > 0 && (
          <div className="mt-3">
            <Label className="text-[11px] text-muted-foreground mb-1.5 block">{tr("Фигуры макета")}</Label>
            <FigureList
              figures={figures}
              activeIndex={activeIndex}
              onSelect={onSelectFigure}
              selectedIds={selectedFigureIds}
              onAdd={onAddFigure}
              onAddShape={onAddShape}
              onOpenRibs={onOpenRibs}
              onDelete={onDeleteFigure}
              onDuplicate={onDuplicateFigure}
            />
          </div>
        )}
        {data.construction_type && !["circle", "ellipse", "ovoid", "polygon", "custom"].includes(data.construction_type) && (
          <div className="mt-4">
            <NonLinearParamsForm data={data} onChange={onChange} />
          </div>
        )}
      </div>

      <div className="ui-card">
        {data.construction_type === 'custom' ? <CustomContourSummary data={data} onChange={onChange} /> : <DimensionsBlock data={data} set={set} />}
      </div>

      {!(hideViewAngle && data.construction_type === "custom") && (
        <div className="ui-card">
          <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-3">{hideViewAngle ? tr("Форма") : tr("Форма и ракурс")}</div>
          <ConstructionShapeEditor data={data} set={set} customView={customView} onViewAngleChange={onViewAngleChange} hideViewAngle={hideViewAngle} />
        </div>
      )}
    </div>
  );
}