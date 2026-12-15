/* Modellen: datum, schema, avvikelser och statistik. Ingen kod här rör skärmen eller filer. */
(function (root) {
  'use strict';
  const DAYS = ['mån', 'tis', 'ons', 'tor', 'fre', 'lör', 'sön'];
  const DAYS_LONG = ['måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag', 'söndag'];
  const MONTHS = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];
  const CATS = ['Barnen', 'Mat', 'Tvätt', 'Städning', 'Övrigt'];
  const KINDS = ['Bilen', 'Barnkläder', 'Presenter', 'Fester och kalas', 'Hus och hem', 'Ärenden', 'Övrigt'];
  const DEFAULT_CHORES = [
    ['Lämna barnen', 'Barnen', 30], ['Hämta barnen', 'Barnen', 30],
    ['Handla mat', 'Mat', 45], ['Laga middag', 'Mat', 45], ['Röja upp efter maten', 'Mat', 20],
    ['Tvätta', 'Tvätt', 20], ['Vika tvätten', 'Tvätt', 20],
    ['Röja upp', 'Städning', 20], ['Städa golv', 'Städning', 40], ['Städa badrum', 'Städning', 30],
    ['Ta ut soporna', 'Övrigt', 10]
  ];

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
    return {
      people: names.slice(), places: ['Hemma'],
      chores: DEFAULT_CHORES.map(([name, cat, min]) => ({ name, cat, min, off: false })),
      plans: [{ from, cells: {} }], dev: {}, notes: {}, tasks: []
    };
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
  function totals(S, list) {
    const zero = () => Object.fromEntries(S.people.map(p => [p, { min: 0, n: 0 }]));
    const res = { people: zero(), rows: new Map(), changed: 0, skipped: 0, extra: 0 };
    for (const e of list) {
      if (e.status in res && e.status !== 'people') res[e.status]++;
      if (!e.who.length) continue;
      const key = e.type + '\n' + e.name;
      let row = res.rows.get(key);
      if (!row) res.rows.set(key, row = { key, type: e.type, name: e.name, cat: e.cat, people: zero(), list: [] });
      row.list.push(e);
      const part = (e.weight || 1) / e.who.length;
      for (const p of e.who) for (const t of [res.people[p], row.people[p]]) if (t) { t.n += part; t.min += part * e.min; }
    }
    return res;
  }

  /* ---- namnbyten slår igenom överallt ---- */
  function renamePerson(S, a, b) {
    const f = who => who.map(p => p === a ? b : p);
    S.people = f(S.people);
    for (const p of S.plans) for (const row of Object.values(p.cells)) for (const c of row) if (c) { c.u = f(c.u); c.j = f(c.j); }
    for (const day of Object.values(S.dev)) for (const dv of Object.values(day)) dv.who = f(dv.who);
    for (const t of S.tasks) t.who = f(t.who);
  }
  function personUsed(S, p) {
    return S.plans.some(pl => Object.values(pl.cells).some(r => r.some(c => c && (c.u.includes(p) || c.j.includes(p))))) ||
      Object.values(S.dev).some(d => Object.values(d).some(v => v.who.includes(p))) || S.tasks.some(t => t.who.includes(p));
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

  const api = { DAYS, DAYS_LONG, MONTHS, CATS, KINDS, todayISO, isDate, addDays, dow, monday, week, weekKey, weekStart, niceDate, shortDate, fresh, chore, same, order, planAt, planFrom, setCell, plannedWho, entry, setDev, dayEntries, entries, typicalWeek, totals, renamePerson, personUsed, renameChore, removeChore, cleanName, taken, dur, num };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Model = api;
})(typeof window === 'undefined' ? globalThis : window);
