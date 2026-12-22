// Kontrola každodenných vecí v appke (Michal 20.12.: všetko, čo sme dohodli, musí ostať funkčné).
//   cd repo && python3 -m http.server 8765 &   node test/ui.js [PORT]
// Bez .xrk, ~1 min. Spúšťa ju aj test/kontrola.js. Každý riadok = jedno Michalovo pravidlo.
const { chromium } = require('playwright');
const PORT = process.argv[2] || 8765, URL = `http://localhost:${PORT}/index.html`;
const fails = [], ok = [];
const ignore = e => /overpass|nominatim|ERR_FAILED|ERR_TUNNEL|CORS|Failed to load resource/.test(e);
const t = (name, cond, info = '') => { (cond ? ok : fails).push(name + (cond || !info ? '' : ' – ' + info)); console.log((cond ? '  ✓ ' : '  ✗ ') + name + (cond || !info ? '' : ' – ' + info)); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 48.3407, longitude: 17.2216 }, permissions: ['geolocation'] });
  await ctx.addInitScript(() => { window.FB = undefined; });
  const p = await ctx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !ignore(m.text()) && errs.push('console: ' + m.text()));
  const vis = s => p.isVisible(s), txt = s => p.textContent(s), W = ms => p.waitForTimeout(ms);
  await p.goto(URL); await W(2500);

  console.log('Okruh a Nastavenia');
  t('Okruh: názov okruhu nie je v karte (len v hlavičke)', !(await vis('#oName')));
  t('Okruh: tlačidlá Vybrať okruh a Nový okruh', (await vis('#csel')) && (await vis('#cnew')));
  t('Okruh: GPS nie je na prvej strane', !(await p.evaluate(() => { const g = document.getElementById('gps'); return !!g && !!g.offsetParent; })));
  await p.click('#setBtn'); await W(300);
  t('⚙️ otvorí Nastavenia', await vis('#p-nast'));
  const nast = await txt('#p-nast');
  for (const w of ['Nastavenie okruhu', 'Poloha', 'Dáta na internete', 'Záloha']) t('Nastavenia obsahujú: ' + w, nast.includes(w));
  await p.click('#setBack'); await W(300);
  t('← Späť vráti na Okruh', !(await vis('#p-nast')));
  t('Okruh: cieľ zrušený (Michal 20.12.)', !(await vis('#goalFig')) && !/Cieľ/.test(await p.innerText('#p-okruh')));
  await p.click('#setBtn'); await W(300);
  t('Nastavenia: bez cieľa, s „Sektory automaticky“', !(await vis('#goalBox')) && (await vis('#mcAuto')));
  await p.click('#setBack'); await W(200);
  t('Okruh: Vybrať okruh navy pás, Nový okruh oranžový pás (Michal 20.12.)', await p.evaluate(() => getComputedStyle(document.querySelector('#csel>summary')).backgroundColor === 'rgb(27, 42, 74)' && getComputedStyle(document.querySelector('#cnew>summary')).backgroundColor === 'rgb(232, 137, 43)'));
  await p.click('#setCirc'); await W(300); t('„⚙️ Nastavenie okruhu“ otvorí Nastavenia', await vis('#p-nast')); await p.click('#setBack'); await W(200);

  console.log('Nový okruh');
  await p.click('#cnew summary'); await W(200);
  t('Nový okruh má 3 možnosti', (await p.$$('#cnew .nopt')).length === 3);
  const ib = await p.$('#cnew .ib'); const nin = await p.$('#cnew .nin');
  t('ⓘ vysvetlenie je skryté, kým naň neťukneš', nin && !(await nin.isVisible()));
  if (ib) { await ib.click(); await W(150); t('ⓘ po ťuknutí ukáže vysvetlenie', await nin.isVisible()); }
  await p.click('#hereBtn'); await W(200); await p.fill('#hereName', 'Test kužele'); await p.uncheck('#hereShape'); await p.click('#hereAdd'); await W(1200);
  let c = await p.evaluate(() => RD.db.circuits.find(c => c.name === 'Test kužele'));
  t('„Okruh tu, kde stojím“ založí okruh s GPS miestom', c && c.lat && c.manual);
  t('… a bez zaškrtnutia nebude tvar trate z MyChronu', c && c.noShape);
  await p.click('#cnew summary').catch(() => {}); await W(150);
  if (!(await vis('#noBtn'))) { await p.click('#cnew summary'); await W(150); }
  await p.click('#noBtn'); await W(150); await p.fill('#noName', 'Test bez GPS'); await p.selectOption('#noCc', 'ESP'); await p.click('#noAdd'); await W(800);
  c = await p.evaluate(() => RD.db.circuits.find(c => c.name === 'Test bez GPS'));
  t('„Vytvoriť bez GPS“ založí okruh bez polohy so štátom', c && c.nogps && !c.lat && c.cc === 'ESP');
  // vrátiť sa na SKC
  await p.evaluate(() => { const s = RD.db.circuits.find(c => /Slovakia/.test(c.name)); if (s) { RD.db.current = s.id; RD.save(); } });
  await p.reload(); await W(2000);

  console.log('Stopky');
  await p.click('nav >> text=Stopky'); await W(300);
  t('Stopky: plocha je navy', /27, 42, 74/.test(await p.evaluate(() => getComputedStyle(document.getElementById('tap')).backgroundColor)));
  // 22.12.: kontrola kódu (Poznámky, riadok 56)
  await p.dispatchEvent('#startBtn', 'pointerdown'); await W(300); await p.dispatchEvent('#tap', 'pointerdown'); await W(100);
  t('Dvojité ťuknutie (pod 5 s) sa nezapočíta ako kolo', (await p.$$('#laps li')).length === 0 && /Dvojité/.test(await txt('#hint')));
  await W(5000); await p.dispatchEvent('#tap', 'pointerdown'); await W(1200); await p.reload(); await W(1500);
  t('Bežiaci výjazd prežije obnovenie stránky (kolo ostane, čas beží, otvorené Stopky)', await vis('#p-stopky') && (await p.$$('#laps li')).length === 1 && await p.evaluate(() => RD.busy && document.getElementById('tap').classList.contains('run')));
  { const a = await txt('#clock'); await W(400); const z = await txt('#clock'); const sec = +z.split(':')[1].replace(',', '.'); t('… a čas kola pokračuje správne', a !== z && sec > 2.5 && sec < 6, a + ' / ' + z); }
  await p.click('#stop'); await W(500); await p.reload(); await W(1500);
  t('Neuložený skončený výjazd prežije obnovenie a dá sa uložiť', (await vis('#saveBtn')) && (await p.$$('#laps li')).length === 1);
  await p.dispatchEvent('#tap', 'pointerdown'); await W(200);
  t('Ťuknutie na stopky neuložený výjazd nezmaže', (await p.$$('#laps li')).length === 1 && !(await vis('#startBtn')));
  await p.evaluate(() => { const o = JSON.parse(localStorage.getItem('racing.run')); o.on = true; o.last -= 3600e3; o.wall -= 3600e3; localStorage.setItem('racing.run', JSON.stringify(o)); }); await p.reload(); await W(1500);
  t('Výjazd starší ako 30 min: čas nebeží, kolá čakajú na uloženie', (await vis('#saveBtn')) && !(await p.evaluate(() => document.getElementById('tap').classList.contains('run'))));
  await p.click('#discard'); await W(150); await p.click('#discard'); await W(300); await p.reload(); await W(1500);
  t('Zahodený výjazd sa už nevráti', !(await p.evaluate(() => RD.busy)));
  // plná pamäť
  await p.evaluate(() => { Storage.prototype._si = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('QuotaExceededError'); }; RD.save(); });
  t('Zlyhanie uloženia ukáže červený pás', await vis('#saveErr'));
  await p.evaluate(() => { Storage.prototype.setItem = Storage.prototype._si; RD.save(); });
  t('… a po úspešnom uložení zmizne', !(await vis('#saveErr')));
  // oprava rekordu
  await ctx.setGeolocation({ latitude: 48.0494, longitude: 17.5684 }); await p.reload(); await W(1500); // SKC má rekord
  const pbOrig = await p.evaluate(() => { const c = RD.db.circuits.find(c => c.id === RD.db.current); return c.pbs[RD.cls].t; });
  await p.click('#setBtn'); await W(200); await p.fill('#pbIn', 'abc'); await p.click('#pbSave'); await W(150);
  t('Rekord: zlý zápis sa neuloží', /napíš takto/.test(await txt('#pbMsg')) && pbOrig === await p.evaluate(() => RD.db.circuits.find(c => c.id === RD.db.current).pbs[RD.cls].t));
  await p.fill('#pbIn', '1:03,5'); await p.click('#pbSave'); await W(200);
  t('Rekord sa dá ručne opraviť v Nastaveniach', 63.5 === await p.evaluate(() => RD.db.circuits.find(c => c.id === RD.db.current).pbs[RD.cls].t));
  await p.fill('#pbIn', ''); await p.click('#pbSave'); await W(200);
  t('Prázdny rekord = vypočíta sa znova z jázd', Math.abs(pbOrig - await p.evaluate(() => RD.db.circuits.find(c => c.id === RD.db.current).pbs[RD.cls].t)) < 0.01);
  await p.click('nav >> text=Stopky'); await W(300);
  await p.evaluate(() => { RD.minLap = 0.3; }); // ďalej skúšobné krátke kolá
  await p.dispatchEvent('#startBtn', 'pointerdown'); await W(300);
  t('Počas behu je dole pruh „ĎALŠIE KOLO“', await p.isVisible('.lapcta'));
  t('Počas behu je plocha navy (nie zelená)', /27, 42, 74|36, 55, 95/.test(await p.evaluate(() => getComputedStyle(document.getElementById('tap')).backgroundColor)));
  for (const w of [1500, 1100, 1900, 1300]) { await W(w); await p.dispatchEvent('#tap', 'pointerdown'); }
  await W(200);
  const c1 = await txt('#clock'); await W(400); const c2 = await txt('#clock');
  t('Veľký čas beží ďalej aj po stopnutí kola', c1 !== c2, c1 + ' / ' + c2);
  t('Stopnutý čas vyskočí hore', await vis('#last'));
  await W(3300); t('Stopnutý čas po 3 s zmizne', !(await vis('#last')));
  t('Najrýchlejšie kolo zelené, najpomalšie červené', (await p.$$('#laps li.best')).length === 1 && (await p.$$('#laps li.worst')).length === 1);
  await p.click('#stop'); await W(600);
  t('Po „Koniec výjazdu“ posun na zoznam kôl', await p.evaluate(() => { const r = document.getElementById('lapsBox').getBoundingClientRect(); return r.top < 500 && r.bottom > 0; }));
  t('Nad kolami Začiatok výjazdu / Najlepšie kolo', /Začiatok/.test(await txt('#startInfo')) && /Najlepšie/.test(await txt('#startInfo')));
  t('Semafor vyrovnanosti je zrušený', !(await p.$('.sema')));
  t('Dole „Uložiť do Denníka“ aj „Zahodiť výjazd“', (await vis('#saveBtn')) && (await vis('#discard')));
  // Zahodiť: prvé ťuknutie len pýta
  await p.click('#discard'); await W(200);
  t('Zahodiť sa najprv opýta „Ťukni ešte raz“', /ešte raz/.test(await txt('#discard')));
  await W(8500);
  // rekord – falošne krátke kolo
  await p.evaluate(() => { const c = RD.db.circuits.find(c => c.id === RD.db.current); c._pb = JSON.stringify(c.pbs); });
  const pb0 = await p.evaluate(() => JSON.stringify(RD.db.circuits.find(c => c.id === RD.db.current).pbs));
  await p.click('#saveBtn'); await W(700);
  const pb1 = await p.evaluate(() => JSON.stringify(RD.db.circuits.find(c => c.id === RD.db.current).pbs));
  t('Rekord zo stopiek sa neuloží sám', pb0 === pb1);
  t('Zelená otázka „Nový rekord?“', await vis('#pbAsk'));
  await p.click('[data-pb="0"]'); await W(300);
  t('„Nie (zle stopnuté)“ rekord nezmení', pb0 === await p.evaluate(() => JSON.stringify(RD.db.circuits.find(c => c.id === RD.db.current).pbs)) && !(await vis('#pbAsk')));
  const ses = await p.evaluate(() => { const c = RD.db.circuits.find(c => c.id === RD.db.current); return (c.sessions || []).slice(-1)[0]; });
  t('Výjazd zo stopiek je uložený v Denníku', ses && ses.laps && ses.laps.length >= 3 && ses.noPb);

  // zahodiť naozaj (2× ťuk) vynuluje stopky
  await p.dispatchEvent('#startBtn', 'pointerdown'); for (const w of [900, 900]) { await W(w); await p.dispatchEvent('#tap', 'pointerdown'); }
  await p.click('#stop'); await W(300); await p.click('#discard'); await W(150); await p.click('#discard'); await W(400);
  const dz = await p.evaluate(() => [document.querySelectorAll('#laps li').length, document.getElementById('lapsBox').hidden, document.getElementById('discard').textContent]);
  t('„Zahodiť výjazd“ 2× ťuk vynuluje stopky', dz[0] === 0 && dz[1], dz.join(' | '));
  // „Áno, uložiť rekord“
  await p.dispatchEvent('#startBtn', 'pointerdown'); for (const w of [800, 700, 900]) { await W(w); await p.dispatchEvent('#tap', 'pointerdown'); }
  await p.click('#stop'); await W(300); await p.click('#saveBtn'); await W(500);
  if (await vis('#pbAsk')) { await p.click('[data-pb="1"]'); await W(300); }
  t('„Áno, uložiť rekord“ zapíše nový rekord', pb0 !== await p.evaluate(() => JSON.stringify(RD.db.circuits.find(c => c.id === RD.db.current).pbs)));

  console.log('Súper');
  await p.dispatchEvent('#startBtn', 'pointerdown'); for (const w of [1200, 900, 1300]) { await W(w); await p.dispatchEvent('#tap', 'pointerdown'); }
  await p.click('#stop'); await W(400);
  t('Ďalší jazdci sú skrytí pod ••• (Michal 20.12.)', await p.evaluate(() => document.getElementById('riderPanel').hidden && !!document.getElementById('moreR')));
  await p.click('#moreR'); await W(150); await p.click('#addRider'); await W(300);
  t('Matias/Súper sa dá prepnúť aj po „Koniec výjazdu“', await vis('#rq'));
  t('Pri súperovi nie je otázka „Kam ho zaradiť“', !/Kam ho zaradi/.test(await txt('#rq')));
  const nr = await p.evaluate(() => RD.db.circuits.find(c => c.id === RD.db.current).rivals.length);
  await p.fill('#rq_num', ''); await p.fill('#rq_name', ''); await p.click('#saveBtn'); await W(400);
  t('Súper bez čísla a mena sa neuloží (červené upozornenie)', (await vis('#rqMsg')) && nr === await p.evaluate(() => RD.db.circuits.find(c => c.id === RD.db.current).rivals.length));
  await p.fill('#rq_num', '99'); await p.fill('#rq_name', 'Simon'); await p.click('#saveBtn'); await W(600);
  const rv = await p.evaluate(() => RD.db.circuits.find(c => c.id === RD.db.current).rivals.slice(-1)[0]);
  t('Súper sa uloží s číslom a menom, vždy do Denníka', rv && rv.num === '99' && rv.name === 'Simon' && rv.cmp === true);
  t('Ďalší jazdec: po uložení je „Simon“ tlačidlo vedľa Matiasa + „＋ Pridať jazdca“ (Michal 20.12.)', await p.evaluate(() => /Simon/.test(document.getElementById('riders').textContent) && document.getElementById('riderPanel').hidden && /Pridať jazdca/.test(document.getElementById('addRider').textContent) && !/Súper/.test(document.getElementById('who').textContent)));
  await p.click('#who [data-w="m"]'); await W(150); await p.click('#moreR'); await W(150); await p.click('#riders [data-rn]'); await W(150);
  t('Ďalší jazdec: ťuk na meno ho vyberie (stopuje sa pod jeho menom)', await p.evaluate(() => document.querySelector('#riders [data-rn]').classList.contains('on') && document.getElementById('r_name').value === 'Simon' && document.getElementById('riderPanel').hidden && document.getElementById('curR').textContent === 'Simon'));
  await p.click('#who [data-w="m"]'); await W(150);

  console.log('Denník');
  await p.click('nav >> text=Denník'); await W(800);
  const sel = await p.evaluate(() => { const r = RD.db.circuits.find(c => c.id === RD.db.current); return `.dc[data-c="${r.name}"]`; });
  t('Denník: šípka okruhu ostáva oranžová (modrá len pri dni)', await p.evaluate(s => !document.querySelector(s + '>summary .arw.rv'), sel));
  await p.evaluate(s => document.querySelector(s + '>summary').click(), sel); await W(300);
  const day = await p.evaluate(s => { const d = document.querySelector(s + ' .dday'); d.querySelector('summary').click(); return d.querySelector('summary .arw').classList.contains('rv'); }, sel); await W(300);
  t('Denník: šípka dňa so súperom je modrá', day);
  t('Denník: súper je modrý so štítkom „Súper #99 Simon“', await p.evaluate(s => [...document.querySelectorAll(s + ' .drun.riv .rvs')].some(e => /#99 Simon/.test(e.textContent)), sel));
  t('Denník: výjazd zo stopiek má štítok „stopky“', await p.evaluate(s => /stopky/.test(document.querySelector(s + ' .dday').textContent), sel));
  await p.evaluate(s => { for (const d of document.querySelectorAll(s + ' .dday .dlaps')) d.querySelector('summary').click(); }, sel); await W(300);
  t('Denník: legenda pod kolami po riadkoch', await p.evaluate(s => !!document.querySelector(s + ' .lleg li'), sel));
  t('Denník: najpomalšie kolo červené', await p.evaluate(s => { const w = document.querySelector(s + ' .hl li.worst'); return !w || /211, 47, 47/.test(getComputedStyle(w).backgroundColor); }, sel));
  await p.click('nav >> text=Okruh'); await p.click('nav >> text=Denník'); await W(400);
  t('Denník sa po návrate celý zavrie', await p.evaluate(() => ![...document.querySelectorAll('#mcRuns details')].some(d => d.open)));
  // mazanie len s potvrdením
  const n0 = await p.evaluate(() => RD.db.circuits.reduce((a, c) => a + (c.sessions || []).length + (c.rivals || []).length, 0));
  await p.click('nav >> text=Analýza'); await W(300); await p.click('nav >> text=Okruh'); await W(300);
  t('Nič sa nevymazalo samo', n0 === await p.evaluate(() => RD.db.circuits.reduce((a, c) => a + (c.sessions || []).length + (c.rivals || []).length, 0)));

  // Michal 20.12.: po odchode z Analýzy sú sektory/zákruty zatvorené
  await p.click('nav >> text=Analýza'); await W(800);
  await p.evaluate(() => { const st = MCUI.test.st(); const a = []; for (const r of st.runs) for (const l of r.laps) a.push([l.dur, r.id + '#' + l.n]); a.sort((x, y) => x[0] - y[0]); st.pick = a.filter(x => x[0] > 60000).slice(0, 2).map(x => x[1]); st.tab = 'sektory'; MCUI.test.render(); });
  await W(400); await p.evaluate(() => { const b = document.querySelector('button[data-ss="3"]'); if (b) b.click(); }); await W(300);
  const opened = await p.evaluate(() => !!document.querySelector('#sTable .zon'));
  await p.click('nav >> text=Okruh'); await W(300); await p.click('nav >> text=Analýza'); await W(800);
  t('Analýza: po odchode a návrate je sektor zatvorený', opened && await p.evaluate(() => !document.querySelector('#sTable .zon') && !document.querySelector('#zTable .zon')));
  await p.click('nav >> text=Okruh'); await W(300);

  await p.click('nav >> text=Analýza'); await W(300);
  t('Grafy: bez tlačidiel Upraviť sektory / Sektory automaticky', !(await vis('#mcEdit')) && !(await p.evaluate(() => !!document.querySelector('#p-mychron #mcAuto, #p-analyza #mcAuto'))));
  await p.click('nav >> text=Denník'); await W(300);
  t('Denník na počítači: tlačidlá MyChronu sú, veta pre telefón nie', (await vis('#mcFile + span')) && !(await vis('#mcPhone')));
  await p.click('nav >> text=Okruh'); await W(200);
  // Michal 20.12.: „Pridať kolo z Denníka“ v Analýze ukáže len okruh porovnávaných kôl
  await p.click('nav >> text=Analýza'); await W(600);
  await p.evaluate(() => { const st = MCUI.test.st(); st.pick = st.pick.slice(0, 2); MCUI.test.render(); }); await W(300);
  await p.click('#pkAdd'); await W(500);
  const oc = await p.evaluate(() => { const st = MCUI.test.st(), r0 = st.runs.find(x => x.id === st.pick[0].split('#')[0]); const dc = [...document.querySelectorAll('#mcRuns details.dc')]; return !!document.querySelector('.onlyc') && dc.length === 1 && dc[0].dataset.c === r0.circuit && dc[0].open; });
  await p.click('nav >> text=Okruh'); await W(200); await p.click('nav >> text=Denník'); await W(300);
  t('Analýza → Pridať kolo z Denníka: len okruh porovnávaných kôl, po návrate cez menu všetky', oc && !(await p.evaluate(() => !!document.querySelector('.onlyc'))));
  await p.click('nav >> text=Okruh'); await W(200);
  // Michal 20.12.: „AMZS Center“ a „AMZS Center Ptuj“ boli v Denníku 2× – ten istý okruh sa nesmie ukázať dvakrát
  await p.evaluate(async () => { await MCDATA.ready; const mc = MCDATA.get(); const sk = RD.db.circuits.find(c => c.id === 'skc');
    mc.runs[0].circuit = sk.name + ' Senec'; if (mc.runs[1]) mc.runs[1].circuit = sk.name + ' Old'; await MCDATA.put(mc);
    RD.db.circuits.push({ id: 'cvar', name: sk.name + ' Tech', lat: sk.lat, lon: sk.lon, radius: 1500, pbs: {}, goals: {}, shape: sk.shape.slice(0, 160), sessions: [{ k: 'tv1', date: '2026-01-01', time: '10:00', cls: '110', laps: [50.1, 49.8], at: [] }], rivals: [] });
    RD.db.circuits.push({ id: 'cdup', name: sk.name + ' Senec', lat: sk.lat + 0.001, lon: sk.lon, radius: 1500, pbs: {}, goals: {}, shape: [], sessions: [], rivals: [], cc: 'SVK' }); RD.save(); });
  await p.reload(); await W(2500); await p.click('nav >> text=Denník'); await W(500);
  const dup = await p.evaluate(() => { const st = MCUI.test.st(), sk = RD.db.circuits.find(c => c.id === 'skc'); const names = [...document.querySelectorAll('#mcRuns details.dc')].map(d => d.dataset.c);
    return { one: names.filter(n => /Slovakia Karting Center( Senec| Old)?$/.test(n)).length === 1, variant: RD.db.circuits.some(c => c.id === 'cvar') && names.includes(sk.name + ' Tech'), runs: st.runs.every(r => r.circuit === sk.name), db: !RD.db.circuits.some(c => c.id === 'cdup') }; });
  t('Denník: ten istý okruh (to isté miesto, podobný názov) len raz, výjazdy sa nestratia (Michal 20.12. Ptuj)', dup.one && dup.runs && dup.db, JSON.stringify(dup));
  t('Denník: variant trate na tom istom mieste s inou dĺžkou ostane zvlášť (Michal 20.12. Třinec)', dup.variant, JSON.stringify(dup));
  await p.evaluate(() => { RD.db.circuits = RD.db.circuits.filter(c => c.id !== 'cvar'); RD.save(); });
  await p.click('nav >> text=Okruh'); await W(200);
  // Michal 20.12.: harmonogram v telefóne → tablet s odpočtom (tablet len číta)
  await p.click('nav >> text=Stopky'); await W(300);
  await p.evaluate(() => { document.getElementById('harmSec').open = true; }); await W(200);
  await p.click('#hAdd'); await W(150);
  const hp = await p.evaluate(() => { const r = HARM.parse('09:30 - 09:45 Volny trening 1 MiniGP 110\n10.10 Kvalifikacia Junior GP110\nObed'); return r.length === 2 && r[1].t === '10:10' && HARM.data.items.length >= 1 && /^[A-Za-z0-9]{16}$/.test(HARM.data.code); });
  await p.evaluate(() => HARM.data.items.forEach(x => x.t = '23:59')); // výjazd ešte len bude (meškanie sa po poslednom výjazde vynuluje)
  await p.click('[data-hs="10"]'); await W(150);
  t('Harmonogram: pridať výjazd, čítanie časov z fotky, meškanie +10 min (Michal 20.12.)', hp && await p.evaluate(() => HARM.data.shift === 10));
  // Michal 20.12.: každé odoslanie viditeľne potvrdiť (zelený rámik s časom)
  await p.evaluate(() => { window.__n = 0; window.__cl = window.CLOUD; window.CLOUD = { putDoc: async () => { window.__n++; } }; }); await p.click('#hSend'); await W(300);
  t('Harmonogram: bez dňa sa neodošle (Michal 22.12.)', await p.evaluate(() => __n === 0 && !HARM.data.date && /vyber deň/.test(document.getElementById('hMsg').textContent)));
  await p.fill('#hDate', '2026-01-02').catch(() => {}); await W(600);
  t('Harmonogram: starý dátum sa nedá zadať (Michal 22.12.)', await p.evaluate(() => !HARM.data.date && /už bol/.test(document.getElementById('hMsg').textContent)));
  await p.click('[data-hdt] >> nth=0'); await W(200); await p.click('#hSend'); await W(300);
  t('Harmonogram: pred odoslaním otázka na deň (Michal 22.12.)', await p.evaluate(() => __n === 0 && /Idú výjazdy v tento deň/.test(document.getElementById('hAsk').textContent)));
  await p.click('#hYes'); await W(300);
  t('Harmonogram: po odoslaní zelené potvrdenie s časom (Michal 20.12.)', await p.evaluate(() => { const m = document.getElementById('hMsg'); return m.classList.contains('hok') && /Odoslané na tablet o \d\d:\d\d/.test(m.textContent); }));
  t('Harmonogram: po prvom odoslaní sa návod na tablet otvorí', await p.evaluate(() => document.getElementById('hHow').open));
  await p.click('#hHow>summary'); await W(200); await p.evaluate(() => document.querySelector('[data-hs="5"]').click()); await W(500); await p.evaluate(() => document.querySelector('[data-hs="-5"]').click()); await W(500);
  t('Harmonogram: zatvorený návod ostane zatvorený aj po ďalšom odoslaní (Michal 22.12.)', !(await p.evaluate(() => document.getElementById('hHow').open)));
  t('Harmonogram: horné tlačidlá kategórií sú preč, kategória so šípkou je v každom riadku (Michal 22.12.)', await p.evaluate(() => !document.querySelector('#harmBody [data-hc]') && document.querySelectorAll('.hit').length === document.querySelectorAll('.hit select[data-hk]').length && !!document.querySelector('.hit .hcat i')));
  await p.evaluate(() => { window.__d = null; CLOUD.putDoc = async (k, v) => { window.__d = JSON.parse(v.s); }; }); await p.selectOption('.hit [data-hm]', 'Tréning 1'); await p.selectOption('.hit [data-hk]', '160'); await W(3000);
  t('Harmonogram: zmena kategórie sa uloží a pošle na tablet ako „160 · Tréning 1“ (Michal 22.12.)', await p.evaluate(() => HARM.data.items[0].cls === '160' && document.querySelector('.hit [data-hk]').value === '160' && __d && __d.items.some(x => x.name === '160 · Tréning 1')));
  { // koliesko času: pri zmene sa políčko nesmie prekresliť (na iPhone sa zatváralo)
    const same = await p.evaluate(async () => { const e = document.querySelector('.hit [data-ht]'); e.focus(); for (const v of ['23:15', '23:30', '23:45']) { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 900)); } await new Promise(r => setTimeout(r, 2500)); const ok = e.isConnected && document.activeElement === e && HARM.data.items[0].t === '23:45' && /Odoslané/.test(document.getElementById('hMsg').textContent); e.blur(); return ok; }); await W(500);
    t('Harmonogram: koliesko času sa počas výberu nezatvorí (Michal 22.12.)', same);
    await p.selectOption('.hit [data-hm]', '*'); await W(200); await p.fill('.hit input[data-hn]', 'Superpole'); await p.evaluate(() => document.activeElement.blur()); await W(600);
    t('Harmonogram: názov zo zoznamu alebo vlastný (Michal 22.12.)', await p.evaluate(() => HARM.data.items[0].name === 'Superpole' && document.querySelector('.hit [data-hm]').value === 'Superpole' && ['Test', 'Tréning 1', 'Kvalifikácia', 'Preteky'].every(n => [...document.querySelectorAll('.hit [data-hm] option')].some(o => o.textContent === n))));
  }
  t('Harmonogram: staré názvy „110 · Preteky 1“ sa rozdelia na kategóriu a názov', await p.evaluate(() => { const h = HARM.data; h.items.push({ id: 'old1', t: '23:57', name: '110 · Preteky 1' }, { id: 'old2', t: '23:57', name: 'Test' }); const r = HARM.data.items.slice(-2).map(x => x.cls + '|' + x.name).join(); h.items.splice(-2); return r === '110|Preteky 1,|Test'; }));
  await p.evaluate(() => { const e = document.querySelector('[data-ht]'); e.value = '23:58'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await W(3000);
  t('Harmonogram: zmena času sa pri potvrdenom dni pošle sama (Michal 22.12.)', await p.evaluate(() => /Odoslané/.test(HARM.data.msg) && HARM.data.items.some(x => x.t === '23:58')));
  t('Harmonogram: na druhý deň sa starý dátum sám vymaže (Michal 22.12.)', await p.evaluate(() => { const h = HARM.data, d = h.date; h.date = h.okDate = '2026-01-02'; const ok = HARM.data.date === ''; h.date = h.okDate = d; return ok; }));
  await p.click('#hClose'); await W(200);
  t('Harmonogram: „▲ Zavrieť“ ho schová, šípka ho otvorí (Michal 22.12.)', !(await vis('#harmBody')) && await vis('#harmSec>summary .arw'));
  await p.click('#harmSec>summary'); await W(200); const hOp = await vis('#harmBody'); await p.click('nav >> text=Okruh'); await W(200); await p.click('nav >> text=Stopky'); await W(200);
  t('Harmonogram: po odchode zo Stopiek je zase zatvorený (Michal 22.12.)', hOp && !(await vis('#harmBody')));
  await p.click('#harmSec>summary'); await W(200); await p.click('#hHow>summary'); await W(200);
  await p.evaluate(() => document.getElementById('hQr').click()); await W(1500);
  t('Harmonogram: Spárovať tablet ukáže QR kód s adresou tabletu (Michal 20.12.)', await p.evaluate(() => !document.getElementById('hQrBox').hidden && !!document.querySelector('#hQrImg svg')));
  await p.click('[data-hs="5"]'); await W(300);
  t('Harmonogram: zmena meškania sa odošle sama a potvrdí (Michal 20.12.)', await p.evaluate(() => /meškanie \+15 min/.test(document.getElementById('hMsg').textContent)));
  t('Harmonogram: meškanie sa vynuluje po poslednej jazde v programe (Michal 20.12.)', await p.evaluate(() => { const h = RD.db.harm, keep = JSON.stringify(h), d = new Date(Date.now() - 30 * 60000), p2 = n => String(n).padStart(2, '0'); h.items = [{ id: 'x', t: p2(d.getHours()) + ':' + p2(d.getMinutes()), name: '110' }]; h.date = (n => `${n.getFullYear()}-${p2(n.getMonth() + 1)}-${p2(n.getDate())}`)(new Date()); h.shift = 5; h.shiftDay = h.date; HARM.draw ? HARM.draw() : 0; const ok = /Meškanie: <b>0 min/.test(document.getElementById('harmSec').innerHTML) || RD.db.harm.shift === 0; Object.assign(RD.db.harm, JSON.parse(keep)); return ok; }));
  await p.evaluate(() => { window.CLOUD = window.__cl; });
  // Michal 20.12.: v harmonograme sú 110, 160, 190 – vyberiem naše kategórie, ukážu sa len tie
  t('Harmonogram: kategórie z rôznych názvov – GP2 = 190, Minimotard 110 nie je náš (Michal 20.12.)', await p.evaluate(() => HARM.catsOf('JUNIOR GP 160, GP2 JUNIOR, SENIOR GP160 / 190').join() === '160,190' && HARM.catsOf('Minimotard Junior Stock 90-110 és SuperMotard Junior Stock 140-160').length === 0 && HARM.catsOf('MiniGP 110, MiniGP 160, GP2 Junior').join() === '110,160,190' && HARM.catsOf('JUNIOR GP110 / MINIMOTARD 110').join() === '110'));
  t('Harmonogram: viac dní na fotke – deň podľa nadpisu (Michal 20.12.)', await p.evaluate(() => { const r = HARM.parse('SATURDAY | 08.08.2026\n15:40 - 15:55 110cc - Qualifying Riders Track 0:15\nSUNDAY | 09.08.2026\n11:15 - 11:30 110cc - Race 1 Riders Track 0:15'); return r.length === 2 && r[0].day === '2026-08-08' && r[1].day === '2026-08-09' && r[1].name === '110 · Preteky 1'; }));
  await p.evaluate(() => { HARM.data.cats = ['110', '190']; });
  t('Harmonogram: výber kategórií 110 + 190, z fotky zaškrtnuté len tie (Michal 20.12.)', await p.evaluate(() => { const r = HARM.pickFrom('09:00 Trening MiniGP 110\n09:20 Trening MiniGP 160\n09:40 Trening Junior GP2\n10:00 Trening 190'); return HARM.data.cats.join() === '110,190' && r.map(x => x.on ? 1 : 0).join('') === '1011'; }));
  await p.evaluate(() => { HARM.data.cats = ['110']; });
  { const c3 = await b.newContext({ viewport: { width: 1280, height: 800 } }); const tp = await c3.newPage(); tp.on('pageerror', e => errs.push(e.message));
    const now = new Date(Date.now() + 2 * 60000), pd = n => String(n).padStart(2, '0'), date = `${now.getFullYear()}-${pd(now.getMonth() + 1)}-${pd(now.getDate())}`;
    const doc = { date, shift: 0, items: [{ t: pd(now.getHours()) + ':' + pd(now.getMinutes()), name: 'Tréning 2' }] };
    await tp.route('**/firestore.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ fields: { s: { stringValue: JSON.stringify(doc) } } }) }));
    await tp.goto(URL.replace('index.html', 'tablet.html#TESTCODE12345678')); await tp.waitForTimeout(1200);
    t('Tablet: tlačidlo „Pridať ikonku na plochu“ s návodom (Michal 20.12.)', await tp.evaluate(() => { const b = document.getElementById('instBtn'); if (b.hidden) return false; b.click(); return !document.getElementById('instHelp').hidden && /Pridať na plochu/.test(document.getElementById('instHelp').textContent) && !!localStorage.getItem('tablet.code'); }));
    t('Tablet: tlačidlá „Malé okienko“ sú zatiaľ schované (Michal 22.12.)', await tp.evaluate(() => ['pipBtn', 'pipBtn2'].every(i => !document.getElementById(i).offsetWidth)));
    await tp.reload(); await tp.waitForTimeout(1200);
    await tp.click('#goBtn'); await tp.waitForTimeout(500);
    const tb = await tp.evaluate(() => ({ cls: document.body.className, cd: document.getElementById('cd').textContent, what: document.getElementById('what').textContent }));
    t('Tablet: veľký odpočet do výjazdu, posledné 2 min červený a bliká (Michal 20.12.)', /^r blink/.test(tb.cls) && /^[012]:\d\d$/.test(tb.cd) && /^štart \d\d:\d\d : Tréning 2$/.test(tb.what), JSON.stringify(tb));
    t('Tablet: nápis VÝJAZD! sa zväčšuje, zmenšuje a bliká (Michal 22.12.)', await tp.evaluate(() => { const e = document.getElementById('tip'), c = getComputedStyle(e); return /^(VÝJAZD!|GO! GO! GO!|FULL GAS!)$/.test(e.textContent) && c.animationName === 'vy' && parseFloat(c.fontSize) > parseFloat(getComputedStyle(document.getElementById('what')).fontSize); }));
    const nb = await tp.evaluate(() => { const p2 = n => String(n).padStart(2, '0'), out = []; const it = m => { const d = new Date(Date.now() + m * 60000); return p2(d.getHours()) + ':' + p2(d.getMinutes()); }; const keep = JSON.stringify(TAB.data.items);
      for (const m of [2, 5, 9, 20]) { TAB.data.items = [{ t: it(m), name: '110 · Test' }, { t: it(m + 15), name: '110 · Tréning 1' }, { t: it(m + 30), name: '160 · Tréning 2' }, { t: it(m + 45), name: '110 · Kvalifikácia' }]; TAB.tick(); const b = document.getElementById('next').getBoundingClientRect(), g = document.getElementById('tip').getBoundingClientRect(), t = document.getElementById('clock').getBoundingClientRect(); out.push(document.body.className.includes('tip') === (m < 11) && document.getElementById('lbl').textContent === 'Do výjazdu 110' && document.getElementById('tip').getAnimations().length === (m <= 2 ? 1 : 0) && /^štart \d\d:\d\d : Test$/.test(document.getElementById('what').textContent) && !/na trati/i.test(document.body.innerText) && document.querySelectorAll('#next div').length === 3 && (m > 11 || (getComputedStyle(document.getElementById('tip')).color === 'rgb(255, 255, 255)' && (m !== 5 || getComputedStyle(document.querySelector('#tip .gr')).color === 'rgb(61, 220, 110)') && g.height < 90 && document.getElementById('tip').scrollWidth <= document.getElementById('tip').clientWidth + 1)) && (r => { const F = i => getComputedStyle(document.getElementById(i)).fontSize, B = q => getComputedStyle(document.querySelector(q)).backgroundColor; return t.left < 60 && r.right > innerWidth - 60 && r.left > t.right && r.height < 100 && F('clock') === F('what') && F('lbl') === F('what') && B('.top') === 'rgb(0, 0, 0)' && B('.bot') === 'rgb(0, 0, 0)'; })(document.getElementById('lbl').getBoundingClientRect()) && b.height > 20 && b.bottom <= innerHeight + 1 && (m > 11 || g.left >= b.right - 1) && b.top > innerHeight / 2 && t.top >= 0 && document.querySelector('#next div').getBoundingClientRect().left < 60); }
      TAB.data.items = JSON.parse(keep); TAB.tick(); return out.join(); });
    const fz = await tp.evaluate(() => { const p2 = n => String(n).padStart(2, '0'), keep = JSON.stringify(TAB.data.items), R = Date.now, d = new Date(); d.setSeconds(0, 0); const st = d.getTime() + 20 * 60000, s = new Date(st); TAB.data.items = [{ t: p2(s.getHours()) + ':' + p2(s.getMinutes()), name: 'x' }];
      const out = [5.5, 4.9, 2.1, 1.9].map(m => { Date.now = () => st - m * 60000; TAB.tick(); return document.body.className[0]; }).join(''); Date.now = R; TAB.data.items = JSON.parse(keep); TAB.tick(); return out + '|' + getComputedStyle(document.documentElement).colorScheme; });
    t('Tablet: logo tímu presne v strede medzi hodinami a „Do výjazdu“ (Michal 22.12.)', await tp.evaluate(() => { const r = i => document.getElementById(i).getBoundingClientRect(), a = r('clock'), l = r('logo'), b = r('lbl'); return document.getElementById('logo').width > 100 && l.left - a.right > 10 && Math.abs((l.left - a.right) - (b.left - l.right)) < 2; }));
    t('Tablet: kategória je v rámčeku všade – hore, pri hodinách aj v zozname ďalších jázd (Michal 22.12.)', await tp.evaluate(() => { const p2 = n => String(n).padStart(2, '0'), keep = JSON.stringify(TAB.data), R = Date.now, T = new Date(); T.setHours(9, 0, 0, 0); const t0 = T.getTime(); TAB.data.date = `${T.getFullYear()}-${p2(T.getMonth() + 1)}-${p2(T.getDate())}`; TAB.data.items = [{ t: '11:00', name: '110 · Tréning 1', cls: '110' }, { t: '12:00', name: '160 · Test', cls: '160' }];
      const fr = e => !!e && parseFloat(getComputedStyle(e).borderTopWidth) > 0 && e.scrollWidth <= e.clientWidth + 1; Date.now = () => t0; TAB.tick(); const a = fr(document.querySelector('#what .pill')) && fr(document.querySelector('#next em')); Date.now = () => t0 + 100 * 60000; TAB.tick(); const b = fr(document.querySelector('#lbl .pill')) && fr(document.querySelector('#next em')); Date.now = R; Object.assign(TAB.data, JSON.parse(keep)); TAB.tick(); return a && b; }));
    t('Tablet: posledná minúta – výkričníky po oboch stranách, rýchlejšie, pípne pri 2 min aj pri minúte (Michal 22.12.)', await tp.evaluate(() => { const p2 = n => String(n).padStart(2, '0'), keep = JSON.stringify(TAB.data.items), R = Date.now, d = new Date(); d.setSeconds(0, 0); const st = d.getTime() + 20 * 60000, s = new Date(st); TAB.data.items = [{ t: p2(s.getHours()) + ':' + p2(s.getMinutes()), name: 'x' }]; const e = document.getElementById('cd');
      const f = m => { Date.now = () => st - m * 60000; TAB.tick(); return getComputedStyle(e, '::before').content + getComputedStyle(e, '::after').content + getComputedStyle(document.getElementById('tip')).animationDuration + document.getElementById('tip').textContent; }; const a = f(1.5), b = f(0.99), w = e.getBoundingClientRect(); Date.now = R; TAB.data.items = JSON.parse(keep); TAB.tick();
      window.__dbg = [a, b, w.left, w.right].join('|'); return a === 'nonenone1sVÝJAZD!' && b === '"!""!"0.45sGO! GO! GO!' && w.left >= 0 && w.right <= innerWidth && /\[2, 8\], \[1, 8\]/.test(document.documentElement.innerHTML); }), await tp.evaluate(() => window.__dbg));
    t('Tablet: oranžová od 5 min, červená od 2 min, tmavý režim nemení farby (Michal 22.12.)', /^goor\|.*only/.test(fz), fz);
    t('Tablet: do 2 min nič nebliká, čierne pásy, hore veľké hodiny a „Do výjazdu 110“, dole „štart 18:15 : Tréning 1“, vľavo dole vždy celé ďalšie 3 jazdy, bez „na trati“ (Michal 22.12.)', nb === 'true,true,true,true', nb);
    { const cd = await c3.newCDPSession(tp); await cd.send('Emulation.setAutoDarkModeOverride', { enabled: true });
      await tp.evaluate(async () => { window.__k = JSON.stringify(TAB.data.items); document.documentElement.style.colorScheme = 'light'; document.querySelector('meta[name=color-scheme]').content = 'light'; const d = new Date(Date.now() + 4 * 60000), p2 = n => String(n).padStart(2, '0'); TAB.data.items = [{ t: p2(d.getHours()) + ':' + p2(d.getMinutes()), name: 'x' }]; TAB.tick(); await new Promise(r => setTimeout(r, 900)); });
      const b64 = (await tp.screenshot({ clip: { x: 20, y: 400, width: 4, height: 4 } })).toString('base64');
      const px = await tp.evaluate(async d => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = document.createElement('canvas'), x = c.getContext('2d'); x.drawImage(i, 0, 0); TAB.data.items = JSON.parse(window.__k); TAB.tick(); return [...x.getImageData(1, 1, 1, 1).data].slice(0, 3).join(); }, b64);
      t('Tablet: oranžová ostane oranžová aj v nútenom tmavom režime (Michal 22.12.)', px === '255,138,0', px); await cd.send('Emulation.setAutoDarkModeOverride', { enabled: false }); }
    const tk = await tp.evaluate(() => { const d = new Date(Date.now() + 90 * 60000), p2 = n => String(n).padStart(2, '0'); TAB.data.items[0].t = p2(d.getHours()) + ':' + p2(d.getMinutes()); TAB.tick(); return { cls: document.body.className, cd: document.getElementById('cd').textContent, what: document.getElementById('lbl').textContent }; });
    t('Tablet: výjazd o viac ako hodinu → veľké hodiny, odpočet až hodinu pred (Michal 20.12.)', tk.cls === 'clk' && /^\d\d:\d\d$/.test(tk.cd) && /^Ďalší výjazd/.test(tk.what), JSON.stringify(tk));
    await c3.close(); }
  // Michal 22.12.: vlastné logo tímu – appka ho oreže, zmenší a na tablete sa vždy zmestí do čierneho pásika
  { const c4 = await b.newContext({ viewport: { width: 390, height: 844 } }), q = await c4.newPage(); q.on('pageerror', e => errs.push(e.message));
    await q.goto(URL); await q.waitForTimeout(800); await q.click('#setBtn'); await q.evaluate(() => { window.__p = {}; window.CLOUD = { putDoc: async (k, v) => { window.__p[k] = v.s; } }; });
    const pic = (w, h, bg, draw) => q.evaluate(([w, h, bg, draw]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); } for (const [f, a, b2, d, e] of draw) { x.fillStyle = f; x.fillRect(a, b2, d, e); } return c.toDataURL('image/png').split(',')[1]; }, [w, h, bg, draw]);
    const logos = { siroke: await pic(1600, 700, '#ffffff', [['#e00020', 100, 250, 1400, 200], ['#ffffff', 300, 300, 200, 100]]), vysoke: await pic(600, 1600, '#ffffff', [['#1060ff', 200, 100, 200, 1400]]), tmave: await pic(800, 400, '#ffffff', [['#101010', 100, 100, 600, 200]]), priehladne: await pic(500, 500, '', [['#ffcc00', 50, 50, 400, 400]]), pas: await pic(3000, 200, '#ffffff', [['#e00020', 20, 60, 2960, 80]]) };
    for (const [n, d] of Object.entries(logos)) {
      await q.setInputFiles('#lgFile', { name: n + '.png', mimeType: 'image/png', buffer: Buffer.from(d, 'base64') }); await q.waitForSelector('#lgSave');
      const im = await q.evaluate(async () => { const i = new Image(); i.src = document.getElementById('lgPrev').src; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const px = (a, b2) => [...x.getImageData(a, b2, 1, 1).data].join(); return { w: i.width, h: i.height, mid: px(i.width >> 1, i.height >> 1), in: px(Math.round(i.width * 300 / 1400), i.height >> 1) }; });
      await q.click('#lgSave'); await q.waitForSelector('#lgMsg.hok');
      const id = await q.evaluate(() => RD.db.harm.logo), doc = await q.evaluate(i => window.__p['h_' + i], id);
      const ok2 = im.w <= 640 && im.h <= 160 && (n !== 'siroke' || (Math.abs(im.w / im.h - 7) < 0.1 && im.in === '255,255,255,255')) && (n !== 'vysoke' || Math.abs(im.h / im.w - 7) < 0.4) && (n !== 'tmave' || im.w / im.h < 2.8);
      let bad = ''; for (const [vw, vh] of [[1280, 800], [1024, 768], [844, 390], [1920, 1080], [800, 1280]]) {
        const c5 = await b.newContext({ viewport: { width: vw, height: vh } }), tp = await c5.newPage(); tp.on('pageerror', e => errs.push(e.message));
        const d2 = new Date(Date.now() + 20 * 60000), z = x => String(x).padStart(2, '0'), H = { date: `${d2.getFullYear()}-${z(d2.getMonth() + 1)}-${z(d2.getDate())}`, shift: 0, logo: id, items: [{ t: z(d2.getHours()) + ':' + z(d2.getMinutes()), name: '110 · Tréning 1', cls: '110' }] };
        await tp.route('**/firestore.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ fields: { s: { stringValue: r.request().url().includes('h_' + id) ? doc : JSON.stringify(H) } } }) }));
        await tp.goto(URL.replace('index.html', 'tablet.html#TESTCODE12345678')); await tp.waitForTimeout(300); await tp.click('#goBtn'); await tp.waitForTimeout(500);
        const m = await tp.evaluate(() => { const r = e => document.querySelector(e).getBoundingClientRect(), a = r('#clock'), l = r('#logo'), k = r('#lbl'), s = r('.top'); return { own: document.getElementById('logo').dataset.own === '1', fit: l.top >= s.top && l.bottom <= s.bottom && l.left >= a.right && l.right <= k.left && k.right <= innerWidth + 1, mid: Math.abs((l.left - a.right) - (k.left - l.right)) < 2, top: Math.round(s.height), lg: [Math.round(l.width), Math.round(l.height)] }; });
        if (!m.own || !m.fit || !m.mid) bad += `${vw}x${vh} ${JSON.stringify(m)} `;
        if (process.env.SHOT && vw === 1280) await tp.screenshot({ path: `${process.env.SHOT}/logo-${n}.png` }); await c5.close(); }
      t(`Vlastné logo (${n}): orezané, zmenšené, na každej obrazovke sa zmestí do čierneho pásika a je v strede (Michal 22.12.)`, ok2 && !bad, JSON.stringify(im) + ' ' + bad); }
    if (process.env.SHOT) { await q.locator('#logoSec').scrollIntoViewIfNeeded(); await q.screenshot({ path: process.env.SHOT + '/logo-telefon.png' }); }
    await q.click('#lgDel'); const o1 = await q.evaluate(() => !!RD.db.harm.logo); await q.click('#lgDel'); await q.waitForTimeout(200);
    t('Vlastné logo: „Vrátiť pôvodné“ až na 2. ťuknutie (Michal 22.12.)', o1 && await q.evaluate(() => !RD.db.harm.logo));
    await c4.close(); }
  await p.click('nav >> text=Okruh'); await W(200);
  // Michal 20.12.: na telefóne bez nahrávania MyChronu, len veta + fotka výsledkov
  { const c2 = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }); await c2.addInitScript(() => { window.FB = undefined; });
    const q = await c2.newPage(); q.on('pageerror', e => errs.push(e.message)); await q.goto(URL); await q.waitForTimeout(2000);
    await q.tap('nav >> text=Denník'); await q.waitForTimeout(400);
    t('Denník na telefóne: veta „nahráš na počítači“, bez tlačidiel MyChronu, fotka ostáva', (await q.isVisible('#mcPhone')) && /počítači/.test(await q.textContent('#mcPhone')) && !(await q.isVisible('#mcFile + span')) && !(await q.isVisible('#mcDir')) && (await q.isVisible('#addPhoto')));
    t('Denník: oranžové tlačidlo „Odfoť výsledky“ (Michal 20.12.)', await q.evaluate(() => { const b = document.getElementById('addPhoto'); return /Odfoť výsledky/.test(b.textContent) && getComputedStyle(b).backgroundColor === 'rgb(232, 137, 43)'; }));
    t('Denník na telefóne: veta o počítači v 1 riadku (Michal 20.12.)', await q.evaluate(() => { const e = document.getElementById('mcPhone'); return e.scrollWidth <= e.clientWidth && e.getBoundingClientRect().height < 60; }));
    await q.tap('nav >> text=Stopky'); await q.waitForTimeout(300);
    t('Stopky: tmavá plocha zaoblená aj vpravo (Michal 20.12.)', await q.evaluate(() => { const cs = getComputedStyle(document.getElementById('tap')); return parseFloat(cs.borderTopRightRadius) >= 16 && parseFloat(cs.borderBottomRightRadius) >= 16; }));
    await q.tap('nav >> text=Denník'); await q.waitForTimeout(300);
    // Michal 20.12.: výsledky z fotky – kontrola, Uložiť, riadok 🏁 Výsledky v Denníku, mazanie 2× ťuk
    await q.setInputFiles('#vysFile', require('path').join(__dirname, 'vys-vzor.png'));
    await q.waitForFunction(() => VYS.items.length && VYS.items.every(i => !i.busy), null, { timeout: 120000 });
    const card = await q.evaluate(() => { const b = document.getElementById('vysBox'); return !b.hidden && !!b.querySelector('[data-vs="0"]') && b.querySelector('[data-f="poz"]').value === '4'; });
    t('Výsledky z fotky: okno na kontrolu (4. miesto), nič sa neuloží samo', card && await q.evaluate(() => !RD.db.circuits.some(c => (c.results || []).length)));
    await q.tap('[data-vs="0"]'); await q.waitForTimeout(500);
    const sv = await q.evaluate(() => { const r = RD.db.circuits.flatMap(c => c.results || []); return r.length === 1 && r[0].poz === 4 && Math.abs(r[0].best - 61.783) < 0.002 && r[0].date === '2025-06-14' && !/€/.test(r[0].nazov); });
    const row = await q.evaluate(() => { const e = document.querySelector('#mcRuns .dres'); return !!e && /4\. miesto/.test(e.textContent) && /1:01,783/.test(e.textContent); });
    t('Výsledky z fotky: po Uložiť je v Denníku 🏁 Výsledky so 4. miestom a 1:01,783', sv && row);
    t('Výsledky: oranžový rámik „výsledky“ pri dni aj pri okruhu (Michal 20.12.)', await q.evaluate(() => { const d = document.querySelector('#mcRuns .dday>summary .vtag'), c = document.querySelector('#mcRuns .dc>summary .vtag'); return !!d && !!c && getComputedStyle(d).borderTopColor === 'rgb(232, 137, 43)' && /pretekov/.test(c.textContent); }));
    const pbR = await q.evaluate(() => { const c = RD.db.circuits.find(x => (x.results || []).length), r = c.results[0], pb = c.pbs[r.cls]; return { ok: !!pb && pb.res === r.id && Math.abs(pb.t - r.best) < 0.001, card: !!document.querySelector('#mcRuns .recres'), old: c.name }; });
    t('Výsledky: rýchlejší oficiálny čas = rekord trate, v Denníku „Rekord trate (oficiálne výsledky)“ bez dát (Michal 20.12.)', pbR.ok && pbR.card);
    await q.evaluate(() => document.querySelector('#mcRuns .vdel').click()); await q.waitForTimeout(200);
    const still = await q.evaluate(() => RD.db.circuits.flatMap(c => c.results || []).length);
    await q.evaluate(() => document.querySelector('#mcRuns .vdel').click()); await q.waitForTimeout(300);
    t('Výsledky: po vymazaní výsledku sa rekord vráti na čas z jázd', await q.evaluate(() => { const c = RD.db.circuits.find(x => x.id === 'skc') || RD.db.circuits[0]; const pb = c.pbs && c.pbs['110']; return !!pb && !pb.res && pb.t > 62; }));
    t('Výsledky: Vymazať až na 2. ťuknutie', still === 1 && await q.evaluate(() => RD.db.circuits.flatMap(c => c.results || []).length === 0));
    await c2.close(); }

  const e = errs.filter(x => !ignore(x)); e.forEach(x => fails.push('chyba stránky: ' + x));
  console.log(`\nUI: ${ok.length} v poriadku, ${fails.length} chýb` + (fails.length ? ':\n' + fails.join('\n') : ''));
  await b.close(); process.exit(fails.length ? 1 : 0);
})();
