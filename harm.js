// Harmonogram a tablet s odpočtom výjazdu (Michal 20.12.).
// V telefóne: zadať alebo odfotiť harmonogram dňa, nechať výjazdy triedy Matiasa, posunúť pri meškaní, „Poslať na tablet“.
// Tablet (tablet.html#KÓD) harmonogram len číta z internetu (dokument d/h_<kód>) a odpočítava čas do ďalšieho výjazdu.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pad = n => String(n).padStart(2, '0'), today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const rid = n => { const a = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = crypto.getRandomValues(new Uint8Array(n)); return [...r].map(x => a[x % a.length]).join(''); };
  const shiftOver = h => { if (h.shiftDay && h.shiftDay !== today()) return true; const ts = (h.items || []).map(x => x.t).filter(Boolean).sort(); if (!ts.length || h.date !== today()) return false; const [a, b] = ts[ts.length - 1].split(':').map(Number), d = new Date(); return d.getHours() * 60 + d.getMinutes() > a * 60 + b + (h.shift || 0) + 10; };
  const H = () => { const db = RD.db; if (!db.harm) db.harm = { code: rid(16), date: '', items: [], shift: 0 }; if (db.harm.shift && shiftOver(db.harm)) db.harm.shift = 0; /* Michal 20.12.: meškanie sa vynuluje hneď po poslednej jazde v programe (štart + meškanie + 10 min), inak na druhý deň */ if (db.harm.date && db.harm.date < today()) db.harm.date = db.harm.okDate = ''; /* Michal 22.12.: starý dátum tam nesmie ostať, deň treba vždy vybrať a potvrdiť */ for (const x of db.harm.items || []) if (x.cls == null) { const m = String(x.name || '').match(/^((?:110|160|190)(?:\/(?:110|160|190))*)(?:\s*·\s*|$)/); x.cls = m ? m[1] : ''; if (m) x.name = x.name.slice(m[0].length); } /* Michal 22.12.: kategória je pri každom výjazde zvlášť (x.cls) */ return db.harm; };
  const tabUrl = () => new URL('tablet.html#' + H().code, location.href).href;
  let picks = null, busy = false, how = false, ask = false; // ask = otázka „Idú výjazdy v tento deň?“; how = otvorené „Ako zapnúť tablet“ (Michal 22.12.: po spárovaní má byť schované, otvára a zatvára sa šípkou)

  // ---------- čítanie harmonogramu z fotky (Michal 20.12.) ----------
  // Formáty: MotoMini Austria (viac dní, „08:30 - 08:45 110cc - Free Practice 1 Riders Track 0:15“),
  // SMF (sekcie „VOĽNÉ TRÉNINGY Č.1“, „1. PRETEKY“, riadky „08:36 – 08:46 JUNIOR GP110 / MINIMOTARD 110“),
  // Kecskemét (tabuľka, stĺpec Warm Up/Futam 1/Szabadedzés 1, trieda na 2 riadkoch, časy často bez dvojbodky).
  // Kategórie: 110 = MiniGP/Junior GP/Ohvale 110, 160, 190 = aj GP2. Minimotard/Supermoto/Stock/Pitbike nie sú naše (ak nemajú GP).
  const NOTOURS = /minimot|supermot|stock|pitbike|quad|babetta|jawa|pw\s?50/i;
  function catsOf(text) {
    const out = new Set();
    for (const part of String(text).split(/[\/,;+]|\bés\b|\ba\b|\band\b/i)) {
      if (NOTOURS.test(part) && !/gp/i.test(part)) continue;
      if (/(^|\D)110(\D|$)/.test(part)) out.add('110');
      if (/(^|\D)160(\D|$)/.test(part)) out.add('160');
      if (/(^|\D)190(\D|$)|gp\s?2(\D|$)/i.test(part)) out.add('190');
    }
    return [...out];
  }
  const HU = [[/^ja/, 1], [/^f/, 2], [/^m[aá]r/, 3], [/^[aá]p/, 4], [/^m/, 5], [/^j[uú]n/, 6], [/^j[uú]l/, 7], [/^au/, 8], [/^sz/, 9], [/^o/, 10], [/^n/, 11], [/^d/, 12]];
  function dayOf(l) {
    let m = l.match(/(?:^|\D)(\d{1,2})\.\s?(\d{1,2})\.\s?(20\d\d)(?!\d)/);
    if (m && +m[2] <= 12 && +m[1] <= 31) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}`;
    m = l.match(/(20\d\d)\.\s*([a-záéíóöőúüű]{1,})\.?\s*(\d{1,2})\.(?!\d)/i);
    if (m) { const mo = (HU.find(([r]) => r.test(m[2].toLowerCase())) || [])[1]; if (mo && +m[3] <= 31) return `${m[1]}-${pad(mo)}-${pad(+m[3])}`; }
    return null;
  }
  const num = h => { const m = h.match(/(?:[čc€]\s?\.?\s?|futam\s?|edz[eé]s\s?|practice\s?|training\s?|qualifying\s?|race\s?|^)(\d)(?!\d)/i); return m ? ' ' + m[1] : ''; };
  function typeOf(h) {
    h = String(h || ''); const n = num(h.replace(/\(.*?\)/g, ''));
    if (/warm/i.test(h)) return 'Warm-up';
    if (/m[eé]rt\s?edz/i.test(h)) return 'Meraný tréning';
    if (/free|vo[lľ]n|tr[eé]ning|szabad/i.test(h)) return 'Voľný tréning' + n;
    if (/qualif|kvalif|id[oő]m[eé]r/i.test(h)) return 'Kvalifikácia' + n;
    if (/race|preteky|futam|verseny/i.test(h)) return 'Preteky' + n;
    return '';
  }
  const T = '(?:[01]?\\d|2[0-3])[:.,][0-5]\\d', T2 = '(?:[01]?\\d|2[0-3])[:.,]?[0-5]\\d';
  const RX2 = new RegExp(`^(.*?)(?:^|[^\\d])(${T2})\\s*[|\\[\\]\\-–—=~.iIlL:]*\\s*(${T2})(?!\\d)\\s*(.*)$`), RX1 = new RegExp(`^(.*?)(?:^|[^\\d])(${T})(?!\\d)\\s+(.*)$`);
  const tm = x => { const d = x.replace(/\D/g, ''), h = +d.slice(0, -2), m = d.slice(-2); return h >= 5 && h <= 22 ? pad(h) + ':' + m : null; };
  const clean = s => s.replace(/[|\[\]{}]/g, ' ').replace(/\b(Ri\w*ers|Teams|ALL|First Time|Track|Slovak Karting Center|Speedarena.*|Paddock|Ohvale Tent)\b.*$/i, '').replace(/\d+\s*(k[oôö]l|k[oö]r|perc).*$/i, '').replace(/(\s+\d{1,2}[:.]\d\d)+\s*$/, '').replace(/\s+/g, ' ').replace(/^[-–—:.\s]+|[-–—:.\s]+$/g, '').trim();
  function parse(text) {
    const out = []; let day = null, type = '', pend = '', pendAge = 9;
    for (const raw of String(text).split(/\n/)) {
      const l = raw.replace(/\s+/g, ' ').trim(); if (!l) continue; pendAge++;
      const dd = dayOf(l); if (dd && !new RegExp(T + '\\s*[-–—=~]\\s*' + T).test(l)) { day = dd; type = ''; continue; }
      let m = l.match(RX2), lbl, t, rest;
      if (m && /[a-z]{3}.*\d{3}/i.test(m[1]) && !/[a-z]/i.test(m[1].slice(-3))) m = null; // „MiniGP 110, …“ nie je čas
      if (m) { lbl = m[1]; t = tm(m[2]); rest = m[4]; if (!t || (!/[:.,]/.test(m[2]) && !/[:.,]/.test(m[3]) && /[a-z]/i.test(m[1]) && catsOf(m[1]).length)) t = null; }
      if (!t) { const m1 = l.match(RX1); if (m1 && !catsOf(m1[1]).length) { lbl = m1[1]; t = tm(m1[2]); rest = m1[3]; } }
      if (!t) { // riadok bez času: nadpis sekcie alebo prvá časť triedy (Kecskemét)
        if (catsOf(l).length) { pend = l; pendAge = 0; } else if (typeOf(l) && l.length < 60) type = typeOf(l);
        continue;
      }
      if (lbl && typeOf(lbl)) type = typeOf(lbl);
      let prog = (pend && pendAge <= 2 ? pend + ', ' : '') + rest; pend = '';
      const cs = catsOf(prog.replace(/\b\d{1,2}[:.]\d\d\b/g, ' ')), ty = typeOf(prog) || type, cl = clean(prog);
      if (!/[a-záäčďéíĺľňóôŕšťúýž]{2}/i.test(cl)) continue;
      out.push({ t, name: cs.length ? cs.join('/') + (ty ? ' · ' + ty : '') : cl, raw: cl, cats: cs, ty, day });
    }
    return out;
  }
  const clsHit = (name, cls) => catsOf(name).includes(String(cls)) || (!/^(110|160|190)$/.test(cls) && new RegExp('(^|\\W)' + cls + '(\\W|$)', 'i').test(name));
  // kategórie, ktoré nás v ten deň zaujímajú (Michal 20.12.: v harmonograme sú 110, 160, 190 – ukázať len vybrané)
  const CATS = () => [...new Set(['110', '160', '190', ...((RD.db.bikes || []).map(String))])];
  const cats = () => { const h = H(); if (!Array.isArray(h.cats) || !h.cats.length) h.cats = [String(RD.cls || '110')]; return h.cats; };
  const mark = () => { const cs = cats(), any = (picks || []).some(r => r.cats && r.cats.length); for (const r of picks || []) r.on = any ? cs.some(c => (r.cats || []).includes(c) || clsHit(r.raw || r.name, c)) : true; };
  let pickDay = null, pickAll = false;
  const fD = iso => { const m = String(iso || '').match(/(\d{4})-(\d\d)-(\d\d)/); if (!m) return ''; const d = new Date(+m[1], m[2] - 1, +m[3]); return ['Ne', 'Po', 'Ut', 'St', 'Št', 'Pi', 'So'][d.getDay()] + ' ' + (+m[3]) + '. ' + (+m[2]) + '.'; };
  const dayPlus = n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const fL = iso => { const [y, m, d] = iso.split('-').map(Number); return ['nedeľa', 'pondelok', 'utorok', 'streda', 'štvrtok', 'piatok', 'sobota'][new Date(y, m - 1, d).getDay()] + ` ${d}. ${m}. ${y}`; };
  const pickRows = () => (picks || []).map((x, i) => ({ ...x, i })).filter(x => (!pickDay || !x.day || x.day === pickDay) && (pickAll || (x.cats && x.cats.length) || !(picks || []).some(r => r.cats && r.cats.length)));
  // výber kategórie so šípkou (v riadku výjazdu aj v zozname z fotky); prázdna = červený rámik „Vyber“
  const catSel = (attr, v) => `<span class="hcat${v ? '' : ' need'}"><select ${attr} aria-label="Kategória">${v ? '' : '<option value="">Vyber</option>'}${[...new Set([...CATS(), ...(v ? [v] : [])])].map(c => `<option${c === v ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select><i>▼</i></span>`;
  // Michal 22.12.: názov výjazdu len ťuknúť zo zoznamu, nevypisovať; „✏️ Napísať vlastný“ otvorí políčko
  const NAMES = ['Test', 'Warm-up', 'Tréning', 'Tréning 1', 'Tréning 2', 'Tréning 3', 'Tréning 4', 'Kvalifikácia', 'Kvalifikácia 1', 'Kvalifikácia 2', 'Preteky', 'Preteky 1', 'Preteky 2'];
  let own = null; // výjazd, ktorému sa práve píše vlastný názov
  const nameSel = x => own === x.id ? `<input class="hnm" data-hn="${esc(x.id)}" value="${esc(x.name)}" placeholder="Napíš názov">`
    : `<span class="hcat hnm${x.name ? '' : ' need'}"><select data-hm="${esc(x.id)}" aria-label="Druh výjazdu">${x.name ? '' : '<option value="">Vyber: tréning, kvalifikácia…</option>'}${(x.name && !NAMES.includes(x.name) ? [x.name] : []).concat(NAMES).map(n => `<option${n === x.name ? ' selected' : ''}>${esc(n)}</option>`).join('')}<option value="*">✏️ Napísať vlastný</option></select><i>▼</i></span>`;
  const full = x => [x.cls, x.name].filter(Boolean).join(' · '); // čo sa ukáže na tablete: „110 · Tréning 1“
  const pickCls = x => { const c = (x.cats || []).filter(c => cats().includes(c)); return x.cls != null ? x.cls : (c.length ? c : x.cats || []).join('/'); };
  const pickName = x => { const c = (x.cats || []).filter(c => cats().includes(c)); return x.cats && x.cats.length ? x.ty || '' : x.name; };

  function draw() {
    const box = $('harmBody'); if (!box) return; const h = H();
    const items = h.items.slice().sort((a, b) => a.t.localeCompare(b.t));
    box.innerHTML = `
      <div id="hDay" class="hday${h.date ? '' : ' need'}"><b>${h.date ? 'Deň výjazdov: ' + fL(h.date) : 'Vyber deň výjazdov'}</b>
        <div class="hdays">${[['Dnes', today()], ['Zajtra', dayPlus(1)]].map(([n, d]) => `<button type="button" data-hdt="${d}" class="${h.date === d ? 'on' : ''}">${n}<br>${fD(d)}</button>`).join('')}</div>
        <label class="hrow1">Iný deň<input type="date" id="hDate" min="${today()}" value="${esc(h.date)}"></label></div>
      ${picks ? (() => { const days = [...new Set(picks.map(x => x.day).filter(Boolean))].sort(), rows = pickRows(); return `<div class="hpick"><p><b>Z fotky:</b> ktoré kategórie chceš pridať?</p>
        <div class="hcats"><div>${CATS().map(c => `<button type="button" data-hc="${esc(c)}" class="${cats().includes(c) ? 'on' : ''}">${cats().includes(c) ? '✓ ' : ''}${esc(c)}</button>`).join('')}</div></div>
        ${days.length > 1 ? `<div class="hdays">${days.map(d => `<button type="button" data-hd="${d}" class="${d === pickDay ? 'on' : ''}">${fD(d)}</button>`).join('')}</div>` : ''}
        ${rows.map(x => `<div class="hpk"><label><input type="checkbox" data-pk="${x.i}"${x.on ? ' checked' : ''}><b>${esc(x.t)}</b></label>${catSel(`data-pc="${x.i}"`, pickCls(x))}<span>${esc(pickName(x))}<small>${esc(x.raw || '')}</small></span></div>`).join('') || '<p>Na fotke som nenašiel žiadne časy. Zadaj ich ručne.</p>'}
        <button type="button" id="hPickAll" class="hlink">${pickAll ? 'Ukázať len kategórie 110/160/190' : 'Ukázať všetky riadky z fotky'}</button>
        <div class="btns"><button class="main" type="button" id="hPickAdd">Pridať zaškrtnuté</button><button type="button" id="hPickNo">Zrušiť</button></div></div>`; })() : ''}
      <div class="hlist">${items.map(x => `<div class="hit"><input type="time" data-ht="${esc(x.id)}" value="${esc(x.t)}">${catSel(`data-hk="${esc(x.id)}"`, x.cls)}<button type="button" class="hdel" data-hx="${esc(x.id)}" aria-label="Vymazať">✕</button>${nameSel(x)}</div>`).join('') || '<p class="mute">Zatiaľ žiadne výjazdy. Odfoť harmonogram alebo pridaj ručne.</p>'}</div>
      <div class="btns"><button type="button" id="hAdd">＋ Pridať výjazd</button><button type="button" id="hPhoto">📷 Odfoť harmonogram</button></div>
      <input type="file" id="hFile" accept="image/*" hidden>
      <div class="hshift"><span>Meškanie: <b>${h.shift > 0 ? '+' : ''}${h.shift} min</b></span><button type="button" data-hs="-5">−5</button><button type="button" data-hs="5">+5</button><button type="button" data-hs="10">+10</button>${h.shift ? '<button type="button" data-hs="0">0</button>' : ''}</div>
      <button class="main hsend" type="button" id="hSend">📡 Poslať na tablet</button>
      ${ask && h.date ? `<div id="hAsk" class="hask"><p>Idú výjazdy v tento deň?</p><b>${fL(h.date)}</b><div class="btns"><button type="button" class="main" id="hYes">✓ Áno, poslať</button><button type="button" id="hNo">Zmeniť deň</button></div></div>` : ''}
      <p id="hMsg" class="hmsg ${h.msgK || ''}">${esc(h.msg || '')}</p>
      <details class="info hhow" id="hHow"${how ? ' open' : ''}><summary><span>📱 Ako zapnúť tablet</span><i class="arw"></i></summary>
        <p>1. Ťukni <b>Spárovať tablet</b> a na tablete odfoť QR kód fotoaparátom. (Alebo pošli adresu správou.)</p>
        <p class="hurl">${esc(tabUrl())}</p>
        <div class="btns"><button type="button" class="main" id="hQr">📱 Spárovať tablet (QR kód)</button></div>
        <div id="hQrBox" class="hqr" hidden><p><b>Na tablete otvor fotoaparát a namier ho sem.</b> Ťukni na odkaz, ktorý sa ukáže, a potom „▶ Spustiť“.</p><div id="hQrImg"></div></div>
        <div class="btns"><button type="button" id="hShare">📤 Poslať adresu správou</button></div>
        <p>2. Na tablete ťukni „Spustiť“ – tablet nezhasne a pípne 1× pri nápise (10 min), 3× pri oranžovej (5 min), 8× pri červenej (2 min) a 8× pri poslednej minúte.</p>
        <p>3. Tablet vidí len harmonogram, nič iné z appky.</p></details>
      <button type="button" id="hClose">▲ Zavrieť harmonogram</button>`;
    $('hHow').addEventListener('toggle', e => { how = e.target.open; });
  }

  // správa pod tlačidlom; keď Michal práve píše do políčka, obsah sa neprekreslí
  function say2(k, t) { const h = H(); h.msgK = k; h.msg = t; const a = document.activeElement, m = $('hMsg'); if (m && a && /INPUT|SELECT/.test(a.tagName) && a.closest('#harmBody')) { m.className = 'hmsg ' + k; m.textContent = t; } else draw(); }
  // po prvom odoslaní sa každá zmena dnešného harmonogramu pošle sama (ako meškanie)
  let autoT = null;
  function changed() {
    const h = H(); RD.save(); clearTimeout(autoT); if (!h.sent) return;
    if (!h.date) { say2('hwait', 'Vyber deň a ťukni Poslať na tablet.'); return; }
    if (h.okDate !== h.date) { say2('hwait', 'Zmenené – ťukni Poslať na tablet.'); return; }
    say2('hwait', 'Zmenené – o chvíľu sa pošle na tablet…'); autoT = setTimeout(function go() { if (busy) autoT = setTimeout(go, 1000); else send(true); }, 2000);
  }

  async function send(quiet) {
    const h = H(); if (busy) return; clearTimeout(autoT);
    if (!h.date) { ask = false; h.msgK = 'hbad'; h.msg = '⚠ Neodoslané: najprv vyber deň.'; draw(); $('hDay').scrollIntoView({ block: 'center' }); return; }
    if (h.okDate !== h.date) { ask = true; h.msgK = ''; h.msg = ''; draw(); $('hAsk').scrollIntoView({ block: 'center' }); return; }
    ask = false; busy = true;
    say2('hwait', '⏳ Posielam na tablet…');
    const data = { date: h.date, shift: h.shift || 0, cls: RD.cls, items: h.items.map(x => ({ t: x.t, name: full(x), cls: x.cls || '' })).sort((a, b) => a.t.localeCompare(b.t)), logo: h.logo || '', at: Date.now() };
    try {
      if (!window.CLOUD || !CLOUD.putDoc) throw new Error('Dáta na internete nie sú pripravené.');
      await CLOUD.putDoc('h_' + h.code, { s: JSON.stringify(data) });
      const d = new Date(); h.msg = `✓ Odoslané na tablet o ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` + (h.shift ? ` · meškanie ${h.shift > 0 ? '+' : ''}${h.shift} min` : ''); h.msgK = 'hok'; if (!h.sent) how = true; h.sent = 1; // návod sa sám otvorí len po úplne prvom odoslaní
    } catch (e) { h.msgK = 'hbad'; h.msg = '⚠ Neodoslalo sa: ' + (navigator.onLine === false ? 'nie je internet.' : (e && e.message) || 'chyba'); }
    busy = false; RD.save(); say2(h.msgK, h.msg);
  }

  async function photo(f) {
    const m = $('hMsg'); const say = t => { if (m) m.textContent = t; };
    try {
      say('Čítam fotku…'); const text = await VYS.ocr(f, say, { max: 1 });
      picks = parse(text).map(r => ({ ...r, on: true })); mark(); pickAll = false;
      const h = H(), days = [...new Set(picks.map(x => x.day).filter(Boolean))].sort();
      pickDay = days.includes(h.date) ? h.date : (days.find(d => picks.some(x => x.day === d && x.on)) || days[0] || null);
    } catch (e) { picks = []; }
    draw();
  }

  // Michal 22.12.: po odchode zo Stopiek alebo dlhšej prestávke je harmonogram zase schovaný
  function close() { const sec = $('harmSec'); how = ask = false; if (sec) sec.open = false; }

  /* Logo tímu na tablet (Michal 22.12.): každý si nahrá vlastné. Appka sama odstráni jednofarebné pozadie, oreže okraje
     a zmenší ho tak, aby sa vždy zmestilo do čierneho pásika (výška 160 px, šírka max 640 px; tablet to ešte obmedzí). */
  let lg = null, lgMsg = '', lgK = '';
  async function logoMake(file) {
    const u = URL.createObjectURL(file), im = new Image(); im.src = u; await im.decode(); URL.revokeObjectURL(u);
    const k = Math.min(1, 1000 / Math.max(im.naturalWidth, im.naturalHeight)), w = Math.max(1, Math.round(im.naturalWidth * k)), h = Math.max(1, Math.round(im.naturalHeight * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0, w, h);
    const I = x.getImageData(0, 0, w, h), d = I.data, at = i => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]], dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
    const cor = [0, w - 1, (h - 1) * w, h * w - 1], solid = cor.every(i => d[i * 4 + 3] > 250) && cor.every(i => dist(at(i), at(0)) < 45), bg = at(0), gone = new Uint8Array(w * h);
    if (solid) { // vyrezať pozadie od okrajov dnu (vnútro loga ostane)
      const st = []; for (let i = 0; i < w; i++) st.push(i, (h - 1) * w + i); for (let j = 0; j < h; j++) st.push(j * w, j * w + w - 1);
      while (st.length) { const i = st.pop(); if (gone[i] || dist(at(i), bg) > 90) continue; gone[i] = 1; const X = i % w; if (X) st.push(i - 1); if (X < w - 1) st.push(i + 1); if (i >= w) st.push(i - w); if (i < w * (h - 1)) st.push(i + w); }
    } else for (let i = 0; i < w * h; i++) if (d[i * 4 + 3] < 20) gone[i] = 1;
    let x0 = w, y0 = h, x1 = -1, y1 = -1, vis = 0, light = 0;
    for (let i = 0; i < w * h; i++) if (!gone[i]) { const X = i % w, Y = (i / w) | 0; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; vis++; if (0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2] > 60) light++; }
    if (x1 < 0 || x1 - x0 < 4 || y1 - y0 < 4) { x0 = y0 = 0; x1 = w - 1; y1 = h - 1; gone.fill(0); vis = light = 1; }
    const dark = light / vis < 0.25; // tmavé logo by na čiernom páse nebolo vidno → ostane na bielej podložke
    if (solid) { for (let i = 0; i < w * h; i++) if (gone[i]) d[i * 4 + 3] = 0; else { const X = i % w; if ((X && gone[i - 1]) || (X < w - 1 && gone[i + 1]) || (i >= w && gone[i - w]) || (i < w * (h - 1) && gone[i + w])) d[i * 4 + 3] = 120; } x.putImageData(I, 0, 0); }
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1, p = dark ? 0.12 : 0; let s = Math.min(160 / (ch * (1 + 2 * p)), 640 / (cw + 2 * p * ch));
    for (let n = 0; n < 6; n++, s *= 0.75) {
      const o = document.createElement('canvas'), q = p * ch * s; o.width = Math.max(1, Math.round(cw * s + 2 * q)); o.height = Math.max(1, Math.round(ch * s + 2 * q)); const y = o.getContext('2d'); y.imageSmoothingQuality = 'high';
      if (dark) { y.fillStyle = '#fff'; if (y.roundRect) { y.beginPath(); y.roundRect(0, 0, o.width, o.height, o.height * 0.12); y.fill(); } else y.fillRect(0, 0, o.width, o.height); }
      y.drawImage(c, x0, y0, cw, ch, q, q, cw * s, ch * s); const url = o.toDataURL('image/png'); if (url.length < 250000 || n === 5) return { u: url, w: o.width, h: o.height, dark };
    }
  }
  function logoDraw() {
    const b = $('logoBody'); if (!b) return; const h = H(); let own = null; try { own = JSON.parse(localStorage.getItem('harm.logo')); } catch (e) {}
    const src = lg ? lg.u : h.logo ? (own && own.c === h.logo ? own.u : '') : 'logo-tim.png';
    b.innerHTML = `<p class="mute" style="margin:0 0 8px">Takto bude vyzerať horný pásik na tablete. Appka logo sama oreže a zmenší, aby sa zmestilo.</p>
      <div class="lgbar"><b>18:15</b>${src ? `<img id="lgPrev" src="${src}" alt="Logo">` : '<i>vlastné logo</i>'}<b>Do výjazdu</b></div>
      <div class="btns">${lg ? '<button type="button" class="main" id="lgSave">✓ Použiť toto logo</button><button type="button" id="lgNo">Zrušiť</button>' : `<button type="button" class="main" id="lgAdd">🖼️ Nahrať vlastné logo</button>${h.logo ? '<button type="button" id="lgDel">Vrátiť pôvodné logo</button>' : ''}`}</div>
      <input type="file" id="lgFile" accept="image/*" hidden><p id="lgMsg" class="hmsg ${lgK}">${esc(lgMsg)}</p>`;
  }
  const logoSay = (k, t) => { lgK = k; lgMsg = t; logoDraw(); };
  async function logoSend(ok) { const h = H(); RD.save(); if (h.sent && h.date && h.okDate === h.date) { await send(true); logoSay(h.msgK === 'hok' ? 'hok' : 'hbad', h.msgK === 'hok' ? ok + ' Na tablete bude do pol minúty.' : h.msg); } else logoSay('hok', ok + ' Na tablete sa ukáže, keď pošleš harmonogram.'); }
  function logoInit() {
    const sec = $('logoSec'); if (!sec) return; logoDraw(); document.addEventListener('click', e => { if (e.target.closest('#setBtn')) { lg = null; lgMsg = lgK = ''; logoDraw(); } });
    sec.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return; const h = H();
      if (b.id === 'lgAdd') $('lgFile').click();
      else if (b.id === 'lgNo') { lg = null; logoSay('', ''); }
      else if (b.id === 'lgDel') { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Naozaj? Ťukni ešte raz'; return; } h.logo = ''; await logoSend('✓ Pôvodné logo je späť.'); }
      else if (b.id === 'lgSave') { const l = lg, c = rid(16); logoSay('hwait', '⏳ Ukladám logo…');
        try { if (!window.CLOUD || !CLOUD.putDoc) throw new Error('dáta na internete nie sú pripravené'); await CLOUD.putDoc('h_' + c, { s: l.u }); h.logo = c; try { localStorage.setItem('harm.logo', JSON.stringify({ c, u: l.u })); } catch (e2) {} lg = null; await logoSend('✓ Logo je uložené.'); }
        catch (e1) { logoSay('hbad', '⚠ Logo sa neuložilo: ' + (navigator.onLine === false ? 'nie je internet.' : (e1 && e1.message) || 'chyba')); } }
    });
    sec.addEventListener('change', async e => { if (e.target.id !== 'lgFile' || !e.target.files[0]) return; const f = e.target.files[0]; logoSay('hwait', '⏳ Pripravujem logo…'); try { lg = await logoMake(f); logoSay('', lg.dark ? 'Logo je tmavé, preto má na čiernom páse bielu podložku.' : ''); } catch (er) { lg = null; logoSay('hbad', '⚠ Tento obrázok sa nedá otvoriť. Skús PNG alebo JPG.'); } });
  }

  function init() {
    logoInit();
    const sec = $('harmSec'); if (!sec || !window.RD) return;
    let away = 0; document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') away = Date.now(); else if (away && Date.now() - away > 5 * 60000 && !picks) close(); });
    sec.addEventListener('toggle', () => { if (sec.open) draw(); });
    sec.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const h = H();
      if (b.id === 'hClose') { close(); sec.scrollIntoView({ block: 'center' }); }
      else if (b.id === 'hAdd') { const last = h.items.slice().sort((a, b) => a.t.localeCompare(b.t)).pop(); h.items.push({ id: rid(6), t: last ? last.t : '09:00', cls: last && last.cls ? last.cls : String(RD.cls || ''), name: '' }); draw(); changed(); }
      else if (b.id === 'hPhoto') $('hFile').click();
      else if (b.dataset.hx) { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Naozaj?'; b.classList.add('main'); return; } h.items = h.items.filter(x => x.id !== b.dataset.hx); draw(); changed(); }
      else if (b.id === 'hPickAdd') { for (const x of pickRows()) if (x.on) h.items.push({ id: rid(6), t: x.t, cls: pickCls(x), name: pickName(x) }); if (pickDay) h.date = pickDay >= today() ? pickDay : ''; picks = null; draw(); changed(); }
      else if (b.dataset.hd) { pickDay = b.dataset.hd; draw(); }
      else if (b.id === 'hPickAll') { pickAll = !pickAll; draw(); }
      else if (b.id === 'hPickNo') { picks = null; draw(); }
      else if (b.dataset.hs != null) { const v = +b.dataset.hs; h.shift = v === 0 ? 0 : (h.shift || 0) + v; h.shiftDay = today(); RD.save(); draw(); if (h.sent && h.date && h.okDate === h.date) send(true); else { h.msg = 'Meškanie zmenené – ťukni Poslať na tablet.'; h.msgK = 'hwait'; draw(); } }
      else if (b.dataset.hc) { const cs = cats(), c = b.dataset.hc, i = cs.indexOf(c); if (i >= 0) { if (cs.length > 1) cs.splice(i, 1); } else cs.push(c); mark(); RD.save(); draw(); }
      else if (b.dataset.hdt) { h.date = b.dataset.hdt; ask = false; draw(); changed(); }
      else if (b.id === 'hYes') { h.okDate = h.date; send(); }
      else if (b.id === 'hNo') { ask = false; draw(); $('hDay').scrollIntoView({ block: 'center' }); }
      else if (b.id === 'hSend') send();
      else if (b.id === 'hQr') { // Michal 20.12.: spárovanie pre bežných ľudí – QR kód, fotoaparát na tablete, bez prihlasovania
        const box = $('hQrBox'); if (!box.hidden) { box.hidden = true; return; }
        const go = () => { const q = qrcode(0, 'M'); q.addData(tabUrl()); q.make(); $('hQrImg').innerHTML = q.createSvgTag({ cellSize: 8, margin: 3, scalable: true }); box.hidden = false; box.scrollIntoView({ block: 'center' }); };
        if (window.qrcode) go(); else { const sc = document.createElement('script'); sc.src = 'qr.js'; sc.onload = go; sc.onerror = () => { $('hQrImg').textContent = 'QR kód sa nenačítal – skús s internetom.'; box.hidden = false; }; document.head.appendChild(sc); }
      }
      else if (b.id === 'hShare') { const u = tabUrl(); if (navigator.share) navigator.share({ title: 'LapCoach – tablet', url: u }).catch(() => {}); else if (navigator.clipboard) navigator.clipboard.writeText(u).then(() => { b.textContent = '✓ Skopírované'; }); }
    });
    // Michal 22.12.: koliesko času/dátumu sa po každom posune zatváralo (obsah sa prekreslil) → prekresliť až po odchode z políčka
    sec.addEventListener('focusout', e => { const t = e.target; if (t.tagName !== 'INPUT' || t.type === 'checkbox') return; setTimeout(() => { const a = document.activeElement; if (a && /INPUT|SELECT/.test(a.tagName) && a.closest('#harmBody')) return; own = null; draw(); }, 300); });
    sec.addEventListener('change', e => {
      const t = e.target, h = H();
      if (t.id === 'hDate') { const old = t.value && t.value < today(); h.date = old ? '' : t.value; ask = false; if (old) { RD.save(); say2('hbad', '⚠ Tento deň už bol. Vyber dnešok alebo neskorší deň.'); } else { h.msg = h.msgK = ''; changed(); } }
      else if (t.dataset.ht) { const x = h.items.find(y => y.id === t.dataset.ht); if (x && t.value) { x.t = t.value; changed(); } }
      else if (t.dataset.hk) { const x = h.items.find(y => y.id === t.dataset.hk); if (x) { x.cls = t.value; t.blur(); draw(); changed(); } }
      else if (t.dataset.hm) { const x = h.items.find(y => y.id === t.dataset.hm); if (!x) return; t.blur();
        if (t.value === '*') { own = x.id; draw(); const n = sec.querySelector('input[data-hn]'); if (n) { n.focus(); n.select(); } } else { x.name = t.value; draw(); changed(); } }
      else if (t.dataset.pc) { const x = picks[+t.dataset.pc]; x.cls = t.value; x.on = true; draw(); }
      else if (t.dataset.hn) { const x = h.items.find(y => y.id === t.dataset.hn); if (x) { x.name = t.value.trim(); if (x.name) own = null; changed(); } }
      else if (t.dataset.pk) { picks[+t.dataset.pk].on = t.checked; }
      else if (t.id === 'hFile' && t.files[0]) photo(t.files[0]);
    });
  }
  window.HARM = { parse, draw, close, send, pickFrom: text => { picks = parse(text).map(r => ({ ...r, on: true })); mark(); const r = picks; picks = null; return r; }, catsOf, get data() { return H(); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
