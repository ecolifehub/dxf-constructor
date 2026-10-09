import React, { useEffect } from "react";
import { computeFlux, buildArticle } from "@/lib/luminaire";
import { DRIVER_CATALOG, LED_CATALOG, EMERGENCY_CATALOG, SMART_SYSTEMS } from "@/lib/luminaireCatalog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import EditableSelect from "./EditableSelect";
import BrandModelSelect from "./BrandModelSelect";
import ManagerPhoneSelect from "./ManagerPhoneSelect";
import PowerCalculator from "./PowerCalculator";
import LedPowerSelector from "./LedPowerSelector";
import DescriptionEditor from "./DescriptionEditor";
import FieldConfigEditor from "./FieldConfigEditor";
import ImageUploadField from "./ImageUploadField";
import { getVisibleFields } from "@/lib/luminaireTypes";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

function Field({ label, children }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

// Специфичные поля для каждого типа
const TYPE_SPECIFIC_FIELDS = {
  downlight: ["diameter", "depth", "cutoutDiameter"],
  lamp: ["diameter", "depth", "baseType"],
  floodlight: ["dimensions"],
  garden: ["height"],
  tracklight: ["diameter", "depth"],
  magnetic: ["dimensions"],
  panel: ["dimensions"],
};

export default function SimpleParameterForm({ data, onChange, typeDef }) {
  const set = (key, value) => onChange((prev) => ({ ...prev, [key]: value }));
  const num = (v) => (v === "" || v === null ? "" : Number(v));
  const lang = data.language || "ru";

  useEffect(() => {
    const generated = buildArticle(data);
    if (generated !== data.article) set("article", generated);
  }, [data.width_mm, data.length_mm, data.power_w, data.color_temp_k, data.body_color, data.diameter_mm, data.depth_mm]);

  const visibleFields = getVisibleFields(data, typeDef);
  const specificKeys = TYPE_SPECIFIC_FIELDS[typeDef.value] || [];
  const isDownlight = typeDef.value === "downlight";
  const isSquare = isDownlight && (data.downlight_shape || "round") === "square";

  const updateFieldConfig = (visible) => {
    set("field_config", { ...(data.field_config || {}), visible });
  };

  return (
    <div className="space-y-6">
      {/* Основное */}
      <div>
        <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-3">Основное</div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Каталог">
            <Input value={data.name || ""} onChange={(e) => set("name", e.target.value)} placeholder="Шаблон" />
          </Field>
          <Field label="Модель">
            <EditableSelect value={data.model || ""} onChange={(v) => set("model", v)} storageKey="model" />
          </Field>
          <Field label="Артикул">
            <Input value={buildArticle(data)} readOnly className="bg-muted/40 cursor-not-allowed font-mono" />
          </Field>
          <Field label="Производитель">
            <Input value={data.manufacturer || ""} onChange={(e) => set("manufacturer", e.target.value)} />
          </Field>
        </div>
      </div>

      {/* Специфичные размеры */}
      {specificKeys.length > 0 && (
        <div>
          <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-3">Размеры</div>
          <div className="grid grid-cols-3 gap-3">
            {isDownlight && (
              <Field label="Форма">
                <Select value={data.downlight_shape || "round"} onValueChange={(v) => set("downlight_shape", v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="round">Круглый</SelectItem>
                    <SelectItem value="square">Прямоугольный</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            )}
            {specificKeys.includes("diameter") && (
              isSquare ? (
                <>
                  <Field label="Длина, мм">
                    <Input type="number" value={data.length_mm ?? ""} onChange={(e) => set("length_mm", num(e.target.value))} />
                  </Field>
                  <Field label="Ширина, мм">
                    <Input type="number" value={data.width_mm ?? ""} onChange={(e) => set("width_mm", num(e.target.value))} />
                  </Field>
                </>
              ) : (
                <Field label="Диаметр, мм">
                  <Input type="number" value={data.diameter_mm ?? ""} onChange={(e) => set("diameter_mm", num(e.target.value))} />
                </Field>
              )
            )}
            {specificKeys.includes("depth") && (
              <Field label="Глубина, мм">
                <Input type="number" value={data.depth_mm ?? ""} onChange={(e) => set("depth_mm", num(e.target.value))} />
              </Field>
            )}
            {specificKeys.includes("cutoutDiameter") && (
              <Field label="Отверстие, мм">
                <Input type="number" value={data.cutout_diameter_mm ?? ""} onChange={(e) => set("cutout_diameter_mm", num(e.target.value))} />
              </Field>
            )}
            {specificKeys.includes("baseType") && (
              <Field label="Цоколь">
                <Input value={data.base_type || ""} onChange={(e) => set("base_type", e.target.value)} placeholder="E27, GU10..." />
              </Field>
            )}
            {specificKeys.includes("height") && (
              <Field label="Высота, мм">
                <Input type="number" value={data.height_mm ?? ""} onChange={(e) => set("height_mm", num(e.target.value))} />
              </Field>
            )}
            {specificKeys.includes("dimensions") && (
              <>
                <Field label="Длина, мм">
                  <Input type="number" value={data.length_mm ?? ""} onChange={(e) => set("length_mm", num(e.target.value))} />
                </Field>
                <Field label="Ширина, мм">
                  <Input type="number" value={data.width_mm ?? ""} onChange={(e) => set("width_mm", num(e.target.value))} />
                </Field>
                <Field label="Высота, мм">
                  <Input type="number" value={data.height_mm ?? ""} onChange={(e) => set("height_mm", num(e.target.value))} />
                </Field>
              </>
            )}
          </div>
        </div>
      )}

      {/* Светотехника */}
      <div>
        <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-3">Светотехника</div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Мощность, Вт">
            <Input type="number" value={data.power_w ?? ""} onChange={(e) => set("power_w", num(e.target.value))} />
          </Field>
          <Field label="lum/W (отдача)">
            <Input type="number" value={data.efficacy_lm_w ?? ""} onChange={(e) => set("efficacy_lm_w", num(e.target.value))} />
          </Field>
          <Field label="Цв. температура, К">
            <Input type="number" value={data.color_temp_k ?? ""} onChange={(e) => set("color_temp_k", num(e.target.value))} />
          </Field>
          <Field label="CRI / Ra">
            <Input type="number" value={data.cri ?? ""} onChange={(e) => set("cri", num(e.target.value))} />
          </Field>
          <Field label="Угол, °">
            <Input type="number" value={data.beam_angle ?? ""} onChange={(e) => set("beam_angle", num(e.target.value))} />
          </Field>
          <Field label="UGR">
            <Input type="number" value={data.ugr ?? ""} onChange={(e) => set("ugr", num(e.target.value))} />
          </Field>
          <Field label="Тип чипа">
            <EditableSelect value={data.chip_type || ""} onChange={(v) => set("chip_type", v)} storageKey="chip_type" />
          </Field>
        </div>
        {(() => {
          const f = computeFlux(data);
          return (
            <div className="mt-3 rounded-md bg-zinc-100 border border-zinc-200 p-3 text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Поток на изделие</span>
                <span className="font-medium">{f.total.toLocaleString("ru-RU")} лм</span>
              </div>
            </div>
          );
        })()}
        <PowerCalculator data={data} onApply={set} />
        <LedPowerSelector data={data} onApply={set} />
      </div>

      {/* Конструкция */}
      <div>
        <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-3">Конструкция</div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Класс IP">
            <Input value={data.ip_rating || ""} onChange={(e) => set("ip_rating", e.target.value)} />
          </Field>
          <Field label="Напряжение">
            <Input value={data.voltage || ""} onChange={(e) => set("voltage", e.target.value)} />
          </Field>
          <Field label="Корпус">
            <Input value={data.material || ""} onChange={(e) => set("material", e.target.value)} />
          </Field>
          <Field label="Рассеиватель">
            <EditableSelect value={data.diffuser || ""} onChange={(v) => set("diffuser", v)} storageKey="diffuser" />
          </Field>
          <Field label="Цвет корпуса">
            <Select value={data.body_color || "__none__"} onValueChange={(v) => set("body_color", v === "__none__" ? "" : v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">Не выбирать</SelectItem>
                <SelectItem value="Black">Black</SelectItem>
                <SelectItem value="White">White</SelectItem>
                <SelectItem value="Green">Green</SelectItem>
                <SelectItem value="Others">Others</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Срок службы, ч">
            <Input type="number" value={data.lifetime_h ?? ""} onChange={(e) => set("lifetime_h", num(e.target.value))} />
          </Field>
          <Field label="Масса, кг">
            <Input type="number" step="0.1" value={data.weight_kg ?? ""} onChange={(e) => set("weight_kg", num(e.target.value))} />
          </Field>
          <Field label="Гарантия, лет">
            <Input type="number" value={data.warranty_years ?? ""} onChange={(e) => set("warranty_years", num(e.target.value))} />
          </Field>
        </div>
        <div className="mt-3 space-y-3">
          <Field label="Драйвер">
            <BrandModelSelect
              brand={data.driver_brand}
              model={data.driver_model}
              onBrandChange={(v) => set("driver_brand", v)}
              onModelChange={(v) => set("driver_model", v)}
              catalog={DRIVER_CATALOG}
            />
          </Field>
          <Field label="Светодиод">
            <BrandModelSelect
              brand={data.led_brand}
              model={data.led_model}
              onBrandChange={(v) => set("led_brand", v)}
              onModelChange={(v) => set("led_model", v)}
              catalog={LED_CATALOG}
            />
          </Field>
          <Field label="Аварийный блок">
            <BrandModelSelect
              brand={data.emergency_brand}
              model={data.emergency_model}
              onBrandChange={(v) => set("emergency_brand", v)}
              onModelChange={(v) => set("emergency_model", v)}
              catalog={EMERGENCY_CATALOG}
            />
          </Field>
          <Field label="Смарт-система">
            <Select value={data.smart_system || "none"} onValueChange={(v) => set("smart_system", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {SMART_SYSTEMS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
      </div>

      {/* Изображение */}
      <ImageUploadField value={data.custom_image_url || ""} onChange={(v) => set("custom_image_url", v)} searchQuery={`${data.model || ""} ${typeDef.label.ru} ${data.manufacturer || ""}`.trim()} />

      {/* Конфигурация полей даташита */}
      <FieldConfigEditor
        visibleFields={visibleFields}
        onChange={updateFieldConfig}
        lang={lang}
        typeDef={typeDef}
        data={data}
      />

      {/* Контакты */}
      <div>
        <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-3">Контакты</div>
        <div className="space-y-3">
          <ManagerPhoneSelect
            managerValue={data.order_manager || ""}
            phoneValue={data.contact_phone || ""}
            onManagerChange={(v) => set("order_manager", v)}
            onPhoneChange={(v) => set("contact_phone", v)}
          />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Тел компании">
              <Input value={data.company_phone || ""} onChange={(e) => set("company_phone", e.target.value)} />
            </Field>
            <Field label="Email компании">
              <Input value={data.company_email || ""} onChange={(e) => set("company_email", e.target.value)} />
            </Field>
            <Field label="№ патента">
              <Input value={data.patent_number || ""} onChange={(e) => set("patent_number", e.target.value)} />
            </Field>
            <Field label="Дата патента">
              <Input value={data.patent_date || ""} onChange={(e) => set("patent_date", e.target.value)} placeholder="напр. 15.05.2024" />
            </Field>
          </div>
        </div>
      </div>

      <DescriptionEditor
        value={data.description || ""}
        data={data}
        set={set}
      />
    </div>
  );
}