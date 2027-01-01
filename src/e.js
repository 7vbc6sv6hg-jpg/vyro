/* ---------- NAV ---------- */
const VIEWS=['i-dag','udvikling','fuel','coach','profil','abonnement'];
function route(){
  const h=location.hash.slice(1);const v=VIEWS.includes(h)?h:'i-dag';
  VIEWS.forEach(x=>$('v-'+x).classList.toggle('on',x==v));
  document.querySelectorAll('nav a').forEach(a=>{if(a.dataset.v==(v=='abonnement'?'profil':v))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});
  if(v=='udvikling'){renderTrend();renderPower()}
  if(v=='coach')renderChat();
  $('fbFab').hidden=v=='coach';
  window.scrollTo(0,0);
  setTimeout(jumpSync,0);
}

/* ---------- FOLDEDE KORT ----------
   Det vigtigste på hver side er åbent; resten er én linje med et kort resumé. Valget huskes på telefonen. */
const cfTxt=q=>{const e=document.querySelector(q);return e?e.textContent.trim().replace(/\s+/g,' '):''};
const upN=()=>races.filter(r=>!r.date||r.date>=today).length;
const FOLDS=[
  ['ride','#ride',()=>cfTxt('#ride .rdw')||'Seneste tur',()=>cfTxt('#ride h2')],
  ['races','#races','Mine løb',()=>upN()||'Ingen endnu'],
  ['plan','#plan','Sæsonplan',()=>{const s=season();return s.cur?s.cur.n:''}],
  ['cal','#cal','Kalender',()=>''],
  ['uge','#v-i-dag .card:has(>#wkK)','Ugens tal',()=>{const k=[...document.querySelectorAll('#wkK .num')].map(x=>x.textContent.replace(/[▲▼]/g,'').trim());return k[0]?k[0]+(k[1]?' · '+k[1].replace('km',' km'):''):''}],
  ['sen','#v-i-dag .card:has(>#stList)','Seneste træning',()=>acts.length?fmtShort(acts[0].date):''],
  ['cmc','.cmc','Kulhydrat i timen',()=>cfTxt('#cmx [aria-pressed=true]')],
  ['prep','#racePrep','Forberedelse',()=>{const r=fuelNow&&fuelNow.t.race,n=r&&r.date?Math.round((parseKey(r.date)-parseKey(today))/864e5):-1;return n==0?'I dag':n==1?'1 dag':n>1?n+' dage':''}],
  ['find','#racec',()=>upRace()?'Tilføj et løb':'Find dit løb',()=>'',()=>!upRace()],
  ['pcc','.pcc','Kraftkurve',()=>''],
  ['pr','#v-udvikling .card:has(>#prK)','Rekorder i år',()=>''],
  ['ytd','#v-udvikling .card:has(>#ytdK)','Dit år',()=>cfTxt('#ytdK .k:nth-child(2) .num').replace('km',' km')],
  ['hrv','#hrvw','HRV',()=>''],
  ['rw','#rwCard',()=>$('rwT').textContent,()=>'Dit år som historie'],
  ['ven','#friends','Venner',()=>''],
  ['mem','#v-profil .card:has(>#memList)','Coachens hukommelse',()=>+$('memN').textContent||'Tom'],
  ['pz','#v-profil .card:has(>#pz)','Wattzoner',()=>prof.ftp?'FTP '+prof.ftp+' W':''],
  ['hz','#v-profil .card:has(>#hz)','Pulszoner',()=>'']];
var cfReady=false,cfOpen=ls.get('vyro.fold',{})||{};
FOLDS.forEach(f=>{const c=document.querySelector(f[1]);if(!c)return;const w=document.createElement('div'),b=document.createElement('button');
  w.className='cfw';w.dataset.cf=f[0];c.replaceWith(w);b.type='button';b.className='cfb';b.innerHTML='<h3></h3><span></span>';w.append(b,c);f.w=w;f.b=b;
  b.addEventListener('click',()=>cardSet(f,!w.classList.contains('op')))});
function cardSet(f,o){cfOpen[f[0]]=o?1:0;ls.set('vyro.fold',cfOpen);foldSync();if(o)cardDraw()}
// Grafer måler deres bredde og skal tegnes, når kortet er synligt
function cardDraw(){if($('v-udvikling').classList.contains('on')){renderTrend();renderPower()}}
function cardOpen(el){const w=el&&el.closest('.cfw'),f=w&&FOLDS.find(x=>x.w===w);if(f&&!w.classList.contains('op'))cardSet(f,true)}
function foldSync(){if(!cfReady)return;FOLDS.forEach(f=>{if(!f.w)return;const o=f[0] in cfOpen?!!cfOpen[f[0]]:!!(f[4]&&f[4]());f.w.classList.toggle('op',o||document.body.classList.contains('alt'));
  f.b.setAttribute('aria-expanded',o);f.b.firstChild.textContent=typeof f[2]=='function'?f[2]():f[2];let t='';try{t=f[3]()}catch(e){}f.b.lastChild.textContent=t||''})}
function altSet(on){document.body.classList.toggle('alt',on);$('altI').checked=on;['cdD','tnD'].forEach(i=>{const d=$(i);if(d)d.open=on});foldSync();cardDraw()}
$('altI').addEventListener('change',e=>{ls.set('vyro.alt',e.target.checked?1:0);altSet(e.target.checked)});
cfReady=true;altSet(!!ls.get('vyro.alt',0));

/* ---------- GENVEJE ---------- */
const JUMP={'i-dag':[['Næste løb','#next'],['Dagens pas','#wo','#hl'],['Status','#tsName'],['Mine løb','#races'],['Sæsonplan','#plan'],['Kalender','#cal'],['Denne uge','#wkRange'],['Seneste træning','#stList']],
  udvikling:[['FTP','.ftpc'],['Kraftkurve','.pcc'],['Rekorder','#prK'],['Dit år','#ytdK']],
  fuel:[['Fuelplan','.fhero'],['Undervejs','#steps'],['Forberedelse','#racePrep'],['Find løb','.racec'],['Kulhydrat','.cmc'],['Mit depot','#v-fuel [data-jdepot]'],['Kilder','.src']],
  profil:[['Rewind','#rwCard'],['Profil','#pName'],['Forbindelser','[data-jconn]'],['Abonnement','.subc'],['Venner','#friends'],['Hukommelse','#memList'],['Wattzoner','#pz'],['Pulszoner','#hz']]};
const jTarget=(v,sels)=>{for(const q of sels){const e=document.querySelector('#v-'+v+' '+q)||document.querySelector(q);let c=e&&(e.closest('.card')||e);if(c&&!c.hidden)c=c.closest('.cfw')||c;if(c&&c.offsetParent)return c}return null};
Object.keys(JUMP).forEach(v=>{const sec=$('v-'+v),hd=sec.querySelector('.head');const n=document.createElement('nav');n.className='jump';n.setAttribute('aria-label','Genveje');
  n.innerHTML=`<button type="button" class="jt" aria-expanded="false" aria-label="Genveje"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg></button><div class="jl">`+JUMP[v].map((x,i)=>`<button type="button" data-jv="${v}" data-ji="${i}">${x[0]}</button>`).join('')+'</div>';
  hd?hd.after(n):sec.prepend(n)});
function jumpSync(){const v=document.querySelector('.view.on');if(!v||!JUMP[v.id.slice(2)])return;const k=v.id.slice(2);
  v.querySelectorAll('.jl button').forEach(b=>b.hidden=!jTarget(k,JUMP[k][b.dataset.ji].slice(1)))}
const jClose=()=>document.querySelectorAll('.jump.open').forEach(n=>{n.classList.remove('open');n.querySelector('.jt').setAttribute('aria-expanded','false')});
document.addEventListener('click',e=>{const tg=e.target.closest('.jt');if(tg){const n=tg.parentNode,o=!n.classList.contains('open');jClose();n.classList.toggle('open',o);tg.setAttribute('aria-expanded',o);if(o){jLock=0;jHi()}return}
  if(!e.target.closest('.jump'))jClose()});
document.addEventListener('keydown',e=>{if(e.key=='Escape')jClose()});
document.addEventListener('click',e=>{const b=e.target.closest('[data-jv]');if(!b)return;jClose();const k=b.dataset.jv,t=jTarget(k,JUMP[k][b.dataset.ji].slice(1));if(!t)return;cardOpen(t);
  const off=document.querySelector('header').offsetHeight+14;
  window.scrollTo({top:t.getBoundingClientRect().top+scrollY-off,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  jLock=Date.now()+900;b.parentNode.querySelectorAll('button').forEach(x=>x.removeAttribute('aria-current'));b.setAttribute('aria-current','true')});
let jRaf=0,jLock=0;function jHi(){const v=document.querySelector('.view.on');if(!v)return;const k=v.id.slice(2),bs=[...v.querySelectorAll('.jl button:not([hidden])')];if(!bs.length)return;
  const off=document.querySelector('header').offsetHeight+40;let cur=bs[0];
  for(const b of bs){const t=jTarget(k,JUMP[k][b.dataset.ji].slice(1));if(t&&t.getBoundingClientRect().top<=off)cur=b}
  if(jLock>Date.now())return;if(innerHeight+scrollY>=document.documentElement.scrollHeight-4)cur=bs[bs.length-1];
  bs.forEach(b=>b.toggleAttribute('aria-current',b==cur));if(cur.getAttribute('aria-current')!=null)cur.setAttribute('aria-current','true')}
window.addEventListener('scroll',()=>{if(jRaf)return;jRaf=requestAnimationFrame(()=>{jRaf=0;jHi()})},{passive:true});
const setHH=()=>document.documentElement.style.setProperty('--hh',document.querySelector('header').offsetHeight+'px');setHH();window.addEventListener('resize',setHH);
window.addEventListener('hashchange',route);
/* ---------- FEEDBACK ---------- */
let fbCol=null,fbKind='Fejl',fbList=ls.get('vyro.fb',[]);
function fbOpen(){$('fbW').hidden=false;$('fbMsg').textContent=fbList.length?`Du har sendt ${fbList.length} gang${fbList.length>1?'e':''} – tak!`:'';$('fbT').focus()}
function fbClose(){$('fbW').hidden=true}
$('fbOpen').onclick=fbOpen;$('fbFab').onclick=fbOpen;$('fbX').onclick=fbClose;
$('fbW').addEventListener('click',e=>{if(e.target==$('fbW'))fbClose()});
document.addEventListener('keydown',e=>{if(e.key=='Escape'&&!$('fbW').hidden)fbClose()});
$('fbK').addEventListener('click',e=>{const b=e.target.closest('[data-k]');if(!b)return;fbKind=b.dataset.k;$('fbK').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x==b))});
$('fbF').addEventListener('submit',e=>{e.preventDefault();const t=$('fbT').value.trim();if(t.length<3){$('fbMsg').textContent='Skriv lidt mere først.';return}
  const v=location.hash.slice(1)||'i-dag',it={id:'f'+Date.now(),kind:fbKind,text:t,view:v,trip:v=='fuel'?trip:null,cmax:v=='fuel'?cmax:null,w:innerWidth,at:Date.now(),day:today};
  fbList.push(it);ls.set('vyro.fb',fbList);if(fbCol)fbCol.doc(it.id).set(it).catch(()=>{});
  $('fbT').value='';$('fbMsg').textContent='Tak! Feedbacken er gemt.';setTimeout(fbClose,1200)});
if(/[?&]test\b/.test(location.search))window.__vyro={ctx:()=>ctxText(),acts:()=>acts,loads:()=>loads,setActs:(l,o={})=>{acts=l.slice().sort((a,b)=>b.date.localeCompare(a.date));if('ftp' in o)prof.ftp=o.ftp;stOk=true;calcLoads();renderAll()},plan,clPlan,gutPlan,fuelLevel,raceTrip,readiness,pmc,rideFeedback,prof:()=>prof,today,calPlan,calInfo,weekRoles,setAvail,weekVol,baseline,fitW,minOf,LIB:()=>LIB,woFor,setShort,setRaces:l=>{races=l;ls.set('vyro.races',races);renderAll()},addD,weekPlanDay,dkey,parseKey};
$('bill').addEventListener('click',e=>{const b=e.target.closest('[data-b]');if(!b)return;const y=b.dataset.b=='y';
  $('bill').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x==b));$('prP').textContent=y?'49 kr':'79 kr';$('prN').textContent=y?'599 kr årligt':'faktureres månedligt'});
$('subGo').addEventListener('click',()=>{$('subMsg').textContent='Betaling er ikke sat op endnu – alt i Pro er åbent, mens VeloFeed er i test.'});

/* ---------- EGEN VÆGT ---------- */
document.addEventListener('click',e=>{const b=e.target.closest('[data-avd]');if(!b)return;const cur=[...document.querySelectorAll('[data-avd][aria-pressed="true"]')].map(x=>+x.dataset.avd),i=+b.dataset.avd;$('avMsg').textContent=setAvail(cur.includes(i)?cur.filter(x=>x!=i):[...cur,i],$('avH').value)});
document.addEventListener('change',e=>{if(!e.target.matches('#avH,[data-avh]'))return;$('avMsg').textContent=setAvail([...document.querySelectorAll('[data-avd][aria-pressed="true"]')].map(x=>+x.dataset.avd),e.target.value)});
renderAvail();
$('kgF').addEventListener('submit',e=>{e.preventDefault();$('kgMsg').textContent=setKg($('kgIn').value);$('kgIn').blur()});
$('kgRst').addEventListener('click',()=>{kgOwn=null;ls.set('vyro.kg',null);$('kgMsg').textContent='Vægten hentes fra '+SRC()+' igen ved næste opdatering.';loadAll(true)});

/* ---------- START-GUIDE (første gang) ---------- */
let onbI=0;
const ONB=[
  ()=>{const nr=races.filter(r=>r.date&&r.date>=today).sort((a,b)=>a.date.localeCompare(b.date))[0];
    return{h:'Hvad er dit næste løb?',t:'Så får du en fuelplan og træning, der bygger dig op til dagen.',ok:nr?`✓ ${esc(nr.name)} · ${esc(fmtLong(nr.date))}`:'',
    x:nr?'':`<form id="onbRace" class="rmf"><label>Navn<input name="n" maxlength="60" required placeholder="Fx Hærvejsløbet"></label><label>Dato<input name="d" type="date" min="${today}" required></label><label>Distance (km)<input name="k" type="number" inputmode="decimal" min="1" max="1000" step="any" required></label>
      <label>Sport<select name="s"><option value="bike">Cykling</option><option value="run"${mainSport()=='run'?' selected':''}>Løb</option></select></label><button class="primary" type="submit">Gem løb</button></form>`,
    b:nr?[['Næste','next','primary']]:[['Intet løb lige nu','next','ghost']]}},
  ()=>({h:'Forbind din træning',t:'VeloFeed henter dine ture, FTP og zoner automatisk – du skal ikke taste noget.',ok:stOk?'✓ Din træning er forbundet':'',
    b:stOk?[['Næste','next','primary']]:window.VYRO_WEB?[['Forbind Strava','/api/strava/login','btn'],['Garmin, Wahoo m.fl.','conn','ghost'],['Spring over','next','ghost']]:[['Næste','next','primary']]}),
  ()=>({h:'Hvornår kan du træne?',t:'Vælg dine dage og maks. timer om ugen. Du kan altid ændre det under Profil.',
    x:`<div class="avd" role="group" aria-label="Træningsdage">${['ma','ti','on','to','fr','lø','sø'].map((d,i)=>`<button type="button" data-avd="${i}" aria-pressed="false">${d}</button>`).join('')}</div>
      <label class="avl" for="onbH2">Maks. timer om ugen</label><select id="onbH2" class="avs" data-avh>${AVH.map(h=>`<option value="${h}">${h?h+' timer':'Ingen grænse'}</option>`).join('')}</select>`,
    b:[['Næste','next','primary']]}),
  ()=>({h:'Scan din første gel',t:'Scan stregkoden eller tag et billede af næringsdeklarationen. Så bygger fuelplanen på dine egne produkter.',ok:prods.length?'✓ Du har '+prods.length+' produkt'+(prods.length>1?'er':'')+' i depotet':'',
    b:[['Scan nu','scan','btn'],['Spring over','next','ghost']]}),
  ()=>{const r=readiness(today,pmc()),w=r&&woFor(r.v);return{h:'Dit første pas',t:w?'I dag foreslår VeloFeed: '+w.n+'. Du finder det øverst på I dag – med zoner, watt og fuel.':'Når din træning er forbundet, får du et pas hver dag – tilpasset din form.',b:[['Se dagens pas','done','primary']]}}];
function onbShow(){let w=$('onb');if(!w){w=document.createElement('div');w.id='onb';w.className='onb';w.setAttribute('role','dialog');w.setAttribute('aria-modal','true');w.setAttribute('aria-labelledby','onbH');document.body.append(w)}
  const S=ONB[onbI]();
  w.innerHTML=`<div class="onbc"><div class="onbp">${ONB.map((_,i)=>`<i class="${i<=onbI?'on':''}"></i>`).join('')}</div><small>Trin ${onbI+1} af ${ONB.length}</small><h2 id="onbH">${S.h}</h2><p>${S.t}</p>${S.ok?`<p class="onbok">${S.ok}</p>`:''}${S.x?`<div class="onbx">${S.x}</div>`:''}<div class="onbb">`+
    S.b.map(([l,a,c])=>a[0]=='/'?`<a class="${c}" href="${a}" data-onb="go">${l}</a>`:`<button type="button" class="${c}" data-onb="${a}">${l}</button>`).join('')+'</div></div>';
  renderAvail();w.scrollTop=0;w.hidden=false;const f=w.querySelector('[data-onb]');f&&f.focus()}
function onbEnd(){ls.set('vyro.onb',1);const w=$('onb');if(w)w.hidden=true}
document.addEventListener('click',e=>{const b=e.target.closest('[data-onb]');if(!b)return;const a=b.dataset.onb;
  // Login sender brugeren væk fra siden: fortsæt ved næste trin, når de kommer tilbage
  if(a=='go'){try{sessionStorage.setItem('vyro.onbI','2')}catch(e){}return}
  if(a=='next'){onbI++;onbI<ONB.length?onbShow():onbEnd();return}
  if(a=='done'){onbEnd();location.hash='i-dag';route();return}
  if(a=='conn'){$('onb').hidden=true;try{sessionStorage.setItem('vyro.onbI','2')}catch(e){}location.hash='profil';setTimeout(()=>{const c=document.querySelector('[data-jconn]');c&&c.scrollIntoView()},50);return}
  if(a=='scan'){onbI++;ls.set('vyro.onb',1);$('onb').hidden=true;location.hash='fuel';setTimeout(bcOpen,60)}});
document.addEventListener('submit',e=>{if(e.target.id!='onbRace')return;e.preventDefault();const f=new FormData(e.target),n=String(f.get('n')).trim(),k=N(f.get('k'));if(!n||!(k>0))return;
  addRace(n,String(f.get('d')),k,0,f.get('s'));renderAll();onbI++;onbShow()});
document.addEventListener('keydown',e=>{if(e.key=='Escape'&&$('onb')&&!$('onb').hidden)onbEnd()});
$('onbRe').onclick=()=>{onbI=0;onbShow()};
function onbMaybe(){const force=/[?&]onb=1\b/.test(location.search);if(!force&&(ls.get('vyro.onb',0)||navigator.webdriver))return;
  let n=0,w=0;const t=setInterval(()=>{if(document.getElementById('vco')&&n++<600)return;
    let i=0;try{i=+sessionStorage.getItem('vyro.onbI')||0}catch(e){}
    if(i&&!stOk&&w++<30)return; // lige logget ind: vent på træningen
    clearInterval(t);try{sessionStorage.removeItem('vyro.onbI')}catch(e){}onbI=stOk?i:0;onbShow()},500)}

/* ---------- BOOT ---------- */
renderProds();renderAll();route();
(async()=>{try{mcp=await window.claude?.use?.('mcp')}catch(e){}loadAll(false)})();
setTimeout(onbMaybe,800);
(async()=>{try{const s=await window.claude?.use?.('sample');if(s){sampleAny=s;$('coachNote').textContent='';const l=await s.limits().catch(()=>null);if(!l||l.images){sampleFn=s;$('qCam').hidden=false}}else $('coachNote').textContent=aiOff('Coachen')}catch(e){}})();
(async()=>{
  try{
    const db=await window.claude?.use?.('db');const user=await window.claude?.use?.('user');
    if(!db||!user)return;
    const uid=await user.id();if(!uid)return;
    const pdoc=db.doc('data/users/'+uid+'/profile');pcol=pdoc.collection('products');let pmig=false;
    memCol=pdoc.collection('memory');let mmig=false;
    fbCol=pdoc.collection('feedback');fbList.forEach(f=>fbCol.doc(f.id).set(f).catch(()=>{}));
    memCol.onSnapshot(s=>{
      const remote=s.docs.map(d=>({...d.data(),id:d.id}));
      if(!s.metadata.fromCache&&!mmig){mmig=true;mem.filter(m=>!remote.some(r=>r.id==m.id)).forEach(m=>memCol.doc(m.id).set(m).catch(()=>{}))}
      const ids=new Set(remote.map(r=>r.id));
      mem=[...remote,...(s.metadata.fromCache||!mmig?mem.filter(m=>!ids.has(m.id)):[])].sort((a,b)=>(a.at||0)-(b.at||0));
      ls.set('vyro.mem',mem);renderMem();
    },()=>{});
    pcol.onSnapshot(s=>{
      const remote=s.docs.map(d=>({...d.data(),id:d.id}));
      if(!s.metadata.fromCache&&!pmig){pmig=true;prods.filter(p=>!remote.some(r=>r.id==p.id)).forEach(p=>pcol.doc(p.id).set(p).catch(()=>{}))}
      const ids=new Set(remote.map(r=>r.id));
      prods=[...remote,...(s.metadata.fromCache||!pmig?prods.filter(p=>!ids.has(p.id)):[])].sort((a,b)=>(a.at||0)-(b.at||0));
      ls.set('klar.prods',prods);renderProds();renderFuel();
    },()=>{});
  }catch(e){}
})();
}
</script>
</body>
</html>
