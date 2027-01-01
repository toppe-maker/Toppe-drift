const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { open } = require('../server/db');
const { createApp } = require('../server/app');
const auth = require('../server/auth');

const clock = '2027-01-13T10:00'; // onsdag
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
  mk('Jørn', 'jorn@x.no', 'admin'); mk('Mykola K', 'mykola@x.no', 'ansatt'); mk('Vu D', 'vu@x.no', 'ansatt');
});
test.after(() => server.close());

test('avsjekk: vaktdager uten førte timer, fravær teller ikke, i dag teller ikke', async () => {
  const jorn = await client('jorn@x.no'), my = await client('mykola@x.no');
  const mid = db.prepare("SELECT id FROM users WHERE email = 'mykola@x.no'").get().id;
  const vid = db.prepare("SELECT id FROM users WHERE email = 'vu@x.no'").get().id;
  await jorn('PUT', `/api/plan/templates/${mid}`, { valid_from: '2027-01-04', rows: [1, 2, 4, 5].map((d) => ({ weekday: d, start: '08:00', end: '16:00' })) });
  await jorn('PUT', `/api/plan/templates/${vid}`, { valid_from: '2027-01-04', rows: [1, 2, 3].map((d) => ({ weekday: d, start: '08:00', end: '16:00' })) });
  const job = db.prepare('SELECT id FROM jobs LIMIT 1').get().id;
  // Mykola har ført 4., 5. og 7.1.; mangler fre 8.1., man 11.1. og tir 12.1.
  for (const d of ['2027-01-04', '2027-01-05', '2027-01-07']) db.prepare('INSERT INTO time_entries (user_id, job_id, start, end) VALUES (?,?,?,?)').run(mid, job, d + 'T08:00', d + 'T16:00');
  // Vu: ferie 11.–12.1. (søkt), ellers ingenting ført
  db.prepare("INSERT INTO absences (user_id, type, date_from, date_to, status) VALUES (?, 'ferie', '2027-01-11', '2027-01-12', 'requested')").run(vid);
  const me = (await my('GET', '/api/hours-missing/me')).body.days;
  assert.deepEqual(me.map((x) => x.date), ['2027-01-08', '2027-01-11', '2027-01-12']);
  assert.equal(me[0].start, '08:00');
  assert.equal((await my('GET', '/api/hours-missing')).status, 403);
  const all = (await jorn('GET', '/api/hours-missing')).body.users;
  assert.deepEqual(all.map((u) => [u.name, u.days.map((x) => x.date)]), [['Mykola K', ['2027-01-08', '2027-01-11', '2027-01-12']], ['Vu D', ['2027-01-04', '2027-01-05', '2027-01-06']]]);
  const d = (await jorn('GET', '/api/dashboard')).body;
  assert.deepEqual(d.attention.find((a) => a.key === 'missing_hours'), { key: 'missing_hours', count: 6, link: '#/admin/mangler-timer' });
});
