/* Sparar i webbläsaren direkt och i den valda mappen strax efteråt. Inget skickas över nätet. */
(function () {
  'use strict';
  const M = window.Model, F = window.Files;
  const KEY = 'familjesysslor.data', KNOWN = 'familjesysslor.filer';
  const DIRS = ['Schema', 'Veckor', 'Engångssaker', 'Underhåll'];
  const supported = 'showDirectoryPicker' in window;
  let S = null, known = {}, dir = null, rev = 0, timer = null, running = null, again = false;
  /* status: none | locked | busy | ok | conflict | error | unsupported */
  let status = supported ? 'none' : 'unsupported', info = null, listener = () => {};

  const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  function idb(mode, fn) {
    return new Promise((ok, no) => {
      const r = indexedDB.open('familjesysslor', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('mapp');
      r.onerror = () => no(r.error);
      r.onsuccess = () => { const tx = r.result.transaction('mapp', mode), q = fn(tx.objectStore('mapp')); tx.oncomplete = () => { ok(q.result); r.result.close(); }; tx.onerror = () => no(tx.error); };
    });
  }
  const set = (s, i) => { status = s; info = i || null; listener('status'); };

  async function readAll() {
    const out = {};
    const read = async (h, prefix) => {
      for await (const [name, f] of h.entries()) {
        if (f.kind !== 'file' || !name.endsWith('.md') || (!prefix && name !== F.HOME)) continue;
        const text = await (await f.getFile()).text(), path = prefix + name.normalize('NFC');
        if (F.ours(path, text)) out[path] = text;
      }
    };
    await read(dir, '');
    for (const d of DIRS) {
      let h; try { h = await dir.getDirectoryHandle(d); } catch (e) { if (e.name === 'NotFoundError') continue; throw e; }
      await read(h, d + '/');
    }
    return out;
  }
  async function locate(path, create) {
    const p = path.split('/'), h = p.length > 1 ? await dir.getDirectoryHandle(p[0], { create }) : dir;
    return [h, p[p.length - 1]];
  }
  async function writeFile(path, text) {
    const [h, n] = await locate(path, true), w = await (await h.getFileHandle(n, { create: true })).createWritable();
    await w.write(text); await w.close();
  }
  async function writeOut(files, disk) {
    for (const p of Object.keys(files)) if (files[p] !== disk[p]) await writeFile(p, files[p]);
    for (const p of Object.keys(disk)) if (!(p in files)) { const [h, n] = await locate(p, false); await h.removeEntry(n); }
    known = files; put(KNOWN, known);
  }
  /* prefer: 'app' eller 'folder' när användaren har valt sida i en krock */
  async function once(prefer) {
    const disk = await readAll(), r = rev;
    let target = S ? F.serialize(S, M.todayISO()) : {};
    if (prefer === 'folder' || (!S && disk[F.HOME])) {
      const p = F.parse(disk);
      if (p.bad.length) return set('conflict', { bad: p.bad, paths: [] });
      S = p.S; target = F.serialize(S, M.todayISO()); rev++;
      put(KEY, S); await writeOut(target, disk); listener('data');
    } else if (!S) { return set('ok'); }
    else if (prefer === 'app') await writeOut(target, disk);
    else {
      const m = F.merge(known, target, disk);
      if (m.conflicts.length) return set('conflict', { bad: [], paths: m.conflicts });
      if (m.fromDisk) {
        const p = F.parse(m.files);
        if (p.bad.length) return set('conflict', { bad: p.bad, paths: [] });
        if (rev !== r) { again = true; return; }
        S = p.S; target = F.serialize(S, M.todayISO()); put(KEY, S);
        await writeOut(target, disk); listener('data');
      } else await writeOut(target, disk);
    }
    set('ok');
  }
  async function sync(prefer) {
    if (!dir || status === 'locked' || (status === 'conflict' && !prefer)) return;
    if (running) { again = true; return running; }
    running = (async () => {
      try { do { again = false; await once(prefer); prefer = undefined; } while (again && status !== 'conflict'); }
      catch (e) {
        console.error(e);
        const p = await dir.queryPermission({ mode: 'readwrite' }).catch(() => 'prompt');
        set(p === 'granted' ? 'error' : 'locked', { text: e.name === 'NotFoundError' ? 'Mappen eller en fil i den hittades inte.' : e.message });
      } finally { running = null; }
    })();
    return running;
  }
  function changed() {
    rev++; put(KEY, S);
    clearTimeout(timer); timer = setTimeout(() => sync(), 500);
  }
  async function useFolder(h) {
    const fresh = !dir || !(await dir.isSameEntry(h));
    dir = h; if (fresh) { known = {}; put(KNOWN, known); }
    await idb('readwrite', s => s.put(h, 'mapp')).catch(console.error);
    set('busy'); await sync();
  }
  async function pick() {
    let h; try { h = await window.showDirectoryPicker({ id: 'familjesysslor', mode: 'readwrite' }); } catch (e) { if (e.name === 'AbortError') return; throw e; }
    await useFolder(h);
  }
  async function unlock() {
    if (await dir.requestPermission({ mode: 'readwrite' }) === 'granted') { set('busy'); await sync(); }
  }
  async function init(fn) {
    listener = fn; S = M.upgrade(get(KEY, null)); known = get(KNOWN, {});
    if (S) put(KEY, S);
    window.addEventListener('storage', e => { if (e.key === KEY) { S = M.upgrade(get(KEY, null)); rev++; listener('data'); } if (e.key === KNOWN) known = get(KNOWN, {}); });
    window.addEventListener('focus', () => sync());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
    if (!supported) return;
    dir = await idb('readonly', s => s.get('mapp')).catch(() => null) || null;
    if (!dir) return;
    if (await dir.queryPermission({ mode: 'readwrite' }) === 'granted') { set('busy'); await sync(); } else set('locked');
  }
  window.Store = {
    init, pick, unlock, sync, changed, useFolder, supported,
    get S() { return S; }, set S(v) { S = v; },
    get status() { return status; }, get info() { return info; }, get folder() { return dir && dir.name; }
  };
})();
