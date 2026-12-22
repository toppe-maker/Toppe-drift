// Ukeoversikt for leder: hvem som jobber, hva som skjer dag for dag, hva som venter på godkjenning,
// og status for opplæring. Samler data fra arbeidsplan, varemottak, ordre, vedlikehold og skjema.
const RE_W = /^\d{4}-W\d{2}$/;
const { holidayName } = require('./holidays');

function register({ route, db, bad, today, calc, isoWeek, weekMonday, plan }) {
  const parse = (s) => { try { return JSON.parse(s || '[]'); } catch { return []; } };

  route('GET', '/api/dashboard', async (ctx) => {
    const w = ctx.query.week || isoWeek(today());
    if (!RE_W.test(w)) throw bad('invalid_week');
    const mon = weekMonday(w);
    const dates = Array.from({ length: 7 }, (_, i) => calc.addDays(mon, i));
    const sun = dates[6];
    const t0 = today();
    plan.materializeSeries(w);

    // ----- Hvem jobber -----
    const users = db.prepare("SELECT id, name, companies, role FROM users WHERE active = 1 ORDER BY name").all();
    const people = users.map((u) => {
      const days = dates.map((d) => plan.shiftFor(u.id, d));
      const hours = days.reduce((a, s) => a + (s && !s.off && s.start ? plan.hoursOf(s.start, s.end) : 0), 0);
      return { user_id: u.id, name: u.name, role: u.role, companies: u.companies.split(',').filter(Boolean), days, hours: Math.round(hours * 10) / 10 };
    });
    const working = people.filter((p) => p.days.some((s) => s && (s.start || s.absence)));
    const perDay = dates.map((_, i) => people.filter((p) => p.days[i] && !p.days[i].off && p.days[i].start).length);

    // ----- Dag for dag -----
    const events = [];
    const add = (date, type, title, extra = {}) => events.push({ date, type, title, ...extra });
    const tasks = plan.taskList({ dates, week: w, user: ctx.user, all: true });
    for (const tk of tasks) add(tk.date || null, tk.maint_id ? 'maint' : 'task', tk.title,
      { id: tk.id, done: !!tk.done_at, who: tk.assignees.map((a) => a.name), link: `#/oppgave?id=${tk.id}` });
    // Vedlikehold og frister som forfaller denne uka (eller er på etterskudd) uten oppgave i planen ennå
    const maint = db.prepare(`SELECT m.id, m.title, m.next_due, m.open_task_id, m.external, m.vendor, u.name AS responsible FROM maint_items m
      LEFT JOIN users u ON u.id = m.responsible_id WHERE m.active = 1 AND m.next_due IS NOT NULL AND m.next_due <= ? ORDER BY m.next_due`).all(sun);
    for (const m of maint) {
      if (m.open_task_id && tasks.some((tk) => tk.id === m.open_task_id)) continue;
      const overdue = m.next_due < mon;
      add(overdue ? mon : m.next_due, 'maint_due', m.title, { id: m.id, overdue, due: m.next_due, who: [m.responsible || (m.external ? m.vendor : null)].filter(Boolean), link: `#/vedlikehold/vis?id=${m.id}` });
    }
    const delivs = db.prepare(`SELECT id, title, order_no, expected_date, status FROM deliveries
      WHERE status = 'ventet' AND expected_date BETWEEN ? AND ? ORDER BY expected_date`).all(mon, sun);
    for (const d of delivs) add(d.expected_date, 'delivery', d.title || `LOG ${d.order_no}`, { id: d.id, link: `#/mottak/vis?id=${d.id}` });
    const orders = db.prepare(`SELECT o.id, o.delivery_date, o.status, c.name FROM orders o JOIN customers c ON c.id = o.customer_id
      WHERE o.status != 'kansellert' AND o.delivery_date BETWEEN ? AND ? ORDER BY o.delivery_date`).all(mon, sun);
    for (const o of orders) add(o.delivery_date, 'order', o.name, { id: o.id, done: o.status === 'sendt' || o.status === 'pakket', status: o.status, link: `#/ordre?id=${o.id}` });
    const abs = db.prepare(`SELECT a.*, u.name FROM absences a JOIN users u ON u.id = a.user_id
      WHERE a.status != 'rejected' AND a.date_from <= ? AND a.date_to >= ? ORDER BY a.date_from`).all(sun, mon);
    for (const a of abs) add(a.date_from < mon ? mon : a.date_from, 'absence', a.name, { kind: a.type, from: a.date_from, to: a.date_to, pending: a.status === 'requested' });

    const days = dates.map((d) => ({ date: d, items: events.filter((e) => e.date === d) }));
    const weekItems = events.filter((e) => !e.date);

    // ----- Venter på deg -----
    const n = (sql, ...a) => db.prepare(sql).get(...a).n;
    const hs = plan.holidayShifts(t0);
    const attention = [
      ['hours', n("SELECT COUNT(*) n FROM time_entries WHERE status = 'pending' AND end IS NOT NULL"), '#/admin/godkjenning'],
      ['absence', n("SELECT COUNT(*) n FROM absences WHERE status = 'requested'"), '#/admin/fravaer'],
      ['avvik', n("SELECT COUNT(*) n FROM form_submissions WHERE status IN ('apen','under_arbeid')"), '#/admin/innsendinger?kind=avvik'],
      ['mottak_avvik', n("SELECT COUNT(*) n FROM deliveries WHERE status = 'avvik'"), '#/mottak'],
      ['winter', n("SELECT COUNT(*) n FROM winter_items WHERE status = 'forslag'"), '#/vinter'],
      ['sja', n("SELECT COUNT(*) n FROM sja WHERE is_template = 0 AND status = 'utkast' AND date <= ?", t0), '#/sja'],
      ['holiday_shifts', hs.length, hs.length ? `#/plan?week=${hs[0].week}` : '#/plan'],
      ['overdue', maint.filter((m) => m.next_due < t0 && !(m.open_task_id && tasks.some((tk) => tk.id === m.open_task_id && tk.done_at))).length, '#/vedlikehold'],
    ].map(([key, count, link]) => ({ key, count, link })).filter((x) => x.count > 0);

    // ----- Opplæring -----
    const tpls = db.prepare("SELECT id, title_no, title_en, title_uk, valid_months FROM form_templates WHERE kind = 'opplaering' AND active = 1 ORDER BY sort, id").all();
    const staff = users;
    const subs = db.prepare(`SELECT s.subject_user_id AS uid, s.template_id AS tid, MAX(s.created_at) AS last FROM form_submissions s
      JOIN form_templates t ON t.id = s.template_id WHERE t.kind = 'opplaering' AND s.subject_user_id IS NOT NULL GROUP BY s.subject_user_id, s.template_id`).all();
    const soon = calc.addDays(t0, 60);
    const training = tpls.map((tp) => {
      const done = [], expiring = [], missing = [];
      for (const u of staff) {
        const s = subs.find((x) => x.uid === u.id && x.tid === tp.id);
        if (!s) { missing.push(u.name); continue; }
        let exp = null;
        if (tp.valid_months) { const d = new Date(s.last.slice(0, 10)); d.setMonth(d.getMonth() + tp.valid_months); exp = d.toISOString().slice(0, 10); }
        if (exp && exp < t0) missing.push(u.name);
        else { done.push(u.name); if (exp && exp <= soon) expiring.push({ name: u.name, expires: exp }); }
      }
      return { template_id: tp.id, title_no: tp.title_no, title_en: tp.title_en, title_uk: tp.title_uk, done, missing, expiring, total: staff.length };
    });

    return {
      week: w, dates, holidays: dates.map(holidayName), today: t0, prev: isoWeek(calc.addDays(mon, -7)), next: isoWeek(calc.addDays(mon, 7)),
      people: working, not_planned: people.filter((p) => !working.includes(p) && p.role !== 'plukker').map((p) => p.name), per_day: perDay,
      days, week_items: weekItems, attention, training,
      totals: { tasks_open: tasks.filter((x) => !x.done_at).length, tasks_done: tasks.filter((x) => x.done_at).length, deliveries: delivs.length, orders: orders.length },
    };
  }, { manager: true });
}

module.exports = { register };
