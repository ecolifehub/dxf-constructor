import React, { useState, useEffect } from "react";
import { base44 } from "@/api/base44Client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { toast } from "@/components/ui/use-toast";

const PERMISSION_GROUPS = [
  {
    group: "Шаблоны",
    items: [
      { key: "can_view_templates", label: "Просмотр шаблонов" },
      { key: "can_work_with_template", label: "Работа с шаблоном" },
      { key: "can_save_template", label: "Сохранение шаблона" },
      { key: "can_create_template", label: "Создание шаблона" },
      { key: "can_delete_template", label: "Удаление шаблонов" },
      { key: "can_rename_template", label: "Переименование шаблонов" },
    ],
  },
  {
    group: "Экспорт",
    items: [
      { key: "can_export_pdf", label: "Экспорт PDF" },
      { key: "can_export_dxf", label: "Экспорт DXF" },
      { key: "can_batch_export", label: "Массовый экспорт" },
    ],
  },
  {
    group: "Заказы",
    items: [
      { key: "can_create_order", label: "Создание заказа" },
    ],
  },
];

const DEFAULTS = {
  can_view_templates: true, can_work_with_template: true, can_save_template: true,
  can_create_template: true, can_create_order: true, can_export_dxf: true, can_export_pdf: true,
  can_delete_template: false, can_rename_template: false, can_batch_export: false,
};

export default function PermissionsDialog({ open, onOpenChange, userId, userEmail }) {
  const [perms, setPerms] = useState(DEFAULTS);
  const [recordId, setRecordId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !userId) return;
    setLoading(true);
    setPerms(DEFAULTS);
    setRecordId(null);
    base44.entities.Permission.filter({ user_id: userId })
      .then((list) => {
        if (list.length > 0) {
          const { id, created_date, updated_date, created_by_id, ...rest } = list[0];
          setPerms({ ...DEFAULTS, ...rest });
          setRecordId(id);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open, userId]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = { ...perms, user_id: userId, user_email: userEmail || "" };
      if (recordId) {
        await base44.entities.Permission.update(recordId, payload);
      } else {
        const created = await base44.entities.Permission.create(payload);
        setRecordId(created.id);
      }
      toast({ title: "Разрешения сохранены" });
      onOpenChange(false);
    } catch (e) {
      toast({ title: "Ошибка", description: e.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const toggle = (key) => setPerms((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Настройка разрешений</DialogTitle>
          <p className="text-sm text-muted-foreground">
            {userEmail ? `Права пользователя: ${userEmail}` : "Права пользователя с ролью User"}
          </p>
        </DialogHeader>
        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
          </div>
        ) : (
          <div className="space-y-4 max-h-[60vh] overflow-y-auto">
            {PERMISSION_GROUPS.map((grp) => (
              <div key={grp.group}>
                <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                  {grp.group}
                </div>
                <div className="space-y-2">
                  {grp.items.map((item) => (
                    <div key={item.key} className="flex items-center justify-between py-1">
                      <Label htmlFor={item.key} className="text-sm cursor-pointer">
                        {item.label}
                      </Label>
                      <Switch
                        id={item.key}
                        checked={!!perms[item.key]}
                        onCheckedChange={() => toggle(item.key)}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Отмена
          </Button>
          <Button onClick={handleSave} disabled={saving || loading}>
            {saving ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : null}
            Сохранить
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}