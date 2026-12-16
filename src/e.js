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
}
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
if(/[?&]test\b/.test(location.search))window.__vyro={plan,clPlan,fuelLevel,raceTrip,readiness,pmc};
$('bill').addEventListener('click',e=>{const b=e.target.closest('[data-b]');if(!b)return;const y=b.dataset.b=='y';
  $('bill').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x==b));$('prP').textContent=y?'49 kr':'79 kr';$('prN').textContent=y?'599 kr årligt':'faktureres månedligt'});
$('subGo').addEventListener('click',()=>{$('subMsg').textContent='Betaling er ikke sat op endnu – alt i Pro er åbent, mens Vyro er i test.'});

/* ---------- BOOT ---------- */
renderProds();renderAll();route();
(async()=>{try{mcp=await window.claude?.use?.('mcp')}catch(e){}loadAll(false)})();
(async()=>{try{const s=await window.claude?.use?.('sample');if(s){sampleAny=s;$('coachNote').textContent='';const l=await s.limits().catch(()=>null);if(!l||l.images)sampleFn=s}else $('coachNote').textContent='Coachen virker, når Vyro er åben i Claude.'}catch(e){}})();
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
