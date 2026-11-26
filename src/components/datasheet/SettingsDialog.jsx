import React, { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { LANGUAGES, getLanguage, tr } from "@/lib/i18n";
import { readUiSettings, saveUiSettings } from "@/lib/uiSettings";
import AiModelSettings from "@/components/datasheet/AiModelSettings";

function Row({ title, hint, children }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <div className="text-sm font-medium text-zinc-900">{title}</div>
        {hint && <div className="text-xs text-zinc-500">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

export default function SettingsDialog({ open, onOpenChange, onLanguageChange, isAdmin = false }) {
  const [settings, setSettings] = useState(readUiSettings);

  const update = (patch) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    saveUiSettings(next);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={isAdmin ? "max-w-md max-h-[90vh] overflow-y-auto" : "max-w-sm"}>
        <DialogHeader>
          <DialogTitle>{tr("Настройки")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <Row title={tr("Язык")}>
            <div className="flex gap-1">
              {LANGUAGES.map((language) => (
                <Button
                  key={language.value}
                  size="sm"
                  variant={language.value === getLanguage() ? "default" : "outline"}
                  onClick={() => onLanguageChange(language.value)}
                >
                  {language.label}
                </Button>
              ))}
            </div>
          </Row>
          <Row title={tr("Компактный вид")} hint={tr("Мельче элементы и узкие панели")}>
            <Switch
              aria-label={tr("Компактный вид")}
              checked={settings.density === "compact"}
              onCheckedChange={(checked) => update({ density: checked ? "compact" : "normal" })}
            />
          </Row>
          <Row title={tr("Стиль карточек")} hint={tr("Разделы панелей в отдельных карточках")}>
            <Switch
              aria-label={tr("Стиль карточек")}
              checked={settings.cards}
              onCheckedChange={(checked) => update({ cards: checked })}
            />
          </Row>
          {isAdmin && (
            <div className="space-y-2 border-t border-zinc-200 pt-4">
              <div>
                <div className="text-sm font-medium text-zinc-900">{tr("AI модель")}</div>
                <div className="text-xs text-zinc-500">{tr("Только для администратора")}</div>
              </div>
              {open && <AiModelSettings />}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
