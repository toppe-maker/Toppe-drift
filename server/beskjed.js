// Beskjeder fra leder: vises øverst på Hjem for de ansatte, med «Lest». Skrevet på norsk; engelsk og ukrainsk
// legges inn av den daglige oversettelsesjobben (API-nøkkel med bruksområde «translate»).
const SCHEMA12 = `
CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY,
  body_no TEXT NOT NULL,
  body_en TEXT, body_uk TEXT,
  tr_src TEXT,                         -- norsk tekst da oversettelsen ble laget (for å se om den er utdatert)
  company TEXT NOT NULL DEFAULT 'all', -- 'all' | 'toppe' | 'baergen'
  important INTEGER NOT NULL DEFAULT 0,
  expires_on TEXT,                     -- ÅÅÅÅ-MM-DD, vises til og med denne dagen
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS announcement_reads (
  announcement_id INTEGER NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  read_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (announcement_id, user_id)
);
`;
const RE_D = /^\d{4}-\d{2}-\d{2}$/;

function register({ route, db, bad, HttpError, today, keyFromHeaderScope, audit }) {
  const str = (v, n) => (v == null ? null : String(v).trim().slice(0, n) || null);
  const visibleTo = (a, u) => a.company === 'all' || String(u.companies || '').split(',').includes(a.company);
  const live = () => db.prepare("SELECT a.*, u.name AS by_name FROM announcements a LEFT JOIN users u ON u.id = a.created_by WHERE a.active = 1 AND (a.expires_on IS NULL OR a.expires_on >= ?) ORDER BY a.important DESC, a.created_at DESC").all(today());
  const stale = (a) => !a.body_en || !a.body_uk || a.tr_src !== a.body_no;

  // For den innloggede: aktive beskjeder med lest/ulest
  route('GET', '/api/announcements', async (ctx) => {
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(ctx.user.id);
    const list = live().filter((a) => visibleTo(a, u)).map((a) => ({
      id: a.id, body_no: a.body_no, body_en: stale(a) ? null : a.body_en, body_uk: stale(a) ? null : a.body_uk, important: !!a.important,
      created_at: a.created_at, by_name: a.by_name, expires_on: a.expires_on,
      read: !!db.prepare('SELECT 1 FROM announcement_reads WHERE announcement_id = ? AND user_id = ?').get(a.id, u.id) }));
    return { announcements: list };
  });
  route('POST', '/api/announcements/:id/read', async (ctx) => {
    const a = db.prepare('SELECT id FROM announcements WHERE id = ?').get(Number(ctx.params.id));
    if (!a) throw new HttpError(404, 'not_found');
    db.prepare('INSERT OR IGNORE INTO announcement_reads (announcement_id, user_id) VALUES (?, ?)').run(a.id, ctx.user.id);
    return { ok: true };
  });

  // Leder: alle beskjeder med hvem som har lest
  route('GET', '/api/announcements/all', async () => {
    const users = db.prepare("SELECT id, name, companies FROM users WHERE active = 1 ORDER BY name").all();
    const list = db.prepare('SELECT a.*, u.name AS by_name FROM announcements a LEFT JOIN users u ON u.id = a.created_by ORDER BY a.created_at DESC LIMIT 100').all().map((a) => {
      const reads = db.prepare('SELECT user_id, read_at FROM announcement_reads WHERE announcement_id = ?').all(a.id);
      const audience = users.filter((u) => visibleTo(a, u) && u.id !== a.created_by);
      return { ...a, important: !!a.important, active: !!a.active, translated: !stale(a), live: !!a.active && (!a.expires_on || a.expires_on >= today()),
        read_by: audience.filter((u) => reads.some((r) => r.user_id === u.id)).map((u) => ({ name: u.name, read_at: reads.find((r) => r.user_id === u.id).read_at })),
        not_read: audience.filter((u) => !reads.some((r) => r.user_id === u.id)).map((u) => u.name) };
    });
    return { announcements: list };
  }, { manager: true });
  const fields = (b, a = {}) => {
    const g = (k) => (b[k] !== undefined ? b[k] : a[k]);
    const body = str(g('body_no'), 4000);
    if (!body) throw bad('missing_fields');
    const company = ['all', 'toppe', 'baergen'].includes(g('company')) ? g('company') : 'all';
    const exp = g('expires_on');
    if (exp && !RE_D.test(exp)) throw bad('invalid_date');
    return { body_no: body, company, important: g('important') ? 1 : 0, expires_on: exp || null, active: g('active') === false || g('active') === 0 ? 0 : 1,
      body_en: str(g('body_en'), 4000), body_uk: str(g('body_uk'), 4000) };
  };
  route('POST', '/api/announcements', async (ctx) => {
    const f = fields(ctx.body);
    const r = db.prepare('INSERT INTO announcements (body_no, body_en, body_uk, tr_src, company, important, expires_on, created_by) VALUES (?,?,?,?,?,?,?,?)')
      .run(f.body_no, f.body_en, f.body_uk, f.body_en && f.body_uk ? f.body_no : null, f.company, f.important, f.expires_on, ctx.user.id);
    audit(ctx.user, 'announcements', Number(r.lastInsertRowid), 'create', null, f);
    return { id: Number(r.lastInsertRowid) };
  }, { manager: true });
  route('PATCH', '/api/announcements/:id', async (ctx) => {
    const a = db.prepare('SELECT * FROM announcements WHERE id = ?').get(Number(ctx.params.id));
    if (!a) throw new HttpError(404, 'not_found');
    const f = fields(ctx.body, { ...a, active: !!a.active });
    const textChanged = f.body_no !== a.body_no;
    db.prepare("UPDATE announcements SET body_no = ?, company = ?, important = ?, expires_on = ?, active = ?, updated_at = datetime('now') WHERE id = ?")
      .run(f.body_no, f.company, f.important, f.expires_on, f.active, a.id);
    // Endret tekst: de som har lest, skal se den på nytt
    if (textChanged) db.prepare('DELETE FROM announcement_reads WHERE announcement_id = ?').run(a.id);
    audit(ctx.user, 'announcements', a.id, 'update', a, f);
    return { ok: true };
  }, { manager: true });
  route('DELETE', '/api/announcements/:id', async (ctx) => {
    const a = db.prepare('SELECT * FROM announcements WHERE id = ?').get(Number(ctx.params.id));
    if (!a) throw new HttpError(404, 'not_found');
    db.prepare('DELETE FROM announcements WHERE id = ?').run(a.id);
    audit(ctx.user, 'announcements', a.id, 'delete', a, null);
    return { ok: true };
  }, { manager: true });

  // Oversettelsesjobben: beskjeder som mangler (eller har utdatert) engelsk/ukrainsk
  route('GET', '/api/integration/announcements-translate', async (ctx) => {
    keyFromHeaderScope(ctx, 'translate');
    return { announcements: live().filter(stale).map((a) => ({ id: a.id, body_no: a.body_no })),
      hint: 'Oversett body_no til engelsk (body_en) og ukrainsk (body_uk). PUT /api/integration/announcements-translate/:id med {body_en, body_uk, src}. src = body_no slik du fikk den.' };
  }, { auth: false });
  route('PUT', '/api/integration/announcements-translate/:id', async (ctx) => {
    keyFromHeaderScope(ctx, 'translate');
    const a = db.prepare('SELECT * FROM announcements WHERE id = ?').get(Number(ctx.params.id));
    if (!a) throw new HttpError(404, 'not_found');
    const en = str(ctx.body.body_en, 4000), uk = str(ctx.body.body_uk, 4000);
    if (!en || !uk) throw bad('missing_fields');
    // Teksten kan ha blitt endret mens jobben oversatte: da lagres ikke oversettelsen som gjeldende.
    if (ctx.body.src != null && ctx.body.src !== a.body_no) return { skipped: 'text_changed' };
    db.prepare('UPDATE announcements SET body_en = ?, body_uk = ?, tr_src = ? WHERE id = ?').run(en, uk, a.body_no, a.id);
    return { ok: true };
  }, { auth: false });
}

module.exports = { SCHEMA12, register };
