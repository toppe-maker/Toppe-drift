// Database: innebygd SQLite i Node.js (node:sqlite). Én fil: data/drift.db
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,           -- 'toppe' | 'baergen'
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE COLLATE NOCASE,            -- valgfri når telefon finnes
  phone TEXT,
  phone_norm TEXT,                              -- kun sifre, med landskode, brukes til innlogging
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'ansatt' CHECK (role IN ('admin','leder','ansatt','plukker')),
  lang TEXT NOT NULL DEFAULT 'no' CHECK (lang IN ('no','en')),
  active INTEGER NOT NULL DEFAULT 1,
  companies TEXT NOT NULL DEFAULT 'toppe',      -- kommaseparert: 'toppe,baergen'
  agreement_type TEXT NOT NULL DEFAULT 'standard' CHECK (agreement_type IN ('standard','gjennomsnitt')),
  avg_start TEXT DEFAULT '05-01',               -- MM-DD
  avg_end TEXT DEFAULT '10-15',                 -- MM-DD
  plan_hours_week REAL DEFAULT 37.5,
  employment_start TEXT,                        -- YYYY-MM-DD
  employment_end TEXT,
  must_change_password INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name_no TEXT NOT NULL,
  name_en TEXT NOT NULL,
  company TEXT NOT NULL REFERENCES companies(id),
  is_picking INTEGER NOT NULL DEFAULT 0,
  color TEXT DEFAULT '#4f7a3a',
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sites (            -- anlegg for plukk
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name_no TEXT NOT NULL,
  name_en TEXT NOT NULL,
  plants INTEGER,                             -- antall planter, for gram per plante
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS time_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  job_id INTEGER NOT NULL REFERENCES jobs(id),
  start TEXT NOT NULL,                        -- YYYY-MM-DDTHH:MM lokal tid
  end TEXT,                                   -- null = stemplet inn
  manual INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved')),
  approved_by INTEGER REFERENCES users(id),
  approved_at TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_te_user_start ON time_entries(user_id, start);

CREATE TABLE IF NOT EXISTS absences (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  type TEXT NOT NULL CHECK (type IN ('ferie','permisjon','avspasering')),
  date_from TEXT NOT NULL,
  date_to TEXT NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','rejected')),
  decided_by INTEGER REFERENCES users(id),
  decided_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS picks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id),       -- null for importert historikk uten bruker
  picker_name TEXT,                           -- navn fra importert historikk
  date TEXT NOT NULL,
  site_id INTEGER NOT NULL REFERENCES sites(id),
  baskets INTEGER NOT NULL CHECK (baskets >= 0),
  basket_grams INTEGER NOT NULL DEFAULT 400,
  picking_hours REAL,                         -- kun for importert historikk
  source TEXT NOT NULL DEFAULT 'app',         -- 'app' | 'import-sheets' | 'import-connecteam'
  note TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_picks_date ON picks(date);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (datetime('now')),
  user_id INTEGER,
  entity TEXT NOT NULL,
  entity_id INTEGER,
  action TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT
);
`;

function normPhone(s) {
  if (s == null) return null;
  let d = String(s).replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 8) d = '47' + d; // norsk nummer uten landskode
  return d.length >= 8 ? d : null;
}

// Migrering: e-post ble valgfri og phone_norm lagt til (desember 2026).
function migrate(db) {
  const cols = db.prepare('PRAGMA table_info(users)').all();
  const email = cols.find((c) => c.name === 'email');
  if (email && email.notnull) {
    const keep = cols.map((c) => c.name).filter((n) => n !== 'phone_norm');
    const ddl = SCHEMA.slice(SCHEMA.indexOf('CREATE TABLE IF NOT EXISTS users'), SCHEMA.indexOf('CREATE TABLE IF NOT EXISTS sessions'))
      .replace('CREATE TABLE IF NOT EXISTS users', 'CREATE TABLE users_new');
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec('BEGIN');
    db.exec(ddl);
    db.exec(`INSERT INTO users_new (${keep.join(',')}) SELECT ${keep.join(',')} FROM users`);
    db.exec('DROP TABLE users');
    db.exec('ALTER TABLE users_new RENAME TO users');
    db.exec('COMMIT');
    db.exec('PRAGMA foreign_keys = ON');
  }
  const users = db.prepare('SELECT id, phone FROM users WHERE phone IS NOT NULL AND phone_norm IS NULL').all();
  for (const u of users) db.prepare('UPDATE users SET phone_norm = ? WHERE id = ?').run(normPhone(u.phone), u.id);
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone_norm) WHERE phone_norm IS NOT NULL');
}

function open(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  migrate(db);
  seedBase(db);
  return db;
}

function seedBase(db) {
  const c = db.prepare('SELECT COUNT(*) n FROM companies').get();
  if (c.n > 0) return;
  db.prepare("INSERT INTO companies (id, name) VALUES ('toppe','Toppe Gartneri'), ('baergen','Bærgen AS')").run();
  const job = db.prepare('INSERT INTO jobs (name_no, name_en, company, is_picking, color, sort) VALUES (?,?,?,?,?,?)');
  // Samme jobber som i ConnecTeam i dag.
  job.run('Veksthus (Toppe Gartneri)', 'Greenhouse work (Toppe Gartneri)', 'toppe', 0, '#4f7a3a', 1);
  job.run('Jordbær (Bærgen AS)', 'Strawberry work (Bærgen AS)', 'baergen', 1, '#b3261e', 2);
  job.run('Annet arbeid', 'Other work', 'toppe', 0, '#555555', 3);
  const site = db.prepare('INSERT INTO sites (name_no, name_en, sort) VALUES (?,?,?)');
  site.run('Store tunnel', 'Large tunnel', 1);
  site.run('Lille tunnel (bak tomatene)', 'Small tunnel (behind the tomatoes)', 2);
  site.run('Veksthuset bak fjøset', 'Greenhouse behind the barn', 3);
  db.prepare("INSERT INTO settings (key, value) VALUES ('basket_grams', '400')").run();
}

module.exports = { open, normPhone };
