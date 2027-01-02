const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { open } = require('../server/db');
const { createApp } = require('../server/app');
const auth = require('../server/auth');

let clock = '2027-05-10T10:00';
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
const { dailyFromMet, nextYearly, addInterval } = require('../server/vedlikehold');

test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  mkUser('Jørn', 'jorn@x.no', 'admin', 'toppe,baergen');
  mkUser('Kari', 'kari@x.no', 'ansatt', 'toppe');
});
test.after(() => server.close());
const setWeather = (days) => db.prepare("INSERT INTO settings (key, value) VALUES ('weather_cache', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify({ fetched_at: 'x', days }));
const tasksFor = (id) => db.prepare('SELECT * FROM tasks WHERE maint_id = ? ORDER BY id').all(id);

test('datohjelpere og MET-data', () => {
  assert.equal(nextYearly('10-01', '2027-05-10'), '2027-10-01');
  assert.equal(nextYearly('04-15', '2027-05-10'), '2028-04-15');
  assert.equal(nextYearly('05-10', '2027-05-10', true), '2028-05-10');
  assert.equal(addInterval('2027-01-31', 1, 'month'), '2027-02-28');
  assert.equal(addInterval('2027-05-10', 2, 'week'), '2027-05-24');
  const met = { properties: { timeseries: [
    { time: '2027-01-10T22:00:00Z', data: { instant: { details: { air_temperature: -2 } } } },
    { time: '2027-01-11T06:00:00Z', data: { instant: { details: { air_temperature: -4.4 } }, next_6_hours: { details: { air_temperature_min: -5.1, air_temperature_max: -1 } } } },
    { time: '2027-01-11T12:00:00Z', data: { instant: { details: { air_temperature: 1.2 } } } } ] } };
  // 22:00Z 10.1. = 23:00 norsk tid samme dag
  assert.deepEqual(dailyFromMet(met).map(({ date, min, max }) => ({ date, min, max })), [{ date: '2027-01-10', min: -2, max: -2 }, { date: '2027-01-11', min: -5.1, max: 1.2 }]);
  // Natt til 11.1.: målinger fra kl. 20 kvelden før til kl. 08 (kl. 23 = -2, kl. 07 = -4,4)
  const met2 = { properties: { timeseries: [
    { time: '2027-01-10T22:00:00Z', data: { instant: { details: { air_temperature: -2, wind_speed: 4, wind_speed_of_gust: 7, wind_from_direction: 200 } }, next_1_hours: { summary: { symbol_code: 'cloudy' }, details: { precipitation_amount: 0.4 } } } },
    { time: '2027-01-11T06:00:00Z', data: { instant: { details: { air_temperature: -4.4, wind_speed: 3 } }, next_1_hours: { summary: { symbol_code: 'clearsky_night' }, details: { precipitation_amount: 0 } } } },
    { time: '2027-01-11T12:00:00Z', data: { instant: { details: { air_temperature: 1.2, wind_speed: 11.3, wind_speed_of_gust: 17.9, wind_from_direction: 270 } }, next_1_hours: { summary: { symbol_code: 'rain' }, details: { precipitation_amount: 1.5 } } } } ] } };
  const d11 = dailyFromMet(met2).find((x) => x.date === '2027-01-11');
  assert.deepEqual([d11.night_min, d11.wind_max, d11.gust_max, d11.wind_dir, d11.precip, d11.symbol], [-4.4, 11.3, 17.9, 270, 1.5, 'rain']);
});

test('vedlikehold: intervall, kvittering via oppgave og direkte, hopp over', async () => {
  const jorn = await client('jorn@x.no');
  const kari = await client('kari@x.no');
  const kariId = db.prepare("SELECT id FROM users WHERE email = 'kari@x.no'").get().id;
  assert.equal((await jorn('POST', '/api/maint', { title: 'x', kind: 'interval', every_n: 0, every_unit: 'week', next_due: '2027-05-12' })).body.error, 'invalid_interval');
  assert.equal((await kari('POST', '/api/maint', { title: 'x' })).status, 403);
  // Forfaller om 2 dager, legges inn 3 dager før → oppgave nå, på forfallsdatoen
  let r = await jorn('POST', '/api/maint', { title: 'Rense filter på vanningsanlegget', kind: 'interval', every_n: 2, every_unit: 'week', next_due: '2027-05-12', lead_days: 3,
    responsible_id: kariId, external: true, vendor: 'Rør AS', vendor_contact: '55 00 00 00', description: 'Filteret sitter under benken.' });
  const m = r.body.item;
  assert.equal(m.open_task.date, '2027-05-12');
  let t = tasksFor(m.id)[0];
  assert.match(t.notes, /Utføres av ekstern: Rør AS \(55 00 00 00\)/);
  assert.deepEqual(db.prepare('SELECT user_id FROM task_assignees WHERE task_id = ?').all(t.id).map((x) => x.user_id), [kariId]);
  // Ingen dobbel oppgave ved ny gjennomgang
  await jorn('GET', '/api/maint');
  assert.equal(tasksFor(m.id).length, 1);
  // Kari krysser av i arbeidsplanen → logg og neste dato i fast rytme (12.5. + 2 uker)
  await kari('POST', `/api/tasks/${t.id}/done`, { done: true });
  r = await kari('GET', `/api/maint/${m.id}`);
  assert.equal(r.body.item.next_due, '2027-05-26');
  assert.equal(r.body.item.open_task, null);
  assert.deepEqual(r.body.item.log.map((l) => [l.type, l.user_name, l.vendor]), [['utfort', 'Kari', 'Rør AS']]);
  // Angrer avkrysning → tilbake
  await kari('POST', `/api/tasks/${t.id}/done`, { done: false });
  r = await kari('GET', `/api/maint/${m.id}`);
  assert.equal(r.body.item.next_due, '2027-05-12');
  assert.equal(r.body.item.log.length, 0);
  assert.equal(r.body.item.open_task.id, t.id);
  // Kvitter direkte med kommentar → oppgaven blir ferdig
  r = await kari('POST', `/api/maint/${m.id}/done`, { note: 'Byttet pakning' });
  assert.equal(r.body.item.next_due, '2027-05-26');
  assert.ok(db.prepare('SELECT done_at FROM tasks WHERE id = ?').get(t.id).done_at);
  // Ny oppgave når tiden kommer
  clock = '2027-05-23T08:00';
  await jorn('GET', '/api/maint');
  t = tasksFor(m.id)[1];
  assert.equal(t.date, '2027-05-26');
  // Admin sletter oppgaven = hopp over
  await jorn('DELETE', `/api/tasks/${t.id}`);
  r = await jorn('GET', `/api/maint/${m.id}`);
  assert.equal(r.body.item.next_due, '2027-06-09');
  assert.equal(r.body.item.log[0].type, 'hoppet_over');
  assert.equal(tasksFor(m.id).length, 1);
  // Kvittert sent: hopper til neste dato i rytmen etter utført-datoen
  clock = '2027-07-01T08:00';
  r = await kari('POST', `/api/maint/${m.id}/done`, {});
  assert.equal(r.body.item.next_due, '2027-07-07');
});

test('vedlikehold: årlig (høst/vår) og ved behov', async () => {
  const jorn = await client('jorn@x.no');
  clock = '2027-09-20T08:00';
  const r = await jorn('POST', '/api/maint', { title: 'Lukke lukene rundt aggregatet', kind: 'yearly', yearly_md: '10-01', lead_days: 7 });
  assert.equal(r.body.item.next_due, '2027-10-01');
  assert.equal(r.body.item.open_task, null);
  clock = '2027-09-25T08:00';
  await jorn('GET', '/api/maint');
  const m = (await jorn('GET', `/api/maint/${r.body.item.id}`)).body.item;
  assert.equal(m.open_task.date, '2027-10-01');
  await jorn('POST', `/api/maint/${m.id}/done`, {});
  assert.equal((await jorn('GET', `/api/maint/${m.id}`)).body.item.next_due, '2028-10-01');
  const b = (await jorn('POST', '/api/maint', { title: 'Bytte lysrør', kind: 'none' })).body.item;
  assert.equal(b.open_task, null);
  const tk = await jorn('POST', `/api/maint/${b.id}/task`, { date: '2027-09-27' });
  assert.ok(tk.body.task_id);
  assert.equal((await jorn('POST', `/api/maint/${b.id}/task`, {})).body.error, 'task_exists');
});

test('vedlikehold: værstyrt – kulde og varme, og når været snur', async () => {
  const jorn = await client('jorn@x.no');
  clock = '2027-01-10T08:00';
  const cold = (await jorn('POST', '/api/maint', { title: 'Sett på pumpa i fjøset og åpne kranen ved gjødslingsanlegget', kind: 'weather',
    rules: [{ kind: 'min_le', temp: -3, days: 1 }, { kind: 'min_le', temp: 0, days: 2 }], undo_title: 'Slå av pumpa i fjøset' })).body.item;
  const warm = (await jorn('POST', '/api/maint', { title: 'Åpne døra til kjølemotoren', kind: 'weather', rules: [{ kind: 'max_ge', temp: 20, days: 2 }] })).body.item;
  assert.equal((await jorn('POST', '/api/maint', { title: 'x', kind: 'weather', rules: [] })).body.error, 'invalid_rules');
  // Én dag med -1: ikke nok
  setWeather([{ date: '2027-01-10', min: 2, max: 6 }, { date: '2027-01-11', min: -1, max: 3 }, { date: '2027-01-12', min: 1, max: 4 }]);
  await jorn('GET', '/api/maint');
  assert.equal(tasksFor(cold.id).length, 0);
  // To dager med minus → oppgave i dag
  setWeather([{ date: '2027-01-10', min: 2, max: 6 }, { date: '2027-01-11', min: -1, max: 3 }, { date: '2027-01-12', min: -0.5, max: 2 }]);
  await jorn('GET', '/api/maint');
  let ts = tasksFor(cold.id);
  assert.equal(ts.length, 1);
  assert.equal(ts[0].date, '2027-01-10');
  assert.match(ts[0].notes, /ned mot -1 °C 11\.1\.–12\.1\./);
  // Fortsatt kaldt → ingen ny oppgave
  setWeather([{ date: '2027-01-11', min: -6, max: -1 }]);
  clock = '2027-01-11T08:00';
  await jorn('GET', '/api/maint');
  assert.equal(tasksFor(cold.id).length, 1);
  // Mildvær → «Slå av pumpa»
  setWeather([{ date: '2027-01-14', min: 3, max: 8 }, { date: '2027-01-15', min: 4, max: 9 }]);
  clock = '2027-01-14T08:00';
  await jorn('GET', '/api/maint');
  ts = tasksFor(cold.id);
  assert.deepEqual(ts.map((x) => x.title), ['Sett på pumpa i fjøset og åpne kranen ved gjødslingsanlegget', 'Slå av pumpa i fjøset']);
  const item = (await jorn('GET', `/api/maint/${cold.id}`)).body.item;
  assert.equal(item.weather_active, 0);
  assert.deepEqual(item.log.map((l) => l.type), ['vaer_slutt', 'vaervarsel']);
  // Varme: 21 og 22 grader to dager
  setWeather([{ date: '2027-06-01', min: 12, max: 21 }, { date: '2027-06-02', min: 13, max: 22.5 }]);
  clock = '2027-06-01T08:00';
  await jorn('GET', '/api/maint');
  assert.equal(tasksFor(warm.id).length, 1);
  assert.equal((await jorn('GET', '/api/maint')).body.items.find((x) => x.id === warm.id).weather_active, 1);
});

test('vedlikehold: fast dag i måneden og siste arbeidsdag, flyttes til forrige arbeidsdag', async () => {
  const jorn = await client('jorn@x.no');
  clock = '2027-07-20T08:00';
  const a = (await jorn('POST', '/api/maint', { title: 'Lønn Kristofer', kind: 'interval', every_n: 1, every_unit: 'month', month_rule: '25', lead_days: 2 })).body.item;
  assert.equal(a.next_due, '2027-07-23');          // 25.7.2027 er søndag → fredag 23.
  const b = (await jorn('POST', '/api/maint', { title: 'Lønn resten', kind: 'interval', every_n: 1, every_unit: 'month', month_rule: 'last' })).body.item;
  assert.equal(b.next_due, '2027-07-30');          // 31.7.2027 er lørdag → fredag 30.
  await jorn('POST', `/api/maint/${a.id}/done`, { date: '2027-07-23' });
  assert.equal((await jorn('GET', `/api/maint/${a.id}`)).body.item.next_due, '2027-08-25');
  await jorn('POST', `/api/maint/${b.id}/done`, { date: '2027-07-30' });
  assert.equal((await jorn('GET', `/api/maint/${b.id}`)).body.item.next_due, '2027-08-31');
  // Helligdag: 1. og 2. juledag – 25.12.2027 er lørdag → 24.12.
  clock = '2027-12-01T08:00';
  const c = (await jorn('POST', '/api/maint', { title: 'Lønn des', kind: 'interval', every_n: 1, every_unit: 'month', month_rule: '25' })).body.item;
  assert.equal(c.next_due, '2027-12-24');
  assert.equal((await jorn('POST', '/api/maint', { title: 'x', kind: 'interval', every_n: 1, every_unit: 'month', month_rule: '32' })).body.error, 'invalid_date');
});

test('flytter oppgaven i arbeidsplanen når neste dato endres', async () => {
  clock = '2027-06-01T10:00';
  const j = await client('jorn@x.no');
  const r = await j('POST', '/api/maint', { title: 'Flyttetest', company: 'toppe', kind: 'interval', every_n: 3, every_unit: 'month', lead_days: 3, next_due: '2027-06-02' });
  const id = r.body.item.id;
  await j('POST', '/api/maint/tick', {}).catch(() => {});
  let item = (await j('PATCH', `/api/maint/${id}`, { ...r.body.item, next_due: '2027-06-02' })).body.item;
  let open = tasksFor(id).filter((t) => !t.done_at);
  assert.equal(open.length, 1); assert.equal(open[0].date, '2027-06-02');
  // Flytt to dager: oppgaven følger med
  item = (await j('PATCH', `/api/maint/${id}`, { ...item, next_due: '2027-06-04' })).body.item;
  open = tasksFor(id).filter((t) => !t.done_at);
  assert.equal(open.length, 1); assert.equal(open[0].date, '2027-06-04');
  // Flytt langt fram: oppgaven fjernes til den skal vises igjen
  item = (await j('PATCH', `/api/maint/${id}`, { ...item, next_due: '2027-07-01' })).body.item;
  assert.equal(tasksFor(id).filter((t) => !t.done_at).length, 0);
  assert.equal(item.next_due, '2027-07-01');
});

test('fast dag i måneden kan flyttes én gang', async () => {
  clock = '2027-06-01T10:00';
  const j = await client('jorn@x.no');
  const r = await j('POST', '/api/maint', { title: 'Lønntest', company: 'toppe', kind: 'interval', every_n: 1, every_unit: 'month', month_rule: 'last', lead_days: 2 });
  assert.equal(r.body.item.next_due, '2027-06-30');
  const u = await j('PATCH', `/api/maint/${r.body.item.id}`, { ...r.body.item, next_due: '2027-06-29' });
  assert.equal(u.body.item.next_due, '2027-06-29');
});
