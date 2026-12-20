// Harmonogram a tablet s odpočtom výjazdu (Michal 20.12.).
// V telefóne: zadať alebo odfotiť harmonogram dňa, nechať výjazdy triedy Matiasa, posunúť pri meškaní, „Poslať na tablet“.
// Tablet (tablet.html#KÓD) harmonogram len číta z internetu (dokument d/h_<kód>) a odpočítava čas do ďalšieho výjazdu.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pad = n => String(n).padStart(2, '0'), today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const rid = n => { const a = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = crypto.getRandomValues(new Uint8Array(n)); return [...r].map(x => a[x % a.length]).join(''); };
  const H = () => { const db = RD.db; if (!db.harm) db.harm = { code: rid(16), date: today(), items: [], shift: 0 }; return db.harm; };
  const tabUrl = () => new URL('tablet.html#' + H().code, location.href).href;
  let picks = null, busy = false;

  // riadok harmonogramu z fotky: „09:30 – 09:45 Voľný tréning 1 MiniGP 110“
  function parse(text) {
    const out = [];
    for (const raw of String(text).split(/\n/)) {
      const l = raw.replace(/[|]/g, ' ').replace(/\s+/g, ' ').trim();
      const m = l.match(/(?:^|\D)([01]?\d|2[0-3])[:.,]([0-5]\d)(?:\s*[-–—]\s*(?:[01]?\d|2[0-3])[:.,][0-5]\d)?\s+(.{3,})$/);
      if (!m) continue;
      const name = m[3].replace(/^[-–—:\s]+/, '').trim(); if (!/[a-záäčďéíĺľňóôŕšťúýž]{3}/i.test(name)) continue;
      out.push({ t: pad(+m[1]) + ':' + m[2], name });
    }
    return out;
  }
  const clsHit = (name, cls) => new RegExp('(^|\\D)' + cls + '(\\D|$)').test(name) || (cls === '110' && /GP\s?110|mini\s?gp\b(?!\s?1[69]0)/i.test(name)) || (cls === '190' && /junior\s?gp\s?2\b/i.test(name));
  // kategórie, ktoré nás v ten deň zaujímajú (Michal 20.12.: v harmonograme sú 110, 160, 190 – ukázať len vybrané)
  const CATS = () => [...new Set(['110', '160', '190', ...((RD.db.bikes || []).map(String))])];
  const cats = () => { const h = H(); if (!Array.isArray(h.cats) || !h.cats.length) h.cats = [String(RD.cls || '110')]; return h.cats; };
  const mark = () => { const cs = cats(), any = (picks || []).some(r => /(^|\D)(110|160|190)(\D|$)|GP\s?1[169]0|junior\s?gp\s?2/i.test(r.name)); for (const r of picks || []) r.on = any ? cs.some(c => clsHit(r.name, c)) : true; };

  function draw() {
    const box = $('harmBody'); if (!box) return; const h = H();
    const items = h.items.slice().sort((a, b) => a.t.localeCompare(b.t));
    box.innerHTML = `
      <label class="hrow1">Dátum<input type="date" id="hDate" value="${esc(h.date)}"></label>
      <div class="hcats"><b>Naše kategórie v ten deň:</b><div>${CATS().map(c => `<button type="button" data-hc="${esc(c)}" class="${cats().includes(c) ? 'on' : ''}">${cats().includes(c) ? '✓ ' : ''}${esc(c)}</button>`).join('')}</div></div>
      ${picks ? `<div class="hpick"><p><b>Z fotky:</b> zaškrtnuté sú výjazdy kategórií ${esc(cats().join(', '))}. Skontroluj a ťukni Pridať.</p>
        ${picks.map((x, i) => `<label class="hpk"><input type="checkbox" data-pk="${i}"${x.on ? ' checked' : ''}><b>${esc(x.t)}</b> ${esc(x.name)}</label>`).join('') || '<p>Na fotke som nenašiel žiadne časy. Zadaj ich ručne.</p>'}
        <div class="btns"><button class="main" type="button" id="hPickAdd">Pridať zaškrtnuté</button><button type="button" id="hPickNo">Zrušiť</button></div></div>` : ''}
      <div class="hlist">${items.map(x => `<div class="hit"><input type="time" data-ht="${esc(x.id)}" value="${esc(x.t)}"><input data-hn="${esc(x.id)}" value="${esc(x.name)}" placeholder="napr. 110"><button type="button" class="hdel" data-hx="${esc(x.id)}" aria-label="Vymazať">✕</button></div>`).join('') || '<p class="mute">Zatiaľ žiadne výjazdy. Odfoť harmonogram alebo pridaj ručne.</p>'}</div>
      <div class="btns"><button type="button" id="hAdd">＋ Pridať výjazd</button><button type="button" id="hPhoto">📷 Odfoť harmonogram</button></div>
      <input type="file" id="hFile" accept="image/*" hidden>
      <div class="hshift"><span>Meškanie: <b>${h.shift > 0 ? '+' : ''}${h.shift} min</b></span><button type="button" data-hs="-5">−5</button><button type="button" data-hs="5">+5</button><button type="button" data-hs="10">+10</button>${h.shift ? '<button type="button" data-hs="0">0</button>' : ''}</div>
      <button class="main hsend" type="button" id="hSend">📡 Poslať na tablet</button>
      <p id="hMsg" class="hmsg ${h.msgK || ''}">${esc(h.msg || '')}</p>
      <details class="info"${h.sent ? " open" : ""}><summary>📱 Ako zapnúť tablet</summary>
        <p>1. Na tablete otvor v Chrome túto adresu (pošli si ju napríklad správou):</p>
        <p class="hurl">${esc(tabUrl())}</p>
        <div class="btns"><button type="button" class="main" id="hShare">📤 Poslať adresu na tablet / telefón</button></div>
        <p>2. Na tablete ťukni „Spustiť“ – tablet nezhasne a bude pípať 10, 5, 2 a 1 minútu pred výjazdom.</p>
        <p>3. Tablet vidí len harmonogram, nič iné z appky.</p></details>`;
  }

  async function send(quiet) {
    const h = H(); if (busy) return; busy = true;
    h.msg = '⏳ Posielam na tablet…'; h.msgK = 'hwait'; draw();
    const data = { date: h.date, shift: h.shift || 0, cls: RD.cls, items: h.items.map(x => ({ t: x.t, name: x.name })).sort((a, b) => a.t.localeCompare(b.t)), at: Date.now() };
    try {
      if (!window.CLOUD || !CLOUD.putDoc) throw new Error('Dáta na internete nie sú pripravené.');
      await CLOUD.putDoc('h_' + h.code, { s: JSON.stringify(data) });
      const d = new Date(); h.msg = `✓ Odoslané na tablet o ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}` + (h.shift ? ` · meškanie ${h.shift > 0 ? '+' : ''}${h.shift} min` : ''); h.msgK = 'hok'; h.sent = 1;
    } catch (e) { h.msgK = 'hbad'; h.msg = '⚠ Neodoslalo sa: ' + (navigator.onLine === false ? 'nie je internet.' : (e && e.message) || 'chyba'); }
    busy = false; RD.save(); draw();
  }

  async function photo(f) {
    const m = $('hMsg'); const say = t => { if (m) m.textContent = t; };
    try {
      say('Čítam fotku…'); const text = await VYS.ocr(f, say);
      picks = parse(text).map(r => ({ ...r, on: true })); mark();
    } catch (e) { picks = []; }
    draw();
  }

  function init() {
    const sec = $('harmSec'); if (!sec || !window.RD) return;
    sec.addEventListener('toggle', () => { if (sec.open) draw(); });
    sec.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; const h = H();
      if (b.id === 'hAdd') { const last = h.items.slice().sort((a, b) => a.t.localeCompare(b.t)).pop(); h.items.push({ id: rid(6), t: last ? last.t : '09:00', name: last && last.name ? last.name : String(RD.cls || '') }); RD.save(); draw(); }
      else if (b.id === 'hPhoto') $('hFile').click();
      else if (b.dataset.hx) { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Naozaj?'; b.classList.add('main'); return; } h.items = h.items.filter(x => x.id !== b.dataset.hx); RD.save(); draw(); }
      else if (b.id === 'hPickAdd') { for (const x of picks || []) if (x.on) h.items.push({ id: rid(6), t: x.t, name: x.name }); picks = null; RD.save(); draw(); }
      else if (b.id === 'hPickNo') { picks = null; draw(); }
      else if (b.dataset.hs != null) { const v = +b.dataset.hs; h.shift = v === 0 ? 0 : (h.shift || 0) + v; RD.save(); draw(); if (h.sent) send(true); else { h.msg = 'Meškanie zmenené – ťukni Poslať na tablet.'; h.msgK = 'hwait'; draw(); } }
      else if (b.dataset.hc) { const cs = cats(), c = b.dataset.hc, i = cs.indexOf(c); if (i >= 0) { if (cs.length > 1) cs.splice(i, 1); } else cs.push(c); mark(); RD.save(); draw(); }
      else if (b.id === 'hSend') send();
      else if (b.id === 'hShare') { const u = tabUrl(); if (navigator.share) navigator.share({ title: 'LapCoach – tablet', url: u }).catch(() => {}); else if (navigator.clipboard) navigator.clipboard.writeText(u).then(() => { b.textContent = '✓ Skopírované'; }); }
    });
    sec.addEventListener('change', e => {
      const t = e.target, h = H();
      if (t.id === 'hDate') { h.date = t.value || today(); RD.save(); }
      else if (t.dataset.ht) { const x = h.items.find(y => y.id === t.dataset.ht); if (x && t.value) { x.t = t.value; RD.save(); draw(); } }
      else if (t.dataset.hn) { const x = h.items.find(y => y.id === t.dataset.hn); if (x) { x.name = t.value.trim(); RD.save(); } }
      else if (t.dataset.pk) { picks[+t.dataset.pk].on = t.checked; }
      else if (t.id === 'hFile' && t.files[0]) photo(t.files[0]);
    });
  }
  window.HARM = { parse, draw, send, pickFrom: text => { picks = parse(text).map(r => ({ ...r, on: true })); mark(); const r = picks; picks = null; return r; }, get data() { return H(); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
