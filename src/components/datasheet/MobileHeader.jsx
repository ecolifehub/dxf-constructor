import React from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Save, Plus, Eye, EyeOff, Download } from "lucide-react";

export default function MobileHeader({ viewMode, setViewMode, viewMenuOpen, setViewMenuOpen, onNew, onSave, saving, onExport }) {
  return (
    <header className="shrink-0 border-b border-zinc-200 bg-white px-2 py-2 flex items-stretch gap-1.5 relative z-30">
      <DropdownMenu open={viewMenuOpen} onOpenChange={setViewMenuOpen}>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="icon" className="h-9 flex-1 border-zinc-200" title="Режим отображения">
            {viewMode === "model" ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          <DropdownMenuItem onClick={() => setViewMode("model")} className="gap-2"><Eye className="w-4 h-4" /> 3D модель</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setViewMode("all")} className="gap-2"><EyeOff className="w-4 h-4" /> Все DXF</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setViewMode("active")} className="gap-2"><EyeOff className="w-4 h-4" /> DXF выбранной</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setViewMode("pieces")} className="gap-2"><EyeOff className="w-4 h-4" /> Только детали</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button onClick={onNew} variant="outline" size="icon" className="h-9 flex-1 border-zinc-200" title="Новый">
        <Plus className="w-4 h-4" />
      </Button>
      <Button onClick={onSave} disabled={saving} size="sm" className="h-9 flex-1 gap-1 px-2">
        <Save className="w-3.5 h-3.5" />
        {saving ? "…" : "Сохр."}
      </Button>
      <Button onClick={onExport} size="sm" className="h-9 flex-1 gap-1 px-2 bg-blue-600 hover:bg-blue-700 text-white">
        <Download className="w-3.5 h-3.5" />
        Экспорт
      </Button>
    </header>
  );
}