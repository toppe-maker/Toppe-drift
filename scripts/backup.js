#!/usr/bin/env node
// Lager en konsistent kopi av databasen: data/backup/drift-YYYY-MM-DD.db
// Behold de siste 30 kopiene. Kjør daglig (cron / planlagt oppgave).
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DB_FILE = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'drift.db');
const DIR = process.env.BACKUP_DIR || path.join(path.dirname(DB_FILE), 'backup');
fs.mkdirSync(DIR, { recursive: true });
const day = new Date().toISOString().slice(0, 10);
const target = path.join(DIR, `drift-${day}.db`);
if (fs.existsSync(target)) fs.unlinkSync(target);
const db = new DatabaseSync(DB_FILE);
db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
db.close();
const files = fs.readdirSync(DIR).filter((f) => /^drift-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort();
for (const f of files.slice(0, Math.max(0, files.length - 30))) fs.unlinkSync(path.join(DIR, f));
console.log('Sikkerhetskopi:', target);
