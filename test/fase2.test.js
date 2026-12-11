const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { open } = require('../server/db');
const { createApp } = require('../server/app');
const auth = require('../server/auth');

const clock = '2027-05-10T10:00';
const db = open(':memory:');
const filesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'files-'));
const { server } = createApp(db, { now: () => clock, today: () => clock.slice(0, 10), filesDir });
let base;

function mkUser(name, email, role, companies) {
  db.prepare('INSERT INTO users (name, email, role, companies, pass_hash, must_change_password) VALUES (?,?,?,?,?,0)')
    .run(name, email, role, companies, auth.hashPassword('passord123'));
}
async function client(email) {
  const r = await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ email, password: 'passord123' }) });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  return async (method, p, body, headers = {}) => {
    const isBuf = body instanceof Uint8Array;
    const res = await fetch(base + p, { method, headers: { cookie, ...(isBuf ? {} : { 'content-type': 'application/json' }), ...headers }, body: body == null ? undefined : isBuf ? body : JSON.stringify(body) });
    const ct = res.headers.get('content-type') || '';
    return { status: res.status, body: ct.includes('json') ? await res.json() : await res.text(), headers: res.headers };
  };
}

test.before(async () => {
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  mkUser('Jørn', 'jorn@x.no', 'admin', 'toppe,baergen');
  mkUser('Kari', 'kari@x.no', 'ansatt', 'toppe');
  mkUser('Ola', 'ola@x.no', 'ansatt', 'toppe');
});
test.after(() => server.close());

test('startdata: avdelinger, maler, gjødselplaner, preparater', () => {
  assert.equal(db.prepare("SELECT COUNT(*) n FROM areas WHERE kind = 'ute'").get().n, 13);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM form_templates WHERE kind = 'opplaering'").get().n, 4);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM form_templates WHERE kind = 'sjekkliste'").get().n, 6); // inkl. Varemottak
  assert.equal(db.prepare("SELECT COUNT(*) n FROM form_templates WHERE kind = 'avvik'").get().n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM fert_plans').get().n, 2);
  assert.ok(db.prepare('SELECT COUNT(*) n FROM products').get().n >= 4);
});

test('filopplasting og nedlasting krever innlogging', async () => {
  const kari = await client('kari@x.no');
  const pdf = new TextEncoder().encode('%PDF-1.4 test');
  const up = await kari('POST', '/api/files', pdf, { 'content-type': 'application/pdf', 'x-filename': encodeURIComponent('Datablad Thiovit.pdf') });
  assert.equal(up.status, 200);
  const dl = await kari('GET', `/api/files/${up.body.file.id}`);
  assert.equal(dl.status, 200);
  assert.equal(dl.body, '%PDF-1.4 test');
  assert.equal((await fetch(`${base}/api/files/${up.body.file.id}`)).status, 401);
  const exe = await kari('POST', '/api/files', pdf, { 'content-type': 'application/x-msdownload' });
  assert.equal(exe.body.error, 'invalid_file_type');
});

test('sprøytejournal regner ut tidligste høstedato fra sperrefrist', async () => {
  const jorn = await client('jorn@x.no');
  const kari = await client('kari@x.no');
  const p = await jorn('POST', '/api/products', { name: 'Testmiddel', kind: 'kjemisk', phi_days: 14 });
  assert.equal(p.status, 200);
  assert.equal((await kari('POST', '/api/products', { name: 'X' })).status, 403);
  const area = db.prepare("SELECT id FROM areas WHERE name = 'Liten tunnel'").get();
  const s = await kari('POST', '/api/spray', { date: '2027-05-10', area_id: area.id, crop: 'Jordbær', pest: 'Mjøldogg', product_id: p.body.product.id, dose: '50 ml/10 l', liquid_l: '20' });
  assert.equal(s.status, 200);
  assert.equal(s.body.spray.harvest_ok, '2027-05-24');
  const list = await kari('GET', '/api/spray');
  assert.equal(list.body.spray[0].product_name, 'Testmiddel');
  assert.equal((await kari('GET', '/api/spray?format=csv')).status, 403);
  const csv = await jorn('GET', '/api/spray?format=csv');
  assert.match(csv.body, /Testmiddel/);
  // Ola kan ikke slette Karis registrering
  const ola = await client('ola@x.no');
  assert.equal((await ola('DELETE', `/api/spray/${s.body.spray.id}`)).status, 403);
});

test('gjødseljournal: fra plan (med areal) og manuelt', async () => {
  const kari = await client('kari@x.no');
  const plans = (await kari('GET', '/api/fert-plans')).body.plans;
  const ute = plans.find((p) => p.kind === 'ute');
  const myra = ute.items.find((i) => i.label.startsWith('3 Myra N') && i.product.startsWith('Fullgjødsel'));
  const r = await kari('POST', '/api/fert', { plan_item_id: myra.id });
  assert.equal(r.status, 200);
  assert.equal(r.body.fert.total_kg, 200); // 40 kg/daa x 5 daa
  const az = plans.find((p) => p.kind === 'stamlosning');
  const karA = az.items.find((i) => i.label.startsWith('Kar A'));
  const r2 = await kari('POST', '/api/fert', { plan_item_id: karA.id, ec: '1,3', ph: '5,8' });
  assert.match(r2.body.fert.recipe, /Kalksalpeter/);
  const m = await kari('POST', '/api/fert', { manual_text: 'Blåkorn på rosene, ca 5 kg' });
  assert.equal(m.status, 200);
  assert.equal((await kari('POST', '/api/fert', {})).body.error, 'missing_text');
  const samples = (await kari('GET', '/api/samples')).body.samples;
  assert.ok(samples.some((s) => s.values.EC === 1.3 && s.values.pH === 5.8));
});

test('sjekkliste: validering, avvik-flagg og måletall til prøveresultater', async () => {
  const kari = await client('kari@x.no');
  const forms = (await kari('GET', '/api/forms')).body.forms;
  const daglig = forms.find((f) => f.title_no === 'Daglig kontroll jordbær');
  assert.equal((await kari('POST', `/api/forms/${daglig.id}/submit`, { data: {} })).body.error, 'missing_field:liter_snitt');
  const ok = await kari('POST', `/api/forms/${daglig.id}/submit`, { data: { liter_snitt: '2,5', ec_botter: '1,2' } });
  assert.equal(ok.body.flagged, false);
  const bad = await kari('POST', `/api/forms/${daglig.id}/submit`, { data: { liter_snitt: '2', ec_botter: '1,9' } });
  assert.equal(bad.body.flagged, true);
  const samples = (await kari('GET', '/api/samples')).body.samples;
  assert.ok(samples.some((s) => s.values.EC === 1.9));
  const jorn = await client('jorn@x.no');
  const counts = (await jorn('GET', '/api/admin/counts')).body;
  assert.equal(counts.flagged, 1);
});

test('opplæring med to signaturer og oversikt per ansatt', async () => {
  const kari = await client('kari@x.no');
  const forms = (await kari('GET', '/api/forms')).body.forms;
  const sma = forms.find((f) => f.title_no.includes('små maskiner'));
  const jorn = db.prepare("SELECT id FROM users WHERE email = 'jorn@x.no'").get();
  const sig = 'data:image/png;base64,iVBORw0KGgo=';
  const data = { maskin: 3, trener: jorn.id, fungerer: 'ja', vedlikehold: 'ja', vedlikehold_eks: 'Rense dyser', farer: 'ja', sertifikat: 1, erfaring: 2, dato: '2027-05-10', sign_elev: sig };
  assert.equal((await kari('POST', `/api/forms/${sma.id}/submit`, { data })).body.error, 'missing_field:sign_trener');
  const r = await kari('POST', `/api/forms/${sma.id}/submit`, { data: { ...data, sign_trener: sig } });
  assert.equal(r.status, 200);
  const one = (await kari('GET', `/api/submissions/${r.body.id}`)).body.submission;
  assert.equal(one.data.sign_elev, sig);
  assert.equal(one.user_names.trener, 'Jørn');
  const list = (await kari('GET', '/api/submissions')).body.submissions;
  assert.equal(list.find((s) => s.id === r.body.id).data.sign_elev, 'signert');
  const ov = (await (await client('jorn@x.no'))('GET', '/api/training')).body;
  const row = ov.rows.find((x) => x.name === 'Kari');
  const cell = row.cells.find((c) => c.template_id === sma.id);
  assert.equal(cell.count, 1);
  assert.deepEqual(cell.items, ['Sprøyte (Wanjet)']);
  // Ola ser ikke Karis opplæring
  const ola = await client('ola@x.no');
  assert.equal((await ola('GET', `/api/submissions/${r.body.id}`)).status, 403);
});

test('avvik: åpen til admin lukker', async () => {
  const kari = await client('kari@x.no');
  const jorn = await client('jorn@x.no');
  const avvik = (await kari('GET', '/api/forms')).body.forms.find((f) => f.kind === 'avvik');
  const r = await kari('POST', `/api/forms/${avvik.id}/submit`, { data: { type: 2, hva: 'Lekkasje ved pumpe i salathuset' } });
  assert.equal(r.status, 200);
  assert.equal((await jorn('GET', '/api/admin/counts')).body.open_avvik, 1);
  assert.equal((await kari('PATCH', `/api/submissions/${r.body.id}`, { status: 'lukket' })).status, 403);
  await jorn('PATCH', `/api/submissions/${r.body.id}`, { status: 'lukket', handled_note: 'Byttet pakning' });
  assert.equal((await jorn('GET', '/api/admin/counts')).body.open_avvik, 0);
});

test('admin kan lage og endre skjemamal, feil felttype avvises', async () => {
  const jorn = await client('jorn@x.no');
  const r = await jorn('POST', '/api/forms', { kind: 'sjekkliste', title_no: 'Stenging av drivhus', fields: [
    { type: 'yesno', label_no: 'Er alle dører lukket?', flag_on: 'nei', required: true },
    { type: 'choice', label_no: 'Hvilket hus?', options_no: 'Tomathus\nSalathus' },
  ] });
  assert.equal(r.status, 200);
  assert.equal(r.body.form.fields[1].options_no.length, 2);
  const bad = await jorn('POST', '/api/forms', { kind: 'sjekkliste', title_no: 'X', fields: [{ type: 'script', label_no: 'x' }] });
  assert.equal(bad.body.error, 'invalid_field_type');
  const off = await jorn('PATCH', `/api/forms/${r.body.form.id}`, { active: false });
  assert.equal(off.body.form.active, 0);
  const kari = await client('kari@x.no');
  assert.ok(!(await kari('GET', '/api/forms')).body.forms.some((f) => f.id === r.body.form.id));
});
