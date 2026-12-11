const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { open } = require('../server/db');

test('migrerer gammel database der e-post var påkrevd', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mig-')), 'old.db');
  const old = new DatabaseSync(file);
  old.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE, phone TEXT,
    pass_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'ansatt', lang TEXT NOT NULL DEFAULT 'no', active INTEGER NOT NULL DEFAULT 1,
    companies TEXT NOT NULL DEFAULT 'toppe', agreement_type TEXT NOT NULL DEFAULT 'standard', avg_start TEXT DEFAULT '05-01', avg_end TEXT DEFAULT '10-15',
    plan_hours_week REAL DEFAULT 37.5, employment_start TEXT, employment_end TEXT, must_change_password INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')))`);
  old.prepare("INSERT INTO users (name, email, phone, pass_hash, role) VALUES ('Jørn', 'j@x.no', '41234567', 'scrypt$aa$bb', 'admin')").run();
  old.close();
  const db = open(file);
  const u = db.prepare('SELECT * FROM users').get();
  assert.equal(u.name, 'Jørn');
  assert.equal(u.phone_norm, '4741234567');
  const col = db.prepare('PRAGMA table_info(users)').all().find((c) => c.name === 'email');
  assert.equal(col.notnull, 0);
  db.prepare("INSERT INTO users (name, pass_hash, phone, phone_norm) VALUES ('Uten e-post', 'x', '99999999', '4799999999')").run();
});

test('eksisterende plukk får produkt (jordbær) og kg', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mig-')), 'p.db');
  const db0 = open(file);
  db0.exec('ALTER TABLE picks DROP COLUMN kg');
  db0.exec('ALTER TABLE picks DROP COLUMN item_id');
  db0.prepare('INSERT INTO picks (date, site_id, baskets, basket_grams, picker_name) VALUES (?,?,?,?,?)').run('2026-06-01', 1, 10, 400, 'Test');
  db0.close();
  const db = open(file);
  const p = db.prepare('SELECT p.*, i.name_no FROM picks p JOIN pick_items i ON i.id = p.item_id').get();
  assert.equal(p.kg, 4);
  assert.match(p.name_no, /Jordbær/);
});
