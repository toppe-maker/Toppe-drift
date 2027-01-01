// Avsjekk av timeføring: dager der en ansatt har vakt i arbeidsplanen, men ikke har ført timer.
// Brukes i ukeoversikten (leder) og som påminnelse på Hjem for den ansatte.
const CHECK_FROM_DEFAULT = '2027-01-04'; // appen tas i bruk for timeføring

function register({ route, db, today, calc, plan }) {
  const from0 = () => (db.prepare("SELECT value FROM settings WHERE key = 'hours_check_from'").get() || {}).value || CHECK_FROM_DEFAULT;
  // Dager fra og med `from` til og med i går (i dag teller ikke før dagen er omme).
  const missingFor = (u, days = 14) => {
    const t0 = today();
    let from = calc.addDays(t0, -days);
    if (from < from0()) from = from0();
    const out = [];
    for (let d = from; d < t0; d = calc.addDays(d, 1)) {
      const s = plan.shiftFor(u.id, d);
      if (!s || s.off || !s.start) continue;                     // fri, fravær eller ingen vakt
      const pend = db.prepare("SELECT 1 FROM absences WHERE user_id = ? AND status != 'rejected' AND date_from <= ? AND date_to >= ?").get(u.id, d, d);
      if (pend) continue;                                        // søkt fravær teller også
      const has = db.prepare('SELECT 1 FROM time_entries WHERE user_id = ? AND substr(start, 1, 10) = ?').get(u.id, d);
      if (!has) out.push({ date: d, start: s.start, end: s.end });
    }
    return out;
  };
  const staff = () => db.prepare("SELECT id, name, role, companies FROM users WHERE active = 1 ORDER BY name").all();
  const all = (days) => staff().map((u) => ({ user_id: u.id, name: u.name, days: missingFor(u, days) })).filter((x) => x.days.length);

  route('GET', '/api/hours-missing', async (ctx) => {
    const days = Math.min(62, Math.max(1, Number(ctx.query.days) || 14));
    return { from: from0(), users: all(days) };
  }, { manager: true });
  route('GET', '/api/hours-missing/me', async (ctx) => ({ days: missingFor({ id: ctx.user.id }, 14) }));

  return { count: (days = 14) => all(days).reduce((a, x) => a + x.days.length, 0) };
}

module.exports = { register };
