/* Modellen: datum, schema, avvikelser och statistik. Ingen kod här rör skärmen eller filer. */
(function (root) {
  'use strict';
  const DAYS = ['mån', 'tis', 'ons', 'tor', 'fre', 'lör', 'sön'];
  const DAYS_LONG = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'];
  const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
  const CATS = ['Barnen', 'Mat', 'Tvätt', 'Städning', 'Övrigt', 'Nattning'];
  const KINDS = ['Bilen', 'Barnkläder', 'Presenter', 'Fester och kalas', 'Hus och hem', 'Ärenden', 'Övrigt'];
  const DEFAULT_CHORES = [
    ['Lämna barnen', 'Barnen', 30], ['Hämta barnen', 'Barnen', 30],
    ['Laga frukost', 'Mat', 15], ['Röja upp efter frukost', 'Mat', 10],
    ['Laga lunch', 'Mat', 30], ['Röja upp efter lunch', 'Mat', 15],
    ['Laga middag', 'Mat', 45], ['Röja upp efter middag', 'Mat', 20], ['Handla mat', 'Mat', 45],
    ['Tvätta', 'Tvätt', 20], ['Vika tvätten', 'Tvätt', 20],
    ['Röja upp', 'Städning', 20], ['Städa golv', 'Städning', 40], ['Städa badrum', 'Städning', 30],
    ['Ta ut soporna', 'Övrigt', 10]
  ];
  /* Sysslor som görs rum för rum. Varje rum är en egen syssla, ”Röja upp: Hall”, och räknas för sig. */
  const VERSION = 4;
  const ROOMS = ['Vardagsrum', 'Sovrum', 'Barnens rum', 'Hall'];
  const ROOM_MIN = { 'Röja upp': { 'Vardagsrum': 10, 'Sovrum': 5, 'Barnens rum': 10, 'Hall': 5 }, 'Städa golv': { 'Vardagsrum': 15, 'Sovrum': 10, 'Barnens rum': 10, 'Hall': 5 } };
  const roomMin = (g, r) => (ROOM_MIN[g] || {})[r] || 10;
  const roomChore = (g, room, cat, min, off) => ({ name: g + ': ' + room, cat, min, off: !!off, group: g, room });

  /* ---- datum, alltid som 'ÅÅÅÅ-MM-DD' ---- */
  const pad = n => String(n).padStart(2, '0');
  const utc = d => new Date(d + 'T00:00:00Z');
  const iso = t => t.toISOString().slice(0, 10);
  const todayISO = () => { const t = new Date(); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; };
  const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(utc(s)) && iso(utc(s)) === s;
  const addDays = (d, n) => { const t = utc(d); t.setUTCDate(t.getUTCDate() + n); return iso(t); };
  const dow = d => (utc(d).getUTCDay() + 6) % 7;
  const monday = d => addDays(d, -dow(d));
  function week(d) {
    const thu = addDays(monday(d), 3), y = +thu.slice(0, 4);
    return { y, w: 1 + Math.round((utc(monday(d)) - utc(monday(y + '-01-04'))) / 6048e5) };
  }
  const weekKey = d => { const k = week(d); return `${k.y} v${pad(k.w)}`; };
  const weekStart = key => { const m = /^(\d{4}) v(\d{2})$/.exec(key); return m && addDays(monday(m[1] + '-01-04'), (m[2] - 1) * 7); };
  const niceDate = d => `${+d.slice(8)} ${MONTHS[d.slice(5, 7) - 1]}`;
  const shortDate = d => `${+d.slice(8)}/${+d.slice(5, 7)}`;

  /* ---- tillstånd ---- */
  function fresh(names, from) {
    return upgrade({
      people: names.slice(), places: ['Hemma'],
      chores: DEFAULT_CHORES.map(([name, cat, min]) => ({ name, cat, min, off: false })),
      plans: [{ from, cells: {} }], dev: {}, notes: {}, tasks: []
    });
  }
  /* Version 1 hade en rad för maten och en per städsyssla. Allt som är ifyllt följer med till de nya raderna. */
  function upgrade(S) {
    if (!S || S.v >= VERSION) return S;
    if (!(S.v >= 2)) splitRows(S);
    S.kids = S.kids || [];
    S.care = S.care || []; S.careLog = S.careLog || [];
    S.v = VERSION;
    return S;
  }
  function splitRows(S) {
    const has = n => S.chores.some(c => c.name.toLowerCase() === n.toLowerCase());
    if (has('Röja upp efter maten') && !has('Röja upp efter middag')) renameChore(S, chore(S, 'Röja upp efter maten') ? 'Röja upp efter maten' : S.chores.find(c => c.name.toLowerCase() === 'röja upp efter maten').name, 'Röja upp efter middag');
    const meals = DEFAULT_CHORES.filter(c => c[1] === 'Mat').map(c => c[0].toLowerCase());
    for (const [name, cat, min] of DEFAULT_CHORES) if (/frukost|lunch/.test(name) && !has(name)) S.chores.push({ name, cat, min, off: false });
    const isMeal = c => meals.includes(c.name.toLowerCase()), at = S.chores.findIndex(isMeal);
    const ms = S.chores.filter(isMeal).sort((a, b) => meals.indexOf(a.name.toLowerCase()) - meals.indexOf(b.name.toLowerCase()));
    const rest = S.chores.filter(c => !isMeal(c)), before = S.chores.slice(0, at).filter(c => !isMeal(c)).length;
    S.chores = [...rest.slice(0, before), ...ms, ...rest.slice(before)];
    S.rooms = ROOMS.slice();
    for (const g of Object.keys(ROOM_MIN)) {
      const c = chore(S, g); if (!c) continue;
      const std = DEFAULT_CHORES.find(x => x[0] === g)[2], f = c.min === std ? 1 : c.min / ROOMS.reduce((a, r) => a + roomMin(g, r), 0);
      const list = ROOMS.map(r => roomChore(g, r, c.cat, Math.round(roomMin(g, r) * f), c.off));
      S.chores.splice(S.chores.indexOf(c), 1, ...list);
      for (const p of S.plans) if (p.cells[g]) { for (const x of list) p.cells[x.name] = JSON.parse(JSON.stringify(p.cells[g])); delete p.cells[g]; }
      for (const d of Object.values(S.dev)) if (d[g]) { for (const x of list) d[x.name] = { ...d[g], who: d[g].who.slice(), min: d[g].min == null ? null : Math.round(d[g].min / list.length) }; delete d[g]; }
    }
  }
  const groups = S => [...new Set([...Object.keys(ROOM_MIN), ...S.chores.filter(c => c.group).map(c => c.group)])];
  /* Slår på en rumssyssla. Den får samma schema som de andra rummen, där de är överens. */
  function addRoomChore(S, g, room, from, cat, min) {
    const sib = S.chores.filter(c => c.group === g && !c.off && c.room !== room), name = g + ': ' + room;
    let c = chore(S, name);
    if (c) c.off = false;
    else {
      c = roomChore(g, room, cat || (sib[0] ? sib[0].cat : 'Städning'), min == null ? roomMin(g, room) : min);
      const last = S.chores.map(x => x.group).lastIndexOf(g);
      S.chores.splice(last < 0 ? S.chores.length : last + 1, 0, c);
    }
    const p = planFrom(S, from);
    for (let i = 0; i < 7 && sib.length; i++) {
      const cells = sib.map(x => p.cells[x.name] && p.cells[x.name][i] || null);
      if (cells[0] && cells.every(x => x && same(x.u, cells[0].u) && same(x.j, cells[0].j))) setCell(p, name, i, cells[0]);
    }
  }
  /* Barn: varje barn har en egen nattningsrad, ”Natta Ella”, sist i schemat. */
  const nightOf = kid => 'Natta ' + kid;
  const kidOf = (S, name) => S.kids.find(k => nightOf(k) === name);
  function addKid(S, kid) {
    const sib = S.kids.map(k => chore(S, nightOf(k))).find(Boolean);
    const old = S.chores.find(c => c.name.toLowerCase() === nightOf(kid).toLowerCase());
    if (old) { if (old.name !== nightOf(kid)) renameChore(S, old.name, nightOf(kid)); old.cat = 'Nattning'; old.off = false; }
    else S.chores.push({ name: nightOf(kid), cat: 'Nattning', min: sib ? sib.min : 30, off: false });
    S.kids.push(kid);
  }
  function renameKid(S, a, b) {
    if (chore(S, nightOf(a))) renameChore(S, nightOf(a), nightOf(b));
    S.kids = S.kids.map(k => k === a ? b : k);
  }
  function removeKid(S, kid, today) {
    if (chore(S, nightOf(kid))) removeChore(S, nightOf(kid), today);
    S.kids = S.kids.filter(k => k !== kid);
  }
  function renameRoom(S, a, b) {
    for (const c of S.chores.filter(c => c.room === a)) { renameChore(S, c.name, c.group + ': ' + b); c.room = b; }
    S.rooms = S.rooms.map(r => r === a ? b : r);
    for (const x of [...S.care, ...S.careLog]) if (x.room === a) x.room = b;
  }
  const chore = (S, name) => S.chores.find(c => c.name === name);
  const same = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  const order = (S, who) => S.people.filter(p => who.includes(p));
  function planAt(S, d) { let r = null; for (const p of S.plans) if (p.from <= d) r = p; return r; }
  /* Schemat som ska ändras från och med ett datum. Det som gällde före datumet rörs inte. */
  function planFrom(S, d) {
    const cur = planAt(S, d);
    if (cur && cur.from === d) return cur;
    const p = { from: d, cells: cur ? JSON.parse(JSON.stringify(cur.cells)) : {} };
    S.plans.push(p); S.plans.sort((a, b) => a.from < b.from ? -1 : 1);
    return p;
  }
  function setCell(plan, name, day, cell) {
    const row = plan.cells[name] || (plan.cells[name] = Array(7).fill(null));
    row[day] = cell && (cell.u.length || cell.j.length) ? { u: cell.u.slice(), j: cell.j.slice() } : null;
    if (row.every(c => !c)) delete plan.cells[name];
  }
  function plannedWho(S, d, name) {
    const p = planAt(S, d), c = p && p.cells[name] && p.cells[name][dow(d)];
    return c ? (week(d).w % 2 ? c.u : c.j) : [];
  }
  /* En syssla en dag: planen, eller avvikelsen om det finns en. */
  function entry(S, d, name) {
    const plan = plannedWho(S, d, name), dv = S.dev[d] && S.dev[d][name], c = chore(S, name);
    const who = dv ? dv.who : plan;
    if (!plan.length && !who.length) return null;
    const status = !dv ? 'plan' : !who.length ? 'skipped' : !plan.length ? 'extra' : same(plan, who) ? 'plan' : 'changed';
    return { type: 'chore', date: d, name, cat: c ? c.cat : 'Övrigt', plan, who, status, note: dv ? dv.note || '' : '', ownMin: dv ? dv.min : null, min: dv && dv.min != null ? dv.min : c ? c.min : 0 };
  }
  function setDev(S, d, name, dv) {
    const day = S.dev[d] || (S.dev[d] = {});
    if (!dv || (same(dv.who, plannedWho(S, d, name)) && dv.min == null && !dv.note)) delete day[name];
    else day[name] = { who: order(S, dv.who), min: dv.min == null ? null : dv.min, note: dv.note || '' };
    if (!Object.keys(day).length) delete S.dev[d];
  }
  function dayEntries(S, d) {
    const p = planAt(S, d), names = new Set([...Object.keys(p ? p.cells : {}), ...Object.keys(S.dev[d] || {})]);
    return S.chores.filter(c => names.has(c.name)).map(c => entry(S, d, c.name)).filter(Boolean);
  }
  function taskEntry(t) {
    return { type: 'task', date: t.done, name: t.title, cat: t.kind, who: t.who, plan: t.who, status: 'plan', min: t.min || 0, note: '' };
  }
  function entries(S, from, to) {
    const out = [];
    for (let d = from; d <= to; d = addDays(d, 1)) out.push(...dayEntries(S, d));
    for (const t of S.tasks) if (t.done && t.done >= from && t.done <= to) out.push(taskEntry(t));
    for (const l of S.careLog) if (l.date >= from && l.date <= to) out.push({ type: 'care', date: l.date, name: l.room + ': ' + l.name, cat: l.room, who: l.who, plan: l.who, status: 'plan', min: l.min, note: '' });
    return out;
  }
  /* En vanlig vecka enligt schemat: udda och jämn vecka väger hälften var. */
  function typicalWeek(S, plan) {
    const out = [];
    for (const c of S.chores) (plan && plan.cells[c.name] || []).forEach((cell, day) => {
      if (!cell) return;
      const base = { type: 'chore', name: c.name, cat: c.cat, min: c.min, status: 'plan', day };
      if (same(cell.u, cell.j)) out.push({ ...base, who: cell.u, weight: 1 });
      else {
        if (cell.u.length) out.push({ ...base, who: cell.u, weight: .5, parity: 'udda veckor' });
        if (cell.j.length) out.push({ ...base, who: cell.j, weight: .5, parity: 'jämna veckor' });
      }
    });
    return out;
  }
  /* Summerar. Görs något tillsammans delas både tid och antal lika. */
  function totals(S, list, merge) {
    const zero = () => Object.fromEntries(S.people.map(p => [p, { min: 0, n: 0 }]));
    const res = { people: zero(), rows: new Map(), changed: 0, skipped: 0, extra: 0 };
    for (const e of list) {
      if (e.status in res && e.status !== 'people') res[e.status]++;
      if (!e.who.length) continue;
      const c = merge && e.type === 'chore' && chore(S, e.name), name = c && c.group || e.name, key = e.type + '\n' + name;
      let row = res.rows.get(key);
      if (!row) res.rows.set(key, row = { key, type: e.type, name, cat: e.cat, people: zero(), list: [] });
      row.list.push(e);
      const part = (e.weight || 1) / e.who.length;
      for (const p of e.who) for (const t of [res.people[p], row.people[p]]) if (t) { t.n += part; t.min += part * e.min; }
    }
    return res;
  }

  /* ---- återkommande engångssaker ----
     every = { n, unit, day }. day är dagen i månaden, så att den 31:a inte glider till den 28:e efter februari. */
  const UNITS = { dag: ['dag', 'dagar'], vecka: ['vecka', 'veckor'], månad: ['månad', 'månader'], år: ['år', 'år'] };
  function step(d, every, k) {
    const n = every.n * k;
    if (every.unit === 'dag') return addDays(d, n);
    if (every.unit === 'vecka') return addDays(d, 7 * n);
    const m = +d.slice(0, 4) * 12 + +d.slice(5, 7) - 1 + n * (every.unit === 'år' ? 12 : 1), y = Math.floor(m / 12), mo = m % 12;
    const last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
    return `${y}-${pad(mo + 1)}-${pad(Math.min(every.day || +d.slice(8), last))}`;
  }
  /* Nästa gång i rytmen efter ett visst datum. */
  function nextDate(d, every, after) { let k = 1, r; do r = step(d, every, k++); while (r <= after); return r; }
  /* Kommande gånger inom ett datumspann, utöver den som står på tur. */
  function coming(t, from, to) {
    const out = []; if (!t.every || !t.date || t.done) return out;
    for (let k = 1, d; (d = step(t.date, t.every, k)) <= to; k++) if (d >= from) out.push(d);
    return out;
  }
  function everyText(e) {
    const ett = e.unit === 'år', v = ett ? 'vart' : 'var';
    if (e.n === 1) return 'varje ' + e.unit;
    if (e.n === 2) return (ett ? 'vartannat ' : 'varannan ') + e.unit;
    const a = [1, 2].includes(e.n % 10) && ![11, 12].includes(e.n % 100) ? ':a ' : ':e ';
    return `${v} ${e.n}${a}${e.unit}`;
  }
  const everyCode = e => `${e.n} ${UNITS[e.unit][e.n === 1 ? 0 : 1]}`;
  function parseEvery(s, day) {
    const m = /^(\d+)\s+(\S+)$/.exec(String(s).trim().toLowerCase()), unit = m && Object.keys(UNITS).find(u => UNITS[u].includes(m[2]));
    return unit && +m[1] > 0 && +m[1] < 1000 ? { n: +m[1], unit, ...(day > 28 && day < 32 ? { day } : {}) } : null;
  }
  const withDay = (e, d) => ({ n: e.n, unit: e.unit, ...((e.unit === 'månad' || e.unit === 'år') && +d.slice(8) > 28 ? { day: +d.slice(8) } : {}) });
  /* Klar en gång: den gången sparas som en egen, klar sak, och den återkommande flyttas fram. */
  function finishOnce(S, t, done, fileName) {
    const copy = { ...t, done, serie: t.file, who: t.who.slice(), rest: [] };
    delete copy.every; copy.file = fileName(S, `${t.title} ${done}`);
    S.tasks.push(copy);
    t.date = nextDate(t.date, t.every, done); t.done = '';
  }
  /* Ångra en klar gång. Var det den senaste flyttas den återkommande saken tillbaka. */
  function undoOnce(S, copy) {
    const live = S.tasks.find(t => t.file === copy.serie && t.every);
    if (!live) { copy.done = ''; delete copy.serie; return; }
    S.tasks = S.tasks.filter(t => t !== copy);
    if (!S.tasks.some(t => t.serie === copy.serie && t.date > copy.date)) live.date = copy.date;
  }

  /* ---- underhåll: ytor med smuts och ordning ----
     care = { room, name, min, last, dirt: { weeks, level, at }, order: { level, at }, plan: { date, who } }
     Nivåerna går från 0 till 3. Smutsen växer av sig själv från den senaste bedömningen, ordningen gör det inte. */
  const DIRT = ['Rent', 'Lite smutsigt', 'Smutsigt', 'Mycket smutsigt'];
  const ORDER = ['I ordning', 'Lite stökigt', 'Stökigt', 'Mycket stökigt'];
  const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
  /* Från rent till smutsigt (nivå 2) på det antal veckor som är angivet för ytan. */
  /* level är null tills ytan har bedömts första gången. */
  const dirtRaw = (c, today) => c.dirt.level == null ? 0 : c.dirt.level + Math.max(0, daysBetween(c.dirt.at, today)) / 7 * 2 / c.dirt.weeks;
  const dirtLevel = (c, today) => Math.min(3, Math.floor(dirtRaw(c, today) + .25));
  function careState(c, today) {
    const dirt = c.dirt && c.dirt.level != null ? dirtLevel(c, today) : null, order = c.order ? c.order.level : null;
    return { dirt, order, guess: dirt != null && dirt !== c.dirt.level, fresh: !!(c.dirt && c.dirt.level == null || c.order && c.order.level == null), worst: Math.max(dirt || 0, order || 0), score: Math.max(c.dirt ? Math.min(3.9, dirtRaw(c, today)) : 0, order || 0) + Math.min(dirt || 0, order || 0) / 10 };
  }
  const urgent = (S, today) => S.care.map(c => ({ c, s: careState(c, today) })).filter(x => x.s.worst >= 2).sort((a, b) => b.s.score - a.s.score);
  /* Rummen som har något smutsigt eller stökigt. Den värsta ytan väger tyngst, sedan hur många de är. */
  function urgentRooms(S, today) {
    const by = new Map();
    for (const x of urgent(S, today)) by.has(x.c.room) ? by.get(x.c.room).push(x) : by.set(x.c.room, [x]);
    return [...by].map(([room, list]) => ({ room, list, total: S.care.filter(c => c.room === room).length, dirty: list.filter(x => x.s.dirt >= 2).length, messy: list.filter(x => x.s.order >= 2).length, worst: Math.max(...list.map(x => x.s.worst)), min: list.reduce((a, x) => a + x.c.min, 0), score: list[0].s.score + Math.min(1, (list.length - 1) * .2) })).sort((a, b) => b.score - a.score);
  }
  /* Rimliga utgångsvärden: hur fort det blir smutsigt, hur lång tid det tar och om det kan bli stökigt. */
  const IDEAS = ['Hyllor', 'Skåp och lådor', 'Garderober', 'Lampor', 'Fönster', 'Golvlister', 'Dörrar och karmar', 'Element', 'Bakom möbler'];
  function careGuess(name, room) {
    const n = name.toLowerCase(), g = (weeks, min, order) => ({ weeks, min, dirt: true, order: !!order || /förråd|vind|källare|garage/i.test(room || '') });
    if (/låd|skåp|garderob|förvaring|skafferi|byrå/.test(n)) return g(12, 45, true);
    if (/hyll/.test(n)) return g(4, 15, true);
    if (/bord|bänk/.test(n)) return g(2, 10, true);
    if (/fönster/.test(n)) return g(12, 30);
    if (/bakom|under/.test(n)) return g(8, 20);
    if (/lamp|list|dörr|karm|element|fläkt/.test(n)) return g(8, 10);
    return g(4, 10);
  }
  const careRooms = S => { const all = [...new Set(S.care.map(c => c.room))]; return [...S.rooms.filter(r => all.includes(r)), ...all.filter(r => !S.rooms.includes(r))]; };
  const careKey = c => c.room + '\n' + c.name;
  function rate(c, track, level, today) { c[track].level = level; c[track].at = today; }
  /* what: 'allt', 'smuts' eller 'ordning'. Minuterna fördelas efter ytornas egna tider. */
  function careDone(S, items, who, date, what, total) {
    const sum = items.reduce((a, c) => a + c.min, 0); let left = total;
    items.forEach((c, i) => {
      const min = total == null ? c.min : i === items.length - 1 ? left : Math.min(left, Math.round(sum ? total * c.min / sum : total / items.length));
      if (total != null) left -= min;
      if (c.dirt && (what !== 'ordning' || !c.order) && date >= c.dirt.at) rate(c, 'dirt', 0, date);
      if (c.order && (what !== 'smuts' || !c.dirt) && date >= c.order.at) rate(c, 'order', 0, date);
      if (date > (c.last || '')) c.last = date;
      c.plan = null;
      S.careLog.push({ date, room: c.room, name: c.name, who: order(S, who), min });
    });
  }
  function renameCare(S, c, name, room) {
    for (const l of S.careLog) if (l.room === c.room && l.name === c.name) { l.name = name; l.room = room; }
    c.name = name; c.room = room;
  }

  /* ---- namnbyten slår igenom överallt ---- */
  function renamePerson(S, a, b) {
    const f = who => who.map(p => p === a ? b : p);
    S.people = f(S.people);
    for (const p of S.plans) for (const row of Object.values(p.cells)) for (const c of row) if (c) { c.u = f(c.u); c.j = f(c.j); }
    for (const day of Object.values(S.dev)) for (const dv of Object.values(day)) dv.who = f(dv.who);
    for (const t of S.tasks) t.who = f(t.who);
    for (const l of S.careLog) l.who = f(l.who);
    for (const c of S.care) if (c.plan) c.plan.who = f(c.plan.who);
  }
  function personUsed(S, p) {
    return S.plans.some(pl => Object.values(pl.cells).some(r => r.some(c => c && (c.u.includes(p) || c.j.includes(p))))) ||
      Object.values(S.dev).some(d => Object.values(d).some(v => v.who.includes(p))) || S.tasks.some(t => t.who.includes(p)) ||
      S.careLog.some(l => l.who.includes(p)) || S.care.some(c => c.plan && c.plan.who.includes(p));
  }
  function renameChore(S, a, b) {
    chore(S, a).name = b;
    const mv = o => { if (o[a]) { o[b] = o[a]; delete o[a]; } };
    S.plans.forEach(p => mv(p.cells)); Object.values(S.dev).forEach(mv);
  }
  /* Tas bort från och med i dag. Historiken finns kvar i statistiken. */
  function removeChore(S, name, today) {
    if (S.plans.some(p => p.cells[name])) {
      planFrom(S, today);
      for (const p of S.plans) if (p.from >= today) delete p.cells[name];
    }
    for (const d of Object.keys(S.dev)) if (d >= today) { delete S.dev[d][name]; if (!Object.keys(S.dev[d]).length) delete S.dev[d]; }
    const used = S.plans.some(p => p.cells[name]) || Object.values(S.dev).some(d => d[name]);
    if (used) chore(S, name).off = true; else S.chores = S.chores.filter(c => c.name !== name);
  }
  /* Tecken som har en betydelse i markdownfilerna får inte finnas i namn. */
  const cleanName = s => String(s || '').replace(/[|\/+,\[\]"\\\r\n]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^[–—-]+\s*/, '').slice(0, 60);
  const taken = (list, name, except) => list.some(x => x !== except && x.toLowerCase() === name.toLowerCase());

  const dur = m => { m = Math.round(m); const h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h} h ${r} min` : `${h} h`) : `${r} min`; };
  const num = n => String(Math.round(n * 10) / 10).replace('.', ',');

  const api = { IDEAS, careGuess, urgentRooms, DIRT, ORDER, daysBetween, dirtLevel, careState, urgent, careRooms, careKey, rate, careDone, renameCare, VERSION, upgrade, groups, addRoomChore, renameRoom, nightOf, kidOf, addKid, nextDate, coming, everyText, everyCode, parseEvery, withDay, finishOnce, undoOnce, renameKid, removeKid, DAYS, DAYS_LONG, MONTHS, CATS, KINDS, todayISO, isDate, addDays, dow, monday, week, weekKey, weekStart, niceDate, shortDate, fresh, chore, same, order, planAt, planFrom, setCell, plannedWho, entry, setDev, dayEntries, entries, typicalWeek, totals, renamePerson, personUsed, renameChore, removeChore, cleanName, taken, dur, num };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Model = api;
})(typeof window === 'undefined' ? globalThis : window);
