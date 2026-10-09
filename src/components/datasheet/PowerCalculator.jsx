import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Calculator, ArrowDown, Check, ChevronDown, ChevronRight } from "lucide-react";

export default function PowerCalculator({ data, onApply }) {
  const [mode, setMode] = useState("total"); // "total" | "perMeter"
  const [target, setTarget] = useState("");
  const [applied, setApplied] = useState(false);
  const [open, setOpen] = useState(false);

  const efficacy = Number(data.efficacy_lm_w) || 0;
  const lengthM = (Number(data.length_mm) || 0) / 1000;

  let requiredPower = 0;
  let totalFlux = 0;
  const targetNum = Number(target) || 0;
  if (efficacy > 0 && targetNum > 0) {
    if (mode === "perMeter") {
      totalFlux = lengthM > 0 ? targetNum * lengthM : 0;
      requiredPower = Math.round(totalFlux / efficacy);
    } else {
      totalFlux = targetNum;
      requiredPower = Math.round(targetNum / efficacy);
    }
  }

  const handleApply = () => {
    if (requiredPower > 0) {
      onApply("power_w", requiredPower);
      setApplied(true);
      setTimeout(() => setApplied(false), 1500);
    }
  };

  return (
    <div className="mt-3 rounded-md bg-blue-50/60 border border-blue-200 p-3 space-y-2.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 text-xs font-medium text-blue-900 w-full"
      >
        {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
        <Calculator className="w-3.5 h-3.5" />
        <span className="flex-1 text-left">Калькулятор мощности</span>
        {requiredPower > 0 && !open && (
          <span className="text-[11px] font-normal text-muted-foreground">{requiredPower} Вт</span>
        )}
      </button>
      {open && (
        <div className="space-y-2.5">
          <div className="flex gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={mode === "total" ? "default" : "outline"}
              className="h-7 text-xs flex-1"
              onClick={() => setMode("total")}
            >
              Поток, лм
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === "perMeter" ? "default" : "outline"}
              className="h-7 text-xs flex-1"
              onClick={() => setMode("perMeter")}
            >
              Поток, лм/м
            </Button>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">
              {mode === "total" ? "Целевой световой поток, лм" : "Целевой поток на метр, лм/м"}
            </Label>
            <Input
              type="number"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              placeholder={mode === "total" ? "напр. 17000" : "напр. 14000"}
            />
          </div>
          <div className="flex items-center gap-2 rounded-md bg-white border border-blue-100 px-3 py-2">
            <ArrowDown className="w-3.5 h-3.5 text-blue-500" />
            <div className="flex-1 text-xs">
              <span className="text-muted-foreground">Треб. мощность: </span>
              <span className="font-semibold text-blue-900">
                {requiredPower > 0 ? `${requiredPower} Вт` : "—"}
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              className="h-7 text-xs"
              disabled={requiredPower <= 0}
              onClick={handleApply}
            >
              {applied ? <Check className="w-3.5 h-3.5 mr-1" /> : null}
              {applied ? "Готово" : "Применить"}
            </Button>
          </div>
          {efficacy <= 0 && (
            <p className="text-[11px] text-amber-600">Укажите световую отдачу (лм/Вт) выше.</p>
          )}
        </div>
      )}
    </div>
  );
}