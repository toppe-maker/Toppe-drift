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
});
test.after(() => server.close());

test('håndbok: import, synlighet per selskap, redigering', async () => {
  const jorn = await client('jorn@x.no');
  const kari = await client('kari@x.no');
  const nodes = [
    { ref: 'ct:1', kind: 'folder', title: 'Førstehjelp', company: 'alle' },
    { ref: 'ct:2', parent_ref: 'ct:1', kind: 'link', title: 'HLR-film', url: 'https://youtu.be/abc' },
    { ref: 'ct:3', parent_ref: 'ct:1', kind: 'page', title: '113', body: 'Hvem, hva, hvor' },
    { ref: 'ct:4', kind: 'folder', title: 'Jordbær', company: 'baergen' },
    { ref: 'ct:5', parent_ref: 'ct:4', kind: 'link', title: 'Plukking', url: 'https://youtu.be/xyz' },
  ];
  let r = await jorn('POST', '/api/handbook/import', { nodes });
  assert.deepEqual(r.body, { added: 5, skipped: 0 });
  r = await jorn('POST', '/api/handbook/import', { nodes });
  assert.deepEqual(r.body, { added: 0, skipped: 5 });
  assert.equal((await kari('POST', '/api/handbook/import', { nodes })).status, 403);
  const seen = (await kari('GET', '/api/handbook')).body.nodes.map((n) => n.title);
  assert.deepEqual(seen.sort(), ['113', 'Førstehjelp', 'HLR-film']); // Bærgen-mappa skjult for Kari (bare Toppe)
  assert.equal((await jorn('GET', '/api/handbook')).body.nodes.length, 5);
  // Ugyldig lenke og mappe i seg selv
  const folder = (await jorn('GET', '/api/handbook')).body.nodes.find((n) => n.title === 'Førstehjelp');
  assert.equal((await jorn('POST', '/api/handbook', { kind: 'link', title: 'x', url: 'javascript:alert(1)' })).body.error, 'invalid_url');
  assert.equal((await jorn('PATCH', `/api/handbook/${folder.id}`, { parent_id: folder.id })).body.error, 'invalid_parent');
  const c = await jorn('POST', '/api/handbook', { kind: 'link', title: 'Ny film', url: 'https://vimeo.com/1', parent_id: folder.id });
  assert.equal(c.status, 200);
  await jorn('DELETE', `/api/handbook/${folder.id}`);
  assert.deepEqual((await jorn('GET', '/api/handbook')).body.nodes.map((n) => n.title).sort(), ['Jordbær', 'Plukking']);
});
