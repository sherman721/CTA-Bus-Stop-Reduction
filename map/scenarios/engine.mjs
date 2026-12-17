// The solver reads original activity and geometry only. All distances are in meters.
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const ft=0.3048;
const sum=(items,fn)=>items.reduce((v,x)=>v+fn(x),0);
export function expressContext(feed,id){
  const endpoints=new Set();
  for(const edge of feed.edges)if(edge.route===id){
    endpoints.add(edge.direction+'|'+edge.start);
    endpoints.add(edge.direction+'|'+edge.end);
  }
  return {express:Object.hasOwn(feed.routes,id),endpoints};
}
export function optimize(input,geometry,kind,s,width=12,context=null){
  const threshold=s[kind+'-barrier-ft'];
  if(!Number.isFinite(threshold)||threshold<1)throw Error('Missing or invalid original gap threshold');
  const cap=s[kind+'-max']/5280*1609.344;
  const trigger=s[kind+'-min']/5280*1609.344*(1+s.tolerance/100);
  const stops=input.map((r,i)=>{
    const x=geometry.rows[i];
    if(x.id!==r.id||x.direction!==r.direction)throw Error('Geometry mismatch at '+r.id);
    return {...x,i,total:r.total,name:r.name,key:r.id+'|'+r.direction,guards:[]};
  });
  // A bit represents a removed stop. Larger bits correspond to larger Python
  // stop keys, so a lower mask wins tied scores with identical removal counts.
  [...stops].sort((a,b)=>cmp(a.key,b.key)).forEach((r,i)=>r.bit=1n<<BigInt(i));
  for(const run of geometry.runs)for(const i of run)stops[i].guards.push(run.map(j=>stops[j]));
  for(const [a,b,d] of geometry.pairs)if(d<=s['max-dist']){
    stops[a].pair=stops[b];stops[b].pair=stops[a];
  }
  const groups=[];
  for(const r of stops){
    const p=stops[r.i-1],n=stops[r.i+1];
    if(r.m!=null){
      if(p?.direction===r.direction&&p.m!=null)r.p=p;
      if(n?.direction===r.direction&&n.m!=null)r.n=n;
    }
    if(r.group)continue;
    const members=r.pair?[r,r.pair]:[r];
    const g={members,total:sum(members,x=>x.total),name:r.name,why:[]};
    for(const x of members)x.group=g;
    groups.push(g);
  }
  // Mark each original edge once by endpoint identity, before the first search.
  // An edge created by a removal can never appear in this set of original pairs.
  const barriers=new Map();
  const allow=!context?.express||s['express-barriers']===1;
  for(const x of stops){
    if(allow && x.n && x.n.m-x.m>threshold*ft+1e-8 && x.n.m-x.m<=s['barrier-max-ft']*ft+1e-8)barriers.set(x,x.n);
  }
  const volumes=groups.map(g=>g.total).sort((a,b)=>b-a);
  const cutoff=volumes[Math.max(0,Math.ceil(groups.length*s['protect-pct']/100)-1)];
  const pass=(value,near)=>value<s['low-volume']||value<=s.ratio*Math.max(...near);
  for(const g of groups){
    const {members,why}=g;
    const inter=new Set(members.flatMap(x=>x.inter));
    g.rail=members.flatMap(x=>x.rail.filter(([m])=>s['rail-radius-m']>0&&m<=s['rail-radius-m']).map(a=>a[1])).join('; ');
    if(members.some(x=>x.m==null))why.push('NO_SORTORDER');
    if(members.some(x=>x.m!=null&&(!x.p||!x.n)))why.push('TERMINAL');
    if(s['protect-express']&&members.some(x=>context?.endpoints.has(x.direction+'|'+x.id)))why.push('EXPRESS_ENDPOINT');
    if(g.rail||members.some(x=>x.named))why.push('RAIL');
    if(members.some(x=>Object.entries(x.transfers).some(([route,d])=>!inter.has(route)&&d<=s['transfer-radius'])))why.push('TRANSFER');
    if(s['protect-pct']>0&&g.total>=cutoff&&g.total>=s['min-protect-riders'])why.push('RIDERSHIP');
    g.rank=1+volumes.indexOf(g.total);
    if(why.length)continue;
    const adjacent=members.flatMap(x=>[x.p,x.n]);
    g.eligible=g.rank>Math.floor(groups.length*s['neighbor-logic-pct']/100)||
      (members.length===2&&adjacent.every(x=>x.pair)
        ?pass(g.total,adjacent.map(x=>x.group.total))
        :members.every(x=>pass(x.total,[x.p.total,x.n.total])));
  }
  const available=groups.filter(g=>!g.why.length);
  const active=available.filter(g=>g.eligible);
  const removed=(state,x)=>(state.mask&x.bit)!==0n;
  function spacing(state,g){
    const walks=g.members.map(x=>{
      let p=x.p,n=x.n;
      while(removed(state,p))p=p.p;
      while(removed(state,n))n=n.n;
      const a=x.m-p.m,b=n.m-x.m;
      const within=a+b<=cap;
      return {x,near:a<=b?p:n,d:Math.min(a,b),within,
        valid:within||barriers.get(p)===x||barriers.get(x)===n};
    });
    const hits=walks.filter(w=>w.d<=trigger).length;
    return {walks,hits,valid:walks.every(w=>w.valid)&&(hits===walks.length||walks.every(w=>w.within))};
  }
  function allowed(state,xs){
    return xs.every(x=>x.guards.every(run=>run.some(y=>!removed(state,y)&&!xs.includes(y))));
  }
  function actions(state){
    const list=[];
    function add(g,walks,whole,oneTrigger){
      const xs=walks.map(w=>w.x);
      if(!allowed(state,xs))return;
      list.push({g,whole,oneTrigger,walks,cost:sum(walks,w=>w.x.total*w.d/ft),
        total:sum(xs,x=>x.total),ids:xs.map(x=>x.id).sort().join('|')});
    }
    for(const g of active){
      if(g.members.some(x=>removed(state,x)))continue;
      const e=spacing(state,g);
      if(e.valid&&e.hits)add(g,e.walks,true,e.hits<e.walks.length);
      if(g.members.length===2)for(const w of e.walks){
        if(w.valid&&w.d<=s['asym-ft']*ft&&w.near.group.why.length)add(g,[w],false,false);
      }
    }
    // Python sorts every candidate by this complete key before beam expansion.
    // On this inventory distinct actions have distinct keys across traversals.
    return list.sort((a,b)=>a.cost-b.cost||a.total-b.total||cmp(a.g.name,b.g.name)||cmp(a.ids,b.ids)||Number(a.whole)-Number(b.whole));
  }
  function compare(a,b){
    return b.whole-a.whole||a.cost-b.cost||a.riders-b.riders||b.count-a.count;
  }
  const initial={whole:0,cost:0,riders:0,count:0,mask:0n};
  let beam=[initial],best=initial;
  const seen=new Set([0n]);
  while(beam.length){
    const next=[];
    for(const state of beam)for(const action of actions(state)){
      const mask=action.walks.reduce((m,w)=>m|w.x.bit,state.mask);
      if(seen.has(mask))continue;
      seen.add(mask);
      const child={mask,whole:state.whole+Number(action.whole),cost:state.cost,riders:state.riders,
        count:state.count+action.walks.length,parent:state,action};
      for(const w of action.walks.sort((a,b)=>a.x.order-b.x.order)){
        child.cost+=w.x.total*w.d/ft;child.riders+=w.x.total;
      }
      if(compare(child,best)<0)best=child;
      next.push(child);
    }
    next.sort((a,b)=>compare(a,b)||cmp(a.mask,b.mask));
    beam=next.slice(0,width);
  }
  for(let cur=best;cur.action;cur=cur.parent){
    const a=cur.action;
    for(const w of a.walks){
      w.x.usedBarrier=!w.within;
      w.x.removal=!a.whole?'REMOVED_ASYMMETRIC':a.oneTrigger?'REMOVED_GROUP_TRIGGER':'REMOVED_REDUNDANT';
    }
  }
  for(const g of available){
    if(g.members.some(x=>x.removal)){g.reason='KEPT_OPPOSITE_SIDE';continue}
    const e=spacing(best,g);
    g.reason=!e.hits?(spacing(initial,g).hits?'KEPT_AFTER_NEIGHBOR_REMOVAL':'KEPT_ORIGINAL_SPACING_OK'):
      !e.valid?'KEPT_NEEDED_FOR_SPACING':!g.eligible?'KEPT_HIGHER_THAN_BOTH_ORIGINAL_NEIGHBORS':
      !allowed(best,g.members)?'KEPT_LAST_INTERLINE_TRANSFER':'KEPT';
  }
  return stops.map(x=>{
    const g=x.group;
    return {id:x.id,direction:x.direction,usedBarrier:!!x.usedBarrier,partner:x.pair?.i??null,algorithm:x.removal?'removed':g.why.length?'protected':'kept',
      reason:x.removal||g.why.map(w=>'PROTECTED_'+w).join('; ')||g.reason,rail:g.rail,rank:g.rank,locationTotal:g.total};
  });
}
