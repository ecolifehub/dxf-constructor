// Sadə SMTP müştərisi (Cloudflare Worker TCP soketləri: `cloudflare:sockets` connect()).
// Port 465 — birbaşa TLS, 587 — STARTTLS. Giriş AUTH PLAIN ilədir (Zoho, Gmail və s.).
// `connect` kənardan verilir: Worker-də cloudflare:sockets, testlərdə saxta soket.

const CRLF = '\r\n';
const TIMEOUT_MS = 30000;

const b64 = (value) => Buffer.from(value, 'utf8').toString('base64');
const wrap = (text, width = 76) => text.replace(new RegExp(`(.{${width}})`, 'g'), `$1${CRLF}`).replace(/\r\n$/, '');
const isAscii = (value) => /^[\x20-\x7e]*$/.test(value);
// Başlıqda qeyri-ASCII mətn: RFC 2047 encoded-word.
const encodeWord = (value) => (isAscii(value) ? value : `=?UTF-8?B?${b64(value)}?=`);

// "Ad <a@b.az>" → { name, address }.
export function parseAddress(value) {
  const text = String(value || '').trim();
  const match = text.match(/^(.*)<([^<>]+)>$/);
  if (!match) return { name: '', address: text };
  return { name: match[1].trim().replace(/^"|"$/g, ''), address: match[2].trim() };
}

const formatAddress = ({ name, address }) => (name ? `${isAscii(name) ? `"${name.replace(/["\\]/g, '')}"` : encodeWord(name)} <${address}>` : address);

const MIME = { pdf: 'application/pdf', dxf: 'application/dxf', plt: 'application/vnd.hp-hpgl' };

// Bir alıcı üçün tam məktub (RFC 5322 + MIME), sətirlər CRLF ilə.
export function buildMessage({ from, to, subject, html, attachments = [], date = new Date(), id = crypto.randomUUID() }) {
  const sender = parseAddress(from);
  const boundary = `dxf-${id}`;
  const domain = sender.address.split('@')[1] || 'localhost';
  const lines = [
    `From: ${formatAddress(sender)}`,
    `To: ${to}`,
    `Subject: ${encodeWord(subject)}`,
    `Date: ${date.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${id}@${domain}>`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrap(b64(html)),
  ];
  for (const file of attachments) {
    const ext = file.filename.split('.').pop().toLowerCase();
    const encoded = encodeURIComponent(file.filename).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
    lines.push(
      `--${boundary}`,
      `Content-Type: ${MIME[ext] || 'application/octet-stream'}; name="${encodeWord(file.filename)}"`,
      `Content-Disposition: attachment; filename="${encodeWord(file.filename)}"; filename*=UTF-8''${encoded}`,
      'Content-Transfer-Encoding: base64',
      '',
      wrap(file.content.replace(/\s+/g, '')),
    );
  }
  lines.push(`--${boundary}--`, '');
  return lines.join(CRLF);
}

// Soketdən SMTP cavablarını oxuyur: "250-..." davam, "250 ..." son sətir.
function replyReader(readable) {
  const reader = readable.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  return {
    async read() {
      const lines = [];
      for (;;) {
        const end = buffer.indexOf('\n');
        if (end >= 0) {
          const line = buffer.slice(0, end).replace(/\r$/, '');
          buffer = buffer.slice(end + 1);
          lines.push(line);
          if (/^\d{3}(?: |$)/.test(line)) return { code: Number(line.slice(0, 3)), text: lines.join('\n') };
          continue;
        }
        const { value, done } = await reader.read();
        if (done) throw new Error('smtp_closed');
        buffer += decoder.decode(value, { stream: true });
      }
    },
    release: () => reader.releaseLock(),
  };
}

class SmtpError extends Error {
  constructor(stage, reply) {
    super(`smtp_${stage}: ${String(reply?.text || '').replace(/\s+/g, ' ').slice(0, 200)}`);
    this.code = reply?.code;
  }
}

function session(socket) {
  const encoder = new TextEncoder();
  let replies = replyReader(socket.readable);
  let writer = socket.writable.getWriter();
  return {
    async command(line, stage, ok = [250]) {
      if (line !== null) await writer.write(encoder.encode(line + CRLF));
      const reply = await replies.read();
      if (!ok.includes(reply.code)) throw new SmtpError(stage, reply);
      return reply;
    },
    async raw(text) {
      await writer.write(encoder.encode(text));
    },
    // STARTTLS: köhnə axınlar buraxılır, şifrəli soketdə yenidən açılır.
    upgrade() {
      replies.release();
      writer.releaseLock();
      socket = socket.startTls();
      replies = replyReader(socket.readable);
      writer = socket.writable.getWriter();
    },
    close: () => {
      try { socket.close(); } catch { /* artıq bağlıdır */ }
    },
  };
}

// Bir bağlantıda bir neçə məktub; hər alıcının nəticəsi ayrıca qaytarılır.
// messages: [{ to, data }] (data — buildMessage nəticəsi).
export async function sendSmtp({ connect, host, port = 465, user, pass, from, messages, timeoutMs = TIMEOUT_MS }) {
  const implicitTls = Number(port) === 465;
  const socket = connect({ hostname: host, port: Number(port) }, { secureTransport: implicitTls ? 'on' : 'starttls', allowHalfOpen: false });
  const smtp = session(socket);
  const envelopeFrom = parseAddress(from).address;
  const helo = envelopeFrom.split('@')[1] || 'localhost';
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('smtp_timeout')), timeoutMs); });

  const run = async () => {
    await smtp.command(null, 'greeting', [220]);
    await smtp.command(`EHLO ${helo}`, 'ehlo');
    if (!implicitTls) {
      await smtp.command('STARTTLS', 'starttls', [220]);
      smtp.upgrade();
      await smtp.command(`EHLO ${helo}`, 'ehlo');
    }
    await smtp.command(`AUTH PLAIN ${b64(`\u0000${user}\u0000${pass}`)}`, 'auth', [235]);
    const results = [];
    for (const message of messages) {
      try {
        await smtp.command(`MAIL FROM:<${envelopeFrom}>`, 'mail_from');
        await smtp.command(`RCPT TO:<${message.to}>`, 'rcpt', [250, 251]);
        await smtp.command('DATA', 'data', [354]);
        // Nöqtə ilə başlayan sətir ikiqat nöqtə ilə (RFC 5321 4.5.2).
        const body = message.data.replace(/\r?\n/g, CRLF).replace(/^\./gm, '..');
        await smtp.raw(body.endsWith(CRLF) ? body : body + CRLF);
        await smtp.command('.', 'send');
        results.push({ to: message.to, ok: true });
      } catch (error) {
        if (!error.code) throw error;
        console.error(`E-poçt göndərilmədi (${message.to.replace(/^[^@]+/, '***')}): ${error.message}`);
        results.push({ to: message.to, ok: false, reason: error.message });
        await smtp.command('RSET', 'rset').catch(() => {});
      }
    }
    await smtp.command('QUIT', 'quit', [221]).catch(() => {});
    return results;
  };

  try {
    return await Promise.race([run(), timeout]);
  } finally {
    clearTimeout(timer);
    smtp.close();
  }
}
