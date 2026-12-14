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

test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  mkUser('Jørn', 'jorn@x.no', 'admin', 'toppe,baergen');
  mkUser('Kari', 'kari@x.no', 'ansatt', 'toppe');
  mkUser('Ola', 'ola@x.no', 'ansatt', 'baergen');
});
test.after(() => server.close());
const uid = (email) => db.prepare('SELECT id FROM users WHERE email = ?').get(email).id;

test('vakter: ukemal, endring, fri, ferie, kopier uke, hvem jobber i dag', async () => {
  const jorn = await client('jorn@x.no');
  const kari = await client('kari@x.no');
  const K = uid('kari@x.no'), O = uid('ola@x.no');
  // Mal: Kari man–fre 07–15 i sesongen, Ola man+tir 08–16
  let r = await jorn('PUT', `/api/plan/templates/${K}`, { valid_from: '2027-04-01', valid_to: '2027-10-15', rows: [1, 2, 3, 4, 5].map((d) => ({ weekday: d, start: '07:00', end: '15:00' })) });
  assert.equal(r.status, 200);
  await jorn('PUT', `/api/plan/templates/${O}`, { rows: [{ weekday: 1, start: '08:00', end: '16:00' }, { weekday: 2, start: '08:00', end: '16:00' }] });
  assert.equal((await kari('PUT', `/api/plan/templates/${K}`, { rows: [] })).status, 403);
  // Endring: Kari fri onsdag, Ola kort dag mandag
  await jorn('PUT', '/api/plan/shift', { user_id: K, date: '2027-05-12', off: true });
  await jorn('PUT', '/api/plan/shift', { user_id: O, date: '2027-05-10', start: '10:00', end: '14:00' });
  // Ferie for Kari fredag
  db.prepare("INSERT INTO absences (user_id, type, date_from, date_to, status) VALUES (?, 'ferie', '2027-05-14', '2027-05-14', 'approved')").run(K);
  const wk = (await jorn('GET', '/api/plan/week?week=2027-W19')).body;
  const kariDays = wk.shifts.find((s) => s.user_id === K).days;
  assert.deepEqual(kariDays.map((d) => (d ? (d.off ? (d.absence || 'fri') : d.start) : null)), ['07:00', '07:00', 'fri', '07:00', 'ferie', null, null]);
  // Utenfor malens periode: ingen vakt
  const winter = (await jorn('GET', '/api/plan/week?week=2027-W03')).body;
  assert.ok(winter.shifts.find((s) => s.user_id === K).days.every((d) => d === null));
  // Ansatt ser bare egen vaktrad, men hvem som jobber i dag
  const kw = (await kari('GET', '/api/plan/week?week=2027-W19')).body;
  assert.equal(kw.shifts.length, 1);
  const day = (await kari('GET', '/api/plan/day')).body;
  assert.deepEqual(day.who.map((w) => [w.name, w.shift.start]).sort(), [['Kari', '07:00'], ['Ola', '10:00']]);
  // Kopier uke 19 → 20: Karis fri onsdag følger med, malen ellers uendret
  r = await jorn('POST', '/api/plan/copy-week', { week: '2027-W20' });
  const w20 = (await jorn('GET', '/api/plan/week?week=2027-W20')).body.shifts.find((s) => s.user_id === K).days;
  assert.equal(w20[2].off, true);
  assert.equal(w20[0].start, '07:00');
  // Tilbake til malen
  await jorn('PUT', '/api/plan/shift', { user_id: K, date: '2027-05-19', reset: true });
  assert.equal((await jorn('GET', '/api/plan/week?week=2027-W20')).body.shifts.find((s) => s.user_id === K).days[2].start, '07:00');
});

test('oppgaver: dag/uke, ledige, egne, faste, tid, ikke utført', async () => {
  const jorn = await client('jorn@x.no');
  const kari = await client('kari@x.no');
  const ola = await client('ola@x.no');
  const K = uid('kari@x.no'), O = uid('ola@x.no');
  const t1 = (await jorn('POST', '/api/tasks', { title: 'Vaske tunnel 4', date: '2027-05-10', user_ids: [K], estimate_hours: 4 })).body.task;
  const t2 = (await jorn('POST', '/api/tasks', { title: 'Rydde lageret', week: '2027-W19' })).body.task; // ledig, hele uka
  const t3 = (await jorn('POST', '/api/tasks', { title: 'Plukke', date: '2027-05-10', user_ids: [O] })).body.task;
  const s = await jorn('POST', '/api/tasks', { title: 'Kontrollrunde', date: '2027-05-10', user_ids: [K], repeat: { weekdays: [1, 4], every_weeks: 1 } });
  assert.ok(s.body.series_id);
  // Kari ser egne + ledige, ikke Olas
  const kt = (await kari('GET', '/api/plan/day')).body.tasks.map((t) => t.title).sort();
  assert.deepEqual(kt, ['Kontrollrunde', 'Rydde lageret', 'Vaske tunnel 4']);
  assert.equal((await kari('GET', `/api/tasks/${t3.id}`)).status, 404);
  // Faste oppgaver dukker opp torsdag og neste mandag
  const w19 = (await jorn('GET', '/api/plan/week?week=2027-W19')).body.tasks.filter((t) => t.title === 'Kontrollrunde').map((t) => t.date);
  assert.deepEqual(w19, ['2027-05-10', '2027-05-13']);
  assert.equal((await jorn('GET', '/api/plan/week?week=2027-W20')).body.tasks.filter((t) => t.title === 'Kontrollrunde').length, 2);
  // Tid: to trykk, angre ett
  await kari('POST', `/api/tasks/${t1.id}/time`, { hours: 2 });
  await kari('POST', `/api/tasks/${t1.id}/time`, { hours: 2 });
  let t = (await kari('DELETE', `/api/tasks/${t1.id}/time`)).body.task;
  assert.equal(t.logged_hours, 2);
  db.prepare("INSERT INTO task_time (task_id, user_id, date, hours) VALUES (?, ?, '2027-05-11', 3.5)").run(t1.id, K);
  t = (await jorn('GET', `/api/tasks/${t1.id}`)).body.task;
  assert.equal(t.logged_hours, 5.5); assert.equal(t.logged_days, 2); assert.equal(t.estimate_hours, 4);
  // Ta ledig oppgave, kryss av
  t = (await ola('POST', `/api/tasks/${t2.id}/take`)).body.task;
  assert.deepEqual(t.assignees.map((a) => a.name), ['Ola']);
  t = (await ola('POST', `/api/tasks/${t2.id}/done`, {})).body.task;
  assert.ok(t.done_at);
  // Egen oppgave: kan slette egen, ikke admins
  const own = (await kari('POST', '/api/tasks', { title: 'Bytte hansker', date: '2027-05-10', user_ids: [O] })).body.task;
  assert.deepEqual(own.assignees.map((a) => a.name), ['Kari']);
  assert.equal((await kari('DELETE', `/api/tasks/${t1.id}`)).status, 403);
  assert.equal((await kari('DELETE', `/api/tasks/${own.id}`)).status, 200);
  // Ikke utført (dato før i dag) → vinterlista
  const old = (await jorn('POST', '/api/tasks', { title: 'Male bod', date: '2027-05-03', user_ids: [K] })).body.task;
  const od = (await jorn('GET', '/api/tasks-overdue')).body.tasks.map((x) => x.title);
  assert.ok(od.includes('Male bod'));
  await jorn('POST', `/api/tasks/${old.id}/to-winter`);
  assert.ok((await jorn('GET', '/api/winter')).body.items.some((w) => w.title === 'Male bod' && w.status === 'godkjent'));
});

test('vinterlista: forslag, godkjenning, planlegging, ferdig', async () => {
  const jorn = await client('jorn@x.no');
  const kari = await client('kari@x.no');
  const ola = await client('ola@x.no');
  const r = await kari('POST', '/api/winter', { title: 'Bytte plast tunnel 2', size: 'stor' });
  assert.equal(r.body.status, 'forslag');
  assert.equal((await jorn('GET', '/api/admin/counts')).body.winter_suggestions, 1);
  assert.ok(!(await ola('GET', '/api/winter')).body.items.some((w) => w.id === r.body.id)); // andres forslag er skjult
  assert.equal((await kari('PATCH', `/api/winter/${r.body.id}`, { status: 'godkjent' })).status, 403);
  await jorn('PATCH', `/api/winter/${r.body.id}`, { status: 'godkjent', priority: 1 });
  assert.ok((await ola('GET', '/api/winter')).body.items.some((w) => w.id === r.body.id));
  const task = (await jorn('POST', '/api/tasks', { title: 'Bytte plast tunnel 2', week: '2027-W45', user_ids: [uid('ola@x.no')], winter_id: r.body.id })).body.task;
  let w = (await jorn('GET', '/api/winter')).body.items.find((x) => x.id === r.body.id);
  assert.equal(w.status, 'planlagt'); assert.equal(w.task_week, '2027-W45');
  await ola('POST', `/api/tasks/${task.id}/done`, {});
  w = (await jorn('GET', '/api/winter')).body.items.find((x) => x.id === r.body.id);
  assert.equal(w.status, 'ferdig');
});

test('oppgaver: bilder fra admin, fra den ansatte og på faste oppgaver', async () => {
  const jorn = await client('jorn@x.no');
  const kari = await client('kari@x.no');
  const ola = await client('ola@x.no');
  const K = uid('kari@x.no');
  const up = async (c, n) => (await c('POST', '/api/files', new TextEncoder().encode('img' + n), { 'content-type': 'image/jpeg', 'x-filename': `b${n}.jpg` })).body.file.id;
  const f1 = await up(jorn, 1), f2 = await up(jorn, 2);
  const t = (await jorn('POST', '/api/tasks', { title: 'Beskjære hekken', date: '2027-05-11', user_ids: [K], photo_ids: [f1, 99999] })).body.task;
  assert.deepEqual(t.photo_ids, [f1]);
  // Kari legger til et bilde, Ola (ikke tildelt) kan ikke
  const f3 = await up(kari, 3);
  const after = (await kari('POST', `/api/tasks/${t.id}/photos`, { file_id: f3 })).body.task;
  assert.deepEqual(after.photo_ids, [f1, f3]);
  assert.equal((await ola('POST', `/api/tasks/${t.id}/photos`, { file_id: f3 })).status, 404);
  // Admin bytter bilder
  const ed = (await jorn('PATCH', `/api/tasks/${t.id}`, { photo_ids: [f2] })).body.task;
  assert.deepEqual(ed.photo_ids, [f2]);
  // Fast oppgave: bildet følger med alle forekomster
  await jorn('POST', '/api/tasks', { title: 'Sjekke vanning', date: '2027-06-07', user_ids: [K], photo_ids: [f1], repeat: { weekdays: [1], every_weeks: 1 } });
  const w = (await jorn('GET', '/api/plan/week?week=2027-W24')).body.tasks.find((x) => x.title === 'Sjekke vanning');
  assert.deepEqual(w.photo_ids, [f1]);
  // Vinterlista: bildet følger med når gjøremålet planlegges
  const wi = await kari('POST', '/api/winter', { title: 'Male bod', photo_ids: [f3] });
  await jorn('PATCH', `/api/winter/${wi.body.id}`, { status: 'godkjent' });
  const planned = (await jorn('POST', '/api/tasks', { title: 'Male bod', week: '2027-W45', winter_id: wi.body.id })).body.task;
  assert.deepEqual(planned.photo_ids, [f3]);
});

test('vinterlista: valgfritt sted som fritekst', async () => {
  const kari = await client('kari@x.no');
  const r = await kari('POST', '/api/winter', { title: 'Rydde låven', location_text: 'Låven' });
  const it = (await kari('GET', '/api/winter')).body.items.find((x) => x.id === r.body.id);
  assert.equal(it.location_text, 'Låven');
  assert.equal(it.area_id, null);
});
