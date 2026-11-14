// E-poçt göndərişi. Əsas yol — SMTP (Zoho): secret-lər SMTP_HOST, SMTP_PORT (465/587),
// SMTP_USER, SMTP_PASS, istəyə görə EMAIL_FROM (susmaya görə "DXF Konstruktor <SMTP_USER>").
// Ehtiyat yol — Resend API: RESEND_API_KEY və EMAIL_FROM (domen Resend-də təsdiqlənməlidir).
// Qurulmayıbsa status "configured: false" qaytarır və interfeys göndərişi bağlayır.
import { buildMessage, sendSmtp } from './smtp.mjs';

const MAX_RECIPIENTS = 10;
const MAX_ATTACHMENT_BYTES = 6 * 1024 * 1024;
const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[A-Za-z]{2,}$/;
const FILE = /^[^\\/:*?"<>|\u0000-\u001f]{1,120}\.(pdf|dxf|plt)$/i;

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function createEmail(env = {}, { fetch: fetchImpl = globalThis.fetch, connect } = {}) {
  const smtp = Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS && connect);
  const via = smtp ? 'smtp' : env.RESEND_API_KEY && env.EMAIL_FROM ? 'resend' : null;
  const configured = Boolean(via);
  // Diaqnostika: hansı SMTP secret-ləri çatmır (yalnız adlar, dəyərlər heç vaxt qaytarılmır).
  const missing = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'].filter((name) => !env[name]);
  if (!connect) missing.push('sockets');
  const from = env.EMAIL_FROM || (smtp ? `DXF Konstruktor <${env.SMTP_USER}>` : '');

  async function viaSmtp({ to, subject, html, files }) {
    const messages = to.map((address) => ({ to: address, data: buildMessage({ from, to: address, subject, html, attachments: files }) }));
    try {
      return await sendSmtp({ connect, host: env.SMTP_HOST, port: env.SMTP_PORT || 465, user: env.SMTP_USER, pass: env.SMTP_PASS, from, messages });
    } catch (error) {
      console.error(`E-poçt: SMTP xətası: ${error.message}`);
      return to.map((address) => ({ to: address, ok: false, reason: error.message }));
    }
  }

  async function viaResend({ to, subject, html, files }) {
    const results = [];
    for (const address of to) {
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env.EMAIL_FROM, to: [address], subject, html, attachments: files.map((f) => ({ filename: f.filename, content: f.content })) }),
      });
      if (!res.ok) console.error(`E-poçt göndərilmədi: ${res.status}`);
      results.push({ to: address, ok: res.ok, reason: res.ok ? undefined : `resend_${res.status}` });
    }
    return results;
  }

  async function send(input, user) {
    const to = Array.isArray(input?.to) ? [...new Set(input.to.map((e) => String(e).trim()))] : [];
    if (!to.length || to.length > MAX_RECIPIENTS || !to.every((e) => EMAIL.test(e))) return json(400, { error: 'bad_recipients' });
    const subject = String(input.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200);
    if (!subject) return json(400, { error: 'bad_subject' });
    const files = Array.isArray(input.attachments) ? input.attachments : [];
    let size = 0;
    for (const f of files) {
      if (!f || !FILE.test(String(f.filename || '')) || typeof f.content !== 'string' || !/^[A-Za-z0-9+/=]*$/.test(f.content)) return json(400, { error: 'bad_attachment' });
      size += f.content.length * 0.75;
    }
    if (size > MAX_ATTACHMENT_BYTES) return json(413, { error: 'too_large' });
    const note = String(input.text || '').slice(0, 2000);
    const html = `<p>${escapeHtml(note || subject)}</p><p style="color:#666">DXF Konstruktor · ${escapeHtml(user.username)}</p>`;

    // Hər ünvana ayrıca məktub: alıcılar bir-birinin ünvanını görmür.
    const results = await (via === 'smtp' ? viaSmtp : viaResend)({ to, subject, html, files });
    const sent = results.filter((r) => r.ok).length;
    const failed = results.filter((r) => !r.ok);
    // Xəta səbəbi (SMTP serverinin cavabı, parolsuz) interfeysdə göstərilir.
    const reason = failed.find((r) => r.reason)?.reason;
    return json(sent ? 200 : 502, { sent, total: to.length, failed: failed.map((r) => r.to), ...(reason ? { error: reason } : {}) });
  }

  async function handle({ method, pathname, body, user }) {
    if (pathname === '/api/email/status' && method === 'GET') return json(200, configured ? { configured, via } : { configured, missing });
    if (pathname !== '/api/email/send') return null;
    if (method !== 'POST') return json(405, { error: 'method_not_allowed' });
    if (!configured) return json(503, { error: 'not_configured' });
    let input;
    try {
      input = JSON.parse(body.toString('utf8'));
    } catch {
      return json(400, { error: 'bad_json' });
    }
    return send(input, user);
  }

  return { handle, configured, via };
}
