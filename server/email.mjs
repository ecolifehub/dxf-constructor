// E-poçt göndərişi: Resend API (https://resend.com). Secret-lər: RESEND_API_KEY və
// EMAIL_FROM (məs. "Ecolife DXF <dxf@ecolife.az>", domen Resend-də təsdiqlənməlidir).
// Qurulmayıbsa status "configured: false" qaytarır və interfeys göndərişi bağlayır.

const MAX_RECIPIENTS = 10;
const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;
const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[A-Za-z]{2,}$/;
const FILE = /^[^\\/:*?"<>|\u0000-\u001f]{1,120}\.(pdf|dxf|plt|xlsx|json)$/i;

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function createEmail(env = {}, fetchImpl = fetch) {
  const configured = Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);

  async function send(input, user) {
    const to = Array.isArray(input?.to) ? [...new Set(input.to.map((e) => String(e).trim()))] : [];
    if (!to.length || to.length > MAX_RECIPIENTS || !to.every((e) => EMAIL.test(e))) return json(400, { error: 'bad_recipients' });
    // Boş başlıq — susmaya görə (interfeys adətən özü doldurur).
    const subject = String(input.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200) || 'DXF Konstruktor';
    const files = Array.isArray(input.attachments) ? input.attachments : [];
    let size = 0;
    for (const f of files) {
      if (!f || !FILE.test(String(f.filename || '')) || typeof f.content !== 'string' || !/^[A-Za-z0-9+/=]*$/.test(f.content)) return json(400, { error: 'bad_attachment' });
      size += f.content.length * 0.75;
    }
    if (size > MAX_ATTACHMENT_BYTES) return json(413, { error: 'too_large' });
    const note = String(input.text || '').slice(0, 2000);
    const body = note || subject;
    const html = `<p style="white-space:pre-wrap">${escapeHtml(body)}</p><p style="color:#666">DXF Konstruktor · ${escapeHtml(user.username)}</p>`;
    const text = `${body}\n\nDXF Konstruktor · ${user.username}`;

    const results = [];
    // Hər ünvana ayrıca məktub: alıcılar bir-birinin ünvanını görmür.
    for (const address of to) {
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env.EMAIL_FROM, to: [address], subject, html, text, attachments: files.map((f) => ({ filename: f.filename, content: f.content })) }),
      });
      if (!res.ok) console.error(`E-poçt göndərilmədi: ${res.status}`);
      results.push({ to: address, ok: res.ok });
    }
    const sent = results.filter((r) => r.ok).length;
    return json(sent ? 200 : 502, { sent, total: to.length, failed: results.filter((r) => !r.ok).map((r) => r.to) });
  }

  async function handle({ method, pathname, body, user }) {
    if (pathname === '/api/email/status' && method === 'GET') return json(200, { configured });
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

  return { handle, configured };
}
