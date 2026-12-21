// Minimal SMTP-klient uten eksterne pakker (Gmail: smtp.gmail.com:465 med app-passord).
// Oppsett via miljøvariabler: SMTP_USER, SMTP_PASS, SMTP_HOST (standard smtp.gmail.com),
// SMTP_PORT (standard 465), SMTP_SECURE (standard 1 = TLS fra start), MAIL_FROM_NAME.
const net = require('node:net');
const tls = require('node:tls');
const crypto = require('node:crypto');

function config(env = process.env) {
  return {
    host: env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(env.SMTP_PORT || 465),
    secure: (env.SMTP_SECURE ?? '1') !== '0',
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    fromName: env.MAIL_FROM_NAME || 'Toppe Gartneri',
  };
}
const configured = (c = config()) => !!(c.user && c.pass);

// RFC 2047 for emner med æøå
const encWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, 'utf8').toString('base64')}?=`);
const b64lines = (s) => Buffer.from(s, 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
const cleanAddr = (a) => String(a).trim().replace(/[\r\n<>]/g, '');
const validAddr = (a) => /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(a);

function buildMessage({ from, fromName, to, cc, replyTo, subject, text, html, attachments }) {
  const boundary = 'tdb_' + crypto.randomBytes(12).toString('hex');
  const att = (attachments || []).filter((a) => a && a.content && a.content.length);
  const mixed = att.length ? 'tdm_' + crypto.randomBytes(12).toString('hex') : null;
  const h = [
    `From: ${encWord(fromName)} <${from}>`,
    `To: ${to.join(', ')}`,
    cc && cc.length ? `Cc: ${cc.join(', ')}` : null,
    replyTo ? `Reply-To: ${replyTo}` : null,
    `Subject: ${encWord(subject)}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${crypto.randomBytes(16).toString('hex')}@toppe-drift>`,
    'MIME-Version: 1.0',
    mixed ? `Content-Type: multipart/mixed; boundary="${mixed}"` : `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ].filter(Boolean);
  const alt = [
    `--${boundary}`, 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64lines(text),
    `--${boundary}`, 'Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', b64lines(html),
    `--${boundary}--`,
  ];
  if (!mixed) return [...h, '', ...alt, ''].join('\r\n');
  const parts = [`--${mixed}`, `Content-Type: multipart/alternative; boundary="${boundary}"`, '', ...alt];
  for (const a of att) {
    const name = String(a.filename || 'vedlegg').replace(/["\r\n\\]/g, '_');
    const fn = /^[\x20-\x7e]*$/.test(name) ? `"${name}"` : `"${encWord(name)}"`;
    parts.push(`--${mixed}`, `Content-Type: ${a.mime || 'application/octet-stream'}; name=${fn}`, 'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename=${fn}`, '', Buffer.from(a.content).toString('base64').replace(/.{76}/g, '$&\r\n'));
  }
  parts.push(`--${mixed}--`);
  return [...h, '', ...parts, ''].join('\r\n');
}

// Sender én e-post. Kaster Error med kort forklaring ved feil.
function send(msg, cfg = config()) {
  if (!configured(cfg)) return Promise.reject(new Error('mail_not_configured'));
  const to = (msg.to || []).map(cleanAddr).filter(validAddr);
  const cc = (msg.cc || []).map(cleanAddr).filter(validAddr);
  if (!to.length) return Promise.reject(new Error('no_recipients'));
  const data = buildMessage({ ...msg, to, cc, from: cfg.user, fromName: msg.fromName || cfg.fromName });
  return new Promise((resolve, reject) => {
    const sock = cfg.secure ? tls.connect({ host: cfg.host, port: cfg.port, servername: cfg.host }) : net.connect({ host: cfg.host, port: cfg.port });
    sock.setEncoding('utf8');
    sock.setTimeout(20000, () => { sock.destroy(); reject(new Error('smtp_timeout')); });
    let buf = '';
    let step = 0;
    const rcpts = [...to, ...cc];
    const fail = (why) => { sock.destroy(); reject(new Error(why)); };
    const steps = [
      { expect: 220, send: () => 'EHLO toppe-drift' },
      { expect: 250, send: () => 'AUTH PLAIN ' + Buffer.from(`\u0000${cfg.user}\u0000${cfg.pass}`).toString('base64') },
      { expect: 235, send: () => `MAIL FROM:<${cfg.user}>`, err: 'smtp_auth_failed' },
      ...rcpts.map((r) => ({ expect: 250, send: () => `RCPT TO:<${r}>` })),
      { expect: 250, send: () => 'DATA' },
      { expect: 354, send: () => data.replace(/\r\n\./g, '\r\n..') + '\r\n.' },
      { expect: 250, send: () => 'QUIT', done: true },
    ];
    sock.on('data', (chunk) => {
      buf += chunk;
      // vent til hele svaret (siste linje har mellomrom etter koden)
      const lines = buf.split('\r\n').filter(Boolean);
      const last = lines[lines.length - 1] || '';
      if (!/^\d{3} /.test(last) || !buf.endsWith('\r\n')) return;
      const code = Number(last.slice(0, 3));
      buf = '';
      const s = steps[step];
      if (!s) return;
      if (code !== s.expect) return fail(s.err || `smtp_${code}`);
      sock.write(s.send() + '\r\n');
      step++;
      if (s.done) { sock.end(); resolve({ accepted: rcpts }); }
    });
    sock.on('error', (e) => reject(new Error('smtp_connect: ' + e.code)));
  });
}

module.exports = { send, config, configured, buildMessage, validAddr };
