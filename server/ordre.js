// Salgsordre (f.eks. salat til Måkestad og Troye): kunder med faste bestillinger, ordre inn (manuelt, innlimt SMS,
// eller fra e-post via integrasjon), pakking med kvittering og pakkseddel på e-post fra Gmail.
const RE_D = /^\d{4}-\d{2}-\d{2}$/;
const mail = require('./mail');

const SCHEMA6 = `
CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT 'toppe' CHECK (company IN ('toppe','baergen')),
  emails TEXT,                         -- mottakere av pakkseddel, kommaseparert
  phone TEXT,
  ext_ref TEXT,                        -- kundenummer i PowerOffice
  note TEXT,
  standing_json TEXT,                  -- fast bestilling: [{product_id, text, qty}]
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sale_products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  unit TEXT,                           -- kasse, stk, kg …
  company TEXT NOT NULL DEFAULT 'toppe' CHECK (company IN ('toppe','baergen')),
  ext_ref TEXT,                        -- varenummer i PowerOffice
  aliases TEXT,                        -- andre navn kundene bruker (for innliming)
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  number TEXT UNIQUE,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  delivery_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ny' CHECK (status IN ('ny','pakket','sendt','kansellert')),
  source TEXT NOT NULL DEFAULT 'manuell',
  source_text TEXT,
  ext_key TEXT UNIQUE,
  note TEXT,
  created_by INTEGER REFERENCES users(id),
  packed_by INTEGER REFERENCES users(id),
  packed_at TEXT,
  pack_note TEXT,
  sent_at TEXT,
  sent_to TEXT,
  send_error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_orders_date ON orders(delivery_date, status);
CREATE TABLE IF NOT EXISTS order_lines (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES sale_products(id),
  text TEXT,                           -- fritekst når produktet ikke er i lista
  unit TEXT,
  qty_ordered REAL,
  qty_packed REAL,
  extra INTEGER NOT NULL DEFAULT 0,    -- lagt til ved pakking
  sort INTEGER NOT NULL DEFAULT 0
);
`;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COMPANY = { toppe: { name: 'Toppe Gartneri' }, baergen: { name: 'Bærgen AS' } };

// Tolker innlimt tekst («10 kasser lollo», «Pak choy 4», «hjertesalat: 12») til linjer.
function parseOrderText(text, products) {
  const norm = (s) => s.toLowerCase().normalize('NFC').replace(/[^a-zæøå0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const names = products.map((p) => ({ p, keys: [p.name, ...(p.aliases || '').split(',')].map(norm).filter(Boolean) }));
  const out = [];
  for (const raw of String(text).split(/\r?\n|;/)) {
    const line = raw.trim();
    if (!line || /^(hei|hilsen|mvh|takk|ha en|fra:|sendt)/i.test(line)) continue;
    const m = /(\d+(?:[.,]\d+)?)/.exec(line);
    const qty = m ? Number(m[1].replace(',', '.')) : null;
    const rest = norm(line.replace(m ? m[0] : '', ' ').replace(/\b(stk|kasser?|kasse|kg|pk|pakker?|bunter?|x)\b/gi, ' '));
    if (!rest && qty == null) continue;
    // beste treff: lengste navn/alias som finnes i linja
    let best = null;
    for (const n of names) for (const k of n.keys) if (k && (` ${rest} `.includes(` ${k} `) || rest === k) && (!best || k.length > best.len)) best = { p: n.p, len: k.length };
    const free = line.replace(m ? m[0] : '', ' ').replace(/\b(stk|kasser?|kg|pk|pakker?|x)\b\.?/gi, ' ').replace(/^[\s:.\-–]+|[\s:.\-–]+$/g, '').replace(/\s+/g, ' ');
    out.push(best ? { product_id: best.p.id, name: best.p.name, unit: best.p.unit, qty, raw: line } : { product_id: null, text: free || line, qty, raw: line });
  }
  return out;
}

function register({ route, db, bad, HttpError, isManager, audit, today, f2, keyFromHeaderScope }) {
  const { str, numOrNull } = f2;
  const isAdmin = (u) => u.role === 'admin';
  const qty = (v) => { const n = numOrNull(v); if (n != null && (n < 0 || n > 1e6)) throw bad('invalid_number'); return n; };
  const slipCc = () => emailsOf((db.prepare("SELECT value FROM settings WHERE key = 'slip_cc'").get() || {}).value);
  const emailsOf = (s) => String(s || '').split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);

  // ---------- Kunder og produkter ----------
  const custOut = (c) => ({ ...c, emails: emailsOf(c.emails), standing: JSON.parse(c.standing_json || '[]') });
  route('GET', '/api/customers', async () => ({ customers: db.prepare('SELECT * FROM customers ORDER BY active DESC, name').all().map(custOut) }));
  const custFields = (b, c = {}) => {
    const name = str(b.name ?? c.name, 200);
    if (!name) throw bad('invalid_name');
    const company = b.company ?? c.company ?? 'toppe';
    if (!['toppe', 'baergen'].includes(company)) throw bad('invalid_company');
    const emails = b.emails === undefined ? emailsOf(c.emails) : (Array.isArray(b.emails) ? b.emails : emailsOf(b.emails));
    if (emails.some((e) => !mail.validAddr(e))) throw bad('invalid_email');
    let standing = c.standing_json || '[]';
    if (b.standing !== undefined) {
      if (!Array.isArray(b.standing) || b.standing.length > 100) throw bad('invalid_lines');
      standing = JSON.stringify(b.standing.map((l) => ({ product_id: l.product_id ? Number(l.product_id) : null, text: str(l.text, 200), qty: qty(l.qty) })).filter((l) => l.product_id || l.text));
    }
    return { name, company, emails: emails.join(', '), phone: str(b.phone ?? c.phone, 40), ext_ref: str(b.ext_ref ?? c.ext_ref, 40), note: str(b.note ?? c.note, 500), standing,
      active: b.active === undefined ? (c.active ?? 1) : (b.active ? 1 : 0) };
  };
  route('POST', '/api/customers', async (ctx) => {
    const f = custFields(ctx.body);
    const r = db.prepare('INSERT INTO customers (name, company, emails, phone, ext_ref, note, standing_json, active) VALUES (?,?,?,?,?,?,?,?)').run(f.name, f.company, f.emails, f.phone, f.ext_ref, f.note, f.standing, f.active);
    return { customer: custOut(db.prepare('SELECT * FROM customers WHERE id = ?').get(r.lastInsertRowid)) };
  }, { admin: true });
  route('PATCH', '/api/customers/:id', async (ctx) => {
    const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(ctx.params.id));
    if (!c) throw new HttpError(404, 'not_found');
    const f = custFields(ctx.body, c);
    db.prepare('UPDATE customers SET name = ?, company = ?, emails = ?, phone = ?, ext_ref = ?, note = ?, standing_json = ?, active = ? WHERE id = ?').run(f.name, f.company, f.emails, f.phone, f.ext_ref, f.note, f.standing, f.active, c.id);
    return { customer: custOut(db.prepare('SELECT * FROM customers WHERE id = ?').get(c.id)) };
  }, { admin: true });

  route('GET', '/api/sale-products', async () => ({ products: db.prepare('SELECT * FROM sale_products ORDER BY active DESC, sort, name').all() }));
  const prodFields = (b, p = {}) => {
    const name = str(b.name ?? p.name, 200);
    if (!name) throw bad('invalid_name');
    const company = b.company ?? p.company ?? 'toppe';
    if (!['toppe', 'baergen'].includes(company)) throw bad('invalid_company');
    return { name, unit: str(b.unit ?? p.unit, 20), company, ext_ref: str(b.ext_ref ?? p.ext_ref, 40), aliases: str(b.aliases ?? p.aliases, 500),
      active: b.active === undefined ? (p.active ?? 1) : (b.active ? 1 : 0), sort: b.sort === undefined ? (p.sort ?? 0) : Number(b.sort) || 0 };
  };
  route('POST', '/api/sale-products', async (ctx) => {
    const f = prodFields(ctx.body);
    const r = db.prepare('INSERT INTO sale_products (name, unit, company, ext_ref, aliases, active, sort) VALUES (?,?,?,?,?,?,?)').run(f.name, f.unit, f.company, f.ext_ref, f.aliases, f.active, f.sort);
    return { product: db.prepare('SELECT * FROM sale_products WHERE id = ?').get(r.lastInsertRowid) };
  }, { admin: true });
  route('PATCH', '/api/sale-products/:id', async (ctx) => {
    const p = db.prepare('SELECT * FROM sale_products WHERE id = ?').get(Number(ctx.params.id));
    if (!p) throw new HttpError(404, 'not_found');
    const f = prodFields(ctx.body, p);
    db.prepare('UPDATE sale_products SET name = ?, unit = ?, company = ?, ext_ref = ?, aliases = ?, active = ?, sort = ? WHERE id = ?').run(f.name, f.unit, f.company, f.ext_ref, f.aliases, f.active, f.sort, p.id);
    return { product: db.prepare('SELECT * FROM sale_products WHERE id = ?').get(p.id) };
  }, { admin: true });

  // Import fra PowerOffice-eksport (gjort om til JSON). Oppdaterer på ext_ref, ellers på navn.
  route('POST', '/api/sale-import', async (ctx) => {
    const res = { products: { added: 0, updated: 0 }, customers: { added: 0, updated: 0 } };
    db.exec('BEGIN');
    try {
      for (const p of (Array.isArray(ctx.body.products) ? ctx.body.products : []).slice(0, 5000)) {
        const f = prodFields(p);
        const ex = (f.ext_ref && db.prepare('SELECT * FROM sale_products WHERE ext_ref = ?').get(f.ext_ref)) || db.prepare('SELECT * FROM sale_products WHERE lower(name) = lower(?)').get(f.name);
        if (ex) { const g = prodFields(p, ex); db.prepare('UPDATE sale_products SET name = ?, unit = ?, company = ?, ext_ref = ?, active = ? WHERE id = ?').run(g.name, g.unit, g.company, g.ext_ref, g.active, ex.id); res.products.updated++; }
        else { db.prepare('INSERT INTO sale_products (name, unit, company, ext_ref, active) VALUES (?,?,?,?,?)').run(f.name, f.unit, f.company, f.ext_ref, f.active); res.products.added++; }
      }
      for (const c of (Array.isArray(ctx.body.customers) ? ctx.body.customers : []).slice(0, 5000)) {
        const f = custFields(c);
        const ex = (f.ext_ref && db.prepare('SELECT * FROM customers WHERE ext_ref = ?').get(f.ext_ref)) || db.prepare('SELECT * FROM customers WHERE lower(name) = lower(?)').get(f.name);
        if (ex) { const g = custFields({ ...c, emails: c.emails ?? undefined }, ex); db.prepare('UPDATE customers SET name = ?, company = ?, emails = ?, phone = ?, ext_ref = ? WHERE id = ?').run(g.name, g.company, g.emails, g.phone, g.ext_ref, ex.id); res.customers.updated++; }
        else { db.prepare('INSERT INTO customers (name, company, emails, phone, ext_ref, active) VALUES (?,?,?,?,?,?)').run(f.name, f.company, f.emails, f.phone, f.ext_ref, f.active); res.customers.added++; }
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    audit(ctx.user, 'sale_import', null, 'import', null, res);
    return res;
  }, { admin: true });

  // ---------- Ordre ----------
  const lineName = (l) => l.product_name || l.text || '';
  const lines = (id) => db.prepare(`SELECT l.*, p.name AS product_name, p.ext_ref AS product_ref FROM order_lines l LEFT JOIN sale_products p ON p.id = l.product_id
    WHERE l.order_id = ? ORDER BY l.extra, l.sort, l.id`).all(id).map((l) => ({ ...l, name: lineName(l) }));
  const base = `SELECT o.*, c.name AS customer_name, c.company, c.emails AS customer_emails, u.name AS packed_by_name
    FROM orders o JOIN customers c ON c.id = o.customer_id LEFT JOIN users u ON u.id = o.packed_by`;
  const out = (o, withLines = true) => ({ ...o, customer_emails: emailsOf(o.customer_emails), ...(withLines ? { lines: lines(o.id) } : { line_count: db.prepare('SELECT COUNT(*) n FROM order_lines WHERE order_id = ?').get(o.id).n }) });
  const getOrder = (id) => db.prepare(`${base} WHERE o.id = ?`).get(Number(id));
  const nextNumber = (company) => {
    const y = today().slice(0, 4);
    const prefix = `${company === 'baergen' ? 'B' : 'T'}${y}-`;
    const last = db.prepare("SELECT number FROM orders WHERE number LIKE ? ORDER BY id DESC LIMIT 1").get(prefix + '%');
    return prefix + String((last ? Number(last.number.slice(prefix.length)) : 0) + 1).padStart(4, '0');
  };
  const writeLines = (orderId, list) => {
    if (!Array.isArray(list) || list.length > 200) throw bad('invalid_lines');
    db.prepare('DELETE FROM order_lines WHERE order_id = ? AND extra = 0').run(orderId);
    let sort = 0;
    for (const l of list) {
      const pid = l.product_id ? Number(l.product_id) : null;
      const p = pid ? db.prepare('SELECT * FROM sale_products WHERE id = ?').get(pid) : null;
      if (pid && !p) throw bad('invalid_product');
      const text = p ? null : str(l.text, 200);
      if (!p && !text) continue;
      db.prepare('INSERT INTO order_lines (order_id, product_id, text, unit, qty_ordered, sort) VALUES (?,?,?,?,?,?)').run(orderId, pid, text, str(l.unit, 20) || (p && p.unit) || null, qty(l.qty ?? l.qty_ordered), ++sort);
    }
  };

  route('GET', '/api/orders', async (ctx) => {
    const st = ctx.query.status;
    let rows;
    if (st === 'open') rows = db.prepare(`${base} WHERE o.status = 'ny' ORDER BY o.delivery_date, o.id`).all();
    else rows = db.prepare(`${base} WHERE o.status != 'ny' ORDER BY COALESCE(o.packed_at, o.created_at) DESC LIMIT 60`).all();
    return { orders: rows.map((o) => out(o, false)), mail_configured: mail.configured(), today: today() };
  });
  route('GET', '/api/orders/:id', async (ctx) => {
    const o = getOrder(ctx.params.id);
    if (!o) throw new HttpError(404, 'not_found');
    return { order: out(o), mail_configured: mail.configured() };
  });
  route('POST', '/api/orders/parse', async (ctx) => ({
    lines: parseOrderText(ctx.body.text || '', db.prepare('SELECT * FROM sale_products WHERE active = 1').all()),
  }));

  const createOrder = (b, user, source) => {
    const c = db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(b.customer_id));
    if (!c) throw bad('invalid_customer');
    if (!RE_D.test(b.delivery_date || '')) throw bad('invalid_date');
    const r = db.prepare('INSERT INTO orders (number, customer_id, delivery_date, source, source_text, ext_key, note, created_by) VALUES (?,?,?,?,?,?,?,?)')
      .run(nextNumber(c.company), c.id, b.delivery_date, source, str(b.source_text, 5000), str(b.ext_key, 120), str(b.note, 1000), user ? user.id : null);
    const id = Number(r.lastInsertRowid);
    writeLines(id, b.lines || []);
    return id;
  };
  route('POST', '/api/orders', async (ctx) => {
    const b = ctx.body;
    db.exec('BEGIN');
    try {
      const id = createOrder(b, ctx.user, ['manuell', 'sms', 'epost', 'fast'].includes(b.source) ? b.source : 'manuell');
      db.exec('COMMIT');
      return { order: out(getOrder(id)) };
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }); // alle kan registrere en ordre (f.eks. når kunden ringer eller henter selv)
  route('PATCH', '/api/orders/:id', async (ctx) => {
    const o = getOrder(ctx.params.id);
    if (!o) throw new HttpError(404, 'not_found');
    const b = ctx.body;
    if (b.status === 'kansellert' || b.status === 'ny') {
      db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(b.status, o.id);
      if (b.status === 'ny') db.prepare('DELETE FROM order_lines WHERE order_id = ? AND extra = 1').run(o.id);
      return { order: out(getOrder(o.id)) };
    }
    if (o.status !== 'ny') throw bad('already_packed');
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE orders SET delivery_date = ?, note = ? WHERE id = ?').run(RE_D.test(b.delivery_date || '') ? b.delivery_date : o.delivery_date, b.note === undefined ? o.note : str(b.note, 1000), o.id);
      if (b.lines) writeLines(o.id, b.lines);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return { order: out(getOrder(o.id)) };
  }, { manager: true });

  // Pakking: antall pakket per linje + ekstra varer + kommentar.
  route('POST', '/api/orders/:id/pack', async (ctx) => {
    const o = getOrder(ctx.params.id);
    if (!o) throw new HttpError(404, 'not_found');
    if (o.status !== 'ny') throw bad('already_packed');
    const b = ctx.body;
    const given = new Map((Array.isArray(b.lines) ? b.lines : []).map((l) => [Number(l.id), l]));
    const ls = lines(o.id);
    for (const l of ls) if (!given.has(l.id) || qty(given.get(l.id).qty_packed) == null) throw bad('missing_field:line_' + l.id);
    db.exec('BEGIN');
    try {
      for (const l of ls) db.prepare('UPDATE order_lines SET qty_packed = ? WHERE id = ?').run(qty(given.get(l.id).qty_packed), l.id);
      let sort = 1000;
      for (const x of (Array.isArray(b.extra) ? b.extra : []).slice(0, 50)) {
        const pid = x.product_id ? Number(x.product_id) : null;
        const p = pid ? db.prepare('SELECT * FROM sale_products WHERE id = ?').get(pid) : null;
        const text = p ? null : str(x.text, 200);
        if (!p && !text) continue;
        const q = qty(x.qty_packed);
        if (q == null || q <= 0) throw bad('invalid_number');
        db.prepare('INSERT INTO order_lines (order_id, product_id, text, unit, qty_packed, extra, sort) VALUES (?,?,?,?,?,1,?)').run(o.id, pid, text, str(x.unit, 20) || (p && p.unit) || null, q, ++sort);
      }
      db.prepare("UPDATE orders SET status = 'pakket', packed_by = ?, packed_at = datetime('now'), pack_note = ? WHERE id = ?").run(ctx.user.id, str(b.pack_note, 1000), o.id);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    audit(ctx.user, 'orders', o.id, 'pack', null, null);
    return { order: out(getOrder(o.id)) };
  });

  // Pakkseddel som HTML (e-post og utskrift) og tekst.
  const slip = (o) => {
    const co = COMPANY[o.company] || COMPANY.toppe;
    const ls = lines(o.id);
    const fmt = (n) => (n == null ? '' : String(Math.round(n * 100) / 100).replace('.', ','));
    const d = o.delivery_date.split('-').reverse().join('.');
    const rows = ls.map((l) => {
      const diff = !l.extra && l.qty_ordered != null && l.qty_packed != null && l.qty_packed !== l.qty_ordered;
      return `<tr><td style="padding:6px 8px;border-bottom:1px solid #dde5df">${esc(l.name)}${l.extra ? ' <em style="color:#2d6a3e">(ekstra)</em>' : ''}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #dde5df;text-align:right">${l.extra ? '–' : fmt(l.qty_ordered)}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #dde5df;text-align:right;font-weight:bold${diff ? ';color:#b8263f' : ''}">${fmt(l.qty_packed)}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #dde5df">${esc(l.unit || '')}</td></tr>`;
    }).join('');
    const subject = `Pakkseddel ${o.number} – ${co.name} – levering ${d}`;
    const html = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;color:#17251c;max-width:640px;margin:0 auto;padding:16px">
<h2 style="margin:0 0 4px;color:#1d4a2a">Pakkseddel ${esc(o.number)}</h2>
<p style="margin:0 0 14px;color:#4f6056">${esc(co.name)}</p>
<table style="margin-bottom:14px"><tr><td style="padding-right:16px;color:#4f6056">Kunde</td><td><b>${esc(o.customer_name)}</b></td></tr>
<tr><td style="padding-right:16px;color:#4f6056">Levering</td><td><b>${d}</b></td></tr>
${o.packed_by_name ? `<tr><td style="padding-right:16px;color:#4f6056">Pakket av</td><td>${esc(o.packed_by_name)}</td></tr>` : ''}</table>
<table style="border-collapse:collapse;width:100%"><thead><tr style="background:#eef3ef"><th style="padding:6px 8px;text-align:left">Vare</th><th style="padding:6px 8px;text-align:right">Bestilt</th><th style="padding:6px 8px;text-align:right">Levert</th><th style="padding:6px 8px;text-align:left">Enhet</th></tr></thead>
<tbody>${rows}</tbody></table>
${o.pack_note ? `<p style="margin-top:14px"><b>Kommentar:</b> ${esc(o.pack_note)}</p>` : ''}
${o.note ? `<p style="color:#4f6056">${esc(o.note)}</p>` : ''}
<p style="margin-top:18px;color:#4f6056;font-size:13px">Spørsmål om leveransen? Svar på denne e-posten.</p></body></html>`;
    const text = [`Pakkseddel ${o.number} – ${co.name}`, `Kunde: ${o.customer_name}`, `Levering: ${d}`, o.packed_by_name ? `Pakket av: ${o.packed_by_name}` : '', '',
      ...ls.map((l) => `${l.name}${l.extra ? ' (ekstra)' : ''}: ${l.extra ? '' : 'bestilt ' + fmt(l.qty_ordered) + ', '}levert ${fmt(l.qty_packed)} ${l.unit || ''}`.trim()),
      o.pack_note ? `\nKommentar: ${o.pack_note}` : '', o.note ? o.note : ''].filter((x) => x !== '').join('\n');
    return { subject, html, text, fromName: co.name };
  };
  route('GET', '/api/orders/:id/pakkseddel', async (ctx) => {
    const o = getOrder(ctx.params.id);
    if (!o) throw new HttpError(404, 'not_found');
    // Siden er ren HTML med innebygde stiler (samme som e-posten); ingen skript tillates.
    return { __raw: slip(o).html.replace('</body>', '<p style="margin-top:24px"><small style="color:#4f6056">Skriv ut med Ctrl/Cmd + P.</small></p></body>'), __type: 'text/html; charset=utf-8',
      __csp: "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'" };
  });

  // Send pakkseddel til kundens mottakere fra Gmail.
  route('POST', '/api/orders/:id/send', async (ctx) => {
    const o = getOrder(ctx.params.id);
    if (!o) throw new HttpError(404, 'not_found');
    if (!['pakket', 'sendt'].includes(o.status)) throw bad('not_packed');
    if (o.status === 'sendt' && !isManager(ctx.user)) throw bad('already_sent');
    const to = emailsOf(o.customer_emails);
    if (!to.length) throw bad('no_recipients');
    const s = slip(o);
    const cc = slipCc().filter((e) => !to.some((x) => x.toLowerCase() === e.toLowerCase()));
    try {
      await mail.send({ to, cc, subject: s.subject, text: s.text, html: s.html, fromName: s.fromName });
      db.prepare("UPDATE orders SET status = 'sendt', sent_at = datetime('now'), sent_to = ?, send_error = NULL WHERE id = ?").run(to.join(', '), o.id);
      audit(ctx.user, 'orders', o.id, 'send', null, { to });
    } catch (e) {
      db.prepare('UPDATE orders SET send_error = ? WHERE id = ?').run(String(e.message).slice(0, 200), o.id);
      throw bad(e.message === 'mail_not_configured' ? 'mail_not_configured' : 'send_failed');
    }
    return { order: out(getOrder(o.id)) };
  });

  route('GET', '/api/mail/status', async () => ({ configured: mail.configured(), user: mail.config().user || null, slip_cc: slipCc() }), { admin: true });
  // Kopi av alle pakksedler (f.eks. til Jørn), lagret i settings
  route('PUT', '/api/mail/slip-cc', async (ctx) => {
    const list = emailsOf(Array.isArray(ctx.body.emails) ? ctx.body.emails.join(',') : ctx.body.emails);
    if (list.some((e) => !mail.validAddr(e)) || list.length > 10) throw bad('invalid_email');
    db.prepare("INSERT INTO settings (key, value) VALUES ('slip_cc', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(list.join(', '));
    return { slip_cc: slipCc() };
  }, { admin: true });
  route('POST', '/api/mail/test', async (ctx) => {
    if (!ctx.user.email) throw bad('no_recipients');
    await mail.send({ to: [ctx.user.email], subject: 'Test fra Toppe Drift', text: 'E-post fra appen virker.', html: '<p>E-post fra appen virker.</p>' }).catch((e) => { throw bad(e.message); });
    return { ok: true };
  }, { admin: true });

  // ---------- Integrasjon (f.eks. ordre fra Troye på e-post) ----------
  route('POST', '/api/integration/orders', async (ctx) => {
    keyFromHeaderScope(ctx, 'orders');
    const b = ctx.body;
    const ext = str(b.ext_key, 120);
    if (!ext) throw bad('missing_ext_key');
    const ex = db.prepare('SELECT id, status FROM orders WHERE ext_key = ?').get(ext);
    if (ex) return { skipped: 'exists', id: ex.id };
    const c = b.customer_id ? db.prepare('SELECT * FROM customers WHERE id = ?').get(Number(b.customer_id)) : db.prepare('SELECT * FROM customers WHERE lower(name) = lower(?)').get(str(b.customer_name, 200) || '');
    if (!c) throw bad('invalid_customer');
    const prods = db.prepare('SELECT * FROM sale_products WHERE active = 1').all();
    const ls = (Array.isArray(b.lines) ? b.lines : []).map((l) => {
      if (l.product_id) return l;
      const m = parseOrderText(`${l.qty ?? ''} ${l.name || l.text || ''}`, prods)[0];
      return m && m.product_id ? { product_id: m.product_id, qty: l.qty } : { text: l.name || l.text, qty: l.qty, unit: l.unit };
    });
    db.exec('BEGIN');
    try {
      const id = createOrder({ ...b, customer_id: c.id, lines: ls, ext_key: ext }, null, 'epost');
      db.exec('COMMIT');
      return { id };
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }, { auth: false });
  route('GET', '/api/integration/customers', async (ctx) => {
    keyFromHeaderScope(ctx, 'orders');
    return { customers: db.prepare('SELECT id, name, company FROM customers WHERE active = 1').all(), products: db.prepare('SELECT id, name, unit FROM sale_products WHERE active = 1').all() };
  }, { auth: false });
}

module.exports = { SCHEMA6, register, parseOrderText };
