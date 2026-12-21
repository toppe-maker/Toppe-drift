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
});
test.after(() => server.close());

test('ukrainsk: nytt skjema oversettes, endring markeres, redigering beholder ukrainsk', async () => {
  const jorn = await client('jorn@x.no');
  const key = (await jorn('POST', '/api/api-keys', { name: 'Oversetting', scope: 'translate' })).body.token;
  const call = (m, p, b) => fetch(base + p, { method: m, headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }).then(async (r) => ({ status: r.status, body: await r.json() }));
  assert.equal((await call('GET', '/api/integration/deliveries')).status, 401);
  const f = (await jorn('POST', '/api/forms', { kind: 'sjekkliste', title_no: 'Sjekk kjølerom', title_en: 'Check cooler', fields: [
    { type: 'yesno', label_no: 'Er døra lukket?', label_en: 'Is the door closed?', required: true },
    { type: 'choice', label_no: 'Temperatur', options_no: ['Under 4', 'Over 4'], required: true }] })).body.form;
  let r = await call('GET', '/api/integration/forms-uk');
  const mine = r.body.forms.find((x) => x.id === f.id);
  assert.ok(mine.title_stale);
  assert.deepEqual(mine.fields.map((x) => x.stale), [true, true]);
  // feil antall valg avvises
  assert.equal((await call('PUT', `/api/integration/forms-uk/${f.id}`, { fields: { [mine.fields[1].id]: { label_uk: 'Температура', options_uk: ['Нижче 4'] } } })).body.error, `invalid_options:${mine.fields[1].id}`);
  r = await call('PUT', `/api/integration/forms-uk/${f.id}`, { title_uk: 'Перевірка холодильної камери',
    fields: { [mine.fields[0].id]: { label_uk: 'Двері зачинені?' }, [mine.fields[1].id]: { label_uk: 'Температура', options_uk: ['Нижче 4', 'Вище 4'] } } });
  assert.deepEqual(r.body.still_missing, []);
  assert.equal((await call('GET', '/api/integration/forms-uk')).body.forms.some((x) => x.id === f.id), false);
  // Admin redigerer i appen: ukrainsk beholdes for uendrede felt, endret felt blir markert
  const cur = (await jorn('GET', `/api/forms/${f.id}`)).body.form;
  cur.fields[1].label_no = 'Temperatur i kjølerommet';
  await jorn('PATCH', `/api/forms/${f.id}`, { fields: cur.fields });
  const after = (await jorn('GET', `/api/forms/${f.id}`)).body.form;
  assert.equal(after.fields[0].label_uk, 'Двері зачинені?');
  r = await call('GET', '/api/integration/forms-uk');
  const again = r.body.forms.find((x) => x.id === f.id);
  assert.deepEqual(again.fields.map((x) => x.stale), [false, true]);
  assert.equal(again.title_stale, false);
  // Endret tittel markeres også
  await jorn('PATCH', `/api/forms/${f.id}`, { title_no: 'Kontroll av kjølerom' });
  assert.equal((await call('GET', '/api/integration/forms-uk')).body.forms.find((x) => x.id === f.id).title_stale, true);
});
