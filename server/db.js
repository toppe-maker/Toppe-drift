// Database: innebygd SQLite i Node.js (node:sqlite). Én fil: data/drift.db
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { SCHEMA2, seed2 } = require('./schema2');
const { SCHEMA3, seed3 } = require('./mottak');
const { SCHEMA4 } = require('./handbok');
const { SCHEMA5 } = require('./plan');
const { SCHEMA6 } = require('./ordre');
const { SCHEMA7 } = require('./vedlikehold');
const { SCHEMA8 } = require('./sja');
const { SCHEMA9 } = require('./saing');
const { SCHEMA10 } = require('./kalender');
const { SCHEMA11 } = require('./klima');
const { SCHEMA12 } = require('./beskjed');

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
  lang TEXT NOT NULL DEFAULT 'no' CHECK (lang IN ('no','en','uk')),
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

CREATE TABLE IF NOT EXISTS pick_items (       -- hva som plukkes og i hvilken enhet
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name_no TEXT NOT NULL,
  name_en TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'kurv' CHECK (unit IN ('kurv','kg')),
  grams INTEGER,                              -- gram per kurv når unit = 'kurv'
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0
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

  // Plukkeprodukter (desember 2026): jordbær i kurv, syltebær i kg, og flere som legges til underveis.
  if (db.prepare('SELECT COUNT(*) n FROM pick_items').get().n === 0) {
    const ins = db.prepare('INSERT INTO pick_items (name_no, name_en, unit, grams, sort) VALUES (?,?,?,?,?)');
    ins.run('Jordbær (400 g kurv)', 'Strawberries (400 g basket)', 'kurv', 400, 1);
    ins.run('Syltebær (kg)', 'Jam berries (kg)', 'kg', null, 2);
  }
  const pcols = db.prepare('PRAGMA table_info(picks)').all().map((c) => c.name);
  if (!pcols.includes('item_id')) db.exec('ALTER TABLE picks ADD COLUMN item_id INTEGER REFERENCES pick_items(id)');
  if (!pcols.includes('kg')) db.exec('ALTER TABLE picks ADD COLUMN kg REAL');
  const straw = db.prepare("SELECT id FROM pick_items WHERE unit = 'kurv' ORDER BY sort, id LIMIT 1").get();
  if (straw) db.prepare('UPDATE picks SET item_id = ? WHERE item_id IS NULL').run(straw.id);
  db.exec('UPDATE picks SET kg = baskets * basket_grams / 1000.0 WHERE kg IS NULL');
  // Fase 2b: flere kar per gjødselregistrering, flere filer per gjødselplan.
  const fcols = db.prepare('PRAGMA table_info(fert_log)').all().map((c) => c.name);
  if (!fcols.includes('item_ids')) db.exec('ALTER TABLE fert_log ADD COLUMN item_ids TEXT');
  const plcols = db.prepare('PRAGMA table_info(fert_plans)').all().map((c) => c.name);
  if (!plcols.includes('file_ids')) db.exec('ALTER TABLE fert_plans ADD COLUMN file_ids TEXT');
  // Arbeidsplan: bilder på oppgaver
  for (const tbl of ['tasks', 'task_series']) {
    const c = db.prepare(`PRAGMA table_info(${tbl})`).all().map((x) => x.name);
    if (c.length && !c.includes('photo_ids')) db.exec(`ALTER TABLE ${tbl} ADD COLUMN photo_ids TEXT`);
  }
  // Vinterlista: valgfritt sted
  const wcols = db.prepare('PRAGMA table_info(winter_items)').all().map((c) => c.name);
  if (wcols.length && !wcols.includes('location_text')) db.exec('ALTER TABLE winter_items ADD COLUMN location_text TEXT');
  // Håndbok: tittel på engelsk og språk per element
  const hcols = db.prepare('PRAGMA table_info(handbook_nodes)').all().map((c) => c.name);
  if (hcols.length && !hcols.includes('title_en')) db.exec('ALTER TABLE handbook_nodes ADD COLUMN title_en TEXT');
  if (hcols.length && !hcols.includes('lang')) db.exec("ALTER TABLE handbook_nodes ADD COLUMN lang TEXT NOT NULL DEFAULT 'alle'");
  // Vedlikehold: oppgaver i arbeidsplanen som kommer fra vedlikeholdslista
  // Ukrainsk som språk: SQLite kan ikke endre en CHECK, så users bygges om (data og indekser beholdes).
  const usql = (db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'").get() || {}).sql || '';
  if (usql.includes("CHECK (lang IN ('no','en'))")) {
    const idx = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'users' AND sql IS NOT NULL").all().map((r) => r.sql);
    const cols = db.prepare('PRAGMA table_info(users)').all().map((c) => `"${c.name}"`).join(', ');
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec('BEGIN');
    try {
      db.exec(usql.replace("CHECK (lang IN ('no','en'))", "CHECK (lang IN ('no','en','uk'))").replace(/CREATE TABLE (IF NOT EXISTS )?"?users"?/, 'CREATE TABLE users_new'));
      db.exec(`INSERT INTO users_new (${cols}) SELECT ${cols} FROM users`);
      db.exec('DROP TABLE users');
      db.exec('ALTER TABLE users_new RENAME TO users');
      for (const x of idx) db.exec(x);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; } finally { db.exec('PRAGMA foreign_keys = ON'); }
  }
  const ftcols = db.prepare('PRAGMA table_info(form_templates)').all().map((c) => c.name);
  if (ftcols.length && !ftcols.includes('title_uk')) { db.exec('ALTER TABLE form_templates ADD COLUMN title_uk TEXT'); db.exec('ALTER TABLE form_templates ADD COLUMN intro_uk TEXT'); }
  // Vedlikehold: fast dag i måneden / siste arbeidsdag
  const micols = db.prepare('PRAGMA table_info(maint_items)').all().map((c) => c.name);
  if (micols.length && !micols.includes('month_rule')) db.exec('ALTER TABLE maint_items ADD COLUMN month_rule TEXT');
  // Varemottak: merknad fra leverandøren per linje (f.eks. «Erstatter Sunorange»), PDF-er og reklamasjon.
  const dlcols = db.prepare('PRAGMA table_info(delivery_lines)').all().map((c) => c.name);
  if (dlcols.length && !dlcols.includes('supplier_note')) db.exec('ALTER TABLE delivery_lines ADD COLUMN supplier_note TEXT');
  const dcols = db.prepare('PRAGMA table_info(deliveries)').all().map((c) => c.name);
  for (const [c, t] of [['doc_file_ids', 'TEXT'], ['claim_to', 'TEXT'], ['claim_subject', 'TEXT'], ['claim_text', 'TEXT'],
    ['claim_file_ids', 'TEXT'], ['claim_sent_at', 'TEXT'], ['claim_sent_by', 'INTEGER'], ['claim_sent_to', 'TEXT']]) {
    if (dcols.length && !dcols.includes(c)) db.exec(`ALTER TABLE deliveries ADD COLUMN ${c} ${t}`);
  }
  if (ftcols.length && !ftcols.includes('uk_src')) db.exec('ALTER TABLE form_templates ADD COLUMN uk_src TEXT');
  const tcols = db.prepare('PRAGMA table_info(tasks)').all().map((c) => c.name);
  if (tcols.length && !tcols.includes('maint_id')) db.exec('ALTER TABLE tasks ADD COLUMN maint_id INTEGER');
}

function open(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  db.exec(SCHEMA2);
  db.exec(SCHEMA3);
  db.exec(SCHEMA4);
  db.exec(SCHEMA5);
  db.exec(SCHEMA6);
  db.exec(SCHEMA7);
  db.exec(SCHEMA8);
  db.exec(SCHEMA9);
  db.exec(SCHEMA10);
  db.exec(SCHEMA11);
  db.exec(SCHEMA12);
  migrate(db);
  seedBase(db);
  seed2(db);
  seed3(db);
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
