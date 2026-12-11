/* Toppe Drift – klient. Ren JavaScript, ingen byggesteg. */
(() => {
  'use strict';

  const S = { user: null, meta: null, lang: localStorage.getItem('lang') || 'no' };

  // ---------- Hjelpere ----------
  const t = (key, vars = {}) => {
    const dict = window.I18N[S.lang] || window.I18N.no;
    let s = dict[key] ?? window.I18N.no[key] ?? key;
    for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
    return s;
  };

  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else if (k === 'class') el.className = v;
        else if (k === 'value') el.value = v;
        else if (k === 'checked') el.checked = !!v;
        else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (const c of children.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  class ApiError extends Error { constructor(code, status) { super(code); this.code = code; this.status = status; } }

  async function api(method, path, body) {
    let res;
    try {
      res = await fetch(path, {
        method, credentials: 'same-origin',
        headers: body ? { 'Content-Type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch { throw new ApiError('offline', 0); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && S.user && path !== '/api/login') { S.user = null; setTimeout(() => go('#/'), 0); }
      throw new ApiError(data.error || 'error_generic', res.status);
    }
    return data;
  }

  function errText(err) {
    const code = err && err.code ? err.code : 'error_generic';
    const k = window.I18N.no['error_' + code] ? 'error_' + code : (window.I18N.no[code] ? code : 'error_generic');
    return t(k);
  }

  function toast(msg, isError) {
    const el = h('div', { class: 'toast' + (isError ? ' error' : ''), role: 'status' }, msg);
    document.body.append(el);
    setTimeout(() => el.remove(), isError ? 4500 : 2200);
  }

  const go = (hash) => { if (location.hash !== hash) location.hash = hash; else render(); };
  const pad = (n) => String(n).padStart(2, '0');
  const localNow = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const todayStr = () => localNow().slice(0, 10);
  const parse = (s) => { const [d, tm = '00:00'] = s.split('T'); const [y, m, dd] = d.split('-').map(Number); const [hh, mi] = tm.split(':').map(Number); return new Date(y, m - 1, dd, hh, mi); };
  const fmtD = (s) => parse(s).toLocaleDateString(S.lang === 'en' ? 'en-GB' : 'nb-NO', { weekday: 'short', day: 'numeric', month: 'short' });
  const fmtT = (s) => s ? s.slice(11, 16) : '';
  const hoursBetween = (a, b) => (parse(b) - parse(a)) / 36e5;
  const num = (x, d = 1) => (x == null ? '–' : Number(x).toLocaleString(S.lang === 'en' ? 'en-GB' : 'nb-NO', { maximumFractionDigits: d, minimumFractionDigits: 0 }));
  const addDays = (ds, n) => { const d = parse(ds); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const monday = (ds) => { const d = parse(ds); const w = (d.getDay() + 6) % 7; return addDays(ds, -w); };
  const isoWeek = (ds) => { const d = parse(ds); d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7)); const w1 = new Date(d.getFullYear(), 0, 4); return 1 + Math.round(((d - w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7); };
  const isMgr = () => S.user && (S.user.role === 'admin' || S.user.role === 'leder');
  const isAdmin = () => S.user && S.user.role === 'admin';
  const hasBaergen = () => S.user && (S.user.companies.includes('baergen') || isMgr());
  const jobName = (j) => (S.lang === 'en' ? j.name_en : j.name_no);
  const siteName = (s) => (S.lang === 'en' ? s.name_en : s.name_no);
  const myJobs = () => S.meta.jobs.filter((j) => j.active && (isMgr() || S.user.companies.includes(j.company)));

  function busy(btn, fn) {
    return async (ev) => {
      if (ev) ev.preventDefault();
      btn.disabled = true;
      try { await fn(); } catch (e) { toast(errText(e), true); } finally { btn.disabled = false; }
    };
  }

  function openDialog(title, body, actions) {
    const dlg = h('dialog', null, h('div', { class: 'dlg-body' }, h('h2', null, title), body, h('div', { class: 'row' }, actions)));
    document.body.append(dlg);
    dlg.addEventListener('close', () => dlg.remove());
    dlg.showModal();
    return dlg;
  }

  // ---------- Ramme ----------
  function layout(active, ...content) {
    const items = [
      ['#/', '⌂', t('nav_home')],
      hasBaergen() ? ['#/plukk', '🍓', t('nav_pick')] : null,
      ['#/timer', '⏱', t('nav_time')],
      ['#/fravaer', '☀', t('nav_absence')],
      isMgr() ? ['#/admin', '⚙', t('nav_admin')] : null,
      ['#/meg', '☺', t('nav_me')],
    ].filter(Boolean);
    return [
      h('header', { class: 'top' }, h('span', { class: 'brand' }, t('app_name')), h('span', { class: 'who' }, S.user.name)),
      h('nav', { class: 'bottom', 'aria-label': 'Meny' }, items.map(([href, ico, label]) =>
        h('a', { href, class: active === href ? 'active' : null, 'aria-current': active === href ? 'page' : null },
          h('span', { class: 'ico', 'aria-hidden': 'true' }, ico), label))),
      h('main', null, ...content),
    ];
  }

  // ---------- Innlogging ----------
  function viewLogin() {
    const email = h('input', { type: 'text', id: 'email', autocomplete: 'username', inputmode: 'email', autocapitalize: 'off', spellcheck: 'false', required: true });
    const pw = h('input', { type: 'password', id: 'pw', autocomplete: 'current-password', required: true });
    const msg = h('div');
    const btn = h('button', { type: 'submit', class: 'block' }, t('login'));
    const form = h('form', { class: 'card' },
      h('img', { src: '/icon.svg', alt: '', class: 'logo' }),
      h('h1', { class: 'center' }, t('app_name')),
      msg,
      h('div', { class: 'field' }, h('label', { for: 'email' }, t('email_or_phone')), email),
      h('div', { class: 'field' }, h('label', { for: 'pw' }, t('password')), pw),
      btn,
      h('p', { class: 'small muted center' }, h('a', { href: '#', onclick: (e) => { e.preventDefault(); setLang(S.lang === 'no' ? 'en' : 'no'); } }, S.lang === 'no' ? 'English' : 'Norsk')));
    form.addEventListener('submit', busy(btn, async () => {
      msg.replaceChildren();
      try {
        const r = await api('POST', '/api/login', { email: email.value, password: pw.value });
        S.user = r.user; setLang(r.user.lang, true);
        await loadMeta();
        go('#/');
      } catch (e) {
        msg.replaceChildren(h('div', { class: 'notice error' }, errText(e)));
      }
    }));
    return [h('div', { class: 'login-wrap' }, form)];
  }

  function passwordForm(onDone) {
    const cur = h('input', { type: 'password', id: 'cur', autocomplete: 'current-password' });
    const nxt = h('input', { type: 'password', id: 'nxt', autocomplete: 'new-password', minlength: 8 });
    const btn = h('button', { type: 'submit' }, t('change_password'));
    const f = h('form', { class: 'card' },
      h('h2', null, t('change_password')),
      h('div', { class: 'field' }, h('label', { for: 'cur' }, t('current_password')), cur),
      h('div', { class: 'field' }, h('label', { for: 'nxt' }, t('new_password')), nxt), btn);
    f.addEventListener('submit', busy(btn, async () => {
      await api('POST', '/api/me/password', { current: cur.value, next: nxt.value });
      toast(t('saved')); cur.value = ''; nxt.value = '';
      S.user.must_change_password = false;
      if (onDone) onDone();
    }));
    return f;
  }

  function viewForcePassword() {
    return [h('div', { class: 'login-wrap' }, h('div', null,
      h('div', { class: 'notice' }, t('must_change')),
      passwordForm(() => go('#/'))))];
  }

  // ---------- Hjem ----------
  async function viewHome() {
    const [open, week] = await Promise.all([
      api('GET', '/api/time/open'),
      api('GET', `/api/time?from=${monday(todayStr())}&to=${todayStr()}${isMgr() ? '&user_id=' + S.user.id : ''}`),
    ]);
    const entries = week.entries;
    const sumHours = (list) => list.reduce((a, e) => a + hoursBetween(e.start, e.end || localNow()), 0);
    const today = sumHours(entries.filter((e) => e.start.slice(0, 10) === todayStr()));
    const wk = sumHours(entries);

    const clockCard = h('div', { class: 'card' });
    if (open.entry) {
      const job = S.meta.jobs.find((j) => j.id === open.entry.job_id);
      const elapsed = h('div', { class: 'big' });
      const tick = () => { const m = Math.max(0, Math.round(hoursBetween(open.entry.start, localNow()) * 60)); elapsed.textContent = `${Math.floor(m / 60)} t ${pad(m % 60)} min`; };
      tick(); const iv = setInterval(() => (document.body.contains(elapsed) ? tick() : clearInterval(iv)), 30000);
      const btn = h('button', { class: 'huge out' }, t('clock_out'));
      btn.addEventListener('click', busy(btn, async () => {
        const r = await api('POST', '/api/time/clock-out', {});
        if (r.capped) toast(t('capped'), true);
        render();
      }));
      clockCard.append(
        h('p', { class: 'muted' }, `${t('clocked_in_since')} ${fmtT(open.entry.start)} · ${job ? jobName(job) : ''}`),
        elapsed, h('div', { class: 'stack' }, btn));
    } else {
      const jobs = myJobs();
      let selected = Number(localStorage.getItem('lastJob')) || (jobs[0] && jobs[0].id);
      if (!jobs.some((j) => j.id === selected)) selected = jobs[0] && jobs[0].id;
      const list = h('div', { class: 'jobs', role: 'radiogroup', 'aria-label': t('choose_job') });
      const draw = () => list.replaceChildren(...jobs.map((j) => h('button', {
        class: 'job-btn' + (j.id === selected ? ' selected' : ''), role: 'radio', 'aria-checked': String(j.id === selected),
        onclick: () => { selected = j.id; draw(); },
      }, h('span', { class: 'dot', style: { background: j.color } }), jobName(j))));
      draw();
      const btn = h('button', { class: 'huge' }, t('clock_in'));
      btn.addEventListener('click', busy(btn, async () => {
        await api('POST', '/api/time/clock-in', { job_id: selected });
        localStorage.setItem('lastJob', selected);
        render();
      }));
      clockCard.append(h('p', { class: 'muted' }, t('not_clocked_in')), h('h3', null, t('choose_job')), list, h('div', { class: 'stack' }, btn));
    }

    return layout('#/',
      h('h1', null, `${t('hello')}, ${S.user.name.split(' ')[0]}!`),
      clockCard,
      h('div', { class: 'grid2' },
        h('div', { class: 'card center' }, h('div', { class: 'muted small' }, t('today_total')), h('div', { class: 'big' }, `${num(today)} ${t('hours_short')}`)),
        h('div', { class: 'card center' }, h('div', { class: 'muted small' }, t('week_total')), h('div', { class: 'big' }, `${num(wk)} ${t('hours_short')}`))),
      hasBaergen() ? h('a', { href: '#/plukk', class: 'btn secondary block' }, '🍓 ', t('pick_title')) : null);
  }

  // ---------- Plukk ----------
  const itemName = (i) => (S.lang === 'en' ? i.name_en : i.name_no);
  const qtyText = (p) => (p.unit === 'kg' ? `${num(p.kg, 2)} ${t('kg')}` : `${p.baskets} ${t('basket_size', { g: p.basket_grams })}`);

  async function viewPick() {
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    const date = params.get('d') || todayStr();
    const sites = S.meta.sites.filter((s) => s.active);
    const items = S.meta.items.filter((i) => i.active);
    let site = Number(localStorage.getItem('lastSite')) || (sites[0] && sites[0].id);
    if (!sites.some((s) => s.id === site)) site = sites[0] && sites[0].id;
    let item = Number(localStorage.getItem('lastItem')) || (items[0] && items[0].id);
    if (!items.some((i) => i.id === item)) item = items[0] && items[0].id;
    const cur = () => items.find((i) => i.id === item);

    const dateIn = h('input', { type: 'date', id: 'pdate', value: date, max: todayStr(), onchange: (e) => go(`#/plukk?d=${e.target.value}`) });
    const choice = (list, getSel, setSel, label, name) => {
      const box = h('div', { class: 'sites', role: 'radiogroup', 'aria-label': label });
      const draw = () => box.replaceChildren(...list.map((x) => h('button', {
        class: 'job-btn' + (x.id === getSel() ? ' selected' : ''), role: 'radio', 'aria-checked': String(x.id === getSel()),
        onclick: () => { setSel(x.id); draw(); drawQty(); },
      }, name(x))));
      draw();
      return box;
    };
    const qtyBox = h('div');
    const qtyHead = h('h3');
    let count;
    function drawQty() {
      const it = cur();
      if (!it) return;
      if (it.unit === 'kg') {
        qtyHead.textContent = `${t('quantity')} (${t('kg')})`;
        count = h('input', { type: 'text', inputmode: 'decimal', pattern: '[0-9]*[.,]?[0-9]*', autocomplete: 'off', id: 'qty', value: '', placeholder: '0,0', 'aria-label': t('kg') });
        count.classList.add('qty-kg');
        qtyBox.replaceChildren(count);
      } else {
        qtyHead.textContent = `${t('baskets')} (${t('basket_size', { g: it.grams })})`;
        count = h('input', { type: 'number', inputmode: 'numeric', min: 0, id: 'qty', value: '0', 'aria-label': t('baskets') });
        const step = (n) => () => { count.value = Math.max(0, (Number(count.value) || 0) + n); };
        qtyBox.replaceChildren(h('div', { class: 'stepper' },
          h('button', { class: 'secondary', onclick: step(-10), 'aria-label': '−10' }, '−10'),
          h('button', { class: 'secondary', onclick: step(-1), 'aria-label': '−1' }, '−1'),
          count,
          h('button', { class: 'secondary', onclick: step(1), 'aria-label': '+1' }, '+1'),
          h('button', { class: 'secondary', onclick: step(10), 'aria-label': '+10' }, '+10')));
      }
    }
    const itemBox = choice(items, () => item, (v) => { item = v; }, t('product'), itemName);
    const siteBox = choice(sites, () => site, (v) => { site = v; }, t('site'), siteName);
    drawQty();

    const btn = h('button', { class: 'huge' }, t('register'));
    btn.addEventListener('click', busy(btn, async () => {
      const r = await api('POST', '/api/picks', { date: dateIn.value, site_id: site, item_id: item, quantity: String(count.value).replace(',', '.') });
      localStorage.setItem('lastSite', site); localStorage.setItem('lastItem', item);
      toast(`${t('saved')}: ${qtyText({ ...r.pick, unit: cur().unit })}`);
      render();
    }));

    const mine = (await api('GET', `/api/picks?from=${date}&to=${date}`)).picks.filter((p) => p.user_id === S.user.id);
    const total = mine.reduce((a, p) => a + p.kg, 0);
    const list = mine.length ? h('ul', { class: 'list' }, mine.map((p) => {
      const del = h('button', { class: 'ghost', 'aria-label': t('delete') }, '✕');
      del.addEventListener('click', busy(del, async () => { if (!confirm(t('confirm_delete'))) return; await api('DELETE', `/api/picks/${p.id}`); render(); }));
      return h('li', { class: 'spread' },
        h('span', null, h('strong', null, S.lang === 'en' ? p.item_en : p.item_no), h('br'),
          h('span', { class: 'small' }, qtyText(p)), h('span', { class: 'muted small' }, ` · ${S.lang === 'en' ? p.site_en : p.site_no}`)),
        h('span', { class: 'row' }, h('span', null, `${num(p.kg)} ${t('kg')}`), del));
    })) : h('p', { class: 'muted' }, t('no_entries'));

    return layout('#/plukk',
      h('h1', null, t('pick_title')),
      h('div', { class: 'card' },
        h('div', { class: 'field' }, h('label', { for: 'pdate' }, t('date')), dateIn),
        items.length > 1 ? [h('h3', null, t('product')), itemBox] : null,
        h('h3', null, t('site')), siteBox,
        qtyHead, qtyBox,
        h('div', { class: 'stack' }, btn)),
      h('div', { class: 'card' }, h('div', { class: 'spread' }, h('h2', null, t('today_picks')), h('strong', null, `${num(total)} ${t('kg')}`)), list));
  }

  // ---------- Timer ----------
  function entryDialog(entry, onSaved, opts = {}) {
    const jobs = opts.allJobs ? S.meta.jobs.filter((j) => j.active) : myJobs();
    const d = h('input', { type: 'date', id: 'edate', value: entry ? entry.start.slice(0, 10) : todayStr(), max: todayStr() });
    const s = h('input', { type: 'time', id: 'estart', value: entry ? fmtT(entry.start) : '07:00' });
    const e = h('input', { type: 'time', id: 'eend', value: entry && entry.end ? fmtT(entry.end) : '15:00' });
    const job = h('select', { id: 'ejob' }, jobs.map((j) => h('option', { value: j.id }, jobName(j))));
    if (entry) job.value = entry.job_id; else if (localStorage.getItem('lastJob')) job.value = localStorage.getItem('lastJob');
    const note = h('input', { type: 'text', id: 'enote', value: entry ? entry.note || '' : '', maxlength: 500 });
    let userSel = null;
    if (opts.users) {
      userSel = h('select', { id: 'euser' }, opts.users.filter((u) => u.active).map((u) => h('option', { value: u.id }, u.name)));
      if (entry) userSel.value = entry.user_id;
    }
    const msg = h('div');
    const save = h('button', null, t('save'));
    const dlg = openDialog(entry ? t('edit') : t('add_manual'), h('div', null, msg,
      userSel ? h('div', { class: 'field' }, h('label', { for: 'euser' }, t('employee')), userSel) : null,
      h('div', { class: 'field' }, h('label', { for: 'edate' }, t('date')), d),
      h('div', { class: 'grid2' }, h('div', { class: 'field' }, h('label', { for: 'estart' }, t('start')), s), h('div', { class: 'field' }, h('label', { for: 'eend' }, t('end')), e)),
      h('div', { class: 'field' }, h('label', { for: 'ejob' }, t('job')), job),
      h('div', { class: 'field' }, h('label', { for: 'enote' }, t('note')), note)),
    [save, h('button', { class: 'secondary', onclick: () => dlg.close() }, t('cancel'))]);
    save.addEventListener('click', async () => {
      save.disabled = true; msg.replaceChildren();
      const start = `${d.value}T${s.value}`;
      // Slutt før start betyr over midnatt.
      let endDate = d.value; if (e.value <= s.value) endDate = addDays(d.value, 1);
      const body = { start, end: `${endDate}T${e.value}`, job_id: Number(job.value), note: note.value };
      if (userSel) body.user_id = Number(userSel.value);
      try {
        if (entry) await api('PATCH', `/api/time/${entry.id}`, body); else await api('POST', '/api/time', body);
        dlg.close(); toast(t('saved')); onSaved();
      } catch (err) { msg.replaceChildren(h('div', { class: 'notice error' }, errText(err))); } finally { save.disabled = false; }
    });
  }

  function entryRow(e, { showUser, onChange, canEdit }) {
    const job = S.meta.jobs.find((j) => j.id === e.job_id);
    const hours = e.end ? hoursBetween(e.start, e.end) : null;
    const actions = [];
    if (canEdit && e.end) {
      actions.push(h('button', { class: 'ghost', onclick: () => entryDialog(e, onChange, { allJobs: isMgr(), users: showUser ? S.usersCache : null }) }, t('edit')));
      const del = h('button', { class: 'ghost', 'aria-label': t('delete') }, '✕');
      del.addEventListener('click', busy(del, async () => { if (!confirm(t('confirm_delete'))) return; await api('DELETE', `/api/time/${e.id}`); onChange(); }));
      actions.push(del);
    }
    return h('li', null,
      h('div', { class: 'spread' },
        h('div', null,
          showUser ? h('strong', null, e.user_name, ' · ') : null,
          h('span', null, fmtD(e.start), ' ', fmtT(e.start), '–', e.end ? fmtT(e.end) : t('open_entry')),
          h('br'),
          h('span', { class: 'small muted' }, job ? jobName(job) : '', e.note ? ` · ${e.note}` : '')),
        h('div', { class: 'row' },
          h('strong', null, hours == null ? '' : `${num(hours, 2)} ${t('hours_short')}`))),
      h('div', { class: 'row small' },
        h('span', { class: 'badge ' + (e.status === 'approved' ? 'ok' : 'warn') }, t(e.status)),
        e.manual ? h('span', { class: 'badge' }, t('manual')) : null,
        ...actions));
  }

  async function viewTime() {
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    const mon = params.get('w') || monday(todayStr());
    const sun = addDays(mon, 6);
    const data = await api('GET', `/api/time?from=${mon}&to=${sun}${isMgr() ? '&user_id=' + S.user.id : ''}`);
    const sum = data.entries.reduce((a, e) => a + (e.end ? hoursBetween(e.start, e.end) : 0), 0);
    const list = data.entries.length
      ? h('ul', { class: 'list' }, data.entries.map((e) => entryRow(e, { canEdit: e.status !== 'approved' || isMgr(), onChange: render })))
      : h('p', { class: 'muted' }, t('no_entries'));
    return layout('#/timer',
      h('h1', null, t('my_hours')),
      h('div', { class: 'card' },
        h('div', { class: 'spread' },
          h('a', { href: `#/timer?w=${addDays(mon, -7)}`, class: 'btn secondary' }, t('prev_week')),
          h('strong', null, `${t('week')} ${isoWeek(mon)}`),
          mon < monday(todayStr()) ? h('a', { href: `#/timer?w=${addDays(mon, 7)}`, class: 'btn secondary' }, t('next_week')) : h('span')),
        h('p', { class: 'center muted' }, `${t('total')}: `, h('strong', null, `${num(sum, 2)} ${t('hours_short')}`)),
        list),
      h('button', { class: 'block secondary', onclick: () => entryDialog(null, render) }, '+ ', t('add_manual')));
  }

  // ---------- Fravær ----------
  async function viewAbsence() {
    const data = await api('GET', '/api/absences');
    const mine = data.absences.filter((a) => a.user_id === S.user.id);
    const type = h('select', { id: 'atype' }, ['ferie', 'permisjon', 'avspasering'].map((x) => h('option', { value: x }, t(x))));
    const from = h('input', { type: 'date', id: 'afrom', value: todayStr() });
    const to = h('input', { type: 'date', id: 'ato', value: todayStr() });
    const note = h('input', { type: 'text', id: 'anote', maxlength: 500 });
    const btn = h('button', { type: 'submit' }, t('request_absence'));
    const form = h('form', { class: 'card' },
      h('h2', null, t('request_absence')),
      h('div', { class: 'field' }, h('label', { for: 'atype' }, t('type')), type),
      h('div', { class: 'grid2' }, h('div', { class: 'field' }, h('label', { for: 'afrom' }, t('from')), from), h('div', { class: 'field' }, h('label', { for: 'ato' }, t('to')), to)),
      h('div', { class: 'field' }, h('label', { for: 'anote' }, t('note')), note), btn);
    form.addEventListener('submit', busy(btn, async () => {
      await api('POST', '/api/absences', { type: type.value, date_from: from.value, date_to: to.value, note: note.value });
      toast(t('saved')); render();
    }));
    const badge = (s) => h('span', { class: 'badge ' + (s === 'approved' ? 'ok' : s === 'rejected' ? 'bad' : 'warn') }, t(s));
    return layout('#/fravaer',
      h('h1', null, t('absence_title')),
      h('div', { class: 'notice' }, t('absence_info')),
      form,
      h('div', { class: 'card' }, mine.length ? h('ul', { class: 'list' }, mine.map((a) => {
        const del = a.status === 'requested' ? h('button', { class: 'ghost', 'aria-label': t('delete') }, '✕') : null;
        if (del) del.addEventListener('click', busy(del, async () => { if (!confirm(t('confirm_delete'))) return; await api('DELETE', `/api/absences/${a.id}`); render(); }));
        return h('li', { class: 'spread' }, h('span', null, h('strong', null, t(a.type)), h('br'), h('span', { class: 'small muted' }, `${fmtD(a.date_from)} – ${fmtD(a.date_to)}`)), h('span', { class: 'row' }, badge(a.status), del));
      })) : h('p', { class: 'muted' }, t('no_entries'))));
  }

  // ---------- Meg ----------
  function viewMe() {
    return layout('#/meg',
      h('h1', null, t('profile')),
      h('div', { class: 'card' },
        h('p', null, h('strong', null, S.user.name), h('br'), h('span', { class: 'muted' }, S.user.email || S.user.phone || '')),
        h('h3', null, t('language')),
        h('div', { class: 'row' },
          h('button', { class: S.lang === 'no' ? '' : 'secondary', onclick: () => setLang('no') }, 'Norsk'),
          h('button', { class: S.lang === 'en' ? '' : 'secondary', onclick: () => setLang('en') }, 'English'))),
      passwordForm(),
      h('button', { class: 'block danger', onclick: async () => { await api('POST', '/api/logout').catch(() => {}); S.user = null; go('#/login'); } }, t('logout')));
  }

  // ---------- Admin ----------
  function viewAdminMenu() {
    const links = [
      ['#/admin/godkjenning', t('admin_approve')],
      ['#/admin/fravaer', t('admin_absence')],
      ['#/admin/rapport', t('admin_report')],
      ['#/admin/plukk', t('admin_picking')],
      isAdmin() ? ['#/admin/ansatte', t('admin_users')] : null,
      isAdmin() ? ['#/admin/oppsett', t('admin_setup')] : null,
    ].filter(Boolean);
    return layout('#/admin', h('h1', null, t('nav_admin')), h('div', { class: 'admin-menu' }, links.map(([href, label]) => h('a', { href }, label, h('span', { 'aria-hidden': 'true' }, '›')))));
  }

  const back = () => h('p', null, h('a', { href: '#/admin' }, '← ', t('nav_admin')));

  async function loadUsers() {
    if (!S.usersCache) S.usersCache = (await api('GET', '/api/users')).users;
    return S.usersCache;
  }

  async function viewAdminApprove() {
    await loadUsers();
    const data = await api('GET', '/api/time?status=pending');
    const groups = new Map();
    for (const e of data.entries) { if (!groups.has(e.user_id)) groups.set(e.user_id, []); groups.get(e.user_id).push(e); }
    const content = [];
    if (!groups.size) content.push(h('div', { class: 'notice ok' }, t('nothing_pending')));
    for (const [, list] of groups) {
      const closed = list.filter((e) => e.end);
      const sum = closed.reduce((a, e) => a + hoursBetween(e.start, e.end), 0);
      const all = h('button', null, `${t('approve_all')} (${closed.length})`);
      all.addEventListener('click', busy(all, async () => { await api('POST', '/api/time/approve', { ids: closed.map((e) => e.id) }); render(); }));
      content.push(h('div', { class: 'card' },
        h('div', { class: 'spread' }, h('h2', null, list[0].user_name), h('strong', null, `${num(sum, 2)} ${t('hours_short')}`)),
        h('ul', { class: 'list' }, list.map((e) => {
          const li = entryRow(e, { canEdit: true, onChange: render });
          if (e.end) {
            const ok = h('button', { class: 'ghost' }, '✓ ', t('approve'));
            ok.addEventListener('click', busy(ok, async () => { await api('POST', '/api/time/approve', { ids: [e.id] }); render(); }));
            li.lastChild.append(ok);
          }
          return li;
        })),
        closed.length ? all : null));
    }
    return layout('#/admin', back(), h('h1', null, t('admin_approve')),
      h('button', { class: 'secondary block', onclick: () => entryDialog(null, render, { allJobs: true, users: S.usersCache }) }, '+ ', t('add_manual')),
      h('div', { class: 'stack' }), ...content);
  }

  async function viewAdminAbsence() {
    const data = await api('GET', '/api/absences');
    return layout('#/admin', back(), h('h1', null, t('admin_absence')),
      h('div', { class: 'card' }, data.absences.length ? h('ul', { class: 'list' }, data.absences.map((a) => {
        const act = [];
        if (a.status === 'requested') {
          for (const [st, label] of [['approved', t('decide_approve')], ['rejected', t('decide_reject')]]) {
            const b = h('button', { class: st === 'approved' ? '' : 'secondary' }, label);
            b.addEventListener('click', busy(b, async () => { await api('PATCH', `/api/absences/${a.id}`, { status: st }); render(); }));
            act.push(b);
          }
        } else act.push(h('span', { class: 'badge ' + (a.status === 'approved' ? 'ok' : 'bad') }, t(a.status)));
        return h('li', null, h('div', { class: 'spread' }, h('span', null, h('strong', null, a.user_name), ` · ${t(a.type)}`, h('br'),
          h('span', { class: 'small muted' }, `${fmtD(a.date_from)} – ${fmtD(a.date_to)}${a.note ? ' · ' + a.note : ''}`)), h('span', { class: 'row' }, act)));
      })) : h('p', { class: 'muted' }, t('no_entries'))));
  }

  async function viewAdminReport() {
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    const ym = params.get('m') || todayStr().slice(0, 7);
    const approvedOnly = params.get('a') === '1';
    const [y, m] = ym.split('-').map(Number);
    const data = await api('GET', `/api/reports/month?year=${y}&month=${m}${approvedOnly ? '&approved=1' : ''}`);
    const monthIn = h('input', { type: 'month', id: 'rmonth', value: ym, onchange: (e) => go(`#/admin/rapport?m=${e.target.value}${approvedOnly ? '&a=1' : ''}`) });
    const appr = h('input', { type: 'checkbox', id: 'rappr', checked: approvedOnly, onchange: (e) => go(`#/admin/rapport?m=${ym}${e.target.checked ? '&a=1' : ''}`) });
    const content = [];
    if (!data.rows.length) content.push(h('p', { class: 'muted' }, t('no_rows')));
    for (const comp of ['toppe', 'baergen']) {
      const rows = data.rows.filter((r) => r.company === comp);
      if (!rows.length) continue;
      const tot = rows.reduce((a, r) => ({ hours: a.hours + r.hours, ordinary: a.ordinary + r.ordinary, overtime: a.overtime + r.overtime, sh: a.sh + r.sundayHoliday }), { hours: 0, ordinary: 0, overtime: 0, sh: 0 });
      const stats = (vals) => h('div', { class: 'stats' }, vals.map(([label, v]) => h('div', null, h('span', { class: 'small muted' }, label), h('strong', null, v))));
      content.push(h('div', { class: 'card' },
        h('h2', null, rows[0].company_name),
        stats([[t('total'), num(tot.hours, 2)], [t('ordinary'), num(tot.ordinary, 2)], [t('overtime'), num(tot.overtime, 2)], [t('sunday_short'), num(tot.sh, 2)]]),
        h('ul', { class: 'list' }, rows.map((r) => h('li', null,
          h('div', { class: 'spread' }, h('strong', null, r.user_name),
            h('span', { class: 'row small' }, `${r.days} ${t('days').toLowerCase()}`, r.pending ? h('span', { class: 'badge warn' }, `${r.pending} ${t('not_pending')}`) : null)),
          stats([[t('total'), num(r.hours, 2)], [t('ordinary'), num(r.ordinary, 2)], [t('overtime'), r.averaging ? '–' : num(r.overtime, 2)], [t('sunday_short'), num(r.sundayHoliday, 2)]]),
          r.averaging ? h('div', { class: 'avg small' },
            h('div', null, h('strong', null, t('averaging')), ` · ${fmtD(r.averaging.periodStart)} – ${fmtD(r.averaging.periodEnd)} · ${num(r.averaging.planPerWeek)} ${t('hours_short')}/${t('week').toLowerCase()}`),
            h('div', null, `${t('worked_to_date')}: ${num(r.averaging.workedToDate, 2)} · ${t('plan_to_date')}: ${num(r.averaging.planToDate, 2)} `,
              h('span', { class: 'badge ' + (r.averaging.saldo > 0 ? 'warn' : 'ok') }, `${t('saldo')} ${r.averaging.saldo > 0 ? '+' : ''}${num(r.averaging.saldo, 2)}`)),
            r.averaging.ended ? h('div', null, h('strong', null, `${t('final_overtime')}: ${num(r.averaging.finalOvertime, 2)} ${t('hours_short')}`)) : null) : null,
          r.warnings.length ? h('div', { class: 'row small' }, h('strong', null, `${t('warnings')}:`), r.warnings.map((w) => h('span', { class: 'badge bad' }, t(w.type, { ...w, hours: num(w.hours, 2), date: w.date ? fmtD(w.date) : '', week: w.week ? fmtD(w.week) : '' })))) : null)))));
    }
    return layout('#/admin', back(), h('h1', null, t('admin_report')),
      h('div', { class: 'card' },
        h('div', { class: 'field' }, h('label', { for: 'rmonth' }, t('month')), monthIn),
        h('label', { class: 'check', for: 'rappr' }, appr, t('only_approved')),
        h('div', { class: 'stack' }, h('a', { class: 'btn secondary block', href: `/api/reports/month?year=${y}&month=${m}&format=csv${approvedOnly ? '&approved=1' : ''}`, download: '' }, '⬇ ', t('download_csv')))),
      ...content);
  }

  async function viewAdminPicking() {
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    const year = todayStr().slice(0, 4);
    const from = params.get('from') || `${year}-01-01`;
    const to = params.get('to') || todayStr();
    const itemSel = params.get('i') || '';
    const d = await api('GET', `/api/reports/picking?from=${from}&to=${to}${itemSel ? '&item_id=' + itemSel : ''}`);
    const fromIn = h('input', { type: 'date', id: 'pfrom', value: from });
    const toIn = h('input', { type: 'date', id: 'pto', value: to });
    const itemIn = h('select', { id: 'pitem' }, h('option', { value: '' }, t('all_products')), d.items.map((i) => h('option', { value: i.item_id }, S.lang === 'en' ? i.name_en : i.name_no)));
    itemIn.value = itemSel;
    const upd = () => go(`#/admin/plukk?from=${fromIn.value}&to=${toIn.value}${itemIn.value ? '&i=' + itemIn.value : ''}`);
    fromIn.addEventListener('change', upd); toIn.addEventListener('change', upd); itemIn.addEventListener('change', upd);
    const itemSummary = d.items.filter((i) => i.kg > 0);
    const maxDay = Math.max(1, ...d.days.map((x) => x.kg));
    const bar = (v, max) => { const b = h('div', { class: 'bar' }); b.style.width = `${Math.max(1, (v / max) * 100)}%`; return h('div', { class: 'bar-track' }, b); };
    return layout('#/admin', back(), h('h1', null, t('admin_picking')),
      h('div', { class: 'card' }, h('div', { class: 'grid2' },
        h('div', null, h('label', { for: 'pfrom' }, t('from')), fromIn), h('div', null, h('label', { for: 'pto' }, t('to')), toIn)),
        h('div', { class: 'field' }, h('label', { for: 'pitem' }, t('product')), itemIn)),
      !itemSel && itemSummary.length > 1 ? h('div', { class: 'card' }, h('h2', null, t('pick_items')), h('table', null, h('tbody', null,
        itemSummary.map((i) => h('tr', null, h('td', null, S.lang === 'en' ? i.name_en : i.name_no), h('td', { class: 'num' }, `${num(i.kg, 0)} ${t('kg')}`)))))) : null,
      h('div', { class: 'card center' }, h('div', { class: 'muted small' }, t('total_kg')), h('div', { class: 'big' }, `${num(d.total_kg, 0)} ${t('kg')}`), h('div', { class: 'muted' }, `${num(d.total_baskets, 0)} ${t('baskets_word')}`)),
      h('div', { class: 'card' }, h('h2', null, t('per_site')), h('div', { class: 'scroll-x' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, t('site')), h('th', { class: 'num' }, t('kg')), h('th', { class: 'num' }, t('plants')), h('th', { class: 'num' }, t('grams_per_plant')))),
        h('tbody', null, d.sites.map((s) => h('tr', null, h('td', null, siteName(s)), h('td', { class: 'num' }, num(s.kg, 0)), h('td', { class: 'num' }, s.plants ? num(s.plants, 0) : '–'), h('td', { class: 'num' }, num(s.grams_per_plant, 0)))))))),
      h('div', { class: 'card' }, h('h2', null, t('per_picker')), d.pickers.length ? h('div', { class: 'scroll-x' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, t('picker')), h('th', { class: 'num' }, t('kg')), h('th', { class: 'num' }, t('hours')), h('th', { class: 'num' }, t('baskets_per_hour')))),
        h('tbody', null, d.pickers.map((p) => h('tr', null, h('td', null, p.picker), h('td', { class: 'num' }, num(p.kg, 0)), h('td', { class: 'num' }, num(p.hours, 1)), h('td', { class: 'num' }, num(p.baskets_per_hour, 1))))))) : h('p', { class: 'muted' }, t('no_entries'))),
      h('div', { class: 'card' }, h('h2', null, t('per_day')), d.days.length ? h('table', null,
        h('tbody', null, d.days.slice().reverse().map((x) => h('tr', null, h('td', null, fmtD(x.date)), h('td', { class: 'num' }, `${num(x.kg, 0)} ${t('kg')}`), h('td', { class: 'barcell' }, bar(x.kg, maxDay)))))) : h('p', { class: 'muted' }, t('no_entries'))));
  }

  function userDialog(u) {
    const f = {
      name: h('input', { id: 'uname', value: u ? u.name : '' }),
      email: h('input', { id: 'uemail', type: 'email', value: u ? u.email : '' }),
      phone: h('input', { id: 'uphone', type: 'tel', value: u ? u.phone || '' : '' }),
      role: h('select', { id: 'urole' }, ['plukker', 'ansatt', 'leder', 'admin'].map((r) => h('option', { value: r }, t('role_' + r)))),
      lang: h('select', { id: 'ulang' }, h('option', { value: 'no' }, 'Norsk'), h('option', { value: 'en' }, 'English')),
      toppe: h('input', { type: 'checkbox', id: 'ctoppe', checked: u ? u.companies.includes('toppe') : true }),
      baergen: h('input', { type: 'checkbox', id: 'cbaergen', checked: u ? u.companies.includes('baergen') : false }),
      agreement: h('select', { id: 'uagr' }, ['standard', 'gjennomsnitt'].map((a) => h('option', { value: a }, t('agreement_' + a)))),
      avg_start: h('input', { id: 'uas', value: u ? u.avg_start || '05-01' : '05-01', pattern: '\\d{2}-\\d{2}' }),
      avg_end: h('input', { id: 'uae', value: u ? u.avg_end || '10-15' : '10-15', pattern: '\\d{2}-\\d{2}' }),
      plan: h('input', { id: 'upl', type: 'number', step: '0.5', value: u ? u.plan_hours_week || 37.5 : 37.5 }),
      es: h('input', { id: 'ues', type: 'date', value: u ? u.employment_start || '' : '' }),
      ee: h('input', { id: 'uee', type: 'date', value: u ? u.employment_end || '' : '' }),
      active: h('input', { type: 'checkbox', id: 'uact', checked: u ? u.active : true }),
    };
    f.role.value = u ? u.role : 'plukker'; f.lang.value = u ? u.lang : 'en'; f.agreement.value = u ? u.agreement_type : 'standard';
    const avgBox = h('div', null,
      h('div', { class: 'grid2' }, h('div', { class: 'field' }, h('label', { for: 'uas' }, t('avg_start')), f.avg_start), h('div', { class: 'field' }, h('label', { for: 'uae' }, t('avg_end')), f.avg_end)),
      h('div', { class: 'field' }, h('label', { for: 'upl' }, t('plan_hours_week')), f.plan));
    const syncAvg = () => { avgBox.hidden = f.agreement.value !== 'gjennomsnitt'; };
    f.agreement.addEventListener('change', syncAvg); syncAvg();
    const fld = (id, label, el) => h('div', { class: 'field' }, h('label', { for: id }, label), el);
    const msg = h('div');
    const save = h('button', null, t('save'));
    const dlg = openDialog(u ? u.name : t('new_user'), h('div', null, msg,
      fld('uname', t('name'), f.name), fld('uemail', t('email'), f.email), fld('uphone', t('phone'), f.phone),
      h('div', { class: 'grid2' }, fld('urole', t('role'), f.role), fld('ulang', t('language'), f.lang)),
      h('div', { class: 'field' }, h('label', null, t('companies')),
        h('label', { class: 'check', for: 'ctoppe' }, f.toppe, 'Toppe Gartneri'), h('label', { class: 'check', for: 'cbaergen' }, f.baergen, 'Bærgen AS')),
      fld('uagr', t('agreement'), f.agreement), avgBox,
      h('div', { class: 'grid2' }, fld('ues', t('employment_start'), f.es), fld('uee', t('employment_end'), f.ee)),
      u ? h('label', { class: 'check', for: 'uact' }, f.active, t('active')) : null),
    [save, h('button', { class: 'secondary', onclick: () => dlg.close() }, t('cancel'))]);
    save.addEventListener('click', async () => {
      save.disabled = true; msg.replaceChildren();
      const body = {
        name: f.name.value, email: f.email.value, phone: f.phone.value, role: f.role.value, lang: f.lang.value,
        companies: [f.toppe.checked && 'toppe', f.baergen.checked && 'baergen'].filter(Boolean),
        agreement_type: f.agreement.value, avg_start: f.avg_start.value, avg_end: f.avg_end.value, plan_hours_week: Number(f.plan.value),
        employment_start: f.es.value || null, employment_end: f.ee.value || null,
      };
      if (u) body.active = f.active.checked;
      try {
        const r = u ? await api('PATCH', `/api/users/${u.id}`, body) : await api('POST', '/api/users', body);
        dlg.close(); S.usersCache = null;
        if (r.temp_password) showTemp(r.user.name, r.temp_password); else toast(t('saved'));
        render();
      } catch (err) { msg.replaceChildren(h('div', { class: 'notice error' }, errText(err))); } finally { save.disabled = false; }
    });
  }

  function showTemp(name, pw) {
    const dlg = openDialog(t('reset_password'), h('div', { class: 'notice ok' }, t('temp_password_info', { name, pw })), [h('button', { onclick: () => dlg.close() }, t('close'))]);
  }

  async function viewAdminUsers() {
    S.usersCache = null;
    const users = await loadUsers();
    return layout('#/admin', back(), h('h1', null, t('admin_users')),
      h('button', { class: 'block', onclick: () => userDialog(null) }, '+ ', t('new_user')),
      h('div', { class: 'card' }, h('ul', { class: 'list' }, users.map((u) => {
        const reset = h('button', { class: 'ghost' }, t('reset_short'));
        reset.addEventListener('click', busy(reset, async () => { const r = await api('POST', `/api/users/${u.id}/reset-password`); showTemp(u.name, r.temp_password); }));
        return h('li', null, h('div', { class: 'spread' },
          h('span', null, h('strong', null, u.name), u.active ? null : h('span', { class: 'badge bad' }, t('inactive')), h('br'),
            h('span', { class: 'small muted' }, `${t('role_' + u.role)} · ${u.companies.map((c) => (c === 'toppe' ? 'Toppe Gartneri' : 'Bærgen AS')).join(', ')}${u.agreement_type === 'gjennomsnitt' ? ' · ' + t('agreement_gjennomsnitt') : ''}`)),
          h('span', { class: 'row' }, h('button', { class: 'ghost', onclick: () => userDialog(u) }, t('edit')), reset)));
      }))));
  }

  async function viewAdminSetup() {
    await loadMeta();
    const jobRow = (j) => {
      const no = h('input', { value: j.name_no, 'aria-label': t('name_no') });
      const en = h('input', { value: j.name_en, 'aria-label': t('name_en') });
      const comp = h('select', { 'aria-label': t('company') }, h('option', { value: 'toppe' }, 'Toppe Gartneri'), h('option', { value: 'baergen' }, 'Bærgen AS'));
      comp.value = j.company;
      const pick = h('input', { type: 'checkbox', checked: !!j.is_picking });
      const act = h('input', { type: 'checkbox', checked: !!j.active });
      const save = h('button', { class: 'secondary' }, t('save'));
      save.addEventListener('click', busy(save, async () => { await api('PATCH', `/api/jobs/${j.id}`, { name_no: no.value, name_en: en.value, company: comp.value, is_picking: pick.checked, active: act.checked }); await loadMeta(); toast(t('saved')); }));
      return h('li', { class: 'stack' }, h('div', { class: 'grid2' }, no, en), comp,
        h('div', { class: 'row' }, h('label', { class: 'check' }, pick, t('is_picking')), h('label', { class: 'check' }, act, t('active')), save));
    };
    const siteRow = (s) => {
      const no = h('input', { value: s.name_no, 'aria-label': t('name_no') });
      const en = h('input', { value: s.name_en, 'aria-label': t('name_en') });
      const plants = h('input', { type: 'number', value: s.plants ?? '', placeholder: t('plants'), 'aria-label': t('plants') });
      const act = h('input', { type: 'checkbox', checked: !!s.active });
      const save = h('button', { class: 'secondary' }, t('save'));
      save.addEventListener('click', busy(save, async () => { await api('PATCH', `/api/sites/${s.id}`, { name_no: no.value, name_en: en.value, plants: plants.value, active: act.checked }); await loadMeta(); toast(t('saved')); }));
      return h('li', { class: 'stack' }, h('div', { class: 'grid2' }, no, en), plants, h('div', { class: 'row' }, h('label', { class: 'check' }, act, t('active')), save));
    };
    const itemRow = (it) => {
      const no = h('input', { value: it.name_no, 'aria-label': t('name_no') });
      const en = h('input', { value: it.name_en, 'aria-label': t('name_en') });
      const unit = h('select', { 'aria-label': t('unit') }, h('option', { value: 'kurv' }, t('unit_kurv')), h('option', { value: 'kg' }, t('unit_kg')));
      unit.value = it.unit;
      const grams = h('input', { type: 'number', value: it.grams ?? 400, 'aria-label': t('grams_per_basket'), placeholder: t('grams_per_basket') });
      const sync = () => { grams.hidden = unit.value !== 'kurv'; };
      unit.addEventListener('change', sync); sync();
      const act = h('input', { type: 'checkbox', checked: !!it.active });
      const save = h('button', { class: 'secondary' }, t('save'));
      save.addEventListener('click', busy(save, async () => { await api('PATCH', `/api/pick-items/${it.id}`, { name_no: no.value, name_en: en.value, unit: unit.value, grams: Number(grams.value), active: act.checked }); await loadMeta(); toast(t('saved')); }));
      return h('li', { class: 'stack' }, h('div', { class: 'grid2' }, no, en), h('div', { class: 'grid2' }, unit, grams), h('div', { class: 'row' }, h('label', { class: 'check' }, act, t('active')), save));
    };
    const newItem = h('button', { class: 'secondary block' }, '+ ', t('add'));
    newItem.addEventListener('click', busy(newItem, async () => { const n = prompt(t('name_no')); if (!n) return; await api('POST', '/api/pick-items', { name_no: n, name_en: n, unit: 'kg' }); render(); }));
    const newJob = h('button', { class: 'secondary block' }, '+ ', t('add'));
    newJob.addEventListener('click', busy(newJob, async () => { const n = prompt(t('name_no')); if (!n) return; await api('POST', '/api/jobs', { name_no: n, name_en: n, company: 'toppe' }); render(); }));
    const newSite = h('button', { class: 'secondary block' }, '+ ', t('add'));
    newSite.addEventListener('click', busy(newSite, async () => { const n = prompt(t('name_no')); if (!n) return; await api('POST', '/api/sites', { name_no: n, name_en: n }); render(); }));
    return layout('#/admin', back(), h('h1', null, t('admin_setup')),
      h('div', { class: 'card' }, h('h2', null, t('jobs')), h('ul', { class: 'list' }, S.meta.jobs.map(jobRow)), newJob),
      h('div', { class: 'card' }, h('h2', null, t('pick_items')), h('ul', { class: 'list' }, S.meta.items.map(itemRow)), newItem),
      h('div', { class: 'card' }, h('h2', null, t('sites')), h('ul', { class: 'list' }, S.meta.sites.map(siteRow)), newSite));
  }

  // ---------- Oppstart og ruting ----------
  async function loadMeta() { S.meta = await api('GET', '/api/meta'); }

  function setLang(lang, silent) {
    S.lang = lang; localStorage.setItem('lang', lang);
    document.documentElement.lang = lang === 'en' ? 'en' : 'nb';
    if (S.user && !silent) api('PATCH', '/api/me', { lang }).catch(() => {});
    if (!silent) render();
  }

  const ROUTES = {
    '/': viewHome, '/plukk': viewPick, '/timer': viewTime, '/fravaer': viewAbsence, '/meg': viewMe,
    '/admin': viewAdminMenu, '/admin/godkjenning': viewAdminApprove, '/admin/fravaer': viewAdminAbsence,
    '/admin/rapport': viewAdminReport, '/admin/plukk': viewAdminPicking, '/admin/ansatte': viewAdminUsers, '/admin/oppsett': viewAdminSetup,
  };

  let renderSeq = 0;
  async function render() {
    const seq = ++renderSeq;
    const app = document.getElementById('app');
    const path = (location.hash.replace(/^#/, '').split('?')[0]) || '/';
    let nodes;
    try {
      if (!S.user) {
        try { S.user = (await api('GET', '/api/me')).user; setLang(S.user.lang, true); await loadMeta(); } catch { S.user = null; }
      }
      if (!S.user) nodes = viewLogin();
      else if (S.user.must_change_password) nodes = viewForcePassword();
      else {
        const isAdminPath = path.startsWith('/admin');
        const view = ROUTES[path] && (!isAdminPath || isMgr()) ? ROUTES[path] : viewHome;
        nodes = await view();
      }
    } catch (e) {
      nodes = [h('main', null, h('div', { class: 'notice error' }, errText(e)), h('button', { onclick: render }, '↻'))];
    }
    if (seq !== renderSeq) return;
    app.replaceChildren(...[].concat(nodes));
    window.scrollTo(0, 0);
  }

  window.addEventListener('hashchange', render);
  window.addEventListener('offline', () => toast(t('offline'), true));
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  document.documentElement.lang = S.lang === 'en' ? 'en' : 'nb';
  render();
})();
