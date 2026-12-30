// Kalenderpunkter for ukeoversikten: kurs (fra påmeldingene) og «husk denne uka» (f.eks. fra planteplanen).
const SCHEMA10 = `
CREATE TABLE IF NOT EXISTS calendar_items (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('kurs','husk')),
  week TEXT NOT NULL,                 -- ÅÅÅÅ-Wuu
  date TEXT,                          -- ÅÅÅÅ-MM-DD (kurs har dato, husk kan mangle)
  time TEXT,                          -- HH:MM
  title TEXT NOT NULL,
  detail TEXT,
  signed_up INTEGER,                  -- kurs: påmeldt
  capacity INTEGER,                   -- kurs: maks
  source TEXT,                        -- 'planteplan', 'kurs', 'manuell'
  ext_key TEXT UNIQUE,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS calendar_week ON calendar_items(week);
`;
const RE_W = /^\d{4}-W\d{2}$/;
const RE_D = /^\d{4}-\d{2}-\d{2}$/;

function register({ route, db, bad, HttpError, isoWeek, keyFromHeaderScope, audit }) {
  const str = (v, n) => (v == null ? null : String(v).trim().slice(0, n) || null);
  const int = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Math.round(Number(v)));
  const fields = (b) => {
    const kind = b.kind === 'kurs' ? 'kurs' : 'husk';
    const date = RE_D.test(b.date || '') ? b.date : null;
    const week = date ? isoWeek(date) : (RE_W.test(b.week || '') ? b.week : null);
    if (!week) throw bad('invalid_week');
    const title = str(b.title, 200);
    if (!title) throw bad('missing_fields');
    return { kind, week, date, time: /^\d{2}:\d{2}$/.test(b.time || '') ? b.time : null, title, detail: str(b.detail, 2000),
      signed_up: int(b.signed_up), capacity: int(b.capacity) };
  };
  const cols = ['kind', 'week', 'date', 'time', 'title', 'detail', 'signed_up', 'capacity'];

  route('POST', '/api/calendar', async (ctx) => {
    const f = fields(ctx.body);
    const r = db.prepare(`INSERT INTO calendar_items (${cols.join(',')}, source, created_by) VALUES (${cols.map(() => '?').join(',')}, 'manuell', ?)`).run(...cols.map((c) => f[c]), ctx.user.id);
    return { item: db.prepare('SELECT * FROM calendar_items WHERE id = ?').get(r.lastInsertRowid) };
  }, { manager: true });
  route('PATCH', '/api/calendar/:id', async (ctx) => {
    const it = db.prepare('SELECT * FROM calendar_items WHERE id = ?').get(Number(ctx.params.id));
    if (!it) throw new HttpError(404, 'not_found');
    const f = fields({ ...it, ...ctx.body });
    db.prepare(`UPDATE calendar_items SET ${cols.map((c) => c + ' = ?').join(', ')}, updated_at = datetime('now') WHERE id = ?`).run(...cols.map((c) => f[c]), it.id);
    return { item: db.prepare('SELECT * FROM calendar_items WHERE id = ?').get(it.id) };
  }, { manager: true });
  route('DELETE', '/api/calendar/:id', async (ctx) => {
    const it = db.prepare('SELECT * FROM calendar_items WHERE id = ?').get(Number(ctx.params.id));
    if (!it) throw new HttpError(404, 'not_found');
    db.prepare('DELETE FROM calendar_items WHERE id = ?').run(it.id);
    audit(ctx.user, 'calendar', it.id, 'delete', it, null);
    return { ok: true };
  }, { manager: true });

  // Integrasjon (f.eks. kursjobben): items med ext_key oppdateres/legges til; replace_source fjerner punkter fra kilden som ikke er med.
  route('POST', '/api/integration/calendar', async (ctx) => {
    keyFromHeaderScope(ctx, 'calendar');
    const b = ctx.body || {};
    const items = Array.isArray(b.items) ? b.items.slice(0, 500) : [];
    const source = str(b.source, 40) || 'integrasjon';
    const keep = new Set();
    let added = 0, updated = 0;
    db.exec('BEGIN');
    try {
      for (const x of items) {
        const ext = str(x.ext_key, 120);
        if (!ext) throw bad('missing_ext_key');
        const f = fields(x);
        keep.add(ext);
        const ex = db.prepare('SELECT id FROM calendar_items WHERE ext_key = ?').get(ext);
        if (ex) { db.prepare(`UPDATE calendar_items SET ${cols.map((c) => c + ' = ?').join(', ')}, source = ?, updated_at = datetime('now') WHERE id = ?`).run(...cols.map((c) => f[c]), source, ex.id); updated++; }
        else { db.prepare(`INSERT INTO calendar_items (${cols.join(',')}, source, ext_key) VALUES (${cols.map(() => '?').join(',')}, ?, ?)`).run(...cols.map((c) => f[c]), source, ext); added++; }
      }
      let removed = 0;
      if (b.replace_source) {
        for (const r of db.prepare('SELECT id, ext_key FROM calendar_items WHERE source = ? AND ext_key IS NOT NULL').all(source)) {
          if (!keep.has(r.ext_key)) { db.prepare('DELETE FROM calendar_items WHERE id = ?').run(r.id); removed++; }
        }
      }
      db.exec('COMMIT');
      return { added, updated, removed };
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }, { auth: false });
}

module.exports = { SCHEMA10, register };
