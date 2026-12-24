// Mindmap-in ümumi axtarışı və «layihəyə çertyoj bağla» pəncərəsi üçün kitab siyahısı.
// Sorğu işçinin brauzerindən, Mindmap-in 15 dəqiqəlik bileti ilə gəlir; biletin kimə aid olduğunu Mindmap təsdiqləyir (sso.check).
// Cookie oxunmur: başqa sayt işçinin DXF sessiyasından istifadə edə bilməz. Kitabları DXF-də olduğu kimi hər işçi görür.
//   POST /dxf/api/hub { ticket, op: 'search', q } → { items: [{ kind, id, title, sub, path }] }; boş q — son kitablar

const MAX_BODY = 4096;
const TICKET = /^[A-Za-z0-9_-]{20,1000}\.[A-Za-z0-9_-]{43}$/;
const LIMIT = 30;

/** Axtarış üçün: «Gənclik» = «genclik», «Витрина» = «витрина». */
const fold = (value) => String(value || '').toLocaleLowerCase('az').replace(/ə/g, 'e').replace(/ı/g, 'i').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');

export function createHub({ sso, storage }) {
  // Cookie-dəki biletdən fərqli olaraq bu bilet imzalı sessiyadan gəlmir: Mindmap təsdiqləməyibsə qəbul olunmur.
  const confirmed = async (ticket) => {
    const access = await sso.check(ticket);
    return access.ok && typeof access.admin === 'boolean';
  };

  async function handle({ method, headers, body }) {
    const reply = (status, data) => new Response(JSON.stringify(data), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': sso.mindmap, Vary: 'Origin' },
    });
    if (method !== 'POST') return reply(405, { ok: false, error: 'method_not_allowed' });
    if (headers.get('origin') !== sso.mindmap) return reply(403, { ok: false, error: 'forbidden' });
    let input = null;
    try {
      if (body.length <= MAX_BODY) input = JSON.parse(body.toString('utf8'));
    } catch { /* aşağıda cavablanır */ }
    if (input?.op !== 'search' || typeof input.q !== 'string' || input.q.length > 100) return reply(400, { ok: false, error: 'bad_request' });
    if (typeof input.ticket !== 'string' || !TICKET.test(input.ticket) || !await confirmed(input.ticket)) return reply(401, { ok: false, error: 'invalid_ticket' });

    const words = fold(input.q).split(/\s+/).filter(Boolean);
    const items = (await storage.bookNames()).filter((b) => words.every((w) => fold(b.name).includes(w))).slice(0, LIMIT)
      .map((b) => ({ kind: 'book', id: b.id, title: b.name, sub: b.updated.slice(0, 10).split('-').reverse().join('.'), path: `/?book=${encodeURIComponent(b.id)}` }));
    return reply(200, { ok: true, items });
  }
  return { handle };
}
