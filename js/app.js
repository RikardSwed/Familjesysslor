/* Skärmarna. All text från användaren sätts som text, aldrig som HTML. */
(function () {
  'use strict';
  const M = window.Model, F = window.Files, St = window.Store;
  const APP_VERSION = '0.7'; /* Ändras även i index.html (?v=), så att webbläsaren hämtar nya filer. */
  const $ = id => document.getElementById(id);
  const UI = 'familjesysslor.vy';
  const ui = Object.assign({ tab: 'vecka', who: 'alla', period: 'plan', unit: 'tid', scope: 'allt', view: 'alla', place: 'alla', from: '', to: '', planFrom: '', stamp: '', brush: null, rooms: false, taskView: 'lista' }, (() => { try { return JSON.parse(localStorage.getItem(UI)) || {}; } catch (e) { return {}; } })());
  let monday = M.monday(M.todayISO()), open = new Set(), lastDay = M.todayISO();
  const keep = () => localStorage.setItem(UI, JSON.stringify(ui));

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'style') for (const [a, b] of Object.entries(v)) el.style.setProperty(a, b);
      else if (k === 'value' || k === 'checked' || k === 'disabled') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid);
    return el;
  }
  const S = () => St.S;
  const color = p => 'c' + Math.min(S().people.indexOf(p), 5);
  const names = who => who.length ? who.join(' + ') : 'Ingen';
  const btn = (text, fn, cls, more) => h('button', { type: 'button', class: 'btn ' + (cls || ''), onclick: fn, ...more }, text);
  const link = (text, fn, more) => h('button', { type: 'button', class: 'link', onclick: fn, ...more }, text);
  const seg = (label, opts, cur, fn) => h('div', { class: 'seg', role: 'group', 'aria-label': label }, opts.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === cur), 'data-k': label + v, onclick: () => fn(v) }, t)));
  const tag = p => h('span', { class: 'tag ' + color(p) }, h('i', { class: 'dot' }), p);
  const tags = who => who.length ? who.map(tag) : h('span', { class: 'soft' }, 'Ingen vald');
  const opt = (v, t, cur) => { const o = h('option', { value: v }, t); o.selected = v === cur; return o; };
  function change(fn) { fn(S()); St.changed(); render(); }
  /* Ett klick väljer en person. Tillsammans väljer alla, och är ni fler än två kan man sedan välja bort. */
  function whoPick(who, fn, prefix) {
    const all = S().people, two = all.length === 2, multi = who.length > 1, pre = prefix || 'w';
    return h('div', { class: 'row', role: 'group' }, all.map(p => h('button', {
      type: 'button', class: 'who ' + color(p), 'data-k': pre + p, 'aria-pressed': String(who.includes(p) && !(two && multi)),
      onclick: () => fn(multi && !two ? M.order(S(), who.includes(p) ? who.filter(x => x !== p) : [...who, p]) : !multi && who.includes(p) ? [] : [p])
    }, p)), all.length > 1 ? h('button', { type: 'button', class: 'who cx', 'data-k': pre + '+', 'aria-pressed': String(multi), onclick: () => fn(multi ? [] : all.slice()) }, 'Tillsammans') : '');
  }

  /* Rader i schemat. Utan rumsvisning blir rummen en gemensam rad per syssla. */
  function rowsOf(chores) {
    if (ui.rooms) return chores.map(c => ({ ...c, names: [c.name] }));
    const out = [];
    for (const c of chores) {
      const r = c.group && out.find(x => x.group === c.group);
      if (r) r.names.push(c.name); else out.push({ ...c, name: c.group || c.name, names: [c.name] });
    }
    return out;
  }
  const roomOf = n => { const c = M.chore(S(), n); return c && c.room || n; };
  const showRooms = () => { ui.rooms = true; keep(); render(); };
  const roomSwitch = () => S().chores.some(c => c.group && !c.off) ? h('label', { class: 'row' }, h('input', { type: 'checkbox', role: 'switch', class: 'switch', 'data-k': 'rooms', checked: ui.rooms, onchange: e => { ui.rooms = e.target.checked; open.clear(); keep(); render(); } }), 'Visa rum för rum') : '';
  /* Ruta för flera rum som skiljer sig åt: varje person med antal rum. */
  function mixed(whos) {
    const list = S().people.map(p => [p, whos.filter(w => w.includes(p)).length]).filter(x => x[1]);
    return list.map(([p, n]) => h('span', { class: 'bit ' + color(p) }, h('span', {}, p), h('b', {}, list.length > 1 ? n : `${n} av ${whos.length}`)));
  }

  /* ---- ramen ---- */
  const TABS = [['vecka', 'Veckan'], ['saker', 'Engångssaker'], ['underhall', 'Underhåll'], ['statistik', 'Statistik'], ['schema', 'Grundschema'], ['installningar', 'Inställningar']];
  function drawTop() {
    const st = St.status, box = h('div', { class: 'folder' });
    if (st === 'ok') box.append(`Sparas i mappen ${St.folder}`);
    else if (st === 'busy') box.append('Läser mappen…');
    else if (st === 'locked') box.append(btn(`Öppna mappen ${St.folder}`, guard(St.unlock), 'main'));
    else if (st === 'none' && S()) box.append('Sparas bara i webbläsaren', btn('Välj mapp', guard(St.pick)));
    else if (st === 'unsupported') box.append('Sparas bara i webbläsaren. Mappar kräver Chrome eller Edge.');
    box.append(h('span', { class: 'version', title: 'Den version av appen som körs nu' }, `Version ${APP_VERSION}`));
    $('top').replaceChildren(h('div', { class: 'brand' }, 'Familjesysslor'), S() ? h('nav', { 'aria-label': 'Skärmar' }, TABS.map(([id, t]) => h('button', { type: 'button', 'data-k': 'tab' + id, 'aria-current': ui.tab === id && 'page', onclick: () => { ui.tab = id; keep(); render(); window.scrollTo(0, 0); } }, t))) : '', box);
    const b = $('banner'), i = St.info || {};
    if (st === 'conflict') b.replaceChildren(
      h('div', {}, h('strong', {}, i.paths.length ? 'Samma sak har ändrats både här och i Obsidian.' : 'Något i mappen går inte att läsa.'),
        h('ul', {}, [...i.paths, ...i.bad].slice(0, 6).map(t => h('li', {}, t))),
        i.paths.length ? 'Välj vilken version som ska gälla. Den andra skrivs över.' : 'Rätta i Obsidian och försök igen, eller skriv över med det som finns i appen.'),
      i.paths.length ? btn('Använd Obsidians version', () => St.sync('folder')) : btn('Försök igen', () => St.sync('folder')),
      S() ? btn('Använd appens version', () => St.sync('app')) : '');
    else if (st === 'error') b.replaceChildren(h('div', {}, h('strong', {}, 'Det gick inte att spara i mappen. '), `${i.text || ''} Allt finns kvar i webbläsaren.`), btn('Försök igen', () => St.sync()), btn('Välj mapp', guard(St.pick)));
    else b.replaceChildren();
  }
  /* Utskrift: skärmen som visas skrivs ut utan knappar, se @media print i style.css. */
  const printBtn = name => btn('Skriv ut', () => { const t = document.title; document.title = 'Familjesysslor ' + name; window.print(); document.title = t; }, '', { 'data-k': 'print' });
  const printed = () => { const t = M.todayISO(); return h('p', { class: 'onlyprint small soft' }, `Utskrivet ${M.niceDate(t)} ${t.slice(0, 4)}`); };
  const guard = fn => () => Promise.resolve(fn()).catch(e => alertBox('Det gick inte', e.message));
  function render() {
    const k = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : null;
    const wrap = document.querySelector('.clothwrap'), sx = wrap ? wrap.scrollLeft : 0;
    drawTop();
    $('main').className = 'on-' + (!S() ? 'start' : ui.tab === 'saker' && ui.taskView === 'kalender' ? 'kalender' : ui.tab);
    $('main').replaceChildren(...[].concat(!S() ? start() : ({ vecka: weekView, saker: tasksView, underhall: careView, statistik: statsView, schema: planView, installningar: settingsView }[ui.tab] || weekView)()).filter(Boolean));
    const w2 = document.querySelector('.clothwrap'); if (w2) { w2.scrollLeft = sx; followDays(w2); }
    if (k && !$('dlg').open) { const el = [...document.querySelectorAll('[data-k]')].find(x => x.dataset.k === k); if (el) el.focus({ preventScroll: true }); }
  }

  /* ---- dialog ---- */
  function dialog(title, build) {
    const d = $('dlg'), draw = () => d.replaceChildren(h('div', { class: 'form' }, h('h2', {}, title), build(draw, () => d.close())));
    d.classList.remove('wide'); draw(); if (!d.open) d.showModal();
  }
  function alertBox(title, text) { dialog(title, (r, close) => [h('p', {}, text), h('div', { class: 'foot' }, btn('Stäng', close, 'main'))]); }
  function confirmBox(title, text, yes, fn) { dialog(title, (r, close) => [h('p', {}, text), h('div', { class: 'foot' }, btn(yes, () => { close(); fn(); }, 'main'), btn('Avbryt', close))]); }

  /* ---- första gången ---- */
  function start() {
    const a = h('input', { type: 'text', autocomplete: 'off' }), b = h('input', { type: 'text', autocomplete: 'off' });
    const from = h('input', { type: 'date', value: M.monday(M.todayISO()) }), err = h('p', { class: 'err', role: 'alert' });
    return h('div', { class: 'start' },
      h('h1', {}, 'Vem gör vad hemma?'),
      h('p', {}, 'Lägg ett veckoschema en gång. Sedan räknas det som gjort, och du noterar bara när något blev annorlunda.'),
      h('form', { class: 'form panel', onsubmit: e => {
        e.preventDefault();
        const n = [M.cleanName(a.value), M.cleanName(b.value)];
        if (!n[0] || !n[1]) return err.textContent = 'Fyll i båda namnen.';
        if (n[0].toLowerCase() === n[1].toLowerCase()) return err.textContent = 'Namnen måste vara olika.';
        if (!M.isDate(from.value)) return err.textContent = 'Välj ett datum.';
        St.S = M.fresh(n, from.value);
        Object.assign(ui, { tab: 'schema', planFrom: from.value, stamp: M.todayISO(), brush: null }); keep();
        St.changed(); render();
      } },
        h('div', { class: 'pair' }, h('label', {}, 'Ditt namn', a), h('label', {}, 'Den andra vuxnas namn', b)),
        h('label', {}, 'Räkna från och med', from), err,
        h('div', { class: 'row' }, h('button', { class: 'btn main' }, 'Lägg schemat')),
        h('p', { class: 'small soft' }, 'Namnen sparas bara på den här datorn.')),
      St.supported && St.status !== 'locked' ? h('p', {}, 'Har du redan en mapp från appen? ', link('Öppna den', guard(async () => { await St.pick(); if (!S() && St.status === 'ok') alertBox('Mappen är tom', 'Här finns inget schema än. Fyll i namnen, så sparas allt i den här mappen.'); }))) : '');
  }

  /* ---- väven ---- */
  function bits(who, dimFor) { return who.map(p => h('span', { class: 'bit ' + color(p) }, h('span', {}, p))); }
  /* Grundschemats dagar ligger i den fasta delen ovanför och följer med när schemat skrollas i sidled. */
  const cols = heads => h('colgroup', {}, h('col', { class: 'first' }), heads.map(() => h('col', {})));
  const dayBar = heads => h('div', { class: 'daybar', 'aria-hidden': 'true' }, h('table', { class: 'cloth' }, cols(heads), h('thead', {}, h('tr', {}, h('td', {}), heads))));
  const followDays = wrap => { const b = document.querySelector('.daybar'); if (b) b.scrollLeft = wrap.scrollLeft; };
  function cloth(heads, rows, cellFn, rowHead, cls) {
    const body = [];
    for (const cat of M.CATS) {
      const r = rows.filter(c => c.cat === cat); if (!r.length) continue;
      body.push(h('tr', { class: 'cat' }, h('th', { colspan: 8, scope: 'rowgroup' }, cat)));
      for (const c of r) body.push(h('tr', {}, h('th', { scope: 'row' }, rowHead(c)), heads.map((_, i) => h('td', {}, cellFn(c, i)))));
    }
    return h('div', { class: 'clothwrap ' + (cls || ''), onscroll: e => followDays(e.currentTarget) }, h('table', { class: 'cloth', style: { '--rows': body.length } },
      cols(heads),
      h('thead', {}, h('tr', {}, h('td', {}), heads)), h('tbody', {}, body)));
  }

  /* ---- veckan ---- */
  function weekView() {
    const s = S(), today = M.todayISO(), days = [0, 1, 2, 3, 4, 5, 6].map(i => M.addDays(monday, i)), wk = M.week(monday);
    const used = s.chores.filter(c => !c.off || days.some(d => M.entry(s, d, c.name)));
    const empty = !s.plans.some(p => Object.keys(p.cells).length);
    const todays = M.dayEntries(s, today);
    const mine = p => {
      const e = todays.filter(x => x.who.includes(p)), done = new Set(), out = [];
      for (const x of e) {
        const c = M.chore(s, x.name); if (!c.group) { out.push(x.name + (x.who.length > 1 ? ' (tillsammans)' : '')); continue; }
        if (done.has(c.group)) continue; done.add(c.group);
        const all = todays.filter(y => M.chore(s, y.name).group === c.group), my = all.filter(y => y.who.includes(p));
        const t = my.every(y => y.who.length > 1) ? ' (tillsammans)' : '';
        out.push(c.group + (my.length === s.chores.filter(y => y.group === c.group && !y.off).length ? '' : ': ' + my.map(y => roomOf(y.name).toLowerCase()).join(', ')) + t);
      }
      return out;
    };
    const tasks = s.tasks.filter(t => (t.done ? t.done >= monday && t.done <= days[6] : t.date && (t.date <= days[6] && (t.date >= monday || monday <= today && today <= days[6])))).concat(s.tasks.flatMap(t => M.coming(t, monday, days[6]).map(date => ({ ...t, date, live: t })))).sort(byDate);
    if (ui.who !== 'alla' && !s.people.includes(ui.who)) ui.who = 'alla';
    return [
      empty ? h('div', { class: 'empty' }, h('p', {}, 'Schemat är tomt. Fyll i vem som gör vad i Grundschema, så visas veckan här.'), btn('Till Grundschema', () => { ui.tab = 'schema'; keep(); render(); }, 'main')) :
        h('section', { class: 'form noprint' }, h('h2', {}, `I dag, ${M.DAYS_LONG[M.dow(today)]} ${M.niceDate(today)}`),
          h('div', { class: 'today' }, s.people.map(p => { const e = mine(p); return h('div', { class: color(p) }, h('strong', {}, p), e.length ? h('ul', {}, e.map(x => h('li', {}, x))) : h('p', { class: 'soft' }, 'Inget i schemat')); }))),
      h('div', { class: 'head' }, h('h1', {}, `Vecka ${wk.w}`), h('span', { class: 'soft' }, `${M.niceDate(monday)} – ${M.niceDate(days[6])} ${days[6].slice(0, 4)}`),
        h('div', { class: 'row noprint' }, btn('Förra', () => { monday = M.addDays(monday, -7); render(); }, '', { 'data-k': 'prev' }), btn('Nästa', () => { monday = M.addDays(monday, 7); render(); }, '', { 'data-k': 'next' }), monday !== M.monday(today) && btn('Den här veckan', () => { monday = M.monday(today); render(); })),
        h('div', { class: 'row push noprint' }, roomSwitch(), seg('Visa', [['alla', 'Alla'], ...s.people.map(p => [p, p])], ui.who, v => { ui.who = v; keep(); render(); }), btn('Ändra hela veckan', () => spanDialog(days)), printBtn(`vecka ${wk.w} ${wk.y}`))),
      cloth(days.map((d, i) => h('th', { scope: 'col', class: d === today && 'now' }, h('button', { type: 'button', 'data-k': 'd' + i, title: 'Ändra hela dagen', onclick: () => spanDialog([d]) }, `${M.DAYS[i]} ${M.shortDate(d)}`))),
        rowsOf(used), (c, i) => {
          const d = days[i], on = c.names.filter(n => !M.chore(s, n).off || M.entry(s, d, n)), rooms = on.length ? on : c.names.slice(0, 1), es = rooms.map(n => M.entry(s, d, n)), e = es[0], label = `${c.name}, ${M.DAYS_LONG[i]}: `;
          const base = { type: 'button', 'data-k': c.name + i, onclick: () => devDialog(d, c.name, rooms) };
          const sig = x => x ? JSON.stringify([x.who, x.status, x.plan, x.note, rooms.length > 1 && x.ownMin]) : '';
          if (es.some(x => sig(x) !== sig(e))) {
            const t = es.map((x, j) => `${roomOf(rooms[j])}: ${!x ? 'ingen' : x.who.length ? names(x.who) : 'blev inte av'}`).join(', '), has = es.filter(Boolean), whos = es.map(x => x ? x.who : []);
            const dim = ui.who !== 'alla' && !has.some(x => (x.who.length ? x.who : x.plan).includes(ui.who)) ? ' dim' : '', any = whos.some(w => w.length);
            return h('button', { ...base, onclick: showRooms, class: 'cell many' + (any ? has.some(x => x.status !== 'plan') ? ' changed' : '' : ' skipped') + dim, 'aria-label': label + t, title: t + '. Klicka för att se rummen.' }, any ? mixed(whos) : 'Blev inte av');
          }
          if (!e) return h('button', { ...base, class: 'cell', 'aria-label': label + 'ingen', title: 'Lägg till' });
          const note = e.note ? '. ' + e.note : '', dim = ui.who !== 'alla' && !(e.who.length ? e.who : e.plan).includes(ui.who) ? ' dim' : '';
          if (e.status === 'skipped') return h('button', { ...base, class: 'cell skipped' + dim, 'aria-label': label + 'blev inte av' + note, title: 'Blev inte av' + note }, names(e.plan));
          const t = names(e.who) + (e.status === 'changed' ? `, enligt planen ${names(e.plan)}` : e.status === 'extra' ? ', utöver planen' : '');
          const mark = e.status === 'plan' && (e.note || e.ownMin != null) ? 'changed' : e.status;
          return h('button', { ...base, class: 'cell ' + mark + dim, 'aria-label': label + t + note, title: t + note }, bits(e.who));
        }, c => c.name),
      h('div', { class: 'legend small soft' }, h('span', { class: 'noprint' }, 'Klicka på en ruta när något blev annorlunda.'), h('span', {}, h('i', { class: 'mark' }), 'Ändrat mot planen'), h('span', {}, h('i', { class: 'mark skip' }), 'Blev inte av')),
      tasks.length ? h('section', { class: 'form' }, h('h2', {}, 'Engångssaker den här veckan'), taskList(tasks)) : '',
      carePlans(monday, days[6], true).length ? h('section', { class: 'form' }, h('h2', {}, 'Planerat underhåll'), planList(carePlans(monday, days[6], true))) : '',
      printed()
    ];
  }
  function devDialog(d, title, all) {
    const s = S(), name = all[0], many = all.length > 1, e = M.entry(s, d, name), plan = M.plannedWho(s, d, name);
    let who = e ? e.who.slice() : [], skip = !!e && e.status === 'skipped', min = e ? e.min : M.chore(s, name).min, note = e ? e.note : '', msg = '';
    dialog(`${title}, ${M.DAYS_LONG[M.dow(d)]} ${M.niceDate(d)}`, (redraw, close) => [
      h('p', { class: 'soft' }, plan.length ? `Enligt planen: ${names(plan)}` : 'Finns inte i planen den här dagen.', many ? ' Gäller alla rum. Slå på Visa rum för rum om bara något rum ska ändras.' : ''),
      h('div', { class: 'field' }, 'Vem gjorde det?', h('div', { class: 'row' }, whoPick(skip ? [] : who, v => { who = v; skip = false; redraw(); }, 'dv'),
        plan.length ? h('button', { type: 'button', class: 'who cx', 'aria-pressed': String(skip), onclick: () => { skip = !skip; who = skip ? [] : plan.slice(); redraw(); } }, 'Blev inte av') : '')),
      h('div', { class: 'pair' }, many ? '' : h('label', {}, 'Minuter', h('input', { type: 'number', min: 0, max: 1440, value: min, disabled: skip, oninput: x => min = x.target.value })), h('label', {}, 'Notering', h('input', { type: 'text', value: note, maxlength: 200, oninput: x => note = x.target.value }))),
      h('p', { class: 'err', role: 'alert' }, msg),
      h('div', { class: 'foot' }, btn('Spara', () => {
        if (plan.length && !who.length && !skip) { msg = 'Välj vem som gjorde det, eller Blev inte av.'; return redraw(); }
        const std = M.chore(s, name).min, m = min === '' || isNaN(+min) ? std : Math.max(0, Math.round(+min));
        close(); change(S => all.forEach(n => M.setDev(S, d, n, { who: skip ? [] : who, min: many || skip || !who.length || m === std ? null : m, note: !who.length && !plan.length ? '' : note.trim() })));
      }, 'main'), btn('Avbryt', close), S().dev[d] && S().dev[d][name] ? btn(plan.length ? 'Tillbaka till planen' : 'Ta bort', () => { close(); change(S => all.forEach(n => M.setDev(S, d, n, null))); }, 'push') : '')
    ]);
  }
  function spanDialog(days) {
    const one = days.length === 1, what = one ? 'dagen' : 'veckan';
    const all = (who) => change(S => { for (const d of days) for (const c of S.chores) if (M.plannedWho(S, d, c.name).length) M.setDev(S, d, c.name, who && { who, min: null, note: '' }); else if (!who) M.setDev(S, d, c.name, null); });
    dialog(one ? `${M.DAYS_LONG[M.dow(days[0])]} ${M.niceDate(days[0])}`.replace(/^./, x => x.toUpperCase()) : `Vecka ${M.week(days[0]).w}`, (r, close) => [
      h('p', {}, `Ändra allt som står i planen för hela ${what}, till exempel vid sjukdom, resa eller lov.`),
      h('div', { class: 'row' }, S().people.map(p => h('button', { type: 'button', class: 'who ' + color(p), onclick: () => { close(); all([p]); } }, `${p} gör allt`))),
      h('div', { class: 'row' }, btn('Inget blir av', () => { close(); all([]); }), btn('Tillbaka till planen', () => { close(); all(null); })),
      h('div', { class: 'foot' }, btn('Avbryt', close))
    ]);
  }

  /* ---- grundschemat ---- */
  function currentFrom() {
    const t = M.todayISO();
    if (ui.stamp !== t || !M.isDate(ui.planFrom)) { ui.planFrom = t; ui.stamp = t; keep(); }
    return ui.planFrom;
  }
  function brush() {
    const ok = b => b && [...b.u, ...b.j].every(p => S().people.includes(p));
    if (!ok(ui.brush)) ui.brush = { u: [S().people[0]], j: [S().people[0]], alt: false, erase: false };
    return ui.brush;
  }
  function planView() {
    const s = S(), from = currentFrom(), plan = M.planAt(s, from) || { cells: {} }, b = brush();
    const next = s.plans.find(p => p.from > from), act = rowsOf(s.chores.filter(c => !c.off));
    const paint = () => b.erase ? null : { u: b.u, j: b.alt ? b.j : b.u };
    const eq = (x, y) => !!x && !!y && M.same(x.u, y.u) && M.same(x.j, y.j);
    const cellAt = (n, i) => plan.cells[n] && plan.cells[n][i] || null;
    const put = (c, days, cell) => change(S => { const p = M.planFrom(S, from); for (const i of days) for (const n of c.names) M.setCell(p, n, i, cell); });
    const set = fn => { fn(); keep(); render(); };
    const t = M.totals(s, M.typicalWeek(s, plan));
    return [
      h('div', { class: 'head' }, h('h1', {}, 'Grundschema'), h('label', { class: 'row push noprint' }, 'Ändringar gäller från och med', h('input', { type: 'date', value: from, 'data-k': 'from', onchange: e => { if (M.isDate(e.target.value)) { ui.planFrom = e.target.value; ui.stamp = M.todayISO(); keep(); render(); } } })), h('div', { class: 'noprint' }, printBtn('grundschema')), h('span', { class: 'onlyprint soft' }, (x => `Gäller från och med ${M.niceDate(x)} ${x.slice(0, 4)}`)(plan.from || from))),
      h('p', { class: 'soft noprint' }, `Det som gällde före ${M.niceDate(from)} påverkas inte.` + (next ? ` Ett annat schema tar över ${M.niceDate(next.from)} ${next.from.slice(0, 4)}.` : '')),
      h('div', { class: 'brush' },
        h('div', { class: 'row' }, h('span', { class: 'lbl' }, b.alt ? 'Udda veckor' : 'Fyll i med'), whoPick(b.erase ? [] : b.u, v => set(() => { b.erase = false; b.u = v; if (!v.length && !(b.alt && b.j.length)) b.u = [s.people[0]]; }), 'bu'),
          h('button', { type: 'button', class: 'who cx', 'data-k': 'erase', 'aria-pressed': String(b.erase), onclick: () => set(() => b.erase = !b.erase) }, 'Sudda'),
          h('label', { class: 'row' }, h('input', { type: 'checkbox', 'data-k': 'alt', checked: b.alt, onchange: e => set(() => { b.alt = e.target.checked; b.erase = false; if (b.alt) b.j = s.people.filter(p => !b.u.includes(p)).slice(0, 1); if (b.alt && !b.j.length) b.j = [s.people[0]]; if (!b.alt && !b.u.length) b.u = [s.people[0]]; }) }), 'Olika udda och jämna veckor')),
        b.alt ? h('div', { class: 'row' }, h('span', { class: 'lbl' }, 'Jämna veckor'), whoPick(b.erase ? [] : b.j, v => set(() => { b.erase = false; b.j = v; if (!v.length && !b.u.length) b.j = [s.people[0]]; }), 'bj')) : '',
        h('div', { class: 'head' }, h('p', { class: 'small soft' }, 'Klicka eller dra över rutorna. Klicka igen för att tömma en ruta.', ui.rooms ? '' : ' En ruta för röjning eller golv gäller alla rum.'), h('div', { class: 'push' }, roomSwitch())),
        dayBar(M.DAYS.map(d => h('th', { scope: 'col' }, d)))),
      cloth(M.DAYS.map(d => h('th', { scope: 'col' }, d)), act, (c, i) => {
        const cells = c.names.map(n => cellAt(n, i)), cell = cells[0];
        if (cells.some(x => x !== cell && !eq(x, cell))) {
          const t = cells.map((x, j) => `${roomOf(c.names[j])}: ${!x ? 'ingen' : M.same(x.u, x.j) ? names(x.u) : `${names(x.u)} udda, ${names(x.j)} jämna`}`).join(', ');
          return h('button', { type: 'button', class: 'cell many', 'data-k': c.name + i, 'aria-label': `${c.name}, ${M.DAYS_LONG[i]}: ${t}`, title: t + '. Klicka för att se rummen.', onclick: showRooms }, mixed(cells.map(x => x ? [...new Set([...x.u, ...x.j])] : [])));
        }
        const split = cell && !M.same(cell.u, cell.j);
        const label = !cell ? 'ingen' : split ? `udda veckor ${names(cell.u)}, jämna veckor ${names(cell.j)}` : names(cell.u);
        const lane = (who, v) => h('span', { class: 'lane', 'data-v': v }, who.length ? bits(who) : h('span', { class: 'gap' }));
        return h('button', { type: 'button', class: 'cell' + (split ? ' alt' : ''), 'data-k': c.name + i, 'data-c': c.names.join('\n'), 'data-i': i, 'aria-label': `${c.name}, ${M.DAYS_LONG[i]}: ${label}`, title: label,
          onpointerdown: e => { if (e.button) return; drag = { cell: eq(cell, paint()) ? null : paint(), seen: new Set() }; e.target.releasePointerCapture && e.target.closest('.cell').hasPointerCapture(e.pointerId) && e.target.closest('.cell').releasePointerCapture(e.pointerId); dragTo(c.names.join('\n'), i); },
          onclick: e => { if (!e.detail) put(c, [i], eq(cell, paint()) ? null : paint()); } },
          !cell ? '' : split ? [lane(cell.u, 'U'), lane(cell.j, 'J')] : bits(cell.u));
      }, c => h('div', { class: 'names' }, h('span', {}, c.name), h('button', { type: 'button', class: 'link fill', 'data-k': 'all' + c.name, 'aria-label': `Alla dagar: ${c.name}`, onclick: () => put(c, [0, 1, 2, 3, 4, 5, 6], paint()) }, 'alla')), 'draw'),
      Object.values(plan.cells).some(r => r.some(x => x && !M.same(x.u, x.j))) ? h('p', { class: 'small soft' }, 'U är udda veckor, J är jämna veckor.') : '',
      h('div', { class: 'head' }, h('div', { class: 'sum' }, h('strong', {}, 'En vanlig vecka'), s.people.map(p => h('span', { class: 'tag ' + color(p) }, h('i', { class: 'dot' }), `${p}: ${M.dur(t.people[p].min)}, ${M.num(t.people[p].n)} sysslor`))), h('div', { class: 'push noprint' }, link('Lägg till barn eller ändra sysslor', () => { ui.tab = 'installningar'; keep(); render(); }))),
      s.plans.length > 1 ? h('section', { class: 'form noprint' }, h('h2', {}, 'Schemaversioner'), h('ul', { class: 'list' }, s.plans.map((p, i) => h('li', {}, h('span', { class: 'grow' }, `Från ${M.niceDate(p.from)} ${p.from.slice(0, 4)}`), link('Visa', () => { ui.planFrom = p.from; ui.stamp = M.todayISO(); keep(); render(); }), i ? link('Ta bort', () => confirmBox('Ta bort schemaversionen?', `Schemat före ${M.niceDate(p.from)} fortsätter då att gälla. Statistiken räknas om.`, 'Ta bort', () => change(S => S.plans = S.plans.filter(x => x.from !== p.from)))) : '')))) : '',
      printed()
    ];
  }
  let drag = null;
  function dragTo(name, i) {
    const k = name + '\n' + i; if (!drag || drag.seen.has(k)) return;
    drag.seen.add(k); const cell = drag.cell;
    change(S => { const p = M.planFrom(S, currentFrom()); for (const n of name.split('\n')) M.setCell(p, n, i, cell); });
  }
  document.addEventListener('pointermove', e => { if (!drag) return; const el = document.elementFromPoint(e.clientX, e.clientY), c = el && el.closest('.draw .cell[data-c]'); if (c) dragTo(c.dataset.c, +c.dataset.i); });
  for (const ev of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(ev, () => drag = null);

  /* ---- engångssaker ---- */
  const byDate = (a, b) => (a.date || '9') < (b.date || '9') ? -1 : 1;
  const yearOf = d => d.slice(0, 4) !== M.todayISO().slice(0, 4) ? ' ' + d.slice(0, 4) : '';
  const big = s => s.replace(/^./, x => x.toUpperCase());
  function tick(t, on) {
    if (!on) return change(S => t.serie ? M.undoOnce(S, t) : t.done = '');
    if (!t.who.length || t.min == null) { render(); return taskDialog(t, true); }
    change(S => t.every ? M.finishOnce(S, t, M.todayISO(), F.taskFileName) : t.done = M.todayISO());
  }
  function taskList(list) {
    const today = M.todayISO();
    return h('ul', { class: 'list tasks' }, list.map(t => h('li', { onclick: e => { if (!e.target.closest('button, input')) taskDialog(t.live || t); } },
      t.live ? h('span', { class: 'nobox' }) : h('input', { type: 'checkbox', checked: !!t.done, 'data-k': 't' + t.file, 'aria-label': `Klar: ${t.title}`, onchange: e => tick(t, e.target.checked) }),
      h('div', { class: 'grow' }, h('button', { type: 'button', class: 'title', onclick: () => taskDialog(t.live || t) }, t.title),
        h('div', { class: 'small soft' }, [t.kind, S().places.length > 1 && t.place, t.min != null && M.dur(t.min), t.every && big(M.everyText(t.every))].filter(Boolean).join(', '))),
      t.done ? h('span', { class: 'small soft' }, `Klar ${M.niceDate(t.done)}${yearOf(t.done)}`) : t.date ? h('span', { class: 'small ' + (t.date < today ? 'late' : 'soft') }, (t.date < today ? 'Skulle varit klar ' : '') + M.niceDate(t.date) + yearOf(t.date)) : h('span', { class: 'small soft' }, 'Inget datum'),
      h('div', { class: 'row small' }, tags(t.who)),
      h('button', { type: 'button', class: 'link small noprint', 'aria-label': `Ändra ${t.title}`, onclick: () => taskDialog(t.live || t) }, 'Ändra'))));
  }
  function tasksView() {
    const s = S(); if (ui.place !== 'alla' && !s.places.includes(ui.place)) ui.place = 'alla';
    const list = s.tasks.filter(t => ui.place === 'alla' || t.place === ui.place), cal = ui.taskView === 'kalender';
    return [
      h('div', { class: 'head' }, h('h1', {}, 'Engångssaker'), h('div', { class: 'row noprint' }, btn('Lägg till', () => taskDialog(null), 'main'), seg('Vy', [['lista', 'Lista'], ['kalender', 'Kalender']], cal ? 'kalender' : 'lista', v => { ui.taskView = v; keep(); render(); }), printBtn('engångssaker')), s.places.length > 1 ? h('div', { class: 'push noprint' }, seg('Plats', [['alla', 'Alla platser'], ...s.places.map(p => [p, p])], ui.place, v => { ui.place = v; keep(); render(); })) : ''),
      h('p', { class: 'soft noprint' }, cal ? 'Klicka på en sak för att ändra den, eller på en dag för att lägga till något.' : 'Det som inte går på schema, även sådant som återkommer. Räknas i statistiken när du har bockat av det.'),
      ...(cal ? calendar(list) : listView(list)), printed()
    ];
  }
  function listView(list) {
    const todo = list.filter(t => !t.done).sort(byDate), done = list.filter(t => t.done).sort((a, b) => a.done < b.done ? 1 : -1);
    return [
      todo.length ? taskList(todo) : h('div', { class: 'empty' }, h('p', {}, 'Inget att göra just nu. Lägg till sådant som besiktning, barnkläder, presenter eller ett kalas att planera.')),
      done.length ? h('section', { class: 'form' }, h('h2', {}, 'Klart'), taskList(done)) : ''
    ];
  }
  let month = M.todayISO().slice(0, 7);
  function calendar(list) {
    const today = M.todayISO(), first = month + '-01', start = M.monday(first), move = n => { const m = +month.slice(0, 4) * 12 + +month.slice(5) - 1 + n; month = `${Math.floor(m / 12)}-${String(m % 12 + 1).padStart(2, '0')}`; render(); };
    let weeks = 4; while (M.addDays(start, weeks * 7).slice(0, 7) === month) weeks++;
    const end = M.addDays(start, weeks * 7 - 1), at = {}, put = (d, x) => { if (d >= start && d <= end) (at[d] || (at[d] = [])).push(x); };
    for (const t of list) { if (t.done || t.date) put(t.done || t.date, { t, st: t.done ? 'done' : t.date < today ? 'over' : 'todo' }); for (const d of M.coming(t, start, end)) put(d, { t, st: 'later' }); }
    const chip = ({ t, st, p }, d) => {
      if (p) return h('button', { type: 'button', class: 'chip care' + (d < today ? ' over' : ''), 'data-k': 'cal' + d + p.room + p.who, title: `Underhåll. ${planText(p)}, ${p.who.length ? names(p.who) : 'ingen vald'}`, onclick: () => goPlan(p) },
        h('span', { class: 'stripe' }, p.who.length ? p.who.map(x => h('i', { class: color(x) })) : h('i', {})), h('span', { class: 'txt' }, planText(p)));
      const what = { done: 'klar', over: 'skulle varit klar', todo: 'att göra', later: 'kommande gång' }[st];
      return h('button', { type: 'button', class: 'chip ' + st, 'data-k': 'cal' + d + t.file, title: `${t.title}, ${names(t.who) === 'Ingen' ? 'ingen vald' : names(t.who)}, ${what}`, 'aria-label': `${t.title}, ${names(t.who) === 'Ingen' ? 'ingen vald' : names(t.who)}, ${what}`, onclick: () => taskDialog(t) },
        h('span', { class: 'stripe' }, t.who.length ? t.who.map(p => h('i', { class: color(p) })) : h('i', {})), h('span', { class: 'txt' }, (st === 'done' ? '✓ ' : '') + t.title));
    };
    const day = d => h('td', { class: (d.slice(0, 7) !== month ? 'out ' : '') + (d === today ? 'today-cell' : ''), onclick: e => { if (!e.target.closest('button')) taskDialog(null, false, d); } },
      h('button', { type: 'button', class: 'num', 'data-k': 'day' + d, 'aria-label': `Lägg till ${M.niceDate(d)}`, onclick: () => taskDialog(null, false, d) }, +d.slice(8)), (at[d] || []).map(x => chip(x, d)));
    if (ui.place === 'alla') for (const p of carePlans(start, end)) put(p.date, { p });
    const loose = list.filter(t => !t.done && !t.date);
    return [
      h('div', { class: 'head' }, h('h2', { class: 'month' }, `${big(M.MONTHS[+month.slice(5) - 1])} ${month.slice(0, 4)}`), h('div', { class: 'row noprint' }, btn('Förra', () => move(-1), '', { 'data-k': 'mprev' }), btn('Nästa', () => move(1), '', { 'data-k': 'mnext' }), month !== today.slice(0, 7) && btn('Den här månaden', () => { month = today.slice(0, 7); render(); })),
        h('div', { class: 'sum small push' }, S().people.map(tag))),
      h('div', { class: 'calwrap' }, h('table', { class: 'cal' }, h('thead', {}, h('tr', {}, h('th', { class: 'wk', scope: 'col' }, 'v.'), M.DAYS.map(d => h('th', { scope: 'col' }, d)))),
        h('tbody', {}, Array.from({ length: weeks }, (_, w) => h('tr', {}, h('th', { class: 'wk', scope: 'row' }, M.week(M.addDays(start, w * 7)).w), [0, 1, 2, 3, 4, 5, 6].map(i => day(M.addDays(start, w * 7 + i)))))))),
      h('div', { class: 'legend small soft' }, h('span', {}, '✓ Klar'), h('span', {}, h('i', { class: 'mark skip' }), 'Kommande gång för något som återkommer')),
      loose.length ? h('section', { class: 'form' }, h('h2', {}, 'Utan datum'), taskList(loose)) : ''
    ];
  }
  const REPEAT = [['', 'Nej, bara en gång'], ['1 vecka', 'Varje vecka'], ['2 veckor', 'Varannan vecka'], ['1 månad', 'Varje månad'], ['2 månader', 'Varannan månad'], ['3 månader', 'Var 3:e månad'], ['6 månader', 'Var 6:e månad'], ['1 år', 'Varje år'], ['eget', 'Eget intervall']];
  function taskDialog(t, finish, date) {
    const s = S(), today = M.todayISO();
    const v = t ? { ...t } : { title: '', who: [], date: date || '', done: '', min: 30, kind: 'Övrigt', place: ui.place !== 'alla' ? ui.place : s.places[0], text: '', rest: [] };
    if (finish) { v.done = today; if (v.min == null) v.min = 30; }
    const kinds = [...new Set([...M.KINDS, v.kind])], places = [...new Set([...s.places, v.place])];
    let msg = finish ? 'Välj vem som gjorde det, så räknas det rätt.' : '', rep = v.every ? M.everyCode(v.every) : '', n = v.every ? v.every.n : 4, unit = v.every ? v.every.unit : 'månad';
    if (rep && !REPEAT.some(r => r[0] === rep)) rep = 'eget';
    const live = t && t.every, past = t && t.serie, oldDate = v.date;
    const getEvery = () => !rep ? null : rep === 'eget' ? M.parseEvery(`${n} ${unit}`) : M.parseEvery(rep);
    dialog(t ? 'Ändra engångssak' : 'Ny engångssak', (redraw, close) => [
      h('label', {}, 'Vad ska göras?', h('input', { type: 'text', value: v.title, maxlength: 120, oninput: e => v.title = e.target.value })),
      h('div', { class: 'field' }, v.done ? 'Vem gjorde det?' : 'Vem tar det?', whoPick(v.who, w => { v.who = w; redraw(); }, 'tw')),
      h('div', { class: 'pair' },
        h('label', {}, rep ? 'Nästa gång' : 'Senast', h('input', { type: 'date', value: v.date, onchange: e => v.date = e.target.value })),
        past ? h('p', { class: 'small soft' }, 'En avklarad gång av något som återkommer.') : h('label', {}, 'Upprepas', h('select', { 'data-k': 'rep', onchange: e => { rep = e.target.value; if (rep && !v.date) v.date = today; redraw(); } }, REPEAT.map(([k, x]) => opt(k, x, rep)))),
        rep === 'eget' ? h('div', { class: 'field' }, 'Intervall', h('div', { class: 'row' }, 'Var', h('input', { type: 'number', min: 1, max: 999, value: n, 'aria-label': 'Antal', oninput: e => n = e.target.value }), h('select', { 'aria-label': 'Enhet', onchange: e => unit = e.target.value }, [['dag', 'dag'], ['vecka', 'vecka'], ['månad', 'månad'], ['år', 'år']].map(([k, x]) => opt(k, x, unit))))) : '',
        h('label', {}, 'Slag', h('select', { onchange: e => v.kind = e.target.value }, kinds.map(k => opt(k, k, v.kind)))),
        h('label', {}, 'Plats', h('select', { onchange: e => v.place = e.target.value }, places.map(k => opt(k, k, v.place)))),
        h('label', {}, rep ? 'Minuter per gång' : 'Minuter totalt', h('input', { type: 'number', min: 0, max: 10000, value: v.min == null ? '' : v.min, oninput: e => v.min = e.target.value === '' ? null : Math.max(0, Math.round(+e.target.value)) }))),
      h('label', {}, 'Anteckningar', h('textarea', { rows: 3, value: v.text, oninput: e => v.text = e.target.value })),
      h('div', { class: 'row' }, h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!v.done, onchange: e => { v.done = e.target.checked ? today : ''; redraw(); } }), rep ? 'Klar den här gången' : 'Klar'), v.done ? h('input', { type: 'date', value: v.done, 'aria-label': 'Klar den', onchange: e => { if (e.target.value) v.done = e.target.value; } }) : '',
        live && !v.done ? link('Hoppa över den här gången', () => { close(); change(S => { const x = S.tasks.find(x => x.file === t.file); if (x) x.date = M.nextDate(x.date, x.every, x.date < today ? today : x.date); }); }) : ''),
      h('p', { class: 'err', role: 'alert' }, msg),
      h('div', { class: 'foot' }, btn('Spara', () => {
        const every = getEvery(), fail = m => { msg = m; redraw(); };
        v.title = v.title.replace(/\s+/g, ' ').trim();
        if (!v.title) return fail('Skriv vad som ska göras.');
        if (rep && !every) return fail('Skriv intervallet som ett heltal, minst 1.');
        if (rep && !v.date) return fail('Välj datum för nästa gång.');
        if (v.done && !v.who.length) return fail('Välj vem som gjorde det.');
        close(); change(S => {
          const old = t && S.tasks.find(x => x.file === t.file);
          if (old && old.serie && old.done && !v.done) return M.undoOnce(S, old);
          if (every) v.every = live && v.date === oldDate && live.unit === every.unit && live.day ? { ...every, day: live.day } : M.withDay(every, v.date); else delete v.every;
          v.file = old && old.title === v.title ? old.file : F.taskFileName(S, v.title, old);
          if (old) { S.tasks[S.tasks.indexOf(old)] = v; if (old.file !== v.file) S.tasks.forEach(x => { if (x.serie === old.file) x.serie = v.file; }); } else S.tasks.push(v);
          if (v.every && v.done) M.finishOnce(S, v, v.done, F.taskFileName);
        });
      }, 'main'), btn('Avbryt', close), t ? btn('Ta bort', () => confirmBox('Ta bort engångssaken?', live ? `”${t.title}” kommer inte tillbaka fler gånger. De gånger som är klara finns kvar i statistiken.` : `”${t.title}” försvinner ur listan och statistiken, och filen i mappen raderas.`, 'Ta bort', () => change(S => S.tasks = S.tasks.filter(x => x.file !== t.file))), 'push') : '')
    ]);
  }

  /* ---- underhåll ---- */
  const SHORT = { dirt: ['Rent', 'Lite', 'Smutsigt', 'Mycket'], order: ['I ordning', 'Lite', 'Stökigt', 'Mycket'] };
  const LONG = { dirt: M.DIRT, order: M.ORDER };
  const sel = new Set();
  let bar = {}, undo = null;
  const resetBar = () => bar = { who: [], date: M.todayISO(), what: 'allt', min: null, msg: '' };
  resetBar();
  function ago(d) {
    const n = M.daysBetween(d, M.todayISO());
    if (n <= 0) return 'i dag'; if (n === 1) return 'i går'; if (n < 14) return `för ${n} dagar sedan`; if (n < 84) return `för ${Math.floor(n / 7)} veckor sedan`;
    return n < 730 ? `för ${Math.round(n / 30.4)} månader sedan` : `för ${Math.floor(n / 365)} år sedan`;
  }
  /* Planerat underhåll, samlat per dag, rum och person. late: ta även med försenat om veckan är den som pågår. */
  function carePlans(from, to, late) {
    const out = [], today = M.todayISO();
    for (const c of S().care) if (c.plan && c.plan.date <= to && (c.plan.date >= from || late && from <= today && today <= to)) {
      const p = out.find(x => x.date === c.plan.date && x.room === c.room && M.same(x.who, c.plan.who));
      if (p) p.items.push(c); else out.push({ date: c.plan.date, room: c.room, who: c.plan.who, items: [c] });
    }
    return out.sort((a, b) => a.date < b.date ? -1 : 1);
  }
  const planText = p => `${p.room}: ${p.items.map(c => c.name).join(', ')}`;
  function goPlan(p) { sel.clear(); p.items.forEach(c => sel.add(M.careKey(c))); resetBar(); bar.who = p.who.slice(); ui.tab = 'underhall'; keep(); render(); }
  const planList = list => h('ul', { class: 'list tasks' }, list.map(p => h('li', { onclick: e => { if (!e.target.closest('button')) goPlan(p); } }, h('div', { class: 'grow' }, h('button', { type: 'button', class: 'title', onclick: () => goPlan(p) }, planText(p))), h('span', { class: 'small ' + (p.date < M.todayISO() ? 'late' : 'soft') }, M.niceDate(p.date)), h('div', { class: 'row small' }, tags(p.who)))));
  const findCare = c => S().care.find(x => M.careKey(x) === M.careKey(c));
  function scale(c, track, st) {
    if (!c[track]) return h('span', { class: 'soft' }, '');
    const cur = st[track], guess = track === 'dirt' && st.guess;
    return h('div', { class: 'rate' }, h('div', { class: 'levels', role: 'group', 'aria-label': `${track === 'dirt' ? 'Smuts' : 'Ordning'}: ${c.name}` }, SHORT[track].map((t, i) => h('button', { type: 'button', class: 'l' + i, title: LONG[track][i], 'aria-label': LONG[track][i], 'aria-pressed': String(i === cur), 'data-k': track + i + M.careKey(c), onclick: () => { undo = null; change(() => M.rate(findCare(c), track, i, M.todayISO())); } }, t))),
      h('span', { class: 'small soft' }, cur == null ? 'Inte bedömt än' : guess ? 'Appens gissning' : `Bedömt ${ago(c[track].at)}`));
  }
  const pickBox = (items, label, key) => { const n = items.filter(c => sel.has(M.careKey(c))).length, b = h('input', { type: 'checkbox', class: 'noprint', checked: n > 0 && n === items.length, 'aria-label': label, 'data-k': key, onchange: () => { undo = null; bar.min = null; items.forEach(c => n === items.length ? sel.delete(M.careKey(c)) : sel.add(M.careKey(c))); render(); } }); b.indeterminate = n > 0 && n < items.length; return b; };
  function careView() {
    const s = S(), today = M.todayISO(), keys = new Set(s.care.map(M.careKey));
    for (const k of sel) if (!keys.has(k)) sel.delete(k);
    const head = h('div', { class: 'head' }, h('h1', {}, 'Underhåll'), h('div', { class: 'row noprint' }, btn('Lägg till ytor', () => careDialog(null), 'main'), s.care.length ? printBtn('underhåll') : ''));
    if (!s.care.length) return [head, h('div', { class: 'empty' }, h('p', {}, 'Här håller du koll på det som behöver städas eller ordnas då och då, till exempel hyllor, lampor och förrådet. Välj ett rum, lägg till ytorna och bedöm sedan hur det ser ut. Sedan räknar appen ut när det börjar bli smutsigt igen.')), undoBar()];
    const groups = M.urgentRooms(s, today), rooms = M.careRooms(s), old = s.care.filter(c => c.order && c.order.level != null && c.order.level < 2 && M.daysBetween(c.order.at, today) > 42);
    const closed = new Set(ui.closed || []), flip = r => { closed.has(r) ? closed.delete(r) : closed.add(r); ui.closed = rooms.filter(x => closed.has(x)); keep(); render(); };
    const reason = ({ c, s: st }) => [st.dirt >= 2 && M.DIRT[st.dirt] + (st.guess ? ' (gissning)' : ''), st.order >= 2 && M.ORDER[st.order], c.last && `gjordes ${ago(c.last)}`, c.plan && `planerat ${M.niceDate(c.plan.date)}`].filter(Boolean).join(', ');
    const item = (x, sub) => h('li', { class: sub && 'subrow', onclick: e => { if (!e.target.closest('input')) e.currentTarget.querySelector('input').click(); } }, pickBox([x.c], `Välj ${x.c.room}: ${x.c.name}`, 'top' + M.careKey(x.c)), h('i', { class: 'sev l' + x.s.worst }), h('div', { class: 'grow' }, h('strong', {}, sub ? x.c.name : `${x.c.room}: ${x.c.name}`), h('div', { class: 'small soft' }, reason(x))), h('span', { class: 'small soft' }, M.dur(x.c.min)));
    const group = g => {
      if (g.list.length === 1) return item(g.list[0]);
      const isOpen = topOpen.has(g.room), go = () => { isOpen ? topOpen.delete(g.room) : topOpen.add(g.room); render(); };
      const what = [g.dirty && `${g.dirty} ${g.dirty === 1 ? 'smutsig' : 'smutsiga'}`, g.messy && `${g.messy} ${g.messy === 1 ? 'stökig' : 'stökiga'}`].filter(Boolean).join(', ');
      return [h('li', { onclick: e => { if (!e.target.closest('input, button')) go(); } }, pickBox(g.list.map(x => x.c), `Välj allt akut i ${g.room}`, 'topr' + g.room), h('i', { class: 'sev l' + g.worst }),
        h('div', { class: 'grow' }, h('strong', {}, g.room), h('div', { class: 'small soft' }, `${g.list.length === g.total ? 'Hela rummet' : `${g.list.length} av ${g.total} ytor`}: ${what}. Värst är ${g.list[0].c.name}.`)), h('span', { class: 'small soft' }, M.dur(g.min)),
        h('button', { type: 'button', class: 'fold noprint', 'data-k': 'topf' + g.room, 'aria-expanded': String(isOpen), onclick: go }, isOpen ? 'Dölj ytor' : 'Visa ytor')), isOpen && g.list.map(x => item(x, true))];
    };
    return [
      head,
      h('section', { class: 'form' }, h('h2', {}, 'Viktigast nu'),
        groups.length ? h('ul', { class: 'list tasks' }, groups.map(group)) : h('p', { class: 'empty' }, s.care.every(c => M.careState(c, today).fresh) ? 'Bedöm ytorna här nedanför, så visas det viktigaste här.' : 'Inget är smutsigt eller stökigt just nu.'),
        old.length ? h('p', { class: 'small soft' }, `Ordningen har inte bedömts på över sex veckor: ${old.slice(0, 5).map(c => `${c.room}: ${c.name}`).join('; ')}${old.length > 5 ? ` och ${old.length - 5} till` : ''}. Stämmer det fortfarande?`) : ''),
      h('div', { class: 'head' }, h('h2', {}, 'Alla rum'), h('p', { class: 'soft noprint' }, 'Klicka på hur det ser ut, så sparas det direkt.'),
        rooms.length > 1 ? h('div', { class: 'push noprint' }, link(closed.size < rooms.length ? 'Fäll ihop alla' : 'Öppna alla', () => { ui.closed = closed.size < rooms.length ? rooms.slice() : []; keep(); render(); }, { 'data-k': 'foldall' })) : ''),
      ...rooms.map(r => {
        const items = s.care.filter(c => c.room === r), hasD = items.some(c => c.dirt), hasO = items.some(c => c.order), shut = closed.has(r);
        const states = items.map(c => M.careState(c, today)), fresh = states.filter(x => x.fresh).length, bad = states.filter(x => x.worst >= 2), g = groups.find(x => x.room === r);
        const sum = [g ? items.length === 1 ? '1 yta, behöver göras' : `${bad.length} av ${items.length} ytor behöver göras` : fresh < items.length ? `${items.length} ${items.length === 1 ? 'yta' : 'ytor'}, inget akut` : '', fresh && `${fresh} inte ${fresh === 1 ? 'bedömd' : 'bedömda'}`].filter(Boolean).join(', ');
        const rateNew = track => { const n = items.filter(c => c[track] && c[track].level == null); return n.length > 1 && h('div', { class: 'row' }, h('span', { class: 'small' }, `${track === 'dirt' ? 'Smuts' : 'Ordning'} för ${n.length} obedömda:`), h('div', { class: 'levels', role: 'group' }, SHORT[track].map((t, i) => h('button', { type: 'button', class: 'l' + i, 'aria-label': `Alla obedömda: ${LONG[track][i]}`, 'data-k': 'all' + track + i + r, onclick: () => change(() => n.forEach(c => M.rate(findCare(c), track, i, M.todayISO()))) }, t)))); };
        const news = !shut && [rateNew('dirt'), rateNew('order')].filter(Boolean);
        return h('section', { class: 'room' }, h('div', { class: 'roomhead', onclick: e => { if (!e.target.closest('input, button')) flip(r); } }, pickBox(items, `Välj allt i ${r}`, 'room' + r), h('h3', {}, h('button', { type: 'button', class: 'fold', 'data-k': 'fold' + r, 'aria-expanded': String(!shut), onclick: () => flip(r) }, r)),
            h('span', { class: 'strip', role: 'img', 'aria-label': sum }, states.map(x => x.fresh && !x.worst ? -1 : x.worst).sort((a, b) => b - a).map(l => h('i', { class: l < 0 ? 'lnew' : 'l' + l }))), h('span', { class: 'small soft' }, sum),
            h('div', { class: 'row noprint push' }, link('Lägg till', () => careDialog(null, r), { 'aria-label': `Lägg till ytor i ${r}` }), link('Ändra alla', () => bulkDialog(r), { 'aria-label': `Ändra alla ytor i ${r}` }), link('Byt namn', () => roomDialog(r), { 'aria-label': `Byt namn på ${r}` }))),
          shut ? '' : h('div', { class: 'clothwrap' }, news && news.length ? h('div', { class: 'newbar noprint' }, news) : '', h('table', { class: 'care' }, h('thead', {}, h('tr', {}, h('th', { class: 'c1', scope: 'col' }, 'Yta'), h('th', { class: 'c2', scope: 'col' }, hasD ? 'Smuts' : ''), h('th', { class: 'c2', scope: 'col' }, hasO ? 'Ordning' : ''), h('th', { scope: 'col' }, 'Senast gjort'), h('th', { class: 'c3' }))),
            h('tbody', {}, items.map((c, i) => { const st = states[i]; return h('tr', { class: sel.has(M.careKey(c)) && 'on' }, h('th', { scope: 'row' }, h('label', { class: 'row pick' }, pickBox([c], `Välj ${c.name}`, 'sel' + M.careKey(c)), h('span', {}, c.name, h('span', { class: 'small soft' }, ` ${M.dur(c.min)}`)))), h('td', {}, scale(c, 'dirt', st)), h('td', {}, scale(c, 'order', st)),
              h('td', { class: 'small' }, c.last ? ago(c.last).replace(/^./, x => x.toUpperCase()) : h('span', { class: 'soft' }, '–'), c.plan ? h('div', { class: c.plan.date < today ? 'late' : 'soft' }, `Planerat ${M.niceDate(c.plan.date)}${c.plan.who.length ? ', ' + names(c.plan.who) : ''}`) : ''), h('td', { class: 'noprint' }, link('Ändra', () => editCare(c), { 'aria-label': `Ändra ${c.name}` }))); })))));
      }),
      logView(), printed(), sel.size ? careBar() : undoBar()
    ];
  }
  const topOpen = new Set();
  function undoBar() {
    if (!undo) return '';
    return h('div', { class: 'carebar noprint', role: 'status' }, h('span', {}, undo.text), btn('Ångra', () => { const u = undo; undo = null; change(S => { S.care = u.care; S.careLog = u.log; }); }), link('Stäng', () => { undo = null; render(); }));
  }
  function careBar() {
    const items = S().care.filter(c => sel.has(M.careKey(c))), today = M.todayISO(), both = items.some(c => c.dirt && c.order), sum = items.reduce((a, c) => a + c.min, 0);
    const act = (text, fn) => { const u = JSON.parse(JSON.stringify({ care: S().care, log: S().careLog })); u.text = text; sel.clear(); undo = u; const b = bar; resetBar(); change(S => fn(S, b)); };
    const fail = m => { bar.msg = m; render(); }, live = S => items.map(c => S.care.find(x => M.careKey(x) === M.careKey(c))).filter(Boolean), n = items.length === 1 ? items[0].name : `${items.length} ytor`;
    return h('div', { class: 'carebar noprint', role: 'region', 'aria-label': 'Valda ytor' },
      h('strong', {}, items.length === 1 ? `${items[0].room}: ${items[0].name}` : `${items.length} ytor valda`),
      whoPick(bar.who, w => { bar.who = w; bar.msg = ''; render(); }, 'cw'),
      h('input', { type: 'date', value: bar.date, 'aria-label': 'Datum', 'data-k': 'cdate', onchange: e => { if (e.target.value) bar.date = e.target.value; bar.msg = ''; } }),
      h('label', { class: 'row' }, h('input', { type: 'number', min: 0, max: 1440, value: bar.min == null ? sum : bar.min, 'aria-label': 'Minuter totalt', 'data-k': 'cmin', oninput: e => bar.min = e.target.value === '' ? null : Math.min(1440, Math.max(0, Math.round(+e.target.value))) }), 'min'),
      both ? seg('Gjort', [['allt', 'Städat och ordnat'], ['smuts', 'Bara städat'], ['ordning', 'Bara ordnat']], bar.what, v => { bar.what = v; render(); }) : '',
      h('div', { class: 'row push' },
        btn('Markera som gjort', () => {
          if (!bar.who.length) return fail('Välj vem som gjorde det.');
          if (bar.date > today) return fail('Datumet ligger framåt i tiden. Välj Planera in, eller ändra datumet.');
          act(`${n} markerat som gjort.`, (S, b) => M.careDone(S, live(S), b.who, b.date, both ? b.what : 'allt', b.min));
        }, 'main'),
        btn('Planera in', () => {
          if (bar.date < today) return fail('Datumet har redan varit. Välj ett datum framåt.');
          act(`${n} planerat till ${M.niceDate(bar.date)}. Det syns i kalendern.`, (S, b) => live(S).forEach(c => c.plan = { date: b.date, who: b.who.slice() }));
        }),
        items.some(c => c.plan) ? btn('Ta bort planering', () => act(`Planeringen för ${n} är borttagen.`, S => live(S).forEach(c => c.plan = null))) : '',
        link('Avmarkera', () => { sel.clear(); resetBar(); render(); })),
      h('p', { class: 'err', role: 'alert' }, bar.msg));
  }
  function logView() {
    const log = S().careLog.slice().sort((a, b) => a.date < b.date ? 1 : -1); if (!log.length) return '';
    return h('section', { class: 'form noprint' }, h('h2', {}, 'Senast gjort'), h('ul', { class: 'list' }, log.slice(0, 8).map(l => h('li', {}, h('div', { class: 'grow' }, `${l.room}: ${l.name}`), h('span', { class: 'small soft' }, `${M.niceDate(l.date)}${yearOf(l.date)}, ${M.dur(l.min)}`), h('div', { class: 'row small' }, tags(l.who)),
      h('span', { class: 'small' }, link('Ta bort', () => confirmBox('Ta bort ur statistiken?', `${l.room}: ${l.name}, ${M.niceDate(l.date)}. Bedömningen av ytan ändras inte.`, 'Ta bort', () => change(S => {
        const i = S.careLog.findIndex(x => x.date === l.date && x.room === l.room && x.name === l.name && M.same(x.who, l.who) && x.min === l.min); if (i < 0) return;
        S.careLog.splice(i, 1); const c = S.care.find(x => x.room === l.room && x.name === l.name);
        if (c && c.last === l.date) c.last = S.careLog.filter(x => x.room === l.room && x.name === l.name).map(x => x.date).sort().pop() || '';
      }))))))));
  }
  function roomDialog(r) {
    let v = r, msg = '';
    dialog(`Byt namn på ${r}`, (redraw, close) => [h('label', {}, 'Rummets namn', h('input', { type: 'text', value: v, maxlength: 60, oninput: e => v = e.target.value })), S().rooms.includes(r) ? h('p', { class: 'small soft' }, 'Namnet ändras även i schemat.') : '', h('p', { class: 'err', role: 'alert' }, msg),
      h('div', { class: 'foot' }, btn('Spara', () => { const n = M.cleanName(v); if (!n) { msg = 'Skriv ett namn.'; return redraw(); } if (M.taken([...S().rooms, ...M.careRooms(S())], n, r)) { msg = `Det finns redan ett rum som heter ${n}.`; return redraw(); } close(); change(S => M.renameRoom(S, r, n)); }, 'main'), btn('Avbryt', close))]);
  }
  /* En rad per yta med egna tider. Förslagen kommer från M.careGuess och går att ändra direkt. */
  function careTable(rows, redraw, rename) {
    return h('table', { class: 'caretable' }, h('thead', {}, h('tr', {}, ['Yta', 'Blir smutsigt', 'Kan bli stökigt', 'Minuter'].map(t => h('th', { scope: 'col' }, t)), rename ? '' : h('td', {}))),
      h('tbody', {}, rows.map((r, i) => h('tr', {},
        h('th', { scope: 'row' }, rename ? h('input', { type: 'text', value: r.name, maxlength: 60, 'aria-label': 'Yta', oninput: e => r.name = e.target.value }) : r.name),
        h('td', {}, h('div', { class: 'row tight' }, h('input', { type: 'checkbox', checked: r.dirt, 'aria-label': `${r.name} blir smutsigt`, 'data-k': 'rd' + i, onchange: e => { r.dirt = e.target.checked; redraw(); } }), r.dirt ? ['på', h('input', { type: 'number', min: 1, max: 520, value: r.weeks, 'aria-label': `Veckor för ${r.name}`, 'data-k': 'rw' + i, oninput: e => r.weeks = e.target.value }), 'veckor'] : '')),
        h('td', {}, h('input', { type: 'checkbox', checked: r.order, 'aria-label': `${r.name} kan bli stökigt`, 'data-k': 'ro' + i, onchange: e => { r.order = e.target.checked; } })),
        h('td', {}, h('input', { type: 'number', min: 0, max: 1440, value: r.min, 'aria-label': `Minuter för ${r.name}`, 'data-k': 'rm' + i, oninput: e => r.min = e.target.value })),
        rename ? '' : h('td', {}, link('Ta bort', () => { rows.splice(i, 1); redraw(); }, { 'aria-label': `Ta bort ${r.name}` }))))));
  }
  function careError(rows) {
    for (const r of rows) {
      if (!r.dirt && !r.order) return `${r.name}: välj om ytan blir smutsig, stökig eller båda.`;
      const w = +r.weeks, m = +r.min;
      if (r.dirt && !(Number.isInteger(w) && w >= 1 && w <= 520)) return `${r.name}: skriv antal veckor som ett heltal, minst 1.`;
      if (r.min === '' || !(Number.isInteger(m) && m >= 0 && m <= 1440)) return `${r.name}: skriv minuterna som ett heltal.`;
    }
    return '';
  }
  /* För över raden till ytan. Bedömningar som redan finns behålls. */
  function applyCare(x, r) {
    x.min = +r.min;
    x.dirt = !r.dirt ? null : x.dirt ? { ...x.dirt, weeks: +r.weeks } : { weeks: +r.weeks, level: null, at: '' };
    x.order = !r.order ? null : x.order || { level: null, at: '' };
  }
  const wide = on => $('dlg').classList.toggle('wide', on);
  function careDialog(_, room) {
    const s = S(), rooms = [...new Set([...s.rooms, ...M.careRooms(s)])];
    for (const r of ['Kök', 'Badrum', 'Förråd']) if (!M.taken(rooms, r)) rooms.push(r);
    const v = { room: room || rooms[0], newRoom: '', text: '', rows: [] }; let msg = '';
    const roomName = () => { const n = v.room === '+' ? M.cleanName(v.newRoom) : v.room; return rooms.find(x => x.toLowerCase() === n.toLowerCase()) || n; };
    const exists = n => s.care.some(y => y.room === roomName() && y.name.toLowerCase() === n.toLowerCase());
    const addRow = n => { if (n && !exists(n) && !M.taken(v.rows.map(r => r.name), n)) v.rows.push({ name: n, ...M.careGuess(n, roomName()) }); };
    const takeText = () => { v.text.split(/[,\n]/).map(M.cleanName).forEach(addRow); v.text = ''; };
    dialog('Lägg till ytor', (redraw, close) => [
      h('div', { class: 'pair' }, h('label', {}, 'Rum', h('select', { 'data-k': 'croom', onchange: e => { v.room = e.target.value; redraw(); } }, rooms.map(x => opt(x, x, v.room)), opt('+', 'Nytt rum', v.room))), v.room === '+' ? h('label', {}, 'Rummets namn', h('input', { type: 'text', value: v.newRoom, maxlength: 60, oninput: e => v.newRoom = e.target.value })) : ''),
      h('div', { class: 'field' }, 'Välj ytor', h('div', { class: 'row tight' }, M.IDEAS.filter(x => !exists(x)).map(x => { const on = v.rows.some(r => r.name === x); return h('button', { type: 'button', class: 'pickchip', 'aria-pressed': String(on), onclick: () => { if (on) v.rows = v.rows.filter(r => r.name !== x); else addRow(x); redraw(); } }, x); }))),
      h('form', { class: 'row', onsubmit: e => { e.preventDefault(); takeText(); redraw(); const i = document.querySelector('#dlg [data-k=ctext]'); if (i) i.focus(); } }, h('input', { type: 'text', class: 'long', value: v.text, maxlength: 400, placeholder: 'Egen yta, till exempel Tv-bänken', 'aria-label': 'Egen yta', 'data-k': 'ctext', oninput: e => v.text = e.target.value }), h('button', { class: 'btn' }, 'Lägg i listan')),
      v.rows.length ? [careTable(v.rows, redraw), h('p', { class: 'small soft' }, 'Tiderna är förslag. Hur smutsigt eller stökigt det är bedömer du sedan direkt på sidan.')] : '',
      h('p', { class: 'err', role: 'alert' }, msg),
      h('div', { class: 'foot' }, btn(v.rows.length > 1 ? `Spara ${v.rows.length} ytor` : 'Spara', () => {
        const fail = m => { msg = m; redraw(); }, rm = roomName();
        if (!rm) return fail('Skriv vad rummet heter.');
        takeText(); v.rows = v.rows.filter(r => !exists(r.name));
        if (!v.rows.length) return fail('Välj eller skriv minst en yta som inte redan finns i rummet.');
        const e = careError(v.rows); if (e) return fail(e);
        close(); undo = null; if (ui.closed) { ui.closed = ui.closed.filter(x => x !== rm); keep(); }
        change(S => v.rows.forEach(r => { const x = { room: rm, name: r.name, min: 0, last: '', dirt: null, order: null, plan: null }; applyCare(x, r); S.care.push(x); }));
      }, 'main'), btn('Avbryt', close))
    ]); wide(true);
  }
  function bulkDialog(room) {
    const items = S().care.filter(c => c.room === room), rows = items.map(c => ({ key: M.careKey(c), name: c.name, dirt: !!c.dirt, order: !!c.order, weeks: c.dirt ? c.dirt.weeks : M.careGuess(c.name, room).weeks, min: c.min })); let msg = '';
    dialog(`Ändra ytor i ${room}`, (redraw, close) => [
      h('div', { class: 'row' }, btn('Fyll i förslag', () => { rows.forEach(r => Object.assign(r, M.careGuess(r.name, room))); redraw(); }), h('span', { class: 'small soft' }, 'Sätter rimliga tider, och stökigt bara för sådant som hyllor, skåp och lådor.')),
      careTable(rows, redraw, true), h('p', { class: 'small soft' }, 'Bedömningar du redan har gjort ligger kvar. Tar du bort bocken för stökigt försvinner bedömningen av ordningen för den ytan.'), h('p', { class: 'err', role: 'alert' }, msg),
      h('div', { class: 'foot' }, btn('Spara', () => {
        const fail = m => { msg = m; redraw(); }; rows.forEach(r => r.name = M.cleanName(r.name));
        if (rows.some(r => !r.name)) return fail('Alla ytor måste ha ett namn.');
        const dup = rows.find((r, i) => M.taken(rows.slice(0, i).map(x => x.name), r.name)); if (dup) return fail(`${dup.name} finns två gånger.`);
        const e = careError(rows); if (e) return fail(e);
        close(); undo = null; change(S => {
          const pairs = rows.map(r => [S.care.find(c => M.careKey(c) === r.key), r]).filter(p => p[0]), logs = S.careLog.filter(l => l.room === room).map(l => [l, pairs.find(p => p[0].name === l.name)]);
          for (const [l, p] of logs) if (p) l.name = p[1].name;
          for (const [x, r] of pairs) { x.name = r.name; applyCare(x, r); }
        });
      }, 'main'), btn('Avbryt', close))
    ]); wide(true);
  }
  function editCare(c) {
    const s = S(), today = M.todayISO(), rooms = [...new Set([...s.rooms, ...M.careRooms(s)])], row = { name: c.name, dirt: !!c.dirt, order: !!c.order, weeks: c.dirt ? c.dirt.weeks : M.careGuess(c.name, c.room).weeks, min: c.min };
    let rm = c.room, last = c.last, msg = '';
    dialog(`Ändra ${c.name}`, (redraw, close) => [
      careTable([row], redraw, true),
      h('div', { class: 'pair' }, h('label', {}, 'Rum', h('select', { onchange: e => rm = e.target.value }, rooms.map(x => opt(x, x, rm)))), h('label', {}, 'Gjordes senast', h('input', { type: 'date', value: last, 'data-k': 'clast', onchange: e => last = e.target.value }))),
      h('p', { class: 'err', role: 'alert' }, msg),
      h('div', { class: 'foot' }, btn('Spara', () => {
        const fail = m => { msg = m; redraw(); }; row.name = M.cleanName(row.name);
        if (!row.name) return fail('Skriv vad ytan heter.');
        if (S().care.some(x => x.room === rm && x.name.toLowerCase() === row.name.toLowerCase() && M.careKey(x) !== M.careKey(c))) return fail(`${row.name} finns redan i ${rm}.`);
        const e = careError([row]); if (e) return fail(e);
        if (last > today) return fail('Datumet för senast gjort ligger framåt i tiden.');
        close(); undo = null; change(S => { const x = S.care.find(x => M.careKey(x) === M.careKey(c)); if (!x) return; M.renameCare(S, x, row.name, rm); applyCare(x, row); if (last && last !== c.last && x.dirt) { x.dirt.level = 0; x.dirt.at = last; } x.last = last; });
      }, 'main'), btn('Avbryt', close), btn('Ta bort', () => confirmBox(`Ta bort ${c.name}?`, 'Ytan försvinner härifrån. Det som redan är gjort finns kvar i statistiken.', 'Ta bort', () => change(S => S.care = S.care.filter(x => M.careKey(x) !== M.careKey(c)))), 'push'))
    ]); wide(true);
  }

  /* ---- statistik ---- */
  function statsView() {
    const s = S(), today = M.todayISO(), first = [...(s.plans[0] ? [s.plans[0].from] : []), ...Object.keys(s.dev), ...s.tasks.filter(t => t.done).map(t => t.done), ...s.careLog.map(l => l.date)].sort()[0] || today;
    const P = { plan: 'En vanlig vecka', vecka: 'Den här veckan', manad: 'Den här månaden', fyra: 'Senaste fyra veckorna', allt: 'Sedan start', eget: 'Egen period' };
    if (!P[ui.period]) ui.period = 'plan';
    let from = { vecka: M.monday(today), manad: today.slice(0, 8) + '01', fyra: M.addDays(today, -27), allt: first }[ui.period], to = today;
    if (ui.period === 'eget') { if (!M.isDate(ui.from)) ui.from = first; if (!M.isDate(ui.to)) ui.to = today; from = ui.from; to = ui.to; }
    if (to > today) to = today;
    const typical = ui.period === 'plan', only = !typical && { engang: 'task', underhall: 'care' }[ui.scope];
    let list = typical ? M.typicalWeek(s, M.planAt(s, ui.stamp === today && ui.planFrom > today ? ui.planFrom : today) || s.plans[0]) : from <= to ? M.entries(s, from, to) : [];
    if (!typical && ui.scope !== 'allt') list = list.filter(e => e.type === (only || 'chore'));
    if (ui.view !== 'alla' && !s.people.includes(ui.view)) ui.view = 'alla';
    const t = M.totals(s, list, !ui.rooms), unit = ui.unit, people = ui.view === 'alla' ? s.people : [ui.view];
    const rows = [...t.rows.values()].filter(r => people.some(p => r.people[p].n));
    const show = { min: unit !== 'antal', n: unit !== 'tid' };
    const up = f => { f(); keep(); render(); };
    const gone = [[t.changed, 'bytte person'], [t.extra, 'gjordes utöver planen'], [t.skipped, 'blev inte av']].filter(x => x[0]).map(x => `${x[0]} ${x[1]}`).join(', ');
    return [
      h('div', { class: 'head' }, h('h1', {}, 'Statistik'), h('span', { class: 'onlyprint soft' }, [P[ui.period], ui.view !== 'alla' && `bara ${ui.view}`, !typical && ui.scope !== 'allt' && ({ engang: 'bara engångssaker', underhall: 'bara underhåll' }[ui.scope] || 'bara vardagssysslor')].filter(Boolean).join(', ')), h('select', { class: 'noprint', 'aria-label': 'Period', 'data-k': 'period', onchange: e => up(() => { ui.period = e.target.value; open.clear(); }) }, Object.entries(P).map(([k, v]) => opt(k, v, ui.period))),
        ui.period === 'eget' ? h('div', { class: 'row noprint' }, h('input', { type: 'date', value: ui.from, 'aria-label': 'Från', 'data-k': 'sf', onchange: e => up(() => ui.from = e.target.value) }), 'till', h('input', { type: 'date', value: ui.to, 'aria-label': 'Till', 'data-k': 'st', onchange: e => up(() => ui.to = e.target.value) })) : '',
        h('div', { class: 'row push noprint' }, only ? '' : roomSwitch(), seg('Mät', [['tid', 'Tid'], ['antal', 'Antal'], ['bada', 'Båda']], unit, v => up(() => ui.unit = v)), seg('Person', [['alla', 'Jämför'], ...s.people.map(p => [p, p])], ui.view, v => up(() => ui.view = v)), printBtn('statistik'))),
      h('div', { class: 'head' }, h('p', { class: 'soft' }, typical ? 'Så fördelas en vecka enligt schemat som gäller nu, utan engångssaker och underhåll.' : from > to ? 'Perioden har inte börjat än.' : `${M.niceDate(from)} ${from.slice(0, 4)} till och med ${to === today ? 'i dag' : M.niceDate(to) + ' ' + to.slice(0, 4)}. ${only ? (only === 'care' ? 'Underhåll' : 'Engångssaker') + ' räknas när det är markerat som gjort.' : 'Planen räknas som gjord om inget annat är noterat.'}`),
        h('div', { class: 'push noprint' }, seg('Omfattning', [['allt', 'Allt'], ['vardag', 'Vardagssysslor'], ['engang', 'Engångssaker'], ['underhall', 'Underhåll']], typical ? 'vardag' : ui.scope, v => up(() => { ui.scope = v; if (typical && v !== 'vardag') ui.period = 'allt'; open.clear(); })))),
      !rows.length ? h('div', { class: 'empty' }, h('p', {}, typical ? 'Schemat är tomt än. Fyll i det under Grundschema, så syns fördelningen här.' : only ? (only === 'care' ? 'Inget underhåll' : 'Inga engångssaker') + ' är gjort under den här perioden.' : 'Det finns inget att räkna för det här urvalet.')) : [
        h('section', { class: 'panel' }, h('div', { class: 'splits' + (unit === 'bada' ? ' two' : '') }, show.min && splitBar(t, 'min', 'Tid', M.dur), show.n && splitBar(t, 'n', only ? (only === 'care' ? 'Antal ytor' : 'Antal engångssaker') : 'Antal sysslor', M.num)), gone ? h('p', { class: 'small soft', style: { 'margin-top': '1rem' } }, `Avvikelser: ${gone}.`) : ''),
        h('section', { class: 'panel' }, balance(s, rows, people, show, typical, only))
      ],
      printed()
    ].flat();
  }
  function splitBar(t, k, title, fmt) {
    const ps = S().people, sum = ps.reduce((a, p) => a + t.people[p][k], 0) || 1, vals = ps.map(p => t.people[p][k]);
    const diff = Math.max(...vals) - Math.min(...vals);
    return h('div', {}, h('h2', {}, title), h('div', { class: 'split' },
      h('div', { class: 'ends' }, ps.map(p => h('div', { class: color(p) }, h('span', { class: 'tag' }, h('i', { class: 'dot' }), p), h('br'), h('b', {}, fmt(t.people[p][k])), h('span', { class: 'soft' }, ` ${Math.round(100 * t.people[p][k] / sum)} %`)))),
      h('div', { class: 'bar', 'aria-hidden': 'true' }, ps.filter(p => t.people[p][k]).map(p => h('i', { class: color(p), title: `${p}: ${fmt(t.people[p][k])}`, style: { flex: t.people[p][k] + ' 1 0' } }))),
      h('p', { class: 'small soft' }, ps.length > 1 ? (diff < .05 ? 'Lika fördelat' : `Skillnad: ${fmt(diff)}`) : '')));
  }
  function balance(s, rows, people, show, typical, only) {
    const fly = people.length === 2, max = k => Math.max(...rows.flatMap(r => people.map(p => r.people[p][k]))) || 1, mm = max('min'), mn = max('n');
    const bars = (r, p) => [show.min && ['min', mm, M.dur, ''], show.n && ['n', mn, M.num, ' n']].filter(Boolean).map(([k, m, f, c]) => {
      const v = r.people[p][k], txt = f(v) + (k === 'n' && show.min ? ' ggr' : '');
      return h('div', { class: 'b' + c, title: `${p}, ${r.name}: ${txt}` }, v ? h('i', { style: { width: `calc((100% - 5.5rem) * ${v / m})` } }) : '', h('span', { class: v ? '' : 'soft' }, v ? txt : '–'));
    });
    const room = (e, r) => e.name !== r.name ? ', ' + roomOf(e.name).toLowerCase() : '';
    const cell = (r, p, cls) => h('td', { class: color(p) + ' ' + (cls || '') }, bars(r, p));
    const line = r => {
      const isOpen = open.has(r.key);
      const name = h('th', { scope: 'row', class: 'mid' }, h('button', { type: 'button', 'data-k': 'r' + r.key, 'aria-expanded': String(isOpen), title: 'Visa tillfällen', onclick: () => { isOpen ? open.delete(r.key) : open.add(r.key); render(); } }, only === 'care' ? r.name.slice(r.cat.length + 2) : r.name));
      const det = isOpen && h('tr', {}, h('td', { colspan: people.length + 1 }, h('ul', { class: 'detail small' }, r.list.filter(e => people.some(p => e.who.includes(p))).map(e => h('li', {}, typical ? `${M.DAYS_LONG[e.day]}${e.parity ? ', ' + e.parity : ''}${room(e, r)}: ${names(e.who)}` : `${M.DAYS[M.dow(e.date)]} ${M.shortDate(e.date)}${room(e, r)}: ${names(e.who)}, ${M.dur(e.min)}${e.note ? ', ' + e.note : ''}`)))));
      return [h('tr', {}, fly ? [cell(r, people[0], 'left'), name, cell(r, people[1])] : [name, people.map(p => cell(r, p))]), det];
    };
    const groups = (only ? [...new Set([...(only === 'task' ? M.KINDS : []), ...rows.map(r => r.cat)])].map(k => [k, rows.filter(r => r.cat === k)]) : [...M.CATS.map(c => [c, rows.filter(r => r.type === 'chore' && r.cat === c)]), ['Engångssaker', rows.filter(r => r.type === 'task')], ['Underhåll', rows.filter(r => r.type === 'care')]]).filter(g => g[1].length);
    const weight = r => people.reduce((a, p) => a + r.people[p][show.min ? 'min' : 'n'], 0);
    const hp = (p, c) => h('th', { scope: 'col', class: c }, tag(p)), hs = h('th', { scope: 'col', class: 'mid' }, 'Syssla');
    return h('table', { class: 'bal' + (fly ? ' fly' : '') }, h('thead', {}, h('tr', {}, fly ? [hp(people[0], 'left'), hs, hp(people[1])] : [hs, people.map(p => hp(p))])),
      h('tbody', {}, groups.map(([c, rs]) => [h('tr', { class: 'cat' }, h('th', { colspan: people.length + 1, scope: 'rowgroup' }, c)), rs.sort((a, b) => weight(b) - weight(a)).map(line)])));
  }

  /* ---- inställningar ---- */
  function settingsView() {
    const s = S();
    const art = w => (w === 'rum' || w === 'barn' ? 'ett ' : 'en ') + w;
    const rename = (list, old, fn, what) => e => {
      const n = M.cleanName(e.target.value);
      if (n === old) return render();
      if (!n || M.taken(list, n, old)) { render(); return alertBox('Namnet går inte att använda', n ? `Det finns redan ${art(what)} som heter ${n}.` : 'Namnet får inte vara tomt.'); }
      change(S => fn(S, old, n));
    };
    const adder = (label, ph, list, what, fn, extra) => {
      const i = h('input', { type: 'text', placeholder: ph, 'aria-label': label, 'data-k': 'add' + what });
      return h('form', { class: 'row', onsubmit: e => { e.preventDefault(); const n = M.cleanName(i.value); if (!n) return i.focus(); if (M.taken(list, n)) return alertBox('Finns redan', `Det finns redan ${art(what)} som heter ${n}.`); change(S => fn(S, n)); } }, i, extra, h('button', { class: 'btn' }, label));
    };
    const cat = h('select', { 'aria-label': 'Område' }, M.CATS.map(c => opt(c, c, 'Städning'))), min = h('input', { type: 'number', min: 0, max: 1440, value: 20, 'aria-label': 'Minuter' }), per = h('input', { type: 'checkbox' });
    const groups = M.groups(s), roomCat = g => (s.chores.find(c => c.group === g) || {}).cat;
    const act = s.chores.filter(c => !c.off);
    return [h('h1', {}, 'Inställningar'), h('div', { class: 'settings' },
      h('section', { class: 'panel' }, h('h2', {}, 'Mapp i Obsidian'),
        h('p', {}, St.supported ? 'Appen sparar allt som markdownfiler i mappen du väljer, och läser in det du ändrar där. Välj mappen data i Familjesysslor, inte hela valvet.' : 'Den här webbläsaren kan inte skriva i mappar. Öppna appen i Chrome eller Edge.'),
        St.supported ? h('div', { class: 'row' }, St.folder ? h('strong', {}, `Vald mapp: ${St.folder}`) : '', btn(St.folder ? 'Byt mapp' : 'Välj mapp', guard(St.pick), St.folder ? '' : 'main'), St.status === 'ok' ? btn('Läs in igen', () => St.sync()) : '') : ''),
      h('section', { class: 'panel' }, h('h2', {}, 'Vuxna'),
        s.people.map(p => h('div', { class: 'row ' + color(p) }, h('i', { class: 'dot' }), h('input', { type: 'text', value: p, 'aria-label': 'Namn', 'data-k': 'p' + p, onchange: rename(s.people, p, M.renamePerson, 'person') }), s.people.length > 1 && !M.personUsed(s, p) ? link('Ta bort', () => change(S => S.people = S.people.filter(x => x !== p))) : '')),
        s.people.length < 6 ? adder('Lägg till vuxen', 'Namn', s.people, 'person', (S, n) => S.people.push(n)) : ''),
      h('section', { class: 'panel' }, h('h2', {}, 'Barn'), h('p', { class: 'soft' }, 'Varje barn får en egen rad för nattning längst ner i schemat, där du väljer vem som nattar vilken dag.'),
        s.kids.map(k => h('div', { class: 'row' }, h('input', { type: 'text', value: k, 'aria-label': 'Barnets namn', 'data-k': 'b' + k, onchange: rename([...s.kids, ...s.chores.filter(c => c.name.startsWith('Natta ')).map(c => c.name.slice(6)).filter(n => !s.kids.includes(n))], k, M.renameKid, 'barn') }),
          link('Ta bort', () => confirmBox(`Ta bort ${k}?`, 'Nattningen försvinner ur schemat från och med i dag. Det som redan är gjort finns kvar i statistiken.', 'Ta bort', () => change(S => M.removeKid(S, k, M.todayISO())))))),
        adder('Lägg till barn', 'Barnets namn', s.kids, 'barn', M.addKid)),
      h('section', { class: 'panel' }, h('h2', {}, 'Sysslor i schemat'), h('p', { class: 'soft' }, 'Minuterna är ungefärliga förslag. Ändrar du dem räknas även tidigare veckor om.'),
        h('table', { class: 'edit' }, h('thead', {}, h('tr', {}, ['Syssla', 'Område', 'Minuter'].map(t => h('th', { scope: 'col' }, t)), h('td', {}))), h('tbody', {}, act.map(c => h('tr', {},
          h('td', {}, c.group || M.kidOf(s, c.name) ? c.name : h('input', { type: 'text', value: c.name, 'aria-label': 'Syssla', 'data-k': 'c' + c.name, onchange: rename([...s.chores.map(x => x.name), ...groups], c.name, M.renameChore, 'syssla') })),
          h('td', {}, h('select', { 'aria-label': `Område för ${c.name}`, 'data-k': 'k' + c.name, onchange: e => change(() => c.cat = e.target.value) }, M.CATS.map(k => opt(k, k, c.cat)))),
          h('td', {}, h('input', { type: 'number', min: 0, max: 1440, value: c.min, 'aria-label': `Minuter för ${c.name}`, 'data-k': 'm' + c.name, onchange: e => change(() => c.min = Math.min(1440, Math.max(0, Math.round(+e.target.value || 0)))) })),
          h('td', {}, M.kidOf(s, c.name) ? '' : link('Ta bort', () => confirmBox(`Ta bort ${c.name}?`, 'Sysslan försvinner ur schemat från och med i dag. Det som redan är gjort finns kvar i statistiken.', 'Ta bort', () => change(S => M.removeChore(S, c.name, M.todayISO()))))))))),
        adder('Lägg till syssla', 'Till exempel Vattna blommor', [...act.map(c => c.name), ...groups], 'syssla', (S, n) => {
          if (per.checked) { for (const r of S.rooms) M.addRoomChore(S, n, r, currentFrom(), cat.value, Math.max(0, Math.round(+min.value || 0))); return; }
          const old = S.chores.find(c => c.name.toLowerCase() === n.toLowerCase()), v = { cat: cat.value, min: Math.max(0, Math.round(+min.value || 0)), off: false };
          if (old) Object.assign(old, v); else S.chores.push({ name: n, ...v });
        }, [cat, min, h('label', { class: 'row' }, per, 'Rum för rum')])),
      h('section', { class: 'panel' }, h('h2', {}, 'Rum'), h('p', { class: 'soft' }, `Bocka i vad som ska finnas med för varje rum. Varje rum räknas som en egen syssla. Ett nytt rum får samma schema som de andra rummen från och med ${M.niceDate(currentFrom())}.`),
        h('table', { class: 'edit rooms' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Rum'), groups.map(g => h('th', { scope: 'col' }, g)), h('td', {}))), h('tbody', {}, s.rooms.map(r => h('tr', {},
          h('td', {}, h('input', { type: 'text', value: r, 'aria-label': 'Rum', 'data-k': 'r' + r, onchange: rename([...new Set([...s.rooms, ...M.careRooms(s)])], r, M.renameRoom, 'rum') })),
          groups.map(g => { const c = s.chores.find(x => x.group === g && x.room === r && !x.off); return h('td', {}, h('input', { type: 'checkbox', checked: !!c, 'aria-label': `${g}: ${r}`, 'data-k': 'g' + g + r, onchange: () => change(S => c ? M.removeChore(S, c.name, M.todayISO()) : M.addRoomChore(S, g, r, currentFrom(), roomCat(g))) })); }),
          h('td', {}, s.chores.some(c => c.room === r) ? '' : link('Ta bort', () => change(S => S.rooms = S.rooms.filter(x => x !== r))))))) ),
        adder('Lägg till rum', 'Till exempel Kök', s.rooms, 'rum', (S, n) => S.rooms.push(n))),
      h('section', { class: 'panel' }, h('h2', {}, 'Platser'), h('p', { class: 'soft' }, 'Används för engångssaker, till exempel om ni har ett andra hus att ta hand om.'),
        s.places.map(p => h('div', { class: 'row' }, h('input', { type: 'text', value: p, 'aria-label': 'Plats', 'data-k': 'l' + p, onchange: rename(s.places, p, (S, a, b) => { S.places = S.places.map(x => x === a ? b : x); S.tasks.forEach(t => { if (t.place === a) t.place = b; }); }, 'plats') }), s.places.length > 1 && !s.tasks.some(t => t.place === p) ? link('Ta bort', () => change(S => S.places = S.places.filter(x => x !== p))) : '')),
        adder('Lägg till plats', 'Till exempel Stugan', s.places, 'plats', (S, n) => S.places.push(n))))];
  }

  /* ---- start ---- */
  St.init(what => { if (what === 'data' && $('dlg').open) $('dlg').close(); if (what === 'data') render(); else drawTop(); }).then(render);
  render();
  setInterval(() => { const t = M.todayISO(); if (t !== lastDay) { if (monday === M.monday(lastDay)) monday = M.monday(t); lastDay = t; if (S()) St.sync(); render(); } }, 60000);
})();
