// Varemottak: forventede leveranser (fra ordrebekreftelser, pakksedler og plantebestillingen),
// avkrysning linje for linje ved mottak, sjekkliste og avvik.
// En planlagt jobb kan legge inn leveranser via /api/integration/* med en API-nøkkel.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const mail = require('./mail');

const RE_D = /^\d{4}-\d{2}-\d{2}$/;
const RE_W = /^\d{4}-W\d{2}$/;
const RESULTS = ['ok', 'mangler', 'feil_antall', 'feil_sort', 'skadet'];

const SCHEMA3 = `
CREATE TABLE IF NOT EXISTS deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  supplier TEXT NOT NULL DEFAULT 'LOG',
  ext_key TEXT UNIQUE,                    -- f.eks. LOG-794593-2027-W05, satt av integrasjonen
  order_no TEXT,
  title TEXT,
  expected_date TEXT,
  week TEXT,                              -- ISO-uke, f.eks. 2027-W05
  source TEXT NOT NULL DEFAULT 'manuell', -- epost | plan | manuell
  source_ref TEXT,                        -- f.eks. emne på e-posten
  has_confirmation INTEGER NOT NULL DEFAULT 0,
  has_packing_slip INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ventet' CHECK (status IN ('ventet','mottatt','avvik','lukket')),
  received_at TEXT,
  received_by INTEGER REFERENCES users(id),
  submission_id INTEGER REFERENCES form_submissions(id),
  photo_ids TEXT,
  note TEXT,
  handled_by INTEGER REFERENCES users(id),
  handled_note TEXT,
  handled_at TEXT,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_deliv_status ON deliveries(status, expected_date);

CREATE TABLE IF NOT EXISTS delivery_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  delivery_id INTEGER NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  item_no TEXT,
  name TEXT NOT NULL,
  unit TEXT,                              -- planter, brett, kolli, stk ...
  qty_plan REAL,                          -- fra plantebestillingen
  qty_ordered REAL,                       -- fra ordrebekreftelsen
  qty_packed REAL,                        -- fra pakkseddelen
  qty_received REAL,
  result TEXT,
  note TEXT,
  photo_ids TEXT,
  extra INTEGER NOT NULL DEFAULT 0,       -- lagt til ved mottak (sto ikke på lista)
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_dline_deliv ON delivery_lines(delivery_id);

CREATE TABLE IF NOT EXISTS item_trays (
  item_no TEXT PRIMARY KEY,               -- LOG-varenummer, U-prefiks for urotede stiklinger
  tray_size INTEGER NOT NULL,             -- planter per brett
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS api_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL DEFAULT 'deliveries',
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_used_at TEXT,
  revoked INTEGER NOT NULL DEFAULT 0
);
`;

const yn = (id, no, en, extra = {}) => ({ id, type: 'yesno', label_no: no, label_en: en, required: true, ...extra });
const MOTTAK_TEMPLATE = {
  kind: 'sjekkliste', title_no: 'Varemottak', title_en: 'Goods receipt', frequency: 'ved hver leveranse',
  intro_no: 'Fylles ut når en leveranse kommer. Sjekk pakkseddelen mot det som faktisk kom.',
  intro_en: 'Fill in when a delivery arrives. Check the packing slip against what actually arrived.',
  fields: [
    yn('kolli', 'Stemmer antall kolli/brett med pakkseddelen?', 'Does the number of boxes/trays match the packing slip?', { flag_on: 'nei' }),
    yn('tilstand', 'Er plantene/varene i god stand? (ikke tørre, frostskadet, knekt eller med skadedyr)', 'Are the plants/goods in good condition? (not dry, frost-damaged, broken or with pests)', { flag_on: 'nei' }),
    yn('merking', 'Er alt merket med riktig sortsnavn/varenummer?', 'Is everything labelled with the right variety/item number?', { flag_on: 'nei', required: false }),
    { id: 'temp', type: 'number', label_no: 'Temperatur i plantene ved mottak (°C)', label_en: 'Plant temperature on arrival (°C)', min: 5, max: 25, hint_no: 'Valgfritt', hint_en: 'Optional' },
    { id: 'plassert', type: 'text', label_no: 'Hvor ble varene satt?', label_en: 'Where were the goods placed?' },
    { id: 'pakkseddel', type: 'photo', label_no: 'Bilde av pakkseddelen', label_en: 'Photo of the packing slip' },
    { id: 'kommentar', type: 'longtext', label_no: 'Kommentar', label_en: 'Comment' },
  ],
};

function seed3(db) {
  const has = db.prepare("SELECT value FROM settings WHERE key = 'mottak_template_id'").get();
  if (has && db.prepare('SELECT id FROM form_templates WHERE id = ?').get(Number(has.value))) return;
  const t = MOTTAK_TEMPLATE;
  const r = db.prepare('INSERT INTO form_templates (kind, title_no, title_en, intro_no, intro_en, fields_json, frequency, sort) VALUES (?,?,?,?,?,?,?,?)')
    .run(t.kind, t.title_no, t.title_en, t.intro_no, t.intro_en, JSON.stringify(t.fields), t.frequency, 90);
  db.prepare("INSERT INTO settings (key, value) VALUES ('mottak_template_id', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(String(r.lastInsertRowid));
}

const hashToken = (tok) => crypto.createHash('sha256').update(tok).digest('hex');

// Mandag i en ISO-uke ('2027-W05' -> '2027-02-01')
function weekMonday(w) {
  const [y, wk] = [Number(w.slice(0, 4)), Number(w.slice(6))];
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const day = (jan4.getUTCDay() + 6) % 7;
  const mon = new Date(jan4); mon.setUTCDate(jan4.getUTCDate() - day + (wk - 1) * 7);
  return mon.toISOString().slice(0, 10);
}
function isoWeek(d) {
  const t = new Date(d + 'T00:00:00Z');
  const day = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - day + 3);
  const y = t.getUTCFullYear();
  const first = new Date(Date.UTC(y, 0, 4));
  const wk = 1 + Math.round(((t - first) / 86400000 - 3 + ((first.getUTCDay() + 6) % 7)) / 7);
  return `${y}-W${String(wk).padStart(2, '0')}`;
}

function register({ route, db, bad, HttpError, isManager, audit, today, f2, filesDir }) {
  const { validate, str, numOrNull, fileExists, csv } = f2;
  const qty = (v) => { const n = numOrNull(v); if (n != null && (n < 0 || n > 1e7)) throw bad('invalid_number'); return n; };
  const ids = (v) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter((id) => fileExists(id)))].slice(0, 20);
  const parseIds = (s) => { try { return JSON.parse(s || '[]'); } catch { return []; } };
  const templateId = () => Number((db.prepare("SELECT value FROM settings WHERE key = 'mottak_template_id'").get() || {}).value) || null;

  // Avvik mellom plan, ordrebekreftelse og pakkseddel før varene kommer.
  const lineWarnings = (l) => {
    const w = [];
    if (l.qty_plan != null && l.qty_ordered != null && l.qty_plan !== l.qty_ordered) w.push('plan_vs_ordre');
    if (l.qty_plan != null && l.qty_ordered == null && l.qty_packed == null) w.push('ikke_bekreftet');
    if (l.qty_ordered != null && l.qty_packed != null && l.qty_ordered !== l.qty_packed) w.push('ordre_vs_pakkseddel');
    if (l.qty_ordered == null && l.qty_plan == null && l.qty_packed != null && !l.extra) w.push('ikke_bestilt');
    return w;
  };
  // Brettstørrelse: varenummer eller U+varenummer (urotede stiklinger). Velg den som går opp.
  const traySize = (itemNo, qty) => {
    if (!itemNo) return null;
    const c = [itemNo, 'U' + itemNo].map((k) => db.prepare('SELECT tray_size FROM item_trays WHERE item_no = ?').get(k)).filter(Boolean).map((r) => r.tray_size);
    if (!c.length) return null;
    return (qty != null && c.find((b) => qty % b === 0)) || c[0];
  };
  const lines = (id) => db.prepare('SELECT * FROM delivery_lines WHERE delivery_id = ? ORDER BY sort, id').all(id)
    .map((l) => {
      const exp = l.qty_packed ?? l.qty_ordered ?? l.qty_plan;
      const size = traySize(l.item_no, exp);
      return { ...l, photo_ids: parseIds(l.photo_ids), warnings: lineWarnings(l), tray_size: size,
        trays: size && exp != null ? Math.round((exp / size) * 10) / 10 : null };
    });
  const out = (d, withLines = true) => {
    const ls = lines(d.id);
    const docs = parseIds(d.doc_file_ids);
    return {
      ...d, photo_ids: parseIds(d.photo_ids), doc_file_ids: docs, claim_file_ids: d.claim_file_ids ? parseIds(d.claim_file_ids) : null,
      doc_files: docs.map((id) => db.prepare('SELECT id, name, mime, size FROM files WHERE id = ?').get(id)).filter(Boolean),
      line_count: ls.length, warning_count: ls.filter((l) => l.warnings.length).length,
      bad_count: ls.filter((l) => l.result && l.result !== 'ok').length,
      trays: ls.length && ls.every((l) => l.trays != null) ? Math.round(ls.reduce((a, l) => a + l.trays, 0) * 10) / 10 : null,
      ...(withLines ? { lines: ls } : {}),
    };
  };
  const baseSql = `SELECT d.*, u.name AS received_by_name, h.name AS handled_by_name FROM deliveries d
    LEFT JOIN users u ON u.id = d.received_by LEFT JOIN users h ON h.id = d.handled_by`;
  const getDelivery = (id) => db.prepare(`${baseSql} WHERE d.id = ?`).get(Number(id));

  // ---------- Leveranser for innloggede ----------
  route('GET', '/api/deliveries', async (ctx) => {
    const { status, format } = ctx.query;
    if (format === 'csv') {
      if (!isManager(ctx.user)) throw new HttpError(403, 'forbidden');
      const rows = db.prepare(`SELECT d.supplier, d.order_no, d.title, d.week, d.expected_date, d.status, d.received_at, u.name AS mottatt_av,
          l.item_no, l.name, l.unit, l.qty_plan, l.qty_ordered, l.qty_packed, l.qty_received, l.result, l.note
        FROM deliveries d JOIN delivery_lines l ON l.delivery_id = d.id LEFT JOIN users u ON u.id = d.received_by
        ORDER BY d.expected_date DESC, d.id, l.sort, l.id LIMIT 20000`).all();
      return csv('varemottak.csv', ['Leverandør', 'Ordre', 'Leveranse', 'Uke', 'Forventet', 'Status', 'Mottatt', 'Mottatt av', 'Varenr', 'Vare', 'Enhet', 'Plan', 'Bestilt', 'Pakkseddel', 'Mottatt antall', 'Resultat', 'Kommentar'],
        rows.map((r) => [r.supplier, r.order_no, r.title, r.week, r.expected_date, r.status, r.received_at, r.mottatt_av, r.item_no, r.name, r.unit, r.qty_plan, r.qty_ordered, r.qty_packed, r.qty_received, r.result, r.note]));
    }
    let rows;
    if (status === 'open') rows = db.prepare(`${baseSql} WHERE d.status = 'ventet' ORDER BY COALESCE(d.expected_date, '9999'), d.id`).all();
    else if (status === 'avvik') rows = db.prepare(`${baseSql} WHERE d.status = 'avvik' ORDER BY d.received_at DESC`).all();
    else rows = db.prepare(`${baseSql} WHERE d.status != 'ventet' ORDER BY d.received_at DESC, d.id DESC LIMIT 60`).all();
    return { deliveries: rows.map((d) => out(d, false)), today: today(), week: isoWeek(today()) };
  });

  route('GET', '/api/deliveries/:id', async (ctx) => {
    const d = getDelivery(ctx.params.id);
    if (!d) throw new HttpError(404, 'not_found');
    const o = out(d);
    if (d.submission_id) {
      const s = db.prepare('SELECT data_json, fields_json, flagged FROM form_submissions WHERE id = ?').get(d.submission_id);
      if (s) o.check = { data: JSON.parse(s.data_json), fields: JSON.parse(s.fields_json), flagged: !!s.flagged };
    }
    return { delivery: o, template_id: templateId() };
  });

  // Alle kan registrere en leveranse som ikke var varslet (f.eks. med bilde av pakkseddelen).
  route('POST', '/api/deliveries', async (ctx) => {
    const b = ctx.body;
    const title = str(b.title, 200);
    if (!title) throw bad('invalid_name');
    const exp = b.expected_date && RE_D.test(b.expected_date) ? b.expected_date : today();
    const r = db.prepare(`INSERT INTO deliveries (supplier, order_no, title, expected_date, week, source, note, photo_ids, created_by)
      VALUES (?,?,?,?,?,'manuell',?,?,?)`).run(str(b.supplier, 80) || 'LOG', str(b.order_no, 40), title, exp, isoWeek(exp), str(b.note, 1000), JSON.stringify(ids(b.photo_ids)), ctx.user.id);
    const id = Number(r.lastInsertRowid);
    if (Array.isArray(b.lines) && isManager(ctx.user)) insertLines(id, b.lines, false);
    return { delivery: out(getDelivery(id)) };
  });

  const insertLines = (deliveryId, list, mergeExisting) => {
    if (list.length > 500) throw bad('too_many_lines');
    let sort = (db.prepare('SELECT MAX(sort) m FROM delivery_lines WHERE delivery_id = ?').get(deliveryId).m || 0);
    let added = 0, updated = 0;
    for (const l of list) {
      const name = str(l.name, 200); const itemNo = str(l.item_no, 40);
      if (!name && !itemNo) throw bad('invalid_line');
      const existing = mergeExisting
        ? (itemNo ? db.prepare('SELECT * FROM delivery_lines WHERE delivery_id = ? AND item_no = ?').get(deliveryId, itemNo)
          : db.prepare('SELECT * FROM delivery_lines WHERE delivery_id = ? AND item_no IS NULL AND name = ?').get(deliveryId, name))
        : null;
      const v = { qty_plan: l.qty_plan, qty_ordered: l.qty_ordered, qty_packed: l.qty_packed };
      if (existing) {
        db.prepare(`UPDATE delivery_lines SET name = ?, unit = ?, qty_plan = ?, qty_ordered = ?, qty_packed = ?, supplier_note = ? WHERE id = ?`).run(
          name || existing.name, str(l.unit, 20) || existing.unit,
          v.qty_plan === undefined ? existing.qty_plan : qty(v.qty_plan),
          v.qty_ordered === undefined ? existing.qty_ordered : qty(v.qty_ordered),
          v.qty_packed === undefined ? existing.qty_packed : qty(v.qty_packed),
          l.supplier_note === undefined ? existing.supplier_note : str(l.supplier_note, 300), existing.id);
        updated++;
      } else {
        db.prepare(`INSERT INTO delivery_lines (delivery_id, item_no, name, unit, qty_plan, qty_ordered, qty_packed, supplier_note, sort) VALUES (?,?,?,?,?,?,?,?,?)`)
          .run(deliveryId, itemNo, name || itemNo, str(l.unit, 20), qty(v.qty_plan), qty(v.qty_ordered), qty(v.qty_packed), str(l.supplier_note, 300), ++sort);
        added++;
      }
    }
    return { added, updated };
  };

  // Mottak: hver linje får et resultat, sjekklista fylles ut.
  route('POST', '/api/deliveries/:id/receive', async (ctx) => {
    const d = getDelivery(ctx.params.id);
    if (!d) throw new HttpError(404, 'not_found');
    if (d.status !== 'ventet') throw bad('already_received');
    const b = ctx.body;
    const existing = lines(d.id);
    const given = new Map((Array.isArray(b.lines) ? b.lines : []).map((l) => [Number(l.id), l]));
    for (const l of existing) {
      const g = given.get(l.id);
      if (!g || !RESULTS.includes(g.result)) throw bad('missing_field:line_' + l.id);
      if (g.result !== 'ok' && !str(g.note) && g.qty_received == null) throw bad('missing_field:note_' + l.id);
    }
    const extras = Array.isArray(b.extra_lines) ? b.extra_lines.slice(0, 50) : [];
    for (const e of extras) if (!str(e.name)) throw bad('invalid_line');
    // Sjekklista valideres som et vanlig skjema og lagres som innsending.
    const tplId = templateId();
    const tpl = tplId ? db.prepare('SELECT * FROM form_templates WHERE id = ?').get(tplId) : null;
    let flagged = false, subId = null;
    db.exec('BEGIN');
    try {
      if (tpl) {
        const fields = JSON.parse(tpl.fields_json);
        const v = validate(fields, b.check || {});
        flagged = v.flagged;
        subId = Number(db.prepare(`INSERT INTO form_submissions (template_id, template_title, user_id, data_json, fields_json, flagged)
          VALUES (?,?,?,?,?,?)`).run(tpl.id, `${tpl.title_no} – ${d.title || d.order_no || ''}`.trim(), ctx.user.id, JSON.stringify(v.data), tpl.fields_json, flagged ? 1 : 0).lastInsertRowid);
      }
      for (const l of existing) {
        const g = given.get(l.id);
        const rec = g.result === 'ok' && g.qty_received == null ? (l.qty_packed ?? l.qty_ordered ?? l.qty_plan) : qty(g.qty_received);
        db.prepare('UPDATE delivery_lines SET result = ?, qty_received = ?, note = ?, photo_ids = ? WHERE id = ?')
          .run(g.result, rec, str(g.note, 500), JSON.stringify(ids(g.photo_ids)), l.id);
      }
      let sort = existing.length;
      for (const e of extras) {
        db.prepare(`INSERT INTO delivery_lines (delivery_id, item_no, name, unit, qty_received, result, note, photo_ids, extra, sort) VALUES (?,?,?,?,?,?,?,?,1,?)`)
          .run(d.id, str(e.item_no, 40), str(e.name, 200), str(e.unit, 20), qty(e.qty_received), 'ikke_bestilt', str(e.note, 500), JSON.stringify(ids(e.photo_ids)), ++sort);
      }
      const anyBad = flagged || extras.length > 0 || existing.some((l) => given.get(l.id).result !== 'ok');
      db.prepare(`UPDATE deliveries SET status = ?, received_at = datetime('now'), received_by = ?, submission_id = ?, note = COALESCE(?, note),
        photo_ids = ?, updated_at = datetime('now') WHERE id = ?`)
        .run(anyBad ? 'avvik' : 'mottatt', ctx.user.id, subId, str(b.note, 1000), JSON.stringify([...parseIds(d.photo_ids), ...ids(b.photo_ids)]), d.id);
      db.exec('COMMIT');
      audit(ctx.user, 'deliveries', d.id, 'receive', null, { status: anyBad ? 'avvik' : 'mottatt' });
      return { delivery: out(getDelivery(d.id)), avvik: anyBad };
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  });

  // Leder: behandle avvik, gjenåpne, endre dato/tittel.
  route('PATCH', '/api/deliveries/:id', async (ctx) => {
    const d = getDelivery(ctx.params.id);
    if (!d) throw new HttpError(404, 'not_found');
    const b = ctx.body;
    const status = b.status ?? d.status;
    if (!['ventet', 'mottatt', 'avvik', 'lukket'].includes(status)) throw bad('invalid_status');
    const exp = b.expected_date === undefined ? d.expected_date : (RE_D.test(b.expected_date || '') ? b.expected_date : null);
    const reopen = status === 'ventet' && d.status !== 'ventet';
    db.prepare(`UPDATE deliveries SET status = ?, title = ?, expected_date = ?, week = ?, handled_note = ?, handled_by = ?, handled_at = ?,
      received_at = ?, received_by = ?, updated_at = datetime('now') WHERE id = ?`).run(
      status, str(b.title ?? d.title, 200), exp, exp ? isoWeek(exp) : d.week,
      b.handled_note === undefined ? d.handled_note : str(b.handled_note, 1000),
      status === 'lukket' ? ctx.user.id : d.handled_by, status === 'lukket' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : d.handled_at,
      reopen ? null : d.received_at, reopen ? null : d.received_by, d.id);
    if (reopen) db.prepare('UPDATE delivery_lines SET result = NULL, qty_received = NULL WHERE delivery_id = ?').run(d.id);
    if (reopen) db.prepare('DELETE FROM delivery_lines WHERE delivery_id = ? AND extra = 1').run(d.id);
    audit(ctx.user, 'deliveries', d.id, 'update', { status: d.status }, { status });
    return { delivery: out(getDelivery(d.id)) };
  }, { manager: true });

  route('POST', '/api/deliveries/:id/lines', async (ctx) => {
    const d = getDelivery(ctx.params.id);
    if (!d) throw new HttpError(404, 'not_found');
    if (d.status !== 'ventet') throw bad('already_received');
    insertLines(d.id, Array.isArray(ctx.body.lines) ? ctx.body.lines : [], true);
    return { delivery: out(getDelivery(d.id)) };
  }, { manager: true });

  route('DELETE', '/api/deliveries/:id', async (ctx) => {
    const d = getDelivery(ctx.params.id);
    if (!d) throw new HttpError(404, 'not_found');
    if (d.status !== 'ventet') throw bad('already_received');
    db.prepare('DELETE FROM deliveries WHERE id = ?').run(d.id);
    audit(ctx.user, 'deliveries', d.id, 'delete', { title: d.title, order_no: d.order_no }, null);
    return { ok: true };
  }, { admin: true });

  // ---------- PDF-er fra leverandøren (ordrebekreftelse/pakkseddel) ----------
  // documents: [{ name, content_base64 }]. Samme filnavn på samme leveranse lagres bare én gang.
  const addDocs = (deliveryId, documents) => {
    if (!Array.isArray(documents) || !documents.length) return 0;
    const d = db.prepare('SELECT doc_file_ids FROM deliveries WHERE id = ?').get(deliveryId);
    const have = parseIds(d.doc_file_ids);
    const names = new Set(have.map((id) => (db.prepare('SELECT name FROM files WHERE id = ?').get(id) || {}).name));
    let n = 0;
    for (const doc of documents.slice(0, 5)) {
      const name = String(doc && doc.name || '').replace(/[\\/\r\n"]/g, '_').slice(0, 150) || 'dokument.pdf';
      if (names.has(name)) continue;
      const buf = Buffer.from(String(doc.content_base64 || ''), 'base64');
      if (buf.length < 5 || buf.length > 3e6 || buf.subarray(0, 5).toString() !== '%PDF-') throw bad('invalid_document');
      const stored = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.pdf`;
      fs.writeFileSync(path.join(filesDir, stored), buf);
      const id = Number(db.prepare('INSERT INTO files (name, mime, size, stored) VALUES (?,?,?,?)').run(name, 'application/pdf', buf.length, stored).lastInsertRowid);
      have.push(id); names.add(name); n++;
    }
    db.prepare('UPDATE deliveries SET doc_file_ids = ? WHERE id = ?').run(JSON.stringify(have), deliveryId);
    return n;
  };

  // ---------- Reklamasjon til leverandøren (leder godkjenner og sender) ----------
  const setting = (k) => (db.prepare('SELECT value FROM settings WHERE key = ?').get(k) || {}).value || '';
  const emailsOf = (v) => String(v || '').split(/[,;\s]+/).map((e) => e.trim()).filter(Boolean);
  const RESULT_NO = { mangler: 'mangler', feil_antall: 'feil antall', feil_sort: 'feil sort', skadet: 'skadet', ikke_bestilt: 'ikke bestilt, men levert' };
  const fmtQ = (v) => (v == null ? '–' : String(v).replace('.', ','));
  const fmtD = (s) => (s ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : '');
  const company = (d) => (/bærgen/i.test(d.title || '') ? 'Bærgen AS' : 'Toppe Gartneri');
  const claimFiles = (d) => {
    const ls = lines(d.id);
    const photo = [...parseIds(d.photo_ids), ...ls.flatMap((l) => l.photo_ids)];
    const all = [...parseIds(d.doc_file_ids), ...photo];
    return [...new Set(all)].map((id) => db.prepare('SELECT id, name, mime, size FROM files WHERE id = ?').get(id)).filter(Boolean);
  };
  const defaultClaim = (d, user) => {
    const badLines = lines(d.id).filter((l) => l.result && l.result !== 'ok');
    const rows = badLines.map((l) => {
      const parts = [`- ${l.name}${l.item_no ? ` (varenr. ${l.item_no})` : ''}: ${RESULT_NO[l.result] || l.result}.`];
      const exp = l.qty_packed ?? l.qty_ordered;
      if (l.extra) parts.push(`Mottatt ${fmtQ(l.qty_received)}${l.unit ? ' ' + l.unit : ''}.`);
      else parts.push(`På pakkseddelen: ${fmtQ(exp)}${l.unit ? ' ' + l.unit : ''}, mottatt: ${fmtQ(l.qty_received)}.`);
      if (l.note) parts.push(`Kommentar: ${l.note}`);
      return parts.join(' ');
    });
    const slip = (d.source_ref || '').match(/Pakkseddel\s+(\d+)/);
    const files = claimFiles(d);
    return {
      subject: `Reklamasjon ordre ${d.order_no || d.title} – ${company(d)}`,
      text: [
        'Hei,', '',
        `Vi mottok leveransen på ordre ${d.order_no || d.title}${slip ? ` (pakkseddel ${slip[1]})` : ''}${d.received_at ? ` ${fmtD(d.received_at)}` : ''}, og har følgende avvik:`, '',
        ...(rows.length ? rows : ['- (beskriv avviket)']),
        ...(d.note ? ['', `Merknad fra mottaket: ${d.note}`] : []), '',
        files.length ? (() => {
          const pdfs = files.some((f) => f.mime === 'application/pdf'), imgs = files.some((f) => f.mime !== 'application/pdf');
          return pdfs && imgs ? 'Pakkseddel og bilder ligger ved.' : pdfs ? 'Pakkseddelen ligger ved.' : 'Bilder ligger ved.';
        })() : null,
        'Vi ber om kreditering eller ettersending av det som mangler.', '',
        'Med vennlig hilsen', user.name, company(d),
      ].filter((x) => x !== null).join('\n'),
    };
  };
  const claimOut = (d, user) => {
    const def = defaultClaim(d, user);
    const files = claimFiles(d);
    const chosen = d.claim_file_ids ? parseIds(d.claim_file_ids) : files.map((f) => f.id);
    const sentBy = d.claim_sent_by ? (db.prepare('SELECT name FROM users WHERE id = ?').get(d.claim_sent_by) || {}).name : null;
    return {
      to: d.claim_to || setting('claim_to_' + (d.supplier || 'LOG').toLowerCase()) || (d.supplier === 'LOG' ? 'post@log.no' : ''),
      cc: emailsOf(setting('slip_cc')),
      subject: d.claim_subject || def.subject, text: d.claim_text || def.text, saved: !!d.claim_text,
      files: files.map((f) => ({ ...f, checked: chosen.includes(f.id) })),
      sent_at: d.claim_sent_at, sent_to: d.claim_sent_to, sent_by_name: sentBy, mail_configured: mail.configured(),
    };
  };
  const saveClaim = (d, b) => {
    const to = emailsOf(b.to);
    if (!to.length || to.length > 5 || to.some((e) => !mail.validAddr(e))) throw bad('invalid_email');
    const subject = str(b.subject, 200); const text = str(b.text, 8000);
    if (!subject || !text) throw bad('missing_fields');
    const allowed = new Set(claimFiles(d).map((f) => f.id));
    const fileIds = (Array.isArray(b.file_ids) ? b.file_ids : []).map(Number).filter((id) => allowed.has(id));
    db.prepare('UPDATE deliveries SET claim_to = ?, claim_subject = ?, claim_text = ?, claim_file_ids = ? WHERE id = ?')
      .run(to.join(', '), subject, text, JSON.stringify(fileIds), d.id);
    return { to, subject, text, fileIds };
  };
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  route('GET', '/api/deliveries/:id/claim', async (ctx) => {
    const d = getDelivery(ctx.params.id);
    if (!d) throw new HttpError(404, 'not_found');
    return { claim: claimOut(d, ctx.user) };
  }, { manager: true });

  route('PUT', '/api/deliveries/:id/claim', async (ctx) => {
    const d = getDelivery(ctx.params.id);
    if (!d) throw new HttpError(404, 'not_found');
    saveClaim(d, ctx.body);
    return { claim: claimOut(getDelivery(d.id), ctx.user) };
  }, { manager: true });

  route('POST', '/api/deliveries/:id/claim/send', async (ctx) => {
    const d = getDelivery(ctx.params.id);
    if (!d) throw new HttpError(404, 'not_found');
    const c = saveClaim(d, ctx.body);
    let total = 0;
    const attachments = c.fileIds.map((id) => db.prepare('SELECT * FROM files WHERE id = ?').get(id)).filter(Boolean).map((f) => {
      const content = fs.readFileSync(path.join(filesDir, f.stored));
      total += content.length;
      return { filename: f.name, mime: f.mime, content };
    });
    if (total > 18e6) throw bad('attachments_too_large');
    const cc = emailsOf(setting('slip_cc')).filter((e) => !c.to.some((x) => x.toLowerCase() === e.toLowerCase()));
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#222">${esc(c.text).replace(/\n/g, '<br>')}</div>`;
    await mail.send({ to: c.to, cc, subject: c.subject, text: c.text, html, attachments, fromName: company(d) })
      .catch((e) => { throw bad(e.message); });
    db.prepare("UPDATE deliveries SET claim_sent_at = datetime('now'), claim_sent_by = ?, claim_sent_to = ? WHERE id = ?")
      .run(ctx.user.id, [...c.to, ...cc].join(', '), d.id);
    audit(ctx.user, 'deliveries', d.id, 'claim_sent', null, { to: c.to, cc, files: c.fileIds.length });
    return { claim: claimOut(getDelivery(d.id), ctx.user) };
  }, { manager: true });

  // ---------- API-nøkler (admin) ----------
  route('GET', '/api/api-keys', async () => ({
    keys: db.prepare('SELECT id, name, prefix, scope, created_at, last_used_at, revoked FROM api_keys ORDER BY id DESC').all(),
  }), { admin: true });
  route('POST', '/api/api-keys', async (ctx) => {
    const name = str(ctx.body.name, 100);
    if (!name) throw bad('invalid_name');
    const token = 'tdk_' + crypto.randomBytes(24).toString('hex');
    const scope = ['deliveries', 'orders', 'translate', 'calendar', 'climate'].includes(ctx.body.scope) ? ctx.body.scope : 'deliveries';
    db.prepare('INSERT INTO api_keys (name, prefix, token_hash, scope, created_by) VALUES (?,?,?,?,?)').run(name, token.slice(0, 10), hashToken(token), scope, ctx.user.id);
    audit(ctx.user, 'api_keys', null, 'create', null, { name });
    return { token }; // vises bare denne ene gangen
  }, { admin: true });
  route('DELETE', '/api/api-keys/:id', async (ctx) => {
    db.prepare('UPDATE api_keys SET revoked = 1 WHERE id = ?').run(Number(ctx.params.id));
    audit(ctx.user, 'api_keys', Number(ctx.params.id), 'revoke', null, null);
    return { ok: true };
  }, { admin: true });

  // ---------- Integrasjon (planlagt jobb) ----------
  const keyFromHeaderScope = (ctx, scope) => {
    const m = /^Bearer\s+(tdk_[a-f0-9]{48})$/.exec(String(ctx.headers.authorization || ''));
    if (!m) throw new HttpError(401, 'not_logged_in');
    const k = db.prepare('SELECT * FROM api_keys WHERE token_hash = ? AND revoked = 0').get(hashToken(m[1]));
    if (!k || k.scope !== scope) throw new HttpError(401, 'not_logged_in');
    db.prepare("UPDATE api_keys SET last_used_at = datetime('now') WHERE id = ?").run(k.id);
    return k;
  };
  const keyFromHeader = (ctx) => keyFromHeaderScope(ctx, 'deliveries');

  // Brettstørrelser per varenummer (fra plantebestillingen). Nøkkel eller admin.
  route('POST', '/api/integration/tray-sizes', async (ctx) => {
    if (!(ctx.user && ctx.user.role === 'admin')) keyFromHeader(ctx);
    const sizes = ctx.body.sizes && typeof ctx.body.sizes === 'object' ? Object.entries(ctx.body.sizes) : [];
    if (!sizes.length || sizes.length > 10000) throw bad('invalid_sizes');
    const up = db.prepare(`INSERT INTO item_trays (item_no, tray_size) VALUES (?, ?)
      ON CONFLICT(item_no) DO UPDATE SET tray_size = excluded.tray_size, updated_at = datetime('now')`);
    let n = 0;
    db.exec('BEGIN');
    try {
      for (const [k, v] of sizes) {
        const size = Number(v);
        if (!/^U?\d{4,9}$/.test(k) || !Number.isInteger(size) || size < 1 || size > 5000) continue;
        up.run(k, size); n++;
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return { saved: n };
  }, { auth: false });

  route('GET', '/api/integration/deliveries', async (ctx) => {
    keyFromHeader(ctx);
    const since = RE_D.test(ctx.query.since || '') ? ctx.query.since : '0000-01-01';
    const rows = db.prepare('SELECT id, ext_key, supplier, order_no, week, expected_date, status, has_confirmation, has_packing_slip, source_ref FROM deliveries WHERE COALESCE(expected_date, created_at) >= ? ORDER BY id').all(since);
    return { deliveries: rows.map((d) => ({ ...d, lines: db.prepare('SELECT item_no, name, unit, qty_plan, qty_ordered, qty_packed FROM delivery_lines WHERE delivery_id = ? ORDER BY sort, id').all(d.id) })) };
  }, { auth: false });

  // Legger inn eller oppdaterer forventede leveranser. Linjer slås sammen på varenummer.
  // Leveranser som allerede er mottatt, endres ikke.
  route('POST', '/api/integration/deliveries', async (ctx) => {
    const key = keyFromHeader(ctx);
    const list = Array.isArray(ctx.body.deliveries) ? ctx.body.deliveries : [];
    if (!list.length || list.length > 200) throw bad('invalid_deliveries');
    const result = [];
    db.exec('BEGIN');
    try {
      for (const x of list) {
        const extKey = str(x.ext_key, 120);
        if (!extKey) throw bad('missing_ext_key');
        const week = RE_W.test(x.week || '') ? x.week : null;
        const exp = RE_D.test(x.expected_date || '') ? x.expected_date : (week ? weekMonday(week) : null);
        const kind = x.kind; // ordrebekreftelse | pakkseddel | plan
        if (!['ordrebekreftelse', 'pakkseddel', 'plan'].includes(kind)) throw bad('invalid_kind');
        let d = db.prepare('SELECT * FROM deliveries WHERE ext_key = ?').get(extKey);
        if (d && d.status !== 'ventet') { const docs = addDocs(d.id, x.documents); result.push({ ext_key: extKey, skipped: 'already_received', docs }); continue; }
        if (!d) {
          const r = db.prepare(`INSERT INTO deliveries (supplier, ext_key, order_no, title, expected_date, week, source, source_ref) VALUES (?,?,?,?,?,?,?,?)`)
            .run(str(x.supplier, 80) || 'LOG', extKey, str(x.order_no, 40), str(x.title, 200) || `${str(x.supplier, 80) || 'LOG'} ${str(x.order_no, 40) || ''}`.trim(),
              exp, week || (exp ? isoWeek(exp) : null), kind === 'plan' ? 'plan' : 'epost', str(x.source_ref, 300));
          d = db.prepare('SELECT * FROM deliveries WHERE id = ?').get(r.lastInsertRowid);
        } else {
          db.prepare(`UPDATE deliveries SET order_no = COALESCE(?, order_no), title = COALESCE(?, title), expected_date = COALESCE(?, expected_date),
            week = COALESCE(?, week), source = CASE WHEN ? = 'plan' THEN source ELSE 'epost' END, source_ref = COALESCE(?, source_ref), updated_at = datetime('now') WHERE id = ?`)
            .run(str(x.order_no, 40), str(x.title, 200), exp, week || (exp ? isoWeek(exp) : null), kind, str(x.source_ref, 300), d.id);
        }
        if (kind === 'ordrebekreftelse') db.prepare('UPDATE deliveries SET has_confirmation = 1 WHERE id = ?').run(d.id);
        if (kind === 'pakkseddel') db.prepare('UPDATE deliveries SET has_packing_slip = 1 WHERE id = ?').run(d.id);
        const counts = insertLines(d.id, Array.isArray(x.lines) ? x.lines : [], true);
        result.push({ ext_key: extKey, id: d.id, ...counts, docs: addDocs(d.id, x.documents) });
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    audit({ id: null }, 'deliveries', null, 'integration', null, { key: key.name, count: result.length });
    return { result };
  }, { auth: false });
  return { keyFromHeaderScope, deliveryOut: out };
}

module.exports = { SCHEMA3, seed3, register, isoWeek, weekMonday, MOTTAK_TEMPLATE };
