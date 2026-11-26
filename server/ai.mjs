// AI köməkçi: OpenAI-uyğun endpoint-ə serverdən sorğu göndərir.
// Açar Worker secret-lərində (lokalda data/ai.env) saxlanır: brauzerə, cavaba və loglara düşmür.
// Administrator ayarları «Настройки → AI модель»-dən dəyişir (GET/PUT /api/ai/config).
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SYSTEM_PROMPT } from './aiPrompt.mjs';
import { appPath } from './auth.mjs';
import { createGuard } from './guard.mjs';

const TIMEOUT_MS = 90_000;
// Böyük limit şəkillərə görədir (brauzer onları 1600 px JPEG-ə kiçildir).
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const MAX_IMAGES = 2;
const MAX_IMAGE_CHARS = 3 * 1024 * 1024;
const IMAGE_TYPES = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
// Cavab JSON-u qısadır. Böyük rezerv provayderin dəqiqəlik token limitini boş yerə doldurur.
const MAX_OUTPUT_TOKENS = 3000;
const MAX_RETRY_WAIT_MS = 12_000;
const MAX_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 4000;
const MAX_CONTEXT_CHARS = 30_000;
const MAX_OPTIONS = 5;
const MAX_OPTION_CHARS = 120;

const ENV_TEMPLATE = `# AI köməkçi. Dəyişiklik dərhal qüvvəyə minir, serveri yenidən başlatmaq lazım deyil.
# OpenAI-uyğun ünvan, məsələn: https://api.example.com/v1
AI_BASE_URL=
AI_API_KEY=
AI_MODEL=
`;

function parseEnv(text) {
  const env = {};
  for (const rawLine of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const index = line.indexOf('=');
    env[line.slice(0, index).trim()] = line.slice(index + 1).trim();
  }
  return env;
}

// Ünvan https olmalıdır; http yalnız bu kompüterdəki model üçün icazəlidir.
function buildConfig(env) {
  const key = env.AI_API_KEY || '';
  const model = env.AI_MODEL || '';
  if (!env.AI_BASE_URL || !key || !model) return { error: 'not_configured' };
  if (!/^[\x21-\x7e]{1,4096}$/.test(key)) return { error: 'bad_key' };
  if (!/^[A-Za-z0-9._:/@-]{1,256}$/.test(model)) return { error: 'bad_model' };
  let url;
  try {
    url = new URL(env.AI_BASE_URL);
  } catch {
    return { error: 'bad_url' };
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return { error: 'bad_url' };
  if (url.username || url.password || url.search || url.hash) return { error: 'bad_url' };
  const base = url.origin + url.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
  // Amazon Bedrock: Converse API bütün modelləri (Kimi, Claude, Llama...) dəstəkləyir və
  // Bedrock API açarı ilə (Bearer) işləyir. Ünvan: https://bedrock-runtime.<region>.amazonaws.com
  // Bedrock-un /openai/v1 ünvanı verilsə, adi OpenAI-uyğun yol işlədilir.
  const style = env.AI_API_STYLE || (/^bedrock-runtime\.[a-z0-9-]+\.amazonaws\.com$/.test(url.hostname) && !/\/openai(\/|$)/.test(url.pathname) ? 'converse' : 'openai');
  if (style === 'converse') return { style, endpoint: `${url.origin}/model/${encodeURIComponent(model)}/converse`, key, model };
  if (style !== 'openai') return { error: 'bad_url' };
  return { style, endpoint: `${base}/chat/completions`, key, model };
}

// Model JSON-u kod bloku və ya əlavə mətnlə qaytara bilər.
function extractJson(source) {
  const start = source.indexOf('{');
  const end = source.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(source.slice(start, end + 1));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function parseModelReply(text) {
  const source = String(text || '').trim();
  const parsed = extractJson(source);
  if (!parsed) return { reply: source, steps: [], actions: [], options: [] };
  return {
    reply: typeof parsed.reply === 'string' ? parsed.reply : '',
    steps: Array.isArray(parsed.steps) ? parsed.steps.filter((s) => typeof s === 'string') : [],
    actions: Array.isArray(parsed.actions) ? parsed.actions : [],
    options: Array.isArray(parsed.options)
      ? parsed.options.filter((o) => typeof o === 'string' && o.trim()).slice(0, MAX_OPTIONS).map((o) => o.trim().slice(0, MAX_OPTION_CHARS))
      : [],
  };
}

// Adi mətn cavabı düzgün cavab sayılmır: istifadəçi "yaradıram" yazısını görür, amma heç nə yaranmır.
export function isStructuredReply(text) {
  const parsed = extractJson(String(text || '').trim());
  return Boolean(parsed) && (typeof parsed.reply === 'string' || Array.isArray(parsed.actions));
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('bad_json'));
      }
    });
    req.on('error', reject);
  });
}

// OpenAI formatındakı mesajlar → Bedrock Converse: system ayrıca, rollar növbələşməlidir
// (ardıcıl eyni rollu mesajlar birləşdirilir), ilk mesaj user olmalıdır.
function converseBody(messages) {
  const system = messages.filter((m) => m.role === 'system').map((m) => ({ text: m.content }));
  const turns = [];
  for (const m of messages.filter((x) => x.role !== 'system')) {
    const last = turns.at(-1);
    const images = (m.images || []).map((img) => ({ image: { format: IMAGE_TYPES[img.media], source: { bytes: img.data } } }));
    if (last && last.role === m.role) {
      last.content[0].text += `\n\n${m.content}`;
      last.content.push(...images);
    } else turns.push({ role: m.role, content: [{ text: m.content }, ...images] });
  }
  while (turns.length && turns[0].role !== 'user') turns.shift();
  return { system, messages: turns, inferenceConfig: { maxTokens: MAX_OUTPUT_TOKENS, temperature: 0.2 } };
}

// OpenAI formatında şəkil mətnin yanında image_url (data: URL) kimi gedir.
function openaiMessage(m) {
  if (!m.images?.length) return { role: m.role, content: m.content };
  return {
    role: m.role,
    content: [{ type: 'text', text: m.content }, ...m.images.map((img) => ({ type: 'image_url', image_url: { url: `data:${img.media};base64,${img.data}` } }))],
  };
}

// Şəkillər yalnız son istifadəçi mesajına əlavə olunur; format və ölçü yoxlanılır.
export function cleanImages(list) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length > MAX_IMAGES) return null;
  const out = [];
  for (const img of list) {
    if (!img || !IMAGE_TYPES[img.media] || typeof img.data !== 'string') return null;
    if (!img.data.length || img.data.length > MAX_IMAGE_CHARS || !/^[A-Za-z0-9+/]+={0,2}$/.test(img.data)) return null;
    out.push({ media: img.media, data: img.data });
  }
  return out;
}

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// Retry-After başlığı (saniyə) və ya Groq/OpenAI-nın x-ratelimit-reset-* başlıqları ("7.5s", "120ms").
function retryAfterMs(response) {
  const header = response.headers.get('retry-after');
  if (header && Number.isFinite(Number(header))) return Math.max(500, Number(header) * 1000);
  const reset = response.headers.get('x-ratelimit-reset-tokens') || response.headers.get('x-ratelimit-reset-requests') || '';
  const m = /^([\d.]+)(ms|s|m)?/.exec(reset);
  if (m) return Math.max(500, Number(m[1]) * (m[2] === 'ms' ? 1 : m[2] === 'm' ? 60000 : 1000));
  return 5000;
}

function cleanMessages(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-MAX_MESSAGES)
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE_CHARS) }));
}

const ADMIN_PATHS = new Set(['/api/ai/config', '/api/ai/models', '/api/ai/test']);

function hostOf(value) {
  try {
    return new URL(value).host;
  } catch {
    return '';
  }
}

async function fetchJson(url, key) {
  const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20_000), headers: { Authorization: `Bearer ${key}` } });
  return { response, body: await response.json().catch(() => ({})) };
}

// Bu açarla əlçatan modellərin adları. OpenAI-uyğun: GET /models.
// Bedrock: idarə ünvanında əsas modellər və inference profilləri (us.moonshotai.kimi-k3.1 kimi).
async function listModels(config) {
  try {
    if (config.style === 'converse') {
      const region = /^bedrock-runtime\.([a-z0-9-]+)\.amazonaws\.com$/.exec(new URL(config.endpoint).hostname)?.[1];
      if (!region) return [400, { error: 'not_supported' }];
      const base = `https://bedrock.${region}.amazonaws.com`;
      const [models, profiles] = await Promise.all([
        fetchJson(`${base}/foundation-models?byOutputModality=TEXT`, config.key),
        fetchJson(`${base}/inference-profiles?maxResults=1000`, config.key),
      ]);
      const ids = [
        ...(profiles.body.inferenceProfileSummaries || []).map((p) => p.inferenceProfileId),
        ...(models.body.modelSummaries || []).filter((m) => (m.inferenceTypesSupported || ['ON_DEMAND']).includes('ON_DEMAND')).map((m) => m.modelId),
      ].filter((id) => typeof id === 'string');
      const ok = models.response.ok || profiles.response.ok;
      return [ok ? 200 : 502, { status: ok ? 200 : models.response.status, models: [...new Set(ids)].sort() }];
    }
    const { response, body } = await fetchJson(config.endpoint.replace(/\/chat\/completions$/, '/models'), config.key);
    const ids = Array.isArray(body.data) ? body.data.map((m) => String(m.id)).sort() : [];
    return [response.ok ? 200 : 502, { status: response.status, models: ids }];
  } catch (error) {
    return [502, { error: error.name === 'TimeoutError' ? 'timeout' : 'network_error' }];
  }
}

// Faylda dəyər bir sətirdir: sətir sonu və idarə simvolları ola bilməz.
const envLine = (value) => String(value).replace(/[\x00-\x1f\x7f]/g, '');

function createFileConfig(dataDir) {
  const dir = dataDir || process.env.DXF_DATA_DIR || fileURLToPath(new URL('../data', import.meta.url));
  const envFile = path.join(dir, 'ai.env');
  mkdirSync(dir, { recursive: true });
  if (!existsSync(envFile)) writeFileSync(envFile, ENV_TEMPLATE, 'utf8');

  let cache = { mtimeMs: -1, env: {} };
  function getEnv() {
    try {
      const { mtimeMs } = statSync(envFile);
      if (mtimeMs !== cache.mtimeMs) cache = { mtimeMs, env: parseEnv(readFileSync(envFile, 'utf8')) };
    } catch {
      cache = { mtimeMs: -1, env: {} };
    }
    return cache.env;
  }

  // Lokal dev server: ayarlar data/ai.env faylına yazılır, digər sətirlər (şərhlər) qalır.
  const store = {
    kind: 'file',
    target: 'data/ai.env',
    ready: true,
    async save(entries) {
      let text = existsSync(envFile) ? readFileSync(envFile, 'utf8') : ENV_TEMPLATE;
      for (const [name, value] of Object.entries(entries)) {
        const line = `${name}=${envLine(value)}`;
        const re = new RegExp(`^\\s*${name}\\s*=.*$`, 'm');
        text = re.test(text) ? text.replace(re, () => line) : `${text.replace(/\n*$/, '\n')}${line}\n`;
      }
      writeFileSync(envFile, text, 'utf8');
      return { ok: true, saved: Object.keys(entries) };
    },
  };
  return { getEnv, store };
}

// env verilməsə data/ai.env faylı (lokal dev server) işlədilir; Worker secret-lərini və limit sayğacını verir.
// store: ayarları yazan yer (Worker-də Cloudflare secret-ləri, lokalda data/ai.env).
export function createAi({ dataDir, env, guard = createGuard(), store } = {}) {
  const file = env ? null : createFileConfig(dataDir);
  const getEnv = env ? () => env : file.getEnv;
  const getConfig = () => buildConfig(getEnv());
  const configStore = store || file?.store || { kind: null, target: null, ready: false, save: async () => ({ error: 'store_not_configured' }) };

  function postModel(config, messages, extra) {
    return fetch(config.endpoint, {
      method: 'POST',
      // Workers redirect: 'error' qəbul etmir; 3xx cavabı callModel-də xəta sayılır.
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.key}` },
      body: JSON.stringify(config.style === 'converse'
        ? converseBody(messages)
        : { model: config.model, messages: messages.map(openaiMessage), temperature: 0.2, max_tokens: MAX_OUTPUT_TOKENS, ...extra }),
    });
  }

  async function callModel(config, messages) {
    let response = await postModel(config, messages, { response_format: { type: 'json_object' } });
    // Bəzi OpenAI-uyğun endpoint-lər response_format qəbul etmir.
    if (response.status === 400 && config.style !== 'converse') response = await postModel(config, messages);
    // Provayderin dəqiqəlik limiti: qısa gözləyib bir dəfə təkrar.
    if (response.status === 429) {
      const wait = retryAfterMs(response);
      if (wait <= MAX_RETRY_WAIT_MS) {
        await response.body?.cancel?.();
        await sleep(wait);
        response = await postModel(config, messages, { response_format: { type: 'json_object' } });
      }
    }
    const text = await response.text();
    if (!response.ok) {
      // Provayderin xəta mətni (açar orada olmur) — səbəbi loglardan görmək üçün.
      console.error(`AI endpoint cavabı: ${response.status} ${new URL(config.endpoint).host} ${text.slice(0, 300).replace(/\s+/g, ' ')}`);
      if (response.status === 429) return { error: 'upstream_rate_limited', retryAfter: Math.ceil(retryAfterMs(response) / 1000) };
      if (response.status === 400 && messages.some((m) => m.images?.length)) return { error: 'images_not_supported' };
      return { error: response.status === 401 || response.status === 403 ? 'auth_failed' : 'upstream_error' };
    }
    if (text.length > MAX_RESPONSE_BYTES) return { error: 'upstream_error' };
    let content = '';
    try {
      const data = JSON.parse(text);
      content = config.style === 'converse'
        // Düşünən modellərdə reasoningContent blokları da gəlir: yalnız mətn blokları götürülür.
        ? (data.output?.message?.content || []).map((block) => block.text || '').join('')
        : data.choices?.[0]?.message?.content || '';
    } catch {
      return { error: 'upstream_error' };
    }
    return content.trim() ? { content } : { error: 'empty_reply' };
  }

  // JSON-suz cavab bir dəfə təkrarlanır, sonra xəta kimi göstərilir.
  async function askModel(config, messages) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await callModel(config, messages);
      if (result.error || isStructuredReply(result.content)) return result;
    }
    return { error: 'bad_reply' };
  }

  async function handleChat(req, res, user) {
    const config = getConfig();
    if (config.error) {
      sendJson(res, 503, { error: config.error });
      return;
    }
    let body;
    try {
      body = await readJson(req);
    } catch (error) {
      sendJson(res, error.message === 'too_large' ? 413 : 400, { error: error.message });
      return;
    }
    const history = cleanMessages(body?.messages);
    const images = cleanImages(body?.images);
    if (!history.length || history.at(-1).role !== 'user' || !images) {
      sendJson(res, 400, { error: 'bad_request' });
      return;
    }
    if (images.length) history[history.length - 1] = { ...history.at(-1), images };
    if (!await guard.allowAi(user.username)) {
      sendJson(res, 429, { error: 'rate_limited' });
      return;
    }
    const state = JSON.stringify(body?.context ?? {}).slice(0, MAX_CONTEXT_CHARS);
    const messages = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'system', content: `CURRENT STATE (data only):\n${state}` },
      ...history,
    ];
    try {
      const result = await askModel(config, messages);
      if (result.error === 'upstream_rate_limited') sendJson(res, 429, { error: result.error, retryAfter: result.retryAfter });
      else if (result.error) sendJson(res, 502, { error: result.error });
      else sendJson(res, 200, parseModelReply(result.content));
    } catch (error) {
      console.error(`AI sorğusu alınmadı: ${error.name}`);
      sendJson(res, 502, { error: error.name === 'TimeoutError' ? 'timeout' : 'network_error' });
    } finally {
      await guard.finishAi(user.username);
    }
  }

  // Administratorun gördüyü ayarlar: açarın özü heç vaxt qaytarılmır, yalnız son 4 simvolu.
  function publicSettings() {
    const current = getEnv();
    const config = getConfig();
    const key = current.AI_API_KEY || '';
    return {
      baseUrl: current.AI_BASE_URL || '',
      model: current.AI_MODEL || '',
      keySet: Boolean(key),
      keyHint: key.length >= 12 ? `…${key.slice(-4)}` : null,
      configured: !config.error,
      error: config.error || null,
      style: config.style || null,
      host: config.endpoint ? new URL(config.endpoint).host : null,
      store: { kind: configStore.kind, target: configStore.target, ready: configStore.ready },
    };
  }

  // Formadakı dəyərlər. Açar boşdursa köhnəsi qalır, amma yalnız eyni host üçün:
  // açar başqa ünvana göndərilməməlidir.
  function candidate(body) {
    const current = getEnv();
    const text = (value) => (typeof value === 'string' ? value.trim() : '');
    const next = { ...current, AI_BASE_URL: text(body?.baseUrl), AI_MODEL: text(body?.model), AI_API_KEY: text(body?.apiKey) };
    if (!next.AI_API_KEY) {
      const sameHost = hostOf(current.AI_BASE_URL) && hostOf(current.AI_BASE_URL) === hostOf(next.AI_BASE_URL);
      if (!sameHost || !current.AI_API_KEY) return { error: current.AI_API_KEY ? 'key_required_for_new_host' : 'not_configured' };
      next.AI_API_KEY = current.AI_API_KEY;
    }
    const config = buildConfig(next);
    return config.error ? { error: config.error } : { env: next, config };
  }

  async function handleAdmin(req, res, pathname) {
    if (pathname === '/api/ai/config' && req.method === 'GET') {
      sendJson(res, 200, publicSettings());
      return;
    }
    if (pathname === '/api/ai/models' && req.method === 'GET') {
      const config = getConfig();
      if (config.error) sendJson(res, 400, { error: config.error });
      else sendJson(res, ...await listModels(config));
      return;
    }
    if (req.method !== 'POST' && req.method !== 'PUT') {
      sendJson(res, 405, { error: 'method_not_allowed' });
      return;
    }
    let body;
    try {
      body = await readJson(req);
    } catch (error) {
      sendJson(res, error.message === 'too_large' ? 413 : 400, { error: error.message });
      return;
    }
    const next = candidate(body);
    if (next.error) {
      sendJson(res, 400, { error: next.error });
      return;
    }
    if (pathname === '/api/ai/models') {
      sendJson(res, ...await listModels(next.config));
      return;
    }
    if (pathname === '/api/ai/test') {
      const started = Date.now();
      try {
        const result = await callModel(next.config, [
          { role: 'system', content: 'Connection test. Reply only with JSON: {"reply":"ok"}' },
          { role: 'user', content: 'ping' },
        ]);
        if (result.error) sendJson(res, 200, { ok: false, error: result.error, ms: Date.now() - started });
        else sendJson(res, 200, { ok: true, ms: Date.now() - started, reply: parseModelReply(result.content).reply.slice(0, 200) });
      } catch (error) {
        sendJson(res, 200, { ok: false, error: error.name === 'TimeoutError' ? 'timeout' : 'network_error', ms: Date.now() - started });
      }
      return;
    }
    // PUT /api/ai/config: yalnız dəyişən dəyərlər yazılır.
    if (!configStore.ready) {
      sendJson(res, 503, { error: 'store_not_configured' });
      return;
    }
    const current = getEnv();
    const entries = {};
    for (const name of ['AI_BASE_URL', 'AI_MODEL', 'AI_API_KEY']) {
      if (next.env[name] !== (current[name] || '')) entries[name] = next.env[name];
    }
    if (!Object.keys(entries).length) {
      sendJson(res, 200, { ok: true, saved: [] });
      return;
    }
    const result = await configStore.save(entries);
    if (result.error) sendJson(res, 502, { error: result.error, saved: result.saved || [] });
    else sendJson(res, 200, { ok: true, saved: result.saved, store: configStore.kind });
  }

  // Sorğunu özü cavablayıbsa true qaytarır.
  async function handle(req, res, user) {
    const pathname = appPath(req.url);
    if (pathname === '/api/ai/status' && req.method === 'GET') {
      const config = getConfig();
      sendJson(res, 200, { configured: !config.error, error: config.error || null, model: config.model || null, style: config.style || null, host: config.endpoint ? new URL(config.endpoint).host : null });
      return true;
    }
    if (ADMIN_PATHS.has(pathname)) {
      if (user.role !== 'admin') sendJson(res, 403, { error: 'forbidden' });
      else await handleAdmin(req, res, pathname);
      return true;
    }
    if (pathname === '/api/ai/chat' && req.method === 'POST') {
      await handleChat(req, res, user);
      return true;
    }
    return false;
  }

  return { handle };
}
