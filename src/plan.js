function plan(f,list){
  const mins=Math.round(f.dh*60+f.dm);
  let carb=0;
  /* g/t pr. niveau (motionist, øvet, elite) × intensitet (rolig, moderat, hård, race) – ACSM 2016, Jeukendrup 2014 */
  const C1=[[30,40,50,60],[30,45,60,70],[40,60,80,90]],C2=[[40,50,60,70],[45,60,75,90],[60,80,100,120]];
  const lv=f.level||0;
  if(mins>=150)carb=C2[lv][f.intens];else if(mins>=75)carb=C1[lv][f.intens];
  else if(mins>=45&&f.intens>=2)carb=30;
  if(f.cmax&&mins>=75)carb=Math.max(30,r5(f.cmax*(mins>=150?[.5,.67,.83,1]:[.33,.5,.67,.75])[f.intens]));
  let fl=500+Math.max(0,f.temp-15)*20+[-150,0,200][f.sweat]+[-100,-50,0,50][f.intens]+(f.temp<5?-50:0)+(f.sport=='bike'?50:0);
  fl=r50(clamp(fl,300,f.indoor?1000:800));
  const naL=[400,600,900][f.sweat]+(f.temp>25?100:0);
  const na=r10(fl/1000*naL);
  const sel=list.filter(p=>p.sel);
  const drink=sel.find(p=>p.type=='drink');
  const solids=sel.filter(p=>p.type!='drink'&&p.type!='salt'&&N(p.carbs)>0);
  const salt=sel.find(p=>p.type=='salt'&&N(p.sodium)>0);
  const generic=!sel.length;
  const step=20,nEv=mins>=45?Math.max(1,Math.floor((mins-10)/step)):0;
  const flEv=nEv?fl*mins/60/nEv:0;
  let dServ=0,dC=0,dNa=0,dCaf=0;
  if(drink){const ml=N(drink.ml)||500;dServ=flEv/ml;dC=dServ*N(drink.carbs);dNa=dServ*N(drink.sodium);dCaf=dServ*N(drink.caffeine)}
  else if(generic)dC=flEv/500*f.drink;
  const pool=generic?[{id:'gen',name:'Gel',carbs:f.gel,sodium:0,caffeine:0}]:solids;
  const needEv=nEv?carb*mins/60/nEv:0;
  let acc=0,ri=0;const ev=[],pack={};
  const add=(p,n=1)=>{pack[p.id]=pack[p.id]||{p,n:0};pack[p.id].n+=n};
  for(let i=0;i<nEv;i++){
    const t=step*(i+1);acc+=Math.max(0,needEv-dC);const items=[];
    while(pool.length){
      const ok=pool.filter(p=>!(N(p.caffeine)>0)||t>=mins*.5),cand=ok.length?ok:pool,p=cand[ri%cand.length];
      if(acc<N(p.carbs)*.75)break;ri++;acc-=N(p.carbs);items.push(p);add(p);
    }
    ev.push({t,ml:r10(flEv),items,c:dC+items.reduce((a,p)=>a+N(p.carbs),0),na:dNa+items.reduce((a,p)=>a+N(p.sodium),0),caf:dCaf+items.reduce((a,p)=>a+N(p.caffeine),0)});
  }
  if(salt&&nEv){
    const def=na*mins/60-ev.reduce((a,e)=>a+e.na,0);
    const n=def>N(salt.sodium)*.5?Math.round(def/N(salt.sodium)):0;
    for(let k=0;k<n;k++){const e=ev[Math.min(nEv-1,Math.floor((k+.5)*nEv/n))];e.items.push(salt);e.na+=N(salt.sodium);e.caf+=N(salt.caffeine);add(salt)}
  }
  const h=mins/60||1,sum=k=>ev.reduce((a,e)=>a+e[k],0);
  return{mins,carb,fl,na,ev,pack:Object.values(pack),drink,dServTotal:Math.ceil(dServ*nEv*2)/2,generic,
    gotC:nEv?Math.round(sum('c')/h):0,gotNa:nEv?r10(sum('na')/h):0,caf:Math.round(sum('caf')),totalF:r50(flEv*nEv),nEv};
}
const gelIc='<svg width="18" height="34" viewBox="0 0 18 34" aria-hidden="true"><path d="M6 1h6v5l4 4v20a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V10l4-4z" fill="#ff8a3d"/><path d="M4 14h10v8H4z" fill="#1a0d03" opacity=".35"/></svg>';
const dropIc='<svg width="16" height="22" viewBox="0 0 16 22" aria-hidden="true"><path d="M8 1C5 7 1 10.5 1 14.5a7 7 0 0 0 14 0C15 10.5 11 7 8 1z" fill="#4fb3ff"/></svg>';
const saltIc='<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><rect x="2" y="5" width="16" height="10" rx="5" fill="#e9eef2"/><path d="M10 5v10" stroke="#9aa7b2"/></svg>';
const barIc='<svg width="30" height="16" viewBox="0 0 30 16" aria-hidden="true"><rect x="1" y="2" width="28" height="12" rx="3" fill="#c98a52"/><path d="M8 2v12M15 2v12M22 2v12" stroke="#1a0d03" opacity=".3"/></svg>';
const icFor=t=>t=='drink'?dropIc:t=='salt'?saltIc:t=='bar'?barIc:gelIc;
const qty=items=>{const m=new Map();items.forEach(p=>m.set(p,(m.get(p)||0)+1));return[...m].map(([p,n])=>`${n>1?n+'× ':''}${esc(p.name)}`).join(' + ')};
