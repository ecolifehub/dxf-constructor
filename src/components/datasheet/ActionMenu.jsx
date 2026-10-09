import React from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import {
  ChevronDown,
  Plus,
  Save,
  FileDown,
  Box,
  ShoppingCart,
  ClipboardList,
  Loader2,
} from "lucide-react";

export default function ActionMenu({
  onNew,
  onSave,
  onExportPdf,
  onExportDxf,
  onAddToOrder,
  onOpenCart,
  saving,
  exporting,
  batchExporting,
  isAdmin,
  can,
  selectedCount,
}) {
  const exportLabel =
    selectedCount > 0 ? `Экспорт PDF (${selectedCount})` : "Экспорт PDF";
  const exportDisabled = exporting || batchExporting;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm">
          ДЕЙСТВИЕ
          <ChevronDown className="w-4 h-4 ml-1.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Действия</DropdownMenuLabel>
        <DropdownMenuItem onSelect={onNew} disabled={!can?.createTemplate}>
          <Plus className="w-4 h-4" /> Новый
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onSave} disabled={saving || !can?.save}>
          {saving ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Save className="w-4 h-4" />
          )}
          Сохранить
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onExportPdf} disabled={exportDisabled || !can?.exportPdf}>
          {exportDisabled ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <FileDown className="w-4 h-4" />
          )}
          {exportLabel}
        </DropdownMenuItem>
        {onExportDxf && can?.exportDxf && (
        <DropdownMenuItem onSelect={onExportDxf}>
          <Box className="w-4 h-4" /> Экспорт DXF
        </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onAddToOrder} disabled={!can?.createOrder}>
          <ShoppingCart className="w-4 h-4" /> Добавить в заказ
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onOpenCart} disabled={!can?.createOrder}>
          <ClipboardList className="w-4 h-4" /> Корзина
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}