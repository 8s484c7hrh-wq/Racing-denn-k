// Výsledky z fotky (Michal 20.12.): fotka obrazovky s výsledkami → appka ju prečíta v telefóne (Tesseract, zadarmo, offline)
// → nájde Matiasa (#26 / meno) a jeho triedu → kontrola → Uložiť → v Denníku pri dni riadok „🏁 Výsledky“.
// Ukladá sa LEN Matias: miesto, najlepší čas, víťaz (meno, číslo) a strata na víťaza. Súperov neukladáme (fotka ostáva v telefóne).
(function () {
  'use strict';
  const NUM = 26, NAME = /ba[l1i][aáàd4][zž2]|mat[iy]a?s|matyas/i; // OCR číta „Baláž“ aj ako „Baldz“
  const MON = { jan: 1, feb: 2, mar: 3, apr: 4, máj: 5, maj: 5, jún: 6, jun: 6, júl: 7, jul: 7, aug: 8, sep: 9, okt: 10, nov: 11, dec: 12 };
  // čas kola „1:01,783“, „01:06.671“, „58.017“, „59,569“; celkový čas „13:11.369“
  const TIME = /(?<![\d:.,])(?:(\d{1,2}):)?(\d{1,2})[.,](\d{3})(?!\d)/g;
  const times = s => { const o = []; let m; TIME.lastIndex = 0; while ((m = TIME.exec(s))) o.push((+m[1] || 0) * 60 + +m[2] + +m[3] / 1000); return o; };
  const isLap = t => t >= 25 && t < 180;
  const clsOf = s => /\b1[6b][0O]\b/.test(s) ? '160' : /\b11[0O]\b|GP\s?110/i.test(s) ? '110' : /GP\s?2\b|\b19[0O]\b/i.test(s) ? '190' : '';
  const clean = s => s.replace(/[€¢£]ast\b/g, 'časť').replace(/[€¢£]as[tť]/g, 'časť').replace(/[|\\[\]{}®©™=_~«»“”"']/g, ' ').replace(/\s+/g, ' ').trim();

  function typOf(t) {
    if (/kvalifik|qualif|\bQP\s?\d|\bQ\d\b|időmér/i.test(t)) return 'Kvalifikácia';
    if (/preteky|\brace\b|\bRC\s?\d|z[aá]vod|verseny|futam/i.test(t)) return 'Preteky';
    if (/tr[eé]ning|practice|test|free|szabad|vo[lľ]n|\bFP\s?\d/i.test(t)) return 'Tréning';
    return '';
  }
  function dateOfText(t) {
    let m = t.match(/(\d{1,2})[./](\d{1,2})[./](20\d\d)/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    m = t.match(/(\d{1,2})\.\s*([a-záéíóúýäôčďľňŕšťž]{3})[a-záéíóúýäôčďľňŕšťž]*\s+(20\d\d)/i);
    if (m && MON[m[2].toLowerCase()]) return `${m[3]}-${String(MON[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return '';
  }
  // dátum z fotky (XMP DateCreated alebo EXIF „2025:06:14 16:04:38“)
  function dateOfBytes(buf) {
    const s = new TextDecoder('latin1').decode(buf.slice(0, Math.min(buf.byteLength, 262144)));
    let m = s.match(/DateCreated>(20\d\d)-(\d\d)-(\d\d)T(\d\d:\d\d)/); if (m) return { date: `${m[1]}-${m[2]}-${m[3]}`, time: m[4] };
    m = s.match(/(20\d\d):(\d\d):(\d\d) (\d\d:\d\d):\d\d/); if (m) return { date: `${m[1]}-${m[2]}-${m[3]}`, time: m[4] };
    return null;
  }
  // riadok tabuľky: pozícia, číslo, meno, najlepšie kolo, celkový čas, trieda
  function row(line) {
    const L = clean(line), ts = times(L), laps = ts.filter(isLap), tot = ts.filter(t => t >= 180);
    const head = L.split(/\s(?=\d{1,2}:\d{2}[.,]\d{3}|\d{2}[.,]\d{3})/)[0];
    const ints = (head.replace(/^\W*\w?\W*(?=\d)/, m => /\d\]|x\]/i.test(m) ? ' ' : m).match(/(?<![\w:.,#+])\d{1,3}(?![\w:.,\]])/g) || []).map(Number);
    const hash = head.match(/#\s?(\d{1,3})/), dot = head.match(/^\s*(\d{1,2})\.\s/), pic = L.match(/(?:110|160|GP2|GP110)\s+(\d{1,2})\./);
    const STOP = /^(P\d+|L\d+|To|Lap|Time|Gap|OHVALE|Ohvale|Onvala|Omvale|MiniGP|Junior|GP\S*|Lead|Fa|FE|E3|Ea|EE|F3|W\.*)$/i;
    const words = head.split(/\s+/); while (words.length && /^(\W+|\S{1,2}\]|[A-Za-z][A-Za-z0-9]?)$/.test(words[0]) && !/^\d+\.?$/.test(words[0])) words.shift(); let nm = [], started = false;
    for (const w of words) { if (/^[A-Za-zÀ-žĀ-ž][A-Za-zÀ-žĀ-ž.'-]+$/.test(w) && !STOP.test(w)) { nm.push(w); started = true; if (nm.length >= 4) break; } else if (started) break; }
    const name = nm.join(' '), pre = nm.length ? head.slice(0, head.indexOf(nm[0])) : head, preInts = (pre.match(/(?<![\w:.,#+])\d{1,3}(?![\w:.,\]])/g) || []).map(Number);
    let pos = dot ? +dot[1] : ints.length ? ints[0] : null, num = hash ? +hash[1] : preInts.length > 1 ? preInts[1] : null;
    if (pic) pos = +pic[1];
    const ni = ints.indexOf(NUM); if (!dot && !hash && ni > 0 && NAME.test(L)) { pos = ints[ni - 1]; num = NUM; }
    return { pos, num, name: name.trim(), best: laps.length ? Math.min(...laps) : null, total: tot.length ? tot[0] : null, cls: clsOf(L) };
  }

  // hlavná funkcia: text z fotky → výsledok Matiasa
  function parse(text, opt = {}) {
    const lines = text.split(/\n/).map(s => s.trim()).filter(Boolean);
    const card = lines.some(l => /^\d{1,2}\.\s*#\d+/.test(clean(l)));
    let mi = lines.findIndex(l => new RegExp('(^|[^\\d])' + NUM + '([^\\d:.,]|$)').test(l) && NAME.test(l));
    if (mi < 0) mi = lines.findIndex(l => NAME.test(l) && !/kolo|lap|zajazdil|right|rights/i.test(l));
    const header = lines.slice(0, 8).find(l => typOf(l) && /\d|MiniGP|Ohvale|QP|RC/i.test(l)) || lines.find(l => typOf(l)) || '';
    const nm = (header.match(/(MiniGP|Mini\s?GP|Junior|Ohvale|QP\s?\d|RC\s?\d|FP\s?\d|\d+\s*-\s*FIM|110\s*-\s*160|Q\d|Race|Preteky|Kvalifik|Tr[eé]ning|Free|Practice|Voľn|Testovac).*$/i) || [header])[0];
    const out = { ok: mi >= 0, typ: typOf(header) || typOf(text), nazov: clean(nm).replace(/\s*Results$/i, ''), date: dateOfText(text), cls: '', poz: null, best: null, gap: null, down: 0, win: null };
    if (mi < 0) return out;
    // blok jazdca: v kartách (Live/Results) od jeho riadku po ďalšieho jazdca, v tabuľke jeden riadok
    let blk = [lines[mi]];
    if (card) for (let j = mi + 1; j < lines.length && !/^\d{1,2}\.\s*#\d+/.test(clean(lines[j])); j++) blk.push(lines[j]);
    const B = blk.join(' '), me = row(lines[mi]), Bl = B.replace(/To\s*P1:?\s*\S+|Gap:?\s*\S+|Diff\S*\s*\S+/gi, ' ');
    const all = times(text).filter(isLap).sort((a, b) => a - b), floor = all.length ? 0.8 * all[Math.floor(all.length / 2)] : 25;
    const lapsB = times(Bl).filter(t => isLap(t) && t >= floor);
    out.best = lapsB.length ? Math.min(...lapsB) : null;
    out.poz = me.pos; out.cls = clsOf(B) || clsOf(header) || opt.cls || '';
    const toP1 = B.match(/To\s*P1:?\s*(\d{1,2}(?::\d{2})?[.,]\d{3}|\d+\s*l\s*p)/i);
    if (toP1) { if (/l\s*p/i.test(toP1[1])) out.down = parseInt(toP1[1]); else out.gap = times(toP1[1])[0]; }
    const p9 = B.match(/\bP(\d{1,2})\b/); if (card && p9 && !out.poz) out.poz = +p9[1];
    // ostatné riadky (len pre víťaza a poradie v triede – neukladajú sa)
    const rows = card
      ? lines.map((l, j) => /^\d{1,2}\.\s*#\d+/.test(clean(l)) ? (() => { const r = row(l); const nx = lines.slice(j, j + 4).join(' '); const lp = times(nx).filter(isLap); r.best = r.best || (lp.length ? lp[0] : null); r.cls = clsOf(lines.slice(j, j + 5).join(' ')); r.idx = j; return r; })() : null).filter(Boolean)
      : lines.map((l, j) => Object.assign(row(l), { idx: j })).map(r => (r.pos >= 60 && (r.pos = null), r)).filter(r => r.name && (r.pos != null || r.cls) && (r.best || !all.length) && !typOf(r.name));
    for (const r of rows) if (r.best && r.best < floor) r.best = null;
    const cls = out.cls, same = r => !r.cls || !cls || r.cls === cls;
    const mixed = new Set(rows.map(r => r.cls).filter(Boolean)).size > 1 || /Junior GP110/i.test(text) && /MiniGP 110/i.test(text);
    let win = null;
    if (mixed) { // viac tried naraz (Kecskemét): 110 = MiniGP 110 + Junior GP110 spolu, poradie podľa najlepšieho kola
      const rs = rows.filter(r => same(r) && r.best).sort((a, b) => a.best - b.best);
      if (rs.length && out.best) { out.poz = rs.filter(r => r.best < out.best - 0.0005).length + 1; win = rs[0]; }
    } else win = rows.find(r => r.pos === 1 && same(r) && r.num !== NUM && r.idx < mi) || null;
    if (win && win.name && !NAME.test(win.name)) {
      out.win = { num: win.num, name: win.name, best: win.best };
      if (out.gap == null && !out.down) {
        if (out.typ === 'Preteky' && win.total && me.total) out.gap = me.total - win.total;
        else if (win.best && out.best) out.gap = out.best - win.best;
      }
    } else if (out.poz === 1) out.win = null;
    if (out.gap != null) out.gap = Math.round(out.gap * 1000) / 1000;
    return out;
  }

  // ---------- čítanie fotky (Tesseract v prehliadači, súbory v /ocr, po prvom stiahnutí offline) ----------
  let worker = null;
  async function ocr(file, say, opt) {
    opt = opt || {};
    if (!worker) {
      if (!window.Tesseract) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'ocr/tesseract.min.js'; s.onload = ok; s.onerror = () => no(new Error('Čítačku sa nepodarilo načítať – skús to s internetom.')); document.head.appendChild(s); });
      say('Pripravujem čítačku (prvýkrát sa sťahuje asi 7 MB)…');
      const base = new URL('ocr/', location.href).href;
      worker = await Tesseract.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base, gzip: true });
    }
    // tmavé tabuľky (Speedhive) aj svetlé (Live) – prevod na čiernobiele, tmavé otočí
    const img = await createImageBitmap(file), cv = document.createElement('canvas'), k = img.width < (opt.max ? 1600 : 1000) ? 2 : 1;
    cv.width = img.width * k; cv.height = img.height * k; const g = cv.getContext('2d'); g.drawImage(img, 0, 0, cv.width, cv.height);
    const d = g.getImageData(0, 0, cv.width, cv.height), p = d.data; let sum = 0;
    // harmonogram (Michal 20.12.): farebné riadky (červené/ružové) – max. kanál, čierny text ostane tmavý, farba pozadia zbelie
    for (let i = 0; i < p.length; i += 4) { const y = opt.max ? Math.min(255, Math.max(p[i], p[i + 1], p[i + 2]) * 1.15) : (p[i] * 299 + p[i + 1] * 587 + p[i + 2] * 114) / 1000; p[i] = p[i + 1] = p[i + 2] = y; sum += y; }
    if (sum / (p.length / 4) < 110) for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = 255 - p[i];
    if (opt.max) { // čiary tabuľky (Kecskemét) pletú čítanie – vybieli len SÚVISLÉ dlhé tmavé čiary (nie stĺpec časov pod sebou)
      const W = cv.width, Hh = cv.height, dk = (x, y) => p[(y * W + x) * 4] < 140, wipe = (x, y) => { const i = (y * W + x) * 4; p[i] = p[i + 1] = p[i + 2] = 255; }, del = [];
      // tmavé pásy (deň „SATURDAY | 08.08.2026“ bielym na čiernom) a vodorovné čiary: riadok z väčšej časti tmavý → otočiť farby
      for (let y = 0; y < Hh; y++) { let n = 0; for (let x = 0; x < W; x++) if (dk(x, y)) n++; if (n > W * 0.4) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; p[i] = p[i + 1] = p[i + 2] = 255 - p[i]; } }
      for (let y = 0; y < Hh; y++) for (let x = 0, r = 0; x <= W; x++) { if (x < W && dk(x, y)) r++; else { if (r > W * 0.2) for (let k = x - r; k < x; k++) del.push(k, y); r = 0; } }
      for (let x = 0; x < W; x++) for (let y = 0, r = 0; y <= Hh; y++) { if (y < Hh && dk(x, y)) r++; else { if (r > Math.max(60, Hh * 0.03)) for (let k = y - r; k < y; k++) del.push(x, k); r = 0; } }
      for (let i = 0; i < del.length; i += 2) wipe(del[i], del[i + 1]);
    }
    g.putImageData(d, 0, 0);
    const r = await worker.recognize(cv);
    return r.data.text;
  }

  // ---------- uloženie a zobrazenie ----------
  const $ = id => document.getElementById(id), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fT = t => { if (t == null || isNaN(t)) return ''; const m = Math.floor(t / 60), s = t - m * 60; return (m ? m + ':' + (s < 10 ? '0' : '') : '') + s.toFixed(3).replace('.', ','); };
  const pT = s => { const t = times(String(s || '').replace(/\s/g, '')); return t.length ? t[0] : (String(s).trim() ? NaN : null); };
  const skD = iso => { const m = String(iso).match(/(\d{4})-(\d\d)-(\d\d)/); return m ? `${+m[3]}. ${+m[2]}. ${m[1]}` : ''; };
  const TYPS = ['Tréning', 'Kvalifikácia', 'Preteky'];

  function circOnDate(iso) { // okruh podľa dňa: výjazdy v Denníku / MyChrone v ten deň
    const db = RD.db, sk = skD(iso);
    for (const c of db.circuits) if ((c.sessions || []).some(s => s.date === sk) || (c.results || []).some(r => r.date === iso)) return c;
    const st = window.MCUI && MCUI.test && MCUI.test.st && MCUI.test.st(), run = st && st.runs.find(r => r.date === iso);
    return run ? db.circuits.find(c => c.name === run.circuit) : null;
  }
  function circByText(text) {
    const t = text.toLowerCase();
    return RD.db.circuits.find(c => [c.name, c.own].filter(Boolean).some(n => n.length > 3 && t.includes(n.toLowerCase())))
      || (/rechnitz/.test(t) && RD.db.circuits.find(c => /speedarena|rechnitz/i.test(c.name + ' ' + (c.own || '')))) || null;
  }

  let items = []; // čakajúce na kontrolu
  function card(it, i) {
    const r = it.r, cs = RD.db.circuits;
    if (it.busy) return `<div class="vyc"><p class="vyb">⏳ ${esc(it.busy)}</p></div>`;
    if (it.err) return `<div class="vyc"><p class="rqmsg">${esc(it.err)}</p><button data-vx="${i}">Zavrieť</button></div>`;
    return `<div class="vyc" data-i="${i}">
      ${r.ok ? '' : '<p class="rqmsg">Matiasa (#26) som na fotke nenašiel – doplň údaje ručne alebo fotku zahoď.</p>'}
      <div class="form vyf">
        <label>Dátum${r.dateGuess ? ' <em class="vyg">z inej fotky – over</em>' : r.date ? '' : ' <em class="vyg">doplň</em>'}<input type="date" data-f="date" value="${esc(r.date)}"></label>
        <label>Okruh<select data-f="cid">${cs.map(c => `<option value="${esc(c.id)}"${c.id === r.cid ? ' selected' : ''}>${esc(c.name)}${c.own ? ' – ' + esc(c.own) : ''}</option>`).join('')}<option value="__new"${r.cid === '__new' ? ' selected' : ''}>➕ Nový okruh…</option></select></label>
        <label class="wide vynew"${r.cid === '__new' ? '' : ' hidden'}>Názov nového okruhu<input data-f="newname" value="${esc(r.newname || '')}" placeholder="napr. Třinec Steel Ring"></label>
        <label>Jazda<select data-f="typ">${TYPS.map(t => `<option${t === r.typ ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>Názov<input data-f="nazov" value="${esc(r.nazov)}"></label>
        <label>Trieda<select data-f="cls">${(RD.db.bikes || ['110', '160']).map(b => `<option${b === r.cls ? ' selected' : ''}>${esc(b)}</option>`).join('')}</select></label>
        <label>Miesto<input data-f="poz" inputmode="numeric" value="${r.poz ?? ''}"></label>
        <label>Najlepší čas<input data-f="best" inputmode="decimal" value="${esc(fT(r.best))}" placeholder="napr. 1:01,783"></label>
        <label>Strata na víťaza (s)<input data-f="gap" inputmode="decimal" value="${r.down ? r.down + ' kolo' : r.gap != null ? String(r.gap).replace('.', ',') : ''}"></label>
        <label class="wide">Víťaz<input data-f="win" value="${esc(r.win ? (r.win.num ? '#' + r.win.num + ' ' : '') + r.win.name : '')}" placeholder="napr. #54 Arslan"></label>
      </div>
      <div class="btns"><button class="main" data-vs="${i}">💾 Uložiť</button><button data-vx="${i}">Zahodiť</button></div>
    </div>`;
  }
  function draw() {
    const box = $('vysBox'); if (!box) return;
    box.hidden = !items.length;
    box.innerHTML = items.length ? `<h2>📷 Výsledky z fotky – skontroluj</h2><p class="mute" style="margin:0 0 8px">Ukladá sa len Matias. Oprav, čo nesedí, a ťukni „Uložiť“.</p>${items.map(card).join('')}` : '';
  }
  function readForm(i) {
    const el = document.querySelector(`#vysBox .vyc[data-i="${i}"]`), f = k => el.querySelector(`[data-f="${k}"]`).value.trim();
    const best = pT(f('best')), gs = f('gap'), down = /kol|lap|lp/i.test(gs) ? parseInt(gs) || 1 : 0, gap = down ? null : gs ? parseFloat(gs.replace(',', '.')) : null;
    const w = f('win').match(/^#?\s*(\d{1,3})?\s*(.*)$/);
    return { newname: f('newname'), date: f('date'), cid: f('cid'), typ: f('typ'), nazov: f('nazov'), cls: f('cls'), poz: parseInt(f('poz')) || null, best: isNaN(best) ? null : best, gap: isNaN(gap) ? null : gap, down, win: f('win') ? { num: w[1] ? +w[1] : null, name: w[2].trim() } : null };
  }
  function store(i) {
    const v = readForm(i), msg = t => { const el = document.querySelector(`#vysBox .vyc[data-i="${i}"]`); let p = el.querySelector('.rqmsg.vyerr'); if (!p) { p = document.createElement('p'); p.className = 'rqmsg vyerr'; el.prepend(p); } p.textContent = t; };
    if (!/^\d{4}-\d\d-\d\d$/.test(v.date)) return msg('Doplň dátum.');
    if (!v.poz && !v.best) return msg('Doplň aspoň miesto alebo čas.');
    if (v.cid === '__new' && !v.newname) return msg('Napíš názov nového okruhu.');
    const c = v.cid === '__new' ? (RD.db.circuits.find(x => x.name.toLowerCase() === v.newname.toLowerCase()) || RD.newCirc(v.newname.slice(0, 40))) : RD.db.circuits.find(x => x.id === v.cid); if (!c) return msg('Vyber okruh.');
    c.results = c.results || [];
    const old = c.results.find(r => r.date === v.date && r.cls === v.cls && r.nazov === v.nazov && r.typ === v.typ);
    const rec = { id: old ? old.id : 'v' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), date: v.date, typ: v.typ, nazov: v.nazov, cls: v.cls, poz: v.poz, best: v.best, gap: v.gap, down: v.down || 0, win: v.win, src: 'foto' };
    if (old) Object.assign(old, rec); else c.results.push(rec);
    pbUp(c);
    RD.save(); items.splice(i, 1); draw();
    if (window.MCUI && MCUI.render) MCUI.render();
    if (!items.length) { const d = document.querySelector(`#mcRuns details.dc[data-c="${CSS.escape(c.name)}"]`); if (d) d.scrollIntoView({ block: 'start' }); }
    toast(`Uložené: ${skD(v.date)} · ${v.typ}${v.poz ? ' · ' + v.poz + '. miesto' : ''}`);
  }
  function toast(t) { const el = $('vysOk'); if (!el) return; el.textContent = '✓ ' + t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 4000); }

  async function files(list) {
    const fs = [...list]; if (!fs.length) return;
    const base = items.length;
    fs.forEach((f, k) => items.push({ busy: `Čítam fotku ${k + 1} z ${fs.length}…` })); draw();
    $('vysBox').scrollIntoView({ block: 'start', behavior: 'smooth' });
    for (let k = 0; k < fs.length; k++) {
      const it = items[base + k];
      try {
        const buf = await fs[k].arrayBuffer(), meta = dateOfBytes(buf);
        const text = await ocr(fs[k], t => { it.busy = t; draw(); });
        const r = parse(text, { cls: RD.cls });
        if (!r.date && meta) r.date = meta.date;
        const c = (r.date && circOnDate(r.date)) || circByText(text) || RD.db.circuits.find(x => x.id === RD.db.current) || RD.db.circuits[0];
        r.cid = c ? c.id : ''; if (!r.typ) r.typ = 'Tréning';
        it.busy = null; it.r = r; it.text = text;
      } catch (e) { it.busy = null; it.err = 'Fotku sa nepodarilo prečítať: ' + (e && e.message || e); }
      draw();
    }
    // fotky z toho istého víkendu bez dátumu (Michal 20.12.: Rechnitz preteky 1+2) – dátum z predošlej fotky v dávke
    let last = '';
    for (let k = base; k < items.length; k++) { const r = items[k].r; if (!r) continue; if (r.date) last = r.date; else if (last) { r.date = last; r.dateGuess = 1; } }
    draw();
  }

  // Denník: výsledky okruhu pre motorku, podľa dňa
  function forDays(c, cls) { const m = {}; for (const r of c.results || []) if (r.cls === cls) (m[r.date] = m[r.date] || []).push(r); return m; }
  const ORD = { 'Tréning': 0, 'Kvalifikácia': 1, 'Preteky': 2 };
  function html(list, ci) {
    const rs = list.slice().sort((a, b) => ORD[a.typ] - ORD[b.typ] || String(a.nazov).localeCompare(b.nazov));
    return `<div class="dres"><p class="dresh">🏁 Výsledky</p>${rs.map(r => `<div class="dresr"><b>${esc(r.typ)}</b>${r.nazov && r.nazov !== r.typ ? ` <span class="mute">${esc(r.nazov)}</span>` : ''}<br>
      <span class="dpoz">${r.poz ? r.poz + '. miesto' : ''}</span>${r.best ? ` <span class="dbest">${fT(r.best)}</span>` : ''}${r.down ? ` <span class="mute">o ${r.down} ${r.down === 1 ? 'kolo' : 'kolá'} za víťazom</span>` : r.gap ? ` <span class="mute">+${String(r.gap.toFixed(3)).replace('.', ',')} s za víťazom</span>` : ''}
      ${r.win && r.win.name ? `<br><span class="mute">Víťaz: ${r.win.num ? '#' + r.win.num + ' ' : ''}${esc(r.win.name)}</span>` : ''}
      <button class="vdel" data-vd="${esc(r.id)}" data-ci="${ci}">Vymazať</button></div>`).join('')}</div>`;
  }
  // Michal 20.12.: oficiálny čas z výsledkov platí ako rekord trate (nie sú to stopky)
  function pbUp(c) {
    let ch = false; c.pbs = c.pbs || {};
    for (const r of c.results || []) {
      if (!r.best || !r.cls) continue; const pb = c.pbs[r.cls];
      if (!pb || r.best < pb.t - 0.0005) { c.pbs[r.cls] = { t: r.best, note: 'výsledky, ' + r.typ + (r.nazov && r.nazov !== r.typ ? ' ' + r.nazov : '') + ', ' + skD(r.date), res: r.id }; ch = true; }
    }
    return ch;
  }
  function pbDrop(c, r) { // vymazaný výsledok bol rekord → rekord z ostatných jázd a výsledkov
    const pb = c.pbs && c.pbs[r.cls]; if (!pb || pb.res !== r.id) return;
    const ls = (c.sessions || []).filter(x => (x.cls || '110') === r.cls && !x.noPb && !x.pbAsk).flatMap(x => (x.laps || []).filter(t => t >= 15).map(t => [t, x]));
    delete c.pbs[r.cls];
    if (ls.length) { const b = ls.reduce((a, x) => x[0] < a[0] ? x : a); c.pbs[r.cls] = { t: b[0], note: (b[1].mc || b[1].src ? 'MyChron, ' : 'stopky, ') + b[1].date }; }
    pbUp(c);
  }
  function del(b) {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Naozaj vymazať? Ťukni ešte raz'; b.classList.add('main'); setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Vymazať'; b.classList.remove('main'); } }, 4000); return; }
    const c = RD.db.circuits[+b.dataset.ci]; if (!c) return;
    const gone = (c.results || []).find(r => r.id === b.dataset.vd);
    c.results = (c.results || []).filter(r => r.id !== b.dataset.vd); if (gone) pbDrop(c, gone); RD.save(); if (window.MCUI && MCUI.render) MCUI.render();
  }

  function init() {
    if (window.RD && RD.db) { let ch = false; for (const c of RD.db.circuits) ch = pbUp(c) || ch; if (ch) RD.save(); }
    const btn = $('addPhoto'), inp = $('vysFile'); if (!btn || !inp) return;
    btn.disabled = false; btn.innerHTML = '📷 Odfoť výsledky<small>fotka obrazovky, monitora alebo papiera</small>';
    btn.onclick = () => { inp.value = ''; inp.click(); };
    inp.onchange = () => files(inp.files);
    $('vysBox').addEventListener('change', e => { const s = e.target.closest('[data-f="cid"]'); if (s) { const n = s.closest('.vyc').querySelector('.vynew'); n.hidden = s.value !== '__new'; if (!n.hidden) n.querySelector('input').focus(); } });
    $('vysBox').addEventListener('click', e => { const s = e.target.closest('[data-vs]'), x = e.target.closest('[data-vx]'); if (s) store(+s.dataset.vs); else if (x) { items.splice(+x.dataset.vx, 1); draw(); } });
    $('mcRuns').addEventListener('click', e => { const b = e.target.closest('[data-vd]'); if (b) { e.stopPropagation(); del(b); } });
  }
  const G = typeof window !== 'undefined' ? window : globalThis;
  G.VYS = { parse, dateOfText, dateOfBytes, forDays, html, files, pbUp, ocr: (f, say, opt) => ocr(f, say || (() => {}), opt), get items() { return items; } };
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init(); }
  if (typeof module !== 'undefined') module.exports = G.VYS;
})();
