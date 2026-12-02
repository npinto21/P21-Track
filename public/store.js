/* p21 Track — armazenamento. Dois modos com a mesma interface:
   - ServerStore: API do servidor (SQLite), usado quando a app corre no Docker.
   - LocalStore: IndexedDB do browser, usado ao abrir o ficheiro diretamente (sem servidor). */
const DEFAULT_MAP = { url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', darkUrl: '', attribution: '© OpenStreetMap contributors', maxZoom: 19 };
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };

class ServerStore {
  constructor() { this.mode = 'server'; }
  async j(url, opt) {
    const r = await fetch(url, opt);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  async config() { try { return (await this.j('api/config')).map || DEFAULT_MAP; } catch (e) { return DEFAULT_MAP; } }
  profiles() { return this.j('api/profiles'); }
  saveProfile(p) { return this.j('api/profiles/' + encodeURIComponent(p.serial), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) }); }
  activities(serial) { return this.j('api/profiles/' + encodeURIComponent(serial) + '/activities'); }
  activity(id) { return this.j('api/activities/' + encodeURIComponent(id)); }
  async add(serial, list) {
    let added = 0;
    for (let i = 0; i < list.length; i += 20) {
      const chunk = list.slice(i, i + 20).map(a => Object.assign({}, a, { raw: a.raw ? b64(a.raw) : undefined }));
      added += (await this.j('api/profiles/' + encodeURIComponent(serial) + '/activities', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ activities: chunk }) })).added;
    }
    return added;
  }
  async raw(id) { const r = await fetch('api/activities/' + encodeURIComponent(id) + '/ttbin'); if (!r.ok) throw new Error('HTTP ' + r.status); return new Uint8Array(await r.arrayBuffer()); }
}

class LocalStore {
  constructor() { this.mode = 'local'; this.db = null; this.mem = { profiles: new Map(), acts: new Map() }; }
  async open() {
    try {
      this.db = await new Promise((res, rej) => {
        const r = indexedDB.open('p21-track', 2);
        r.onupgradeneeded = () => { const d = r.result; for (const [n, k] of [['profiles', 'serial'], ['acts', 'id']]) if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: k }); };
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      });
    } catch (e) { this.db = null; }
    return this;
  }
  async all(name) {
    if (!this.db) return [...this.mem[name].values()];
    try { return await new Promise((res, rej) => { const q = this.db.transaction(name).objectStore(name).getAll(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
    catch (e) { return [...this.mem[name].values()]; }
  }
  async put(name, v) {
    this.mem[name].set(name === 'acts' ? v.id : v.serial, v);
    if (!this.db) return;
    try { await new Promise((res, rej) => { const t = this.db.transaction(name, 'readwrite'); t.objectStore(name).put(v); t.oncomplete = res; t.onerror = () => rej(t.error); }); } catch (e) {}
  }
  async del(name, key) {
    this.mem[name].delete(key);
    if (!this.db) return;
    try { await new Promise(res => { const t = this.db.transaction(name, 'readwrite'); t.objectStore(name).delete(key); t.oncomplete = res; t.onerror = res; }); } catch (e) {}
  }
  async config() { return DEFAULT_MAP; }
  async profiles() {
    const acts = await this.all('acts');
    return (await this.all('profiles')).map(p => Object.assign({}, p, { count: acts.filter(a => a.serial === p.serial).length }))
      .sort((a, b) => (b.lastSync || 0) - (a.lastSync || 0));
  }
  async saveProfile(p) {
    const old = (await this.all('profiles')).find(x => x.serial === p.serial) || { createdAt: Math.floor(Date.now() / 1000) };
    const v = Object.assign({}, old, Object.fromEntries(Object.entries(p).filter(([k, x]) => x !== '' && x != null && k !== 'synced')));
    if (p.synced) v.lastSync = Math.floor(Date.now() / 1000);
    await this.put('profiles', v); return v;
  }
  async activities(serial) {
    return (await this.all('acts')).filter(a => a.serial === serial).map(a => {
      const s = Object.assign({}, a); delete s.pts; delete s.hr; delete s.laps; delete s.raw; s.hasTrack = !!(a.pts && a.pts.length > 1); s.hasRaw = !!a.raw; return s;
    }).sort((a, b) => b.start - a.start);
  }
  async activity(id) { const a = (await this.all('acts')).find(x => x.id === id); if (!a) throw new Error('HTTP 404'); return Object.assign({ hasTrack: !!(a.pts && a.pts.length > 1), hasRaw: !!a.raw }, a); }
  async add(serial, list) {
    const have = new Set((await this.all('acts')).map(a => a.id)); let added = 0;
    for (const a of list) { if (have.has(a.id)) continue; await this.put('acts', Object.assign({}, a, { serial })); added++; }
    return added;
  }
  async raw(id) { const a = (await this.all('acts')).find(x => x.id === id); if (!a || !a.raw) throw new Error('HTTP 404'); return a.raw; }
  async removeDemo() { for (const a of await this.all('acts')) if (a.src === 'demo') await this.del('acts', a.id); await this.del('profiles', 'DEMO'); }
}

async function openStore() {
  if (location.protocol.startsWith('http')) {
    try {
      const r = await fetch('api/health', { cache: 'no-store' });
      if (r.ok && (r.headers.get('content-type') || '').includes('json') && (await r.json()).app === 'p21-track') return new ServerStore();
    } catch (e) {}
  }
  return new LocalStore().open();
}
