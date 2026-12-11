#!/usr/bin/env node
// Importerer plukkehistorikk fra CSV inn i databasen.
//
// Bruk:
//   node scripts/import-picks.js <format> <fil.csv> [--dry-run]
//
// Formater:
//   sheets2022   Google-arket «Jordbærplukking Bærgen», fanen 2022:
//                Tidsstempel; Navn; 400 g; 250 g; 500 g; Dato; Plukketimer; Kg
//   sheets2023   Fanen 2023: Dato; Navn; 400 g; 250 g; 500 g; Dato; Timer; div; Kg
//   connecteam   Eksport av skjemaet «Strawberry picking» fra ConnecTeam (Bærgen):
//                kolonnenavn gjenkjennes automatisk (navn, kurver per anlegg, timer, dato)
//   daily        Bare dagssummer: Dato; Kg  (f.eks. «Løpende 2024»)
//
// Registreringer uten bruker i appen lagres med plukkerens navn (picker_name).
// Historikk uten anlegg legges på anlegget «Historikk (ukjent anlegg)».

const fs = require('node:fs');
const path = require('node:path');
const { open } = require('../server/db');

function parseCsv(text) {
  const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = [];
  let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

const num = (s) => {
  if (s == null) return 0;
  const v = Number(String(s).trim().replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(v) ? v : 0;
};

// Godtar M/D/YYYY (Google Sheets, engelsk), D.M.YYYY og YYYY-MM-DD. Retter år skrevet som 0022 -> 2022.
function parseDate(s, fallbackYear) {
  s = String(s || '').trim().split(' ')[0];
  let y, m, d;
  let mt;
  if ((mt = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) [, y, m, d] = mt.map(Number);
  else if ((mt = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/))) { m = Number(mt[1]); d = Number(mt[2]); y = Number(mt[3]); }
  else if ((mt = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/))) { d = Number(mt[1]); m = Number(mt[2]); y = Number(mt[3]); }
  else return null;
  if (y < 100) y += 2000;
  if (y < 1000) y = 2000 + (y % 100); // 0022 -> 2022
  if (fallbackYear && Math.abs(y - fallbackYear) > 1) y = fallbackYear;
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function rowsFor(format, table, opts) {
  const out = [];
  const header = table[0].map((h) => h.toLowerCase());
  const body = table.slice(1).filter((r) => r.some((c) => String(c).trim()));
  if (format === 'sheets2022' || format === 'sheets2023') {
    const year = format === 'sheets2022' ? 2022 : 2023;
    for (const r of body) {
      const name = String(r[1] || '').trim();
      const date = parseDate(r[5], year) || parseDate(r[0], year);
      if (!name || !date) continue;
      const hours = num(r[6]);
      const sizes = [[400, num(r[2])], [250, num(r[3])], [500, num(r[4])]].filter(([, n]) => n > 0);
      sizes.forEach(([g, n], i) => out.push({ date, name, grams: g, baskets: Math.round(n), hours: i === 0 ? hours : 0, site: null }));
    }
  } else if (format === 'connecteam') {
    const find = (re) => header.findIndex((h) => re.test(h));
    const iName = find(/name|navn/);
    const iDate = find(/date|dato/);
    const iHours = find(/hour|timer/);
    const siteCols = header.map((h, i) => ({ h, i })).filter(({ h }) => /crates|kurv/.test(h));
    const siteName = (h) => (/small/.test(h) ? 'Lille tunnel (bak tomatene)' : /barn|fjøs/.test(h) ? 'Veksthuset bak fjøset' : 'Store tunnel');
    for (const r of body) {
      const name = String(r[iName] || '').trim();
      const date = parseDate(r[iDate]);
      if (!name || !date) continue;
      let first = true;
      for (const { h, i } of siteCols) {
        const n = Math.round(num(r[i]));
        if (n <= 0) continue;
        const g = /500/.test(h) ? 500 : /250/.test(h) ? 250 : 400;
        out.push({ date, name, grams: g, baskets: n, hours: first ? num(r[iHours]) : 0, site: siteName(h) });
        first = false;
      }
    }
  } else if (format === 'daily') {
    for (const r of body) {
      const date = parseDate(r[0], opts.year);
      const kg = num(r[1]);
      if (!date || kg <= 0) continue;
      out.push({ date, name: 'Dagssum (historikk)', grams: 400, baskets: Math.round(kg / 0.4), kg, hours: 0, site: null });
    }
  } else {
    throw new Error('Ukjent format: ' + format);
  }
  return out;
}

function importPicks(db, format, csvText, { dryRun = false, year } = {}) {
  const table = parseCsv(csvText);
  const rows = rowsFor(format, table, { year });
  const users = db.prepare('SELECT id, name FROM users').all();
  const userByName = new Map(users.map((u) => [u.name.toLowerCase(), u.id]));
  const siteId = (name) => {
    const n = name || 'Historikk (ukjent anlegg)';
    let s = db.prepare('SELECT id FROM sites WHERE name_no = ?').get(n);
    if (!s && !dryRun) {
      const r = db.prepare('INSERT INTO sites (name_no, name_en, active, sort) VALUES (?,?,0,99)').run(n, name ? n : 'History (unknown site)');
      s = { id: r.lastInsertRowid };
    }
    return s ? s.id : -1;
  };
  const source = format === 'connecteam' ? 'import-connecteam' : 'import-sheets';
  // Jordbær i kurv med riktig vekt; historiske størrelser (250/500 g) får egne, inaktive produkter.
  const itemId = (grams) => {
    let it = db.prepare("SELECT id FROM pick_items WHERE unit = 'kurv' AND grams = ? AND name_no LIKE 'Jordbær%' ORDER BY active DESC, id LIMIT 1").get(grams);
    if (!it && !dryRun) {
      const r = db.prepare("INSERT INTO pick_items (name_no, name_en, unit, grams, active, sort) VALUES (?,?,'kurv',?,0,90)")
        .run(`Jordbær (${grams} g kurv)`, `Strawberries (${grams} g basket)`, grams);
      it = { id: r.lastInsertRowid };
    }
    return it ? it.id : -1;
  };
  const ins = db.prepare(`INSERT INTO picks (user_id, picker_name, date, site_id, item_id, baskets, basket_grams, kg, picking_hours, source)
                          VALUES (?,?,?,?,?,?,?,?,?,?)`);
  let kg = 0;
  if (!dryRun) db.exec('BEGIN');
  try {
    for (const r of rows) {
      kg += r.kg != null ? r.kg : r.baskets * r.grams / 1000;
      if (dryRun) continue;
      const uid = userByName.get(r.name.toLowerCase()) || null;
      const kgRow = r.kg != null ? r.kg : r.baskets * r.grams / 1000;
      ins.run(uid, uid ? null : r.name, r.date, siteId(r.site), itemId(r.grams), r.baskets, r.grams, kgRow, r.hours || null, source);
    }
    if (!dryRun) db.exec('COMMIT');
  } catch (e) {
    if (!dryRun) db.exec('ROLLBACK');
    throw e;
  }
  return { rows: rows.length, kg: Math.round(kg * 10) / 10, first: rows[0]?.date, last: rows.reduce((a, r) => (r.date > a ? r.date : a), '') };
}

module.exports = { parseCsv, parseDate, importPicks };

if (require.main === module) {
  const [format, file, ...rest] = process.argv.slice(2);
  if (!format || !file) {
    console.error('Bruk: node scripts/import-picks.js <sheets2022|sheets2023|connecteam|daily> <fil.csv> [--dry-run] [--year=2024]');
    process.exit(1);
  }
  const dryRun = rest.includes('--dry-run');
  const yearArg = rest.find((a) => a.startsWith('--year='));
  const db = open(process.env.DB_FILE || path.join(__dirname, '..', 'data', 'drift.db'));
  const res = importPicks(db, format, fs.readFileSync(file, 'utf8'), { dryRun, year: yearArg ? Number(yearArg.slice(7)) : undefined });
  console.log(`${dryRun ? '[Prøvekjøring] ' : ''}${res.rows} registreringer, ${res.kg} kg, ${res.first} – ${res.last}`);
}
