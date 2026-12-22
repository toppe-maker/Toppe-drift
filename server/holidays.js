// Norske helligdager (røde dager) for et gitt år.
// Datoer returneres som 'YYYY-MM-DD'.

function easterSunday(year) {
  // Anonymous Gregorian algorithm (Meeus/Jones/Butcher)
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function fmt(d) {
  return d.toISOString().slice(0, 10);
}

function addDays(d, n) {
  const x = new Date(d.getTime());
  x.setUTCDate(x.getUTCDate() + n);
  return x;
}

const cache = new Map();

function holidays(year) {
  if (cache.has(year)) return cache.get(year);
  const e = easterSunday(year);
  const list = new Map([
    [`${year}-01-01`, 'Første nyttårsdag'],
    [fmt(addDays(e, -3)), 'Skjærtorsdag'],
    [fmt(addDays(e, -2)), 'Langfredag'],
    [fmt(e), 'Første påskedag'],
    [fmt(addDays(e, 1)), 'Andre påskedag'],
    [`${year}-05-01`, 'Arbeidernes dag'],
    [`${year}-05-17`, 'Grunnlovsdag'],
    [fmt(addDays(e, 39)), 'Kristi himmelfartsdag'],
    [fmt(addDays(e, 49)), 'Første pinsedag'],
    [fmt(addDays(e, 50)), 'Andre pinsedag'],
    [`${year}-12-25`, 'Første juledag'],
    [`${year}-12-26`, 'Andre juledag'],
  ]);
  cache.set(year, list);
  return list;
}

function isHoliday(dateStr) {
  const y = Number(dateStr.slice(0, 4));
  return holidays(y).has(dateStr);
}

// Navnet på helligdagen, eller null.
function holidayName(dateStr) {
  return holidays(Number(dateStr.slice(0, 4))).get(dateStr) || null;
}

module.exports = { holidays, isHoliday, holidayName, easterSunday };
