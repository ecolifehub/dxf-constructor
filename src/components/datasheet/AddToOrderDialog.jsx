import React, { useState, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addItem } from "@/lib/orderStore";

export default function AddToOrderDialog({ open, onOpenChange, data }) {
  const [quantity, setQuantity] = useState(1);
  const [price, setPrice] = useState(0);

  const flux = useMemo(
    () => Number(data.luminous_flux_lm) || 0,
    [data.luminous_flux_lm]
  );
  const qty = Number(quantity) || 0;
  const unitPrice = Number(price) || 0;
  const totalPower = (Number(data.power_w) || 0) * qty;
  const totalFlux = flux * qty;
  const totalSum = unitPrice * qty;

  const [adding, setAdding] = useState(false);

  const handleAdd = async () => {
    setAdding(true);
    try {
      await addItem(data, qty || 1, unitPrice);
      setQuantity(1);
      setPrice(0);
      onOpenChange(false);
    } catch (e) {
      alert("Не удалось добавить: " + (e.message || e));
    } finally {
      setAdding(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Добавить в заказ</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="rounded-md border border-zinc-200 bg-zinc-50 p-3 text-sm">
            <div className="font-medium truncate">
              {data.model || data.name || "—"}
            </div>
            <div className="text-muted-foreground text-xs">
              {data.article || "—"} · {data.width_mm}×{data.height_mm}×
              {data.length_mm} мм · {data.power_w} Вт
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Количество</Label>
              <Input
                type="number"
                min="1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Цена за ед.</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0.00"
              />
            </div>
          </div>
          <div className="rounded-md border border-zinc-200 p-3 text-sm space-y-1">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Итого мощность:</span>
              <span className="font-medium">{totalPower} Вт</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Итого поток:</span>
              <span className="font-medium">{totalFlux} лм</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Итого сумма:</span>
              <span className="font-medium">{totalSum.toFixed(2)}</span>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Отмена
          </Button>
          <Button onClick={handleAdd} disabled={qty < 1 || adding}>
            {adding ? "Добавление..." : "Добавить"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}