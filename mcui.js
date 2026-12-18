// Strana MyChron: nahratie .xrk, výber kôl, rozety a porovnanie dvoch kôl po sektoroch
(function () {
'use strict';
const KEY = 'racing.mc', NP = MC.NP;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CA = '#c8102e', CB = '#1f6feb';
// rozety známych výjazdov (Michal: 14/34, asi na 85 %)
const KNOWN = { '2026-08-09 09:30:15': ['14', '34'], '2026-08-09 13:36:06': ['14', '34'] };

let st;
try { st = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
if (!st || !Array.isArray(st.runs)) st = { runs: [], a: null, b: null, sectors: null };
if (!st.tab) st.tab = 'prevody';
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(st)); return true; }
  catch (e) { note('Pamäť prehliadača je plná. Odstráň starší výjazd a skús znova.'); return false; }
}

const fT = s => { const m = Math.floor(s / 60), r = (s - m * 60).toFixed(3); return m + ':' + r.padStart(6, '0').replace('.', ','); };
const fS = (s, d = 2) => Math.abs(s).toFixed(d).replace('.', ',');
const fN = x => Math.round(x).toLocaleString('sk');
const plural = (n, a, b, c) => n === 1 ? a : n >= 2 && n <= 4 ? b : c;

function note(t) { const el = $('mcNote'); el.textContent = t; el.hidden = !t; }

// ---------- nahratie súborov ----------
function isoDate(d) { const m = String(d).match(/^(\d\d)\/(\d\d)\/(\d{4})$/); return m ? `${m[3]}-${m[1]}-${m[2]}` : d; }
function skDate(iso) { const m = String(iso).match(/^(\d{4})-(\d\d)-(\d\d)$/); return m ? `${+m[3]}. ${+m[2]}. ${m[1]}` : iso; }

async function addFiles(files) {
  let added = 0; const msgs = [];
  for (const f of files) {
    if (!/\.xrk$/i.test(f.name)) { msgs.push(`${f.name} nie je súbor z MyChronu (má končiť .xrk).`); continue; }
    note('Čítam ' + f.name + ' …');
    let x;
    try { x = MC.parse(await f.arrayBuffer()); } catch (e) { msgs.push(`${f.name} sa nedá prečítať.`); continue; }
    if (!x.laps.length || x.gps.length < 100) { msgs.push(`V súbore ${f.name} nie sú kolá s GPS.`); continue; }
    const date = isoDate(x.meta.date), time = (x.meta.time || '').slice(0, 5), id = date + ' ' + (x.meta.time || f.name);
    if (st.runs.some(r => r.id === id)) { msgs.push(`Výjazd ${skDate(date)} ${time} už je nahratý.`); continue; }
    const laps = [];
    let shape = null, bestDur = 1e12;
    for (const l of x.laps) {
      const d = MC.lapData(x, l);
      if (!d) continue;
      laps.push({ n: l.n, dur: l.dur, len: Math.round(d.len), t: d.t.map(v => +v.toFixed(3)), v: d.v.map(v => +v.toFixed(1)), r: d.r, lat: d.lat, lon: d.lon });
    }
    if (laps.length < 2) { msgs.push(`V súbore ${f.name} je málo kôl.`); continue; }
    const peaks = MC.gears(laps);
    // predvolený výber: bez výjazdového a zjazdového kola a bez kôl pomalších o viac ako 7 %
    const mid = laps.slice(1, -1), best = Math.min(...(mid.length ? mid : laps).map(l => l.dur));
    laps.forEach((l, i) => { l.sel = i > 0 && i < laps.length - 1 && l.dur <= best * 1.07; });
    for (const l of laps) if (l.dur < bestDur && l.sel) { bestDur = l.dur; shape = l.lat.map((a, k) => [+a.toFixed(6), +l.lon[k].toFixed(6)]); }
    if (!shape) shape = laps[0].lat.map((a, k) => [+a.toFixed(6), +laps[0].lon[k].toFixed(6)]);
    for (const l of laps) { delete l.lat; delete l.lon; }
    // rozety: známe výjazdy majú zadané, inak ako posledný výjazd v ten deň
    const known = KNOWN[id], prev = st.runs.filter(r => r.date === date && r.front).pop();
    const front = known ? known[0] : prev ? prev.front : '', rear = known ? known[1] : prev ? prev.rear : '';
    st.runs.push({ id, file: f.name, date, time, racer: x.meta.racer, vehicle: x.meta.vehicle, champ: x.meta.champ, front, rear, peaks, shape, laps });
    added++;
  }
  st.runs.sort((a, b) => a.id < b.id ? -1 : 1);
  if (added) { st.a = st.b = null; }
  save();
  note(msgs.join(' ') + (added ? ` Nahraté: ${added} ${plural(added, 'výjazd', 'výjazdy', 'výjazdov')}.` : ''));
  render();
}

// ---------- pomocné ----------
function allLaps() {
  const out = [];
  st.runs.forEach((run, ri) => run.laps.forEach(l => { if (l.sel) out.push({ key: run.id + '#' + l.n, run, ri, lap: l }); }));
  return out;
}
const runName = (run) => `${run.time}${run.front && run.rear ? ` (${run.front}/${run.rear})` : ''}`;
const lapName = o => `${skDate(o.run.date)} ${runName(o.run)} · kolo ${o.lap.n} · ${fT(o.lap.dur / 1000)}`;
const tAt = (L, k) => k >= NP ? L.dur / 1000 : L.t[k];
function smooth(a, w = 3) { const n = a.length; return a.map((_, i) => { let s = 0; for (let j = i - w; j <= i + w; j++) s += a[Math.max(0, Math.min(n - 1, j))]; return s / (2 * w + 1); }); }

function brakeIdx(L, a, kmin) { // začiatok brzdenia: posledné miesto pred zákrutou, kde je ešte plná rýchlosť
  const v = smooth(L.v, 2); let top = a;
  for (let k = a; k <= kmin; k++) if (v[k] > v[top]) top = k;
  let k = top; while (k < kmin && v[k + 1] >= v[top] - 1) k++;
  return k;
}
function downs(L, a, b) { // podradenia v sektore
  const out = [];
  for (let k = Math.max(1, a); k < Math.min(NP, b); k++) if (L.g[k] < L.g[k - 1]) {
    const last = out[out.length - 1];
    if (last && k - last.k2 < 12) { last.to = L.g[k]; last.k2 = k; } else out.push({ k, k2: k, from: L.g[k - 1], to: L.g[k] });
  }
  return out;
}
function stats(L, a, b) {
  const e = Math.min(b, NP) - 1; let vmin = 1e9, kmin = a, rmax = 0, vmax = 0;
  for (let k = a; k <= e; k++) { if (L.v[k] < vmin) { vmin = L.v[k]; kmin = k; } rmax = Math.max(rmax, L.r[k]); }
  const kb = brakeIdx(L, a, kmin);
  for (let k = a; k <= kb; k++) vmax = Math.max(vmax, L.v[k]);
  return { t: tAt(L, b) - tAt(L, a), vmin, kmin, rmax, vmax, kb, gmin: L.g[kmin], dn: downs(L, a, b) };
}

// ---------- vykreslenie ----------
let cmp = null, edit = false;

function render() {
  const runs = st.runs;
  $('mcEmpty').hidden = runs.length > 0;
  $('mcTabs').hidden = !runs.length;
  const days = [...new Set(runs.map(r => r.date))];
  if (!days.includes(st.day)) st.day = days[days.length - 1] || null;
  $('mcDayBox').hidden = days.length < 2;
  $('mcDay').innerHTML = days.map(d => `<option value="${esc(d)}"${d === st.day ? ' selected' : ''}>${esc(skDate(d))}</option>`).join('');
  renderRuns();
  for (const b of document.querySelectorAll('#mcTabs button')) b.classList.toggle('on', b.dataset.t === st.tab);
  for (const el of document.querySelectorAll('.mtab')) el.hidden = !runs.length || el.id !== 't-' + st.tab;
  if (!runs.length) return;
  if (st.tab === 'porovnanie') renderCompare(); else renderDay();
}

function renderRuns() {
  const box = $('mcRuns');
  box.innerHTML = st.runs.map((run, ri) => {
    if (run.date !== st.day) return '';
    const sel = run.laps.filter(l => l.sel), best = sel.length ? Math.min(...sel.map(l => l.dur)) : null;
    const avg = sel.length ? sel.reduce((s, l) => s + l.dur, 0) / sel.length : null;
    const ratio = run.front && run.rear ? (run.rear / run.front).toFixed(2).replace('.', ',') : '';
    return `<div class="mrun" data-ri="${ri}">
      <div class="mhead"><b>${esc(skDate(run.date))} · ${esc(run.time)}</b><span class="mute">${esc(run.champ || run.file)}</span></div>
      <div class="mrow">
        <label>Rozeta predná<input data-f="front" inputmode="numeric" value="${esc(run.front)}" placeholder="napr. 15"></label>
        <label>Rozeta zadná<input data-f="rear" inputmode="numeric" value="${esc(run.rear)}" placeholder="napr. 35"></label>
        <div class="mfig"><span>Prevod</span><b>${ratio || '–'}</b></div>
        <div class="mfig"><span>Najlepšie</span><b>${best ? fT(best / 1000) : '–'}</b></div>
        <div class="mfig"><span>Priemer vybraných</span><b>${avg ? fT(avg / 1000) : '–'}</b></div>
      </div>
      <div class="mute">Kolá do rozboru (ťukni na kolo, aby si ho pridal alebo vyhodil):</div>
      <div class="chips">${run.laps.map((l, li) => `<button class="chip${l.sel ? ' on' : ''}${l.dur === best ? ' best' : ''}" data-li="${li}" aria-pressed="${l.sel}">${l.n}. <b>${fT(l.dur / 1000)}</b></button>`).join('')}</div>
      <div class="btns"><button class="mdel" data-ri="${ri}">Odstrániť tento výjazd</button></div>
    </div>`;
  }).join('');
}

function pickDefaults(list) {
  const has = k => list.some(o => o.key === k);
  if (!has(st.a)) { const b = list.reduce((x, o) => !x || o.lap.dur < x.lap.dur ? o : x, null); st.a = b && b.key; }
  if (!has(st.b) || st.b === st.a) {
    const A = list.find(o => o.key === st.a);
    const other = list.filter(o => o.key !== st.a && (!A || o.run !== A.run));
    const pool = other.length ? other : list.filter(o => o.key !== st.a);
    const b = pool.reduce((x, o) => !x || o.lap.dur < x.lap.dur ? o : x, null); st.b = b && b.key;
  }
}

function renderCompare() {
  const list = allLaps();
  if (list.length < 2) { $('mcHead').innerHTML = '<p>Vyber aspoň 2 kolá.</p>'; cmp = null; return; }
  pickDefaults(list);
  const opts = k => list.map(o => `<option value="${esc(o.key)}"${o.key === k ? ' selected' : ''}>${esc(lapName(o))}</option>`).join('');
  $('mcA').innerHTML = opts(st.a); $('mcB').innerHTML = opts(st.b);
  const A = list.find(o => o.key === st.a), B = list.find(o => o.key === st.b);
  const LA = A.lap, LB = B.lap;
  let bounds = (st.sectors && st.sectors.length ? st.sectors : MC.autoSectors(LA).map(k => k / NP)).map(f => Math.round(f * NP));
  bounds = [...new Set([0, ...bounds])].filter(k => k >= 0 && k < NP).sort((a, b) => a - b);
  const segs = bounds.map((k, i) => [k, i + 1 < bounds.length ? bounds[i + 1] : NP]);
  const len = LA.len;
  const m = k => Math.round(k * len / NP);
  const rows = segs.map(([a, b], i) => ({ i: i + 1, a, b, A: stats(LA, a, b), B: stats(LB, a, b) }));
  cmp = { A, B, LA, LB, segs, rows, len, shape: A.run.shape };

  // hlavný výsledok
  const dt = (LB.dur - LA.dur) / 1000;
  const top = rows.slice().sort((x, y) => Math.abs(y.B.t - y.A.t) - Math.abs(x.B.t - x.A.t)).slice(0, 3).filter(r => Math.abs(r.B.t - r.A.t) >= 0.03);
  $('mcHead').innerHTML = `<div class="big">${dt === 0 ? 'Kolá A a B sú rovnako rýchle' : `<span class="tag ${dt > 0 ? 'ta' : 'tb'}">${dt > 0 ? 'A' : 'B'}</span> je rýchlejšie o <b>${fS(dt, 3)} s</b>`}</div>
    ${top.length ? `<ul class="why">${top.map(r => `<li>${sentence(r, m)}</li>`).join('')}</ul>` : ''}`;

  // tabuľka sektorov
  $('mcTable').innerHTML = `<table><thead><tr><th>Sektor</th><th>Čas A</th><th>Čas B</th><th>Rozdiel</th><th>V zákrute A / B</th><th>Pred brzdením A / B</th><th>Max. otáčky A / B</th><th>Stupeň v zákrute A / B</th><th>Čo sa stalo</th></tr></thead><tbody>${rows.map(r => {
    const d = r.B.t - r.A.t, w = Math.abs(d) < 0.01 ? '' : d > 0 ? 'ta' : 'tb';
    return `<tr data-k="${r.A.kmin}"><td><b>${r.i}</b><br><span class="mute">${m(r.a)}–${m(r.b)} m</span></td>
      <td>${fS(r.A.t, 2)}</td><td>${fS(r.B.t, 2)}</td>
      <td>${w ? `<span class="tag ${w}">${w === 'ta' ? 'A' : 'B'}</span> ${fS(d, 2)}` : 'rovnako'}</td>
      <td>${Math.round(r.A.vmin)} / ${Math.round(r.B.vmin)} km/h</td>
      <td>${Math.round(r.A.vmax)} / ${Math.round(r.B.vmax)} km/h</td>
      <td>${fN(r.A.rmax)} / ${fN(r.B.rmax)}</td>
      <td>${r.A.gmin}. / ${r.B.gmin}.</td>
      <td class="txt">${reasons(r, m).join('<br>') || '–'}</td></tr>`;
  }).join('')}</tbody></table>`;

  drawAll();
}

// vety: čo urobil rýchlejší inak
function reasons(r, m) {
  const d = r.B.t - r.A.t; if (Math.abs(d) < 0.02) return [];
  const [W, S, wn, sn] = d > 0 ? [r.A, r.B, 'A', 'B'] : [r.B, r.A, 'B', 'A'];
  const out = [];
  const dv = W.vmin - S.vmin;
  if (Math.abs(dv) >= 1) out.push(`${wn} v zákrute ${dv > 0 ? 'rýchlejšie' : 'pomalšie'} o ${Math.round(Math.abs(dv))} km/h`);
  const db = m(W.kb) - m(S.kb);
  if (Math.abs(db) >= 3) out.push(`${wn} začal brzdiť o ${Math.abs(db)} m ${db > 0 ? 'neskôr' : 'skôr'}`);
  const dvx = W.vmax - S.vmax;
  if (Math.abs(dvx) >= 1.5) out.push(`${wn} pred brzdením ${dvx > 0 ? 'rýchlejšie' : 'pomalšie'} o ${Math.round(Math.abs(dvx))} km/h`);
  const dr = W.rmax - S.rmax;
  if (Math.abs(dr) >= 150) out.push(`${wn} otáčky ${dr > 0 ? 'vyššie' : 'nižšie'} o ${fN(Math.round(Math.abs(dr) / 50) * 50)}`);
  const steps = x => x.dn.reduce((s, q) => s + q.from - q.to, 0);
  const sw = steps(W), ss = steps(S);
  if (sw !== ss) out.push(`podradenie: ${wn} o ${sw} ${plural(sw, 'stupeň', 'stupne', 'stupňov')}, ${sn} o ${ss}`);
  else if (sw && W.dn.length && S.dn.length) { const dd = m(W.dn[0].k) - m(S.dn[0].k); if (Math.abs(dd) >= 4) out.push(`${wn} podradil o ${Math.abs(dd)} m ${dd > 0 ? 'neskôr' : 'skôr'}`); }
  if (W.gmin !== S.gmin) out.push(`v zákrute ${wn} na ${W.gmin}., ${sn} na ${S.gmin}. stupni`);
  return out;
}
function sentence(r, m) {
  const d = r.B.t - r.A.t, w = d > 0 ? 'A' : 'B', rs = reasons(r, m);
  return `<b>Sektor ${r.i}</b>: <span class="tag ${w === 'A' ? 'ta' : 'tb'}">${w}</span> rýchlejšie o <b>${fS(d, 2)} s</b>${rs.length ? ' – ' + rs.join(', ') : ''}.`;
}

// ---------- grafy ----------
function drawAll() {
  if (!cmp || $('p-mychron').hidden || st.tab !== 'porovnanie') { if (st.tab !== 'porovnanie' && !$('p-mychron').hidden && st.runs.length) renderDay(); return; }
  const { LA, LB, len } = cmp;
  const delta = LA.t.map((t, k) => LB.t[k] - t);
  chart('mcDelta', [{ a: delta, c: CB }], { h: 130, zero: true, fmt: v => (v > 0 ? '+' : v < 0 ? '−' : '') + fS(v, 1) + ' s', title: 'Rozdiel času B oproti A (hore = B stráca)' });
  chart('mcSpeed', [{ a: LA.v, c: CA }, { a: LB.v, c: CB }], { h: 220, fmt: v => Math.round(v) + '', title: 'Rýchlosť (km/h)', brakes: true });
  chart('mcRpm', [{ a: LA.r, c: CA }, { a: LB.r, c: CB }], { h: 200, fmt: v => fN(v), title: 'Otáčky' });
  chart('mcGear', [{ a: LA.g, c: CA }, { a: LB.g, c: CB, off: -0.12 }], { h: 110, min: 1.5, max: 4.5, ticks: [2, 3, 4], fmt: v => v + '.', title: 'Prevodový stupeň (odhad z otáčok a rýchlosti)', step: true });
  drawMap();
  setCur(curK);
}

function chart(id, series, o) {
  const svg = $(id), W = Math.max(300, svg.parentElement.clientWidth), H = o.h, L = 54, R = 10, T = 22, Bm = 18;
  let mn = o.min ?? Infinity, mx = o.max ?? -Infinity;
  if (o.min == null) for (const s of series) for (const v of s.a) { if (v < mn) mn = v; if (v > mx) mx = v; }
  if (o.zero) { const q = Math.max(Math.abs(mn), Math.abs(mx), 0.1); mn = -q; mx = q; }
  else if (o.min == null) { const p = (mx - mn) * 0.06 || 1; mn -= p; mx += p; }
  const x = k => L + (W - L - R) * k / NP, y = v => T + (H - T - Bm) * (1 - (v - mn) / (mx - mn));
  let g = `<text x="${L}" y="14" class="ct">${esc(o.title)}</text>`;
  // sektory
  cmp.segs.forEach(([a, b], i) => {
    const d = cmp.rows[i].B.t - cmp.rows[i].A.t;
    if (i % 2) g += `<rect x="${x(a)}" y="${T}" width="${x(b) - x(a)}" height="${H - T - Bm}" class="sband"/>`;
    g += `<line x1="${x(a)}" x2="${x(a)}" y1="${T}" y2="${H - Bm}" class="sline"/><text x="${(x(a) + x(b)) / 2}" y="${H - 4}" class="sn" fill="${Math.abs(d) < 0.01 ? 'currentColor' : d > 0 ? CA : CB}">${i + 1}</text>`;
  });
  const ticks = o.ticks || [mn + (mx - mn) * 0.1, (mn + mx) / 2, mx - (mx - mn) * 0.1].map(v => o.zero ? v : Math.round(v / (mx > 1000 ? 500 : 5)) * (mx > 1000 ? 500 : 5));
  if (o.zero) ticks.splice(1, 1, 0);
  for (const v of ticks) g += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 6}" y="${y(v) + 4}" class="ax">${esc(o.fmt(v))}</text>`;
  for (const s of series) {
    let p = '';
    for (let k = 0; k < NP; k++) { const v = s.a[k] + (s.off || 0); if (o.step && k) p += `${x(k).toFixed(1)},${y(s.a[k - 1] + (s.off || 0)).toFixed(1)} `; p += `${x(k).toFixed(1)},${y(v).toFixed(1)} `; }
    g += `<polyline points="${p}" fill="none" stroke="${s.c}" stroke-width="2.2" stroke-linejoin="round"/>`;
  }
  if (o.brakes) cmp.rows.forEach(r => {
    g += `<circle cx="${x(r.A.kb)}" cy="${y(cmp.LA.v[r.A.kb])}" r="5" fill="${CA}" stroke="#fff" stroke-width="1.5"/><circle cx="${x(r.B.kb)}" cy="${y(cmp.LB.v[r.B.kb])}" r="5" fill="${CB}" stroke="#fff" stroke-width="1.5"/>`;
  });
  g += `<line class="cur" x1="-9" x2="-9" y1="${T}" y2="${H - Bm}"/>`;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H);
  svg.innerHTML = g; svg.dataset.l = L; svg.dataset.r = R; svg.dataset.w = W;
}

function mapBase(svg, pts, maxH = 520) {
  const W = Math.max(260, svg.parentElement.clientWidth), H = Math.min(maxH, Math.round(W * 0.75));
  const c = Math.cos(pts[0][0] * Math.PI / 180);
  const xs = pts.map(p => p[1] * c), ys = pts.map(p => -p[0]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const s = Math.min((W - 60) / (x1 - x0), (H - 60) / (y1 - y0)), ox = (W - (x1 - x0) * s) / 2, oy = (H - (y1 - y0) * s) / 2;
  const P = k => { k = Math.min(pts.length - 1, Math.max(0, k)); return [ox + (xs[k] - x0) * s, oy + (ys[k] - y0) * s]; };
  const line = (a, b, col, w) => { const ps = []; for (let k = a; k <= Math.min(b, pts.length - 1); k++) ps.push(P(k).map(v => v.toFixed(1)).join(',')); if (b >= NP) ps.push(P(0).join(',')); return `<polyline points="${ps.join(' ')}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`; };
  const [sx, sy] = P(0);
  const start = `<line x1="${sx - 9}" y1="${sy}" x2="${sx + 9}" y2="${sy}" stroke="var(--ink)" stroke-width="4"/><text x="${sx + 12}" y="${sy - 8}" class="ax" text-anchor="start">štart</text>`;
  const fin = g => { svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H); svg.innerHTML = g; };
  return { P, line, start, fin, W, H, base: `<polyline points="${pts.map((_, k) => P(k).join(',')).join(' ')} ${P(0).join(',')}" fill="none" class="mbase"/>` };
}
const badge = (x, y, t, cls = '') => `<g class="mlab ${cls}"><circle cx="${x}" cy="${y}" r="13"/><text x="${x}" y="${y + 5}">${t}</text></g>`;

function drawMap() {
  const svg = $('mcMap'), pts = cmp.shape; if (!pts || pts.length < 10) { svg.innerHTML = ''; return; }
  const M = mapBase(svg, pts); cmp.P = M.P;
  let g = M.base;
  cmp.segs.forEach(([a, b], i) => {
    const d = cmp.rows[i].B.t - cmp.rows[i].A.t, col = Math.abs(d) < 0.01 ? '#888' : d > 0 ? CA : CB;
    g += M.line(a, b, col, 8);
  });
  cmp.rows.forEach(r => { const [px, py] = M.P(r.A.kmin); g += badge(px, py, r.i); });
  g += M.start + `<circle id="mcDot" r="8" cx="-20" cy="-20" fill="#ffd400" stroke="#000" stroke-width="2"/>`;
  M.fin(g);
}

// ---------- rozbor celého dňa ----------
const GC = { 1: '#8e44ad', 2: '#e07b00', 3: '#1f6feb', 4: '#1f9d55' };
function dayData() {
  const runs = st.runs.filter(r => r.date === st.day);
  const laps = [];
  runs.forEach(run => run.laps.forEach(l => { if (l.sel) laps.push({ run, lap: l, key: run.id + '#' + l.n, name: `${run.time} · ${l.n}. kolo` }); }));
  if (!laps.length) return null;
  const best = laps.reduce((x, o) => o.lap.dur < x.lap.dur ? o : x);
  let bounds = (st.sectors && st.sectors.length ? st.sectors : MC.autoSectors(best.lap).map(k => k / NP)).map(f => Math.round(f * NP));
  bounds = [...new Set([0, ...bounds])].filter(k => k >= 0 && k < NP).sort((a, b) => a - b);
  const segs = bounds.map((k, i) => [k, i + 1 < bounds.length ? bounds[i + 1] : NP]);
  for (const o of laps) o.s = segs.map(([a, b]) => stats(o.lap, a, b));
  const len = best.lap.len, m = k => Math.round(k * len / NP);
  return { runs, laps, best, segs, len, m, shape: best.run.shape };
}
function shifts(L) { // preradenia v kole: hore aj dole (dvojité podradenie spojené)
  const out = [];
  for (let k = 4; k < NP - 4; k++) if (L.g[k] !== L.g[k - 1]) {
    const up = L.g[k] > L.g[k - 1], last = out[out.length - 1];
    if (last && !up && !last.up && k - last.k2 < 12) { last.to = L.g[k]; last.k2 = k; continue; }
    out.push({ k, k2: k, up, from: L.g[k - 1], to: L.g[k], v: L.v[k - 1], r: up ? Math.max(L.r[k - 1], L.r[k - 2] || 0) : L.r[Math.min(NP - 1, k + 2)] });
  }
  return out;
}
const runHead = run => `${esc(run.time)}${run.front && run.rear ? `<br><span class="mute">rozety ${esc(run.front)}/${esc(run.rear)}</span>` : '<br><span class="mute">rozety nezadané</span>'}`;
const bestOf = (run) => run.laps.filter(l => l.sel).reduce((x, l) => !x || l.dur < x.dur ? l : x, null);

function renderDay() {
  const D = dayData(); const t = st.tab;
  if (!D) { for (const id of ['gTable', 'bTable', 'zTable', 'sTable']) $(id).innerHTML = '<p class="mute">Vyber aspoň jedno kolo.</p>'; return; }
  if (t === 'prevody') renderGears(D);
  if (t === 'brzdy') renderBrakes(D);
  if (t === 'zakruty') renderCorners(D);
  if (t === 'sektory') renderSectors(D);
}

function renderGears(D) {
  const runs = D.runs.filter(bestOf);
  if (!runs.some(r => r.id === st.grun)) st.grun = D.best.run.id;
  $('gRun').innerHTML = runs.map(r => `<option value="${esc(r.id)}"${r.id === st.grun ? ' selected' : ''}>${esc(r.time)}${r.front && r.rear ? ` · rozety ${esc(r.front)}/${esc(r.rear)}` : ''} · najlepšie kolo ${fT(bestOf(r).dur / 1000)}</option>`).join('');
  const run = runs.find(r => r.id === st.grun), L = bestOf(run), ev = shifts(L);
  const M = mapBase($('gMap'), run.shape);
  let g = M.base;
  for (let k = 0; k < NP; ) { let e = k; while (e < NP && L.g[e] === L.g[k]) e++; g += M.line(k, e, GC[L.g[k]] || '#888', 9); k = e; }
  g += M.start;
  ev.forEach(e => { const [x, y] = M.P(e.k); g += `<g class="shift ${e.up ? 'up' : 'dn'}"><circle cx="${x}" cy="${y}" r="7"/><text x="${x + 11}" y="${y - 9}">${e.up ? '▲' : '▼'}${e.to}. · ${Math.round(e.v)}</text></g>`; });
  M.fin(g);
  $('gLegend').innerHTML = [2, 3, 4].map(n => `<span><i style="background:${GC[n]}"></i>${n}. stupeň</span>`).join('') + '<span>▲ preradenie hore · ▼ podradenie, číslo = rýchlosť km/h</span>';
  // tabuľka: miesta preradenia vo všetkých výjazdoch dňa (najlepšie kolo každého)
  const all = [];
  runs.forEach((r, ri) => shifts(bestOf(r)).forEach(e => all.push({ ...e, ri })));
  all.sort((a, b) => a.k - b.k);
  const groups = [];
  for (const e of all) { const gr = groups.find(q => q.up === e.up && q.to === e.to && Math.abs(q.k - e.k) <= 25 && !q.ev[e.ri]); if (gr) gr.ev[e.ri] = e; else groups.push({ k: e.k, up: e.up, to: e.to, ev: { [e.ri]: e } }); }
  groups.sort((a, b) => a.k - b.k);
  $('gTable').innerHTML = `<table><thead><tr><th>Miesto na trati</th>${runs.map(r => `<th${r.id === st.grun ? ' class="hl"' : ''}>${runHead(r)}</th>`).join('')}</tr></thead><tbody>${groups.map(q => `<tr><td><b>${q.up ? '▲ hore' : '▼ dole'} na ${q.to}.</b><br><span class="mute">${D.m(q.k)} m od štartu</span></td>${runs.map((r, ri) => { const e = q.ev[ri]; return `<td>${e ? `${e.up ? '' : e.from - e.to > 1 ? `<b>o ${e.from - e.to} stupne</b> (${e.from}.→${e.to}.)<br>` : ''}${Math.round(e.v)} km/h<br><span class="mute">${fN(e.r)} ot.</span>` : '<span class="mute">neradí</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody></table>
  <p class="mute">Pri každom výjazde je jeho najlepšie kolo. Rozety zadaj hore pri výjazde, potom vidno, kde s iným prevodom radí inde alebo vôbec.</p>`;
  renderRunCmp(D, runs);
}

// porovnanie výjazdov (prevodov): priemery vybraných kôl v každej zákrute
function renderRunCmp(D, runs) {
  const box = $('gCmp');
  if (runs.length < 2) { box.innerHTML = '<p class="mute">Keď nahráš viac výjazdov z jedného dňa (napríklad s inými rozetami), tu uvidíš, v ktorej zákrute bol ktorý prevod lepší.</p>'; return; }
  const avg = a => a.reduce((s, x) => s + x, 0) / a.length;
  const R = runs.map(run => {
    const ls = D.laps.filter(o => o.run === run);
    return { run, n: ls.length, c: D.segs.map((_, i) => {
      const s = ls.map(o => o.s[i]);
      return { t: avg(s.map(x => x.t)), tb: Math.min(...s.map(x => x.t)), kb: avg(s.map(x => x.kb)), vmin: avg(s.map(x => x.vmin)), vex: avg(ls.map(o => o.lap.v[Math.min(NP - 1, o.s[i].kmin + 15)])), g: s[0].gmin };
    }) };
  }).filter(x => x.n);
  const nm = x => `${esc(x.run.time)}${x.run.front && x.run.rear ? ' (' + esc(x.run.front) + '/' + esc(x.run.rear) + ')' : ''}`;
  const notes = [];
  const rows = D.segs.map((_, i) => {
    const ts = R.map(x => x.c[i].t), bi = ts.indexOf(Math.min(...ts)), wi = ts.indexOf(Math.max(...ts));
    const W = R[bi], c = W.c[i];
    for (const x of R) if (x !== W) { const o = x.c[i], d = o.t - c.t; if (d < 0.04) continue;
      const p = [];
      const db = D.m(c.kb) - D.m(o.kb); if (Math.abs(db) >= 3) p.push(`brzdil o ${Math.abs(db)} m ${db > 0 ? 'neskôr' : 'skôr'}`);
      const dv = c.vmin - o.vmin; if (Math.abs(dv) >= 1) p.push(`v zákrute o ${Math.round(Math.abs(dv))} km/h ${dv > 0 ? 'rýchlejšie' : 'pomalšie'}`);
      const de = c.vex - o.vex; if (Math.abs(de) >= 1) p.push(`výjazd o ${Math.round(Math.abs(de))} km/h ${de > 0 ? 'rýchlejší' : 'pomalší'}`);
      if (c.g !== o.g) p.push(`v zákrute na ${c.g}. namiesto ${o.g}. stupňa`);
      notes.push({ d, txt: `<b>Zákruta ${i + 1}</b>: výjazd ${nm(W)} bol v priemere o ${fS(d)} s rýchlejší ako ${nm(x)}${p.length ? ' – ' + p.join(', ') : ''}.` }); }
    return `<tr><td><b>Zákruta ${i + 1}</b></td>${R.map((x, j) => { const o = x.c[i]; return `<td class="${R.length > 1 && j === bi ? 'good' : R.length > 1 && j === wi ? 'bad' : ''}"><b>${fS(o.t)} s</b> <span class="mute">(najlepší ${fS(o.tb)})</span><br>brzdí pri ${D.m(o.kb)} m<br>zákruta ${Math.round(o.vmin)} km/h, ${o.g}. st.<br>výjazd ${Math.round(o.vex)} km/h</td>`; }).join('')}</tr>`;
  });
  notes.sort((a, b) => b.d - a.d);
  box.innerHTML = `<h2>Porovnanie výjazdov a prevodov</h2>
    <p class="mute">Priemer vybraných kôl každého výjazdu. <span class="ok">Zelené</span> = v tej zákrute najrýchlejší výjazd, <span class="no">červené</span> = najpomalší. Výjazd zo zákruty = rýchlosť asi 30 m za najpomalším miestom.</p>
    ${notes.length ? `<ul class="why">${notes.slice(0, 8).map(n => `<li>${n.txt}</li>`).join('')}</ul>` : ''}
    <div class="tscroll"><table><thead><tr><th>Zákruta</th>${R.map(x => `<th>${runHead(x.run)}<br><span class="mute">${x.n} ${plural(x.n, 'kolo', 'kolá', 'kôl')}</span></th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

function lapTable(D, cell, opts = {}) {
  return `<table class="lt"><thead><tr><th>Kolo</th>${D.segs.map((_, i) => `<th>${opts.head ? opts.head(i) : (i + 1)}</th>`).join('')}${opts.extra ? `<th>${opts.extra[0]}</th>` : ''}</tr></thead><tbody>${D.laps.map(o => `<tr${o === D.best ? ' class="bestrow"' : ''}><td><b>${esc(o.name)}</b><br><span class="mute">${fT(o.lap.dur / 1000)}${o === D.best ? ' · najlepšie' : ''}</span></td>${D.segs.map((_, i) => cell(o, i)).join('')}${opts.extra ? opts.extra[1](o) : ''}</tr>`).join('')}${opts.foot || ''}</tbody></table>`;
}
function cornerMap(svgId, D, marks) {
  const M = mapBase($(svgId), D.shape, 460); let g = M.base;
  D.segs.forEach(([a, b], i) => { g += M.line(a, b, i % 2 ? '#9aa0a6' : 'var(--ink)', 5); });
  g += M.start + (marks ? marks(M) : '');
  D.best.s.forEach((s, i) => { const [x, y] = M.P(s.kmin); g += badge(x, y, i + 1); });
  M.fin(g);
}

function renderBrakes(D) {
  const ref = D.best;
  cornerMap('bMap', D, M => ref.s.map(s => { const [x, y] = M.P(s.kb); return `<circle cx="${x}" cy="${y}" r="7" fill="${CA}" stroke="#fff" stroke-width="2"/>`; }).join(''));
  const notes = [];
  $('bTable').innerHTML = lapTable(D, (o, i) => {
    const s = o.s[i], r = ref.s[i];
    if (o === ref) return `<td><b>${D.m(r.kb)} m</b><br><span class="mute">${Math.round(r.vmax)} km/h</span></td>`;
    const dm = D.m(s.kb) - D.m(r.kb), dt = s.t - r.t;
    let cls = '';
    if (dm <= -5 && dt >= 0.05) { cls = 'bad'; notes.push({ dt, txt: `<b>${esc(o.name)}, zákruta ${i + 1}</b>: brzdil o ${-dm} m skôr a stratil ${fS(dt)} s.` }); }
    else if (dm >= 5 && dt <= -0.03) cls = 'good';
    return `<td class="${cls}">${dm === 0 ? 'rovnako' : (dm < 0 ? `o ${-dm} m skôr` : `o ${dm} m neskôr`)}<br><span class="mute">${Math.round(s.vmax)} km/h</span></td>`;
  }, { head: i => `Zákruta ${i + 1}` });
  notes.sort((a, b) => b.dt - a.dt);
  $('bNotes').innerHTML = notes.length ? `<ul class="why">${notes.slice(0, 6).map(n => `<li>${n.txt}</li>`).join('')}</ul>` : '<p>V žiadnej zákrute nebrzdil citeľne skôr ako v najlepšom kole.</p>';
}

function renderCorners(D) {
  const n = D.segs.length, hi = [], lo = [];
  for (let i = 0; i < n; i++) { let a = D.laps[0], b = D.laps[0]; for (const o of D.laps) { if (o.s[i].vmin > a.s[i].vmin) a = o; if (o.s[i].vmin < b.s[i].vmin) b = o; } hi.push(a); lo.push(b); }
  cornerMap('zMap', D);
  $('zTable').innerHTML = lapTable(D, (o, i) => {
    const s = o.s[i], cls = D.laps.length > 1 && o === hi[i] ? 'good' : D.laps.length > 1 && o === lo[i] ? 'bad' : '';
    return `<td class="${cls}"><b>${Math.round(s.vmin)} km/h</b><br><span class="mute">${s.gmin}. stupeň</span></td>`;
  }, { head: i => `Zákruta ${i + 1}` });
  $('zNotes').innerHTML = `<ul class="why">${D.segs.map((_, i) => {
    const a = hi[i], b = lo[i], loss = b.s[i].t - a.s[i].t;
    return `<li><b>Zákruta ${i + 1}</b>: najrýchlejšie <span class="ok">${Math.round(a.s[i].vmin)} km/h</span> (${esc(a.name)}), najpomalšie <span class="no">${Math.round(b.s[i].vmin)} km/h</span> (${esc(b.name)})${loss > 0.02 ? `, tam stratil ${fS(loss)} s` : ''}.</li>`;
  }).join('')}</ul>`;
}

function renderSectors(D) {
  const n = D.segs.length, bestT = [], worstT = [];
  for (let i = 0; i < n; i++) { bestT.push(Math.min(...D.laps.map(o => o.s[i].t))); worstT.push(Math.max(...D.laps.map(o => o.s[i].t))); }
  const ideal = bestT.reduce((a, b) => a + b, 0);
  const M = mapBase($('sMap'), D.shape, 460); let g = M.base;
  D.segs.forEach(([a, b], i) => { g += M.line(a, b, i % 2 ? '#e07b00' : '#1f6feb', 8); });
  g += M.start;
  D.segs.forEach(([a, b], i) => { const [x, y] = M.P(Math.round((a + b) / 2)); g += badge(x, y, i + 1); });
  M.fin(g);
  $('sTable').innerHTML = lapTable(D, (o, i) => {
    const t = o.s[i].t, cls = D.laps.length > 1 && t === bestT[i] ? 'good' : D.laps.length > 1 && t === worstT[i] ? 'bad' : '';
    return `<td class="${cls}">${fS(t, 2)}${t > bestT[i] + 0.005 ? `<br><span class="mute">+${fS(t - bestT[i], 2)}</span>` : ''}</td>`;
  }, { head: i => `Sektor ${i + 1}<br><span class="mute">${D.m(D.segs[i][0])}–${D.m(D.segs[i][1])} m</span>`, extra: ['Kolo', o => `<td><b>${fT(o.lap.dur / 1000)}</b></td>`],
    foot: `<tr class="ideal"><td><b>Ideálne kolo</b><br><span class="mute">najlepšie sektory dňa spolu</span></td>${bestT.map(t => `<td><b>${fS(t, 2)}</b></td>`).join('')}<td><b>${fT(ideal)}</b></td></tr>` });
  const gain = D.best.lap.dur / 1000 - ideal;
  $('sNotes').innerHTML = `<p>Ideálne kolo z najlepších sektorov dňa je <b>${fT(ideal)}</b>. Najlepšie odjazdené kolo je ${fT(D.best.lap.dur / 1000)}, takže rezerva je <b>${fS(gain, 2)} s</b>.</p>`;
}

let curK = -1;
function setCur(k) {
  curK = k; if (!cmp) return;
  for (const id of ['mcDelta', 'mcSpeed', 'mcRpm', 'mcGear']) {
    const svg = $(id), l = svg.querySelector('.cur'); if (!l) continue;
    const L = +svg.dataset.l, W = +svg.dataset.w, R = +svg.dataset.r, xx = k < 0 ? -9 : L + (W - L - R) * k / NP;
    l.setAttribute('x1', xx); l.setAttribute('x2', xx);
  }
  const dot = $('mcDot'), out = $('mcRead');
  if (k < 0) { if (dot) dot.setAttribute('cx', -20); out.innerHTML = 'Prejdi myšou (alebo prstom) po grafe a uvidíš hodnoty na tom mieste trate.'; return; }
  if (dot && cmp.P) { const [px, py] = cmp.P(k); dot.setAttribute('cx', px); dot.setAttribute('cy', py); }
  const { LA, LB } = cmp, d = LB.t[k] - LA.t[k];
  out.innerHTML = `<b>${Math.round(k * cmp.len / NP)} m</b> &nbsp; <span class="tag ta">A</span> ${Math.round(LA.v[k])} km/h · ${fN(LA.r[k])} ot. · ${LA.g[k]}. st. &nbsp; <span class="tag tb">B</span> ${Math.round(LB.v[k])} km/h · ${fN(LB.r[k])} ot. · ${LB.g[k]}. st. &nbsp; B ${d >= 0 ? 'stráca' : 'získava'} ${fS(d, 2)} s`;
}
function kFromEvent(e, svg) {
  const r = svg.getBoundingClientRect(), L = +svg.dataset.l, W = +svg.dataset.w, R = +svg.dataset.r;
  const x = (e.clientX - r.left) * W / r.width;
  return Math.max(0, Math.min(NP - 1, Math.round((x - L) / (W - L - R) * NP)));
}

// ---------- udalosti ----------
function init() {
  $('mcFile').addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });
  const page = $('p-mychron');
  page.addEventListener('dragover', e => { e.preventDefault(); page.classList.add('drop'); });
  page.addEventListener('dragleave', e => { if (e.target === page) page.classList.remove('drop'); });
  page.addEventListener('drop', e => { e.preventDefault(); page.classList.remove('drop'); addFiles([...e.dataTransfer.files]); });

  $('mcRuns').addEventListener('click', e => {
    const box = e.target.closest('.mrun'); if (!box) return; const run = st.runs[+box.dataset.ri];
    const chip = e.target.closest('.chip');
    if (chip) { const l = run.laps[+chip.dataset.li]; l.sel = !l.sel; save(); render(); return; }
    const del = e.target.closest('.mdel');
    if (del) {
      if (del.dataset.sure) { st.runs.splice(+box.dataset.ri, 1); save(); render(); }
      else { del.dataset.sure = 1; del.textContent = 'Naozaj odstrániť? Ťukni ešte raz'; del.classList.add('main'); setTimeout(() => { if (del.isConnected) { delete del.dataset.sure; del.textContent = 'Odstrániť tento výjazd'; del.classList.remove('main'); } }, 4000); }
    }
  });
  $('mcRuns').addEventListener('change', e => {
    const inp = e.target.closest('input[data-f]'); if (!inp) return;
    const run = st.runs[+inp.closest('.mrun').dataset.ri]; run[inp.dataset.f] = inp.value.replace(/\D/g, '').slice(0, 3); save(); render();
  });
  $('mcTabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { st.tab = b.dataset.t; save(); render(); } });
  $('mcDay').addEventListener('change', e => { st.day = e.target.value; st.sectors = null; save(); render(); });
  $('gRun').addEventListener('change', e => { st.grun = e.target.value; save(); render(); });
  $('mcA').addEventListener('change', e => { st.a = e.target.value; if (st.b === st.a) st.b = null; save(); render(); });
  $('mcB').addEventListener('change', e => { st.b = e.target.value; if (st.b === st.a) st.a = null; save(); render(); });
  $('mcSwap').addEventListener('click', () => { [st.a, st.b] = [st.b, st.a]; save(); render(); });
  $('mcEdit').addEventListener('click', () => {
    edit = !edit; $('mcEdit').classList.toggle('main', edit);
    $('mcEdit').textContent = edit ? 'Hotovo so sektormi' : 'Upraviť sektory';
    $('mcEditHint').hidden = !edit;
  });
  $('mcAuto').addEventListener('click', () => { st.sectors = null; save(); render(); });
  for (const id of ['mcDelta', 'mcSpeed', 'mcRpm', 'mcGear']) {
    const svg = $(id);
    svg.addEventListener('pointermove', e => setCur(kFromEvent(e, svg)));
    svg.addEventListener('pointerleave', () => { if (!edit) setCur(-1); });
    svg.addEventListener('click', e => {
      if (!edit || !cmp) return;
      const k = kFromEvent(e, svg);
      let b = cmp.segs.map(s => s[0]);
      const near = b.findIndex(x => x && Math.abs(x - k) <= 8);
      if (near > 0) b.splice(near, 1); else if (k > 8 && k < NP - 8) b.push(k);
      st.sectors = b.sort((x, y) => x - y).map(x => x / NP); save(); render();
    });
  }
  $('mcTable').addEventListener('click', e => { const tr = e.target.closest('tr[data-k]'); if (tr) setCur(+tr.dataset.k); });
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(drawAll, 150); });
  render();
}

// prvé otvorenie: nahrá sa vzorka z 9. 8. 2026 (2 výjazdy), aby bolo čo pozerať aj v telefóne
async function sample() {
  if (st.vzorka || st.runs.length) return;
  try {
    const r = await fetch('mc-vzorka.json', { cache: 'no-cache' }); const o = await r.json();
    if (st.runs.length) return;
    st.runs = o.runs; st.vzorka = 1; save(); render();
  } catch (e) {}
}
window.MCUI = { show: () => { render(); sample(); } };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
