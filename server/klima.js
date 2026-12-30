// Klimadata fra HortiMaX (sendt inn av statussjekken): målinger per avdeling og ute, og døgnverdier (min/maks/lyssum) når HortiMaX viser dem.
const SCHEMA11 = `
CREATE TABLE IF NOT EXISTS climate_readings (
  id INTEGER PRIMARY KEY,
  site TEXT NOT NULL,              -- 'toppe' (Toppe Gartneri) | 'baergen'
  area TEXT NOT NULL,              -- 'Avd. 1' … eller 'Ute'
  ts TEXT NOT NULL,                -- ÅÅÅÅ-MM-DD HH:MM, norsk tid
  temp REAL, rh REAL, radiation REAL,
  UNIQUE(site, area, ts)
);
CREATE TABLE IF NOT EXISTS climate_daily (
  site TEXT NOT NULL, area TEXT NOT NULL, date TEXT NOT NULL,
  temp_min REAL, temp_max REAL, radiation_sum REAL,
  PRIMARY KEY (site, area, date)
);
`;
const RE_TS = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/;
const RE_D = /^\d{4}-\d{2}-\d{2}$/;
const SITES = ['toppe', 'baergen'];

function register({ route, db, bad, keyFromHeaderScope }) {
  const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  const area = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  route('POST', '/api/integration/climate', async (ctx) => {
    keyFromHeaderScope(ctx, 'climate');
    const b = ctx.body || {};
    let readings = 0, daily = 0;
    db.exec('BEGIN');
    try {
      for (const r of (Array.isArray(b.readings) ? b.readings : []).slice(0, 500)) {
        if (!SITES.includes(r.site) || !area(r.area) || !RE_TS.test(r.ts || '')) throw bad('invalid_reading');
        db.prepare(`INSERT INTO climate_readings (site, area, ts, temp, rh, radiation) VALUES (?,?,?,?,?,?)
          ON CONFLICT(site, area, ts) DO UPDATE SET temp = excluded.temp, rh = excluded.rh, radiation = excluded.radiation`)
          .run(r.site, area(r.area), r.ts.slice(0, 16).replace('T', ' '), num(r.temp), num(r.rh), num(r.radiation));
        readings++;
      }
      for (const r of (Array.isArray(b.daily) ? b.daily : []).slice(0, 200)) {
        if (!SITES.includes(r.site) || !area(r.area) || !RE_D.test(r.date || '')) throw bad('invalid_reading');
        db.prepare(`INSERT INTO climate_daily (site, area, date, temp_min, temp_max, radiation_sum) VALUES (?,?,?,?,?,?)
          ON CONFLICT(site, area, date) DO UPDATE SET temp_min = COALESCE(excluded.temp_min, temp_min), temp_max = COALESCE(excluded.temp_max, temp_max),
          radiation_sum = COALESCE(excluded.radiation_sum, radiation_sum)`)
          .run(r.site, area(r.area), r.date, num(r.temp_min), num(r.temp_max), num(r.radiation_sum));
        daily++;
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return { readings, daily };
  }, { auth: false });

  // Sammendrag for en periode: kaldeste/varmeste per avdeling og ute, og samlet lyssum.
  // Døgnverdier fra HortiMaX brukes når de finnes; ellers målingene (da står antall målinger med).
  const summary = (from, to) => SITES.map((site) => {
    const areas = db.prepare(`SELECT DISTINCT area FROM (SELECT area FROM climate_readings WHERE site = ? AND substr(ts,1,10) BETWEEN ? AND ?
      UNION SELECT area FROM climate_daily WHERE site = ? AND date BETWEEN ? AND ?)`).all(site, from, to, site, from, to).map((r) => r.area);
    const rows = areas.map((a) => {
      const rd = db.prepare(`SELECT temp, ts FROM climate_readings WHERE site = ? AND area = ? AND substr(ts,1,10) BETWEEN ? AND ? AND temp IS NOT NULL`).all(site, a, from, to);
      const dl = db.prepare('SELECT * FROM climate_daily WHERE site = ? AND area = ? AND date BETWEEN ? AND ?').all(site, a, from, to);
      let min = null, max = null, minAt = null, maxAt = null;
      const take = (v, at) => { if (v == null) return; if (min == null || v < min) { min = v; minAt = at; } if (max == null || v > max) { max = v; maxAt = at; } };
      for (const d of dl) { if (d.temp_min != null && (min == null || d.temp_min < min)) { min = d.temp_min; minAt = d.date; } if (d.temp_max != null && (max == null || d.temp_max > max)) { max = d.temp_max; maxAt = d.date; } }
      for (const r of rd) take(r.temp, r.ts);
      return { area: a, min, max, min_at: minAt, max_at: maxAt, readings: rd.length, daily_days: dl.filter((d) => d.temp_min != null || d.temp_max != null).length };
    }).sort((x, y) => (x.area === 'Ute') - (y.area === 'Ute') || x.area.localeCompare(y.area, 'nb', { numeric: true }));
    const rad = db.prepare('SELECT SUM(radiation_sum) s, COUNT(radiation_sum) n FROM climate_daily WHERE site = ? AND date BETWEEN ? AND ? AND radiation_sum IS NOT NULL').get(site, from, to);
    const last = db.prepare('SELECT MAX(ts) t FROM climate_readings WHERE site = ?').get(site).t;
    return { site, areas: rows, radiation_sum: rad.n ? Math.round(rad.s * 10) / 10 : null, radiation_days: rad.n, last_reading: last };
  }).filter((x) => x.areas.length || x.radiation_sum != null);
  return { summary };
}

module.exports = { SCHEMA11, register };
