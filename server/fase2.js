// Fase 2: filer, avdelinger, plantevern, gjødsel, prøver og skjemaer (sjekklister, opplæring, avvik).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const RE_D = /^\d{4}-\d{2}-\d{2}$/;
const MAX_FILE = 15 * 1024 * 1024;
const OFFICE = {
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
};
const ALLOWED_MIME = /^(image\/(jpeg|png|webp|heic|heif|gif)|application\/pdf|application\/vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet|presentationml\.presentation))$/;

module.exports = function registerFase2({ route, db, bad, HttpError, isManager, audit, today, csvEscape, calc, filesDir }) {
  fs.mkdirSync(filesDir, { recursive: true });
  const str = (v, max = 500) => (v == null || v === '' ? null : String(v).slice(0, max));
  const numOrNull = (v) => {
    if (v == null || v === '') return null;
    const n = Number(String(v).replace(',', '.'));
    if (!Number.isFinite(n)) throw bad('invalid_number');
    return n;
  };
  const dateOr = (v) => {
    const d = v || today();
    if (!RE_D.test(d) || d > today()) throw bad('invalid_date');
    return d;
  };
  const fileExists = (id) => id && db.prepare('SELECT id FROM files WHERE id = ?').get(Number(id));
  const csv = (name, head, rows) => ({
    __raw: '﻿' + [head.join(';'), ...rows.map((r) => r.map(csvEscape).join(';'))].join('\r\n'),
    __type: 'text/csv; charset=utf-8', __file: name,
  });
  const canDelete = (ctx, row) => {
    if (isManager(ctx.user)) return;
    if (row.user_id !== ctx.user.id) throw new HttpError(403, 'forbidden');
    if (calc.addDays(String(row.created_at).slice(0, 10), 7) < today()) throw bad('locked');
  };

  // ---------- Filer ----------
  route('POST', '/api/files', async (ctx) => {
    const mime = String(ctx.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_MIME.test(mime)) throw bad('invalid_file_type');
    const buf = ctx.raw;
    if (!buf || !buf.length) throw bad('empty_file');
    let name = 'fil';
    try { name = decodeURIComponent(String(ctx.headers['x-filename'] || 'fil')).replace(/[\\/\r\n"]/g, '_').slice(0, 150); } catch { /* behold standardnavn */ }
    const ext = mime === 'application/pdf' ? '.pdf' : (OFFICE[mime] || '.' + mime.split('/')[1]);
    const stored = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
    fs.writeFileSync(path.join(filesDir, stored), buf);
    const r = db.prepare('INSERT INTO files (name, mime, size, stored, uploaded_by) VALUES (?,?,?,?,?)').run(name, mime, buf.length, stored, ctx.user.id);
    return { file: { id: Number(r.lastInsertRowid), name, mime, size: buf.length } };
  }, { raw: MAX_FILE });

  route('GET', '/api/files/:id', async (ctx) => {
    const f = db.prepare('SELECT * FROM files WHERE id = ?').get(Number(ctx.params.id));
    if (!f) throw new HttpError(404, 'not_found');
    return { __stream: path.join(filesDir, f.stored), __type: f.mime, __name: f.name };
  });

  // ---------- Avdelinger og skifter ----------
  route('GET', '/api/areas', async () => ({ areas: db.prepare('SELECT * FROM areas ORDER BY sort, id').all() }));
  const areaFields = (b, a = {}) => {
    const kind = b.kind ?? a.kind ?? 'veksthus';
    if (!['veksthus', 'tunnel', 'ute'].includes(kind)) throw bad('invalid_kind');
    const name = String(b.name ?? a.name ?? '').trim();
    if (!name) throw bad('invalid_name');
    return { name, kind, company: b.company ?? a.company ?? null, daa: b.daa === undefined ? a.daa ?? null : numOrNull(b.daa),
      crop: b.crop === undefined ? a.crop ?? null : str(b.crop, 100), active: b.active === undefined ? (a.active ?? 1) : (b.active ? 1 : 0) };
  };
  route('POST', '/api/areas', async (ctx) => {
    const f = areaFields(ctx.body);
    const r = db.prepare('INSERT INTO areas (name, kind, company, daa, crop, active, sort) VALUES (?,?,?,?,?,?,99)').run(f.name, f.kind, f.company, f.daa, f.crop, f.active);
    return { area: db.prepare('SELECT * FROM areas WHERE id = ?').get(r.lastInsertRowid) };
  }, { admin: true });
  route('PATCH', '/api/areas/:id', async (ctx) => {
    const a = db.prepare('SELECT * FROM areas WHERE id = ?').get(Number(ctx.params.id));
    if (!a) throw new HttpError(404, 'not_found');
    const f = areaFields(ctx.body, a);
    db.prepare('UPDATE areas SET name = ?, kind = ?, company = ?, daa = ?, crop = ?, active = ? WHERE id = ?').run(f.name, f.kind, f.company, f.daa, f.crop, f.active, a.id);
    return { area: db.prepare('SELECT * FROM areas WHERE id = ?').get(a.id) };
  }, { admin: true });

  // ---------- Plantevernmidler ----------
  route('GET', '/api/products', async () => ({
    products: db.prepare(
      `SELECT p.*, d.name AS datasheet_name, l.name AS label_name FROM products p
       LEFT JOIN files d ON d.id = p.datasheet_id LEFT JOIN files l ON l.id = p.label_id ORDER BY p.active DESC, p.name`
    ).all(),
  }));
  const productFields = (b, p = {}) => {
    const name = String(b.name ?? p.name ?? '').trim();
    if (!name) throw bad('invalid_name');
    const kind = b.kind ?? p.kind ?? 'kjemisk';
    if (!['kjemisk', 'biologisk', 'vekstregulering', 'annet'].includes(kind)) throw bad('invalid_kind');
    const pick = (k, fn) => (b[k] === undefined ? p[k] ?? null : fn(b[k]));
    const fileRef = (v) => { if (!v) return null; if (!fileExists(v)) throw bad('invalid_file'); return Number(v); };
    const phi = pick('phi_days', (v) => { const n = numOrNull(v); if (n != null && (!Number.isInteger(n) || n < 0 || n > 365)) throw bad('invalid_phi'); return n; });
    return { name, kind, reg_no: pick('reg_no', (v) => str(v, 50)), ingredient: pick('ingredient', (v) => str(v, 200)), phi_days: phi,
      note: pick('note', (v) => str(v, 1000)), datasheet_id: pick('datasheet_id', fileRef), label_id: pick('label_id', fileRef),
      active: b.active === undefined ? (p.active ?? 1) : (b.active ? 1 : 0) };
  };
  route('POST', '/api/products', async (ctx) => {
    const f = productFields(ctx.body);
    const k = Object.keys(f);
    const r = db.prepare(`INSERT INTO products (${k}) VALUES (${k.map(() => '?')})`).run(...k.map((x) => f[x]));
    return { product: db.prepare('SELECT * FROM products WHERE id = ?').get(r.lastInsertRowid) };
  }, { admin: true });
  route('PATCH', '/api/products/:id', async (ctx) => {
    const p = db.prepare('SELECT * FROM products WHERE id = ?').get(Number(ctx.params.id));
    if (!p) throw new HttpError(404, 'not_found');
    const f = productFields(ctx.body, p);
    const k = Object.keys(f);
    db.prepare(`UPDATE products SET ${k.map((x) => `${x} = ?`).join(', ')} WHERE id = ?`).run(...k.map((x) => f[x]), p.id);
    audit(ctx.user, 'product', p.id, 'update', p, f);
    return { product: db.prepare('SELECT * FROM products WHERE id = ?').get(p.id) };
  }, { admin: true });

  // ---------- Sprøytejournal ----------
  const sprayRows = (from, to) => db.prepare(
    `SELECT s.*, u.name AS user_name, a.name AS area_name, COALESCE(p.name, s.product_text) AS product_name
     FROM spray_log s JOIN users u ON u.id = s.user_id LEFT JOIN areas a ON a.id = s.area_id LEFT JOIN products p ON p.id = s.product_id
     WHERE s.date >= ? AND s.date <= ? ORDER BY s.date DESC, s.id DESC LIMIT 2000`
  ).all(from, to);
  route('GET', '/api/spray', async (ctx) => {
    const { from = '0000-01-01', to = '9999-12-31', format } = ctx.query;
    const rows = sprayRows(from, to);
    if (format === 'csv') {
      if (!isManager(ctx.user)) throw new HttpError(403, 'forbidden');
      return csv('sproytejournal.csv', ['Dato', 'Utført av', 'Avdeling/skifte', 'Kultur', 'Skadegjører/problem', 'Preparat', 'Dosering', 'Liter sprøytevæske', 'Sperrefrist (dager)', 'Kan høstes fra', 'Vurdering biologisk', 'Kommentar'],
        rows.map((r) => [r.date, r.user_name, r.area_name, r.crop, r.pest, r.product_name, r.dose, r.liquid_l, r.phi_days, r.harvest_ok, r.bio_assessment, r.note]));
    }
    return { spray: rows.map((r) => ({ ...r, photo_ids: r.photo_ids ? JSON.parse(r.photo_ids) : [] })) };
  });
  route('POST', '/api/spray', async (ctx) => {
    const b = ctx.body;
    const date = dateOr(b.date);
    const product = b.product_id ? db.prepare('SELECT * FROM products WHERE id = ?').get(Number(b.product_id)) : null;
    if (b.product_id && !product) throw bad('invalid_product');
    if (!product && !str(b.product_text)) throw bad('missing_product');
    const area = b.area_id ? db.prepare('SELECT id FROM areas WHERE id = ?').get(Number(b.area_id)) : null;
    if (!area && !b.area_id) throw bad('missing_area');
    const phi = b.phi_days !== undefined && b.phi_days !== '' && b.phi_days !== null ? numOrNull(b.phi_days) : (product ? product.phi_days : null);
    const harvestOk = phi != null ? calc.addDays(date, phi) : null;
    const photos = Array.isArray(b.photo_ids) ? b.photo_ids.map(Number).filter(fileExists) : [];
    const r = db.prepare(`INSERT INTO spray_log (date, user_id, area_id, crop, pest, product_id, product_text, dose, liquid_l, phi_days, harvest_ok, bio_assessment, note, photo_ids)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(date, ctx.user.id, area.id, str(b.crop, 100), str(b.pest, 200), product ? product.id : null,
      product ? null : str(b.product_text, 200), str(b.dose, 100), numOrNull(b.liquid_l), phi, harvestOk, str(b.bio_assessment, 1000), str(b.note, 1000), JSON.stringify(photos));
    return { spray: db.prepare('SELECT * FROM spray_log WHERE id = ?').get(r.lastInsertRowid) };
  });
  route('DELETE', '/api/spray/:id', async (ctx) => {
    const row = db.prepare('SELECT * FROM spray_log WHERE id = ?').get(Number(ctx.params.id));
    if (!row) throw new HttpError(404, 'not_found');
    canDelete(ctx, row);
    db.prepare('DELETE FROM spray_log WHERE id = ?').run(row.id);
    audit(ctx.user, 'spray_log', row.id, 'delete', row, null);
    return { ok: true };
  });

  // ---------- Gjødselplaner og gjødseljournal ----------
  // En plan kan ha flere filer (bilder av planen og PDF). file_id er den første, for bakoverkompatibilitet.
  const planFileIds = (p) => {
    let ids = [];
    try { ids = JSON.parse(p.file_ids || '[]'); } catch { ids = []; }
    if (p.file_id && !ids.includes(p.file_id)) ids.unshift(p.file_id);
    return ids;
  };
  const planWithItems = (p) => ({ ...p, files: planFileIds(p).map((id) => db.prepare('SELECT id, name, mime FROM files WHERE id = ?').get(id)).filter(Boolean),
    items: db.prepare(
      'SELECT i.*, a.name AS area_name, a.daa FROM fert_plan_items i LEFT JOIN areas a ON a.id = i.area_id WHERE i.plan_id = ? ORDER BY i.sort, i.id'
    ).all(p.id) });
  const cleanFileIds = (v) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter((id) => fileExists(id)))].slice(0, 20);
  route('GET', '/api/fert-plans', async () => ({
    plans: db.prepare('SELECT p.*, f.name AS file_name FROM fert_plans p LEFT JOIN files f ON f.id = p.file_id ORDER BY p.active DESC, p.valid_from DESC, p.id DESC').all().map(planWithItems),
  }));
  route('POST', '/api/fert-plans', async (ctx) => {
    const b = ctx.body;
    if (!str(b.name)) throw bad('invalid_name');
    if (!['stamlosning', 'ute'].includes(b.kind)) throw bad('invalid_kind');
    const fileIds = cleanFileIds(b.file_ids || (b.file_id ? [b.file_id] : []));
    const r = db.prepare('INSERT INTO fert_plans (name, kind, valid_from, valid_to, file_id, file_ids) VALUES (?,?,?,?,?,?)')
      .run(str(b.name, 200), b.kind, b.valid_from || null, b.valid_to || null, fileIds[0] || null, JSON.stringify(fileIds));
    return { plan: planWithItems(db.prepare('SELECT * FROM fert_plans WHERE id = ?').get(r.lastInsertRowid)) };
  }, { admin: true });
  route('PATCH', '/api/fert-plans/:id', async (ctx) => {
    const p = db.prepare('SELECT * FROM fert_plans WHERE id = ?').get(Number(ctx.params.id));
    if (!p) throw new HttpError(404, 'not_found');
    const b = ctx.body;
    let fileIds = planFileIds(p);
    if (b.file_ids !== undefined) fileIds = cleanFileIds(b.file_ids);
    else if (b.file_id !== undefined && fileExists(b.file_id) && !fileIds.includes(Number(b.file_id))) fileIds.push(Number(b.file_id));
    db.prepare('UPDATE fert_plans SET name = ?, valid_from = ?, valid_to = ?, file_id = ?, file_ids = ?, active = ? WHERE id = ?').run(
      str(b.name ?? p.name, 200), b.valid_from === undefined ? p.valid_from : (b.valid_from || null), b.valid_to === undefined ? p.valid_to : (b.valid_to || null),
      fileIds[0] || null, JSON.stringify(fileIds), b.active === undefined ? p.active : (b.active ? 1 : 0), p.id);
    return { plan: planWithItems(db.prepare('SELECT * FROM fert_plans WHERE id = ?').get(p.id)) };
  }, { admin: true });
  route('POST', '/api/fert-plans/:id/items', async (ctx) => {
    const p = db.prepare('SELECT * FROM fert_plans WHERE id = ?').get(Number(ctx.params.id));
    if (!p) throw new HttpError(404, 'not_found');
    const b = ctx.body;
    if (!str(b.label)) throw bad('invalid_name');
    db.prepare('INSERT INTO fert_plan_items (plan_id, label, details, area_id, product, kg_per_daa, sort) VALUES (?,?,?,?,?,?,?)')
      .run(p.id, str(b.label, 200), str(b.details, 2000), b.area_id ? Number(b.area_id) : null, str(b.product, 200), numOrNull(b.kg_per_daa), Number(b.sort) || 50);
    return { plan: planWithItems(p) };
  }, { admin: true });
  route('PATCH', '/api/fert-plan-items/:id', async (ctx) => {
    const it = db.prepare('SELECT * FROM fert_plan_items WHERE id = ?').get(Number(ctx.params.id));
    if (!it) throw new HttpError(404, 'not_found');
    const b = ctx.body;
    db.prepare('UPDATE fert_plan_items SET label = ?, details = ?, area_id = ?, product = ?, kg_per_daa = ? WHERE id = ?').run(
      str(b.label ?? it.label, 200), b.details === undefined ? it.details : str(b.details, 2000), b.area_id === undefined ? it.area_id : (b.area_id ? Number(b.area_id) : null),
      b.product === undefined ? it.product : str(b.product, 200), b.kg_per_daa === undefined ? it.kg_per_daa : numOrNull(b.kg_per_daa), it.id);
    return { ok: true };
  }, { admin: true });
  route('DELETE', '/api/fert-plan-items/:id', async (ctx) => {
    const used = db.prepare('SELECT COUNT(*) n FROM fert_log WHERE plan_item_id = ?').get(Number(ctx.params.id)).n;
    if (used) throw bad('in_use');
    db.prepare('DELETE FROM fert_plan_items WHERE id = ?').run(Number(ctx.params.id));
    return { ok: true };
  }, { admin: true });

  const fertRows = (from, to) => db.prepare(
    `SELECT l.*, u.name AS user_name, a.name AS area_name, i.label AS item_label, p.name AS plan_name
     FROM fert_log l JOIN users u ON u.id = l.user_id LEFT JOIN areas a ON a.id = l.area_id
     LEFT JOIN fert_plan_items i ON i.id = l.plan_item_id LEFT JOIN fert_plans p ON p.id = i.plan_id
     WHERE l.date >= ? AND l.date <= ? ORDER BY l.date DESC, l.id DESC LIMIT 2000`
  ).all(from, to).map((r) => {
    // Flere kar blandet samtidig: vis alle navnene.
    let ids = [];
    try { ids = JSON.parse(r.item_ids || '[]'); } catch { ids = []; }
    if (ids.length > 1) r.item_label = ids.map((id) => (db.prepare('SELECT label FROM fert_plan_items WHERE id = ?').get(id) || {}).label).filter(Boolean).join(' + ');
    return r;
  });
  route('GET', '/api/fert', async (ctx) => {
    const { from = '0000-01-01', to = '9999-12-31', format } = ctx.query;
    const rows = fertRows(from, to);
    if (format === 'csv') {
      if (!isManager(ctx.user)) throw new HttpError(403, 'forbidden');
      return csv('gjodseljournal.csv', ['Dato', 'Utført av', 'Plan', 'Hva', 'Oppskrift/beskrivelse', 'Avdeling/skifte', 'Total kg', 'EC', 'pH', 'Kommentar'],
        rows.map((r) => [r.date, r.user_name, r.plan_name || 'Manuell', r.item_label || '', r.recipe || r.manual_text, r.area_name, r.total_kg, r.ec, r.ph, r.note]));
    }
    return { fert: rows };
  });
  route('POST', '/api/fert', async (ctx) => {
    const b = ctx.body;
    const date = dateOr(b.date);
    let item = null, recipe = null, totalKg = null;
    let areaId = b.area_id ? Number(b.area_id) : null;
    // Ett eller flere punkter fra samme plan (f.eks. Kar A og Kar B blandet samtidig).
    const rawIds = Array.isArray(b.plan_item_ids) ? b.plan_item_ids : (b.plan_item_id ? [b.plan_item_id] : []);
    const itemIds = [...new Set(rawIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 10);
    const items = itemIds.map((id) => db.prepare('SELECT i.*, a.daa FROM fert_plan_items i LEFT JOIN areas a ON a.id = i.area_id WHERE i.id = ?').get(id));
    if (items.some((x) => !x)) throw bad('invalid_plan_item');
    if (new Set(items.map((x) => x.plan_id)).size > 1) throw bad('invalid_plan_item');
    if (items.length) {
      item = items[0];
      recipe = items.length === 1 ? (item.details || item.product) : items.map((x) => `${x.label}:\n${x.details || x.product || ''}`).join('\n\n');
      if (!areaId) areaId = (items.find((x) => x.area_id) || {}).area_id || null;
      const kgs = items.filter((x) => x.kg_per_daa && x.daa).map((x) => x.kg_per_daa * x.daa);
      if (kgs.length) totalKg = Math.round(kgs.reduce((a, c) => a + c, 0) * 10) / 10;
    } else if (!str(b.manual_text)) throw bad('missing_text');
    if (areaId && !db.prepare('SELECT id FROM areas WHERE id = ?').get(areaId)) throw bad('invalid_area');
    const r = db.prepare('INSERT INTO fert_log (date, user_id, plan_item_id, item_ids, recipe, manual_text, area_id, ec, ph, total_kg, note) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(date, ctx.user.id, item ? item.id : null, items.length ? JSON.stringify(itemIds) : null, recipe, item ? null : str(b.manual_text, 2000), areaId, numOrNull(b.ec), numOrNull(b.ph),
        b.total_kg !== undefined && b.total_kg !== '' ? numOrNull(b.total_kg) : totalKg, str(b.note, 1000));
    const ec = numOrNull(b.ec), phv = numOrNull(b.ph);
    if (ec != null || phv != null) {
      const vals = {}; if (ec != null) vals.EC = ec; if (phv != null) vals.pH = phv;
      db.prepare("INSERT INTO samples (date, type, area_id, values_json, user_id, source) VALUES (?, 'Hurtigmåling gjødselvann', ?, ?, ?, ?)")
        .run(date, areaId, JSON.stringify(vals), ctx.user.id, `gjodsel:${r.lastInsertRowid}`);
    }
    return { fert: db.prepare('SELECT * FROM fert_log WHERE id = ?').get(r.lastInsertRowid) };
  });
  route('DELETE', '/api/fert/:id', async (ctx) => {
    const row = db.prepare('SELECT * FROM fert_log WHERE id = ?').get(Number(ctx.params.id));
    if (!row) throw new HttpError(404, 'not_found');
    canDelete(ctx, row);
    db.prepare('DELETE FROM samples WHERE source = ?').run(`gjodsel:${row.id}`);
    db.prepare('DELETE FROM fert_log WHERE id = ?').run(row.id);
    audit(ctx.user, 'fert_log', row.id, 'delete', row, null);
    return { ok: true };
  });

  // ---------- Prøveresultater ----------
  const SAMPLE_KEYS = ['pH', 'EC', 'N', 'NO3', 'NH4', 'P', 'K', 'Ca', 'Mg', 'S', 'Na', 'Cl', 'Fe', 'Mn', 'B', 'Zn', 'Cu', 'Mo', 'HCO3'];
  const sampleRows = (from, to, areaId, type) => {
    let sql = `SELECT s.*, a.name AS area_name, u.name AS user_name, f.name AS file_name FROM samples s
      LEFT JOIN areas a ON a.id = s.area_id LEFT JOIN users u ON u.id = s.user_id LEFT JOIN files f ON f.id = s.file_id
      WHERE s.date >= ? AND s.date <= ?`;
    const params = [from, to];
    if (areaId) { sql += ' AND s.area_id = ?'; params.push(Number(areaId)); }
    if (type) { sql += ' AND s.type = ?'; params.push(type); }
    return db.prepare(sql + ' ORDER BY s.date DESC, s.id DESC LIMIT 3000').all(...params)
      .map((r) => ({ ...r, values: r.values_json ? JSON.parse(r.values_json) : {} }));
  };
  route('GET', '/api/samples', async (ctx) => {
    const { from = '0000-01-01', to = '9999-12-31', area_id, type, format } = ctx.query;
    const rows = sampleRows(from, to, area_id, type);
    if (format === 'csv') {
      if (!isManager(ctx.user)) throw new HttpError(403, 'forbidden');
      return csv('proveresultater.csv', ['Dato', 'Type', 'Avdeling/skifte', 'Kultur', 'Laboratorium', 'Referanse', ...SAMPLE_KEYS, 'Kommentar', 'Kilde'],
        rows.map((r) => [r.date, r.type, r.area_name, r.crop, r.lab, r.ref, ...SAMPLE_KEYS.map((k) => (r.values[k] ?? '')), r.note, r.source]));
    }
    return { samples: rows, keys: SAMPLE_KEYS };
  });
  route('POST', '/api/samples', async (ctx) => {
    const b = ctx.body;
    const date = dateOr(b.date);
    if (!str(b.type)) throw bad('missing_type');
    const vals = {};
    for (const [k, v] of Object.entries(b.values || {})) {
      if (!SAMPLE_KEYS.includes(k)) continue;
      const n = numOrNull(v);
      if (n != null) vals[k] = n;
    }
    const r = db.prepare('INSERT INTO samples (date, type, area_id, crop, lab, ref, file_id, values_json, note, user_id, source) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
      .run(date, str(b.type, 100), b.area_id ? Number(b.area_id) : null, str(b.crop, 100), str(b.lab, 100), str(b.ref, 100),
        fileExists(b.file_id) ? Number(b.file_id) : null, JSON.stringify(vals), str(b.note, 1000), ctx.user.id, 'manuell');
    return { sample: db.prepare('SELECT * FROM samples WHERE id = ?').get(r.lastInsertRowid) };
  }, { manager: true }); // rapporter legges inn av leder; ansatte ser resultatene
  route('DELETE', '/api/samples/:id', async (ctx) => {
    const row = db.prepare('SELECT * FROM samples WHERE id = ?').get(Number(ctx.params.id));
    if (!row) throw new HttpError(404, 'not_found');
    canDelete(ctx, row);
    db.prepare('DELETE FROM samples WHERE id = ?').run(row.id);
    audit(ctx.user, 'sample', row.id, 'delete', row, null);
    return { ok: true };
  });

  // ---------- Skjemaer: maler ----------
  const FIELD_TYPES = ['yesno', 'choice', 'number', 'text', 'longtext', 'date', 'photo', 'signature', 'user', 'info'];
  const tplOut = (t) => ({ ...t, fields: JSON.parse(t.fields_json), fields_json: undefined });
  function cleanFields(fields) {
    if (!Array.isArray(fields) || !fields.length || fields.length > 60) throw bad('invalid_fields');
    const ids = new Set();
    return fields.map((f, i) => {
      if (!FIELD_TYPES.includes(f.type)) throw bad('invalid_field_type');
      const label = String(f.label_no || '').trim();
      if (!label) throw bad('invalid_field_label');
      let id = String(f.id || `f${i + 1}`).replace(/[^a-z0-9_]/gi, '').slice(0, 40) || `f${i + 1}`;
      while (ids.has(id)) id += '_';
      ids.add(id);
      const out = { id, type: f.type, label_no: label.slice(0, 300), label_en: String(f.label_en || label).slice(0, 300), required: !!f.required };
      if (f.type === 'choice') {
        const no = (Array.isArray(f.options_no) ? f.options_no : String(f.options_no || '').split('\n')).map((s) => String(s).trim()).filter(Boolean);
        if (no.length < 2) throw bad('invalid_options');
        const en = (Array.isArray(f.options_en) ? f.options_en : String(f.options_en || '').split('\n')).map((s) => String(s).trim()).filter(Boolean);
        out.options_no = no; out.options_en = no.map((x, j) => en[j] || x);
        const uk = (Array.isArray(f.options_uk) ? f.options_uk : String(f.options_uk || '').split('\n')).map((x) => String(x).trim()).filter(Boolean);
        if (uk.length) out.options_uk = no.map((x, j) => uk[j] || out.options_en[j]);
        if (Array.isArray(f.flag_options)) out.flag_options = f.flag_options.map(Number).filter((n) => n >= 0 && n < no.length);
      }
      if (f.type === 'number') {
        if (f.min !== undefined && f.min !== null && f.min !== '') out.min = Number(String(f.min).replace(',', '.'));
        if (f.max !== undefined && f.max !== null && f.max !== '') out.max = Number(String(f.max).replace(',', '.'));
        if (f.sample) out.sample = String(f.sample).slice(0, 60);
      }
      if (f.type === 'yesno' && ['ja', 'nei'].includes(f.flag_on)) out.flag_on = f.flag_on;
      if (f.hint_no) out.hint_no = String(f.hint_no).slice(0, 300);
      if (f.hint_en) out.hint_en = String(f.hint_en).slice(0, 300);
      if (f.label_uk) out.label_uk = String(f.label_uk).slice(0, 300);
      if (f.hint_uk) out.hint_uk = String(f.hint_uk).slice(0, 300);
      if (f.uk_src) out.uk_src = String(f.uk_src).slice(0, 4000);
      return out;
    });
  }
  route('GET', '/api/forms', async (ctx) => {
    const all = isManager(ctx.user) && ctx.query.all === '1';
    return { forms: db.prepare(`SELECT * FROM form_templates ${all ? '' : 'WHERE active = 1'} ORDER BY kind, sort, id`).all().map(tplOut) };
  });
  route('GET', '/api/forms/:id', async (ctx) => {
    const t = db.prepare('SELECT * FROM form_templates WHERE id = ?').get(Number(ctx.params.id));
    if (!t || (!t.active && !isManager(ctx.user))) throw new HttpError(404, 'not_found');
    return { form: tplOut(t) };
  });
  const tplFields = (b, t = {}) => {
    const kind = b.kind ?? t.kind;
    if (!['sjekkliste', 'opplaering', 'avvik'].includes(kind)) throw bad('invalid_kind');
    const title = String(b.title_no ?? t.title_no ?? '').trim();
    if (!title) throw bad('invalid_name');
    const vm = b.valid_months === undefined ? t.valid_months ?? null : numOrNull(b.valid_months);
    return {
      kind, title_no: title.slice(0, 200), title_en: String(b.title_en ?? t.title_en ?? title).trim().slice(0, 200) || title,
      intro_no: b.intro_no === undefined ? t.intro_no ?? null : str(b.intro_no, 2000), intro_en: b.intro_en === undefined ? t.intro_en ?? null : str(b.intro_en, 2000),
      title_uk: b.title_uk === undefined ? t.title_uk ?? null : str(b.title_uk, 200), intro_uk: b.intro_uk === undefined ? t.intro_uk ?? null : str(b.intro_uk, 2000),
      fields_json: b.fields === undefined ? t.fields_json : JSON.stringify(cleanFields(b.fields)),
      frequency: b.frequency === undefined ? t.frequency ?? null : str(b.frequency, 30), valid_months: vm,
      active: b.active === undefined ? (t.active ?? 1) : (b.active ? 1 : 0),
    };
  };
  route('POST', '/api/forms', async (ctx) => {
    const f = tplFields(ctx.body);
    if (!f.fields_json) throw bad('invalid_fields');
    const k = Object.keys(f);
    const r = db.prepare(`INSERT INTO form_templates (${k}, sort) VALUES (${k.map(() => '?')}, 99)`).run(...k.map((x) => f[x]));
    return { form: tplOut(db.prepare('SELECT * FROM form_templates WHERE id = ?').get(r.lastInsertRowid)) };
  }, { admin: true });
  route('PATCH', '/api/forms/:id', async (ctx) => {
    const t = db.prepare('SELECT * FROM form_templates WHERE id = ?').get(Number(ctx.params.id));
    if (!t) throw new HttpError(404, 'not_found');
    const f = tplFields(ctx.body, t);
    const k = Object.keys(f);
    db.prepare(`UPDATE form_templates SET ${k.map((x) => `${x} = ?`).join(', ')} WHERE id = ?`).run(...k.map((x) => f[x]), t.id);
    audit(ctx.user, 'form_template', t.id, 'update', { title: t.title_no }, { title: f.title_no });
    return { form: tplOut(db.prepare('SELECT * FROM form_templates WHERE id = ?').get(t.id)) };
  }, { admin: true });

  // ---------- Skjemaer: innsending ----------
  function validate(fields, data) {
    const out = {};
    let flagged = false;
    for (const f of fields) {
      if (f.type === 'info') continue;
      let v = data[f.id];
      const empty = v === undefined || v === null || v === '';
      if (empty) {
        if (f.required) throw bad('missing_field:' + f.id);
        continue;
      }
      switch (f.type) {
        case 'yesno':
          if (!['ja', 'nei'].includes(v)) throw bad('invalid_field:' + f.id);
          if (f.flag_on && v === f.flag_on) flagged = true;
          break;
        case 'choice':
          v = Number(v);
          if (!Number.isInteger(v) || v < 0 || v >= f.options_no.length) throw bad('invalid_field:' + f.id);
          if (f.flag_options && f.flag_options.includes(v)) flagged = true;
          break;
        case 'number':
          v = Number(String(v).replace(',', '.'));
          if (!Number.isFinite(v)) throw bad('invalid_field:' + f.id);
          if ((f.min != null && v < f.min) || (f.max != null && v > f.max)) flagged = true;
          break;
        case 'date':
          if (!RE_D.test(v)) throw bad('invalid_field:' + f.id);
          break;
        case 'photo':
          v = (Array.isArray(v) ? v : [v]).map(Number).filter(fileExists);
          if (!v.length) { if (f.required) throw bad('missing_field:' + f.id); continue; }
          break;
        case 'signature':
          if (typeof v !== 'string' || !v.startsWith('data:image/png;base64,') || v.length > 400000) throw bad('invalid_field:' + f.id);
          break;
        case 'user':
          v = Number(v);
          if (!db.prepare('SELECT id FROM users WHERE id = ?').get(v)) throw bad('invalid_field:' + f.id);
          break;
        case 'text': v = String(v).slice(0, 500); break;
        case 'longtext': v = String(v).slice(0, 5000); break;
        default: break;
      }
      out[f.id] = v;
    }
    return { data: out, flagged };
  }

  route('POST', '/api/forms/:id/submit', async (ctx) => {
    const t = db.prepare('SELECT * FROM form_templates WHERE id = ? AND active = 1').get(Number(ctx.params.id));
    if (!t) throw new HttpError(404, 'not_found');
    const fields = JSON.parse(t.fields_json);
    const { data, flagged } = validate(fields, ctx.body.data || {});
    const r = db.prepare(`INSERT INTO form_submissions (template_id, template_title, user_id, subject_user_id, data_json, fields_json, flagged, status)
      VALUES (?,?,?,?,?,?,?,?)`).run(t.id, t.title_no, ctx.user.id, t.kind === 'opplaering' ? ctx.user.id : null, JSON.stringify(data), t.fields_json,
      flagged ? 1 : 0, t.kind === 'avvik' ? 'apen' : null);
    const id = Number(r.lastInsertRowid);
    // Måletall fra sjekklister lagres også som prøveresultater.
    for (const f of fields) {
      if (f.type === 'number' && f.sample && data[f.id] != null) {
        const [type, ...rest] = f.sample.split(' ');
        db.prepare('INSERT INTO samples (date, type, values_json, user_id, source, note) VALUES (?,?,?,?,?,?)')
          .run(today(), `Hurtigmåling ${rest.join(' ') || t.title_no}`.trim(), JSON.stringify({ [type]: data[f.id] }), ctx.user.id, `skjema:${id}`, t.title_no);
      }
    }
    return { id, flagged };
  });

  const subOut = (s) => ({ ...s, data: JSON.parse(s.data_json), fields: JSON.parse(s.fields_json), data_json: undefined, fields_json: undefined });
  route('GET', '/api/submissions', async (ctx) => {
    const { template_id, kind, status, flagged, limit = '200' } = ctx.query;
    let sql = `SELECT s.*, u.name AS user_name, t.kind, h.name AS handled_by_name FROM form_submissions s
      JOIN users u ON u.id = s.user_id JOIN form_templates t ON t.id = s.template_id LEFT JOIN users h ON h.id = s.handled_by WHERE 1 = 1`;
    const params = [];
    if (!isManager(ctx.user)) { sql += ' AND s.user_id = ?'; params.push(ctx.user.id); }
    if (template_id) { sql += ' AND s.template_id = ?'; params.push(Number(template_id)); }
    if (kind) { sql += ' AND t.kind = ?'; params.push(kind); }
    if (status) { sql += ' AND s.status = ?'; params.push(status); }
    if (flagged === '1') sql += ' AND s.flagged = 1';
    sql += ` ORDER BY s.created_at DESC, s.id DESC LIMIT ${Math.min(1000, Math.max(1, Number(limit) || 200))}`;
    const rows = db.prepare(sql).all(...params).map(subOut);
    // Signaturer sendes bare i enkeltvisning.
    for (const r of rows) for (const f of r.fields) if (f.type === 'signature' && r.data[f.id]) r.data[f.id] = 'signert';
    return { submissions: rows };
  });
  route('GET', '/api/submissions/:id', async (ctx) => {
    const s = db.prepare(`SELECT s.*, u.name AS user_name, t.kind, h.name AS handled_by_name FROM form_submissions s
      JOIN users u ON u.id = s.user_id JOIN form_templates t ON t.id = s.template_id LEFT JOIN users h ON h.id = s.handled_by WHERE s.id = ?`).get(Number(ctx.params.id));
    if (!s) throw new HttpError(404, 'not_found');
    if (!isManager(ctx.user) && s.user_id !== ctx.user.id) throw new HttpError(403, 'forbidden');
    const out = subOut(s);
    // Navn på valgte brukere (f.eks. den som ga opplæring)
    out.user_names = {};
    for (const f of out.fields) if (f.type === 'user' && out.data[f.id]) {
      const u = db.prepare('SELECT name FROM users WHERE id = ?').get(out.data[f.id]);
      out.user_names[f.id] = u ? u.name : '';
    }
    return { submission: out };
  });
  route('PATCH', '/api/submissions/:id', async (ctx) => {
    const s = db.prepare('SELECT * FROM form_submissions WHERE id = ?').get(Number(ctx.params.id));
    if (!s) throw new HttpError(404, 'not_found');
    const b = ctx.body;
    if (b.status !== undefined && !['apen', 'under_arbeid', 'lukket', null].includes(b.status)) throw bad('invalid_status');
    db.prepare("UPDATE form_submissions SET status = ?, handled_note = ?, handled_by = ?, handled_at = datetime('now'), flagged = ? WHERE id = ?").run(
      b.status === undefined ? s.status : b.status, b.handled_note === undefined ? s.handled_note : str(b.handled_note, 2000), ctx.user.id,
      b.flagged === undefined ? s.flagged : (b.flagged ? 1 : 0), s.id);
    audit(ctx.user, 'submission', s.id, 'handle', { status: s.status }, { status: b.status, note: b.handled_note });
    return { ok: true };
  }, { manager: true });

  // Oversikt over opplæring per ansatt.
  route('GET', '/api/training', async (ctx) => {
    const tpls = db.prepare("SELECT id, title_no, title_en, valid_months FROM form_templates WHERE kind = 'opplaering' AND active = 1 ORDER BY sort, id").all();
    const users = db.prepare(`SELECT id, name FROM users WHERE active = 1 ${isManager(ctx.user) ? '' : 'AND id = ?'} ORDER BY name`).all(...(isManager(ctx.user) ? [] : [ctx.user.id]));
    const subs = db.prepare(`SELECT s.subject_user_id, s.template_id, s.created_at, s.data_json, s.fields_json FROM form_submissions s
      JOIN form_templates t ON t.id = s.template_id WHERE t.kind = 'opplaering' ORDER BY s.created_at`).all();
    const map = new Map();
    for (const s of subs) {
      const data = JSON.parse(s.data_json);
      const fields = JSON.parse(s.fields_json);
      const dateField = fields.find((f) => f.type === 'date');
      const choice = fields.find((f) => f.type === 'choice' && f.id === 'maskin');
      const date = (dateField && data[dateField.id]) || s.created_at.slice(0, 10);
      const key = `${s.subject_user_id}|${s.template_id}`;
      const list = map.get(key) || [];
      list.push({ date, what: choice && data.maskin != null ? choice.options_no[data.maskin] : null });
      map.set(key, list);
    }
    return {
      templates: tpls,
      rows: users.map((u) => ({
        user_id: u.id, name: u.name,
        cells: tpls.map((t) => {
          const list = map.get(`${u.id}|${t.id}`) || [];
          const last = list.length ? list[list.length - 1].date : null;
          let expires = null;
          if (last && t.valid_months) { const d = new Date(last); d.setMonth(d.getMonth() + t.valid_months); expires = d.toISOString().slice(0, 10); }
          return { template_id: t.id, count: list.length, last, expires, expired: !!(expires && expires < today()), items: [...new Set(list.map((x) => x.what).filter(Boolean))] };
        }),
      })),
    };
  });

  // Tall til admin-menyen.
  route('GET', '/api/admin/counts', async () => ({
    open_avvik: db.prepare("SELECT COUNT(*) n FROM form_submissions WHERE status IN ('apen','under_arbeid')").get().n,
    flagged: db.prepare("SELECT COUNT(*) n FROM form_submissions s JOIN form_templates t ON t.id = s.template_id WHERE s.flagged = 1 AND t.kind = 'sjekkliste' AND s.created_at >= datetime('now','-14 days')").get().n,
    pending_hours: db.prepare("SELECT COUNT(*) n FROM time_entries WHERE status = 'pending' AND end IS NOT NULL").get().n,
    pending_absence: db.prepare("SELECT COUNT(*) n FROM absences WHERE status = 'requested'").get().n,
    mottak_avvik: db.prepare("SELECT COUNT(*) n FROM deliveries WHERE status = 'avvik'").get().n,
    winter_suggestions: db.prepare("SELECT COUNT(*) n FROM winter_items WHERE status = 'forslag'").get().n,
  }), { manager: true });

  return { validate, str, numOrNull, fileExists, csv };
};
