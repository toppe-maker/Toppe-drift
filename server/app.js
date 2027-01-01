// HTTP-server og API for driftsappen. Ingen eksterne avhengigheter.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const auth = require('./auth');
const calc = require('./calc');
const { normPhone } = require('./db');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

class HttpError extends Error {
  constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}
const bad = (code, msg) => new HttpError(400, code, msg);

// ---------- Hjelpere ----------
function nowLocal() {
  // 'YYYY-MM-DDTHH:MM' i norsk tid
  const p = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date());
  return p.replace(' ', 'T');
}
const todayLocal = () => nowLocal().slice(0, 10);

const RE_DT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const RE_D = /^\d{4}-\d{2}-\d{2}$/;

function hoursBetween(a, b) {
  return (calc.parseLocal(b) - calc.parseLocal(a)) / 3600000;
}

function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role, lang: u.lang,
    active: !!u.active, companies: u.companies.split(',').filter(Boolean),
    agreement_type: u.agreement_type, avg_start: u.avg_start, avg_end: u.avg_end,
    plan_hours_week: u.plan_hours_week, employment_start: u.employment_start,
    employment_end: u.employment_end, must_change_password: !!u.must_change_password,
  };
}

const isManager = (u) => u && (u.role === 'admin' || u.role === 'leder');

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 1e6) throw bad('too_large');
    chunks.push(c);
  }
  if (!chunks.length) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw bad('invalid_json'); }
}

function send(res, status, body, headers = {}) {
  const isStr = typeof body === 'string';
  res.writeHead(status, {
    'Content-Type': isStr ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(isStr ? body : JSON.stringify(body));
}

function csvEscape(v) {
  const s = v == null ? '' : String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// ---------- App ----------
function createApp(db, opts = {}) {
  const secureCookies = !!opts.secureCookies;
  const today = opts.today || todayLocal;
  const now = opts.now || nowLocal;

  const audit = (user, entity, id, action, before, after) =>
    db.prepare('INSERT INTO audit_log (user_id, entity, entity_id, action, before_json, after_json) VALUES (?,?,?,?,?,?)')
      .run(user ? user.id : null, entity, id ?? null, action,
        before ? JSON.stringify(before) : null, after ? JSON.stringify(after) : null);

  const getJob = (id) => db.prepare('SELECT * FROM jobs WHERE id = ?').get(id);
  const getEntry = (id) => db.prepare('SELECT * FROM time_entries WHERE id = ?').get(id);

  function checkJobAllowed(user, job) {
    if (!job || !job.active) throw bad('invalid_job');
    if (!isManager(user) && !user.companies.split(',').includes(job.company)) throw bad('job_not_allowed');
  }

  function validateTimes(start, end) {
    if (!RE_DT.test(start || '')) throw bad('invalid_start');
    if (end != null) {
      if (!RE_DT.test(end)) throw bad('invalid_end');
      const h = hoursBetween(start, end);
      if (h <= 0) throw bad('end_before_start');
      if (h > 16) throw bad('too_long');
    }
  }

  function overlaps(userId, start, end, excludeId) {
    const e = end || '9999-12-31T23:59';
    return db.prepare(
      `SELECT id FROM time_entries WHERE user_id = ? AND id != ?
       AND start < ? AND COALESCE(end, '9999-12-31T23:59') > ? LIMIT 1`
    ).get(userId, excludeId || 0, e, start);
  }

  const routes = [];
  const route = (method, pattern, handler, { auth: needAuth = true, manager = false, admin = false, raw = 0 } = {}) => {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
    routes.push({ method, re, keys, handler, needAuth, manager, admin, raw });
  };

  // ----- Innlogging -----
  route('POST', '/api/login', async (ctx) => {
    const { email = '', password = '' } = ctx.body; // 'email' kan være e-post eller telefonnummer
    const ident = String(email).trim();
    const key = `${ident.toLowerCase()}|${ctx.ip}`;
    if (auth.tooManyAttempts(key)) throw new HttpError(429, 'too_many_attempts');
    const u = ident.includes('@')
      ? db.prepare('SELECT * FROM users WHERE email = ? AND active = 1').get(ident)
      : db.prepare('SELECT * FROM users WHERE phone_norm = ? AND active = 1').get(normPhone(ident) || '-');
    if (!u || !auth.verifyPassword(String(password), u.pass_hash)) {
      auth.recordFailure(key);
      throw new HttpError(401, 'wrong_login');
    }
    auth.clearFailures(key);
    const s = auth.createSession(db, u.id);
    ctx.setCookie(s.token, auth.SESSION_DAYS * 86400);
    return { user: publicUser(u) };
  }, { auth: false });

  route('POST', '/api/logout', async (ctx) => {
    auth.deleteSession(db, ctx.token);
    ctx.setCookie('', 0);
    return { ok: true };
  });

  route('GET', '/api/me', async (ctx) => ({ user: publicUser(ctx.user) }));

  route('PATCH', '/api/me', async (ctx) => {
    const { lang } = ctx.body;
    if (lang && !['no', 'en', 'uk'].includes(lang)) throw bad('invalid_lang');
    if (lang) db.prepare('UPDATE users SET lang = ? WHERE id = ?').run(lang, ctx.user.id);
    return { user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(ctx.user.id)) };
  });

  route('POST', '/api/me/password', async (ctx) => {
    const { current = '', next = '' } = ctx.body;
    if (!auth.verifyPassword(String(current), ctx.user.pass_hash)) throw bad('wrong_password');
    if (String(next).length < 8) throw bad('password_too_short');
    db.prepare('UPDATE users SET pass_hash = ?, must_change_password = 0 WHERE id = ?')
      .run(auth.hashPassword(String(next)), ctx.user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(ctx.user.id, ctx.token);
    return { ok: true };
  });

  // ----- Grunndata -----
  route('GET', '/api/meta', async () => ({
    companies: db.prepare('SELECT * FROM companies').all(),
    jobs: db.prepare('SELECT * FROM jobs ORDER BY sort, id').all(),
    sites: db.prepare('SELECT * FROM sites ORDER BY sort, id').all(),
    items: db.prepare('SELECT * FROM pick_items ORDER BY sort, id').all(),
    areas: db.prepare('SELECT * FROM areas ORDER BY sort, id').all(),
    people: db.prepare('SELECT id, name FROM users WHERE active = 1 ORDER BY name').all(),
    basket_grams: Number((db.prepare("SELECT value FROM settings WHERE key='basket_grams'").get() || {}).value || 400),
    mottak_template_id: Number((db.prepare("SELECT value FROM settings WHERE key='mottak_template_id'").get() || {}).value) || null,
    today: today(),
    now: now(),
  }));

  // ----- Timer -----
  route('GET', '/api/time/open', async (ctx) => ({
    entry: db.prepare('SELECT * FROM time_entries WHERE user_id = ? AND end IS NULL ORDER BY start DESC LIMIT 1').get(ctx.user.id) || null,
  }));

  route('POST', '/api/time/clock-in', async (ctx) => {
    const job = getJob(Number(ctx.body.job_id));
    checkJobAllowed(ctx.user, job);
    const open = db.prepare('SELECT id FROM time_entries WHERE user_id = ? AND end IS NULL').get(ctx.user.id);
    if (open) throw bad('already_clocked_in');
    const start = now();
    if (overlaps(ctx.user.id, start, null)) throw bad('overlap');
    const r = db.prepare('INSERT INTO time_entries (user_id, job_id, start, created_by) VALUES (?,?,?,?)')
      .run(ctx.user.id, job.id, start, ctx.user.id);
    return { entry: getEntry(r.lastInsertRowid) };
  });

  route('POST', '/api/time/clock-out', async (ctx) => {
    const open = db.prepare('SELECT * FROM time_entries WHERE user_id = ? AND end IS NULL').get(ctx.user.id);
    if (!open) throw bad('not_clocked_in');
    let end = now();
    if (end <= open.start) {
      // Stemplet ut samme minutt: registreringen forkastes.
      db.prepare('DELETE FROM time_entries WHERE id = ?').run(open.id);
      return { entry: null, discarded: true };
    }
    const h = hoursBetween(open.start, end);
    if (h > 16) {
      // Glemt å stemple ut: avslutt etter 16 timer og merk for kontroll.
      const d = calc.parseLocal(open.start); d.setUTCHours(d.getUTCHours() + 16);
      end = d.toISOString().slice(0, 16);
    }
    const note = ctx.body.note ? String(ctx.body.note).slice(0, 500) : open.note;
    db.prepare("UPDATE time_entries SET end = ?, note = ?, manual = CASE WHEN ? THEN 1 ELSE manual END, updated_at = datetime('now') WHERE id = ?")
      .run(end, note, h > 16 ? 1 : 0, open.id);
    return { entry: getEntry(open.id), capped: h > 16 };
  });

  route('GET', '/api/time', async (ctx) => {
    const { from = '0000-01-01', to = '9999-12-31', user_id, status } = ctx.query;
    const params = [from, `${to}T23:59`];
    let where = 'te.start >= ? AND te.start <= ?';
    if (!isManager(ctx.user)) { where += ' AND te.user_id = ?'; params.push(ctx.user.id); }
    else if (user_id) { where += ' AND te.user_id = ?'; params.push(Number(user_id)); }
    if (status) { where += ' AND te.status = ?'; params.push(status); }
    const rows = db.prepare(
      `SELECT te.*, u.name AS user_name, j.name_no AS job_no, j.name_en AS job_en, j.company, j.color
       FROM time_entries te JOIN users u ON u.id = te.user_id JOIN jobs j ON j.id = te.job_id
       WHERE ${where} ORDER BY te.start DESC LIMIT 2000`
    ).all(...params);
    return { entries: rows.map((r) => ({ ...r, hours: r.end ? calc.round2(hoursBetween(r.start, r.end)) : null })) };
  });

  route('POST', '/api/time', async (ctx) => {
    const b = ctx.body;
    const userId = isManager(ctx.user) && b.user_id ? Number(b.user_id) : ctx.user.id;
    const target = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!target) throw bad('invalid_user');
    const job = getJob(Number(b.job_id));
    checkJobAllowed(isManager(ctx.user) ? ctx.user : target, job);
    validateTimes(b.start, b.end);
    if (!b.end) throw bad('invalid_end');
    if (b.start.slice(0, 10) > today()) throw bad('future_date');
    if (overlaps(userId, b.start, b.end)) throw bad('overlap');
    const r = db.prepare(
      'INSERT INTO time_entries (user_id, job_id, start, end, manual, note, created_by) VALUES (?,?,?,?,1,?,?)'
    ).run(userId, job.id, b.start, b.end, b.note ? String(b.note).slice(0, 500) : null, ctx.user.id);
    const e = getEntry(r.lastInsertRowid);
    audit(ctx.user, 'time_entry', e.id, 'create_manual', null, e);
    return { entry: e };
  });

  route('PATCH', '/api/time/:id', async (ctx) => {
    const e = getEntry(Number(ctx.params.id));
    if (!e) throw new HttpError(404, 'not_found');
    const mgr = isManager(ctx.user);
    if (!mgr && e.user_id !== ctx.user.id) throw new HttpError(403, 'forbidden');
    if (!mgr && e.status === 'approved') throw bad('locked');
    const b = ctx.body;
    const start = b.start ?? e.start;
    const end = b.end === undefined ? e.end : b.end;
    validateTimes(start, end);
    let jobId = e.job_id;
    if (b.job_id) {
      const job = getJob(Number(b.job_id));
      checkJobAllowed(mgr ? ctx.user : ctx.user, job);
      jobId = job.id;
    }
    if (overlaps(e.user_id, start, end, e.id)) throw bad('overlap');
    const note = b.note === undefined ? e.note : (b.note ? String(b.note).slice(0, 500) : null);
    const timesChanged = start !== e.start || end !== e.end;
    db.prepare(
      `UPDATE time_entries SET start = ?, end = ?, job_id = ?, note = ?,
       manual = CASE WHEN ? THEN 1 ELSE manual END,
       status = CASE WHEN ? THEN 'pending' ELSE status END,
       updated_at = datetime('now') WHERE id = ?`
    ).run(start, end, jobId, note, timesChanged ? 1 : 0, (!mgr && timesChanged) ? 1 : 0, e.id);
    const after = getEntry(e.id);
    audit(ctx.user, 'time_entry', e.id, 'update', e, after);
    return { entry: after };
  });

  route('DELETE', '/api/time/:id', async (ctx) => {
    const e = getEntry(Number(ctx.params.id));
    if (!e) throw new HttpError(404, 'not_found');
    const mgr = isManager(ctx.user);
    if (!mgr && e.user_id !== ctx.user.id) throw new HttpError(403, 'forbidden');
    if (!mgr && e.status === 'approved') throw bad('locked');
    db.prepare('DELETE FROM time_entries WHERE id = ?').run(e.id);
    audit(ctx.user, 'time_entry', e.id, 'delete', e, null);
    return { ok: true };
  });

  route('POST', '/api/time/approve', async (ctx) => {
    const ids = Array.isArray(ctx.body.ids) ? ctx.body.ids.map(Number) : [];
    const unapprove = !!ctx.body.unapprove;
    let n = 0;
    for (const id of ids) {
      const e = getEntry(id);
      if (!e || !e.end) continue;
      if (unapprove) {
        db.prepare("UPDATE time_entries SET status='pending', approved_by=NULL, approved_at=NULL WHERE id = ?").run(id);
      } else {
        db.prepare("UPDATE time_entries SET status='approved', approved_by=?, approved_at=datetime('now') WHERE id = ?").run(ctx.user.id, id);
      }
      audit(ctx.user, 'time_entry', id, unapprove ? 'unapprove' : 'approve', null, null);
      n++;
    }
    return { count: n };
  }, { manager: true });

  // ----- Fravær -----
  route('GET', '/api/absences', async (ctx) => {
    const mgr = isManager(ctx.user);
    const rows = db.prepare(
      `SELECT a.*, u.name AS user_name FROM absences a JOIN users u ON u.id = a.user_id
       ${mgr ? '' : 'WHERE a.user_id = ?'} ORDER BY a.date_from DESC LIMIT 500`
    ).all(...(mgr ? [] : [ctx.user.id]));
    return { absences: rows };
  });

  route('POST', '/api/absences', async (ctx) => {
    const { type, date_from, date_to, note } = ctx.body;
    if (!['ferie', 'permisjon', 'avspasering'].includes(type)) throw bad('invalid_type');
    if (!RE_D.test(date_from || '') || !RE_D.test(date_to || '') || date_to < date_from) throw bad('invalid_dates');
    const userId = isManager(ctx.user) && ctx.body.user_id ? Number(ctx.body.user_id) : ctx.user.id;
    const r = db.prepare('INSERT INTO absences (user_id, type, date_from, date_to, note) VALUES (?,?,?,?,?)')
      .run(userId, type, date_from, date_to, note ? String(note).slice(0, 500) : null);
    return { absence: db.prepare('SELECT * FROM absences WHERE id = ?').get(r.lastInsertRowid) };
  });

  route('PATCH', '/api/absences/:id', async (ctx) => {
    const a = db.prepare('SELECT * FROM absences WHERE id = ?').get(Number(ctx.params.id));
    if (!a) throw new HttpError(404, 'not_found');
    if (isManager(ctx.user) && ctx.body.status) {
      if (!['requested', 'approved', 'rejected'].includes(ctx.body.status)) throw bad('invalid_status');
      db.prepare("UPDATE absences SET status = ?, decided_by = ?, decided_at = datetime('now') WHERE id = ?")
        .run(ctx.body.status, ctx.user.id, a.id);
      audit(ctx.user, 'absence', a.id, 'decide', a, { status: ctx.body.status });
    } else {
      throw new HttpError(403, 'forbidden');
    }
    return { absence: db.prepare('SELECT * FROM absences WHERE id = ?').get(a.id) };
  });

  route('DELETE', '/api/absences/:id', async (ctx) => {
    const a = db.prepare('SELECT * FROM absences WHERE id = ?').get(Number(ctx.params.id));
    if (!a) throw new HttpError(404, 'not_found');
    if (!isManager(ctx.user) && (a.user_id !== ctx.user.id || a.status !== 'requested')) throw new HttpError(403, 'forbidden');
    db.prepare('DELETE FROM absences WHERE id = ?').run(a.id);
    audit(ctx.user, 'absence', a.id, 'delete', a, null);
    return { ok: true };
  });

  // ----- Plukk -----
  route('GET', '/api/picks', async (ctx) => {
    const { from = '0000-01-01', to = '9999-12-31' } = ctx.query;
    const mgr = isManager(ctx.user);
    const rows = db.prepare(
      `SELECT p.*, COALESCE(u.name, p.picker_name) AS picker, s.name_no AS site_no, s.name_en AS site_en,
              i.name_no AS item_no, i.name_en AS item_en, i.unit
       FROM picks p LEFT JOIN users u ON u.id = p.user_id JOIN sites s ON s.id = p.site_id LEFT JOIN pick_items i ON i.id = p.item_id
       WHERE p.date >= ? AND p.date <= ? ${mgr ? '' : 'AND p.user_id = ?'}
       ORDER BY p.date DESC, p.id DESC LIMIT 3000`
    ).all(from, to, ...(mgr ? [] : [ctx.user.id]));
    return { picks: rows.map((r) => ({ ...r, kg: calc.round2(r.kg) })) };
  });

  route('POST', '/api/picks', async (ctx) => {
    const b = ctx.body;
    const date = b.date || today();
    if (!RE_D.test(date) || date > today()) throw bad('invalid_date');
    const site = db.prepare('SELECT * FROM sites WHERE id = ? AND active = 1').get(Number(b.site_id));
    if (!site) throw bad('invalid_site');
    const item = b.item_id
      ? db.prepare('SELECT * FROM pick_items WHERE id = ? AND active = 1').get(Number(b.item_id))
      : db.prepare('SELECT * FROM pick_items WHERE active = 1 ORDER BY sort, id LIMIT 1').get();
    if (!item) throw bad('invalid_item');
    const q = pickQuantity(item, b.quantity ?? b.baskets, true);
    const userId = isManager(ctx.user) && b.user_id ? Number(b.user_id) : ctx.user.id;
    const r = db.prepare('INSERT INTO picks (user_id, date, site_id, item_id, baskets, basket_grams, kg, note, created_by) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(userId, date, site.id, item.id, q.baskets, q.grams, q.kg, b.note ? String(b.note).slice(0, 300) : null, ctx.user.id);
    return { pick: db.prepare('SELECT * FROM picks WHERE id = ?').get(r.lastInsertRowid) };
  });

  // Mengde: hele kurver for kurv-produkter, kg med desimaler for kg-produkter.
  function pickQuantity(item, raw, mustBePositive) {
    const v = Number(String(raw ?? '').replace(',', '.'));
    if (item.unit === 'kg') {
      if (!(v >= 0) || v > 5000 || (mustBePositive && v <= 0)) throw bad('invalid_quantity');
      return { baskets: 0, grams: 0, kg: Math.round(v * 100) / 100 };
    }
    if (!Number.isInteger(v) || v < 0 || v > 2000 || (mustBePositive && v <= 0)) throw bad('invalid_baskets');
    return { baskets: v, grams: item.grams || 400, kg: v * (item.grams || 400) / 1000 };
  }

  function checkPickEdit(ctx, p) {
    if (!p) throw new HttpError(404, 'not_found');
    if (isManager(ctx.user)) return;
    if (p.user_id !== ctx.user.id) throw new HttpError(403, 'forbidden');
    if (calc.addDays(p.date, 7) < today()) throw bad('locked');
  }

  route('PATCH', '/api/picks/:id', async (ctx) => {
    const p = db.prepare('SELECT * FROM picks WHERE id = ?').get(Number(ctx.params.id));
    checkPickEdit(ctx, p);
    const item = db.prepare('SELECT * FROM pick_items WHERE id = ?').get(Number(ctx.body.item_id || p.item_id));
    if (!item) throw bad('invalid_item');
    const raw = ctx.body.quantity ?? ctx.body.baskets ?? (item.unit === 'kg' ? p.kg : p.baskets);
    const q = pickQuantity(item, raw, false);
    const siteId = ctx.body.site_id ? Number(ctx.body.site_id) : p.site_id;
    if (!db.prepare('SELECT id FROM sites WHERE id = ?').get(siteId)) throw bad('invalid_site');
    db.prepare('UPDATE picks SET item_id = ?, baskets = ?, basket_grams = ?, kg = ?, site_id = ? WHERE id = ?').run(item.id, q.baskets, q.grams, q.kg, siteId, p.id);
    const after = db.prepare('SELECT * FROM picks WHERE id = ?').get(p.id);
    audit(ctx.user, 'pick', p.id, 'update', p, after);
    return { pick: after };
  });

  route('DELETE', '/api/picks/:id', async (ctx) => {
    const p = db.prepare('SELECT * FROM picks WHERE id = ?').get(Number(ctx.params.id));
    checkPickEdit(ctx, p);
    db.prepare('DELETE FROM picks WHERE id = ?').run(p.id);
    audit(ctx.user, 'pick', p.id, 'delete', p, null);
    return { ok: true };
  });

  // ----- Brukere (admin) -----
  route('GET', '/api/users', async () => ({
    users: db.prepare('SELECT * FROM users ORDER BY active DESC, name').all().map(publicUser),
  }), { manager: true });

  function userFields(b, existing) {
    const f = {};
    if (b.name !== undefined) { if (!String(b.name).trim()) throw bad('invalid_name'); f.name = String(b.name).trim(); }
    if (b.email !== undefined) {
      const e = b.email ? String(b.email).trim() : '';
      if (e && !/^\S+@\S+\.\S+$/.test(e)) throw bad('invalid_email');
      f.email = e || null;
    }
    if (b.phone !== undefined) {
      f.phone = b.phone ? String(b.phone).trim() : null;
      f.phone_norm = normPhone(f.phone);
      if (f.phone && !f.phone_norm) throw bad('invalid_phone');
    }
    if (b.role !== undefined) { if (!['admin', 'leder', 'ansatt', 'plukker'].includes(b.role)) throw bad('invalid_role'); f.role = b.role; }
    if (b.lang !== undefined) { if (!['no', 'en', 'uk'].includes(b.lang)) throw bad('invalid_lang'); f.lang = b.lang; }
    if (b.active !== undefined) f.active = b.active ? 1 : 0;
    if (b.companies !== undefined) {
      const list = (Array.isArray(b.companies) ? b.companies : String(b.companies).split(',')).filter((c) => ['toppe', 'baergen'].includes(c));
      if (!list.length) throw bad('invalid_companies');
      f.companies = list.join(',');
    }
    if (b.agreement_type !== undefined) { if (!['standard', 'gjennomsnitt'].includes(b.agreement_type)) throw bad('invalid_agreement'); f.agreement_type = b.agreement_type; }
    for (const k of ['avg_start', 'avg_end']) if (b[k] !== undefined) { if (!/^\d{2}-\d{2}$/.test(b[k])) throw bad('invalid_' + k); f[k] = b[k]; }
    if (b.plan_hours_week !== undefined) { const v = Number(b.plan_hours_week); if (!(v > 0 && v <= 60)) throw bad('invalid_plan'); f.plan_hours_week = v; }
    for (const k of ['employment_start', 'employment_end']) if (b[k] !== undefined) { if (b[k] && !RE_D.test(b[k])) throw bad('invalid_' + k); f[k] = b[k] || null; }
    return f;
  }

  route('POST', '/api/users', async (ctx) => {
    const f = userFields(ctx.body);
    if (!f.name || (!f.email && !f.phone_norm)) throw bad('missing_fields');
    if (f.email && db.prepare('SELECT id FROM users WHERE email = ?').get(f.email)) throw bad('email_taken');
    if (f.phone_norm && db.prepare('SELECT id FROM users WHERE phone_norm = ?').get(f.phone_norm)) throw bad('phone_taken');
    if (f.role === 'admin' && ctx.user.role !== 'admin') throw new HttpError(403, 'forbidden');
    const tempPassword = auth.randomPassword();
    const cols = { companies: 'toppe', ...f, pass_hash: auth.hashPassword(tempPassword), must_change_password: 1 };
    const keys = Object.keys(cols);
    const r = db.prepare(`INSERT INTO users (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`).run(...keys.map((k) => cols[k]));
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid);
    audit(ctx.user, 'user', u.id, 'create', null, publicUser(u));
    return { user: publicUser(u), temp_password: tempPassword };
  }, { admin: true });

  route('PATCH', '/api/users/:id', async (ctx) => {
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(ctx.params.id));
    if (!u) throw new HttpError(404, 'not_found');
    const f = userFields(ctx.body, u);
    if (f.email && db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(f.email, u.id)) throw bad('email_taken');
    if (f.phone_norm && db.prepare('SELECT id FROM users WHERE phone_norm = ? AND id != ?').get(f.phone_norm, u.id)) throw bad('phone_taken');
    if ((f.email === null || (f.email === undefined && !u.email)) && (f.phone_norm === null || (f.phone_norm === undefined && !u.phone_norm))) throw bad('missing_fields');
    if (u.id === ctx.user.id && (f.active === 0 || (f.role && f.role !== 'admin'))) throw bad('cannot_demote_self');
    const keys = Object.keys(f);
    if (keys.length) db.prepare(`UPDATE users SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => f[k]), u.id);
    if (f.active === 0) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
    const after = db.prepare('SELECT * FROM users WHERE id = ?').get(u.id);
    audit(ctx.user, 'user', u.id, 'update', publicUser(u), publicUser(after));
    return { user: publicUser(after) };
  }, { admin: true });

  route('POST', '/api/users/:id/reset-password', async (ctx) => {
    const u = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(ctx.params.id));
    if (!u) throw new HttpError(404, 'not_found');
    // Admin kan velge et bestemt startpassord (minst 8 tegn); ellers lages et tilfeldig.
    const chosen = ctx.body && ctx.body.password ? String(ctx.body.password) : null;
    if (chosen && chosen.length < 8) throw bad('password_too_short');
    const tempPassword = chosen || auth.randomPassword();
    db.prepare('UPDATE users SET pass_hash = ?, must_change_password = 1 WHERE id = ?').run(auth.hashPassword(tempPassword), u.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
    audit(ctx.user, 'user', u.id, 'reset_password', null, null);
    return { temp_password: tempPassword };
  }, { admin: true });

  // ----- Jobber og anlegg (admin) -----
  route('POST', '/api/jobs', async (ctx) => {
    const b = ctx.body;
    if (!b.name_no || !['toppe', 'baergen'].includes(b.company)) throw bad('invalid_job');
    const r = db.prepare('INSERT INTO jobs (name_no, name_en, company, is_picking, color, sort) VALUES (?,?,?,?,?,?)')
      .run(String(b.name_no), String(b.name_en || b.name_no), b.company, b.is_picking ? 1 : 0, b.color || '#4f7a3a', Number(b.sort) || 99);
    return { job: getJob(r.lastInsertRowid) };
  }, { admin: true });

  route('PATCH', '/api/jobs/:id', async (ctx) => {
    const j = getJob(Number(ctx.params.id));
    if (!j) throw new HttpError(404, 'not_found');
    const b = ctx.body;
    db.prepare('UPDATE jobs SET name_no = ?, name_en = ?, company = ?, is_picking = ?, active = ?, color = ?, sort = ? WHERE id = ?').run(
      b.name_no ?? j.name_no, b.name_en ?? j.name_en,
      ['toppe', 'baergen'].includes(b.company) ? b.company : j.company,
      b.is_picking === undefined ? j.is_picking : (b.is_picking ? 1 : 0),
      b.active === undefined ? j.active : (b.active ? 1 : 0), b.color ?? j.color,
      b.sort === undefined ? j.sort : (Number(b.sort) || 0), j.id);
    return { job: getJob(j.id) };
  }, { admin: true });

  route('POST', '/api/sites', async (ctx) => {
    const b = ctx.body;
    if (!b.name_no) throw bad('invalid_site');
    const r = db.prepare('INSERT INTO sites (name_no, name_en, plants, sort) VALUES (?,?,?,?)')
      .run(String(b.name_no), String(b.name_en || b.name_no), b.plants ? Number(b.plants) : null, Number(b.sort) || 99);
    return { site: db.prepare('SELECT * FROM sites WHERE id = ?').get(r.lastInsertRowid) };
  }, { admin: true });

  route('PATCH', '/api/sites/:id', async (ctx) => {
    const s = db.prepare('SELECT * FROM sites WHERE id = ?').get(Number(ctx.params.id));
    if (!s) throw new HttpError(404, 'not_found');
    const b = ctx.body;
    db.prepare('UPDATE sites SET name_no = ?, name_en = ?, plants = ?, active = ? WHERE id = ?').run(
      b.name_no ?? s.name_no, b.name_en ?? s.name_en,
      b.plants === undefined ? s.plants : (b.plants === '' || b.plants === null ? null : Number(b.plants)),
      b.active === undefined ? s.active : (b.active ? 1 : 0), s.id);
    return { site: db.prepare('SELECT * FROM sites WHERE id = ?').get(s.id) };
  }, { admin: true });

  // ----- Plukkeprodukter (admin) -----
  function itemFields(b, it = {}) {
    const unit = b.unit ?? it.unit ?? 'kurv';
    if (!['kurv', 'kg'].includes(unit)) throw bad('invalid_unit');
    const grams = unit === 'kurv' ? Number(b.grams ?? it.grams ?? 400) : null;
    if (unit === 'kurv' && !(Number.isInteger(grams) && grams > 0 && grams <= 20000)) throw bad('invalid_grams');
    const name_no = String(b.name_no ?? it.name_no ?? '').trim();
    if (!name_no) throw bad('invalid_name');
    return { name_no, name_en: String(b.name_en ?? it.name_en ?? name_no).trim() || name_no, unit, grams,
      active: b.active === undefined ? (it.active ?? 1) : (b.active ? 1 : 0) };
  }
  route('POST', '/api/pick-items', async (ctx) => {
    const f = itemFields(ctx.body);
    const r = db.prepare('INSERT INTO pick_items (name_no, name_en, unit, grams, active, sort) VALUES (?,?,?,?,?,?)')
      .run(f.name_no, f.name_en, f.unit, f.grams, f.active, Number(ctx.body.sort) || 99);
    return { item: db.prepare('SELECT * FROM pick_items WHERE id = ?').get(r.lastInsertRowid) };
  }, { admin: true });
  route('PATCH', '/api/pick-items/:id', async (ctx) => {
    const it = db.prepare('SELECT * FROM pick_items WHERE id = ?').get(Number(ctx.params.id));
    if (!it) throw new HttpError(404, 'not_found');
    const f = itemFields(ctx.body, it);
    // Gram per kurv endres bare for nye registreringer; gamle beholder sin vekt.
    db.prepare('UPDATE pick_items SET name_no = ?, name_en = ?, unit = ?, grams = ?, active = ? WHERE id = ?').run(f.name_no, f.name_en, f.unit, f.grams, f.active, it.id);
    return { item: db.prepare('SELECT * FROM pick_items WHERE id = ?').get(it.id) };
  }, { admin: true });

  // ----- Rapporter -----
  function buildMonthReport(year, month, onlyApproved) {
    const users = db.prepare('SELECT * FROM users ORDER BY name').all();
    const jobs = new Map(db.prepare('SELECT * FROM jobs').all().map((j) => [j.id, j]));
    const companies = db.prepare('SELECT * FROM companies').all();
    // Hele året (og desember før) trengs for ukegrenser og gjennomsnitt.
    const rows = db.prepare(
      `SELECT * FROM time_entries WHERE start >= ? AND start <= ? AND end IS NOT NULL ${onlyApproved ? "AND status = 'approved'" : ''}`
    ).all(`${year - 1}-12-20`, `${year}-12-31T23:59`);
    const pending = db.prepare(
      "SELECT user_id, COUNT(*) n FROM time_entries WHERE status = 'pending' AND start >= ? AND start <= ? GROUP BY user_id"
    ).all(...Object.values(calc.monthBounds(year, month)).map((d, i) => (i ? `${d}T23:59` : d)));
    const pendingMap = new Map(pending.map((p) => [p.user_id, p.n]));
    const out = [];
    for (const c of companies) {
      for (const u of users) {
        const entries = rows.filter((r) => r.user_id === u.id && jobs.get(r.job_id)?.company === c.id);
        if (!entries.length) continue;
        const agreement = c.id === 'baergen' && u.agreement_type === 'gjennomsnitt'
          ? { type: 'gjennomsnitt', avg_start: u.avg_start, avg_end: u.avg_end, plan_hours_week: u.plan_hours_week, employment_start: u.employment_start, employment_end: u.employment_end }
          : { type: 'standard' };
        const rep = calc.monthReport({ entries, agreement, year, month, asOf: today() });
        if (rep.days === 0 && !(rep.averaging && rep.averaging.ended && rep.averaging.periodEnd >= rep.from && rep.averaging.periodEnd <= rep.to)) continue;
        out.push({ company: c.id, company_name: c.name, user_id: u.id, user_name: u.name, agreement: agreement.type, pending: pendingMap.get(u.id) || 0, ...rep });
      }
    }
    return out;
  }

  route('GET', '/api/reports/month', async (ctx) => {
    const year = Number(ctx.query.year), month = Number(ctx.query.month);
    if (!(year > 2000 && month >= 1 && month <= 12)) throw bad('invalid_period');
    const onlyApproved = ctx.query.approved === '1';
    const rows = buildMonthReport(year, month, onlyApproved);
    if (ctx.query.format === 'csv') {
      const head = ['Selskap', 'Ansatt', 'Avtale', 'Dager', 'Timer totalt', 'Ordinære timer', 'Overtid', 'Søndag/helligdag',
        'Saldo gjennomsnitt hittil', 'Overtid ved periodeslutt', 'Advarsler', 'Ikke godkjent'];
      const lines = [head.join(';')];
      const n = (x) => (x == null ? '' : String(x).replace('.', ','));
      for (const r of rows) {
        lines.push([r.company_name, r.user_name, r.agreement, r.days, n(r.hours), n(r.ordinary), n(r.overtime), n(r.sundayHoliday),
          n(r.averaging?.saldo), n(r.averaging?.finalOvertime), r.warnings.length, r.pending].map(csvEscape).join(';'));
      }
      return { __raw: '﻿' + lines.join('\r\n'), __type: 'text/csv; charset=utf-8', __file: `timer-${year}-${String(month).padStart(2, '0')}.csv` };
    }
    return { year, month, rows };
  }, { manager: true });

  route('GET', '/api/reports/picking', async (ctx) => {
    const { from = `${today().slice(0, 4)}-01-01`, to = today(), item_id } = ctx.query;
    const sites = db.prepare('SELECT * FROM sites').all();
    const items = db.prepare('SELECT * FROM pick_items ORDER BY sort, id').all();
    const allPicks = db.prepare(
      `SELECT p.*, COALESCE(u.name, p.picker_name) AS picker FROM picks p LEFT JOIN users u ON u.id = p.user_id
       WHERE p.date >= ? AND p.date <= ?`
    ).all(from, to);
    const byItem = items.map((it) => {
      const list = allPicks.filter((p) => p.item_id === it.id);
      return { item_id: it.id, name_no: it.name_no, name_en: it.name_en, unit: it.unit,
        kg: calc.round2(list.reduce((a, p) => a + p.kg, 0)), baskets: list.reduce((a, p) => a + p.baskets, 0) };
    }).filter((x) => x.kg > 0 || items.find((i) => i.id === x.item_id).active);
    const picks = item_id ? allPicks.filter((p) => p.item_id === Number(item_id)) : allPicks;
    // Plukketimer fra timeføring på plukkejobber.
    const timeRows = db.prepare(
      `SELECT te.user_id, te.start, te.end FROM time_entries te JOIN jobs j ON j.id = te.job_id
       WHERE j.is_picking = 1 AND te.end IS NOT NULL AND te.start >= ? AND te.start <= ?`
    ).all(from, `${to}T23:59`);
    const hoursByUser = new Map();
    for (const t of timeRows) hoursByUser.set(t.user_id, (hoursByUser.get(t.user_id) || 0) + hoursBetween(t.start, t.end));

    const byDay = new Map();
    const bySite = new Map();
    const byPicker = new Map();
    let totalKg = 0, totalBaskets = 0;
    for (const p of picks) {
      const kg = p.kg;
      totalKg += kg; totalBaskets += p.baskets;
      const d = byDay.get(p.date) || { date: p.date, kg: 0, baskets: 0, sites: {} };
      d.kg += kg; d.baskets += p.baskets; d.sites[p.site_id] = (d.sites[p.site_id] || 0) + kg;
      byDay.set(p.date, d);
      const s = bySite.get(p.site_id) || { site_id: p.site_id, kg: 0, baskets: 0 };
      s.kg += kg; s.baskets += p.baskets; bySite.set(p.site_id, s);
      const key = p.user_id ? `u${p.user_id}` : `n${p.picker}`;
      const k = byPicker.get(key) || { picker: p.picker, user_id: p.user_id, kg: 0, baskets: 0, imported_hours: 0 };
      k.kg += kg; k.baskets += p.baskets; k.imported_hours += p.picking_hours || 0;
      byPicker.set(key, k);
    }
    const pickers = [...byPicker.values()].map((k) => {
      const hours = k.user_id ? (hoursByUser.get(k.user_id) || 0) : k.imported_hours;
      return { ...k, kg: calc.round2(k.kg), hours: calc.round2(hours), baskets_per_hour: hours ? calc.round2(k.baskets / hours) : null };
    }).sort((a, b) => b.kg - a.kg);
    return {
      from, to, item_id: item_id ? Number(item_id) : null, items: byItem,
      total_kg: calc.round2(totalKg), total_baskets: totalBaskets,
      days: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)).map((d) => ({ ...d, kg: calc.round2(d.kg) })),
      sites: sites.map((s) => {
        const v = bySite.get(s.id) || { kg: 0, baskets: 0 };
        return { site_id: s.id, name_no: s.name_no, name_en: s.name_en, plants: s.plants, kg: calc.round2(v.kg), baskets: v.baskets,
          grams_per_plant: s.plants ? calc.round2(v.kg * 1000 / s.plants) : null };
      }),
      pickers,
    };
  }, { manager: true });

  // ----- Fase 2 -----
  const f2 = require('./fase2')({ route, db, bad, HttpError, isManager, audit, today, csvEscape, calc,
    filesDir: opts.filesDir || path.join(__dirname, '..', 'data', 'files') });
  const { keyFromHeaderScope, deliveryOut } = require('./mottak').register({ route, db, bad, HttpError, isManager, audit, today, f2,
    filesDir: opts.filesDir || path.join(__dirname, '..', 'data', 'files') });
  require('./ordre').register({ route, db, bad, HttpError, isManager, audit, today, f2, keyFromHeaderScope });
  require('./oversett').register({ route, db, bad, HttpError, keyFromHeaderScope });
  require('./handbok').register({ route, db, bad, HttpError, audit, f2 });
  const { isoWeek, weekMonday } = require('./mottak');
  require('./kalender').register({ route, db, bad, HttpError, isoWeek, keyFromHeaderScope, audit });
  const climate = require('./klima').register({ route, db, bad, keyFromHeaderScope });
  require('./beskjed').register({ route, db, bad, HttpError, today, keyFromHeaderScope, audit });
  const maintHooks = {};
  const planApi = require('./plan').register({ route, db, bad, HttpError, isManager, audit, today, calc, f2, isoWeek, weekMonday, hooks: maintHooks });
  require('./vedlikehold').register({ route, db, bad, HttpError, isManager, audit, today, f2, hooks: maintHooks });
  require('./sja').register({ route, db, bad, HttpError, audit, today, f2 });
  require('./saing').register({ route, db, bad, today, calc, isoWeek, weekMonday, audit, isManager });
  const hoursCheck = require('./timesjekk').register({ route, db, today, calc, plan: planApi });
  require('./dashboard').register({ route, db, bad, today, calc, isoWeek, weekMonday, plan: planApi, deliveryOut, climate, hoursCheck });

  // Ansatte med sluttdato som er passert deaktiveres automatisk (timer og historikk beholdes).
  let lastExpire = '';
  const expireUsers = () => {
    const d = today();
    if (d === lastExpire) return;
    lastExpire = d;
    const gone = db.prepare("SELECT * FROM users WHERE active = 1 AND role != 'admin' AND employment_end IS NOT NULL AND employment_end < ?").all(d);
    for (const u of gone) {
      db.prepare('UPDATE users SET active = 0 WHERE id = ?').run(u.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
      audit(null, 'user', u.id, 'expire', publicUser(u), { ...publicUser(u), active: false });
    }
  };

  // ----- Ruting -----
  async function handleApi(req, res, url) {
    expireUsers();
    const r = routes.find((x) => x.method === req.method && x.re.test(url.pathname));
    if (!r) return send(res, 404, { error: 'not_found' });
    const m = url.pathname.match(r.re);
    const params = {};
    r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    const cookies = parseCookies(req);
    const token = cookies.drift_session;
    const user = auth.userFromToken(db, token);
    if (r.needAuth && !user) throw new HttpError(401, 'not_logged_in');
    let raw = null;
    if (r.raw) {
      const chunks = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > r.raw) throw new HttpError(413, 'too_large'); chunks.push(c); }
      raw = Buffer.concat(chunks);
    }
    const ctx = {
      params, query: Object.fromEntries(url.searchParams), token, user, raw, headers: req.headers,
      ip: req.socket.remoteAddress || '',
      body: !r.raw && ['POST', 'PATCH', 'PUT'].includes(req.method) ? await readJson(req) : {},
      cookies: [],
      setCookie(value, maxAge) {
        this.cookies.push(`drift_session=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureCookies ? '; Secure' : ''}`);
      },
    };
    if (r.needAuth && !user) throw new HttpError(401, 'not_logged_in');
    if (r.manager && !isManager(user)) throw new HttpError(403, 'forbidden');
    if (r.admin && user.role !== 'admin') throw new HttpError(403, 'forbidden');
    // Ikke-GET krever samme opphav (vern mot CSRF i tillegg til SameSite-cookie).
    if (req.method !== 'GET' && req.headers.origin && opts.allowedOrigin !== '*') {
      const host = req.headers.host;
      if (!req.headers.origin.endsWith('//' + host)) throw new HttpError(403, 'bad_origin');
    }
    const result = await r.handler(ctx);
    const headers = ctx.cookies.length ? { 'Set-Cookie': ctx.cookies } : {};
    if (result && result.__stream) {
      if (!fs.existsSync(result.__stream)) return send(res, 404, { error: 'not_found' });
      res.writeHead(200, {
        'Content-Type': result.__type, 'Cache-Control': 'private, max-age=86400',
        'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(result.__name)}`,
      });
      return fs.createReadStream(result.__stream).pipe(res);
    }
    if (result && result.__raw !== undefined) {
      res.writeHead(200, { 'Content-Type': result.__type, ...(result.__file ? { 'Content-Disposition': `attachment; filename="${result.__file}"` } : {}), 'Cache-Control': 'no-store', ...(result.__csp ? { 'Content-Security-Policy': result.__csp } : {}), ...headers });
      return res.end(result.__raw);
    }
    return send(res, 200, result, headers);
  }

  function serveStatic(req, res, url) {
    let p = decodeURIComponent(url.pathname);
    if (p === '/' || !path.extname(p)) p = '/index.html';
    const file = path.normalize(path.join(PUBLIC_DIR, p));
    if (!file.startsWith(PUBLIC_DIR)) return send(res, 403, 'forbidden');
    fs.readFile(file, (err, data) => {
      if (err) return send(res, 404, 'not found');
      const ext = path.extname(file);
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      res.end(data);
    });
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'");
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method not allowed');
      return serveStatic(req, res, url);
    } catch (err) {
      if (err instanceof HttpError) return send(res, err.status, { error: err.code });
      console.error(err);
      return send(res, 500, { error: 'server_error' });
    }
  });

  return { server, db };
}

module.exports = { createApp, nowLocal };
