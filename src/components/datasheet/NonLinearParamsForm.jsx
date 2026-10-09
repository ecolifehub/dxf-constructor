import React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { computeLinearMeters } from "@/lib/construction";

const CORNER_JOINT_OPTIONS = [
  { value: "welded", label: "Сварной" },
  { value: "mechanical", label: "Механический" },
  { value: "mitered", label: "Под 45°" },
];

const MOUNTING_OPTIONS = [
  { value: "surface", label: "Накладной" },
  { value: "suspended", label: "Подвесной" },
  { value: "recessed", label: "Встраиваемый" },
  { value: "bracket", label: "На кронштейне" },
];

function Field({ label, children }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

export default function NonLinearParamsForm({ data, onChange }) {
  const set = (key, value) => onChange({ ...data, [key]: value });
  const num = (v) => (v === "" || v === null ? "" : Number(v));
  const linM = computeLinearMeters(data);
  const segments = (data.side_lengths || []).length;

  return (
    <div>
      <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground mb-3">Доп. параметры (нелинейный)</div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Погонные метры">
          <div className="h-9 flex items-center px-3 rounded-md border border-zinc-200 bg-zinc-50 text-sm font-medium">{linM.toFixed(2)} м</div>
        </Field>
        <Field label="Сегментов">
          <div className="h-9 flex items-center px-3 rounded-md border border-zinc-200 bg-zinc-50 text-sm font-medium">{segments}</div>
        </Field>
        <Field label="Угловое соединение">
          <Select value={data.corner_joint || "welded"} onValueChange={(v) => set("corner_joint", v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {CORNER_JOINT_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Монтаж">
          <Select value={data.mounting || "surface"} onValueChange={(v) => set("mounting", v)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {MOUNTING_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Доп. мощность на стыки, Вт">
          <Input type="number" value={data.joint_power_w ?? ""} onChange={(e) => set("joint_power_w", num(e.target.value))} />
        </Field>
        <Field label="Кол-во драйверов">
          <Input type="number" value={data.driver_count ?? ""} onChange={(e) => set("driver_count", num(e.target.value))} />
        </Field>
      </div>
    </div>
  );
}