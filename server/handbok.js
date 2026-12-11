// Håndbok: mapper med lenker (f.eks. filmer), filer og tekstsider. Erstatter kunnskapsbasen i ConnecTeam.
const KINDS = ['folder', 'link', 'file', 'page'];
const COMPANIES = ['alle', 'toppe', 'baergen'];

const SCHEMA4 = `
CREATE TABLE IF NOT EXISTS handbook_nodes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  parent_id INTEGER REFERENCES handbook_nodes(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('folder','link','file','page')),
  title TEXT NOT NULL,
  url TEXT,
  file_id INTEGER REFERENCES files(id),
  body TEXT,
  company TEXT NOT NULL DEFAULT 'alle' CHECK (company IN ('alle','toppe','baergen')),
  sort INTEGER NOT NULL DEFAULT 0,
  source_ref TEXT UNIQUE,
  title_en TEXT,
  lang TEXT NOT NULL DEFAULT 'alle' CHECK (lang IN ('alle','no','en')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_hb_parent ON handbook_nodes(parent_id, sort);
`;

function register({ route, db, bad, HttpError, audit, f2 }) {
  const { str, fileExists } = f2;
  const cleanUrl = (u) => {
    const s = str(u, 2000);
    if (!s) return null;
    if (!/^https?:\/\//i.test(s)) throw bad('invalid_url');
    return s;
  };
  const companiesOf = (user) => (Array.isArray(user.companies) ? user.companies : String(user.companies || '').split(',')).filter(Boolean);
  const visible = (user, company) => user.role === 'admin' || company === 'alle' || companiesOf(user).includes(company);

  route('GET', '/api/handbook', async (ctx) => {
    const rows = db.prepare(`SELECT n.id, n.parent_id, n.kind, n.title, n.title_en, n.lang, n.url, n.file_id, n.body, n.company, n.sort, f.mime AS file_mime, f.name AS file_name
      FROM handbook_nodes n LEFT JOIN files f ON f.id = n.file_id ORDER BY n.sort, n.id`).all();
    // Skjul noder (og alt under dem) som tilhører et annet selskap.
    const byId = new Map(rows.map((r) => [r.id, r]));
    const ok = (r) => { for (let x = r; x; x = byId.get(x.parent_id)) if (!visible(ctx.user, x.company)) return false; return true; };
    return { nodes: rows.filter(ok) };
  });

  const fields = (b, n = {}) => {
    const kind = b.kind ?? n.kind;
    if (!KINDS.includes(kind)) throw bad('invalid_kind');
    const title = str(b.title ?? n.title, 200);
    if (!title) throw bad('invalid_name');
    const company = b.company ?? n.company ?? 'alle';
    if (!COMPANIES.includes(company)) throw bad('invalid_company');
    let parent = b.parent_id === undefined ? (n.parent_id ?? null) : (b.parent_id ? Number(b.parent_id) : null);
    if (parent) {
      const p = db.prepare('SELECT id, kind FROM handbook_nodes WHERE id = ?').get(parent);
      if (!p || p.kind !== 'folder') throw bad('invalid_parent');
      // Ikke flytt en mappe inn i seg selv.
      for (let x = parent; x && n.id; x = (db.prepare('SELECT parent_id FROM handbook_nodes WHERE id = ?').get(x) || {}).parent_id) if (x === n.id) throw bad('invalid_parent');
    }
    const url = kind === 'link' ? cleanUrl(b.url ?? n.url) : null;
    if (kind === 'link' && !url) throw bad('invalid_url');
    const fileId = kind === 'file' ? Number(b.file_id ?? n.file_id) : null;
    if (kind === 'file' && !fileExists(fileId)) throw bad('invalid_file');
    const body = kind === 'page' ? str(b.body ?? n.body, 50000) : (kind === 'link' || kind === 'file' ? str(b.body ?? n.body, 2000) : null);
    const lang = b.lang ?? n.lang ?? 'alle';
    if (!['alle', 'no', 'en'].includes(lang)) throw bad('invalid_lang');
    const titleEn = b.title_en === undefined ? (n.title_en ?? null) : str(b.title_en, 200);
    return { kind, title, company, parent, url, fileId, body, lang, titleEn, sort: b.sort !== undefined ? Number(b.sort) || 0 : (n.sort ?? 0) };
  };

  route('POST', '/api/handbook', async (ctx) => {
    const f = fields(ctx.body);
    const sort = ctx.body.sort !== undefined ? f.sort : ((db.prepare('SELECT MAX(sort) m FROM handbook_nodes WHERE parent_id IS ?').get(f.parent).m || 0) + 1);
    const r = db.prepare('INSERT INTO handbook_nodes (parent_id, kind, title, title_en, lang, url, file_id, body, company, sort) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(f.parent, f.kind, f.title, f.titleEn, f.lang, f.url, f.fileId, f.body, f.company, sort);
    audit(ctx.user, 'handbook', Number(r.lastInsertRowid), 'create', null, { title: f.title });
    return { id: Number(r.lastInsertRowid) };
  }, { admin: true });

  route('PATCH', '/api/handbook/:id', async (ctx) => {
    const n = db.prepare('SELECT * FROM handbook_nodes WHERE id = ?').get(Number(ctx.params.id));
    if (!n) throw new HttpError(404, 'not_found');
    const f = fields({ ...ctx.body, kind: n.kind }, n);
    db.prepare(`UPDATE handbook_nodes SET parent_id = ?, title = ?, title_en = ?, lang = ?, url = ?, file_id = ?, body = ?, company = ?, sort = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(f.parent, f.title, f.titleEn, f.lang, f.url, f.fileId, f.body, f.company, f.sort, n.id);
    return { ok: true };
  }, { admin: true });

  route('DELETE', '/api/handbook/:id', async (ctx) => {
    const n = db.prepare('SELECT * FROM handbook_nodes WHERE id = ?').get(Number(ctx.params.id));
    if (!n) throw new HttpError(404, 'not_found');
    db.prepare('DELETE FROM handbook_nodes WHERE id = ?').run(n.id);
    audit(ctx.user, 'handbook', n.id, 'delete', { title: n.title }, null);
    return { ok: true };
  }, { admin: true });

  // Import (f.eks. fra ConnecTeam). Noder med samme source_ref hoppes over, så importen kan kjøres flere ganger.
  route('POST', '/api/handbook/import', async (ctx) => {
    const list = Array.isArray(ctx.body.nodes) ? ctx.body.nodes : [];
    if (!list.length || list.length > 2000) throw bad('invalid_nodes');
    const idOf = new Map();
    let added = 0, skipped = 0;
    db.exec('BEGIN');
    try {
      for (const x of list) {
        const ref = str(x.ref, 200);
        if (!ref) throw bad('missing_ref');
        const existing = db.prepare('SELECT id FROM handbook_nodes WHERE source_ref = ?').get(ref);
        if (existing) { idOf.set(ref, existing.id); skipped++; continue; }
        const parent = x.parent_ref ? idOf.get(x.parent_ref) ?? (db.prepare('SELECT id FROM handbook_nodes WHERE source_ref = ?').get(x.parent_ref) || {}).id : null;
        if (x.parent_ref && !parent) throw bad('unknown_parent');
        const f = fields({ kind: x.kind, title: x.title, title_en: x.title_en, lang: x.lang || 'alle', url: x.url, file_id: x.file_id, body: x.body, company: x.company || 'alle', parent_id: parent || null, sort: x.sort ?? 0 });
        const r = db.prepare('INSERT INTO handbook_nodes (parent_id, kind, title, title_en, lang, url, file_id, body, company, sort, source_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
          .run(f.parent, f.kind, f.title, f.titleEn, f.lang, f.url, f.fileId, f.body, f.company, f.sort, ref);
        idOf.set(ref, Number(r.lastInsertRowid)); added++;
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    audit(ctx.user, 'handbook', null, 'import', null, { added, skipped });
    return { added, skipped };
  }, { admin: true });
}

module.exports = { SCHEMA4, register };
