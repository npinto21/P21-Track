// p21 Track — servidor mínimo: ficheiros estáticos + API JSON sobre SQLite.
// Sem dependências externas: usa apenas node:http e node:sqlite (Node 22+).
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT) || 8080;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PASSWORD = process.env.APP_PASSWORD || '';
const PUBLIC = path.join(__dirname, 'public');
const VERSION = '1.1.0';
// Mapas: OpenStreetMap por omissão (sem chave). Para outro fornecedor, define MAP_TILE_URL
// e, se precisar, MAP_API_KEY (substitui {key} no endereço). Com chave, o servidor faz de
// proxy dos mosaicos em /api/tiles/...: a chave nunca chega ao browser.
const MAP_KEY = process.env.MAP_API_KEY || '';
const TILE_SRC = {
  light: process.env.MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  dark: process.env.MAP_TILE_URL_DARK || ''
};
const needsProxy = u => !!u && /\{key\}/.test(u);
const publicTileUrl = (style, u) => !u ? '' : needsProxy(u) ? `api/tiles/${style}/{z}/{x}/{y}` : u;
const MAP = {
  url: publicTileUrl('light', TILE_SRC.light),
  darkUrl: publicTileUrl('dark', TILE_SRC.dark),
  attribution: process.env.MAP_ATTRIBUTION || '© OpenStreetMap contributors',
  maxZoom: Number(process.env.MAP_MAX_ZOOM) || 19
};
if ((needsProxy(TILE_SRC.light) || needsProxy(TILE_SRC.dark)) && !MAP_KEY) console.warn('MAP_TILE_URL usa {key}, mas MAP_API_KEY está vazia.');

// Cache em memória dos mosaicos (poupa pedidos ao fornecedor e a quota da chave).
const tileCache = new Map(), TILE_CACHE_MAX = 2000;
async function proxyTile(res, style, z, x, y) {
  const tpl = TILE_SRC[style];
  if (!needsProxy(tpl)) return send(res, 404, { error: 'not found' });
  const n = 2 ** z;
  if (z > MAP.maxZoom || x >= n || y >= n) return send(res, 400, { error: 'invalid tile' });
  const ck = `${style}/${z}/${x}/${y}`;
  let hit = tileCache.get(ck);
  if (!hit) {
    const url = tpl.replace(/\{z\}/g, z).replace(/\{x\}/g, x).replace(/\{y\}/g, y).replace(/\{s\}/g, 'a').replace(/\{r\}/g, '')
      .replace(/\{key\}/g, encodeURIComponent(MAP_KEY));
    let r;
    try { r = await fetch(url, { headers: { 'User-Agent': `p21-track/${VERSION}` }, signal: AbortSignal.timeout(10000) }); }
    catch (e) { return send(res, 502, { error: 'tile provider unreachable' }); }
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !type.startsWith('image/')) return send(res, 502, { error: 'tile provider error ' + r.status });
    hit = { type, body: Buffer.from(await r.arrayBuffer()) };
    tileCache.set(ck, hit);
    if (tileCache.size > TILE_CACHE_MAX) tileCache.delete(tileCache.keys().next().value);
  } else { tileCache.delete(ck); tileCache.set(ck, hit); }
  return send(res, 200, hit.body, { 'Content-Type': hit.type, 'Cache-Control': 'private, max-age=86400' });
}

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'p21-track.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS profiles (
    serial     TEXT PRIMARY KEY,
    name       TEXT NOT NULL DEFAULT '',
    model      TEXT NOT NULL DEFAULT '',
    firmware   TEXT NOT NULL DEFAULT '',
    max_hr     INTEGER,
    created_at INTEGER NOT NULL,
    last_sync  INTEGER
  );
  CREATE TABLE IF NOT EXISTS activities (
    id         TEXT PRIMARY KEY,
    serial     TEXT NOT NULL REFERENCES profiles(serial),
    start      INTEGER NOT NULL,
    off        INTEGER NOT NULL DEFAULT 0,
    type       INTEGER NOT NULL DEFAULT 0,
    src        TEXT NOT NULL,
    dur        REAL NOT NULL DEFAULT 0,
    dist       REAL NOT NULL DEFAULT 0,
    cal        INTEGER NOT NULL DEFAULT 0,
    avg_hr     INTEGER,
    max_hr     INTEGER,
    has_track  INTEGER NOT NULL DEFAULT 0,
    file_key   TEXT,
    thumb      TEXT,
    track      TEXT,
    raw        BLOB,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS activities_serial_start ON activities(serial, start DESC);
`);

const SERIAL_RE = /^[A-Za-z0-9_-]{1,40}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,96}$/;
const now = () => Math.floor(Date.now() / 1000);

const q = {
  profiles: db.prepare(`SELECT p.*, (SELECT COUNT(*) FROM activities a WHERE a.serial = p.serial) AS count
                        FROM profiles p ORDER BY p.last_sync DESC, p.created_at`),
  profile: db.prepare('SELECT * FROM profiles WHERE serial = ?'),
  upsertProfile: db.prepare(`INSERT INTO profiles (serial, name, model, firmware, max_hr, created_at, last_sync)
      VALUES (:serial, :name, :model, :firmware, :max_hr, :now, :last_sync)
      ON CONFLICT(serial) DO UPDATE SET
        name = COALESCE(NULLIF(:name, ''), name), model = COALESCE(NULLIF(:model, ''), model),
        firmware = COALESCE(NULLIF(:firmware, ''), firmware), max_hr = COALESCE(:max_hr, max_hr),
        last_sync = COALESCE(:last_sync, last_sync)`),
  list: db.prepare(`SELECT id, serial, start, off, type, src, dur, dist, cal, avg_hr, max_hr, has_track, file_key, thumb
                    FROM activities WHERE serial = ? ORDER BY start DESC`),
  get: db.prepare('SELECT id, serial, start, off, type, src, dur, dist, cal, avg_hr, max_hr, has_track, file_key, track, raw IS NOT NULL AS has_raw FROM activities WHERE id = ?'),
  raw: db.prepare('SELECT raw, start FROM activities WHERE id = ?'),
  insert: db.prepare(`INSERT INTO activities (id, serial, start, off, type, src, dur, dist, cal, avg_hr, max_hr, has_track, file_key, thumb, track, raw, created_at)
      VALUES (:id, :serial, :start, :off, :type, :src, :dur, :dist, :cal, :avg_hr, :max_hr, :has_track, :file_key, :thumb, :track, :raw, :now)
      ON CONFLICT(id) DO NOTHING`)
};

const profileOut = r => r && ({ serial: r.serial, name: r.name, model: r.model, firmware: r.firmware, maxHr: r.max_hr, createdAt: r.created_at, lastSync: r.last_sync, count: r.count });
const actOut = r => {
  const a = { id: r.id, serial: r.serial, start: r.start, off: r.off, type: r.type, src: r.src, dur: r.dur, dist: r.dist, cal: r.cal,
    avgHr: r.avg_hr || undefined, maxHr: r.max_hr || undefined, hasTrack: !!r.has_track, fileKey: r.file_key || undefined };
  if (r.thumb) a.thumb = JSON.parse(r.thumb);
  if (r.track) Object.assign(a, JSON.parse(r.track));
  if (r.has_raw) a.hasRaw = true;
  return a;
};

function send(res, code, data, headers = {}) {
  const body = Buffer.isBuffer(data) ? data : Buffer.from(JSON.stringify(data));
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}
function readBody(req, limit = 64 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > limit) { reject(Object.assign(new Error('Payload too large'), { code: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { reject(Object.assign(new Error('Invalid JSON'), { code: 400 })); } });
    req.on('error', reject);
  });
}
function authorized(req) {
  if (!PASSWORD) return true;
  const m = /^Basic (.+)$/.exec(req.headers.authorization || '');
  if (!m) return false;
  const pass = Buffer.from(m[1], 'base64').toString('utf8').split(':').slice(1).join(':');
  const a = crypto.createHash('sha256').update(pass).digest(), b = crypto.createHash('sha256').update(PASSWORD).digest();
  return crypto.timingSafeEqual(a, b);
}
const num = (v, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
const int = v => (typeof v === 'number' && isFinite(v) ? Math.round(v) : null);

async function api(req, res, url) {
  const p = url.pathname, m = req.method;
  let r;
  if (p === '/api/health') return send(res, 200, { app: 'p21-track', version: VERSION, storage: 'sqlite' });
  if (p === '/api/config') return send(res, 200, { map: MAP });
  if ((r = /^\/api\/tiles\/(light|dark)\/(\d{1,2})\/(\d{1,7})\/(\d{1,7})(?:\.png)?$/.exec(p)) && m === 'GET')
    return proxyTile(res, r[1], +r[2], +r[3], +r[4]);

  if (p === '/api/profiles' && m === 'GET') return send(res, 200, q.profiles.all().map(profileOut));

  if ((r = /^\/api\/profiles\/([^/]+)$/.exec(p)) && m === 'PUT') {
    const serial = decodeURIComponent(r[1]); if (!SERIAL_RE.test(serial)) return send(res, 400, { error: 'invalid serial' });
    const b = await readBody(req, 64 * 1024);
    q.upsertProfile.run({ serial, name: String(b.name || '').slice(0, 80), model: String(b.model || '').slice(0, 80), firmware: String(b.firmware || '').slice(0, 40),
      max_hr: b.maxHr == null ? null : Math.max(100, Math.min(240, int(b.maxHr) || 190)), now: now(), last_sync: b.synced ? now() : null });
    return send(res, 200, profileOut(q.profile.get(serial)));
  }

  if ((r = /^\/api\/profiles\/([^/]+)\/activities$/.exec(p))) {
    const serial = decodeURIComponent(r[1]); if (!SERIAL_RE.test(serial)) return send(res, 400, { error: 'invalid serial' });
    if (m === 'GET') return send(res, 200, q.list.all(serial).map(actOut));
    if (m === 'POST') {
      if (!q.profile.get(serial)) q.upsertProfile.run({ serial, name: '', model: '', firmware: '', max_hr: null, now: now(), last_sync: null });
      const b = await readBody(req);
      const list = Array.isArray(b.activities) ? b.activities : [];
      let added = 0;
      db.exec('BEGIN');
      try {
        for (const a of list) {
          if (!a || !ID_RE.test(String(a.id || ''))) continue;
          const track = (a.pts && a.pts.length) || (a.hr && a.hr.length) || (a.laps && a.laps.length) ? JSON.stringify({ pts: a.pts || [], hr: a.hr || [], laps: a.laps || [] }) : null;
          const info = q.insert.run({
            id: a.id, serial, start: int(a.start) || 0, off: int(a.off) || 0, type: int(a.type) || 0, src: String(a.src || 'ttbin').slice(0, 10),
            dur: num(a.dur), dist: num(a.dist), cal: int(a.cal) || 0, avg_hr: int(a.avgHr), max_hr: int(a.maxHr),
            has_track: a.pts && a.pts.length > 1 ? 1 : 0, file_key: a.fileKey ? String(a.fileKey).slice(0, 40) : null,
            thumb: a.thumb ? JSON.stringify(a.thumb) : null, track, raw: a.raw ? Buffer.from(String(a.raw), 'base64') : null, now: now()
          });
          added += Number(info.changes);
        }
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      return send(res, 200, { added });
    }
  }

  if ((r = /^\/api\/activities\/([^/]+)$/.exec(p)) && m === 'GET') {
    const id = decodeURIComponent(r[1]); if (!ID_RE.test(id)) return send(res, 400, { error: 'invalid id' });
    const row = q.get.get(id); return row ? send(res, 200, actOut(row)) : send(res, 404, { error: 'not found' });
  }
  if ((r = /^\/api\/activities\/([^/]+)\/ttbin$/.exec(p)) && m === 'GET') {
    const id = decodeURIComponent(r[1]); if (!ID_RE.test(id)) return send(res, 400, { error: 'invalid id' });
    const row = q.raw.get(id); if (!row || !row.raw) return send(res, 404, { error: 'not found' });
    return send(res, 200, Buffer.from(row.raw), { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="p21track-${row.start}.ttbin"` });
  }
  return send(res, 404, { error: 'not found' });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname); if (rel.endsWith('/')) rel += 'index.html';
  const file = path.normalize(path.join(PUBLIC, rel));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, { error: 'forbidden' });
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, { error: 'not found' });
    const ext = path.extname(file);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' });
    res.end(data);
  });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (!authorized(req)) return send(res, 401, { error: 'authentication required' }, { 'WWW-Authenticate': 'Basic realm="p21 Track", charset="UTF-8"' });
  try {
    if (url.pathname.startsWith('/api/')) return await api(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'method not allowed' });
    serveStatic(req, res, url);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, e.code >= 400 && e.code < 600 ? e.code : 500, { error: e.message });
  }
}).listen(PORT, () => console.log(`p21 Track ${VERSION} em http://0.0.0.0:${PORT} · dados em ${DATA_DIR}${PASSWORD ? ' · password ativa' : ''}`));

for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { try { db.close(); } catch (e) {} process.exit(0); });
