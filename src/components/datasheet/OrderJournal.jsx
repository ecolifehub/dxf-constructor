import React, { useState, useEffect } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Trash2,
  Plus,
  ShoppingCart,
  Save,
  Loader2,
  Eye,
  EyeOff,
  ChevronDown,
  FileText,
  Sheet as SheetIcon,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import ItemTechDescEditor, { buildDefaultTechDesc } from "./ItemTechDescEditor";
import TechDescPresetBar from "./TechDescPresetBar";
import OrderHeaderFields from "./OrderHeaderFields";
import OrderPdfPreview from "./OrderPdfPreview";
import {
  getOrders,
  saveOrder,
  removeItem,
  removeOrder,
  createOrder,
  computeTotals,
  subscribe,
} from "@/lib/orderStore";
import { exportOrderToXlsx } from "@/lib/exportOrder";
import { ORDER_LANGUAGES } from "@/lib/orderI18n";

export default function OrderJournal({ open, onOpenChange }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showTechCol, setShowTechCol] = useState(true);

  const load = async () => {
    try {
      const list = await getOrders();
      setOrders(list);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const unsub = subscribe(load);
    return unsub;
  }, []);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-[720px] sm:max-w-none overflow-y-auto"
      >
        <SheetHeader>
          <SheetTitle>Журнал заказов</SheetTitle>
        </SheetHeader>
        <div className="mt-4 flex items-center justify-between gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setShowTechCol((v) => !v)}
            title="Показать/скрыть колонку технического описания"
          >
            {showTechCol ? (
              <EyeOff className="w-4 h-4 mr-1.5" />
            ) : (
              <Eye className="w-4 h-4 mr-1.5" />
            )}
            Тех. описание
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={async () => {
              await createOrder();
            }}
          >
            <Plus className="w-4 h-4 mr-1.5" /> Новый заказ
          </Button>
        </div>
        <div className="mt-4 space-y-4">
          {loading && (
            <div className="text-center text-muted-foreground text-sm py-12">
              <Loader2 className="w-6 h-6 mx-auto mb-2 animate-spin" />
              Загрузка...
            </div>
          )}
          {!loading && orders.length === 0 && (
            <div className="text-center text-muted-foreground text-sm py-12">
              <ShoppingCart className="w-10 h-10 mx-auto mb-2 opacity-40" />
              Заказов пока нет
            </div>
          )}
          {!loading &&
            orders.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                showTechCol={showTechCol}
              />
            ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function OrderCard({ order, showTechCol }) {
  const [editing, setEditing] = useState(false);
  const [description, setDescription] = useState(order.description || "");
  const [itemEdits, setItemEdits] = useState({});
  const [header, setHeader] = useState({});
  const [saving, setSaving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [lang, setLang] = useState("ru");

  const totals = computeTotals(order);

  const startEdit = () => {
    setDescription(order.description || "");
    setHeader({
      company_name: order.company_name || "GRANDTEK MMC",
      service_phone: order.service_phone || "+99410 2624848",
      manager_name: order.manager_name || "",
      manager_phone: order.manager_phone || "",
      order_date: order.order_date || "",
      has_vat: order.has_vat !== false,
      vat_rate: order.vat_rate || 18,
      watermark_opacity: order.watermark_opacity ?? 15,
    });
    const edits = {};
    (order.items || []).forEach((i) => {
      edits[i.id] = { quantity: i.quantity, price: i.price, tech_desc: i.tech_desc || "" };
    });
    setItemEdits(edits);
    setEditing(true);
  };

  const saveEdit = async () => {
    setSaving(true);
    try {
      const items = (order.items || []).map((i) => ({
        ...i,
        quantity: Number(itemEdits[i.id]?.quantity) || 1,
        price: Number(itemEdits[i.id]?.price) || 0,
        tech_desc: itemEdits[i.id]?.tech_desc || "",
      }));
      await saveOrder(order.id, { items, description, ...header });
      setEditing(false);
    } catch (e) {
      alert("Не удалось сохранить: " + (e.message || e));
    } finally {
      setSaving(false);
    }
  };

  const items = order.items || [];

  return (
    <div className="rounded-lg border border-zinc-200 overflow-hidden">
      <div className="flex items-center justify-between bg-zinc-100 px-4 py-2">
        <div>
          <div className="font-semibold text-sm">Заказ № {order.number}</div>
          <div className="text-[11px] text-muted-foreground">
            {order.order_date
              ? new Date(order.order_date).toLocaleDateString("ru-RU")
              : new Date(order.created_date || order.createdAt).toLocaleString()}
            {order.manager_name ? ` · ${order.manager_name}` : ""}
          </div>
        </div>
        <div className="flex items-center gap-1">
          {editing ? (
            <>
              <Button
                size="sm"
                className="h-8"
                onClick={saveEdit}
                disabled={saving}
              >
                {saving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                Сохранить
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-8"
                onClick={() => setEditing(false)}
                disabled={saving}
              >
                Отмена
              </Button>
            </>
          ) : (
            <>
              <Select value={lang} onValueChange={setLang}>
                <SelectTrigger className="h-8 w-[110px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ORDER_LANGUAGES.map((l) => (
                    <SelectItem key={l.value} value={l.value}>
                      {l.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                variant="outline"
                className="h-8"
                onClick={startEdit}
              >
                Изменить
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8"
                    disabled={saving || items.length === 0}
                  >
                    {saving ? (
                      <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4 mr-1.5" />
                    )}
                    Сохранить
                    <ChevronDown className="w-3.5 h-3.5 ml-1" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onClick={() => setPreviewOpen(true)}
                    disabled={items.length === 0}
                  >
                    <FileText className="w-4 h-4 mr-2" />
                    PDF
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => exportOrderToXlsx(order, lang)}
                    disabled={items.length === 0}
                  >
                    <SheetIcon className="w-4 h-4 mr-2" />
                    Excel (xlsx)
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button
                size="sm"
                variant="ghost"
                className="h-8 text-destructive"
                onClick={async () => {
                  if (confirm(`Удалить заказ ${order.number}?`))
                    await removeOrder(order.id);
                }}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </>
          )}
        </div>
      </div>

      {editing && (
        <div className="px-4 py-2.5 bg-zinc-50 border-b border-zinc-200">
          <div className="text-[10px] uppercase tracking-wide text-zinc-400 mb-2">
            Шапка документа
          </div>
          <OrderHeaderFields value={header} onChange={setHeader} />
        </div>
      )}

      {editing && items.length > 0 && (
        <div className="px-4 py-2 bg-zinc-50 border-b border-zinc-200">
          <div className="text-[10px] uppercase tracking-wide text-zinc-400 mb-1.5">
            Тех. описание — массовое редактирование
          </div>
          <TechDescPresetBar
            items={items}
            itemEdits={itemEdits}
            onApplyAll={(updates) =>
              setItemEdits((p) => ({ ...p, ...updates }))
            }
          />
        </div>
      )}

      <div
        className={`grid gap-2 px-4 py-1.5 bg-zinc-50 border-b border-zinc-200 text-[10px] uppercase tracking-wide text-zinc-400 ${
          showTechCol
            ? "grid-cols-[1fr_1fr_70px_90px_100px_36px]"
            : "grid-cols-[1fr_70px_90px_100px_36px]"
        }`}
      >
        <span>Наименование</span>
        {showTechCol && <span>Тех. описание</span>}
        <span className="text-right">Кол-во</span>
        <span className="text-right">Цена</span>
        <span className="text-right">Сумма</span>
        <span></span>
      </div>
      <div className="divide-y divide-zinc-100">
        {items.length === 0 && (
          <div className="px-4 py-3 text-xs text-muted-foreground">
            Позиций нет
          </div>
        )}
        {items.map((item) => {
          const edit = itemEdits[item.id];
          const sum = editing
            ? (Number(edit?.price) || 0) * (Number(edit?.quantity) || 0)
            : (item.price || 0) * (item.quantity || 0);
          return (
            <div key={item.id} className="px-4 py-3">
              <div
                className={`grid gap-2 items-start ${
                  showTechCol
                    ? "grid-cols-[1fr_1fr_70px_90px_100px_36px]"
                    : "grid-cols-[1fr_70px_90px_100px_36px]"
                }`}
              >
                <div className="min-w-0">
                  <div className="font-medium text-sm truncate">
                    {item.model || item.name || "—"}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {item.article || "—"}
                  </div>
                  {!showTechCol && (
                    <div className="text-[11px] text-muted-foreground whitespace-pre-line">
                      {item.tech_desc || `${item.width_mm}×${item.height_mm}×${item.length_mm} мм · ${item.power_w} Вт`}
                    </div>
                  )}
                </div>
                {showTechCol && (
                  editing ? (
                    <ItemTechDescEditor
                      item={item}
                      qty={Number(edit?.quantity) || 0}
                      value={edit?.tech_desc || ""}
                      onChange={(v) =>
                        setItemEdits((p) => ({
                          ...p,
                          [item.id]: { ...p[item.id], tech_desc: v },
                        }))
                      }
                    />
                  ) : (
                    <div className="text-[11px] text-muted-foreground leading-snug whitespace-pre-line">
                      {item.tech_desc || buildDefaultTechDesc(item, item.quantity)}
                    </div>
                  )
                )}
                {editing ? (
                  <>
                    <Input
                      type="number"
                      min="1"
                      value={edit?.quantity ?? ""}
                      onChange={(e) =>
                        setItemEdits((p) => ({
                          ...p,
                          [item.id]: { ...p[item.id], quantity: e.target.value },
                        }))
                      }
                      className="h-8 text-right"
                    />
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={edit?.price ?? ""}
                      onChange={(e) =>
                        setItemEdits((p) => ({
                          ...p,
                          [item.id]: { ...p[item.id], price: e.target.value },
                        }))
                      }
                      className="h-8 text-right"
                    />
                    <div className="text-right text-sm font-medium pt-1">
                      {sum.toFixed(2)}
                    </div>
                    <div></div>
                  </>
                ) : (
                  <>
                    <div className="text-right text-sm font-medium pt-0.5">
                      {item.quantity} шт
                    </div>
                    <div className="text-right text-sm pt-0.5">
                      {(item.price || 0).toFixed(2)}
                    </div>
                    <div className="text-right text-sm font-medium pt-0.5">
                      {sum.toFixed(2)}
                    </div>
                    <div className="flex justify-end">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-destructive"
                        onClick={async () => {
                          await removeItem(order.id, item.id);
                        }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <div className="bg-zinc-50 px-4 py-2 text-xs space-y-1">
        <div className="flex justify-between">
          <span className="text-muted-foreground">Позиций:</span>
          <span className="font-medium">{totals.totalItems} шт</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Итого мощность:</span>
          <span className="font-medium">{totals.totalPower} Вт</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">Итого поток:</span>
          <span className="font-medium">{totals.totalFlux} лм</span>
        </div>
        <div className="flex justify-between border-t border-zinc-200 pt-1 mt-1">
          <span className="text-muted-foreground font-medium">
            Сумма {totals.hasVat ? "без НДС:" : "(без НДС):"}
          </span>
          <span className="font-bold">{totals.totalSum.toFixed(2)}</span>
        </div>
        {totals.hasVat ? (
          <>
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                НДС {totals.vatRate}%:
              </span>
              <span className="font-medium">{totals.vatAmount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between border-t border-zinc-200 pt-1">
              <span className="font-medium">Итого с НДС:</span>
              <span className="font-bold">{totals.totalWithVat.toFixed(2)}</span>
            </div>
          </>
        ) : (
          <div className="text-[10px] text-muted-foreground italic">
            Сумма указана без НДС
          </div>
        )}
        {editing ? (
          <div className="pt-2 space-y-1.5">
            <Label className="text-xs">Описание заказа</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Описание заказа..."
              className="text-sm"
              rows={2}
            />
          </div>
        ) : (
          order.description && (
            <div className="pt-1.5 border-t border-zinc-200 mt-1">
              <span className="font-medium text-zinc-600">Описание: </span>
              <span className="text-muted-foreground">
                {order.description}
              </span>
            </div>
          )
        )}
      </div>
      <OrderPdfPreview
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        order={order}
        lang={lang}
        onLangChange={setLang}
      />
    </div>
  );
}