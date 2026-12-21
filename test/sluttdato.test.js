const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { open } = require('../server/db');
const { createApp } = require('../server/app');
const auth = require('../server/auth');

let clock = '2026-12-31T10:00';
const db = open(':memory:');
const filesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'files-'));
const { server } = createApp(db, { now: () => clock, today: () => clock.slice(0, 10), filesDir });
let base;
const mk = (name, email, role) => db.prepare('INSERT INTO users (name, email, role, companies, pass_hash, must_change_password) VALUES (?,?,?,?,?,0)')
  .run(name, email, role, 'toppe', auth.hashPassword('passord123'));
const login = (email) => fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ email, password: 'passord123' }) });

test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  mk('Jørn', 'jorn@x.no', 'admin'); mk('Ewa', 'ewa@x.no', 'ansatt');
  db.prepare("UPDATE users SET employment_end = '2026-12-31' WHERE email = 'ewa@x.no'").run();
});
test.after(() => server.close());

test('ansatt med passert sluttdato deaktiveres automatisk, historikk beholdes', async () => {
  assert.equal((await login('ewa@x.no')).status, 200);            // siste arbeidsdag: fortsatt aktiv
  clock = '2027-01-01T08:00';
  assert.equal((await login('ewa@x.no')).status, 401);            // dagen etter: deaktivert
  const u = db.prepare("SELECT active FROM users WHERE email = 'ewa@x.no'").get();
  assert.equal(u.active, 0);
  assert.ok(db.prepare("SELECT id FROM audit_log WHERE action = 'expire'").get());
  assert.equal(db.prepare("SELECT active FROM users WHERE email = 'jorn@x.no'").get().active, 1);
});
