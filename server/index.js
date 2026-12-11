#!/usr/bin/env node
// Start: node server/index.js
// Opprett første admin: node server/index.js create-admin <e-post> "<Navn>"
const path = require('node:path');
const { open } = require('./db');
const { createApp } = require('./app');
const auth = require('./auth');

const DB_FILE = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'drift.db');
const PORT = Number(process.env.PORT || 8080);

const db = open(DB_FILE);

if (process.argv[2] === 'create-admin') {
  const [, , , email, name = 'Admin'] = process.argv;
  if (!email) { console.error('Bruk: node server/index.js create-admin <e-post> "<Navn>"'); process.exit(1); }
  const pw = auth.randomPassword();
  db.prepare(`INSERT INTO users (name, email, pass_hash, role, companies, must_change_password)
              VALUES (?, ?, ?, 'admin', 'toppe,baergen', 1)`).run(name, email, auth.hashPassword(pw));
  console.log(`Admin opprettet: ${email}\nMidlertidig passord: ${pw}\nDu blir bedt om å bytte passord ved første innlogging.`);
  process.exit(0);
}

const { server } = createApp(db, {
  secureCookies: process.env.SECURE_COOKIES === '1',
  filesDir: process.env.FILES_DIR || path.join(path.dirname(DB_FILE), 'files'),
});
server.listen(PORT, () => console.log(`Driftsapp kjører på http://localhost:${PORT}`));

// Rydd utløpte økter én gang i døgnet.
setInterval(() => db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(new Date().toISOString()), 864e5).unref();
