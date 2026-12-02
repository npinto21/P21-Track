/* ---- core: protocolo do relógio e leitura de ficheiros (sem DOM) ---- */
/* Códigos de atividade do relógio -> categoria. Os nomes vêm de i18n.js (type_<n>). */
const TYPE_CAT = { 0: 'run', 1: 'bike', 2: 'free', 7: 'run', 8: 'free', 9: 'free', 10: 'free', 11: 'bike', 14: 'run', 15: 'free', 16: 'free' };
const typeCat = t => TYPE_CAT[t] || 'free';
const MODELS = { 0x7474: 'Runner / Multi-Sport', 0x7475: 'Spark / Runner 2', 0x7477: 'Spark / Runner 2/3' };
const dv = a => new DataView(a.buffer, a.byteOffset, a.byteLength);
const be32 = n => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

/* Só leitura: qualquer comando fora desta lista é recusado antes de chegar ao relógio.
   Ficam de fora, de propósito: 0x02 abrir p/ escrita, 0x03 apagar, 0x04 escrever,
   0x0e formatar, 0x10 reiniciar, 0x1d reiniciar GPS. */
const READ_ONLY = new Set([0x05, 0x06, 0x07, 0x0a, 0x0c, 0x11, 0x12, 0x14, 0x20, 0x21]);
const FILE_PREFS = 0x00f20000;

class Watch {
  constructor(dev) {
    this.dev = dev; this.ctr = 0x30; this.wait = null; this.q = Promise.resolve();
    dev.addEventListener('inputreport', e => {
      const d = new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength);
      const w = this.wait; if (w) { this.wait = null; w(d); }
    });
  }
  static async connect() {
    const list = await navigator.hid.requestDevice({ filters: [{ vendorId: 0x1390 }] });
    if (!list.length) throw new Error('NO_DEVICE');
    if (!list[0].opened) await list[0].open();
    return new Watch(list[0]);
  }
  cmd(c, payload = [], timeout = 5000) {
    const run = async () => {
      if (!READ_ONLY.has(c)) throw new Error('Blocked: p21 Track only reads from the watch.');
      this.ctr = this.ctr >= 0x7f ? 0x30 : this.ctr + 1;
      const n = this.ctr, out = new Uint8Array(63);
      out.set([payload.length + 2, n, c, ...payload]);
      const reply = new Promise((res, rej) => {
        this.wait = res;
        setTimeout(() => { if (this.wait === res) { this.wait = null; rej(new Error('O relógio não respondeu.')); } }, timeout);
      });
      await this.dev.sendReport(9, out);
      const r = await reply;
      if (r[1] !== n || r[2] !== (c === 0x07 ? 0x09 : c)) throw new Error('WATCH_BAD_REPLY');
      return r.slice(3, 3 + r[0] - 2);
    };
    const p = this.q.then(run, run); this.q = p.catch(() => {}); return p;
  }
  async info() {
    const fw = await this.cmd(0x21);
    return { firmware: String.fromCharCode(...fw).replace(/\0.*$/, ''), productId: this.dev.productId, model: MODELS[this.dev.productId] || 'TomTom GPS Watch' };
  }
  async list() {
    const files = [];
    let r = await this.cmd(0x11, [0, 0, 0, 0, 0, 0, 0, 0]);
    for (let i = 0; i < 3000; i++) {
      const v = dv(r);
      if (r.length < 20 || v.getUint32(16)) break;
      files.push({ id: v.getUint32(4), size: v.getUint32(12) });
      r = await this.cmd(0x12);
    }
    await this.cmd(0x0a).catch(() => {});
    return files;
  }
  async read(id, onProgress) {
    const idb = be32(id);
    const o = await this.cmd(0x06, idb);
    if (o.length >= 20 && dv(o).getUint32(16) !== 0) throw new Error('OPEN_FAILED 0x' + id.toString(16));
    try {
      const size = dv(await this.cmd(0x05, idb)).getUint32(12);
      const buf = new Uint8Array(size);
      for (let off = 0; off < size;) {
        const len = Math.min(50, size - off);
        const d = await this.cmd(0x07, [...idb, ...be32(len)]);
        buf.set(d.slice(8, 8 + len), off); off += len;
        if (onProgress) onProgress(off, size);
      }
      return buf;
    } finally { await this.cmd(0x0c, idb).catch(() => {}); }
  }
}

/* Resumos do histórico (ficheiros 0x0083xxxx). Datas em hora local do relógio. */
function parseHistory(b) {
  const v = dv(b), out = [];
  if (b.length < 12) return out;
  const elen = v.getUint16(6, true), cnt = v.getUint16(8, true);
  if (!elen) return out;
  const ok = (dur, dist) => dur > 0 && dur < 172800 && isFinite(dist) && dist >= 0 && dist < 1e6;
  for (let i = 0; i < cnt; i++) {
    const o = 12 + i * elen;
    if (o + Math.min(elen, 69) > b.length) break;
    let Y = v.getUint32(o + 13, true); if (Y < 100) Y += 2000;
    const M = v.getUint32(o + 17, true), D = v.getUint32(o + 21, true);
    const h = v.getUint32(o + 33, true), mi = v.getUint32(o + 37, true), s = v.getUint32(o + 41, true);
    if (Y < 2010 || Y > 2040 || M < 1 || M > 12 || D < 1 || D > 31) continue;
    let base = o + 53; // Runner / Multi-Sport
    if (!ok(v.getUint32(base, true), v.getFloat32(base + 4, true)) && o + 72 <= b.length) base = o + 56; // Spark
    const dur = v.getUint32(base, true), dist = v.getFloat32(base + 4, true), cal = v.getUint32(base + 8, true);
    if (!ok(dur, dist)) continue;
    out.push({
      type: b[o + 4], start: Date.UTC(Y, M - 1, D, h, mi, s) / 1000, off: 0,
      dur, dist: Math.round(dist), cal: cal < 20000 ? cal : 0
    });
  }
  return out;
}

/* Atividade completa (.ttbin, ficheiros 0x0091xxxx). Formato descrito pelo projeto ttwatch. */
function parseTTBIN(b) {
  const v = dv(b);
  if (b[0] !== 0x20) throw new Error('NOT_TTBIN');
  const ver = v.getUint16(1, true);
  let p = 3 + (ver <= 9 ? 3 : ver === 10 ? 6 : NaN);
  if (isNaN(p)) throw new Error('TTBIN_VERSION ' + ver);
  const startLocal = v.getUint32(p + 2, true);
  const off = v.getInt32(p + 106, true);
  const n = b[p + 111];
  const lens = {};
  for (let i = 0; i < n; i++) lens[b[p + 112 + i * 3]] = v.getUint16(p + 113 + i * 3, true);
  p += 112 + n * 3;
  const t0 = startLocal - off; // UTC
  const a = { type: 0, start: startLocal, off, dur: 0, dist: 0, cal: 0, pts: [], hr: [], laps: [] };
  let summary = false, statusType = null;
  while (p < b.length) {
    const tag = b[p], L = lens[tag];
    if (!L) break;
    if (p + L > b.length) break;
    const q = p + 1;
    switch (tag) {
      case 0x27: a.type = b[q]; a.dist = v.getFloat32(q + 1, true); a.dur = v.getUint32(q + 5, true); a.cal = v.getUint16(q + 9, true); summary = true; break;
      case 0x21: if (statusType === null) statusType = b[q + 1]; break;
      case 0x22: {
        const ts = v.getUint32(q + 12, true), lat = v.getInt32(q, true) / 1e7, lon = v.getInt32(q + 4, true) / 1e7;
        if (ts !== 0xffffffff && (lat || lon)) a.pts.push([ts - t0, +lat.toFixed(6), +lon.toFixed(6), +v.getFloat32(q + 18, true).toFixed(2), +v.getFloat32(q + 22, true).toFixed(1)]);
        break;
      }
      case 0x25: { const bpm = b[q]; if (bpm > 0) a.hr.push([v.getUint32(q + 2, true) - off - t0, bpm]); break; }
      case 0x2f: a.laps.push([v.getUint32(q, true), v.getFloat32(q + 4, true), v.getUint16(q + 8, true)]); break;
    }
    p += L;
  }
  if (!summary) {
    if (statusType !== null) a.type = statusType;
    const last = a.pts[a.pts.length - 1];
    if (last) { a.dur = last[0]; a.dist = last[4]; }
    else if (a.hr.length) a.dur = a.hr[a.hr.length - 1][0];
  }
  a.dist = Math.round(a.dist);
  finishStats(a);
  return a;
}

function finishStats(a) {
  if (a.hr && a.hr.length) {
    let s = 0, m = 0; for (const [, h] of a.hr) { s += h; if (h > m) m = h; }
    a.avgHr = Math.round(s / a.hr.length); a.maxHr = m;
  }
  return a;
}

/* preferences.xml (0x00f20000): só para ler o nome do relógio. */
function watchNameFrom(bytes) {
  const xml = new TextDecoder().decode(bytes);
  const m = /<watchName>([^<]*)<\/watchName>/i.exec(xml);
  return m ? m[1].trim().slice(0, 60) : '';
}
/* Percurso reduzido (≈60 pontos) para miniaturas nas listas. */
function thumbOf(pts) {
  if (!pts || pts.length < 2) return null;
  const step = Math.max(1, Math.floor(pts.length / 60)), out = [];
  for (let i = 0; i < pts.length; i += step) out.push([pts[i][1], pts[i][2]]);
  const l = pts[pts.length - 1]; out.push([l[1], l[2]]);
  return out;
}

function toGPX(a) {
  const iso = t => new Date((a.start - a.off + t) * 1000).toISOString().replace('.000', '');
  const hrAt = t => { let best = null, d = 1e9; for (const [ht, h] of a.hr || []) { const x = Math.abs(ht - t); if (x < d) { d = x; best = h; } else if (ht > t) break; } return d <= 5 ? best : null; };
  const pts = (a.pts || []).map(([t, la, lo]) => {
    const h = hrAt(t);
    return `<trkpt lat="${la}" lon="${lo}"><time>${iso(t)}</time>${h ? `<extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${h}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions>` : ''}</trkpt>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="p21 Track" xmlns="http://www.topografix.com/GPX/1/1" xmlns:gpxtpx="http://www.garmin.com/xmlschemas/TrackPointExtension/v1">
<metadata><time>${iso(0)}</time></metadata>
<trk><name>p21 Track ${typeCat(a.type) === 'bike' ? 'ride' : 'activity'}</name><type>${typeCat(a.type) === 'bike' ? 'cycling' : typeCat(a.type) === 'run' ? 'running' : 'other'}</type><trkseg>
${pts}
</trkseg></trk></gpx>`;
}

if (typeof module !== 'undefined') module.exports = { parseTTBIN, parseHistory, toGPX, finishStats, READ_ONLY, typeCat, thumbOf, watchNameFrom, Watch };
