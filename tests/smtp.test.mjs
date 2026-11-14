// SMTP müştərisi saxta serverlə: 465 (TLS), 587 (STARTTLS), rədd edilən alıcı, MIME.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEmail } from '../server/email.mjs';
import { buildMessage, parseAddress } from '../server/smtp.mjs';

// Saxta SMTP serveri: hər müştəri əmrinə ssenari üzrə cavab verir.
function fakeServer({ rejectRcpt = [], authOk = true } = {}) {
  const log = { commands: [], messages: [], opened: [], tls: false, closed: false };
  const makeSocket = () => {
    let controller;
    const readable = new ReadableStream({ start: (c) => { controller = c; } });
    const reply = (text) => controller.enqueue(new TextEncoder().encode(text + '\r\n'));
    let buffer = '';
    let inData = false;
    const writable = new WritableStream({
      write(chunk) {
        buffer += new TextDecoder().decode(chunk);
        for (;;) {
          if (inData) {
            const end = buffer.indexOf('\r\n.\r\n');
            if (end < 0) return;
            log.messages.push(buffer.slice(0, end + 2));
            buffer = buffer.slice(end + 5);
            inData = false;
            reply('250 OK queued');
            continue;
          }
          const end = buffer.indexOf('\r\n');
          if (end < 0) return;
          const line = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          log.commands.push(line);
          if (line.startsWith('EHLO')) { reply('250-smtp.fake'); reply('250-AUTH LOGIN PLAIN'); reply('250 SIZE 1000000'); }
          else if (line === 'STARTTLS') reply('220 Ready to start TLS');
          else if (line.startsWith('AUTH PLAIN')) reply(authOk ? '235 Authentication Successful' : '535 Authentication Failed');
          else if (line.startsWith('MAIL FROM')) reply('250 Sender OK');
          else if (line.startsWith('RCPT TO')) reply(rejectRcpt.some((r) => line.includes(r)) ? '550 No such user' : '250 Recipient OK');
          else if (line === 'DATA') { inData = true; reply('354 Start mail input'); }
          else if (line === 'RSET') reply('250 OK');
          else if (line === 'QUIT') reply('221 Bye');
          else reply('500 Unknown');
        }
      },
    });
    return { readable, writable, close: () => { log.closed = true; }, reply };
  };
  const connect = (address, options) => {
    log.opened.push({ ...address, ...options });
    const socket = makeSocket();
    socket.startTls = () => { log.tls = true; return makeSocket(); };
    socket.reply('220 smtp.fake ESMTP');
    return socket;
  };
  return { connect, log };
}

const env = { SMTP_HOST: 'smtppro.zoho.eu', SMTP_USER: 'dxf@ecolife.az', SMTP_PASS: 'gizli' };
const call = async (api, body) => {
  const res = await api.handle({ method: 'POST', pathname: '/api/email/send', body: Buffer.from(JSON.stringify(body)), user: { username: 'ehtibar' } });
  return { status: res.status, body: await res.json() };
};
const status = async (api) => (await api.handle({ method: 'GET', pathname: '/api/email/status' })).json();

test('smtp: 465 portu, AUTH PLAIN, hər alıcıya ayrıca məktub, rədd edilən ünvan', async () => {
  const server = fakeServer({ rejectRcpt: ['pis@ecolife.az'] });
  const api = createEmail(env, { connect: server.connect });
  assert.deepEqual(await status(api), { configured: true, via: 'smtp' });
  const res = await call(api, {
    to: ['a@ecolife.az', 'pis@ecolife.az', 'b@mail.ru'],
    subject: 'Техническая документация: Panel\r\nBcc: x@y.z',
    text: '<b>salam</b>',
    attachments: [{ filename: 'Панель 1.pdf', content: Buffer.from('%PDF-1.4').toString('base64') }],
  });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { sent: 2, total: 3, failed: ['pis@ecolife.az'], error: 'smtp_rcpt: 550 No such user' });
  assert.deepEqual(server.log.opened[0], { hostname: 'smtppro.zoho.eu', port: 465, secureTransport: 'on', allowHalfOpen: false });
  assert.equal(server.log.tls, false);
  const auth = server.log.commands.find((c) => c.startsWith('AUTH PLAIN'));
  assert.equal(Buffer.from(auth.split(' ')[2], 'base64').toString(), '\u0000dxf@ecolife.az\u0000gizli');
  assert.ok(server.log.commands.includes('RSET'), 'rədd edilən alıcıdan sonra sessiya sıfırlanır');
  assert.equal(server.log.messages.length, 2);
  const mail = server.log.messages[0];
  assert.match(mail, /^From: "DXF Konstruktor" <dxf@ecolife\.az>\r\n/);
  assert.match(mail, /\r\nTo: a@ecolife\.az\r\n/);
  assert.ok(!/\r\nBcc:/i.test(mail), 'başlıq inyeksiyası yoxdur');
  assert.match(mail, /Subject: =\?UTF-8\?B\?/);
  assert.match(mail, /filename\*=UTF-8''%D0%9F%D0%B0%D0%BD%D0%B5%D0%BB%D1%8C%201\.pdf/);
  assert.match(mail, /Content-Type: application\/pdf/);
  const htmlPart = mail.split('Content-Transfer-Encoding: base64\r\n\r\n')[1].split('\r\n--')[0];
  assert.ok(Buffer.from(htmlPart, 'base64').toString().includes('&lt;b&gt;salam'), 'mətn HTML kimi icra olunmur');
  assert.equal(server.log.commands.at(-1), 'QUIT');
  assert.equal(server.log.closed, true);
});

test('smtp: 587 portunda STARTTLS, EMAIL_FROM nəzərə alınır', async () => {
  const server = fakeServer();
  const api = createEmail({ ...env, SMTP_PORT: '587', EMAIL_FROM: 'Ecolife DXF <dxf@ecolife.az>' }, { connect: server.connect });
  const res = await call(api, { to: ['a@ecolife.az'], subject: 's' });
  assert.equal(res.status, 200);
  assert.equal(server.log.opened[0].secureTransport, 'starttls');
  assert.equal(server.log.tls, true);
  assert.deepEqual(server.log.commands.slice(0, 3).map((c) => c.split(' ')[0]), ['EHLO', 'STARTTLS', 'EHLO']);
  assert.ok(server.log.commands.includes('MAIL FROM:<dxf@ecolife.az>'));
  assert.match(server.log.messages[0], /^From: "Ecolife DXF" <dxf@ecolife\.az>/);
});

test('smtp: səhv parol — heç nə göndərilmir, 502', async () => {
  const server = fakeServer({ authOk: false });
  const api = createEmail(env, { connect: server.connect });
  const res = await call(api, { to: ['a@ecolife.az', 'b@ecolife.az'], subject: 's' });
  assert.equal(res.status, 502);
  assert.deepEqual(res.body, { sent: 0, total: 2, failed: ['a@ecolife.az', 'b@ecolife.az'], error: 'smtp_auth: 535 Authentication Failed' });
  assert.equal(server.log.messages.length, 0);
});

test('smtp: soket funksiyası yoxdursa SMTP qurulmamış sayılır', async () => {
  assert.equal((await status(createEmail(env))).configured, false);
});

test('e-poçt: Resend açarı varsa SMTP-dən üstündür', async () => {
  const server = fakeServer();
  const api = createEmail({ ...env, RESEND_API_KEY: 're_x', EMAIL_FROM: 'DXF <dxf@ecolife.az>' }, { connect: server.connect, fetch: async () => ({ ok: true }) });
  assert.deepEqual(await status(api), { configured: true, via: 'resend' });
  assert.equal((await call(api, { to: ['a@ecolife.az'], subject: 's' })).status, 200);
  assert.equal(server.log.opened.length, 0);
});

test('smtp: ünvan təhlili və nöqtə ilə başlayan sətir', () => {
  assert.deepEqual(parseAddress('Ecolife DXF <dxf@ecolife.az>'), { name: 'Ecolife DXF', address: 'dxf@ecolife.az' });
  assert.deepEqual(parseAddress('dxf@ecolife.az'), { name: '', address: 'dxf@ecolife.az' });
  const msg = buildMessage({ from: 'Эколайф <dxf@ecolife.az>', to: 'a@b.az', subject: 'Test', html: 'x', id: 'abc' });
  assert.match(msg, /^From: =\?UTF-8\?B\?.+\?= <dxf@ecolife\.az>\r\n/);
  assert.match(msg, /Message-ID: <abc@ecolife\.az>/);
  assert.ok(msg.split('\r\n').every((line) => line.length <= 998), 'sətir uzunluğu RFC həddindədir');
});
