const test = require('node:test');
const assert = require('node:assert/strict');
const calc = require('../server/calc');
const { holidays } = require('../server/holidays');

const e = (start, end) => ({ start, end });

test('helligdager 2027', () => {
  const h = holidays(2027);
  assert.ok(h.has('2027-03-28')); // 1. påskedag 2027
  assert.ok(h.has('2027-03-26')); // langfredag
  assert.ok(h.has('2027-05-06')); // Kristi himmelfart
  assert.ok(h.has('2027-05-17'));
  assert.ok(h.has('2027-05-16')); // 1. pinsedag
});

test('deler registrering ved midnatt', () => {
  const s = calc.splitEntry(e('2027-06-01T22:00', '2027-06-02T02:30'));
  assert.deepEqual(s, [{ date: '2027-06-01', hours: 2 }, { date: '2027-06-02', hours: 2.5 }]);
});

test('standard: overtid over 9 timer per dag', () => {
  const r = calc.monthReport({ entries: [e('2027-03-01T07:00', '2027-03-01T18:00')], agreement: { type: 'standard' }, year: 2027, month: 3 });
  assert.equal(r.hours, 11);
  assert.equal(r.ordinary, 9);
  assert.equal(r.overtime, 2);
});

test('standard: overtid over 40 timer per uke', () => {
  // Man–fre 8,5 t = 42,5 t. Ingen dag over 9, men 2,5 t over 40 i uka (fredag).
  const entries = ['01', '02', '03', '04', '05'].map((d) => e(`2027-03-${d}T07:00`, `2027-03-${d}T15:30`));
  const r = calc.monthReport({ entries, agreement: { type: 'standard' }, year: 2027, month: 3 });
  assert.equal(r.hours, 42.5);
  assert.equal(r.overtime, 2.5);
  assert.equal(r.ordinary, 40);
});

test('standard: dag- og ukeovertid telles ikke dobbelt', () => {
  // 5 dager à 10 t = 50 t. Dagovertid 5 x 1 = 5. Ordinære 45 -> 5 over 40. Totalt 10 overtid.
  const entries = ['01', '02', '03', '04', '05'].map((d) => e(`2027-03-${d}T06:00`, `2027-03-${d}T16:00`));
  const r = calc.monthReport({ entries, agreement: { type: 'standard' }, year: 2027, month: 3 });
  assert.equal(r.overtime, 10);
  assert.equal(r.ordinary, 40);
});

test('søndags- og helligdagstimer', () => {
  const entries = [e('2027-03-07T10:00', '2027-03-07T14:00'), e('2027-03-26T08:00', '2027-03-26T10:00')]; // søndag + langfredag
  const r = calc.monthReport({ entries, agreement: { type: 'standard' }, year: 2027, month: 3 });
  assert.equal(r.sundayHoliday, 6);
});

test('gjennomsnitt: ingen løpende overtid, varsel over 10 t/dag og 48 t/uke', () => {
  const agreement = { type: 'gjennomsnitt', avg_start: '05-01', avg_end: '10-15', plan_hours_week: 37.5 };
  // Uke 23 2027: man 7. juni. 6 dager à 9 t = 54 t, og én dag 11 t.
  const entries = ['07', '08', '09', '10', '11', '12'].map((d) => e(`2027-06-${d}T06:00`, `2027-06-${d}T15:00`));
  entries.push(e('2027-06-14T06:00', '2027-06-14T17:00'));
  const r = calc.monthReport({ entries, agreement, year: 2027, month: 6, asOf: '2027-06-30' });
  assert.equal(r.overtime, 0);
  assert.equal(r.hours, 65);
  assert.ok(r.warnings.some((w) => w.type === 'day_over' && w.date === '2027-06-14'));
  assert.ok(r.warnings.some((w) => w.type === 'week_over' && w.week === '2027-06-07'));
  assert.equal(r.averaging.ended, false);
  assert.equal(r.averaging.finalOvertime, null);
});

test('gjennomsnitt: plan og overtid ved periodeslutt', () => {
  const agreement = { type: 'gjennomsnitt', avg_start: '05-01', avg_end: '05-31', plan_hours_week: 37.5 };
  // Mai 2027: hverdager = 21, minus 1. mai (lør), 6. mai (Kr.h. tors), 17. mai (man) -> 19 hverdager à 7,5 = 142,5 t plan.
  assert.equal(calc.plannedHours('2027-05-01', '2027-05-31', 37.5), 142.5);
  const entries = [];
  for (let d = 1; d <= 31; d++) {
    const ds = `2027-05-${String(d).padStart(2, '0')}`;
    if (calc.weekday(ds) <= 5) entries.push(e(`${ds}T07:00`, `${ds}T15:00`)); // 8 t alle hverdager (21 dager)
  }
  const r = calc.monthReport({ entries, agreement, year: 2027, month: 5, asOf: '2027-06-01' });
  assert.equal(r.hours, 168);
  assert.equal(r.averaging.ended, true);
  assert.equal(r.averaging.finalOvertime, 25.5); // 168 - 142,5
  assert.equal(r.averaging.saldo, 25.5);
});

test('gjennomsnitt: timer utenfor perioden følger standardregel', () => {
  const agreement = { type: 'gjennomsnitt', avg_start: '05-01', avg_end: '10-15', plan_hours_week: 37.5 };
  const r = calc.monthReport({ entries: [e('2027-04-12T06:00', '2027-04-12T17:00')], agreement, year: 2027, month: 4, asOf: '2027-04-30' });
  assert.equal(r.overtime, 2);
});

test('gjennomsnitt avgrenses av ansettelsesperioden', () => {
  const p = calc.averagingPeriod({ type: 'gjennomsnitt', avg_start: '05-01', avg_end: '10-15', employment_start: '2027-06-01', employment_end: '2027-08-31' }, 2027);
  assert.deepEqual([p.start, p.end], ['2027-06-01', '2027-08-31']);
});
