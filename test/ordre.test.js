const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { open } = require('../server/db');
const { createApp } = require('../server/app');
const auth = require('../server/auth');

const clock = '2027-05-10T10:00';
const db = open(':memory:');
const filesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'files-'));
const { server } = createApp(db, { now: () => clock, today: () => clock.slice(0, 10), filesDir });
let base;

function mkUser(name, email, role, companies) {
  db.prepare('INSERT INTO users (name, email, role, companies, pass_hash, must_change_password) VALUES (?,?,?,?,?,0)')
    .run(name, email, role, companies, auth.hashPassword('passord123'));
}
async function client(email) {
  const r = await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ email, password: 'passord123' }) });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  return async (method, p, body, headers = {}) => {
    const isBuf = body instanceof Uint8Array;
    const res = await fetch(base + p, { method, headers: { cookie, ...(isBuf ? {} : { 'content-type': 'application/json' }), ...headers }, body: body == null ? undefined : isBuf ? body : JSON.stringify(body) });
    const ct = res.headers.get('content-type') || '';
    return { status: res.status, body: ct.includes('json') ? await res.json() : await res.text(), headers: res.headers };
  };
}
const net = require('node:net');
const { parseOrderText } = require('../server/ordre');

// Falsk SMTP-tjener som tar vare på meldingene
const mails = [];
const smtp = net.createServer((s) => {
  s.setEncoding('utf8'); let data = false; let buf = ''; let rcpt = [];
  s.write('220 test\r\n');
  s.on('data', (c) => {
    buf += c;
    if (data) { if (buf.includes('\r\n.\r\n')) { mails.push({ rcpt, body: buf }); buf = ''; data = false; s.write('250 ok\r\n'); } return; }
    let i;
    while ((i = buf.indexOf('\r\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 2);
      if (/^EHLO/.test(line)) s.write('250-test\r\n250 AUTH PLAIN\r\n');
      else if (/^AUTH PLAIN/.test(line)) s.write(Buffer.from(line.slice(11), 'base64').toString().endsWith('\u0000hemmelig') ? '235 ok\r\n' : '535 nei\r\n');
      else if (/^MAIL FROM/.test(line)) s.write('250 ok\r\n');
      else if (/^RCPT TO:<(.+)>/.test(line)) { rcpt.push(/<(.+)>/.exec(line)[1]); s.write('250 ok\r\n'); }
      else if (line === 'DATA') { data = true; s.write('354 go\r\n'); return; }
      else if (line === 'QUIT') { s.write('221 bye\r\n'); s.end(); }
    }
  });
});

test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  await new Promise((r) => smtp.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  mkUser('Jørn', 'jorn@x.no', 'admin', 'toppe,baergen');
  mkUser('Kari', 'kari@x.no', 'ansatt', 'toppe');
});
test.after(() => { server.close(); smtp.close(); });

test('innliming av SMS-bestilling', () => {
  const prods = [{ id: 1, name: 'Lollo rosso', unit: 'kasse' }, { id: 2, name: 'Pak choy', unit: 'kasse', aliases: 'pakchoi' }, { id: 3, name: 'Hjertesalat', unit: 'kasse' }];
  const r = parseOrderText('Hei!\n10 kasser lollo rosso\nPak choy 4\nhjertesalat: 12,5\n3 basilikum\nMvh John Olav', prods);
  assert.deepEqual(r.map((x) => [x.product_id, x.qty]), [[1, 10], [2, 4], [3, 12.5], [null, 3]]);
  assert.equal(r[3].text, 'basilikum');
});

test('ordre: kunde, fast bestilling, pakking, pakkseddel og sending', async () => {
  const jorn = await client('jorn@x.no');
  const kari = await client('kari@x.no');
  const imp = await jorn('POST', '/api/sale-import', {
    products: [{ name: 'Lollo rosso', unit: 'kasse', ext_ref: '101' }, { name: 'Pak choy', unit: 'kasse', ext_ref: '102' }, { name: 'Ruccola', unit: 'kasse', ext_ref: '103' }],
    customers: [{ name: 'Måkestad AS', ext_ref: '20001' }, { name: 'Forsyn Troye', ext_ref: '20002' }],
  });
  assert.deepEqual(imp.body, { products: { added: 3, updated: 0 }, customers: { added: 2, updated: 0 } });
  const again = await jorn('POST', '/api/sale-import', { products: [{ name: 'Lollo Rosso', unit: 'kasse', ext_ref: '101' }], customers: [] });
  assert.equal(again.body.products.updated, 1);
  const prods = (await jorn('GET', '/api/sale-products')).body.products;
  const P = Object.fromEntries(prods.map((p) => [p.ext_ref, p.id]));
  const cust = (await jorn('GET', '/api/customers')).body.customers.find((c) => c.name === 'Måkestad AS');
  assert.equal((await jorn('PATCH', `/api/customers/${cust.id}`, { emails: 'ikke-epost' })).body.error, 'invalid_email');
  await jorn('PATCH', `/api/customers/${cust.id}`, { emails: 'innkjop@makestad.test, john@makestad.test', standing: [{ product_id: P['101'], qty: 20 }, { product_id: P['102'], qty: 6 }] });
  assert.equal((await kari('PATCH', `/api/customers/${cust.id}`, { name: 'x' })).status, 403);
  // Ansatte kan lage ordre selv, også med fritekstvarer og enhet
  const own = (await kari('POST', '/api/orders', { customer_id: cust.id, delivery_date: '2026-12-16', lines: [{ text: 'Gressløk', unit: 'bunt', qty: 3 }] })).body.order;
  assert.deepEqual(own.lines.map((l) => [l.name, l.unit, l.qty_ordered]), [['Gressløk', 'bunt', 3]]);
  assert.equal((await kari('PATCH', `/api/orders/${own.id}`, { status: 'kansellert' })).status, 403);
  await jorn('PATCH', `/api/orders/${own.id}`, { status: 'kansellert' });
  // Ordre fra innlimt SMS
  const parsed = (await jorn('POST', '/api/orders/parse', { text: '20 lollo rosso\n6 pak choy\n2 kasser dill' })).body.lines;
  const o = (await jorn('POST', '/api/orders', { customer_id: cust.id, delivery_date: '2026-12-15', source: 'sms', lines: parsed })).body.order;
  assert.match(o.number, /^T\d{4}-0002$/);
  assert.deepEqual(o.lines.map((l) => [l.name, l.qty_ordered]), [['Lollo Rosso', 20], ['Pak choy', 6], ['dill', 2]]);
  // Ansatt ser og pakker
  const open = (await kari('GET', '/api/orders?status=open')).body.orders;
  assert.equal(open.length, 1);
  let r = await kari('POST', `/api/orders/${o.id}/pack`, { lines: [{ id: o.lines[0].id, qty_packed: 18 }] });
  assert.match(r.body.error, /^missing_field:line_/);
  r = await kari('POST', `/api/orders/${o.id}/pack`, { lines: o.lines.map((l, i) => ({ id: l.id, qty_packed: i === 0 ? 18 : l.qty_ordered })), extra: [{ product_id: P['103'], qty_packed: 2 }, { text: 'Gressløk', qty_packed: 1, unit: 'bunt' }], pack_note: '2 kasser lollo for lite' });
  assert.equal(r.body.order.status, 'pakket');
  assert.equal(r.body.order.lines.filter((l) => l.extra).length, 2);
  assert.equal((await jorn('PATCH', `/api/orders/${o.id}`, { note: 'x' })).body.error, 'already_packed');
  // Pakkseddel-HTML
  const res = await fetch(`${base}/api/orders/${o.id}/pakkseddel`, { headers: { cookie: (await kari('GET', '/api/me')).cookie || '' } });
  // Sending uten oppsett
  delete process.env.SMTP_USER; delete process.env.SMTP_PASS;
  assert.equal((await kari('POST', `/api/orders/${o.id}/send`)).body.error, 'mail_not_configured');
  // Sending via falsk SMTP
  Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.address().port), SMTP_SECURE: '0', SMTP_USER: 'jorntoppe@gmail.com', SMTP_PASS: 'hemmelig' });
  assert.equal((await jorn('PUT', '/api/mail/slip-cc', { emails: 'JET@toppegartneri.test' })).status, 200);
  r = await kari('POST', `/api/orders/${o.id}/send`);
  assert.equal(r.status, 200);
  assert.equal(r.body.order.status, 'sendt');
  assert.deepEqual(mails[0].rcpt, ['innkjop@makestad.test', 'john@makestad.test', 'JET@toppegartneri.test']);
  assert.match(mails[0].body, /\r\nCc: JET@toppegartneri.test\r\n/);
  const body = Buffer.from(mails[0].body.split('Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n')[1].split('\r\n--')[0].replace(/\r\n/g, ''), 'base64').toString();
  assert.match(body, /Pakkseddel T\d{4}-0002/);
  assert.match(body, /Lollo Rosso: bestilt 20, levert 18 kasse/);
  assert.match(body, /Gressløk \(ekstra\): levert 1 bunt/);
  assert.match(body, /Kommentar: 2 kasser lollo for lite/);
  // Ansatt kan ikke sende på nytt, admin kan
  assert.equal((await kari('POST', `/api/orders/${o.id}/send`)).body.error, 'already_sent');
  assert.equal((await jorn('POST', `/api/orders/${o.id}/send`)).status, 200);
  // Feil passord gir tydelig feil
  process.env.SMTP_PASS = 'feil';
  const o2 = (await jorn('POST', '/api/orders', { customer_id: cust.id, delivery_date: '2026-12-22', lines: [{ product_id: P['101'], qty: 1 }] })).body.order;
  await kari('POST', `/api/orders/${o2.id}/pack`, { lines: o2.lines.map((l) => ({ id: l.id, qty_packed: 1 })) });
  assert.equal((await kari('POST', `/api/orders/${o2.id}/send`)).body.error, 'send_failed');
  assert.equal((await jorn('GET', `/api/orders/${o2.id}`)).body.order.send_error, 'smtp_auth_failed');
});

test('ordre: integrasjon fra e-post (Troye)', async () => {
  const jorn = await client('jorn@x.no');
  const k = (await jorn('POST', '/api/api-keys', { name: 'Troye-jobb', scope: 'orders' })).body.token;
  const call = (m, p, b) => fetch(base + p, { method: m, headers: { authorization: `Bearer ${k}`, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }).then(async (r) => ({ status: r.status, body: await r.json() }));
  assert.equal((await call('GET', '/api/integration/deliveries')).status, 401); // feil bruksområde
  const r = await call('POST', '/api/integration/orders', { ext_key: 'troye-123', customer_name: 'Forsyn Troye', delivery_date: '2026-12-22', lines: [{ name: 'Ruccola', qty: 4 }, { name: 'Mikrogrønt', qty: 2 }] });
  assert.ok(r.body.id);
  assert.equal((await call('POST', '/api/integration/orders', { ext_key: 'troye-123', customer_name: 'Forsyn Troye', delivery_date: '2026-12-22', lines: [] })).body.skipped, 'exists');
  const o = (await jorn('GET', `/api/orders/${r.body.id}`)).body.order;
  assert.equal(o.source, 'epost');
  assert.deepEqual(o.lines.map((l) => [l.name, l.product_id != null]), [['Ruccola', true], ['Mikrogrønt', false]]);
});
