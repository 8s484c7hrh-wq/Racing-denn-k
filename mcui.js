// Strana MyChron: nahratie .xrk, výber kôl, rozety a porovnanie dvoch kôl po sektoroch
(function () {
'use strict';
const KEY = 'racing.mc', NP = MC.NP;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LC = ["#1f9d55", "#1f6feb", "#e07b00", "#d32f2f"]; // farby podľa poradia: najrýchlejšie zelené, 2. modré, 3. oranžové, najpomalšie červené
const LN = ["zelené", "modré", "oranžové", "červené"], LL = ["zelenom", "modrom", "oranžovom", "červenom"], LI = ["zeleným", "modrým", "oranžovým", "červeným"];
const slot = (r, n) => n > 1 && r === n - 1 ? 3 : r; // najpomalšie kolo je vždy červené
// rozety známych výjazdov (Michal: 14/34, asi na 85 %)
const KNOWN = { '2026-08-09 09:30:15': ['14', '34'], '2026-08-09 13:36:06': ['14', '34'] };

// pevné číslovanie zákrut (vrcholy v metroch od cieľa / dĺžka kola), podľa Michala: SKC má 11 zákrut
// 1–5, 6 ľavý vracák, 7 rýchla ľavá, 8, 9 pravá, 10 rýchla pravá, 11 ľavá na cieľovú rovinku
const CORNERS = { 'Slovakia Karting Center': [124, 199, 315, 435, 613, 664, 770, 829, 880, 925, 984].map(m => m / 1103) };
// dáta MyChronu sú v IndexedDB (stovky MB); staré z localStorage (max ~5 MB) sa presunú pri prvom spustení
let st = { runs: [], a: null, b: null, sectors: null }, lastN = -1, loaded = false, saveT = 0;
const fix = () => { if (!st || !Array.isArray(st.runs)) st = { runs: [], a: null, b: null, sectors: null }; if (!['prevody', 'brzdy', 'zakruty', 'sektory', 'grafy'].includes(st.tab)) st.tab = 'prevody'; };
fix();
function save() {
  if (!loaded) return false;
  clearTimeout(saveT); saveT = setTimeout(flush, 300); return true;
}
function flush() { try { dispatchEvent(new Event('rd-save')); } catch (e) {} return idb('readwrite', s => s.put(st, 'mc')).catch(() => note('Výjazdy sa nepodarilo uložiť – pamäť prehliadača je plná.')); }

const fT = s => { const m = Math.floor(s / 60), r = (s - m * 60).toFixed(3); return m + ':' + r.padStart(6, '0').replace('.', ','); };
const fS = (s, d = 2) => Math.abs(s).toFixed(d).replace('.', ',');
const fN = x => Math.round(x).toLocaleString('sk');
const plural = (n, a, b, c) => n === 1 ? a : n >= 2 && n <= 4 ? b : c;

// motorka (110, 160, …): MyChron ukazuje len výjazdy zvolenej motorky
const CLS = () => (window.RD && RD.cls) || '110';
const clsRuns = () => st.runs.filter(r => r.cls === CLS());
function bikeOf(name) { const m = String(name || '').match(/(?:^|[^\d])([1-9]\d[05])(?!\d)/), k = /pit\s?bike/i.test(name) ? 'pitbike' : /motard|supermoto/i.test(name) ? 'motard' : ''; return [k, m ? m[1] : ''].filter(Boolean).join(' ') || CLS(); }
function note(t) { const el = $('mcNote'); el.textContent = t; el.hidden = !t; }

// ---------- nahratie súborov ----------
function isoDate(d) { const m = String(d).match(/^(\d\d)\/(\d\d)\/(\d{4})$/); return m ? `${m[3]}-${m[1]}-${m[2]}` : d; }
function skDate(iso) { const m = String(iso).match(/^(\d{4})-(\d\d)-(\d\d)$/); return m ? `${+m[3]}. ${+m[2]}. ${m[1]}` : iso; }

function skip(f, date, why) { st.skip = st.skip || {}; st.skip[f.name] = { date: date || '', why }; }
const okLap = (dur, len) => dur >= 15000 && len >= 200; // kratšie „kolá“ sú chyba záznamu (napr. 5 s)
async function addFiles(files, quiet) {
  await ready;
  let added = 0, fixed = 0; const msgs = [];
  for (const f of files) {
    if (!/\.xrk$/i.test(f.name)) { msgs.push(`${f.name} nie je súbor z MyChronu (má končiť .xrk).`); continue; }
    note('Čítam ' + f.name + ' …');
    let x;
    try { x = MC.parse(await f.arrayBuffer()); } catch (e) { skip(f, '', 'súbor sa nedá prečítať'); msgs.push(`${f.name} sa nedá prečítať.`); continue; }
    if (!x.laps.length || x.gps.length < 100) { skip(f, isoDate(x.meta.date), !x.laps.length ? 'žiadne kolá' : 'bez GPS (MyChron nemal signál alebo GPS)'); msgs.push(`V súbore ${f.name} nie sú kolá s GPS.`); continue; }
    const date = isoDate(x.meta.date), time = (x.meta.time || '').slice(0, 5), id = date + ' ' + (x.meta.time || f.name);
    const old = st.runs.find(r => r.id === id);
    if (old && old.laps.every(l => l.p)) { if (!quiet) msgs.push(`Výjazd ${skDate(date)} ${time} už je nahratý.`); continue; }
    if (old) { // starší výjazd bez stopy: doplní sa len poloha (metre stopy v zákrutách)
      for (const l of x.laps) { const L = old.laps.find(q => q.n === l.n), d = L && MC.lapData(x, l); if (d) setPos(old, L, d); }
      fixed++; continue;
    }
    const laps = [];
    let shape = null, bestDur = 1e12;
    for (const l of x.laps) {
      const d = MC.lapData(x, l);
      if (!d || !okLap(l.dur, d.len)) continue;
      laps.push({ n: l.n, dur: l.dur, len: Math.round(d.len), t: d.t.map(v => +v.toFixed(3)), v: d.v.map(v => +v.toFixed(1)), r: d.r, lat: d.lat, lon: d.lon });
    }
    if (laps.length < 2) { skip(f, date, `menej ako 2 platné kolá (v súbore ${x.laps.length} ${plural(x.laps.length, 'kolo', 'kolá', 'kôl')}, kratšie ako 15 s sa nerátajú)`); msgs.push(`${f.name}: menej ako 2 platné kolá – vynechaný.`); continue; }
    const peaks = MC.gears(laps), gv = 5;
    // predvolený výber: bez výjazdového a zjazdového kola a bez kôl pomalších o viac ako 7 %
    const mid = laps.slice(1, -1), best = Math.min(...(mid.length ? mid : laps).map(l => l.dur));
    laps.forEach((l, i) => { l.sel = i > 0 && i < laps.length - 1 && l.dur <= best * 1.07; });
    for (const l of laps) if (l.dur < bestDur && l.sel) { bestDur = l.dur; shape = l.lat.map((a, k) => [+a.toFixed(6), +l.lon[k].toFixed(6)]); }
    if (!shape) shape = laps[0].lat.map((a, k) => [+a.toFixed(6), +laps[0].lon[k].toFixed(6)]);
    const run0 = {}; for (const l of laps) { setPos(run0, l, l); delete l.lat; delete l.lon; }
    // rozety: známe výjazdy majú zadané, inak ako posledný výjazd v ten deň
    const known = KNOWN[id], prev = st.runs.filter(r => r.date === date && r.front).pop();
    const front = known ? known[0] : prev ? prev.front : '', rear = known ? known[1] : prev ? prev.rear : '';
    const champ = x.meta.champ || '', type = /pretek|zavod|závod|race/i.test(champ) ? 'Preteky' : 'Tréning';
    const run = { id, o: run0.o, cls: bikeOf(f.name + ' ' + (x.meta.vehicle || '')), file: f.name, date, time, racer: x.meta.racer, vehicle: x.meta.vehicle, champ, front, rear, type, tyre: 'suché', peaks, gv, shape, laps };
    run.circuit = circuitOf(run);
    if (run.circuit === 'Neznámy okruh') {
      const n0 = RD.db.circuits.length;
      run.circuit = await newCircuit(run, f.name);
      const nc = RD.db.circuits.length > n0 ? RD.db.circuits[RD.db.circuits.length - 1] : null;
      // Michal 20.12.: okruh vytvorený bez GPS – opýtať sa na strane Okruh, či je to on (sám nič nespojí)
      if (nc && RD.db.circuits.some(c => c.nogps && !c.lat)) { nc.ask = 1; RD.save(); msgs.push(`Nový okruh „${run.circuit}“ z MyChronu. Ak je to tvoj okruh vytvorený bez GPS, na strane Okruh ťukni „Áno, je to …“.`); }
      else msgs.push(`Nový okruh „${run.circuit}“ je pridaný aj s tvarom trate z GPS. Vlastný názov a štát môžeš doplniť v ⚙️ Nastaveniach.`);
    }
    fillShape(run);
    linkStopky(run); st.runs.push(run);
    { const db = window.RD && RD.db; if (db && !db.bikes.includes(run.cls)) db.bikes.push(run.cls); }
    st.openC = run.circuit; st.openD = run.circuit + '|' + date;
    added++;
  }
  st.runs.sort((a, b) => a.id < b.id ? -1 : 1);
  tidy(); save();
  note(msgs.join(' ') + (added ? ` Nahraté: ${added} ${plural(added, 'výjazd', 'výjazdy', 'výjazdov')}.` : '') + (fixed ? ` Doplnená stopa (metre v zákrutách) pri ${fixed} ${plural(fixed, 'výjazde', 'výjazdoch', 'výjazdoch')}.` : ''));
  render();
}


// upratanie: chybné záznamy (kolá pod 15 s) a ten istý okruh vytvorený viackrát („Pánov 2“, „Pánov 3“ …)
function tidy() {
  const db = window.RD && RD.db; if (!db) return;
  let ch = false;
  for (const r of st.runs) { const n0 = r.laps.length; r.laps = r.laps.filter(l => okLap(l.dur, l.len)); if (r.laps.length !== n0) ch = true; }
  const n0 = st.runs.length; st.runs = st.runs.filter(r => r.laps.length >= 2); if (st.runs.length !== n0) ch = true;
  const ids = new Set(st.runs.map(r => r.id));
  for (const c of db.circuits) { // denník: chybné kolá z MyChronu preč, aj rekord z nich
    const ss = c.sessions || [], n1 = ss.length;
    for (const x of ss) if (x.mc && x.laps) { const k = x.laps.length; x.laps = x.laps.filter(t => t >= 15); if (x.laps.length !== k) ch = true; }
    c.sessions = ss.filter(x => !x.mc || (ids.has(x.mc) && x.laps.length) || (x.stopky && x.stopky.length));
    if (c.sessions.length !== n1) ch = true;
    for (const k of Object.keys(c.pbs || {})) if (c.pbs[k] && c.pbs[k].t < 15) {
      const ls = c.sessions.filter(x => (x.cls || '110') === k).flatMap(x => x.laps || []).filter(t => t >= 15);
      if (ls.length) c.pbs[k] = { t: Math.min(...ls), note: 'MyChron' }; else delete c.pbs[k]; ch = true;
    }
  }
  const isMc = c => /MyChron/.test(c.shapeNote || '');
  const dist = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lon - b.lon) * 111320 * Math.cos(a.lat * Math.PI / 180));
  for (const c of db.circuits.slice()) {
    if (!isMc(c) || !db.circuits.includes(c)) continue;
    const base = (c.name.match(/^(.*\S) \d+$/) || [])[1];
    const into = db.circuits.find(o => o.name === base) || db.circuits.slice(0, db.circuits.indexOf(c)).find(o => dist(o, c) < 1000);
    if (!into) continue;
    into.sessions = [...(into.sessions || []), ...(c.sessions || [])]; into.rivals = [...(into.rivals || []), ...(c.rivals || [])];
    for (const r of st.runs) if (r.circuit === c.name) r.circuit = into.name;
    db.circuits.splice(db.circuits.indexOf(c), 1); ch = true;
  }
  // Michal 20.12.: „AMZS Center“ a „AMZS Center Ptuj“ (starý premenovaný názov) sa ukázali ako 2 okruhy.
  // Ten istý okruh = to isté miesto (do 1,5 km) a jeden názov začína druhým. Spojí sa pod názov z MyChronu (kratší), nič sa nestratí.
  const nm = x => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim(), sameName = (a, b) => { a = nm(a); b = nm(b); return a && b && (a === b || a.startsWith(b + ' ') || b.startsWith(a + ' ')); };
  // Michal 20.12.: varianty trate na tom istom mieste (Třinec S / technická, Slovakia Ring) ostávajú zvlášť → spojiť len pri rovnakej dĺžke kola (±3 %)
  const shapeLen = sh => { let L = 0; for (let i = 1; i < (sh || []).length; i++) L += dist({ lat: sh[i - 1][0], lon: sh[i - 1][1] }, { lat: sh[i][0], lon: sh[i][1] }); return sh && sh.length > 20 ? L + dist({ lat: sh[sh.length - 1][0], lon: sh[sh.length - 1][1] }, { lat: sh[0][0], lon: sh[0][1] }) : 0; };
  const lenOf = n => { const ls = st.runs.filter(r => r.circuit === n).flatMap(r => r.laps.map(l => l.len)).filter(x => x > 0).sort((x, y) => x - y); if (ls.length) return ls[ls.length >> 1]; const c = db.circuits.find(x => x.name === n); return c ? shapeLen(c.shape) : 0; };
  const sameTrack = (a, b) => { const x = lenOf(a), y = lenOf(b); return x > 0 && y > 0 && Math.abs(x - y) / Math.max(x, y) < 0.03; };
  for (const c of db.circuits.slice()) {
    if (!db.circuits.includes(c) || c.lat == null) continue;
    const o = db.circuits.find(x => x !== c && x.lat != null && sameName(x.name, c.name) && dist(x, c) < 1500 && sameTrack(x.name, c.name)); if (!o) continue;
    const [into, from] = nm(o.name).length <= nm(c.name).length ? [o, c] : [c, o];
    into.sessions = [...(into.sessions || []), ...(from.sessions || [])]; into.rivals = [...(into.rivals || []), ...(from.rivals || [])];
    if ((from.results || []).length) into.results = [...(into.results || []), ...from.results];
    into.pbs = into.pbs || {}; for (const k of Object.keys(from.pbs || {})) if (!into.pbs[k] || (from.pbs[k] && from.pbs[k].t < into.pbs[k].t)) into.pbs[k] = from.pbs[k];
    if (!into.own && from.own) into.own = from.own; if (!into.cc && from.cc) into.cc = from.cc;
    for (const r of st.runs) if (r.circuit === from.name) r.circuit = into.name;
    if (db.current === from.id) db.current = into.id;
    db.circuits.splice(db.circuits.indexOf(from), 1); ch = true;
  }
  { // výjazd MyChronu s názvom okruhu, ktorý v denníku nie je → k okruhu na tom istom mieste s podobným názvom
    const names = new Set(db.circuits.map(c => c.name));
    for (const r of st.runs) {
      if (names.has(r.circuit)) continue; const p = r.shape && r.shape[0]; if (!p) continue;
      const c = db.circuits.find(x => x.lat != null && sameName(x.name, r.circuit) && dist(x, { lat: p[0], lon: p[1] }) < 1500 && sameTrack(x.name, r.circuit));
      if (c) { r.circuit = c.name; ch = true; }
    }
  }
  for (const c of db.circuits.slice()) if (isMc(c) && !(c.sessions || []).length && !(c.rivals || []).length && !st.runs.some(r => r.circuit === c.name)) { db.circuits.splice(db.circuits.indexOf(c), 1); ch = true; }
  if (ch) { const keys = new Set(st.runs.flatMap(r => r.laps.map(l => r.id + '#' + l.n))); st.pick = (st.pick || []).filter(k => keys.has(k)); save(); RD.save(); }
}
// ---------- priečinok MyChronu: vyberie sa raz, potom „Načítať nové“ nahrá všetko nové ----------
const idb = (mode, fn) => new Promise((res, rej) => { const o = indexedDB.open('racing', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onerror = () => rej(o.error);
  o.onsuccess = () => { const t = o.result.transaction('kv', mode), r = fn(t.objectStore('kv')); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }; });
const ready = (async () => {
  let ls = null; try { ls = JSON.parse(localStorage.getItem(KEY)); } catch (e) {}
  let saved = null; try { saved = await idb('readonly', s => s.get('mc')); } catch (e) {}
  st = ls && Array.isArray(ls.runs) ? ls : saved; fix(); loaded = true;
  if (ls) { try { await flush(); localStorage.removeItem(KEY); } catch (e) {} }
})();
window.MCDATA = { ready, get: () => st, put: async (o, re) => { await ready; st = o; fix(); await flush(); if (re) render(); } };
async function scanDir(pick) {
  await ready;
  let h = null;
  try { h = pick ? null : await idb('readonly', s => s.get('dir')); } catch (e) {}
  if (!h) { h = await window.showDirectoryPicker({ id: 'mychron', mode: 'read' }); try { await idb('readwrite', s => s.put(h, 'dir')); } catch (e) {} }
  if ((await h.queryPermission({ mode: 'read' })) !== 'granted' && (await h.requestPermission({ mode: 'read' })) !== 'granted') { note('Bez povolenia sa priečinok nedá prečítať.'); return; }
  note('Hľadám nové výjazdy v priečinku ' + h.name + ' …');
  const seen = new Set(st.seen || []), found = [], noLine = new Set(st.runs.filter(r => r.file && !r.laps.every(l => l.p)).map(r => r.file)), have = new Set(st.runs.map(r => r.file)), sk = st.skip || {};
  const walk = async (d, path, depth) => { for await (const [n, e] of d.entries()) {
    if (e.kind === 'directory' && depth < 5) await walk(e, path + n + '/', depth + 1);
    else if (e.kind === 'file' && /\.xrk$/i.test(n) && (!seen.has(path + n) || noLine.has(n) || (!have.has(n) && !sk[n]))) found.push({ key: path + n, e });
  } };
  await walk(h, '', 0);
  if (!found.length) { note(`Žiadne nové výjazdy. (Priečinok: ${h.name})`); return; }
  found.sort((a, b) => a.key < b.key ? 1 : -1); // najnovšie dátumy prvé
  const batch = found.slice(0, 40), files = [];
  for (const x of batch) { try { files.push(await x.e.getFile()); } catch (e) {} }
  await addFiles(files, true);
  st.seen = [...new Set([...seen, ...batch.map(x => x.key)])]; save();
  if (found.length > batch.length) note(($('mcNote').textContent || '') + ` Ďalších ${found.length - batch.length} starších súborov čaká – klikni znova na „Načítať nové z MyChronu“.`);
}

// ---------- pomocné ----------
function allLaps() {
  const out = [];
  st.runs.forEach((run, ri) => run.cls === CLS() && run.laps.forEach(l => out.push({ key: run.id + '#' + l.n, run, ri, lap: l })));
  return out;
}
const tAt = (L, k) => k >= NP ? L.dur / 1000 : L.t[k];
function smooth(a, w = 3) { const n = a.length; return a.map((_, i) => { let s = 0; for (let j = i - w; j <= i + w; j++) s += a[Math.max(0, Math.min(n - 1, j))]; return s / (2 * w + 1); }); }

function brakeIdx(L, a, kmin) { // začiatok brzdenia: posledné miesto pred zákrutou, kde je ešte plná rýchlosť
  const v = smooth(L.v, 2); let top = a;
  for (let k = a; k <= kmin; k++) if (v[k] > v[top]) top = k;
  let k = top; while (k < kmin && v[k + 1] >= v[top] - 1) k++;
  // Michal 19.12.: ubratie plynu presnejšie z otáčok – po zatvorení plynu otáčky hneď klesnú (GPS rýchlosť reaguje neskôr).
  // Posledné maximum otáčok najviac ~12 m pred týmto bodom, ak potom otáčky klesnú o ≥3 % (a ostanú dole aj v pôvodnom bode – nie hrbolček) bez preradenia a rýchlosť už nerastie.
  if (L.r && L.g) { const lim = Math.max(a, k - Math.max(3, Math.round(12 / ((L.len || 1000) / NP))));
    for (let j = k; j >= lim; j--) { const j3 = Math.min(NP - 1, j + 3);
      if (L.r[j] >= L.r[j - 1] && L.r[j3] <= L.r[j] * 0.97 && L.r[Math.max(j3, k)] <= L.r[j] * 0.97 && L.g[j3] === L.g[j] && L.v[j3] <= L.v[j] + 1) { k = Math.min(k, j); break; } } }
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
function decel(L) { // spomalenie v g (kladné = spomaľuje), uložené pri kole
  if (L._g) return L._g;
  const v = smooth(L.v, 2), n = v.length, g = new Array(n).fill(0);
  for (let k = 0; k < n; k++) { const a = Math.max(0, k - 2), b = Math.min(n - 1, k + 2), dt = tAt(L, b) - tAt(L, a); g[k] = dt > 0 ? -(v[b] - v[a]) / 3.6 / dt / 9.81 : 0; }
  Object.defineProperty(L, '_g', { value: g, enumerable: false }); return g;
}
// VZOR „len ubral plyn“ (Michal 19.12., zmerané na 8 tratiach, ~9 000 bodov zákrut bez brzdy): Ohvale 110 po ubratí plynu spomaľuje
// 0,2–0,3 g (medián), krátko až 0,37 g – takmer nezávisle od rýchlosti (30–80 km/h), mierne viac pri vyšších otáčkach (brzdí motor):
// 4–6 tis. ot. 0,21 g · 6–8 tis. 0,25 g · 8–12 tis. 0,28 g; priemer celej zákruty bez brzdy max ~0,32 g.
// Brzda = PRIEMERNÉ spomalenie od ubratia plynu po vrchol nad týmto vzorom: BRK(otáčky pri ubratí).
const BRK = r => r < 6000 ? 0.30 : r < 8000 ? 0.33 : 0.36;
function stats(L, a, b, ap, from, brk) {
  const e = Math.min(b, NP) - 1; let vmin = 1e9, kmin = a, rmax = 0, vmax = 0;
  // vrchol zákruty: najnižšia rýchlosť blízko známeho vrcholu (±15 m); bez neho najnižšia v celom úseku.
  // (pri rýchlej zákrute bez spomalenia by najnižšia rýchlosť v úseku bola na jeho začiatku – to nie je zákruta)
  const w = ap != null ? Math.max(3, Math.round(15 / ((L.len || 1000) / NP))) : 0, a2 = ap != null ? Math.max(a, ap - w) : a, e2 = ap != null ? Math.min(e, ap + w) : e;
  for (let k = a; k <= e; k++) rmax = Math.max(rmax, L.r[k]);
  for (let k = a2; k <= e2; k++) if (L.v[k] < vmin) { vmin = L.v[k]; kmin = k; }
  // brzdenie môže začať ešte pred hranicou úseku (zákruty blízko seba) – hľadá sa od vrcholu predošlej zákruty
  const f0 = from != null && from < a ? from : a, kb = brakeIdx(L, f0, kmin);
  for (let k = f0; k <= kb; k++) vmax = Math.max(vmax, L.v[k]);
  // bez snímača brzdy: spomalenie z GPS. Ubratý plyn ~0,1–0,3 g, brzda ~0,4 g a viac.
  // Overené 19.12. na 6 okruhoch: Ohvale brzdí väčšinou 0,25–0,45 g (max ~0,65), samotné ubratie plynu (odstredivá spojka, odpor vzduchu) ~0,1–0,15 g.
  // brzda = spomalenie aspoň 0,2 g a aspoň 50 % najprudšieho v zákrute; pod 0,2 g nebrzdil (len ubral plyn); pustil brzdu = spomalenie kleslo pod 0,15 g
  const G = decel(L); let gp = 0; for (let k = kb; k <= kmin; k++) gp = Math.max(gp, G[k]);
  // Michal 19.12. (DlhaK): na rýchlejšom nájazde samotné ubratie plynu (motor + vzduch + náklon) spomalí aj na 0,3–0,4 g na chvíľu.
  // Rozhoduje PRIEMERNÉ spomalenie od ubratia plynu po vrchol: brzda ≥0,36 g (DlhaK 1,2,4,9: 0,41–0,49), len ubral plyn 0,20–0,33 (3,6,11).
  const dist = Math.max(1, (kmin - kb) * (L.len || 1000) / NP), ga = ((L.v[kb] / 3.6) ** 2 - (vmin / 3.6) ** 2) / (2 * 9.81 * dist);
  const nob = gp < 0.2 || (brk === undefined ? ga < BRK(L.r[kb]) : !brk), th = Math.max(0.3, gp * 0.5);
  let kB = kb; if (!nob) { while (kB < kmin && G[kB] < th) kB++; } if (kB >= kmin) kB = kb;
  let kR = kmin; if (!nob) { while (kR > kB && G[kR] < 0.25) kR--; } else kR = kb;
  return { t: tAt(L, b) - tAt(L, a), vmin, kmin, rmax, vmax, kb, kB, kR, nob, gp, ga, gx: ga - BRK(L.r[kb]), flat: gp < 0.1, kx: Math.min(kmin + 15, e), coastT: tAt(L, kB) - tAt(L, kb), gmin: L.g[kmin], dn: downs(L, a, b) };
}



// ---------- stopa: poloha každého bodu kola (kompaktne, v milióntinách stupňa od začiatku výjazdu) ----------
function setPos(run, L, d) {
  if (!run.o) run.o = [+d.lat[0].toFixed(4), +d.lon[0].toFixed(4)];
  const p = []; for (let k = 0; k < d.lat.length; k++) p.push(Math.round((d.lat[k] - run.o[0]) * 1e6), Math.round((d.lon[k] - run.o[1]) * 1e6));
  L.p = p;
}
function xy(run, L) { // body kola v metroch (x = východ, y = sever); null ak stopa chýba
  if (!L.p || !run.o) return null;
  if (L._xy) return L._xy;
  const c = Math.cos(run.o[0] * Math.PI / 180), out = [];
  for (let k = 0; k < L.p.length; k += 2) out.push([(run.o[1] + L.p[k + 1] / 1e6) * 111320 * c, (run.o[0] + L.p[k] / 1e6) * 111320]);
  Object.defineProperty(L, '_xy', { value: out, enumerable: false }); return out;
}
function gateK(P, G, k0) { // kde kolo prejde bránou G (najbližší bod k miestu G, okolo indexu k0), s desatinami
  let bi = -1, bd = 1e18; const n = P.length;
  for (let j = k0 - 45; j <= k0 + 45; j++) { const q = P[(j + n) % n], dd = (q[0] - G[0]) ** 2 + (q[1] - G[1]) ** 2; if (dd < bd) { bd = dd; bi = j; } }
  const A = P[(bi + n) % n], B = P[(bi + 1 + n) % n], vx = B[0] - A[0], vy = B[1] - A[1], L2 = vx * vx + vy * vy || 1;
  let f = ((G[0] - A[0]) * vx + (G[1] - A[1]) * vy) / L2;
  if (f < 0) { const C = P[(bi - 1 + n) % n], wx = A[0] - C[0], wy = A[1] - C[1]; f = ((G[0] - C[0]) * wx + (G[1] - C[1]) * wy) / (wx * wx + wy * wy || 1) - 1; }
  return bi + Math.max(-1, Math.min(1, f));
}
function segLens(D, run, L) { // dĺžka stopy v každom úseku (m), brány podľa zeleného kola
  const P = xy(run, L), R = D.refXY; if (!P || !R) return null;
  // GPS medzi výjazdmi môže byť celé posunuté o pár metrov – posun sa odčíta (priemerný rozdiel bodov kola)
  let ox = 0, oy = 0; for (let k = 0; k < NP; k++) { ox += P[k][0] - R[k][0]; oy += P[k][1] - R[k][1]; } ox /= NP; oy /= NP;
  const ks = D.segs.map(([a]) => a === 0 ? 0 : gateK(P, [R[a][0] + ox, R[a][1] + oy], a));
  ks.push(NP);
  return D.segs.map((_, i) => (ks[i + 1] - ks[i]) * L.len / NP);
}
// ---------- vybrané kolá na porovnanie (podľa času: zelené, modré, oranžové, najpomalšie červené) ----------
let edit = false, cur = null;
const kc = i => `k${i}`;
const chip = i => `<span class="lc ${kc(i)}"><i></i>${LN[i]}</span>`;
const bestLap = run => run.laps.filter(l => l.sel).reduce((x, l) => !x || l.dur < x.dur ? l : x, null);

// okruh výjazdu: najbližší okruh z hlavnej aplikácie (do 3 km)
function circuitOf(run) {
  let db = window.RD && RD.db; if (!db) try { db = JSON.parse(localStorage.getItem('racing.v1')); } catch (e) {}
  const p = run.shape && run.shape[0]; if (!p) return 'Neznámy okruh';
  let best = null, bd = 1500;
  for (const c of (db && db.circuits) || [{ name: 'Slovakia Karting Center', lat: 48.0494, lon: 17.5684 }]) {
    const d = Math.hypot((c.lat - p[0]) * 111320, (c.lon - p[1]) * 111320 * Math.cos(p[0] * Math.PI / 180));
    if (d < bd) { bd = d; best = c.name; }
  }
  return best || 'Neznámy okruh';
}

// nový okruh z GPS MyChronu: názov z mapy (OpenStreetMap), inak z názvu súboru
async function newCircuit(run, fname) {
  const db = RD.db, p = run.shape[0];
  let name = '';
  try {
    const q = `[out:json][timeout:15];(way["highway"="raceway"](around:2500,${p[0]},${p[1]});way["sport"="karting"](around:2500,${p[0]},${p[1]});way["sport"="motor"](around:2500,${p[0]},${p[1]});way["leisure"="track"]["sport"~"karting|motor"](around:2500,${p[0]},${p[1]}););out tags;`;
    const j = await (await fetch('https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(q))).json();
    const e = j.elements.find(e => e.tags && e.tags.name); if (e) name = e.tags.name;
  } catch (e) {}
  if (!name) { const seg = String(fname).replace(/\.xrk$/i, '').split('_').map(x => x.trim()).filter(Boolean); name = seg.length >= 3 ? seg[2] : 'Okruh ' + skDate(run.date); }
  if (db.circuits.some(c => c.name === name)) return name; // rovnaký názov = ten istý okruh
  const n = name;
  db.circuits.push({ id: 'c' + Date.now() + Math.floor(Math.random() * 1000), name: n, lat: p[0], lon: p[1], radius: 1500, pb: null, goal: null, pbs: {}, goals: {}, shape: run.shape, shapeNote: 'presný tvar z GPS MyChronu (' + skDate(run.date) + ')', sessions: [], rivals: [] });
  RD.save();
  return n;
}
// okruh bez mapky (vytvorený ručne): tvar trate a miesto z GPS MyChronu, ak to pri vytvorení nevypol (Michal 20.12.)
function fillShape(run) {
  const c = RD.db && RD.db.circuits.find(c => c.name === run.circuit); if (!c || !run.shape || run.shape.length < 3) return;
  let ch = false;
  if (!c.lat) { c.lat = run.shape[0][0]; c.lon = run.shape[0][1]; delete c.nogps; ch = true; }
  if ((!c.shape || c.shape.length < 3) && !c.noShape) { c.shape = run.shape; c.shapeNote = 'presný tvar z GPS záznamu (' + skDate(run.date) + ')'; ch = true; }
  if (ch) RD.save();
}
// spojenie so stopnutým výjazdom (rovnaký deň, čas do 20 min): prevezme typ, rozety a gumy
function linkStopky(run) {
  let db = window.RD && RD.db; if (!db) try { db = JSON.parse(localStorage.getItem('racing.v1')); } catch (e) {}
  const c = db && (db.circuits || []).find(c => c.name === run.circuit); if (!c) return;
  const [y, mo, d] = run.date.split('-').map(Number), tm = run.time.split(':').map(Number), t0 = tm[0] * 60 + tm[1];
  let best = null, bd = 21;
  for (const s of c.sessions || []) {
    if (s.src || (s.cls || '110') !== run.cls) continue;
    const m = String(s.date).match(/(\d+)\.\s*(\d+)\.\s*(\d{4})/), tt = String(s.time || '').match(/(\d+):(\d+)/);
    if (!m || !tt || +m[1] !== d || +m[2] !== mo || +m[3] !== y) continue;
    const diff = Math.abs(+tt[1] * 60 + +tt[2] - t0); if (diff < bd) { bd = diff; best = s; }
  }
  const laps = run.laps.filter(l => l.sel).map(l => Math.round(l.dur) / 1000);
  if (best) {
    run.link = best.time;
    run.type = best.type === 'Kvalifikácia' ? 'Kvalifikácia' : /pretek/i.test(best.type || '') ? 'Preteky' : 'Tréning';
    if (best.front) run.front = best.front; if (best.rear) run.rear = best.rear;
    if (best.tyre === 'mokré' || best.tyre === 'suché') run.tyre = best.tyre;
    if (best.brand) run.brand = best.brand;
    // v histórii platia presné časy z MyChronu
    if (laps.length) { best.stopky = best.stopky || best.laps; best.laps = laps; best.mc = run.id; }
  } else if (laps.length && !c.sessions.some(s => s.mc === run.id || (s.src && (s.cls || '110') === run.cls && sortKey(s) === `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')} ${run.time}`))) {
    c.sessions.push({ date: `${d}. ${mo}. ${y}`, time: run.time, type: run.type + ' (MyChron)', cls: run.cls, laps, front: run.front, rear: run.rear, tyre: run.tyre, mc: run.id, note: 'z MyChronu' });
    c.sessions.sort((a, b) => sortKey(a) < sortKey(b) ? -1 : 1);
  }
  const bl = laps.length ? Math.min(...laps) : null;
  c.pbs = c.pbs || {}; const pb = c.pbs[run.cls];
  if (bl && (!pb || bl < pb.t)) c.pbs[run.cls] = { t: bl, note: 'MyChron, ' + `${d}. ${mo}. ${y}` };
  if (window.RD) RD.save(); else try { localStorage.setItem('racing.v1', JSON.stringify(db)); } catch (e) {}
}
function sortKey(s) { const m = String(s.date).match(/(\d+)\.\s*(\d+)\.\s*(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')} ${s.time || ''}` : ''; }
function defaults(list) { // len pri úplne prvom otvorení: najrýchlejšie kolo každého výjazdu posledného dňa
  const rs = clsRuns(), last = rs.length ? rs[rs.length - 1].date : null;
  return rs.filter(r => r.date === last).map(r => { const l = bestLap(r); return l && list.find(o => o.run === r && o.lap === l); }).filter(Boolean).sort((a, b) => a.lap.dur - b.lap.dur).slice(0, 4).map(o => o.key);
}
function picks() {
  const list = allLaps(), by = Object.fromEntries(list.map(o => [o.key, o]));
  // každá motorka má vlastný výber kôl a sektory
  if (st.pickCls !== CLS()) { st.pickBy = st.pickBy || {}; if (st.pickCls) st.pickBy[st.pickCls] = { pick: st.pick, sectors: st.sectors }; const o = st.pickBy[CLS()] || {}; st.pick = o.pick; st.sectors = o.sectors || null; st.pickCls = CLS(); }
  if (!Array.isArray(st.pick)) st.pick = defaults(list);
  st.pick = st.pick.filter((k, i) => by[k] && st.pick.indexOf(k) === i).slice(0, 4).sort((a, b) => by[a].lap.dur - by[b].lap.dur);
  return { list, laps: st.pick.map((k, i) => ({ ...by[k], i: slot(i, st.pick.length) })) };
}

function renderPick(P) {
  const { laps } = P;
  $('mcPick').innerHTML = `<h2>Porovnávané kolá</h2>
    ${laps.length ? `<div class="picks pkc">${laps.map(o => `<div class="pk ${kc(o.i)}"><b class="pkn"><i></i><span class="pkbig">${fT(o.lap.dur / 1000)}</span></b>
      <span class="pkt"><span style="white-space:nowrap">${esc(skDate(o.run.date))} ${esc((o.run.time || '').slice(0, 5))}</span><br>${o.lap.n}. kolo${o.lap.dur > Math.min(...laps.map(q => q.lap.dur)) * 1.25 ? '<br><b class="pkw">⚠ asi kolo z boxov – rozbor nesedí</b>' : ''}</span>
      <span class="pkq"><button class="pkdel" data-k="${esc(o.key)}" aria-label="Vyhodiť ${LN[o.i]} kolo">✕</button></span></div>`).join('')}</div>` : ''}
    ${laps.length < 4 ? '<button id="pkAdd" class="main">＋ Pridať kolo z Denníka</button>' : ''}
    <details class="info"><summary>ⓘ Ako to funguje</summary><p>${laps.length < 4 ? 'V Denníku ťukni na čas kola z MyChronu. Ťuknutím znova ho vyhodíš.' : 'Porovnávaš 4 kolá, viac sa nedá. Ak chceš iné, jedno vyhoď (✕).'} Farby idú podľa času: najrýchlejšie zelené, potom modré, oranžové a najpomalšie vždy červené. Všetko sa porovnáva so zeleným kolom.</p></details>`;
}

// ---------- automatické zákruty okruhu (ak nie sú pevne zadané) ----------
// Z kôl rovnakej trate (rovnaká dĺžka ±4 %, stopa do 12 m od referenčného kola), max. 30 najrýchlejších, bez kôl s rušeným GPS.
// Výsledok: vrcholy zákrut ako diel kola (0–1). Uloží sa v pamäti, kým nepribudnú nové výjazdy.
const cornerCache = {};
function autoCorners(ref) {
  const R = xy(ref.run, ref.lap); if (!R) return null;
  const key = `${ref.run.circuit}|${Math.round(ref.lap.len / 15)}|${st.runs.length}`;
  if (cornerCache[key] !== undefined) return cornerCache[key];
  let same = [];
  for (const run of st.runs) if (run.circuit === ref.run.circuit) for (const l of run.laps) {
    if (l.sel === false || Math.abs(l.len / ref.lap.len - 1) > 0.04) continue;
    const Q = xy(run, l); if (!Q || Q.length !== R.length) continue;
    let ox = 0, oy = 0; for (let k = 0; k < NP; k++) { ox += Q[k][0] - R[k][0]; oy += Q[k][1] - R[k][1]; } ox /= NP; oy /= NP;
    let d = 0; for (let k = 0; k < NP; k++) d += Math.hypot(Q[k][0] - ox - R[k][0], Q[k][1] - oy - R[k][1]);
    if (d / NP < 12) same.push({ v: l.v, P: Q.map(q => [q[0] - ox, q[1] - oy]), len: l.len, dur: l.dur, ts: MC.turnSum(Q) });
  }
  if (!same.length) same.push({ v: ref.lap.v, P: R, len: ref.lap.len, dur: ref.lap.dur, ts: 0 });
  const med = same.map(o => o.ts).sort((a, b) => a - b)[same.length >> 1];
  same = same.filter(o => o.ts <= med * 1.25).sort((a, b) => a.dur - b.dur).slice(0, 30);
  const C = MC.corners(MC.avgLaps(same));
  return (cornerCache[key] = C.length >= 2 ? C.map(c => c.k / NP) : null);
}

// ---------- plný plyn (Michal 19.12.: dôležité nie je, či plachtil alebo jemne brzdil, ale kde NEŠIEL NAPLNO) ----------
// Pre každý stupeň a rýchlosť sa z kôl na okruhu zistí, ako motorka zrýchľuje naplno (90. percentil). Kde zrýchľuje menej
// ako polovicou toho (a nebrzdí), nemal plný plyn. Sleduje sa výjazd: od 3 m za najpomalším miestom zákruty po ubratie plynu pred ďalšou zákrutou.
const envCache = {};
function accelOf(L) { const n = L.v.length, a = new Array(n).fill(0); for (let k = 0; k < n; k++) { const p = Math.max(0, k - 2), q = Math.min(n - 1, k + 2), dt = tAt(L, q) - tAt(L, p); a[k] = dt > 0 ? (L.v[q] - L.v[p]) / 3.6 / dt / 9.81 : 0; } return a; }
function envelope(run) {
  const key = `${run.circuit}|${run.cls}|${st.runs.length}`; if (envCache[key]) return envCache[key];
  const B = {};
  for (const r of st.runs) if (r.circuit === run.circuit && r.cls === run.cls) for (const L of r.laps) { if (L.sel === false || !L.g) continue; const a = accelOf(L);
    for (let k = 0; k < L.v.length; k++) if (a[k] > 0) { const q = L.g[k] + '_' + Math.round(L.v[k] / 3); (B[q] = B[q] || []).push(a[k]); } }
  const E = {}; for (const q in B) { const x = B[q].sort((u, v) => u - v); if (x.length >= 8) E[q] = x[Math.floor(x.length * 0.9)]; }
  return (envCache[key] = E);
}
// obálka podľa MIESTA na trati (Michal 19.12. Aprilia: štartová rovinka do kopca – naplno, ale zrýchľuje menej):
// 90. percentil zrýchlenia v tom istom mieste (±2 body) zo všetkých kôl trate s podobnou dĺžkou → kopec, vietor aj povrch sú v nej
const locCache = {};
function locEnvelope(run, L) {
  const key = `${run.circuit}|${run.cls}|${st.runs.length}|${Math.round((L.len || 0) / 30)}`; if (locCache[key]) return locCache[key];
  const A = []; for (const r of st.runs) if (r.circuit === run.circuit && r.cls === run.cls) for (const M of r.laps) if (M.sel !== false && M.v && Math.abs((M.len || 0) - (L.len || 0)) < (L.len || 1) * 0.05) A.push(accelOf(M));
  const n = L.v.length, out = new Array(n).fill(null);
  if (A.length >= 5) for (let k = 0; k < n; k++) { const x = []; for (const a of A) for (let j = Math.max(0, k - 2); j <= Math.min(n - 1, k + 2); j++) if (a[j] != null) x.push(a[j]); x.sort((u, v) => u - v); out[k] = x[Math.floor(x.length * 0.9)]; }
  return (locCache[key] = out);
}
// zrýchlenie pre „plyn / nie naplno“ (Michal 19.12. Aprilia: rovinka blikala zelená/svetlomodrá): GPS zrýchlenie vyhladené na ±2 body
// a k tomu zrýchlenie z rastu otáčok na tom istom stupni (≥7000 ot., spojka zopnutá) – berie sa väčšie; samotné GPS na rovinke kolíše 0,03–0,2 g
function accelBest(L) { const a = accelOf(L), n = a.length, out = new Array(n);
  for (let k = 0; k < n; k++) { let s = 0, c = 0; for (let j = Math.max(0, k - 2); j <= Math.min(n - 1, k + 2); j++) { s += a[j]; c++; } let x = s / c;
    const p = Math.max(0, k - 3), q = Math.min(n - 1, k + 3);
    if (L.g && L.r && L.g[p] === L.g[k] && L.g[q] === L.g[k] && L.r[p] >= 7000) { const dt = tAt(L, q) - tAt(L, p); if (dt > 0) x = Math.max(x, (L.r[q] / L.r[p] - 1) * (L.v[k] / 3.6) / dt / 9.81); }
    out[k] = x; } return out; }
function partThrottle(run, L) { const E = envelope(run), EL = locEnvelope(run, L), a = accelBest(L);
  return L.v.map((v, k) => { let e = E[L.g[k] + '_' + Math.round(v / 3)]; if (e && EL[k] != null) e = Math.min(e, EL[k]); return e && e >= 0.08 && a[k] > -0.2 && a[k] < 0.5 * e ? 1 : 0; }); }
// fáza v každom bode kola: 0 = plyn (zrýchľuje), 1 = nezrýchľuje (plachtí / drží / jemne uberá), 2 = brzdí (≥0,2 g)
// Michal 19.12.: odtiene zelenej = plyn, odtiene červenej = brzda: 0 plný plyn, 1 nezrýchľuje, 2 silná brzda, 3 obmedzovač, 4 zrýchľuje ale nie naplno, 5 jemná brzda / silné brzdenie motorom
const PHC = ['#16803c', '#4fc3f7', '#8b1a2b', '#ff00d4', '#9be07f', '#f08080'];
const BRK_STRONG = 0.40; // priemer spomalenia od ubratia plynu po vrchol: DlhaK silné brzdy 1,2,4,9 = 0,41–0,49 g, DlhaK 5 = 0,35–0,43, Panov vracák 0,31–0,35
// obmedzovač (Michal 19.12.: zvýrazniť kriklavou farbou, aby sa dalo dávať pozor): strop otáčok motorky = 95. percentil maxím kôl
// tej istej motorky zo všetkých okruhov (Ohvale 110 ≈ 11 400 ot., 1408 kôl: 106 kôl 11 400–11 500, nad 11 500 len 6); obmedzovač = do 200 ot. pod stropom
const limCache = {};
function limCap(cls) { const key = `${cls}|${st.runs.length}`; if (key in limCache) return limCache[key];
  const m = []; for (const r of st.runs) if (r.cls === cls) for (const L of r.laps) if (L.r && L.r.length) { let x = 0; for (const y of L.r) if (y > x) x = y; if (x > 3000) m.push(x); }
  m.sort((u, v) => u - v); return (limCache[key] = m.length >= 20 ? m[Math.floor(m.length * 0.95)] : null); }
function phases(o) { const L = o.lap, a = accelOf(L), ab = accelBest(L), p = partThrottle(o.run, L), n = L.v.length;
  const EL = locEnvelope(o.run, L), rmx = Math.max(...L.r);
  // obmedzovač (Michal 19.12. Aprilia medzi 7 a 8): otáčky pri maxime kola skáču a GPS ukáže krátko 0 g – plyn je otvorený
  const lim = k => { for (let j = Math.max(0, k - 4); j <= Math.min(n - 1, k + 4); j++) if (L.r[j] >= 0.95 * rmx) return true; return false; };
  // plyn = zrýchľuje (≥0,03 g, alebo do kopca / na konci rovinky aspoň polovicu toho, čo na tom mieste v najlepších kolách),
  // alebo drží vysoké otáčky bez spomaľovania (koniec rovinky pri obmedzovači)
  const gas = (x, k) => (x >= 0.03 || (x > 0.005 && EL[k] != null && x >= 0.5 * EL[k])) || (a[k] > -0.15 && lim(k)); // zrýchľuje (naplno alebo nie)
  const ph = a.map((x, k) => x <= -0.3 ? 2 : gas(ab[k], k) ? 0 : 1); // pod 0,3 g to môže byť aj samotné ubratie plynu (vzor BRK)
  // zákruta, kde len ubral plyn (priemer < BRK), je celá svetlomodrá – nie bordová (Michal 19.12. DlhaK 3, 5, 6, 11)
  // brzdová zákruta: brzda je jeden súvislý úsek od začiatku brzdenia po pustenie brzdy (Michal 19.12. Aprilia 1: „brzda, uber, brzda“ – GPS šum)
  for (const s of o.s || []) {
    if (s.nob) { for (let k = s.kb; k <= s.kmin; k++) if (ph[k] === 2) ph[k] = 1; }
    else for (let k = s.kB; k <= s.kR; k++) ph[k] = 2;
  }
  const out = ph.map((_, k) => { const w = []; for (let j = k - 2; j <= k + 2; j++) w.push(ph[Math.max(0, Math.min(n - 1, j))]); w.sort(); return w[2]; });
  // zrýchľuje, ale nie naplno (pod 50 % obálky) – väčšina z 5 bodov, aby rovinka neblikala; pri obmedzovači vždy naplno
  for (let k = 0; k < n; k++) if (out[k] === 0 && !(a[k] > -0.15 && lim(k))) { let c = 0, m = 0; for (let j = Math.max(0, k - 2); j <= Math.min(n - 1, k + 2); j++) { m++; c += p[j]; } if (c * 2 > m) out[k] = 4; }
  // brzdová zákruta s priemerom pod 0,40 g = jemná brzda (alebo silné brzdenie motorom pri vysokých otáčkach a krátkom prevode – Michal 19.12.)
  for (const s of o.s || []) if (!s.nob && s.ga < BRK_STRONG) for (let k = s.kB; k <= s.kR; k++) if (out[k] === 2) out[k] = 5;
  const cap = limCap(o.run.cls); if (cap) { let last = -99; // obmedzovač navrch (aj krátky dotyk); medzera do 6 bodov medzi dotykmi = skákanie na obmedzovači
    for (let k = 0; k < n; k++) if (L.r[k] >= cap - 200 && out[k] !== 2) { if (k - last <= 6) for (let j = last + 1; j < k; j++) if (out[j] !== 2) out[j] = 3; out[k] = 3; last = k; } }
  return out; }
function exitStats(D, o) { // Michal 19.12.: na výjazde plyn otvára postupne (motorka je naklonená) – to nie je chyba.
  // Meria sa: s.fm = koľko metrov za vrcholom už ide naplno (zrýchľuje ≥50 % obálky aspoň 3 m), s.pm/s.pt = či potom ešte UBRAL plyn pred ďalšou zákrutou.
  const L = o.lap, p = partThrottle(o.run, L), a = accelOf(L), n = D.segs.length, A = D.apexK || o.s.map(q => q.kmin), d3 = Math.max(1, Math.round(3 / (L.len / NP))), mp = L.len / NP;
  const full = k => !p[k] && a[k] >= 0.03;
  o.s.forEach((s, i) => { const k0 = Math.max(A[i], s.kmin), k1 = i + 1 < n ? o.s[i + 1].kb : NP - 1; let kf = -1;
    for (let k = k0; k < k1 - d3 && k < NP - d3; k++) { let ok = true; for (let j = 0; j <= d3; j++) if (!full(k + j)) { ok = false; break; } if (ok) { kf = k; break; } }
    s.fm = kf < 0 ? null : Math.round((kf - k0) * mp);
    let c = 0, t = 0, f = -1, l = -1;
    if (kf >= 0) for (let k = kf + d3; k < k1 && k < NP; k++) if (p[k]) { c++; t += tAt(L, k + 1) - tAt(L, k); if (f < 0) f = k; l = k; }
    s.pm = Math.round(c * mp); s.pt = t; s.pk = [f, l]; });
}

// ---------- dáta pre záložky ----------
function data() {
  const P = picks(); if (P.laps.length < 1) return null;
  const ref = P.laps[0];
  const fixed = CORNERS[ref.run.circuit] || autoCorners(ref);
  let bounds = (st.sectors && st.sectors.length ? st.sectors : fixed ? [0, ...fixed.slice(1).map((c, i) => (c + fixed[i]) / 2)] : MC.autoSectors(ref.lap).map(k => k / NP)).map(f => Math.round(f * NP));
  bounds = [...new Set([0, ...bounds])].filter(k => k >= 0 && k < NP).sort((a, b) => a - b);
  const segs = bounds.map((k, i) => [k, i + 1 < bounds.length ? bounds[i + 1] : NP]);
  const apexK = fixed && !(st.sectors && st.sectors.length) && fixed.length === segs.length ? fixed.map(f => Math.round(f * NP)) : null; // vrcholy zákrut (SKC od Michala, inde automaticky) – čísla zákrut na mape
  const AP = i => apexK ? apexK[i] : null, FR = i => apexK && i ? apexK[i - 1] + 3 : null;
  for (const o of P.laps) o.s = segs.map(([a, b], i) => stats(o.lap, a, b, AP(i), FR(i)));
  // brzda / len ubral plyn sa určí pre zákrutu spoločne zo všetkých porovnávaných kôl (medián), aby mapa neblikala medzi kolami
  const isB = segs.map((_, i) => { const g = P.laps.map(o => o.s[i].gx).sort((x, y) => x - y), m = g.length ? (g.length % 2 ? g[g.length >> 1] : (g[g.length / 2 - 1] + g[g.length / 2]) / 2) : -1; return m >= 0; });
  for (const o of P.laps) o.s = segs.map(([a, b], i) => stats(o.lap, a, b, AP(i), FR(i), isB[i]));
  // vzorový prejazd zákruty = najrýchlejší čas celého úseku (vstup + stred + výjazd), nie najvyššia rýchlosť v strede
  // (Michal: rýchly nájazd s pomalým výjazdom nie je dobrý prejazd). Cieľ = rýchlosť v strede a na výjazde z toho prejazdu.
  const target = segs.map(() => ({ t: 1e9, v: 0, e: 0, w: '' }));
  for (const run of clsRuns().filter(r => r.circuit === ref.run.circuit)) for (const l of run.laps) if (l.sel)
    segs.forEach(([a, b], i) => { const x = stats(l, a, b, AP(i), FR(i)); if (x.t < target[i].t) target[i] = { t: x.t, v: x.vmin, e: l.v[x.kx], s: x, lap: l, run, w: `${skDate(run.date)} ${run.time}, ${l.n}. kolo` }; });
  const len = ref.lap.len, m = k => Math.round(k * len / NP);
  const D = { ...P, ref, segs, len, m, shape: ref.run.shape, target, refXY: xy(ref.run, ref.lap), apexK };
  for (const o of P.laps) { o.sl = segLens(D, o.run, o.lap); exitStats(D, o); }
  target.forEach((q, i) => { if (q.lap) { const sl = segLens(D, q.run, q.lap); q.len = sl ? sl[i] : null; } });
  D.hasLine = P.laps.every(o => o.sl);
  return D;
}

function render() {
  for (const r of st.runs) if (!r.cls) r.cls = '110';
  if (clsRuns().length) picks(); // zoradí porovnávané kolá podľa času (farby podľa poradia)
  const runs = clsRuns();
  $('mcCls').textContent = CLS(); $('anCls').textContent = CLS(); if (st.runs.length !== lastN) { lastN = st.runs.length; $('mcHelp').open = !lastN; }
  for (const r of st.runs) { if (!r.cls) r.cls = '110'; if (!r.circuit) r.circuit = circuitOf(r); if (!r.type) r.type = 'Tréning'; if (!r.tyre) r.tyre = 'suché'; }
  // nový výpočet stupňov (v2: odstredivá spojka, pevné kroky prevodovky) aj pre staršie nahraté výjazdy
  let regear = 0; for (const r of st.runs) if (r.gv !== 5 && r.laps && r.laps.length && r.laps[0].r) { r.peaks = MC.gears(r.laps); r.gv = 5; regear++; }
  if (regear) save();
  renderRuns();
  const none = !runs.length || !(st.pick || []).length;
  $('anEmpty').hidden = !none; $('mcPick').hidden = none;
  if (none) { $('mcTabs').hidden = true; for (const el of document.querySelectorAll('.mtab')) el.hidden = true; return; }
  cur = data();
  renderPick(cur || { laps: [] });
  $('mcTabs').hidden = !cur;
  for (const b of document.querySelectorAll('#mcTabs button')) b.classList.toggle('on', b.dataset.t === st.tab);
  for (const el of document.querySelectorAll('.mtab')) el.hidden = !cur || el.id !== 't-' + st.tab;
  if (!cur || $('p-mychron').hidden) return;
  ({ prevody: renderGears, brzdy: renderBrakes, zakruty: renderCorners, sektory: renderSectors, grafy: renderCharts })[st.tab](cur);
}

// okno po ťuknutí na kolo: Pridať do Analýzy / Vyhodiť / Zrušiť
let sel = null, added = false;
function sheet() {
  const el = $('dnkBar'); document.body.classList.toggle('sheeton', !!sel); if (!sel) { el.hidden = true; return; }
  const runs = st.runs.filter(r => r.id === sel.rid), run = runs.find(r => r.laps && r.laps[sel.li]) || runs[0], l = run && run.laps && run.laps[sel.li];
  // Michal 19.12.: na telefóne sa po ťuknutí na kolo „nestalo nič“ – namiesto ticha ukáž, čo chýba (fotka obrazovky pomôže nájsť chybu)
  if (!l) { el.hidden = false; el.innerHTML = `<span class="st">Toto kolo sa nedá otvoriť</span><span class="mute">Chýbajú dáta kola (výjazd ${esc(sel.rid)}, kolo č. ${sel.li + 1}, nájdených výjazdov: ${runs.length}${run ? ', kôl: ' + (run.laps ? run.laps.length : 0) : ''}). Pošli mi fotku tejto obrazovky.</span><div class="btns"><button data-a="close">Zavrieť</button></div>`; sel = null; return; }
  const k = run.id + '#' + l.n, inA = st.pick.includes(k), circ = x => (st.runs.find(r => r.id === x.split('#')[0]) || {}).circuit, other = st.pick.some(x => circ(x) !== run.circuit), np = st.pick.filter(x => circ(x) === run.circuit).length;
  el.hidden = false;
  el.innerHTML = added
    ? `<span class="st">✓ Pridané do Analýzy</span><span class="mute">V Analýze ${plural(np, 'je', 'sú', 'je')} ${np} ${plural(np, 'kolo', 'kolá', 'kôl')} na porovnanie (najviac 4).</span><div class="btns"><button class="main" data-a="open">Otvoriť Analýzu</button><button data-a="close">Pridať ďalšie</button></div>`
    : `<span class="st">${esc(skDate(run.date))} ${esc(run.time)} · ${l.n}. kolo · ${fT(l.dur / 1000)}</span>
      ${inA ? '<span class="mute">Toto kolo už je v Analýze.</span>' : other && !np ? '<span class="mute">V Analýze sú kolá z iného okruhu – po pridaní sa z porovnania vyhodia (v Denníku ostanú).</span>' : np >= 4 ? '<span class="mute">V Analýze sú už 4 kolá – po pridaní sa vyhodí najpomalšie z nich.</span>' : ''}
      <div class="btns">${inA ? '<button data-a="rem">Vyhodiť z Analýzy</button><button class="main" data-a="open">Otvoriť Analýzu</button>' : '<button class="main" data-a="add">Pridať do Analýzy</button>'}<button data-a="close">Zrušiť</button></div>`;
}
// ---------- Denník: okruh → (rekord) → dni → výjazdy (stopky aj MyChron, Matias aj súperi) → kolá ----------
const PAGE = 20;
function dnkItems(c, cls) {
  const isoOf = s => { const m = String(s.date).match(/(\d+)\.\s*(\d+)\.\s*(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
  const runs = st.runs.filter(r => r.cls === cls && r.circuit === c.name), used = new Set(), out = [];
  // Michal 19.12. (telefón): výjazd z MyChronu sa ukázal ako zo stopiek a dvakrát – spájať aj podľa dňa + hh:mm, alebo dňa + najlepšieho kola
  const hm = t => String(t || '').slice(0, 5), bestS = r => { const b = bestLap(r); return b ? b.dur / 1000 : 0; };
  // Michal 19.12. (telefón, AMZS): výjazd MyChronu mal v telefóne iný názov okruhu/motorku → hľadá sa aj medzi VŠETKÝMI výjazdmi
  const all = st.runs, sameDay = (r, s) => skDate(r.date) === s.date;
  const match = s => (s.mc && (runs.find(r => r.id === s.mc) || all.find(r => r.id === s.mc))) || runs.find(r => sameDay(r, s) && hm(r.time) === hm(s.time))
    || ((s.mc || s.src) ? runs.find(r => sameDay(r, s) && Math.abs(bestS(r) - Math.min(...s.laps)) < 0.002)
      || all.find(r => sameDay(r, s) && hm(r.time) === hm(s.time) && Math.abs(bestS(r) - Math.min(...s.laps)) < 0.002) : null);
  (c.sessions || []).forEach((s, i) => { if (s.cls !== cls || !s.laps || !s.laps.length) return; const run = match(s);
    if (run && used.has(run.id) && !s.stopky) return; // rovnaký výjazd z MyChronu druhýkrát – v Denníku sa neukáže (dáta ostávajú)
    if (run) used.add(run.id); out.push({ kind: 'm', s, i, run, iso: isoOf(s), time: s.time || '', best: Math.min(...s.laps) }); });
  (c.rivals || []).forEach((s, i) => { if (s.cls !== cls || !s.laps || !s.laps.length) return; out.push({ kind: 'r', s, i, iso: isoOf(s), time: s.time || '', best: Math.min(...s.laps) }); });
  for (const run of runs) if (!used.has(run.id)) { const bl = bestLap(run); out.push({ kind: 'mc', run, iso: run.date, time: run.time, best: bl ? bl.dur / 1000 : 1e9 }); }
  return out.sort((a, b) => (b.iso + b.time) < (a.iso + a.time) ? -1 : (b.iso + b.time) > (a.iso + a.time) ? 1 : 0);
}
function dnkRun(it, c, ci, rec, no) {
  const pick = st.pick || [], s = it.s, run = it.run, riv = it.kind === 'r';
  const src = s && s.stopky ? 'stopky + MyChron' : run || (s && (s.src || s.mc)) ? 'MyChron' : 'stopky';
  const who = riv ? `<span class="rvs">Jazdec ${s.num ? '#' + esc(s.num) + ' ' : ''}${esc(s.name || '')}</span>` : '';
  const type = String((s && s.type) || (run && run.type) || '').replace(' (MyChron)', '');
  const front = (s && s.front) || (run && run.front), rear = (s && s.rear) || (run && run.rear);
  const tyres = [(s && s.brand) || (run && run.brand), (s && s.tyre) || (run && run.tyre), s && s.tcond].filter(Boolean).join(' ');
  const inf = [front && rear ? `rozety <b>${esc(front)}/${esc(rear)}</b>` : run || !riv ? 'rozety <b class="no">?</b>' : '', tyres ? `gumy <b>${esc(tyres)}</b>` : '', s && s.pf ? `tlaky <b>${esc(s.pf)} / ${esc(s.pr)}</b>` : '', s && (s.wx || s.air) ? `<b>${esc([s.wx, s.air ? s.air + ' °C' : ''].filter(Boolean).join(' '))}</b>` : '', s && s.note && !/^z MyChronu/.test(s.note) ? `„${esc(s.note)}“` : ''].filter(Boolean).join(' · ');
  const fmt = run || (s && (s.mc || s.src)) ? fT : RD.fmtLap;
  let laps;
  if (run) { const bl = bestLap(run);
    laps = `<div class="chips">${run.laps.map((l, li) => { const k = run.id + '#' + l.n, p0 = pick.indexOf(k), pi = p0 < 0 ? -1 : slot(p0, pick.length);
      return `<button class="chip${l.sel ? '' : ' out'}${l === bl ? ' fast' : ''}${pi >= 0 ? ' ' + kc(pi) : ''}" data-li="${li}" aria-pressed="${pi >= 0}">${pi >= 0 ? '<i></i>' : ''}${l.n}. <b>${fT(l.dur / 1000)}</b>${l === bl ? ' ●' : ''}</button>`; }).join('')}</div><p class="mute" style="margin:0">Ťukni na kolo a môžeš ho pridať do Analýzy.</p>`;
  } else laps = RD.lapsList(s, riv) + (riv ? '' : s && (s.mc || s.src) ? '<p class="mcnote" style="margin:4px 0">⚠ Podrobné dáta z MyChronu k tomuto výjazdu ešte nie sú v tomto zariadení, preto sa kolo nedá pridať do Analýzy. Nechaj appku otvorenú s internetom – stiahnu sa samé (stav: ⚙️ Nastavenia → Dáta na internete).</p>' : '<p class="mute" style="margin:0">Kolá zo stopiek majú len čas.<br>Do Analýzy sa dajú dať len kolá z MyChronu.</p>');
  const ed = run && st.editRun === run.id;
  const stp = !riv && src === 'stopky';
  return `<div class="drun${riv ? ' riv' : ''}${stp ? ' stp' : ''}${rec ? ' recr' : ''}" data-ci="${ci}" data-kind="${it.kind}" data-i="${it.i ?? ''}" data-rid="${run ? esc(run.id) : ''}">
    <div class="drh">${no ? `<span class="dno">${no}. výjazd</span>` : ''}<b>${rec ? esc(skDate(it.iso)) + ' ' : ''}${esc(it.time)}</b>${who}${type ? `<span class="pill ${type === 'Preteky' ? 'race' : ''}">${esc(type)}</span>` : ''}<span class="src ${run || src !== 'stopky' ? 'mc' : 'stp'}">${src}</span><span class="bt">${it.best < 1e9 ? fmt(it.best) : '–'}</span></div>
    ${inf ? `<div class="dinfo">${inf}</div>` : ''}
    <details class="dlaps"><summary class="mute">Kolá (${run ? run.laps.length : s.laps.length})<i class="arw" aria-hidden="true"></i></summary>${laps}</details>
    ${ed ? `<div class="mrow">
      <label>Motorka<input data-f="cls" list="bikes" value="${esc(run.cls)}"></label>
      <label>Typ<select data-f="type"><option${run.type === 'Tréning' ? ' selected' : ''}>Tréning</option><option${run.type === 'Kvalifikácia' ? ' selected' : ''}>Kvalifikácia</option><option${run.type === 'Preteky' ? ' selected' : ''}>Preteky</option></select></label>
      <label>Gumy – značka<input data-f="brand" list="brands" value="${esc(run.brand || '')}" placeholder="Pirelli"></label>
      <label>Rozeta predná<input data-f="front" inputmode="numeric" value="${esc(run.front)}" placeholder="napr. 14"></label>
      <label>Rozeta zadná<input data-f="rear" inputmode="numeric" value="${esc(run.rear)}" placeholder="napr. 34"></label>
      <label>Gumy<select data-f="tyre"><option${run.tyre === 'suché' ? ' selected' : ''}>suché</option><option${run.tyre === 'mokré' ? ' selected' : ''}>mokré</option></select></label></div>` : ''}
    <div class="dacts">${run ? `<button class="ledit">${ed ? 'Hotovo' : 'Upraviť údaje'}</button>` : ''}<button class="ddel">Vymazať výjazd</button></div>
  </div>`;
}
function renderSkip() {
  const el = $('mcSkip'), list = Object.entries(st.skip || {}).sort((a, b) => (b[1].date || '').localeCompare(a[1].date || ''));
  el.hidden = !list.length; if ($('mcSkipSec')) $('mcSkipSec').hidden = !list.length; if (!list.length) return; // Michal 20.12.: v Nastaveniach, nie v Denníku
  el.innerHTML = `<summary>Vynechané súbory z MyChronu (${list.length})</summary><ul class="skl">${list.map(([n, o]) => `<li><b>${esc(o.date ? skDate(o.date) : '')}</b> ${esc(n)}<br><span class="mute">${esc(o.why)}</span></li>`).join('')}</ul>`;
}
function renderRuns() {
  renderSkip();
  const db = window.RD && RD.db; if (!db) return;
  const cls = CLS(), names = db.circuits.map(c => c.name);
  const circs = db.circuits.map((c, ci) => ({ c, ci })).concat([...new Set(st.runs.filter(r => r.cls === cls && !names.includes(r.circuit)).map(r => r.circuit))].map(n => ({ c: { name: n, sessions: [], rivals: [] }, ci: -1 })));
  st.dnkN = st.dnkN || {};
  // Michal 19.12.: okruh, kde sme boli naposledy, je hore; kde sme boli najdávnejšie, je dole (bez výjazdov úplne dole)
  for (const x of circs) { x.items = dnkItems(x.c, cls); x.res = window.VYS ? VYS.forDays(x.c, cls) : {}; x.last = x.items.reduce((a, it) => it.iso > a ? it.iso : a, Object.keys(x.res).sort().pop() || ''); }
  circs.sort((u, v) => (v.last > u.last) - (v.last < u.last));
  if (st.onlyC && circs.some(x => x.c.name === st.onlyC)) circs.splice(0, circs.length, ...circs.filter(x => x.c.name === st.onlyC)); else st.onlyC = null;
  const html = circs.map(({ c, ci, items, res }) => {
    if (!items.length && ci < 0) return '';
    const resPb = c.pbs && c.pbs[cls] && c.pbs[cls].res && (c.results || []).some(r => r.id === c.pbs[cls].res) ? c.pbs[cls] : null; // Michal 20.12.: rekord z výsledkov, bez dát
    const mine = items.filter(x => x.kind !== 'r' && !(x.s && !x.run && (x.s.noPb || x.s.pbAsk))), rec = mine.length ? mine.reduce((a, x) => x.best < a.best ? x : a) : null;
    const n = st.dnkN[c.name] || PAGE, shown = items.slice(0, n), days = [];
    for (const it of shown) { let d = days[days.length - 1]; if (!d || d.iso !== it.iso) days.push(d = { iso: it.iso, items: [] }); d.items.push(it); }
    // Michal 20.12.: výsledky z fotky pri dni (aj deň bez výjazdu)
    for (const iso of Object.keys(res || {})) { let d = days.find(x => x.iso === iso); if (!d) days.push(d = { iso, items: [] }); d.res = res[iso]; }
    days.sort((a, b) => a.iso < b.iso ? 1 : a.iso > b.iso ? -1 : 0);
    if (st.openD === undefined || st.openD === null) st.openD = days.length ? c.name + '|' + days[0].iso : '';
    const open = st.openC == null ? ci === 0 || circs.length === 1 : st.openC === c.name;
    return `<section><details class="dc" data-c="${esc(c.name)}"${open ? ' open' : ''}><summary><h2>${esc(c.name)}${c.id && RD.csub ? RD.csub(c) : ''}</h2><span class="rec">${resPb ? fT(resPb.t) : rec ? (rec.run && !rec.s ? fT(rec.best) : (rec.s.mc || rec.s.src ? fT : RD.fmtLap)(rec.best)) : ''}</span><span class="mute">${items.length} ${plural(items.length, 'výjazd', 'výjazdy', 'výjazdov')}${rec || resPb ? ' · rekord' : ''}</span>${Object.keys(res || {}).length ? '<span class="vtag">🏁 Výsledky pretekov</span>' : ''}<i class="arw" aria-hidden="true"></i></summary>
      ${resPb ? `<div class="recres"><p class="rechead">🏆 Rekord trate (oficiálne výsledky)</p><b>${fT(resPb.t)}</b><span>${esc(resPb.note.replace(/^výsledky, /, ''))}</span><small>Kolo je bez dát – do Analýzy sa nedá pridať.</small></div>` : ''}
      ${rec ? `<p class="rechead">🏆 Rekordný výjazd${resPb ? ' s dátami' : ''}</p>${dnkRun(rec, c, ci, true)}` : ''}
      ${days.map(d => { const bi = d.items.filter(x => x.kind !== 'r').reduce((a, x) => !a || x.best < a.best ? x : a, null), best = bi ? bi.best : 1e9, bf = bi && (bi.run || (bi.s && (bi.s.mc || bi.s.src))) ? fT : RD.fmtLap, key = c.name + '|' + d.iso;
        return `<details class="dday" data-d="${esc(key)}"${st.openD === key ? ' open' : ''}><summary><b>${esc(skDate(d.iso))}</b><em>${best < 1e9 ? bf(best) : ''}</em><span class="mute">${d.items.length ? d.items.length + ' ' + plural(d.items.length, 'výjazd', 'výjazdy', 'výjazdov') : ''}${d.items.some(x => x.kind === 'r') ? ' · aj súperi' : ''}</span>${d.res ? '<span class="vtag">🏁 výsledky</span>' : ''}<i class="arw${d.items.some(x => x.kind === 'r') ? ' rv' : ''}" aria-hidden="true"></i></summary>${d.res ? VYS.html(d.res, ci) : ''}${(() => { const own = d.items.filter(x => x.kind !== 'r'); return d.items.map(it => dnkRun(it, c, ci, false, it.kind !== 'r' ? own.length - own.indexOf(it) : 0)).join(''); })()}</details>`; }).join('')}
      ${!items.length && !days.length ? `<p class="mute">Zatiaľ žiadny výjazd na motorke ${esc(cls)}.</p>` : ''}
      ${items.length > n ? `<button class="more" data-more="${esc(c.name)}">Zobraziť staršie (${items.length - n})</button>` : ''}
    </details></section>`;
  }).join('');
  $('mcRuns').innerHTML = (st.onlyC ? `<p class="onlyc">Len okruh z Analýzy <button data-allc="1">Všetky okruhy</button></p>` : '') + html;
  sheet();
}

// ---------- spoločné kúsky ----------
function mapBase(svg, pts, maxH = 520, pad = 60) {
  const c = Math.cos(pts[0][0] * Math.PI / 180);
  const xs = pts.map(p => p[1] * c), ys = pts.map(p => -p[0]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  // vysoká trať (napr. SKC) na úzkom telefóne: mapa sa natiahne na výšku, nech nie je drobná
  const W = Math.max(260, svg.parentElement.clientWidth), H = Math.min(Math.max(maxH, innerWidth < 700 && maxH >= 520 ? 640 : 0), Math.max(Math.round(W * 0.75), Math.round((W - pad) * (y1 - y0) / (x1 - x0) + pad)));
  const s = Math.min((W - pad) / (x1 - x0), (H - pad) / (y1 - y0)), ox = (W - (x1 - x0) * s) / 2, oy = (H - (y1 - y0) * s) / 2;
  const P = k => { k = Math.min(pts.length - 1, Math.max(0, k)); return [ox + (xs[k] - x0) * s, oy + (ys[k] - y0) * s]; };
  const line = (a, b, col, w, cap = 'round') => { const ps = []; for (let k = a; k <= Math.min(b, pts.length - 1); k++) ps.push(P(k).map(v => v.toFixed(1)).join(',')); if (b >= NP) ps.push(P(0).join(',')); return `<polyline points="${ps.join(' ')}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="${cap}" stroke-linejoin="round"/>`; };
  const [sx, sy] = P(0);
  // priečna čiara cez trať v bode k (štart, hranica sektora)
  const gate = (k, h = 14) => { const n = pts.length, [x1, y1] = P((k - 3 + n) % n), [x2, y2] = P((k + 3) % n), [x, y] = P(k), tl = Math.hypot(x2 - x1, y2 - y1) || 1, nx = -(y2 - y1) / tl * h, ny = (x2 - x1) / tl * h;
    return { x, y, nx, ny, svg: `<line x1="${x - nx}" y1="${y - ny}" x2="${x + nx}" y2="${y + ny}" stroke="#fff" stroke-width="10" stroke-linecap="round"/><line x1="${x - nx}" y1="${y - ny}" x2="${x + nx}" y2="${y + ny}" stroke="#1b2a4a" stroke-width="6" stroke-linecap="round"/>` }; };
  // vlajka na tú stranu štartu, kde je najďalej od trate (Michal 19.12.: prekrývala trať)
  const sg = gate(0); let fx, fy, fl, bestD = -1;
  for (const sd of [1, -1]) for (const f of [1, -1]) { const x = sg.x + sd * sg.nx * 1.15, y = sg.y + sd * sg.ny * 1.15, cx = x + f * 10, cy = y - 20;
    if (cx - 12 < 0 || cx + 12 > W || cy - 12 < 0) continue; let d = 1e9; for (let k = 0; k < pts.length; k += 2) { const [px, py] = P(k); d = Math.min(d, Math.hypot(Math.max(Math.abs(px - cx) - 10, 0), Math.max(Math.abs(py - cy) - 10, 0)), Math.hypot(px - x, py - y + 15) + 4); }
    if (d > bestD) { bestD = d; fx = x; fy = y; fl = f; } }
  if (fx === undefined) { fx = sg.x + sg.nx * 1.15; fy = sg.y + sg.ny * 1.15; fl = fx < W - 40 ? 1 : -1; }
  let chk = ''; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) chk += `<rect x="${fx + fl * (c * 5) + (fl < 0 ? -5 : 0)}" y="${fy - 30 + r * 5}" width="5" height="5" fill="${(r + c) % 2 ? '#fff' : '#111'}"/>`;
  const start = sg.svg + `<line x1="${fx}" y1="${fy}" x2="${fx}" y2="${fy - 30}" stroke="#111" stroke-width="2"/><rect x="${fl > 0 ? fx : fx - 20}" y="${fy - 30}" width="20" height="15" fill="#fff" stroke="#111" stroke-width="1"/>` + chk;
  const fin = g => { svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H); svg.innerHTML = g; };
  // číslo zákruty VEDĽA trate (Michal 19.12.: krúžok v strede zákruty zakrýval farbu plyn/brzda) – miesto, kde je najďalej od trate
  // a od ostatných čísel, čo najbližšie k zákrute, s tenkou čiarkou k vrcholu
  const TP = []; for (let k = 0; k < pts.length; k += 2) TP.push([...P(k), k]); const placed = [];
  const lab = (k, t, cs = '', ts = '') => { const [x, y] = P(k); let best = null;
    for (const r of [20, 26, 32, 40, 50, 62]) for (let a = 0; a < 16; a++) { const cx = x + r * Math.cos(a * Math.PI / 8), cy = y + r * Math.sin(a * Math.PI / 8);
      if (cx < 15 || cy < 15 || cx > W - 15 || cy > H - 15) continue;
      let dT = 1e9; for (const [px, py] of TP) { const d = Math.hypot(px - cx, py - cy); if (d < dT) dT = d; }
      let dB = 1e9; for (const [px, py] of placed) dB = Math.min(dB, Math.hypot(px - cx, py - cy));
      // čiarka k zákrute nesmie križovať inú časť trate (Michal 19.12. SKC 4 a 8: nebolo jasné, ku ktorej zákrute patrí)
      let cross = 0; const n = pts.length; for (const [px, py, j] of TP) { const dj = Math.min(Math.abs(j - k), n - Math.abs(j - k)); if (dj < 3) continue;
        const vx = cx - x, vy = cy - y, L2 = vx * vx + vy * vy || 1, u = Math.max(0, Math.min(1, ((px - x) * vx + (py - y) * vy) / L2)); if (u * Math.sqrt(L2) > 10 && Math.hypot(x + u * vx - px, y + u * vy - py) < 7) { cross = 1; break; } }
      const clear = Math.min(dT - 16, dB - 23), sc = !cross && clear >= 0 ? 1000 - r : !cross && clear >= -8 ? 700 - r + clear * 5 : clear >= 0 ? 500 - r : clear;
      if (!best || sc > best.sc) best = { sc, cx, cy }; }
    const { cx, cy } = best || { cx: x, cy: y }; placed.push([cx, cy]); const dl = Math.hypot(cx - x, cy - y) || 1, ux = (cx - x) / dl, uy = (cy - y) / dl; M.lastLab = [cx, cy, ux, uy];
    return `<line x1="${(x + ux * 6).toFixed(1)}" y1="${(y + uy * 6).toFixed(1)}" x2="${(cx - ux * 10).toFixed(1)}" y2="${(cy - uy * 10).toFixed(1)}" stroke="#1b2a4a" stroke-width="2"/><g class="mlab"><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="10"${cs ? ` style="${cs}"` : ''}/><text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}"${ts ? ` style="${ts}"` : ''}>${t}</text></g>`; };
  const M = { P, line, start, gate, fin, W, H, lab, base: `<polyline points="${pts.map((_, k) => P(k).join(',')).join(' ')} ${P(0).join(',')}" fill="none" class="mbase"/>` }; return M;
}
function cornerMap(svgId, D, marks, colorSeg) {
  const M = mapBase($(svgId), D.shape, 460); let g = M.base;
  D.segs.forEach(([a, b], i) => { g += M.line(a, b, colorSeg ? colorSeg(i) : (i % 2 ? '#9aa0a6' : 'var(--ink)'), colorSeg ? 8 : 5); });
  g += M.start + (marks ? marks(M) : '');
  D.ref.s.forEach((s, i) => { g += M.lab(D.apexK ? D.apexK[i] : s.kmin, i + 1); });
  M.fin(g); return M;
}
const num = (i, t) => `<span class="${kc(i)} n">${t}</span>`;
const when = (d, a, b) => d > 0 ? a : b;
// najdôležitejšie zistenia: 4 hore, zvyšok schovaný
// karta zákruty: hlavička + riadok pre každé kolo vo farbe kola
const crow = (i, main, sm, cls = '') => `<div class="gcr ${kc(i)} ${cls}"><i></i><div><b>${main}</b>${sm ? `<span class="sm">${sm}</span>` : ''}</div></div>`;
function shifts(L) { // preradenia v kole (dvojité podradenie spojené)
  const out = [];
  for (let k = 4; k < NP - 4; k++) if (L.g[k] !== L.g[k - 1]) {
    const up = L.g[k] > L.g[k - 1], last = out[out.length - 1];
    if (last && !up && !last.up && k - last.k2 < 12) { last.to = L.g[k]; last.k2 = k; continue; }
    out.push({ k, k2: k, up, from: L.g[k - 1], to: L.g[k], v: L.v[k - 1], r: up ? Math.max(L.r[k - 1], L.r[k - 2] || 0) : L.r[Math.min(NP - 1, k + 2)] });
  }
  return out;
}
const GC = { 1: '#5d4037', 2: '#9c27b0', 3: '#00bcd4', 4: '#e91e63' };

// ---------- Prevody ----------
// cieľové otáčky na konci rovinky / pri preradení (Michal: 110 → 10 900, tesne pod 11 000; nechodiť do obmedzovača)
const rpmT = () => ((st.rpmT || {})[CLS()]) || 10900;
function ratio(L) { // km/h na 1000 ot. na najvyššom stupni – podľa toho sa dá porovnať prevod (rozety)
  const top = Math.max(...L.g), xs = [];
  for (let k = 0; k < NP; k++) if (L.g[k] === top && L.r[k] > 6000) xs.push(L.v[k] / L.r[k] * 1000);
  xs.sort((a, b) => a - b); return xs.length > 10 ? xs[xs.length >> 1] : 0;
}
function gearCheck(D, o) { // verdikt prevodu pre jedno kolo
  const L = o.lap, T = rpmT(), ends = [];
  o.s.forEach((x, i) => { let r = 0; for (let k = Math.max(0, x.kb - 4); k <= x.kb; k++) r = Math.max(r, L.r[k]); ends.push({ i, r, v: x.vmax }); });
  const li = D.ref.s.reduce((a, x, i) => x.vmax > D.ref.s[a].vmax ? i : a, 0), long = ends[li]; // najdlhšia rovinka podľa zeleného kola
  const over = ends.filter(e => e.r > T + 400);
  const ev = shifts(L), short = [];
  for (let j = 0; j + 1 < ev.length; j++) { const e = ev[j], f = ev[j + 1]; const dm = D.m(f.k) - D.m(e.k);
    if (e.up && !f.up && dm < 25) short.push({ to: e.to, dm, i: o.s.findIndex((x, n) => e.k < (D.segs[n][1])) }); } // Michal 20.12.: 44 m na 4. stupni medzi 4. a 5. zákrutou SKC je OK (potiahne 4. a podradí do zákruty); zbytočné = ~10–20 m
  let verdict, cls;
  if (long.r > T + 400) { verdict = 'krátky – pretáča'; cls = 'bad'; }
  else if (long.r < T - 900) { verdict = 'dlhý – nedotočí'; cls = 'bad'; }
  else if (long.r < T - 400) { verdict = 'trochu dlhý'; cls = 'warn'; }
  else { verdict = 'sedí'; cls = 'good'; }
  return { long, over, short, verdict, cls, T };
}
const exitKey = D => `${D.ref.run.circuit}|${D.ref.run.cls || ''}`;
// Michal 20.12.: výber zákrut sa NEukladá – po odchode zo záložky/strany (každé nové vykreslenie) sú zase predvolené zákruty appky
let gnT = {};
// predvolená zákruta pre výjazd: z 3 najpomalších (podľa zeleného) tá, za ktorou je najdlhšie k ďalšiemu ubratiu plynu
function exitAuto(D) {
  const n = D.segs.length, R = D.ref.s;
  const slow = D.segs.map((_, i) => i).sort((a, b) => R[a].vmin - R[b].vmin).slice(0, Math.min(3, n));
  const run = i => (R[(i + 1) % n].kb - R[i].kmin + NP) % NP;
  return slow.reduce((a, i) => run(i) > run(a) ? i : a, slow[0]);
}
// Michal 20.12.: pod každou tabuľkou malé tlačidlá 1.…N. v jednom riadku – predvolené vyberie appka (oranžový rámik), dá sa zmeniť
const zBtns = (D, on, def, multi) => `<p class="gxh">${multi ? 'Zákruty v tabuľke – ťukni:' : 'Výjazd z inej zákruty – ťukni:'}</p><div class="gxb" style="grid-template-columns:repeat(${D.segs.length},1fr)">${D.segs.map((_, i) => `<button class="${on.includes(i) ? 'on' : ''}${def.includes(i) ? ' def' : ''}" data-z="${i}">${i + 1}</button>`).join('')}</div>`;
function exitTbl(D, sl, xa) {
  const L = D.laps, acc = o => { const k0 = o.s[sl].kmin, k1 = k0 + Math.round(50 / (o.lap.len / NP)); return k1 < NP ? tAt(o.lap, k1) - tAt(o.lap, k0) : null; };
  return `<div class="gnr gexit" data-k="x"><b>Výjazd z ${sl + 1}. zákruty – čas na prvých 50 m</b><table class="gnt"><tr><th></th><th>s</th></tr>${L.map(o => { const t = acc(o); return `<tr class="${kc(o.i)}"><td><i></i></td><td class="n">${t == null ? '–' : fS(t)}</td></tr>`; }).join('')}</table>`
    + zBtns(D, [sl], [xa], false) + `</div>`;
}
// údaje tabuliek Prevodu v číslach: def = predvolené zákruty, f = hodnota pre kolo a zákrutu
function gnKinds(D) {
  const L = D.laps, n = D.segs.length, R = D.ref.s, mdn = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; }, all = D.segs.map((_, i) => i);
  let hard = all.filter(i => L.filter(o => !o.s[i].nob && !o.s[i].flat).length * 2 > L.length && mdn(L.filter(o => !o.s[i].nob).map(o => o.s[i].ga || 0)) >= BRK_STRONG);
  if (!hard.length) hard = all.filter(i => L.filter(o => !o.s[i].nob && !o.s[i].flat).length * 2 > L.length);
  const cap = limCap(D.ref.run.cls), rb = (o, i) => { let r = 0; for (let k = Math.max(0, o.s[i].kb - 4); k <= o.s[i].kb; k++) r = Math.max(r, o.lap.r[k] || 0); return r; };
  return {
    b: { t: 'Otáčky tesne pred brzdou', hd: 'zákruta', def: hard, f: (o, i) => { const r = rb(o, i); return r > 3000 ? fN(r) + (cap && r >= cap - 300 ? ' ⚠' : '') : null; } },
    r: { t: 'Najnižšie otáčky vo vrchole zákruty', hd: 'zákruta', def: all.slice().sort((a, b) => R[a].vmin - R[b].vmin).slice(0, Math.min(3, n)), f: (o, i) => { const r = o.lap.r[o.s[i].kmin] || 0; return r > 1000 ? fN(r) : null; } },
    v: { t: 'Max. rýchlosť pred zákrutou (km/h)', hd: 'pred zákr.', def: all.slice().sort((a, b) => R[b].vmax - R[a].vmax).slice(0, Math.min(3, n)), f: (o, i) => Math.round(o.s[i].vmax) } };
}
function gnSel(D, k, K) { const v = gnT[k]; const n = D.segs.length;
  return (Array.isArray(v) ? v.filter(i => Number.isInteger(i) && i >= 0 && i < n) : K[k].def).slice().sort((a, b) => a - b); }
function gnBlock(D, k, K) {
  const q = K[k], sel = gnSel(D, k, K), L = D.laps;
  return `<div class="gnr" data-k="${k}"><b>${q.t}</b><div class="gnw"><table class="gnt"><tr><th>${q.hd}</th>${sel.map(i => `<th>${i + 1}.</th>`).join('')}</tr>${L.map(o => `<tr class="${kc(o.i)}"><td><i></i></td>${sel.map(i => { const v = q.f(o, i); return `<td class="n">${v == null ? '–' : v}</td>`; }).join('')}</tr>`).join('')}</table></div>${sel.length ? '' : '<p class="mute">Žiadna zákruta – ťukni na číslo.</p>'}`
    + zBtns(D, sel, q.def, true) + `</div>`;
}
function exitWire(D) {
  const box = document.querySelector('#gTable .gnum'); if (!box) return;
  box.onclick = e => { const b = e.target.closest('button[data-z]'); if (!b) return; const blk = b.closest('.gnr'), k = blk.dataset.k, i = +b.dataset.z, key = exitKey(D);
    if (k === 'x') { gnT.x = i; blk.outerHTML = exitTbl(D, i, exitAuto(D)); return; }
    const K = gnKinds(D); let sel = gnSel(D, k, K); sel = sel.includes(i) ? sel.filter(x => x !== i) : sel.concat(i);
    gnT[k] = sel; blk.outerHTML = gnBlock(D, k, K); };
}
function gearNums(D) {
  const n = D.segs.length, K = gnKinds(D), cap = limCap(D.ref.run.cls);
  // Michal 20.12.: výjazd meria z pomalej zákruty, za ktorou je NAJDLHŠIA rovinka (SKC: 9., nie 8. – hneď za 8. je 9.); dá sa zmeniť na ktorúkoľvek
  gnT = {}; delete st.exitC; delete st.gnSel; // vždy začni s predvolenými
  const xa = exitAuto(D), sl = xa;
  // Michal 20.12.: rozklikávacie okienko ako Analýza, tabuľky (riadok = kolo, stĺpec = zákruta), žiadne priemery; zákruty v každej tabuľke voliteľné
  return `<details class="anl gnumd"><summary>⚙️ Prevod v číslach</summary><div class="gnum">`
    + gnBlock(D, 'b', K) + gnBlock(D, 'r', K) + gnBlock(D, 'v', K) + exitTbl(D, sl, xa)
    + `<p class="mute" style="margin:0">Oranžový rámik = zákruty, ktoré vybrala appka.${cap ? ` ⚠ = pri obmedzovači (okolo ${fN(cap)} ot.)` : ''}</p></div>`;
}
function renderGears(D) {
  const many = D.laps.length > 1;
  // Michal 19.12.: predvolene každé kolo vlastná mapka vedľa seba (pochopí hocikto); „Rozdiely“ = všetko na jednej mape
  // Michal 19.12.: „podrž“ = jedna mapa so zeleným kolom; podržíš tlačidlo kola → ukáže sa to kolo, pustíš → späť zelené
  if (!['hold', 'each', 'diff'].includes(st.gmap)) st.gmap = 'hold';
  const diff = many && st.gmap === 'diff', each = many && st.gmap === 'each', hold = !diff && !each, o = D.ref;
  $('gWhich').innerHTML = many ? `<button class="lcb${hold ? ' on' : ''}" data-k="hold">Jedna mapa</button> <button class="lcb${each ? ' on' : ''}" data-k="each">Každé kolo zvlášť</button> <button class="lcb${diff ? ' on' : ''}" data-k="diff">Rozdiely</button>` : '';
  const noR = D.laps.filter(x => !(x.run.peaks || []).length || Math.max(...x.lap.r) < 3000 || new Set(x.lap.g).size < 2);
  if (noR.length) $('gWhich').innerHTML += `<div class="cloudinfo bad" style="font-size:20px;margin-top:10px">⚠️ ${noR.map(x => `<b class="${kc(x.i)}">${LN[x.i]}</b>`).join(', ')}: v súbore z MyChronu chýbajú otáčky alebo sa z nich nedá určiť stupeň, preto je celé kolo ako 4. stupeň. Stupne pri tomto kole nie sú skutočné.</div>`;
  const draw = (svg, o, diff, small) => { const L = o.lap;
  const M = small ? mapBase(svg, o.run.shape, 470, 100) : (small === false ? mapBase(svg, o.run.shape, 520, 140) : mapBase(svg, D.ref.run.shape, 440, 90)); // viac miesta okolo trate na popisy
  let g = M.base;
  const show = diff ? D.laps : [o], col = x => x.i ? LC[x.i] : '#000';
  // úseky, kde iné kolo ide na inom stupni ako zelené
  const runs = x => { const G = x.lap.g, R = L.g, out = []; for (let k = 0; k < NP;) { if (G[k] === R[k]) { k++; continue; } let e = k; while (e < NP && G[e] !== R[e]) e++; if (e - k >= 4) out.push([k, e]); k = e; } return out; };
  if (diff) D.laps.slice(1).forEach((x, j) => runs(x).forEach(([k, e]) => { g += M.line(k, e, col(x), 26 - j * 5).replace('<polyline', '<polyline opacity="0.55"'); }));
  for (let k = 0; k < NP;) { let e = k; while (e < NP && L.g[e] === L.g[k]) e++; g += M.line(k, e, GC[L.g[k]] || '#888', 9); k = e; }
  g += M.start;
  // popisy vždy vedľa dráhy: na stranu, kde je najviac miesta od trate a od iných popisov, s čiarkou k miestu
  const trk = Array.from({ length: NP }, (_, k) => M.P(k)), used = [];
  const label = (k, txt, c, cls) => {  const [ax, ay] = M.P(k), [px, py] = M.P(k - 3), [qx, qy] = M.P(k + 3), tl = Math.hypot(qx - px, qy - py) || 1, nx = -(qy - py) / tl, ny = (qx - px) / tl;
    const free = (x, y) => Math.min(...trk.map(([u, v]) => Math.hypot(u - x, v - y)), ...used.map(([u, v]) => Math.hypot(u - x, v - y) * 0.8));
    let best = null; for (const d of [30, 44, 60]) for (const sg of [1, -1]) { const x = ax + nx * d * sg, y = ay + ny * d * sg, f = free(x, y); if (!best || f > best.f + 4) best = { x, y, f }; }
    used.push([best.x, best.y]); let anc = best.x > ax + 6 ? 'start' : best.x < ax - 6 ? 'end' : 'middle';
    // popis sa nesmie odrezať na okraji mapy (odhad šírky textu)
    const lines = Array.isArray(txt) ? txt : null, tw = (lines ? Math.max(...lines.map(q => q[0].length)) : txt.replace(/<[^>]+>/g, '').length) * (cls === 'gdl' ? 9.5 : 9.5), lft = anc === 'start' ? best.x : anc === 'end' ? best.x - tw : best.x - tw / 2;
    if (lft + tw > M.W - 4) { anc = 'end'; best.x = M.W - 4; } else if (lft < 4) { anc = 'start'; best.x = 4; }
    const nl = lines ? lines.length : 1; best.y = Math.max(18, Math.min(M.H - 6 - (nl - 1) * 19, lines ? best.y - 3 : best.y + 6)); const y0 = best.y;
    const body = lines ? lines.map((q, j) => `<tspan x="${best.x}" dy="${j ? 19 : 0}" style="fill:${q[1]}">${q[0]}</tspan>`).join('') : txt;
    return `<line x1="${ax}" y1="${ay}" x2="${best.x}" y2="${best.y}" stroke="${c}" stroke-width="1.5"/><text class="${cls}" x="${best.x}" y="${y0}" text-anchor="${anc}" style="fill:${c}">${body}</text>`; };
  // rozdiely: na mape len písmeno (A, B, C…), vysvetlenie vetou pod mapou
  const apx = D.apexK || o.s.map(q => q.kmin), nZ = apx.length, where = m => { let i = -1; for (let j = 0; j < nZ; j++) if (apx[j] <= m) i = j; return i < 0 ? `pred ${1}. zákrutou` : i === nZ - 1 ? `za ${nZ}. zákrutou (cieľová rovinka)` : `medzi ${i + 1}. a ${i + 2}. zákrutou`; };
  const dl = [];
  if (diff) D.laps.slice(1).forEach(x => runs(x).forEach(([k, e]) => { const m = (k + e) >> 1, ch = String.fromCharCode(65 + dl.length), og = x.lap.g[m], zg = L.g[m], ee = Math.min(e, NP - 1), nm = LN[x.i];
    // prečo: kto preradil skôr / neskôr, alebo kto vôbec nepreradil
    const why = og > zg ? (L.g[ee] === og ? `${nm} preradilo na ${og}. skôr ako zelené` : x.lap.g[ee] === zg ? `${nm} podradilo na ${zg}. neskôr ako zelené` : `${nm} tu preradilo na ${og}., zelené nie`)
      : (L.g[ee] === og ? `${nm} podradilo na ${og}. skôr ako zelené` : x.lap.g[ee] === zg ? `${nm} preradilo na ${zg}. neskôr ako zelené` : `zelené tu preradilo na ${zg}., ${nm} nie`);
    g += label(m, ch, col(x), 'gdl gdlL');
    dl.push(`<li><b class="gdlb" style="color:${col(x)}">${ch}</b> ${where(m)}: ${num(x.i, `${LN[x.i]} kolo išlo na ${og}. stupni`)}, ${num(0, `zelené na ${zg}.`)} – ${why}.</li>`); }));
  const refSh = shifts(L); // v porovnaní: iné kolo ukáže len preradenie, ktoré je inde alebo na iný stupeň ako v zelenom
  show.forEach((x, j) => shifts(x.lap).filter(e => !j || !refSh.some(r => r.up === e.up && r.to === e.to && Math.abs(r.k - e.k) <= 10)).forEach(e => { const [px, py] = M.P(e.k), c = diff ? col(x) : '#000';
    g += `<g class="shift">${label(e.k, `${e.up ? '▲' : '▼'}${e.to}.`, c, 'gsl')}<circle cx="${px}" cy="${py}" r="6" fill="#fff" stroke="${c}" stroke-width="3"/></g>`; }));
  o.s.forEach((x, i) => { g += M.lab(D.apexK ? D.apexK[i] : x.kmin, i + 1); });
  M.fin(g);
  return dl; };
  let dl = [];
  $('gMaps').hidden = !each; $('gMap').hidden = each;
  if (each) {
    $('gMaps').innerHTML = D.laps.map(x => `<div class="gm ${kc(x.i)}"><b class="gmh"><i></i>${fT(x.lap.dur / 1000)}</b><span class="sm">${LN[x.i]} · ${esc(skDate(x.run.date))}, ${x.lap.n}. kolo</span><svg class="mmap"></svg></div>`).join('');
    [...$('gMaps').querySelectorAll('svg')].forEach((sv, j) => draw(sv, D.laps[j], false, true));
  } else if (hold) {
    const sv = $('gMap'), pics = D.laps.map(x => { draw(sv, x, false, null); return sv.innerHTML; });
    const show1 = j => { sv.innerHTML = pics[j]; const x = D.laps[j]; $('gHoldT').innerHTML = `<span class="${kc(x.i)}"><b class="gmh"><i></i>${fT(x.lap.dur / 1000)}</b></span> <span class="sm">${LN[x.i]} kolo · ${esc(skDate(x.run.date))}, ${x.lap.n}. kolo</span>`;
      for (const b of $('gHold').querySelectorAll('button')) b.classList.toggle('on', +b.dataset.j === j); };
    $('gHold').innerHTML = many ? D.laps.slice(1).map((x, j) => `<button class="ghb ${kc(x.i)}" data-j="${j + 1}"><i></i>${LN[x.i]} ${fT(x.lap.dur / 1000)}</button>`).join('') + `<p class="gexp" style="margin:2px 0 0;flex-basis:100%"><b>Podrž čas kola</b>, ktoré chceš vidieť na mape.</p>` : '';
    for (const b of $('gHold').querySelectorAll('button')) {
      const on = e => { e.preventDefault(); show1(+b.dataset.j); }, off = () => show1(0);
      b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off); b.addEventListener('contextmenu', e => e.preventDefault());
    }
    show1(0);
  } else dl = draw($('gMap'), o, diff, false);
  $('gHold').hidden = $('gHoldT').hidden = !hold;
  $('gLegend').innerHTML = [2, 3, 4].map(n => `<span><i style="background:${GC[n]}"></i>${n}. stupeň</span>`).join('') + (diff
    ? `${dl.length ? `<ul class="gdiffl">${dl.join('')}</ul>` : `<span class="gexp">Všetky kolá išli všade na rovnakých stupňoch ako zelené.</span>`}<details class="info"><summary>ⓘ Ako to čítať</summary><p>• Farba čiary = stupeň v ${chip(0)} kole (fialová 2., tyrkysová 3., ružová 4.). Čierne ▲ = tu zelené kolo preradilo hore, ▼ = podradilo.<br>• Hrubý farebný lem s písmenom = tu iné kolo išlo na inom stupni ako zelené. Čo presne, píše sa vyššie pri písmene.<br>• Farebné ▲ ▼ = tu radilo iné kolo (inde ako zelené).</p></details>`
    : hold ? ''
    : `<details class="info"><summary>ⓘ Ako to čítať</summary><p>Každá mapka je jedno kolo (čas a farba kola hore). Farba trate = stupeň, na ktorom tam išiel. ▲ = tu preradil hore, ▼ = tu podradil. Čísla v krúžkoch = zákruty.</p></details>`);

  // Michal 19.12.: bez tabuľky – pre každé kolo jedna veta o prevode (rozety) + 2–3 najdôležitejšie rozdiely v radení
  const r0 = ratio(D.ref.lap);
  const verd = D.laps.map(x => { const c = gearCheck(D, x), rt = ratio(x.lap), dp = r0 && rt ? (rt / r0 - 1) * 100 : 0;
    const roz = x.run.front && x.run.rear ? `Rozety ${esc(x.run.front)}/${esc(x.run.rear)}` : 'Rozety nezapísané';
    const extra = [];
    if (c.over.length > 1) extra.push(`nad ${fN(c.T + 400)} ot. až pred ${c.over.length} zákrutami (${c.over.map(e => e.i + 1).join(', ')})`);
    c.short.forEach(q => extra.push(`<b class="wa">zbytočné preradenie</b> za ${q.i + 1}. zákrutou: na ${q.to}. stupni iba ${q.dm} m a hneď späť`));
    if (x.i && Math.abs(dp) >= 2) extra.push(`<b class="wa">iný prevod ako zelené</b>, asi o ${Math.round(Math.abs(dp))} % ${dp > 0 ? 'dlhší' : 'kratší'}`);
    // prevod (rozety) sa hodnotí podľa najrýchlejšieho kola; ostatné kolá len ak majú niečo navyše (iný prevod, zbytočné preradenie)
    const gl = x.lap.g[Math.max(0, x.s[c.long.i].kb - 8)]; // pred brzdením (pri brzdení je už podradené)
    if (x.i && !extra.length) return '';
    return `<div class="gv ${x.i ? 'warn' : 'good'}"><span class="gvt">${chip(x.i)} <b>${x.i ? 'kolo' : `kolo · ${roz}`}</b></span>${x.i ? '' : `<br>na konci najdlhšej rovinky (pred ${c.long.i + 1}. zákrutou) ${num(x.i, fN(c.long.r) + ' ot.')} na ${gl}. stupni`}${extra.length ? '<br>' + extra.join('<br>') : ''}</div>`; });
  // Michal 20.12.: prevod je „alchýmia“ – namiesto verdiktu dlhý/krátky 4 merania pre každé kolo (porovnať dni s iným prevodom)
  const tip = gearNums(D) + `<details class="info"><summary>ⓘ Ako to čítať</summary><p>• <b>Otáčky pred brzdou</b> blízko obmedzovača = prevod krátky (pretáča). Cieľ okolo <b>${fN(rpmT())} ot.</b> <button id="gRpm" class="sm">Zmeniť cieľ otáčok</button><br>• <b>Najnižšie otáčky</b> v pomalých zákrutách príliš nízko = motorka na výjazde neťahá, prevod dlhý.<br>• <b>Max. rýchlosť</b> na konci rovín a <b>výjazd</b> (čas na prvých 50 m z vybranej zákruty) ukážu, či kratší prevod naozaj zrýchlil, alebo len viac brzdil pri podradení.<br>Porovnaj kolá z dní s iným prevodom.<br>• Pod každou tabuľkou ťukni na číslo zákruty – pridá sa do tabuľky alebo z nej zmizne. Oranžový rámik = zákruty, ktoré vybrala appka.</p></details></details>`;
  // najdôležitejšie rozdiely v radení oproti zelenému kolu, zoradené podľa straty času
  const n = D.segs.length, A = D.apexK || D.ref.s.map(q => q.kmin), notes = [];
  const topG = (L, a, b) => { let g = 0; for (let k = a; k !== b; k = (k + 1) % NP) g = Math.max(g, L.g[k]); return g; };
  const dT = (L, a, b) => b > a ? tAt(L, b) - tAt(L, a) : (tAt(L, NP) - tAt(L, a)) + tAt(L, b);
  for (const x of D.laps.slice(1)) for (let i = 0; i < n; i++) {
    const r = D.ref.s[i], q = x.s[i], a = A[i], b = A[(i + 1) % n];
    if (q.gmin !== r.gmin) { const dt = q.t - r.t, dv = q.vmin - r.vmin;
      notes.push({ w: dt, t: `${i + 1}. zákruta: ${num(x.i, `${LN[x.i]} kolo na ${q.gmin}. stupni`)}, ${num(0, `zelené na ${r.gmin}.`)}${Math.abs(dv) >= 1 ? ` – ${LN[x.i]} tu ${num(x.i, `o ${Math.round(Math.abs(dv))} km/h ${dv > 0 ? 'rýchlejšie' : 'pomalšie'}`)}` : ''}${Math.abs(dt) >= 0.02 ? `, ${dt > 0 ? 'stratilo' : 'získalo'} ${num(x.i, fS(dt) + ' s')}` : ''}.` }); }
    const go = topG(x.lap, a, b), gr = topG(D.ref.lap, a, b);
    if (go !== gr) { const dt = dT(x.lap, a, b) - dT(D.ref.lap, a, b), w = i < n - 1 ? `Medzi ${i + 1}. a ${i + 2}. zákrutou` : `Na cieľovej rovinke (za ${n}. zákrutou)`;
      notes.push({ w: dt, t: `${w}: ${go < gr ? `${num(x.i, `${LN[x.i]} kolo nepreradilo na ${gr}.`)}, ${num(0, 'zelené áno')}` : `${num(x.i, `${LN[x.i]} kolo preradilo až na ${go}.`)}, ${num(0, `zelené len na ${gr}.`)}`}${Math.abs(dt) >= 0.02 ? ` – ${LN[x.i]} tu ${dt > 0 ? 'stratilo' : 'získalo'} ${num(x.i, fS(dt) + ' s')}` : ''}.` }); }
  }
  notes.sort((p, q) => q.w - p.w);
  const find = !many ? '' : `<h3 class="gfh">Najdôležitejšie rozdiely v radení</h3>${notes.length ? `<ul class="why gfl">${notes.slice(0, 3).map(q => `<li>${q.t}</li>`).join('')}</ul>${notes.length > 3 ? `<p class="mute">Ďalšie rozdiely ukáže mapa hore (podrž tlačidlo kola).</p>` : ''}` : '<p>Všetky kolá radili rovnako ako zelené.</p>'}`;
  $('gTable').innerHTML = `${verd.join('')}${tip}${find}`;
  exitWire(D);
  const bt = $('gRpm'); if (bt) bt.onclick = () => { const v = parseInt(prompt(`Cieľové otáčky na konci rovinky pre motorku ${CLS()}:`, rpmT()), 10); if (v > 3000 && v < 20000) { st.rpmT = st.rpmT || {}; st.rpmT[CLS()] = v; save(); render(); } };
}

// ---------- Rozbor po kolách (Michal 20.12.) ----------
// Každé kolo: záver (1–2 vety, podfarbený farbou kola) + max 3 body. Porovnáva sa po úsekoch zákrut (čas úseku):
// zelené kolo s najlepším z ostatných porovnávaných kôl, ostatné kolá so zeleným. Príčina = čo sa v zákrute líšilo (brzda, vrchol, plyn, stupeň).
function lapWhy(D, o, b, i) {
  const s = o.s[i], q = b.s[i], out = [], m = D.m;
  if (s.gmin && q.gmin && s.gmin !== q.gmin) out.push(`na ${s.gmin}. stupni (${LN[b.i]} na ${q.gmin}.)`);
  if (!s.flat && !q.flat && !s.nob && !q.nob) { const dm = m(s.kb) - m(q.kb); if (Math.abs(dm) >= 4) out.push(`brzdil o ${Math.abs(dm)} m ${dm > 0 ? 'neskôr' : 'skôr'}`);
    const rel = m(s.kmin) - m(s.kR), rr = m(q.kmin) - m(q.kR); if (rr - rel >= 4) out.push(`dobrzďoval dlhšie – pustil brzdu ${Math.max(0, rel)} m pred vrcholom, ${LN[b.i]} ${rr} m`); else if (rel - rr >= 4) out.push(`skôr pustil brzdu, ${rel} m pred vrcholom`); }
  const dv = Math.round(s.vmin - q.vmin); if (Math.abs(dv) >= 2) out.push(`v zákrute o ${Math.abs(dv)} km/h ${dv > 0 ? 'rýchlejšie' : 'pomalšie'}`);
  if (s.fm != null && q.fm != null && Math.abs(s.fm - q.fm) >= 5) out.push(`plný plyn o ${Math.abs(s.fm - q.fm)} m ${s.fm > q.fm ? 'neskôr' : 'skôr'}`);
  if (s.pm >= 5 && s.pm - (q.pm || 0) >= 5) out.push(`prerušil zrýchľovanie (${s.pm} m)`);
  return out.slice(0, 2).join(', ');
}
function lapReports(D) {
  const all = D.laps.slice().sort((a, b) => a.lap.dur - b.lap.dur), med = all[Math.floor(all.length / 2)].lap.dur, n = D.segs.length, tenth = t => fT(t).slice(0, -2);
  const bad = o => o.lap.dur < 0.8 * med || o.lap.dur > 1.25 * med; // kolo z boxov / neúplné – rozbor by nesedel
  const L = all.filter(o => !bad(o)), g = L[0];
  // spoločné údaje pre pevné body: tvrdé brzdy (medián spomalenia ≥ BRK_STRONG), najneskoršie brzdenie, svetlomodré metre, najvyššia rýchlosť v zákrute
  const m = D.m, mdn = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; }, i0 = x => x.i;
  const hard = D.segs.map((_, i) => i).filter(i => L.filter(o => !o.s[i].nob && !o.s[i].flat).length * 2 > L.length && mdn(L.filter(o => !o.s[i].nob).map(o => o.s[i].ga || 0)) >= BRK_STRONG);
  const latest = D.segs.map((_, i) => { const v = L.filter(o => !o.s[i].nob && !o.s[i].flat).map(o => m(o.s[i].kb)); return v.length ? Math.max(...v) : null; });
  const vbest = D.segs.map((_, i) => Math.max(...L.map(o => o.s[i].vmin))), vmaxB = Math.round(Math.max(...L.map(o => Math.max(...o.lap.v))));
  const apx = D.apexK || g.s.map(q => q.kmin), nZ = apx.length, where = k => { let i = -1; for (let j = 0; j < nZ; j++) if (apx[j] <= k) i = j; return i < 0 ? `pred 1. zákrutou` : i === nZ - 1 ? `za ${nZ}. zákrutou` : `medzi ${i + 1}. a ${i + 2}. zákrutou`; };
  const blue = L.map(o => { const ph = phases(o), mp = o.lap.len / NP; let c = 0, t = 0, pn = 0, best = [0, 0], run = 0, st0 = 0;
    for (let k = 0; k < ph.length; k++) { if (ph[k] === 1) { c++; t += (o.lap.t[k + 1] ?? o.lap.dur / 1000) - o.lap.t[k]; if (!run) st0 = k; run++; if (run > best[0]) best = [run, st0]; } else run = 0; if (ph[k] === 4) pn++; }
    return { m: Math.round(c * mp), t, p: Math.round(pn * mp), w: best[0] * mp >= 5 ? where(best[1] + (best[0] >> 1)) : '', wm: Math.round(best[0] * mp) }; });
  const zn = a => `${a.slice().sort((x, y) => x - y).join('. a ')}. zákrutu`; // „keby 8. a 11. zákrutu zajazdil…“
  const skip = all.filter(bad).map(o => `<div class="lrep ${kc(o.i)}"><div class="lrh"><b class="n">${LN[o.i][0].toUpperCase() + LN[o.i].slice(1)} kolo</b> <b class="n">${fT(o.lap.dur / 1000)}</b></div><p class="lrz">⚠ Asi kolo z boxov alebo neúplné kolo – rozbor vynechaný.</p></div>`).join('');
  if (L.length < 2) return skip;
  return L.map((o, li) => {
    const dur = o.lap.dur / 1000, pts = [];
    // pre každý úsek: s kým sa porovnáva a rozdiel času (+ = stratil)
    const cmp = D.segs.map((_, i) => { let b;
      if (li === 0) { b = null; for (const x of L.slice(1)) if (!b || x.s[i].t < b.s[i].t) b = x; } else b = g;
      return { i, b, d: o.s[i].t - b.s[i].t }; });
    const gains = cmp.filter(c => c.d <= -0.02).sort((a, b) => a.d - b.d), loss = cmp.filter(c => c.d >= 0.02).sort((a, b) => b.d - a.d);
    const big = loss.find(c => c.d >= 0.5 || c.d >= 0.15 * c.b.s[c.i].t);
    const pot = dur - loss.slice(0, 2).reduce((a, c) => a + c.d, 0); // keby 2 najhoršie úseky zajazdil ako porovnávané kolo (len tie, ktoré záver menuje)
    // Michal 20.12.: 3 PEVNÉ body pre každé kolo, LEN fakty o tomto kole (iné kolá nemiešať okrem porovnania so zeleným), jednoducho:
    // 1) tvrdé brzdy = kde začal brzdiť (m pred vrcholom), 2) svetlomodré metre, 3) rýchlosť vo vrchole zákrut (len rozdiely ≥3 km/h) + max. rýchlosť, stopa
    { const ref = li ? g : null, bm = (x, i) => m(x.s[i].kmin) - m(x.s[i].kb); // koľko m pred vrcholom začal brzdiť
      if (!hard.length) pts.push(['b', `<b>Tvrdé brzdy:</b> na tejto trati nie sú (zákruty len s ubratím plynu alebo v plnom).`]);
      // Michal 20.12.: každá zákruta v samostatnom riadku; šípka = či bola brzda dobrá: ▲ zelená = úsek zákruty rýchlo (do 0,05 s za porovnávaným), ▼ červená = tu stratil ≥0,05 s
      else pts.push(['b', `<b>Tvrdé brzdy</b> – začal brzdiť pred vrcholom zákruty:` + hard.map(i => { const x = o.s[i], ok = cmp[i].d < 0.05, ar = ok ? '<em class="up">▲</em>' : '<em class="dn">▼</em>';
        if (x.nob || x.flat) return `<span class="ln">${ar} ${i + 1}. zákruta: nebrzdil${ok ? '' : ` – tu stratil ${num(o.i, fS(cmp[i].d) + ' s')}`}</span>`;
        const d = bm(o, i), rd = ref && !ref.s[i].nob && !ref.s[i].flat ? bm(ref, i) : null, df = rd == null ? 0 : d - rd;
        return `<span class="ln">${ar} ${i + 1}. zákruta: ${num(o.i, d + ' m')}${rd == null ? '' : Math.abs(df) <= 2 ? ' (ako zelené)' : ` (o ${num(o.i, Math.abs(df) + ' m')} ${df > 0 ? 'skôr' : 'neskôr'} ako zelené)`}${ok ? '' : ` – tu stratil ${num(o.i, fS(cmp[i].d) + ' s')}`}</span>`; }).join('')]); }
    { const q = blue[li];
      pts.push(['c', `<b>Svetlomodré</b> (ani nebrzdí, ani nepridáva):<span class="ln">${num(o.i, `${q.m} m (${fS(q.t, 1)} s)`)}.</span>${q.p >= 5 ? `<span class="ln">K tomu nie naplno ${num(o.i, q.p + ' m')}.</span>` : ''}` + (q.w ? `<span class="ln">Najdlhší úsek ${q.w} (${num(o.i, q.wm + ' m')}).</span>` : '')]); }
    { const base = i => li ? g.s[i].vmin : Math.max(...L.slice(1).map(x => x.s[i].vmin)), dv = D.segs.map((_, i) => ({ i, d: Math.round(o.s[i].vmin - base(i)) }));
      const lo = dv.filter(x => x.d <= -3).sort((a, b) => a.d - b.d).slice(0, 2), hi = dv.filter(x => x.d >= 3).sort((a, b) => b.d - a.d).slice(0, 1), who = li ? 'ako zelené' : 'ako najrýchlejšie z ostatných kôl';
      // Michal 20.12.: každá veta v samostatnom riadku (telefón)
      const ln = x => `<span class="ln">${x}</span>`;
      let t = `<b>Rýchlosť vo vrchole zákrut:</b>` + (lo.length ? lo.map(x => ln(`V ${x.i + 1}. zákrute pomalší o ${num(o.i, -x.d + ' km/h')} ${who}.`)).join('') : ln(`Nikde nebol pomalší o viac ako 2 km/h ${who}.`))
        + (hi.length ? ln(`V ${hi[0].i + 1}. zákrute rýchlejší o ${num(o.i, hi[0].d + ' km/h')}.`) : '');
      const vx = Math.round(Math.max(...o.lap.v)), vg = Math.round(Math.max(...g.lap.v)), dl = Math.round(o.lap.len - g.lap.len);
      t += ln(`Max. rýchlosť ${num(o.i, vx + ' km/h')}${li && vx !== vg ? ` (o ${Math.abs(vx - vg)} km/h ${vx > vg ? 'viac' : 'menej'} ako zelené)` : ''}.`) + (li && Math.abs(dl) >= 3 ? ln(`Stopa kola o ${num(o.i, Math.abs(dl) + ' m')} ${dl > 0 ? 'dlhšia' : 'kratšia'} ako zelené.`) : '');
      pts.push(['v', t]); }
    // záver
    const top = loss.slice(0, 2).map(c => c.i + 1), why0 = loss[0] ? lapWhy(D, loss[0].b, o, loss[0].i) : ''; // čo urobilo lepšie kolo inak
    let z;
    if (li === 0) z = !loss.length ? `Najrýchlejšie kolo (${fT(dur)}) a v každej zákrute najlepšie z porovnávaných kôl.`
      : `Najrýchlejšie kolo (${fT(dur)}). Keby ${zn(top)} zajazdil ako najlepšie z porovnávaných kôl, mohlo byť okolo ${num(o.i, tenth(pot))}.${why0 ? ` V ${loss[0].i + 1}. zákrute v ${LL[loss[0].b.i]} kole ${why0}.` : ''}`;
    else { const dd = dur - g.lap.dur / 1000;
      z = `O ${num(o.i, fS(dd) + ' s')} pomalšie ako zelené${gains.length ? `, ale v ${gains.length} ${gains.length === 1 ? 'zákrute' : 'zákrutách'} rýchlejšie` : ''}. `
        + (big ? `Najviac ho stála ${big.i + 1}. zákruta (${fS(big.d)} s) – možno predbiehal alebo mu niekto zavadzal. ` : '')
        + (loss.length ? `Keby ${zn(top)} zajazdil ako zelené, mohlo byť okolo ${num(o.i, tenth(pot))}${pot < g.lap.dur / 1000 - 0.005 ? ' – <b>najrýchlejšie kolo</b>' : ''}.${why0 && !big ? ` V ${loss[0].i + 1}. zákrute v zelenom kole ${why0}.` : ''}` : ''); }
    return `<div class="lrep ${kc(o.i)}"><div class="lrh"><b class="n">${LN[o.i][0].toUpperCase() + LN[o.i].slice(1)} kolo</b> <b class="n">${fT(dur)}</b> <span>${li + 1}. najrýchlejšie · ${esc(skDate(o.run.date))}, ${o.lap.n}. kolo</span></div>`
      + `<p class="lrz">${z.trim().split(/(?<=[.)]) (?=[A-ZÁČĎÉÍĽĹŇÓÔŔŠŤÚÝŽ0-9]|<b>|V \d|Keby|Najviac)/).join('<br>')}</p>${pts.length ? `<ul class="lrp">${pts.map(([k, t]) => `<li class="${k}"><i>${{ b: '🛑', c: '🔵', v: '🏍️' }[k]}</i><span>${t}</span></li>`).join('')}</ul>` : ''}</div>`;
  }).join('') + skip;
}

// ---------- Brzdné body ----------
// rozdiel brzdného bodu: do 2 m rovnako (presnosť GPS), 3 m pozor, 4 m a viac iný brzdný bod
const lineTxt = d => Math.abs(d) < 1 ? 'rovnako dlhá' : `o ${Math.round(Math.abs(d))} m ${d > 0 ? 'dlhšia' : 'kratšia'}`;
const brakeCls = dm => Math.abs(dm) <= 2 ? '' : Math.abs(dm) === 3 ? 'warn' : dm < 0 ? 'bad' : 'good';
function renderBrakes(D) {
  const ref = D.ref, notes = [];
  if ($('bWarn')) $('bWarn').hidden = String(D.ref.run.cls || '110') === '110'; // Michal 19.12.: iné motorky ešte neoverené
  // Michal 19.12.: mapa plyn/brzda – zelená = zrýchľuje (plyn), svetlomodrá = nezrýchľuje (plachtí, drží, jemne uberá), bordová = brzdí.
  // Ukazuje zelené kolo; podržaním času iného kola sa ukáže to kolo (ako v Prevodoch).
  const sv = $('bMap'), pics = D.laps.map(o => { const M = mapBase(sv, D.ref.run.shape, 440, 90), ph = phases(o); let g = M.base;
    for (let k = 0; k < NP;) { let e = k; while (e < NP && ph[e] === ph[k]) e++; g += M.line(k, e, PHC[ph[k]], 9, 'butt'); k = e; } // rovné konce: krátke úseky (2 m) boli guľky nakopené na sebe (Michal 19.12.)
    g += M.start; D.ref.s.forEach((s, i) => { g += M.lab(D.apexK ? D.apexK[i] : s.kmin, i + 1); }); M.fin(g); return sv.innerHTML; });
  const show1 = j => { sv.innerHTML = pics[j]; const x = D.laps[j]; $('bHoldT').innerHTML = `<span class="${kc(x.i)}"><b class="gmh"><i></i>${fT(x.lap.dur / 1000)}</b></span> <span class="sm">${LN[x.i]} kolo · ${esc(skDate(x.run.date))}, ${x.lap.n}. kolo</span>`;
    for (const b of $('bHold').querySelectorAll('button')) b.classList.toggle('on', +b.dataset.j === j); };
  $('bHold').innerHTML = D.laps.slice(1).map((x, j) => `<button class="ghb ${kc(x.i)}" data-j="${j + 1}"><i></i>${LN[x.i]} ${fT(x.lap.dur / 1000)}</button>`).join('') + `<p class="gexp" style="margin:2px 0 0;flex-basis:100%">${D.laps.length > 1 ? '<b>Podrž čas kola</b>, ktoré chceš vidieť na mape.' : ''}<span class="phll"><span class="phl"><i style="background:${PHC[0]}"></i>plný plyn</span> <span class="phl"><i style="background:${PHC[4]}"></i>zrýchľuje, nie naplno</span> <span class="phl"><i style="background:${PHC[1]}"></i>nezrýchľuje (uberá, drží)</span> <span class="phl"><i style="background:${PHC[5]}"></i>jemná brzda</span> <span class="phl"><i style="background:${PHC[2]}"></i>silná brzda</span> <span class="phl"><i style="background:${PHC[3]}"></i>obmedzovač</span></span></p>`;
  for (const b of $('bHold').querySelectorAll('button')) { const on = e => { e.preventDefault(); show1(+b.dataset.j); }, off = () => show1(0);
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off); b.addEventListener('contextmenu', e => e.preventDefault()); }
  show1(0);
  let maxI = 0, maxD = -1;
  // Michal 19.12.: každý údaj na vlastný riadok, všade rovnako
  const vyj = x => x.fm == null ? 'Plný plyn: nedal pred ďalšou zákrutou' : `Plný plyn: ${x.fm} m za vrcholom` + (x.pm >= 5 ? `<br>Prerušil zrýchľovanie: ${x.pm} m` : '');
  const ex = x => (x.flat ? 'V plnom, bez ubratia plynu' : x.nob ? 'Len ubral plyn, bez brzdy' : `Plachtí: ${D.m(x.kB) - D.m(x.kb)} m<br>Púšťa brzdu: ${D.m(x.kmin) - D.m(x.kR)} m pred vrcholom`) + '<br>' + vyj(x);
  const cards = D.segs.map((_, i) => { const r = ref.s[i];
    const allFlat = D.laps.every(o => o.s[i].flat); // rýchla zákruta v plnom: brzdný bod nemá zmysel
    return [allFlat ? 'v plnom, bez brzdenia' : `brzdí na ${D.m(r.kb)} m`, D.laps.map(o => {
      const s = o.s[i];
      if (allFlat) return crow(o.i, `${Math.round(s.vmin)} km/h`, ex(s));
      if (!o.i) return crow(0, `${D.m(r.kb)} m · ${Math.round(r.vmax)} km/h`, ex(r));
      const dm = D.m(s.kb) - D.m(r.kb), dt = s.t - r.t;
      if (Math.abs(dm) > maxD) { maxD = Math.abs(dm); maxI = i; }
      if (Math.abs(dm) >= 3) notes.push({ w: Math.abs(dm) * 10 + Math.abs(dt), t: `${Math.abs(dm) >= 4 ? '<b class="no">Iný brzdný bod</b>' : '<b class="wa">Pozor</b>'} – zákruta ${i + 1}: v ${LL[o.i]} kole brzdil ${num(o.i, `o ${Math.abs(dm)} m ${when(dm, 'neskôr', 'skôr')}`)}${Math.abs(dt) >= 0.02 ? ` a ${when(dt, 'stratil', 'získal')} ${num(o.i, fS(dt) + ' s')}` : ''}.` });
      return crow(o.i, `${Math.abs(dm) <= 2 ? 'rovnako' : `o ${Math.abs(dm)} m ${when(dm, 'neskôr', 'skôr')}`} · ${Math.round(s.vmax)} km/h`, ex(s), brakeCls(dm));
    })]; });
  D.segs.forEach((_, i) => D.laps.forEach(o => { const s = o.s[i], r = ref.s[i], cm = D.m(s.kB) - D.m(s.kb), rel = D.m(s.kmin) - D.m(s.kR), rr = D.m(r.kmin) - D.m(r.kR);
    if (!s.nob && cm >= 8 && s.coastT >= 0.25) notes.push({ w: 25 + cm, t: `<b class="wa">Plachtí</b> – zákruta ${i + 1}: v ${LL[o.i]} kole po ubratí plynu ${num(o.i, `${cm} m (${fS(s.coastT, 1)} s)`)} bez brzdy. Ideálne je brzdiť hneď.` });
    if (o.i && !s.nob && !r.nob && rr - rel >= 4) notes.push({ w: 25 + rr - rel, t: `<b class="no">Dobrzďuje</b> – zákruta ${i + 1}: v ${LL[o.i]} kole pustil brzdu až ${num(o.i, rel + ' m')} pred vrcholom (v zelenom ${num(0, rr + ' m')}) a v zákrute mal ${num(o.i, Math.round(s.vmin) + ' km/h')} (zelené ${num(0, Math.round(r.vmin))}).` });
  }));
  // výjazd: neskorší plný plyn ako v zelenom (≥5 m) a ubratie plynu po tom, čo už išiel naplno (≥5 m; v zelenom ≥8 m)
  D.segs.forEach((_, i) => { const nx = i + 1 < D.segs.length ? `za ${i + 1}. zákrutou (pred ${i + 2}.)` : `za ${i + 1}. zákrutou (cieľová rovinka)`, r = ref.s[i];
    D.laps.forEach(o => { const s = o.s[i];
      if (o.i && s.fm != null && r.fm != null && s.fm - r.fm >= 5) notes.push({ w: 28 + 3 * (s.fm - r.fm), t: `<b class="wa">Neskôr plný plyn</b> – ${nx}: v ${LL[o.i]} kole naplno až ${num(o.i, s.fm + ' m')} za vrcholom, v zelenom už ${num(0, r.fm + ' m')}.` });
      if (s.pm >= (o.i ? 5 : 8) && (!o.i || (r.fm != null && s.pm - r.pm >= 5))) notes.push({ w: 30 + 3 * s.pm, t: `<b class="wa">Prerušil zrýchľovanie</b> – ${nx}: v ${LL[o.i]} kole ${num(o.i, `${s.pm} m (${fS(s.pt, 1)} s)`)}${o.i ? `, v zelenom ${num(0, r.pm + ' m')}` : ''}. Tu sa dá držať plný plyn.` }); }); });
  notes.sort((a, b) => b.w - a.w);
  // Michal 19.12.: analýza v rozklikávacom okienku (nezaberá miesto).
  // Michal 20.12.: rozbor PO KOLÁCH od najrýchlejšieho – záver kola (podfarbený farbou kola) + max 3 body plus/mínus; starý zoznam zistení ostal dole rozklikávací.
  const all = notes.length ? `<details class="anlall"><summary>Všetky zistenia (${notes.length})</summary><ul class="why">${notes.slice(0, 20).map(n => `<li>${n.t}</li>`).join('')}</ul></details>` : '';
  $('bNotes').innerHTML = D.laps.length < 2 ? '<p>Pridaj ďalšie kolo na porovnanie.</p>'
    : `<details class="anl"><summary>📊 Analýza <span>rozbor ${D.laps.length} kôl</span></summary>${lapReports(D)}${all}</details>`;
  // Michal 19.12.: najprv len zoznam zákrut; ťuknutím sa otvorí mapka zákruty aj čísla (ďalším ťuknutím zavrie)
  if (st.zoom != null && st.zoom >= D.segs.length) st.zoom = null;
  const box = $('bZoomBox');
  $('bTable').innerHTML = `<h3 class="zlh">Zákruty – ťukni na zákrutu</h3><div class="zlist">${cards.map(([sub, rows], i) => `<div class="zitem${i === st.zoom ? ' zon' : ''}"><button class="zbtn" data-z="${i}"><b>Zákruta ${i + 1}</b><span>${sub}</span><i>${i === st.zoom ? '▲' : '▼'}</i></button>${i === st.zoom ? `<div class="zopen"></div><div class="gcard">${rows.join('')}</div>` : ''}</div>`).join('')}</div>`;
  const slot = $('bTable').querySelector('.zopen');
  if (slot) { slot.appendChild(box); box.hidden = false; brakeZoom(D, st.zoom); } else { box.hidden = true; $('bZoomHome').appendChild(box); }
}
function brakeZoom(D, i) {
  const r = D.ref.s[i], kbs = D.laps.map(o => o.s[i].kb);
  const a0 = Math.max(0, Math.min(...kbs) - 14), a1 = Math.min(NP - 1, Math.max(r.kmin, ...kbs) + 8);
  const pts = D.shape.slice(a0, a1 + 1); if (pts.length < 3) return;
  const svg = $('bZoom'), M = mapBase(svg, pts, 420), P = k => M.P(k - a0);
  const line = pts.map((_, k) => M.P(k).join(',')).join(' ');
  let g = `<polyline points="${line}" fill="none" stroke="var(--line)" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"/><polyline points="${line}" fill="none" stroke="var(--mute)" stroke-width="2" stroke-dasharray="6 6"/>`;
  // popis vrcholu mimo dráhy: na tú stranu, kde je od trate najďalej
  const [ax, ay] = P(r.kmin), all = pts.map((_, k) => M.P(k));
  const [ppx, ppy] = P(r.kmin - 2), [qx, qy] = P(r.kmin + 2), tl = Math.hypot(qx - ppx, qy - ppy) || 1, nx = -(qy - ppy) / tl, ny = (qx - ppx) / tl;
  const free = (x, y) => Math.min(...all.map(([u, v]) => Math.hypot(u - x, v - y)));
  const sd = [1, -1].map(sg => ({ sg, d: free(ax + nx * 55 * sg, ay + ny * 55 * sg) })).sort((u, v) => v.d - u.d)[0].sg;
  let lx = ax + nx * 55 * sd, ly = ay + ny * 55 * sd;
  let anc = Math.abs(nx) < 0.3 ? 'middle' : nx * sd > 0 ? 'start' : 'end';
  { const tw = 115, l0 = anc === 'start' ? lx : anc === 'end' ? lx - tw : lx - tw / 2; if (l0 < 4) { anc = 'start'; lx = 4; } else if (l0 + tw > M.W - 4) { anc = 'end'; lx = M.W - 4; } } // popis sa neoreže
  g += `<circle cx="${ax}" cy="${ay}" r="6" fill="var(--ink)"/>`; // vrchol zákruty (vysvetlené v legende nad mapou)
  D.laps.forEach((o, j) => { const s = o.s[i]; // zelené najväčšie dole, ďalšie kolá menšie navrch – vidno všetky
    // čiarka = ubral plyn (začiatok plachtenia), guľôčka = začal brzdiť, štvorček = pustil brzdu
    const [tx, ty] = P(s.kb), [ux, uy] = P(s.kb + 1), dl = Math.hypot(ux - tx, uy - ty) || 1, mx = -(uy - ty) / dl * 14, my = (ux - tx) / dl * 14;
    g += `<line x1="${tx - mx}" y1="${ty - my}" x2="${tx + mx}" y2="${ty + my}" stroke="${LC[o.i]}" stroke-width="5" stroke-linecap="round"/>`;
    const [x2, y2] = P(s.kR), h = 8 - j * 1.5; g += `<rect x="${x2 - h}" y="${y2 - h}" width="${2 * h}" height="${2 * h}" fill="${LC[o.i]}" stroke="#fff" stroke-width="2"/>`;
    if (!s.nob) { const [x, y] = P(s.kB); g += `<circle cx="${x}" cy="${y}" r="${14 - j * 3}" fill="${LC[o.i]}" stroke="#fff" stroke-width="3"/>`; }
  });
  // mierka 5 m
  const mpp = D.len / NP, n = Math.min(pts.length - 1, 4), p0 = M.P(0), p1 = M.P(n), px = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / (n * mpp) * 5;
  g += `<g transform="translate(16 ${M.H - 18})"><line x1="0" x2="${px}" y1="0" y2="0" stroke="var(--ink)" stroke-width="4"/><line x1="0" x2="0" y1="-6" y2="6" stroke="var(--ink)" stroke-width="2"/><line x1="${px}" x2="${px}" y1="-6" y2="6" stroke="var(--ink)" stroke-width="2"/><text x="${px + 8}" y="5" class="ax" text-anchor="start">5 m</text></g>`;
  M.fin(g);
  $('bZoomTitle').innerHTML = `<div class="zkey"><span><svg width="26" height="22"><line x1="13" y1="2" x2="13" y2="20" stroke="var(--ink)" stroke-width="5" stroke-linecap="round"/></svg> <b>čiarka</b> = ubral plyn</span><span><svg width="26" height="22"><circle cx="13" cy="11" r="9" fill="var(--ink)"/></svg> <b>guľôčka</b> = začal brzdiť</span><span><svg width="26" height="22"><rect x="5" y="3" width="16" height="16" fill="var(--ink)"/></svg> <b>štvorček</b> = pustil brzdu</span><span><svg width="26" height="22"><circle cx="13" cy="11" r="6" fill="var(--ink)" stroke="var(--mute)" stroke-width="0"/></svg> <b>čierna bodka</b> = vrchol zákruty</span><span class="sm mute">Farba značky = farba kola.</span></div>`;
  // Michal 20.12.: rozpísaný text pod mapkou zrušený – všetko je v prehľade kôl pod ňou
  $('bZoomLeg').innerHTML = ''; $('bZoomLeg').hidden = true;
}
// ---------- Zákruty ----------
function renderCorners(D) {
  const ref = D.ref;
  const exitV = (o, s) => o.lap.v[s.kx]; // výjazd: ~30 m za vrcholom, najďalej po koniec úseku zákruty
  // Michal 19.12.: veľká mapa – zelené kolo; PODRŽ čas iného kola → zákruty, kde bolo to kolo RÝCHLEJŠIE (čas prejazdu
  // od vstupu po výjazd = čas úseku zákruty), sa vysvietia jeho farbou a pri čísle je o koľko; ostatné sú sivé.
  const sv = $('zMap'), pics = D.laps.map(o => { const M = mapBase(sv, D.ref.run.shape, 440, 90); let g = M.base, lab = '';
    D.segs.forEach(([a, b], i) => { const d = o.s[i].t - ref.s[i].t, win = o.i && d <= -0.01;
      g += M.line(a, b, !o.i ? LC[0] : win ? LC[o.i] : '#c3d0e4', !o.i || win ? 10 : 6);
    });
    // číslo zákruty, kde bolo kolo rýchlejšie, je vyplnené farbou kola (aby bolo jasné, ku ktorej zákrute patrí čas)
    g += M.start; D.ref.s.forEach((s, i) => { const d = o.s[i].t - ref.s[i].t, w = o.i && d <= -0.01;
      g += w ? M.lab(D.apexK ? D.apexK[i] : s.kmin, i + 1, `fill:${LC[o.i]};stroke:#fff`, 'fill:#fff') : M.lab(D.apexK ? D.apexK[i] : s.kmin, i + 1);
      if (w) { const [cx, cy, ux, uy] = M.lastLab; lab += `<text x="${(cx + ux * 22).toFixed(1)}" y="${(cy + uy * 22 + 6).toFixed(1)}" text-anchor="${ux > 0.3 ? 'start' : ux < -0.3 ? 'end' : 'middle'}" class="zl zlt" fill="${LC[o.i]}" stroke="#fff" stroke-width="4" paint-order="stroke">−${fS(d)}</text>`; } }); M.fin(g + lab); return sv.innerHTML; });
  const wins = o => D.segs.reduce((n, _, i) => n + (o.s[i].t - ref.s[i].t <= -0.01 ? 1 : 0), 0);
  const show1 = j => { sv.innerHTML = pics[j]; const x = D.laps[j];
    $('zHoldT').innerHTML = `<span class="${kc(x.i)}"><b class="gmh"><i></i>${fT(x.lap.dur / 1000)}</b></span> <span class="sm">${LN[x.i]} kolo · ${esc(skDate(x.run.date))}, ${x.lap.n}. kolo</span>${j ? `<div class="zwin">${wins(x) ? `Rýchlejšie ako zelené v ${wins(x) === 1 ? 'zákrute' : 'zákrutách'}: ${D.segs.map((_, i) => ({ i, d: x.s[i].t - ref.s[i].t })).filter(q => q.d <= -0.01).map(q => `<b class="${kc(x.i)}">${q.i + 1}.</b> o ${fS(q.d)} s`).join(', ')}` : 'Nebolo rýchlejšie ako zelené v žiadnej zákrute.'}</div>` : ''}`;
    for (const b of $('zHold').querySelectorAll('button')) b.classList.toggle('on', +b.dataset.j === j); };
  $('zHold').innerHTML = D.laps.slice(1).map((x, j) => `<button class="ghb ${kc(x.i)}" data-j="${j + 1}"><i></i>${LN[x.i]} ${fT(x.lap.dur / 1000)}</button>`).join('') + (D.laps.length > 1 ? `<p class="gexp" style="margin:2px 0 0;flex-basis:100%"><b>Podrž čas kola</b> – na mape sa vysvietia zákruty, kde bolo rýchlejšie ako zelené, a o koľko sekúnd.</p>` : '');
  for (const b of $('zHold').querySelectorAll('button')) { const on = e => { e.preventDefault(); show1(+b.dataset.j); }, off = () => show1(0);
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off); b.addEventListener('contextmenu', e => e.preventDefault()); }
  show1(0);
  const items = D.segs.map((_, i) => {
    const T = D.target[i], rt = ref.s[i].t - T.t, r = ref.s[i];
    // Michal 20.12.: Analýza v Zákrutách zrušená; pod tabuľkou zákruty len krátky súhrn – kde sa dá ešte získať (najlepší prejazd z iných jázd)
    const sum = rt >= 0.03 ? `V jazde ${esc(T.w)} bol o <b>${fS(rt)} s</b> rýchlejší ako v zelenom kole: v strede <b>${Math.round(T.v)} km/h</b>, na výjazde <b>${Math.round(T.e)} km/h</b>.`
      : D.laps.length > 1 ? 'Zelené kolo je tu najlepší prejazd zo všetkých jázd na tomto okruhu.' : 'Toto kolo je tu najlepší prejazd zo všetkých jázd na tomto okruhu.';
    const best = D.laps.reduce((x, o) => o.s[i].t < x.s[i].t ? o : x);
    // Michal 20.12.: detail zákruty = vždy rovnaká tabuľka (riadok = údaj, stĺpec = kolo), žiadny dlhý text
    const L = D.laps, cell = (o, v) => `<td class="n ${kc(o.i)}">${v}</td>`, row = (t, f) => `<tr><th>${t}</th>${L.map(o => cell(o, f(o, o.s[i]))).join('')}</tr>`;
    const rows = [`<div class="gnw"><table class="gnt ztab"><tr><th></th>${L.map(o => `<th class="${kc(o.i)}"><i></i></th>`).join('')}</tr>`
      + row('Čas prejazdu (s)', (o, x) => fS(x.t))
      + (L.length > 1 ? row('Oproti zelenému', (o, x) => { const d = x.t - r.t; return !o.i ? '–' : Math.abs(d) < 0.01 ? '=' : (d > 0 ? '+' : '−') + fS(d); }) : '')
      + row('Vrchol (km/h)', (o, x) => Math.round(x.vmin))
      + row('Výjazd (km/h)', (o, x) => Math.round(exitV(o, x)))
      + row('Stupeň', (o, x) => x.gmin + '.')
      + (L.every(o => o.sl) ? row('Stopa (m)', o => Math.round(o.sl[i])) : '')
      + row('Za najlepším (s)', (o, x) => x.t - T.t < 0.03 ? '✓' : '+' + fS(x.t - T.t))
      + `</table></div><p class="zbest">${sum}</p>`];
    return [D.laps.length > 1 ? `najrýchlejšie: <b class="${kc(best.i)}" style="color:var(--kt)">● ${LN[best.i]}</b>` : `prejazd ${fS(ref.s[i].t)} s`, rows, T];
  });
  $('zNotes').innerHTML = ''; // Michal 20.12.: Analýza (zistenia) v Zákrutách zrušená – súhrn je pri každej zákrute
  if (st.zz != null && st.zz >= D.segs.length) st.zz = null;
  setTimeout(() => { if (st.zz != null && $('zzMap')) lineMap($('zzMap'), D, st.zz); }, 0);
  $('zTable').innerHTML = `<h3 class="zlh">Zákruty – ťukni na zákrutu</h3><div class="zlist">${items.map(([sub, rows, T], i) => `<div class="zitem${i === st.zz ? ' zon' : ''}"><button class="zbtn" data-zz="${i}"><b>Zákruta ${i + 1}</b><span>${sub}</span><i>${i === st.zz ? '▲' : '▼'}</i></button>${i === st.zz ? `<div class="gcard"><svg id="zzMap" class="mmap zzmap"></svg><p class="zzleg">Čiara = stopa kola (GPS). Bodka = vrchol.</p>${rows.join('')}</div>` : ''}</div>`).join('')}</div>`;
}

// Michal 19.12.: detail zákruty so stopou každého kola podľa GPS (farba kola; zelené najhrubšie dole)
function lineMap(svg, D, i) {
  const [a, b] = D.segs[i], R0 = D.refXY; if (!R0) { svg.outerHTML = '<p class="sm">Stopa nie je k dispozícii.</p>'; return; }
  // výrez okolo vrcholu (±30 m), aby boli rozdiely stopy (1–4 m) viditeľné
  const ap = D.apexK ? D.apexK[i] : D.ref.s[i].kmin, w = Math.round(30 / (D.len / NP)), k0 = Math.max(0, Math.max(a, ap - w)), k1 = Math.min(NP - 1, Math.min(b, ap + w));
  const L = D.laps.map(o => { const P = xy(o.run, o.lap); if (!P) return null; let ox = 0, oy = 0; for (let k = 0; k < NP; k++) { ox += P[k][0] - R0[k][0]; oy += P[k][1] - R0[k][1]; } ox /= NP; oy /= NP;
    return { o, pts: P.slice(k0, k1 + 1).map(([x, y]) => [x - ox, y - oy]) }; }).filter(Boolean);
  const all = L.flatMap(l => l.pts), xs = all.map(p => p[0]), ys = all.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), W = 420, pad = 26;
  const sc = Math.min((W - 2 * pad) / Math.max(1, x1 - x0), (380 - 2 * pad) / Math.max(1, y1 - y0)), H = Math.round((y1 - y0) * sc + 2 * pad);
  const P = ([x, y]) => [(pad + (x - x0) * sc).toFixed(1), (H - pad - (y - y0) * sc).toFixed(1)];
  const ln = pts => pts.map(p => P(p).join(',')).join(' ');
  const ref = L.find(l => !l.o.i) || L[0];
  // dráha = kde jazdil vo všetkých jazdách na okruhu (okraje = krajné stopy), inak len pás okolo zeleného kola
  let g = '';
  L.forEach((l, j) => { g += `<polyline points="${ln(l.pts)}" fill="none" stroke="${LC[l.o.i]}" stroke-width="${Math.max(2.5, 6 - j * 1.2)}" stroke-linecap="round" stroke-linejoin="round" opacity=".95"/>`; });
  const ak = ap - k0; if (ak >= 0 && ak < ref.pts.length) { const [x, y] = P(ref.pts[ak]); g += `<circle cx="${x}" cy="${y}" r="6" fill="var(--ink)"/>`; }
  const px = 5 * sc; g += `<g transform="translate(14 ${H - 20})"><line x1="0" x2="${px}" y1="0" y2="0" stroke="var(--ink)" stroke-width="4"/><text x="${px + 8}" y="6" class="ax" text-anchor="start">5 m</text></g>`;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.innerHTML = g;
}

// Okraje dráhy v okolí zákruty z jázd na okruhu: bočná odchýlka každého kola od zeleného (GPS posun výjazdu odčítaný),
// 3. a 97. percentil + 0,5 m. Ak je kôl málo (<12), vráti null.

// ---------- Sektory ----------
// 4 sektory (Michal 19.12.): S1 od štartu, ďalšie začínajú na hranici úsekov (v polovici medzi zákrutami, nie v zákrute),
// čo najbližšie k štvrtinám dĺžky trate
function bigSectors(D) {
  // Michal 19.12.: vždy 4 sektory, hranica len medzi zákrutami (na hranici úsekov), najbližšie k štvrtinám dĺžky.
  // Sektor s jednou zákrutou nedáva zmysel (ak má trať ≥8 zákrut): pridá sa mu susedná zákruta z tej strany, kde je jeho hranica
  // na dlhšej rovinke – rovinka má byť v sektore celá, s výjazdom pred ňou aj zákrutou za ňou (Il Sagittario: 1–3 | 4–5 | 6–9 | 10–13).
  const n = D.segs.length, k = Math.min(4, n), cut = [0]; // cut = index úseku, ktorým sektor začína
  for (let q = 1; q < k; q++) { const T = q * NP / k; let bi = -1, bd = 1e9;
    for (let i = cut[cut.length - 1] + 1; i <= n - (k - q); i++) { const d = Math.abs(D.segs[i][0] - T); if (d < bd) { bd = d; bi = i; } }
    cut.push(bi); }
  if (n >= 8) {
    const gap = i => D.segs[i][1] - D.segs[i][0]; // dĺžka úseku zákruty i (≈ polovice rovín okolo nej)
    for (let it = 0; it < 8; it++) {
      const sz = cut.map((f, g) => (g + 1 < k ? cut[g + 1] : n) - f), g = sz.findIndex(z => z < 2); if (g < 0) break;
      // hranica pred sektorom (cut[g]) leží medzi zákrutami cut[g]-1 a cut[g]; za sektorom medzi cut[g+1]-1 a cut[g+1]
      const before = g > 0 && sz[g - 1] > 1 ? gap(cut[g] - 1) + gap(cut[g]) : -1, after = g + 1 < k && sz[g + 1] > 1 ? gap(cut[g + 1] - 1) + gap(cut[g + 1]) : -1;
      if (before < 0 && after < 0) break;
      if (before >= after) cut[g]--; else cut[g + 1]++;
    }
  }
  return cut.map((f, g) => { const t = g + 1 < cut.length ? cut[g + 1] - 1 : n - 1; return { f, t, a: D.segs[f][0], b: D.segs[t][1] }; });
}
function renderSectors(D) {
  const ref = D.ref, G = bigSectors(D);
  const tS = (o, g) => { let t = 0; for (let i = g.f; i <= g.t; i++) t += o.s[i].t; return t; };
  const lS = (o, g) => { if (!o.sl) return null; let t = 0; for (let i = g.f; i <= g.t; i++) t += o.sl[i]; return t; };
  const fastestIn = g => D.laps.reduce((x, o) => tS(o, g) < tS(x, g) ? o : x);
  const gOf = i => G.findIndex(g => i >= g.f && i <= g.t);
  const bd = D.ref.s.map((q, i) => D.apexK ? D.apexK[i] : q.kmin);
  // štítok sektora: miesto v sektore čo najďalej od čísel zákrut, hraníc, iných štítkov a iných častí trate (Michal 19.12.: nesmú sa prekrývať)
  const placed = [];
  const drawSec = () => cornerMap('sMap', D, M => G.map((g, n) => { if (!n) placed.length = 0; const B = bd.map(k => M.P(k)).concat(G.map(h => M.P(h.a))), T = []; let best = -1, mid = g.a;
    for (let k = 0; k < NP; k += 3) if (k < g.a - 2 || k > g.b + 2) T.push(M.P(k));
    for (let k = g.a + 3; k < g.b - 3; k += 2) { const [px, py] = M.P(k), dd = (A, add = 0) => Math.min(1e9, ...A.map(([u, v]) => Math.hypot(u - px, v - py) + add)), d = Math.min(dd(B), dd(placed, -10), dd(T, 12)); if (d > best) { best = d; mid = k; } }
    const [x, y] = M.P(mid); placed.push([x, y]);
    return `${n ? M.gate(g.a).svg : ''}<rect x="${x - 20}" y="${y - 14}" width="40" height="28" rx="8" fill="#e8892b" stroke="#fff" stroke-width="2"/><text x="${x}" y="${y + 6}" text-anchor="middle" font-size="18" font-weight="800" fill="#fff">S${n + 1}</text>`; }).join(''), i => LC[fastestIn(G[gOf(i)]).i]);
  const rows = G.map((g, n) => { const w = fastestIn(g), rt = tS(ref, g), rl = lS(ref, g);
    return [`zákruty ${g.f + 1}–${g.t + 1}${D.laps.length > 1 ? ` · najrýchlejšie: <b class="${kc(w.i)}" style="color:var(--kt)">● ${LN[w.i]}</b>` : ''}`, D.laps.slice().sort((u, v) => tS(u, g) - tS(v, g)).map((o, r) => { const t = tS(o, g), d = t - tS(w, g), l = lS(o, g);
      return crow(o.i, `${r + 1}.  ${fS(t)} s${r ? ` · +${fS(d)}` : ''}`, `${LN[o.i]} kolo${l != null ? ` · stopa ${Math.round(l)} m${o.i && rl != null ? ` (${lineTxt(l - rl)} ako zelené)` : ''}` : ''}`, D.laps.length > 1 && !r ? 'good' : ''); })]; });
  // Michal 20.12.: okienko Celé kolo je kvôli STOPE – v JEDNOM riadku: čas · dĺžka stopy (navy rámček) · rozdiel času a stopy oproti zelenému
  const foot = `<div class="gcard tot"><div class="gch"><b>Celé kolo – čas a stopa</b><span>stopa = dĺžka kola podľa GPS</span></div>${D.laps.map(o => { const d = (o.lap.dur - ref.lap.dur) / 1000, dl = Math.round(o.lap.len - ref.lap.len);
    return `<div class="gcr ${kc(o.i)} totr"><i></i><div><b>${fT(o.lap.dur / 1000)}</b><span class="stb">${fN(o.lap.len)} m</span>${o.i ? `<span class="tdf">${(d > 0 ? '+' : '−') + fS(d)} s · ${dl ? `${dl > 0 ? '+' : '−'}${Math.abs(dl)} m` : '= m'}</span>` : ''}</div></div>`; }).join('')}</div>`;
  // ideálne kolo dňa = súčet najlepších sektorov zo všetkých vybraných kôl dňa
  // Michal 19.12.: interaktívne ideálne kolo LEN z porovnávaných kôl (najlepší prejazd každej zákruty), mapa vo farbách kôl
  const segT = (o, i) => o.s[i].t;
  const src = D.segs.map((_, i) => D.laps.reduce((x, o) => segT(o, i) < x.t ? { o, t: segT(o, i) } : x, { o: null, t: 1e9 }));
  const ideal = src.reduce((s2, x) => s2 + x.t, 0), sIdeal = G.reduce((s2, g) => s2 + Math.min(...D.laps.map(o => tS(o, g))), 0);
  // Michal 19.12.: základ mapy = ideálne kolo zo sektorov (farba sektora = najrýchlejšie kolo v ňom);
  // PODRŽ oranžové tlačidlo → mapa ukáže ideálne kolo zo zákrut (farba úseku = kolo s najlepším prejazdom), pustíš → späť.
  const drawIdl = () => cornerMap('sMap', D, M => G.map((g, n) => n ? M.gate(g.a).svg : '').join(''), i => LC[src[i].o.i]);
  st.ideal = false;
  $('sNotes').innerHTML = `<div class="idl2"><button class="idl idlA" id="idlBtn"><span>Ideálne kolo zo zákrut</span><b>${fT(ideal)}</b><small>najlepší prejazd každej zákruty · <u>PODRŽ</u> = ukáže na mape</small></button><div class="idl idlB"><span>Ideálne kolo zo sektorov</span><b>${fT(sIdeal)}</b><small>najlepší sektor z porovnávaných kôl</small></div></div><p class="sonmap" id="sOnMap" hidden></p>`; // Michal 20.12.: riadok „Na mape…“ zrušený
  $('sBest').innerHTML = `Najrýchlejšie kolo <b>${fT(ref.lap.dur / 1000)}</b>`;
  const idl = ''; // Michal 20.12.: „Ideálne kolo zo zákrut je poskladané takto“ zrušené (farby na mape po podržaní to ukážu)
  drawSec();
  { const b = $('idlBtn'), on = e => { e.preventDefault(); b.classList.add('on'); drawIdl(); }, off = () => { if (!b.classList.contains('on')) return; b.classList.remove('on'); drawSec(); };
    b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); b.addEventListener('pointercancel', off); b.addEventListener('contextmenu', e => e.preventDefault()); }
  if (st.ss != null && st.ss >= G.length) st.ss = null;
  $('sTable').innerHTML = `${idl}<h3 class="zlh">Sektory – ťukni na sektor</h3><div class="zlist">${rows.map(([sub, rr], n) => `<div class="zitem${n === st.ss ? ' zon' : ''}"><button class="zbtn" data-ss="${n}"><b>Sektor ${n + 1}</b><span>${sub}</span><i>${n === st.ss ? '▲' : '▼'}</i></button>${n === st.ss ? `<div class="gcard"><svg id="ssMap" class="mmap"></svg>${rr.join('')}</div>` : ''}</div>`).join('')}</div><div class="gcards">${foot}</div>`;
  if (st.ss != null && $('ssMap')) { const g = G[st.ss], w = fastestIn(g), M = mapBase($('ssMap'), D.shape, 300); let h = M.base + M.line(g.a, g.b, LC[w.i], 10) + M.start + G.map((q, n) => n ? M.gate(q.a).svg : '').join('');
    for (let i = g.f; i <= g.t; i++) h += M.lab(bd[i], i + 1); M.fin(h); }
}

// ---------- Grafy ----------
function reasons(D, o, i) {
  const s = o.s[i], r = D.ref.s[i], out = [];
  const dv = s.vmin - r.vmin; if (Math.abs(dv) >= 1) out.push(`v zákrute ${num(o.i, `o ${Math.round(Math.abs(dv))} km/h ${when(dv, 'rýchlejšie', 'pomalšie')}`)}`);
  const db = D.m(s.kb) - D.m(r.kb); if (Math.abs(db) >= 3) out.push(`brzdil ${num(o.i, `o ${Math.abs(db)} m ${when(db, 'neskôr', 'skôr')}`)}`);
  const dx = s.vmax - r.vmax; if (Math.abs(dx) >= 1.5) out.push(`pred brzdením ${num(o.i, `o ${Math.round(Math.abs(dx))} km/h ${when(dx, 'rýchlejšie', 'pomalšie')}`)}`);
  const dr = s.rmax - r.rmax; if (Math.abs(dr) >= 150) out.push(`otáčky ${num(o.i, `${when(dr, 'vyššie', 'nižšie')} o ${fN(Math.round(Math.abs(dr) / 50) * 50)}`)}`);
  const st2 = x => x.dn.reduce((a, q) => a + q.from - q.to, 0), so = st2(s), sr = st2(r);
  if (so !== sr) out.push(`podradil ${num(o.i, `o ${so} ${plural(so, 'stupeň', 'stupne', 'stupňov')}`)} (zelené o ${num(0, sr)})`);
  if (s.gmin !== r.gmin) out.push(`v zákrute na ${num(o.i, s.gmin + '.')} stupni (zelené ${num(0, r.gmin + '.')})`);
  return out;
}
function renderCharts(D) {
  const ref = D.ref, lines = [];
  for (const o of D.laps.slice(1)) {
    const dt = (o.lap.dur - ref.lap.dur) / 1000;
    const top = D.segs.map((_, i) => ({ i, d: o.s[i].t - ref.s[i].t })).filter(x => Math.abs(x.d) >= 0.05).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 3);
    lines.push(`<li>${chip(o.i)} kolo je ${num(o.i, `o ${fS(dt, 3)} s ${when(dt, 'pomalšie', 'rýchlejšie')}`)} ako zelené.${top.map(x => { const rs = reasons(D, o, x.i); return ` Sektor ${x.i + 1}: ${when(x.d, 'stratil', 'získal')} ${num(o.i, fS(x.d) + ' s')}${rs.length ? ' – ' + rs.join(', ') : ''}.`; }).join('')}</li>`);
  }
  $('mcHead').innerHTML = D.laps.length < 2 ? '<p>Pridaj ďalšie kolo: hore v zozname ťukni na jeho čas.</p>' : `<ul class="why">${lines.join('')}</ul>`;
  $('mcCoach').innerHTML = coach(D);
  drawCharts();
}

// ---------- Zhodnotenie pre Matiasa: kde bol lepší, kde horší, na čo sa zamerať ----------
// rady vždy z jeho najrýchlejšieho prejazdu danej zákruty (aj keď bol v pomalšom kole)
const zlist = arr => arr.length === 1 ? `zákrute ${arr[0]}` : `zákrutách ${arr.slice(0, -1).join(', ')} a ${arr[arr.length - 1]}`;
// Michal 19.12.: „Zhodnotenie porovnávania“ – 3 body z dát porovnávaných kôl + rada na konci
function coach(D) {
  if (D.laps.length < 2) return '<h3>Zhodnotenie porovnávania</h3><p>Pridaj ďalšie kolo na porovnanie.</p>';
  const L = D.laps, g = L[0], oth = L.slice(1), n = D.segs.length, pts = [], tips = [];
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  const gName = o => chip(o.i);
  // 1) kde zelené kolo získalo najviac a prečo
  const gain = D.segs.map((_, i) => ({ i, d: avg(oth.map(o => o.s[i].t)) - g.s[i].t })).sort((a, b) => b.d - a.d);
  const top = gain.filter(x => x.d >= 0.03).slice(0, 2);
  if (top.length) {
    const why = x => { const i = x.i, r = g.s[i], w = [];
      const gs = oth.map(o => o.s[i].gmin), hi = gs.filter(v => v < r.gmin).length, lo = gs.filter(v => v > r.gmin).length;
      if (hi > oth.length / 2) { w.push(`išlo na ${num(0, r.gmin + '.')} stupni, ostatné prevažne na ${Math.round(avg(gs.filter(v => v < r.gmin)))}. – nižšie otáčky, motorka je pokojnejšia a stabilnejšia`); tips.push(`zákrutu ${i + 1} skúsiť na ${r.gmin}. stupni ako v zelenom kole`); }
      else if (lo > oth.length / 2) { w.push(`išlo na nižšom ${num(0, r.gmin + '.')} stupni – viac ťahu na výjazde`); tips.push(`zákrutu ${i + 1} skúsiť na ${r.gmin}. stupni ako v zelenom kole`); }
      const dv = r.vmin - avg(oth.map(o => o.s[i].vmin)); if (dv >= 1) { w.push(`vo vrchole o ${num(0, Math.round(dv) + ' km/h')} rýchlejšie`); if (tips.length < 2 && !tips.some(t => t.includes(`zákrutu ${i + 1}`))) tips.push(`v zákrute ${i + 1} vziať do vrcholu viac rýchlosti (${Math.round(r.vmin)} km/h)`); }
      const db = avg(oth.map(o => D.m(o.s[i].kb))) - D.m(r.kb); if (!r.nob && Math.abs(db) >= 3) w.push(`ubral plyn o ${num(0, Math.round(Math.abs(db)) + ' m')} ${db < 0 ? 'neskôr' : 'skôr'}`);
      const fo = oth.map(o => o.s[i].fm).filter(v => v != null); if (r.fm != null && fo.length) { const df = avg(fo) - r.fm; if (df >= 4) w.push(`naplno o ${num(0, Math.round(df) + ' m')} skôr za vrcholom`); }
      return w; };
    const w0 = why(top[0]);
    pts.push(`<b>Kde rozhodlo ${gName(g)} kolo:</b> najviac získalo v zákrute ${top[0].i + 1} (${num(0, fS(top[0].d) + ' s')} pred ostatnými)${w0.length ? ' – ' + w0.join(', ') : ''}.${top[1] ? ` Ďalej v zákrute ${top[1].i + 1} (${num(0, fS(top[1].d) + ' s')})${(w => w.length ? ' – ' + w.join(', ') : '')(why(top[1]))}.` : ''}`);
  } else pts.push(`<b>${gName(g)} kolo</b> nemá žiadnu zákrutu, kde by bolo výrazne rýchlejšie – vyhralo vyrovnanosťou.`);
  // 2) vyrovnanosť: kde boli iné kolá lepšie a o koľko
  const w = oth.map(o => { const z = D.segs.map((_, i) => ({ i, d: o.s[i].t - g.s[i].t })).filter(x => x.d <= -0.01); return { o, z, sum: -z.reduce((a, x) => a + x.d, 0), lap: (o.lap.dur - g.lap.dur) / 1000 }; }).sort((a, b) => b.z.length - a.z.length);
  const b0 = w[0], G = bigSectors(D), tS = (o, q) => { let t = 0; for (let i = q.f; i <= q.t; i++) t += o.s[i].t; return t; };
  const lostS = G.map((q, k) => { const f = L.reduce((x, o) => tS(o, q) < tS(x, q) ? o : x); return f !== g ? `S${k + 1} (${LN[f.i]} o ${fS(tS(g, q) - tS(f, q))} s)` : ''; }).filter(Boolean);
  if (b0.z.length) pts.push(`<b>Vyrovnanosť:</b> ${gName(b0.o)} kolo bolo rýchlejšie ako zelené v ${b0.z.length} ${b0.z.length === 1 ? 'zákrute' : 'zákrutách'} (${b0.z.map(x => x.i + 1).join(', ')}), spolu len o ${num(b0.o.i, fS(b0.sum) + ' s')}, a aj tak je celé kolo o ${num(b0.o.i, fS(b0.lap, 2) + ' s')} pomalšie.${lostS.length ? ` Zelené prehralo sektor ${lostS.join(', ')}.` : ''} ${b0.sum < 0.2 ? 'Rozdiely sú malé – jazdí vyrovnane, čas sa rozhoduje v 2–3 zákrutách.' : 'Tu je rezerva – keby spojil najlepšie zákruty, bol by rýchlejší.'}`);
  else pts.push(`<b>Vyrovnanosť:</b> zelené kolo bolo najrýchlejšie takmer vo všetkých zákrutách – ostatné kolá nemajú čo ponúknuť.`);
  // 3) súvislosť: čo majú rýchlejšie kolá spoločné (plachtenie, plný plyn, rýchlosť vo vrchole)
  const corr = (x, y) => { const mx = avg(x), my = avg(y); let a = 0, b = 0, c = 0; x.forEach((v, k) => { a += (v - mx) * (y[k] - my); b += (v - mx) ** 2; c += (y[k] - my) ** 2; }); return b && c ? a / Math.sqrt(b * c) : 0; };
  const T = L.map(o => o.lap.dur / 1000);
  const okF = D.segs.map((_, i) => L.every(o => o.s[i].fm != null));
  const M = [
    { k: 'coast', v: L.map(o => o.s.reduce((a, q) => a + (q.nob ? 0 : Math.max(0, q.coastT)), 0)), good: -1, f: v => fS(v, 1) + ' s', t: 'menej plachtia (medzera medzi ubratím plynu a brzdou)', tip: 'po ubratí plynu hneď brzdiť, neplachtiť' },
    { k: 'fm', v: L.map(o => o.s.reduce((a, q, i) => a + (okF[i] ? q.fm : 0), 0)), good: -1, f: v => Math.round(v) + ' m', t: 'skôr idú naplno za vrcholmi (súčet metrov od vrcholu po plný plyn)', tip: 'za vrcholom skôr otvoriť plyn naplno' },
    { k: 'vmin', v: L.map(o => avg(o.s.map(q => q.vmin))), good: 1, f: v => fS(v, 1) + ' km/h', t: 'majú vyššiu rýchlosť vo vrcholoch zákrut (priemer)', tip: 'skôr pustiť brzdu a vziať do zákruty viac rýchlosti' }
  ].map(m => ({ ...m, r: corr(m.v, T) * -m.good })).filter(m => m.r >= 0.6).sort((a, b) => b.r - a.r);
  if (M.length) { const m = M[0]; pts.push(`<b>Čo majú rýchlejšie kolá spoločné:</b> ${m.t}: ${L.map(o => `${LN[o.i]} ${num(o.i, m.f(m.v[L.indexOf(o)]))}`).join(' · ')}.`); if (!(m.k === 'vmin' && tips.some(t => t.includes('do vrcholu')))) tips.push(m.tip); }
  else pts.push(`<b>Čo majú rýchlejšie kolá spoločné:</b> plachtenie, plný plyn ani rýchlosť vo vrcholoch sa medzi kolami jasne nelíšia – rozdiel robí stopa a jednotlivé zákruty.`);
  if (!tips.length) tips.push('kratšie brzdiť a skôr pustiť brzdu – vziať do zákrut viac rýchlosti');
  return `<h3>Zhodnotenie porovnávania</h3><ol class="why coach">${pts.map(t => `<li>${t}</li>`).join('')}</ol><div class="rada">👉 <b>Rada:</b> ${tips.slice(0, 2).join('; ')}.</div>`;
}
function drawCharts() {
  const D = cur; if (!D || st.tab !== 'grafy' || $('p-mychron').hidden) return;
  const ref = D.ref.lap;
  const S = f => D.laps.map(o => ({ a: f(o), c: LC[o.i] })).reverse();
  chart('mcDelta', D.laps.length > 1 ? D.laps.slice(1).map(o => ({ a: o.lap.t.map((t, k) => t - ref.t[k]), c: LC[o.i] })).reverse() : [{ a: ref.t.map(() => 0), c: LC[0] }], { h: 140, zero: true, fmt: v => (v > 0 ? '+' : v < 0 ? '−' : '') + fS(v, 1) + ' s', title: 'Rozdiel za zeleným (hore = stráca)' });
  chart('mcSpeed', S(o => o.lap.v), { h: 230, fmt: v => Math.round(v) + '', title: 'Rýchlosť km/h · bodka = brzdí', brakes: true });
  chart('mcRpm', S(o => o.lap.r), { h: 200, fmt: v => fN(v), title: 'Otáčky' });
  chart('mcGear', D.laps.map(o => ({ a: o.lap.g, c: LC[o.i], off: -0.08 * o.i })).reverse(), { h: 120, min: 1.5, max: 4.5, ticks: [2, 3, 4], fmt: v => v + '.', title: 'Prevodový stupeň', step: true });
  // malá mapa nad grafmi (Michal 19.12.): sivá trať, priblížený úsek navy, krúžok = miesto čiary v grafe
  document.querySelectorAll('.hbar').forEach(x => { x.classList.toggle('off', zv.b - zv.a > NP - 1); x.textContent = zv.b - zv.a > NP - 1 ? 'Najprv priblíž graf dvoma prstami' : '◀ ťahaj do boku ▶'; });
  const M = mapBase($('mcMap'), D.shape, 150, 24); let g = M.base + M.line(0, NP, '#c3d0e4', 6);
  if (zv.b - zv.a < NP - 1) g += M.line(Math.floor(zv.a), Math.ceil(zv.b), '#fff', 11) + M.line(Math.floor(zv.a), Math.ceil(zv.b), '#1b2a4a', 7);
  g += M.start + `<circle id="mcDot" r="9" cx="-20" cy="-20" fill="#e8892b" stroke="#fff" stroke-width="3"/>`;
  M.fin(g); D.P = M.P;
  setCur(curK);
}
// priblíženie grafov dvoma prstami (Michal 19.12.): zv = viditeľný úsek kola v bodoch 0..NP
let zv = { a: 0, b: NP }, hbRaf = 0;
function chart(id, series, o) {
  const K0 = Math.max(0, Math.floor(zv.a) - 1), K1 = Math.min(NP - 1, Math.ceil(zv.b) + 1);
  const D = cur, svg = $(id), W = Math.max(240, svg.parentElement.clientWidth), H = o.h, L = 54, R = 10, T = 22, Bm = 18;
  let mn = o.min ?? Infinity, mx = o.max ?? -Infinity;
  if (o.min == null) for (const s of series) for (let k = K0; k <= K1; k++) { const v = s.a[k]; if (v < mn) mn = v; if (v > mx) mx = v; }
  if (o.zero) { const q = Math.max(Math.abs(mn), Math.abs(mx), 0.1); mn = -q; mx = q; }
  else if (o.min == null) { const p = (mx - mn) * 0.06 || 1; mn -= p; mx += p; }
  const x = k => L + (W - L - R) * (k - zv.a) / (zv.b - zv.a), y = v => T + (H - T - Bm) * (1 - (v - mn) / (mx - mn));
  let g = `<text x="4" y="14" class="ct">${esc(o.title)}</text><clipPath id="cp-${id}"><rect x="${L}" y="0" width="${W - L - R}" height="${H}"/></clipPath><g clip-path="url(#cp-${id})">`;
  D.segs.forEach(([a, b], i) => {
    if (i % 2) g += `<rect x="${x(a)}" y="${T}" width="${x(b) - x(a)}" height="${H - T - Bm}" class="sband"/>`;
    g += `<line x1="${x(a)}" x2="${x(a)}" y1="${T}" y2="${H - Bm}" class="sline"/><text x="${(x(Math.max(a, zv.a)) + x(Math.min(b, zv.b))) / 2}" y="${H - 4}" class="sn">${i + 1}</text>`;
  });
  const ticks = o.ticks || [mn + (mx - mn) * 0.1, (mn + mx) / 2, mx - (mx - mn) * 0.1].map(v => o.zero ? v : Math.round(v / (mx > 1000 ? 500 : 5)) * (mx > 1000 ? 500 : 5));
  if (o.zero) ticks.splice(1, 1, 0);
  let tk = ''; for (const v of ticks) tk += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 6}" y="${y(v) + 4}" class="ax">${esc(o.fmt(v))}</text>`;
  for (const s of series) {
    let p = '';
    for (let k = K0; k <= K1; k++) { const v = s.a[k] + (s.off || 0); if (o.step && k > K0) p += `${x(k).toFixed(1)},${y(s.a[k - 1] + (s.off || 0)).toFixed(1)} `; p += `${x(k).toFixed(1)},${y(v).toFixed(1)} `; }
    g += `<polyline points="${p}" fill="none" stroke="${s.c}" stroke-width="2.4" stroke-linejoin="round"/>`;
  }
  if (o.brakes) for (const l of D.laps) for (const r of l.s) if (r.kb >= K0 && r.kb <= K1) g += `<circle cx="${x(r.kb)}" cy="${y(l.lap.v[r.kb])}" r="5" fill="${LC[l.i]}" stroke="#fff" stroke-width="1.5"/>`;
  g += `</g>${tk}<line class="cur" x1="-9" x2="-9" y1="${T}" y2="${H - Bm}"/>`;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H);
  svg.innerHTML = g; svg.dataset.l = L; svg.dataset.r = R; svg.dataset.w = W;
}
let curK = -1;
function setCur(k) {
  curK = k; const D = cur; if (!D) return;
  for (const id of ['mcDelta', 'mcSpeed', 'mcRpm', 'mcGear']) {
    const svg = $(id), l = svg.querySelector('.cur'); if (!l) continue;
    const L = +svg.dataset.l, W = +svg.dataset.w, R = +svg.dataset.r, xx = k < 0 || k < zv.a || k > zv.b ? -9 : L + (W - L - R) * (k - zv.a) / (zv.b - zv.a);
    l.setAttribute('x1', xx); l.setAttribute('x2', xx);
  }
  const dot = $('mcDot'), out = $('mcRead');
  if (k < 0) { if (dot) dot.setAttribute('cx', -20); out.innerHTML = 'Prejdi prstom po grafe a uvidíš hodnoty na tom mieste trate. Dvoma prstami graf priblížiš a posunieš po kole.'; return; }
  if (dot && D.P) { const [px, py] = D.P(k); dot.setAttribute('cx', px); dot.setAttribute('cy', py); }
  out.innerHTML = `<b>${D.m(k)} m</b>` + D.laps.map(o => { const L = o.lap, d = L.t[k] - D.ref.lap.t[k];
    return `<span class="rd">${chip(o.i)} ${num(o.i, `${Math.round(L.v[k])} km/h · ${fN(L.r[k])} ot. · ${L.g[k]}. st.${o.i ? ` · ${d >= 0 ? '+' : '−'}${fS(d)} s` : ''}`)}</span>`; }).join('');
}
function kFromEvent(e, svg) {
  const r = svg.getBoundingClientRect(), L = +svg.dataset.l, W = +svg.dataset.w, R = +svg.dataset.r;
  const x = (e.clientX - r.left) * W / r.width;
  return Math.max(0, Math.min(NP - 1, Math.round(zv.a + (x - L) / (W - L - R) * (zv.b - zv.a))));
}

// ---------- udalosti ----------
function init() {
  $('mcFile').addEventListener('change', e => { addFiles([...e.target.files]); e.target.value = ''; });
  // Michal 20.12.: na telefóne len veta – súbory z MyChronu sa nahrávajú na počítači (fotka výsledkov ostáva)
  if (matchMedia('(pointer:coarse)').matches && !matchMedia('(pointer:fine)').matches) { $('mcUp').hidden = true; $('mcHelp').hidden = true; $('mcPhone').hidden = false; }
  if (window.showDirectoryPicker) { $('mcDirBox').hidden = false; $('mcFileTxt').textContent = 'Vybrať súbory ručne';
    $('mcDir').addEventListener('click', () => scanDir(false).catch(e => note(e.name === 'AbortError' ? 'Priečinok sa nevybral (okno sa zavrelo alebo si nepovolil prístup). Klikni znova na „Načítať nové z MyChronu“.' : 'Priečinok sa nepodarilo prečítať (' + e.message + ').')));
    $('mcDirNew').addEventListener('click', () => scanDir(true).catch(e => note(e.name === 'AbortError' ? 'Priečinok sa nevybral (okno sa zavrelo alebo si nepovolil prístup). Klikni znova na „Načítať nové z MyChronu“.' : 'Priečinok sa nepodarilo prečítať (' + e.message + ').'))); }
  const page = $('p-vyjazdy');
  page.addEventListener('dragover', e => { e.preventDefault(); page.classList.add('drop'); });
  page.addEventListener('dragleave', e => { if (e.target === page) page.classList.remove('drop'); });
  page.addEventListener('drop', e => { e.preventDefault(); page.classList.remove('drop'); addFiles([...e.dataTransfer.files]); });

  $('mcRuns').addEventListener('toggle', e => {
    const d = e.target; if (!d.matches || !d.matches('details')) return;
    if (d.classList.contains('dc')) { if (d.open) st.openC = d.dataset.c; else if (st.openC === d.dataset.c) st.openC = ''; }
    if (d.classList.contains('dday')) { if (d.open) st.openD = d.dataset.d; else if (st.openD === d.dataset.d) st.openD = ''; }
    save();
  }, true);
  $('mcRuns').addEventListener('click', e => {
    const more = e.target.closest('[data-more]'); if (more) { st.dnkN = st.dnkN || {}; st.dnkN[more.dataset.more] = (st.dnkN[more.dataset.more] || PAGE) + PAGE; save(); render(); return; }
    if (e.target.closest('[data-allc]')) { st.onlyC = null; st.openC = ''; render(); return; }
    const box = e.target.closest('.drun'); if (!box) return;
    const run = st.runs.find(r => r.id === box.dataset.rid);
    const c = e.target.closest('.chip');
    if (c) { sel = { rid: run ? run.id : box.dataset.rid || '?', li: +c.dataset.li }; added = false; sheet(); return; }
    if (e.target.closest('.ledit') && run) { st.editRun = st.editRun === run.id ? null : run.id; save(); render(); return; }
    const del = e.target.closest('.ddel');
    if (del) {
      if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = 'Naozaj vymazať? Ťukni ešte raz'; del.classList.add('main'); setTimeout(() => { if (del.isConnected) { delete del.dataset.sure; del.textContent = 'Vymazať výjazd'; del.classList.remove('main'); } }, 4000); return; }
      if (run) { st.runs = st.runs.filter(r => r !== run); st.pick = (st.pick || []).filter(k => !k.startsWith(run.id + '#')); st.editRun = null; save(); }
      const kind = box.dataset.kind, ci = +box.dataset.ci;
      if ((kind === 'm' || kind === 'r') && ci >= 0) RD.del(kind, +box.dataset.i, RD.db.circuits[ci]);
      render(); return;
    }
  });
  $('dnkBar').addEventListener('click', e => {
    const b = e.target.closest('button[data-a]'); if (b && b.dataset.a === 'close' && !sel) { $('dnkBar').hidden = true; return; } if (!b || !sel) return;
    const run = st.runs.find(r => r.id === sel.rid && r.laps && r.laps[sel.li]), k = run ? run.id + '#' + run.laps[sel.li].n : '';
    if (b.dataset.a === 'add') { const circ = r => (st.runs.find(x => x.id === r.split('#')[0]) || {}).circuit; const before = st.pick.length; st.pick = st.pick.filter(x => circ(x) === run.circuit); if (st.pick.length !== before) st.sectors = null; if (st.pick.length >= 4 && !st.pick.includes(k)) { const dur = x => { const r = st.runs.find(q => q.id === x.split('#')[0]), l = r && r.laps.find(q => String(q.n) === x.split('#')[1]); return l ? l.dur : 1e12; }; st.pick.sort((a, b) => dur(a) - dur(b)); st.pick.pop(); } if (st.pick.length < 4 && !st.pick.includes(k)) st.pick.push(k); added = true; save(); render(); return; }
    if (b.dataset.a === 'rem') { st.pick = st.pick.filter(x => x !== k); sel = null; save(); render(); return; }
    if (b.dataset.a === 'open') { sel = null; sheet(); closeDnk(); RD.show('mychron'); return; } // Michal 19.12.: po odchode z Denníka sa všetko zavrie
    sel = null; sheet();
  });
  $('goDnk').addEventListener('click', () => RD.show('vyjazdy'));
  $('mcRuns').addEventListener('change', e => {
    const inp = e.target.closest('[data-f]'); if (!inp) return;
    const run = st.runs.find(r => r.id === inp.closest('.drun').dataset.rid), f = inp.dataset.f; if (!run) return;
    run[f] = f === 'front' || f === 'rear' ? inp.value.replace(/\D/g, '').slice(0, 3) : inp.value.trim().slice(0, 30);
    if (f === 'cls') { if (!run.cls) run.cls = CLS(); st.pick = (st.pick || []).filter(k => !k.startsWith(run.id + '#')); const db = window.RD && RD.db; if (db) { if (!db.bikes.includes(run.cls)) db.bikes.push(run.cls); for (const c of db.circuits) for (const x of c.sessions || []) if (x.mc === run.id) x.cls = run.cls; RD.save(); } note(`Výjazd ${run.time} je teraz pri motorke ${run.cls}.`); }
    save(); render();
  });
  $('mcPick').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'pkAdd') { // Michal 20.12.: z Analýzy ukáž v Denníku len okruh porovnávaných kôl
      const r0 = st.runs.find(x => (st.pick || [])[0] && x.id === st.pick[0].split('#')[0]);
      closeDnk(); if (r0) { st.onlyC = r0.circuit; st.openC = r0.circuit; st.openD = ''; } RD.show('vyjazdy'); render(); scrollTo(0, 0); return; }
    if (b.classList.contains('pkdel')) { const i = st.pick.indexOf(b.dataset.k); if (i >= 0) st.pick.splice(i, 1); }
    else return;
    save(); render();
  });
  $('mcTabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { st.tab = b.dataset.t; closeAnl(); save(); render(); } });
  $('sTable').addEventListener('click', e => { const c = e.target.closest('button[data-ss]'); if (c) { const z = +c.dataset.ss; st.ss = st.ss === z ? null : z; render(); const b = $('sTable').querySelector(`button[data-ss="${z}"]`); if (b) window.scrollTo({ top: b.getBoundingClientRect().top + window.scrollY - 190, behavior: 'smooth' }); } });
  $('zTable').addEventListener('click', e => { const c = e.target.closest('button[data-zz]'); if (c) { const z = +c.dataset.zz; st.zz = st.zz === z ? null : z; save(); render(); const b = $('zTable').querySelector(`button[data-zz="${z}"]`); if (b) window.scrollTo({ top: b.getBoundingClientRect().top + window.scrollY - 190, behavior: 'smooth' }); } });
  $('bTable').addEventListener('click', e => { const c = e.target.closest('button[data-z]'); if (c) { const z = +c.dataset.z; st.zoom = st.zoom === z ? null : z; save(); render(); const b = $('bTable').querySelector(`button[data-z="${z}"]`); if (b) window.scrollTo({ top: b.getBoundingClientRect().top + window.scrollY - 190, behavior: 'smooth' }); } });
  $('gWhich').addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (b) { st.gmap = b.dataset.k; save(); render(); } });
  $('mcEdit').addEventListener('click', () => {
    edit = !edit; $('mcEdit').classList.toggle('main', edit);
    $('mcEdit').textContent = edit ? 'Hotovo so sektormi' : 'Upraviť sektory';
    $('mcEditHint').hidden = !edit;
  });
  // vodorovné lišty medzi grafmi (Michal 19.12.): pomalé posúvanie priblíženého grafu do boku
  document.querySelectorAll('.hbar').forEach(bar => { let hx = null;
    bar.addEventListener('pointerdown', e => { hx = e.clientX; bar.setPointerCapture(e.pointerId); });
    bar.addEventListener('pointermove', e => { if (hx == null) return; const span = zv.b - zv.a; if (span > NP - 1) return;
      const dk = (e.clientX - hx) / bar.clientWidth * span * 0.6; hx = e.clientX;
      let a = Math.max(0, Math.min(NP - span, zv.a - dk)); zv = { a, b: a + span };
      if (!hbRaf) hbRaf = requestAnimationFrame(() => { hbRaf = 0; drawCharts(); }); });
    const end = () => { hx = null; }; bar.addEventListener('pointerup', end); bar.addEventListener('pointercancel', end); });
  $('mcZoomOut').addEventListener('click', () => { zv = { a: 0, b: NP }; $('mcZoomOut').hidden = true; drawCharts(); });
  $('mcAuto').addEventListener('click', () => { st.sectors = null; save(); render(); });
  for (const id of ['mcDelta', 'mcSpeed', 'mcRpm', 'mcGear']) {
    const svg = $(id);
    // 1 prst = čiara s hodnotami (pomalšie, menej citlivé), 2 prsty = priblížiť/oddialiť a posúvať po kole
    const ptr = new Map(); let one = null, two = null, raf = 0;
    const frac = cx => { const r = svg.getBoundingClientRect(), L = +svg.dataset.l, W = +svg.dataset.w, R = +svg.dataset.r; return ((cx - r.left) * W / r.width - L) / (W - L - R); };
    const pxK = dx => { const r = svg.getBoundingClientRect(), L = +svg.dataset.l, W = +svg.dataset.w, R = +svg.dataset.r; return dx * W / r.width / (W - L - R) * (zv.b - zv.a); };
    const startOne = e => { one = { x: e.clientX, k: kFromEvent(e, svg) }; setCur(one.k); };
    const startTwo = () => { const [p, q] = [...ptr.values()]; two = { d: Math.abs(p.x - q.x) || 1, a: zv.a, b: zv.b, km: zv.a + frac((p.x + q.x) / 2) * (zv.b - zv.a) }; };
    svg.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; svg.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX }); if (ptr.size === 1) startOne(e); else if (ptr.size === 2) startTwo(); });
    svg.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') { setCur(kFromEvent(e, svg)); return; }
      if (!ptr.has(e.pointerId)) return; ptr.get(e.pointerId).x = e.clientX;
      if (ptr.size >= 2 && two) { const [p, q] = [...ptr.values()], d = Math.abs(p.x - q.x) || 1;
        const span = Math.max(15, Math.min(NP, (two.b - two.a) * two.d / d)), f = frac((p.x + q.x) / 2);
        let a = two.km - f * span; a = Math.max(0, Math.min(NP - span, a)); zv = { a, b: a + span };
        if (!raf) raf = requestAnimationFrame(() => { raf = 0; drawCharts(); $('mcZoomOut').hidden = zv.b - zv.a > NP - 1; }); }
      else if (one) setCur(Math.max(0, Math.min(NP - 1, Math.round(one.k + pxK(e.clientX - one.x) * 0.5))));
    });
    const up = e => { ptr.delete(e.pointerId); if (ptr.size < 2) two = null; if (ptr.size === 1) { const [p] = [...ptr.values()]; one = { x: p.x, k: curK }; } if (!ptr.size) one = null; };
    svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
    svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !edit) setCur(-1); });
    svg.addEventListener('click', e => {
      if (!edit || !cur) return;
      const k = kFromEvent(e, svg);
      const b = cur.segs.map(s => s[0]);
      const near = b.findIndex(x => x && Math.abs(x - k) <= 8);
      if (near > 0) b.splice(near, 1); else if (k > 8 && k < NP - 8) b.push(k);
      st.sectors = b.sort((x, y) => x - y).map(x => x / NP); save(); render();
    });
  }
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(render, 150); });
  render(); ready.then(() => { tidy(); render(); sample(); });
}

// prvé otvorenie: nahrá sa vzorka z 9. 8. 2026 (2 výjazdy), aby bolo čo pozerať aj v telefóne
async function sample() {
  if (loaded && st.vzorka === 1 && st.runs.some(r => r.file === 's0765.xrk' || r.file === 's0767.xrk')) { // vzorka bez stopy: doplniť polohy
    st.vzorka = 2;
    try { const o = await (await fetch('mc-vzorka.json', { cache: 'no-cache' })).json();
      for (const v of o.runs) { const r = st.runs.find(x => x.id === v.id); if (r && v.o) { r.o = v.o; for (const l of r.laps) { const q = v.laps.find(x => x.n === l.n); if (q && q.p) l.p = q.p; } } }
      save(); render(); } catch (e) { st.vzorka = 1; }
    return;
  }
  if (!loaded || st.vzorka || st.runs.length) return;
  try {
    const r = await fetch('mc-vzorka.json', { cache: 'no-cache' }); const o = await r.json();
    if (st.runs.length) return;
    st.runs = o.runs; st.vzorka = 1; save(); render();
  } catch (e) {}
}
// po odchode z Denníka cez menu sa rozbalené okruhy a dni zavrú (ostane len aktuálny okruh, dni zatvorené)
// Michal 19.12. 21:42: v Denníku majú byť po návrate VŠETKY okruhy zatvorené a okno „Pridať do Analýzy“ zavreté (zakrývalo posledný okruh)
// Michal 20.12.: po odchode zo záložky alebo z Analýzy je všetko zatvorené (sektory, zákruty, detail brzdy) – otvorí sa až ťuknutím
function closeAnl() { st.ss = null; st.zz = null; st.zoom = null; }
function closeDnk() { st.onlyC = null; st.openC = ''; st.openD = ''; st.editRun = null; sel = null; sheet(); save(); render(); }
// samokontrola dát (test/kontrola.js, dá sa spustiť aj v konzole: MCUI.test.check()) – každý výjazd MyChronu musí byť v Denníku práve raz a dať sa otvoriť
function selfCheck() {
  const db = window.RD && RD.db, out = { runs: st.runs.length, laps: 0, issues: [] }; if (!db) return out;
  const seen = new Map(), clss = [...new Set(st.runs.map(r => r.cls).concat(db.bikes || []))];
  for (const cls of clss) {
    const names = db.circuits.map(c => c.name);
    const circs = db.circuits.concat([...new Set(st.runs.filter(r => r.cls === cls && !names.includes(r.circuit)).map(r => r.circuit))].map(n => ({ name: n, sessions: [], rivals: [] })));
    for (const c of circs) for (const it of dnkItems(c, cls)) {
      if (it.kind === 'm' && (it.s.mc || it.s.src) && !it.run) out.issues.push(`bez dát MyChronu: ${c.name} ${cls} ${it.s.date} ${it.s.time}`);
      if (it.run) { const k = it.run.id; if (seen.has(k)) out.issues.push(`dvakrát v Denníku: ${k} (${seen.get(k)} a ${c.name})`); else seen.set(k, c.name); }
    }
  }
  for (const r of st.runs) { if (!seen.has(r.id)) out.issues.push(`chýba v Denníku: ${r.circuit} ${r.cls} ${r.date} ${r.time}`);
    for (const l of r.laps || []) { out.laps++; if (!l.t || !l.t.length || !l.v || !l.v.length) out.issues.push(`kolo bez dát: ${r.circuit} ${r.date} ${r.time} kolo ${l.n}`); } }
  return out;
}
window.MCUI = { render: () => render(), show: () => { closeAnl(); render(); sample(); }, closeDnk, test: { st: () => st, render, check: selfCheck, data: () => data(), fn: { phases, partThrottle, accelOf, accelBest, locEnvelope, envelope } } };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
