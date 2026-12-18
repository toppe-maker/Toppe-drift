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
  mkUser('Vu', 'vu@x.no', 'ansatt', 'baergen');
});
test.after(() => server.close());
const SIG = 'data:image/png;base64,iVBORw0KGgo=';

test('SJA: utkast, signaturer, godkjenning, avslutning, mal og utskrift', async () => {
  const jorn = await client('jorn@x.no');
  const kari = await client('kari@x.no');
  const vu = await client('vu@x.no');
  const uid = (e) => db.prepare('SELECT id FROM users WHERE email = ?').get(e).id;
  // Kari lager SJA – blir leder, dato i dag
  let r = await kari('POST', '/api/sja', { title: 'Skifte glass på taket i veksthus 2', place: 'Veksthus 2', participants: [uid('vu@x.no')],
    hazards: ['hoyde', 'glass', 'tull'], ppe: ['hjelm', 'fall'], steps: [{ step: 'Sette opp lift', hazard: 'Velt', prob: 2, cons: 3, measures: 'Fast underlag, støtteben', responsible: 'Kari' }, { step: '' }] });
  let s = r.body.item;
  assert.equal(s.leader_name, 'Kari');
  assert.equal(s.date, '2027-05-10');
  assert.deepEqual(s.hazards, ['hoyde', 'glass']);
  assert.equal(s.steps.length, 1);
  assert.equal(s.max_risk, 6);
  // Godkjenning krever konklusjon og signaturer
  assert.equal((await kari('POST', `/api/sja/${s.id}/approve`)).body.error, 'missing_conclusion');
  await kari('PATCH', `/api/sja/${s.id}`, { conclusion: 'nei' });
  assert.equal((await kari('POST', `/api/sja/${s.id}/approve`)).body.error, 'sja_stop');
  await kari('PATCH', `/api/sja/${s.id}`, { conclusion: 'ja_tiltak' });
  assert.equal((await kari('POST', `/api/sja/${s.id}/approve`)).body.error, 'missing_signatures');
  await kari('POST', `/api/sja/${s.id}/sign`, { sig: SIG });
  await vu('POST', `/api/sja/${s.id}/sign`, { sig: SIG });
  // Endring av innhold nullstiller signaturene
  r = await kari('PATCH', `/api/sja/${s.id}`, { emergency: 'Ring 113. Førstehjelpsskrin i pakkerommet.' });
  assert.equal(r.body.signatures_reset, true);
  assert.equal(r.body.item.signatures.length, 0);
  await kari('POST', `/api/sja/${s.id}/sign`, { sig: SIG });
  await vu('POST', `/api/sja/${s.id}/sign`, { sig: SIG });
  // Vu er ikke leder → kan ikke godkjenne
  assert.equal((await vu('POST', `/api/sja/${s.id}/approve`)).status, 403);
  r = await kari('POST', `/api/sja/${s.id}/approve`);
  assert.equal(r.body.item.status, 'godkjent');
  assert.equal((await kari('PATCH', `/api/sja/${s.id}`, { title: 'x' })).body.error, 'sja_locked');
  // Listen viser ikke selve signaturbildene
  const list = (await vu('GET', '/api/sja')).body.items;
  assert.equal(list[0].signatures[0].sig, undefined);
  r = await vu('POST', `/api/sja/${s.id}/close`, { after_note: 'Gikk fint. Bør ha to støtteben ekstra.' });
  assert.equal(r.body.item.status, 'avsluttet');
  // Utskrift
  const cookie = db.prepare('SELECT token FROM sessions LIMIT 1').get();
  const res = await jorn('GET', `/api/sja/${s.id}/print`);
  assert.match(res.text || JSON.stringify(res.body), /Skifte glass/);
  // Mal (bare admin), og ny SJA fra mal
  assert.equal((await kari('POST', `/api/sja/${s.id}/template`, {})).status, 403);
  const tpl = (await jorn('POST', `/api/sja/${s.id}/template`, { title: 'Arbeid på tak i veksthus' })).body.item;
  assert.equal(tpl.is_template, 1);
  assert.equal(tpl.steps.length, 1);
  assert.equal((await kari('GET', '/api/sja?templates=1')).body.items.length, 1);
  assert.equal((await kari('POST', '/api/sja', { title: 'x', is_template: true })).status, 403);
  // Andre kan ikke endre en SJA de ikke er med på
  const other = (await jorn('POST', '/api/sja', { title: 'Sveising', steps: [] })).body.item;
  assert.equal((await kari('PATCH', `/api/sja/${other.id}`, { title: 'y' })).status, 403);
  assert.equal((await kari('POST', `/api/sja/${other.id}/sign`, { sig: 'nope' })).body.error, 'invalid_signature');
});
