// SJA – sikker jobbanalyse. Leder og deltakere går gjennom jobben før start: farer, arbeidssteg med risiko og tiltak,
// verneutstyr og beredskap. Alle deltakere signerer, leder godkjenner at jobben kan starte, og etterpå skrives erfaringer.
const RE_D = /^\d{4}-\d{2}-\d{2}$/;
const HAZARDS = ['hoyde', 'glass', 'loft', 'kjemi', 'maskin', 'kjoretoy', 'el', 'varme', 'trangt', 'stoy', 'vaer', 'alene', 'trafikk', 'vann', 'annet'];
const PPE = ['hjelm', 'briller', 'horsel', 'hansker', 'sko', 'synlig', 'fall', 'andedrett', 'kjemidrakt', 'skjerm'];

const SCHEMA8 = `
CREATE TABLE IF NOT EXISTS sja (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  date TEXT,
  place TEXT,
  company TEXT NOT NULL DEFAULT 'toppe' CHECK (company IN ('toppe','baergen')),
  task_id INTEGER,
  maint_id INTEGER,
  leader_id INTEGER REFERENCES users(id),
  participants_json TEXT,       -- [user_id]
  external_participants TEXT,   -- navn på eksterne (firma/personer)
  description TEXT,
  hazards_json TEXT,            -- [nøkkel]
  hazard_other TEXT,
  ppe_json TEXT,                -- [nøkkel]
  ppe_other TEXT,
  steps_json TEXT,              -- [{step, hazard, prob 1-3, cons 1-3, measures, responsible}]
  emergency TEXT,               -- beredskap: hvem varsles, førstehjelp, rømning
  conclusion TEXT CHECK (conclusion IN ('ja','ja_tiltak','nei')),
  status TEXT NOT NULL DEFAULT 'utkast' CHECK (status IN ('utkast','godkjent','avsluttet')),
  signatures_json TEXT,         -- [{user_id, name, sig, at}]
  approved_by INTEGER REFERENCES users(id),
  approved_at TEXT,
  after_note TEXT,
  closed_by INTEGER REFERENCES users(id),
  closed_at TEXT,
  is_template INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sja_status ON sja(is_template, status, date);
`;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const HZ_NO = { hoyde: 'Arbeid i høyden (stige, lift, tak)', glass: 'Glass og tak i veksthus', loft: 'Tunge løft og arbeidsstilling', kjemi: 'Kjemikalier og plantevernmidler',
  maskin: 'Maskiner og verktøy', kjoretoy: 'Kjøretøy (traktor, minilaster, gravemaskin)', el: 'Elektrisitet', varme: 'Varme arbeider og brann', trangt: 'Trange rom (tank, brønn, kum)',
  stoy: 'Støy, støv og røyk', vaer: 'Vær og underlag (glatt, kulde, varme)', alene: 'Alenearbeid', trafikk: 'Vei og trafikk', vann: 'Vann og drukning', annet: 'Annet' };
const PPE_NO = { hjelm: 'Hjelm', briller: 'Vernebriller', horsel: 'Hørselvern', hansker: 'Hansker', sko: 'Vernesko', synlig: 'Synlighetstøy', fall: 'Fallsikring',
  andedrett: 'Åndedrettsvern', kjemidrakt: 'Kjemikaliedrakt', skjerm: 'Ansiktsskjerm' };
const risk = (s) => (s.prob && s.cons ? s.prob * s.cons : null);
const riskLvl = (r) => (r == null ? '' : r <= 2 ? 'lav' : r <= 4 ? 'middels' : 'høy');

function register({ route, db, bad, HttpError, audit, today, f2 }) {
  const { str } = f2;
  const isAdmin = (u) => u.role === 'admin';
  const parse = (s, d = []) => { try { return JSON.parse(s || ''); } catch { return d; } };
  const now = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
  const userName = (id) => (id ? (db.prepare('SELECT name FROM users WHERE id = ?').get(id) || {}).name || null : null);

  const out = (r, full = true) => {
    const participants = parse(r.participants_json);
    const o = { ...r, participants, participant_names: participants.map(userName).filter(Boolean), leader_name: userName(r.leader_id), hazards: parse(r.hazards_json),
      ppe: parse(r.ppe_json), steps: parse(r.steps_json), approved_by_name: userName(r.approved_by), closed_by_name: userName(r.closed_by), created_by_name: userName(r.created_by) };
    const sigs = parse(r.signatures_json);
    o.signatures = full ? sigs : sigs.map(({ user_id, name, at }) => ({ user_id, name, at }));
    o.max_risk = Math.max(0, ...o.steps.map((s) => risk(s) || 0)) || null;
    for (const k of ['participants_json', 'hazards_json', 'ppe_json', 'steps_json', 'signatures_json']) delete o[k];
    return o;
  };
  const get = (id) => db.prepare('SELECT * FROM sja WHERE id = ?').get(Number(id));
  const canEdit = (s, u) => isAdmin(u) || s.created_by === u.id || s.leader_id === u.id || parse(s.participants_json).includes(u.id);

  const fields = (b, s = {}) => {
    const g = (k) => (b[k] === undefined ? s[k] : b[k]);
    const title = str(g('title'), 200);
    if (!title) throw bad('invalid_name');
    const date = g('date') || null;
    if (date && !RE_D.test(date)) throw bad('invalid_date');
    const company = g('company') || 'toppe';
    if (!['toppe', 'baergen'].includes(company)) throw bad('invalid_company');
    const userOk = (id) => db.prepare('SELECT id FROM users WHERE id = ?').get(id);
    const leader = g('leader_id') ? Number(g('leader_id')) : null;
    if (leader && !userOk(leader)) throw bad('invalid_user');
    const parts = b.participants !== undefined ? [...new Set((Array.isArray(b.participants) ? b.participants : []).map(Number))].filter(userOk).slice(0, 40) : parse(s.participants_json);
    const hz = b.hazards !== undefined ? (Array.isArray(b.hazards) ? b.hazards : []).filter((k) => HAZARDS.includes(k)) : parse(s.hazards_json);
    const ppe = b.ppe !== undefined ? (Array.isArray(b.ppe) ? b.ppe : []).filter((k) => PPE.includes(k)) : parse(s.ppe_json);
    const lvl = (v) => { const n = Number(v); return n >= 1 && n <= 3 ? Math.round(n) : null; };
    const steps = b.steps !== undefined ? (Array.isArray(b.steps) ? b.steps : []).slice(0, 40).map((x) => ({
      step: str(x.step, 300) || '', hazard: str(x.hazard, 500) || '', prob: lvl(x.prob), cons: lvl(x.cons), measures: str(x.measures, 800) || '', responsible: str(x.responsible, 100) || '' }))
      .filter((x) => x.step || x.hazard || x.measures) : parse(s.steps_json);
    const concl = g('conclusion') || null;
    if (concl && !['ja', 'ja_tiltak', 'nei'].includes(concl)) throw bad('invalid_conclusion');
    return { title, date, place: str(g('place'), 200), company, leader_id: leader, participants_json: JSON.stringify(parts), external_participants: str(g('external_participants'), 500),
      description: str(g('description'), 3000), hazards_json: JSON.stringify(hz), hazard_other: str(g('hazard_other'), 300), ppe_json: JSON.stringify(ppe), ppe_other: str(g('ppe_other'), 300),
      steps_json: JSON.stringify(steps), emergency: str(g('emergency'), 1500), conclusion: concl,
      task_id: g('task_id') ? Number(g('task_id')) : null, maint_id: g('maint_id') ? Number(g('maint_id')) : null };
  };
  const COLS = ['title', 'date', 'place', 'company', 'leader_id', 'participants_json', 'external_participants', 'description', 'hazards_json', 'hazard_other', 'ppe_json', 'ppe_other',
    'steps_json', 'emergency', 'conclusion', 'task_id', 'maint_id'];

  route('GET', '/api/sja', async (ctx) => {
    const tpl = ctx.query.templates === '1' ? 1 : 0;
    const rows = db.prepare(`SELECT * FROM sja WHERE is_template = ? ORDER BY ${tpl ? 'title' : "CASE status WHEN 'avsluttet' THEN 1 ELSE 0 END, COALESCE(date, created_at) DESC"} LIMIT 200`).all(tpl);
    return { items: rows.map((r) => out(r, false)), hazards: HAZARDS, ppe: PPE, today: today() };
  });
  route('GET', '/api/sja/:id', async (ctx) => {
    const s = get(ctx.params.id);
    if (!s) throw new HttpError(404, 'not_found');
    return { item: out(s), can_edit: canEdit(s, ctx.user), hazards: HAZARDS, ppe: PPE };
  });
  route('POST', '/api/sja', async (ctx) => {
    const b = ctx.body;
    const tpl = b.is_template ? 1 : 0;
    if (tpl && !isAdmin(ctx.user)) throw new HttpError(403, 'forbidden');
    const f = fields(b);
    if (!tpl && !f.leader_id) f.leader_id = ctx.user.id;
    if (!tpl && !f.date) f.date = today();
    const r = db.prepare(`INSERT INTO sja (${COLS.join(', ')}, is_template, created_by) VALUES (${COLS.map(() => '?').join(', ')}, ?, ?)`).run(...COLS.map((c) => f[c]), tpl, ctx.user.id);
    return { item: out(get(r.lastInsertRowid)) };
  });
  route('PATCH', '/api/sja/:id', async (ctx) => {
    const s = get(ctx.params.id);
    if (!s) throw new HttpError(404, 'not_found');
    if (s.is_template ? !isAdmin(ctx.user) : !canEdit(s, ctx.user)) throw new HttpError(403, 'forbidden');
    if (s.status !== 'utkast' && !isAdmin(ctx.user)) throw bad('sja_locked');
    const f = fields(ctx.body, s);
    // Endres innholdet etter signering, må alle signere på nytt.
    const changed = s.status === 'utkast' && COLS.some((c) => c !== 'conclusion' && String(f[c] ?? '') !== String(s[c] ?? ''));
    db.prepare(`UPDATE sja SET ${COLS.map((c) => c + ' = ?').join(', ')}, signatures_json = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(...COLS.map((c) => f[c]), changed ? '[]' : s.signatures_json, s.id);
    return { item: out(get(s.id)), signatures_reset: changed && parse(s.signatures_json).length > 0 };
  });
  route('DELETE', '/api/sja/:id', async (ctx) => {
    const s = get(ctx.params.id);
    if (!s) throw new HttpError(404, 'not_found');
    if (!(isAdmin(ctx.user) || (s.created_by === ctx.user.id && s.status === 'utkast' && !s.is_template))) throw new HttpError(403, 'forbidden');
    db.prepare('DELETE FROM sja WHERE id = ?').run(s.id);
    audit(ctx.user, 'sja', s.id, 'delete', null, null);
    return { ok: true };
  });

  // Signatur fra en deltaker (eller leder). Den som signerer, blir lagt til som deltaker.
  route('POST', '/api/sja/:id/sign', async (ctx) => {
    const s = get(ctx.params.id);
    if (!s || s.is_template) throw new HttpError(404, 'not_found');
    if (s.status === 'avsluttet') throw bad('sja_locked');
    const sig = ctx.body.sig;
    if (typeof sig !== 'string' || !sig.startsWith('data:image/png;base64,') || sig.length > 400000) throw bad('invalid_signature');
    const sigs = parse(s.signatures_json).filter((x) => x.user_id !== ctx.user.id);
    sigs.push({ user_id: ctx.user.id, name: ctx.user.name, sig, at: now() });
    const parts = parse(s.participants_json);
    if (ctx.user.id !== s.leader_id && !parts.includes(ctx.user.id)) parts.push(ctx.user.id);
    db.prepare("UPDATE sja SET signatures_json = ?, participants_json = ?, updated_at = datetime('now') WHERE id = ?").run(JSON.stringify(sigs), JSON.stringify(parts), s.id);
    return { item: out(get(s.id)) };
  });
  // Leder (eller admin) godkjenner at jobben kan starte.
  route('POST', '/api/sja/:id/approve', async (ctx) => {
    const s = get(ctx.params.id);
    if (!s || s.is_template) throw new HttpError(404, 'not_found');
    if (!(isAdmin(ctx.user) || s.leader_id === ctx.user.id)) throw new HttpError(403, 'forbidden');
    if (s.status !== 'utkast') throw bad('sja_locked');
    if (!s.conclusion) throw bad('missing_conclusion');
    if (s.conclusion === 'nei') throw bad('sja_stop');
    if (!parse(s.steps_json).length) throw bad('missing_steps');
    const signed = new Set(parse(s.signatures_json).map((x) => x.user_id));
    const missing = [s.leader_id, ...parse(s.participants_json)].filter((id) => id && !signed.has(id));
    if (missing.length) throw bad('missing_signatures');
    db.prepare("UPDATE sja SET status = 'godkjent', approved_by = ?, approved_at = ?, updated_at = datetime('now') WHERE id = ?").run(ctx.user.id, now(), s.id);
    audit(ctx.user, 'sja', s.id, 'approve', null, null);
    return { item: out(get(s.id)) };
  });
  // Etter jobben: erfaringer og avslutning.
  route('POST', '/api/sja/:id/close', async (ctx) => {
    const s = get(ctx.params.id);
    if (!s || s.is_template) throw new HttpError(404, 'not_found');
    if (!canEdit(s, ctx.user)) throw new HttpError(403, 'forbidden');
    if (s.status !== 'godkjent') throw bad('not_approved');
    db.prepare("UPDATE sja SET status = 'avsluttet', after_note = ?, closed_by = ?, closed_at = ?, updated_at = datetime('now') WHERE id = ?").run(str(ctx.body.after_note, 2000), ctx.user.id, now(), s.id);
    return { item: out(get(s.id)) };
  });
  // Lagre som mal (admin)
  route('POST', '/api/sja/:id/template', async (ctx) => {
    const s = get(ctx.params.id);
    if (!s) throw new HttpError(404, 'not_found');
    const title = str(ctx.body.title, 200) || s.title;
    const r = db.prepare(`INSERT INTO sja (title, place, company, description, hazards_json, hazard_other, ppe_json, ppe_other, steps_json, emergency, is_template, created_by)
      VALUES (?,?,?,?,?,?,?,?,?,?,1,?)`).run(title, s.place, s.company, s.description, s.hazards_json, s.hazard_other, s.ppe_json, s.ppe_other, s.steps_json, s.emergency, ctx.user.id);
    return { item: out(get(r.lastInsertRowid)) };
  }, { admin: true });

  // Utskrift / PDF
  route('GET', '/api/sja/:id/print', async (ctx) => {
    const s0 = get(ctx.params.id);
    if (!s0) throw new HttpError(404, 'not_found');
    const s = out(s0);
    const d = (x) => (x ? x.slice(0, 10).split('-').reverse().join('.') : '');
    const lvlColor = { lav: '#d8eedd', middels: '#fbefc4', høy: '#f6cfd5' };
    const rows = s.steps.map((x, i) => { const r = risk(x); const l = riskLvl(r);
      return `<tr><td>${i + 1}</td><td>${esc(x.step)}</td><td>${esc(x.hazard)}</td><td style="text-align:center;background:${lvlColor[l] || '#fff'}">${r ? `${x.prob}×${x.cons}=${r}<br><small>${l}</small>` : ''}</td><td>${esc(x.measures)}</td><td>${esc(x.responsible)}</td></tr>`; }).join('');
    const status = { utkast: 'Utkast – ikke godkjent', godkjent: 'Godkjent – jobben kan starte', avsluttet: 'Avsluttet' }[s.status];
    const concl = { ja: 'Ja, jobben kan utføres sikkert', ja_tiltak: 'Ja, når tiltakene er på plass', nei: 'Nei – jobben skal ikke utføres' }[s.conclusion] || 'Ikke tatt stilling';
    const html = `<!doctype html><html lang="no"><head><meta charset="utf-8"><title>SJA – ${esc(s.title)}</title></head>
<body style="font-family:Arial,Helvetica,sans-serif;color:#17251c;max-width:900px;margin:0 auto;padding:20px;font-size:14px">
<h1 style="margin:0;color:#1d4a2a">SJA – sikker jobbanalyse</h1>
<h2 style="margin:4px 0 12px">${esc(s.title)}</h2>
<p style="margin:0 0 12px"><b>Status:</b> ${status}${s.is_template ? ' (mal)' : ''}</p>
<table style="border-collapse:collapse;margin-bottom:14px">
<tr><td style="padding:2px 14px 2px 0;color:#4f6056">Dato</td><td>${d(s.date)}</td></tr>
<tr><td style="padding:2px 14px 2px 0;color:#4f6056">Sted</td><td>${esc(s.place)}</td></tr>
<tr><td style="padding:2px 14px 2px 0;color:#4f6056">Selskap</td><td>${s.company === 'baergen' ? 'Bærgen AS' : 'Toppe Gartneri'}</td></tr>
<tr><td style="padding:2px 14px 2px 0;color:#4f6056">Leder for jobben</td><td>${esc(s.leader_name || '')}</td></tr>
<tr><td style="padding:2px 14px 2px 0;color:#4f6056">Deltakere</td><td>${esc([...s.participant_names, s.external_participants].filter(Boolean).join(', '))}</td></tr>
</table>
${s.description ? `<p><b>Jobben:</b> ${esc(s.description)}</p>` : ''}
<p><b>Farer:</b> ${esc([...s.hazards.map((k) => HZ_NO[k]), s.hazard_other].filter(Boolean).join(', ') || '–')}</p>
<p><b>Verneutstyr:</b> ${esc([...s.ppe.map((k) => PPE_NO[k]), s.ppe_other].filter(Boolean).join(', ') || '–')}</p>
<table style="border-collapse:collapse;width:100%;margin:10px 0" border="1" cellpadding="6">
<thead style="background:#eef3ef"><tr><th>#</th><th>Arbeidssteg</th><th>Fare / hva kan gå galt</th><th>Risiko (S×K)</th><th>Tiltak</th><th>Ansvarlig</th></tr></thead>
<tbody>${rows || '<tr><td colspan="6">Ingen steg</td></tr>'}</tbody></table>
<p style="font-size:12px;color:#4f6056">S = sannsynlighet, K = konsekvens (1 lav – 3 høy). 1–2 lav, 3–4 middels, 6–9 høy.</p>
${s.emergency ? `<p><b>Beredskap:</b> ${esc(s.emergency)}</p>` : ''}
<p><b>Konklusjon:</b> ${concl}</p>
<h3>Signaturer</h3>
<div style="display:flex;flex-wrap:wrap;gap:16px">${s.signatures.map((x) => `<div style="border:1px solid #d5e1d8;border-radius:8px;padding:8px;width:200px"><img src="${esc(x.sig)}" alt="" style="width:100%;height:70px;object-fit:contain"><div>${esc(x.name)}</div><small style="color:#4f6056">${d(x.at)} ${esc(x.at.slice(11, 16))}</small></div>`).join('') || '<p>Ingen signaturer.</p>'}</div>
${s.approved_at ? `<p><b>Godkjent av:</b> ${esc(s.approved_by_name)} ${d(s.approved_at)}</p>` : ''}
${s.closed_at ? `<p><b>Erfaringer etter jobben:</b> ${esc(s.after_note || '–')} <br><small>${esc(s.closed_by_name)} ${d(s.closed_at)}</small></p>` : ''}
<p style="margin-top:24px;color:#4f6056;font-size:12px">Skriv ut med Ctrl/Cmd + P.</p>
</body></html>`;
    return { __raw: html, __type: 'text/html; charset=utf-8', __csp: "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'" };
  });
}

module.exports = { SCHEMA8, register, HAZARDS, PPE };
