// Dáta na internete (Firebase, zadarmo). Zariadenie má vždy vlastnú kópiu (funguje aj bez signálu),
// keď je signál, zmeny sa pošlú na internet a stiahnu sa zmeny z ostatných zariadení.
// Spájanie je trojcestné: porovná sa naša kópia, kópia na internete a stav po poslednej synchronizácii,
// takže výjazd pridaný v telefóne a iný výjazd pridaný v notebooku ostanú oba a zmazaný výjazd sa nevráti.
(function () {
'use strict';
const CFG = { apiKey: 'AIzaSyBeLrc29awvbwFxc-eVBBzMVjKyVWgQgCU', authDomain: 'racing-dennik.firebaseapp.com', projectId: 'racing-dennik', storageBucket: 'racing-dennik.firebasestorage.app', messagingSenderId: '607418551232', appId: '1:607418551232:web:6a8d38bd10494dcb695625' };
const $ = id => document.getElementById(id);
const CHUNK = 300000;                                        // znakov na jeden dokument (limit Firestore je 1 MB)
const UI_ONLY = ['pick', 'tab', 'a', 'b', 'editRun', 'sectors', 'onlyC']; // výber v Analýze je pre každé zariadenie zvlášť
const BASEKEY = 'base';
const DEV_ONLY = ['current', 'cls', 'backupAt']; // vybraný okruh a motorka sú pre každé zariadenie zvlášť

// ---------- pomocné ----------
const hash = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36) + '.' + s.length.toString(36); };
const J = o => JSON.stringify(o);
const same = (a, b) => J(a) === J(b);
const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
const itemKey = x => isObj(x) ? (x.id ?? x.k ?? x.mc ?? x.src ?? (x.n != null ? 'n' + x.n : undefined)) : undefined;
const sessKey = s => 's' + hash([s.date, s.time, s.cls, s.type, (s.laps || []).join(','), s.name || '', s.num || ''].join('|'));

// trojcestné spojenie: b = stav po poslednej synchronizácii, l = toto zariadenie, r = internet
function merge3(b, l, r) {
  if (same(l, r)) return l;
  if (same(b, l)) return r;
  if (same(b, r)) return l;
  if (isObj(l) && isObj(r)) {
    const bb = isObj(b) ? b : {}, out = {};
    for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) {
      const v = merge3(bb[k], l[k], r[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (Array.isArray(l) && Array.isArray(r)) {
    // zoznam textov (motorky, prečítané súbory…) = množina
    if (l.concat(r).every(x => typeof x === 'string')) {
      const bs = new Set(Array.isArray(b) ? b : []), ls = new Set(l), rs = new Set(r);
      return [...new Set([...l, ...r])].filter(x => !(bs.has(x) && (!ls.has(x) || !rs.has(x))));
    }
    // zoznam okruhov / výjazdov s kľúčom
    if (l.length + r.length && l.concat(r).every(x => itemKey(x) !== undefined)) {
      const bm = new Map((Array.isArray(b) ? b : []).filter(x => itemKey(x) !== undefined).map(x => [itemKey(x), x]));
      const lm = new Map(l.map(x => [itemKey(x), x])), rm = new Map(r.map(x => [itemKey(x), x])), out = [];
      const keys = [...lm.keys()]; for (const k of rm.keys()) if (!lm.has(k)) keys.push(k);
      for (const k of keys) { const v = merge3(bm.get(k), lm.get(k), rm.get(k)); if (v !== undefined) out.push(v); }
      return out;
    }
  }
  return l === undefined ? (same(b, r) ? undefined : r) : (r === undefined && same(b, l) ? undefined : l);
}

// každý výjazd dostane trvalý kľúč (podľa obsahu, takže ten istý výjazd má na každom zariadení rovnaký)
function keyDb(db) {
  for (const c of db.circuits || []) for (const s of (c.sessions || []).concat(c.rivals || [])) if (!s.k && !s.mc && !s.src) s.k = sessKey(s);
  return db;
}

// ---------- miestna pamäť (IndexedDB 'racing', rovnaká ako MyChron) ----------
const idb = (mode, fn) => new Promise((res, rej) => { const o = indexedDB.open('racing', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onerror = () => rej(o.error);
  o.onsuccess = () => { const t = o.result.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }; });
const getBase = () => idb('readonly', s => s.get(BASEKEY)).then(x => x || null).catch(() => null);
const putBase = b => idb('readwrite', s => s.put(b, BASEKEY));

// ---------- Firebase ----------
let retried = false, fb = null, auth = null, fs = null, user = null, busy = false, again = false, timer = 0, lastOk = +localStorage.getItem('racing.syncAt') || 0, lastErr = '';
function loadSdk() {
  if (window.FB) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'fb.js'; s.onload = res; s.onerror = () => rej(new Error('sdk')); document.head.appendChild(s); });
}
async function start() {
  if (fb) return;
  await loadSdk();
  const F = window.FB;
  fb = F.initializeApp(CFG);
  auth = F.initializeAuth(fb, { persistence: [F.indexedDBLocalPersistence, F.browserLocalPersistence] });
  fs = F.getFirestore(fb);
  F.onAuthStateChanged(auth, u => { user = u; show(); if (ok()) soon(1000); });
}
const ok = () => !!(user && user.emailVerified); // dáta sa posielajú až po overení e-mailu

// dlhý text sa uloží do viacerých dokumentov: d/<meno> {n, h} + d/<meno>~1, ~2 …
async function readBlob(name, knownHash) {
  const F = window.FB, m = await F.getDoc(F.doc(fs, 'd', name));
  if (!m.exists()) return null;
  const meta = m.data();
  if (knownHash && meta.h === knownHash) return { h: meta.h, same: true };
  let s = meta.s || '';
  for (let i = 1; i < meta.n; i++) { const p = await F.getDoc(F.doc(fs, 'd', name + '~' + i)); s += p.data().s; }
  if (hash(s) !== meta.h) throw new Error('neúplné dáta na internete');
  return { h: meta.h, v: JSON.parse(s) };
}
function blobWrites(name, str) {
  const parts = []; for (let i = 0; i < str.length || i === 0; i += CHUNK) parts.push(str.slice(i, i + CHUNK));
  const w = [[name, { n: parts.length, h: hash(str), s: parts[0], at: Date.now() }]];
  for (let i = 1; i < parts.length; i++) w.push([name + '~' + i, { s: parts[i] }]);
  return w;
}
async function commit(writes, dels) {
  const F = window.FB; let batch = F.writeBatch(fs), n = 0, size = 0;
  const flush = async () => { if (n) await batch.commit(); batch = F.writeBatch(fs); n = 0; size = 0; };
  for (const [id, data] of writes) { const z = (data.s || '').length; if (n >= 400 || size + z > 6e6) await flush(); batch.set(F.doc(fs, 'd', id), data); n++; size += z; }
  for (const id of dels || []) { if (n >= 400) await flush(); batch.delete(F.doc(fs, 'd', id)); n++; }
  await flush();
}
const runDoc = id => 'r_' + hash(String(id)).replace('.', '_');

// ---------- synchronizácia ----------
async function sync() {
  if (!ok() || !navigator.onLine) return;
  if (busy) { again = true; return; }
  busy = true; lastErr = ''; show('Synchronizujem…');
  try {
    if (!window.RD) throw new Error('aplikácia ešte nie je načítaná');
    if (RD.busy) { busy = false; show(); soon(60000); return; } // počas merania na stopkách sa nič nemení
    const base = (await getBase()) || { db: null, dbH: null, mc: null, mcH: null, ids: {} };
    const writes = [], dels = [];

    // 1) denník (okruhy, výjazdy zo stopiek aj MyChronu, rekordy, ciele)
    const local = keyDb(JSON.parse(J(RD.db))), dev = {};
    for (const k of DEV_ONLY) { dev[k] = local[k]; delete local[k]; }
    const remB = await readBlob('db', base.dbH);
    const rem = !remB ? null : remB.same ? base.db : remB.v;
    const merged = rem ? keyDb(merge3(base.db, local, rem)) : local;
    for (const k of DEV_ONLY) delete merged[k];
    const full = Object.assign({}, merged); for (const k of DEV_ONLY) if (dev[k] !== undefined) full[k] = dev[k];
    if (!same(full, RD.db)) RD.replace(full);
    const mStr = J(merged), mH = hash(mStr);
    if (!remB || remB.h !== mH) writes.push(...blobWrites('db', mStr));
    base.db = JSON.parse(mStr); base.dbH = mH;

    // 2) MyChron: každý výjazd je samostatný dokument, posiela sa len to, čo sa zmenilo
    if (window.MCDATA) {
      await MCDATA.ready;
      const st = MCDATA.get(), meta = {}; for (const k of Object.keys(st)) if (k !== 'runs' && !UI_ONLY.includes(k)) meta[k] = st[k];
      const lRuns = new Map(), lIds = {};
      for (const r of st.runs) { const s = J(r); lRuns.set(String(r.id), s); lIds[r.id] = hash(s); }
      const remM = await readBlob('mc', base.mcH);
      const rv = !remM ? null : remM.same ? { meta: base.mc, ids: base.ids } : remM.v;
      const rIds = rv ? rv.ids || {} : {}, bIds = base.ids || {}, ids = {};
      let changed = false; const keep = [];
      const runs = new Map(st.runs.map(r => [String(r.id), r]));
      for (const id of new Set([...Object.keys(lIds), ...Object.keys(rIds)])) {
        const l = lIds[id], r = rIds[id], b = bIds[id];
        if (l === r) { ids[id] = l; continue; }
        if (l && !r) { if (b === l && rv) { runs.delete(id); changed = true; } else { ids[id] = l; writes.push(...blobWrites(runDoc(id), lRuns.get(id))); } continue; }
        if (!l && r) { if (b === r) { dels.push(runDoc(id)); } else { keep.push(id); ids[id] = r; } continue; }
        if (b === l) { keep.push(id); ids[id] = r; } else { ids[id] = l; writes.push(...blobWrites(runDoc(id), lRuns.get(id))); }
      }
      const mMeta = rv ? merge3(base.mc, meta, rv.meta || {}) : meta;
      const persist = async () => {
        const order = st.runs.map(r => String(r.id)).filter(id => runs.has(id)); for (const id of runs.keys()) if (!order.includes(id)) order.push(id);
        const next = Object.assign({}, st, mMeta, { runs: order.map(id => runs.get(id)) });
        for (const k of Object.keys(st)) if (!(k in mMeta) && k !== 'runs' && !UI_ONLY.includes(k)) delete next[k];
        await MCDATA.put(next, true);
      };
      // Michal 19.12.: v telefóne chýbali výjazdy z MyChronu – sťahuje sa po kúskoch a ukladá priebežne;
      // výjazd, ktorý sa nestiahol, sa skúsi znova (nezapíše sa do base, takže sa nikde nezmaže)
      const failed = new Set(); let got = 0;
      for (const id of keep) {
        let x; try { x = await readBlob(runDoc(id)); } catch (e) { console.warn('run', id, e); failed.add(id); continue; }
        if (x) { runs.set(id, x.v); ids[id] = x.h; changed = true; got++; if (got % 10 === 0) { show(`Sťahujem výjazdy z MyChronu… ${got} z ${keep.length}`); await persist(); } } else delete ids[id];
      }
      if (changed || !same(mMeta, meta)) await persist();
      if (failed.size) { lastErr = `Nepodarilo sa stiahnuť ${failed.size} výjazdov z MyChronu, skúsim znova o chvíľu.`; soon(60000); }
      const mcStr = J({ meta: mMeta, ids }), mcH = hash(mcStr);
      if (!remM || remM.h !== mcH) writes.push(...blobWrites('mc', mcStr));
      const bI = Object.assign({}, ids); for (const id of failed) delete bI[id];
      base.mc = mMeta; base.ids = bI; base.mcH = mcH;
    }

    await commit(writes, dels);
    await putBase(base);
    lastOk = Date.now(); localStorage.setItem('racing.syncAt', lastOk); retried = false;
  } catch (e) {
    console.warn('sync', e);
    if (/permission|insufficient/i.test(e.code || e.message) && !retried) { retried = true; busy = false; try { await user.getIdToken(true); } catch (x) {} return sync(); } // po overení e-mailu treba čerstvé prihlásenie
    lastErr = /permission|insufficient/i.test(e.code || e.message) ? 'Internet odmietol tento účet. Prihlás sa účtom, ktorý má prístup.' : 'Synchronizácia sa nepodarila, skúsim znova neskôr. (' + (e.code || e.message) + ')';
    soon(120000);
  }
  busy = false; show();
  if (again) { again = false; soon(2000); }
}
let due = 0;
function soon(ms) { const t = Date.now() + ms; if (timer && due <= t) return; clearTimeout(timer); due = t; timer = setTimeout(() => { timer = 0; sync(); }, ms); } // skorší termín vyhráva

// ---------- obrazovka (strana Okruh, rámik „Dáta na internete“) ----------
function show(msg) {
  const st = $('cloudInfo'); if (!st) return;
  const t = lastOk ? new Date(lastOk).toLocaleString('sk', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  if (!user) st.textContent = msg || lastErr || 'Nie si prihlásený. Dáta sú zatiaľ len v tomto zariadení.';
  else if (!user.emailVerified) st.textContent = msg || lastErr || 'Ešte treba overiť e-mail: v pošte otvor správu od Racing denník (noreply@racing-dennik…), klikni na odkaz a potom tu ťukni „E-mail som overil“.';
  else st.textContent = msg || (lastErr ? lastErr : (navigator.onLine ? (t ? 'Všetko uložené na internete · ' + t : 'Prihlásený, čakám na prvú synchronizáciu…') : 'Bez signálu. Uložené v zariadení, odošle sa, keď bude signál.'));
  try { const n = window.MCDATA && MCDATA.get() ? (MCDATA.get().runs || []).length : 0; if (user && n) st.textContent += ` · v zariadení ${n} výjazdov z MyChronu`; } catch (e) {}
  st.classList.toggle('bad', !!(lastErr && !msg));
  st.classList.toggle('good', !!(ok() && !lastErr && !msg && lastOk && navigator.onLine));
  $('cloudWho').classList.toggle('good', ok());
  $('cloudForm').hidden = !!user; $('cloudVer').hidden = !user || user.emailVerified;
  $('cloudOut').hidden = !user; $('cloudNow').hidden = !ok();
  $('cloudWho').textContent = user ? (ok() ? '✓ Prihlásený: ' : 'Prihlásený: ') + (user.email || '') : '';
  // Nastavenia (Michal 20.12.): stav „✓ Prihlásený · uložené 23:40“; pri probléme červená bodka na ⚙️ v hlavičke
  const sm = $('cloudSum'); if (sm) { const good = ok() && !lastErr && lastOk && navigator.onLine, bad = !user || !!lastErr || (user && !user.emailVerified);
    sm.textContent = !user ? 'Nie si prihlásený – ťukni sem' : lastErr ? 'Problém s internetom – ťukni sem' : !user.emailVerified ? 'Treba overiť e-mail – ťukni sem' : !navigator.onLine ? 'Bez signálu – uloží sa neskôr' : good ? '✓ Prihlásený · uložené ' + t.split(' ').pop() : 'Prihlásený, ukladám…';
    sm.className = good ? 'good' : bad ? 'bad' : ''; const sb = $('setBtn'); if (sb) sb.classList.toggle('warn', !!(bad && !msg)); }
}
const ERR = { 'auth/invalid-email': 'E-mail nie je napísaný správne.', 'auth/missing-password': 'Napíš heslo.', 'auth/weak-password': 'Heslo musí mať aspoň 6 znakov.',
  'auth/email-already-in-use': 'Účet s týmto e-mailom už existuje. Ťukni na Prihlásiť.', 'auth/invalid-credential': 'Nesprávny e-mail alebo heslo. Ak ešte nemáš účet, ťukni na „Prvýkrát: vytvoriť účet“.',
  'auth/wrong-password': 'Nesprávne heslo.', 'auth/user-not-found': 'Účet s týmto e-mailom neexistuje. Ťukni na „Prvýkrát: vytvoriť účet“.', 'auth/too-many-requests': 'Veľa pokusov. Počkaj pár minút.', 'auth/network-request-failed': 'Bez internetu sa nedá prihlásiť.' };
const errTxt = e => ERR[e.code] || 'Nepodarilo sa (' + (e.code || e.message) + ').';
async function withFb(fn) {
  lastErr = ''; show('Chvíľu strpenia…');
  try { await start(); await fn(window.FB); lastErr = ''; } catch (e) { console.warn('auth', e.code, e.message); lastErr = errTxt(e); }
  show();
}
const creds = () => [$('cloudMail').value.trim(), $('cloudPw').value];
const signIn = () => withFb(F => F.signInWithEmailAndPassword(auth, ...creds()));
const signUp = () => withFb(async F => { const c = await F.createUserWithEmailAndPassword(auth, ...creds()); await F.sendEmailVerification(c.user); });
const resetPw = () => withFb(async F => { const m = creds()[0]; if (!m) throw { code: 'auth/invalid-email' }; await F.sendPasswordResetEmail(auth, m); lastErr = ''; setTimeout(() => show('Poslal som e-mail na zmenu hesla na ' + m + '.'), 0); });
const verified = () => withFb(async F => { await F.reload(user); await user.getIdToken(true); user = auth.currentUser; if (!user.emailVerified) throw { code: 'x', message: 'e-mail ešte nie je overený – klikni na odkaz v pošte' }; soon(500); });
const resend = () => withFb(async F => { await F.sendEmailVerification(user); setTimeout(() => show('E-mail na overenie som poslal znova. Pozri aj priečinok Spam.'), 0); });
function init() {
  if (!$('cloudInfo')) return;
  $('cloudIn').onclick = signIn; $('cloudNew').onclick = signUp; $('cloudReset').onclick = resetPw;
  $('cloudVerOk').onclick = verified; $('cloudVerAgain').onclick = resend;
  $('cloudPw').addEventListener('keydown', e => { if (e.key === 'Enter') signIn(); });
  $('cloudNow').onclick = () => sync();
  $('cloudOut').onclick = async () => { if (!confirm('Odhlásiť? Dáta ostanú v zariadení aj na internete.')) return; await window.FB.signOut(auth); };
  show();
  // knižnica (uložená aj v zariadení) sa načíta hneď, prihlásenie si zariadenie pamätá
  start().catch(() => show());
  addEventListener('online', () => soon(2000));
  addEventListener('offline', () => show());
  addEventListener('rd-save', () => ok() && soon(15000));
  document.addEventListener('visibilitychange', () => { if (ok() && document.visibilityState === 'hidden') sync(); if (ok() && document.visibilityState === 'visible') soon(3000); });
  setInterval(() => ok() && !busy && soon(1000), 10 * 60 * 1000);
}
// harmonogram pre tablet (Michal 20.12.): samostatný dokument d/h_<tajný kód>, tablet ho len číta (pravidlo vo Firebase)
async function putDoc(id, data) {
  if (!user) throw new Error('Nie si prihlásený – ⚙️ Nastavenia → Dáta na internete.');
  await start(); const F = window.FB, b = F.writeBatch(fs); b.set(F.doc(fs, 'd', id), data); await b.commit();
}
window.CLOUD = { sync: () => sync(), merge3, hash, putDoc, get user() { return user; } };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
