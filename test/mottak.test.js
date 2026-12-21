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
});
test.after(() => server.close());

const integ = (token) => async (method, p, body) => {
  const res = await fetch(base + p, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json() };
};

test('gjødsling: flere kar fra samme plan i én registrering', async () => {
  const kari = await client('kari@x.no');
  const plans = (await kari('GET', '/api/fert-plans')).body.plans;
  const az = plans.find((p) => p.kind === 'stamlosning');
  const a = az.items.find((i) => i.label.startsWith('Kar A'));
  const b = az.items.find((i) => i.label.startsWith('Kar B (800 l)') && !i.label.includes('etter'));
  const r = await kari('POST', '/api/fert', { plan_item_ids: [a.id, b.id], ec: '1,3' });
  assert.equal(r.status, 200);
  assert.match(r.body.fert.recipe, /Kar A[\s\S]*Kalksalpeter[\s\S]*Kar B[\s\S]*GrowClean/);
  const list = (await kari('GET', '/api/fert')).body.fert;
  assert.equal(list[0].item_label, `${a.label} + ${b.label}`);
  const ute = plans.find((p) => p.kind === 'ute');
  const bad = await kari('POST', '/api/fert', { plan_item_ids: [a.id, ute.items[0].id] });
  assert.equal(bad.body.error, 'invalid_plan_item');
});

test('gjødselplan med flere filer', async () => {
  const jorn = await client('jorn@x.no');
  const up = async (n) => (await jorn('POST', '/api/files', new TextEncoder().encode('x' + n), { 'content-type': 'image/jpeg', 'x-filename': `side${n}.jpg` })).body.file.id;
  const f1 = await up(1), f2 = await up(2);
  const plan = (await jorn('GET', '/api/fert-plans')).body.plans[0];
  const r = await jorn('PATCH', `/api/fert-plans/${plan.id}`, { file_ids: [f1, f2, 99999] });
  assert.deepEqual(r.body.plan.files.map((f) => f.id), [f1, f2]);
  assert.equal(r.body.plan.file_id, f1);
});

test('varemottak: integrasjon, mottak med avvik, behandling', async () => {
  const jorn = await client('jorn@x.no');
  const kari = await client('kari@x.no');
  // API-nøkkel
  const k = await jorn('POST', '/api/api-keys', { name: 'E-postjobb' });
  assert.match(k.body.token, /^tdk_[a-f0-9]{48}$/);
  assert.equal((await kari('POST', '/api/api-keys', { name: 'x' })).status, 403);
  const api = integ(k.body.token);
  assert.equal((await integ('tdk_' + '0'.repeat(48))('GET', '/api/integration/deliveries')).status, 401);

  // Plan først, så ordrebekreftelse, så pakkseddel
  const ext = 'LOG-794602-2027-W05';
  let r = await api('POST', '/api/integration/deliveries', { deliveries: [{ ext_key: ext, kind: 'plan', supplier: 'LOG', week: '2027-W05', title: 'Schneider uke 5',
    lines: [{ item_no: 'S100', name: 'Viola Cornet Mix', unit: 'planter', qty_plan: 4275 }, { item_no: 'S200', name: 'Viola Copperfield', unit: 'planter', qty_plan: 570 }] }] });
  assert.equal(r.status, 200);
  assert.equal(r.body.result[0].added, 2);
  r = await api('POST', '/api/integration/deliveries', { deliveries: [{ ext_key: ext, kind: 'ordrebekreftelse', order_no: '794602', source_ref: 'Ordrebekreftelse 794602',
    lines: [{ item_no: 'S100', name: 'Viola Cornet Mix', qty_ordered: 4275 }] }] });
  assert.equal(r.body.result[0].updated, 1);
  r = await api('POST', '/api/integration/deliveries', { deliveries: [{ ext_key: ext, kind: 'pakkseddel', lines: [{ item_no: 'S100', name: 'Viola Cornet Mix', qty_packed: 4200 }] }] });
  const open = (await kari('GET', '/api/deliveries?status=open')).body.deliveries;
  assert.equal(open.length, 1);
  assert.equal(open[0].week, '2027-W05');
  assert.equal(open[0].expected_date, '2027-02-01');
  const d = (await kari('GET', `/api/deliveries/${open[0].id}`)).body;
  assert.ok(d.template_id);
  const l1 = d.delivery.lines.find((l) => l.item_no === 'S100');
  const l2 = d.delivery.lines.find((l) => l.item_no === 'S200');
  assert.deepEqual(l1.warnings, ['ordre_vs_pakkseddel']);
  assert.deepEqual(l2.warnings, ['ikke_bekreftet']);
  assert.ok(d.delivery.has_confirmation && d.delivery.has_packing_slip);

  // Mottak: mangler kommentar på avvikslinje -> feil
  const check = { kolli: 'ja', tilstand: 'ja' };
  let rec = await kari('POST', `/api/deliveries/${d.delivery.id}/receive`, { check, lines: [{ id: l1.id, result: 'ok' }, { id: l2.id, result: 'mangler' }] });
  assert.equal(rec.body.error, `missing_field:note_${l2.id}`);
  rec = await kari('POST', `/api/deliveries/${d.delivery.id}/receive`, { check: {}, lines: [{ id: l1.id, result: 'ok' }, { id: l2.id, result: 'mangler', note: 'Kan ikke leveres' }] });
  assert.equal(rec.body.error, 'missing_field:kolli');
  rec = await kari('POST', `/api/deliveries/${d.delivery.id}/receive`, { check, lines: [{ id: l1.id, result: 'ok' }, { id: l2.id, result: 'mangler', note: 'Kan ikke leveres' }],
    extra_lines: [{ name: 'Myosotis', qty_received: 10 }] });
  assert.equal(rec.status, 200);
  assert.equal(rec.body.avvik, true);
  assert.equal(rec.body.delivery.lines.find((l) => l.item_no === 'S100').qty_received, 4200);
  assert.equal((await kari('POST', `/api/deliveries/${d.delivery.id}/receive`, { check, lines: [] })).body.error, 'already_received');

  // Mottatte leveranser endres ikke av integrasjonen
  r = await api('POST', '/api/integration/deliveries', { deliveries: [{ ext_key: ext, kind: 'pakkseddel', lines: [{ item_no: 'S100', name: 'x', qty_packed: 1 }] }] });
  assert.equal(r.body.result[0].skipped, 'already_received');

  // Teller og behandling
  assert.equal((await jorn('GET', '/api/admin/counts')).body.mottak_avvik, 1);
  assert.equal((await kari('PATCH', `/api/deliveries/${d.delivery.id}`, { status: 'lukket' })).status, 403);
  const closed = await jorn('PATCH', `/api/deliveries/${d.delivery.id}`, { status: 'lukket', handled_note: 'Reklamert hos LOG' });
  assert.equal(closed.body.delivery.status, 'lukket');
  assert.equal((await jorn('GET', '/api/admin/counts')).body.mottak_avvik, 0);
  const csvR = await jorn('GET', '/api/deliveries?format=csv');
  assert.match(csvR.body, /Viola Copperfield;planter;570;;;;mangler;Kan ikke leveres/);

  // Uvarslet leveranse registrert av ansatt, mottatt uten avvik
  const u = await kari('POST', '/api/deliveries', { title: 'Torv fra LOG' });
  assert.equal(u.status, 200);
  rec = await kari('POST', `/api/deliveries/${u.body.delivery.id}/receive`, { check, lines: [] });
  assert.equal(rec.body.avvik, false);
  assert.equal(rec.body.delivery.status, 'mottatt');

  // Tilbakekalt nøkkel virker ikke
  const keyId = (await jorn('GET', '/api/api-keys')).body.keys[0].id;
  await jorn('DELETE', `/api/api-keys/${keyId}`);
  assert.equal((await api('GET', '/api/integration/deliveries')).status, 401);
});

test('varemottak: brett per vare fra brettstørrelse (også urotede stiklinger)', async () => {
  const jorn = await client('jorn@x.no');
  const k = (await jorn('POST', '/api/api-keys', { name: 'brett' })).body.token;
  const api = integ(k);
  const saved = await api('POST', '/api/integration/tray-sizes', { sizes: { 2402339: 106, 30221074: 285, U2403202: 100, 2403202: 106, 'x;drop': 5 } });
  assert.equal(saved.body.saved, 4);
  await api('POST', '/api/integration/deliveries', { deliveries: [{ ext_key: 'LOG-1-2027-02-01', kind: 'ordrebekreftelse', expected_date: '2027-02-01',
    lines: [{ item_no: '2402339', name: 'La Rita', qty_ordered: 424 }, { item_no: '30221074', name: 'Cornet', qty_ordered: 1425 }, { item_no: '2403202', name: 'Surf', qty_ordered: 500 }, { item_no: '999', name: 'Ukjent', qty_ordered: 7 }] }] });
  const id = (await jorn('GET', '/api/deliveries?status=open')).body.deliveries.find((d) => d.title && d.title.includes('LOG')).id;
  const d = (await jorn('GET', `/api/deliveries/${id}`)).body.delivery;
  const tr = Object.fromEntries(d.lines.map((l) => [l.item_no, l.trays]));
  assert.deepEqual(tr, { 2402339: 4, 30221074: 5, 2403202: 5, 999: null });
  assert.equal(d.trays, null); // ukjent brettstørrelse på én linje
});

test('varemottak: merknad fra leverandør, PDF fra e-post og reklamasjon', async () => {
  const jorn = await client('jorn@x.no');
  const kari = await client('kari@x.no');
  const k = await jorn('POST', '/api/api-keys', { name: 'Reklamasjon-test' });
  const api = integ(k.body.token);
  const pdf = Buffer.from('%PDF-1.4 testpakkseddel').toString('base64');
  const ext = 'LOG-900001-2027-02-01';
  const r = await api('POST', '/api/integration/deliveries', { deliveries: [{ ext_key: ext, order_no: '900001', kind: 'pakkseddel', expected_date: '2027-02-01',
    title: 'LOG 900001 (Toppe Gartneri)', source_ref: 'Pakkseddel 170999',
    documents: [{ name: 'LOG pakkseddel 170999.pdf', content_base64: pdf }],
    lines: [{ item_no: '41267320', name: 'Tomat Twiggy Orange', unit: 'pk à 250', qty_packed: 1, supplier_note: 'Erstatter Sunorange. Lavere pris.' },
      { item_no: '48800001', name: 'Petunia Rosa', unit: 'stk', qty_packed: 100 }] }] });
  assert.equal(r.status, 200);
  assert.equal(r.body.result[0].docs, 1);
  // samme dokument to ganger lagres bare én gang; ikke-PDF avvises
  assert.equal((await api('POST', '/api/integration/deliveries', { deliveries: [{ ext_key: ext, kind: 'pakkseddel', documents: [{ name: 'LOG pakkseddel 170999.pdf', content_base64: pdf }] }] })).body.result[0].docs, 0);
  assert.equal((await api('POST', '/api/integration/deliveries', { deliveries: [{ ext_key: ext, kind: 'pakkseddel', documents: [{ name: 'x.pdf', content_base64: Buffer.from('hei').toString('base64') }] }] })).body.error, 'invalid_document');

  const id = r.body.result[0].id;
  let d = (await kari('GET', `/api/deliveries/${id}`)).body.delivery;
  assert.equal(d.lines[0].supplier_note, 'Erstatter Sunorange. Lavere pris.');
  assert.equal(d.doc_files.length, 1);
  const rec = await kari('POST', `/api/deliveries/${id}/receive`, { check: { kolli: 'ja', tilstand: 'ja' }, lines: [
    { id: d.lines[0].id, result: 'ok' }, { id: d.lines[1].id, result: 'mangler', qty_received: 80, note: '20 stk mangler' }] });
  assert.equal(rec.body.avvik, true);

  assert.equal((await kari('GET', `/api/deliveries/${id}/claim`)).status, 403);
  const c = (await jorn('GET', `/api/deliveries/${id}/claim`)).body.claim;
  assert.equal(c.to, 'post@log.no');
  assert.match(c.subject, /Reklamasjon ordre 900001/);
  assert.match(c.text, /Petunia Rosa.*mangler.*pakkseddelen: 100 stk, mottatt: 80.*20 stk mangler/s);
  assert.match(c.text, /pakkseddel 170999/);
  assert.doesNotMatch(c.text, /Twiggy/);
  assert.equal(c.files.length, 1);
  assert.ok(c.files[0].checked);
  // Lagre endret utkast med egen tekst
  const saved = (await jorn('PUT', `/api/deliveries/${id}/claim`, { to: 'post@log.no', subject: c.subject, text: c.text + '\nEkstra tekst fra Jørn.', file_ids: [] })).body.claim;
  assert.match(saved.text, /Ekstra tekst fra Jørn/);
  assert.equal(saved.files[0].checked, false);
  assert.equal((await jorn('PUT', `/api/deliveries/${id}/claim`, { to: 'ikke-en-adresse', subject: 'x', text: 'y' })).body.error, 'invalid_email');
  // E-post er ikke satt opp i testen: sending gir tydelig feil og ingenting markeres som sendt
  const send = await jorn('POST', `/api/deliveries/${id}/claim/send`, { to: 'post@log.no', subject: c.subject, text: 'x', file_ids: [] });
  assert.equal(send.body.error, 'mail_not_configured');
  assert.equal((await jorn('GET', `/api/deliveries/${id}/claim`)).body.claim.sent_at, null);
});

test('e-post med vedlegg bygges som multipart/mixed', () => {
  const mail = require('../server/mail');
  const m = mail.buildMessage({ from: 'a@x.no', fromName: 'Toppe Gartneri', to: ['b@x.no'], cc: [], subject: 'Reklamasjon', text: 'Hei', html: '<p>Hei</p>',
    attachments: [{ filename: 'LOG pakkseddel 1.pdf', mime: 'application/pdf', content: Buffer.from('%PDF-1.4') }] });
  assert.match(m, /Content-Type: multipart\/mixed/);
  assert.match(m, /Content-Disposition: attachment; filename="LOG pakkseddel 1.pdf"/);
  assert.match(m, new RegExp(Buffer.from('%PDF-1.4').toString('base64')));
  assert.doesNotMatch(mail.buildMessage({ from: 'a@x.no', fromName: 'X', to: ['b@x.no'], subject: 's', text: 't', html: 'h' }), /multipart\/mixed/);
});
