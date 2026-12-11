// Fyller en DEMO-database med testbrukere og eksempeldata. Ikke bruk i produksjon.
const path = require('node:path');
const { open } = require('../server/db');
const auth = require('../server/auth');
const file = process.argv[2] || path.join(__dirname, '..', 'data', 'demo.db');
const db = open(file);
const pw = auth.hashPassword('demo1234');
const add = (name, email, role, companies, extra = {}) => {
  const cols = { name, email, role, companies, pass_hash: pw, must_change_password: 0, ...extra };
  const k = Object.keys(cols);
  return db.prepare(`INSERT INTO users (${k}) VALUES (${k.map(() => '?')})`).run(...k.map((x) => cols[x])).lastInsertRowid;
};
const admin = add('Jørn Erik Toppe', 'admin@demo.no', 'admin', 'toppe,baergen');
const kari = add('Kari Nordmann', 'kari@demo.no', 'ansatt', 'toppe,baergen');
const vu = add('Vu Duong', 'vu@demo.no', 'plukker', 'baergen', { agreement_type: 'gjennomsnitt', lang: 'en', employment_start: '2026-05-01' });
const linh = add('Thi Linh Nguyen', 'linh@demo.no', 'plukker', 'baergen', { agreement_type: 'gjennomsnitt', lang: 'en', employment_start: '2026-05-01' });
const te = db.prepare('INSERT INTO time_entries (user_id, job_id, start, end, status, created_by) VALUES (?,?,?,?,?,?)');
const pk0 = db.prepare('INSERT INTO picks (user_id, date, site_id, item_id, baskets, basket_grams, kg, created_by) VALUES (?,?,?,1,?,400,?,?)');
const pk = { run: (u, date, site, n, by) => pk0.run(u, date, site, n, n * 0.4, by) };
const d = (s) => s;
for (const day of ['01', '02', '03', '04', '07', '08', '09', '10', '11']) {
  const date = `2026-12-${day}`;
  te.run(kari, 1, `${date}T07:00`, day === '03' ? `${date}T17:30` : `${date}T15:00`, day < '07' ? 'approved' : 'pending', kari);
}
// Plukk i juni 2026
for (let i = 1; i <= 26; i++) {
  const date = `2026-06-${String(i).padStart(2, '0')}`;
  const wd = new Date(date).getDay();
  if (wd === 0) continue;
  for (const [u, base] of [[vu, 13], [linh, 16]]) {
    te.run(u, 2, `${date}T06:00`, `${date}T${wd === 6 ? '12' : '14'}:30`, 'approved', u);
    pk.run(u, date, 1 + (i % 3), Math.round(base * (wd === 6 ? 6.5 : 8.5) * (0.8 + (i % 5) / 10)), u);
  }
}
// Litt plukk i desember for "i dag"-visning
pk.run(vu, '2026-12-11', 1, 64, vu);
db.prepare('UPDATE sites SET plants = ? WHERE id = 1').run(4200);
db.prepare('UPDATE sites SET plants = ? WHERE id = 2').run(900);
db.prepare("INSERT INTO absences (user_id, type, date_from, date_to, note) VALUES (?, 'ferie', '2026-12-22', '2027-01-02', 'Jul hjemme')").run(kari);
console.log('Demo-database:', file, '\nBrukere: admin@demo.no, kari@demo.no, vu@demo.no, linh@demo.no – passord demo1234');
