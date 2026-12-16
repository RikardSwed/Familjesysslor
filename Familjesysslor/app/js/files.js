/* Översätter mellan appens data och markdownfilerna, och slår ihop ändringar från båda håll. */
(function (root) {
  'use strict';
  const M = typeof module === 'object' && module.exports ? require('./model.js') : root.Model;
  const HOME = 'Familj och sysslor.md';
  const NONE = 'blev inte av';

  /* ---- skriva ---- */
  const q = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
  const list = a => '[' + a.map(q).join(', ') + ']';
  const esc = s => String(s == null ? '' : s).replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ');
  const table = (head, rows) => ['| ' + head.join(' | ') + ' |', '|' + head.map(() => ' --- ').join('|') + '|', ...rows.map(r => '| ' + r.map(esc).join(' | ') + ' |')].join('\n');
  const front = o => '---\n' + o.map(([k, v]) => `${k}: ${v}`.trimEnd()).join('\n') + '\n---\n';
  const who = a => a.length ? a.join(' + ') : '–';
  const cellText = c => !c ? '' : M.same(c.u, c.j) ? who(c.u) : who(c.u) + ' / ' + who(c.j);

  function homeFile(S) {
    return front([['typ', 'familjesysslor'], ['version', S.v]]) + `\n# Familj och sysslor\n\n## Personer\n\n` + table(['Namn'], S.people.map(p => [p])) +
      `\n\n## Barn\n\n` + table(['Barn'], S.kids.map(k => [k])) +
      `\n\n## Platser\n\n` + table(['Plats'], S.places.map(p => [p])) +
      `\n\n## Rum\n\n` + table(['Rum'], S.rooms.map(r => [r])) +
      `\n\n## Sysslor\n\n` + table(['Syssla', 'Område', 'Minuter', 'Status', 'Rum'], S.chores.map(c => [c.name, c.cat, c.min, c.off ? 'borttagen' : 'aktiv', c.room || ''])) +
      `\n\nByt namn på personer och sysslor i appen, så ändras de i alla filer samtidigt.\n`;
  }
  function planFile(S, p) {
    return front([['typ', 'schema'], ['gäller-från', p.from]]) + `\n# Schema från ${p.from}\n\n` +
      table(['Syssla', ...M.DAYS], S.chores.filter(c => p.cells[c.name]).map(c => [c.name, ...p.cells[c.name].map(cellText)])) +
      `\n\n\`+\` betyder tillsammans. \`/\` betyder udda vecka / jämn vecka.\n`;
  }
  function weekFile(S, key) {
    const start = M.weekStart(key), days = [0, 1, 2, 3, 4, 5, 6].map(i => M.addDays(start, i));
    const all = M.entries(S, start, days[6]), t = M.totals(S, all), at = {};
    for (const e of all) if (e.type === 'chore') (at[e.name] || (at[e.name] = {}))[e.date] = e;
    const devs = days.flatMap(d => S.chores.filter(c => S.dev[d] && S.dev[d][c.name]).map(c => { const v = S.dev[d][c.name]; return [d, c.name, v.who.length ? who(v.who) : NONE, v.min == null ? '' : v.min, v.note]; }));
    const done = all.filter(e => e.type === 'task');
    const w = M.week(start);
    return front([['typ', 'vecka'], ['år', w.y], ['vecka', w.w], ['från', start], ['till', days[6]],
      ...S.people.flatMap(p => [[q(p + ' minuter'), Math.round(t.people[p].min)], [q(p + ' antal'), Math.round(t.people[p].n * 10) / 10]])]) +
      `\n# Vecka ${w.w}, ${w.y}\n\n` +
      table(['Syssla', ...days.map((d, i) => `${M.DAYS[i]} ${M.shortDate(d)}`)], S.chores.filter(c => at[c.name]).map(c => [c.name, ...days.map(d => { const e = at[c.name][d]; return !e ? '' : e.who.length ? who(e.who) + (e.status === 'plan' ? '' : ' *') : NONE; })])) +
      `\n\nTabellen ovanför skapas av appen. \`*\` betyder att det blev annorlunda än planen.\n` +
      (done.length ? `\n## Engångssaker som blev klara\n\n` + done.map(e => `- ${e.name} (${who(e.who)}, ${e.min} min)`).join('\n') + '\n' : '') +
      `\n## Avvikelser\n\n` + table(['Datum', 'Syssla', 'Vem', 'Minuter', 'Notering'], devs) +
      `\n\n## Anteckningar\n\n` + (S.notes[key] ? S.notes[key].trim() + '\n' : '');
  }
  function taskFile(t) {
    return front([['typ', 'engångssak'], ['titel', q(t.title)], ['ansvarig', list(t.who)], ['datum', t.date || ''], ['klar', t.done || ''], ['minuter', t.min == null ? '' : t.min], ['slag', q(t.kind)], ['plats', q(t.place)], ...(t.every ? [['upprepas', M.everyCode(t.every)], ...(t.every.day ? [['månadsdag', t.every.day]] : [])] : []), ...(t.serie ? [['serie', q(t.serie.slice(0, -3))]] : []), ...(t.rest || [])]) + (t.text ? '\n' + t.text.trim() + '\n' : '');
  }
  function serialize(S, today) {
    const out = { [HOME]: homeFile(S) };
    for (const p of S.plans) out[`Schema/Schema från ${p.from}.md`] = planFile(S, p);
    const keys = new Set([...Object.keys(S.dev).map(M.weekKey), ...Object.keys(S.notes)]);
    if (S.plans.length) for (let d = M.monday(S.plans[0].from); d <= M.addDays(M.monday(today), 7); d = M.addDays(d, 7)) keys.add(M.weekKey(d));
    for (const k of keys) out[`Veckor/${k}.md`] = weekFile(S, k);
    for (const t of S.tasks) out[`Engångssaker/${t.file}`] = taskFile(t);
    return out;
  }
  function taskFileName(S, title, except) {
    const base = title.replace(/[\\/:*?"<>|#^\[\]]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+|\.+$/g, '').slice(0, 70).trim() || 'Engångssak';
    const used = new Set(S.tasks.filter(t => t !== except).map(t => t.file.toLowerCase()));
    let n = 1, f; do f = base + (n > 1 ? ' ' + n : '') + '.md'; while (used.has(f.toLowerCase()) && ++n);
    return f;
  }

  /* ---- läsa ---- */
  const norm = s => String(s == null ? '' : s).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  function unq(s) {
    s = s.trim();
    if (/^".*"$/.test(s)) return s.slice(1, -1).replace(/\\(["\\])/g, '$1');
    if (/^'.*'$/.test(s)) return s.slice(1, -1).replace(/''/g, "'");
    return s;
  }
  function readFront(text) {
    text = norm(text);
    const m = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text), o = {}, raw = [];
    if (!m) return { o, raw, body: text };
    let cur = null;
    for (const line of m[1].split('\n')) {
      const kv = /^("(?:[^"\\]|\\.)*"|'[^']*'|[^\s:#-][^:]*):(?:\s+(.*)|\s*)$/.exec(line);
      if (kv) {
        cur = unq(kv[1]); const v = (kv[2] || '').trim();
        o[cur] = /^\[.*\]$/.test(v) ? (v.slice(1, -1).match(/"(?:[^"\\]|\\.)*"|'[^']*'|[^,]+/g) || []).map(unq).filter(Boolean) : unq(v);
        raw.push([cur, kv[2] || '']);
      } else if (cur) {
        const li = /^\s*-\s+(.*)$/.exec(line);
        if (li) { if (!Array.isArray(o[cur])) o[cur] = []; o[cur].push(unq(li[1])); }
        raw[raw.length - 1][1] += '\n' + line;
      }
    }
    return { o, raw, body: text.slice(m[0].length) };
  }
  function section(body, title) {
    const lines = norm(body).split('\n'), i = lines.findIndex(l => l.trim().toLowerCase() === '## ' + title.toLowerCase());
    if (i < 0) return null;
    let j = i + 1; while (j < lines.length && !/^#{1,2} /.test(lines[j])) j++;
    return lines.slice(i + 1, title === 'Anteckningar' ? lines.length : j).join('\n').trim();
  }
  function readTable(text) {
    const rows = (text || '').split('\n').filter(l => /^\s*\|/.test(l)).map(l => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.replace(/\\\|/g, '|').trim()));
    return rows.slice(2);
  }
  function parse(files) {
    const bad = [], S = { people: [], kids: [], places: [], rooms: [], chores: [], plans: [], dev: {}, notes: {}, tasks: [] };
    if (!files[HOME]) return { S: null, bad: [`Filen ”${HOME}” saknas.`] };
    const { o: meta, body: home } = readFront(files[HOME]);
    S.v = +meta.version || 1;
    S.people = readTable(section(home, 'Personer')).map(r => r[0]).filter(Boolean);
    S.kids = readTable(section(home, 'Barn')).map(r => r[0]).filter(Boolean);
    S.places = readTable(section(home, 'Platser')).map(r => r[0]).filter(Boolean);
    S.rooms = readTable(section(home, 'Rum')).map(r => r[0]).filter(Boolean);
    for (const [name, cat, min, st, room] of readTable(section(home, 'Sysslor'))) {
      if (!name) continue;
      if (M.chore(S, name)) { bad.push(`Sysslan ”${name}” finns två gånger i ”${HOME}”.`); continue; }
      if (!/^\d+$/.test(min || '')) bad.push(`Sysslan ”${name}” saknar minuter som heltal i ”${HOME}”.`);
      S.chores.push({ name, cat: M.CATS.includes(cat) ? cat : 'Övrigt', min: parseInt(min, 10) || 0, off: /^borttagen$/i.test(st || '') });
      if (room && name.endsWith(': ' + room)) { Object.assign(S.chores[S.chores.length - 1], { group: name.slice(0, -room.length - 2), room }); if (!S.rooms.includes(room)) S.rooms.push(room); }
    }
    if (!S.people.length) bad.push(`Inga personer hittades i ”${HOME}”.`);
    if (!S.places.length) S.places = ['Hemma'];
    const people = (txt, path) => {
      if (!txt || /^[–—-]$/.test(txt.trim())) return [];
      const r = [];
      for (const n of txt.split('+').map(s => s.trim()).filter(Boolean)) {
        const p = S.people.find(x => x.toLowerCase() === n.toLowerCase());
        if (p) { if (!r.includes(p)) r.push(p); } else bad.push(`”${n}” i ”${path}” finns inte bland personerna.`);
      }
      return M.order(S, r);
    };
    const known = (name, path) => { const c = S.chores.find(x => x.name.toLowerCase() === (name || '').toLowerCase()); if (!c) bad.push(`Sysslan ”${name}” i ”${path}” finns inte i ”${HOME}”.`); return c && c.name; };
    for (const path of Object.keys(files).sort()) {
      if (path === HOME) continue;
      const { o, raw, body } = readFront(files[path]);
      if (path.startsWith('Schema/')) {
        const from = o['gäller-från'];
        if (!M.isDate(from)) { bad.push(`”${path}” saknar ett giltigt datum i gäller-från.`); continue; }
        if (S.plans.some(p => p.from === from)) { bad.push(`Två scheman börjar ${from}.`); continue; }
        const plan = { from, cells: {} };
        for (const r of readTable(body)) {
          if (!r[0]) continue;
          const name = known(r[0], path); if (!name) continue;
          for (let i = 0; i < 7; i++) if (r[i + 1]) { const [a, b] = r[i + 1].split('/'); const u = people(a, path); M.setCell(plan, name, i, { u, j: b === undefined ? u : people(b, path) }); }
        }
        S.plans.push(plan);
      } else if (path.startsWith('Veckor/')) {
        const key = path.slice(7, -3);
        for (const [d, c, w, min, note] of readTable(section(body, 'Avvikelser'))) {
          if (!d && !c) continue;
          if (!M.isDate(d)) { bad.push(`”${d}” i ”${path}” är inte ett datum.`); continue; }
          const name = known(c, path); if (!name) continue;
          const m = /^\d+$/.test(min || '') ? +min : null;
          if (min && m === null) bad.push(`”${min}” i ”${path}” är inte ett antal minuter.`);
          (S.dev[d] || (S.dev[d] = {}))[name] = { who: new RegExp('^' + NONE + '$', 'i').test(w) ? [] : people(w, path), min: m, note: note || '' };
        }
        const n = section(body, 'Anteckningar'); if (n) S.notes[key] = n;
      } else if (path.startsWith('Engångssaker/')) {
        const mine = ['typ', 'titel', 'ansvarig', 'datum', 'klar', 'minuter', 'slag', 'plats', 'upprepas', 'månadsdag', 'serie'], file = path.slice(13);
        for (const k of ['datum', 'klar']) if (o[k] && !M.isDate(o[k])) bad.push(`”${o[k]}” i ”${path}” är inte ett datum (ÅÅÅÅ-MM-DD).`);
        const every = o.upprepas ? M.parseEvery(o.upprepas, +o['månadsdag']) : null;
        if (o.upprepas && !every) bad.push(`”${o.upprepas}” i ”${path}” är inte ett intervall, skriv till exempel ”1 månad” eller ”2 veckor”.`);
        if (every && !o.datum) bad.push(`”${path}” upprepas men saknar datum.`);
        S.tasks.push({
          file, title: o.titel || file.slice(0, -3), who: people([].concat(o.ansvarig || []).join('+'), path),
          date: o.datum || '', done: o.klar || '', min: /^\d+$/.test(o.minuter || '') ? +o.minuter : null,
          kind: o.slag || 'Övrigt', place: o.plats || S.places[0], rest: raw.filter(([k]) => !mine.includes(k)), text: body.trim(),
          ...(every ? { every } : {}), ...(o.serie ? { serie: o.serie + '.md' } : {})
        });
      }
    }
    S.plans.sort((a, b) => a.from < b.from ? -1 : 1);
    if (!bad.length) M.upgrade(S);
    return { S, bad };
  }

  /* ---- slå ihop: senast kända version, appens version, filen på disken ---- */
  /* I veckofilerna är tabellen beräknad, så där jämförs bara avvikelser och anteckningar. */
  function core(path, text) {
    if (text === undefined) return undefined;
    if (!path.startsWith('Veckor/')) return norm(text).trim();
    const b = readFront(text).body;
    return JSON.stringify([readTable(section(b, 'Avvikelser')), section(b, 'Anteckningar') || '']);
  }
  function merge(known, mine, disk) {
    const out = {}, conflicts = []; let fromDisk = false;
    for (const path of new Set([...Object.keys(known), ...Object.keys(mine), ...Object.keys(disk)])) {
      const k = core(path, known[path]), m = core(path, mine[path]), d = core(path, disk[path]);
      let take;
      if (d === m || d === k) take = mine[path];
      /* Bara engångssaker kan tas bort genom att filen raderas. Övriga filer skrivs tillbaka. */
      else if (d === undefined && !path.startsWith('Engångssaker/')) take = mine[path];
      else if (m === k) { take = disk[path]; fromDisk = true; }
      else { conflicts.push(path); take = mine[path]; }
      if (take !== undefined) out[path] = take;
    }
    return { files: out, conflicts, fromDisk };
  }
  /* Är det här en fil som appen ska läsa? */
  function ours(path, text) {
    if (path === HOME) return true;
    const typ = readFront(text).o.typ;
    if (path.startsWith('Schema/')) return typ === 'schema';
    if (path.startsWith('Veckor/')) return typ === 'vecka' && /^Veckor\/\d{4} v\d{2}\.md$/.test(path);
    return path.startsWith('Engångssaker/') && typ === 'engångssak';
  }
  const api = { HOME, serialize, parse, merge, ours, taskFileName };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Files = api;
})(typeof window === 'undefined' ? globalThis : window);
