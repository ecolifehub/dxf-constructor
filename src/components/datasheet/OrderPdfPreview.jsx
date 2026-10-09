import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, Download } from "lucide-react";
import ContourDrawing from "./ContourDrawing";
import ConstructionSnapshot3D from "./ConstructionSnapshot3D";
import { contourToPngDataUrl } from "@/lib/contourToPng";
import { exportOrderToPdf } from "@/lib/exportOrder";
import { computeTotals } from "@/lib/orderStore";
import { buildDefaultTechDesc } from "@/lib/techDescFields";
import { ORDER_LANGUAGES, ot } from "@/lib/orderI18n";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const LOGO_URL =
  "https://media.base44.com/images/public/6a5cd23a1e56f9275599e261/00bc89e7f_ecolife_logo_main.png";
const BG_LOGO_URL =
  "https://media.base44.com/images/public/6a5cd23a1e56f9275599e261/d5e0cdb0f_ecolife_logo_element.png";

export default function OrderPdfPreview({ open, onOpenChange, order, lang, onLangChange }) {
  const [modelImages, setModelImages] = useState({});
  const [contourImages, setContourImages] = useState({});
  const [downloading, setDownloading] = useState(false);
  const [orientation, setOrientation] = useState("portrait");

  const currentLang = lang || "ru";
  const L = ot[currentLang];

  const items = order?.items || [];
  const totals = computeTotals(order);

  useEffect(() => {
    if (!open) {
      setModelImages({});
      setContourImages({});
      return;
    }
    let cancelled = false;
    (async () => {
      const contours = {};
      for (const item of items) {
        contours[item.id] = await contourToPngDataUrl(
          item.width_mm,
          item.height_mm,
          item.profile_type
        );
      }
      if (!cancelled) setContourImages(contours);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, order?.id]);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await exportOrderToPdf(order, {
        contour: contourImages,
        model: modelImages,
        orientation,
        lang: currentLang,
      });
    } catch (e) {
      alert("Ошибка экспорта PDF: " + (e.message || e));
    } finally {
      setDownloading(false);
    }
  };

  const dateStr = order?.order_date
    ? new Date(order.order_date).toLocaleDateString("ru-RU")
    : new Date(order?.created_date || Date.now()).toLocaleDateString("ru-RU");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={`${orientation === "landscape" ? "max-w-5xl" : "max-w-3xl"} max-h-[92vh] overflow-y-auto`}>
        <DialogHeader>
          <DialogTitle>{L.previewTitle} {order?.number}</DialogTitle>
        </DialogHeader>

        <div className="flex gap-2 mb-3 items-center">
          <Button
            variant={orientation === "portrait" ? "default" : "outline"}
            size="sm"
            onClick={() => setOrientation("portrait")}
          >
            {L.portrait}
          </Button>
          <Button
            variant={orientation === "landscape" ? "default" : "outline"}
            size="sm"
            onClick={() => setOrientation("landscape")}
          >
            {L.landscape}
          </Button>
          <div className="flex items-center gap-1.5 ml-auto">
            <span className="text-xs text-muted-foreground">{L.language}:</span>
            <Select value={currentLang} onValueChange={onLangChange || (() => {})}>
              <SelectTrigger className="h-8 w-[130px]">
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
          </div>
        </div>

        {/* Скрытые генераторы 3D-снимков для каждого элемента */}
        {open &&
          items.map((item) => (
            <ConstructionSnapshot3D
              key={item.id}
              type={item.construction_type || "linear"}
              sides={item.side_lengths || []}
              angles={item.angles || []}
              radius={Number(item.ring_radius_mm) || 0}
              length={Number(item.length_mm) || 0}
              profileW={Number(item.width_mm) || 0}
              profileH={Number(item.height_mm) || 0}
              lightDirection={item.light_direction || "down"}
              roundedCorners={!!item.rounded_corners}
              cornerRadius={Number(item.corner_radius_mm) || 0}
              filled={!!item.filled}
              viewAngle={item.view_angle || "iso"}
              onSnapshot={(url) =>
                setModelImages((p) => (p[item.id] ? p : { ...p, [item.id]: url }))
              }
            />
          ))}

        {/* Предпросмотр документа */}
        <div className="border border-zinc-200 rounded-lg overflow-hidden bg-white relative">
          <img
            src={BG_LOGO_URL}
            alt=""
            className="absolute inset-0 w-full h-full object-contain pointer-events-none"
            style={{ opacity: (order?.watermark_opacity ?? 15) / 100 }}
          />
          <div className="relative">
          {/* Шапка */}
          <div className="flex items-start justify-between border-b border-zinc-200 px-6 py-3">
            <div className="flex items-center gap-3">
              <img
                src={LOGO_URL}
                alt="logo"
                className="h-10 w-auto rounded"
              />
              <div>
                <div className="font-bold text-sm">
                  {order?.company_name || "GRANDTEK MMC"}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  {L.servicePhone}: {order?.service_phone || "+99410 2624848"}
                </div>
                {order?.manager_name && (
                  <div className="text-[10px] text-muted-foreground">
                    {L.manager}: {order.manager_name}
                    {order?.manager_phone ? ` · ${order.manager_phone}` : ""}
                  </div>
                )}
                {!order?.manager_name && order?.manager_phone && (
                  <div className="text-[10px] text-muted-foreground">
                    {L.managerPhone}: {order.manager_phone}
                  </div>
                )}
              </div>
            </div>
            <div className="text-right">
              <div className="font-bold text-sm">{L.orderNo} {order?.number}</div>
              <div className="text-[10px] text-muted-foreground">
                {L.date}: {dateStr}
              </div>
            </div>
          </div>

          {/* Таблица позиций */}
          <div className="px-6 py-3">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-zinc-100 text-zinc-500">
                  <th className="text-left py-1.5 px-2 font-medium">{L.colName}</th>
                  <th className="text-left py-1.5 px-2 font-medium">{L.colTech}</th>
                  {orientation === "landscape" && (
                    <th className="text-left py-1.5 px-2 font-medium">{L.colImages}</th>
                  )}
                  <th className="text-right py-1.5 px-2 font-medium">{L.colQty}</th>
                  <th className="text-right py-1.5 px-2 font-medium">{L.colPrice}</th>
                  <th className="text-right py-1.5 px-2 font-medium">{L.colSum}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const sum = (item.price || 0) * (item.quantity || 0);
                  const images = (
                    <div className="flex gap-1.5">
                      <div className="w-16 h-11 border border-zinc-200 rounded overflow-hidden bg-white">
                        <ContourDrawing
                          width_mm={item.width_mm}
                          height_mm={item.height_mm}
                          profile_type={item.profile_type || "rectangular"}
                        />
                      </div>
                      <div className="w-16 h-11 border border-zinc-200 rounded overflow-hidden bg-zinc-50 flex items-center justify-center">
                        {modelImages[item.id] ? (
                          <img
                            src={modelImages[item.id]}
                            alt="3D"
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <Loader2 className="w-3 h-3 animate-spin text-zinc-300" />
                        )}
                      </div>
                    </div>
                  );
                  if (orientation === "landscape") {
                    return (
                      <tr key={item.id} className="border-b border-zinc-100 align-top">
                        <td className="py-2 px-2">
                          <div className="font-medium">
                            {item.model || item.name || "—"}
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {item.article || "—"}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-[10px] text-muted-foreground leading-snug whitespace-pre-line align-top">
                          {item.description_disabled
                            ? ""
                            : (item.tech_desc || buildDefaultTechDesc(item, item.quantity))}
                        </td>
                        <td className="py-2 px-2">{images}</td>
                        <td className="text-right py-2 px-2">{item.quantity || 0}</td>
                        <td className="text-right py-2 px-2">
                          {(item.price || 0).toFixed(2)}
                        </td>
                        <td className="text-right py-2 px-2 font-medium">
                          {sum.toFixed(2)}
                        </td>
                      </tr>
                    );
                  }
                  return (
                    <React.Fragment key={item.id}>
                      <tr className="border-b border-zinc-100 align-top">
                        <td className="py-2 px-2">
                          <div className="font-medium">
                            {item.model || item.name || "—"}
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {item.article || "—"}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-[10px] text-muted-foreground leading-snug whitespace-pre-line align-top">
                          {item.description_disabled
                            ? ""
                            : (item.tech_desc || buildDefaultTechDesc(item, item.quantity))}
                        </td>
                        <td className="text-right py-2 px-2">{item.quantity || 0}</td>
                        <td className="text-right py-2 px-2">
                          {(item.price || 0).toFixed(2)}
                        </td>
                        <td className="text-right py-2 px-2 font-medium">
                          {sum.toFixed(2)}
                        </td>
                      </tr>
                      <tr className="border-b border-zinc-100">
                        <td colSpan={5} className="py-2 px-2">
                          {images}
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Итоги */}
          <div className="px-6 py-3 bg-zinc-50 border-t border-zinc-200 text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{L.items}:</span>
              <span className="font-medium">{totals.totalItems} {L.pcs}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{L.totalPower}:</span>
              <span className="font-medium">{totals.totalPower} Вт</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{L.totalFlux}:</span>
              <span className="font-medium">{totals.totalFlux} лм</span>
            </div>
            <div className="flex justify-between border-t border-zinc-200 pt-1 mt-1">
              <span className="font-medium">
                {totals.hasVat ? L.sumNoVat : `${L.sumLabel} (${L.noVat})`}
              </span>
              <span className="font-bold">{totals.totalSum.toFixed(2)}</span>
            </div>
            {totals.hasVat ? (
              <>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    {L.vat} {totals.vatRate}%:
                  </span>
                  <span className="font-medium">{totals.vatAmount.toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-t border-zinc-200 pt-1">
                  <span className="font-medium">{L.totalWithVat}:</span>
                  <span className="font-bold">{totals.totalWithVat.toFixed(2)}</span>
                </div>
              </>
            ) : (
              <div className="text-[10px] text-muted-foreground italic">
                {L.sumWithoutVatNote}
              </div>
            )}
          </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {L.cancel}
          </Button>
          <Button onClick={handleDownload} disabled={downloading}>
            {downloading ? (
              <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
            ) : (
              <Download className="w-4 h-4 mr-1.5" />
            )}
            {L.downloadPdf}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}