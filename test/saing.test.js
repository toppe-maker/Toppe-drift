const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { open } = require('../server/db');
const { createApp } = require('../server/app');
const auth = require('../server/auth');

const clock = '2027-01-12T10:00';
const db = open(':memory:');
const { server } = createApp(db, { now: () => clock, today: () => clock.slice(0, 10), filesDir: fs.mkdtempSync(path.join(os.tmpdir(), 'files-')) });
let base;
const mk = (name, email, role) => db.prepare('INSERT INTO users (name, email, role, companies, pass_hash, must_change_password) VALUES (?,?,?,?,?,0)')
  .run(name, email, role, 'toppe', auth.hashPassword('passord123'));
async function client(email) {
  const r = await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ email, password: 'passord123' }) });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  return async (m, p, b) => { const x = await fetch(base + p, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { status: x.status, body: await x.json() }; };
}
test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  mk('Jørn', 'jorn@x.no', 'admin'); mk('Vu', 'vu@x.no', 'ansatt');
  db.prepare("INSERT INTO deliveries (title, status) VALUES ('LOG 1', 'ventet')").run();
  db.prepare("INSERT INTO delivery_lines (delivery_id, name) VALUES (1, 'Salat Danstar (Crispy) Pill. Ub.')").run();
});
test.after(() => server.close());

test('såing: ansatte registrerer brett per sort, forrige ukes sorter foreslås, leder ser historikk', async () => {
  const vu = await client('vu@x.no');
  const jorn = await client('jorn@x.no');
  let d = (await vu('GET', '/api/sowing?week=2027-W01')).body;
  assert.equal(d.plants_per_tray, 54);
  assert.ok(d.suggestions.includes('Danstar (Crispy)'));
  assert.equal((await vu('PUT', '/api/sowing', { week: '2027-W01', rows: [{ variety: 'Danstar', trays: '6' }, { variety: 'Prodigio', trays: '2,5' }, { variety: 'Tom', trays: '' }] })).status, 200);
  d = (await vu('GET', '/api/sowing?week=2027-W01')).body;
  assert.deepEqual(d.rows.map((r) => [r.variety, r.trays, r.by_name]), [['Danstar', 6, 'Vu'], ['Prodigio', 2.5, 'Vu']]);
  // Neste uke: sortene fra forrige uke står klare med forrige antall som hint
  const n = (await vu('GET', '/api/sowing?week=2027-W02')).body;
  assert.deepEqual(n.usual.map((u) => [u.variety, u.last_trays]), [['Danstar', 6], ['Prodigio', 2.5]]);
  // Endre: 0 fjerner, ny sort legges til, duplikat avvises
  await vu('PUT', '/api/sowing', { week: '2027-W01', rows: [{ variety: 'danstar', trays: 7 }, { variety: 'Prodigio', trays: 0 }, { variety: 'Pak choi', trays: 3 }] });
  d = (await vu('GET', '/api/sowing?week=2027-W01')).body;
  assert.deepEqual(d.rows.map((r) => [r.variety, r.trays]), [['danstar', 7], ['Pak choi', 3]]);
  assert.equal((await vu('PUT', '/api/sowing', { week: '2027-W01', rows: [{ variety: 'A', trays: 1 }, { variety: 'a', trays: 2 }] })).body.error, 'duplicate_variety');
  assert.equal((await vu('PUT', '/api/sowing', { week: '2027-W01', rows: [{ variety: 'A', trays: 'mange' }] })).body.error, 'invalid_number');
  // Historikk kun for leder
  assert.equal((await vu('GET', '/api/sowing/history')).status, 403);
  const hst = (await jorn('GET', '/api/sowing/history?weeks=3')).body;
  assert.deepEqual(hst.weeks, ['2026-W53', '2027-W01', '2027-W02']);
  assert.deepEqual(hst.totals, [0, 10, 0]);
});
