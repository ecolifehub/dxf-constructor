import React, { useState, useEffect } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";

export default function BrandModelSelect({ brand, model, onBrandChange, onModelChange, catalog }) {
  const brands = Object.keys(catalog);
  const brandKnown = !!brand && !!catalog[brand];
  const models = brandKnown ? catalog[brand] : [];
  const modelKnown = models.includes(model);
  const [customModel, setCustomModel] = useState(brandKnown && !!model && !modelKnown);

  useEffect(() => {
    setCustomModel(brandKnown && !!model && !models.includes(model));
  }, [brand, model]);

  return (
    <div className="space-y-2">
      {brandKnown || !brand ? (
        <Select value={brand || "__none__"} onValueChange={(v) => {
          if (v === "__none__") { onBrandChange(""); onModelChange(""); setCustomModel(false); }
          else { onBrandChange(v); onModelChange(""); setCustomModel(false); }
        }}>
          <SelectTrigger className="h-9"><SelectValue placeholder="Марка" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">Не выбирать</SelectItem>
            {brands.map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}
          </SelectContent>
        </Select>
      ) : (
        <Input value={brand} onChange={(e) => onBrandChange(e.target.value)} placeholder="Марка" />
      )}

      {!brandKnown ? (
        <Input value={model || ""} onChange={(e) => onModelChange(e.target.value)} placeholder="Модель" />
      ) : customModel ? (
        <Input value={model || ""} onChange={(e) => onModelChange(e.target.value)} placeholder="Модель вручную" />
      ) : (
        <Select
          value={model || "__none__"}
          onValueChange={(v) => {
            if (v === "__custom__") { setCustomModel(true); onModelChange(""); }
            else if (v === "__none__") { onModelChange(""); }
            else onModelChange(v);
          }}
        >
          <SelectTrigger className="h-9"><SelectValue placeholder="Модель" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__none__">Не выбирать</SelectItem>
            {models.map((m) => <SelectItem key={m} value={m}>{m}</SelectItem>)}
            <SelectItem value="__custom__">Другая…</SelectItem>
          </SelectContent>
        </Select>
      )}
    </div>
  );
}