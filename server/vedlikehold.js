// Vedlikehold: faste vedlikeholdsoppgaver gjennom året (intervall, fast dato hvert år, ved behov)
// og værstyrte oppgaver (f.eks. minusgrader eller varme i værmeldingen fra MET Norway).
// Når noe forfaller, legges det inn som oppgave i arbeidsplanen; kvittering registreres i historikken.
const RE_D = /^\d{4}-\d{2}-\d{2}$/;
const RE_MD = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const SCHEMA7 = `
CREATE TABLE IF NOT EXISTS maint_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  company TEXT NOT NULL DEFAULT 'toppe' CHECK (company IN ('toppe','baergen')),
  area_id INTEGER REFERENCES areas(id),
  location_text TEXT,
  responsible_id INTEGER REFERENCES users(id),
  external INTEGER NOT NULL DEFAULT 0,          -- gjøres av eksternt firma
  vendor TEXT,                                  -- hvilket firma
  vendor_contact TEXT,                          -- telefon / e-post / person
  kind TEXT NOT NULL DEFAULT 'interval' CHECK (kind IN ('interval','yearly','weather','none')),
  every_n INTEGER,                              -- intervall: hver N …
  every_unit TEXT CHECK (every_unit IN ('day','week','month','year')),
  yearly_md TEXT,                               -- fast dato hvert år: MM-DD
  lead_days INTEGER NOT NULL DEFAULT 0,         -- legg inn oppgaven så mange dager før
  next_due TEXT,                                -- neste gang (intervall/årlig)
  rules_json TEXT,                              -- vær: [{kind:'min_le' (under) | 'max_ge' (over), temp, days}]
  undo_title TEXT,                              -- vær: oppgave når været snur (valgfritt)
  weather_active INTEGER NOT NULL DEFAULT 0,
  weather_note TEXT,
  estimate_hours REAL,
  photo_ids TEXT,
  open_task_id INTEGER,
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS maint_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL REFERENCES maint_items(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('utfort','hoppet_over','vaervarsel','vaer_slutt')),
  date TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id),
  note TEXT,
  vendor TEXT,
  photo_ids TEXT,
  task_id INTEGER,
  prev_due TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_maintlog_item ON maint_log(item_id, date);
`;

const DEFAULT_POS = { lat: 60.479, lon: 5.300 }; // Toppe, Åsane

// ---------- Datoer ----------
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const addMonths = (d, n) => {
  const [y, m, day] = d.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1, 12));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0, 12)).getUTCDate();
  t.setUTCDate(Math.min(day, last));
  return t.toISOString().slice(0, 10);
};
const addInterval = (d, n, unit) => unit === 'day' ? addDays(d, n) : unit === 'week' ? addDays(d, 7 * n) : unit === 'month' ? addMonths(d, n) : addMonths(d, 12 * n);
// Neste forekomst av MM-DD som er >= fra (eller > fra når strict)
// Månedlig fast dag (1–31) eller siste arbeidsdag ('last'). Faller dagen på helg/helligdag, flyttes den til forrige arbeidsdag.
const { isHoliday } = require('./holidays');
const isWorkday = (d) => { const wd = new Date(d + 'T00:00:00Z').getUTCDay(); return wd !== 0 && wd !== 6 && !isHoliday(d); };
const monthDue = (y, mo, rule) => { // mo: 1–12
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const day = rule === 'last' ? last : Math.min(Number(rule), last);
  let d = `${y}-${String(mo).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  for (let i = 0; i < 10 && !isWorkday(d); i++) d = addDays(d, -1);
  return d;
};
// Første forfall på eller etter `from` (strict: etter).
const nextMonthly = (rule, from, strict = false) => {
  let y = Number(from.slice(0, 4)), mo = Number(from.slice(5, 7));
  for (let i = 0; i < 24; i++) {
    const d = monthDue(y, mo, rule);
    if (strict ? d > from : d >= from) return d;
    mo++; if (mo > 12) { mo = 1; y++; }
  }
  return null;
};
const RE_MRULE = /^(last|[1-9]|[12][0-9]|3[01])$/;

const nextYearly = (md, from, strict = false) => {
  const y = Number(from.slice(0, 4));
  for (const yy of [y, y + 1, y + 2]) {
    let d = `${yy}-${md}`;
    if (md === '02-29' && !(yy % 4 === 0 && (yy % 100 !== 0 || yy % 400 === 0))) d = `${yy}-02-28`;
    if (strict ? d > from : d >= from) return d;
  }
  return null;
};

// ---------- Vær ----------
// Daglig min/maks, natt-temperatur, vind, vindkast og nedbør (lokal dato i Norge) fra MET Norway Locationforecast «complete».
function dailyFromMet(json) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo', year: 'numeric', month: '2-digit', day: '2-digit' });
  const hourOf = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Oslo', hour: '2-digit', hourCycle: 'h23' });
  const days = {};
  const get = (d) => days[d] || (days[d] = { date: d, min: Infinity, max: -Infinity, night_min: null, wind_max: null, gust_max: null, wind_dir: null, precip: 0, symbol: null, symbol_h: 99 });
  const nextDay = (d) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
  for (const ts of (json && json.properties && json.properties.timeseries) || []) {
    const det = ts.data && ts.data.instant && ts.data.instant.details;
    const v = det && det.air_temperature;
    if (typeof v !== 'number') continue;
    const t = new Date(ts.time);
    const d = fmt.format(t); const hr = Number(hourOf.format(t));
    const o = get(d);
    o.min = Math.min(o.min, v); o.max = Math.max(o.max, v);
    // ta også med prognosen for neste 6 timer (min/maks) når den finnes
    const n6 = ts.data.next_6_hours && ts.data.next_6_hours.details;
    if (n6) { if (typeof n6.air_temperature_min === 'number') o.min = Math.min(o.min, n6.air_temperature_min); if (typeof n6.air_temperature_max === 'number') o.max = Math.max(o.max, n6.air_temperature_max); }
    // Natt til dagen: kl. 20 kvelden før til kl. 08 samme dag
    const nightOf = hr >= 20 ? nextDay(d) : hr < 8 ? d : null;
    if (nightOf) { const n = get(nightOf); n.night_min = n.night_min == null ? v : Math.min(n.night_min, v); }
    if (typeof det.wind_speed === 'number' && (o.wind_max == null || det.wind_speed > o.wind_max)) { o.wind_max = det.wind_speed; o.wind_dir = det.wind_from_direction ?? null; }
    if (typeof det.wind_speed_of_gust === 'number') o.gust_max = Math.max(o.gust_max ?? 0, det.wind_speed_of_gust);
    const n1 = ts.data.next_1_hours, n6s = ts.data.next_6_hours;
    if (n1 && n1.details && typeof n1.details.precipitation_amount === 'number') o.precip += n1.details.precipitation_amount;
    else if (!o.n1seen && n6s && n6s.details && typeof n6s.details.precipitation_amount === 'number' && hr % 6 === 0) o.precip += n6s.details.precipitation_amount;
    if (n1) o.n1seen = true;
    const sym = (n6s && n6s.summary && n6s.summary.symbol_code) || (n1 && n1.summary && n1.summary.symbol_code);
    if (sym && Math.abs(hr - 12) < Math.abs(o.symbol_h - 12)) { o.symbol = sym; o.symbol_h = hr; }
  }
  const r1 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10) / 10);
  return Object.values(days).filter((o) => Number.isFinite(o.min)).sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((o) => ({ date: o.date, min: r1(o.min), max: r1(o.max), night_min: r1(o.night_min), wind_max: r1(o.wind_max), gust_max: r1(o.gust_max),
      wind_dir: o.wind_dir == null ? null : Math.round(o.wind_dir), precip: r1(o.precip), symbol: o.symbol }));
}

// Lengste sammenhengende rekke dager (fra i dag og framover) der regelen slår til.
function ruleHit(rule, days, from) {
  let run = [], best = [];
  for (const d of days) {
    if (d.date < from) continue;
    const ok = rule.kind === 'min_le' ? d.min < rule.temp : d.max > rule.temp; // under / over
    if (ok) { run.push(d); if (run.length > best.length) best = run.slice(); } else run = [];
  }
  return best.length >= Math.max(1, rule.days || 1) ? best : null;
}

function register({ route, db, bad, HttpError, isManager, audit, today, f2, hooks }) {
  const { str, numOrNull, fileExists } = f2;
  const isAdmin = (u) => u.role === 'admin';
  const photos = (v) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter(fileExists))].slice(0, 20);
  const parse = (s, d = []) => { try { return JSON.parse(s || ''); } catch { return d; } };
  const setting = (k) => (db.prepare('SELECT value FROM settings WHERE key = ?').get(k) || {}).value;
  const setSetting = (k, v) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, v);
  const now = () => new Date().toISOString().slice(0, 19).replace('T', ' ');

  // ---------- Vær: henting og lagring ----------
  const pos = () => { const p = parse(setting('weather_pos'), null); return p && typeof p.lat === 'number' ? p : DEFAULT_POS; };
  const weather = () => parse(setting('weather_cache'), null); // { fetched_at, days:[{date,min,max}], error? }
  async function fetchWeather() {
    const { lat, lon } = pos();
    try {
      const r = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`, {
        headers: { 'User-Agent': 'toppe-drift/1.0 (drift.toppegartneri.no)' }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error('http_' + r.status);
      const days = dailyFromMet(await r.json());
      if (!days.length) throw new Error('empty');
      setSetting('weather_cache', JSON.stringify({ fetched_at: now(), days }));
      return true;
    } catch (e) {
      const old = weather() || {};
      setSetting('weather_cache', JSON.stringify({ ...old, error: String(e.message || e).slice(0, 100), error_at: now() }));
      return false;
    }
  }

  // ---------- Elementer ----------
  const users = () => db.prepare('SELECT id, name FROM users WHERE active = 1').all();
  const itemOut = (m) => {
    const ru = m.responsible_id ? db.prepare('SELECT name FROM users WHERE id = ?').get(m.responsible_id) : null;
    const area = m.area_id ? db.prepare('SELECT name FROM areas WHERE id = ?').get(m.area_id) : null;
    const task = m.open_task_id ? db.prepare('SELECT id, date, week, done_at FROM tasks WHERE id = ?').get(m.open_task_id) : null;
    const last = db.prepare("SELECT date FROM maint_log WHERE item_id = ? AND type = 'utfort' ORDER BY date DESC, id DESC LIMIT 1").get(m.id);
    return { ...m, rules: parse(m.rules_json), photo_ids: parse(m.photo_ids), responsible_name: ru ? ru.name : null, area_name: area ? area.name : null,
      open_task: task && !task.done_at ? task : null, last_done: last ? last.date : null };
  };
  const getItem = (id) => { const m = db.prepare('SELECT * FROM maint_items WHERE id = ?').get(Number(id)); return m ? itemOut(m) : null; };

  const fields = (b, m = {}) => {
    const g = (k) => (b[k] === undefined ? m[k] : b[k]);
    const title = str(g('title'), 200);
    if (!title) throw bad('invalid_name');
    const kind = g('kind') || 'interval';
    if (!['interval', 'yearly', 'weather', 'none'].includes(kind)) throw bad('invalid_kind');
    const company = g('company') || 'toppe';
    if (!['toppe', 'baergen'].includes(company)) throw bad('invalid_company');
    const resp = g('responsible_id') ? Number(g('responsible_id')) : null;
    if (resp && !db.prepare('SELECT id FROM users WHERE id = ?').get(resp)) throw bad('invalid_user');
    const area = g('area_id') ? Number(g('area_id')) : null;
    if (area && !db.prepare('SELECT id FROM areas WHERE id = ?').get(area)) throw bad('invalid_area');
    const f = { title, description: str(g('description'), 3000), company, area_id: area, location_text: area ? null : str(g('location_text'), 120), responsible_id: resp,
      external: g('external') ? 1 : 0, vendor: str(g('vendor'), 200), vendor_contact: str(g('vendor_contact'), 200), kind,
      every_n: null, every_unit: null, yearly_md: null, month_rule: null, lead_days: Math.min(90, Math.max(0, Number(g('lead_days')) || 0)), next_due: null,
      rules_json: null, undo_title: null, estimate_hours: numOrNull(g('estimate_hours')), active: g('active') === undefined ? 1 : (g('active') ? 1 : 0) };
    if (f.estimate_hours != null && (f.estimate_hours < 0 || f.estimate_hours > 2000)) throw bad('invalid_number');
    if (!f.external) { f.vendor = f.vendor || null; }
    if (kind === 'interval') {
      f.every_n = Math.round(Number(g('every_n')));
      f.every_unit = g('every_unit');
      if (!(f.every_n >= 1 && f.every_n <= 365) || !['day', 'week', 'month', 'year'].includes(f.every_unit)) throw bad('invalid_interval');
      const mr = g('month_rule');
      if (mr && f.every_unit === 'month' && f.every_n === 1) {
        // Fast dag i måneden / siste arbeidsdag: neste dato regnes ut (forrige arbeidsdag ved helg og helligdag).
        if (!RE_MRULE.test(String(mr))) throw bad('invalid_date');
        f.month_rule = String(mr);
        const nd = g('next_due');
        // Samme regel: behold datoen, men godta at admin flytter denne ene gangen.
        f.next_due = m.month_rule === f.month_rule && m.next_due ? (RE_D.test(nd || '') && nd !== m.next_due ? nd : m.next_due) : nextMonthly(f.month_rule, today());
      } else {
        f.next_due = g('next_due');
        if (!RE_D.test(f.next_due || '')) throw bad('invalid_date');
      }
    } else if (kind === 'yearly') {
      f.yearly_md = g('yearly_md');
      if (!RE_MD.test(f.yearly_md || '')) throw bad('invalid_date');
      // Behold neste dato hvis datoen ikke er endret, ellers regn ut på nytt.
      const nd = g('next_due');
      f.next_due = m.kind === 'yearly' && m.yearly_md === f.yearly_md && m.next_due ? (RE_D.test(nd || '') && nd !== m.next_due ? nd : m.next_due) : nextYearly(f.yearly_md, today());
    } else if (kind === 'weather') {
      const rules = (Array.isArray(g('rules')) ? g('rules') : parse(m.rules_json)).slice(0, 3).map((r) => ({ kind: r.kind, temp: Number(r.temp), days: Math.round(Number(r.days) || 1) }));
      if (!rules.length || rules.some((r) => !['min_le', 'max_ge'].includes(r.kind) || !Number.isFinite(r.temp) || r.temp < -40 || r.temp > 45 || r.days < 1 || r.days > 7)) throw bad('invalid_rules');
      f.rules_json = JSON.stringify(rules);
      f.undo_title = str(g('undo_title'), 200);
    }
    return f;
  };
  const COLS = ['title', 'description', 'company', 'area_id', 'location_text', 'responsible_id', 'external', 'vendor', 'vendor_contact', 'kind', 'every_n', 'every_unit', 'yearly_md', 'month_rule',
    'lead_days', 'next_due', 'rules_json', 'undo_title', 'estimate_hours', 'active'];

  // ---------- Oppgaver i arbeidsplanen ----------
  const scheduleText = (m) => m.kind === 'interval' && m.month_rule ? (m.month_rule === 'last' ? 'siste arbeidsdag hver måned' : `den ${m.month_rule}. hver måned (forrige arbeidsdag ved helg/helligdag)`)
    : m.kind === 'interval' ? `hver ${m.every_n > 1 ? m.every_n + '. ' : ''}${{ day: 'dag', week: 'uke', month: 'måned', year: 'år' }[m.every_unit]}`
    : m.kind === 'yearly' ? `hvert år ${Number(m.yearly_md.slice(3))}.${Number(m.yearly_md.slice(0, 2))}.` : m.kind === 'weather' ? 'værstyrt' : 'ved behov';
  const taskNotes = (m, extra) => [extra, m.description, m.external ? `Utføres av ekstern${m.vendor ? ': ' + m.vendor : ''}${m.vendor_contact ? ' (' + m.vendor_contact + ')' : ''}.` : null,
    `Vedlikehold (${scheduleText(m)}) – kvitter i appen når det er gjort.`].filter(Boolean).join('\n\n');
  const createTask = (m, date, title, extraNote) => {
    const r = db.prepare('INSERT INTO tasks (title, notes, date, estimate_hours, created_by, photo_ids, maint_id) VALUES (?,?,?,?,?,?,?)')
      .run(title || m.title, taskNotes(m, extraNote), date, m.estimate_hours, m.created_by, m.photo_ids || '[]', m.id);
    const id = Number(r.lastInsertRowid);
    if (m.responsible_id) db.prepare('INSERT OR IGNORE INTO task_assignees (task_id, user_id) VALUES (?,?)').run(id, m.responsible_id);
    return id;
  };

  // Etter utført: neste dato for intervall og årlig.
  const advance = (m, doneDate) => {
    if (m.kind === 'interval' && m.month_rule) return nextMonthly(m.month_rule, m.next_due && m.next_due > doneDate ? m.next_due : doneDate, true);
    if (m.kind === 'interval') {
      // Fast rytme fra satt dato (f.eks. frister den 15. annenhver måned), neste etter utført-datoen.
      let d = m.next_due || doneDate, guard = 0;
      do { d = addInterval(d, m.every_n, m.every_unit); } while (d <= doneDate && ++guard < 1000);
      return d;
    }
    if (m.kind === 'yearly') return nextYearly(m.yearly_md, m.next_due && m.next_due > doneDate ? m.next_due : doneDate, true);
    return m.next_due;
  };

  // Neste dato er flyttet: flytt også oppgaven som allerede ligger i arbeidsplanen.
  // Er den nye datoen så langt fram at oppgaven ikke skal vises ennå, fjernes den og legges inn igjen i tide.
  function syncOpenTask(itemId, day = today()) {
    const m = db.prepare('SELECT * FROM maint_items WHERE id = ?').get(itemId);
    if (!m || !m.open_task_id || !m.next_due || !(m.kind === 'interval' || m.kind === 'yearly')) return;
    const t = db.prepare('SELECT id, date, done_at FROM tasks WHERE id = ?').get(m.open_task_id);
    if (!t || t.done_at) return;
    const target = m.next_due < day ? day : m.next_due;
    if (t.date === target) return;
    if (addDays(m.next_due, -m.lead_days) > day) {
      db.prepare('DELETE FROM tasks WHERE id = ? AND done_at IS NULL').run(t.id);
      db.prepare('UPDATE maint_items SET open_task_id = NULL WHERE id = ?').run(m.id);
    } else db.prepare('UPDATE tasks SET date = ?, week = NULL WHERE id = ?').run(target, t.id);
  }
  // Engangsretting: oppgaver som ble liggende på gammel dato etter at neste dato ble flyttet senere.
  if (!setting('maint_task_sync_v1')) {
    for (const r of db.prepare(`SELECT m.id FROM maint_items m JOIN tasks t ON t.id = m.open_task_id
      WHERE m.active = 1 AND m.kind IN ('interval','yearly') AND t.done_at IS NULL AND t.date IS NOT NULL AND t.date < m.next_due`).all()) syncOpenTask(r.id);
    setSetting('maint_task_sync_v1', '1');
  }

  // Går gjennom alle aktive elementer: legger inn oppgaver som forfaller, og sjekker været.
  function tick(day = today(), forecast = weather()) {
    const out = { created: 0, weather: [] };
    for (const m of db.prepare('SELECT * FROM maint_items WHERE active = 1').all()) {
      // åpen oppgave slettet eller ferdig → ikke lenger åpen
      let hasOpen = false;
      if (m.open_task_id) {
        const t = db.prepare('SELECT done_at FROM tasks WHERE id = ?').get(m.open_task_id);
        if (t && !t.done_at) hasOpen = true;
        else { db.prepare('UPDATE maint_items SET open_task_id = NULL WHERE id = ?').run(m.id); m.open_task_id = null; }
      }
      if (!hasOpen && (m.kind === 'interval' || m.kind === 'yearly') && m.next_due && addDays(m.next_due, -m.lead_days) <= day) {
        const id = createTask(m, m.next_due < day ? day : m.next_due);
        db.prepare('UPDATE maint_items SET open_task_id = ? WHERE id = ?').run(id, m.id);
        out.created++;
      }
      if (m.kind === 'weather' && forecast && Array.isArray(forecast.days) && forecast.days.length) {
        const rules = parse(m.rules_json);
        const hits = rules.map((r) => ({ r, hit: ruleHit(r, forecast.days, day) })).filter((x) => x.hit);
        if (hits.length && !m.weather_active) {
          const h0 = hits[0];
          const note = `Værmeldingen: ${h0.r.kind === 'min_le' ? 'ned mot ' + String(Math.min(...h0.hit.map((d) => d.min))).replace('.', ',') : 'opp mot ' + String(Math.max(...h0.hit.map((d) => d.max))).replace('.', ',')} °C ${fmtRange(h0.hit)}`;
          const id = createTask(m, day, null, note);
          db.prepare('UPDATE maint_items SET weather_active = 1, weather_note = ?, open_task_id = ? WHERE id = ?').run(note, id, m.id);
          db.prepare("INSERT INTO maint_log (item_id, type, date, note, task_id) VALUES (?, 'vaervarsel', ?, ?, ?)").run(m.id, day, note, id);
          out.created++; out.weather.push({ id: m.id, on: true });
        } else if (!hits.length && m.weather_active) {
          let id = null;
          if (m.undo_title) id = createTask(m, day, m.undo_title, 'Været har snudd.');
          db.prepare('UPDATE maint_items SET weather_active = 0, weather_note = NULL, open_task_id = COALESCE(?, open_task_id) WHERE id = ?').run(id, m.id);
          db.prepare("INSERT INTO maint_log (item_id, type, date, note, task_id) VALUES (?, 'vaer_slutt', ?, ?, ?)").run(m.id, day, m.undo_title ? 'Været har snudd: ' + m.undo_title : 'Været har snudd.', id);
          if (id) out.created++;
          out.weather.push({ id: m.id, on: false });
        }
      }
    }
    return out;
  }
  const fmtRange = (ds) => { const f = (d) => `${Number(d.date.slice(8))}.${Number(d.date.slice(5, 7))}.`; return ds.length > 1 ? `${f(ds[0])}–${f(ds[ds.length - 1])}` : f(ds[0]); };

  // Kvittering: fra vedlikeholdssiden eller når oppgaven krysses av i arbeidsplanen.
  const logDone = (m, { date, user, note, vendor, photo_ids, task_id }) => {
    const next = advance(m, date);
    db.prepare("INSERT INTO maint_log (item_id, type, date, user_id, note, vendor, photo_ids, task_id, prev_due) VALUES (?, 'utfort', ?, ?, ?, ?, ?, ?, ?)")
      .run(m.id, date, user ? user.id : null, note || null, vendor || null, JSON.stringify(photo_ids || []), task_id || null, m.next_due);
    db.prepare('UPDATE maint_items SET next_due = ?, open_task_id = CASE WHEN open_task_id = ? THEN NULL ELSE open_task_id END WHERE id = ?').run(next, task_id || -1, m.id);
  };
  if (hooks) {
    hooks.taskDone = (task, done, user) => {
      if (!task.maint_id) return;
      const m = db.prepare('SELECT * FROM maint_items WHERE id = ?').get(task.maint_id);
      if (!m) return;
      const existing = db.prepare("SELECT * FROM maint_log WHERE task_id = ? AND type = 'utfort'").get(task.id);
      if (done && !existing) {
        if (task.title !== m.title && m.kind === 'weather') { // «når været snur»-oppgaven
          db.prepare("INSERT INTO maint_log (item_id, type, date, user_id, note, task_id) VALUES (?, 'utfort', ?, ?, ?, ?)").run(m.id, today(), user.id, task.title, task.id);
        } else logDone(m, { date: today(), user, vendor: m.external ? m.vendor : null, task_id: task.id });
      } else if (!done && existing) {
        db.prepare('DELETE FROM maint_log WHERE id = ?').run(existing.id);
        db.prepare('UPDATE maint_items SET next_due = ?, open_task_id = ? WHERE id = ?').run(existing.prev_due ?? m.next_due, task.id, m.id);
      }
    };
    hooks.taskDeleted = (task) => {
      if (!task.maint_id) return;
      const m = db.prepare('SELECT * FROM maint_items WHERE id = ?').get(task.maint_id);
      if (!m || m.open_task_id !== task.id || task.done_at) return;
      // Slettet oppgave = hopp over denne gangen (ellers ville den komme tilbake med en gang).
      const next = m.kind === 'weather' ? m.next_due : advance(m, m.next_due || today());
      db.prepare("INSERT INTO maint_log (item_id, type, date, note, prev_due) VALUES (?, 'hoppet_over', ?, 'Oppgaven ble slettet fra arbeidsplanen', ?)").run(m.id, today(), m.next_due);
      db.prepare('UPDATE maint_items SET open_task_id = NULL, next_due = ? WHERE id = ?').run(next, m.id);
    };
  }

  // ---------- Ruter ----------
  route('GET', '/api/maint', async () => {
    tick();
    const items = db.prepare('SELECT * FROM maint_items ORDER BY active DESC, title').all().map(itemOut);
    return { items, weather: weather(), pos: pos(), today: today() };
  });
  route('GET', '/api/maint/:id', async (ctx) => {
    const m = getItem(ctx.params.id);
    if (!m) throw new HttpError(404, 'not_found');
    m.log = db.prepare(`SELECT l.*, u.name AS user_name FROM maint_log l LEFT JOIN users u ON u.id = l.user_id WHERE l.item_id = ? ORDER BY l.date DESC, l.id DESC LIMIT 100`).all(m.id)
      .map((l) => ({ ...l, photo_ids: parse(l.photo_ids) }));
    return { item: m, weather: weather() };
  });
  route('POST', '/api/maint', async (ctx) => {
    const f = fields(ctx.body);
    const r = db.prepare(`INSERT INTO maint_items (${COLS.join(', ')}, photo_ids, created_by) VALUES (${COLS.map(() => '?').join(', ')}, ?, ?)`)
      .run(...COLS.map((c) => f[c]), JSON.stringify(photos(ctx.body.photo_ids)), ctx.user.id);
    tick();
    return { item: getItem(r.lastInsertRowid) };
  }, { admin: true });
  route('PATCH', '/api/maint/:id', async (ctx) => {
    const m = db.prepare('SELECT * FROM maint_items WHERE id = ?').get(Number(ctx.params.id));
    if (!m) throw new HttpError(404, 'not_found');
    const f = fields(ctx.body, { ...m, rules: undefined });
    db.prepare(`UPDATE maint_items SET ${COLS.map((c) => c + ' = ?').join(', ')}, photo_ids = ? WHERE id = ?`)
      .run(...COLS.map((c) => f[c]), JSON.stringify(ctx.body.photo_ids !== undefined ? photos(ctx.body.photo_ids) : parse(m.photo_ids)), m.id);
    if (f.kind !== 'weather' && m.weather_active) db.prepare('UPDATE maint_items SET weather_active = 0, weather_note = NULL WHERE id = ?').run(m.id);
    if (f.next_due !== m.next_due || f.lead_days !== m.lead_days) syncOpenTask(m.id);
    tick();
    return { item: getItem(m.id) };
  }, { admin: true });
  route('DELETE', '/api/maint/:id', async (ctx) => {
    const m = db.prepare('SELECT * FROM maint_items WHERE id = ?').get(Number(ctx.params.id));
    if (!m) throw new HttpError(404, 'not_found');
    if (m.open_task_id) db.prepare('DELETE FROM tasks WHERE id = ? AND done_at IS NULL').run(m.open_task_id);
    db.prepare('UPDATE tasks SET maint_id = NULL WHERE maint_id = ?').run(m.id);
    db.prepare('DELETE FROM maint_items WHERE id = ?').run(m.id);
    audit(ctx.user, 'maint_items', m.id, 'delete', m, null);
    return { ok: true };
  }, { admin: true });
  // Alle kan legge til bilder som forklarer
  route('POST', '/api/maint/:id/photos', async (ctx) => {
    const m = db.prepare('SELECT * FROM maint_items WHERE id = ?').get(Number(ctx.params.id));
    if (!m) throw new HttpError(404, 'not_found');
    const add = photos(ctx.body.file_ids);
    if (!add.length) throw bad('invalid_file');
    db.prepare('UPDATE maint_items SET photo_ids = ? WHERE id = ?').run(JSON.stringify([...new Set([...parse(m.photo_ids), ...add])].slice(0, 30)), m.id);
    return { item: getItem(m.id) };
  });
  // Kvitter utført (alle). Fullfører også åpen oppgave i arbeidsplanen.
  route('POST', '/api/maint/:id/done', async (ctx) => {
    const m = db.prepare('SELECT * FROM maint_items WHERE id = ?').get(Number(ctx.params.id));
    if (!m) throw new HttpError(404, 'not_found');
    const b = ctx.body;
    const date = RE_D.test(b.date || '') && b.date <= today() ? b.date : today();
    const task = m.open_task_id ? db.prepare('SELECT * FROM tasks WHERE id = ? AND done_at IS NULL').get(m.open_task_id) : null;
    if (task) {
      db.prepare('UPDATE tasks SET done_at = ?, done_by = ? WHERE id = ?').run(now(), ctx.user.id, task.id);
      db.prepare('INSERT OR IGNORE INTO task_assignees (task_id, user_id) VALUES (?,?)').run(task.id, ctx.user.id);
    }
    if (task && task.title !== m.title && m.kind === 'weather') {
      db.prepare("INSERT INTO maint_log (item_id, type, date, user_id, note, vendor, photo_ids, task_id) VALUES (?, 'utfort', ?, ?, ?, ?, ?, ?)")
        .run(m.id, date, ctx.user.id, [task.title, str(b.note, 1000)].filter(Boolean).join(' – '), str(b.vendor, 200), JSON.stringify(photos(b.photo_ids)), task.id);
      db.prepare('UPDATE maint_items SET open_task_id = NULL WHERE id = ?').run(m.id);
    } else logDone(m, { date, user: ctx.user, note: str(b.note, 1000), vendor: str(b.vendor, 200) || (m.external ? m.vendor : null), photo_ids: photos(b.photo_ids), task_id: task ? task.id : null });
    if (!task) db.prepare('UPDATE maint_items SET open_task_id = NULL WHERE id = ? AND open_task_id IS NOT NULL AND open_task_id NOT IN (SELECT id FROM tasks WHERE done_at IS NULL)').run(m.id);
    return { item: getItem(m.id) };
  });
  // Legg inn som oppgave nå (f.eks. «ved behov», eller tidligere enn planlagt)
  route('POST', '/api/maint/:id/task', async (ctx) => {
    const m = db.prepare('SELECT * FROM maint_items WHERE id = ?').get(Number(ctx.params.id));
    if (!m) throw new HttpError(404, 'not_found');
    if (m.open_task_id && db.prepare('SELECT id FROM tasks WHERE id = ? AND done_at IS NULL').get(m.open_task_id)) throw bad('task_exists');
    const date = RE_D.test(ctx.body.date || '') ? ctx.body.date : today();
    const id = createTask(m, date);
    db.prepare('UPDATE maint_items SET open_task_id = ? WHERE id = ?').run(id, m.id);
    return { task_id: id };
  }, { admin: true });

  // Vær: status, oppdatering og posisjon
  route('POST', '/api/maint-weather/refresh', async () => { const ok = await fetchWeather(); const r = tick(); return { ok, weather: weather(), tick: r }; }, { admin: true });
  route('PUT', '/api/maint-weather/pos', async (ctx) => {
    const lat = Number(ctx.body.lat), lon = Number(ctx.body.lon);
    if (!(lat > 57 && lat < 72 && lon > 3 && lon < 32)) throw bad('invalid_position');
    setSetting('weather_pos', JSON.stringify({ lat, lon }));
    await fetchWeather(); tick();
    return { pos: pos(), weather: weather() };
  }, { admin: true });

  // Bakgrunn: hent værmelding og gå gjennom listen hver 3. time (ikke i tester).
  if (!process.env.NO_BACKGROUND && !process.env.NODE_TEST_CONTEXT) {
    const run = async () => { try { await fetchWeather(); tick(); } catch { /* prøver igjen senere */ } };
    setTimeout(run, 20 * 1000).unref();
    setInterval(run, 3 * 3600 * 1000).unref();
  }
  return { tick, fetchWeather };
}

module.exports = { SCHEMA7, register, dailyFromMet, ruleHit, nextYearly, addInterval };
