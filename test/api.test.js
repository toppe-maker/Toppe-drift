const test = require('node:test');
const assert = require('node:assert/strict');
const { open } = require('../server/db');
const { createApp } = require('../server/app');
const auth = require('../server/auth');

let clock = '2027-06-07T07:00';
const db = open(':memory:');
const { server } = createApp(db, { now: () => clock, today: () => clock.slice(0, 10), filesDir: require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'f-')) });
let base;

function mkUser(name, email, role, companies, extra = {}) {
  const cols = { name, email, role, companies, pass_hash: auth.hashPassword('passord123'), must_change_password: 0, ...extra };
  const k = Object.keys(cols);
  db.prepare(`INSERT INTO users (${k}) VALUES (${k.map(() => '?')})`).run(...k.map((x) => cols[x]));
}

async function client(email) {
  const r = await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ email, password: 'passord123' }), headers: { 'content-type': 'application/json' } });
  assert.equal(r.status, 200, 'login ' + email);
  const cookie = r.headers.get('set-cookie').split(';')[0];
  return async (method, path, body) => {
    const res = await fetch(base + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json };
  };
}

test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  mkUser('Jørn Erik Toppe', 'jorn@example.no', 'admin', 'toppe,baergen');
  mkUser('Kari Ansatt', 'kari@example.no', 'ansatt', 'toppe');
  mkUser('Vu Plukker', 'vu@example.no', 'plukker', 'baergen', { agreement_type: 'gjennomsnitt' });
});
test.after(() => server.close());

test('krever innlogging', async () => {
  const r = await fetch(base + '/api/me');
  assert.equal(r.status, 401);
});

test('feil passord gir 401', async () => {
  const r = await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ email: 'kari@example.no', password: 'feil' }) });
  assert.equal(r.status, 401);
});

test('stempling inn og ut, og plukk', async () => {
  const vu = await client('vu@example.no');
  const meta = (await vu('GET', '/api/meta')).body;
  const jordbaer = meta.jobs.find((j) => j.is_picking);
  const veksthus = meta.jobs.find((j) => j.company === 'toppe' && !j.is_picking);
  assert.equal((await vu('POST', '/api/time/clock-in', { job_id: veksthus.id })).body.error, 'job_not_allowed');
  assert.equal((await vu('POST', '/api/time/clock-in', { job_id: jordbaer.id })).status, 200);
  assert.equal((await vu('POST', '/api/time/clock-in', { job_id: jordbaer.id })).body.error, 'already_clocked_in');
  clock = '2027-06-07T15:30';
  const out = await vu('POST', '/api/time/clock-out', {});
  assert.equal(out.body.entry.end, '2027-06-07T15:30');
  const p = await vu('POST', '/api/picks', { site_id: meta.sites[0].id, baskets: 120 });
  assert.equal(p.status, 200);
  assert.equal(p.body.pick.basket_grams, 400);
  // Plukker ser bare egne timer
  const mine = await vu('GET', '/api/time');
  assert.ok(mine.body.entries.every((x) => x.user_name === 'Vu Plukker'));
});

test('ansatt kan ikke se rapporter eller godkjenne', async () => {
  const kari = await client('kari@example.no');
  assert.equal((await kari('GET', '/api/reports/month?year=2027&month=6')).status, 403);
  assert.equal((await kari('POST', '/api/time/approve', { ids: [1] })).status, 403);
  assert.equal((await kari('GET', '/api/users')).status, 403);
});

test('manuell føring, overlapp og låsing etter godkjenning', async () => {
  const kari = await client('kari@example.no');
  const jorn = await client('jorn@example.no');
  const meta = (await kari('GET', '/api/meta')).body;
  const job = meta.jobs.find((j) => j.company === 'toppe');
  const a = await kari('POST', '/api/time', { job_id: job.id, start: '2027-06-04T07:00', end: '2027-06-04T18:00' });
  assert.equal(a.status, 200);
  assert.equal(a.body.entry.manual, 1);
  const o = await kari('POST', '/api/time', { job_id: job.id, start: '2027-06-04T17:00', end: '2027-06-04T19:00' });
  assert.equal(o.body.error, 'overlap');
  const f = await kari('POST', '/api/time', { job_id: job.id, start: '2027-06-09T07:00', end: '2027-06-09T08:00' });
  assert.equal(f.body.error, 'future_date');
  assert.equal((await jorn('POST', '/api/time/approve', { ids: [a.body.entry.id] })).body.count, 1);
  assert.equal((await kari('PATCH', `/api/time/${a.body.entry.id}`, { end: '2027-06-04T16:00' })).body.error, 'locked');
  assert.equal((await kari('DELETE', `/api/time/${a.body.entry.id}`)).body.error, 'locked');
  // Admin kan rette, og det logges
  assert.equal((await jorn('PATCH', `/api/time/${a.body.entry.id}`, { end: '2027-06-04T17:00' })).status, 200);
  const log = db.prepare("SELECT * FROM audit_log WHERE entity = 'time_entry' AND action = 'update'").all();
  assert.ok(log.length >= 1);
});

test('månedsrapport og CSV', async () => {
  const jorn = await client('jorn@example.no');
  const r = await jorn('GET', '/api/reports/month?year=2027&month=6');
  assert.equal(r.status, 200);
  const kari = r.body.rows.find((x) => x.user_name === 'Kari Ansatt');
  assert.equal(kari.hours, 10);
  assert.equal(kari.overtime, 1);
  const vu = r.body.rows.find((x) => x.user_name === 'Vu Plukker');
  assert.equal(vu.agreement, 'gjennomsnitt');
  assert.equal(vu.overtime, 0);
  assert.ok(vu.averaging);
  const csv = await jorn('GET', '/api/reports/month?year=2027&month=6&format=csv');
  assert.match(csv.body, /Selskap;Ansatt/);
  assert.match(csv.body, /Kari Ansatt/);
});

test('plukkerapport med kurver per time', async () => {
  const jorn = await client('jorn@example.no');
  const r = await jorn('GET', '/api/reports/picking?from=2027-06-01&to=2027-06-30');
  assert.equal(r.body.total_kg, 48);
  const vu = r.body.pickers.find((p) => p.picker === 'Vu Plukker');
  assert.equal(vu.hours, 8.5);
  assert.equal(vu.baskets_per_hour, 14.12);
});

test('admin oppretter bruker med midlertidig passord', async () => {
  const jorn = await client('jorn@example.no');
  const r = await jorn('POST', '/api/users', { name: 'Ny Plukker', email: 'ny@example.no', role: 'plukker', companies: ['baergen'], agreement_type: 'gjennomsnitt' });
  assert.equal(r.status, 200);
  assert.match(r.body.temp_password, /^[a-z]+-\d{4}$/);
  assert.equal(r.body.user.must_change_password, true);
  const kari = await client('kari@example.no');
  assert.equal((await kari('POST', '/api/users', { name: 'X', email: 'x@example.no' })).status, 403);
});

test('ansatt kan ikke slette andres plukk', async () => {
  const kari = await client('kari@example.no');
  const pick = db.prepare('SELECT id FROM picks LIMIT 1').get();
  assert.equal((await kari('DELETE', `/api/picks/${pick.id}`)).status, 403);
});

test('innlogging med telefonnummer, og ansatt uten e-post', async () => {
  const jorn = await client('jorn@example.no');
  const r = await jorn('POST', '/api/users', { name: 'Telefon Plukker', phone: '+47 912 34 567', role: 'plukker', companies: ['baergen'] });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.email, null);
  const dup = await jorn('POST', '/api/users', { name: 'Dobbel', phone: '91234567' });
  assert.equal(dup.body.error, 'phone_taken');
  const none = await jorn('POST', '/api/users', { name: 'Uten kontakt' });
  assert.equal(none.body.error, 'missing_fields');
  for (const ident of ['91234567', '+4791234567', '0047 912 34 567']) {
    const res = await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ email: ident, password: r.body.temp_password }) });
    assert.equal(res.status, 200, ident);
  }
});

test('plukkeprodukter: syltebær i kg og nytt produkt (tomat)', async () => {
  const jorn = await client('jorn@example.no');
  const vu = await client('vu@example.no');
  const meta = (await vu('GET', '/api/meta')).body;
  const sylte = meta.items.find((i) => i.unit === 'kg');
  const r = await vu('POST', '/api/picks', { site_id: meta.sites[0].id, item_id: sylte.id, quantity: '12,5' });
  assert.equal(r.status, 200);
  assert.equal(r.body.pick.kg, 12.5);
  assert.equal(r.body.pick.baskets, 0);
  assert.equal((await vu('POST', '/api/picks', { site_id: meta.sites[0].id, item_id: sylte.id, quantity: '0' })).body.error, 'invalid_quantity');
  // Plukker kan ikke lage produkter
  assert.equal((await vu('POST', '/api/pick-items', { name_no: 'Tomat', unit: 'kg' })).status, 403);
  const tom = await jorn('POST', '/api/pick-items', { name_no: 'Tomat', name_en: 'Tomatoes', unit: 'kurv', grams: 3000 });
  assert.equal(tom.status, 200);
  const p = await vu('POST', '/api/picks', { site_id: meta.sites[0].id, item_id: tom.body.item.id, quantity: 4 });
  assert.equal(p.body.pick.kg, 12);
  const rep = await jorn('GET', '/api/reports/picking?from=2027-06-01&to=2027-06-30');
  assert.equal(rep.body.items.find((i) => i.name_no === 'Tomat').kg, 12);
  const onlyTom = await jorn('GET', `/api/reports/picking?from=2027-06-01&to=2027-06-30&item_id=${tom.body.item.id}`);
  assert.equal(onlyTom.body.total_kg, 12);
});

test('admin kan sette bestemt startpassord', async () => {
  const jorn = await client('jorn@example.no');
  const kari = db.prepare("SELECT id FROM users WHERE email = 'kari@example.no'").get();
  assert.equal((await jorn('POST', `/api/users/${kari.id}/reset-password`, { password: 'kort' })).body.error, 'password_too_short');
  const r = await jorn('POST', `/api/users/${kari.id}/reset-password`, { password: 'Toppe123' });
  assert.equal(r.body.temp_password, 'Toppe123');
  const login = await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ email: 'kari@example.no', password: 'Toppe123' }) });
  assert.equal((await login.json()).user.must_change_password, true);
});
