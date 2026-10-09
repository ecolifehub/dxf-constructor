import React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Slider } from "@/components/ui/slider";
import ManagerPhoneSelect from "./ManagerPhoneSelect";

export default function OrderHeaderFields({ value, onChange }) {
  const set = (key, val) => onChange({ ...value, [key]: val });

  return (
    <div className="grid grid-cols-2 gap-2">
      <div className="space-y-1">
        <Label className="text-[11px] text-muted-foreground">Название компании</Label>
        <Input
          className="h-8 text-xs"
          value={value.company_name || ""}
          onChange={(e) => set("company_name", e.target.value)}
          placeholder="GRANDTEK MMC"
        />
      </div>
      <div className="space-y-1">
        <Label className="text-[11px] text-muted-foreground">Тел. сервиса</Label>
        <Input
          className="h-8 text-xs"
          value={value.service_phone || ""}
          onChange={(e) => set("service_phone", e.target.value)}
          placeholder="+99410 2624848"
        />
      </div>
      <div className="col-span-2">
        <ManagerPhoneSelect
          managerValue={value.manager_name || ""}
          phoneValue={value.manager_phone || ""}
          onManagerChange={(v) => set("manager_name", v)}
          onPhoneChange={(v) => set("manager_phone", v)}
          onUpdate={(m, p) => onChange({ ...value, manager_name: m, manager_phone: p })}
        />
      </div>
      <div className="space-y-1">
        <Label className="text-[11px] text-muted-foreground">Дата заказа</Label>
        <Input
          type="date"
          className="h-8 text-xs"
          value={value.order_date || ""}
          onChange={(e) => set("order_date", e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <Label className="text-[11px] text-muted-foreground">Ставка НДС, %</Label>
        <Input
          type="number"
          min="0"
          step="1"
          className="h-8 text-xs"
          value={value.vat_rate ?? 18}
          onChange={(e) => set("vat_rate", Number(e.target.value) || 0)}
          disabled={value.has_vat === false}
        />
      </div>
      <div className="flex items-center gap-2 col-span-2 pt-1">
        <Checkbox
          id="has_vat"
          checked={value.has_vat !== false}
          onCheckedChange={(v) => set("has_vat", !!v)}
        />
        <Label htmlFor="has_vat" className="text-xs cursor-pointer">
          Включить НДС {value.has_vat !== false ? `(${value.vat_rate || 18}%)` : "(сумма без НДС)"}
        </Label>
      </div>
      <div className="col-span-2 space-y-1.5 pt-1">
        <div className="flex items-center justify-between">
          <Label className="text-[11px] text-muted-foreground">Прозрачность фона</Label>
          <span className="text-[11px] font-medium">{value.watermark_opacity ?? 15}%</span>
        </div>
        <Slider
          min={0}
          max={100}
          step={5}
          value={[value.watermark_opacity ?? 15]}
          onValueChange={([v]) => set("watermark_opacity", v)}
        />
      </div>
    </div>
  );
}