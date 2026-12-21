// Automatisk ukrainsk for skjema og sjekklister: en planlagt jobb (Claude) henter skjema som mangler ukrainsk
// eller er endret siden forrige oversettelse, oversetter og lagrer. Bruker API-nøkkel med bruksområde «translate».
const fieldSrc = (f) => [f.label_no || '', (f.options_no || []).join('|'), f.hint_no || ''].join('§');
const tplSrc = (t) => [t.title_no || '', t.intro_no || ''].join('§');

function register({ route, db, bad, HttpError, keyFromHeaderScope }) {
  const parse = (s) => { try { return JSON.parse(s || '[]'); } catch { return []; } };
  const needs = (t) => {
    const fields = parse(t.fields_json);
    const titleStale = !t.title_uk || (t.uk_src != null && t.uk_src !== tplSrc(t)) || (!!t.intro_no && !t.intro_uk);
    const fl = fields.map((f) => ({ ...f, stale: !f.label_uk || (f.uk_src != null && f.uk_src !== fieldSrc(f)) || (!!f.options_no && (!f.options_uk || f.options_uk.length !== f.options_no.length)) || (!!f.hint_no && !f.hint_uk) }));
    return { titleStale, fields: fl, any: titleStale || fl.some((f) => f.stale) };
  };

  // Skjema som ble oversatt før endringssporing fantes: merk dagens tekst som oversatt, så senere endringer oppdages.
  for (const t of db.prepare('SELECT * FROM form_templates').all()) {
    const fields = parse(t.fields_json);
    let ch = false;
    for (const f of fields) if (f.label_uk && f.uk_src == null) { f.uk_src = fieldSrc(f); ch = true; }
    if (ch || (t.title_uk && t.uk_src == null)) db.prepare('UPDATE form_templates SET fields_json = ?, uk_src = COALESCE(uk_src, ?) WHERE id = ?').run(JSON.stringify(fields), t.title_uk ? tplSrc(t) : null, t.id);
  }

  // Liste over skjema som trenger ukrainsk (også de som er riktige, når all=1)
  route('GET', '/api/integration/forms-uk', async (ctx) => {
    keyFromHeaderScope(ctx, 'translate');
    const all = ctx.query.all === '1';
    const out = [];
    for (const t of db.prepare('SELECT * FROM form_templates ORDER BY id').all()) {
      const n = needs(t);
      if (!n.any && !all) continue;
      out.push({ id: t.id, kind: t.kind, active: t.active, title_no: t.title_no, title_en: t.title_en, intro_no: t.intro_no, intro_en: t.intro_en, title_uk: t.title_uk, intro_uk: t.intro_uk,
        title_stale: n.titleStale,
        fields: n.fields.map((f) => ({ id: f.id, type: f.type, label_no: f.label_no, label_en: f.label_en, options_no: f.options_no, options_en: f.options_en, hint_no: f.hint_no, hint_en: f.hint_en,
          label_uk: f.label_uk, options_uk: f.options_uk, hint_uk: f.hint_uk, stale: f.stale })) });
    }
    return { forms: out, hint: 'Oversett title/intro og felt med stale=true til ukrainsk. PUT /api/integration/forms-uk/:id med {title_uk, intro_uk, fields: {feltid: {label_uk, options_uk, hint_uk}}}.' };
  }, { auth: false });

  route('PUT', '/api/integration/forms-uk/:id', async (ctx) => {
    keyFromHeaderScope(ctx, 'translate');
    const t = db.prepare('SELECT * FROM form_templates WHERE id = ?').get(Number(ctx.params.id));
    if (!t) throw new HttpError(404, 'not_found');
    const b = ctx.body || {};
    const s = (v, n) => (v == null ? null : String(v).trim().slice(0, n) || null);
    const fields = parse(t.fields_json);
    const given = b.fields && typeof b.fields === 'object' ? b.fields : {};
    for (const fid of Object.keys(given)) if (!fields.some((f) => f.id === fid)) throw bad('unknown_field:' + fid);
    let updated = 0;
    for (const f of fields) {
      const u = given[f.id];
      if (!u) continue;
      if (u.label_uk != null) f.label_uk = s(u.label_uk, 300);
      if (u.hint_uk != null) f.hint_uk = s(u.hint_uk, 300);
      if (u.options_uk != null) {
        if (!Array.isArray(u.options_uk) || !f.options_no || u.options_uk.length !== f.options_no.length) throw bad('invalid_options:' + f.id);
        f.options_uk = u.options_uk.map((x) => String(x).trim().slice(0, 300));
      }
      if (!f.label_uk) throw bad('missing_label_uk:' + f.id);
      f.uk_src = fieldSrc(f);
      updated++;
    }
    const title_uk = b.title_uk != null ? s(b.title_uk, 200) : t.title_uk;
    const intro_uk = b.intro_uk !== undefined ? s(b.intro_uk, 2000) : t.intro_uk;
    db.prepare('UPDATE form_templates SET fields_json = ?, title_uk = ?, intro_uk = ?, uk_src = ? WHERE id = ?')
      .run(JSON.stringify(fields), title_uk, intro_uk, title_uk ? tplSrc(t) : null, t.id);
    const n = needs(db.prepare('SELECT * FROM form_templates WHERE id = ?').get(t.id));
    return { id: t.id, updated_fields: updated, still_missing: n.fields.filter((f) => f.stale).map((f) => f.id).concat(n.titleStale ? ['(tittel/intro)'] : []) };
  }, { auth: false });

  // Status for admin: hvor mange skjema venter på ukrainsk
  route('GET', '/api/forms-uk-status', async () => ({
    waiting: db.prepare('SELECT * FROM form_templates WHERE active = 1').all().filter((t) => needs(t).any).map((t) => ({ id: t.id, title_no: t.title_no })),
  }), { manager: true });
}

module.exports = { register, fieldSrc, tplSrc };
