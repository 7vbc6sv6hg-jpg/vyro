<script>
{
const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(v,a=0,b=100)=>Math.max(a,Math.min(b,v));
const ls={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const pad=n=>String(n).padStart(2,'0');
const dkey=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const parseKey=k=>{const[y,m,d]=k.split('-').map(Number);return new Date(y,m-1,d)};
const ago=n=>{const d=new Date();d.setDate(d.getDate()-n);return d};
const today=dkey(new Date());
const DAYS=['søn','man','tir','ons','tor','fre','lør'];
const fmtLong=k=>parseKey(k).toLocaleDateString('da-DK',{weekday:'long',day:'numeric',month:'long'});
const fmtShort=k=>parseKey(k).toLocaleDateString('da-DK',{day:'numeric',month:'short'});
const N=v=>Math.max(0,Number(v)||0);
const hm=m=>{m=Math.round(m);return Math.floor(m/60)+":"+pad(m%60)};
const dec=(v,d=1)=>Number(v).toFixed(d).replace('.',',');
const timeOf=ms=>new Date(ms).toLocaleTimeString('da-DK',{hour:'2-digit',minute:'2-digit'});
const HEX={go:'#c27a48',easy:'#d4a373',rest:'#c98a8a'};
const colOf=s=>s>=67?HEX.go:s>=45?HEX.easy:HEX.rest;
const r5=v=>Math.round(v/5)*5,r10=v=>Math.round(v/10)*10,r50=v=>Math.round(v/50)*50;
/* sportsikoner */
const IC={
 bike:'<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5.5" cy="16.5" r="3.5"/><circle cx="18.5" cy="16.5" r="3.5"/><path d="M5.5 16.5 9.5 9h6l3 7.5M9.5 9 12 16.5h-6.5M14 6h2.5l-1 3"/></svg>',
 run:'<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="14.5" cy="4.5" r="2"/><path d="m8 21 3-5.5 3 2.5v4M6 11l3-3 4 1 2 3.5 3 1M11 15.5 9.5 12"/></svg>',
 other:'<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 12h4l3-7 4 14 3-7h4"/></svg>'};
const kindOf=s=>/Ride|Bike|Cycl|Velo/.test(s)?'bike':/Run|Walk|Hike/.test(s)?'run':'other';
const KCOL={bike:'#c27a48',run:'#7f9bb0',other:'#6f7880'};

/* ---------- DATA ---------- */
let acts=[],loads={},garmin={},planned=[],stOk=false,gaState='loading';
let prof=ls.get('klar.prof',{weight:null,ftp:null,hr:[],pz:[],name:'',ftpEst:false});
// Egen vægt (sat i Profil eller via coachen) går forud for vægten fra Strava/Intervals.icu.
let kgOwn=ls.get('vyro.kg',null);const kgOk=v=>typeof v=='number'&&v>=30&&v<=250;
const kgApply=()=>{if(kgOwn&&kgOk(kgOwn.kg))prof.weight=kgOwn.kg};kgApply();
function setKg(v){const n=Math.round(parseFloat(String(v).replace(',','.'))*10)/10;
  if(!kgOk(n))return'Vægten skal være et tal mellem 30 og 250 kg.';
  kgOwn={kg:n,t:Date.now()};ls.set('vyro.kg',kgOwn);kgApply();ls.set('klar.prof',prof);renderAll();
  return`Vægten er sat til ${dec(n,1).replace(',0','')} kg.`}
const FTP=()=>prof.ftp||250,KG=()=>prof.weight||75;

/* ---------- MODEL ---------- */
function pmc(){
  const out={},start=150;const first=[];for(let i=start;i>start-14;i--)first.push(loads[dkey(ago(i))]||0);
  let ctl=first.reduce((a,b)=>a+b,0)/14,atl=ctl;
  for(let i=start;i>=0;i--){const k=dkey(ago(i));out[k]={ctl,atl,tsb:ctl-atl,y:loads[dkey(ago(i+1))]||0,L:loads[k]||0};const L=loads[k]||0;ctl+=(L-ctl)/42;atl+=(L-atl)/7}
  return out;
}
function garminAt(k){
  if(!garmin[k])return null;
  const ks=Object.keys(garmin),kd=parseKey(k),inR=(lo,hi)=>ks.filter(x=>{const d=Math.round((kd-parseKey(x))/864e5);return d>=lo&&d<=hi});
  const avg=(arr,f,min)=>{const v=arr.map(x=>garmin[x][f]).filter(v=>v!=null);return v.length>=min?v.reduce((a,b)=>a+b,0)/v.length:null};
  const w7=inR(0,6),w3=inR(0,2),base=inR(7,34);
  return{hrv:avg(w7,'hrv',3),rhr:avg(w3,'rhr',1),sleep:avg(w3,'sleep',1),hrvb:avg(base,'hrv',5),rhrb:avg(base,'rhr',5)};
}
function readiness(k,P){
  const parts=[];const p=P[k];const g=garminAt(k);
  if(g&&g.hrv!=null&&g.hrvb)parts.push({k:'HRV (7 dage)',w:.3,s:clamp(55+(g.hrv-g.hrvb)/g.hrvb*400)});
  if(g&&g.rhr!=null&&g.rhrb)parts.push({k:'Hvilepuls (3 dage)',w:.15,s:clamp(70-(g.rhr-g.rhrb)*10)});
  if(g&&g.sleep!=null)parts.push({k:'Søvn (3 dage)',w:.15,s:clamp((g.sleep-4)/4*100)});
  if(stOk&&p){parts.push({k:'Form',w:.3,s:clamp(70+p.tsb*1.2)});parts.push({k:'Gårsdagens effort',w:.1,s:clamp(100-p.y*.55)})}
  if(!parts.length)return null;
  const W=parts.reduce((a,x)=>a+x.w,0);
  const total=Math.round(parts.reduce((a,x)=>a+x.s*x.w,0)/W);
  let v=total>=67?'go':total>=45?'easy':'rest';
  const pct=g&&g.hrv!=null&&g.hrvb?(g.hrv-g.hrvb)/g.hrvb:0;
  if(pct<-.12||(p&&p.tsb<-35))v='rest';
  else if((pct<-.06||(g&&g.sleep!=null&&g.sleep<5)||(p&&p.tsb<-20))&&v=='go')v='easy';
  return{total,v,parts,p,g};
}
const TXT={
 go:['Træn','Grønt lys. Du er restitueret og klar til et kvalitetspas.'],
 easy:['Let træning','Lidt træthed i kroppen. Hold intensiteten nede og byg base.'],
 rest:['Hvil','Kroppen beder om restitution. Hvile nu giver mere end et hårdt pas.']};

/* ---------- DAGENS PAS ---------- */
const WU=[[8,50,65,'Opvarmning'],[3,70,80,'Opvarmning']],CD=[[8,45,58,'Nedkøling']];
const LIB={
 go:[
  {n:'VO2max 5 × 4 min',why:'Du er frisk – brug det på højintensitet, der løfter dit loft.',s:[...WU,{r:3,w:[1,95,105,'Åbner'],p:[1,50,58]},{r:5,w:[4,108,118,'VO2max'],p:[4,50,60]},...CD]},
  {n:'Sweet spot 3 × 12 min',why:'Meget arbejde lige under tærsklen – stor effekt for lav pris.',s:[...WU,{r:3,w:[12,88,93,'Sweet spot'],p:[5,50,60]},...CD]},
  {n:'Tærskel 2 × 15 min',why:'Grønt lys til lange tærskelintervaller, der løfter din FTP.',s:[...WU,{r:2,w:[15,95,102,'Tærskel'],p:[6,50,60]},...CD]},
  {n:'Tærskel 3 × 9 min',why:'Kortere tærskelblokke med høj kvalitet.',s:[...WU,{r:3,w:[9,96,105,'Tærskel'],p:[5,50,60]},...CD]},
  {n:'Tempo 2 × 20 min',why:'Lange tempoblokke bygger den aerobe motor – kernen i grundtræningen.',s:[...WU,{r:2,w:[20,80,88,'Tempo'],p:[5,55,65]},...CD]},
  {n:'Løbsfart 3 × 15 min',why:'Kør i den fart, du vil holde på løbsdagen – og øv fuelplanen undervejs.',s:[...WU,{r:3,w:[15,82,90,'Løbsfart'],p:[5,55,65]},...CD]},
  {n:'Åbnere 4 × 1 min',why:'Kort pas med korte, skarpe intervaller, der holder benene friske før løbet.',s:[[10,50,65,'Opvarmning'],{r:4,w:[1,105,115,'Åbner'],p:[3,50,60]},[8,45,58,'Nedkøling']]}],
 easy:[
  {n:'Udholdenhed',why:'Byg aerob base uden at grave et hul.',fill:true,s:[[10,50,62,'Opvarmning'],[40,62,72,'Zone 2'],[8,45,58,'Nedkøling']]},
  {n:'Let tempo 3 × 8 min',why:'Lidt tempo, men hold dig fra det røde.',s:[...WU,{r:3,w:[8,76,85,'Tempo'],p:[4,50,60]},...CD]},
  {n:'Kadence og teknik',why:'Roligt pas med fokus på tråd og teknik.',s:[[10,50,62,'Opvarmning'],{r:6,w:[2,60,70,'Høj kadence'],p:[3,55,65]},[10,62,70,'Zone 2'],...CD]}],
 rest:[
  {n:'Restitution',why:'Helst hviledag – ellers maks. 30 min meget let.',s:[[30,40,55,'Meget let']]},
  {n:'Hviledag',why:'Fuld hvile i dag giver mest. Gå en tur og sov godt.',s:[]}]};
const ZONES=[[56,'Z1 Restitution','#4a5157'],[76,'Z2 Udholdenhed','#6f7880'],[91,'Z3 Tempo','#9a7556'],[106,'Z4 Tærskel','#c27a48'],[121,'Z5 VO2max','#d99a68'],[151,'Z6 Anaerob','#e8bf95'],[9999,'Z7 Sprint','#eee8dd']];
const zoneOf=p=>ZONES.find(z=>p<z[0]);
function mainSport(){let b=0,r=0;acts.forEach(a=>{const k=kindOf(a.sport);if(k=='bike')b+=a.mins;else if(k=='run')r+=a.mins});return r>b*1.2?'run':'bike'}
function typical(){const s=mainSport(),m=acts.filter(a=>kindOf(a.sport)==s&&a.mins>=20).map(a=>a.mins).sort((a,b)=>a-b);return m.length?clamp(r5(m[Math.floor(m.length/2)]),45,120):60}
let woPick=0,woKey='',woToday=null,woCur=null;
function flat(w,T){
  const out=[];
  w.s.forEach(x=>{if(Array.isArray(x)){let m=x[0];if(w.fill&&x[3]=='Zone 2')m=Math.max(15,T-18);out.push({min:m,lo:x[1],hi:x[2],n:x[3]})}
    else for(let i=0;i<x.r;i++){out.push({min:x.w[0],lo:x.w[1],hi:x.w[2],n:x.w[3]});out.push({min:x.p[0],lo:x.p[1],hi:x.p[2],n:'Pause'})}});
  return out;
}
const prio=rc=>rc.prio||'B',PRN={A:0,B:1,C:2};
function raceCtx(day=today){
  const T=parseKey(day);let best=null;
  races.forEach(rc=>{if(!rc.date)return;const d=Math.round((parseKey(rc.date)-T)/864e5);
    if(d>=-1&&d<=2&&(!best||Math.abs(d)<Math.abs(best.d)||(d==best.d&&PRN[prio(rc)]<PRN[prio(best.rc)])))best={d,rc}});
  return best;
}
// Dagens pas tager udgangspunkt i kalenderens pas for i dag (rolle, langtur, let uge, flyttede pas, løb, timeloft).
// Formen (readiness) må kun gøre det lettere – aldrig skifte et roligt pas ud med intervaller.
const bn=n=>n.replace(/ \d+ × .*/,''),HARDN=n=>LIB.go.some(w=>bn(w.n)==bn(n)&&!w.n.startsWith('Åbnere'));
let woFull=0,woShow=false;
function woFor(v){
  const w=woPlan(v);woFull=w.s&&w.s.length?minOf(w):0;
  return shortM()&&woFull>shortM()?{...fitW(w,shortM()),why:`Forkortet til ${shortM()} min. ${w.why||''}`}:w;
}
function woPlan(v){
  if(skip&&skip.d==today)return{...LIB.rest[1],why:skip.to?`Dagens pas er flyttet til ${fmtLong(skip.to)}. Hvil i dag med god samvittighed.`:'Dagens pas er droppet. Ugen fortsætter som planlagt.'};
  const base=skip&&skip.to==today?{...skip.w,why:`Flyttet hertil fra ${fmtLong(skip.d)}. `+(skip.w.why||'')}:calPlan(calSrc(today));
  if(base.race||!base.s||!base.s.length)return base;
  const hard=HARDN(base.n),long=base.n=='Langtur';
  let w=base;
  if(v=='rest'&&(hard||long))w={...LIB.rest[0],why:'Kroppen beder om ro i dag. Vi har byttet passet ud med restitution – planen fortsætter i morgen.'};
  else if(v=='easy'&&hard)w={...easyW(clamp(minOf(base),30,75)),why:'Din form er lidt nede i dag, så intervallerne er skiftet ud med en rolig tur.'};
  else if(v=='easy'&&long)w={...fitW(base,Math.min(minOf(base),Math.max(45,r5(minOf(base)*.7)))),why:'Langtur, men lidt kortere end planlagt – din form er lidt nede i dag. Hold det helt roligt.'};
  // "Andet forslag": skift til et andet pas af samme slags
  if(woPick){const L=hard&&w===base?LIB.go.filter(x=>!x.n.startsWith('Åbnere')):w.s.length&&!long?LIB.easy:null;
    if(L){const k=L.findIndex(x=>x.n==(w.o||w.n)),x=L[((k<0?0:k)+woPick)%L.length];w=fitW({...x},Math.max(30,minOf(base)))}}
  return w===base?w:fitW(w,dayMax(today));
}
const runZ=p=>p<56?1:p<76?2:p<91?3:p<106?4:5;
function hrRange(z){const h=(prof.hr||[]).find(x=>x.zone==z);return h?`${h.min||'<'}${h.max?'–'+h.max:'+'} bpm`:`zone ${z}`}
const tssOf=st=>Math.round(st.reduce((a,x)=>a+x.min/60*((x.lo+x.hi)/200)**2*100,0));
// "Klaret ✓": en tur på cykel eller i løbesko i dag på mindst 20 min
const doneToday=()=>{const l=acts.filter(a=>a.date==today&&a.mins>=20&&trAct(a));return l.length?{l,m:l.reduce((s,a)=>s+a.mins,0),re:l.reduce((s,a)=>s+a.re,0)}:null};
function renderDone(w,D){
  const st=w.s?flat(w,typical()):[],T=st.reduce((a,x)=>a+x.min,0),L=tssOf(st),k=(n,u,l)=>`<div class="k"><div class="num">${n}${u?`<small>${u}</small>`:''}</div><p>${l}</p></div>`;
  const q=T?D.m/T:0,tk=addD(today,1),tw=weekPlanDay(tk),tm=tw&&tw.s&&tw.s.length?minOf(tw):0;
  $('woBadge').textContent='Dagens pas';$('woBadge').style.setProperty('--c',HEX.go);
  $('woTitle').textContent='Klaret ✓';$('woNext').hidden=true;
  $('woWhy').textContent=w.race?`${w.race.name} er kørt i hus. Stærkt gået!`:!T?'Der stod hvile på planen – hold det roligt resten af dagen.':(`Planlagt: ${w.n}. `+(q<.8?'Lidt kortere end planlagt – det tæller stadig.':q>1.25?'Længere end planlagt – spis godt, og sov godt.':'Lige som planlagt.'));
  $('woStats').innerHTML=k(hm(D.m),T?'af '+hm(T):'','Tid')+k(D.re,T?'af '+L:'','Belastning');
  const nx=tw?`<div class="step" style="--c:${HEX.go};grid-template-columns:auto minmax(0,1fr) auto;width:100%"><span class="t">I morgen</span><div><strong>${esc(tw.n)}</strong></div>${tm?`<div class="w">${hm(tm)}</div>`:'<span></span>'}</div>`:'';
  $('woProf').hidden=true;$('woMore').hidden=true;['woStats2','woSteps','woLeg','woAxis'].forEach(i=>$(i).innerHTML='');$('woActs').hidden=true;$('woMsg').textContent='';
  $('woDone').innerHTML=nx+(T&&!w.race?'<button type="button" class="txt" data-woshow="1">Vis dagens pas</button>':'');
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-woshow]');if(!b)return;woShow=b.dataset.woshow=='1';renderToday()});
function renderWorkout(r){
  const card=$('wo');if(!r){card.hidden=true;return}card.hidden=false;
  const w=woFor(r.v),T0=typical(),st=flat(w,T0),bike=mainSport()=='bike',ftp=FTP();
  woCur=w;
  woToday={n:w.n,race:!!w.race};
  $('woProf').hidden=false;$('woDone').innerHTML=woShow&&doneToday()?'<button type="button" class="txt" data-woshow="0">Skjul passet igen</button>':'';
  const D=doneToday();
  // På løbsdagen tæller kun selve løbet, ikke opvarmningen
  if(D&&!woShow&&(!w.race||D.l.some(a=>a.km>=.7*N(w.race.route&&w.race.route.km)))){renderDone(w,D);return}
  const T=st.reduce((a,x)=>a+x.min,0),tss=tssOf(st);
  const avgW=T?Math.round(st.reduce((a,x)=>a+x.min*(x.lo+x.hi)/2,0)/T*ftp/100):0;
  // Forbrænding: mekanisk arbejde (kJ) / 4,184 kJ pr. kcal / ca. 24 % effektivitet i kroppen ≈ samme tal i kcal.
  const kcal=Math.round(avgW*T*60/1000/4.184/0.24/10)*10;
  $('woTitle').textContent=(bike?'':'Løb · ')+w.n;$('woWhy').textContent=w.why;$('woNote').textContent=bike?`Målene er sat ud fra din FTP på ${ftp} W.`:'Målene er dine pulszoner fra Strava.';$('woMore').hidden=!st.length;$('woNext').hidden=!!(skip&&skip.d==today);
  $('woBadge').textContent='Dagens pas · '+TXT[r.v][0];$('woBadge').style.setProperty('--c',HEX[r.v]);
  if(!st.length){if(w.race){$('woBadge').textContent='Løbsdag 🏁';$('woWhy').textContent=w.why}
    $('woProf').innerHTML=`<div class="empty" style="width:100%;align-self:center"><p>${w.race?'Ingen træning i dag – kun 10–15 min opvarmning før start. Fuelplanen til løbet ligger under Fuel.':'Ingen træning i dag. Gå en tur på 20–30 min, spis godt og gå tidligt i seng.'}</p></div>`;['woStats','woStats2','woSteps','woLeg','woAxis'].forEach(i=>$(i).innerHTML='');$('woActs').hidden=true;$('woMsg').textContent='';return}
  $('woActs').hidden=false;woTargets(bike);
  const top=Math.max(130,...st.map(x=>x.hi+8));
  $('woProf').innerHTML=`<div class="ftp" style="bottom:${100/top*100}%"><span>${bike?'FTP '+ftp+' W':'Tærskel'}</span></div>`+st.map(x=>{const m=(x.lo+x.hi)/2,z=zoneOf(m);return`<i title="${esc(x.n)} · ${x.min} min" style="flex:${x.min} 1 0;height:${Math.round(m/top*100)}%;--c:${z[2]}"></i>`}).join('');
  $('woAxis').innerHTML=`<span>0:00</span><span>${hm(Math.round(T/2))}</span><span>${hm(T)}</span>`;
  const used=[...new Set(st.map(x=>zoneOf((x.lo+x.hi)/2)))].sort((a,b)=>a[0]-b[0]);
  $('woLeg').innerHTML=used.map(z=>{const mins=st.filter(x=>zoneOf((x.lo+x.hi)/2)===z).reduce((a,x)=>a+x.min,0);return`<span><i style="background:${z[2]}"></i>${z[1]} · ${mins} min</span>`}).join('');
  const k=(n,u,l)=>`<div class="k"><div class="num">${n}${u?`<small>${u}</small>`:''}</div><p>${l}</p></div>`;
  $('woStats').innerHTML=[k(hm(T),'','Varighed'),k(tss,'','Hårdhed (TSS)')].join('');
  $('woStats2').innerHTML=[bike?k(avgW,'W','Gns. watt'):k('Z'+runZ(Math.max(...st.map(x=>x.hi))),'','Højeste pulszone'),bike?k('~'+kcal,'kcal','Forbrænding'):k(st.filter(x=>x.lo>=76&&x.n!='Pause').reduce((a,x)=>a+x.min,0),'min','Kvalitetstid')].join('');
  const rows=[];w.s.forEach(x=>{if(Array.isArray(x)){const m=w.fill&&x[3]=='Zone 2'?Math.max(15,T0-18):x[0];rows.push({t:hm(m),n:x[3],lo:x[1],hi:x[2],sub:''})}else rows.push({t:`${x.r} ×`,n:`${x.w[0]} min ${x.w[3].toLowerCase()}`,lo:x.w[1],hi:x.w[2],sub:`${x.p[0]} min pause ved ${Math.round(x.p[1]*ftp/100)}–${Math.round(x.p[2]*ftp/100)} W`})});
  $('woSteps').innerHTML=rows.map(x=>{const z=zoneOf((x.lo+x.hi)/2);
    const tg=bike?`<div class="w">${Math.round(x.lo*ftp/100)}–${Math.round(x.hi*ftp/100)}<small>watt · ${x.lo}–${x.hi} %</small></div>`:`<div class="w">Z${runZ((x.lo+x.hi)/2)}<small>${hrRange(runZ((x.lo+x.hi)/2))}</small></div>`;
    return`<div class="step" style="--c:${z[2]}"><span class="t">${x.t}</span><div><strong>${esc(x.n)}</strong><p>${esc(z[1])}${x.sub&&bike?' · '+esc(x.sub):x.sub?' · '+esc(x.sub.replace(/ ved .*/,'')):''}</p></div>${tg}</div>`}).join('');
  $('woFuel').dataset.mins=T;$('woFuel').dataset.int=r.v=='go'?2:r.v=='easy'?1:0;
}
$('woNext').addEventListener('click',()=>{const r=readiness(today,pmc());if(!r)return;woPick=(woPick||0)+1;$('woMsg').textContent='';renderWorkout(r)});
$('woFuel').addEventListener('click',()=>{trip='wo';ls.set('klar.trip',trip);renderFuel();location.hash='fuel'});
function blocksFor(w,bike){
  const leaf=(x,kind)=>{const b={kind,durationSec:Math.round(x[0]*60)};if(x[3])b.label=String(x[3]).slice(0,60);if(bike)b.targetFtpPct=[x[1],x[2]];else b.targetHrZone=runZ((x[1]+x[2])/2);return b};
  const T0=typical();
  return w.s.map((x,i)=>Array.isArray(x)?leaf(w.fill&&x[3]=='Zone 2'?[Math.max(15,T0-18),x[1],x[2],x[3]]:x,i==0?'warmup':i==w.s.length-1?'cooldown':'steady')
    :{kind:'interval',repeats:x.r,label:x.w[3],work:leaf(x.w,'steady'),rest:leaf([x.p[0],x.p[1],x.p[2],'Pause'],'rest')});
}
async function pushWo(provider){
  const r=readiness(today,pmc());if(!r||!mcp)return;
  const w=woFor(r.v),bike=mainSport()=='bike';
  const btns=[$('woZwift'),$('woGarmin')];btns.forEach(b=>b.disabled=true);
  $('woMsg').textContent=`Sender til ${provider=='zwift'?'Zwift':'Garmin'} …`;
  try{
    await mcp.callTool('athletedata','push_workout_to_watch',Object.assign({date:today,provider,sport:bike?(provider=='zwift'?'VirtualRide':'Ride'):'Run',title:w.n,description:w.why,target_load:tssOf(flat(w,typical())),workout_blocks:{blocks:blocksFor(w,bike)}},provider=='zwift'?{indoor:true}:{}),{cache:false});
    $('woMsg').textContent=provider=='zwift'?'Sendt ✓ Passet ligger på din Zwift-forside i dag.':'Sendt ✓ Passet kommer på uret ved næste synkronisering.';
  }catch(e){
    const c=e&&e.code;
    $('woMsg').textContent=c=='tool_error'?`Kunne ikke sendes: ${String(e.message||'').slice(0,220)}`
      :c=='server_unavailable'||c=='upstream_error'?'Uvist om passet nåede frem – tjek appen, før du sender igen.':errText('athletedata',e);
  }finally{btns.forEach(b=>b.disabled=false)}
}
/* Zwift-fil (.zwo): dagens pas som XML, lavet i browseren. Power er andel af den FTP, der er sat i Zwift. */
function zwoFor(w){
  const f=v=>(v/100).toFixed(2),mid=r=>f((r[0]+r[1])/2);
  const steps=blocksFor(w,true).map(b=>{
    if(b.kind=='interval')return`<IntervalsT Repeat="${b.repeats}" OnDuration="${b.work.durationSec}" OffDuration="${b.rest.durationSec}" OnPower="${mid(b.work.targetFtpPct)}" OffPower="${mid(b.rest.targetFtpPct)}"/>`;
    const[lo,hi]=b.targetFtpPct,d=b.durationSec,l=b.label||'';
    if(/^Opvarmning/.test(l))return`<Warmup Duration="${d}" PowerLow="${f(lo)}" PowerHigh="${f(hi)}"/>`;
    // I Zwifts format er PowerLow startværdien og PowerHigh slutværdien – en nedkøling går derfor fra høj til lav
    if(/^Nedkøling/.test(l))return`<Cooldown Duration="${d}" PowerLow="${f(hi)}" PowerHigh="${f(lo)}"/>`;
    return`<SteadyState Duration="${d}" Power="${mid([lo,hi])}"/>`});
  return`<?xml version="1.0" encoding="UTF-8"?>\n<workout_file>\n  <author>VeloFeed</author>\n  <name>${esc(w.n)}</name>\n  <description>${esc(w.why||'')}</description>\n  <sportType>bike</sportType>\n  <tags/>\n  <workout>\n    ${steps.join('\n    ')}\n  </workout>\n</workout_file>\n`;
}
function zwoSave(){
  if(!woCur||!woCur.s||!woCur.s.length)return;
  const name='velofeed-'+today+'-'+woCur.n.toLowerCase().replace(/æ/g,'ae').replace(/ø/g,'oe').replace(/å/g,'aa').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40)+'.zwo';
  const blob=new Blob([zwoFor(woCur)],{type:'application/xml'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
  $('woMsg').textContent='Filen er hentet. Læg den i Dokumenter/Zwift/Workouts/<dit id> på en computer, og genstart Zwift. Passet ligger under dine egne pas (Custom Workouts).';
}
// Web: Zwift som fil (kun cykling – løbepas styres af puls, ikke FTP). Garmin skjules, til der er en rigtig forbindelse.
function woTargets(bike){if(!window.VYRO_WEB)return;$('woGarmin').hidden=true;$('woZwift').hidden=!bike;$('woZwift').textContent='Hent til Zwift'}
$('woZwift').addEventListener('click',()=>window.VYRO_WEB?zwoSave():pushWo('zwift'));
$('woGarmin').addEventListener('click',()=>pushWo('garmin'));
if(window.VYRO_WEB)$('woGarmin').hidden=true; // pas kan endnu ikke sendes til Garmin fra webversionen

/* ---------- I DAG ---------- */
{const h=new Date().getHours();$('hi').textContent=h<10?'Godmorgen':h<18?'Goddag':'Godaften'}
$('todayDate').textContent=fmtLong(today).replace(/^./,c=>c.toUpperCase());
// Stravas brand-regler: aktiviteter fra Strava skal linke tilbage med teksten "View on Strava"
const stLink=a=>/^\d+$/.test(String(a.id||''))?`<a class="vos" href="https://www.strava.com/activities/${a.id}" target="_blank" rel="noopener">View on Strava</a>`:'';
// Garmins mærkeregler: navngiv kilden, når turen er optaget på et Garmin-ur
const garminTag=a=>a.garmin?` · ${esc(/^garmin/i.test(a.garmin)?a.garmin:'Garmin '+a.garmin)}`:'';
/* ---------- FEEDBACK PÅ SENESTE TUR ---------- */
// TSS = timer × (vægtet watt / FTP)² × 100. Kun cykling med wattmåler og kendt FTP.
const rideTss=a=>/Ride/.test(a.sport)&&a.wa&&prof.ftp?Math.round(a.mins/60*(a.wa/prof.ftp)**2*100):null;
function rideFeedback(a){
  const bike=/Ride/.test(a.sport),ftp=prof.ftp||null,kg=prof.weight||75,h=a.mins/60;
  const IF=bike&&a.wa&&ftp?a.wa/ftp:null,tss=rideTss(a),load=tss??a.re;
  // Hvilken slags tur var det?
  let type,why;
  if(IF!=null){type=IF<.56?'Restitution':IF<.76?'Udholdenhed':IF<.91?'Tempo':IF<1.06?'Tærskel':'Over tærskel';why=`${Math.round(IF*100)} % af din FTP i vægtet snit`}
  else if(a.hr&&prof.hr&&prof.hr.length){const z=prof.hr.findIndex(z=>!z.max||a.hr<=z.max);const i=z<0?prof.hr.length-1:z;type=['Restitution','Udholdenhed','Tempo','Tærskel','Maks'][i]||'Træning';why=`snitpuls ${a.hr} = pulszone ${i+1}`}
  else{const r=a.re/Math.max(h,.25);type=r<45?'Rolig tur':r<90?'Moderat tur':'Hård tur';why='ud fra Stravas belastning'}
  // Sammenlign med normale ture de seneste 4 uger
  const from=dkey(ago(28)),same=acts.filter(x=>x!==a&&x.date>=from&&bike==/Ride/.test(x.sport)&&x.mins>=20);
  const avg=same.length>=3?same.reduce((t,x)=>t+x.re,0)/same.length:null,rel=avg?Math.round((a.re-avg)/avg*100):null;
  const cmp=rel==null?'':Math.abs(rel)<15?'Omtrent som en normal tur for dig.':rel>0?`${rel} % hårdere end din normale tur.`:`${-rel} % lettere end din normale tur.`;
  const tom=load<60?'Du kan træne normalt i morgen.':load<120?'En let eller normal dag i morgen er fint.':load<200?'Hold en rolig dag i morgen, så kroppen kan bygge op.':'Tag 1–2 rolige dage nu. Sov godt og spis rigeligt.';
  const kcal=a.kj||(a.aw?Math.round(a.aw*a.mins*60/1000):null);
  const big=a.mins>=60||load>=80,r5=v=>Math.round(v/5)*5;
  const eat=big?`Spis ca. ${r5(kg*1)}–${r5(kg*1.2)} g kulhydrat og ${r5(kg*.3)} g protein inden for 1–2 timer.`:'Et normalt måltid er nok – turen var kort.';
  const gph=IF!=null?(IF<.7?50:IF<.85?70:90):(load/Math.max(h,.25)<50?50:70);
  const dur=a.mins>=75?`På en tur som denne: ca. ${gph} g kulhydrat i timen undervejs – i alt ca. ${Math.round(gph*h/10)*10} g.`:'';
  return{type,why,load,tss,IF,cmp,tom,kcal,eat,dur};
}
function renderRide(){
  const el=$('ride');if(!el)return;
  const y=dkey(ago(1)),a=acts.find(x=>x.date>=y&&x.mins>=10);
  if(!a){el.hidden=true;return}
  const f=rideFeedback(a),k=(n,u,l)=>`<div class="k"><div class="num">${n}${u?`<small>${u}</small>`:''}</div><p>${l}</p></div>`;
  const open=!!el.querySelector('details[open]');el.hidden=false;
  el.innerHTML=`<div class="ch"><div><p class="eyebrow rdw">${a.date==today?'Din tur i dag':'Din tur i går'}</p><h2 style="margin-top:4px">${esc(a.name)}</h2>
    <p class="note" style="margin-top:2px">${hm(a.mins)}${a.km?' · '+dec(a.km)+' km':''}${a.elev?' · '+Math.round(a.elev).toLocaleString('da-DK')+' hm':''}${garminTag(a)}</p></div><span class="rdt">${esc(f.type)}</span></div>
    <div class="kp" style="margin-top:12px">${[k(f.tss??a.re,'',f.tss!=null?'Hårdhed (TSS)':'Belastning'),a.wa?k(a.wa,'W','Vægtet watt'):a.hr?k(a.hr,'bpm','Snitpuls'):k(hm(a.mins),'','Tid'),f.IF!=null?k(Math.round(f.IF*100),'%','af FTP'):a.aw?k(a.aw,'W','Snitwatt'):a.km?k(dec(a.km),'km','Distance'):'',f.kcal?k('~'+Math.round(f.kcal).toLocaleString('da-DK'),'kcal','Forbrænding'):''].filter(Boolean).join('')}</div>
    <ul class="rdl"><li><b>Turen:</b> ${esc(f.type)} (${esc(f.why)}). ${f.cmp}</li></ul>
    <details class="fold" style="margin-top:4px"${open?' open':''}><summary>Mere</summary><ul class="rdl" style="margin-top:4px"><li><b>I morgen:</b> ${f.tom}</li><li><b>Spis nu:</b> ${f.eat}${f.dur?' '+f.dur:''}</li></ul></details>
    <div class="rda">${window.VYRO_NOAI&&!/^(icu|imp)/.test(a.id)?'':'<button type="button" class="ghost sm" id="rideAsk">Spørg coachen om turen</button>'}${stLink(a)}</div>`;
  if($('rideAsk'))$('rideAsk').onclick=()=>{location.hash='coach';setTimeout(()=>ask(`Giv mig feedback på min tur "${a.name}" (${a.date}). Hvad gik godt, hvad kan jeg gøre bedre, og hvad betyder den for de næste dage?`),150)};
}
function renderToday(){
  const P=pmc(),r=readiness(today,P),p=P[today];
  if(prof.name)$('hi').textContent=$('hi').textContent.split(',')[0]+', '+prof.name;
  const arc=$('arc');
  if(!r){
    $('score').textContent='–';$('verdict').style.color='';$('factors').innerHTML='';arc.style.strokeDashoffset=540.35;
    const waiting=gaState=='loading'&&!stOk;
    $('verdict').textContent=waiting?'Henter data …':'Ingen data endnu';
    $('rec').textContent=waiting?'VeloFeed henter din træning fra Strava og Zwift og din søvn og HRV fra Garmin.':'Forbind Strava (se Profil), så beregnes din readiness automatisk hver dag.';
  }else{
    const c=HEX[r.v];
    $('score').textContent=r.total;$('verdict').textContent=TXT[r.v][0];$('verdict').style.color=c;
    $('rec').textContent=TXT[r.v][1]+(r.g?'':' Beregnet ud fra din træning – søvn og HRV kommer med, når Garmin-data er aktive.');
    $('rg0').setAttribute('stop-color',c);$('rg1').setAttribute('stop-color',r.v=='go'?'#7f9bb0':r.v=='easy'?'#c27a48':'#a9553a');
    arc.style.strokeDashoffset=540.35*(1-r.total/100);$('hl').style.setProperty('--glow',c);
    $('factors').innerHTML=r.parts.map(x=>`<div class="f"><span>${x.k}</span><div class="bar"><i style="width:${Math.round(x.s)}%;background:${colOf(x.s)}"></i></div><span>${Math.round(x.s)}</span></div>`).join('');
  }
  const k=(n,u,l,c)=>`<div class="k"><div class="num"${c?` style="color:${c}"`:''}>${n}${u?`<small>${u}</small>`:''}</div><p>${l}</p></div>`;
  $('hl').hidden=!!r;$('hl').classList.toggle('mt',false);
  renderNext();renderAvail();renderWeekGoal();renderRide();renderWorkout(r);renderSkip();renderWeek();renderStatus(P);renderPlan();renderRaces();renderCal();
  const rec=acts.slice(0,6);
  $('stList').innerHTML=rec.length?rec.map(x=>{const kd=kindOf(x.sport);return`<div class="it"><div class="ic" style="background:${x.zwift?'var(--fuel)':KCOL[kd]}">${IC[kd]}</div><div><strong>${esc(x.name)}</strong><p>${esc(fmtShort(x.date))} · ${hm(x.mins)}${x.km?' · '+dec(x.km)+' km':''}${x.zwift?' · Zwift':''}${garminTag(x)}</p>${stLink(x)}</div><div class="re">${x.re}<small>point</small></div></div>`}).join('')
    :`<div class="empty"><p>${stOk?'Ingen aktiviteter de sidste 8 uger.':'Din træning fra Strava vises her.'}</p></div>`;
}
function weekStart(d){const x=new Date(d);const wd=(x.getDay()+6)%7;x.setDate(x.getDate()-wd);return x}
function renderWeek(){
  const ws=dkey(weekStart(new Date())),pws=dkey(weekStart(ago(7)));
  const inW=a=>a.date>=ws,inP=a=>a.date>=pws&&a.date<ws;
  const sum=(f,fn)=>acts.filter(f).reduce((a,x)=>a+fn(x),0);
  const cur={m:sum(inW,x=>x.mins),km:sum(inW,x=>x.km||0),n:acts.filter(inW).length,re:sum(inW,x=>x.re)};
  // Sammenlign med sidste uge til og med samme ugedag (ikke en halv uge mod en hel), og med dit snit for de sidste 4 hele uger.
  const nd=dkey(ago(7)),inPs=a=>inP(a)&&a.date<=nd,w4=weekStart(new Date());w4.setDate(w4.getDate()-28);const a4=dkey(w4);
  const prv={m:sum(inPs,x=>x.mins),re:sum(inPs,x=>x.re)},avg=Math.round(sum(a=>a.date>=a4&&a.date<ws,x=>x.re)/4);
  $('wkRange').textContent=`fra ${fmtShort(ws)}`;
  const delta=(a,b)=>b?`<small style="color:${a>=b?'var(--go)':'var(--mute)'}">${a>=b?'▲':'▼'}</small>`:'';
  const k=(n,l)=>`<div class="k"><div class="num">${n}</div><p>${l}</p></div>`;
  $('wkK').innerHTML=stOk?[k(hm(cur.m)+delta(cur.m,prv.m),'Tid'),k(Math.round(cur.km)+'<small>km</small>','Distance'),k(cur.n,'Ture'),k(cur.re+delta(cur.re,prv.re),'Belastning')].join(''):k('–','Venter på Strava');
  $('wkNote').innerHTML=stOk?`<b>Belastning</b> = point for, hvor hårdt du har trænet (ud fra puls eller watt). Rolig time ≈ 30–60, hård time 100+.${avg?` Du har <b>${cur.re}</b> indtil nu – en normal uge for dig er ca. <b>${avg}</b>.`:''} Pilene sammenligner med sidste uge på samme tid.`:'';
  const by={bike:0,run:0,other:0};acts.filter(inW).forEach(a=>by[kindOf(a.sport)]+=a.mins);
  const tot=by.bike+by.run+by.other;
  $('wkSplit').innerHTML=tot?Object.entries(by).filter(e=>e[1]).map(([kd,m])=>`<i style="width:${m/tot*100}%;background:${KCOL[kd]}"></i>`).join(''):'';
  $('wkSplitL').innerHTML=tot?Object.entries(by).filter(e=>e[1]).map(([kd,m])=>`<span><i class="dot" style="background:${KCOL[kd]}"></i>${{bike:'Cykling',run:'Løb',other:'Andet'}[kd]} <b>${hm(m)}</b></span>`).join('')+(prv.m?`<span>Sidste uge <b>${hm(prv.m)}</b></span>`:''):'<span>Ingen træning endnu i denne uge</span>';
}

/* ---------- UDVIKLING ---------- */
let hrvDays=[];
function renderTrend(){
  const P=pmc(),days=[];for(let i=13;i>=0;i--)days.push(dkey(ago(i)));
  const rs=days.map(k=>readiness(k,P));
  $('bars').innerHTML=days.map((k,i)=>{const r=rs[i];return`<div><i style="height:${r?Math.max(4,r.total):0}%;background:${r?HEX[r.v]:'transparent'}">${r?`<b>${r.total}</b>`:''}</i><small>${DAYS[parseKey(k).getDay()].slice(0,2)}</small></div>`}).join('');
  const p=P[today],p6=P[dkey(ago(41))];
  renderPower();
  // ugebelastning 8 uger
  const wks=[];for(let i=7;i>=0;i--){const s=weekStart(ago(i*7)),e=new Date(s);e.setDate(e.getDate()+7);const sk=dkey(s),ek=dkey(e);
    const a=acts.filter(x=>x.date>=sk&&x.date<ek);wks.push({k:sk,re:a.reduce((t,x)=>t+x.re,0),m:a.reduce((t,x)=>t+x.mins,0)})}
  const mx=Math.max(100,...wks.map(w=>w.re));
  $('wbars').innerHTML=wks.map((w,i)=>`<div><i style="height:${Math.round(w.re/mx*100)}%;background:${i==wks.length-1?'var(--go)':'var(--strava)'}">${w.re?`<b>${w.re}</b>`:''}</i><small>${i==wks.length-1?'nu':'u'+isoWeek(parseKey(w.k))}</small></div>`).join('');
  $('wbarsN').textContent=stOk?`Snit ${hm(Math.round(wks.slice(0,7).reduce((a,w)=>a+w.m,0)/7))} pr. uge de sidste 7 uger.`:'';
  drawPmc(P);
  hrvDays=days;$('hrvw').hidden=!days.some(k=>garmin[k]&&garmin[k].hrv!=null);if(!$('hrvw').hidden)drawHrv();
}
function isoWeek(d){const t=new Date(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate()));const n=t.getUTCDay()||7;t.setUTCDate(t.getUTCDate()+4-n);const y=new Date(Date.UTC(t.getUTCFullYear(),0,1));return Math.ceil(((t-y)/864e5+1)/7)}
function drawPmc(P){
  const svg=$('pmcsvg'),W=svg.clientWidth||700,H=260,L=34,R=86,T=16,B=26;
  if(!stOk){svg.innerHTML=`<text x="${W/2}" y="${H/2}" fill="#939ca1" text-anchor="middle" font-size="14">Grafen vises, når Strava er forbundet</text>`;return}
  const days=[];for(let i=83;i>=0;i--)days.push(dkey(ago(i)));
  const v=days.map(k=>P[k]);
  const mx=Math.max(20,...v.map(x=>x.ctl))*1.1;
  const tmin=Math.min(-10,...v.map(x=>x.tsb)),tmax=Math.max(10,...v.map(x=>x.tsb));
  const x=i=>L+i*(W-L-R)/(days.length-1),y=val=>T+(1-val/mx)*(H-T-B)*.68;
  const zb=T+(H-T-B)*.68+14,zh=H-B-zb,ty=t=>zb+zh*(tmax-t)/(tmax-tmin),y0=ty(0);
  const bw=Math.max(2,(W-L-R)/days.length*.6);
  const line=(f,c)=>`<path d="${v.map((p,i)=>(i?'L':'M')+x(i).toFixed(1)+' '+y(p[f]).toFixed(1)).join(' ')}" fill="none" stroke="${c}" stroke-width="3" stroke-linejoin="round"/>`;
  const area=`<path d="${v.map((p,i)=>(i?'L':'M')+x(i).toFixed(1)+' '+y(p.ctl).toFixed(1)).join(' ')} L${x(days.length-1)} ${y(0)} L${x(0)} ${y(0)}Z" fill="url(#pg)"/>`;
  const grid=[0,.5,1].map(f=>{const val=Math.round(mx*f/1.1);return`<line x1="${L}" x2="${W-R}" y1="${y(val)}" y2="${y(val)}" stroke="#1f2a33"/><text x="${L-6}" y="${y(val)+4}" fill="#939ca1" font-size="12" text-anchor="end">${val}</text>`}).join('');
  const bars=v.map((p,i)=>{const t=p.tsb,c=t<-20?'#c98a8a':t<-5?'#d4a373':'#c27a48';return`<rect x="${x(i)-bw/2}" y="${Math.min(ty(t),y0)}" width="${bw}" height="${Math.max(1,Math.abs(ty(t)-y0))}" rx="1.5" fill="${c}" opacity=".85"/>`}).join('');
  const ticks=(W<520?[0,42,83]:[0,28,56,83]).map(i=>`<text x="${x(i)}" y="${H-6}" fill="#939ca1" font-size="12" text-anchor="${i==0?'start':i==83?'end':'middle'}">${i==83?'i dag':esc(fmtShort(days[i]))}</text>`).join('');
  const last=v[v.length-1],lx=x(days.length-1)+8;
  let ya=y(last.ctl);
  svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
  svg.innerHTML=`<defs><linearGradient id="pg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7f9bb0" stop-opacity=".28"/><stop offset="1" stop-color="#7f9bb0" stop-opacity="0"/></linearGradient></defs>
   ${grid}${area}${line('ctl','#7f9bb0')}
   <line x1="${L}" x2="${W-R}" y1="${y0}" y2="${y0}" stroke="#26313b"/>${bars}
   <text x="${lx}" y="${ya+4}" fill="#7f9bb0" font-size="13" font-weight="600">Fitness ${Math.round(last.ctl)}</text>
   <text x="${lx}" y="${y0+4}" fill="#eee8dd" font-size="13" font-weight="600">Form ${last.tsb>0?'+':''}${Math.round(last.tsb)}</text>${ticks}`;
}
function drawHrv(){
  const svg=$('hrvsvg'),W=svg.clientWidth||600,H=180,P=28,L=6,R=58,days=hrvDays;
  const pts=days.map((k,i)=>({i,v:garmin[k]&&garmin[k].hrv})).filter(p=>p.v!=null);
  if(pts.length<2){svg.innerHTML='';return}
  const vs=pts.map(p=>p.v),mn=Math.min(...vs)-4,mx=Math.max(...vs)+4;
  const x=i=>L+i*(W-L-R)/13,y=v=>H-P-(v-mn)/(mx-mn)*(H-2*P);
  const line=pts.map((p,j)=>(j?'L':'M')+x(p.i).toFixed(1)+' '+y(p.v).toFixed(1)).join(' ');
  const avg=vs.reduce((a,b)=>a+b,0)/vs.length,last=pts[pts.length-1];
  svg.setAttribute('viewBox',`0 0 ${W} ${H}`);
  svg.innerHTML=`<defs><linearGradient id="hg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eee8dd" stop-opacity=".08"/><stop offset="1" stop-color="#eee8dd" stop-opacity="0"/></linearGradient></defs>
  <line x1="${L}" x2="${W-R}" y1="${y(avg)}" y2="${y(avg)}" stroke="#4a545c" stroke-dasharray="4 5"/>
  <text x="${L}" y="${H-6}" fill="#939ca1" font-size="13">stiplet linje = snit ${Math.round(avg)} ms</text>
  <path d="${line} L${x(last.i)} ${H-P} L${x(pts[0].i)} ${H-P}Z" fill="url(#hg)"/><path d="${line}" fill="none" stroke="#eee8dd" stroke-width="2"/>
  <circle cx="${x(last.i)}" cy="${y(last.v)}" r="4" fill="#c27a48"/>
  <text x="${x(last.i)+11}" y="${y(last.v)+5}" fill="#eee8dd" font-size="14" font-weight="600">${Math.round(last.v)} ms</text>`;
}
const chartRO=new ResizeObserver(()=>{if($('v-udvikling').classList.contains('on'))renderTrend()});chartRO.observe($('pmcsvg'));

/* ---------- PROFIL ---------- */
const PZC=['#6f7880','#939ca1','#b9ae98','#d4a373','#c27a48','#a9553a','#8e3b34'],HZC=['#6f7880','#939ca1','#d4a373','#c27a48','#a9553a'];
const PZN=['Restitution','Udholdenhed','Tempo','Tærskel','VO2max','Anaerob','Sprint'],HZN=['Restitution','Udholdenhed','Tempo','Tærskel','Maks'];
const HZD=['Helt let','Kan føre en samtale','Kontrolleret hårdt','Omkring tærskel','Fuld gas'];
function zoneBar(zs,cols,unit,names,sub){
  if(!zs||!zs.length)return'<div class="empty"><p>Hentes automatisk fra Strava.</p></div>';
  const top=(zs[zs.length-1].min||100)*1.18;
  return`<div class="zs">${zs.map((z,i)=>{const c=cols[i%cols.length],hi=z.max||top,w=Math.max(22,Math.round(hi/top*100));
    return`<div class="zr" style="--c:${c};--w:${w}%"><div class="zn">Z${z.zone}</div><div class="zt"><b>${esc(names[i]||'')}</b><span>${esc(sub(z,i))}</span></div><div class="zv">${z.max?`${z.min||0}<i>–</i>${z.max}`:`${z.min}<i>+</i>`}<small>${unit}</small></div></div>`}).join('')}</div>`;
}
function renderProfile(){
  $('av').textContent=prof.name?prof.name[0].toUpperCase():'–';$('pName').textContent=prof.name||'Din profil';
  const k=(n,u,l)=>`<div class="k"><div class="num">${n}${u?`<small>${u}</small>`:''}</div><p>${l}</p></div>`;
  const gk=Object.keys(garmin).sort().pop(),gl=gk?garmin[gk]:{},sl=gl.sleep!=null?`${Math.floor(gl.sleep)}:${pad(Math.round(gl.sleep%1*60))}`:'–';
  $('pK').innerHTML=[k(prof.ftp||'–','W','FTP'+(prof.ftpEst?' (estimeret)':'')),k(prof.ftp&&prof.weight?dec(prof.ftp/prof.weight,1):'–','W/kg','FTP/kg'),k(prof.weight?dec(prof.weight,1).replace(',0',''):'–','kg','Vægt'),
    k(gl.hrv!=null?Math.round(gl.hrv):'–','ms','HRV'),k(gl.rhr!=null?Math.round(gl.rhr):'–','bpm','Hvilepuls'),k(sl,gl.sleep!=null?'t':'','Søvn')].join('');
  if(document.activeElement!=$('kgIn'))$('kgIn').value=prof.weight?dec(prof.weight,1).replace(',0',''):'';$('kgRst').hidden=!kgOwn;
  $('pSrc').textContent=prof.weight||prof.ftp?(kgOwn?'FTP og zoner hentes automatisk fra '+SRC()+' · vægten har du selv sat':'Vægt, FTP og zoner hentes automatisk fra '+SRC()):'Forbind Strava eller Intervals.icu for vægt, FTP og zoner';
  const ftp=prof.ftp,pc=v=>Math.round(v/ftp*100);
  $('pz').innerHTML=zoneBar(prof.pz,PZC,'W',PZN,(z,i)=>!ftp?'':!z.max?`over ${pc(z.min)} % af FTP`:!z.min?`under ${pc(z.max)} % af FTP`:`${pc(z.min)}–${pc(z.max)} % af FTP`);
  $('hz').innerHTML=zoneBar(prof.hr,HZC,'bpm',HZN,(z,i)=>HZD[i]||'');
  $('pzSrc').textContent=prof.ftp?`ud fra FTP ${prof.ftp} W`:'';$('hzSrc').textContent=prof.hr&&prof.hr.length?'fra '+(window.VYRO_SRC||'Strava'):'';
  $('icS').innerHTML=IC.other;$('icZ').innerHTML=IC.bike;$('icG').innerHTML=IC.run;
}
