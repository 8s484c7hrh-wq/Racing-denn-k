// Automatická kontrola LapCoach (spúšťať po každej väčšej zmene):
//   cd repo && python3 -m http.server 8765 &   node test/kontrola.js /cesta/k/xrk [PORT]
// 1) zariadenie A nahrá všetky .xrk, 2) samokontrola Denníka (každý výjazd práve raz, každé kolo s dátami),
// 3) Analýza na každom okruhu a motorke – všetky záložky bez chyby, bez NaN/undefined,
// 4) synchronizácia cez napodobený Firebase na zariadenie B (ako telefón) a to isté na B + ťuknutie na kolo v Denníku,
// 5) test/ui.js – každodenné veci (Okruh, Nastavenia, Nový okruh, Stopky, rekord, súper, Denník).
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const DIR = process.argv[2] || '/tmp/xrk', PORT = process.argv[3] || 8765, URL = `http://localhost:${PORT}/index.html`;
const files = []; (function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.xrk$/i.test(f)) files.push(p); } })(DIR);
const store = {}, fails = []; const T = ['prevody', 'brzdy', 'zakruty', 'sektory', 'grafy'];
const ignore = e => /overpass|nominatim|ERR_FAILED|ERR_TUNNEL|CORS|Failed to load resource/.test(e);
(async () => {
  const b = await chromium.launch();
  const mk = async name => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    await ctx.exposeFunction('__get', id => store[id] ? JSON.stringify(store[id]) : null);
    await ctx.exposeFunction('__set', (id, d) => { if (d === null) delete store[id]; else store[id] = JSON.parse(d); });
    await ctx.addInitScript(() => {
      let cb;
      window.FB = { initializeApp: () => ({}), initializeAuth: () => ({}), indexedDBLocalPersistence: 1, browserLocalPersistence: 1, browserPopupRedirectResolver: 1,
        onAuthStateChanged: (a, f) => { cb = f; setTimeout(() => f({ displayName: 'Test', email: 't@x', emailVerified: true }), 50); }, getRedirectResult: async () => null, signOut: async () => cb(null),
        getFirestore: () => ({}), doc: (fs, c, id) => id,
        getDoc: async id => { const d = await window.__get(id); return { exists: () => !!d, data: () => JSON.parse(d) }; },
        writeBatch: () => { const ops = []; return { set: (id, d) => ops.push([id, JSON.stringify(d)]), delete: id => ops.push([id, null]), commit: async () => { for (const [i, d] of ops) await window.__set(i, d); } }; } };
      localStorage.setItem('racing.cloud', '1');
    });
    const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('console', m => m.type() === 'error' && !ignore(m.text()) && errs.push(name + ' console: ' + m.text()));
    await p.goto(URL); await p.waitForTimeout(2500); return { p, errs, name };
  };
  const nRuns = d => d.p.evaluate(() => MCUI.test.st().runs.length);
  const check = async d => { const r = await d.p.evaluate(() => MCUI.test.check()); console.log(`${d.name}: ${r.runs} výjazdov, ${r.laps} kôl, problémov: ${r.issues.length}`); r.issues.slice(0, 30).forEach(x => console.log('   ' + x)); if (r.issues.length) fails.push(`${d.name} samokontrola: ${r.issues.length}`); };
  // Analýza: pre každý okruh+motorku 4 najrýchlejšie kolá (z rôznych výjazdov, ak sa dá) a všetky záložky
  const analyse = async d => {
    await d.p.click('nav button[data-p=mychron]'); await d.p.waitForTimeout(300);
    const groups = await d.p.evaluate(() => { const st = MCUI.test.st(), g = {};
      for (const r of st.runs) for (const l of r.laps) if (l.sel !== false) (g[r.circuit + '|' + r.cls] = g[r.circuit + '|' + r.cls] || []).push([l.dur, r.id + '#' + l.n]);
      const out = []; for (const [k, a] of Object.entries(g)) { a.sort((x, y) => x[0] - y[0]); out.push([k, a.slice(0, 4).map(x => x[1])]);
        if (a.length > 6) { const q = [0, Math.floor(a.length / 3), Math.floor(2 * a.length / 3), a.length - 1]; out.push([k, q.map(i => a[i][1])]); } } // aj pomalšie kolá a kolá z boxov
      return out; });
    let n = 0;
    for (const [k, pick] of groups) {
      for (const t of T) {
        const res = await d.p.evaluate(([pick, t, cls]) => { const st = MCUI.test.st(); st.pick = pick; st.tab = t; st.sectors = null; RD.db.cls = cls; const t0 = performance.now(); try { MCUI.test.render(); } catch (e) { return 'výnimka: ' + e.message; } const dt = performance.now() - t0; window.__tm = window.__tm || {}; if (!(window.__tm[t] > dt)) window.__tm[t] = dt;
          const el = document.getElementById('t-' + t); if (!el || el.hidden) return 'záložka sa neukázala'; const tx = el.textContent + document.getElementById('mcPick').textContent; // textContent: aj obsah zatvorených okienok (Analýza po kolách)
          if (t === 'prevody' && !el.querySelector('.gnum')) return 'chýba Prevod v číslach (Michal 20.12.)';
          if (t === 'brzdy' && el.querySelector('.lrep') && el.querySelector('.lrp li.b .ln') && !el.querySelector('.lrp li.b em')) return 'tvrdé brzdy bez šípky ▲/▼ (Michal 20.12.)';
          if (t === 'zakruty' && el.querySelector('.zon') && !el.querySelector('.zon .ztab')) return 'detail zákruty bez tabuľky (Michal 20.12.)';
          if (t === 'zakruty' && document.querySelector('#zNotes').textContent.trim()) return 'v Zákrutách je zase Analýza so zisteniami (Michal 20.12. zrušil)';
          if (t === 'brzdy' && document.querySelector('#bZoomLeg li')) return 'pod mapkou zákruty je zase rozpísaný text (Michal 20.12.)';
          if (t === 'sektory' && (el.querySelector('.idlist') || !el.querySelector('.tot .stb'))) return 'Sektory: zase „poskladané takto“ alebo chýba stopa v rámčeku (Michal 20.12.)';
          if (t === 'prevody') { const xb = el.querySelectorAll('.gexit button[data-z]'); if (!xb.length || el.querySelectorAll('.gexit button.def').length !== 1 || el.querySelectorAll('.gexit button.on').length !== 1 || el.querySelectorAll('.gnum .gnr[data-k] .gxb').length !== 4) return 'výjazd: chýba výber zákruty (4 tabuľky s tlačidlami, výjazd 1 predvolená) (Michal 20.12.)';  if ([...el.querySelectorAll('.gnum .gxb button')].some(b => b.classList.contains('on') !== b.classList.contains('def'))) return 'Prevod v číslach: po vykreslení nie sú len predvolené zákruty (Michal 20.12.)'; }
          if (t === 'brzdy' && pick.length > 1 && !el.querySelector('.lrep')) return 'chýba rozbor po kolách (Michal 20.12.)';
          const m = tx.match(/.{0,30}(NaN|undefined|Infinity|null m|\[object).{0,20}/); return m ? 'v texte: ' + m[0].replace(/\s+/g, ' ') : ''; }, [pick, t, k.split('|')[1]]);
        n++; if (res) { fails.push(`${d.name} ${k} ${t}: ${res}`); console.log(`   ✗ ${k} ${t}: ${res}`); }
      }
    }
    console.log(`${d.name}: Analýza ${groups.length} okruhov×motoriek, ${n} záložiek`);
    console.log(`${d.name}: najpomalšie vykreslenie (ms): ` + JSON.stringify(await d.p.evaluate(() => Object.fromEntries(Object.entries(window.__tm || {}).map(([k, v]) => [k, Math.round(v)])))));
  };
  // Denník: na každom okruhu otvor prvý deň, prvý výjazd z MyChronu, ťukni na kolo → musí ponúknuť „Pridať do Analýzy“
  const taps = async d => {
    await d.p.click('nav button[data-p=vyjazdy]'); await d.p.waitForTimeout(500);
    const circs = await d.p.evaluate(() => [...document.querySelectorAll('#mcRuns .dc')].map(x => x.dataset.c)); let ok = 0;
    for (const c of circs) {
      const sel = `.dc[data-c="${c.replace(/"/g, '\\"')}"]`;
      await d.p.evaluate(s => { const dc = document.querySelector(s); if (dc && !dc.open) dc.querySelector('summary').click(); }, sel); await d.p.waitForTimeout(250);
      await d.p.evaluate(s => { const dd = document.querySelector(s + ' .dday'); if (dd && !dd.open) dd.querySelector('summary').click(); }, sel); await d.p.waitForTimeout(250);
      await d.p.evaluate(s => { const dl = document.querySelector(s + ' .dday .dlaps'); if (dl && !dl.open) dl.querySelector('summary').click(); }, sel); await d.p.waitForTimeout(250);
      const chip = d.p.locator(sel + ' .dday .chip').first();
      if (!(await chip.count())) { const st = await d.p.evaluate(s => !!document.querySelector(s + ' .dday .mcnote'), sel); if (st) { fails.push(`${d.name} ${c}: výjazd bez dát`); console.log(`   ✗ ${c}: výjazd bez dát`); } continue; }
      await chip.tap(); await d.p.waitForTimeout(300);
      const bar = await d.p.evaluate(() => { const e = document.getElementById('dnkBar'); return e.hidden ? 'nič sa neukázalo' : e.textContent; });
      if (!/Pridať do Analýzy|už je v Analýze/.test(bar)) { fails.push(`${d.name} ${c} ťuk: ${bar.slice(0, 80)}`); console.log(`   ✗ ${c} ťuk: ${bar.slice(0, 80)}`); } else ok++;
      await d.p.evaluate(() => { const b = document.querySelector('#dnkBar button[data-a=close]'); if (b) b.click(); });
      await d.p.click('nav button[data-p=okruh]'); await d.p.click('nav button[data-p=vyjazdy]'); await d.p.waitForTimeout(300);
    }
    console.log(`${d.name}: Denník ťuknutie OK na ${ok} z ${circs.length} okruhov`);
  };
  const A = await mk('A');
  await A.p.click('nav button[data-p=vyjazdy]');
  for (let i = 0; i < files.length; i += 40) { await A.p.setInputFiles('#mcFile', files.slice(i, i + 40)); let last = -1;
    for (let k = 0; k < 120; k++) { await A.p.waitForTimeout(1000); const n = await nRuns(A); if (n === last && n > 0) break; last = n; } }
  console.log(`A: nahraté súbory ${files.length}`);
  await check(A); await analyse(A); await taps(A);
  await A.p.evaluate(() => CLOUD.sync()); await A.p.waitForTimeout(3000);
  console.log('Na internete dokumentov:', Object.keys(store).length);
  const B = await mk('B'); const want = await nRuns(A); let nb = 0;
  for (let k = 0; k < 180; k++) { await B.p.waitForTimeout(1000); nb = await nRuns(B); if (nb >= want) break; if (k % 30 === 29) await B.p.evaluate(() => CLOUD.sync()); }
  if (nb < want) fails.push(`B má ${nb} z ${want} výjazdov`); console.log(`B: stiahnuté ${nb} z ${want} výjazdov`);
  await B.p.click('nav button[data-p=okruh]'); await B.p.waitForTimeout(300);
  await check(B); await analyse(B); await taps(B);
  const errs = [...A.errs, ...B.errs].filter(e => !ignore(e)); errs.forEach(e => fails.push(e));
  // každodenné veci (Okruh, Nastavenia, Nový okruh, Stopky, rekord, súper, Denník) – test/ui.js
  const ui = require('child_process').spawnSync(process.execPath, [path.join(__dirname, 'ui.js'), String(PORT)], { encoding: 'utf8', timeout: 240000 });
  const uo = (ui.stdout || '') + (ui.stderr || ''); console.log('\n' + uo.split('\n').filter(l => /✗|UI:|Error/.test(l)).join('\n'));
  if (ui.status !== 0) fails.push('UI kontrola: ' + (uo.match(/UI: .*/) || ['spadla'])[0]);
  console.log('\n' + (fails.length ? `CHYBY (${fails.length}):\n` + [...new Set(fails)].slice(0, 50).join('\n') : 'VŠETKO V PORIADKU'));
  await b.close(); process.exit(fails.length ? 1 : 0);
})();
