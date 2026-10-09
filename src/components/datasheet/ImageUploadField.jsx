import React, { useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Upload, X, Loader2, Link2, Search } from "lucide-react";

// Загрузка локального изображения, по URL, из буфера обмена или поиск в интернете
export default function ImageUploadField({ value, onChange, searchQuery }) {
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [showUrl, setShowUrl] = useState(false);

  const handleFile = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const { file_url } = await base44.integrations.Core.UploadFile({ file });
      onChange(file_url);
    } catch (e) {
      alert("Не удалось загрузить изображение: " + (e.message || e));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handlePaste = async (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          handleFile(file);
          return;
        }
      }
    }
  };

  const handleUrlSubmit = async () => {
    const url = urlInput.trim();
    if (!url) return;
    // Если это прямая ссылка на изображение — используем как есть
    onChange(url);
    setUrlInput("");
    setShowUrl(false);
  };

  const handleSearch = () => {
    const q = encodeURIComponent(searchQuery || "");
    window.open(`https://www.google.com/search?tbm=isch&q=${q}`, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="space-y-2" onPaste={handlePaste}>
      <div className="text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
        Изображение
      </div>
      {value ? (
        <div className="relative group">
          <img src={value} alt="preview" className="w-full rounded-md border border-zinc-200 max-h-40 object-contain bg-zinc-50" />
          <Button
            size="icon"
            variant="destructive"
            className="absolute top-1 right-1 h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity"
            onClick={() => onChange("")}
          >
            <X className="w-3 h-3" />
          </Button>
        </div>
      ) : (
        <div
          onClick={() => fileRef.current?.click()}
          className="cursor-pointer border-2 border-dashed border-zinc-300 rounded-md p-4 text-center hover:border-zinc-400 transition-colors"
        >
          {uploading ? (
            <Loader2 className="w-5 h-5 mx-auto animate-spin text-zinc-400" />
          ) : (
            <>
              <Upload className="w-5 h-5 mx-auto text-zinc-400 mb-1" />
              <div className="text-xs text-zinc-500">Загрузить / вставить (Ctrl+V)</div>
            </>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 text-[11px]"
          onClick={() => setShowUrl((s) => !s)}
        >
          <Link2 className="w-3 h-3 mr-1" /> По ссылке
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 text-[11px]"
          onClick={handleSearch}
        >
          <Search className="w-3 h-3 mr-1" /> Поиск в интернете
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 text-[11px]"
          onClick={() => fileRef.current?.click()}
        >
          <Upload className="w-3 h-3 mr-1" /> Файл
        </Button>
      </div>
      {showUrl && (
        <div className="flex gap-1.5">
          <Input
            placeholder="Вставьте URL изображения"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleUrlSubmit()}
            className="h-7 text-xs"
          />
          <Button type="button" size="sm" className="h-7 text-xs" onClick={handleUrlSubmit}>
            ОК
          </Button>
        </div>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
    </div>
  );
}