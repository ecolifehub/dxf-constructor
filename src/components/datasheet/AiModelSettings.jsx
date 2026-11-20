import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { appUrl } from "@/lib/appUrl";
import { tr } from "@/lib/i18n";

// Только для администратора: адрес, ключ и модель AI. Сервер проверяет их и записывает
// в секреты Worker-а Cloudflare (AI_BASE_URL, AI_API_KEY, AI_MODEL); ключ обратно не отдаётся.
const ERRORS = {
  forbidden: "Доступно только администратору.",
  not_configured: "Укажите адрес, ключ и модель.",
  bad_url: "Неверный адрес: нужен https://…",
  bad_key: "Ключ содержит недопустимые символы (пробелы, переносы строк).",
  bad_model: "Неверное имя модели: только латиница, цифры и . _ : / @ -",
  key_required_for_new_host: "Для нового адреса введите ключ: старый ключ не отправляется на другой сервер.",
  auth_failed: "Сервис отклонил ключ (401/403).",
  upstream_error: "Сервис вернул ошибку: проверьте адрес и имя модели.",
  upstream_rate_limited: "Лимит запросов провайдера, повторите позже.",
  empty_reply: "Модель вернула пустой ответ.",
  timeout: "Сервис не ответил вовремя.",
  network_error: "Нет связи с сервисом.",
  not_supported: "Список моделей для этого адреса недоступен — введите имя вручную.",
  store_not_configured: "Сохранение в Cloudflare не настроено: добавьте секрет CF_API_TOKEN в этот Worker.",
  store_auth_failed: "Cloudflare отклонил токен CF_API_TOKEN (нужно право Workers Scripts: Edit).",
  store_error: "Cloudflare не принял изменения. Подробности — в логах Worker-а.",
  store_network_error: "Нет связи с Cloudflare API.",
};
const errorText = (code) => tr(ERRORS[code] || "Ошибка: {0}", code);

async function request(path, method = "GET", body) {
  const res = await fetch(appUrl(path), {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, data };
}

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export default function AiModelSettings() {
  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState({ baseUrl: "", apiKey: "", model: "" });
  const [models, setModels] = useState([]);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState(null);

  const load = async () => {
    const { ok, data } = await request("/api/ai/config");
    if (!ok) {
      setMessage({ error: true, text: errorText(data.error || "network_error") });
      return null;
    }
    setSettings(data);
    return data;
  };

  useEffect(() => {
    load().then((data) => data && setForm({ baseUrl: data.baseUrl, apiKey: "", model: data.model }));
  }, []);

  const set = (key) => (e) => {
    setForm((prev) => ({ ...prev, [key]: e.target.value }));
    setMessage(null);
  };

  const run = async (name, action) => {
    setBusy(name);
    setMessage(null);
    try {
      await action();
    } catch {
      setMessage({ error: true, text: errorText("network_error") });
    } finally {
      setBusy("");
    }
  };

  const loadModels = () => run("models", async () => {
    const { data } = await request("/api/ai/models", "POST", form);
    if (data.models?.length) {
      setModels(data.models);
      setMessage({ text: tr("Найдено моделей: {0}. Выберите в поле «Модель».", data.models.length) });
    } else {
      setMessage({ error: true, text: data.error ? errorText(data.error) : tr("Сервис не вернул список моделей (код {0}).", data.status ?? "—") });
    }
  });

  const test = () => run("test", async () => {
    const { data } = await request("/api/ai/test", "POST", form);
    if (data.ok) setMessage({ text: tr("Модель отвечает ({0} с).", (data.ms / 1000).toFixed(1)) });
    else setMessage({ error: true, text: errorText(data.error) });
  });

  // После записи Cloudflare выкладывает новую версию Worker-а за несколько секунд:
  // ждём, пока статус покажет новую модель.
  const save = () => run("save", async () => {
    const { ok, data } = await request("/api/ai/config", "PUT", form);
    if (!ok) {
      setMessage({ error: true, text: errorText(data.error) });
      return;
    }
    if (!data.saved?.length) {
      setMessage({ text: tr("Изменений нет.") });
      return;
    }
    setMessage({ text: tr("Сохранено: {0}. Применяется…", data.saved.join(", ")) });
    let fresh = null;
    for (let i = 0; i < 15; i++) {
      fresh = await load();
      if (fresh && fresh.model === form.model.trim() && fresh.baseUrl === form.baseUrl.trim()) break;
      await sleep(2000);
    }
    setForm((prev) => ({ ...prev, apiKey: "" }));
    const where = data.store === "cloudflare" ? tr("в Cloudflare (секреты Worker-а {0})", fresh?.store?.target || "") : tr("в файл data/ai.env");
    setMessage({ text: tr("Сохранено {0}: {1}.", where, data.saved.join(", ")) });
  });

  if (!settings) {
    return <div className="text-xs text-zinc-500">{message ? <span className="text-red-600">{message.text}</span> : tr("Загрузка…")}</div>;
  }

  const store = settings.store || {};
  return (
    <div className="space-y-2.5" data-testid="ai-model-settings">
      <div className="text-xs text-zinc-600">
        {settings.configured
          ? tr("Сейчас: {0} · {1}", settings.model, settings.host)
          : tr("AI не настроен ({0}).", settings.error)}
      </div>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-zinc-700">{tr("Адрес (Base URL)")}</span>
        <Input value={form.baseUrl} onChange={set("baseUrl")} placeholder="https://bedrock-runtime.us-east-1.amazonaws.com" spellCheck={false} autoComplete="off" />
      </label>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-zinc-700">{tr("Ключ API")}</span>
        <Input
          type="password"
          value={form.apiKey}
          onChange={set("apiKey")}
          placeholder={settings.keySet ? tr("Оставить текущий {0}", settings.keyHint || "") : tr("Ключ не задан")}
          autoComplete="new-password"
        />
      </label>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-zinc-700">{tr("Модель")}</span>
        <div className="flex gap-1.5">
          <Input value={form.model} onChange={set("model")} list="ai-model-list" placeholder="us.moonshotai.kimi-k3.1" spellCheck={false} autoComplete="off" />
          <Button type="button" size="sm" variant="outline" className="h-9 shrink-0" disabled={Boolean(busy)} onClick={loadModels}>
            {busy === "models" ? "…" : tr("Список")}
          </Button>
        </div>
        <datalist id="ai-model-list">
          {models.map((id) => <option key={id} value={id} />)}
        </datalist>
      </label>
      <div className="flex gap-2 pt-1">
        <Button type="button" size="sm" variant="outline" disabled={Boolean(busy)} onClick={test}>
          {busy === "test" ? tr("Проверка…") : tr("Проверить")}
        </Button>
        <Button type="button" size="sm" disabled={Boolean(busy) || !store.ready} onClick={save}>
          {busy === "save" ? tr("Сохранение…") : tr("Сохранить")}
        </Button>
      </div>
      {message && <div className={`text-xs ${message.error ? "text-red-600" : "text-emerald-700"}`} role="status">{message.text}</div>}
      <div className="text-[11px] text-zinc-500">
        {store.kind === "cloudflare" && store.ready && tr("Сохраняется в секреты Cloudflare Worker-а «{0}».", store.target)}
        {store.kind === "cloudflare" && !store.ready && <span className="text-amber-700">{errorText("store_not_configured")}</span>}
        {store.kind === "file" && tr("Сохраняется в файл data/ai.env.")}
      </div>
    </div>
  );
}
