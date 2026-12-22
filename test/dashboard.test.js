const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { open } = require('../server/db');
const { createApp } = require('../server/app');
const auth = require('../server/auth');

const clock = '2026-12-21T10:00';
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
  mk('Jørn Erik', 'jorn@x.no', 'admin'); mk('Kari Nord', 'kari@x.no', 'ansatt'); mk('Ola Uten', 'ola@x.no', 'ansatt');
});
test.after(() => server.close());

test('ukeoversikt: vakter, dag for dag, venter på deg og opplæring', async () => {
  const jorn = await client('jorn@x.no');
  const kari = await client('kari@x.no');
  const kid = db.prepare("SELECT id FROM users WHERE email = 'kari@x.no'").get().id;
  await jorn('PUT', `/api/plan/templates/${kid}`, { rows: [1, 2, 3].map((d) => ({ weekday: d, start: '08:00', end: '16:00' })) });
  await jorn('POST', '/api/tasks', { title: 'Vaske benker', date: '2026-12-22', user_ids: [kid] });
  db.prepare("INSERT INTO deliveries (title, expected_date, week, status) VALUES ('LOG 1', '2026-12-23', '2026-W52', 'ventet')").run();
  db.prepare("INSERT INTO absences (user_id, type, date_from, date_to, status) VALUES (?, 'ferie', '2026-12-28', '2026-12-30', 'requested')").run(kid);

  assert.equal((await kari('GET', '/api/dashboard')).status, 403);
  const d = (await jorn('GET', '/api/dashboard')).body;
  assert.equal(d.week, '2026-W52');
  assert.deepEqual(d.holidays.map(Boolean), [false, false, false, false, true, true, false]); // 1. og 2. juledag
  assert.equal(d.holidays[4], 'Første juledag');
  const k = d.people.find((p) => p.name === 'Kari Nord');
  assert.equal(k.hours, 24);
  assert.deepEqual(d.per_day.slice(0, 4), [1, 1, 1, 0]);
  assert.ok(d.not_planned.includes('Ola Uten'));
  assert.ok(d.days[1].items.some((e) => e.type === 'task' && e.title === 'Vaske benker' && e.who[0] === 'Kari Nord'));
  assert.ok(d.days[2].items.some((e) => e.type === 'delivery'));
  assert.ok(d.attention.some((a) => a.key === 'absence' && a.count === 1));
  assert.ok(d.training.length >= 1);
  assert.ok(d.training.every((x) => x.done.length === 0 && x.total === 3));
  const next = (await jorn('GET', `/api/dashboard?week=${d.next}`)).body;
  assert.ok(next.days[0].items.some((e) => e.type === 'absence' && e.pending));
  assert.equal((await jorn('GET', '/api/dashboard?week=x')).body.error, 'invalid_week');
});

test('vakter fra ukemalen på helligdager flagges til leder avgjør dem; mine vakter framover', async () => {
  const jorn = await client('jorn@x.no');
  const ola = await client('ola@x.no');
  const oid = db.prepare("SELECT id FROM users WHERE email = 'ola@x.no'").get().id;
  await jorn('PUT', `/api/plan/templates/${oid}`, { rows: [5].map((d) => ({ weekday: d, start: '08:00', end: '16:00' })) }); // fredager
  let d = (await jorn('GET', '/api/dashboard')).body;
  const att = d.attention.find((a) => a.key === 'holiday_shifts');
  assert.ok(att && att.count >= 1);              // 25.12. (fredag) og langfredag osv.
  assert.equal(att.link, '#/plan?week=2026-W52');
  const w = (await jorn('GET', '/api/plan/week?week=2026-W52')).body;
  assert.equal(w.holidays[4], 'Første juledag');
  // Leder bestemmer: fri 25.12. -> ikke lenger flagget for den dagen
  await jorn('PUT', '/api/plan/shift', { user_id: oid, date: '2026-12-25', off: true });
  d = (await jorn('GET', '/api/dashboard')).body;
  const after = d.attention.find((a) => a.key === 'holiday_shifts');
  assert.ok(!after || after.count === att.count - 1);

  const mine = (await ola('GET', '/api/plan/mine?weeks=3')).body;
  assert.equal(mine.weeks.length, 3);
  assert.equal(mine.weeks[0].week, '2026-W52');
  const fri = mine.weeks[0].days[4];
  assert.equal(fri.holiday, 'Første juledag');
  assert.ok(fri.shift.off);
  assert.equal(mine.weeks[1].days[4].shift.start, '08:00');
  assert.equal(mine.weeks[1].hours, 8);
});
