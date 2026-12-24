
/* ---------- VENNER ---------- */
// Deler kun VeloFeeds egne ting (løb, sæsonfase, dagens pas) – aldrig Strava-data.
const CODE_ABC='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let social=null,soc={ready:false,me:null,friends:[],err:'',busy:false},socSent='',socT=0;
const socShare=()=>ls.get('vyro.share',{races:true,plan:true,today:true});
function socCard(){
  const sh=socShare(),c={name:soc.me&&soc.me.name||'',at:Date.now()};
  if(sh.races)c.races=races.filter(r=>r.date&&r.date>=today).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,8)
    .map(r=>({name:String(r.name).slice(0,60),date:r.date,prio:prio(r),label:String(r.route&&r.route.label||'').slice(0,30)}));
  if(sh.plan){try{const s=season();c.plan={title:String(s.title).slice(0,80),phase:String(s.cur.n).slice(0,40),to:dkey(s.cur.to)}}catch(e){}}
  if(sh.today&&woToday&&!window.VYRO_NOAI)c.today={day:today,n:String(woToday.n).slice(0,80),race:!!woToday.race};
  return c;
}
// Indbygget i Claude: fælles db + bruger-id. På web leverer src/web.js et 'social'-objekt.
function dbSocial(db,user){
  let uid=null;const id=async()=>uid||(uid=await user.id());
  const mine=async()=>db.collection('data/users/'+(await id())+'/follows');
  const newCode=async()=>{for(let i=0;i<8;i++){let c='';const r=crypto.getRandomValues(new Uint32Array(6));r.forEach(x=>c+=CODE_ABC[x%CODE_ABC.length]);
    const q=await db.collection('profiles').where('code','==',c).limit(1).get();if(!q.docs.length)return c}throw{code:'no_code'}};
  return{
    async load(){const u=await id();if(!u)throw{code:'signed_out'};const me=await db.doc('profiles/'+u).get();
      const fs=await (await mine()).get();
      const friends=await Promise.all(fs.docs.map(async d=>{const f=d.data();const p=await db.doc('profiles/'+f.uid).get().catch(()=>null);return{id:d.id,code:f.code,card:p&&p.exists?p.data():null}}));
      return{me:me.exists?me.data():null,friends}},
    async save(card){const u=await id(),cur=await db.doc('profiles/'+u).get();const code=cur.exists&&cur.data().code||await newCode();
      const p={...card,code};await db.doc('profiles/'+u).set(p);return p},
    async remove(){const u=await id();await db.doc('profiles/'+u).delete()},
    async follow(code){const u=await id(),q=await db.collection('profiles').where('code','==',code).limit(1).get();
      if(!q.docs.length)throw{code:'not_found'};const d=q.docs[0];if(d.id==u)throw{code:'self'};
      await (await mine()).doc(d.id).set({uid:d.id,code,at:Date.now()});return{id:d.id,code,card:d.data()}},
    async unfollow(fid){await (await mine()).doc(fid).delete()}
  };
}
const SERR={not_found:'Ingen ven med den kode. Tjek stavningen.',self:'Det er din egen kode.',signed_out:'Log ind for at bruge venner.',not_connected:'Forbind Strava for at bruge venner.',rate_limited:'For mange forsøg – prøv igen i morgen.',too_many:'Du følger allerede det maksimale antal venner.',not_configured:'Venner er ikke sat op på serveren endnu.'};
const serr=e=>SERR[e&&e.code]||'Det gik ikke. Prøv igen.';
async function socLoad(){if(!social)return;try{const r=await social.load();soc.me=r.me;soc.friends=r.friends||[];soc.err=''}catch(e){soc.err=serr(e)}soc.ready=true;renderFriends();socSync()}
// Opdaterer det, venner ser, når løb/plan/dagens pas ændrer sig (højst hvert 5. sekund).
function socSync(){if(!social||!soc.me)return;const c=socCard(),k=JSON.stringify({...c,at:0});if(k==socSent)return;
  clearTimeout(socT);socT=setTimeout(async()=>{try{soc.me=await social.save(c);socSent=k}catch(e){}},socSent?5000:800)}
function friendHtml(f){
  const c=f.card;if(!c)return`<div class="fri"><div class="fav">?</div><div class="fmid"><strong>Ikke længere delt</strong><p class="note">Koden ${esc(f.code||'')} findes ikke mere.</p></div><button type="button" class="ghost sm" data-unf="${esc(f.id)}">Fjern</button></div>`;
  const T=parseKey(today),nx=(c.races||[]).find(r=>r.date>=today),n=nx?Math.round((parseKey(nx.date)-T)/864e5):null;
  const ini=String(c.name||'').trim().split(/\s+/).map(w=>w.replace(/[^\p{L}\p{N}]/gu,'')[0]).filter(Boolean).join('').slice(0,2).toUpperCase()||'?';
  const rows=[nx?`<p>🏁 <b>${esc(nx.name)}</b> · ${n==0?'i dag':'om '+n+' dage'} <span class="pri${nx.prio=='A'?' pA':''}">${esc(nx.prio)}</span></p>`:'',
    c.plan?`<p>📈 ${esc(c.plan.phase)}<span class="note"> · ${esc(c.plan.title)}</span></p>`:'',
    c.today&&c.today.day==today?`<p>🚴 I dag: ${esc(c.today.n)}</p>`:''].filter(Boolean).join('');
  return`<div class="fri"><div class="fav">${esc(ini)}</div><div class="fmid"><strong>${esc(c.name||'Ven')}</strong>${rows||'<p class="note">Deler ikke noget lige nu.</p>'}</div><button type="button" class="ghost sm" data-unf="${esc(f.id)}" aria-label="Fjern ${esc(c.name||'ven')}">Fjern</button></div>`}
function renderFriends(){
  const el=$('friends');if(!el)return;const sh=socShare();
  if(!social){el.innerHTML=`<div class="ch"><h3>Venner</h3></div><p class="note">Venner virker, når du er logget ind med Strava.</p>`;return}
  if(!soc.ready){el.innerHTML=`<div class="ch"><h3>Venner</h3></div><p class="note">Henter …</p>`;return}
  const chk=(k,l)=>`<label class="fchk"><input type="checkbox" data-share="${k}"${sh[k]?' checked':''}> ${l}</label>`;
  const shareBox=`<fieldset class="fsh"><legend>Det kan dine venner se</legend>${chk('races','Mine løb')}${chk('plan','Sæsonfase')}${window.VYRO_NOAI?'':chk('today','Dagens pas')}<p class="note">Strava-data (ture, watt, puls, vægt) deles aldrig.${window.VYRO_NOAI?' Dagens pas er regnet ud fra dine Strava-ture og kan derfor heller ikke deles.':''}</p></fieldset>`;
  if(!soc.me){el.innerHTML=`<div class="ch"><h3>Venner</h3></div><p class="note" style="margin-bottom:12px">Følg dine træningsmakkere og se deres kommende løb og træningsfase.</p>
    <form id="socNew" class="fform"><label for="socName">Dit navn hos venner</label><div class="frow"><input id="socName" maxlength="40" autocomplete="nickname" placeholder="Fx José P." required><button class="primary sm">Opret venneprofil</button></div>${shareBox}</form><p class="note err" id="socMsg" role="status">${esc(soc.err)}</p>`;return}
  el.innerHTML=`<div class="ch"><h3>Venner <span class="badge">${soc.friends.length}</span></h3></div>
    <div class="fcode"><div><p class="note">Din vennekode</p><b id="socCode">${esc(soc.me.code||'')}</b></div><button type="button" class="ghost sm" id="socCopy">Kopiér</button></div>
    <form id="socAdd" class="frow mt"><label for="socIn" class="sr">Vennekode</label><input id="socIn" maxlength="6" autocapitalize="characters" autocomplete="off" placeholder="Vens kode, fx K7M2QX" required><button class="primary sm">Følg</button></form>
    <p class="note err" id="socMsg" role="status">${esc(soc.err)}</p>
    <div class="flist">${soc.friends.length?soc.friends.map(friendHtml).join(''):'<div class="empty"><p>Du følger ingen endnu. Del din kode, og bed dine venner om deres.</p></div>'}</div>
    <details class="fset"><summary>Indstillinger for deling</summary><div class="frow mt"><input id="socRen" maxlength="40" value="${esc(soc.me.name||'')}" aria-label="Dit navn hos venner"><button type="button" class="ghost sm" id="socRenB">Gem navn</button></div>${shareBox}<button type="button" class="ghost sm" id="socDel">Slet venneprofil</button></details>`;
}
const socMsg=t=>{const m=$('socMsg');if(m)m.textContent=t};
document.addEventListener('submit',async e=>{
  if(e.target.id=='socNew'){e.preventDefault();const n=$('socName').value.trim().slice(0,40);if(!n)return;
    try{soc.me=await social.save({...socCard(),name:n});socSent='';soc.err='';renderFriends();socSync()}catch(x){socMsg(serr(x))}}
  if(e.target.id=='socAdd'){e.preventDefault();const c=$('socIn').value.toUpperCase().replace(/[^A-Z0-9]/g,'');
    if(c.length!=6){socMsg('Koden har 6 tegn.');return}
    if(soc.friends.some(f=>f.code==c)){socMsg('Du følger allerede den ven.');return}
    try{const f=await social.follow(c);soc.friends.push(f);soc.err='';renderFriends();socMsg(`Du følger nu ${f.card&&f.card.name||'din ven'}.`)}catch(x){socMsg(serr(x))}}
});
document.addEventListener('click',async e=>{
  const u=e.target.closest('[data-unf]');
  if(u){const f=soc.friends.find(x=>x.id==u.dataset.unf);if(!f||!confirm(`Stop med at følge ${f.card&&f.card.name||'denne ven'}?`))return;
    try{await social.unfollow(f.id);soc.friends=soc.friends.filter(x=>x!==f);renderFriends()}catch(x){socMsg(serr(x))}return}
  if(e.target.id=='socCopy'){const c=soc.me&&soc.me.code;try{await navigator.clipboard.writeText(c);socMsg('Koden er kopieret.')}catch(x){socMsg('Din kode: '+c)}return}
  if(e.target.id=='socRenB'){const n=$('socRen').value.trim().slice(0,40);if(!n)return;soc.me={...soc.me,name:n};socSent='';socSync();socMsg('Navnet er gemt.');return}
  if(e.target.id=='socDel'){if(!confirm('Slet din venneprofil? Dine venner kan så ikke længere se dig.'))return;
    try{await social.remove();soc.me=null;socSent='';renderFriends()}catch(x){socMsg(serr(x))}}
});
document.addEventListener('change',e=>{const k=e.target.dataset&&e.target.dataset.share;if(!k)return;const sh=socShare();sh[k]=e.target.checked;ls.set('vyro.share',sh);socSync()});
(async()=>{try{
  const web=await window.claude?.use?.('social');
  if(web)social=web;else{const db=await window.claude?.use?.('db'),user=await window.claude?.use?.('user');if(db&&user)social=dbSocial(db,user)}
}catch(e){}renderFriends();if(social)socLoad()})();
