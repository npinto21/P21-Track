/* p21 Track — interface. Depende de core.js, store.js e i18n.js. */
{
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pref = { get(k, d) { try { const v = localStorage.getItem('p21.' + k); return v == null ? d : v; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('p21.' + k, v); } catch (e) {} } };

/* ---------- idioma ---------- */
let theme = pref.get('theme', 'system');
function applyTheme() { if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme; else delete document.documentElement.dataset.theme; }
let lang = pref.get('lang', (navigator.language || 'en').toLowerCase().startsWith('pt') ? 'pt' : 'en');
const t = (k, v) => { const s = (P21_I18N[lang] && P21_I18N[lang][k]) ?? P21_I18N.en[k] ?? k; return v ? s.replace(/\{(\w+)\}/g, (_, n) => v[n] ?? '') : s; };
let F = {};
function setLocale() {
  const L = lang === 'pt' ? 'pt-PT' : 'en-GB';
  document.documentElement.lang = L;
  F = {
    L,
    date: new Intl.DateTimeFormat(L, { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
    dateS: new Intl.DateTimeFormat(L, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }),
    time: new Intl.DateTimeFormat(L, { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }),
    mon: new Intl.DateTimeFormat(L, { timeZone: 'UTC', month: 'short' }),
    n: (x, d = 0) => Number(x).toLocaleString(L, { minimumFractionDigits: d, maximumFractionDigits: d })
  };
}
setLocale();
const km = m => F.n(m / 1000, m < 100000 ? 2 : 1);
const hms = s => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const hrs = s => F.n(s / 3600, s < 36000 ? 1 : 0);
const pace = (m, s) => m > 50 ? hms(s / (m / 1000)) : '–';
const speed = (m, s) => s > 0 ? F.n(m / s * 3.6, 1) : '–';
const yearOf = s => new Date(s * 1000).getUTCFullYear();
const typeName = n => P21_I18N[lang]['type_' + n] || t('type_x');
const COL = { run: '#ff5a36', bike: '#2f6bff', free: '#0fa596', hr: '#e5245a', pace: '#0fa596' };
const ZONES = [['zone_sprint', .9, '#e5245a'], ['zone_speed', .8, '#ff7a3d'], ['zone_endure', .7, '#f2b134'], ['zone_fat', .6, '#2bb673'], ['zone_easy', 0, '#5b8def']];
const hidOK = 'hid' in navigator && !(document.featurePolicy && document.featurePolicy.allowsFeature && !document.featurePolicy.allowsFeature('hid'));

/* ---------- estado ---------- */
let store = null, mapCfg = null, profiles = [], active = null, acts = [], watch = null, map = null, stopReplay = null;
const ui = { period: 'all', sport: 'all', listSport: 'all', listYear: 'all', tab: 'splits' };
const cache = new Map();
const profile = () => profiles.find(p => p.serial === active) || null;
const toast = msg => { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(el._h); el._h = setTimeout(() => el.classList.remove('show'), 3000); };

async function loadProfiles() {
  profiles = await store.profiles();
  if (!profiles.some(p => p.serial === active)) active = (profiles.find(p => p.serial === pref.get('profile')) || profiles[0] || {}).serial || null;
  if (active) pref.set('profile', active);
  acts = active ? await store.activities(active) : [];
  renderChrome();
}

/* ---------- moldura: menu, perfil, idioma ---------- */
function renderChrome() {
  for (const a of document.querySelectorAll('[data-i18n]')) a.textContent = t(a.dataset.i18n);
  const sel = $('#profileSel');
  sel.innerHTML = profiles.map(p => `<option value="${esc(p.serial)}"${p.serial === active ? ' selected' : ''}>${esc(p.name || p.serial)}</option>`).join('');
  $('#profileWrap').hidden = profiles.length < 2;
  for (const b of document.querySelectorAll('[data-lang]')) b.setAttribute('aria-pressed', b.dataset.lang === lang);
  for (const b of document.querySelectorAll('[data-theme-set]')) { b.setAttribute('aria-pressed', b.dataset.themeSet === theme); if (b.closest('#themeSeg')) { b.title = t('theme_' + b.dataset.themeSet); b.setAttribute('aria-label', b.title); } }
  $('#themeSeg').setAttribute('aria-label', t('theme'));
  $('#syncBtn').title = hidOK ? '' : t('sync_unavailable_short');
  document.title = 'p21 Track';
}
function setNav(view) { for (const a of document.querySelectorAll('.nav a')) a.toggleAttribute('aria-current', a.dataset.view === view); }

/* ---------- desenho ---------- */
function routeProj(pts, W, H, pad) {
  let a = 90, b = -90, c = 180, d = -180;
  for (const p of pts) { if (p[0] < a) a = p[0]; if (p[0] > b) b = p[0]; if (p[1] < c) c = p[1]; if (p[1] > d) d = p[1]; }
  const k = Math.cos((a + b) / 2 * Math.PI / 180), w = (d - c) * k || 1e-6, h = (b - a) || 1e-6;
  const s = Math.min((W - 2 * pad) / w, (H - 2 * pad) / h), ox = (W - w * s) / 2, oy = (H - h * s) / 2;
  return (lat, lon) => [ox + (lon - c) * k * s, oy + (b - lat) * s];
}
function routePath(ll, W, H, pad) {
  if (!ll || ll.length < 2) return '';
  const f = routeProj(ll, W, H, pad), step = Math.max(1, Math.floor(ll.length / 400));
  let out = '';
  for (let i = 0; i < ll.length; i += step) { const [x, y] = f(ll[i][0], ll[i][1]); out += (out ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); }
  return out;
}
const thumbSvg = (a, size) => a.thumb && a.thumb.length > 1
  ? `<svg class="thumb" viewBox="0 0 ${size} ${size}" aria-hidden="true"><path d="${routePath(a.thumb, size, size, size * .12)}" fill="none" stroke="${COL[typeCat(a.type)]}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`
  : `<svg class="thumb" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${size * .22}" fill="none" stroke="var(--line)" stroke-width="2" stroke-dasharray="3 4"/></svg>`;
function smooth(arr, win) { const out = []; let s = 0; for (let i = 0; i < arr.length; i++) { s += arr[i]; if (i >= win) s -= arr[i - win]; out.push(s / Math.min(i + 1, win)); } return out; }
function nearest(xs, v) { let lo = 0, hi = xs.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] < v) lo = m; else hi = m; } return Math.abs(xs[lo] - v) <= Math.abs(xs[hi] - v) ? lo : hi; }

function barsChart(el, cols) {
  const draw = () => {
    const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return;
    const max = Math.max(1, ...cols.map(c => c.run + c.bike + c.free));
    const B = 24, T = 20, gap = W / cols.length, bw = Math.min(46, Math.max(6, gap * .6));
    const labelEvery = Math.ceil(cols.length / Math.max(1, Math.floor(W / 46)));
    let g = `<line x1="0" x2="${W}" y1="${H - B}" y2="${H - B}" stroke="rgba(255,255,255,.18)"/>`;
    cols.forEach((c, i) => {
      let y = H - B; const x = i * gap + (gap - bw) / 2;
      for (const k of ['run', 'bike', 'free']) { const h = c[k] / max * (H - B - T); if (h > .5) { g += `<rect x="${x.toFixed(1)}" y="${(y - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${COL[k]}"><title>${esc(c.label)}: ${km((c.run + c.bike + c.free) * 1000)} km</title></rect>`; y -= h; } }
      if (i % labelEvery === 0) g += `<text x="${(i * gap + gap / 2).toFixed(1)}" y="${H - 7}" text-anchor="middle" font-size="11" fill="#9aa1ad">${esc(c.label)}</text>`;
    });
    g += `<text x="${W}" y="12" text-anchor="end" font-size="11" fill="#9aa1ad">${esc(km(max * 1000))} km</text>`;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('chart_distance'))}">${g}</svg>`;
  };
  new ResizeObserver(draw).observe(el); draw();
}

/* Gráfico combinado com cursor partilhado (séries com escalas próprias no mesmo eixo de tempo) */
function comboChart(el, series, onHover, extra) {
  const vis = new Set(series.map(s => s.key));
  const L = 50, R = 50, T = 12, B = 26;
  const x0 = Math.min(...series.map(s => s.xs[0])), x1 = Math.max(...series.map(s => s.xs[s.xs.length - 1]));
  let W = 0, H = 0, shown = [];
  const X = x => L + (x - x0) / (x1 - x0 || 1) * (W - L - R);
  const draw = () => {
    W = el.clientWidth; H = el.clientHeight; if (!W || !H) return;
    shown = series.filter(s => vis.has(s.key));
    const one = shown.length === 1;
    let g = '';
    for (let i = 0; i <= 3; i++) { const y = T + i * (H - T - B) / 3; g += `<line x1="${L}" x2="${W - R}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--line)"/>`; }
    for (const s of shown) {
      let lo = Math.min(...s.ys), hi = Math.max(...s.ys);
      if (s.min != null) lo = Math.min(lo, s.min);
      if (hi - lo < 1e-6) hi = lo + 1;
      const pv = (hi - lo) * .08; lo -= pv; hi += pv;
      const frac = v => (v - lo) / (hi - lo);
      s.Y = v => s.invert ? T + frac(v) * (H - T - B) : H - B - frac(v) * (H - T - B);
      const left = one || s.axis === 'left';
      for (let i = 0; i <= 3; i++) {
        const y = T + i * (H - T - B) / 3, f = 1 - i / 3, v = s.invert ? lo + (1 - f) * (hi - lo) : lo + f * (hi - lo);
        g += `<text x="${left ? L - 7 : W - R + 7}" y="${(y + 4).toFixed(1)}" text-anchor="${left ? 'end' : 'start'}" font-size="11" fill="${s.color}">${esc(s.fmt(v))}</text>`;
      }
      const step = Math.max(1, Math.floor(s.xs.length / (W * 1.5)));
      let d = ''; for (let i = 0; i < s.xs.length; i += step) d += (d ? 'L' : 'M') + X(s.xs[i]).toFixed(1) + ' ' + s.Y(s.ys[i]).toFixed(1);
      if (one) { const base = s.invert ? T : H - B; g += `<defs><linearGradient id="cg${s.key}" x1="0" y1="${s.invert ? 1 : 0}" x2="0" y2="${s.invert ? 0 : 1}"><stop offset="0" stop-color="${s.color}" stop-opacity=".25"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient></defs><path d="${d}L${X(s.xs[s.xs.length - 1]).toFixed(1)} ${base}L${X(s.xs[0]).toFixed(1)} ${base}Z" fill="url(#cg${s.key})"/>`; }
      g += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"/>`;
    }
    const xt = [0, .25, .5, .75, 1].filter((f, i) => W >= 520 || i % 2 === 0);
    g += xt.map((f, i) => `<text x="${X(x0 + f * (x1 - x0)).toFixed(1)}" y="${H - 7}" text-anchor="${i === 0 ? 'start' : i === xt.length - 1 ? 'end' : 'middle'}" font-size="11" fill="var(--mute)">${hms(x0 + f * (x1 - x0))}</text>`).join('');
    g += `<g class="hov" style="display:none"><line y1="${T}" y2="${H - B}" stroke="var(--ink)" stroke-opacity=".45" stroke-dasharray="3 3"/>${shown.map(s => `<circle r="4.5" fill="${s.color}" stroke="var(--card)" stroke-width="2"/>`).join('')}</g>`;
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(shown.map(s => s.label).join(' + '))}">${g}</svg><div class="tip"></div>`;
  };
  const hide = () => { const h = el.querySelector('.hov'), tip = el.querySelector('.tip'); if (h) h.style.display = 'none'; if (tip) tip.style.display = 'none'; };
  const at = tm => {
    const h = el.querySelector('.hov'), tip = el.querySelector('.tip'); if (!h || !shown.length) return;
    const x = X(tm); h.style.display = ''; const ln = h.querySelector('line'); ln.setAttribute('x1', x); ln.setAttribute('x2', x);
    const rows = [`<b>${hms(tm)}</b>${extra ? esc(extra(tm)) : ''}`];
    h.querySelectorAll('circle').forEach((c, i) => {
      const s = shown[i], v = s.ys[nearest(s.xs, tm)];
      c.setAttribute('cx', x); c.setAttribute('cy', s.Y(v));
      rows.push(`<span><i style="background:${s.color}"></i>${esc(s.tip(v))}</span>`);
    });
    tip.innerHTML = rows.join(''); tip.style.display = 'block';
    const tw = tip.offsetWidth; tip.style.left = Math.min(W - tw - 4, Math.max(4, x + 12 + tw > W ? x - tw - 12 : x + 12)) + 'px';
  };
  const move = e => {
    const r = el.getBoundingClientRect(), px = e.clientX - r.left;
    if (px < L - 4 || px > W - R + 4) { hide(); onHover(null); return; }
    const tm = x0 + Math.min(1, Math.max(0, (px - L) / (W - L - R))) * (x1 - x0);
    at(tm); onHover(tm);
  };
  el.addEventListener('pointermove', move); el.addEventListener('pointerdown', move);
  el.addEventListener('pointerleave', () => { hide(); onHover(null); });
  new ResizeObserver(draw).observe(el); draw();
  return { show(keys) { vis.clear(); keys.forEach(k => vis.add(k)); draw(); }, at, hide, x0, x1 };
}

/* ---------- cálculos ---------- */
function splitsOf(a, unit) {
  const out = []; if (!a.pts || a.pts.length < 2) return out;
  const hr = a.hr || []; let next = unit, lt = 0, ld = 0, hi = 0;
  const hrAvg = (t0, t1) => { let s = 0, n = 0; while (hi < hr.length && hr[hi][0] < t0) hi++; for (let j = hi; j < hr.length && hr[j][0] <= t1; j++) { s += hr[j][1]; n++; } return n ? Math.round(s / n) : null; };
  for (const p of a.pts) {
    if (p[4] >= next) { out.push({ d: p[4] - ld, t: p[0] - lt, hr: hrAvg(lt, p[0]) }); lt = p[0]; ld = p[4]; next += unit; }
  }
  const last = a.pts[a.pts.length - 1];
  if (last[4] - ld > unit * .05) out.push({ d: last[4] - ld, t: last[0] - lt, hr: hrAvg(lt, last[0]), part: true });
  return out;
}
function zonesOf(a, maxHr) {
  const z = ZONES.map(() => 0); const hr = a.hr || [];
  for (let i = 0; i < hr.length; i++) {
    const dt = i + 1 < hr.length ? Math.min(10, Math.max(0, hr[i + 1][0] - hr[i][0])) : 1;
    const f = hr[i][1] / maxHr; z[ZONES.findIndex(Z => f >= Z[1])] += dt;
  }
  return z;
}

/* ---------- vistas ---------- */
function emptyState() {
  const local = store.mode === 'local';
  return `<section class="band"><div class="wrap">${notice()}<div class="empty">
    <svg viewBox="0 0 120 120" width="96" height="96" aria-hidden="true"><circle cx="60" cy="60" r="46" fill="none" stroke="var(--line)" stroke-width="6"/><path d="M30 74c12-4 14-26 30-26s14 18 30 12" fill="none" stroke="#ff5a36" stroke-width="6" stroke-linecap="round"/><circle cx="90" cy="60" r="6" fill="#ff5a36"/></svg>
    <h2>${t('empty_title')}</h2><p>${t('empty_body')}</p>
    <div class="row center">${hidOK ? `<button class="pri" data-act="sync">${t('sync')}</button>` : ''}<label class="btn" for="file">${t('import')}</label>${local ? `<button data-act="demo">${t('demo_load')}</button>` : ''}</div></div></div></section>`;
}
function notice() {
  if (hidOK) return '';
  return `<div class="note">${t('sync_unavailable_browser')}</div>`;
}
function statCols(a) {
  const c = typeCat(a.type), out = [];
  if (a.dist > 0) out.push([t('distance'), km(a.dist), 'km']);
  out.push([t('time'), hms(a.dur), '']);
  if (c === 'bike' && a.dist > 0) out.push([t('avg_speed'), speed(a.dist, a.dur), 'km/h']);
  else if (a.dist > 50) out.push([t('avg_pace'), pace(a.dist, a.dur), '/km']);
  if (a.avgHr) out.push([t('avg_hr'), a.avgHr, 'bpm']);
  return out;
}

function viewDashboard() {
  if (!acts.length) return emptyState();
  const years = [...new Set(acts.map(a => yearOf(a.start)))].sort((a, b) => b - a);
  if (ui.period !== 'all' && !years.includes(ui.period)) ui.period = 'all';
  const inPeriod = acts.filter(a => ui.period === 'all' || yearOf(a.start) === ui.period);
  const sel = inPeriod.filter(a => ui.sport === 'all' || typeCat(a.type) === ui.sport);
  const sum = (l, k) => l.reduce((s, a) => s + (a[k] || 0), 0);
  const cats = ['run', 'bike', 'free'].filter(k => inPeriod.some(a => typeCat(a.type) === k));
  const recs = cats.filter(k => ui.sport === 'all' || ui.sport === k).map(k => {
    const l = sel.filter(a => typeCat(a.type) === k); if (!l.length) return '';
    const far = l.reduce((b, a) => a.dist > b.dist ? a : b), long = l.reduce((b, a) => a.dur > b.dur ? a : b);
    const minD = k === 'bike' ? 10000 : 3000, fast = l.filter(a => a.dist >= minD && a.dur > 0).reduce((b, a) => !b || a.dist / a.dur > b.dist / b.dur ? a : b, null);
    const rec = (label, a, val) => a ? `<a class="rec" href="#a-${esc(a.id)}"><span>${label}</span><b>${val}</b><small>${esc(F.dateS.format(a.start * 1000))}</small></a>` : '';
    return `<div class="panel recs"><h4><i class="sw" style="background:${COL[k]}"></i>${t('cat_' + k)}</h4>
      ${far.dist > 0 ? rec(t('rec_longest'), far, km(far.dist) + ' km') : ''}${rec(t('rec_duration'), long, hms(long.dur))}
      ${fast ? rec(k === 'bike' ? t('rec_fastest_bike') : t('rec_fastest_run'), fast, k === 'bike' ? speed(fast.dist, fast.dur) + ' km/h' : pace(fast.dist, fast.dur) + ' /km') : ''}</div>`;
  }).join('');
  const chips = (name, cur, opts) => `<div class="chips" role="group" aria-label="${esc(t(name))}">${opts.map(([v, l]) => `<button data-set="${name}" data-val="${v}" aria-pressed="${String(cur) === String(v)}">${esc(l)}</button>`).join('')}</div>`;
  return `<section class="band hero"><div class="wrap">
    <div class="hero-top">${chips('period', ui.period, [['all', t('all_time')], ...years.map(y => [y, String(y)])])}${chips('sport', ui.sport, [['all', t('all_sports')], ...cats.map(k => [k, t('cat_' + k)])])}</div>
    <div class="hero-grid">
      <div><p class="eyebrow">${ui.period === 'all' ? t('total_all') : t('total_year', { y: ui.period })}</p>
        <h1 class="num">${km(sum(sel, 'dist'))}<small>km</small></h1>
        <div class="trio"><span><b>${hrs(sum(sel, 'dur'))}</b>${t('hours')}</span><span><b>${sel.length}</b>${t('activities')}</span><span><b>${F.n(sum(sel, 'cal'))}</b>kcal</span></div>
      </div>
      <div><p class="eyebrow">${ui.period === 'all' ? t('chart_by_year') : t('chart_by_month')}</p><div class="fig bars" id="bars"></div></div>
    </div></div></section>
  <section class="band"><div class="wrap">${notice()}${demoNote()}
    ${recs ? `<h2 class="sec">${t('records')}</h2><div class="recgrid">${recs}</div>` : ''}
    <div class="sechead"><h2 class="sec">${t('recent')}</h2><a class="more" href="#activities">${t('see_all')} →</a></div>
    ${actTable(sel.slice(0, 6))}
  </div></section>`;
}
function demoNote() { return acts.some(a => a.src === 'demo') ? `<div class="note">${t('demo_note')} <button class="sm" data-act="undemo">${t('demo_remove')}</button></div>` : ''; }
function actTable(list) {
  if (!list.length) return `<p class="mute">${t('none_filter')}</p>`;
  return `<div class="panel flush"><table class="acts stack"><thead><tr><th>${t('date')}</th><th>${t('sport')}</th><th>${t('distance')}</th><th>${t('time')}</th><th>${t('pace_speed')}</th><th>${t('avg_hr')}</th><th>kcal</th></tr></thead><tbody>
    ${list.map(a => { const c = typeCat(a.type); return `<tr data-href="#a-${esc(a.id)}">
      <td><a href="#a-${esc(a.id)}" class="rowlink">${thumbSvg(a, 40)}<span><b>${esc(F.date.format(a.start * 1000))}</b><small>${esc(F.time.format(a.start * 1000))}</small></span></a></td>
      <td><span class="sport"><i class="sw" style="background:${COL[c]}"></i>${esc(typeName(a.type))}</span>${a.hasTrack ? '' : ` <span class="tag">${t('summary_only')}</span>`}</td>
      <td>${a.dist > 0 ? km(a.dist) + ' km' : '–'}</td><td>${hms(a.dur)}</td>
      <td>${a.dist > 50 ? (c === 'bike' ? speed(a.dist, a.dur) + ' km/h' : pace(a.dist, a.dur) + ' /km') : '–'}</td>
      <td>${a.avgHr ? a.avgHr + ' bpm' : '–'}</td><td>${a.cal ? F.n(a.cal) : '–'}</td></tr>`; }).join('')}
  </tbody></table></div>`;
}
function viewActivities() {
  if (!acts.length) return emptyState();
  const years = [...new Set(acts.map(a => yearOf(a.start)))].sort((a, b) => b - a);
  const list = acts.filter(a => (ui.listSport === 'all' || typeCat(a.type) === ui.listSport) && (ui.listYear === 'all' || yearOf(a.start) === ui.listYear));
  const cats = ['run', 'bike', 'free'].filter(k => acts.some(a => typeCat(a.type) === k));
  return `<section class="band"><div class="wrap">${notice()}${demoNote()}
    <div class="sechead"><h1 class="title">${t('nav_activities')}</h1><span class="mute">${t('n_activities', { n: list.length })}</span></div>
    <div class="row filters">
      <div class="chips light" role="group" aria-label="${esc(t('sport'))}">${[['all', t('all_sports')], ...cats.map(k => [k, t('cat_' + k)])].map(([v, l]) => `<button data-set="listSport" data-val="${v}" aria-pressed="${ui.listSport === v}">${esc(l)}</button>`).join('')}</div>
      <label class="selwrap"><span class="sr">${t('year')}</span><select id="yearSel"><option value="all">${t('all_years')}</option>${years.map(y => `<option value="${y}"${ui.listYear === y ? ' selected' : ''}>${y}</option>`).join('')}</select></label>
    </div>
    ${actTable(list)}
  </div></section>`;
}

function viewDetail(a) {
  if (!a) return `<section class="band"><div class="wrap"><a class="back" href="#activities">← ${t('nav_activities')}</a><p>${t('not_found')}</p></div></section>`;
  const c = typeCat(a.type), hasMap = a.pts && a.pts.length > 1, hasHr = a.hr && a.hr.length > 1, hasSp = a.pts && a.pts.length > 2;
  const k = statCols(a); if (a.maxHr) k.push([t('max_hr'), a.maxHr, 'bpm']); if (a.cal) k.push([t('calories'), F.n(a.cal), 'kcal']);
  const spName = c === 'bike' ? t('speed') : t('pace');
  const unit = c === 'bike' ? 5000 : 1000, sp = splitsOf(a, unit);
  const maxHr = (profile() && profile().maxHr) || 190;
  const z = hasHr ? zonesOf(a, maxHr) : null, zt = z ? z.reduce((s, x) => s + x, 0) || 1 : 1;
  const tabs = [sp.length ? ['splits', t('splits')] : null, a.laps && a.laps.length ? ['laps', t('laps')] : null].filter(Boolean);
  if (!tabs.some(x => x[0] === ui.tab) && tabs.length) ui.tab = tabs[0][0];
  const rowsSplits = sp.map((s, i) => `<tr><td>${i + 1}${s.part ? '*' : ''}</td><td>${km(s.d)} km</td><td>${hms(s.t)}</td><td>${c === 'bike' ? speed(s.d, s.t) + ' km/h' : pace(s.d, s.t) + ' /km'}</td><td>${s.hr ? s.hr + ' bpm' : '–'}</td></tr>`).join('');
  const bestSplit = sp.filter(s => !s.part).reduce((b, s, i) => (b == null || s.t / s.d < sp[b].t / sp[b].d ? i : b), null);
  const rowsLaps = (a.laps || []).map((l, i) => { const pt = i ? a.laps[i - 1][0] : 0, pd = i ? a.laps[i - 1][1] : 0, d = l[1] - pd, tt = l[0] - pt; return `<tr><td>${i + 1}</td><td>${km(d)} km</td><td>${hms(tt)}</td><td>${c === 'bike' ? speed(d, tt) + ' km/h' : pace(d, tt) + ' /km'}</td><td>${l[2] ? F.n(l[2]) + ' kcal' : '–'}</td></tr>`; }).join('');
  return `<section class="band"><div class="wrap">
    <a class="back" href="#activities">← ${t('nav_activities')}</a>
    <div class="dh"><div><h1 class="title"><i class="sw lg" style="background:${COL[c]}"></i>${esc(typeName(a.type))}</h1><p class="mute">${esc(F.date.format(a.start * 1000))} · ${esc(F.time.format(a.start * 1000))}${a.src === 'demo' ? ' · ' + t('example') : ''}${a.src === 'hist' ? ' · ' + t('summary_only') : ''}</p></div>
      <div class="row">${hasMap ? `<button data-act="gpx">${t('gpx_export')}</button>` : ''}${a.hasRaw ? `<button data-act="raw">${t('ttbin_download')}</button>` : ''}</div></div>
    <div class="kpis">${k.map(([l, v, u]) => `<div><span>${l}</span><b>${esc(v)}<small>${u}</small></b></div>`).join('')}</div>
    ${hasMap ? `<div class="mapbox"><div class="map" id="map"></div><button class="replay" id="replay" aria-label="${esc(t('replay'))}"><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5v11l9-5.5z" fill="currentColor"/></svg><span>${t('replay')}</span></button></div>`
      : `<div class="note">${t('summary_explain')}</div>`}
    ${hasHr || hasSp ? `<div class="panel combo"><div class="ch"><h4>${hasHr && hasSp ? t('hr_and', { x: spName.toLowerCase() }) : hasHr ? t('heart_rate') : spName}</h4>
      ${hasHr && hasSp ? `<div class="seg" role="group" aria-label="${esc(t('series'))}"><button data-show="both" aria-pressed="true">${t('both')}</button><button data-show="hr" aria-pressed="false"><i class="sw" style="background:${COL.hr}"></i>${t('heart_rate_short')}</button><button data-show="sp" aria-pressed="false"><i class="sw" style="background:${c === 'bike' ? COL.bike : COL.pace}"></i>${spName}</button></div>` : ''}</div>
      <div class="fig" id="combo"></div>${hasMap ? `<p class="hint">${t('hover_hint')}</p>` : ''}</div>` : ''}
    <div class="cols2">
      ${tabs.length ? `<div class="panel"><div class="ch"><div class="seg" role="tablist">${tabs.map(([v, l]) => `<button role="tab" data-tab="${v}" aria-selected="${ui.tab === v}" aria-pressed="${ui.tab === v}">${l}</button>`).join('')}</div></div>
        <div class="scroll">${ui.tab === 'laps'
          ? `<table><thead><tr><th>#</th><th>${t('distance')}</th><th>${t('time')}</th><th>${spName}</th><th>${t('calories')}</th></tr></thead><tbody>${rowsLaps}</tbody></table>`
          : `<table><thead><tr><th>${c === 'bike' ? '5 km' : 'km'}</th><th>${t('distance')}</th><th>${t('time')}</th><th>${spName}</th><th>${t('avg_hr')}</th></tr></thead><tbody>${rowsSplits}</tbody></table>${bestSplit != null ? `<p class="hint">${t('best_split', { n: bestSplit + 1 })}</p>` : ''}${sp.some(s => s.part) ? `<p class="hint">* ${t('partial')}</p>` : ''}`}</div></div>` : ''}
      ${z ? `<div class="panel"><h4>${t('hr_zones')}</h4><div class="zones">${ZONES.map((Z, i) => `<div><span>${t(Z[0])}<small>${i === ZONES.length - 1 ? '&lt; 60%' : Math.round(Z[1] * 100) + '%+'}</small></span><i><em style="width:${(z[i] / zt * 100).toFixed(1)}%;background:${Z[2]}"></em></i><b>${hms(z[i])}</b></div>`).join('')}</div>
        <p class="hint">${t('zones_hint', { max: maxHr })}</p></div>` : ''}
    </div>
  </div></section>`;
}

function mountDetail(a) {
  if (!a) return;
  const c = typeCat(a.type), el = $('#map'), box = $('#combo');
  const ptsT = (a.pts || []).map(p => p[0]);
  let hoverAt = () => {}, chart = null;
  if (box) {
    const series = [];
    if (a.hr && a.hr.length > 1) series.push({ key: 'hr', label: t('heart_rate'), color: COL.hr, axis: 'left', xs: a.hr.map(h => h[0]), ys: smooth(a.hr.map(h => h[1]), 5), fmt: v => Math.round(v), tip: v => Math.round(v) + ' bpm' });
    if (a.pts && a.pts.length > 2) {
      const sp = smooth(a.pts.map(p => p[3]), 9);
      if (c === 'bike') series.push({ key: 'sp', label: t('speed'), color: COL.bike, axis: 'right', xs: ptsT, ys: sp.map(v => v * 3.6), min: 0, fmt: v => F.n(v), tip: v => F.n(v, 1) + ' km/h' });
      else series.push({ key: 'sp', label: t('pace'), color: COL.pace, axis: 'right', xs: ptsT, ys: sp.map(v => Math.min(15, 1000 / 60 / Math.max(v, .3))), invert: true, fmt: v => hms(v * 60), tip: v => hms(v * 60) + ' /km' });
    }
    const extra = ptsT.length > 1 ? tm => ' · ' + km(a.pts[nearest(ptsT, tm)][4]) + ' km' : null;
    chart = comboChart(box, series, tm => hoverAt(tm), extra);
    box.closest('.panel').querySelectorAll('[data-show]').forEach(btn => btn.addEventListener('click', () => {
      box.closest('.panel').querySelectorAll('[data-show]').forEach(x => x.setAttribute('aria-pressed', x === btn));
      chart.show(btn.dataset.show === 'both' ? ['hr', 'sp'] : [btn.dataset.show]);
    }));
  }
  if (!el) return;
  const ll = a.pts.map(p => [p[1], p[2]]);
  const fallback = () => {
    const f = routeProj(ll, 800, 500, 40);
    el.innerHTML = `<svg viewBox="0 0 800 500" preserveAspectRatio="xMidYMid meet"><path d="${routePath(ll, 800, 500, 40)}" fill="none" stroke="${COL[c]}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle id="mk" r="9" fill="var(--ink)" stroke="var(--card)" stroke-width="3" style="display:none"/></svg>`;
    const mk = el.querySelector('#mk');
    hoverAt = tm => { if (tm == null) { mk.style.display = 'none'; return; } const p = a.pts[nearest(ptsT, tm)], [x, y] = f(p[1], p[2]); mk.setAttribute('cx', x); mk.setAttribute('cy', y); mk.style.display = ''; };
  };
  loadLeaflet().then(L => {
    if (!document.body.contains(el)) return;
    const root = document.documentElement.dataset.theme, dark = root === 'dark' || (root !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    map = L.map(el, { scrollWheelZoom: false });
    const cfg = mapCfg || DEFAULT_MAP, useDark = dark && cfg.darkUrl;
    el.classList.toggle('dimmed', dark && !cfg.darkUrl);
    L.tileLayer(useDark ? cfg.darkUrl : cfg.url, { maxZoom: cfg.maxZoom || 19, attribution: cfg.attribution }).addTo(map);
    const line = L.polyline(ll, { color: COL[c], weight: 4, opacity: .95 }).addTo(map);
    L.circleMarker(ll[0], { radius: 7, color: '#fff', weight: 3, fillColor: '#0fa596', fillOpacity: 1 }).addTo(map).bindTooltip(t('start'));
    L.circleMarker(ll[ll.length - 1], { radius: 7, color: '#fff', weight: 3, fillColor: '#14161b', fillOpacity: 1 }).addTo(map).bindTooltip(t('finish'));
    map.fitBounds(line.getBounds(), { padding: [28, 28] });
    let mk = null;
    hoverAt = tm => {
      if (!map) return;
      if (tm == null) { if (mk) { mk.remove(); mk = null; } return; }
      const p = a.pts[nearest(ptsT, tm)];
      if (!mk) mk = L.circleMarker([p[1], p[2]], { radius: 9, color: '#fff', weight: 3, fillColor: '#14161b', fillOpacity: 1, interactive: false }).addTo(map);
      else mk.setLatLng([p[1], p[2]]);
    };
  }).catch(fallback);
  // reprodução do percurso: o marcador percorre o trajeto e o cursor do gráfico acompanha
  const btn = $('#replay');
  btn.addEventListener('click', () => {
    if (stopReplay) { stopReplay(); return; }
    const T0 = ptsT[0], T1 = ptsT[ptsT.length - 1], len = Math.min(30000, Math.max(8000, (T1 - T0) * 6));
    let raf = 0; const begin = performance.now();
    btn.classList.add('on'); btn.querySelector('span').textContent = t('stop');
    const step = now => {
      const f = Math.min(1, (now - begin) / len), tm = T0 + f * (T1 - T0);
      hoverAt(tm); if (chart) chart.at(tm);
      if (f < 1) raf = requestAnimationFrame(step); else stopReplay();
    };
    stopReplay = () => { cancelAnimationFrame(raf); stopReplay = null; btn.classList.remove('on'); btn.querySelector('span').textContent = t('replay'); hoverAt(null); if (chart) chart.hide(); };
    raf = requestAnimationFrame(step);
  });
}
let leafletP = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  return leafletP || (leafletP = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js'; s.onload = () => window.L ? res(window.L) : rej(); s.onerror = rej; document.head.appendChild(s); }));
}

function viewSettings() {
  const p = profile();
  return `<section class="band"><div class="wrap narrow">
    <h1 class="title">${t('nav_settings')}</h1>
    ${p ? `<form class="panel form" id="profForm">
      <h4>${t('watch_profile')}</h4>
      <label>${t('profile_name')}<input name="name" value="${esc(p.name || '')}" maxlength="60" autocomplete="off"></label>
      <label>${t('max_hr_label')}<input name="maxHr" type="number" min="100" max="240" inputmode="numeric" value="${esc(p.maxHr || '')}" placeholder="190"><small>${t('max_hr_help')}</small></label>
      <dl class="facts"><div><dt>${t('serial')}</dt><dd>${esc(p.serial)}</dd></div>${p.model ? `<div><dt>${t('model')}</dt><dd>${esc(p.model)}</dd></div>` : ''}${p.firmware ? `<div><dt>${t('firmware')}</dt><dd>${esc(p.firmware)}</dd></div>` : ''}<div><dt>${t('last_sync')}</dt><dd>${p.lastSync ? esc(F.dateS.format(p.lastSync * 1000)) : '–'}</dd></div><div><dt>${t('nav_activities')}</dt><dd>${acts.length}</dd></div></dl>
      <div class="row"><button class="pri" type="submit">${t('save')}</button></div>
    </form>` : `<div class="note">${t('no_profile')}</div>`}
    <div class="panel form">
      <h4>${t('language')}</h4>
      <div class="seg" role="group" aria-label="${esc(t('language'))}"><button data-lang="pt" aria-pressed="${lang === 'pt'}">Português (PT)</button><button data-lang="en" aria-pressed="${lang === 'en'}">English</button></div>
    </div>
    <div class="panel form">
      <h4>${t('theme')}</h4>
      <div class="seg" role="group" aria-label="${esc(t('theme'))}">${['system', 'light', 'dark'].map(v => `<button data-theme-set="${v}" aria-pressed="${theme === v}">${t('theme_' + v)}</button>`).join('')}</div>
    </div>
    <div class="panel form">
      <h4>${t('storage')}</h4>
      <p>${t(store.mode === 'server' ? 'storage_server' : 'storage_local')}</p>
      ${store.mode === 'local' ? `<div class="row">${acts.some(a => a.src === 'demo') ? `<button data-act="undemo">${t('demo_remove')}</button>` : `<button data-act="demo">${t('demo_load')}</button>`}</div>` : ''}
    </div>
  </div></section>`;
}
function viewCredits() {
  return `<section class="band"><div class="wrap narrow prose">
    <h1 class="title">${t('nav_credits')}</h1>
    <div class="panel"><h4>${t('cr_readonly_t')}</h4><p>${t('cr_readonly')}</p></div>
    <div class="panel"><h4>${t('cr_compat_t')}</h4><p>${t('cr_compat')}</p></div>
    <div class="panel"><h4>${t('cr_data_t')}</h4><p>${t(store.mode === 'server' ? 'storage_server' : 'storage_local')}</p></div>
    <div class="panel"><h4>${t('cr_oss_t')}</h4><ul>
      <li><a href="https://github.com/ryanbinns/ttwatch">ttwatch</a> — Ryan Binns · MIT. ${t('cr_ttwatch')}</li>
      <li><a href="https://leafletjs.com">Leaflet</a> 1.9.4 — BSD-2-Clause.</li>
      <li>${t('cr_maps')}: ${esc((mapCfg || DEFAULT_MAP).attribution)} · <a href="https://www.openstreetmap.org/copyright">openstreetmap.org/copyright</a></li>
      <li><a href="https://fonts.google.com/specimen/Barlow">Barlow</a> — Jeremy Tribby · SIL Open Font License.</li>
    </ul></div>
    <div class="panel"><h4>${t('cr_ai_t')}</h4><p>${t('cr_ai')}</p></div>
    <div class="panel"><h4>${t('cr_tm_t')}</h4><p>${t('cr_tm')}</p></div>
    <p class="mute">p21 Track · pinto21 · MIT · <a href="https://track.pinto21.online">track.pinto21.online</a></p>
  </div></section>`;
}

/* ---------- routing ---------- */
async function route() {
  if (stopReplay) stopReplay();
  if (map) { map.remove(); map = null; }
  const h = location.hash.slice(1), v = $('#view');
  const m = /^a-(.+)$/.exec(h);
  if (m) {
    setNav('activities');
    let a = cache.get(m[1]);
    if (!a) { v.innerHTML = `<section class="band"><div class="wrap"><p class="mute">${t('loading')}</p></div></section>`; try { a = await store.activity(m[1]); cache.set(m[1], a); } catch (e) { a = null; } }
    if (location.hash.slice(1) !== h) return;
    v.innerHTML = viewDetail(a); mountDetail(a); window.scrollTo(0, 0); return;
  }
  const view = ['activities', 'settings', 'credits'].includes(h) ? h : 'dashboard';
  setNav(view);
  v.innerHTML = view === 'activities' ? viewActivities() : view === 'settings' ? viewSettings() : view === 'credits' ? viewCredits() : viewDashboard();
  if (view === 'dashboard') { const b = $('#bars'); if (b) barsChart(b, barsCols()); }
  labelTables();
}
function labelTables() {
  for (const tb of document.querySelectorAll('table.stack')) {
    const hs = [...tb.querySelectorAll('thead th')].map(th => th.textContent);
    for (const tr of tb.querySelectorAll('tbody tr')) [...tr.children].forEach((td, i) => { td.dataset.l = hs[i] || ''; });
  }
}
function barsCols() {
  const years = [...new Set(acts.map(a => yearOf(a.start)))].sort((a, b) => a - b);
  const sel = acts.filter(a => (ui.period === 'all' || yearOf(a.start) === ui.period) && (ui.sport === 'all' || typeCat(a.type) === ui.sport));
  const cols = ui.period === 'all' ? years.map(y => ({ key: y, label: String(y), run: 0, bike: 0, free: 0 })) : Array.from({ length: 12 }, (_, m) => ({ key: m, label: F.mon.format(Date.UTC(2020, m, 1)), run: 0, bike: 0, free: 0 }));
  for (const a of sel) { const k = ui.period === 'all' ? yearOf(a.start) : new Date(a.start * 1000).getUTCMonth(); const c = cols.find(c => c.key === k); if (c) c[typeCat(a.type)] += a.dist / 1000; }
  return cols;
}

/* ---------- sincronização (só leitura) ---------- */
const sheet = {
  open() { $('#sheet').hidden = false; requestAnimationFrame(() => $('#sheet').classList.add('open')); $('#synclog').innerHTML = ''; $('#ident').hidden = true; this.p(0); },
  close() { $('#sheet').classList.remove('open'); setTimeout(() => { $('#sheet').hidden = true; }, 260); },
  log(s) { const li = document.createElement('li'); li.textContent = s; $('#synclog').appendChild(li); li.scrollIntoView({ block: 'nearest' }); },
  p(f) { $('#progbar').style.width = Math.round(f * 100) + '%'; },
  title(s) { $('#sheetT').textContent = s; }
};
async function findSerial() {
  try { if ('usb' in navigator) { const d = (await navigator.usb.getDevices()).filter(d => d.vendorId === 0x1390 && d.serialNumber); if (d.length === 1) return d[0].serialNumber; } } catch (e) {}
  return null;
}
function askSerial() {
  return new Promise(resolve => {
    const box = $('#ident'); box.hidden = false;
    $('#identMsg').textContent = '';
    const inp = $('#serialIn'); inp.value = pref.get('lastSerial', '');
    $('#identUsb').hidden = !('usb' in navigator);
    $('#identSkip').hidden = store.mode !== 'local';
    $('#identUsb').onclick = async () => {
      try { const d = await navigator.usb.requestDevice({ filters: [{ vendorId: 0x1390 }] }); if (d && d.serialNumber) { box.hidden = true; resolve(d.serialNumber); } else $('#identMsg').textContent = t('ident_no_serial'); }
      catch (e) { $('#identMsg').textContent = t('ident_usb_failed'); }
    };
    $('#identForm').onsubmit = e => { e.preventDefault(); const v = inp.value.trim().toUpperCase(); if (/^[A-Z0-9]{6,32}$/.test(v)) { box.hidden = true; resolve(v); } else $('#identMsg').textContent = t('ident_invalid'); };
    $('#identSkip').onclick = () => { box.hidden = true; resolve('LOCAL'); };
  });
}
const errText = e => { const m = (e && e.message) || String(e); return m === 'WATCH_TIMEOUT' ? t('err_timeout') : m === 'NO_DEVICE' || /NotFound|No device selected/i.test(m) ? t('err_no_device') : m === 'WATCH_BAD_REPLY' ? t('err_bad_reply') : m; };

async function sync() {
  if (!hidOK) { toast(t('sync_unavailable_browser')); return; }
  sheet.open(); sheet.title(t('syncing')); $('#syncBtn').disabled = true;
  try {
    if (!watch) watch = await Watch.connect();
    const info = await watch.info();
    sheet.log(t('log_connected', { model: info.model, fw: info.firmware }));
    $('#devdot').classList.add('on');
    let serial = await findSerial();
    if (!serial) { sheet.log(t('log_need_serial')); serial = await askSerial(); }
    pref.set('lastSerial', serial);
    let name = '';
    try { name = watchNameFrom(await watch.read(FILE_PREFS)); } catch (e) {}
    const existing = profiles.find(p => p.serial === serial);
    await store.saveProfile({ serial, name: existing && existing.name ? '' : (name || 'TomTom ' + serial.slice(-4)), model: info.model, firmware: info.firmware, synced: true });
    sheet.log(t('log_profile', { name: (existing && existing.name) || name || serial, serial }));
    active = serial; pref.set('profile', serial);
    const files = await watch.list();
    const hist = files.filter(f => (f.id >>> 16) === 0x0083 && f.size > 12), tt = files.filter(f => (f.id >>> 16) === 0x0091);
    sheet.log(t('log_files', { n: files.length, tt: tt.length, h: hist.length }));
    const have = await store.activities(serial), known = new Set(have.map(a => a.fileKey).filter(Boolean)), haveIds = new Set(have.map(a => a.id));
    const todo = tt.filter(f => !known.has(f.id + ':' + f.size));
    const total = todo.reduce((s, f) => s + f.size, 0) + hist.reduce((s, f) => s + f.size, 0) || 1;
    let done = 0, added = 0; const full = have.filter(a => a.src === 'ttbin');
    for (const f of todo) {
      sheet.log(t('log_copy', { n: (f.id & 0xffff) + 1, kb: Math.max(1, Math.round(f.size / 1024)) }));
      const buf = await watch.read(f.id, n => sheet.p((done + n) / total)); done += f.size;
      try {
        const a = parseTTBIN(buf);
        Object.assign(a, { id: serial + '-tt' + a.start, src: 'ttbin', fileKey: f.id + ':' + f.size, raw: buf, thumb: thumbOf(a.pts) });
        added += await store.add(serial, [a]); full.push(a); haveIds.add(a.id);
      } catch (e) { sheet.log(t('log_parse_fail', { e: errText(e) })); }
    }
    const hl = [];
    for (const f of hist) {
      const buf = await watch.read(f.id, n => sheet.p((done + n) / total)); done += f.size;
      for (const h of parseHistory(buf)) {
        const id = serial + '-h' + h.type + '-' + h.start;
        if (haveIds.has(id) || full.some(a => Math.abs(a.start - h.start) < 180)) continue;
        hl.push(Object.assign(h, { id, src: 'hist' })); haveIds.add(id);
      }
    }
    if (hl.length) added += await store.add(serial, hl);
    sheet.p(1); sheet.title(t('sync_done'));
    sheet.log(added ? t('log_added', { n: added }) : t('log_nothing'));
    await loadProfiles(); route();
  } catch (e) {
    sheet.title(t('sync_failed')); sheet.log(errText(e));
    watch = null; $('#devdot').classList.remove('on');
  } finally { $('#syncBtn').disabled = false; }
}

/* ---------- importar, exportar, exemplo ---------- */
async function importFiles(list) {
  let serial = active;
  if (!serial) { serial = store.mode === 'local' ? 'LOCAL' : 'MANUAL'; await store.saveProfile({ serial, name: t('manual_profile') }); }
  const out = [];
  for (const f of list) {
    try { const buf = new Uint8Array(await f.arrayBuffer()); const a = parseTTBIN(buf); Object.assign(a, { id: serial + '-tt' + a.start, src: 'ttbin', raw: buf, thumb: thumbOf(a.pts) }); out.push(a); }
    catch (e) { toast(f.name + ': ' + errText(e)); }
  }
  if (out.length) { const n = await store.add(serial, out); active = serial; pref.set('profile', serial); toast(t('imported', { n })); await loadProfiles(); route(); }
}
async function saveFile(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type })); const l = document.createElement('a'); l.href = url; l.download = name; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}
async function loadDemo() {
  const mk = (type, y, mo, day, hour, dur, km0, cx, cy, r, hr0) => {
    const start = Date.UTC(y, mo, day, hour, 12) / 1000, pts = [], hr = [], laps = [];
    const v = km0 * 1000 / dur; let cum = 0;
    for (let s = 0; s <= dur; s += 3) {
      const f = s / dur, ang = f * Math.PI * 2, wob = 1 + .18 * Math.sin(ang * 3) + .07 * Math.sin(ang * 7);
      const spd = v * (1 + .1 * Math.sin(s / 97) + .05 * Math.sin(s / 23)); cum += spd * 3;
      pts.push([s, +(cy + r * wob * Math.sin(ang)).toFixed(6), +(cx + r * 1.27 * wob * Math.cos(ang)).toFixed(6), +spd.toFixed(2), +cum.toFixed(1)]);
      hr.push([s, Math.round(hr0 - 35 * Math.exp(-s / 240) + 9 * Math.sin(s / 150) + 4 * Math.sin(s / 31))]);
    }
    const sc = km0 * 1000 / cum; for (const p of pts) p[4] = +(p[4] * sc).toFixed(1);
    if (type === 0) for (let k = 2000; k < km0 * 1000; k += 2000) { const p = pts.find(p => p[4] >= k); if (p) laps.push([p[0], k, Math.round(p[0] / 6)]); }
    const a = finishStats({ id: 'DEMO-tt' + start, src: 'demo', type, start, off: 0, dur, dist: Math.round(km0 * 1000), cal: Math.round(dur / 6), pts, hr, laps });
    a.thumb = thumbOf(pts); return a;
  };
  const list = [
    mk(0, 2026, 10, 29, 8, 2710, 8.4, -9.188, 38.727, .0105, 152), mk(1, 2026, 10, 23, 9, 5400, 41.2, -9.25, 38.705, .055, 138),
    mk(0, 2026, 10, 26, 19, 1850, 5.6, -9.095, 38.765, .0075, 158), mk(0, 2026, 9, 18, 7, 3420, 10.1, -9.165, 38.715, .013, 149),
    mk(1, 2026, 8, 15, 10, 7200, 52.8, -9.31, 38.69, .07, 135), mk(0, 2025, 5, 2, 7, 4020, 12.3, -9.14, 38.745, .016, 150),
    { id: 'DEMO-h8-1', src: 'demo', type: 8, start: Date.UTC(2026, 10, 21, 18, 40) / 1000, off: 0, dur: 2700, dist: 0, cal: 310 },
    { id: 'DEMO-h0-2', src: 'demo', type: 0, start: Date.UTC(2019, 4, 11, 7, 55) / 1000, off: 0, dur: 2985, dist: 9020, cal: 640 },
    { id: 'DEMO-h1-3', src: 'demo', type: 1, start: Date.UTC(2019, 6, 7, 9, 5) / 1000, off: 0, dur: 6120, dist: 45300, cal: 1150 }
  ];
  await store.saveProfile({ serial: 'DEMO', name: t('demo_profile'), model: 'Runner / Multi-Sport', firmware: '1.8.52' });
  await store.add('DEMO', list); active = 'DEMO'; pref.set('profile', 'DEMO');
}

/* ---------- eventos ---------- */
document.addEventListener('click', async e => {
  const tr = e.target.closest('tr[data-href]'); if (tr && !e.target.closest('a')) { location.hash = tr.dataset.href; return; }
  const b = e.target.closest('[data-act],[data-set],[data-lang],[data-theme-set],[data-tab]'); if (!b) return;
  if (b.dataset.set) { const v = b.dataset.val; ui[b.dataset.set] = /^\d+$/.test(v) ? +v : v; route(); return; }
  if (b.dataset.themeSet) { theme = b.dataset.themeSet; pref.set('theme', theme); applyTheme(); renderChrome(); route(); return; }
  if (b.dataset.lang) { lang = b.dataset.lang; pref.set('lang', lang); setLocale(); renderChrome(); route(); return; }
  if (b.dataset.tab) { ui.tab = b.dataset.tab; route(); return; }
  const id = (/^#a-(.+)$/.exec(location.hash) || [])[1], a = id && cache.get(id);
  switch (b.dataset.act) {
    case 'sync': sync(); break;
    case 'demo': await loadDemo(); await loadProfiles(); route(); break;
    case 'undemo': await store.removeDemo(); for (const k of [...cache.keys()]) if (k.startsWith('DEMO')) cache.delete(k); active = null; await loadProfiles(); route(); break;
    case 'gpx': if (a) saveFile(`p21track-${new Date(a.start * 1000).toISOString().slice(0, 10)}.gpx`, toGPX(a), 'application/gpx+xml'); break;
    case 'raw': if (a) try { saveFile(`p21track-${a.start}.ttbin`, await store.raw(a.id), 'application/octet-stream'); } catch (err) { toast(errText(err)); } break;
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'yearSel') { ui.listYear = e.target.value === 'all' ? 'all' : +e.target.value; route(); }
  if (e.target.id === 'profileSel') { active = e.target.value; pref.set('profile', active); loadProfiles().then(route); }
  if (e.target.id === 'file') { importFiles([...e.target.files]); e.target.value = ''; }
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'profForm') return;
  e.preventDefault(); const fd = new FormData(e.target), p = profile(); if (!p) return;
  const mh = parseInt(fd.get('maxHr'), 10);
  await store.saveProfile({ serial: p.serial, name: String(fd.get('name') || '').trim(), maxHr: mh >= 100 && mh <= 240 ? mh : null });
  await loadProfiles(); toast(t('saved')); route();
});
$('#syncBtn').addEventListener('click', sync);
$('#sheetClose').addEventListener('click', () => sheet.close());
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => { e.preventDefault(); const f = [...(e.dataTransfer && e.dataTransfer.files || [])].filter(f => /\.ttbin$/i.test(f.name)); if (f.length) importFiles(f); });
window.addEventListener('hashchange', route);

applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (theme === 'system' && map) route(); });
openStore().then(async s => { store = s; mapCfg = await store.config(); active = pref.get('profile', null); await loadProfiles(); route(); });
}
