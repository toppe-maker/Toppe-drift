// Såing: antall brett per salatsort per uke. Rask tabell for de ansatte, historikk for leder.
const SCHEMA9 = `
CREATE TABLE IF NOT EXISTS sowing (
  id INTEGER PRIMARY KEY,
  week TEXT NOT NULL,
  variety TEXT NOT NULL,
  trays REAL NOT NULL CHECK (trays > 0),
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS sowing_week_variety ON sowing(week, variety COLLATE NOCASE);
`;
const RE_W = /^\d{4}-W\d{2}$/;

function register({ route, db, bad, today, calc, isoWeek, weekMonday, audit, isManager }) {
  const perTray = () => Number((db.prepare("SELECT value FROM settings WHERE key = 'sow_plants_per_tray'").get() || {}).value) || 54;
  const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  // Forslag til sorter: brukt før (nyeste først) + salatsorter som har kommet fra LOG.
  const suggestions = () => {
    const used = db.prepare('SELECT variety, MAX(week) AS w FROM sowing GROUP BY variety COLLATE NOCASE ORDER BY w DESC, variety').all().map((r) => r.variety);
    const fromLog = db.prepare("SELECT DISTINCT name FROM delivery_lines WHERE name LIKE 'Salat %' ORDER BY name").all()
      .map((r) => clean(r.name.replace(/^Salat\s+/i, '').replace(/\s+(Pill\.?|Ub\.?|Coated|Pellet\w*)(\s|$).*$/i, '')))
      .filter(Boolean);
    const seen = new Set(); const out = [];
    for (const v of [...used, ...fromLog]) { const k = v.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(v); } }
    return { used, all: out };
  };
  const weekRows = (w) => db.prepare(`SELECT s.variety, s.trays, s.updated_at, u.name AS by_name FROM sowing s
    LEFT JOIN users u ON u.id = s.user_id WHERE s.week = ? ORDER BY s.id`).all(w);

  route('GET', '/api/sowing', async (ctx) => {
    const w = RE_W.test(ctx.query.week || '') ? ctx.query.week : isoWeek(today());
    const mon = weekMonday(w);
    const sug = suggestions();
    // Sorter fra de siste fire ukene vises som tomme rader, så det holder å skrive antall.
    const recentWeeks = [1, 2, 3, 4].map((k) => isoWeek(calc.addDays(mon, -7 * k)));
    const recent = db.prepare(`SELECT variety, week, trays FROM sowing WHERE week IN (${recentWeeks.map(() => '?').join(',')}) ORDER BY week DESC, id`).all(...recentWeeks);
    const rows = weekRows(w);
    const have = new Set(rows.map((r) => r.variety.toLowerCase()));
    const usual = [];
    for (const r of recent) { const k = r.variety.toLowerCase(); if (!have.has(k) && !usual.some((u) => u.variety.toLowerCase() === k)) usual.push({ variety: r.variety, last_trays: r.trays, last_week: r.week }); }
    for (const r of rows) { const last = recent.find((x) => x.variety.toLowerCase() === r.variety.toLowerCase()); if (last) { r.last_trays = last.trays; r.last_week = last.week; } }
    return { week: w, monday: mon, prev: isoWeek(calc.addDays(mon, -7)), next: isoWeek(calc.addDays(mon, 7)), today: today(),
      plants_per_tray: perTray(), rows, usual, suggestions: sug.all };
  });

  // Lagrer hele uka: sorter med antall lagres/oppdateres, sorter med 0 eller tomt fjernes.
  route('PUT', '/api/sowing', async (ctx) => {
    const b = ctx.body || {};
    if (!RE_W.test(b.week || '')) throw bad('invalid_week');
    if (!Array.isArray(b.rows) || b.rows.length > 100) throw bad('invalid_rows');
    const before = weekRows(b.week);
    const seen = new Set();
    db.exec('BEGIN');
    try {
      for (const r of b.rows) {
        const v = clean(r.variety);
        if (!v) continue;
        const k = v.toLowerCase();
        if (seen.has(k)) throw bad('duplicate_variety');
        seen.add(k);
        const n = r.trays === '' || r.trays == null ? 0 : Number(String(r.trays).replace(',', '.'));
        if (!Number.isFinite(n) || n < 0 || n > 10000) throw bad('invalid_number');
        const ex = db.prepare('SELECT id, trays FROM sowing WHERE week = ? AND variety = ? COLLATE NOCASE').get(b.week, v);
        if (!n) { if (ex) db.prepare('DELETE FROM sowing WHERE id = ?').run(ex.id); continue; }
        if (ex) { if (ex.trays !== n) db.prepare("UPDATE sowing SET trays = ?, variety = ?, user_id = ?, updated_at = datetime('now') WHERE id = ?").run(n, v, ctx.user.id, ex.id); }
        else db.prepare('INSERT INTO sowing (week, variety, trays, user_id) VALUES (?,?,?,?)').run(b.week, v, n, ctx.user.id);
      }
      // Sorter som er tatt helt ut av lista, fjernes også.
      for (const r of before) if (!seen.has(r.variety.toLowerCase())) db.prepare('DELETE FROM sowing WHERE week = ? AND variety = ? COLLATE NOCASE').run(b.week, r.variety);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    audit(ctx.user, 'sowing', null, 'save', { week: b.week, rows: before.map((r) => [r.variety, r.trays]) }, { week: b.week, rows: weekRows(b.week).map((r) => [r.variety, r.trays]) });
    return { ok: true, rows: weekRows(b.week) };
  });

  // Historikk: sorter × uker (leder).
  route('GET', '/api/sowing/history', async (ctx) => {
    const n = Math.min(52, Math.max(2, Number(ctx.query.weeks) || 10));
    const mon = weekMonday(isoWeek(today()));
    const weeks = Array.from({ length: n }, (_, k) => isoWeek(calc.addDays(mon, -7 * (n - 1 - k))));
    const data = db.prepare(`SELECT variety, week, trays FROM sowing WHERE week IN (${weeks.map(() => '?').join(',')})`).all(...weeks);
    const varieties = [...new Set(data.map((r) => r.variety))].sort((a, b) => a.localeCompare(b, 'nb'));
    return { weeks, plants_per_tray: perTray(), rows: varieties.map((v) => ({ variety: v, trays: weeks.map((w) => (data.find((r) => r.week === w && r.variety === v) || {}).trays || 0) })),
      totals: weeks.map((w) => data.filter((r) => r.week === w).reduce((a, r) => a + r.trays, 0)) };
  }, { manager: true });
}

module.exports = { SCHEMA9, register };
