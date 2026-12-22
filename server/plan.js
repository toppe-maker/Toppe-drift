// Arbeidsplan: vakter (ukemal + endringer), oppgaver (dag eller uke, faste oppgaver), tid på oppgaver,
// og vinterlista (gjøremål utenom sesong, forslag som admin godkjenner).
const RE_D = /^\d{4}-\d{2}-\d{2}$/;
const RE_T = /^([01]\d|2[0-3]):[0-5]\d$/;
const RE_W = /^\d{4}-W\d{2}$/;

const SCHEMA5 = `
CREATE TABLE IF NOT EXISTS shift_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7),   -- 1 = mandag
  start TEXT NOT NULL,
  end TEXT NOT NULL,
  valid_from TEXT,
  valid_to TEXT
);
CREATE INDEX IF NOT EXISTS idx_shtpl_user ON shift_templates(user_id, weekday);

CREATE TABLE IF NOT EXISTS shifts (                 -- endring fra malen for én dag
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  off INTEGER NOT NULL DEFAULT 0,                    -- 1 = fri denne dagen
  start TEXT,
  end TEXT,
  note TEXT,
  UNIQUE (user_id, date)
);

CREATE TABLE IF NOT EXISTS task_series (            -- faste oppgaver
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  notes TEXT,
  weekdays TEXT NOT NULL,                            -- f.eks. "1,4"
  every_weeks INTEGER NOT NULL DEFAULT 1,
  start_date TEXT NOT NULL,
  end_date TEXT,
  user_ids TEXT,                                     -- JSON-liste, tom = ledig oppgave
  estimate_hours REAL,
  handbook_id INTEGER REFERENCES handbook_nodes(id) ON DELETE SET NULL,
  photo_ids TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  notes TEXT,
  date TEXT,                                         -- en bestemt dag, eller
  week TEXT,                                         -- en hel uke (2027-W05)
  estimate_hours REAL,
  handbook_id INTEGER REFERENCES handbook_nodes(id) ON DELETE SET NULL,
  series_id INTEGER REFERENCES task_series(id) ON DELETE SET NULL,
  winter_id INTEGER,
  own INTEGER NOT NULL DEFAULT 0,                    -- lagt inn av den ansatte selv
  photo_ids TEXT,                                    -- bilder med mer informasjon (JSON-liste)
  created_by INTEGER REFERENCES users(id),
  done_at TEXT,
  done_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (series_id, date)
);
CREATE INDEX IF NOT EXISTS idx_tasks_date ON tasks(date);
CREATE INDEX IF NOT EXISTS idx_tasks_week ON tasks(week);

CREATE TABLE IF NOT EXISTS task_assignees (
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, user_id)
);

CREATE TABLE IF NOT EXISTS task_time (               -- tid ført på oppgaver (påvirker ikke lønnstimene)
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  date TEXT NOT NULL,
  hours REAL NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tasktime_task ON task_time(task_id);

CREATE TABLE IF NOT EXISTS winter_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  area_id INTEGER REFERENCES areas(id),
  location_text TEXT,                                -- valgfritt sted når ingen avdeling passer
  size TEXT CHECK (size IN ('liten','middels','stor')),
  priority INTEGER NOT NULL DEFAULT 2,               -- 1 høy, 2 middels, 3 lav
  photo_ids TEXT,
  status TEXT NOT NULL DEFAULT 'forslag' CHECK (status IN ('forslag','godkjent','planlagt','ferdig','avvist')),
  suggested_by INTEGER REFERENCES users(id),
  decided_by INTEGER REFERENCES users(id),
  decided_note TEXT,
  task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

const { holidayName } = require('./holidays');

function register({ route, db, bad, HttpError, isManager, audit, today, calc, f2, isoWeek, weekMonday, hooks = {} }) {
  const { str, numOrNull, fileExists } = f2;
  const isAdmin = (u) => u.role === 'admin';
  const ids = (v) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const userExists = (id) => db.prepare('SELECT id FROM users WHERE id = ? AND active = 1').get(id);
  const weekday = (d) => ((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1;
  const weekDates = (w) => { const m = weekMonday(w); return Array.from({ length: 7 }, (_, i) => calc.addDays(m, i)); };
  const hoursOf = (s, e) => { const [a, b] = [s, e].map((x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3))); return Math.round((((b - a + 1440) % 1440) / 60) * 100) / 100; };

  // ---------- Vakter ----------
  // Én dag for én person: endring > ferie/fravær > ukemal.
  const shiftFor = (userId, date) => {
    const o = db.prepare('SELECT * FROM shifts WHERE user_id = ? AND date = ?').get(userId, date);
    const abs = db.prepare("SELECT type FROM absences WHERE user_id = ? AND status = 'approved' AND date_from <= ? AND date_to >= ?").get(userId, date, date);
    if (o) return o.off ? { off: true, absence: abs ? abs.type : null, override: true, note: o.note } : { start: o.start, end: o.end, override: true, note: o.note, absence: abs ? abs.type : null };
    if (abs) return { off: true, absence: abs.type };
    const t = db.prepare(`SELECT start, end FROM shift_templates WHERE user_id = ? AND weekday = ?
      AND (valid_from IS NULL OR valid_from <= ?) AND (valid_to IS NULL OR valid_to >= ?) ORDER BY id DESC LIMIT 1`).get(userId, weekday(date), date, date);
    return t ? { start: t.start, end: t.end, template: true } : null;
  };
  const activeUsers = () => db.prepare("SELECT id, name, companies FROM users WHERE active = 1 ORDER BY name").all();

  route('GET', '/api/plan/week', async (ctx) => {
    const w = RE_W.test(ctx.query.week || '') ? ctx.query.week : isoWeek(today());
    materializeSeries(w);
    const dates = weekDates(w);
    const mgr = isManager(ctx.user);
    const users = activeUsers().filter((u) => mgr || u.id === ctx.user.id);
    const shifts = users.map((u) => ({ user_id: u.id, name: u.name, days: dates.map((d) => shiftFor(u.id, d)) }));
    const tasks = taskList({ dates, week: w, user: ctx.user, all: mgr });
    return { week: w, dates, holidays: dates.map(holidayName), shifts, tasks, prev: isoWeek(calc.addDays(dates[0], -7)), next: isoWeek(calc.addDays(dates[0], 7)), today: today() };
  });

  // Vakter fra ukemalen som faller på helligdager (ikke bevisst satt). Leder avgjør hver av dem manuelt.
  const holidayShifts = (from, days = 120) => {
    const out = [];
    const users = activeUsers();
    for (let i = 0; i <= days; i++) {
      const d = calc.addDays(from, i);
      const name = holidayName(d);
      if (!name) continue;
      for (const u of users) {
        const s = shiftFor(u.id, d);
        if (s && !s.off && s.template) out.push({ date: d, holiday: name, user_id: u.id, name: u.name, week: isoWeek(d) });
      }
    }
    return out;
  };

  // Mine vakter framover: én liste for den innloggede, uten å bla uke for uke.
  route('GET', '/api/plan/mine', async (ctx) => {
    const n = Math.min(26, Math.max(1, Number(ctx.query.weeks) || 8));
    const t0 = today();
    const start = weekMonday(isoWeek(t0));
    const weeks = [];
    for (let k = 0; k < n; k++) {
      const w = isoWeek(calc.addDays(start, k * 7));
      materializeSeries(w);
      const dates = weekDates(w);
      const tasks = taskList({ dates, week: w, user: ctx.user, all: false }).filter((tk) => tk.assignees.some((a) => a.user_id === ctx.user.id));
      const days = dates.map((d) => ({ date: d, holiday: holidayName(d), shift: shiftFor(ctx.user.id, d),
        tasks: tasks.filter((tk) => tk.date === d && !tk.done_at).map((tk) => ({ id: tk.id, title: tk.title })) }));
      const hours = days.reduce((a, x) => a + (x.shift && !x.shift.off && x.shift.start ? hoursOf(x.shift.start, x.shift.end) : 0), 0);
      weeks.push({ week: w, dates, days, hours: Math.round(hours * 10) / 10,
        week_tasks: tasks.filter((tk) => !tk.date && !tk.done_at).map((tk) => ({ id: tk.id, title: tk.title })) });
    }
    return { today: t0, weeks };
  });

  // Hvem jobber en gitt dag (synlig for alle).
  route('GET', '/api/plan/day', async (ctx) => {
    const d = RE_D.test(ctx.query.date || '') ? ctx.query.date : today();
    materializeSeries(isoWeek(d));
    const who = activeUsers().map((u) => ({ user_id: u.id, name: u.name, shift: shiftFor(u.id, d) })).filter((x) => x.shift && !x.shift.off);
    const mine = shiftFor(ctx.user.id, d);
    const tasks = taskList({ dates: [d], week: isoWeek(d), user: ctx.user, all: false, mineOnly: true });
    return { date: d, mine, who, tasks };
  });

  route('PUT', '/api/plan/shift', async (ctx) => {
    const b = ctx.body;
    const userId = Number(b.user_id);
    if (!userExists(userId)) throw bad('invalid_user');
    if (!RE_D.test(b.date || '')) throw bad('invalid_date');
    if (b.reset) { db.prepare('DELETE FROM shifts WHERE user_id = ? AND date = ?').run(userId, b.date); return { shift: shiftFor(userId, b.date) }; }
    const off = b.off ? 1 : 0;
    if (!off && (!RE_T.test(b.start || '') || !RE_T.test(b.end || ''))) throw bad('invalid_time');
    db.prepare(`INSERT INTO shifts (user_id, date, off, start, end, note) VALUES (?,?,?,?,?,?)
      ON CONFLICT(user_id, date) DO UPDATE SET off = excluded.off, start = excluded.start, end = excluded.end, note = excluded.note`)
      .run(userId, b.date, off, off ? null : b.start, off ? null : b.end, str(b.note, 200));
    return { shift: shiftFor(userId, b.date) };
  }, { admin: true });

  // Kopier vaktene (slik de ble) fra forrige uke inn som endringer denne uka.
  route('POST', '/api/plan/copy-week', async (ctx) => {
    const w = ctx.body.week;
    if (!RE_W.test(w || '')) throw bad('invalid_week');
    const dates = weekDates(w);
    let n = 0;
    db.exec('BEGIN');
    try {
      for (const u of activeUsers()) {
        dates.forEach((d) => {
          const prev = shiftFor(u.id, calc.addDays(d, -7));
          const cur = shiftFor(u.id, d);
          const same = (!prev && !cur) || (prev && cur && !!prev.off === !!cur.off && prev.start === cur.start && prev.end === cur.end);
          if (same) return;
          if (!prev || prev.off) db.prepare(`INSERT INTO shifts (user_id, date, off) VALUES (?,?,1) ON CONFLICT(user_id, date) DO UPDATE SET off = 1, start = NULL, end = NULL`).run(u.id, d);
          else db.prepare(`INSERT INTO shifts (user_id, date, off, start, end) VALUES (?,?,0,?,?) ON CONFLICT(user_id, date) DO UPDATE SET off = 0, start = excluded.start, end = excluded.end`).run(u.id, d, prev.start, prev.end);
          n++;
        });
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return { changed: n };
  }, { admin: true });

  route('GET', '/api/plan/templates', async () => ({
    users: activeUsers().map((u) => ({ ...u, rows: db.prepare('SELECT * FROM shift_templates WHERE user_id = ? ORDER BY weekday').all(u.id) })),
  }), { admin: true });

  // Erstatter malen til én person: rows = [{weekday, start, end}], felles gyldighetsperiode.
  route('PUT', '/api/plan/templates/:userId', async (ctx) => {
    const userId = Number(ctx.params.userId);
    if (!userExists(userId)) throw bad('invalid_user');
    const b = ctx.body;
    const from = b.valid_from && RE_D.test(b.valid_from) ? b.valid_from : null;
    const to = b.valid_to && RE_D.test(b.valid_to) ? b.valid_to : null;
    const rows = Array.isArray(b.rows) ? b.rows : [];
    for (const r of rows) if (!(r.weekday >= 1 && r.weekday <= 7) || !RE_T.test(r.start || '') || !RE_T.test(r.end || '')) throw bad('invalid_time');
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM shift_templates WHERE user_id = ?').run(userId);
      for (const r of rows) db.prepare('INSERT INTO shift_templates (user_id, weekday, start, end, valid_from, valid_to) VALUES (?,?,?,?,?,?)').run(userId, r.weekday, r.start, r.end, from, to);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return { ok: true };
  }, { admin: true });

  // ---------- Oppgaver ----------
  const photos = (v) => [...new Set((Array.isArray(v) ? v : []).map(Number).filter(fileExists))].slice(0, 20);
  const parsePhotos = (s) => { try { return JSON.parse(s || '[]'); } catch { return []; } };
  const taskOut = (t) => {
    const assignees = db.prepare('SELECT a.user_id, u.name FROM task_assignees a JOIN users u ON u.id = a.user_id WHERE a.task_id = ? ORDER BY u.name').all(t.id);
    const time = db.prepare('SELECT COALESCE(SUM(hours),0) h, COUNT(DISTINCT date) d FROM task_time WHERE task_id = ?').get(t.id);
    const hb = t.handbook_id ? db.prepare('SELECT id, title, kind FROM handbook_nodes WHERE id = ?').get(t.handbook_id) : null;
    return { ...t, photo_ids: parsePhotos(t.photo_ids), assignees, logged_hours: time.h, logged_days: time.d, handbook: hb || null };
  };
  const taskList = ({ dates, week, user, all, mineOnly }) => {
    const rows = db.prepare(`SELECT * FROM tasks WHERE date IN (${dates.map(() => '?').join(',')}) OR week = ? ORDER BY COALESCE(date, '0'), id`).all(...dates, week).map(taskOut);
    if (all && !mineOnly) return rows;
    // Ansatte ser egne oppgaver og ledige oppgaver.
    return rows.filter((t) => !t.assignees.length || t.assignees.some((a) => a.user_id === user.id));
  };
  const canSee = (t, user) => isManager(user) || !t.assignees.length || t.assignees.some((a) => a.user_id === user.id);
  const getTask = (id) => { const t = db.prepare('SELECT * FROM tasks WHERE id = ?').get(Number(id)); return t ? taskOut(t) : null; };
  const setAssignees = (taskId, userIds) => {
    db.prepare('DELETE FROM task_assignees WHERE task_id = ?').run(taskId);
    for (const u of userIds) if (userExists(u)) db.prepare('INSERT OR IGNORE INTO task_assignees (task_id, user_id) VALUES (?,?)').run(taskId, u);
  };
  const handbookOk = (id) => !id || db.prepare('SELECT id FROM handbook_nodes WHERE id = ?').get(Number(id));

  // Faste oppgaver legges inn som vanlige oppgaver for uka som vises.
  const materializeSeries = (w) => {
    const dates = weekDates(w);
    const series = db.prepare('SELECT * FROM task_series WHERE active = 1 AND start_date <= ? AND (end_date IS NULL OR end_date >= ?)').all(dates[6], dates[0]);
    for (const s of series) {
      const days = String(s.weekdays).split(',').map(Number);
      const startMon = weekMonday(isoWeek(s.start_date));
      for (const d of dates) {
        if (d < s.start_date || (s.end_date && d > s.end_date) || !days.includes(weekday(d))) continue;
        const weeksSince = Math.round((Date.parse(weekMonday(isoWeek(d))) - Date.parse(startMon)) / (7 * 86400000));
        if (weeksSince % (s.every_weeks || 1) !== 0) continue;
        const r = db.prepare('INSERT OR IGNORE INTO tasks (title, notes, date, estimate_hours, handbook_id, series_id, created_by, photo_ids) VALUES (?,?,?,?,?,?,?,?)')
          .run(s.title, s.notes, d, s.estimate_hours, s.handbook_id, s.id, s.created_by, s.photo_ids || '[]');
        if (r.changes) setAssignees(Number(r.lastInsertRowid), JSON.parse(s.user_ids || '[]'));
      }
    }
  };

  const taskFields = (b) => {
    const title = str(b.title, 200);
    if (!title) throw bad('invalid_name');
    const date = b.date && RE_D.test(b.date) ? b.date : null;
    const week = !date && b.week && RE_W.test(b.week) ? b.week : null;
    if (!date && !week) throw bad('invalid_date');
    if (!handbookOk(b.handbook_id)) throw bad('invalid_handbook');
    const est = numOrNull(b.estimate_hours);
    if (est != null && (est < 0 || est > 2000)) throw bad('invalid_number');
    return { title, notes: str(b.notes, 2000), date, week, est, handbook: b.handbook_id ? Number(b.handbook_id) : null };
  };

  route('POST', '/api/tasks', async (ctx) => {
    const b = ctx.body;
    const f = taskFields(b);
    const admin = isAdmin(ctx.user);
    // Ansatte kan legge til egne oppgaver (bare på seg selv).
    const assignees = admin ? ids(b.user_ids) : [ctx.user.id];
    if (b.repeat && admin) {
      const days = ids(b.repeat.weekdays).filter((d) => d >= 1 && d <= 7);
      if (!days.length) throw bad('invalid_repeat');
      const start = f.date || weekMonday(f.week);
      const r = db.prepare(`INSERT INTO task_series (title, notes, weekdays, every_weeks, start_date, end_date, user_ids, estimate_hours, handbook_id, created_by, photo_ids) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
        .run(f.title, f.notes, days.join(','), Math.min(8, Math.max(1, Number(b.repeat.every_weeks) || 1)), start,
          b.repeat.end_date && RE_D.test(b.repeat.end_date) ? b.repeat.end_date : null, JSON.stringify(assignees), f.est, f.handbook, ctx.user.id, JSON.stringify(photos(b.photo_ids)));
      materializeSeries(isoWeek(start));
      return { series_id: Number(r.lastInsertRowid) };
    }
    // Bilder fra vinterlista følger med når gjøremålet planlegges.
    let ph = photos(b.photo_ids);
    if (admin && b.winter_id && !ph.length) { const w = db.prepare('SELECT photo_ids FROM winter_items WHERE id = ?').get(Number(b.winter_id)); if (w) ph = photos(parsePhotos(w.photo_ids)); }
    const r = db.prepare('INSERT INTO tasks (title, notes, date, week, estimate_hours, handbook_id, own, created_by, winter_id, photo_ids) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(f.title, f.notes, f.date, f.week, f.est, f.handbook, admin ? 0 : 1, ctx.user.id, admin && b.winter_id ? Number(b.winter_id) : null, JSON.stringify(ph));
    const id = Number(r.lastInsertRowid);
    setAssignees(id, assignees);
    if (admin && b.winter_id) db.prepare("UPDATE winter_items SET status = 'planlagt', task_id = ?, updated_at = datetime('now') WHERE id = ?").run(id, Number(b.winter_id));
    return { task: getTask(id) };
  });

  route('GET', '/api/tasks/:id', async (ctx) => {
    const t = getTask(ctx.params.id);
    if (!t || !canSee(t, ctx.user)) throw new HttpError(404, 'not_found');
    t.time = db.prepare('SELECT tt.date, tt.hours, u.name FROM task_time tt JOIN users u ON u.id = tt.user_id WHERE tt.task_id = ? ORDER BY tt.date, tt.id').all(t.id);
    return { task: t };
  });

  route('PATCH', '/api/tasks/:id', async (ctx) => {
    const t = getTask(ctx.params.id);
    if (!t) throw new HttpError(404, 'not_found');
    const own = t.own && t.created_by === ctx.user.id;
    if (!isAdmin(ctx.user) && !own) throw new HttpError(403, 'forbidden');
    const b = { title: t.title, notes: t.notes, date: t.date, week: t.week, estimate_hours: t.estimate_hours, handbook_id: t.handbook_id, ...ctx.body };
    if (ctx.body.date) b.week = null;
    if (ctx.body.week) b.date = null;
    const f = taskFields(b);
    db.prepare('UPDATE tasks SET title = ?, notes = ?, date = ?, week = ?, estimate_hours = ?, handbook_id = ?, photo_ids = ? WHERE id = ?')
      .run(f.title, f.notes, f.date, f.week, f.est, f.handbook, JSON.stringify(ctx.body.photo_ids !== undefined ? photos(ctx.body.photo_ids) : t.photo_ids), t.id);
    // Endrer admin bildene på en fast oppgave, gjelder det også kommende forekomster.
    if (isAdmin(ctx.user) && t.series_id && ctx.body.photo_ids !== undefined) {
      const ph = JSON.stringify(photos(ctx.body.photo_ids));
      db.prepare('UPDATE task_series SET photo_ids = ? WHERE id = ?').run(ph, t.series_id);
      db.prepare('UPDATE tasks SET photo_ids = ? WHERE series_id = ? AND date > ? AND done_at IS NULL').run(ph, t.series_id, t.date || today());
    }
    if (isAdmin(ctx.user) && ctx.body.user_ids) setAssignees(t.id, ids(ctx.body.user_ids));
    return { task: getTask(t.id) };
  });

  route('DELETE', '/api/tasks/:id', async (ctx) => {
    const t = getTask(ctx.params.id);
    if (!t) throw new HttpError(404, 'not_found');
    const own = t.own && t.created_by === ctx.user.id;
    if (!isAdmin(ctx.user) && !own) throw new HttpError(403, 'forbidden'); // ansatte kan ikke slette admins oppgaver
    if (ctx.query.series === '1' && t.series_id && isAdmin(ctx.user)) {
      db.prepare('UPDATE task_series SET active = 0 WHERE id = ?').run(t.series_id);
      db.prepare('DELETE FROM tasks WHERE series_id = ? AND date >= ? AND done_at IS NULL').run(t.series_id, today());
    } else { if (t.maint_id && hooks.taskDeleted) hooks.taskDeleted(t); db.prepare('DELETE FROM tasks WHERE id = ?').run(t.id); }
    if (t.winter_id) db.prepare("UPDATE winter_items SET status = 'godkjent', task_id = NULL WHERE id = ? AND status = 'planlagt'").run(t.winter_id);
    return { ok: true };
  });

  // Alle som ser oppgaven kan legge til et bilde (f.eks. hvordan det ser ut før/etter).
  route('POST', '/api/tasks/:id/photos', async (ctx) => {
    const t = getTask(ctx.params.id);
    if (!t || !canSee(t, ctx.user)) throw new HttpError(404, 'not_found');
    const add = photos(ctx.body.file_ids || (ctx.body.file_id ? [ctx.body.file_id] : []));
    if (!add.length) throw bad('invalid_file');
    db.prepare('UPDATE tasks SET photo_ids = ? WHERE id = ?').run(JSON.stringify([...new Set([...t.photo_ids, ...add])].slice(0, 30)), t.id);
    return { task: getTask(t.id) };
  });

  // Ta en ledig oppgave, eller kryss av / fjern kryss.
  route('POST', '/api/tasks/:id/take', async (ctx) => {
    const t = getTask(ctx.params.id);
    if (!t || !canSee(t, ctx.user)) throw new HttpError(404, 'not_found');
    db.prepare('INSERT OR IGNORE INTO task_assignees (task_id, user_id) VALUES (?,?)').run(t.id, ctx.user.id);
    return { task: getTask(t.id) };
  });
  route('POST', '/api/tasks/:id/done', async (ctx) => {
    const t = getTask(ctx.params.id);
    if (!t || !canSee(t, ctx.user)) throw new HttpError(404, 'not_found');
    const done = ctx.body.done !== false;
    db.prepare('UPDATE tasks SET done_at = ?, done_by = ? WHERE id = ?').run(done ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null, done ? ctx.user.id : null, t.id);
    if (done && !t.assignees.length) db.prepare('INSERT OR IGNORE INTO task_assignees (task_id, user_id) VALUES (?,?)').run(t.id, ctx.user.id);
    if (t.winter_id) db.prepare("UPDATE winter_items SET status = ?, updated_at = datetime('now') WHERE id = ?").run(done ? 'ferdig' : 'planlagt', t.winter_id);
    if (t.maint_id && hooks.taskDone) hooks.taskDone(t, done, ctx.user);
    return { task: getTask(t.id) };
  });

  // Tid på oppgave: ett trykk legger til timer for i dag.
  route('POST', '/api/tasks/:id/time', async (ctx) => {
    const t = getTask(ctx.params.id);
    if (!t || !canSee(t, ctx.user)) throw new HttpError(404, 'not_found');
    const hours = numOrNull(ctx.body.hours);
    if (hours == null || hours <= 0 || hours > 16) throw bad('invalid_number');
    const d = ctx.body.date && RE_D.test(ctx.body.date) && ctx.body.date <= today() ? ctx.body.date : today();
    db.prepare('INSERT INTO task_time (task_id, user_id, date, hours) VALUES (?,?,?,?)').run(t.id, ctx.user.id, d, hours);
    db.prepare('INSERT OR IGNORE INTO task_assignees (task_id, user_id) VALUES (?,?)').run(t.id, ctx.user.id);
    return { task: getTask(t.id) };
  });
  route('DELETE', '/api/tasks/:id/time', async (ctx) => {
    // Angre siste føring i dag
    const row = db.prepare('SELECT id FROM task_time WHERE task_id = ? AND user_id = ? AND date = ? ORDER BY id DESC LIMIT 1').get(Number(ctx.params.id), ctx.user.id, today());
    if (row) db.prepare('DELETE FROM task_time WHERE id = ?').run(row.id);
    return { task: getTask(ctx.params.id) };
  });

  // Ikke utført: oppgaver før i dag som ikke er krysset av.
  route('GET', '/api/tasks-overdue', async () => {
    const curW = isoWeek(today());
    return { tasks: db.prepare(`SELECT * FROM tasks WHERE done_at IS NULL AND ((date IS NOT NULL AND date < ?) OR (week IS NOT NULL AND week < ?))
      ORDER BY COALESCE(date, week) DESC LIMIT 200`).all(today(), curW).map(taskOut) };
  }, { manager: true });

  // Oppgaver per tittel: forslag når admin skriver, og oversikt over estimat mot brukt tid.
  route('GET', '/api/tasks-titles', async () => ({
    titles: db.prepare('SELECT title, MAX(estimate_hours) est FROM tasks GROUP BY title ORDER BY MAX(id) DESC LIMIT 300').all(),
  }), { admin: true });
  route('GET', '/api/tasks-report', async (ctx) => {
    const from = RE_D.test(ctx.query.from || '') ? ctx.query.from : calc.addDays(today(), -60);
    return { tasks: db.prepare(`SELECT t.* FROM tasks t WHERE EXISTS (SELECT 1 FROM task_time tt WHERE tt.task_id = t.id AND tt.date >= ?)
      ORDER BY t.id DESC LIMIT 300`).all(from).map(taskOut) };
  }, { manager: true });

  // ---------- Vinterlista ----------
  const winterOut = (w) => ({ ...w, photo_ids: JSON.parse(w.photo_ids || '[]') });
  route('GET', '/api/winter', async (ctx) => {
    const rows = db.prepare(`SELECT w.*, u.name AS suggested_by_name, a.name AS area_name, t.date AS task_date, t.week AS task_week
      FROM winter_items w LEFT JOIN users u ON u.id = w.suggested_by LEFT JOIN areas a ON a.id = w.area_id LEFT JOIN tasks t ON t.id = w.task_id
      ORDER BY CASE w.status WHEN 'forslag' THEN 0 WHEN 'godkjent' THEN 1 WHEN 'planlagt' THEN 2 WHEN 'ferdig' THEN 3 ELSE 4 END, w.priority, w.id DESC`).all().map(winterOut);
    // Ansatte ser godkjente/planlagte/ferdige gjøremål og sine egne forslag.
    return { items: isManager(ctx.user) ? rows : rows.filter((r) => ['godkjent', 'planlagt', 'ferdig'].includes(r.status) || r.suggested_by === ctx.user.id) };
  });
  route('POST', '/api/winter', async (ctx) => {
    const b = ctx.body;
    const title = str(b.title, 200);
    if (!title) throw bad('invalid_name');
    if (b.size && !['liten', 'middels', 'stor'].includes(b.size)) throw bad('invalid_size');
    const admin = isAdmin(ctx.user);
    const photos = (Array.isArray(b.photo_ids) ? b.photo_ids : []).map(Number).filter(fileExists);
    const r = db.prepare(`INSERT INTO winter_items (title, description, area_id, location_text, size, priority, photo_ids, status, suggested_by, decided_by) VALUES (?,?,?,?,?,?,?,?,?,?)`)
      .run(title, str(b.description, 2000), b.area_id ? Number(b.area_id) : null, b.area_id ? null : str(b.location_text, 120), b.size || null, [1, 2, 3].includes(Number(b.priority)) ? Number(b.priority) : 2,
        JSON.stringify(photos), admin ? 'godkjent' : 'forslag', ctx.user.id, admin ? ctx.user.id : null);
    return { id: Number(r.lastInsertRowid), status: admin ? 'godkjent' : 'forslag' };
  });
  route('PATCH', '/api/winter/:id', async (ctx) => {
    const w = db.prepare('SELECT * FROM winter_items WHERE id = ?').get(Number(ctx.params.id));
    if (!w) throw new HttpError(404, 'not_found');
    const b = ctx.body;
    const status = b.status ?? w.status;
    if (!['forslag', 'godkjent', 'planlagt', 'ferdig', 'avvist'].includes(status)) throw bad('invalid_status');
    if (b.location_text !== undefined) db.prepare('UPDATE winter_items SET location_text = ? WHERE id = ?').run(str(b.location_text, 120), w.id);
    db.prepare(`UPDATE winter_items SET title = ?, description = ?, area_id = ?, size = ?, priority = ?, status = ?, decided_by = ?, decided_note = ?, updated_at = datetime('now') WHERE id = ?`).run(
      str(b.title ?? w.title, 200), b.description === undefined ? w.description : str(b.description, 2000), b.area_id === undefined ? w.area_id : (b.area_id ? Number(b.area_id) : null),
      b.size === undefined ? w.size : (['liten', 'middels', 'stor'].includes(b.size) ? b.size : null), [1, 2, 3].includes(Number(b.priority)) ? Number(b.priority) : w.priority,
      status, status !== w.status ? ctx.user.id : w.decided_by, b.decided_note === undefined ? w.decided_note : str(b.decided_note, 500), w.id);
    return { ok: true };
  }, { admin: true });
  route('DELETE', '/api/winter/:id', async (ctx) => {
    const w = db.prepare('SELECT * FROM winter_items WHERE id = ?').get(Number(ctx.params.id));
    if (!w) throw new HttpError(404, 'not_found');
    if (!isAdmin(ctx.user) && !(w.suggested_by === ctx.user.id && w.status === 'forslag')) throw new HttpError(403, 'forbidden');
    db.prepare('DELETE FROM winter_items WHERE id = ?').run(w.id);
    return { ok: true };
  });
  // Ikke utført oppgave → vinterlista
  route('POST', '/api/tasks/:id/to-winter', async (ctx) => {
    const t = getTask(ctx.params.id);
    if (!t) throw new HttpError(404, 'not_found');
    const r = db.prepare("INSERT INTO winter_items (title, description, status, suggested_by, decided_by) VALUES (?,?,'godkjent',?,?)").run(t.title, t.notes, ctx.user.id, ctx.user.id);
    db.prepare('DELETE FROM tasks WHERE id = ?').run(t.id);
    return { id: Number(r.lastInsertRowid) };
  }, { admin: true });

  return { shiftFor, hoursOf, taskList, materializeSeries, holidayShifts };
}

module.exports = { SCHEMA5, register };
