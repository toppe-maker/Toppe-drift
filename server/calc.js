// Beregning av timer, overtid, søndags-/helligdagstimer og gjennomsnittsberegning.
// Alle tidspunkt er lokale (Europe/Oslo) strenger 'YYYY-MM-DDTHH:MM'.
// Beregningene er rene funksjoner uten database, så de kan testes isolert.

const { isHoliday } = require('./holidays');

const MS_H = 3600 * 1000;

function parseLocal(s) {
  // Tolker lokal tid som "naiv" UTC for regning med datoer og timer.
  const [d, t = '00:00'] = s.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [hh, mm] = t.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, day, hh, mm || 0));
}

function dateStr(d) {
  return d.toISOString().slice(0, 10);
}

function addDays(dateS, n) {
  const d = parseLocal(dateS);
  d.setUTCDate(d.getUTCDate() + n);
  return dateStr(d);
}

function weekday(dateS) {
  // 1 = mandag ... 7 = søndag
  const w = parseLocal(dateS).getUTCDay();
  return w === 0 ? 7 : w;
}

function weekStart(dateS) {
  return addDays(dateS, 1 - weekday(dateS));
}

function round2(x) {
  return Math.round(x * 100) / 100;
}

// Del en registrering opp i timer per kalenderdag (deles ved midnatt).
function splitEntry(entry) {
  if (!entry.end) return [];
  let a = parseLocal(entry.start);
  const b = parseLocal(entry.end);
  const out = [];
  while (a < b) {
    const nextMidnight = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate() + 1));
    const segEnd = b < nextMidnight ? b : nextMidnight;
    out.push({ date: dateStr(a), hours: (segEnd - a) / MS_H });
    a = segEnd;
  }
  return out;
}

function dailyTotals(entries) {
  const map = new Map();
  for (const e of entries) {
    for (const seg of splitEntry(e)) {
      map.set(seg.date, (map.get(seg.date) || 0) + seg.hours);
    }
  }
  return map;
}

// Standardregel: overtid over 9 timer per dag eller 40 timer per uke.
// Returnerer Map(date -> {hours, ordinary, overtime}).
function standardSplit(daily, opts = {}) {
  const dayLimit = opts.dayLimit ?? 9;
  const weekLimit = opts.weekLimit ?? 40;
  const dates = [...daily.keys()].sort();
  const result = new Map();
  const weekOrdinary = new Map();
  for (const d of dates) {
    const h = daily.get(d);
    const dayOt = Math.max(0, h - dayLimit);
    let ordinary = h - dayOt;
    const wk = weekStart(d);
    const before = weekOrdinary.get(wk) || 0;
    let weekOt = 0;
    if (before + ordinary > weekLimit) {
      weekOt = before + ordinary - Math.max(before, weekLimit);
      ordinary -= weekOt;
    }
    weekOrdinary.set(wk, before + ordinary);
    result.set(d, { hours: h, ordinary, overtime: dayOt + weekOt });
  }
  return result;
}

// Planlagte timer i en periode: plan/5 per hverdag, unntatt helligdager.
function plannedHours(from, to, planPerWeek) {
  if (!from || !to || from > to) return 0;
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    if (weekday(d) <= 5 && !isHoliday(d)) n++;
  }
  return n * (planPerWeek / 5);
}

// Effektiv gjennomsnittsperiode for et år, avgrenset av ansettelsesperioden.
function averagingPeriod(agreement, year) {
  if (!agreement || agreement.type !== 'gjennomsnitt') return null;
  let start = `${year}-${agreement.avg_start || '05-01'}`;
  let end = `${year}-${agreement.avg_end || '10-15'}`;
  if (agreement.employment_start && agreement.employment_start > start) start = agreement.employment_start;
  if (agreement.employment_end && agreement.employment_end < end) end = agreement.employment_end;
  if (start > end) return null;
  return {
    start,
    end,
    planPerWeek: Number(agreement.plan_hours_week || 37.5),
    dayMax: Number(agreement.day_max || 10),
    weekMax: Number(agreement.week_max || 48),
  };
}

function monthBounds(year, month) {
  const m = String(month).padStart(2, '0');
  const from = `${year}-${m}-01`;
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
  return { from, to: addDays(next, -1) };
}

// Månedsrapport for én person i ett selskap.
// entries: alle registreringer for personen i selskapet (helst hele året, for gjennomsnitt).
// agreement: { type: 'standard'|'gjennomsnitt', avg_start, avg_end, plan_hours_week, employment_start, employment_end }
// asOf: dato for "hittil" i gjennomsnittsberegningen (normalt i dag).
function monthReport({ entries, agreement, year, month, asOf }) {
  const { from, to } = monthBounds(year, month);
  const daily = dailyTotals(entries);
  const period = averagingPeriod(agreement, year);

  const inPeriod = (d) => period && d >= period.start && d <= period.end;

  // Standarddager (utenfor eventuell gjennomsnittsperiode) får 9/40-regelen.
  const stdDaily = new Map([...daily].filter(([d]) => !inPeriod(d)));
  const std = standardSplit(stdDaily);

  let hours = 0, ordinary = 0, overtime = 0, sundayHoliday = 0, days = 0, avgHours = 0;
  const warnings = [];
  for (const [d, h] of [...daily].sort()) {
    if (d < from || d > to) continue;
    hours += h;
    days++;
    if (weekday(d) === 7 || isHoliday(d)) sundayHoliday += h;
    if (inPeriod(d)) {
      ordinary += h; // overtid avgjøres ved periodens slutt
      avgHours += h;
      if (h > period.dayMax + 1e-9) warnings.push({ type: 'day_over', date: d, hours: round2(h), limit: period.dayMax });
    } else {
      const s = std.get(d);
      ordinary += s.ordinary;
      overtime += s.overtime;
    }
  }

  let averaging = null;
  if (period) {
    // Ukesgrense i perioden (uker som berører måneden).
    const weekSums = new Map();
    for (const [d, h] of daily) {
      if (!inPeriod(d)) continue;
      const wk = weekStart(d);
      weekSums.set(wk, (weekSums.get(wk) || 0) + h);
    }
    for (const [wk, h] of [...weekSums].sort()) {
      const wkEnd = addDays(wk, 6);
      if (wkEnd < from || wk > to) continue;
      if (h > period.weekMax + 1e-9) warnings.push({ type: 'week_over', week: wk, hours: round2(h), limit: period.weekMax });
    }
    const today = asOf || to;
    const upTo = [today, period.end].sort()[0];
    let workedToDate = 0, workedTotal = 0;
    for (const [d, h] of daily) {
      if (!inPeriod(d)) continue;
      workedTotal += h;
      if (d <= upTo) workedToDate += h;
    }
    const planToDate = upTo >= period.start ? plannedHours(period.start, upTo, period.planPerWeek) : 0;
    const planTotal = plannedHours(period.start, period.end, period.planPerWeek);
    const ended = today >= period.end;
    averaging = {
      periodStart: period.start,
      periodEnd: period.end,
      planPerWeek: period.planPerWeek,
      workedToDate: round2(workedToDate),
      planToDate: round2(planToDate),
      saldo: round2(workedToDate - planToDate),
      planTotal: round2(planTotal),
      ended,
      finalOvertime: ended ? round2(Math.max(0, workedTotal - planTotal)) : null,
      hoursInPeriodThisMonth: round2(avgHours),
    };
  }

  return {
    from,
    to,
    days,
    hours: round2(hours),
    ordinary: round2(ordinary),
    overtime: round2(overtime),
    sundayHoliday: round2(sundayHoliday),
    warnings,
    averaging,
  };
}

module.exports = {
  parseLocal, dateStr, addDays, weekday, weekStart, splitEntry, dailyTotals,
  standardSplit, plannedHours, averagingPeriod, monthBounds, monthReport, round2,
};
