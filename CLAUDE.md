# LapCoach (Racing denník) – prehľad pre Clauda

Čítaj ako prvé. Píš po slovensky. Používateľ: Michal (otec jazdca Matiasa), netechnický, píše hlasom z iPhonu,
zle číta malé písmo → veľké písmo, silný kontrast, kroky po jednom („čo ťuknúť“).

## Čo to je
PWA na GitHub Pages: https://8s484c7hrh-wq.github.io/Racing-denn-k/ (vetva main = produkcia, nasadí sa samo ~1 min).
Matias jazdí Ohvale 110 (a 160). Domáci okruh SKC (Slovakia Karting Center), rekord 1:04,326, cieľ 1:02.
Tlačidlá motorky 110–190: logo Ohvale (ohvale.png, z Michalovej fotky; pri zdieľaní appky iným odstrániť – ochranná známka).
Farba appky (--red): oranžová #e8892b (Michal 18.12.). Schéma č. 6 (Michal 19.12.): navy #1b2a4a (hlavička, text, aktívna záložka), oceľová #4a6fa5 (--mute), piesková #f3e3d3 (pozadie), biela (karty); len tieto + farby kôl a mapy. Prekrytia na konci <style> v index.html. Návrhy: /mnt/project-files/aplikacia/farby-navrhy*.png.
Appka: stopky na okruhu, denník výjazdov, rozbor dát z MyChronu (.xrk), synchronizácia cez Firebase.

## Súbory (šetri tokeny: NEčítaj celé, hľadaj grep-om)
- `index.html` (~86 KB) – HTML+CSS všetkých strán + hlavná logika: okruhy/GPS, stopky, denník, hlasové zadávanie, záloha. Objekt `window.RD` (db, save, show, cls, busy, replace).
- `mcui.js` (~82 KB) – strana Analýza a MyChron časť Denníka: nahrávanie .xrk, výber kôl, záložky Prevody/Brzdné body/Zákruty/Sektory/Grafy, rady (coach).
- `mc.js` (~7 KB) – čítačka .xrk (`MC.parse, lapData, events, autoSectors, sectorStats, gears, NP=500`).
- `cloud.js` (~16 KB) – Firebase prihlásenie + synchronizácia (`window.CLOUD`).
- `fb.js` (220 KB, NEČÍTAŤ) – zabalené Firebase SDK (esbuild IIFE `window.FB`; gstatic je pre Clauda blokovaný). Zdroj na prebalenie: npm firebase + esbuild, exporty auth (email/heslo) a firestore/lite.
- `mc-vzorka.json` (356 KB, NEČÍTAŤ) – vzorka 2 výjazdov SKC 9. 8. 2026 (načíta sa, keď nie sú žiadne dáta).
- `sw.js` – offline cache. **Pri každej zmene zvýš `CACHE` ('racing-vNN') a over `wc -c sw.js` (~1082 B, raz sa omylom vyprázdnil).**
- `manifest.json`, `icon.svg`, `icon-180/192/512.png` – meno LapCoach, ikona = čierne stopky s gombíkmi, zelený stúpajúci graf, červený bod.

## Dáta
- `localStorage['racing.v1']` = db denníka: `{circuits:[{id,name,lat,lon,radius,length,shape,pbs{cls},goals{cls},sessions[],rivals[]}], bikes[], cls, current, deleted[], backupAt}`. Session (stopky): laps, at (reálne časy), cls, prevod (front/rear), gumy (Pirelli/PMT, suché/mokré), typ (Tréning/Preteky), `mc` = spojený MyChron výjazd, `k` = obsahový kľúč.
- IndexedDB `racing`/kv: `'mc'` = stav MyChronu `{runs:[{id,cls,circuit,date,time,front,rear,peaks,shape,laps:[{n,dur,len,t,v,r,g,sel,…}]}], pick[], tab, sectors, pickBy…}` (~120 KB/výjazd), `'dir'` = priečinok s .xrk, `'base'` = stav po poslednej synchronizácii.
- Pri zmenách formátu **dáta zachovať** (migrácia, nie mazanie).

## Firebase (zadarmo, Spark)
Projekt `racing-dennik`, Firestore nam5, kolekcia `d`: `db`, `mc` ({meta, ids{runId:hash}}), `r_<hash>` (jeden výjazd); dlhé reťazce po 300 000 znakov (`name~1…`).
Prihlásenie e-mail+heslo (Google okno bolo blokované). Pravidlá: čítať/písať len overený e-mail v zozname → nového člena tímu treba pridať do pravidiel v Firebase konzole.
Sync: trojcestné spájanie `merge3(base, local, remote)`; polia s kľúčom id/k/mc/src/n; per zariadenie (nesynchronizuje sa): current, cls, backupAt, pick, tab, a, b, editRun, sectors.
Spúšťa sa 15 s po uložení (`rd-save`), pri online/visibility, každých 10 min; nie počas bežiacich stopiek (`RD.busy`).

## Strany (spodné menu: Okruh · Stopky · Denník · Analýza)
- Otvára sa na **Okruh**; ak GPS nájde známy okruh a menu sa nedotkol → rovno **Stopky**.
- **Okruh**: vybraný okruh → rozklikávacie „Vybrať okruh · z nahratých (N)“ (#csel, po výbere sa zavrie; Michal 19.12.) → Nový okruh (len tlačidlom, z OSM Overpass/GPS) → ☁️ Dáta na internete (zelené „✓ Prihlásený“, „Všetko uložené“) → Záloha (dole). Premenovať/spojiť okruh. Žiadny predvolený zoznam okruhov okrem SKC.
- **Stopky**: desatiny, stopnutý čas stojí 3 s (FREEZE), rozdiel oproti predch. kolu v tlačidle, najrýchlejšie kolo zelené s bodkou, reálny čas každého kola, „Zrušiť ťuknutie“ nezastaví čas. Matias / Súper (súper zvlášť, voliteľne modrý do porovnania). Po „Koniec výjazdu“ hlasové otázky po jednej (prevod, gumy, typ) s prenosom posledných hodnôt.
- **Denník**: po odchode cez menu sa zavrie (ostane len aktuálny okruh, dni zatvorené; MCUI.closeDnk). Okruh → rekordný výjazd hore → dni → výjazdy (20 + „Zobraziť staršie“), stopky aj MyChron, Matias aj súperi. Nahrať z MyChronu: „Načítať nové z MyChronu“ (priečinok `C:\AIM_SPORT\RaceStudio3\user\data` na notebooku, `RaceStudio3_beta` na pevnom PC, po 40). MyChron sa spojí so stopkami ±20 min a jeho časy majú prednosť. Mazanie len tlačidlom + „Naozaj vymazať? Ťukni ešte raz“. **Nikdy nič nemazať automaticky.**
- **Analýza**: porovnanie 2–4 kôl (ťuknutím z Denníka). Farby podľa času: zelené (najrýchlejšie = vzor), modré, oranžové, najpomalšie vždy červené; všetky čísla a vety vo farbe kola. Kolo z iného okruhu vyhodí z porovnania kolá iného okruhu (len z porovnania!). Všetko oddelene podľa motorky (cls).
  - **Prevody**: predvolene „Jedna mapa“ – zelené kolo; PODRŽ tlačidlo iného kola → mapa ukáže to kolo, pustíš → späť zelené (Michal 19.12., pointerdown/up); tlačidlá hneď pod mapou, mapa max 440 px – mapa aj tlačidlá musia byť naraz na obrazovke. Ďalej „Každé kolo zvlášť“ – vlastná mapka pre každé kolo (čas a farba hore, trať farbou stupňa, ▲▼), na telefóne pod sebou, na počítači vedľa seba (Michal 19.12.: musí pochopiť hocikto). Druhé tlačidlo „Rozdiely na jednej mape“: mapa „Rozdiely kôl“ (čiara = stupne zeleného kola, hrubý lem = iné kolo na inom stupni, na mape len písmeno A, B, C… a pod mapou veta pre každé písmeno („medzi 9. a 10. zákrutou: modré kolo išlo na 4. stupni, zelené na 3. – modré preradilo na 4. skôr ako zelené“; Michal 19.12.: musí to pochopiť hocikto), pod tým „Ako to čítať“, popisy sa neorežú na okraji vedľa trate s vodiacou čiarou), ▲ zelená preradenie hore / ▼ červená dole; pod mapou (Michal 19.12. zrušil tabuľku): hodnotenie prevodu (rozety) jedna veta podľa zeleného kola (otáčky a stupeň na konci najdlhšej rovinky zeleného kola), ostatné kolá len ak majú zbytočné preradenie/iný prevod; potom „Najdôležitejšie rozdiely v radení“ – max 3 vety (iný stupeň v zákrute alebo iný najvyšší stupeň medzi zákrutami), zoradené podľa straty času. Stupeň = z pomeru otáčky/rýchlosť (`MC.gears` v2, Ohvale 4 stupne: odstredivá spojka prekĺzava pri nízkych otáčkach a rozpína pri brzdení, preto R sa fituje len zo vzoriek ≥9000 ot., pevné kroky 4.=R, 3.=1,32·R, 2.=1,93·R, R≈94–107 podľa roziet; pri brzdení stupeň z nasledujúcej spoľahlivej vzorky, medián 15; run.gv=2, staršie výjazdy sa prepočítajú samé); bez otáčok červené upozornenie. Hodnotenie prevodu: koniec rovinky/preradenie cieľ 10 900 ot. (110 najlepšie ťahá v stredných–vysokých otáčkach, nepretáčať); vyššie = krátky, nižšie = dlhý; hlásiť zbytočné krátke preradenie (napr. 10 m na 3. a späť).
  - **Brzdné body**: hlavná mapa = plyn/brzda (Michal 19.12.): zelená = zrýchľuje, svetlomodrá = nezrýchľuje (plachtí/drží/jemne uberá), bordová = brzdí (≥0,2 g) (`phases`); podrž čas kola → ukáže to kolo (ako Prevody). Pod mapou a tlačidlami: rozklikávacie „📊 Analýza – N zistení“ (bNotes, všetky zistenia, Michal 19.12.), potom rozklikávacie „ⓘ Ako to čítať“ (Michal 19.12.). Pod tým zoznam zákrut (tlačidlá „Zákruta N · brzdí na X m ▼“); ťuk otvorí pod tlačidlom mapku zákruty + legendu + čísla kôl, ďalší ťuk zavrie (st.zoom, #bZoomBox sa presúva do .zopen; Michal 19.12.). Detail zákruty: legenda nad mapkou s nakreslenými značkami (čiarka/guľôčka/štvorček/čierna bodka) – pre nových používateľov. Značky kôl v sebe (zelené najväčšie dole, ďalšie menšie navrch – vidno všetky kolá aj na rovnakom mieste; Michal 19.12. nevidel červené). Do 2 m rovnako (presnosť GPS), 3 m pozor, ≥4 m iný bod. Brzda sa odhaduje z GPS spomalenia – overené 19.12. na 6 okruhoch: Ohvale brzdí 0,25–0,45 g (max ~0,65), samotné ubratie plynu ~0,1–0,15 g → brzda = ≥0,2 g a ≥50 % najprudšieho v zákrute, pod 0,2 g „len ubral plyn“, pustil brzdu = pod 0,15 g. Rozptyl bodov medzi kolami výjazdu ~1,5–2,5 m. **Plný plyn** (Michal 19.12.: dôležité nie je plachtenie vs. jemná brzda, ale kde NEŠIEL NAPLNO, napr. SKC 7 má ísť časom v plnom): obálka zrýchlenia naplno pre stupeň+rýchlosť z kôl okruhu (90. percentil, `envelope`), menej ako 50 % = nie naplno; meria sa výjazd od 3 m za najpomalším miestom po ubratie plynu pred ďalšou zákrutou (`exitStats` → s.pm metre, s.pt s). Hlási „Nie naplno – za 7. zákrutou…“ (rozdiel ≥5 m od zeleného, alebo zelené samo ≥8 m).
  - **Zákruty** (Michal 19.12.): veľká mapa = zelené kolo; PODRŽ čas iného kola → zákruty, kde bolo rýchlejšie (čas prejazdu = čas úseku zákruty, ≥0,01 s), sa vysvietia jeho farbou s „−0,05“, ostatné sivé. Pod mapou rozklikávacie 📊 Analýza (po zákrutách v pieskových blokoch: „Porovnanie so zeleným kolom“, potom „Tu sa dá ešte získať“ z najlepšieho prejazdu; slovo „vzor“ nepoužívať – Michal: čudné, ľudsky „Najlepší prejazd“) a ⓘ Ako to čítať, potom zoznam zákrut (st.zz) – otvorená: mapka stopy každého kola podľa GPS (lineMap, výrez ±30 m od vrcholu, posun GPS odčítaný, zelené najhrubšie; len čiary kôl, BEZ sivej plochy/pásu – Michal 19.12. nechce; Google Maps nejde: nie je v sieti + platený kľúč; `trackEdges` ostala nepoužitá) + najlepší prejazd + pre každé kolo Prejazd/Vrchol/Výjazd/Stupeň/Stopa/Za najlepším prejazdom pod sebou.
  - **Zákruty / Sektory**: čas úseku, vmin, dĺžka stopy (metre prejazdu, „kratšia stopa o X m“), ideálne kolo. Vzor zákruty = najrýchlejší CELÝ prejazd (vstup+stred+výjazd), nie najvyššia rýchlosť v strede.
  - **Sektory** (Michal 19.12.): vždy 4 sektory S1–S4 (`bigSectors`): S1 od štartu, hranice na hraniciach úsekov (polovica medzi vrcholmi zákrut, nikdy v zákrute) najbližšie k štvrtinám dĺžky; po každej zákrute je to v Zákrutách. Hore vedľa seba (Michal 19.12.): oranžové tlačidlo Ideálne kolo = súčet najlepších prejazdov každej zákruty LEN z porovnávaných kôl; ťuk (st.ideal) = mapa po zákrutách vo farbách kôl + zoznam „Zákruta N: modré kolo“; navy karta „Ideálne kolo zo sektorov“ (súčet najlepších 4 sektorov z porovnávaných kôl); najrýchlejšie kolo len číslom zeleno v nadpise „Sektory“ (#sBest). Rámček s ideálnym kolom dňa Michal zrušil (zbytočné). Zoznam sektorov rozbaľovací (st.ss, „Sektor N · zákruty a–b · najrýchlejšie: X“), otvorený = malá mapa celej trate so zvýrazneným sektorom + kolá zoradené podľa času (1., 2.… +rozdiel za najrýchlejším; Michal 19.12.). Mapa: farba sektora = najrýchlejšie kolo, štítky S1… mimo čísel zákrut, hranice sektorov = priečne navy čiary ako štart (`M.gate`), štart má šachovnicovú vlajku (na všetkých mapách).
  - **Grafy** (Michal 19.12. zjednodušiť): mapa a horný popis (#mcHead) skryté, ostali grafy a „Zhodnotenie porovnávania“ (coach(D), Michal 19.12.): 3 body – 1) kde zelené získalo najviac (2 zákruty) a prečo: stupeň (vyšší = pokojnejšia motorka), vrchol, ubratie plynu, plný plyn; 2) vyrovnanosť: kolo s najviac zákrutami rýchlejšími ako zelené + prehraté sektory; 3) čo majú rýchlejšie kolá spoločné (korelácia ≥0,6 času kola s plachtením, metrami po plný plyn, priemerným vrcholom); oranžový box „Rada“ (max 2). „Na čo sa zamerať“ zrušené.
- SKC zákruty pevne (`CORNERS`, m od cieľa / 1103): 124,199,315,435,613,664,770,829,880,925,984.
- Ostatné okruhy: **automatické zákruty** (`MC.corners` + `autoCorners` v mcui.js, 19.12.): priemer z ≤30 najrýchlejších kôl rovnakej trate (dĺžka ±4 %, stopa do 12 m, bez kôl s rušeným GPS), zákruta = stáčanie na jednu stranu ≥25°, vrchol = najnižšia rýchlosť pri ňom; dlhé mierne stáčanie = rýchla zákruta. Na SKC to dá presne Michalových 11. Stabilné na 9 okruhoch. Úseky = polovice medzi vrcholmi.
- `stats(L,a,b,ap,from)`: vrchol hľadá ±15 m od vrcholu zákruty, brzdenie hľadá od vrcholu predošlej zákruty (nie od hranice úseku). `flat` = zákruta v plnom (spomalenie <0,1 g) → v Brzdných bodoch „v plnom, bez brzdenia“. Rozptyl brzdného bodu medzi kolami jedného výjazdu ~2 m.
- Porovnávané kolá: kompaktne, jeden riadok na kolo (čas vo farbe kola 28 px · dátum čas · n. kolo · ✕), vysvetlenie v rozklikávacom „ⓘ Ako to funguje“ (Michal 19.12.).

## Rozbor nového kola – postup (platí pre každý nahratý .xrk, bez ladenia okruhu)
1. `MC.parse` → `lapData` (GPS 25 Hz, otáčky) → `MC.gears` v2 (run.gv=2).
2. Zákruty: SKC `CORNERS`, inak `autoCorners` (MC.corners z ≤30 najrýchlejších kôl trate).
3. `stats` pre každú zákrutu: vrchol ±15 m, brzdenie od predošlého vrcholu; brzda ≥0,2 g a ≥50 % maxima, pustil <0,15 g, `nob` <0,2 g, `flat` <0,1 g.
4. `envelope(run)` (90. percentil zrýchlenia podľa stupňa a rýchlosti) → `partThrottle` (<50 % obálky = nie naplno) → `exitStats`: `s.fm` = m za vrcholom, odkiaľ ide naplno (≥50 % obálky a ≥0,03 g aspoň 3 m; postupné otváranie plynu v náklone NIE je chyba – Michal 19.12.), `s.pm` = koľko m potom ešte nešiel naplno pred ďalšou zákrutou (ubral). Karta zákruty: riadky pod sebou „Plachtí: X m / Púšťa brzdu: X m pred vrcholom / Plný plyn: X m za vrcholom / Prerušil zrýchľovanie: X m (len ≥5 m; Michal 19.12. názov)“. Zistenia „Neskôr plný plyn“ (≥5 m oproti zelenému) a „Prerušil zrýchľovanie“.
5. `phases(o)` pre mapu plyn/brzda (zelená ≥0,03 g, svetlomodrá, bordová ≤−0,2 g, medián 5 bodov).
Kontrola 19.12. (skripty /tmp/an/val.js, b1.js – strácajú sa; zopakovať pri zmene prahov): 8 okruhov, 680 kôl, 7 765 prejazdov zákrut – 0 chýb (NaN), 0 zlých poradí (brzda→pustil→vrchol), rozptyl brzdného bodu ~2 m. Otvorené: SKC 1. zákruta (pri cieľovej čiare) rozdiely brzdenia 9–14 m – preveriť.

## Tréner (cieľ appky)
Matiasova slabina: na nájazde dobrzdí „na istotu“, pomalý v strede zákruty, plynu sa nebojí. Rady: kratšie/neskoršie brzdenie, skôr pustiť brzdu, viac rýchlosti v strede. Sledovať „plachtenie“ (medzera ubratie plynu → brzda). Dlhší prevod (zadná 33 namiesto 35) raz = −1,5 s. Rozety 9. 8. 2026: 14/34.

## Formát .xrk (vlastná čítačka)
Bloky `<hTAG\0`+len32+ver+`>`; LAP `<HHIIII` (?, číslo kola, trvanie ms, 0, ?, koniec ms); GPS 25 Hz, ECEF cm (offset 16), rýchlosť ECEF cm/s (32). Otáčky čítané v mc.js. Vzorky: `/mnt/project-files/aplikacia/mychron-vzory/`. MyChron názvy: AMK = Trebatice, Brezova = Visonta.

## Postup práce
1. Úprava → `node -e "new Function(require('fs').readFileSync('mcui.js','utf8'))"` (syntax).
2. Test Playwright: `python3 -m http.server 8765` v repe; skripty v `/tmp/mc` sa strácajú – jednoduchý test: preklikať všetky strany a záložky a skontrolovať pageerror.
3. Zvýš CACHE v sw.js, commit, `git push origin main`, po ~90 s `gh api "repos/8s484c7hrh-wq/racing-denn-k/actions/runs?per_page=1"`.
4. Kópiu zmenených súborov do `/mnt/project-files/aplikacia/`.
5. Michalovi povedz: zatvoriť a znova otvoriť appku.

## Otvorené / neskôr
- Il Sagittario: VYRIEŠENÉ 19.12. (otáčky sú vo všetkých súboroch, chyba bola v odhade stupňa). Všetky .xrk Michala: /mnt/project-files/mychron.zip (192 súborov).
- Hotové 19.12.: automatické zákruty + spresnené brzdenie. Michal skontroluje a doladí. Prípady AA s 14–16 preradeniami/kolo preveriť. 160 nemá zatiaľ kroky prevodovky (fallback).
- Doladiť Brzdné body, Zákruty, Sektory, Grafy (Michal videl chybičky).
- OCR časov z fotky laptimera (vzory v `/mnt/project-files/aplikacia/vzory-laptimer/`, párovať číslo+trieda).
- Meno jazdca podľa prihláseného používateľa, kolega z tímu (pridať e-mail do pravidiel).
- Odhad roziet z otáčok (jednoducho). V telefóne držať len posledné dni.
- Snímač tlaku brzdy AiM (overiť).
- Ladenie okruhu (Michal 19.12., pri celodennom ladení jedného okruhu s čerstvými dátami): krivka zrýchlenia 3. vs 4. stupňa podľa rýchlosti (GPS), strata pri preradení → ideálne miesto preradenia, či sa oplatí skoré preradenie na 4. (Matias radí skôr kvôli stabilite a plnému plynu v zákrute), porovnanie roziet.
- Viacjazyčnosť (Michal 18.12.): vlajky SK / EN v hornom páse, prepne celú appku do angličtiny – až keď bude appka doladená.
