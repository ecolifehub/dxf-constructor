// AI köməkçi: OpenAI-uyğun endpoint-ə serverdən sorğu göndərir.
// Açar yalnız data\ai.env faylındadır: brauzerə, cavaba və loglara düşmür.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SYSTEM_PROMPT } from './aiPrompt.mjs';
import { appPath } from './auth.mjs';

const TIMEOUT_MS = 90_000;
const MAX_BODY_BYTES = 256 * 1024;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const MAX_OUTPUT_TOKENS = 8192;
const MAX_MESSAGES = 20;
const MAX_MESSAGE_CHARS = 4000;
const MAX_CONTEXT_CHARS = 30_000;
const MAX_OPTIONS = 5;
const MAX_OPTION_CHARS = 120;
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 20;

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
  if (!/^[\x21-\x7e]{1,512}$/.test(key)) return { error: 'bad_key' };
  if (!/^[A-Za-z0-9._:/@-]{1,120}$/.test(model)) return { error: 'bad_model' };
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
  return { endpoint: `${base}/chat/completions`, key, model };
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

function cleanMessages(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-MAX_MESSAGES)
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE_CHARS) }));
}

export function createAi({ dataDir } = {}) {
  const dir = dataDir || process.env.DXF_DATA_DIR || fileURLToPath(new URL('../data', import.meta.url));
  const envFile = path.join(dir, 'ai.env');
  mkdirSync(dir, { recursive: true });
  if (!existsSync(envFile)) writeFileSync(envFile, ENV_TEMPLATE, 'utf8');

  let cache = { mtimeMs: -1, config: { error: 'not_configured' } };
  function getConfig() {
    try {
      const { mtimeMs } = statSync(envFile);
      if (mtimeMs !== cache.mtimeMs) cache = { mtimeMs, config: buildConfig(parseEnv(readFileSync(envFile, 'utf8'))) };
    } catch {
      cache = { mtimeMs: -1, config: { error: 'not_configured' } };
    }
    return cache.config;
  }

  const usage = new Map();
  function allow(username) {
    const now = Date.now();
    const entry = usage.get(username) || { times: [], busy: false };
    entry.times = entry.times.filter((time) => now - time < RATE_WINDOW_MS);
    usage.set(username, entry);
    if (entry.busy || entry.times.length >= RATE_LIMIT) return null;
    entry.times.push(now);
    entry.busy = true;
    return entry;
  }

  function postModel(config, messages, extra) {
    return fetch(config.endpoint, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.key}` },
      body: JSON.stringify({ model: config.model, messages, temperature: 0.2, max_tokens: MAX_OUTPUT_TOKENS, ...extra }),
    });
  }

  async function callModel(config, messages) {
    let response = await postModel(config, messages, { response_format: { type: 'json_object' } });
    // Bəzi OpenAI-uyğun endpoint-lər response_format qəbul etmir.
    if (response.status === 400) response = await postModel(config, messages);
    const text = await response.text();
    if (!response.ok) {
      console.error(`AI endpoint cavabı: ${response.status}`);
      return { error: response.status === 401 || response.status === 403 ? 'auth_failed' : 'upstream_error' };
    }
    if (text.length > MAX_RESPONSE_BYTES) return { error: 'upstream_error' };
    let content = '';
    try {
      content = JSON.parse(text).choices?.[0]?.message?.content || '';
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
    if (!history.length || history.at(-1).role !== 'user') {
      sendJson(res, 400, { error: 'bad_request' });
      return;
    }
    const entry = allow(user.username);
    if (!entry) {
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
      if (result.error) sendJson(res, 502, { error: result.error });
      else sendJson(res, 200, parseModelReply(result.content));
    } catch (error) {
      console.error(`AI sorğusu alınmadı: ${error.name}`);
      sendJson(res, 502, { error: error.name === 'TimeoutError' ? 'timeout' : 'network_error' });
    } finally {
      entry.busy = false;
    }
  }

  // Sorğunu özü cavablayıbsa true qaytarır.
  async function handle(req, res, user) {
    const pathname = appPath(req.url);
    if (pathname === '/api/ai/status' && req.method === 'GET') {
      const config = getConfig();
      sendJson(res, 200, { configured: !config.error, error: config.error || null, model: config.model || null });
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
