import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowLeft, Search, Mail, Loader2, CheckCircle2, Clock, XCircle, Shield, Trash2, Ban, Settings } from "lucide-react";
import { toast } from "@/components/ui/use-toast";
import PermissionsDialog from "@/components/datasheet/PermissionsDialog";

export default function UserManagement() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [users, setUsers] = useState([]);
  const [blacklist, setBlacklist] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [updatingId, setUpdatingId] = useState(null);
  const [tab, setTab] = useState("users");
  const [permsUser, setPermsUser] = useState(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await base44.entities.User.list();
      setUsers(list);
    } catch (err) {
      toast({ title: "Ошибка", description: err.message || "Не удалось загрузить пользователей", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, []);

  const loadBlacklist = useCallback(async () => {
    try {
      const list = await base44.entities.Blacklist.list();
      setBlacklist(list);
    } catch (err) {
      toast({ title: "Ошибка", description: err.message || "Не удалось загрузить чёрный список", variant: "destructive" });
    }
  }, []);

  useEffect(() => {
    if (user?.role !== "admin") {
      navigate("/", { replace: true });
      return;
    }
    loadUsers();
  }, [user, navigate, loadUsers]);

  useEffect(() => {
    if (tab === "blacklist" && user?.role === "admin") {
      loadBlacklist();
    }
  }, [tab, user, loadBlacklist]);

  const toggleAccess = async (u) => {
    setUpdatingId(u.id);
    const newValue = !u.access_confirmed;
    try {
      await base44.entities.User.update(u.id, { access_confirmed: newValue });
      setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, access_confirmed: newValue } : x)));
      if (newValue && u.email) {
        const fullName = [u.first_name, u.last_name].filter(Boolean).join(" ") || "";
        const body = `Здравствуйте${fullName ? ", " + fullName : ""}!\n\nВаш доступ к приложению LightSpec Designer подтверждён. Теперь вы можете войти и пользоваться программой.\n\nС уважением,\nКоманда GRANDTEK MMC`;
        try {
          await base44.integrations.Core.SendEmail({
            to: u.email,
            subject: "Доступ подтверждён — LightSpec Designer",
            body,
          });
          toast({ title: "Доступ подтверждён", description: `Письмо отправлено на ${u.email}` });
        } catch (emailErr) {
          toast({ title: "Доступ подтверждён", description: "Но не удалось отправить email-уведомление", variant: "destructive" });
        }
      } else {
        toast({ title: "Доступ отменён", description: u.email || "" });
      }
    } catch (err) {
      toast({ title: "Ошибка", description: err.message || "Не удалось обновить доступ", variant: "destructive" });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleReject = async (u) => {
    if (!confirm(`Отклонить пользователя ${u.email}?`)) return;
    setUpdatingId(u.id);
    try {
      await base44.entities.User.delete(u.id);
      setUsers((prev) => prev.filter((x) => x.id !== u.id));

      if (u.email) {
        const existing = await base44.entities.Blacklist.filter({ email: u.email });
        if (existing.length > 0) {
          const record = existing[0];
          const newAttempts = (record.attempts || 0) + 1;
          await base44.entities.Blacklist.update(record.id, { attempts: newAttempts });
        } else {
          await base44.entities.Blacklist.create({ email: u.email, attempts: 1 });
        }
      }
    } catch (err) {
      toast({ title: "Ошибка", description: err.message || "Не удалось отклонить пользователя", variant: "destructive" });
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteBlacklist = async (record) => {
    try {
      await base44.entities.Blacklist.delete(record.id);
      setBlacklist((prev) => prev.filter((x) => x.id !== record.id));
      toast({ title: "Запись удалена", description: record.email });
    } catch (err) {
      toast({ title: "Ошибка", description: err.message, variant: "destructive" });
    }
  };

  const handleAllowBlacklist = async (record) => {
    try {
      await base44.entities.Blacklist.delete(record.id);
      setBlacklist((prev) => prev.filter((x) => x.id !== record.id));
      toast({ title: "Доступ разрешён", description: `${record.email} может зарегистрироваться` });
    } catch (err) {
      toast({ title: "Ошибка", description: err.message, variant: "destructive" });
    }
  };

  const filtered = users.filter((u) => {
    const q = search.toLowerCase();
    return (
      u.email?.toLowerCase().includes(q) ||
      u.first_name?.toLowerCase().includes(q) ||
      u.last_name?.toLowerCase().includes(q) ||
      u.phone?.toLowerCase().includes(q)
    );
  });

  const pendingCount = users.filter((u) => !u.access_confirmed && u.role !== "admin").length;

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-8">
      <div className="max-w-5xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <Button variant="outline" size="icon" onClick={() => navigate("/")}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <h1 className="text-2xl font-bold">Управление доступом</h1>
          </div>
          {pendingCount > 0 && tab === "users" && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-100 text-amber-800 text-sm font-medium">
              <Clock className="w-4 h-4" />
              Ожидают: {pendingCount}
            </span>
          )}
        </div>

        <div className="flex gap-2 mb-4">
          <Button
            variant={tab === "users" ? "default" : "outline"}
            size="sm"
            onClick={() => setTab("users")}
          >
            Пользователи
          </Button>
          <Button
            variant={tab === "blacklist" ? "default" : "outline"}
            size="sm"
            onClick={() => setTab("blacklist")}
            className="gap-1.5"
          >
            <Ban className="w-4 h-4" />
            Чёрный список
            {blacklist.length > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded text-xs bg-destructive text-destructive-foreground">
                {blacklist.length}
              </span>
            )}
          </Button>
        </div>

        {tab === "users" ? (
          <>
            <div className="relative mb-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Поиск по имени, email, телефону..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10"
              />
            </div>

            {loading ? (
              <div className="flex justify-center py-20">
                <Loader2 className="w-8 h-8 animate-spin text-slate-400" />
              </div>
            ) : filtered.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center text-muted-foreground">
                  Пользователи не найдены
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3">
                {filtered.map((u) => (
                  <Card key={u.id} className={u.access_confirmed ? "" : "border-amber-200 bg-amber-50/30"}>
                    <CardContent className="flex items-center gap-4 py-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-medium truncate">
                            {[u.last_name, u.first_name].filter(Boolean).join(" ") || u.email || "Без имени"}
                          </span>
                          {u.role === "admin" && (
                            <span className="px-2 py-0.5 rounded text-xs font-medium bg-slate-900 text-white">ADMIN</span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                          {u.email && (
                            <span className="inline-flex items-center gap-1">
                              <Mail className="w-3.5 h-3.5" />
                              {u.email}
                            </span>
                          )}
                          {u.phone && <span>{u.phone}</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {u.access_confirmed ? (
                          <span className="inline-flex items-center gap-1 text-sm text-green-600 font-medium">
                            <CheckCircle2 className="w-4 h-4" />
                            <span className="hidden sm:inline">Подтверждён</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-sm text-amber-600 font-medium">
                            <Clock className="w-4 h-4" />
                            <span className="hidden sm:inline">Ожидает</span>
                          </span>
                        )}
                        {u.role !== "admin" && (
                          <>
                            <label className="flex items-center gap-2 cursor-pointer pl-2">
                              <Checkbox
                                checked={!!u.access_confirmed}
                                disabled={updatingId === u.id}
                                onCheckedChange={() => toggleAccess(u)}
                              />
                              <span className="text-sm text-muted-foreground hidden md:inline">Доступ</span>
                            </label>
                            {!u.access_confirmed && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-destructive hover:text-destructive"
                                disabled={updatingId === u.id}
                                onClick={() => handleReject(u)}
                              >
                                <XCircle className="w-4 h-4" />
                                <span className="hidden sm:inline">Отклонить</span>
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={updatingId === u.id}
                              onClick={() => setPermsUser({ id: u.id, email: u.email })}
                              title="Настроить разрешения"
                            >
                              <Settings className="w-4 h-4" />
                              <span className="hidden sm:inline">Разрешения</span>
                            </Button>
                          </>
                        )}
                        {updatingId === u.id && <Loader2 className="w-4 h-4 animate-spin text-slate-400" />}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </>
        ) : (
          <div>
            {blacklist.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center text-muted-foreground">
                  <Shield className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  Чёрный список пуст
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3">
                {blacklist.map((record) => (
                  <Card key={record.id} className={record.attempts >= 5 ? "border-red-200 bg-red-50/30" : ""}>
                    <CardContent className="flex items-center gap-4 py-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <Ban className="w-4 h-4 text-destructive" />
                          <span className="font-medium truncate">{record.email}</span>
                          {record.attempts >= 5 && (
                            <span className="px-2 py-0.5 rounded text-xs font-medium bg-red-600 text-white">БЛОКИРОВАН</span>
                          )}
                        </div>
                        <div className="text-sm text-muted-foreground">
                          Отказов: {record.attempts}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleAllowBlacklist(record)}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span className="hidden sm:inline">Разрешить</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-destructive hover:text-destructive"
                          onClick={() => handleDeleteBlacklist(record)}
                        >
                          <Trash2 className="w-4 h-4" />
                          <span className="hidden sm:inline">Удалить</span>
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      <PermissionsDialog
        open={!!permsUser}
        onOpenChange={(v) => { if (!v) setPermsUser(null); }}
        userId={permsUser?.id}
        userEmail={permsUser?.email}
      />
    </div>
  );
}