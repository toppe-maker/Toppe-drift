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
  assert.ok(d.todo.some((e) => e.type === 'task' && e.title === 'Vaske benker' && e.date === '2026-12-22' && e.assignees[0].name === 'Kari Nord'));
  assert.ok(d.days[2].items.some((e) => e.type === 'delivery'));
  assert.ok(d.attention.some((a) => a.key === 'absence' && a.count === 1));
  assert.ok(d.training.length >= 1);
  assert.ok(d.training.every((x) => x.done.length === 0 && x.total === 3));
  const next = (await jorn('GET', `/api/dashboard?week=${d.next}`)).body;
  assert.ok(next.days[0].items.some((e) => e.type === 'absence' && e.pending));
  assert.equal((await jorn('GET', '/api/dashboard?week=x')).body.error, 'invalid_week');
});

test('ukeoversikt: salatordre og faste bestillinger, planteleveranser, kurs, husk og såing', async () => {
  const jorn = await client('jorn@x.no');
  db.prepare("INSERT INTO sale_products (name, unit) VALUES ('Kasse salatmix', 'kasse'), ('Salat Mini (Mirabelle)', 'stk')").run();
  db.prepare("INSERT INTO customers (name, standing_json) VALUES ('Måkestad', '[{\"product_id\":1,\"qty\":30},{\"product_id\":2,\"qty\":null}]'), ('Troye', '[{\"product_id\":1,\"qty\":null}]')").run();
  db.prepare("INSERT INTO orders (customer_id, delivery_date, status) VALUES (2, '2026-12-22', 'ny')").run();
  db.prepare("INSERT INTO order_lines (order_id, product_id, qty_ordered) VALUES (1, 1, 4)").run();
  db.prepare("INSERT INTO deliveries (title, supplier, week, expected_date, status) VALUES ('LOG 7', 'LOG', '2026-W52', '2026-12-21', 'ventet')").run();
  const did = db.prepare("SELECT id FROM deliveries WHERE title = 'LOG 7'").get().id;
  db.prepare("INSERT INTO delivery_lines (delivery_id, name, unit, qty_ordered) VALUES (?, 'Viola', 'stk', 285), (?, 'Torv', 'sekk', 10), (?, 'Lobelia', 'rc', 106), (?, 'Salat Alzevir', 'pk à 5K', 1)").run(did, did, did, did);
  db.prepare("INSERT INTO sowing (week, variety, trays) VALUES ('2026-W51', 'Danstar', 6), ('2026-W51', 'Mizuna', 1.5)").run();
  const k = await jorn('POST', '/api/api-keys', { name: 'Kurs', scope: 'calendar' });
  const integ = (b) => fetch(base + '/api/integration/calendar', { method: 'POST', headers: { authorization: 'Bearer ' + k.body.token, 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json());
  assert.deepEqual(await integ({ source: 'kurs', replace_source: true, items: [
    { ext_key: 'KURS-A', kind: 'kurs', date: '2026-12-24', time: '18:00', title: 'Såkurs', signed_up: 8, capacity: 12 },
    { ext_key: 'KURS-B', kind: 'kurs', date: '2026-12-31', title: 'Beskjæring', signed_up: 3, capacity: 10 }] }), { added: 2, updated: 0, removed: 0 });
  await jorn('POST', '/api/calendar', { kind: 'husk', week: '2026-W52', title: 'Klargjør stikkebrett' });
  const d = (await jorn('GET', '/api/dashboard')).body;
  assert.equal(d.salad.length, 1);
  assert.deepEqual(d.salad[0].lines[0], { name: 'Kasse salatmix', qty: 4, packed: null, unit: 'kasse' });
  assert.deepEqual(d.standing.map((x) => x.name), ['Måkestad']);
  assert.deepEqual(d.standing[0].lines.map((l) => [l.name, l.qty]), [['Kasse salatmix', 30], ['Salat Mini (Mirabelle)', null]]);
  const dl = d.deliveries.find((x) => x.title === 'LOG 7');
  assert.equal(dl.plants, 391);
  assert.deepEqual(dl.other, ['Torv (10 sekk)', 'Salat Alzevir (1 pk à 5K)']);
  assert.deepEqual(d.courses.map((c) => c.title), ['Såkurs', 'Beskjæring']);
  assert.ok(d.days[3].items.some((e) => e.type === 'kurs' && e.signed_up === 8));
  assert.deepEqual(d.husk.map((x) => x.title), ['Klargjør stikkebrett']);
  assert.equal(d.sowing.trays, 7.5);
  // replace_source fjerner kurs som er tatt bort
  assert.equal((await integ({ source: 'kurs', replace_source: true, items: [{ ext_key: 'KURS-A', kind: 'kurs', date: '2026-12-24', title: 'Såkurs', signed_up: 9, capacity: 12 }] })).removed, 1);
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

test('ukeoversikt: vær neste 5 dager og klima fra HortiMaX', async () => {
  const jorn = await client('jorn@x.no');
  const days = ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']
    .map((date, i) => ({ date, min: -i, max: 3, night_min: -i - 1, wind_max: 5 + i, gust_max: 9 + i, precip: 1, symbol: 'cloudy' }));
  db.prepare("INSERT INTO settings (key, value) VALUES ('weather_cache', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify({ fetched_at: '2026-12-21 09:00:00', days }));
  const k = await jorn('POST', '/api/api-keys', { name: 'HortiMaX', scope: 'climate' });
  const post = (b) => fetch(base + '/api/integration/climate', { method: 'POST', headers: { authorization: 'Bearer ' + k.body.token, 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json());
  assert.deepEqual(await post({ readings: [
    { site: 'toppe', area: 'Avd. 1', ts: '2026-12-21 09:00', temp: 12.4, rh: 70 }, { site: 'toppe', area: 'Avd. 1', ts: '2026-12-21 12:00', temp: 15.1 },
    { site: 'toppe', area: 'Ute', ts: '2026-12-21 09:00', temp: -3.2, radiation: 12 }, { site: 'baergen', area: 'Avd. 2', ts: '2026-12-21 09:00', temp: 8 }],
    daily: [{ site: 'toppe', area: 'Avd. 1', date: '2026-12-21', temp_min: 10.9, temp_max: 16.0 }, { site: 'toppe', area: 'Ute', date: '2026-12-21', radiation_sum: 85 }] }), { readings: 4, daily: 2 });
  assert.equal((await post({ readings: [{ site: 'x', area: 'A', ts: '2026-12-21 09:00' }] })).error, 'invalid_reading');
  const d = (await jorn('GET', '/api/dashboard')).body;
  assert.deepEqual(d.weather.days.map((x) => x.date), ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']);
  const t = d.climate.find((x) => x.site === 'toppe');
  assert.deepEqual(t.areas.map((a) => [a.area, a.min, a.max]), [['Avd. 1', 10.9, 16], ['Ute', -3.2, -3.2]]);
  assert.equal(t.radiation_sum, 85);
  assert.equal(d.climate.find((x) => x.site === 'baergen').areas[0].max, 8);
});
