const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { open } = require('../server/db');
const { createApp } = require('../server/app');
const auth = require('../server/auth');

let clock = '2027-01-04T08:00';
const db = open(':memory:');
const { server } = createApp(db, { now: () => clock, today: () => clock.slice(0, 10), filesDir: fs.mkdtempSync(path.join(os.tmpdir(), 'files-')) });
let base;
const mk = (name, email, role, comp = 'toppe') => db.prepare('INSERT INTO users (name, email, role, companies, pass_hash, must_change_password) VALUES (?,?,?,?,?,0)')
  .run(name, email, role, comp, auth.hashPassword('passord123'));
async function client(email) {
  const r = await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ email, password: 'passord123' }) });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  return async (m, p, b) => { const x = await fetch(base + p, { method: m, headers: { cookie, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return { status: x.status, body: await x.json() }; };
}
test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  mk('Jørn Erik', 'jorn@x.no', 'admin', 'toppe,baergen'); mk('Mykola K', 'mykola@x.no', 'ansatt'); mk('Kristofer U', 'kris@x.no', 'ansatt', 'baergen');
});
test.after(() => server.close());

test('beskjeder: publiseres, vises til riktige ansatte, «Lest», oversettes av jobben, utløper', async () => {
  const jorn = await client('jorn@x.no'), my = await client('mykola@x.no'), kr = await client('kris@x.no');
  assert.equal((await my('POST', '/api/announcements', { body_no: 'x' })).status, 403);
  const a = (await jorn('POST', '/api/announcements', { body_no: 'Husk å stenge luka i avd 4 før dere går.', company: 'toppe', important: true, expires_on: '2027-01-08' })).body.id;
  let m = (await my('GET', '/api/announcements')).body.announcements;
  assert.equal(m.length, 1);
  assert.equal(m[0].important, true);
  assert.equal(m[0].body_uk, null);                     // ikke oversatt ennå
  assert.equal((await kr('GET', '/api/announcements')).body.announcements.length, 0);  // bare Toppe Gartneri
  // Oversettelsesjobben
  const k = (await jorn('POST', '/api/api-keys', { name: 'Oversett', scope: 'translate' })).body.token;
  const integ = (meth, p, b) => fetch(base + p, { method: meth, headers: { authorization: 'Bearer ' + k, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }).then((r) => r.json());
  const todo = await integ('GET', '/api/integration/announcements-translate');
  assert.deepEqual(todo.announcements.map((x) => x.id), [a]);
  assert.deepEqual(await integ('PUT', `/api/integration/announcements-translate/${a}`, { body_en: 'Remember to close the vent in dept 4 before you leave.', body_uk: 'Не забудьте закрити кватирку у відділенні 4, перш ніж піти.', src: todo.announcements[0].body_no }), { ok: true });
  m = (await my('GET', '/api/announcements')).body.announcements;
  assert.match(m[0].body_uk, /кватирку/);
  assert.equal((await integ('GET', '/api/integration/announcements-translate')).announcements.length, 0);
  // Lest
  await my('POST', `/api/announcements/${a}/read`);
  assert.equal((await my('GET', '/api/announcements')).body.announcements[0].read, true);
  let all = (await jorn('GET', '/api/announcements/all')).body.announcements[0];
  assert.deepEqual([all.read_by.map((r) => r.name), all.not_read, all.translated], [['Mykola K'], [], true]);
  // Endret tekst: ulest igjen og må oversettes på nytt
  await jorn('PATCH', `/api/announcements/${a}`, { body_no: 'Husk å stenge luka i avd 4 og 5 før dere går.' });
  m = (await my('GET', '/api/announcements')).body.announcements;
  assert.equal(m[0].read, false);
  assert.equal(m[0].body_uk, null);
  assert.equal((await integ('PUT', `/api/integration/announcements-translate/${a}`, { body_en: 'x', body_uk: 'y', src: 'Husk å stenge luka i avd 4 før dere går.' })).skipped, 'text_changed');
  // Utløper etter 8.1.
  clock = '2027-01-09T08:00';
  assert.equal((await my('GET', '/api/announcements')).body.announcements.length, 0);
});
