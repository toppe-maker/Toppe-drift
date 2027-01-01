/* Toppe Drift – klient. Ren JavaScript, ingen byggesteg. */
(() => {
  'use strict';

  const S = { user: null, meta: null, lang: localStorage.getItem('lang') || 'no' };

  // ---------- Hjelpere ----------
  const t = (key, vars = {}) => {
    const dict = window.I18N[S.lang] || window.I18N.no;
    let s = dict[key] ?? (S.lang !== 'no' ? window.I18N.en[key] : undefined) ?? window.I18N.no[key] ?? key;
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


  // ---------- Ikoner (egne linjeikoner, 24×24) ----------
  const ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    clipboard: '<rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 4V2.5h6V4M9 11h6M9 15h6"/>',
    book: '<path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
    gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M2.5 12h3M18.5 12h3M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1"/>',
    berry: '<path d="M12 8c-4 0-7 2-7 5.5C5 17.5 8.5 21 12 21s7-3.5 7-7.5C19 10 16 8 12 8z"/><path d="M8.5 5 12 7.5 15.5 5M12 7.5V3"/><path d="M10 13h.01M14 13h.01M12 16h.01"/>',
    check: '<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><path d="m8 12.2 2.8 2.8L16 9.2"/>',
    alert: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.2h.01"/>',
    drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
    sprout: '<path d="M12 21v-9"/><path d="M12 12C12 7.5 8.5 5 4 5c0 4.5 3.5 7 8 7zM12 10c0-4 3-6.5 8-6.5 0 4.5-3 6.5-8 6.5z"/>',
    flask: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3"/><path d="M7.5 15h9"/>',
    box: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>',
    snow: '<path d="M12 2.5v19M3.8 7.3l16.4 9.4M3.8 16.7 20.2 7.3"/><path d="m9.2 4.3 2.8 2 2.8-2M9.2 19.7l2.8-2 2.8 2"/>',
    folder: '<path d="M3 6.5a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
    play: '<circle cx="12" cy="12" r="9"/><path d="m10 8.5 5.5 3.5-5.5 3.5z"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    page: '<path d="M6 3h12v18H6z"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    medal: '<circle cx="12" cy="9" r="5"/><path d="m9.3 13.3-1.6 7.7 4.3-2.4 4.3 2.4-1.6-7.7"/>',
    inbox: '<path d="M3 13h5l1.5 2.5h5L16 13h5"/><path d="M5.5 5h13l2.5 8v6H3v-6z"/>',
    chev: '<path d="m9 6 6 6-6 6"/>',
    back: '<path d="m15 6-6 6 6 6"/>',
    logout: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h11"/>',
    leaf: '<path d="M5 20C5 10 11 4.5 20 4.5 20 13.5 14.5 19 6 19.5"/><path d="M5 20c3-4.5 6-7.5 10-9.5"/>',
    shield: '<path d="M12 3 4 6v6c0 4.5 3.5 8 8 9 4.5-1 8-4.5 8-9V6z"/><path d="M12 9v6M9 12h6"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    image: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-9 8.5"/>',
  };
  function icon(name, cls) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'icon' + (cls ? ' ' + cls : ''));
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.8'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    s.innerHTML = ICONS[name] || '';
    return s;
  }
  // Gruppert liste med ikon, tekst, undertekst, merketall og pil.
  // tone: leaf (vanlig), berry (problem/avvik), pollen (haster), sky (lesing)
  function listGroup(title, rows, opts = {}) {
    const items = rows.filter(Boolean).map((r) => h('a', { href: r.href, class: 'lg-row', ...(r.external ? { target: '_blank', rel: 'noopener' } : {}) },
      r.icon ? h('span', { class: 'lg-ico tone-' + (r.tone || 'leaf') }, icon(r.icon)) : null,
      h('span', { class: 'lg-text' }, h('span', { class: 'lg-label' }, r.label), r.sub ? h('span', { class: 'lg-sub' }, r.sub) : null),
      r.badge ? h('span', { class: 'badge ' + (r.badgeTone || 'warn') }, r.badge) : null,
      icon('chev', 'lg-chev')));
    if (!items.length) return null;
    return h('section', { class: 'lg' + (opts.compact ? ' compact' : '') }, title ? h('h2', { class: 'lg-title' }, title) : null, h('div', { class: 'lg-box' }, items));
  }

  const backLink = (href, label) => h('a', { href, class: 'backlink' }, icon('back'), h('span', null, label));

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
    if (/^(missing|invalid)_field:/.test(code)) return t('required');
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
  const fmtD = (s) => parse(s).toLocaleDateString(LOC(), { weekday: 'short', day: 'numeric', month: 'short' });
  const fmtT = (s) => s ? s.slice(11, 16) : '';
  const hoursBetween = (a, b) => (parse(b) - parse(a)) / 36e5;
  const num = (x, d = 1) => (x == null ? '–' : Number(x).toLocaleString(LOC(), { maximumFractionDigits: d, minimumFractionDigits: 0 }));
  const addDays = (ds, n) => { const d = parse(ds); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const monday = (ds) => { const d = parse(ds); const w = (d.getDay() + 6) % 7; return addDays(ds, -w); };
  const isoWeek = (ds) => { const d = parse(ds); d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7)); const w1 = new Date(d.getFullYear(), 0, 4); return 1 + Math.round(((d - w1) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7); };
  const LOC = () => ({ en: 'en-GB', uk: 'uk-UA' }[S.lang] || 'nb-NO');
  const HU = () => ({ en: 'h', uk: 'год' }[S.lang] || 't'); // timer/hours
  const isMgr = () => S.user && (S.user.role === 'admin' || S.user.role === 'leder');
  const isAdmin = () => S.user && S.user.role === 'admin';
  const hasBaergen = () => S.user && (S.user.companies.includes('baergen') || isMgr());
  const jobName = (j) => (S.lang !== 'no' ? j.name_en : j.name_no);
  const siteName = (s) => (S.lang !== 'no' ? s.name_en : s.name_no);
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
    const map = { '#/timer': '#/meg', '#/fravaer': '#/meg', '#/plukk': '#/reg', '#/plantevern': '#/handbok', '#/prover': '#/handbok' };
    active = map[active] || active;
    const items = [
      ['#/', 'home', t('nav_home')],
      ['#/plan', 'calendar', t('nav_plan')],
      ['#/reg', 'clipboard', t('nav_reg')],
      ['#/handbok', 'book', t('handbook')],
      isMgr() ? ['#/admin', 'gear', t('nav_admin')] : null,
      ['#/meg', 'user', t('nav_me')],
    ].filter(Boolean);
    const initials = S.user.name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
    return [
      h('header', { class: 'top' },
        h('a', { href: '#/', class: 'brand' }, icon('leaf', 'brand-mark'), h('span', null, t('app_name'))),
        h('a', { href: '#/meg', class: 'avatar', title: S.user.name, 'aria-label': S.user.name }, initials)),
      h('nav', { class: 'bottom', 'aria-label': t('menu') }, items.map(([href, ico, label]) =>
        h('a', { href, class: active === href ? 'active' : null, 'aria-current': active === href ? 'page' : null }, icon(ico, 'nav-ico'), h('span', null, label)))),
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
      h('p', { class: 'small muted center langlinks' }, [['no', 'Norsk'], ['en', 'English'], ['uk', 'Українська']].filter(([k]) => k !== S.lang)
        .map(([k, n], i) => [i ? ' · ' : '', h('a', { href: '#', lang: k === 'no' ? 'nb' : k, onclick: (e) => { e.preventDefault(); S.loginLangPicked = true; setLang(k); } }, n)])));
    form.addEventListener('submit', busy(btn, async () => {
      msg.replaceChildren();
      try {
        const r = await api('POST', '/api/login', { email: email.value, password: pw.value });
        // Språk valgt på innloggingssiden lagres på profilen
        if (S.loginLangPicked && S.lang !== r.user.lang) { r.user.lang = S.lang; api('PATCH', '/api/me', { lang: S.lang }).catch(() => {}); }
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

    const clockCard = h('div', { class: 'clock' });
    if (open.entry) {
      const job = S.meta.jobs.find((j) => j.id === open.entry.job_id);
      const elapsed = h('div', { class: 'big' });
      const tick = () => { const m = Math.max(0, Math.round(hoursBetween(open.entry.start, localNow()) * 60)); elapsed.textContent = `${Math.floor(m / 60)} ${HU()} ${pad(m % 60)} min`; };
      tick(); const iv = setInterval(() => (document.body.contains(elapsed) ? tick() : clearInterval(iv)), 30000);
      const btn = h('button', { class: 'huge out' }, t('clock_out'));
      btn.addEventListener('click', busy(btn, async () => {
        const r = await api('POST', '/api/time/clock-out', {});
        if (r.capped) toast(t('capped'), true);
        // Spør (valgfritt) hva de jobbet med, hvis de har oppgaver i dag
        const d = await api('GET', '/api/plan/day').catch(() => null);
        if (d && d.tasks.some((x) => !x.done_at || x.date === d.date)) go('#/plan/dagslutt'); else render();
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

    const day = await api('GET', '/api/plan/day').catch(() => null);
    const ld = parse(todayStr()).toLocaleDateString(LOC(), { weekday: 'long', day: 'numeric', month: 'long' });
    const longDate = ld.charAt(0).toUpperCase() + ld.slice(1);
    const mine = day && day.mine;
    const others = day ? day.who.filter((w) => w.user_id !== S.user.id) : [];
    const shiftBig = mine && !mine.off ? h('div', { class: 'ticket-shift' }, mine.start, h('span', { class: 'ticket-dash' }, '–'), mine.end)
      : h('div', { class: 'ticket-shift none' }, mine && mine.absence ? t('abs_' + mine.absence) : t('no_shift_today'));
    const ticket = h('section', { class: 'ticket' },
      h('div', { class: 'ticket-head' }, h('span', { class: 'ticket-date' }, longDate), h('a', { href: '#/timer', class: 'ticket-hours' }, `${num(today)} ${HU()} ${t('today_l')} · ${num(wk)} ${HU()} ${t('this_week_l')}`)),
      h('div', { class: 'ticket-label' }, t('your_shift')), shiftBig,
      others.length ? h('p', { class: 'ticket-others' }, `${t('working_today')}: ${others.map((w) => w.name.split(' ')[0]).join(', ')}`) : null,
      clockCard);
    // Daglig leder (admin) uten egen vakt i dag: vis hvem som jobber i dag i stedet for «din vakt»; innstempling ligger i en lukket boks.
    const chief = isAdmin() && !(mine && !mine.off && mine.start) && !open.entry;
    const todayCard = chief ? h('section', { class: 'ticket chief' },
      h('div', { class: 'ticket-head' }, h('span', { class: 'ticket-date' }, longDate), h('a', { href: '#/plan', class: 'ticket-hours' }, t('wk_open_plan'))),
      h('div', { class: 'ticket-label' }, t('working_today')),
      others.length ? h('ul', { class: 'today-who' }, others.map((w) => h('li', null, h('span', null, w.name.split(' ')[0]),
        h('span', { class: 'today-t' }, w.shift.absence ? t('abs_' + w.shift.absence) : `${w.shift.start.slice(0, 5)}–${w.shift.end.slice(0, 5)}`))))
        : h('p', { class: 'ticket-others' }, t('nobody_today')),
      h('details', { class: 'self-clock' }, h('summary', null, t('clock_self')), clockCard)) : null;
    const tasks = day ? day.tasks : [];
    const openT = tasks.filter((x) => !x.done_at);
    const own = h('input', { id: 'owntask', placeholder: t('own_task_ph'), 'aria-label': t('own_task_ph') });
    const add = h('button', { class: 'secondary', type: 'button', 'aria-label': t('add') }, '+');
    add.addEventListener('click', busy(add, async () => { if (!own.value.trim()) return; await api('POST', '/api/tasks', { title: own.value.trim(), date: todayStr() }); render(); }));
    const taskBox = h('section', { class: 'panel' },
      h('div', { class: 'spread' }, h('h2', null, t('todays_tasks'), openT.length ? h('span', { class: 'count' }, openT.length) : null), h('a', { href: '#/plan', class: 'small' }, t('my_week'))),
      tasks.length ? h('ul', { class: 'list tasks' }, [...openT, ...tasks.filter((x) => x.done_at)].map((x) => taskRow(x, { time: true, fullDay: shiftHours(mine) || 7.5 }))) : h('p', { class: 'muted' }, t('no_tasks_today')),
      h('div', { class: 'row nowrap addrow' }, own, add));
    // Leder: kort sammendrag av uka øverst, med lenke til hele ukeoversikten (lettere å finne på mobil).
    const weekCard = isMgr() ? (() => {
      const box = h('a', { href: '#/uke', class: 'wkh' }, h('div', { class: 'wkh-head' }, h('strong', null, t('wk_title')), h('span', { class: 'wkh-open' }, t('wkh_open'), ' ›')), h('p', { class: 'small muted' }, '…'));
      (async () => {
        const d = await api('GET', '/api/dashboard');
        const fact = (label, val, cls) => h('div', { class: 'wkh-f' + (cls ? ' ' + cls : '') }, h('span', null, label), h('strong', null, val));
        const wd = d.weather ? d.weather.days : [];
        const cold = wd.filter((x) => x.night_min != null).sort((a, b) => a.night_min - b.night_min)[0];
        const windy = wd.filter((x) => x.wind_max != null).sort((a, b) => b.wind_max - a.wind_max)[0];
        const waiting = d.attention.reduce((a, x) => a + x.count, 0);
        const openTasks = d.todo.filter((x) => !x.done);
        box.replaceChildren(h('div', { class: 'wkh-head' }, h('strong', null, `${t('wk_title')} · ${t('week')} ${Number(d.week.slice(6))}`), h('span', { class: 'wkh-open' }, t('wkh_open'), ' ›')),
          h('div', { class: 'wkh-grid' },
            fact(t('wk_needs_you'), String(waiting), waiting ? 'warn' : ''),
            cold ? fact(t('wx_coldest_night'), `${num(cold.night_min, 1)}°`, cold.night_min < 0 ? 'frost' : '') : null,
            windy ? fact(t('wx_strongest_wind'), `${num(windy.wind_max, 0)} m/s`, windy.wind_max >= 10 ? 'warn' : '') : null,
            fact(t('wk_salad'), String(d.salad.length + d.standing.length)),
            fact(t('wk_tasks'), `${openTasks.filter((x) => !x.assignees.length).length} / ${openTasks.length}`, null),
            fact(t('wk_plants'), d.totals.plants ? d.totals.plants.toLocaleString(LOC()) : '–'),
            fact(t('ev_kurs'), String(d.courses.filter((c) => c.week === d.week).length))),
          h('p', { class: 'small muted' }, t('wkh_tasks_hint')));
      })().catch(() => box.replaceChildren(h('div', { class: 'wkh-head' }, h('strong', null, t('wk_title')), h('span', { class: 'wkh-open' }, t('wkh_open'), ' ›'))));
      return box;
    })() : null;
    return layout('#/',
      h('h1', { class: 'greet' }, `${t('hello')}, ${S.user.name.split(' ')[0]}`),
      announcementsBox(), hoursReminder(), weekCard, chief ? todayCard : ticket, taskBox,
      listGroup(t('shortcuts'), [
        isMgr() ? { href: '#/uke', icon: 'calendar', tone: 'sky', label: t('wk_title'), sub: t('wk_sub') } : null,
        { href: '#/mine-vakter', icon: 'clock', tone: 'leaf', label: t('my_shifts'), sub: t('my_shifts_short') },
        hasBaergen() ? { href: '#/plukk', icon: 'berry', tone: 'berry', label: t('pick_title'), sub: t('pick_sub') } : null,
        { href: '#/skjema?kind=sjekkliste', icon: 'check', label: t('checklists') },
        { href: '#/skjema?kind=avvik', icon: 'alert', tone: 'berry', label: t('report_deviation') },
        { href: '#/handbok', icon: 'book', tone: 'sky', label: t('handbook') },
      ]));
  }


  // ---------- Beskjeder ----------
  // Øverst på Hjem: beskjeder fra leder på den ansattes språk, med «Lest». Mangler oversettelsen ennå, vises norsk + Google Oversetter.
  function announcementText(a) {
    const l = S.lang;
    return (l === 'uk' && a.body_uk) || (l === 'en' && a.body_en) || a.body_no;
  }
  function announcementsBox() {
    const box = h('div', { class: 'ann-wrap' });
    (async () => {
      const list = (await api('GET', '/api/announcements')).announcements;
      if (!list.length && !isMgr()) return;
      const unread = list.filter((a) => !a.read), read = list.filter((a) => a.read);
      const card = (a) => {
        const txt = announcementText(a);
        const untranslated = S.lang !== 'no' && txt === a.body_no;
        const gt = untranslated ? h('a', { class: 'btn secondary small ann-gt', href: `https://translate.google.com/?sl=no&tl=${S.lang === 'uk' ? 'uk' : 'en'}&op=translate&text=${encodeURIComponent(a.body_no)}`, target: '_blank', rel: 'noopener' }, '🌐 ', t('ann_google')) : null;
        const ok = a.read ? null : h('button', { class: 'secondary small' }, '✓ ', t('ann_read'));
        if (ok) ok.addEventListener('click', busy(ok, async () => { await api('POST', `/api/announcements/${a.id}/read`); render(); }));
        return h('article', { class: 'ann' + (a.important ? ' important' : '') + (a.read ? ' read' : '') },
          h('div', { class: 'ann-head' }, h('strong', null, a.important ? '⚠ ' : '', t('ann_from', { name: (a.by_name || '').split(' ')[0] })), h('span', { class: 'small muted' }, fmtDT(a.created_at))),
          h('p', { class: 'ann-text' }, txt),
          h('div', { class: 'row' }, ok, gt));
      };
      box.replaceChildren(...[ // replaceChildren skriver null som tekst, så tomme deler filtreres bort
        isMgr() ? h('div', { class: 'spread ann-top' }, h('span', { class: 'small muted' }, list.length ? t('ann_title') : t('ann_none_mgr')), h('a', { href: '#/admin/beskjeder', class: 'small' }, '+ ', t('ann_write'))) : null,
        ...unread.map(card),
        read.length ? h('details', { class: 'ann-old' }, h('summary', null, t('ann_earlier', { n: read.length })), ...read.map(card)) : null].filter(Boolean));
    })().catch(() => {});
    return box;
  }

  async function viewAdminAnnouncements() {
    const d = await api('GET', '/api/announcements/all');
    const inWeek = (() => { const x = new Date(); x.setDate(x.getDate() + 7); return x.toISOString().slice(0, 10); })();
    const body = h('textarea', { id: 'an_body', rows: 5, placeholder: t('ann_ph') });
    const comp = h('select', { id: 'an_comp' }, h('option', { value: 'all' }, t('ann_all')), h('option', { value: 'toppe' }, 'Toppe Gartneri'), h('option', { value: 'baergen' }, 'Bærgen'));
    const exp = h('input', { id: 'an_exp', type: 'date', value: inWeek });
    const imp = h('input', { id: 'an_imp', type: 'checkbox' });
    const msg = h('div');
    const pub = h('button', null, t('ann_publish'));
    pub.addEventListener('click', busy(pub, async () => {
      try { await api('POST', '/api/announcements', { body_no: body.value, company: comp.value, expires_on: exp.value || null, important: imp.checked }); toast(t('ann_published')); render(); }
      catch (err) { msg.replaceChildren(h('div', { class: 'notice error' }, errText(err))); }
    }));
    const item = (a) => {
      const end = h('button', { class: 'ghost small' }, a.active ? t('ann_stop') : t('ann_restart'));
      end.addEventListener('click', busy(end, async () => { await api('PATCH', `/api/announcements/${a.id}`, { active: !a.active }); render(); }));
      const del = h('button', { class: 'ghost small' }, t('delete'));
      del.addEventListener('click', busy(del, async () => { if (!confirm(t('confirm_delete'))) return; await api('DELETE', `/api/announcements/${a.id}`); render(); }));
      const total = a.read_by.length + a.not_read.length;
      return h('li', { class: 'ann-admin' + (a.live ? '' : ' ended') },
        h('div', { class: 'ann-head' }, h('span', { class: 'badge ' + (a.live ? 'ok' : '') }, a.live ? t('ann_live') : t('ann_ended')),
          a.important ? h('span', { class: 'badge warn' }, t('ann_important')) : null,
          a.translated ? h('span', { class: 'badge ok' }, t('ann_translated')) : null,
          h('span', { class: 'small muted' }, `${fmtDT(a.created_at)}${a.expires_on ? ' · ' + t('ann_until', { d: fmtD(a.expires_on) }) : ''}${a.company !== 'all' ? ' · ' + (a.company === 'toppe' ? 'Toppe Gartneri' : 'Bærgen') : ''}`)),
        h('p', { class: 'ann-text' }, a.body_no),
        h('details', null, h('summary', null, t('ann_read_by', { a: a.read_by.length, b: total })),
          a.read_by.length ? h('p', { class: 'small' }, `${t('ann_has_read')}: ${a.read_by.map((r) => r.name.split(' ')[0]).join(', ')}`) : null,
          a.not_read.length ? h('p', { class: 'small muted' }, `${t('ann_not_read')}: ${a.not_read.map((n) => n.split(' ')[0]).join(', ')}`) : null),
        h('div', { class: 'row' }, end, del));
    };
    return layout('#/admin', backLink('#/admin', t('nav_admin')), h('h1', null, t('ann_admin_title')),
      h('section', { class: 'card' }, h('h2', null, t('ann_new')),
        field('an_body', t('ann_text'), body, t('ann_text_hint')),
        h('div', { class: 'grid2' }, field('an_comp', t('ann_to'), comp), field('an_exp', t('ann_show_until'), exp)),
        h('label', { class: 'check', for: 'an_imp' }, imp, ' ', t('ann_important_label')),
        msg, pub),
      h('section', { class: 'card' }, h('h2', null, t('ann_list')),
        d.announcements.length ? h('ul', { class: 'plain' }, d.announcements.map(item)) : h('p', { class: 'muted' }, t('no_entries'))));
  }

  // ---------- Avsjekk av timeføring ----------
  const shortDay = (x) => `${dayNames()[(new Date(x + 'T12:00:00').getDay() + 6) % 7].toLowerCase()} ${Number(x.slice(8, 10))}.${Number(x.slice(5, 7))}.`;
  // Påminnelse på Hjem: dager med vakt i planen uten førte timer (siste 14 dager). Tydeligere fredag–søndag.
  function hoursReminder() {
    const box = h('div', { class: 'hm-wrap' });
    (async () => {
      const days = (await api('GET', '/api/hours-missing/me')).days;
      if (!days.length) return;
      const wd = new Date().getDay(); const weekend = wd === 5 || wd === 6 || wd === 0;
      box.replaceChildren(h('section', { class: 'hm' + (weekend ? ' strong' : '') },
        h('strong', null, weekend ? t('hm_weekend') : t('hm_title')),
        h('p', { class: 'small' }, t('hm_text')),
        h('ul', { class: 'hm-days' }, days.map((x) => {
          const b = h('button', { class: 'secondary small' }, t('hm_log'));
          b.addEventListener('click', () => entryDialog(null, render, { prefill: x }));
          return h('li', null, h('span', null, h('strong', null, shortDay(x.date)), h('span', { class: 'muted' }, ` ${x.start.slice(0, 5)}–${x.end.slice(0, 5)}`)), b);
        }))));
    })().catch(() => {});
    return box;
  }

  async function viewHoursMissing() {
    const days = Number(qs().get('dager')) || 14;
    const d = await api('GET', `/api/hours-missing?days=${days}`);
    const sel = h('select', { id: 'hm_days', 'aria-label': t('hm_period') }, [7, 14, 31, 62].map((n) => h('option', { value: n }, t('hm_last_days', { n }))));
    sel.value = String(days);
    sel.addEventListener('change', () => go(`#/admin/mangler-timer?dager=${sel.value}`));
    const total = d.users.reduce((a, u) => a + u.days.length, 0);
    return layout('#/admin', backLink('#/admin', t('nav_admin')), h('h1', null, t('hm_admin_title')),
      h('p', { class: 'muted' }, t('hm_admin_intro', { d: fmtD(d.from) })),
      h('div', { class: 'row' }, sel),
      h('section', { class: 'card' },
        d.users.length ? [h('p', null, h('strong', null, t('hm_total', { n: total, p: d.users.length }))),
          h('ul', { class: 'plain hm-admin' }, d.users.map((u) => h('li', null,
            h('div', { class: 'spread' }, h('strong', null, u.name), h('span', { class: 'badge warn' }, String(u.days.length))),
            h('div', { class: 'wk-chips' }, u.days.map((x) => h('span', { class: 'wk-chip' }, shortDay(x.date), ' ', h('span', { class: 'muted' }, `${x.start.slice(0, 5)}–${x.end.slice(0, 5)}`)))))))]
          : h('p', { class: 'ok-text' }, t('hm_none'))),
      h('p', { class: 'small muted' }, t('hm_admin_note')));
  }

  // ---------- Ukeoversikt (leder) ----------
  // Vaktkart (hvem jobber når), det som venter på godkjenning, dag for dag og opplæring.
  async function viewWeek() {
    const w = qs().get('uke') || '';
    const d = await api('GET', '/api/dashboard' + (w ? `?week=${w}` : ''));
    const dn = dayNames();
    const dd = (s) => `${Number(s.slice(8, 10))}.${Number(s.slice(5, 7))}.`;
    const first = (n) => n.split(' ')[0];
    const short = (x) => x.slice(0, 5).replace(/^0/, '').replace(':00', '');

    const nav = h('div', { class: 'wk-nav' },
      h('a', { class: 'wk-arrow', href: `#/uke?uke=${d.prev}`, 'aria-label': t('wk_prev') }, '‹'),
      h('div', { class: 'wk-title' }, h('h1', null, `${t('week').charAt(0).toUpperCase()}${t('week').slice(1)} ${Number(d.week.slice(6))}`),
        h('div', { class: 'wk-range' }, `${dd(d.dates[0])}–${dd(d.dates[6])} ${d.dates[6].slice(0, 4)}`)),
      h('a', { class: 'wk-arrow', href: `#/uke?uke=${d.next}`, 'aria-label': t('wk_next') }, '›'));
    const isThis = d.dates.includes(d.today);

    // Venter på deg
    const att = h('section', { class: 'wk-att' + (d.attention.length ? '' : ' calm') }, h('h2', null, t('wk_needs_you')),
      d.attention.length ? h('div', { class: 'wk-att-list' }, d.attention.map((a) => h('a', { href: a.link, class: 'wk-att-row' },
        h('span', { class: 'wk-att-n' }, String(a.count)), h('span', null, t('att_' + a.key)), icon('chev', 'lg-chev'))))
        : h('p', null, t('wk_nothing')));

    // Vaktkart
    const START = 6, END = 20;
    const bar = (sh) => {
      if (!sh || sh.off || !sh.start) return null;
      const m = (x) => Number(x.slice(0, 2)) + Number(x.slice(3)) / 60;
      const a = Math.max(0, (m(sh.start) - START) / (END - START)), b = Math.min(1, (m(sh.end) - START) / (END - START));
      const el = h('span', { class: 'wk-bar' }); // CSP: stil settes via CSSOM, ikke style-attributt
      el.style.left = `${(a * 100).toFixed(1)}%`; el.style.width = `${Math.max(4, (b - a) * 100).toFixed(1)}%`;
      return el;
    };
    const cell = (sh, i) => {
      const today = d.dates[i] === d.today;
      if (sh && sh.absence) return h('div', { class: 'wk-cell abs' + (today ? ' today' : '') }, h('span', { class: 'wk-time' }, t('abs_' + sh.absence)));
      if (!sh || sh.off || !sh.start) return h('div', { class: 'wk-cell off' + (today ? ' today' : '') });
      const flag = d.holidays[i] && sh.template;
      return h('div', { class: 'wk-cell on' + (today ? ' today' : '') + (flag ? ' holflag' : ''), title: flag ? t('hol_flag_title', { name: d.holidays[i] }) : `${sh.start}–${sh.end}` },
        h('span', { class: 'wk-track' }, bar(sh)), h('span', { class: 'wk-time' }, `${short(sh.start)}–${short(sh.end)}`));
    };
    const grid = d.people.length ? h('div', { class: 'wk-grid', role: 'table', 'aria-label': t('wk_who') },
      h('div', { class: 'wk-row head', role: 'row' }, h('div', { class: 'wk-name' }),
        d.dates.map((x, i) => h('div', { class: 'wk-day' + (x === d.today ? ' today' : '') + (d.holidays[i] ? ' red' : ''), role: 'columnheader', title: d.holidays[i] || null }, h('span', null, dn[i]), h('small', null, dd(x))))),
      d.people.map((p) => h('div', { class: 'wk-row', role: 'row' },
        h('div', { class: 'wk-name', title: p.name }, h('span', null, first(p.name)), h('small', null, `${num(p.hours, 1)} ${HU()}`)),
        p.days.map(cell))),
      h('div', { class: 'wk-row foot', role: 'row' }, h('div', { class: 'wk-name' }, h('small', null, t('wk_on_duty'))),
        d.per_day.map((n, i) => h('div', { class: 'wk-count' + (d.dates[i] === d.today ? ' today' : '') }, n ? String(n) : '–'))))
      : h('p', { class: 'muted' }, t('wk_nobody'));
    const who = h('section', { class: 'card wk-who' }, h('div', { class: 'spread' }, h('h2', null, t('wk_who')), h('a', { href: `#/plan?week=${d.week}`, class: 'small' }, t('wk_open_plan'))),
      h('div', { class: 'wk-scroll' }, grid),
      d.not_planned.length ? h('p', { class: 'small muted' }, `${t('wk_not_planned')}: ${d.not_planned.map(first).join(', ')}`) : null);

    // Dag for dag
    const EV = { kurs: ['calendar', 'sky'], delivery: ['box', 'sky'], order: ['leaf', 'leaf'], maint: ['gear', 'pollen'], maint_due: ['gear', 'pollen'], task: ['check', 'ink'], absence: ['sun', 'sky'] };
    const evRow = (e) => {
      const [ic, tone] = EV[e.type] || ['check', 'ink'];
      const sub = [];
      if (e.type === 'absence') sub.push(`${t('abs_' + e.kind)} ${dd(e.from)}–${dd(e.to)}`, e.pending ? t('wk_pending') : null);
      if (e.who && e.who.length) sub.push(e.who.map(first).join(', '));
      if (e.type === 'kurs') sub.push(e.time, e.capacity ? `${e.signed_up ?? 0}/${e.capacity} ${t('wk_signed')}` : null);
      if (e.overdue) sub.push(t('wk_overdue', { d: dd(e.due) }));
      const body = [h('span', { class: 'wk-ev-ico tone-' + tone }, icon(ic)),
        h('span', { class: 'wk-ev-text' }, h('span', { class: 'wk-ev-kind' }, t('ev_' + e.type)), h('span', { class: 'wk-ev-title' }, e.title),
          sub.filter(Boolean).length ? h('span', { class: 'wk-ev-sub' + (e.overdue ? ' late' : '') }, sub.filter(Boolean).join(' · ')) : null),
        e.done ? h('span', { class: 'badge ok' }, '✓') : null].filter(Boolean);
      return e.link ? h('a', { href: e.link, class: 'wk-ev' + (e.done ? ' done' : '') }, ...body) : h('div', { class: 'wk-ev' + (e.done ? ' done' : '') }, ...body);
    };
    const dayBlocks = d.days.map((x, i) => h('div', { class: 'wk-dblock' + (x.date === d.today ? ' today' : '') + (x.items.length ? '' : ' empty') },
      h('div', { class: 'wk-dhead' }, h('strong', null, dn[i]), h('span', null, dd(x.date)), x.date === d.today ? h('span', { class: 'badge ok' }, t('wk_today')) : null,
        d.holidays[i] ? h('span', { class: 'badge bad' }, d.holidays[i]) : null),
      x.items.length ? h('div', { class: 'wk-evs' }, x.items.map(evRow)) : h('div', { class: 'wk-none' }, t('wk_empty_day'))));
    const agenda = h('section', { class: 'card wk-agenda' }, h('h2', null, t('wk_days')),
      d.week_items.length ? h('div', { class: 'wk-dblock' }, h('div', { class: 'wk-dhead' }, h('strong', null, t('wk_during'))), h('div', { class: 'wk-evs' }, d.week_items.map(evRow))) : null,
      dayBlocks);

    // Opplæring
    const trTitle = (x) => L3(x, 'title');
    const training = h('section', { class: 'card wk-train' }, h('div', { class: 'spread' }, h('h2', null, t('wk_training')), h('a', { href: '#/admin/opplaering', class: 'small' }, t('wk_training_all'))),
      d.training.every((x) => !x.done.length) ? h('p', { class: 'small muted' }, t('wk_training_none')) : null,
      d.training.length ? h('div', { class: 'wk-tlist' }, d.training.map((x) => h('details', { class: 'wk-trow' },
        h('summary', null, h('span', { class: 'wk-tname' }, trTitle(x)),
          h('span', { class: 'wk-tmeter', role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(x.total), 'aria-valuenow': String(x.done.length) },
            (() => { const el = h('span'); el.style.width = `${x.total ? (x.done.length / x.total) * 100 : 0}%`; return el; })()),
          h('span', { class: 'wk-tcount' }, t('wk_training_of', { a: x.done.length, b: x.total }))),
        x.expiring.length ? h('p', { class: 'small late' }, `${t('wk_training_expiring')}: ${x.expiring.map((e) => `${first(e.name)} (${dd(e.expires)})`).join(', ')}`) : null,
        x.done.length ? h('p', { class: 'small' }, `${t('wk_training_done')}: ${x.done.map(first).join(', ')}`) : null,
        x.missing.length ? h('p', { class: 'small muted' }, `${t('wk_training_missing')}: ${x.missing.map(first).join(', ')}`) : null))) : null);

    // Salatbestillinger
    const qtyTxt = (l) => `${l.qty != null ? num(l.qty, 1) : '?'} ${l.unit || ''}`.trim();
    const DS = (x) => x ? `${dn[(new Date(x + 'T12:00:00').getDay() + 6) % 7].toLowerCase()} ${dd(x)}` : '';
    const salad = h('section', { class: 'card wk-salad' }, h('div', { class: 'spread' }, h('h2', null, t('wk_salad')), h('a', { href: '#/pakking', class: 'small' }, t('packing'))),
      d.salad.length || d.standing.length ? h('div', { class: 'wk-olist' },
        d.salad.map((o) => h('a', { href: o.link, class: 'wk-order' },
          h('div', { class: 'wk-ohead' }, h('strong', null, o.name), h('span', { class: 'muted' }, DS(o.delivery_date)), h('span', { class: 'badge ' + (o.status === 'sendt' ? 'ok' : o.status === 'pakket' ? 'ok' : '') }, t('ost_' + o.status))),
          h('ul', { class: 'wk-olines' }, o.lines.map((l) => h('li', null, h('span', { class: 'wk-q' }, qtyTxt(l)), h('span', null, l.name)))))),
        d.standing.map((c) => h('div', { class: 'wk-order expected' },
          h('div', { class: 'wk-ohead' }, h('strong', null, c.name), h('span', { class: 'badge warn' }, t('wk_standing_expected'))),
          h('ul', { class: 'wk-olines' }, c.lines.map((l) => h('li', null, h('span', { class: 'wk-q' }, l.qty != null ? qtyTxt(l) : t('wk_qty_unknown')), h('span', null, l.name)))),
          h('a', { href: `#/ordre/ny?kunde=${c.customer_id}`, class: 'btn secondary small' }, t('wk_make_order')))))
        : h('p', { class: 'muted' }, t('wk_no_orders')));

    // Oppgaver – fordeling
    const staff = d.staff;
    const meId = S.user.id;
    const assignSel = (x) => {
      const sel = h('select', { class: 'wk-assign', 'aria-label': t('wk_assign_to', { task: x.title }) }, h('option', { value: '' }, t('wk_unassigned')), staff.map((u) => h('option', { value: u.id }, first(u.name))));
      sel.value = x.assignees.length === 1 && x.assignees[0].user_id ? String(x.assignees[0].user_id) : '';
      if (x.assignees.length > 1) sel.prepend(h('option', { value: '__multi', selected: true }, x.assignees.map((a) => first(a.name)).join(', ')));
      sel.addEventListener('change', async () => {
        if (sel.value === '__multi') return;
        try {
          if (x.type === 'maint_due') await api('PATCH', `/api/maint/${x.id}`, { responsible_id: sel.value ? Number(sel.value) : null });
          else await api('PATCH', `/api/tasks/${x.id}`, { user_ids: sel.value ? [Number(sel.value)] : [] });
          toast(t('saved')); render();
        }
        catch (err) { toast(errText(err), true); }
      });
      return sel;
    };
    const taskRow = (x) => h('li', { class: 'wk-task' + (x.done ? ' done' : '') },
      h('span', { class: 'wk-ev-ico tone-' + (x.type === 'task' ? 'ink' : 'pollen') }, icon(x.type === 'task' ? 'check' : 'gear')),
      h('a', { href: x.link, class: 'wk-task-t' }, h('span', { class: 'wk-ev-title' }, x.title),
        h('span', { class: 'wk-ev-sub' + (x.overdue ? ' late' : '') }, [x.date ? DS(x.date) : t('wk_during'), x.overdue ? t('wk_overdue', { d: dd(x.due) }) : null, x.vendor].filter(Boolean).join(' · '))),
      x.done ? h('span', { class: 'badge ok' }, '✓') : (isAdmin() ? assignSel(x) : h('span', { class: 'small muted' }, x.assignees.map((a) => first(a.name)).join(', ') || t('wk_unassigned'))));
    const open = d.todo.filter((x) => !x.done);
    const mine = open.filter((x) => x.assignees.some((a) => a.user_id === meId));
    const unassigned = open.filter((x) => !x.assignees.length);
    const others = open.filter((x) => !mine.includes(x) && !unassigned.includes(x));
    const doneN = d.todo.filter((x) => x.done).length;
    const grp = (label, list, cls) => list.length ? h('div', { class: 'wk-tgroup ' + (cls || '') }, h('h3', null, label, h('span', { class: 'wk-tn' }, String(list.length))), h('ul', { class: 'wk-tasks' }, list.map(taskRow))) : null;
    const tasksCard = h('section', { class: 'card wk-todo' }, h('div', { class: 'spread' }, h('h2', null, t('wk_tasks')),
        isAdmin() ? h('a', { href: `#/plan/ny?week=${d.week}`, class: 'btn secondary small' }, '+ ', t('new_task')) : null),
      open.length ? null : h('p', { class: 'muted' }, t('wk_no_tasks')),
      grp(t('wk_mine'), mine, 'mine'), grp(t('wk_unassigned_h'), unassigned, 'free'), grp(t('wk_others'), others),
      doneN ? h('p', { class: 'small muted' }, t('wk_done_n', { n: doneN })) : null);

    // Kurs
    const courseRow = (c) => h('li', { class: 'wk-course' }, h('span', { class: 'wk-cdate' }, h('strong', null, DS(c.date)), c.time ? h('span', null, c.time) : null),
      h('span', { class: 'wk-ctitle' }, c.title, c.week !== d.week ? h('span', { class: 'badge' }, t('wk_next_week')) : null),
      c.capacity ? h('span', { class: 'wk-cfill' }, h('span', { class: 'wk-tmeter' }, (() => { const e = h('span'); e.style.width = `${Math.min(100, ((c.signed_up || 0) / c.capacity) * 100)}%`; return e; })()),
        h('span', { class: 'small' }, `${c.signed_up ?? 0}/${c.capacity}`)) : null);
    const courses = h('section', { class: 'card wk-courses' }, h('h2', null, t('wk_courses')),
      d.courses.length ? h('ul', { class: 'wk-clist' }, d.courses.map(courseRow)) : h('p', { class: 'muted' }, t('wk_no_courses')));

    // Planter som leveres
    const plants = h('section', { class: 'card wk-plants' }, h('div', { class: 'spread' }, h('h2', null, t('wk_plants')), h('a', { href: '#/mottak', class: 'small' }, t('goods_receipt'))),
      d.deliveries.length ? [
        h('div', { class: 'sow-total' }, h('strong', null, `${d.totals.plants.toLocaleString(LOC())} ${t('sow_plants')}`), d.totals.trays != null ? h('span', null, `${num(d.totals.trays, 1)} ${t('sow_trays_short')}`) : null),
        h('ul', { class: 'wk-dlist' }, d.deliveries.map((x) => h('li', null, h('a', { href: x.link }, h('strong', null, x.title)),
          h('span', { class: 'badge ' + (x.status === 'ventet' ? '' : x.status === 'avvik' ? 'bad' : 'ok') }, x.status === 'ventet' ? t('wk_coming') : t('wk_received')),
          h('div', { class: 'small muted' }, [x.plants ? `${x.plants.toLocaleString(LOC())} ${t('sow_plants')}` : null, x.trays != null ? `${num(x.trays, 1)} ${t('sow_trays_short')}` : null,
            x.expected_date ? DS(x.expected_date) : null].filter(Boolean).join(' · ')),
          x.other.length ? h('div', { class: 'small' }, `${t('wk_also')}: ${x.other.join(', ')}${x.other_count > x.other.length ? ' …' : ''}`) : null)))]
        : h('p', { class: 'muted' }, t('wk_no_deliveries')));

    // Husk denne uka (planteplanen m.m.)
    const huskList = h('ul', { class: 'wk-husk' }, d.husk.map((x) => h('li', null, h('span', { class: 'wk-hdot' }),
      h('span', { class: 'wk-htext' }, h('strong', null, x.title), x.detail ? h('span', { class: 'small muted' }, x.detail) : null, x.source === 'planteplan' ? h('span', { class: 'small muted' }, t('wk_from_plan')) : null),
      isMgr() ? (() => { const b = h('button', { class: 'ghost small', 'aria-label': t('remove') }, '✕'); b.addEventListener('click', async () => { if (!confirm(t('confirm_delete'))) return; await api('DELETE', `/api/calendar/${x.id}`); render(); }); return b; })() : null)));
    const huskIn = h('input', { type: 'text', placeholder: t('wk_husk_ph'), 'aria-label': t('wk_husk_add') });
    const huskBtn = h('button', { class: 'secondary' }, t('add'));
    huskBtn.addEventListener('click', busy(huskBtn, async () => { if (!huskIn.value.trim()) { huskIn.focus(); return; } await api('POST', '/api/calendar', { kind: 'husk', week: d.week, title: huskIn.value }); render(); }));
    huskIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') huskBtn.click(); });
    const husk = h('section', { class: 'card wk-huskcard' }, h('h2', null, t('wk_husk')),
      d.husk.length ? huskList : h('p', { class: 'muted' }, t('wk_no_husk')),
      isMgr() ? h('div', { class: 'row nowrap wk-hadd' }, huskIn, huskBtn) : null);

    // Sådd forrige uke
    const sow = h('section', { class: 'card wk-sow' }, h('div', { class: 'spread' }, h('h2', null, t('wk_sowed', { w: Number(d.sowing.week.slice(6)) })), h('a', { href: `#/saing?week=${d.sowing.week}`, class: 'small' }, t('sow_title'))),
      d.sowing.rows.length ? [
        h('div', { class: 'sow-total' }, h('strong', null, `${num(d.sowing.trays, 1)} ${t('sow_trays_short')}`), h('span', { class: 'muted' }, `${(d.sowing.trays * d.sowing.plants_per_tray).toLocaleString(LOC())} ${t('sow_plants')}`)),
        h('div', { class: 'wk-chips' }, d.sowing.rows.map((r) => h('span', { class: 'wk-chip' }, r.variety, ' ', h('strong', null, num(r.trays, 1)))))]
        : h('p', { class: 'muted' }, t('wk_no_sowing')));

    // Vær på Toppe – neste 5 dager
    const SYM = [[/thunder/, '⛈'], [/snow/, '🌨'], [/sleet/, '🌨'], [/heavyrain/, '🌧'], [/lightrain/, '🌦'], [/rain/, '🌧'], [/fog/, '🌫'], [/partlycloudy/, '⛅'], [/fair/, '🌤'], [/cloudy/, '☁️'], [/clearsky_night/, '🌙'], [/clearsky/, '☀️']];
    const sym = (c) => { const m = SYM.find(([re]) => re.test(c || '')); return m ? m[1] : '·'; };
    const deg = (v) => (v == null ? '–' : `${num(v, 1)}°`);
    const dayShort = (x) => (x === d.today ? t('wk_today') : dn[(new Date(x + 'T12:00:00').getDay() + 6) % 7]);
    let weatherCard = null;
    if (d.weather && d.weather.days.length) {
      const wd = d.weather.days;
      const cold = wd.filter((x) => x.night_min != null).sort((a, b) => a.night_min - b.night_min)[0];
      const windy = wd.filter((x) => x.wind_max != null).sort((a, b) => b.wind_max - a.wind_max)[0];
      const arrow = (dir) => { const e = h('span', { class: 'wxf-dir', 'aria-hidden': 'true' }, '↓'); if (dir != null) e.style.transform = `rotate(${dir}deg)`; return e; };
      weatherCard = h('section', { class: 'card wk-wx' }, h('div', { class: 'spread' }, h('h2', null, t('wx_title')), h('span', { class: 'small muted' }, t('wx_source'))),
        h('div', { class: 'wxf-head' },
          cold ? h('div', { class: 'wxf-key' + (cold.night_min < 0 ? ' frost' : '') }, h('span', null, t('wx_coldest_night')), h('strong', null, deg(cold.night_min)), h('span', null, t('wx_night_to', { d: dayShort(cold.date).toLowerCase() }))) : null,
          windy ? h('div', { class: 'wxf-key' + (windy.wind_max >= 15 ? ' storm' : windy.wind_max >= 10 ? ' windy' : '') }, h('span', null, t('wx_strongest_wind')), h('strong', null, `${num(windy.wind_max, 1)} m/s`),
            h('span', null, [windy.gust_max != null ? t('wx_gust', { n: num(windy.gust_max, 1) }) : null, dayShort(windy.date).toLowerCase()].filter(Boolean).join(' · '))) : null),
        h('div', { class: 'wxf-days' }, wd.map((x) => h('div', { class: 'wxf-day' + (x.date === d.today ? ' today' : '') },
          h('span', { class: 'wxf-dn' }, dayShort(x.date)), h('span', { class: 'wxf-sym', title: x.symbol || '' }, sym(x.symbol)),
          h('span', { class: 'wxf-max' }, deg(x.max)),
          h('span', { class: 'wxf-night' + (x.night_min != null && x.night_min < 0 ? ' frost' : '') }, h('small', null, t('wx_night')), deg(x.night_min)),
          h('span', { class: 'wxf-wind' + (x.wind_max >= 15 ? ' storm' : x.wind_max >= 10 ? ' windy' : '') }, arrow(x.wind_dir), x.wind_max != null ? num(x.wind_max, 0) : '–',
            x.gust_max != null ? h('small', null, `(${num(x.gust_max, 0)})`) : null),
          x.precip ? h('span', { class: 'wxf-rain' }, `${num(x.precip, 1)} mm`) : h('span', { class: 'wxf-rain muted' }, '–')))),
        h('p', { class: 'small muted' }, t('wx_legend'), d.weather.fetched_at ? ` · ${t('wx_updated', { t: fmtDT(d.weather.fetched_at) })}` : ''));
    }

    // Klima fra HortiMaX
    const SITE = { toppe: 'Toppe Gartneri', baergen: 'Bærgen' };
    const climateCard = h('section', { class: 'card wk-clim' }, h('h2', null, t('clim_title')),
      h('p', { class: 'small muted' }, t('clim_period', { from: dd(d.dates[0]), to: dd(d.climate_to || d.dates[6]) })),
      d.climate.length ? d.climate.map((c) => h('div', { class: 'clim-site' }, h('h3', null, SITE[c.site] || c.site),
        h('table', { class: 'clim-t' }, h('thead', null, h('tr', null, h('th', null, ''), h('th', null, t('clim_min')), h('th', null, t('clim_max')))),
          h('tbody', null, c.areas.map((a) => h('tr', { class: a.area === 'Ute' ? 'ute' : '' }, h('th', null, a.area === 'Ute' ? t('clim_outside') : a.area,
            !a.daily_days && a.readings ? h('small', null, t('clim_n', { n: a.readings })) : null),
            h('td', { class: a.min != null && a.min < 0 ? 'frost' : '' }, deg(a.min)), h('td', null, deg(a.max)))))),
        h('div', { class: 'clim-rad' }, h('span', null, t('clim_rad')), h('strong', null, c.radiation_sum != null ? `${num(c.radiation_sum, 0)} J/cm²` : '–'),
          c.radiation_sum != null ? h('small', { class: 'muted' }, t('clim_rad_days', { n: c.radiation_days })) : null),
        c.last_reading ? h('p', { class: 'small muted' }, t('clim_last', { t: `${dd(c.last_reading.slice(0, 10))} ${c.last_reading.slice(11, 16)}` })) : null))
        : h('p', { class: 'muted' }, t('clim_none')));

    return layout('#/admin', nav,
      isThis ? null : h('p', null, h('a', { href: '#/uke', class: 'small' }, t('wk_this'))),
      att,
      h('div', { class: 'wk-board' }, weatherCard, salad, h('div', { class: 'wk-stack' }, plants, courses), who, tasksCard, husk, sow, climateCard),
      h('div', { class: 'wk-cols' }, agenda, training));
  }

  // ---------- Plukk ----------
  const itemName = (i) => (S.lang !== 'no' ? i.name_en : i.name_no);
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
        h('span', null, h('strong', null, S.lang !== 'no' ? p.item_en : p.item_no), h('br'),
          h('span', { class: 'small' }, qtyText(p)), h('span', { class: 'muted small' }, ` · ${S.lang !== 'no' ? p.site_en : p.site_no}`)),
        h('span', { class: 'row' }, h('span', null, `${num(p.kg)} ${t('kg')}`), del));
    })) : h('p', { class: 'muted' }, t('no_entries'));

    return layout('#/plukk', backLink('#/reg', t('reg_title')),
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
    const pf = !entry && opts.prefill ? opts.prefill : null; // f.eks. fra påminnelsen: planlagt vakt som forslag
    const d = h('input', { type: 'date', id: 'edate', value: entry ? entry.start.slice(0, 10) : pf ? pf.date : todayStr(), max: todayStr() });
    const s = h('input', { type: 'time', id: 'estart', value: entry ? fmtT(entry.start) : pf ? pf.start.slice(0, 5) : '07:00' });
    const e = h('input', { type: 'time', id: 'eend', value: entry && entry.end ? fmtT(entry.end) : pf ? pf.end.slice(0, 5) : '15:00' });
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
    return layout('#/timer', backLink('#/meg', t('nav_me')),
      h('h1', null, t('my_hours')),
      h('div', { class: 'card' },
        h('div', { class: 'spread' },
          h('a', { href: `#/timer?w=${addDays(mon, -7)}`, class: 'btn secondary' }, t('prev_week')),
          h('strong', null, `${t('week')} ${isoWeek(mon)}`),
          mon < monday(todayStr()) ? h('a', { href: `#/timer?w=${addDays(mon, 7)}`, class: 'btn secondary' }, t('next_week')) : h('span')),
        h('p', { class: 'center muted' }, `${t('total')}: `, h('strong', null, `${num(sum, 2)} ${t('hours_short')}`)),
        list),
      h('button', { class: 'block secondary', onclick: () => entryDialog(null, render) }, '+ ', t('add_manual')),
      h('div', { class: 'stack' }), h('a', { class: 'btn secondary block', href: '#/fravaer' }, icon('sun'), ' ', t('absence_title')));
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
    return layout('#/timer', backLink('#/meg', t('nav_me')),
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
      h('h1', null, S.user.name),
      h('p', { class: 'muted' }, S.user.email || S.user.phone || ''),
      listGroup(null, [
        { href: '#/timer', icon: 'clock', label: t('my_hours'), sub: t('my_hours_sub') },
        { href: '#/fravaer', icon: 'sun', tone: 'pollen', label: t('absence_title'), sub: t('absence_sub') },
        { href: '#/mine', icon: 'inbox', tone: 'stone', label: t('my_submissions') },
        { href: '#/skjema?kind=opplaering', icon: 'medal', tone: 'sky', label: t('training'), sub: t('training_sub') },
      ]),
      h('section', { class: 'panel' }, h('h2', null, t('language')),
        h('div', { class: 'seg' },
          h('button', { class: S.lang === 'no' ? 'on' : '', 'aria-pressed': String(S.lang === 'no'), onclick: () => setLang('no') }, 'Norsk'),
          h('button', { class: S.lang === 'en' ? 'on' : '', 'aria-pressed': String(S.lang === 'en'), onclick: () => setLang('en') }, 'English'),
          h('button', { class: S.lang === 'uk' ? 'on' : '', 'aria-pressed': String(S.lang === 'uk'), onclick: () => setLang('uk') }, 'Українська'))),
      passwordForm(),
      h('button', { class: 'block ghost danger-text', onclick: async () => { await api('POST', '/api/logout').catch(() => {}); S.user = null; go('#/login'); } }, icon('logout'), ' ', t('logout')));
  }

  // ---------- Admin ----------
  async function viewAdminMenu() {
    const c = await api('GET', '/api/admin/counts').catch(() => ({}));
    const badge = (n, cls) => (n ? h('span', { class: 'badge ' + (cls || 'warn') }, n) : null);
    const sec = (head, links) => [h('h2', null, head), h('div', { class: 'admin-menu' }, links.filter(Boolean).map(([href, label, b]) => h('a', { href }, h('span', null, label), h('span', { class: 'row' }, b || null, h('span', { 'aria-hidden': 'true' }, '›')))))];
    return layout('#/admin', h('h1', null, t('nav_admin')),
      h('a', { href: '#/admin/beskjeder', class: 'wk-entry ann-entry' }, icon('inbox'), h('span', null, h('strong', null, t('ann_admin_title')), h('small', null, t('ann_admin_sub'))), icon('chev', 'lg-chev')),
      h('a', { href: '#/uke', class: 'wk-entry' }, icon('calendar'), h('span', null, h('strong', null, t('wk_title')), h('small', null, t('wk_sub'))), icon('chev', 'lg-chev')),
      ...sec(t('nav_time'), [
        ['#/admin/mangler-timer', t('hm_admin_title')],
        ['#/admin/godkjenning', t('admin_approve'), badge(c.pending_hours)],
        ['#/admin/fravaer', t('admin_absence'), badge(c.pending_absence)],
        ['#/admin/rapport', t('admin_report')],
        ['#/admin/plukk', t('admin_picking')],
      ]),
      ...sec(t('work_plan'), [
        ['#/plan', t('work_plan')],
        ['#/plan/ikke-utfort', t('overdue')],
        ['#/vinter', t('winter_list'), badge(c.winter_suggestions)],
        ['#/vedlikehold', t('maintenance')],
        ['#/sja', t('sja')],
        isAdmin() ? ['#/plan/maler', t('templates')] : null,
      ]),
      ...sec(t('reg_title'), [
        ['#/admin/innsendinger?kind=avvik', t('deviation'), badge(c.open_avvik, 'bad')],
        ['#/admin/innsendinger?kind=sjekkliste&f=1', t('checklists'), badge(c.flagged, 'bad')],
        ['#/mottak', t('goods_receipt'), badge(c.mottak_avvik, 'bad')],
        ['#/pakking', t('orders_packing')],
        isAdmin() ? ['#/admin/kunder', t('customers')] : null,
        isAdmin() ? ['#/admin/varer', t('sale_products')] : null,
        ['#/admin/opplaering', t('training_overview')],
        isAdmin() ? ['#/admin/skjema', t('forms_admin')] : null,
        isAdmin() ? ['#/admin/plantevern', t('products_admin')] : null,
        isAdmin() ? ['#/admin/gjodselplaner', t('plans_admin')] : null,
      ]),
      ...sec(t('exports'), [
        ['/api/spray?format=csv', `${t('spraying')} (CSV)`],
        ['/api/fert?format=csv', `${t('fertilizing')} (CSV)`],
        ['/api/samples?format=csv', `${t('samples')} (CSV)`],
        ['/api/deliveries?format=csv', `${t('goods_receipt')} (CSV)`],
      ]),
      ...(isAdmin() ? sec(t('setup_head'), [
        ['#/admin/ansatte', t('admin_users')],
        ['#/admin/oppsett', t('admin_setup')],
        ['#/admin/omrader', t('areas_admin')],
        ['#/admin/nokler', t('api_keys')],
      ]) : []));
  }

  const back = () => backLink('#/admin', t('nav_admin'));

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
    const itemIn = h('select', { id: 'pitem' }, h('option', { value: '' }, t('all_products')), d.items.map((i) => h('option', { value: i.item_id }, S.lang !== 'no' ? i.name_en : i.name_no)));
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
        itemSummary.map((i) => h('tr', null, h('td', null, S.lang !== 'no' ? i.name_en : i.name_no), h('td', { class: 'num' }, `${num(i.kg, 0)} ${t('kg')}`)))))) : null,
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

  // Nytt midlertidig passord: admin kan skrive inn et eget startpassord, ellers lages et tilfeldig.
  function resetDialog(u) {
    const pw = h('input', { id: 'rpw', type: 'text', autocomplete: 'off', minlength: '8' });
    const msg = h('div');
    const ok = h('button', null, t('reset_short'));
    const dlg = openDialog(t('reset_password') + ': ' + u.name, h('div', null, msg,
      h('div', { class: 'field' }, h('label', { for: 'rpw' }, t('reset_choose')), pw, h('p', { class: 'small muted' }, t('reset_choose_hint')))),
      [ok, h('button', { class: 'ghost', onclick: () => dlg.close() }, t('cancel'))]);
    ok.addEventListener('click', async () => {
      ok.disabled = true;
      try {
        const v = pw.value.trim();
        const r = await api('POST', `/api/users/${u.id}/reset-password`, v ? { password: v } : {});
        dlg.close(); showTemp(u.name, r.temp_password);
      } catch (err) { msg.replaceChildren(h('div', { class: 'notice error' }, errText(err))); } finally { ok.disabled = false; }
    });
  }

  async function viewAdminUsers() {
    S.usersCache = null;
    const users = await loadUsers();
    return layout('#/admin', back(), h('h1', null, t('admin_users')),
      h('button', { class: 'block', onclick: () => userDialog(null) }, '+ ', t('new_user')),
      h('div', { class: 'card' }, h('ul', { class: 'list' }, users.map((u) => {
        const reset = h('button', { class: 'ghost' }, t('reset_short'));
        reset.addEventListener('click', () => resetDialog(u));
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

  // =====================================================================
  // ---------- Fase 2: skjemaer, journaler, plantevern, gjødsel, prøver ----------
  // =====================================================================
  const L3 = (o, k) => (S.lang === 'uk' ? o[k + '_uk'] || o[k + '_en'] || o[k + '_no'] : S.lang === 'en' ? o[k + '_en'] || o[k + '_no'] : o[k + '_no']);
  const title = (o) => L3(o, 'title');
  const FREQ = { daglig: 'freq_daily', ukentlig: 'freq_weekly', 'ved behov': 'freq_needed', sesong: 'freq_season', 'ved hver leveranse': 'freq_delivery', månedlig: 'freq_monthly' };
  const freqText = (v) => { if (!v) return null; const k = FREQ[String(v).toLowerCase().trim()]; return k ? t(k) : v; };
  const lbl = (f) => L3(f, 'label');
  const opts = (f) => L3(f, 'options');
  const areaName = (id) => { const a = S.meta.areas.find((x) => x.id === id); return a ? a.name : ''; };
  const activeAreas = () => S.meta.areas.filter((a) => a.active);
  const field = (id, label, el, hint) => h('div', { class: 'field' }, h('label', { for: id }, label), el, hint ? h('div', { class: 'small muted' }, hint) : null);
  const qs = () => new URLSearchParams(location.hash.split('?')[1] || '');
  const fmtDT = (s) => { const d = new Date(String(s).replace(' ', 'T') + (String(s).includes('Z') ? '' : 'Z')); return d.toLocaleString(LOC(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };

  function areaSelect(id, value, filter) {
    const list = activeAreas().filter((a) => !filter || filter(a));
    const groups = ['veksthus', 'tunnel', 'ute'].map((k) => {
      const items = list.filter((a) => a.kind === k);
      return items.length ? h('optgroup', { label: t('ak_' + k) }, items.map((a) => h('option', { value: a.id }, a.name))) : null;
    });
    const sel = h('select', { id }, h('option', { value: '' }, t('choose')), groups);
    if (value) sel.value = value;
    return sel;
  }

  // Bilder skaleres ned til maks 1600 px før opplasting, PDF sendes som den er.
  async function uploadFile(file) {
    let blob = file, type = file.type || 'application/octet-stream';
    if (/^image\/(jpeg|png|webp)$/.test(type)) {
      try {
        const bmp = await createImageBitmap(file);
        const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
        const c = document.createElement('canvas');
        c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
        c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
        type = 'image/jpeg';
      } catch { /* last opp originalen */ }
    }
    const res = await fetch('/api/files', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': type, 'X-Filename': encodeURIComponent(file.name || 'bilde.jpg') }, body: blob });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(j.error || 'error_generic', res.status);
    return j.file;
  }

  // Bilder: knapp for å ta/velge bilder, miniatyrer med fjern-knapp. opts.initial = eksisterende fil-id-er, opts.camera = åpne kamera direkte.
  function photoInput(id, multiple = true, opts = {}) {
    const ids = (opts.initial || []).slice();
    const thumbs = h('div', { class: 'thumbs' });
    const status = h('span', { class: 'small muted' });
    const input = h('input', { type: 'file', id, accept: 'image/*', capture: opts.camera === false ? null : 'environment', class: 'visually-hidden', multiple: multiple ? true : null });
    const btn = h('label', { for: id, class: 'btn secondary' }, t('add_photo'));
    const draw = () => thumbs.replaceChildren(...ids.map((fid) => h('span', { class: 'thumbwrap' },
      h('img', { src: `/api/files/${fid}`, alt: '', class: 'thumb' }),
      h('button', { type: 'button', class: 'thumbdel', 'aria-label': t('remove'), onclick: () => { ids.splice(ids.indexOf(fid), 1); draw(); } }, '×'))));
    input.addEventListener('change', async () => {
      for (const f of input.files) {
        status.textContent = t('uploading');
        try { const up = await uploadFile(f); ids.push(up.id); draw(); } catch (e) { toast(errText(e), true); }
      }
      status.textContent = ''; input.value = '';
    });
    draw();
    return { el: h('div', { class: 'stack' }, h('div', { class: 'row' }, btn, status), input, thumbs), get: () => ids.slice() };
  }

  function fileInput(id, accept) {
    let fileId = null;
    const status = h('span', { class: 'small muted' });
    const input = h('input', { type: 'file', id, accept: accept || 'application/pdf,image/*', class: 'visually-hidden' });
    input.addEventListener('change', async () => {
      const f = input.files[0]; if (!f) return;
      status.textContent = t('uploading');
      try { const up = await uploadFile(f); fileId = up.id; status.textContent = '✓ ' + up.name; } catch (e) { status.textContent = ''; toast(errText(e), true); }
    });
    return { el: h('div', { class: 'row' }, h('label', { for: id, class: 'btn secondary' }, t('upload')), status, input), get: () => fileId };
  }

  function signaturePad(id) {
    const canvas = h('canvas', { id, class: 'sigpad', 'aria-label': t('sign_here') });
    let drawn = false, drawing = false, ctx2;
    const setup = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(r.width * dpr)); canvas.height = Math.max(1, Math.round(r.height * dpr));
      ctx2 = canvas.getContext('2d'); ctx2.scale(dpr, dpr);
      ctx2.lineWidth = 2.4; ctx2.lineCap = 'round'; ctx2.lineJoin = 'round'; ctx2.strokeStyle = '#1f2420';
      drawn = false;
    };
    const pos = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener('pointerdown', (e) => { if (!ctx2) setup(); drawing = true; canvas.setPointerCapture(e.pointerId); const [x, y] = pos(e); ctx2.beginPath(); ctx2.moveTo(x, y); });
    canvas.addEventListener('pointermove', (e) => { if (!drawing) return; const [x, y] = pos(e); ctx2.lineTo(x, y); ctx2.stroke(); drawn = true; });
    const stop = () => { drawing = false; };
    canvas.addEventListener('pointerup', stop); canvas.addEventListener('pointercancel', stop);
    requestAnimationFrame(() => requestAnimationFrame(setup));
    const clear = h('button', { class: 'ghost', type: 'button', onclick: () => setup() }, t('clear'));
    return { el: h('div', null, canvas, h('div', { class: 'spread small muted' }, h('span', null, t('sign_here')), clear)), get: () => (drawn ? canvas.toDataURL('image/png') : null) };
  }

  function choiceButtons(id, options, onChange) {
    let value = null;
    const box = h('div', { class: 'choices', role: 'radiogroup', id });
    const draw = () => box.replaceChildren(...options.map(([v, label]) => h('button', {
      type: 'button', class: 'choice' + (v === value ? ' selected' : ''), role: 'radio', 'aria-checked': String(v === value),
      onclick: () => { value = value === v ? null : v; draw(); if (onChange) onChange(value); },
    }, label)));
    draw();
    return { el: box, get: () => value };
  }

  // Ett felt i et skjema -> { el, get }
  function formField(f) {
    const id = 'f_' + f.id;
    let ctl;
    switch (f.type) {
      case 'info': return { el: h('div', { class: 'notice' }, lbl(f)), get: () => undefined };
      case 'yesno': ctl = choiceButtons(id, [['ja', t('yes')], ['nei', t('no')]]); break;
      case 'choice': ctl = choiceButtons(id, opts(f).map((o, i) => [i, o])); break;
      case 'number': { const el = h('input', { type: 'text', inputmode: 'decimal', id, autocomplete: 'off' }); ctl = { el, get: () => el.value.trim() }; break; }
      case 'text': { const el = h('input', { type: 'text', id, maxlength: 500 }); ctl = { el, get: () => el.value.trim() }; break; }
      case 'longtext': { const el = h('textarea', { id, rows: 3, maxlength: 5000 }); ctl = { el, get: () => el.value.trim() }; break; }
      case 'date': { const el = h('input', { type: 'date', id, value: todayStr() }); ctl = { el, get: () => el.value }; break; }
      case 'photo': ctl = photoInput(id); break;
      case 'signature': ctl = signaturePad(id); break;
      case 'user': {
        const el = h('select', { id }, h('option', { value: '' }, t('choose')), S.meta.people.filter((p) => p.id !== S.user.id || f.id !== 'trener').map((p) => h('option', { value: p.id }, p.name)));
        ctl = { el, get: () => (el.value ? Number(el.value) : '') }; break;
      }
      default: return { el: h('div'), get: () => undefined };
    }
    const hint = L3(f, 'hint');
    const wrap = h('div', { class: 'field qfield', 'data-field': f.id },
      h('label', { for: id }, lbl(f), f.required ? h('span', { class: 'req', 'aria-label': t('required') }, ' *') : null),
      hint ? h('div', { class: 'small muted' }, hint) : null, ctl.el);
    return { el: wrap, get: ctl.get, f };
  }

  function answerText(f, v, sub) {
    if (v === undefined || v === null || v === '') return h('span', { class: 'muted' }, '–');
    switch (f.type) {
      case 'yesno': return v === 'ja' ? t('yes') : t('no');
      case 'choice': return opts(f)[v] ?? String(v);
      case 'photo': return h('div', { class: 'thumbs' }, (Array.isArray(v) ? v : [v]).map((id) => h('a', { href: `/api/files/${id}`, target: '_blank', rel: 'noopener' }, h('img', { src: `/api/files/${id}`, alt: '', class: 'thumb' }))));
      case 'signature': return v === 'signert' ? '✓ ' + t('signed') : h('img', { src: v, alt: t('signed'), class: 'sigimg' });
      case 'user': return (sub && sub.user_names && sub.user_names[f.id]) || (S.meta.people.find((p) => p.id === v) || {}).name || String(v);
      case 'date': return fmtD(v);
      default: return String(v);
    }
  }

  // ----- Registrer-meny -----
  async function viewReg() {
    const [counts, dl, ol] = await Promise.all([isMgr() ? api('GET', '/api/admin/counts').catch(() => ({})) : {}, api('GET', '/api/deliveries?status=open').catch(() => null), api('GET', '/api/orders?status=open').catch(() => null)]);
    const dueNow = dl ? dl.deliveries.filter((d) => !d.week || d.week <= dl.week).length : 0;
    const toPack = ol ? ol.orders.filter((o) => o.delivery_date <= addDays(todayStr(), 1)).length : 0;
    return layout('#/reg', h('h1', null, t('reg_title')),
      listGroup(t('grp_daily'), [
        hasBaergen() ? { href: '#/plukk', icon: 'berry', tone: 'berry', label: t('pick_title'), sub: t('pick_sub') } : null,
        { href: '#/skjema?kind=sjekkliste', icon: 'check', label: t('checklists'), sub: t('checklists_sub'), badge: counts.flagged, badgeTone: 'bad' },
        { href: '#/mottak', icon: 'box', label: t('goods_receipt'), sub: t('goods_receipt_sub'), badge: dueNow || null },
        { href: '#/pakking', icon: 'leaf', label: t('packing'), sub: t('packing_sub'), badge: toPack || null },
        { href: '#/saing', icon: 'sprout', tone: 'leaf', label: t('sow_title'), sub: t('sow_sub') },
      ]),
      listGroup(t('grp_journals'), [
        { href: '#/sproyting', icon: 'drop', label: t('spraying') },
        { href: '#/gjodsling', icon: 'sprout', label: t('fertilizing') },
      ]),
      listGroup(t('grp_report'), [
        { href: '#/skjema?kind=avvik', icon: 'alert', tone: 'berry', label: t('report_deviation'), sub: t('deviation_sub'), badge: counts.open_avvik, badgeTone: 'bad' },
        { href: '#/vinter', icon: 'snow', tone: 'sky', label: t('suggest_winter'), sub: t('suggest_winter_sub'), badge: counts.winter_suggestions },
        { href: '#/sja', icon: 'shield', tone: 'pollen', label: t('sja'), sub: t('sja_sub') },
      ]),
      listGroup(null, [{ href: '#/mine', icon: 'inbox', tone: 'stone', label: t('my_submissions') }]));
  }

  async function viewFormList() {
    const kind = qs().get('kind') || 'sjekkliste';
    // Varemottak-sjekklista fylles ut fra selve leveransen, ikke fra lista.
    const forms = (await api('GET', '/api/forms')).forms.filter((f) => f.kind === kind && f.id !== (S.meta && S.meta.mottak_template_id));
    const head = { sjekkliste: t('checklists'), avvik: t('deviation'), opplaering: t('training') }[kind];
    if (kind === 'avvik' && forms.length === 1) { go(`#/skjema/fyll?id=${forms[0].id}`); return []; }
    const training = kind === 'opplaering';
    return layout(training ? '#/handbok' : '#/reg', backLink(training ? '#/handbok' : '#/reg', training ? t('handbook') : t('reg_title')), h('h1', null, head),
      training ? h('p', { class: 'muted' }, t('training_intro')) : null,
      listGroup(null, forms.map((f) => ({ href: `#/skjema/fyll?id=${f.id}`, icon: training ? 'medal' : 'check', tone: training ? 'sky' : 'leaf', label: title(f), sub: freqText(f.frequency) }))),
      training ? listGroup(null, [{ href: '#/mine?kind=opplaering', icon: 'inbox', tone: 'stone', label: t('my_trainings') }]) : null);
  }

  async function viewFormFill() {
    const id = Number(qs().get('id'));
    const form = (await api('GET', `/api/forms/${id}`)).form;
    const ctls = form.fields.map(formField);
    const intro = L3(form, 'intro');
    const msg = h('div');
    const btn = h('button', { class: 'huge' }, t('submit'));
    btn.addEventListener('click', busy(btn, async () => {
      msg.replaceChildren();
      document.querySelectorAll('.qfield.missing').forEach((e) => e.classList.remove('missing'));
      const data = {};
      for (const c of ctls) if (c.f) { const v = c.get(); if (v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)) data[c.f.id] = v; }
      try {
        const r = await api('POST', `/api/forms/${id}/submit`, { data });
        toast(r.flagged ? `${t('submitted')} – ${t('flagged')}` : t('submitted'), r.flagged);
        go(form.kind === 'avvik' ? '#/mine?kind=avvik' : '#/reg');
      } catch (e) {
        const m = /^(missing|invalid)_field:(.+)$/.exec(e.code || '');
        if (m) {
          const el = document.querySelector(`.qfield[data-field="${m[2]}"]`);
          if (el) { el.classList.add('missing'); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
          msg.replaceChildren(h('div', { class: 'notice error' }, t('required')));
          return;
        }
        throw e;
      }
    }));
    return layout(form.kind === 'opplaering' ? '#/handbok' : '#/reg', backLink(`#/skjema?kind=${form.kind}`, form.kind === 'opplaering' ? t('training') : t('kind_' + form.kind)), h('h1', null, title(form)),
      intro ? h('div', { class: 'notice' }, intro) : null,
      h('div', { class: 'card' }, ctls.map((c) => c.el)), msg, btn);
  }

  async function viewMine() {
    const kind = qs().get('kind') || '';
    const subs = (await api('GET', `/api/submissions${kind ? '?kind=' + kind : ''}`)).submissions.filter((s) => s.user_id === S.user.id);
    return layout('#/reg', backLink('#/reg', t('reg_title')), h('h1', null, t('my_submissions')),
      h('div', { class: 'card' }, subs.length ? h('ul', { class: 'list' }, subs.map((s) => h('li', null, h('a', { href: `#/innsending?id=${s.id}`, class: 'spread plain' },
        h('span', null, h('strong', null, s.template_title), h('br'), h('span', { class: 'small muted' }, fmtDT(s.created_at))),
        h('span', { class: 'row' }, s.status ? h('span', { class: 'badge ' + (s.status === 'lukket' ? 'ok' : 'warn') }, t(s.status)) : null, s.flagged ? h('span', { class: 'badge bad' }, '!') : null))))) : h('p', { class: 'muted' }, t('no_entries'))));
  }

  async function viewSubmission() {
    const s = (await api('GET', `/api/submissions/${Number(qs().get('id'))}`)).submission;
    const rows = s.fields.filter((f) => f.type !== 'info').map((f) => h('div', { class: 'answer' }, h('div', { class: 'small muted' }, lbl(f)), h('div', null, answerText(f, s.data[f.id], s))));
    let handling = null;
    if (s.kind === 'avvik' || s.flagged || isMgr()) {
      const parts = [h('h2', null, t('handled'))];
      if (s.status) parts.push(h('p', null, `${t('status')}: `, h('span', { class: 'badge ' + (s.status === 'lukket' ? 'ok' : 'warn') }, t(s.status))));
      if (s.handled_note) parts.push(h('p', null, s.handled_note, h('br'), h('span', { class: 'small muted' }, `${s.handled_by_name || ''} · ${s.handled_at ? fmtDT(s.handled_at) : ''}`)));
      if (isMgr()) {
        const note = h('textarea', { id: 'hnote', rows: 2 }, '');
        note.value = s.handled_note || '';
        const st = h('select', { id: 'hstatus' }, h('option', { value: '' }, '–'), ['apen', 'under_arbeid', 'lukket'].map((x) => h('option', { value: x }, t(x))));
        st.value = s.status || '';
        const save = h('button', null, t('save'));
        save.addEventListener('click', busy(save, async () => {
          await api('PATCH', `/api/submissions/${s.id}`, { status: st.value || null, handled_note: note.value, flagged: s.kind === 'avvik' ? undefined : (st.value === 'lukket' ? false : undefined) });
          toast(t('saved')); render();
        }));
        parts.push(field('hstatus', t('status'), st), field('hnote', t('handled_note'), note), save);
      }
      handling = h('div', { class: 'card' }, parts);
    }
    return layout(isMgr() ? '#/admin' : '#/reg', backLink('javascript:history.back()', t('close')),
      h('h1', null, s.template_title),
      h('p', { class: 'muted' }, `${s.user_name} · ${fmtDT(s.created_at)}`, s.flagged ? h('span', { class: 'badge bad' }, ' ' + t('flagged')) : null),
      h('div', { class: 'card stack' }, rows), handling);
  }

  // ----- Sprøyting -----
  async function viewSpray() {
    const [prods, list] = await Promise.all([api('GET', '/api/products'), api('GET', `/api/spray?from=${addDays(todayStr(), -120)}`)]);
    const products = prods.products.filter((p) => p.active);
    const date = h('input', { type: 'date', id: 'sdate', value: todayStr(), max: todayStr() });
    const area = areaSelect('sarea', localStorage.getItem('lastSprayArea'));
    const crop = h('input', { type: 'text', id: 'scrop' });
    area.addEventListener('change', () => { const a = S.meta.areas.find((x) => x.id === Number(area.value)); if (a && a.crop && !crop.value) crop.value = a.crop; });
    const pest = h('input', { type: 'text', id: 'spest' });
    const prod = h('select', { id: 'sprod' }, h('option', { value: '' }, t('choose')), products.map((p) => h('option', { value: p.id }, `${p.name}${p.phi_days != null ? ` (${p.phi_days} d)` : ''}`)), h('option', { value: 'other' }, t('other_product')));
    const other = h('input', { type: 'text', id: 'sother', placeholder: t('other_product') });
    other.hidden = true;
    const phi = h('input', { type: 'text', inputmode: 'numeric', id: 'sphi' });
    const sheet = h('div', { class: 'small' });
    prod.addEventListener('change', () => {
      other.hidden = prod.value !== 'other';
      const p = products.find((x) => x.id === Number(prod.value));
      phi.value = p && p.phi_days != null ? p.phi_days : '';
      sheet.replaceChildren(p ? (p.datasheet_id ? h('a', { href: `/api/files/${p.datasheet_id}`, target: '_blank', rel: 'noopener' }, t('datasheet')) : h('span', { class: 'muted' }, t('no_datasheet'))) : '');
    });
    const dose = h('input', { type: 'text', id: 'sdose' });
    const liq = h('input', { type: 'text', inputmode: 'decimal', id: 'sliq' });
    const bio = h('textarea', { id: 'sbio', rows: 2 });
    const note = h('textarea', { id: 'snote', rows: 2 });
    const photos = photoInput('sphoto');
    const btn = h('button', { class: 'huge' }, t('register'));
    btn.addEventListener('click', busy(btn, async () => {
      const body = { date: date.value, area_id: area.value ? Number(area.value) : null, crop: crop.value, pest: pest.value, dose: dose.value, liquid_l: liq.value, phi_days: phi.value, bio_assessment: bio.value, note: note.value, photo_ids: photos.get() };
      if (prod.value === 'other') body.product_text = other.value; else if (prod.value) body.product_id = Number(prod.value);
      const r = await api('POST', '/api/spray', body);
      localStorage.setItem('lastSprayArea', area.value);
      toast(r.spray.harvest_ok ? `${t('saved')} – ${t('harvest_ok')}: ${fmtD(r.spray.harvest_ok)}` : t('saved'));
      render();
    }));
    const recent = list.spray.slice(0, 30);
    return layout('#/reg', backLink('#/reg', t('reg_title')), h('h1', null, t('spraying')),
      h('div', { class: 'card' },
        h('div', { class: 'grid2' }, field('sdate', t('date'), date), field('sarea', t('area'), area)),
        h('div', { class: 'grid2' }, field('scrop', t('crop'), crop), field('spest', t('pest'), pest)),
        field('sprod', t('product_used'), h('div', { class: 'stack' }, prod, other, sheet)),
        h('div', { class: 'grid2' }, field('sdose', t('dose'), dose), field('sliq', t('liquid_l'), liq)),
        field('sphi', t('phi'), phi),
        field('sbio', t('bio_assessment'), bio), field('snote', t('note'), note),
        h('div', { class: 'field' }, h('label', null, t('photos')), photos.el), btn),
      h('div', { class: 'card' }, h('h2', null, t('recent')), recent.length ? h('ul', { class: 'list' }, recent.map((r) => {
        const blocked = r.harvest_ok && r.harvest_ok > todayStr();
        return h('li', null, h('div', { class: 'spread' }, h('strong', null, `${fmtD(r.date)} · ${r.area_name || ''}`), blocked ? h('span', { class: 'badge bad' }, `${t('harvest_ok')} ${fmtD(r.harvest_ok)}`) : (r.harvest_ok ? h('span', { class: 'badge ok' }, `${t('harvest_ok')} ${fmtD(r.harvest_ok)}`) : null)),
          h('div', { class: 'small' }, `${r.product_name || ''}${r.dose ? ' · ' + r.dose : ''}${r.pest ? ' · ' + r.pest : ''}`), h('div', { class: 'small muted' }, r.user_name));
      })) : h('p', { class: 'muted' }, t('no_entries'))));
  }

  async function viewProducts() {
    const products = (await api('GET', '/api/products')).products.filter((p) => p.active);
    return layout('#/handbok', backLink('#/handbok', t('handbook')), h('h1', null, t('products')),
      h('div', { class: 'card' }, h('ul', { class: 'list' }, products.map((p) => h('li', null,
        h('div', { class: 'spread' }, h('strong', null, p.name), h('span', { class: 'badge' }, t('pk_' + p.kind))),
        h('div', { class: 'small muted' }, [p.ingredient, p.reg_no ? `${t('reg_no')} ${p.reg_no}` : null, p.phi_days != null ? `${t('phi')}: ${p.phi_days}` : null].filter(Boolean).join(' · ')),
        p.note ? h('div', { class: 'small' }, p.note) : null,
        h('div', { class: 'row small' },
          p.datasheet_id ? h('a', { href: `/api/files/${p.datasheet_id}`, target: '_blank', rel: 'noopener' }, t('datasheet')) : h('span', { class: 'muted' }, t('no_datasheet')),
          p.label_id ? h('a', { href: `/api/files/${p.label_id}`, target: '_blank', rel: 'noopener' }, t('label')) : null))))));
  }

  // ----- Gjødsling -----
  async function viewFert() {
    const [plansR, list] = await Promise.all([api('GET', '/api/fert-plans'), api('GET', `/api/fert?from=${addDays(todayStr(), -120)}`)]);
    const plans = plansR.plans.filter((p) => p.active);
    const date = h('input', { type: 'date', id: 'gdate', value: todayStr(), max: todayStr() });
    const planSel = h('select', { id: 'gplan' }, plans.map((p) => h('option', { value: p.id }, p.name)), h('option', { value: 'manual' }, t('manual')));
    const last = localStorage.getItem('lastFertPlan'); if (last && [...planSel.options].some((o) => o.value === last)) planSel.value = last;
    const itemBox = h('div');
    const recipe = h('div');
    const manual = h('textarea', { id: 'gmanual', rows: 3 });
    const area = areaSelect('garea');
    const ec = h('input', { type: 'text', inputmode: 'decimal', id: 'gec' });
    const ph = h('input', { type: 'text', inputmode: 'decimal', id: 'gph' });
    const kg = h('input', { type: 'text', inputmode: 'decimal', id: 'gkg' });
    const note = h('input', { type: 'text', id: 'gnote' });
    let picked = null; // Set med valgte punkter, null = manuell
    const drawPlan = () => {
      const p = plans.find((x) => x.id === Number(planSel.value));
      recipe.replaceChildren();
      if (!p) { picked = null; itemBox.replaceChildren(field('gmanual', t('what_done'), manual)); return; }
      picked = new Set();
      const items = p.items.filter((i) => !/oppslag/i.test(i.label));
      const box = h('div', { class: 'choices', id: 'gitem', role: 'group' });
      const drawRecipe = () => {
        const sel = items.filter((i) => picked.has(i.id));
        recipe.replaceChildren(...sel.map((it) => h('div', { class: 'recipe small' }, h('strong', null, it.label), '\n', it.details || '',
          it.kg_per_daa && it.daa ? h('div', { class: 'muted' }, `${t('calc_kg')}: ${num(it.kg_per_daa * it.daa, 1)} kg (${num(it.daa)} daa)`) : null)));
        const withArea = sel.find((i) => i.area_id); if (withArea) area.value = withArea.area_id;
      };
      const drawBtns = () => box.replaceChildren(...items.map((it) => h('button', {
        type: 'button', class: 'choice' + (picked.has(it.id) ? ' selected' : ''), 'aria-pressed': String(picked.has(it.id)),
        onclick: () => { if (picked.has(it.id)) picked.delete(it.id); else picked.add(it.id); drawBtns(); drawRecipe(); },
      }, picked.has(it.id) ? '✓ ' : '', it.label)));
      drawBtns();
      const look = p.items.find((i) => /oppslag/i.test(i.label));
      itemBox.replaceChildren(...[
        h('div', { class: 'field' }, h('label', null, t('plan_items_pick')), h('div', { class: 'small muted' }, t('plan_items_hint')), box),
        recipe,
        look ? h('details', { class: 'small' }, h('summary', null, t('lookup')), h('div', { class: 'recipe' }, look.details)) : null,
        h('p', null, h('a', { href: `#/gjodselplan?id=${p.id}`, class: 'btn secondary' }, t('show_plan'))),
      ].filter(Boolean));
    };
    planSel.addEventListener('change', drawPlan); drawPlan();
    const btn = h('button', { class: 'huge' }, t('register'));
    btn.addEventListener('click', busy(btn, async () => {
      const body = { date: date.value, area_id: area.value ? Number(area.value) : null, ec: ec.value, ph: ph.value, total_kg: kg.value, note: note.value };
      if (picked) {
        if (!picked.size) { toast(t('plan_items_pick'), true); return; }
        body.plan_item_ids = [...picked];
      } else body.manual_text = manual.value;
      await api('POST', '/api/fert', body);
      localStorage.setItem('lastFertPlan', planSel.value);
      toast(t('saved')); render();
    }));
    return layout('#/reg', backLink('#/reg', t('reg_title')), h('h1', null, t('fertilizing')),
      h('div', { class: 'card' }, field('gdate', t('date'), date), field('gplan', t('plan'), planSel), itemBox, field('garea', t('area'), area),
        h('div', { class: 'grid2' }, field('gec', t('ec'), ec), field('gph', t('ph'), ph)), field('gkg', t('total_kg'), kg), field('gnote', t('note'), note), btn),
      h('div', { class: 'card' }, h('h2', null, t('recent')), list.fert.length ? h('ul', { class: 'list' }, list.fert.slice(0, 30).map((r) => h('li', null,
        h('div', { class: 'spread' }, h('strong', null, `${fmtD(r.date)} · ${r.item_label || t('manual')}`), r.total_kg ? h('span', null, `${num(r.total_kg)} kg`) : null),
        h('div', { class: 'small' }, r.manual_text || (r.recipe || '').split('\n')[0]),
        h('div', { class: 'small muted' }, [r.area_name, r.ec != null ? `EC ${num(r.ec, 2)}` : null, r.ph != null ? `pH ${num(r.ph, 2)}` : null, r.user_name].filter(Boolean).join(' · '))))) : h('p', { class: 'muted' }, t('no_entries'))));
  }

  // ----- Vis gjødselplan (bilder, PDF og oppskrifter) -----
  async function viewPlanShow() {
    const plans = (await api('GET', '/api/fert-plans')).plans.filter((p) => p.active);
    const p = plans.find((x) => x.id === Number(qs().get('id'))) || plans[0];
    if (!p) return layout('#/reg', h('p', { class: 'muted' }, t('no_entries')));
    const sel = h('select', { id: 'planshow', 'aria-label': t('plan') }, plans.map((x) => h('option', { value: x.id }, x.name)));
    sel.value = p.id;
    sel.addEventListener('change', () => go(`#/gjodselplan?id=${sel.value}`));
    const imgs = p.files.filter((f) => /^image\//.test(f.mime));
    const pdfs = p.files.filter((f) => !/^image\//.test(f.mime));
    return layout('#/reg', backLink('#/gjodsling', t('fertilizing')), h('h1', null, t('show_plan')),
      field('planshow', t('plan'), sel),
      imgs.length ? h('div', { class: 'planimgs' }, imgs.map((f) => h('a', { href: `/api/files/${f.id}`, target: '_blank', rel: 'noopener', title: t('open_full') },
        h('img', { src: `/api/files/${f.id}`, alt: f.name, class: 'planimg' })))) : null,
      pdfs.length ? h('div', { class: 'row' }, pdfs.map((f) => h('a', { href: `/api/files/${f.id}`, target: '_blank', rel: 'noopener', class: 'btn secondary' }, f.name))) : null,
      !p.files.length ? h('p', { class: 'small muted' }, t('plan_no_files')) : null,
      h('div', { class: 'card' }, h('h2', null, p.name), p.items.map((it) => h('div', { class: 'recipe small' }, h('strong', null, it.label), '\n', it.details || '',
        it.kg_per_daa && it.daa ? h('div', { class: 'muted' }, `${t('calc_kg')}: ${num(it.kg_per_daa * it.daa, 1)} kg (${num(it.daa)} daa)`) : null))));
  }

  // ----- Prøveresultater (rapporter fra lab; legges inn av Jørn/Claude) -----
  async function viewSamples() {
    const data = await api('GET', '/api/samples');
    let addBox = null;
    if (isAdmin()) {
      const date = h('input', { type: 'date', id: 'pdate2', value: todayStr(), max: todayStr() });
      const type = h('input', { id: 'ptype', list: 'ptypes', placeholder: t('sample_type_ph') });
      const dl = h('datalist', { id: 'ptypes' }, t('sample_types').split('|').map((x) => h('option', { value: x })));
      const area = areaSelect('parea');
      const lab = h('input', { type: 'text', id: 'plab' });
      const file = fileInput('pfile');
      const note = h('textarea', { id: 'pnote', rows: 2, placeholder: t('sample_note_ph') });
      const btn = h('button', null, t('save'));
      btn.addEventListener('click', busy(btn, async () => {
        if (!file.get()) { toast(t('need_file'), true); return; }
        await api('POST', '/api/samples', { date: date.value, type: type.value || t('sample_report'), area_id: area.value ? Number(area.value) : null, lab: lab.value, file_id: file.get(), values: {}, note: note.value });
        toast(t('saved')); render();
      }));
      addBox = h('details', { class: 'card' }, h('summary', null, h('strong', null, '+ ', t('upload_report'))),
        h('div', { class: 'grid2' }, field('pdate2', t('date'), date), field('ptype', t('sample_type'), type)), dl,
        h('div', { class: 'grid2' }, field('parea', t('area'), area), field('plab', t('lab'), lab)),
        h('div', { class: 'field' }, h('label', null, t('report_file')), file.el), field('pnote', t('sample_summary'), note), btn);
    }
    return layout('#/handbok', backLink('#/handbok', t('handbook')), h('h1', null, t('sample_results')),
      h('p', { class: 'small muted' }, t('sample_results_hint')), addBox,
      h('div', { class: 'card' }, data.samples.length ? h('ul', { class: 'list' }, data.samples.slice(0, 60).map((s) => h('li', null,
        h('div', { class: 'spread' }, h('strong', null, `${fmtD(s.date)} · ${s.type}`), s.file_id ? h('a', { href: `/api/files/${s.file_id}`, target: '_blank', rel: 'noopener', class: 'btn secondary small' }, icon('file'), ' ', t('open_report')) : null),
        Object.keys(s.values || {}).length ? h('div', { class: 'small' }, Object.entries(s.values).map(([k, v]) => `${k} ${num(v, 2)}`).join(' · ')) : null,
        s.note ? h('div', { class: 'small' }, s.note) : null,
        h('div', { class: 'small muted' }, [s.area_name, s.lab].filter(Boolean).join(' · '))))) : h('p', { class: 'muted' }, t('no_sample_results'))));
  }

  // ----- Admin: skjemaer -----
  async function viewAdminForms() {
    const forms = (await api('GET', '/api/forms?all=1')).forms;
    const group = (kind) => h('div', { class: 'card' }, h('h2', null, t('kind_' + kind)), h('ul', { class: 'list' }, forms.filter((f) => f.kind === kind).map((f) => h('li', { class: 'spread' },
      h('span', null, h('strong', null, f.title_no), f.active ? null : h('span', { class: 'badge bad' }, t('inactive')), h('br'), h('span', { class: 'small muted' }, `${f.fields.length} ${t('fields').toLowerCase()}${f.frequency ? ' · ' + f.frequency : ''}`)),
      h('span', { class: 'row' }, h('a', { class: 'btn secondary', href: `#/admin/innsendinger?tpl=${f.id}` }, t('submissions')), h('a', { class: 'btn ghost', href: `#/admin/skjema/rediger?id=${f.id}` }, t('edit')))))));
    return layout('#/admin', back(), h('h1', null, t('forms_admin')),
      h('a', { class: 'btn block', href: '#/admin/skjema/rediger' }, '+ ', t('new_form')), h('div', { class: 'stack' }),
      group('sjekkliste'), group('opplaering'), group('avvik'));
  }

  async function viewAdminFormEdit() {
    const id = Number(qs().get('id')) || null;
    const form = id ? (await api('GET', `/api/forms/${id}`)).form : { kind: 'sjekkliste', title_no: '', title_en: '', fields: [], active: 1 };
    const fields = form.fields.map((f) => ({ ...f, options_no: (f.options_no || []).join('\n'), options_en: (f.options_en || []).join('\n') }));
    const kind = h('select', { id: 'tkind' }, ['sjekkliste', 'opplaering', 'avvik'].map((k) => h('option', { value: k }, t('kind_' + k)))); kind.value = form.kind;
    const tno = h('input', { id: 'ttno', value: form.title_no });
    const ten = h('input', { id: 'tten', value: form.title_en });
    const ino = h('textarea', { id: 'tino', rows: 2 }); ino.value = form.intro_no || '';
    const ien = h('textarea', { id: 'tien', rows: 2 }); ien.value = form.intro_en || '';
    const freq = h('input', { id: 'tfreq', value: form.frequency || '', placeholder: 'daglig / ukentlig / ved behov' });
    const vm = h('input', { id: 'tvm', type: 'text', inputmode: 'numeric', value: form.valid_months || '' });
    const act = h('input', { type: 'checkbox', id: 'tact', checked: !!form.active });
    const list = h('div', { class: 'stack' });
    const types = ['yesno', 'choice', 'number', 'text', 'longtext', 'date', 'photo', 'signature', 'user', 'info'];
    const drawFields = () => list.replaceChildren(...fields.map((f, i) => {
      const inp = (k, attrs = {}) => { const el = h(attrs.textarea ? 'textarea' : 'input', { value: f[k] ?? '', rows: attrs.textarea ? 3 : null, placeholder: attrs.ph || '', 'aria-label': attrs.ph || k }); if (attrs.textarea) el.value = f[k] ?? ''; el.addEventListener('input', () => { f[k] = el.value; }); return el; };
      const type = h('select', { 'aria-label': t('field_type') }, types.map((x) => h('option', { value: x }, t('ft_' + x)))); type.value = f.type;
      type.addEventListener('change', () => { f.type = type.value; drawFields(); });
      const req = h('input', { type: 'checkbox', checked: !!f.required }); req.addEventListener('change', () => { f.required = req.checked; });
      const extra = [];
      if (f.type === 'choice') extra.push(h('div', { class: 'grid2' }, inp('options_no', { textarea: true, ph: t('options_no') }), inp('options_en', { textarea: true, ph: t('options_en') })));
      if (f.type === 'number') extra.push(h('div', { class: 'grid2' }, inp('min', { ph: t('min') }), inp('max', { ph: t('max') })));
      if (f.type === 'yesno') {
        const fo = h('select', { 'aria-label': t('flag_on') }, h('option', { value: '' }, `${t('flag_on')}: ${t('none')}`), h('option', { value: 'nei' }, `${t('flag_on')}: ${t('no')}`), h('option', { value: 'ja' }, `${t('flag_on')}: ${t('yes')}`));
        fo.value = f.flag_on || ''; fo.addEventListener('change', () => { f.flag_on = fo.value || undefined; }); extra.push(fo);
      }
      const mv = (d) => () => { const j = i + d; if (j < 0 || j >= fields.length) return; [fields[i], fields[j]] = [fields[j], fields[i]]; drawFields(); };
      return h('div', { class: 'fieldedit' },
        h('div', { class: 'spread' }, h('strong', null, `${i + 1}.`), h('span', { class: 'row' },
          h('button', { class: 'ghost', type: 'button', onclick: mv(-1), 'aria-label': 'Opp' }, '↑'), h('button', { class: 'ghost', type: 'button', onclick: mv(1), 'aria-label': 'Ned' }, '↓'),
          h('button', { class: 'ghost', type: 'button', onclick: () => { fields.splice(i, 1); drawFields(); } }, t('remove')))),
        type, inp('label_no', { ph: t('label_no') }), inp('label_en', { ph: t('label_en') }), ...extra,
        f.type !== 'info' ? h('label', { class: 'check' }, req, t('required')) : null);
    }));
    drawFields();
    const add = h('button', { class: 'secondary block', type: 'button', onclick: () => { fields.push({ type: 'yesno', label_no: '', label_en: '', required: true }); drawFields(); } }, '+ ', t('add_field'));
    const msg = h('div');
    const save = h('button', { class: 'block' }, t('save'));
    save.addEventListener('click', busy(save, async () => {
      msg.replaceChildren();
      const body = { kind: kind.value, title_no: tno.value, title_en: ten.value, intro_no: ino.value, intro_en: ien.value, frequency: freq.value, valid_months: vm.value, active: act.checked,
        fields: fields.map((f) => ({ ...f, flag_options: f.flag_options })) };
      try {
        if (id) await api('PATCH', `/api/forms/${id}`, body); else await api('POST', '/api/forms', body);
        toast(t('saved')); go('#/admin/skjema');
      } catch (e) { msg.replaceChildren(h('div', { class: 'notice error' }, errText(e))); }
    }));
    return layout('#/admin', backLink('#/admin/skjema', t('forms_admin')), h('h1', null, id ? t('edit_form') : t('new_form')),
      h('div', { class: 'card' }, field('tkind', t('kind'), kind), field('ttno', t('title_no'), tno), field('tten', t('title_en'), ten),
        field('tino', t('intro_no'), ino), field('tien', t('intro_en'), ien), h('div', { class: 'grid2' }, field('tfreq', t('frequency'), freq), field('tvm', t('valid_months'), vm)),
        h('label', { class: 'check', for: 'tact' }, act, t('active'))),
      h('h2', null, t('fields')), list, add, h('p', { class: 'small muted' }, t('uk_auto_hint')), msg, h('div', { class: 'stack' }), save);
  }

  async function viewAdminSubmissions() {
    const p = qs();
    const tpl = p.get('tpl'), kind = p.get('kind'), flaggedOnly = p.get('f') === '1';
    const q = new URLSearchParams(); if (tpl) q.set('template_id', tpl); if (kind) q.set('kind', kind); if (flaggedOnly) q.set('flagged', '1');
    const subs = (await api('GET', `/api/submissions?${q}`)).submissions;
    const titleTxt = tpl && subs[0] ? subs[0].template_title : kind ? t('kind_' + kind) : t('submissions');
    const fl = h('input', { type: 'checkbox', id: 'fonly', checked: flaggedOnly, onchange: (e) => { const n = new URLSearchParams(q); n.delete('flagged'); if (tpl) n.set('tpl', tpl); n.delete('template_id'); if (e.target.checked) n.set('f', '1'); go(`#/admin/innsendinger?${n}`); } });
    return layout('#/admin', back(), h('h1', null, titleTxt), h('label', { class: 'check', for: 'fonly' }, fl, t('only_flagged')), h('div', { class: 'stack' }),
      h('div', { class: 'card' }, subs.length ? h('ul', { class: 'list' }, subs.map((s) => h('li', null, h('a', { href: `#/innsending?id=${s.id}`, class: 'spread plain' },
        h('span', null, h('strong', null, s.user_name), ` · ${s.template_title}`, h('br'), h('span', { class: 'small muted' }, fmtDT(s.created_at)),
          s.kind === 'avvik' && s.data.hva ? h('div', { class: 'small' }, String(s.data.hva).slice(0, 120)) : null),
        h('span', { class: 'row' }, s.status ? h('span', { class: 'badge ' + (s.status === 'lukket' ? 'ok' : 'warn') }, t(s.status)) : null, s.flagged ? h('span', { class: 'badge bad' }, '!') : null))))) : h('p', { class: 'muted' }, t('no_entries'))));
  }

  async function viewAdminTraining() {
    const d = await api('GET', '/api/training');
    return layout('#/admin', back(), h('h1', null, t('training_overview')),
      h('div', { class: 'card scroll-x' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, t('employee')), d.templates.map((tp) => h('th', null, title(tp).replace('Dokumentert opplæring – ', ''))))),
        h('tbody', null, d.rows.map((r) => h('tr', null, h('td', null, h('strong', null, r.name)), r.cells.map((c) => h('td', null,
          c.count ? h('div', null, h('span', { class: 'badge ' + (c.expired ? 'bad' : 'ok') }, fmtD(c.last)), c.items.length ? h('div', { class: 'small muted' }, c.items.join(', ')) : null, c.expires ? h('div', { class: 'small' }, `${c.expired ? t('expired') : t('expires')} ${fmtD(c.expires)}`) : null)
            : h('span', { class: 'muted', title: t('not_done') }, '–')))))))),
      h('p', null, h('a', { href: '#/admin/innsendinger?kind=opplaering' }, t('submissions'))));
  }

  // ----- Admin: plantevernmidler -----
  async function viewAdminProducts() {
    const products = (await api('GET', '/api/products')).products;
    const row = (p) => {
      const name = h('input', { value: p.name || '', placeholder: t('name'), 'aria-label': t('name') });
      const kind = h('select', { 'aria-label': t('kind') }, ['kjemisk', 'biologisk', 'vekstregulering', 'annet'].map((k) => h('option', { value: k }, t('pk_' + k)))); kind.value = p.kind || 'kjemisk';
      const reg = h('input', { value: p.reg_no || '', placeholder: t('reg_no'), 'aria-label': t('reg_no') });
      const ing = h('input', { value: p.ingredient || '', placeholder: t('ingredient'), 'aria-label': t('ingredient') });
      const phi = h('input', { value: p.phi_days ?? '', inputmode: 'numeric', placeholder: t('phi'), 'aria-label': t('phi') });
      const note = h('input', { value: p.note || '', placeholder: t('note'), 'aria-label': t('note') });
      const ds = fileInput(`ds_${p.id || 'new'}`); const lb = fileInput(`lb_${p.id || 'new'}`);
      const act = h('input', { type: 'checkbox', checked: p.id ? !!p.active : true });
      const save = h('button', null, t('save'));
      save.addEventListener('click', busy(save, async () => {
        const body = { name: name.value, kind: kind.value, reg_no: reg.value, ingredient: ing.value, phi_days: phi.value, note: note.value, active: act.checked };
        if (ds.get()) body.datasheet_id = ds.get(); if (lb.get()) body.label_id = lb.get();
        if (p.id) await api('PATCH', `/api/products/${p.id}`, body); else await api('POST', '/api/products', body);
        toast(t('saved')); render();
      }));
      return h('div', { class: 'card stack' }, h('div', { class: 'grid2' }, name, kind), h('div', { class: 'grid2' }, reg, ing), h('div', { class: 'grid2' }, phi, note),
        h('div', null, h('span', { class: 'small' }, `${t('datasheet')}: `), p.datasheet_id ? h('a', { href: `/api/files/${p.datasheet_id}`, target: '_blank', rel: 'noopener', class: 'small' }, p.datasheet_name || t('datasheet')) : h('span', { class: 'small muted' }, t('no_datasheet')), ds.el),
        h('div', null, h('span', { class: 'small' }, `${t('label')}: `), p.label_id ? h('a', { href: `/api/files/${p.label_id}`, target: '_blank', rel: 'noopener', class: 'small' }, p.label_name || t('label')) : null, lb.el),
        h('div', { class: 'row' }, h('label', { class: 'check' }, act, t('active')), save));
    };
    return layout('#/admin', back(), h('h1', null, t('products_admin')), h('h2', null, t('new_product')), row({}), h('h2', null, t('products_admin')), ...products.map(row));
  }

  // ----- Admin: gjødselplaner -----
  async function viewAdminPlans() {
    const plans = (await api('GET', '/api/fert-plans')).plans;
    const planCard = (p) => {
      const name = h('input', { value: p.name, 'aria-label': t('name') });
      const from = h('input', { type: 'date', value: p.valid_from || '', 'aria-label': t('valid_from') });
      const act = h('input', { type: 'checkbox', checked: !!p.active });
      const save = h('button', { class: 'secondary' }, t('save'));
      save.addEventListener('click', busy(save, async () => { await api('PATCH', `/api/fert-plans/${p.id}`, { name: name.value, valid_from: from.value, active: act.checked }); toast(t('saved')); render(); }));
      // Filer: bilder av planen vises direkte på mobilen, PDF åpnes i egen fane.
      const fileIds = p.files.map((f) => f.id);
      const upIn = h('input', { type: 'file', id: `pf_${p.id}`, accept: 'image/*,application/pdf', class: 'visually-hidden', multiple: true });
      const upStatus = h('span', { class: 'small muted' });
      upIn.addEventListener('change', async () => {
        const added = [];
        for (const f of upIn.files) { upStatus.textContent = t('uploading'); try { added.push((await uploadFile(f)).id); } catch (e) { toast(errText(e), true); } }
        upStatus.textContent = '';
        if (added.length) { await api('PATCH', `/api/fert-plans/${p.id}`, { file_ids: [...fileIds, ...added] }); toast(t('saved')); render(); }
      });
      const fileList = h('div', { class: 'stack' }, p.files.map((f) => {
        const rm = h('button', { class: 'ghost', type: 'button' }, t('remove'));
        rm.addEventListener('click', busy(rm, async () => { if (!confirm(t('confirm_delete'))) return; await api('PATCH', `/api/fert-plans/${p.id}`, { file_ids: fileIds.filter((x) => x !== f.id) }); render(); }));
        return h('div', { class: 'spread' }, h('a', { href: `/api/files/${f.id}`, target: '_blank', rel: 'noopener', class: 'row plain' },
          /^image\//.test(f.mime) ? h('img', { src: `/api/files/${f.id}`, alt: '', class: 'thumb' }) : icon('file'), ' ', f.name), rm);
      }), h('div', { class: 'row' }, h('label', { for: `pf_${p.id}`, class: 'btn secondary' }, t('add_plan_files')), upStatus, upIn),
      h('div', { class: 'small muted' }, t('plan_files_hint')));
      const itemRow = (it) => {
        const l = h('input', { value: it.label, 'aria-label': t('name') });
        const d = h('textarea', { rows: 3, 'aria-label': t('details') }); d.value = it.details || '';
        const a = areaSelect(`ia_${it.id}`, it.area_id);
        const kg = h('input', { value: it.kg_per_daa ?? '', inputmode: 'decimal', placeholder: t('kg_per_daa'), 'aria-label': t('kg_per_daa') });
        const sv = h('button', { class: 'secondary' }, t('save'));
        sv.addEventListener('click', busy(sv, async () => { await api('PATCH', `/api/fert-plan-items/${it.id}`, { label: l.value, details: d.value, area_id: a.value || null, kg_per_daa: kg.value }); toast(t('saved')); }));
        const del = h('button', { class: 'ghost' }, t('remove'));
        del.addEventListener('click', busy(del, async () => { if (!confirm(t('confirm_delete'))) return; await api('DELETE', `/api/fert-plan-items/${it.id}`); render(); }));
        return h('li', { class: 'stack' }, l, d, p.kind === 'ute' ? h('div', { class: 'grid2' }, a, kg) : null, h('div', { class: 'row' }, sv, del));
      };
      const add = h('button', { class: 'secondary block' }, '+ ', t('add_item'));
      add.addEventListener('click', busy(add, async () => { const n = prompt(t('name')); if (!n) return; await api('POST', `/api/fert-plans/${p.id}/items`, { label: n, details: '' }); render(); }));
      return h('div', { class: 'card' }, h('h2', null, p.name, h('span', { class: 'badge' }, ' ' + t('plan_kind_' + p.kind))),
        h('div', { class: 'grid2' }, name, from), fileList,
        h('div', { class: 'row' }, h('label', { class: 'check' }, act, t('active')), save),
        h('details', null, h('summary', null, `${p.items.length} ${t('fields').toLowerCase()}`), h('ul', { class: 'list' }, p.items.map(itemRow)), add));
    };
    const nname = h('input', { id: 'npname', placeholder: t('name') });
    const nkind = h('select', { id: 'npkind' }, ['stamlosning', 'ute'].map((k) => h('option', { value: k }, t('plan_kind_' + k))));
    const nfrom = h('input', { id: 'npfrom', type: 'date' });
    const nfile = fileInput('npfile');
    const create = h('button', null, t('add'));
    create.addEventListener('click', busy(create, async () => { await api('POST', '/api/fert-plans', { name: nname.value, kind: nkind.value, valid_from: nfrom.value, file_id: nfile.get() }); toast(t('saved')); render(); }));
    return layout('#/admin', back(), h('h1', null, t('plans_admin')),
      h('div', { class: 'card' }, h('h2', null, t('new_plan')), field('npname', t('name'), nname), h('div', { class: 'grid2' }, field('npkind', t('kind'), nkind), field('npfrom', t('valid_from'), nfrom)), nfile.el, h('div', { class: 'stack' }), create),
      ...plans.map(planCard));
  }

  // ----- Admin: avdelinger -----
  async function viewAdminAreas() {
    await loadMeta();
    const row = (a) => {
      const name = h('input', { value: a.name || '', 'aria-label': t('name') });
      const kind = h('select', { 'aria-label': t('kind') }, ['veksthus', 'tunnel', 'ute'].map((k) => h('option', { value: k }, t('ak_' + k)))); kind.value = a.kind || 'veksthus';
      const comp = h('select', { 'aria-label': t('company') }, h('option', { value: 'toppe' }, 'Toppe Gartneri'), h('option', { value: 'baergen' }, 'Bærgen AS')); comp.value = a.company || 'toppe';
      const daa = h('input', { value: a.daa ?? '', inputmode: 'decimal', placeholder: t('daa'), 'aria-label': t('daa') });
      const crop = h('input', { value: a.crop || '', placeholder: t('crop'), 'aria-label': t('crop') });
      const act = h('input', { type: 'checkbox', checked: a.id ? !!a.active : true });
      const save = h('button', { class: 'secondary' }, a.id ? t('save') : t('add'));
      save.addEventListener('click', busy(save, async () => {
        const body = { name: name.value, kind: kind.value, company: comp.value, daa: daa.value, crop: crop.value, active: act.checked };
        if (a.id) await api('PATCH', `/api/areas/${a.id}`, body); else await api('POST', '/api/areas', body);
        await loadMeta(); toast(t('saved')); if (!a.id) render();
      }));
      return h('li', { class: 'stack' }, h('div', { class: 'grid2' }, name, kind), h('div', { class: 'grid2' }, comp, crop), h('div', { class: 'grid2' }, daa, h('label', { class: 'check' }, act, t('active'))), save);
    };
    return layout('#/admin', back(), h('h1', null, t('areas_admin')),
      h('div', { class: 'card' }, h('h2', null, t('new_area')), h('ul', { class: 'list' }, row({}))),
      ...['veksthus', 'tunnel', 'ute'].map((k) => h('div', { class: 'card' }, h('h2', null, t('ak_' + k)), h('ul', { class: 'list' }, S.meta.areas.filter((a) => a.kind === k).map(row)))));
  }

  // ---------- Varemottak ----------
  const RESULT_KEYS = ['mangler', 'feil_antall', 'feil_sort', 'skadet'];
  const deliveryStatusBadge = (st) => h('span', { class: 'badge ' + ({ ventet: '', mottatt: 'ok', avvik: 'bad', lukket: 'ok' }[st] || '') }, t('dst_' + st));
  const expectedQty = (l) => l.qty_packed ?? l.qty_ordered ?? l.qty_plan;
  const qtyLine = (l) => [
    l.qty_plan != null ? `${t('q_plan')} ${num(l.qty_plan, 0)}` : null,
    l.qty_ordered != null ? `${t('q_ordered')} ${num(l.qty_ordered, 0)}` : null,
    l.qty_packed != null ? `${t('q_packed')} ${num(l.qty_packed, 0)}` : null,
  ].filter(Boolean).join(' · ');
  const weekLabel = (w) => (w ? `${t('week')} ${Number(w.slice(6))}` : '');
  // Brett først (lettere å telle i mottaket), planter i parentes.
  const trayText = (l, qty) => {
    if (qty == null) return '';
    if (!l.tray_size) return `${num(qty, 0)} ${l.unit || ''}`.trim();
    const tr = qty / l.tray_size;
    return `${num(tr, 1)} ${t('trays')}`;
  };

  async function viewMottak() {
    const [open, done] = await Promise.all([api('GET', '/api/deliveries?status=open'), api('GET', '/api/deliveries')]);
    const curWeek = open.week;
    const row = (d) => h('li', null, h('a', { href: `#/mottak/vis?id=${d.id}`, class: 'spread plain' },
      h('span', null, h('strong', null, d.title || d.order_no || '–'), h('br'),
        h('span', { class: 'small muted' }, [d.supplier, d.order_no ? `${t('order')} ${d.order_no}` : null, d.week ? weekLabel(d.week) : null, d.expected_date ? fmtD(d.expected_date) : null, d.trays != null ? `${num(d.trays, 1)} ${t('trays')}` : `${d.line_count} ${t('lines')}`].filter(Boolean).join(' · '))),
      h('span', { class: 'row' }, d.warning_count ? h('span', { class: 'badge warn', title: t('warnings') }, `⚠ ${d.warning_count}`) : null,
        d.status !== 'ventet' ? deliveryStatusBadge(d.status) : null, h('span', { 'aria-hidden': 'true' }, '›'))));
    const now = open.deliveries.filter((d) => !d.week || d.week <= curWeek);
    const later = open.deliveries.filter((d) => d.week && d.week > curWeek);
    // Uvarslet leveranse
    const title = h('input', { id: 'nd_title', placeholder: t('unexpected_ph') });
    const add = h('button', { class: 'secondary' }, '+ ', t('unexpected_add'));
    add.addEventListener('click', busy(add, async () => {
      if (!title.value.trim()) { title.focus(); toast(t('required'), true); return; }
      const r = await api('POST', '/api/deliveries', { title: title.value.trim(), supplier: 'LOG' });
      go(`#/mottak/vis?id=${r.delivery.id}`);
    }));
    return layout('#/reg', backLink('#/reg', t('reg_title')), h('h1', null, t('goods_receipt')),
      h('div', { class: 'card' }, h('h2', null, t('expected_now')), now.length ? h('ul', { class: 'list' }, now.map(row)) : h('p', { class: 'muted' }, t('nothing_expected'))),
      later.length ? h('div', { class: 'card' }, h('details', null, h('summary', null, `${t('expected_later')} (${later.length})`), h('ul', { class: 'list' }, later.map(row)))) : null,
      h('div', { class: 'card' }, h('h2', null, t('unexpected')), h('p', { class: 'small muted' }, t('unexpected_hint')), field('nd_title', t('what_came'), title), add),
      h('div', { class: 'card' }, h('h2', null, t('recent_received')), done.deliveries.length ? h('ul', { class: 'list' }, done.deliveries.slice(0, 20).map(row)) : h('p', { class: 'muted' }, t('no_entries'))),
      isMgr() ? h('p', { class: 'small' }, h('a', { href: '/api/deliveries?format=csv' }, t('export_csv'))) : null);
  }

  async function viewMottakItem() {
    const id = Number(qs().get('id'));
    const { delivery: d, template_id } = await api('GET', `/api/deliveries/${id}`);
    const head = [
      backLink('#/mottak', t('goods_receipt')),
      h('h1', null, d.title || d.order_no, ' ', deliveryStatusBadge(d.status)),
      h('p', { class: 'small muted' }, [d.supplier, d.order_no ? `${t('order')} ${d.order_no}` : null, d.week ? weekLabel(d.week) : null, d.expected_date ? fmtD(d.expected_date) : null].filter(Boolean).join(' · ')),
      d.trays != null ? h('div', { class: 'notice ok' }, h('strong', null, `${t('total')}: ${num(d.trays, 1)} ${t('trays')}`), ` (${num(d.trays / 40, 1)} ${t('carts')})`) : null,
      h('div', { class: 'row' },
        h('span', { class: 'badge ' + (d.has_confirmation ? 'ok' : '') }, (d.has_confirmation ? '✓ ' : '– ') + t('src_confirmation')),
        h('span', { class: 'badge ' + (d.has_packing_slip ? 'ok' : '') }, (d.has_packing_slip ? '✓ ' : '– ') + t('src_packing_slip'))),
      d.doc_files && d.doc_files.length ? h('p', { class: 'row' }, d.doc_files.map((f) => h('a', { class: 'badge', href: `/api/files/${f.id}`, target: '_blank', rel: 'noopener' }, '📄 ', f.name))) : null,
    ].filter(Boolean);
    if (d.status !== 'ventet') return viewMottakDone(d, head);

    // ----- Mottak linje for linje -----
    const state = new Map(); // line id -> { result, qty, note, photos }
    const lineEls = d.lines.map((l) => {
      const st = { result: null };
      state.set(l.id, st);
      const detail = h('div', { class: 'stack' });
      const qtyLbl = l.tray_size ? t('trays_received') : t('qty_received');
      const qty = h('input', { type: 'text', inputmode: 'decimal', 'aria-label': qtyLbl, placeholder: qtyLbl });
      const qtyVal = () => { const v = qty.value.trim().replace(',', '.'); if (!v) return null; const n = Number(v); return Number.isFinite(n) && l.tray_size ? n * l.tray_size : v; };
      const note = h('input', { type: 'text', 'aria-label': t('note'), placeholder: t('what_wrong') });
      const photo = photoInput(`lp_${l.id}`);
      const kind = choiceButtons(`lk_${l.id}`, RESULT_KEYS.map((k) => [k, t('res_' + k)]), (v) => { st.result = v || 'avvik'; });
      st.get = () => ({ id: l.id, result: st.result === 'ok' ? 'ok' : (kind.get() || null), qty_received: st.result === 'ok' ? null : qtyVal(), note: note.value.trim(), photo_ids: photo.get() });
      const okBtn = h('button', { type: 'button', class: 'choice' }, '✓ ', t('ok'));
      const badBtn = h('button', { type: 'button', class: 'choice' }, '✗ ', t('deviation_short'));
      const li = h('li', { class: 'dline', 'data-line': l.id });
      const draw = () => {
        okBtn.classList.toggle('selected', st.result === 'ok');
        badBtn.classList.toggle('selected', st.result && st.result !== 'ok');
        li.classList.toggle('done-ok', st.result === 'ok');
        detail.replaceChildren(...(st.result && st.result !== 'ok' ? [kind.el, h('div', { class: 'grid2' }, qty, note), photo.el] : []));
      };
      st.setOk = () => { st.result = 'ok'; li.classList.remove('missing'); draw(); };
      okBtn.addEventListener('click', st.setOk);
      badBtn.addEventListener('click', () => { st.result = 'avvik'; li.classList.remove('missing'); draw(); });
      const exp = expectedQty(l);
      li.append(...[ // Element.append skriver «null» som tekst – filtrer bort tomme
        h('div', { class: 'spread' }, h('strong', null, l.name), exp != null ? h('span', { class: 'big-num' }, trayText(l, exp)) : null),
        l.tray_size && exp != null ? h('div', { class: 'small muted' }, `${num(exp, 0)} ${t('plants')} · ${l.tray_size} ${t('per_tray')}`) : null,
        h('div', { class: 'small muted' }, [l.item_no, qtyLine(l)].filter(Boolean).join(' · ')),
        l.warnings.length ? h('div', { class: 'row' }, l.warnings.map((w) => h('span', { class: 'badge warn' }, '⚠ ', t('w_' + w)))) : null,
        l.supplier_note ? h('div', { class: 'notice' }, h('strong', null, t('supplier_note'), ': '), l.supplier_note) : null,
        h('div', { class: 'choices' }, okBtn, badBtn), detail].filter(Boolean));
      draw();
      return li;
    });
    const allOk = h('button', { class: 'secondary', type: 'button' }, '✓ ', t('mark_all_ok'));
    allOk.addEventListener('click', () => { for (const st of state.values()) if (!st.result) st.setOk(); });

    // Varer som ikke sto på lista
    const extras = [];
    const extraBox = h('ul', { class: 'list' });
    const addExtra = h('button', { class: 'ghost', type: 'button' }, '+ ', t('extra_line'));
    addExtra.addEventListener('click', () => {
      const name = h('input', { placeholder: t('item_name'), 'aria-label': t('item_name') });
      const qty = h('input', { type: 'text', inputmode: 'decimal', placeholder: t('qty_received'), 'aria-label': t('qty_received') });
      const note = h('input', { placeholder: t('note'), 'aria-label': t('note') });
      extras.push(() => ({ name: name.value.trim(), qty_received: qty.value.trim() || null, note: note.value.trim() }));
      extraBox.append(h('li', { class: 'stack' }, name, h('div', { class: 'grid2' }, qty, note)));
      name.focus();
    });

    // Sjekkliste fra malen «Varemottak» (kan endres under Admin → Skjemaer)
    let ctls = [];
    if (template_id) {
      const form = (await api('GET', `/api/forms/${template_id}`)).form;
      ctls = form.fields.map(formField);
    }
    const msg = h('div');
    const btn = h('button', { class: 'huge' }, t('finish_receipt'));
    btn.addEventListener('click', busy(btn, async () => {
      msg.replaceChildren();
      document.querySelectorAll('.missing').forEach((e) => e.classList.remove('missing'));
      const lines = [...state.values()].map((st) => st.get());
      const check = {};
      for (const c of ctls) if (c.f) { const v = c.get(); if (v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)) check[c.f.id] = v; }
      try {
        const r = await api('POST', `/api/deliveries/${d.id}/receive`, { lines, check, extra_lines: extras.map((g) => g()).filter((x) => x.name) });
        toast(r.avvik ? t('received_with_deviation') : t('received_ok'), r.avvik);
        go(`#/mottak/vis?id=${d.id}`);
      } catch (e) {
        const m = /^(missing|invalid)_field:(.+)$/.exec(e.code || '');
        if (m) {
          const lm = /^(line|note)_(\d+)$/.exec(m[2]);
          const el = lm ? document.querySelector(`.dline[data-line="${lm[2]}"]`) : document.querySelector(`.qfield[data-field="${m[2]}"]`);
          if (el) { el.classList.add('missing'); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
          msg.replaceChildren(h('div', { class: 'notice error' }, lm ? t(lm[1] === 'line' ? 'line_missing' : 'line_note_missing') : t('required')));
          return;
        }
        throw e;
      }
    }));
    const delBtn = isAdmin() ? h('button', { class: 'ghost', type: 'button' }, t('delete_delivery')) : null;
    if (delBtn) delBtn.addEventListener('click', busy(delBtn, async () => { if (!confirm(t('confirm_delete'))) return; await api('DELETE', `/api/deliveries/${d.id}`); go('#/mottak'); }));
    return layout('#/reg', ...head,
      d.lines.length ? h('div', { class: 'card' }, h('div', { class: 'spread' }, h('h2', null, t('check_lines')), allOk), h('ul', { class: 'list' }, lineEls))
        : h('div', { class: 'notice' }, t('no_lines_hint')),
      h('div', { class: 'card' }, h('h2', null, t('extra_lines')), extraBox, addExtra),
      ctls.length ? h('div', { class: 'card' }, h('h2', null, t('receipt_checklist')), ctls.map((c) => c.el)) : null,
      msg, btn, delBtn ? h('p', null, delBtn) : null);
  }

  function viewMottakDone(d, head) {
    const resBadge = (r) => h('span', { class: 'badge ' + (r === 'ok' ? 'ok' : 'bad') }, r === 'ok' ? '✓' : t('res_' + r));
    const lineList = h('ul', { class: 'list' }, d.lines.map((l) => h('li', null,
      h('div', { class: 'spread' }, h('strong', null, l.name, l.extra ? h('span', { class: 'small muted' }, ` (${t('extra_short')})`) : null), l.result ? resBadge(l.result) : null),
      h('div', { class: 'small muted' }, [l.item_no, qtyLine(l), l.qty_received != null ? `${t('q_received')} ${l.tray_size ? trayText(l, l.qty_received) + ' (' + num(l.qty_received, 0) + ')' : num(l.qty_received, 0)}` : null].filter(Boolean).join(' · ')),
      l.supplier_note ? h('div', { class: 'small muted' }, `${t('supplier_note')}: ${l.supplier_note}`) : null,
      l.note ? h('div', { class: 'small' }, l.note) : null,
      l.photo_ids.length ? answerText({ type: 'photo' }, l.photo_ids) : null)));
    const check = d.check ? h('div', { class: 'card' }, h('h2', null, t('receipt_checklist'), d.check.flagged ? h('span', { class: 'badge bad' }, ' !') : null),
      d.check.fields.filter((f) => f.type !== 'info').map((f) => h('div', { class: 'answer' }, h('div', { class: 'small muted' }, lbl(f)), h('div', null, answerText(f, d.check.data[f.id]))))) : null;
    let handling = null;
    if (isMgr()) {
      const note = h('textarea', { id: 'dh_note', rows: 2 }); note.value = d.handled_note || '';
      const close = h('button', null, t('close_deviation'));
      close.addEventListener('click', busy(close, async () => { await api('PATCH', `/api/deliveries/${d.id}`, { status: 'lukket', handled_note: note.value }); toast(t('saved')); render(); }));
      const reopen = h('button', { class: 'ghost' }, t('reopen_receipt'));
      reopen.addEventListener('click', busy(reopen, async () => { if (!confirm(t('reopen_confirm'))) return; await api('PATCH', `/api/deliveries/${d.id}`, { status: 'ventet' }); render(); }));
      handling = h('div', { class: 'card' }, h('h2', null, t('handling')), field('dh_note', t('handled_note'), note),
        h('div', { class: 'row' }, d.status !== 'lukket' ? close : null, reopen),
        d.handled_by_name ? h('p', { class: 'small muted' }, `${t('closed_by')} ${d.handled_by_name} · ${fmtDT(d.handled_at)}`) : null);
    } else if (d.handled_note) {
      handling = h('div', { class: 'notice ok' }, d.handled_note);
    }
    const claim = isMgr() && (d.status === 'avvik' || d.claim_sent_at || d.claim_text) ? claimCard(d) : null;
    return layout('#/reg', ...head,
      h('p', { class: 'small muted' }, `${t('received_by')} ${d.received_by_name || '–'} · ${d.received_at ? fmtDT(d.received_at) : ''}`),
      h('div', { class: 'card' }, h('h2', null, t('goods_head')), d.lines.length ? lineList : h('p', { class: 'muted' }, t('no_entries'))),
      check, claim, handling);
  }

  // Reklamasjon til leverandøren: ferdig utkast som leder kan endre, lagre og sende med «Godkjenn og send».
  function claimCard(d) {
    const box = h('div', { class: 'card' }, h('h2', null, t('claim_head')), h('p', { class: 'muted' }, '…'));
    (async () => {
      const c = (await api('GET', `/api/deliveries/${d.id}/claim`)).claim;
      const to = h('input', { id: 'cl_to', type: 'text', inputmode: 'email', value: c.to });
      const subject = h('input', { id: 'cl_subject', type: 'text', value: c.subject });
      const text = h('textarea', { id: 'cl_text', rows: 16 }); text.value = c.text;
      const checks = c.files.map((f) => {
        const cb = h('input', { type: 'checkbox', id: 'clf_' + f.id }); cb.checked = f.checked;
        return { f, cb, el: h('label', { class: 'check', for: 'clf_' + f.id }, cb, ' ',
          h('a', { href: `/api/files/${f.id}`, target: '_blank', rel: 'noopener' }, (f.mime === 'application/pdf' ? '📄 ' : '🖼 ') + f.name)) };
      });
      const msg = h('div');
      const body = () => ({ to: to.value, subject: subject.value, text: text.value, file_ids: checks.filter((x) => x.cb.checked).map((x) => x.f.id) });
      const save = h('button', { class: 'secondary' }, t('claim_save'));
      save.addEventListener('click', busy(save, async () => {
        try { await api('PUT', `/api/deliveries/${d.id}/claim`, body()); toast(t('claim_saved')); msg.replaceChildren(); }
        catch (err) { msg.replaceChildren(h('div', { class: 'notice error' }, errText(err))); }
      }));
      const send = h('button', null, c.sent_at ? t('claim_resend') : t('claim_send'));
      send.addEventListener('click', busy(send, async () => {
        if (!confirm(t('claim_confirm', { to: to.value }))) return;
        try { await api('POST', `/api/deliveries/${d.id}/claim/send`, body()); toast(t('claim_sent_toast')); render(); }
        catch (err) { msg.replaceChildren(h('div', { class: 'notice error' }, errText(err))); }
      }));
      box.replaceChildren(...[
        h('h2', null, t('claim_head')),
        c.sent_at ? h('div', { class: 'notice ok' }, t('claim_sent', { to: c.sent_to, who: c.sent_by_name || '', when: fmtDT(c.sent_at) })) : h('p', { class: 'small muted' }, t('claim_intro')),
        c.mail_configured ? null : h('div', { class: 'notice error' }, t('error_mail_not_configured')),
        field('cl_to', t('claim_to'), to),
        c.cc.length ? h('p', { class: 'small muted' }, `${t('claim_cc')}: ${c.cc.join(', ')}`) : null,
        field('cl_subject', t('claim_subject'), subject),
        field('cl_text', t('claim_text'), text),
        h('div', { class: 'field' }, h('label', null, t('claim_files')),
          checks.length ? h('div', { class: 'stack' }, checks.map((x) => x.el)) : h('p', { class: 'small muted' }, t('claim_no_files'))),
        msg, h('div', { class: 'row' }, send, save)].filter(Boolean));
    })().catch((err) => box.replaceChildren(h('div', { class: 'notice error' }, errText(err))));
    return box;
  }

  // ----- Admin: API-nøkler for planlagte jobber -----
  async function viewAdminKeys() {
    const keys = (await api('GET', '/api/api-keys')).keys;
    const name = h('input', { id: 'ak_name', placeholder: t('key_name_ph') });
    const scope = h('select', { id: 'ak_scope' }, h('option', { value: 'deliveries' }, t('goods_receipt')), h('option', { value: 'orders' }, t('orders_packing')), h('option', { value: 'translate' }, t('key_translate')), h('option', { value: 'calendar' }, t('key_calendar')), h('option', { value: 'climate' }, t('key_climate')));
    const shown = h('div');
    const create = h('button', null, t('create_key'));
    create.addEventListener('click', busy(create, async () => {
      const r = await api('POST', '/api/api-keys', { name: name.value, scope: scope.value });
      const code = h('code', { class: 'keybox' }, r.token);
      const copy = h('button', { class: 'secondary', type: 'button' }, t('copy'));
      copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(r.token); toast(t('copied')); } catch { /* marker manuelt */ } });
      shown.replaceChildren(h('div', { class: 'notice' }, h('p', null, t('key_once')), code, h('p', null, copy)));
      name.value = '';
    }));
    return layout('#/admin', back(), h('h1', null, t('api_keys')),
      h('p', { class: 'small muted' }, t('api_keys_hint')),
      h('div', { class: 'card' }, field('ak_name', t('name'), name), field('ak_scope', t('key_scope'), scope), create, shown),
      h('div', { class: 'card' }, keys.length ? h('ul', { class: 'list' }, keys.map((k) => {
        const rv = h('button', { class: 'ghost' }, t('revoke'));
        rv.addEventListener('click', busy(rv, async () => { if (!confirm(t('revoke_confirm'))) return; await api('DELETE', `/api/api-keys/${k.id}`); render(); }));
        return h('li', { class: 'spread' }, h('span', null, h('strong', null, k.name), ' ', h('span', { class: 'small muted' }, `${k.prefix}… · ${k.scope === 'orders' ? t('orders_packing') : k.scope === 'translate' ? t('key_translate') : k.scope === 'calendar' ? t('key_calendar') : k.scope === 'climate' ? t('key_climate') : t('goods_receipt')} · ${t('last_used')}: ${k.last_used_at ? fmtDT(k.last_used_at) : '–'}`)),
          k.revoked ? h('span', { class: 'badge' }, t('revoked')) : rv);
      })) : h('p', { class: 'muted' }, t('no_entries'))));
  }

  // ---------- Salgsordre og pakking ----------
  const ORDER_STATUS = { ny: 'warn', pakket: 'ok', sendt: 'ok', kansellert: '' };
  const orderBadge = (s) => h('span', { class: 'badge ' + (ORDER_STATUS[s] || '') }, t('ost_' + s));
  const nextWeekday = (wd) => { let d = todayStr(); for (let i = 0; i < 7; i++) { if (parse(d).getDay() === wd) return d; d = addDays(d, 1); } return todayStr(); };
  async function loadSaleProducts() { return (await api('GET', '/api/sale-products')).products; }
  const unitTxt = (u) => (u ? ' ' + u : '');

  // Linjeredigering: vare fra lista eller fritekst + antall
  function lineEditor(initial, products, opts = {}) {
    const box = h('div', { class: 'ol-lines' });
    const active = products.filter((p) => p.active);
    const addRow = (l = {}) => {
      const sel = h('select', { 'aria-label': t('ol_product') }, h('option', { value: '' }, t('free_text')), active.map((p) => h('option', { value: p.id }, p.name + (p.unit ? ` (${p.unit})` : ''))));
      sel.value = l.product_id ? String(l.product_id) : '';
      const txt = h('input', { value: l.product_id ? '' : (l.text || ''), placeholder: t('other_product_ph'), 'aria-label': t('other_product_ph') });
      const un = h('input', { value: l.product_id ? '' : (l.unit || ''), placeholder: t('unit_ph'), 'aria-label': t('unit'), class: 'ol-unit' });
      const free = h('div', { class: 'ol-free' }, txt, un);
      const q = h('input', { value: l.qty ?? l.qty_ordered ?? '', inputmode: 'decimal', class: 'ol-qty', placeholder: t('qty'), 'aria-label': t('qty') });
      const rm = h('button', { class: 'ghost', type: 'button', 'aria-label': t('remove') }, '✕');
      const sync = () => { free.classList.toggle('hidden', !!sel.value); if (!sel.value && !l.text) txt.focus(); };
      sel.addEventListener('change', sync); free.classList.toggle('hidden', !!sel.value);
      const row = h('div', { class: 'ol-row' }, sel, q, rm, free);
      row._get = () => ({ product_id: sel.value ? Number(sel.value) : null, text: sel.value ? null : txt.value.trim(), unit: sel.value ? null : un.value.trim() || null, qty: q.value.trim() === '' ? null : Number(q.value.replace(',', '.')) });
      rm.addEventListener('click', () => row.remove());
      box.append(row);
      return row;
    };
    (initial.length ? initial : opts.empty ? [] : [{}]).forEach(addRow);
    const add = h('button', { class: 'secondary', type: 'button' }, '+ ', t('add_line'));
    add.addEventListener('click', () => addRow().querySelector('select').focus());
    return {
      el: h('div', null, box, add),
      set: (ls) => { box.replaceChildren(); ls.forEach(addRow); },
      get: () => [...box.children].map((r) => r._get()).filter((l) => l.product_id || l.text),
    };
  }

  async function viewPacking() {
    const [open, done] = await Promise.all([api('GET', '/api/orders?status=open'), api('GET', '/api/orders?status=done')]);
    const row = (o) => h('li', null, h('a', { href: `#/ordre?id=${o.id}`, class: 'spread plain' },
      h('span', null, h('strong', null, o.customer_name), h('br'),
        h('span', { class: 'small muted' }, [fmtD(o.delivery_date), `${o.line_count} ${t('lines')}`, o.number, o.packed_by_name].filter(Boolean).join(' · '))),
      h('span', { class: 'row' }, o.status !== 'ny' || o.delivery_date < todayStr() ? orderBadge(o.status) : null, o.send_error && o.status === 'pakket' ? h('span', { class: 'badge bad' }, t('not_sent')) : null, h('span', { 'aria-hidden': 'true' }, '›'))));
    const byDate = {};
    for (const o of open.orders) (byDate[o.delivery_date] = byDate[o.delivery_date] || []).push(o);
    return layout(isMgr() ? '#/admin' : '#/reg', backLink('#/reg', t('reg_title')), h('h1', null, t('packing')),
      h('div', { class: 'row wrap' }, h('a', { href: '#/ordre/ny', class: 'btn' }, '+ ', t('new_order')), isAdmin() ? h('a', { href: '#/admin/kunder', class: 'btn secondary' }, t('customers')) : null, isAdmin() ? h('a', { href: '#/admin/varer', class: 'btn secondary' }, t('sale_products')) : null),
      Object.keys(byDate).length ? Object.entries(byDate).map(([d, os]) => h('div', { class: 'card' }, h('h2', null, `${t('to_pack')} – ${fmtD(d)}`), h('ul', { class: 'list' }, os.map(row))))
        : h('div', { class: 'card' }, h('p', { class: 'muted' }, t('nothing_to_pack'))),
      h('div', { class: 'card' }, h('h2', null, t('recent_packed')), done.orders.length ? h('ul', { class: 'list' }, done.orders.slice(0, 25).map(row)) : h('p', { class: 'muted' }, t('no_entries'))));
  }

  async function viewOrder() {
    const id = Number(qs().get('id'));
    const [{ order: o, mail_configured }, products] = await Promise.all([api('GET', `/api/orders/${id}`), loadSaleProducts()]);
    const head = [backLink('#/pakking', t('packing')), h('div', { class: 'spread' }, h('h1', null, o.customer_name), orderBadge(o.status)),
      h('p', { class: 'muted' }, [fmtD(o.delivery_date), o.number, t('src_' + o.source)].join(' · ')),
      o.note ? h('div', { class: 'notice' }, o.note) : null];
    const mgrTools = [];
    if (isMgr()) {
      if (o.status === 'ny') mgrTools.push(h('a', { href: `#/ordre/ny?id=${o.id}`, class: 'btn secondary' }, t('edit')));
      if (o.status !== 'kansellert' && o.status !== 'ny') {
        const re = h('button', { class: 'secondary' }, t('reopen'));
        re.addEventListener('click', busy(re, async () => { if (!confirm(t('reopen_confirm'))) return; await api('PATCH', `/api/orders/${o.id}`, { status: 'ny' }); render(); }));
        mgrTools.push(re);
      }
      if (o.status === 'ny') {
        const cx = h('button', { class: 'ghost' }, t('cancel_order'));
        cx.addEventListener('click', busy(cx, async () => { if (!confirm(t('cancel_order_confirm'))) return; await api('PATCH', `/api/orders/${o.id}`, { status: 'kansellert' }); go('#/pakking'); }));
        mgrTools.push(cx);
      }
      if (o.source_text) mgrTools.push(h('details', { class: 'small' }, h('summary', null, t('original_order')), h('pre', { class: 'pre-wrap' }, o.source_text)));
    }

    if (o.status === 'ny') {
      // Pakkeskjema
      const inputs = o.lines.map((l) => {
        const q = h('input', { value: l.qty_ordered ?? '', inputmode: 'decimal', class: 'ol-qty', 'aria-label': `${t('packed')} ${l.name}` });
        return { l, q, row: h('div', { class: 'pk-row' }, h('span', { class: 'pk-name' }, l.name, h('span', { class: 'small muted' }, `${t('ordered')}: ${num(l.qty_ordered, 2)}${unitTxt(l.unit)}`)), q, h('span', { class: 'small muted pk-unit' }, l.unit || '')) };
      });
      const extra = lineEditor([], products, { empty: true });
      const note = h('textarea', { id: 'pk_note', rows: 2, placeholder: t('pack_note_ph') });
      const done = h('button', { class: 'big' }, t('done_packed'));
      done.addEventListener('click', busy(done, async () => {
        const lines = inputs.map(({ l, q }) => ({ id: l.id, qty_packed: q.value.trim() === '' ? null : Number(q.value.replace(',', '.')) }));
        if (lines.some((x) => x.qty_packed == null || Number.isNaN(x.qty_packed))) { toast(t('fill_all_packed'), true); return; }
        const ex = extra.get().map((x) => ({ product_id: x.product_id, text: x.text, unit: x.unit, qty_packed: x.qty }));
        if (ex.some((x) => !(x.qty_packed > 0))) { toast(t('extra_need_qty'), true); return; }
        await api('POST', `/api/orders/${o.id}/pack`, { lines, extra: ex, pack_note: note.value });
        toast(t('saved')); render();
      }));
      return layout('#/reg', ...head,
        h('div', { class: 'card' }, h('h2', null, t('what_packed')), h('p', { class: 'small muted' }, t('pack_hint')), inputs.map((x) => x.row)),
        h('div', { class: 'card' }, h('h2', null, t('extra_products')), h('p', { class: 'small muted' }, t('extra_hint')), extra.el),
        h('div', { class: 'card' }, field('pk_note', t('comment'), note), done),
        mgrTools.length ? h('div', { class: 'row wrap' }, mgrTools) : null);
    }

    // Pakket / sendt / kansellert
    const rows = o.lines.map((l) => {
      const diff = !l.extra && l.qty_ordered != null && l.qty_packed !== l.qty_ordered;
      return h('tr', { class: diff ? 'diff' : null }, h('td', null, l.name, l.extra ? h('span', { class: 'small muted' }, ` (${t('extra')})`) : null),
        h('td', { class: 'num' }, l.extra ? '–' : num(l.qty_ordered, 2)), h('td', { class: 'num' }, h('strong', null, num(l.qty_packed, 2))), h('td', null, l.unit || ''));
    });
    const sendBox = h('div', { class: 'card' });
    if (o.status !== 'kansellert') {
      const to = o.customer_emails;
      sendBox.append(h('h2', null, t('packing_slip')));
      if (o.sent_at) sendBox.append(h('p', { class: 'notice ok' }, t('sent_to', { to: o.sent_to, when: fmtDT(o.sent_at) })));
      else if (o.send_error) sendBox.append(h('p', { class: 'notice error' }, `${t('send_failed_note')} (${o.send_error})`));
      if (!to.length) sendBox.append(h('p', { class: 'muted' }, t('no_recipients_note')));
      else if (!mail_configured) sendBox.append(h('p', { class: 'muted' }, t('mail_not_setup_note')));
      else if (!o.sent_at || isMgr()) {
        const send = h('button', { class: o.sent_at ? 'secondary' : 'big' }, o.sent_at ? t('send_again') : t('send_slip_to', { to: to.join(', ') }));
        send.addEventListener('click', busy(send, async () => { if (o.sent_at && !confirm(t('send_again_confirm'))) return; await api('POST', `/api/orders/${o.id}/send`, {}); toast(t('slip_sent')); render(); }));
        sendBox.append(send);
      }
      sendBox.append(h('p', null, h('a', { href: `/api/orders/${o.id}/pakkseddel`, target: '_blank', rel: 'noopener' }, t('open_print_slip'))));
    }
    return layout('#/reg', ...head,
      h('div', { class: 'card' }, h('h2', null, t('packed')), h('p', { class: 'small muted' }, o.packed_by_name ? `${o.packed_by_name} · ${fmtDT(o.packed_at)}` : ''),
        h('table', { class: 'tbl' }, h('thead', null, h('tr', null, h('th', null, t('ol_product')), h('th', { class: 'num' }, t('ordered')), h('th', { class: 'num' }, t('delivered')), h('th', null, ''))), h('tbody', null, rows)),
        o.pack_note ? h('p', null, h('strong', null, `${t('comment')}: `), o.pack_note) : null),
      sendBox, mgrTools.length ? h('div', { class: 'row wrap' }, mgrTools) : null);
  }

  async function viewOrderEdit() {
    const id = Number(qs().get('id')) || null;
    const [{ customers }, products, existing] = await Promise.all([api('GET', '/api/customers'), loadSaleProducts(), id ? api('GET', `/api/orders/${id}`) : null]);
    const o = existing ? existing.order : null;
    const act = customers.filter((c) => c.active || (o && c.id === o.customer_id));
    if (!act.length) return layout('#/reg', backLink('#/pakking', t('packing')), h('h1', null, t('new_order')), h('div', { class: 'card' }, h('p', null, t('no_customers_yet')), isAdmin() ? h('a', { href: '#/admin/kunder', class: 'btn' }, t('customers')) : null));
    const cust = h('select', { id: 'oe_c', disabled: !!o }, act.map((c) => h('option', { value: c.id }, c.name)));
    if (o) cust.value = String(o.customer_id);
    const date = h('input', { id: 'oe_d', type: 'date', value: o ? o.delivery_date : nextWeekday(2) });
    const note = h('input', { id: 'oe_n', value: o ? o.note || '' : '', placeholder: t('order_note_ph') });
    const ed = lineEditor(o ? o.lines.filter((l) => !l.extra).map((l) => ({ product_id: l.product_id, text: l.text, qty: l.qty_ordered })) : [], products);
    let source = o ? o.source : 'manuell'; let sourceText = '';
    // Fra ukeoversikten: «Lag ordre» på en fast bestilling fyller ut kunden og den faste bestillingen.
    const preK = !o && qs().get('kunde') ? act.find((x) => String(x.id) === qs().get('kunde')) : null;
    if (preK) { cust.value = String(preK.id); if (preK.standing.length) { ed.set(preK.standing.map((l) => ({ ...l }))); source = 'fast'; } }
    if (!o && qs().get('dato')) date.value = qs().get('dato');
    const standingBtn = h('button', { class: 'secondary', type: 'button' }, t('fill_standing'));
    standingBtn.addEventListener('click', () => {
      const c = act.find((x) => String(x.id) === cust.value);
      if (!c || !c.standing.length) { toast(t('no_standing'), true); return; }
      ed.set(c.standing.map((l) => ({ ...l }))); source = 'fast';
    });
    const paste = h('textarea', { id: 'oe_p', rows: 5, placeholder: t('paste_ph') });
    const parseBtn = h('button', { class: 'secondary', type: 'button' }, t('interpret'));
    parseBtn.addEventListener('click', busy(parseBtn, async () => {
      if (!paste.value.trim()) { paste.focus(); return; }
      const r = await api('POST', '/api/orders/parse', { text: paste.value });
      ed.set(r.lines.map((l) => ({ product_id: l.product_id, text: l.text, qty: l.qty })));
      source = 'sms'; sourceText = paste.value;
      const unknown = r.lines.filter((l) => !l.product_id).length;
      toast(unknown ? t('parsed_unknown', { n: unknown }) : t('parsed_ok'));
    }));
    const save = h('button', { class: 'big' }, t('save_order'));
    save.addEventListener('click', busy(save, async () => {
      // Linjer uten antall (f.eks. fra fast bestilling når kunden ikke vil ha varen) tas ikke med.
      const lines = ed.get().filter((l) => l.qty != null && !Number.isNaN(l.qty) && l.qty > 0);
      if (!lines.length) { toast(t('need_lines'), true); return; }
      let r;
      if (o) r = await api('PATCH', `/api/orders/${o.id}`, { delivery_date: date.value, note: note.value, lines });
      else r = await api('POST', '/api/orders', { customer_id: Number(cust.value), delivery_date: date.value, note: note.value, lines, source, source_text: sourceText || null });
      toast(t('saved')); go(`#/ordre?id=${r.order.id}`);
    }));
    return layout(isMgr() ? '#/admin' : '#/reg', backLink(o ? `#/ordre?id=${o.id}` : '#/pakking', o ? o.customer_name : t('packing')), h('h1', null, o ? t('edit_order') : t('new_order')),
      h('div', { class: 'card' }, h('div', { class: 'grid2' }, field('oe_c', t('customer'), cust), field('oe_d', t('delivery_date'), date)), field('oe_n', t('note_to_packers'), note)),
      o ? null : h('div', { class: 'card' }, h('h2', null, t('fill_from')), h('div', { class: 'row' }, standingBtn), field('oe_p', t('paste_order'), paste, t('paste_hint')), parseBtn),
      h('div', { class: 'card' }, h('h2', null, t('order_lines')), h('p', { class: 'small muted' }, t('order_lines_hint')), ed.el), save);
  }

  async function viewAdminCustomers() {
    const [{ customers }, products] = await Promise.all([api('GET', '/api/customers'), loadSaleProducts()]);
    const card = (c) => {
      const k = c.id || 'new';
      const name = h('input', { id: `cu_n_${k}`, value: c.name || '' });
      const comp = h('select', { id: `cu_c_${k}` }, h('option', { value: 'toppe' }, 'Toppe Gartneri'), h('option', { value: 'baergen' }, 'Bærgen AS')); comp.value = c.company || 'toppe';
      const em = h('input', { id: `cu_e_${k}`, value: (c.emails || []).join(', '), placeholder: 'innkjop@kunde.no, …', inputmode: 'email' });
      const ph = h('input', { id: `cu_p_${k}`, value: c.phone || '', inputmode: 'tel' });
      const ref = h('input', { id: `cu_r_${k}`, value: c.ext_ref || '' });
      const act = h('input', { type: 'checkbox', checked: c.id ? !!c.active : true });
      const st = lineEditor((c.standing || []).map((l) => ({ ...l })), products, { empty: true });
      const save = h('button', null, t('save'));
      save.addEventListener('click', busy(save, async () => {
        const body = { name: name.value, company: comp.value, emails: em.value, phone: ph.value, ext_ref: ref.value, active: act.checked, standing: st.get() };
        if (c.id) await api('PATCH', `/api/customers/${c.id}`, body); else await api('POST', '/api/customers', body);
        toast(t('saved')); render();
      }));
      const body = h('div', { class: 'stack' }, h('div', { class: 'grid2' }, field(`cu_n_${k}`, t('name'), name), field(`cu_c_${k}`, t('company'), comp)),
        field(`cu_e_${k}`, t('slip_recipients'), em, t('slip_recipients_hint')), h('div', { class: 'grid2' }, field(`cu_p_${k}`, t('phone'), ph), field(`cu_r_${k}`, t('customer_no'), ref)),
        h('h3', null, t('standing_order')), h('p', { class: 'small muted' }, t('standing_hint')), st.el,
        h('div', { class: 'row' }, h('label', { class: 'check' }, act, t('active')), save));
      return c.id ? h('details', { class: 'card' }, h('summary', { class: 'spread' }, h('span', null, h('strong', null, c.name), ' ', h('span', { class: 'small muted' }, [c.emails.length ? c.emails.join(', ') : t('no_recipients_short'), c.standing.length ? `${t('standing_order')}: ${c.standing.length}` : null, c.active ? null : t('inactive')].filter(Boolean).join(' · ')))), body)
        : h('div', { class: 'card' }, h('h2', null, t('new_customer')), body);
    };
    const ms = await api('GET', '/api/mail/status').catch(() => ({ slip_cc: [] }));
    const cc = h('input', { id: 'slip_cc', value: (ms.slip_cc || []).join(', '), inputmode: 'email' });
    const ccSave = h('button', { class: 'secondary' }, t('save'));
    ccSave.addEventListener('click', busy(ccSave, async () => { await api('PUT', '/api/mail/slip-cc', { emails: cc.value }); toast(t('saved')); }));
    return layout('#/admin', backLink('#/pakking', t('packing')), h('h1', null, t('customers')), h('p', { class: 'small muted' }, t('customers_hint')),
      h('div', { class: 'card' }, field('slip_cc', t('slip_cc'), cc, t('slip_cc_hint')), ccSave), card({}), customers.map(card));
  }

  async function viewAdminSaleProducts() {
    const products = await loadSaleProducts();
    const row = (p) => {
      const name = h('input', { value: p.name || '', placeholder: t('name'), 'aria-label': t('name') });
      const unit = h('input', { value: p.unit || '', placeholder: t('unit_ph'), 'aria-label': t('unit'), class: 'ol-qty' });
      const comp = h('select', { 'aria-label': t('company') }, h('option', { value: 'toppe' }, 'Toppe Gartneri'), h('option', { value: 'baergen' }, 'Bærgen AS')); comp.value = p.company || 'toppe';
      const ref = h('input', { value: p.ext_ref || '', placeholder: t('product_no'), 'aria-label': t('product_no') });
      const al = h('input', { value: p.aliases || '', placeholder: t('aliases_ph'), 'aria-label': t('aliases') });
      const act = h('input', { type: 'checkbox', checked: p.id ? !!p.active : true });
      const save = h('button', null, p.id ? t('save') : t('add'));
      save.addEventListener('click', busy(save, async () => {
        const body = { name: name.value, unit: unit.value, company: comp.value, ext_ref: ref.value, aliases: al.value, active: act.checked };
        if (p.id) await api('PATCH', `/api/sale-products/${p.id}`, body); else await api('POST', '/api/sale-products', body);
        toast(t('saved')); render();
      }));
      return h('div', { class: 'card stack' + (p.id && !p.active ? ' dim' : '') }, h('div', { class: 'row nowrap' }, h('div', { class: 'grow' }, name), unit), h('div', { class: 'grid2' }, comp, ref), al,
        h('div', { class: 'row' }, h('label', { class: 'check' }, act, t('active')), save));
    };
    return layout('#/admin', backLink('#/pakking', t('packing')), h('h1', null, t('sale_products')), h('p', { class: 'small muted' }, t('sale_products_hint')),
      h('h2', null, t('new_product')), row({}), h('h2', null, `${t('sale_products')} (${products.length})`), products.map(row));
  }

  // ---------- Vedlikehold ----------
  const UNIT = (u, n) => t(`mu_${u}${n > 1 ? 's' : ''}`);
  const mdText = (md) => md ? new Date(2027, Number(md.slice(0, 2)) - 1, Number(md.slice(3))).toLocaleDateString(LOC(), { day: 'numeric', month: 'long' }) : '';
  const ruleText = (r) => r.kind === 'min_le' ? t('rule_min_txt', { temp: num(r.temp, 1), days: r.days }) : t('rule_max_txt', { temp: num(r.temp, 1), days: r.days });
  const schedText = (m) => m.kind === 'interval' && m.month_rule ? (m.month_rule === 'last' ? t('mr_last_txt') : t('mr_day_txt', { n: m.month_rule }))
    : m.kind === 'interval' ? (m.every_n > 1 ? t('every_n', { n: m.every_n, unit: UNIT(m.every_unit, S.lang === 'no' ? 1 : m.every_n) }) : t('every_1', { unit: UNIT(m.every_unit, 1) }))
    : m.kind === 'yearly' ? t('every_year_on', { date: mdText(m.yearly_md) })
    : m.kind === 'weather' ? m.rules.map(ruleText).join(` ${t('or')} `) : t('mk_none');
  const maintStatus = (m, today) => {
    if (!m.active) return h('span', { class: 'badge' }, t('inactive'));
    if (m.kind === 'weather') return m.weather_active ? h('span', { class: 'badge warn' }, t('weather_now')) : null;
    if (m.open_task) return h('span', { class: 'badge ' + ((m.open_task.date || '') < today ? 'bad' : 'warn') }, (m.open_task.date || '') < today ? t('overdue_short') : t('due_now'));
    return m.next_due ? h('span', { class: 'small muted' }, fmtD(m.next_due)) : null;
  };

  function weatherStrip(w, today) {
    if (!w || !w.days || !w.days.length) return h('p', { class: 'muted small' }, t('no_forecast'));
    const days = w.days.filter((d) => d.date >= today).slice(0, 9);
    return h('div', null, h('div', { class: 'wx' }, days.map((d) => h('div', { class: 'wx-d' + (d.min <= 0 ? ' cold' : '') + (d.max >= 20 ? ' warm' : '') },
      h('span', { class: 'wx-day' }, parse(d.date).toLocaleDateString(LOC(), { weekday: 'short' })),
      h('span', { class: 'wx-max' }, `${Math.round(d.max)}°`), h('span', { class: 'wx-min' }, `${Math.round(d.min)}°`)))),
      h('p', { class: 'small muted' }, t('forecast_from', { when: w.fetched_at ? fmtDT(w.fetched_at.replace(' ', 'T') + 'Z') : '–' }), w.error ? ` · ${t('forecast_error')}` : ''));
  }

  async function viewMaint() {
    const d = await api('GET', '/api/maint');
    const admin = isAdmin();
    const items = d.items.filter((m) => m.active || admin);
    const row = (m) => h('li', null, h('a', { href: `#/vedlikehold/vis?id=${m.id}`, class: 'spread plain' },
      h('span', null, h('strong', null, m.title), h('br'),
        h('span', { class: 'small muted' }, [schedText(m), m.responsible_name, m.external ? `${t('external')}${m.vendor ? ': ' + m.vendor : ''}` : null, m.area_name || m.location_text].filter(Boolean).join(' · '))),
      h('span', { class: 'row nowrap' }, maintStatus(m, d.today), h('span', { 'aria-hidden': 'true' }, '›'))));
    const now = items.filter((m) => m.active && (m.open_task || m.weather_active));
    const soon = items.filter((m) => m.active && !m.open_task && m.next_due && m.next_due <= addDays(d.today, 45) && m.kind !== 'weather');
    const byKind = (k) => items.filter((m) => m.kind === k && !now.includes(m)).sort((a, b) => (a.next_due || a.yearly_md || '9').localeCompare(b.next_due || b.yearly_md || '9'));
    const grp = (title, list, hint) => list.length ? h('div', { class: 'card' }, h('h2', null, title, ` (${list.length})`), hint ? h('p', { class: 'small muted' }, hint) : null, h('ul', { class: 'list' }, list.map(row))) : null;
    let wxTools = null;
    if (admin) {
      const rf = h('button', { class: 'secondary small' }, t('refresh_forecast'));
      rf.addEventListener('click', busy(rf, async () => { const r = await api('POST', '/api/maint-weather/refresh', {}); toast(r.ok ? t('saved') : t('forecast_error'), !r.ok); render(); }));
      const lat = h('input', { id: 'wlat', value: d.pos.lat, inputmode: 'decimal' }), lon = h('input', { id: 'wlon', value: d.pos.lon, inputmode: 'decimal' });
      const sp = h('button', { class: 'secondary small' }, t('save'));
      sp.addEventListener('click', busy(sp, async () => { await api('PUT', '/api/maint-weather/pos', { lat: Number(lat.value.replace(',', '.')), lon: Number(lon.value.replace(',', '.')) }); toast(t('saved')); render(); }));
      wxTools = h('div', null, rf, h('details', { class: 'small' }, h('summary', null, t('forecast_place')), h('div', { class: 'grid2' }, field('wlat', t('latitude'), lat), field('wlon', t('longitude'), lon)), sp));
    }
    return layout('#/plan', backLink('#/plan', t('work_plan')), h('h1', null, t('maintenance')),
      h('p', { class: 'small muted' }, t('maint_hint')),
      admin ? h('div', { class: 'row' }, h('a', { href: '#/vedlikehold/ny', class: 'btn' }, '+ ', t('new_maint'))) : null,
      grp(t('maint_now'), now, t('maint_now_hint')),
      h('div', { class: 'card' }, h('h2', null, t('forecast_toppe')), weatherStrip(d.weather, d.today), wxTools),
      grp(t('maint_soon'), soon),
      grp(t('mk_weather_h'), byKind('weather'), t('mk_weather_hint')),
      grp(t('mk_yearly_h'), byKind('yearly')),
      grp(t('mk_interval_h'), byKind('interval')),
      grp(t('mk_none_h'), byKind('none')),
      !items.length ? h('div', { class: 'card' }, h('p', { class: 'muted' }, t('no_maint'))) : null);
  }

  async function viewMaintItem() {
    const id = Number(qs().get('id'));
    const { item: m, weather } = await api('GET', `/api/maint/${id}`);
    const admin = isAdmin();
    const facts = [
      [t('when'), schedText(m) + (m.kind === 'weather' && m.undo_title ? ` · ${t('when_turns')}: ${m.undo_title}` : '')],
      m.next_due ? [t('next_time'), fmtD(m.next_due) + (m.lead_days ? ` (${t('task_days_before', { n: m.lead_days })})` : '')] : null,
      m.last_done ? [t('last_done'), fmtD(m.last_done)] : null,
      [t('responsible'), m.responsible_name || t('not_set')],
      m.external ? [t('done_by_external'), [m.vendor, m.vendor_contact].filter(Boolean).join(' · ') || t('yes')] : null,
      m.area_name || m.location_text ? [t('where'), m.area_name || m.location_text] : null,
    ].filter(Boolean);
    // Kvitter utført
    const note = h('textarea', { id: 'mn', rows: 2, placeholder: t('maint_note_ph') });
    const vendor = h('input', { id: 'mv', value: m.external ? m.vendor || '' : '' });
    const ph = photoInput('mp');
    const done = h('button', { class: 'big' }, t('mark_done'));
    done.addEventListener('click', busy(done, async () => { await api('POST', `/api/maint/${m.id}/done`, { note: note.value, vendor: vendor.value, photo_ids: ph.get() }); toast(t('saved')); render(); }));
    const addPh = (() => {
      const inp = h('input', { type: 'file', id: 'maintph', accept: 'image/*', multiple: true, class: 'visually-hidden' });
      const st = h('span', { class: 'small muted' });
      inp.addEventListener('change', async () => {
        const ids = [];
        for (const f of inp.files) { st.textContent = t('uploading'); try { ids.push((await uploadFile(f)).id); } catch (e) { toast(errText(e), true); } }
        st.textContent = '';
        if (ids.length) { await api('POST', `/api/maint/${m.id}/photos`, { file_ids: ids }); toast(t('saved')); render(); }
      });
      return h('div', { class: 'row' }, h('label', { for: 'maintph', class: 'btn secondary small' }, icon('image'), ' ', t('add_photo')), st, inp);
    })();
    const logRow = (l) => h('li', null, h('div', { class: 'spread' }, h('strong', null, t('ml_' + l.type)), h('span', { class: 'small muted' }, fmtD(l.date))),
      h('div', { class: 'small muted' }, [l.user_name, l.vendor].filter(Boolean).join(' · ')), l.note ? h('div', { class: 'small' }, l.note) : null,
      l.photo_ids.length ? h('div', { class: 'gallery' }, l.photo_ids.map((fid) => h('a', { href: `/api/files/${fid}`, target: '_blank', rel: 'noopener' }, h('img', { src: `/api/files/${fid}`, alt: '' })))) : null);
    let taskBtn = null;
    if (admin && !m.open_task && m.active) {
      taskBtn = h('button', { class: 'secondary' }, t('make_task_now'));
      taskBtn.addEventListener('click', busy(taskBtn, async () => { const r = await api('POST', `/api/maint/${m.id}/task`, {}); toast(t('saved')); go(`#/oppgave?id=${r.task_id}`); }));
    }
    let del = null;
    if (admin) {
      del = h('button', { class: 'ghost' }, t('remove'));
      del.addEventListener('click', busy(del, async () => { if (!confirm(t('maint_delete_confirm'))) return; await api('DELETE', `/api/maint/${m.id}`); go('#/vedlikehold'); }));
    }
    return layout('#/plan', backLink('#/vedlikehold', t('maintenance')),
      h('div', { class: 'spread' }, h('h1', null, m.title), maintStatus(m, todayStr())),
      m.weather_active && m.weather_note ? h('div', { class: 'notice' }, m.weather_note) : null,
      m.open_task ? h('div', { class: 'notice' }, t('task_in_plan', { date: m.open_task.date ? fmtD(m.open_task.date) : '' }), ' ', h('a', { href: `#/oppgave?id=${m.open_task.id}` }, t('open_task'))) : null,
      h('div', { class: 'card' }, m.description ? h('p', { class: 'hbpage' }, m.description) : null,
        h('dl', { class: 'facts' }, facts.map(([k, v]) => [h('dt', null, k), h('dd', null, v)]))),
      h('section', { class: 'panel' }, h('h2', null, t('photos')),
        m.photo_ids.length ? h('div', { class: 'gallery' }, m.photo_ids.map((fid) => h('a', { href: `/api/files/${fid}`, target: '_blank', rel: 'noopener', title: t('open_full') }, h('img', { src: `/api/files/${fid}`, alt: '' }))))
          : h('p', { class: 'muted small' }, t('no_photos')), addPh),
      m.active ? h('div', { class: 'card' }, h('h2', null, t('mark_done_h')), h('p', { class: 'small muted' }, t('mark_done_hint')),
        field('mn', t('comment'), note), m.external ? field('mv', t('vendor_used'), vendor) : null, h('div', { class: 'field' }, h('label', null, t('add_photo')), ph.el), done) : null,
      m.kind === 'weather' ? h('div', { class: 'card' }, h('h2', null, t('forecast_toppe')), weatherStrip(weather, todayStr())) : null,
      h('div', { class: 'card' }, h('h2', null, t('history')), m.log.length ? h('ul', { class: 'list' }, m.log.map(logRow)) : h('p', { class: 'muted small' }, t('no_entries'))),
      h('div', { class: 'row wrap' }, h('a', { href: `#/sja/ny?maint=${m.id}`, class: 'btn secondary' }, icon('shield'), ' ', t('sja_make')),
        admin ? h('a', { href: `#/vedlikehold/ny?id=${m.id}`, class: 'btn secondary' }, t('edit')) : null, admin ? taskBtn : null, admin ? del : null));
  }

  async function viewMaintEdit() {
    const id = Number(qs().get('id')) || null;
    const [existing, users] = await Promise.all([id ? api('GET', `/api/maint/${id}`) : null, loadUsers()]);
    const m = existing ? existing.item : { kind: 'yearly', company: 'toppe', every_n: 1, every_unit: 'year', lead_days: 7, rules: [{ kind: 'min_le', temp: -3, days: 1 }], active: 1, photo_ids: [] };
    const title = h('input', { id: 'me_t', value: m.title || '' });
    const desc = h('textarea', { id: 'me_d', rows: 3 }, m.description || '');
    const comp = h('select', { id: 'me_c' }, h('option', { value: 'toppe' }, 'Toppe Gartneri'), h('option', { value: 'baergen' }, 'Bærgen AS')); comp.value = m.company;
    const area = areaSelect('me_a', m.area_id);
    area.append(h('option', { value: 'other' }, t('other_place')));
    const place = h('input', { id: 'me_l', value: m.location_text || '', placeholder: t('other_place_ph'), 'aria-label': t('other_place') });
    const placeWrap = h('div', { class: 'field' + (m.location_text && !m.area_id ? '' : ' hidden') }, place);
    if (m.location_text && !m.area_id) area.value = 'other';
    area.addEventListener('change', () => placeWrap.classList.toggle('hidden', area.value !== 'other'));
    const resp = h('select', { id: 'me_r' }, h('option', { value: '' }, t('not_set')), users.filter((u) => u.active || u.id === m.responsible_id).map((u) => h('option', { value: u.id }, u.name)));
    resp.value = m.responsible_id || '';
    const ext = h('input', { type: 'checkbox', id: 'me_x', checked: !!m.external });
    const vendor = h('input', { id: 'me_v', value: m.vendor || '', placeholder: t('vendor_ph') });
    const vcont = h('input', { id: 'me_vc', value: m.vendor_contact || '', placeholder: t('vendor_contact_ph') });
    const extBox = h('div', { class: 'grid2' + (m.external ? '' : ' hidden') }, field('me_v', t('vendor'), vendor), field('me_vc', t('vendor_contact'), vcont));
    ext.addEventListener('change', () => extBox.classList.toggle('hidden', !ext.checked));
    // Når
    const kind = h('select', { id: 'me_k' }, ['yearly', 'interval', 'weather', 'none'].map((k) => h('option', { value: k }, t('mk_' + k + '_opt')))); kind.value = m.kind;
    const md = m.yearly_md || '10-01';
    const ymon = h('select', { id: 'me_ym', 'aria-label': t('month') }, Array.from({ length: 12 }, (_, i) => h('option', { value: pad(i + 1) }, new Date(2027, i, 1).toLocaleDateString(LOC(), { month: 'long' }))));
    ymon.value = md.slice(0, 2);
    const yday = h('input', { id: 'me_yd', value: Number(md.slice(3)), inputmode: 'numeric', class: 'ol-qty', 'aria-label': t('day') });
    const lead = h('input', { id: 'me_ld', value: m.lead_days ?? 0, inputmode: 'numeric', class: 'ol-qty' });
    const en = h('input', { id: 'me_n', value: m.every_n || 1, inputmode: 'numeric', class: 'ol-qty' });
    const eu = h('select', { id: 'me_u', 'aria-label': t('unit') }, ['day', 'week', 'month', 'year'].map((u) => h('option', { value: u }, UNIT(u, 2)))); eu.value = m.every_unit || 'month';
    const nd = h('input', { id: 'me_nd', type: 'date', value: m.next_due || todayStr() });
    const mr = h('select', { id: 'me_mr' }, h('option', { value: '' }, t('mr_none')), h('option', { value: 'last' }, t('mr_last')),
      Array.from({ length: 31 }, (_, i) => h('option', { value: String(i + 1) }, t('mr_day', { n: i + 1 }))));
    mr.value = m.month_rule || '';
    const mrWrap = field('me_mr', t('mr_label'), mr, t('mr_hint'));
    const ndWrap = field('me_nd', t('next_time'), nd, t('interval_hint'));
    const syncMr = () => { const monthly = eu.value === 'month' && Number(en.value) === 1; mrWrap.classList.toggle('hidden', !monthly); ndWrap.classList.toggle('hidden', monthly && !!mr.value); };
    [mr, eu].forEach((x) => x.addEventListener('change', syncMr)); en.addEventListener('input', syncMr);
    const ruleBox = h('div', { class: 'stack' });
    const addRule = (r = { kind: 'min_le', temp: -3, days: 1 }) => {
      const k = h('select', { 'aria-label': t('condition') }, h('option', { value: 'min_le' }, t('rule_min')), h('option', { value: 'max_ge' }, t('rule_max'))); k.value = r.kind;
      const tp = h('input', { value: r.temp, inputmode: 'decimal', class: 'ol-qty', 'aria-label': '°C' });
      const dy = h('input', { value: r.days, inputmode: 'numeric', class: 'ol-qty', 'aria-label': t('days_short') });
      const rm = h('button', { type: 'button', class: 'ghost', 'aria-label': t('remove') }, '✕');
      const row = h('div', { class: 'rule-row' }, ruleBox.children.length ? h('span', { class: 'small muted' }, t('or')) : null, k, tp, h('span', null, '°C'), h('span', { class: 'small' }, t('in_at_least')), dy, h('span', { class: 'small' }, t('days_word')), rm);
      row._get = () => ({ kind: k.value, temp: Number(tp.value.replace(',', '.')), days: Number(dy.value) });
      rm.addEventListener('click', () => row.remove());
      ruleBox.append(row);
    };
    (m.rules && m.rules.length ? m.rules : [{ kind: 'min_le', temp: -3, days: 1 }]).forEach(addRule);
    const addR = h('button', { type: 'button', class: 'secondary small' }, '+ ', t('add_or_rule'));
    addR.addEventListener('click', () => { if (ruleBox.children.length < 3) addRule(); });
    const undo = h('input', { id: 'me_un', value: m.undo_title || '', placeholder: t('undo_ph') });
    const panes = {
      yearly: h('div', { class: 'field' }, h('label', { for: 'me_ym' }, t('date_each_year')), h('div', { class: 'row nowrap' }, yday, ymon)),
      interval: h('div', { class: 'stack' }, h('div', { class: 'field' }, h('label', { for: 'me_n' }, t('every')), h('div', { class: 'row nowrap' }, en, eu)),
        mrWrap, ndWrap),
      weather: h('div', { class: 'stack' }, h('p', { class: 'small muted' }, t('weather_rules_hint')), ruleBox, addR, field('me_un', t('when_turns_task'), undo, t('when_turns_hint'))),
      none: h('p', { class: 'small muted' }, t('mk_none_hint')),
    };
    const paneBox = h('div');
    const leadWrap = field('me_ld', t('lead_days'), lead, t('lead_days_hint'));
    const showPane = () => { paneBox.replaceChildren(panes[kind.value]); leadWrap.classList.toggle('hidden', !['yearly', 'interval'].includes(kind.value)); };
    kind.addEventListener('change', showPane); showPane(); syncMr();
    const ph = photoInput('me_p', true, { initial: m.photo_ids, camera: false });
    const act = h('input', { type: 'checkbox', checked: !!m.active });
    const save = h('button', { class: 'big' }, t('save'));
    save.addEventListener('click', busy(save, async () => {
      if (!title.value.trim()) { title.focus(); toast(t('required'), true); return; }
      const other = area.value === 'other';
      const body = { title: title.value, description: desc.value, company: comp.value, area_id: area.value && !other ? Number(area.value) : null, location_text: other ? place.value : null,
        responsible_id: resp.value ? Number(resp.value) : null, external: ext.checked, vendor: vendor.value, vendor_contact: vcont.value,
        kind: kind.value, lead_days: Number(lead.value) || 0, active: act.checked, photo_ids: ph.get() };
      if (kind.value === 'yearly') body.yearly_md = `${ymon.value}-${pad(Math.min(31, Math.max(1, Number(yday.value) || 1)))}`;
      if (kind.value === 'interval') Object.assign(body, { every_n: Number(en.value), every_unit: eu.value, next_due: nd.value,
        month_rule: eu.value === 'month' && Number(en.value) === 1 && mr.value ? mr.value : null });
      if (kind.value === 'weather') Object.assign(body, { rules: [...ruleBox.children].map((r) => r._get()), undo_title: undo.value });
      const r = m.id ? await api('PATCH', `/api/maint/${m.id}`, body) : await api('POST', '/api/maint', body);
      toast(t('saved')); go(`#/vedlikehold/vis?id=${r.item.id}`);
    }));
    return layout('#/plan', backLink(m.id ? `#/vedlikehold/vis?id=${m.id}` : '#/vedlikehold', m.id ? m.title : t('maintenance')), h('h1', null, m.id ? t('edit_maint') : t('new_maint')),
      h('div', { class: 'card' }, field('me_t', t('what_needs_doing'), title), field('me_d', t('description'), desc, t('maint_desc_hint')), h('div', { class: 'field' }, h('label', null, t('photos')), ph.el)),
      h('div', { class: 'card' }, h('h2', null, t('when')), field('me_k', t('maint_kind'), kind), paneBox, leadWrap),
      h('div', { class: 'card' }, h('h2', null, t('who')), field('me_r', t('responsible'), resp, t('responsible_hint')),
        h('label', { class: 'check' }, ext, t('done_by_external')), extBox),
      h('div', { class: 'card' }, h('div', { class: 'grid2' }, field('me_c', t('company'), comp), field('me_a', t('where'), area)), placeWrap,
        h('label', { class: 'check' }, act, t('active'))),
      save);
  }

  // ---------- SJA – sikker jobbanalyse ----------
  const SJA_ST = { utkast: 'warn', godkjent: 'ok', avsluttet: '' };
  const sjaBadge = (s) => h('span', { class: 'badge ' + (SJA_ST[s.status] || '') }, t('sja_st_' + s.status));
  const riskOf = (x) => (x.prob && x.cons ? x.prob * x.cons : null);
  const riskCls = (r) => (r == null ? '' : r <= 2 ? 'r-low' : r <= 4 ? 'r-mid' : 'r-high');
  const riskTxt = (r) => (r == null ? '–' : `${r} · ${t(r <= 2 ? 'risk_low' : r <= 4 ? 'risk_mid' : 'risk_high')}`);
  const pname = (id) => (S.meta.people.find((p) => p.id === id) || {}).name || '';

  async function viewSjaList() {
    const [d, tp] = await Promise.all([api('GET', '/api/sja'), api('GET', '/api/sja?templates=1')]);
    const row = (s) => h('li', null, h('a', { href: `#/sja/vis?id=${s.id}`, class: 'spread plain' },
      h('span', null, h('strong', null, s.title), h('br'), h('span', { class: 'small muted' }, [s.date ? fmtD(s.date) : null, s.place, s.leader_name, s.signatures.length ? `${s.signatures.length} ${t('sja_signed_n')}` : null].filter(Boolean).join(' · '))),
      h('span', { class: 'row nowrap' }, s.max_risk ? h('span', { class: 'rdot ' + riskCls(s.max_risk), title: riskTxt(s.max_risk) }) : null, sjaBadge(s), h('span', { 'aria-hidden': 'true' }, '›'))));
    const open = d.items.filter((s) => s.status !== 'avsluttet'), done = d.items.filter((s) => s.status === 'avsluttet');
    return layout('#/reg', backLink('#/reg', t('reg_title')), h('h1', null, t('sja')),
      h('p', { class: 'small muted' }, t('sja_intro')),
      h('div', { class: 'row wrap' }, h('a', { href: '#/sja/ny', class: 'btn' }, '+ ', t('sja_new'))),
      tp.items.length ? h('div', { class: 'card' }, h('h2', null, t('sja_from_template')), h('p', { class: 'small muted' }, t('sja_template_hint')),
        h('div', { class: 'choices' }, tp.items.map((x) => h('a', { href: `#/sja/ny?mal=${x.id}`, class: 'choice' }, x.title))),
        isAdmin() ? h('ul', { class: 'list small' }, tp.items.map((x) => h('li', null, h('a', { href: `#/sja/ny?id=${x.id}` }, t('edit'), ': ', x.title)))) : null) : null,
      h('div', { class: 'card' }, h('h2', null, t('sja_ongoing')), open.length ? h('ul', { class: 'list' }, open.map(row)) : h('p', { class: 'muted small' }, t('sja_none'))),
      done.length ? h('div', { class: 'card' }, h('h2', null, t('sja_done')), h('ul', { class: 'list' }, done.slice(0, 40).map(row))) : null,
      isAdmin() ? h('p', null, h('a', { href: '#/sja/ny?mal=new' }, '+ ', t('sja_new_template'))) : null);
  }

  async function viewSjaEdit() {
    const q = qs();
    const id = Number(q.get('id')) || null, mal = q.get('mal'), taskId = Number(q.get('task')) || null, maintId = Number(q.get('maint')) || null;
    const asTemplate = mal === 'new';
    let base = { title: '', date: todayStr(), place: '', company: hasBaergen() && !S.user.companies.includes('toppe') ? 'baergen' : 'toppe', leader_id: S.user.id, participants: [], hazards: [], ppe: [], steps: [], is_template: asTemplate ? 1 : 0 };
    let meta = null;
    if (id) { const r = await api('GET', `/api/sja/${id}`); base = r.item; meta = r; }
    else if (mal && !asTemplate) { const r = (await api('GET', `/api/sja/${mal}`)).item; Object.assign(base, { title: r.title, place: r.place, company: r.company, description: r.description, hazards: r.hazards, hazard_other: r.hazard_other, ppe: r.ppe, ppe_other: r.ppe_other, steps: r.steps, emergency: r.emergency }); }
    if (taskId && !id) { try { const tk = (await api('GET', `/api/tasks/${taskId}`)).task; base.title = base.title || tk.title; base.task_id = taskId; base.participants = tk.assignees.map((a) => a.user_id).filter((x) => x !== S.user.id); } catch (e) { /* oppgaven finnes ikke */ } }
    if (maintId && !id) { try { const m = (await api('GET', `/api/maint/${maintId}`)).item; base.title = base.title || m.title; base.maint_id = maintId; base.description = base.description || m.description; if (m.external && m.vendor) base.external_participants = m.vendor; } catch (e) { /* */ } }
    const tpl = !!base.is_template;
    const title = h('input', { id: 'sj_t', value: base.title || '', placeholder: t('sja_title_ph') });
    const date = h('input', { id: 'sj_d', type: 'date', value: base.date || todayStr() });
    const place = h('input', { id: 'sj_p', value: base.place || '' });
    const comp = h('select', { id: 'sj_c' }, h('option', { value: 'toppe' }, 'Toppe Gartneri'), h('option', { value: 'baergen' }, 'Bærgen AS')); comp.value = base.company;
    const desc = h('textarea', { id: 'sj_desc', rows: 3, placeholder: t('sja_desc_ph') }, base.description || '');
    const leader = h('select', { id: 'sj_l' }, S.meta.people.map((p) => h('option', { value: p.id }, p.name))); leader.value = base.leader_id || S.user.id;
    const picked = new Set(base.participants || []);
    const people = h('div', { class: 'choices' });
    const drawPeople = () => people.replaceChildren(...S.meta.people.filter((u) => String(u.id) !== leader.value).map((u) => h('button', { type: 'button', class: 'choice' + (picked.has(u.id) ? ' selected' : ''), onclick: () => { picked.has(u.id) ? picked.delete(u.id) : picked.add(u.id); drawPeople(); } }, (picked.has(u.id) ? '✓ ' : '') + u.name)));
    leader.addEventListener('change', drawPeople); drawPeople();
    const ext = h('input', { id: 'sj_x', value: base.external_participants || '', placeholder: t('sja_external_ph') });
    const checks = (keys, sel, prefix) => { const set = new Set(sel); const box = h('div', { class: 'choices' });
      const draw = () => box.replaceChildren(...keys.map((k) => h('button', { type: 'button', class: 'choice' + (set.has(k) ? ' selected' : ''), onclick: () => { set.has(k) ? set.delete(k) : set.add(k); draw(); } }, (set.has(k) ? '✓ ' : '') + t(prefix + k))));
      draw(); return { el: box, get: () => keys.filter((k) => set.has(k)) }; };
    const HZ = ['hoyde', 'glass', 'loft', 'kjemi', 'maskin', 'kjoretoy', 'el', 'varme', 'trangt', 'stoy', 'vaer', 'alene', 'trafikk', 'vann', 'annet'];
    const PP = ['hjelm', 'briller', 'horsel', 'hansker', 'sko', 'synlig', 'fall', 'andedrett', 'kjemidrakt', 'skjerm'];
    const hz = checks(HZ, base.hazards || [], 'hz_'), pp = checks(PP, base.ppe || [], 'ppe_');
    const hzO = h('input', { id: 'sj_ho', value: base.hazard_other || '', placeholder: t('sja_other_ph') });
    const ppO = h('input', { id: 'sj_po', value: base.ppe_other || '', placeholder: t('sja_other_ph') });
    // Arbeidssteg
    const stepsBox = h('div', { class: 'sja-steps' });
    const lvlSel = (v, label) => { const s = h('select', { 'aria-label': label }, h('option', { value: '' }, '–'), [1, 2, 3].map((n) => h('option', { value: n }, `${n} ${t('lvl_' + n)}`))); s.value = v || ''; return s; };
    const renum = () => [...stepsBox.children].forEach((c, i) => { c.querySelector('.sn').textContent = `${t('sja_step')} ${i + 1}`; });
    const addStep = (x = {}) => {
      const st = h('input', { value: x.step || '', placeholder: t('sja_step_ph'), 'aria-label': t('sja_step') });
      const hzd = h('textarea', { rows: 2, placeholder: t('sja_hazard_ph'), 'aria-label': t('sja_hazard') }, x.hazard || '');
      const pr = lvlSel(x.prob, t('probability')), co = lvlSel(x.cons, t('consequence'));
      const rk = h('span', { class: 'rbadge' });
      const upd = () => { const r = riskOf({ prob: Number(pr.value), cons: Number(co.value) }); rk.className = 'rbadge ' + riskCls(r); rk.textContent = riskTxt(r); };
      pr.addEventListener('change', upd); co.addEventListener('change', upd); upd();
      const me = h('textarea', { rows: 2, placeholder: t('sja_measures_ph'), 'aria-label': t('sja_measures') }, x.measures || '');
      const rs = h('input', { value: x.responsible || '', placeholder: t('responsible'), 'aria-label': t('responsible') });
      const rm = h('button', { type: 'button', class: 'ghost small' }, t('remove'));
      const card = h('div', { class: 'sja-step' }, h('div', { class: 'spread' }, h('strong', { class: 'sn' }), rm), st, hzd,
        h('div', { class: 'row wrap' }, h('label', { class: 'small' }, t('probability'), ' ', pr), h('label', { class: 'small' }, t('consequence'), ' ', co), rk), me, rs);
      card._get = () => ({ step: st.value, hazard: hzd.value, prob: pr.value ? Number(pr.value) : null, cons: co.value ? Number(co.value) : null, measures: me.value, responsible: rs.value });
      rm.addEventListener('click', () => { card.remove(); renum(); });
      stepsBox.append(card); renum();
    };
    (base.steps && base.steps.length ? base.steps : [{}]).forEach(addStep);
    const addS = h('button', { type: 'button', class: 'secondary' }, '+ ', t('sja_add_step'));
    addS.addEventListener('click', () => { addStep(); stepsBox.lastChild.querySelector('input').focus(); });
    const emerg = h('textarea', { id: 'sj_e', rows: 3, placeholder: t('sja_emergency_ph') }, base.emergency || '');
    const concl = h('select', { id: 'sj_k' }, h('option', { value: '' }, t('choose')), ['ja', 'ja_tiltak', 'nei'].map((k) => h('option', { value: k }, t('sja_c_' + k)))); concl.value = base.conclusion || '';
    const save = h('button', { class: 'big' }, tpl ? t('sja_save_template') : t('sja_save'));
    save.addEventListener('click', busy(save, async () => {
      if (!title.value.trim()) { title.focus(); toast(t('required'), true); return; }
      const body = { title: title.value, place: place.value, company: comp.value, description: desc.value, hazards: hz.get(), hazard_other: hzO.value, ppe: pp.get(), ppe_other: ppO.value,
        steps: [...stepsBox.children].map((c) => c._get()), emergency: emerg.value };
      if (!tpl) Object.assign(body, { date: date.value, leader_id: Number(leader.value), participants: [...picked].filter((x) => String(x) !== leader.value), external_participants: ext.value, conclusion: concl.value || null, task_id: base.task_id || null, maint_id: base.maint_id || null });
      else body.is_template = true;
      const r = id ? await api('PATCH', `/api/sja/${id}`, body) : await api('POST', '/api/sja', body);
      toast(r.signatures_reset ? t('sja_sig_reset') : t('saved'));
      go(tpl ? '#/sja' : `#/sja/vis?id=${r.item.id}`);
    }));
    let del = null;
    if (id && (isAdmin() || (base.created_by === S.user.id && base.status === 'utkast' && !tpl))) {
      del = h('button', { class: 'ghost' }, t('remove'));
      del.addEventListener('click', busy(del, async () => { if (!confirm(t('sja_delete_confirm'))) return; await api('DELETE', `/api/sja/${id}`); go('#/sja'); }));
    }
    return layout('#/reg', backLink(id && !tpl ? `#/sja/vis?id=${id}` : '#/sja', t('sja')), h('h1', null, tpl ? t('sja_template') : id ? t('sja_edit') : t('sja_new')),
      meta && meta.item.signatures.length ? h('div', { class: 'notice' }, t('sja_edit_resets')) : null,
      h('div', { class: 'card' }, h('h2', null, t('sja_job')), field('sj_t', t('sja_what_job'), title),
        tpl ? null : h('div', { class: 'grid2' }, field('sj_d', t('date'), date), field('sj_p', t('where'), place)),
        tpl ? field('sj_p', t('where'), place) : null, field('sj_c', t('company'), comp), field('sj_desc', t('description'), desc)),
      tpl ? null : h('div', { class: 'card' }, h('h2', null, t('sja_who')), field('sj_l', t('sja_leader'), leader, t('sja_leader_hint')),
        h('div', { class: 'field' }, h('label', null, t('sja_participants')), people), field('sj_x', t('sja_external'), ext)),
      h('div', { class: 'card' }, h('h2', null, t('sja_hazards')), h('p', { class: 'small muted' }, t('sja_hazards_hint')), hz.el, field('sj_ho', t('sja_other_hazard'), hzO)),
      h('div', { class: 'card' }, h('h2', null, t('sja_steps')), h('p', { class: 'small muted' }, t('sja_steps_hint')), stepsBox, addS),
      h('div', { class: 'card' }, h('h2', null, t('sja_ppe')), pp.el, field('sj_po', t('sja_other_ppe'), ppO)),
      h('div', { class: 'card' }, h('h2', null, t('sja_emergency')), field('sj_e', t('sja_emergency_q'), emerg)),
      tpl ? null : h('div', { class: 'card' }, h('h2', null, t('sja_conclusion')), field('sj_k', t('sja_conclusion_q'), concl)),
      save, del ? h('div', { class: 'row' }, del) : null);
  }

  async function viewSja() {
    const id = Number(qs().get('id'));
    const { item: s, can_edit } = await api('GET', `/api/sja/${id}`);
    const isLeader = s.leader_id === S.user.id;
    const signed = new Set(s.signatures.map((x) => x.user_id));
    const needed = [s.leader_id, ...s.participants].filter(Boolean);
    const missing = needed.filter((u) => !signed.has(u));
    const facts = [[t('date'), s.date ? fmtD(s.date) : ''], [t('where'), s.place], [t('sja_leader'), s.leader_name],
      [t('sja_participants'), [...s.participant_names, s.external_participants].filter(Boolean).join(', ')]].filter(([, v]) => v);
    const tags = (keys, prefix, other) => [...keys.map((k) => h('span', { class: 'sja-tag' }, t(prefix + k))), other ? h('span', { class: 'sja-tag' }, other) : null];
    const acts = [];
    // Signer
    let signBox = null;
    if (s.status !== 'avsluttet' && !s.is_template) {
      const pad = signaturePad('sjsig');
      const sb = h('button', null, signed.has(S.user.id) ? t('sja_sign_again') : t('sja_sign'));
      sb.addEventListener('click', busy(sb, async () => { const sig = pad.get(); if (!sig) { toast(t('sign_first'), true); return; } await api('POST', `/api/sja/${s.id}/sign`, { sig }); toast(t('saved')); render(); }));
      signBox = h('div', { class: 'card' }, h('h2', null, t('sja_signatures')),
        h('p', { class: 'small muted' }, t('sja_sign_hint')),
        s.signatures.length ? h('ul', { class: 'list' }, s.signatures.map((x) => h('li', { class: 'spread' }, h('span', null, '✓ ', x.name), h('span', { class: 'small muted' }, fmtDT(x.at))))) : null,
        missing.length ? h('p', { class: 'small' }, t('sja_missing_sig'), ': ', missing.map(pname).join(', ')) : h('p', { class: 'small ok-text' }, t('sja_all_signed')),
        s.status === 'utkast' || !signed.has(S.user.id) ? [pad.el, sb] : null);
    }
    if (s.status === 'utkast' && (isLeader || isAdmin())) {
      const ab = h('button', { class: 'big' }, t('sja_approve'));
      ab.addEventListener('click', busy(ab, async () => { await api('POST', `/api/sja/${s.id}/approve`, {}); toast(t('sja_approved')); render(); }));
      acts.push(h('div', { class: 'card' }, h('h2', null, t('sja_approve_h')), h('p', { class: 'small muted' }, t('sja_approve_hint')), ab));
    }
    if (s.status === 'godkjent' && can_edit) {
      const note = h('textarea', { id: 'sj_after', rows: 3, placeholder: t('sja_after_ph') });
      const cb = h('button', null, t('sja_close'));
      cb.addEventListener('click', busy(cb, async () => { await api('POST', `/api/sja/${s.id}/close`, { after_note: note.value }); toast(t('saved')); render(); }));
      acts.push(h('div', { class: 'card' }, h('h2', null, t('sja_after_h')), field('sj_after', t('sja_after_q'), note), cb));
    }
    let tplBtn = null;
    if (isAdmin()) {
      tplBtn = h('button', { class: 'secondary' }, t('sja_make_template'));
      tplBtn.addEventListener('click', busy(tplBtn, async () => { await api('POST', `/api/sja/${s.id}/template`, { title: s.title }); toast(t('saved')); go('#/sja'); }));
    }
    return layout('#/reg', backLink('#/sja', t('sja')),
      h('div', { class: 'spread' }, h('h1', null, s.title), sjaBadge(s)),
      s.status === 'utkast' && s.conclusion === 'nei' ? h('div', { class: 'notice error' }, t('sja_stop_notice')) : null,
      s.status === 'godkjent' ? h('div', { class: 'notice ok' }, t('sja_approved_by', { name: s.approved_by_name || '', when: fmtDT(s.approved_at) })) : null,
      h('div', { class: 'card' }, h('dl', { class: 'facts' }, facts.map(([k, v]) => [h('dt', null, k), h('dd', null, v)])), s.description ? h('p', null, s.description) : null,
        s.task_id ? h('p', { class: 'small' }, h('a', { href: `#/oppgave?id=${s.task_id}` }, t('open_task'))) : null,
        s.maint_id ? h('p', { class: 'small' }, h('a', { href: `#/vedlikehold/vis?id=${s.maint_id}` }, t('open_maint'))) : null),
      h('div', { class: 'card' }, h('h2', null, t('sja_hazards')), h('div', { class: 'sja-tags' }, tags(s.hazards, 'hz_', s.hazard_other)), !s.hazards.length && !s.hazard_other ? h('p', { class: 'muted small' }, '–') : null),
      h('div', { class: 'card' }, h('h2', null, t('sja_steps')), s.steps.length ? s.steps.map((x, i) => h('div', { class: 'sja-step view' },
        h('div', { class: 'spread' }, h('strong', null, `${i + 1}. ${x.step || ''}`), h('span', { class: 'rbadge ' + riskCls(riskOf(x)) }, riskTxt(riskOf(x)))),
        x.hazard ? h('p', { class: 'small' }, h('b', null, t('sja_hazard'), ': '), x.hazard) : null,
        x.measures ? h('p', { class: 'small' }, h('b', null, t('sja_measures'), ': '), x.measures) : null,
        x.responsible ? h('p', { class: 'small muted' }, t('responsible'), ': ', x.responsible) : null)) : h('p', { class: 'muted small' }, t('sja_no_steps'))),
      h('div', { class: 'card' }, h('h2', null, t('sja_ppe')), h('div', { class: 'sja-tags' }, tags(s.ppe, 'ppe_', s.ppe_other)), !s.ppe.length && !s.ppe_other ? h('p', { class: 'muted small' }, '–') : null),
      s.emergency ? h('div', { class: 'card' }, h('h2', null, t('sja_emergency')), h('p', { class: 'hbpage' }, s.emergency)) : null,
      h('div', { class: 'card' }, h('h2', null, t('sja_conclusion')), h('p', null, s.conclusion ? t('sja_c_' + s.conclusion) : t('sja_no_conclusion'))),
      signBox, ...acts,
      s.status === 'avsluttet' ? h('div', { class: 'card' }, h('h2', null, t('sja_after_h')), h('p', null, s.after_note || '–'), h('p', { class: 'small muted' }, `${s.closed_by_name || ''} · ${fmtDT(s.closed_at)}`)) : null,
      h('div', { class: 'row wrap' }, can_edit && (s.status === 'utkast' || isAdmin()) ? h('a', { href: `#/sja/ny?id=${s.id}`, class: 'btn secondary' }, t('edit')) : null,
        h('a', { href: `/api/sja/${s.id}/print`, target: '_blank', rel: 'noopener', class: 'btn secondary' }, t('sja_print')), tplBtn));
  }

  // ---------- Håndbok ----------
  const isVideo = (u) => /youtu\.?be|vimeo\.com|\.mp4($|\?)/i.test(u || '');
  const hbIcon = (n) => ({ folder: 'folder', page: 'page', file: 'file' }[n.kind] || (isVideo(n.url) ? 'play' : 'link'));
  const hbTone = (n) => ({ folder: 'sky', page: 'stone', file: 'stone' }[n.kind] || (isVideo(n.url) ? 'berry' : 'stone'));
  const companyLabel = (c) => ({ alle: t('all_companies'), toppe: 'Toppe Gartneri', baergen: 'Bærgen AS' }[c]);
  const hbTitle = (n) => (S.lang !== 'no' && n.title_en ? n.title_en : n.title);
  // Vis elementer på brukerens språk (og de som gjelder alle språk).
  const hbVisible = (n, all) => all || !n.lang || n.lang === 'alle' || n.lang === (S.lang === 'no' ? 'no' : 'en');

  async function viewHandbook() {
    const p = qs();
    const showAll = p.get('alle') === '1' || isAdmin();
    const allNodes = (await api('GET', '/api/handbook')).nodes;
    const nodes = allNodes.filter((n) => hbVisible(n, showAll));
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const cur = p.get('id') ? byId.get(Number(p.get('id'))) : null;
    const q = (p.get('q') || '').trim().toLowerCase();
    const crumbs = [];
    for (let x = cur; x; x = byId.get(x.parent_id)) crumbs.unshift(x);
    const children = q
      ? nodes.filter((n) => n.kind !== 'folder' && (hbTitle(n).toLowerCase().includes(q) || n.title.toLowerCase().includes(q) || (n.body || '').toLowerCase().includes(q)))
      : nodes.filter((n) => (n.parent_id || null) === (cur ? cur.id : null));
    const pathOf = (n) => { const a = []; for (let x = byId.get(n.parent_id); x; x = byId.get(x.parent_id)) a.unshift(hbTitle(x)); return a.join(' / '); };
    const href = (n) => (n.kind === 'folder' ? `#/handbok?id=${n.id}` : n.kind === 'page' ? `#/handbok/side?id=${n.id}` : n.kind === 'file' ? `/api/files/${n.file_id}` : n.url);
    const ext = (n) => n.kind === 'link' || n.kind === 'file';
    const langTag = (n) => (isAdmin() && n.lang && n.lang !== 'alle' ? h('span', { class: 'tag' }, n.lang.toUpperCase()) : null);
    const folders = children.filter((n) => n.kind === 'folder');
    const items = children.filter((n) => n.kind !== 'folder');
    const search = h('input', { type: 'search', id: 'hbq', placeholder: t('search_handbook'), value: p.get('q') || '', 'aria-label': t('search_handbook') });
    search.addEventListener('change', () => go(`#/handbok?${cur ? 'id=' + cur.id + '&' : ''}q=${encodeURIComponent(search.value)}`));
    const itemRow = (n) => h('li', { class: 'hbrow' },
      h('a', { href: href(n), class: 'hbitem', ...(ext(n) ? { target: '_blank', rel: 'noopener' } : {}) },
        h('span', { class: 'lg-ico tone-' + hbTone(n) }, icon(hbIcon(n))),
        h('span', { class: 'lg-text' }, h('span', { class: 'lg-label' }, hbTitle(n), langTag(n)), q ? h('span', { class: 'lg-sub' }, pathOf(n)) : null,
          n.kind !== 'page' && n.body ? h('span', { class: 'lg-sub' }, n.body) : null)),
      isAdmin() ? h('a', { href: `#/handbok/rediger?id=${n.id}`, class: 'editlink' }, t('edit')) : null);
    const addBtns = isAdmin() && !q ? h('div', { class: 'row wrap' }, ['folder', 'link', 'file', 'page'].map((k) =>
      h('a', { href: `#/handbok/rediger?kind=${k}${cur ? '&parent=' + cur.id : ''}`, class: 'btn secondary small' }, '+ ', t('hb_' + k)))) : null;
    const otherLang = !isAdmin() && allNodes.some((n) => !hbVisible(n, false));
    return layout('#/handbok',
      crumbs.length ? h('nav', { class: 'crumbs', 'aria-label': t('handbook') }, h('a', { href: '#/handbok' }, t('handbook')), ...crumbs.slice(0, -1).map((c) => [h('span', { 'aria-hidden': 'true' }, ' / '), h('a', { href: `#/handbok?id=${c.id}` }, hbTitle(c))]).flat()) : null,
      h('div', { class: 'spread' }, h('h1', null, cur ? hbTitle(cur) : t('handbook')), cur && isAdmin() ? h('a', { href: `#/handbok/rediger?id=${cur.id}`, class: 'editlink' }, t('edit')) : null),
      cur && cur.company !== 'alle' && isAdmin() ? h('p', { class: 'small muted' }, companyLabel(cur.company)) : null,
      h('div', { class: 'searchbox' }, icon('search'), search),
      !cur && !q ? listGroup(null, [
        { href: '#/skjema?kind=opplaering', icon: 'medal', tone: 'sky', label: t('training'), sub: t('training_sub') },
        { href: '#/prover', icon: 'flask', tone: 'pollen', label: t('sample_results'), sub: t('sample_results_sub') },
      ]) : null,
      folders.length ? listGroup(cur ? t('hb_folders') : t('hb_contents'), folders.map((f) => ({ href: href(f), icon: 'folder', tone: 'sky', label: hbTitle(f), sub: `${nodes.filter((x) => x.parent_id === f.id).length} ${t('hb_items')}` }))) : null,
      items.length ? h('section', { class: 'lg' }, h('ul', { class: 'lg-box hblist' }, items.map(itemRow))) : null,
      !folders.length && !items.length ? h('p', { class: 'muted' }, q ? t('no_hits') : t('hb_empty')) : null,
      otherLang ? h('p', { class: 'small' }, p.get('alle') === '1' ? h('a', { href: `#/handbok${cur ? '?id=' + cur.id : ''}` }, t('hb_my_lang')) : h('a', { href: `#/handbok?${cur ? 'id=' + cur.id + '&' : ''}alle=1` }, t('hb_all_langs'))) : null,
      addBtns);
  }

  async function viewHandbookPage() {
    const nodes = (await api('GET', '/api/handbook')).nodes;
    const n = nodes.find((x) => x.id === Number(qs().get('id')));
    if (!n) return layout('#/handbok', h('p', { class: 'muted' }, t('no_entries')));
    return layout('#/handbok', backLink(n.parent_id ? `#/handbok?id=${n.parent_id}` : '#/handbok', t('back')),
      h('div', { class: 'spread' }, h('h1', null, hbTitle(n)), isAdmin() ? h('a', { href: `#/handbok/rediger?id=${n.id}`, class: 'editlink' }, t('edit')) : null),
      h('div', { class: 'card hbpage' }, n.body || ''));
  }

  async function viewHandbookEdit() {
    const p = qs();
    const nodes = (await api('GET', '/api/handbook')).nodes;
    const n = p.get('id') ? nodes.find((x) => x.id === Number(p.get('id'))) : { kind: p.get('kind') || 'link', parent_id: p.get('parent') ? Number(p.get('parent')) : null, company: 'alle' };
    if (!n) return layout('#/handbok', h('p', { class: 'muted' }, t('no_entries')));
    const title = h('input', { id: 'hbt', value: n.title || '' });
    const titleEn = h('input', { id: 'hbte', value: n.title_en || '' });
    const lang = h('select', { id: 'hbl' }, h('option', { value: 'alle' }, t('lang_all')), h('option', { value: 'no' }, t('lang_no_only')), h('option', { value: 'en' }, t('lang_en_only'))); lang.value = n.lang || 'alle';
    const url = h('input', { id: 'hbu', type: 'url', value: n.url || '', placeholder: 'https://' });
    const body = h('textarea', { id: 'hbb', rows: n.kind === 'page' ? 12 : 2 }); body.value = n.body || '';
    const file = fileInput('hbf', 'application/pdf,image/*,.docx,.xlsx,.pptx');
    const company = h('select', { id: 'hbc' }, ['alle', 'toppe', 'baergen'].map((c) => h('option', { value: c }, companyLabel(c)))); company.value = n.company || 'alle';
    const folders = nodes.filter((x) => x.kind === 'folder' && x.id !== n.id);
    const byId = new Map(nodes.map((x) => [x.id, x]));
    const label = (f) => { const a = []; for (let x = f; x; x = byId.get(x.parent_id)) a.unshift(x.title); return a.join(' / '); };
    const parent = h('select', { id: 'hbp' }, h('option', { value: '' }, t('handbook') + ' (' + t('top_level') + ')'), folders.map((f) => h('option', { value: f.id }, label(f)))); parent.value = n.parent_id || '';
    const back2 = n.parent_id ? `#/handbok?id=${n.parent_id}` : '#/handbok';
    const save = h('button', null, t('save'));
    save.addEventListener('click', busy(save, async () => {
      const b = { kind: n.kind, title: title.value, title_en: titleEn.value, lang: lang.value, company: company.value, parent_id: parent.value ? Number(parent.value) : null };
      if (n.kind === 'link') { b.url = url.value; b.body = body.value; }
      if (n.kind === 'page') b.body = body.value;
      if (n.kind === 'file') { b.file_id = file.get() || n.file_id; b.body = body.value; }
      if (n.id) await api('PATCH', `/api/handbook/${n.id}`, b); else await api('POST', '/api/handbook', b);
      toast(t('saved')); go(b.parent_id ? `#/handbok?id=${b.parent_id}` : '#/handbok');
    }));
    const del = n.id ? h('button', { class: 'ghost' }, t('remove')) : null;
    if (del) del.addEventListener('click', busy(del, async () => { if (!confirm(n.kind === 'folder' ? t('hb_delete_folder') : t('confirm_delete'))) return; await api('DELETE', `/api/handbook/${n.id}`); go(back2); }));
    return layout('#/handbok', backLink(back2, t('back')), h('h1', null, (n.id ? t('edit') : t('add')) + ': ' + t('hb_' + n.kind).toLowerCase()),
      h('div', { class: 'card' }, field('hbt', t('title_no'), title), field('hbte', t('title_en'), titleEn, t('title_en_hint')),
        n.kind === 'link' ? field('hbu', t('hb_url'), url, t('hb_url_hint')) : null,
        n.kind === 'file' ? h('div', { class: 'field' }, h('label', null, t('upload')), n.file_id ? h('p', { class: 'small' }, h('a', { href: `/api/files/${n.file_id}`, target: '_blank', rel: 'noopener' }, n.file_name || t('open'))) : null, file.el) : null,
        n.kind !== 'folder' ? field('hbb', n.kind === 'page' ? t('hb_text') : t('description'), body) : null,
        field('hbp', t('hb_parent'), parent), field('hbc', t('hb_visible_for'), company), field('hbl', t('hb_language'), lang),
        h('div', { class: 'row' }, save, del)));
  }

  // ---------- Arbeidsplan ----------
  const dayNames = () => ({ en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], uk: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'] }[S.lang] || ['Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør', 'Søn']);
  const shortD = (d) => `${Number(d.slice(8))}.${Number(d.slice(5, 7))}.`;
  const shiftText = (s) => (!s ? '–' : s.off ? (s.absence ? t('abs_' + s.absence) : t('day_off')) : `${s.start}–${s.end}`);
  const shiftHours = (s) => { if (!s || s.off) return 0; const m = (x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3)); return ((m(s.end) - m(s.start) + 1440) % 1440) / 60; };
  const wkNum = (w) => Number(w.slice(6));

  // Én oppgave som rad: avkrysning, tittel, tid-knapper for egne oppgaver.
  // Google Oversetter for norsk tekst (vises bare når appen brukes på engelsk/ukrainsk)
  function gtHref(text) { return `https://translate.google.com/?sl=no&tl=${S.lang === 'uk' ? 'uk' : 'en'}&op=translate&text=${encodeURIComponent(text)}`; }
  function taskText(task) { return [task.title, task.notes].filter(Boolean).join('\n\n'); }
  function taskRow(task, opts = {}) {
    const mine = task.assignees.some((a) => a.user_id === S.user.id);
    const free = !task.assignees.length;
    const done = !!task.done_at;
    const check = h('button', { type: 'button', class: 'tcheck' + (done ? ' on' : ''), 'aria-pressed': String(done), 'aria-label': t('mark_done') }, done ? '✓' : '');
    check.addEventListener('click', busy(check, async () => { await api('POST', `/api/tasks/${task.id}/done`, { done: !done }); render(); }));
    const meta = [
      opts.showDate && task.date ? `${dayNames()[(parse(task.date).getDay() + 6) % 7]} ${shortD(task.date)}` : null,
      opts.showDate && task.week && !task.date ? t('whole_week') : null,
      task.assignees.length ? task.assignees.map((a) => a.name.split(' ')[0]).join(', ') : t('free_task'),
      task.logged_hours ? `${t('logged')} ${num(task.logged_hours)} ${HU()}${task.logged_days > 1 ? ` / ${task.logged_days} ${t('days_short')}` : ''}` : null,
    ].filter(Boolean).join(' · ');
    const timeBtns = (mine || free) && !done && opts.time ? h('div', { class: 'row timebtns' }, [1, 2, 4].map((hrs) => {
      const b = h('button', { type: 'button', class: 'chip' }, `+${hrs} ${HU()}`);
      b.addEventListener('click', busy(b, async () => { await api('POST', `/api/tasks/${task.id}/time`, { hours: hrs }); toast(`+${hrs} ${HU()} · ${task.title}`); render(); }));
      return b;
    }), opts.fullDay ? (() => { const b = h('button', { type: 'button', class: 'chip' }, t('whole_day')); b.addEventListener('click', busy(b, async () => { await api('POST', `/api/tasks/${task.id}/time`, { hours: opts.fullDay }); toast(`+${num(opts.fullDay)} ${HU()} · ${task.title}`); render(); })); return b; })() : null) : null;
    const take = free && !done && !isMgr() ? (() => { const b = h('button', { type: 'button', class: 'chip' }, t('take_task')); b.addEventListener('click', busy(b, async () => { await api('POST', `/api/tasks/${task.id}/take`); render(); })); return b; })() : null;
    return h('li', { class: 'trow' + (done ? ' done' : '') }, h('div', { class: 'row nowrap' }, check,
      h('div', { class: 'grow' }, h('a', { href: `#/oppgave?id=${task.id}`, class: 'plain' }, h('strong', null, task.title)),
        S.lang !== 'no' && !opts.noGt ? h('span', null, ' ', h('a', { href: gtHref(taskText(task)), target: '_blank', rel: 'noopener', class: 'gtlink', title: t('ann_google'), 'aria-label': t('ann_google') }, '🌐')) : null,
        task.handbook ? h('span', null, ' ', h('a', { href: task.handbook.kind === 'page' ? `#/handbok/side?id=${task.handbook.id}` : `#/handbok?id=${task.handbook.id}`, class: 'hblink', 'aria-label': t('handbook') }, icon('book'))) : null,
        h('div', { class: 'small muted' }, meta)),
      task.photo_ids && task.photo_ids.length ? h('a', { href: `#/oppgave?id=${task.id}`, class: 'tthumb', 'aria-label': t('photos') },
        h('img', { src: `/api/files/${task.photo_ids[0]}`, alt: '' }), task.photo_ids.length > 1 ? h('span', null, `+${task.photo_ids.length - 1}`) : null) : null,
      take), timeBtns);
  }

  // «Min dag» på Hjem
  async function myDayCard() {
    let d;
    try { d = await api('GET', '/api/plan/day'); } catch { return null; }
    const others = d.who.filter((w) => w.user_id !== S.user.id);
    const tasks = d.tasks;
    const open = tasks.filter((x) => !x.done_at);
    const doneN = tasks.length - open.length;
    const own = h('input', { id: 'owntask', placeholder: t('own_task_ph') });
    const add = h('button', { class: 'secondary small', type: 'button' }, '+');
    add.addEventListener('click', busy(add, async () => { if (!own.value.trim()) return; await api('POST', '/api/tasks', { title: own.value.trim(), date: d.date }); render(); }));
    return h('div', { class: 'card myday' },
      h('div', { class: 'spread' }, h('h2', null, t('my_day')), h('a', { href: '#/plan', class: 'small' }, t('my_week'), ' →')),
      h('p', null, h('strong', null, d.mine && !d.mine.off ? `${t('your_shift')}: ${shiftText(d.mine)}` : (d.mine && d.mine.absence ? t('abs_' + d.mine.absence) : t('no_shift_today')))),
      others.length ? h('p', { class: 'small muted' }, `${t('working_today')}: `, others.map((w) => `${w.name.split(' ')[0]} ${w.shift.start}–${w.shift.end}`).join(', ')) : null,
      tasks.length ? h('ul', { class: 'list tasks' }, [...open, ...tasks.filter((x) => x.done_at)].map((x) => taskRow(x, { time: true, fullDay: shiftHours(d.mine) || 7.5 }))) : h('p', { class: 'small muted' }, t('no_tasks_today')),
      doneN ? h('p', { class: 'small muted' }, `${doneN} ${t('done_count')}`) : null,
      h('div', { class: 'row nowrap' }, own, add));
  }

  // Ukeplan
  async function viewPlan() {
    const p = qs();
    const w = await api('GET', `/api/plan/week${p.get('week') ? '?week=' + p.get('week') : ''}`);
    const admin = isAdmin();
    const days = dayNames();
    const nav = h('div', { class: 'spread weeknav' },
      h('a', { href: `#/plan?week=${w.prev}`, class: 'btn secondary small' }, '←'),
      h('strong', null, `${t('week')} ${wkNum(w.week)} · ${shortD(w.dates[0])}–${shortD(w.dates[6])}`),
      h('a', { href: `#/plan?week=${w.next}`, class: 'btn secondary small' }, '→'));

    // Vaktrutenett
    const editor = h('div');
    const openEditor = (row, i) => {
      const s = row.days[i]; const d = w.dates[i];
      const st = h('input', { type: 'time', value: s && !s.off ? s.start : '07:00', 'aria-label': t('from') });
      const en = h('input', { type: 'time', value: s && !s.off ? s.end : '15:00', 'aria-label': t('to') });
      const save = h('button', null, t('save'));
      save.addEventListener('click', busy(save, async () => { await api('PUT', '/api/plan/shift', { user_id: row.user_id, date: d, start: st.value, end: en.value }); render(); }));
      const off = h('button', { class: 'secondary' }, t('day_off'));
      off.addEventListener('click', busy(off, async () => { await api('PUT', '/api/plan/shift', { user_id: row.user_id, date: d, off: true }); render(); }));
      const reset = s && s.override ? h('button', { class: 'ghost' }, t('back_to_template')) : null;
      if (reset) reset.addEventListener('click', busy(reset, async () => { await api('PUT', '/api/plan/shift', { user_id: row.user_id, date: d, reset: true }); render(); }));
      editor.replaceChildren(h('div', { class: 'card' }, h('h3', null, `${row.name} · ${days[i]} ${shortD(d)}`),
        w.holidays[i] ? h('div', { class: 'notice warn' }, t('hol_editor_hint', { name: w.holidays[i] })) : null,
        h('div', { class: 'grid2' }, st, en), h('div', { class: 'row' }, save, off, reset)));
      editor.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    const grid = h('div', { class: 'shiftgrid-wrap' }, h('table', { class: 'shiftgrid' },
      h('thead', null, h('tr', null, h('th', null, ''), w.dates.map((d, i) => h('th', { class: [d === w.today ? 'today' : '', w.holidays[i] ? 'hol' : ''].join(' '), title: w.holidays[i] || null }, days[i], h('br'), h('span', { class: 'small muted' }, shortD(d)))), h('th', null, 't'))),
      h('tbody', null, w.shifts.map((row) => h('tr', null, h('th', { class: 'name' }, row.name.split(' ')[0]),
        row.days.map((s, i) => {
          const holFlag = w.holidays[i] && s && !s.off && s.template; // vakt fra ukemalen på helligdag: må avgjøres
          const cell = h('td', { class: [s && s.override ? 'ovr' : '', s && s.off ? 'off' : '', !s ? 'none' : '', w.dates[i] === w.today ? 'today' : '', holFlag ? 'holflag' : ''].join(' '), title: holFlag ? t('hol_flag_title', { name: w.holidays[i] }) : null },
            s && !s.off ? h('span', null, holFlag ? '⚑ ' : null, s.start, h('br'), s.end) : (s && s.off ? (s.absence ? t('abs_' + s.absence) : t('day_off')) : '–'));
          if (admin) { cell.classList.add('click'); cell.addEventListener('click', () => openEditor(row, i)); }
          return cell;
        }), h('td', { class: 'small' }, num(row.days.reduce((a, s) => a + shiftHours(s), 0))))))));

    // Oppgaver per dag
    const byDay = w.dates.map((d) => w.tasks.filter((x) => x.date === d));
    const weekTasks = w.tasks.filter((x) => !x.date);
    const taskSection = h('div', { class: 'card' }, h('h2', null, t('tasks')),
      weekTasks.length ? [h('h3', null, t('whole_week')), h('ul', { class: 'list tasks' }, weekTasks.map((x) => taskRow(x, { time: true })))] : null,
      ...w.dates.map((d, i) => byDay[i].length ? [h('h3', { class: d === w.today ? 'todayh' : '' }, `${days[i]} ${shortD(d)}`), h('ul', { class: 'list tasks' }, byDay[i].map((x) => taskRow(x, { time: d <= w.today })))] : null).flat().filter(Boolean),
      !w.tasks.length ? h('p', { class: 'muted' }, t('no_tasks_week')) : null);

    return layout('#/plan', h('h1', null, t('work_plan')), nav,
      admin ? h('div', { class: 'row wrap' },
        h('a', { href: `#/plan/ny?week=${w.week}`, class: 'btn small' }, '+ ', t('new_task')),
        (() => { const b = h('button', { class: 'secondary small', type: 'button' }, t('copy_prev_week')); b.addEventListener('click', busy(b, async () => { if (!confirm(t('copy_prev_week_confirm'))) return; const r = await api('POST', '/api/plan/copy-week', { week: w.week }); toast(`${r.changed} ${t('changes')}`); render(); })); return b; })(),
        h('a', { href: '#/plan/maler', class: 'btn secondary small' }, t('templates')),
        h('a', { href: '#/plan/ikke-utfort', class: 'btn secondary small' }, t('overdue')),
        h('a', { href: '#/vinter', class: 'btn secondary small' }, t('winter_list')), h('a', { href: '#/vedlikehold', class: 'btn secondary small' }, t('maintenance'))) : h('div', { class: 'row' }, h('a', { href: '#/vinter', class: 'btn secondary small' }, t('winter_list')), h('a', { href: '#/vedlikehold', class: 'btn secondary small' }, t('maintenance'))),
      h('div', { class: 'card' }, h('div', { class: 'spread' }, h('h2', null, t('shifts')), h('a', { href: '#/mine-vakter', class: 'small' }, t('my_shifts_link'))),
        w.holidays.some(Boolean) ? h('div', { class: 'notice warn' }, w.dates.map((d, i) => w.holidays[i] ? `${w.holidays[i]} (${days[i].toLowerCase()} ${shortD(d)})` : null).filter(Boolean).join(', '),
          admin && w.shifts.some((r) => r.days.some((x, i) => w.holidays[i] && x && !x.off && x.template)) ? ' · ' + t('hol_week_hint') : '') : null,
        grid, admin ? h('p', { class: 'small muted' }, t('shift_grid_hint')) : null), editor,
      taskSection);
  }

  // ---------- Såing: brett per salatsort per uke ----------
  async function viewSowing() {
    const w = qs().get('week') || '';
    const d = await api('GET', '/api/sowing' + (w ? `?week=${w}` : ''));
    const per = d.plants_per_tray;
    const dd = (x) => `${Number(x.slice(8, 10))}.${Number(x.slice(5, 7))}.`;
    const mon = d.monday;
    const nav = h('div', { class: 'wk-nav' },
      h('a', { class: 'wk-arrow', href: `#/saing?week=${d.prev}`, 'aria-label': t('wk_prev') }, '‹'),
      h('div', { class: 'wk-title' }, h('h1', null, t('sow_title')), h('div', { class: 'wk-range' }, `${t('week').charAt(0).toUpperCase()}${t('week').slice(1)} ${Number(d.week.slice(6))} · ${dd(mon)}–${dd(addDays(mon, 6))}`)),
      h('a', { class: 'wk-arrow', href: `#/saing?week=${d.next}`, 'aria-label': t('wk_next') }, '›'));
    const dl = h('datalist', { id: 'sow_varieties' }, d.suggestions.map((v) => h('option', { value: v })));
    const body = h('div', { class: 'sow-rows' });
    const total = h('div', { class: 'sow-total' });
    const fmt = (n) => num(n, 1);
    const rows = [];
    const recalc = () => {
      let tr = 0;
      for (const r of rows) { const n = Number(String(r.n.value).replace(',', '.')) || 0; tr += n; r.p.textContent = n ? `= ${(n * per).toLocaleString(LOC())} ${t('sow_plants')}` : ''; }
      total.replaceChildren(h('span', null, t('sow_total')), h('strong', null, `${fmt(tr)} ${t('sow_trays_short')}`), h('span', { class: 'muted' }, `${(tr * per).toLocaleString(LOC())} ${t('sow_plants')}`));
    };
    const addRow = (variety = '', trays = '', last = null) => {
      // Kjente sorter vises som tekst; nederste rad er alltid et tomt felt for en ny/egen sort.
      const known = !!variety;
      const v = known ? { value: variety } : h('input', { type: 'text', list: 'sow_varieties', placeholder: t('sow_variety_ph'), 'aria-label': t('sow_new_variety'), autocomplete: 'off', class: 'sow-v' });
      const n = h('input', { type: 'text', inputmode: 'decimal', value: trays === '' ? '' : String(trays).replace('.', ','), placeholder: '–', 'aria-label': `${t('sow_trays')}${known ? ' ' + variety : ''}`, class: 'sow-n' });
      const minus = h('button', { type: 'button', class: 'sow-step', 'aria-label': '−1' }, '−');
      const plus = h('button', { type: 'button', class: 'sow-step', 'aria-label': '+1' }, '+');
      const p = h('span', { class: 'sow-p' });
      const step = (k) => { const x = Math.max(0, (Number(String(n.value).replace(',', '.')) || 0) + k); n.value = x ? String(x).replace('.', ',') : ''; recalc(); };
      minus.addEventListener('click', () => step(-1)); plus.addEventListener('click', () => step(1));
      n.addEventListener('input', recalc);
      const row = { v, n, p };
      if (!known) v.addEventListener('input', () => { if (rows[rows.length - 1] === row && v.value.trim()) addRow(); });
      n.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); const i = rows.indexOf(row); (rows[i + 1] ? rows[i + 1].n : null)?.focus(); } });
      rows.push(row);
      body.append(h('div', { class: 'sow-row' + (known ? '' : ' new') },
        h('div', { class: 'sow-name' }, known ? h('strong', null, variety) : v,
          h('span', { class: 'sow-meta' }, last != null ? h('span', null, t('sow_last', { n: fmt(last) })) : null, p)),
        h('div', { class: 'sow-ctl' }, minus, n, plus)));
      recalc();
    };
    for (const r of d.rows) addRow(r.variety, r.trays, r.last_trays ?? null);
    for (const u of d.usual) addRow(u.variety, '', u.last_trays);
    addRow();

    const msg = h('div');
    const last = d.rows.slice().sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))[0];
    const savedInfo = h('p', { class: 'small muted' }, last ? t('sow_saved_by', { who: last.by_name || '', when: fmtDT(last.updated_at) }) : t('sow_intro', { n: per }));
    const save = h('button', { class: 'block' }, t('save'));
    save.addEventListener('click', busy(save, async () => {
      try {
        const r = await api('PUT', '/api/sowing', { week: d.week, rows: rows.map((x) => ({ variety: x.v.value, trays: x.n.value })).filter((x) => x.variety.trim()) });
        toast(t('saved')); msg.replaceChildren(); render();
        return r;
      } catch (err) { msg.replaceChildren(h('div', { class: 'notice error' }, errText(err))); }
    }));

    let hist = null;
    if (isMgr()) {
      const hd = await api('GET', '/api/sowing/history?weeks=6');
      hd.weeks.reverse(); hd.totals.reverse(); hd.rows.forEach((r) => r.trays.reverse());
      hist = h('section', { class: 'card' }, h('h2', null, t('sow_history')),
        hd.rows.length ? h('div', { class: 'shiftgrid-wrap' }, h('table', { class: 'sow-hist' },
          h('thead', null, h('tr', null, h('th', null, t('sow_variety')), hd.weeks.map((x) => h('th', { class: x === d.week ? 'cur' : '' }, h('a', { href: `#/saing?week=${x}` }, Number(x.slice(6))))))),
          h('tbody', null, hd.rows.map((r) => h('tr', null, h('th', null, r.variety), r.trays.map((n, i) => h('td', { class: hd.weeks[i] === d.week ? 'cur' : '' }, n ? fmt(n) : '·'))))),
          h('tfoot', null, h('tr', null, h('th', null, t('sow_total')), hd.totals.map((n, i) => h('td', { class: hd.weeks[i] === d.week ? 'cur' : '' }, n ? fmt(n) : '–'))))))
          : h('p', { class: 'muted' }, t('no_entries')),
        h('p', { class: 'small muted' }, t('sow_hist_hint', { n: per })));
    }
    return layout('#/reg', backLink('#/reg', t('reg_title')), nav, dl,
      h('section', { class: 'card sow' }, h('div', { class: 'sow-headrow' }, h('span', null, t('sow_variety')), h('span', null, t('sow_trays'))),
        body, total, savedInfo, msg, save), hist);
  }

  // ---------- Mine vakter framover (alle ansatte) ----------
  async function viewMyShifts() {
    const n = Number(qs().get('uker')) || 8;
    const m = await api('GET', `/api/plan/mine?weeks=${n}`);
    const dn = dayNames();
    const dd = (s) => `${Number(s.slice(8, 10))}.${Number(s.slice(5, 7))}.`;
    const tm = (x) => x.slice(0, 5);
    const weeks = m.weeks.map((w) => {
      const rows = w.days.map((x, i) => {
        const past = x.date < m.today;
        const s = x.shift;
        const work = s && !s.off && s.start;
        const what = work ? h('span', { class: 'ms-time' }, `${tm(s.start)}–${tm(s.end)}`)
          : s && s.absence ? h('span', { class: 'ms-abs' }, t('abs_' + s.absence))
          : h('span', { class: 'ms-off' }, t('ms_off'));
        return h('li', { class: ['ms-day', work ? 'work' : 'free', x.date === m.today ? 'today' : '', past ? 'past' : '', x.holiday ? 'hol' : ''].join(' ') },
          h('span', { class: 'ms-date' }, h('strong', null, dn[i]), h('span', null, dd(x.date))),
          h('span', { class: 'ms-what' }, what,
            x.holiday ? h('span', { class: 'ms-hol' }, x.holiday) : null,
            x.date === m.today ? h('span', { class: 'badge ok' }, t('wk_today')) : null,
            x.tasks.length ? h('span', { class: 'ms-tasks' }, x.tasks.map((tk) => h('a', { href: `#/oppgave?id=${tk.id}` }, tk.title))) : null));
      });
      const anyWork = w.days.some((x) => x.shift && !x.shift.off && x.shift.start);
      return h('section', { class: 'card ms-week' + (anyWork ? '' : ' quiet') },
        h('div', { class: 'ms-head' }, h('h2', null, `${t('week').charAt(0).toUpperCase()}${t('week').slice(1)} ${Number(w.week.slice(6))}`),
          h('span', { class: 'muted' }, `${dd(w.dates[0])}–${dd(w.dates[6])}`), h('span', { class: 'ms-hours' }, anyWork ? `${num(w.hours, 1)} ${HU()}` : t('ms_no_shifts'))),
        w.week_tasks.length ? h('p', { class: 'small' }, `${t('whole_week')}: `, ...w.week_tasks.map((tk, k) => [k ? ', ' : '', h('a', { href: `#/oppgave?id=${tk.id}` }, tk.title)]).flat()) : null,
        h('ul', { class: 'ms-list' }, rows));
    });
    return layout('#/plan', h('h1', null, t('my_shifts')), h('p', { class: 'muted' }, t('my_shifts_sub')), ...weeks,
      n < 26 ? h('a', { href: `#/mine-vakter?uker=${Math.min(26, n + 8)}`, class: 'btn secondary block' }, t('ms_more')) : null);
  }

  // Ny / endre oppgave (admin)
  async function viewTaskEdit() {
    const p = qs();
    const [w, titles, hb] = await Promise.all([api('GET', `/api/plan/week${p.get('week') ? '?week=' + p.get('week') : ''}`), api('GET', '/api/tasks-titles'), api('GET', '/api/handbook')]);
    const existing = p.get('id') ? (await api('GET', `/api/tasks/${p.get('id')}`)).task : null;
    const winter = p.get('winter') ? (await api('GET', '/api/winter')).items.find((x) => x.id === Number(p.get('winter'))) : null;
    const days = dayNames();
    const dl = h('datalist', { id: 'tasktitles' }, titles.titles.map((x) => h('option', { value: x.title })));
    const title = h('input', { id: 'tt', list: 'tasktitles', value: existing ? existing.title : (winter ? winter.title : '') });
    title.addEventListener('change', () => { const m = titles.titles.find((x) => x.title === title.value); if (m && m.est && !est.value) est.value = m.est; });
    const when = h('select', { id: 'tw' }, h('option', { value: 'week' }, `${t('whole_week')} (${t('week')} ${wkNum(w.week)})`), w.dates.map((d, i) => h('option', { value: d }, `${days[i]} ${shortD(d)}`)));
    if (existing) { if (existing.date) { if (![...when.options].some((o) => o.value === existing.date)) when.append(h('option', { value: existing.date }, shortD(existing.date))); when.value = existing.date; } else when.value = 'week'; }
    else if (p.get('date')) when.value = p.get('date');
    const notes = h('textarea', { id: 'tn', rows: 2 }); notes.value = existing ? existing.notes || '' : (winter ? winter.description || '' : '');
    const picked = new Set(existing ? existing.assignees.map((a) => a.user_id) : []);
    const working = (uidv) => { const r = w.shifts.find((s) => s.user_id === uidv); return r ? r.days.some((s) => s && !s.off) : false; };
    const people = h('div', { class: 'choices' });
    const drawPeople = () => people.replaceChildren(...S.meta.people.map((u) => h('button', { type: 'button', class: 'choice' + (picked.has(u.id) ? ' selected' : ''), onclick: () => { if (picked.has(u.id)) picked.delete(u.id); else picked.add(u.id); drawPeople(); } }, (picked.has(u.id) ? '✓ ' : '') + u.name.split(' ')[0], working(u.id) ? '' : ' ·')));
    drawPeople();
    const pages = hb.nodes.filter((n) => n.kind !== 'folder');
    const hbSel = h('select', { id: 'th' }, h('option', { value: '' }, '–'), pages.map((n) => h('option', { value: n.id }, n.title)));
    if (existing && existing.handbook_id) hbSel.value = existing.handbook_id;
    const photo = photoInput('tp', true, { camera: false, initial: existing ? existing.photo_ids : (winter ? winter.photo_ids : []) });
    const repeat = h('select', { id: 'tr' }, h('option', { value: '' }, t('no_repeat')), h('option', { value: '1' }, t('every_week')), h('option', { value: '2' }, t('every_2_weeks')));
    const save = h('button', null, t('save'));
    save.addEventListener('click', busy(save, async () => {
      const b = { title: title.value, notes: notes.value, user_ids: [...picked], handbook_id: hbSel.value ? Number(hbSel.value) : null, photo_ids: photo.get() };
      if (when.value === 'week') b.week = w.week; else b.date = when.value;
      if (existing) await api('PATCH', `/api/tasks/${existing.id}`, b);
      else {
        if (repeat.value) { const day = when.value === 'week' ? w.dates[0] : when.value; b.date = day; delete b.week; b.repeat = { weekdays: [((parse(day).getDay() + 6) % 7) + 1], every_weeks: Number(repeat.value) }; }
        if (winter) b.winter_id = winter.id;
        await api('POST', '/api/tasks', b);
      }
      toast(t('saved')); go(winter ? '#/vinter' : `#/plan?week=${w.week}`);
    }));
    return layout('#/plan', backLink(`#/plan?week=${w.week}`, t('work_plan')), h('h1', null, existing ? t('edit_task') : t('new_task')),
      winter ? h('div', { class: 'notice' }, t('from_winter_list')) : null,
      h('div', { class: 'card' }, dl, field('tt', t('task'), title),
        field('tw', t('when'), when),
        h('div', { class: 'field' }, h('label', null, t('who')), h('div', { class: 'small muted' }, t('who_hint')), people),
        !existing ? field('tr', t('repeat'), repeat) : null,
        field('th', t('link_handbook'), hbSel), field('tn', t('task_description'), notes),
        h('div', { class: 'field' }, h('label', null, t('photos')), h('div', { class: 'small muted' }, t('task_photos_hint')), photo.el), save));
  }

  // Oppgavedetaljer
  async function viewTask() {
    const task = (await api('GET', `/api/tasks/${Number(qs().get('id'))}`)).task;
    const wk = task.week || (task.date ? isoWeekOf(task.date) : '');
    const admin = isAdmin();
    const del = admin || (task.own && task.created_by === S.user.id) ? h('button', { class: 'ghost' }, t('remove')) : null;
    if (del) del.addEventListener('click', busy(del, async () => {
      let series = false;
      if (task.series_id && admin) series = confirm(t('delete_series_q'));
      else if (!confirm(t('confirm_delete'))) return;
      await api('DELETE', `/api/tasks/${task.id}${series ? '?series=1' : ''}`); go(`#/plan?week=${wk}`);
    }));
    return layout('#/plan', backLink(`#/plan?week=${wk}`, t('work_plan')),
      h('h1', null, task.title, task.done_at ? h('span', { class: 'badge ok' }, ' ✓') : null),
      h('div', { class: 'card' }, h('ul', { class: 'list tasks' }, taskRow(task, { time: true, showDate: true, noGt: true })),
        task.notes ? h('p', { class: 'hbpage' }, task.notes) : null,
        S.lang !== 'no' ? h('p', null, h('a', { class: 'btn secondary small', href: gtHref(taskText(task)), target: '_blank', rel: 'noopener' }, '🌐 ', t('ann_google'))) : null,
        task.series_id ? h('p', { class: 'small muted' }, t('repeating_task')) : null,
        task.maint_id ? h('p', null, h('a', { href: `#/vedlikehold/vis?id=${task.maint_id}` }, icon('gear'), ' ', t('open_maint'))) : null,
        h('p', null, h('a', { href: `#/sja/ny?task=${task.id}`, class: 'btn secondary small' }, icon('shield'), ' ', t('sja_make')))),
      h('section', { class: 'panel' }, h('h2', null, t('photos')),
        task.photo_ids.length ? h('div', { class: 'gallery' }, task.photo_ids.map((fid) => h('a', { href: `/api/files/${fid}`, target: '_blank', rel: 'noopener', title: t('open_full') }, h('img', { src: `/api/files/${fid}`, alt: '' }))))
          : h('p', { class: 'muted small' }, t('no_photos')),
        (() => {
          const inp = h('input', { type: 'file', id: 'taskph', accept: 'image/*', multiple: true, class: 'visually-hidden' });
          const st = h('span', { class: 'small muted' });
          inp.addEventListener('change', async () => {
            const ids = [];
            for (const f of inp.files) { st.textContent = t('uploading'); try { ids.push((await uploadFile(f)).id); } catch (e) { toast(errText(e), true); } }
            st.textContent = '';
            if (ids.length) { await api('POST', `/api/tasks/${task.id}/photos`, { file_ids: ids }); toast(t('saved')); render(); }
          });
          return h('div', { class: 'row' }, h('label', { for: 'taskph', class: 'btn secondary small' }, icon('image'), ' ', t('add_photo')), st, inp);
        })()),
      h('div', { class: 'card' }, h('h2', null, t('time_logged')),
        h('p', null, `${num(task.logged_hours)} ${HU()} ${t('over')} ${task.logged_days} ${t('days_short')}`),
        task.time.length ? h('ul', { class: 'list' }, task.time.map((x) => h('li', { class: 'spread' }, h('span', null, `${fmtD(x.date)} · ${x.name}`), h('span', null, `${num(x.hours)} ${HU()}`)))) : h('p', { class: 'muted small' }, t('no_entries')),
        (() => { const b = h('button', { class: 'ghost small' }, t('undo_last_time')); b.addEventListener('click', busy(b, async () => { await api('DELETE', `/api/tasks/${task.id}/time`); render(); })); return b; })()),
      h('div', { class: 'row' }, admin ? h('a', { href: `#/plan/ny?id=${task.id}&week=${wk}`, class: 'btn secondary' }, t('edit')) : null, del));
  }
  // ISO-uke i nettleseren
  function isoWeekOf(ds) {
    const d = parse(ds); const day = (d.getDay() + 6) % 7; d.setDate(d.getDate() - day + 3);
    const y = d.getFullYear(); const jan4 = new Date(y, 0, 4); const wk = 1 + Math.round(((d - jan4) / 864e5 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
    return `${y}-W${pad(wk)}`;
  }

  // Ukemaler
  async function viewTemplates() {
    const data = await api('GET', '/api/plan/templates');
    const days = dayNames();
    const card = (u) => {
      const inputs = days.map((dn, i) => {
        const r = u.rows.find((x) => x.weekday === i + 1);
        return h('input', { value: r ? `${r.start}-${r.end}` : '', placeholder: '07-15', 'aria-label': dn, class: 'tplin' });
      });
      const first = u.rows[0] || {};
      const from = h('input', { type: 'date', value: first.valid_from || '', 'aria-label': t('valid_from') });
      const to = h('input', { type: 'date', value: first.valid_to || '', 'aria-label': t('valid_to') });
      const norm = (s) => { const m = /^(\d{1,2})(?::?(\d{2}))?$/.exec(s.trim()); return m ? `${pad(Number(m[1]))}:${m[2] || '00'}` : null; };
      const save = h('button', { class: 'secondary small' }, t('save'));
      save.addEventListener('click', busy(save, async () => {
        const rows = [];
        for (let i = 0; i < 7; i++) {
          const v = inputs[i].value.trim(); if (!v) continue;
          const [a, b] = v.split(/[-–]/).map(norm);
          if (!a || !b) { inputs[i].focus(); toast(t('time_format'), true); return; }
          rows.push({ weekday: i + 1, start: a, end: b });
        }
        await api('PUT', `/api/plan/templates/${u.id}`, { rows, valid_from: from.value, valid_to: to.value }); toast(t('saved'));
      }));
      return h('div', { class: 'card' }, h('div', { class: 'spread' }, h('h3', null, u.name), save),
        h('div', { class: 'tplgrid' }, days.map((dn, i) => h('label', null, h('span', { class: 'small muted' }, dn), inputs[i]))),
        h('div', { class: 'grid2' }, h('label', null, h('span', { class: 'small muted' }, t('valid_from')), from), h('label', null, h('span', { class: 'small muted' }, t('valid_to')), to)));
    };
    return layout('#/plan', backLink('#/plan', t('work_plan')), h('h1', null, t('templates')),
      h('p', { class: 'small muted' }, t('templates_hint')), ...data.users.map(card));
  }

  // Ikke utført
  async function viewOverdue() {
    const list = (await api('GET', '/api/tasks-overdue')).tasks;
    const row = (x) => {
      const mv = h('button', { class: 'secondary small' }, t('move_today'));
      mv.addEventListener('click', busy(mv, async () => { await api('PATCH', `/api/tasks/${x.id}`, { date: todayStr() }); render(); }));
      const wi = h('button', { class: 'secondary small' }, t('to_winter'));
      wi.addEventListener('click', busy(wi, async () => { await api('POST', `/api/tasks/${x.id}/to-winter`); render(); }));
      const del = h('button', { class: 'ghost small' }, t('remove'));
      del.addEventListener('click', busy(del, async () => { if (!confirm(t('confirm_delete'))) return; await api('DELETE', `/api/tasks/${x.id}`); render(); }));
      return h('li', null, h('a', { href: `#/oppgave?id=${x.id}`, class: 'plain' }, h('strong', null, x.title)),
        h('div', { class: 'small muted' }, [x.date ? fmtD(x.date) : `${t('week')} ${wkNum(x.week)}`, x.assignees.map((a) => a.name.split(' ')[0]).join(', ') || t('free_task'), x.logged_hours ? `${num(x.logged_hours)} ${HU()}` : null].filter(Boolean).join(' · ')),
        h('div', { class: 'row' }, mv, wi, del));
    };
    return layout('#/plan', backLink('#/plan', t('work_plan')), h('h1', null, t('overdue')),
      h('div', { class: 'card' }, list.length ? h('ul', { class: 'list' }, list.map(row)) : h('p', { class: 'muted' }, t('nothing_overdue'))));
  }

  // Vinterlista
  async function viewWinter() {
    const items = (await api('GET', '/api/winter')).items;
    const admin = isAdmin();
    const sizeL = (s) => (s ? t('size_' + s) : '');
    const prioL = (p) => t('prio_' + p);
    const item = (x) => {
      const actions = [];
      if (admin && x.status === 'forslag') {
        const ok = h('button', { class: 'small' }, t('approve'));
        ok.addEventListener('click', busy(ok, async () => { await api('PATCH', `/api/winter/${x.id}`, { status: 'godkjent' }); render(); }));
        const no = h('button', { class: 'ghost small' }, t('reject'));
        no.addEventListener('click', busy(no, async () => { await api('PATCH', `/api/winter/${x.id}`, { status: 'avvist' }); render(); }));
        actions.push(ok, no);
      }
      if (admin && x.status === 'godkjent') {
        const pr = h('select', { 'aria-label': t('priority'), class: 'small' }, [1, 2, 3].map((n) => h('option', { value: n }, prioL(n)))); pr.value = x.priority;
        pr.addEventListener('change', async () => { await api('PATCH', `/api/winter/${x.id}`, { priority: Number(pr.value) }); render(); });
        actions.push(pr, h('a', { href: `#/plan/ny?winter=${x.id}`, class: 'btn secondary small' }, t('plan_it')));
      }
      if (admin && x.status !== 'forslag') {
        const del = h('button', { class: 'ghost small' }, t('remove'));
        del.addEventListener('click', busy(del, async () => { if (!confirm(t('confirm_delete'))) return; await api('DELETE', `/api/winter/${x.id}`); render(); }));
        actions.push(del);
      }
      return h('li', null, h('div', { class: 'spread' }, h('strong', null, x.title), h('span', { class: 'badge ' + ({ forslag: 'warn', godkjent: '', planlagt: '', ferdig: 'ok', avvist: 'bad' }[x.status]) }, t('ws_' + x.status))),
        x.description ? h('div', { class: 'small' }, x.description) : null,
        h('div', { class: 'small muted' }, [x.area_name || x.location_text, sizeL(x.size), x.status !== 'forslag' ? prioL(x.priority) : null, x.suggested_by_name ? `${t('suggested_by')} ${x.suggested_by_name}` : null,
          x.task_id ? (x.task_date ? fmtD(x.task_date) : `${t('week')} ${wkNum(x.task_week)}`) : null].filter(Boolean).join(' · ')),
        x.photo_ids.length ? answerText({ type: 'photo' }, x.photo_ids) : null,
        x.task_id ? h('a', { href: `#/oppgave?id=${x.task_id}`, class: 'small' }, t('open_task')) : null,
        actions.length ? h('div', { class: 'row' }, actions) : null);
    };
    const groups = [['forslag', admin ? t('ws_head_forslag') : t('my_suggestions')], ['godkjent', t('ws_head_godkjent')], ['planlagt', t('ws_head_planlagt')], ['ferdig', t('ws_head_ferdig')]];
    // Foreslå
    const title = h('input', { id: 'wt' });
    const desc = h('textarea', { id: 'wd', rows: 2 });
    // Sted: avdeling fra lista, eller «Annet sted» med fritekst
    const area = areaSelect('wa');
    area.append(h('option', { value: 'other' }, t('other_place')));
    const place = h('input', { id: 'wl', placeholder: t('other_place_ph'), 'aria-label': t('other_place') });
    const placeWrap = h('div', { class: 'field hidden' }, place);
    area.addEventListener('change', () => { placeWrap.classList.toggle('hidden', area.value !== 'other'); if (area.value === 'other') place.focus(); });
    let size = null; const sizeC = choiceButtons('ws', ['liten', 'middels', 'stor'].map((s) => [s, sizeL(s)]), (v) => { size = v; });
    const photo = photoInput('wp');
    const send = h('button', null, admin ? t('add_to_list') : t('send_suggestion'));
    send.addEventListener('click', busy(send, async () => {
      if (!title.value.trim()) { title.focus(); toast(t('required'), true); return; }
      const other = area.value === 'other';
      await api('POST', '/api/winter', { title: title.value, description: desc.value, area_id: area.value && !other ? Number(area.value) : null, location_text: other ? place.value : null, size, photo_ids: photo.get() });
      toast(admin ? t('saved') : t('suggestion_sent')); render();
    }));
    return layout('#/plan', backLink('#/plan', t('work_plan')), h('h1', null, t('winter_list')),
      h('p', { class: 'small muted' }, t('winter_hint')),
      ...groups.map(([st, head]) => { const list = items.filter((x) => x.status === st); return list.length ? h('div', { class: 'card' }, h('h2', null, head, ` (${list.length})`), h('ul', { class: 'list' }, list.map(item))) : null; }),
      h('div', { class: 'card' }, h('h2', null, admin ? t('add_to_list') : t('suggest_task')), field('wt', t('what_needs_doing'), title), field('wd', t('description'), desc),
        field('wa', t('where'), area), placeWrap, h('div', { class: 'field' }, h('label', null, t('how_big')), sizeC.el), h('div', { class: 'field' }, h('label', null, t('add_photo')), photo.el), send),
      admin && items.some((x) => x.status === 'avvist') ? h('details', { class: 'card' }, h('summary', null, `${t('ws_avvist')} (${items.filter((x) => x.status === 'avvist').length})`), h('ul', { class: 'list' }, items.filter((x) => x.status === 'avvist').map(item))) : null);
  }

  // Etter utstempling: hva jobbet du med i dag?
  async function viewDayEnd() {
    const d = await api('GET', '/api/plan/day');
    const tasks = d.tasks.filter((x) => !x.done_at || x.date === d.date);
    return layout('#/', h('h1', null, t('day_end_title')), h('p', { class: 'muted' }, t('day_end_hint')),
      h('div', { class: 'card' }, h('ul', { class: 'list tasks' }, tasks.map((x) => taskRow(x, { time: true, fullDay: shiftHours(d.mine) || 7.5 })))),
      h('a', { href: '#/', class: 'btn block' }, t('done')));
  }

  // ---------- Oppstart og ruting ----------
  async function loadMeta() { S.meta = await api('GET', '/api/meta'); }

  function setLang(lang, silent) {
    S.lang = lang; localStorage.setItem('lang', lang);
    document.documentElement.lang = lang === 'no' ? 'nb' : lang;
    if (S.user && !silent) api('PATCH', '/api/me', { lang }).catch(() => {});
    if (!silent) render();
  }

  const ROUTES = {
    '/': viewHome, '/plukk': viewPick, '/timer': viewTime, '/fravaer': viewAbsence, '/meg': viewMe,
    '/admin': viewAdminMenu, '/admin/godkjenning': viewAdminApprove, '/admin/fravaer': viewAdminAbsence,
    '/admin/rapport': viewAdminReport, '/admin/plukk': viewAdminPicking, '/admin/ansatte': viewAdminUsers, '/admin/oppsett': viewAdminSetup,
    '/reg': viewReg, '/skjema': viewFormList, '/skjema/fyll': viewFormFill, '/mine': viewMine, '/innsending': viewSubmission,
    '/sproyting': viewSpray, '/plantevern': viewProducts, '/gjodsling': viewFert, '/prover': viewSamples,
    '/admin/skjema': viewAdminForms, '/admin/skjema/rediger': viewAdminFormEdit, '/admin/innsendinger': viewAdminSubmissions,
    '/admin/opplaering': viewAdminTraining, '/admin/plantevern': viewAdminProducts, '/admin/gjodselplaner': viewAdminPlans, '/admin/omrader': viewAdminAreas,
    '/handbok': viewHandbook, '/handbok/side': viewHandbookPage, '/handbok/rediger': viewHandbookEdit,
    '/plan': viewPlan, '/mine-vakter': viewMyShifts, '/saing': viewSowing, '/plan/ny': viewTaskEdit, '/plan/maler': viewTemplates, '/plan/ikke-utfort': viewOverdue, '/plan/dagslutt': viewDayEnd, '/oppgave': viewTask, '/vinter': viewWinter, '/vedlikehold': viewMaint, '/vedlikehold/vis': viewMaintItem, '/vedlikehold/ny': viewMaintEdit, '/sja': viewSjaList, '/sja/ny': viewSjaEdit, '/sja/vis': viewSja,
    '/pakking': viewPacking, '/ordre': viewOrder, '/ordre/ny': viewOrderEdit, '/admin/kunder': viewAdminCustomers, '/admin/varer': viewAdminSaleProducts,
    '/mottak': viewMottak, '/mottak/vis': viewMottakItem, '/uke': viewWeek, '/gjodselplan': viewPlanShow, '/admin/nokler': viewAdminKeys, '/admin/beskjeder': viewAdminAnnouncements, '/admin/mangler-timer': viewHoursMissing,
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
  document.documentElement.lang = S.lang === 'no' ? 'nb' : S.lang;
  render();
})();
