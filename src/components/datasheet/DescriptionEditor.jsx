import React, { useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Checkbox } from "@/components/ui/checkbox";
import { Wand2, X, ListChecks } from "lucide-react";
import { computeFlux, buildArticle } from "@/lib/luminaire";
import { computeLinearMeters } from "@/lib/construction";

const FIELD_OPTIONS = [
  { key: "model", label: "Модель", get: (d) => d.model },
  { key: "article", label: "Артикул", get: (d) => buildArticle(d) },
  { key: "manufacturer", label: "Производитель", get: (d) => d.manufacturer },
  { key: "power_w", label: "Мощность, Вт", get: (d) => d.power_w ? `${d.power_w} Вт` : null },
  { key: "flux", label: "Световой поток, лм", get: (d) => { const f = computeFlux(d); return f.total ? `${f.total} лм` : null; } },
  { key: "efficacy", label: "Световая отдача, лм/Вт", get: (d) => { const f = computeFlux(d); return f.efficacy ? `${f.efficacy} лм/Вт` : null; } },
  { key: "color_temp_k", label: "Цветовая температура, К", get: (d) => d.color_temp_k ? `${d.color_temp_k} К` : null },
  { key: "cri", label: "CRI / Ra", get: (d) => d.cri || null },
  { key: "beam_angle", label: "Угол свечения, °", get: (d) => d.beam_angle ? `${d.beam_angle}°` : null },
  { key: "ip_rating", label: "Класс защиты", get: (d) => d.ip_rating },
  { key: "voltage", label: "Напряжение", get: (d) => d.voltage },
  { key: "material", label: "Корпус", get: (d) => d.material },
  { key: "body_color", label: "Цвет корпуса", get: (d) => d.body_color },
  { key: "diffuser", label: "Рассеиватель", get: (d) => d.diffuser },
  { key: "driver", label: "Драйвер", get: (d) => [d.driver_brand, d.driver_model].filter(Boolean).join(" — ") || null },
  { key: "led", label: "Светодиод", get: (d) => [d.led_brand, d.led_model].filter(Boolean).join(" — ") || null },
  { key: "emergency", label: "Аварийный блок", get: (d) => [d.emergency_brand, d.emergency_model].filter(Boolean).join(" — ") || null },
  { key: "smart_system", label: "Смарт-система", get: (d) => (d.smart_system && d.smart_system !== "none") ? d.smart_system : null },
  { key: "warranty_years", label: "Гарантия, лет", get: (d) => d.warranty_years ? `${d.warranty_years} лет` : null },
  { key: "lifetime_h", label: "Срок службы, ч", get: (d) => d.lifetime_h ? `${d.lifetime_h} ч` : null },
  { key: "weight_kg", label: "Масса, кг/м", get: (d) => d.weight_kg ? `${d.weight_kg} кг/м` : null },
  { key: "dimensions", label: "Габариты, мм", get: (d) => `${d.width_mm}×${d.height_mm}×${d.length_mm} мм` },
  { key: "linear_meters", label: "Погонные метры", get: (d) => { const m = computeLinearMeters(d); return m ? `${m.toFixed(2)} м` : null; } },
  { key: "profile_type", label: "Тип профиля", get: (d) => d.profile_type },
  { key: "construction_type", label: "Тип конструкции", get: (d) => d.construction_type },
];

export default function DescriptionEditor({ value, data, set }) {
  const [selected, setSelected] = useState([]);
  const disabled = !!data.description_disabled;

  const toggle = (key) => {
    setSelected((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const generate = () => {
    const lines = selected
      .map((key) => {
        const opt = FIELD_OPTIONS.find((o) => o.key === key);
        if (!opt) return null;
        const val = opt.get(data);
        if (!val) return null;
        return `${opt.label}: ${val}`;
      })
      .filter(Boolean);
    set("description", lines.length ? lines.join("\n") : "");
    set("description_disabled", false);
  };

  const clear = () => {
    set("description", "");
    set("description_disabled", true);
    setSelected([]);
  };

  const enable = () => {
    set("description_disabled", false);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label className="text-xs text-muted-foreground">Описание (тех. задание)</Label>
        <div className="flex items-center gap-1.5">
          <Popover>
            <PopoverTrigger asChild>
              <Button size="sm" variant="outline" className="h-7 text-xs">
                <ListChecks className="w-3.5 h-3.5 mr-1" />
                Поля шаблона
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-72 p-0" align="end">
              <div className="p-3 max-h-72 overflow-y-auto space-y-2">
                <div className="text-xs font-medium text-muted-foreground mb-1">
                  Выберите поля для вставки
                </div>
                {FIELD_OPTIONS.map((opt) => (
                  <label key={opt.key} className="flex items-center gap-2 text-xs cursor-pointer">
                    <Checkbox
                      checked={selected.includes(opt.key)}
                      onCheckedChange={() => toggle(opt.key)}
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
              <div className="p-2 border-t border-zinc-100 flex gap-2">
                <Button size="sm" className="h-7 text-xs flex-1" onClick={generate} disabled={!selected.length}>
                  <Wand2 className="w-3.5 h-3.5 mr-1" />
                  Вставить
                </Button>
                <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setSelected([])}>
                  Сброс
                </Button>
              </div>
            </PopoverContent>
          </Popover>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs"
            onClick={clear}
            title="Очистить (отменить автогенерацию)"
          >
            <X className="w-3.5 h-3.5 mr-1" />
            Очистить
          </Button>
        </div>
      </div>
      <Textarea
        rows={4}
        value={value || ""}
        onChange={(e) => set("description", e.target.value)}
        placeholder="Выберите поля из шаблона или введите вручную…"
      />
      {disabled ? (
        <p className="text-[10px] text-amber-600">
          Автогенерация отключена. Описание не будет показано в datasheet.{" "}
          <button type="button" className="underline" onClick={enable}>
            Включить
          </button>
        </p>
      ) : (
        <p className="text-[10px] text-muted-foreground">
          Если поле пусто, в datasheet подставляется автогенерированное описание. Нажмите «Очистить», чтобы убрать его.
        </p>
      )}
    </div>
  );
}