// MyChron .xrk čítačka a rozbor kôl (beží v prehliadači, nič sa neposiela von)
(function(G){
'use strict';
function str(u8,a,b){let s='';for(let i=a;i<b;i++){const c=u8[i];if(c===0)break;s+=String.fromCharCode(c);}return s.trim();}
function ecef2ll(x,y,z){const a=6378137,e2=6.69437999014e-3,b=a*Math.sqrt(1-e2),ep2=(a*a-b*b)/(b*b);
  const p=Math.hypot(x,y),th=Math.atan2(z*a,p*b);
  const lat=Math.atan2(z+ep2*b*Math.sin(th)**3,p-e2*a*Math.cos(th)**3),lon=Math.atan2(y,x);
  return [lat*180/Math.PI,lon*180/Math.PI];}
function parse(buf){
  const u8=new Uint8Array(buf),dv=new DataView(buf),N=u8.length;
  const meta={},laps=[],gps=[],rpm=[];
  for(let i=0;i<N-12;i++){
    const c=u8[i];
    if(c===0x3c&&u8[i+1]===0x68&&u8[i+5]===0&&u8[i+11]===0x3e){ // <hTAG\0 len ver >
      const tag=String.fromCharCode(u8[i+2],u8[i+3],u8[i+4]),len=dv.getUint32(i+6,true),p=i+12;
      if(len>N-p)continue;
      if(tag==='GPS'&&len>=44){const t=dv.getUint32(p,true),x=dv.getInt32(p+16,true),y=dv.getInt32(p+20,true),z=dv.getInt32(p+24,true);
        if(x||y||z){const vx=dv.getInt32(p+32,true),vy=dv.getInt32(p+36,true),vz=dv.getInt32(p+40,true);
          const ll=ecef2ll(x/100,y/100,z/100);gps.push([t,ll[0],ll[1],Math.sqrt(vx*vx+vy*vy+vz*vz)*0.036]);}}
      else if(tag==='LAP'&&len>=20){const n=dv.getUint16(p+2,true),dur=dv.getUint32(p+4,true),end=dv.getUint32(p+16,true);
        if(dur>0&&!laps.some(l=>l.n===n))laps.push({n,dur,end});}
      else if(['TMD','TMT','RCR','VEH','CMP','TRK'].includes(tag)&&len<200){meta[tag]=str(u8,p,p+len);}
      i=p+len-1;continue;
    }
    if(c===0x28&&u8[i+1]===0x53&&u8[i+10]===0x29&&u8[i+6]===34&&u8[i+7]===0){ // (S t ch=34 u16 )
      const r=dv.getUint16(i+8,true);if(r<20000)rpm.push([dv.getUint32(i+2,true),r]);i+=10;}
  }
  laps.sort((a,b)=>a.n-b.n);
  // chybné GPS záznamy preč (bod ďaleko od okruhu alebo nezmyselná rýchlosť)
  if(gps.length>10){const med=i=>{const a=gps.map(p=>p[i]).sort((x,y)=>x-y);return a[a.length>>1];};const mla=med(1),mlo=med(2);
    for(let i=gps.length-1;i>=0;i--){const p=gps[i];if(p[3]>250||Math.abs(p[1]-mla)>0.05||Math.abs(p[2]-mlo)>0.05)gps.splice(i,1);}}
  gps.sort((a,b)=>a[0]-b[0]);rpm.sort((a,b)=>a[0]-b[0]);
  return {meta:{date:meta.TMD||'',time:meta.TMT||'',racer:meta.RCR||'',vehicle:meta.VEH||'',champ:meta.CMP||'',track:meta.TRK||''},laps,gps,rpm};
}
function interp(arr,t){ // arr [[t,v]] sorted
  let lo=0,hi=arr.length-1;if(hi<0)return 0;if(t<=arr[0][0])return arr[0][1];if(t>=arr[hi][0])return arr[hi][1];
  while(hi-lo>1){const m=(lo+hi)>>1;if(arr[m][0]<=t)lo=m;else hi=m;}
  const a=arr[lo],b=arr[hi];return a[1]+(b[1]-a[1])*(t-a[0])/((b[0]-a[0])||1);}
// jedno kolo: body po 1 % vzdialenosti (N bodov) s časom, rýchlosťou, otáčkami, polohou
const NP=500;
function lapData(x,lap){
  const t1=lap.end,t0=lap.end-lap.dur;const g=x.gps.filter(p=>p[0]>=t0-40&&p[0]<=t1+40);
  if(g.length<20)return null;
  const d=[0];for(let i=1;i<g.length;i++){const a=g[i-1],b=g[i];d.push(d[i-1]+Math.hypot((b[1]-a[1])*111320,(b[2]-a[2])*111320*Math.cos(a[1]*Math.PI/180)));}
  // posun na presný začiatok a koniec kola
  const tt=g.map(p=>p[0]);const dAt=t=>{let i=1;while(i<tt.length-1&&tt[i]<t)i++;const f=(t-tt[i-1])/((tt[i]-tt[i-1])||1);return d[i-1]+(d[i]-d[i-1])*f;};
  const ds=dAt(t0),de=dAt(t1),L=de-ds;
  const out={len:L,t:[],v:[],r:[],lat:[],lon:[]};let j=1;
  for(let k=0;k<NP;k++){const want=ds+L*k/NP;while(j<d.length-1&&d[j]<want)j++;
    const f=Math.max(0,Math.min(1,(want-d[j-1])/((d[j]-d[j-1])||1)));const T=tt[j-1]+(tt[j]-tt[j-1])*f;
    out.t.push((T-t0)/1000);out.v.push(g[j-1][3]+(g[j][3]-g[j-1][3])*f);out.r.push(Math.round(interp(x.rpm,T)));
    out.lat.push(g[j-1][1]+(g[j][1]-g[j-1][1])*f);out.lon.push(g[j-1][2]+(g[j][2]-g[j-1][2])*f);}
  return out;}
// udalosti: brzdenie a podradenie
function events(L){
  const n=L.v.length,brake=[],down=[];
  for(let k=2;k<n-6;k++){ // brzdenie: rýchlosť začne klesať a klesá aspoň 8 km/h
    const fall=L.v[k]-Math.min(...L.v.slice(k,k+40>n?n:k+40));
    if(L.v[k]>=L.v[k-1]&&L.v[k+1]<L.v[k]-0.15&&L.v[k+3]<L.v[k]-0.8&&fall>8&&(!brake.length||k-brake[brake.length-1]>15))brake.push(k);}
  for(let k=1;k<n-3;k++){ // podradenie: otáčky vyskočia hore a rýchlosť pritom klesá
    const jump=L.r[k+2]-L.r[k];
    if(jump>600&&L.v[k+2]<=L.v[k]+0.3&&(!down.length||k-down[down.length-1].k>6)){
      const big=jump>1700?2:1;down.push({k,jump,steps:big});}}
  return {brake,down};}
// automatické sektory: hranice v najrýchlejších miestach medzi zákrutami
function autoSectors(L){
  const n=L.v.length,sm=L.v.map((_,i)=>{let s=0,c=0;for(let j=i-5;j<=i+5;j++){const q=L.v[(j+n)%n];s+=q;c++;}return s/c;});
  const mins=[];for(let i=0;i<n;i++){let ok=true;for(let j=i-20;j<=i+20;j++){if(j!==i&&sm[(j+n)%n]<sm[i]){ok=false;break;}}if(ok&&(!mins.length||i-mins[mins.length-1]>20))mins.push(i);}
  const b=[0];for(let m=0;m<mins.length-1;m++){let best=mins[m];for(let i=mins[m];i<mins[m+1];i++)if(sm[i]>sm[best])best=i;b.push(best);}
  // sektor musí byť aspoň 6 % kola
  const f=[0];for(const x of b.slice(1))if(x-f[f.length-1]>=30&&n-x>=30)f.push(x);
  return f;}
function sectorStats(L,a,b){
  const n=L.v.length,e=b>=n?n-1:b;const t=(b>=n?L.t[n-1]+(L.t[n-1]-L.t[n-2]):L.t[b])-L.t[a];
  let vmin=1e9,vmax=0,rmax=0,rmin=1e9,km=a;for(let k=a;k<=e;k++){if(L.v[k]<vmin){vmin=L.v[k];km=k;}vmax=Math.max(vmax,L.v[k]);rmax=Math.max(rmax,L.r[k]);rmin=Math.min(rmin,L.r[k]);}
  return {t,vmin,vmax,rmax,rmin,kmin:km};}
// prevodový stupeň z pomeru otáčky / rýchlosť (Ohvale: 4 stupne, najvyšší použitý = 4.)
// Ohvale má odstredivú spojku: pri nízkych otáčkach prekĺzava (pomer je vyšší), pri brzdení sa rozpája (pomer klame).
// Preto: 1) presné pomery stupňov sa hľadajú len pri vysokých otáčkach (spojka zopnutá), prevodovka má pevné kroky
// 4. = R, 3. = 1,32·R, 2. = 1,93·R (overené na 150 výjazdoch, 9 okruhov); R závisí od roziet.
// 2) pri akcelerácii/plyne: najvyšší stupeň, ktorého pomer je ≤ nameraný (prekĺzanie pomer len zvyšuje);
// 3) pri brzdení sa stupeň preberie z miesta za brzdením (podraďuje sa na začiatku brzdenia).
const GK=[1,1.32,1.93];
function gears(laps){
  const hi=[];for(const L of laps)for(let k=0;k<L.v.length;k++){const v=L.v[k],r=L.r[k];if(v>20&&r>=9000)hi.push(Math.log(r/v));}
  let R=0,bs=-1;
  for(let c=85;c<=125;c*=1.002){const lc=Math.log(c);let s=0;for(const m of hi)for(const k of GK)if(Math.abs(m-lc-Math.log(k))<0.03){s++;break;}if(s>bs){bs=s;R=c;}}
  if(!hi.length||bs<hi.length*0.2){for(const L of laps)L.g=L.v.map(()=>4);return [];} // bez otáčok sa stupeň nedá určiť
  const P=GK.map(k=>R*k);
  for(const L of laps){const n=L.v.length,g=new Array(n).fill(0);
    // Michal 19.12.: hore radí bez spojky pod plynom; dole podraďuje SO SPOJKOU pri brzdení – otáčky najprv klesnú
    // (spojka stlačená), po podradení a pustení spojky vyskočia hore. Pri brzdení preto stupeň len klesá a mení sa
    // až v mieste, kde otáčky zodpovedajú nižšiemu stupňu (skok otáčok), nie hneď na začiatku brzdenia.
    const cls=k=>{const v=L.v[k],r=L.r[k];if(!(v>8&&r>2500))return 0;const m=r/v;for(let i=2;i>=0;i--)if(P[i]<=m*1.05)return 4-i;return 4;};
    const near=k=>{const v=L.v[k],r=L.r[k];if(!(v>8&&r>2500))return 0;const lm=Math.log(r/v);let bi=0,bd=9;for(let i=0;i<3;i++){const d=Math.abs(lm-Math.log(P[i]));if(d<bd){bd=d;bi=i;}}return 4-bi;};
    let prev=0;for(let k=0;k<n;k++){const a=L.v[Math.min(n-1,k+3)]-L.v[Math.max(0,k-3)],c=cls(k);
      // Michal 19.12. (Panov): pri nízkych otáčkach (<7000) bez plynu sa odstredivá spojka rozpojí – pomer otáčky/rýchlosť klesne a vyzeralo to ako vyšší stupeň; preradenie hore len pri ≥7000 ot.
      if(a>-1){if(c&&(!prev||c<=prev||L.r[k]>=7000)){g[k]=c;prev=c;}else if(prev)g[k]=prev;}
      else if(prev){const cn=near(k);g[k]=cn&&L.r[k]>=7500&&cn<prev?cn:prev;prev=g[k];}}
    let nxt=g.find(x=>x)||4;for(let k=n-1;k>=0;k--){if(g[k])nxt=g[k];else g[k]=nxt;}
    // vyhladenie (medián z 15 bodov ≈ 3 % kola)
    L.g=g.map((_,k)=>{const w=[];for(let j=k-7;j<=k+7;j++)w.push(g[Math.max(0,Math.min(n-1,j))]);w.sort();return w[7];});}
  return P;}

// ---------- automatické zákruty okruhu ----------
// Vstup: priemer z viacerých kôl tej istej trate (A.v rýchlosť, A.P body [x,y] v metroch, A.len dĺžka kola).
// Zákruta = úsek, kde sa trať stáča stále na jednu stranu (spolu aspoň 25°). V jednom úseku môže byť viac zákrut
// (viac vrcholov stáčania) a dlhé mierne stáčanie za hlavnou zákrutou je samostatná rýchla zákruta (napr. SKC 925 m).
// Vrchol = najnižšia rýchlosť pri mieste najväčšieho stáčania; rýchla zákruta bez spomalenia = miesto stáčania.
// Overené na 9 okruhoch Michala (SKC dá rovnakých 11 zákrut, ako určil Michal).
function smc(a,w){const n=a.length;return a.map((_,i)=>{let s=0;for(let j=i-w;j<=i+w;j++)s+=a[(j+n)%n];return s/(2*w+1);});}
function turnOf(P){const n=P.length,h=[];for(let k=0;k<n;k++){const a=P[(k-3+n)%n],b=P[(k+3)%n];h.push(Math.atan2(b[1]-a[1],b[0]-a[0]));}
  return h.map((x,k)=>{let y=h[(k+1)%n]-x;while(y>Math.PI)y-=2*Math.PI;while(y<-Math.PI)y+=2*Math.PI;return y*180/Math.PI;});}
function corners(A){
  const n=A.v.length,st=A.len/n,t=smc(turnOf(A.P),2),v=smc(A.v,2),W=Math.max(3,Math.round(12/st)),thr=0.5*st;
  let k0=0;while(k0<n&&Math.abs(t[k0])>=thr)k0++;if(k0>=n)k0=0;
  const runs=[];let cur=null;
  for(let j=0;j<n;j++){const k=(k0+j)%n,s=Math.abs(t[k])>=thr?Math.sign(t[k]):0;
    if(s&&cur&&cur.s===s)cur.ks.push(k);else{if(cur)runs.push(cur);cur=s?{s,ks:[k]}:null;}}
  if(cur)runs.push(cur);
  const out=[];
  for(const r of runs){const a=r.ks.map(k=>Math.abs(t[k])),tot=a.reduce((x,y)=>x+y,0);if(tot<25)continue;const mx=Math.max(...a);
    const pk=[];for(let i=0;i<a.length;i++){if(a[i]<0.35*mx)continue;let ok=true;
      for(let j=Math.max(0,i-W);j<=Math.min(a.length-1,i+W);j++)if(a[j]>a[i]||(a[j]===a[i]&&j<i)){ok=false;break;}
      if(ok&&(!pk.length||i-pk[pk.length-1]>2*W))pk.push(i);}
    const add=[],arm=(i0,i1,ref)=>{let s=0,w=0,c=0;for(let i=i0;i<=i1;i++)if(a[i]<0.4*ref){s+=a[i];w+=a[i]*i;c++;}if(c*st>=25&&s>=20&&tot>=40)add.push(Math.round(w/s));};
    arm(0,pk[0],a[pk[0]]);arm(pk[pk.length-1],a.length-1,a[pk[pk.length-1]]);
    for(const i of [...pk,...add]){const kc=r.ks[i];let kb=kc;
      for(let j=-W;j<=W;j++){const q=(kc+j+n)%n;if(v[q]<v[kb])kb=q;}
      const isMin=v[kb]<v[(kb-W+n)%n]-0.5&&v[kb]<v[(kb+W)%n]-0.5;
      if(!isMin&&tot<40)continue;
      out.push({k:isMin?kb:kc,dir:r.s,fast:!isMin});}}
  out.sort((x,y)=>x.k-y.k);
  const f=[];for(const c of out){const l=f[f.length-1];if(l&&(c.k-l.k)*st<20){if(!c.fast&&l.fast)f[f.length-1]=c;}else f.push(c);}
  if(f.length>1&&(f[0].k+n-f[f.length-1].k)*st<20)f.pop();
  return f;}
// priemer z viacerých kôl tej istej trate (body kola sú po rovnakých dieloch dĺžky, takže sa dajú spriemerovať)
function avgLaps(list){ // list: [{v, P}] ; vráti {v,P,len}
  const n=list[0].v.length,v=new Array(n).fill(0),P=Array.from({length:n},()=>[0,0]);
  for(const o of list)for(let k=0;k<n;k++){v[k]+=o.v[k]/list.length;P[k][0]+=o.P[k][0]/list.length;P[k][1]+=o.P[k][1]/list.length;}
  return {v,P,len:list.reduce((s,o)=>s+o.len,0)/list.length};}
function turnSum(P){return turnOf(P).reduce((s,x)=>s+Math.abs(x),0);}
G.MC={parse,lapData,events,autoSectors,sectorStats,gears,corners,avgLaps,turnSum,NP};
})(typeof window!=='undefined'?window:globalThis);
