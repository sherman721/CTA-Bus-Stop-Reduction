import {createPlanMap} from './planner-map.js?v=express3';
const $=id=>document.getElementById(id);
const node=(tag,text,cls='')=>Object.assign(document.createElement(tag),{textContent:text,className:cls});
const get=async path=>{const response=await fetch(path,{cache:'no-cache'});if(!response.ok)throw Error('Missing '+path);return response.json()};
const message=(text,error=false)=>{$('message').textContent=text;$('message').className=error?'error':''};
const sameKeys=(a,b)=>a && Object.keys(a).sort().join('|')===Object.keys(b).sort().join('|');
const key=r=>JSON.stringify([r.route,r.direction,r.id]);
const cache=new Map();
let spec,network,express,base,state,route='50',rows=[],selected,dirty=false;
const fresh=()=>({schema:spec.schema,dataset:spec.dataset,algorithm:spec.algorithm,name:'My scenario',route:'50',settings:{...base},history:[]});
async function load(id){
  if(typeof id!=='string'||!Object.hasOwn(network.routes,id))throw Error('Unknown route');
  if(!cache.has(id))cache.set(id,(await get('network/'+id+'.json')).map(r=>({...r,route:id})));
  return cache.get(id);
}
function check(s){
  if(!sameKeys(s,fresh())||['schema','dataset','algorithm'].some(k=>s[k]!==spec[k]))throw Error('Incompatible scenario version');
  if(typeof s.name!=='string'||!s.name.trim()||s.name.trim().length>100||!Array.isArray(s.history)||!sameKeys(s.settings,base))throw Error('Invalid scenario name, history or settings');
  for(const [k,f] of Object.entries(spec.fields)){
    const v=s.settings[k];
    if(f.toggle&&v!==0&&v!==1)throw Error('Invalid switch');
    if(!Number.isFinite(v)||v<f.min||v>f.max)throw Error(f.label+' must be between '+f.min+' and '+f.max);
  }
  for(const t of ['local','rapid'])if(s.settings[t+'-min']*(1+s.settings.tolerance/100)>s.settings[t+'-max']+1e-8)throw Error('The '+t+' trigger exceeds the maximum gap');
  if(s.settings['protect-pct']>s.settings['neighbor-logic-pct'])throw Error('Protected percentage exceeds the neighbor tier');
}
async function validate(s){
  check(s);
  if(s.route!=='all')await load(s.route);
  for(const e of s.history){
    if(!sameKeys(e,{id:1,route:1,direction:1,manual:1,note:1,at:1})||Object.values(e).some(x=>typeof x!=='string')||
       !['keep','remove','reset'].includes(e.manual)||e.note.length>1000||!Number.isFinite(Date.parse(e.at))||new Date(e.at).toISOString()!==e.at||
       (s.route!=='all'&&s.route!==e.route)||!(await load(e.route)).some(r=>key(r)===key(e)))throw Error('Invalid edit or unknown stop');
  }
}
let worker=null,results=null,signature='',activeEdits=new Map();
const fingerprint=()=>JSON.stringify([state.route,...Object.keys(base).map(k=>state.settings[k])]);
function cancel(label='Ready to run'){
  worker?.terminate();worker=null;results=null;signature='';
  $('runTitle').textContent=label;
  $('run').textContent='Run optimization';$('csv').hidden=true;
  $('progress').hidden=true;$('totals').replaceChildren();
}
function finalOf(r,manual){
  return manual==='remove'?'removed':manual==='keep'?'kept':r.algorithm;
}
function summarize(){
  if(!results)return;
  const ids=new Map();
  let count=0,changed=0,overrides=0,removals=0,protectedRemovals=0;
  for(const [route,data] of Object.entries(results))for(const r of data){
    const edit=activeEdits.get(JSON.stringify([route,r.direction,r.id]));
    const status=finalOf(r,edit?.manual);
    if(edit)overrides++;
    if(status==='removed')removals++;
    if(status==='removed'&&r.algorithm==='protected')protectedRemovals++;
    if(r.baseline!==r.algorithm)changed++;
    if(!ids.has(r.id))ids.set(r.id,new Set());
    ids.get(r.id).add(status);
    count++;
  }
  const totals={kept:0,protected:0,removed:0,reduced:0};
  for(const set of ids.values()){
    const status=set.has('removed')?(set.size>1?'reduced':'removed'):set.has('protected')?'protected':'kept';
    totals[status]++;
  }
  const metrics=node('div','','metrics');
  for(const [k,label] of Object.entries({kept:'Kept',protected:'Protected',removed:'Fully removed',reduced:'Reduced service'})){
    metrics.append(node('span',label+' '+totals[k].toLocaleString(),k));
  }
  $('runTitle').textContent='With manual edits · '+(state.route==='all'?'All routes':'Route '+state.route)+' · '+ids.size.toLocaleString()+' unique stops in scope';
  $('totals').replaceChildren(metrics,node('div',count.toLocaleString()+' directional decisions · '+changed.toLocaleString()+' changes vs. Sherman before edits · '+overrides+' manual overrides · '+removals.toLocaleString()+' final removals'+(protectedRemovals?' · ⚠ '+protectedRemovals+' protected removals':'')));
}
function run(){
  if(worker){cancel('Run canceled');draw();return}
  stand();
  try{check(state)}catch(e){message(e.message,true);return}
  cancel('Loading route data…');signature=fingerprint();draw();
  const fail=err=>{cancel('Run failed');draw();message(err,true)};
  try{
    const job=new Worker('./worker.mjs?v=express3',{type:'module'});
    worker=job;$('run').textContent='Cancel run';$('progress').hidden=false;$('progress').value=0;
    job.onerror=e=>{if(worker===job)fail(e.message||'Unable to load the optimizer. Reload the page and try again.')};
    job.onmessage=({data})=>{
      if(job!==worker)return;
      if(data.error){fail(data.error);return}
      if(data.results){
        results=data.results;$('view').value=activeEdits.size?'final':'algorithm';$('changes').checked=false;$('filter').value='';job.terminate();worker=null;
        $('progress').hidden=true;$('run').textContent='Run again';$('csv').hidden=false;
        stand();draw();return;
      }
      $('progress').value=data.done/data.total;
      $('runTitle').textContent='Completed '+data.done+' of '+data.total+' routes · '+data.id;
    };
    job.postMessage({settings:state.settings,route:state.route});
  }catch(e){fail(e.message)}
}
function exportResults(){
  if(!results)return;
  const csv=[['route','direction','stop_id','stop_name','published','algorithm','reason','rail','manual','final','note','warning','algorithm_used_original_gap_exception']];
  for(const [route,data] of Object.entries(results))for(const r of data){
    const e=activeEdits.get(JSON.stringify([route,r.direction,r.id]));
    const final=finalOf(r,e?.manual);
    csv.push([route,r.direction,r.id,r.name,r.baseline,r.algorithm,r.reason,r.rail,e?.manual||'',final,e?.note||'',final==='removed'&&r.algorithm==='protected'?'Protected removal':'',r.usedBarrier?'Yes':'No']);
  }
  function quote(v){
    const safe=/^\s*[=+@-]/.test(v)?"'"+v:v;
    return '"'+safe.replaceAll('"','""')+'"';
  }
  const a=node('a','');
  a.href=URL.createObjectURL(new Blob(['\uFEFF'+csv.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  a.download='sherman-'+state.route+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}

function stand(){
  state.name=$('name').value;
  for(const k in base)state.settings[k]=spec.fields[k].toggle?Number($(k).value):$(k).valueAsNumber;
  const s=state.settings,custom=Object.keys(base).some(k=>base[k]!==s[k]);
  const distance=type=>(s[type+'-min']*(1+s.tolerance/100)).toLocaleString('en-US',{maximumFractionDigits:2});
  $('hint').textContent=[s['local-min'],s['rapid-min'],s.tolerance].every(Number.isFinite)
    ?'With tolerance, removal review starts within '+distance('local')+' ft for local routes and '+distance('rapid')+' ft for express routes.'
    :'Enter both trigger distances and the tolerance to see the adjusted distances.';
  const rapid=network.routes[route].type==='rapid';
  $('hint').textContent+=' Route '+route+' uses '+(rapid?'express':'local')+' spacing.'+(express.routes[route]?' Its GTFS express endpoints are checked separately.':'');
  if(signature&&signature!==fingerprint()){cancel('Settings changed · Run again');draw()}
  try{
    check(state);
    message(results?'Optimization complete. Select a stop to review its decision. Save the JSON to reproduce this run.':custom?'Custom standards · Run optimization to replace the baseline preview.':'Sherman defaults · Changes stay in this tab until you save the scenario.');
  }catch(e){message(e.message,true)}
}
function draw(){
  const edits=new Map();
  for(const e of state.history)if(e.manual==='reset')edits.delete(key(e));else edits.set(key(e),e);
  activeEdits=edits;
  refreshRecords();
  summarize();
}
function viewRecords(){
  if(!$('changes').checked)return rows;
  return rows.filter(r=>$('view').value==='final'?r.manual:r.algorithm!==r.published);
}
function renderRoute(){
  const field=$('view').value,existing=field==='existing';
  $('listView').textContent=$('view').selectedOptions[0].textContent;
  const counts=existing?{existing:0}:{kept:0,protected:0,removed:0};
  const shown=viewRecords();
  for(const r of shown)counts[r[field]]++;
  $('counts').replaceChildren(...Object.entries(counts).map(([k,n])=>{
    const div=node('div',k==='existing'?'Served':k[0].toUpperCase()+k.slice(1),k);div.prepend(node('strong',n));return div;
  }));
  for(const o of $('filter').options)o.disabled=!!o.value&&(existing||(o.value==='Manual'&&field!=='final'));
  if($('filter').selectedOptions[0]?.disabled)$('filter').value='';
  $('summary').textContent=shown.length+' directional records on Route '+route+'. Map totals count unique stop IDs.'+(field==='final'?' '+activeEdits.size+' manual edits in this scenario.':'');
  drawList();
}
function drawList(){
  const field=$('view').value;
  const query=$('search').value.toLowerCase(),filter=$('filter').value.toLowerCase();
  const visible=viewRecords().filter(r=>(!filter||(filter==='manual'?r.manual:r[field]===filter))&&(r.id+' '+r.name).toLowerCase().includes(query));
  $('list').replaceChildren(...visible.map(r=>{
    const b=node('button','','row'),name=node('span',r.name);
    name.append(node('em',r.direction+' · #'+r.id+' · '+r.total.toFixed(1)+' weekday boardings + alightings'+(field==='algorithm'&&r.algorithm!==r.published?' · Changed':'')+(field==='final'&&r.manual?' · Manual':'')));
    b.append(name,node('span',field==='existing'?'Served':r[field],'badge '+r[field]),node('span','›'));b.onclick=()=>edit(r);
    const record=node('div','','record'),locate=node('button','Map','findStop');
    locate.setAttribute('aria-label','Locate '+r.id+' on map');
    locate.onclick=()=>planMap.locate(r.id);record.append(b,locate);return record;
  }));
  if(!visible.length)$('list').textContent='No matching stops.';
}
let planMap,byRoute=new Map(),byId=new Map(),undoStack=[];
let loadingNetwork=null;
async function loadScope(s,id){
  const data=await load(id);
  if(s.route==='all'){
    if(!loadingNetwork){
      const pending=Object.keys(network.routes);
      async function next(){
        while(pending.length)await load(pending.shift());
      }
      loadingNetwork=Promise.all(Array.from({length:6},next)).catch(err=>{loadingNetwork=null;throw err});
    }
    message('Loading shared stops across all routes…');
    await loadingNetwork;
  }
  return data;
}
function refreshRecords(){
  byRoute=new Map();byId=new Map();
  for(const id of state.route==='all'?Object.keys(network.routes):[route]){
    const records=cache.get(id).map((raw,i)=>{
      const r={...raw,i,existing:'existing',published:raw.algorithm,publishedReason:raw.reason,publishedRail:raw.rail,...results?.[id]?.[i]};
      r.express=express.edges.filter(edge=>edge.route===id&&edge.direction===r.direction&&(edge.start===r.id||edge.end===r.id));
      const e=activeEdits.get(key(r));
      r.manual=e?.manual||null;r.note=e?.note||'';
      r.final=finalOf(r,r.manual);
      if(!byId.has(r.id))byId.set(r.id,[]);
      byId.get(r.id).push(r);
      return r;
    });
    byRoute.set(id,records);
  }
  rows=byRoute.get(route);
  $('undo').disabled=!undoStack.length;
  planMap?.update({route,byId,computed:!!results,all:state.route==='all',street:network.routes[route].street.trim()});
}
function partner(r){
  const records=byRoute.get(r.route);
  return results?records[r.partner??-1]:records.find(x=>x.group===r.group&&x.i!==r.i);
}
function targets(){
  const all=byId.get(selected.id);
  switch($('targets').value){
    case 'pair':return [selected,partner(selected)];
    case 'route':return all.filter(x=>x.route===selected.route);
    case 'shared':return all;
    default:return [selected];
  }
}
function review(){
  const manual=$('decision').value,affected=targets(),changed=new Set(affected.map(key));
  const after=r=>changed.has(key(r))?finalOf(r,manual):r.final;
  const warnings=new Set(),details=[];
  function gap(r){
    const records=byRoute.get(r.route);
    let feet=0;
    for(const step of [-1,1]){
      let i=r.i;
      do{
        const d=step<0?records[i].previousFt:records[i].nextFt;
        i+=step;
        if(!Number.isFinite(d)||records[i]?.direction!==r.direction)return null;
        feet+=d;
      }while(after(records[i])==='removed');
    }
    return feet;
  }
  for(const r of affected){
    const label=r.route+' '+r.direction+' #'+r.id;
    if(after(r)==='removed'){
      if(r.algorithm==='protected'){
        warnings.add(label+' overrides protection · '+r.reason.toLowerCase().replaceAll('_',' '));
        if(r.rail)warnings.add('Rail connection · '+r.rail);
      }
      if(r.interlined)warnings.add('Check shared service with '+r.interlined+'.');
      const cap=(results?state.settings:base)[network.routes[r.route].type+'-max'];
      const distance=gap(r);
      if(distance==null)warnings.add(label+' has no remaining neighbor on one side. Check terminal service.');
      else{
        const text=label+' · '+Math.round(distance).toLocaleString()+' ft gap';
        if(distance>cap+.001)warnings.add(text+' exceeds the '+cap.toLocaleString()+' ft limit.');
        else details.push(text+' after removal.');
      }
      if(byId.get(r.id).every(x=>after(x)==='removed')){
        warnings.add(state.route==='all'?'No route would serve stop '+r.id+'.':'No service would remain at '+r.id+' on this route. Other routes are outside this run.');
      }
    }
    const pair=partner(r);
    if(pair&&(after(r)==='removed')!==(after(pair)==='removed'))warnings.add('Only one side of the pair on Route '+r.route+' would retain service.');
  }
  if(affected.length>1)details.unshift('Applies to '+affected.map(x=>x.route+' '+x.direction+' #'+x.id).join(', ')+'. One note applies to all selected records.');
  return {warnings:[...warnings],details};
}
function warn(){
  const {warnings,details}=review();
  $('warning').textContent=[...details,...warnings].join('\n');
}
function edit(r){
  if(worker){message('Finish or cancel the optimization before editing stops.',true);return}
  selected=r;$('identity').textContent='ROUTE '+r.route+' · '+r.direction+' · #'+r.id;
  $('stop').textContent=r.name;
  $('reason').textContent='Sherman defaults · '+r.published+'\n'+(results?'Your settings':'Before edits')+' · '+r.algorithm+'\nWith manual edits · '+r.final+'\nEdits affect only your final view.';
  if(r.express.length)$('reason').textContent+='\nExpress segment endpoint · '+r.express.map(x=>x.start+' → '+x.end).join(', ');
  const menu=$('targets'),all=byId.get(r.id),pair=partner(r);
  menu.replaceChildren(new Option('This direction only','one'));
  if(pair)menu.add(new Option('Both sides on '+r.route+' · includes #'+pair.id,'pair'));
  if(all.filter(x=>x.route===r.route).length>1)menu.add(new Option('All directions at this ID on '+r.route,'route'));
  if(new Set(all.map(x=>x.route)).size>1)menu.add(new Option('All routes at #'+r.id+' ('+all.length+' records)','shared'));
  $('decision').value=r.manual||'reset';$('note').value=r.note;warn();$('edit').showModal();
}
function eventFor(r,manual,note){
  return {route:r.route,direction:r.direction,id:r.id,manual,note,at:new Date().toISOString()};
}
function applyEdit(){
  const affected=targets(),manual=$('decision').value;
  const {warnings}=review();
  if(manual!=='reset'&&warnings.length&&!confirm(warnings.join('\n')+'\n\nApply this edit anyway?'))return;
  undoStack.push(affected.map(r=>eventFor(r,r.manual||'reset',r.note)));
  for(const r of affected)state.history.push(eventFor(r,manual,$('note').value));
  dirty=true;$('edit').close();$('view').value='final';draw();stand();
}
function undo(){
  if(!undoStack.length)return;
  for(const e of undoStack.pop())state.history.push(eventFor(e,e.manual,e.note));
  dirty=true;$('view').value='final';draw();stand();
  message('Last edit undone. The scenario history retains the original edit and its reversal.');
}
async function show(s,id){
  const data=await loadScope(s,id);
  if(s.history!==state?.history){undoStack=[];$('view').value='final';$('changes').checked=false;$('coverage').value='route'}
  state=s;route=id;rows=data;
  $('name').value=s.name;$('scope').value=s.route==='all'?'all':'single';$('route').value=id;
  for(const k in base)$(k).value=s.settings[k];
  $('search').value='';$('filter').value='';stand();draw();
}
// Presentation only. The versioned parameter keys and settings file stay unchanged.
const guidance={
  'barrier-max-ft':['Maximum eligible barrier gap','A gap in the original route must exceed its local or express threshold and be no longer than this limit. Longer gaps cannot excuse a removal. The default is one mile. Zero disables barrier exceptions.'],
  'protect-express':['Protect express endpoints','Keep the stops at both ends of scheduled express runs over one mile. The check uses weekday GTFS stop sequences on CTA Express routes and J14. Protection includes matched pairs and stays separate from the gap limit.'],
  'express-barriers':['Allow barrier exceptions on express routes','On allows shorter original gaps to qualify within the configured range. Off disables this exception anywhere on an Express route or J14. Endpoint protection works independently.'], 
  'local-min':['Local removal trigger','A local stop can be considered for removal when a remaining stop in the same direction is this close, after tolerance. One side of a pair can qualify both. A larger distance puts more stops up for review.'],
  'local-max':['Local gap after removal','The longest new gap allowed between remaining local stops. For example, removing a stop between two 800 ft gaps creates a 1,600 ft gap, above the 1,500 ft default. Existing oversized gaps have a limited exception.'],
  'rapid-min':['Express removal trigger','For X routes and J14, this is how close a remaining same-direction neighbor must be to trigger review. At the default 5% tolerance, 1,056 ft becomes 1,108.8 ft. Other safeguards still apply.'],
  'rapid-max':['Express gap after removal','The longest new gap allowed between remaining stops on X routes and J14. A larger limit permits wider spacing. Existing oversized gaps have a limited exception.'],
  'local-barrier-ft':['Local barrier gap threshold','Only gaps longer than this between consecutive original stops in the same direction qualify. A removal next to one may exceed the maximum gap if the other checks pass. A 1,747 ft original gap qualifies at 1,500 ft even with a 2,000 ft maximum. Merged gaps never qualify.'],
  'rapid-barrier-ft':['Express barrier gap threshold','The same test for X routes and J14. Only original gaps strictly above this distance can allow a removal over the express maximum. A gap created by removing stops can never trigger the exception.'],
  'tolerance':['Extra trigger distance','Adds a percentage to both removal triggers. For example, 5% raises the local trigger from 660 to 693 ft. It leaves both maximum gaps unchanged. Set to 0 for the exact trigger distances.'],
  'asym-ft':['One-sided removal distance','One side of an opposite-direction pair may be removed on its own if its nearest remaining stop in that direction is protected and within this distance. Ridership, gap and shared-route checks still apply.'],
  'protect-pct':['Busiest stops to protect','Ranks locations on each route by average weekday boardings plus alightings. Opposite-direction pairs count together. The busiest 15% qualify by default if they also meet the daily minimum. Ties at the cutoff qualify.'],
  'min-protect-riders':['Minimum activity for protection','A top-ranked location needs at least this many weekday boardings plus alightings on average for ridership protection. At 10, six boardings and four alightings qualify. Transfer and terminal protections are independent.'],
  'neighbor-logic-pct':['Share checked against neighbors','Counts from the busiest location down, including protected locations in the percentage. With the defaults, the top 15% usually qualify for protection, the next 35% face the neighbor test, and the bottom 50% skip it.'],
  'ratio':['Neighbor comparison factor','Multiplies the busier original neighbor’s activity. At 1×, only a stop busier than both neighbors fails this comparison. At 0.8×, a busier neighbor with 100 daily boardings plus alightings sets the passing limit at 80.'],
  'low-volume':['Low-ridership exemption','Stops with fewer than this many average daily boardings and alightings combined automatically pass the neighbor ridership test, even if they are busier than both neighboring stops. All other protections and spacing requirements remain in effect. Set to 0 to disable.'],
  'transfer-radius':['Bus transfer radius','Protects a location when a qualifying stop on another bus route is within this straight-line distance. Routes sharing the same main street or an overlapping section are handled separately.'],
  'rail-radius-m':['Rail station radius','For each CTA or Metra station, protect the nearest stop per route and direction within this straight-line distance. Western & Blue Line is about 165 m from its station point. Zero turns off distance matching. Name protections remain.'],
  'max-dist':['Opposite stop pairing','The farthest apart two opposite-direction stops can be to count as one location. They must also have compatible names and be each other’s nearest eligible match. Pairing affects combined ridership and shared protection.']
};
let opened=null;
function dismissHelp(){
  if(!opened)return;
  opened.tip.hidden=true;
  opened.button.setAttribute('aria-expanded','false');
  opened=null;
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')dismissHelp()});
document.addEventListener('pointerdown',e=>{if(opened&&!opened.wrap.contains(e.target))dismissHelp()});
function settingRow(k,f){
  const row=node('div','','standard');
  const label=node('label',f.label);
  label.htmlFor=k;
  const input=f.toggle?node('select'):Object.assign(node('input',''),{id:k,type:'number',min:f.min,max:f.max,step:'any'});
  if(f.toggle){input.id=k;input.add(new Option('On','1'));input.add(new Option('Off','0'))}
  const wrap=node('div','','help-wrap');
  const button=node('button','i','info');
  button.type='button';
  button.setAttribute('aria-label','About '+f.label);
  button.setAttribute('aria-expanded','false');
  const tip=node('div','','explanation');
  tip.id=k+'-help';tip.hidden=true;
  tip.append(node('b',f.label),node('div',guidance[k][1]),node('span','Sherman default · '+(f.toggle?'On':f.default.toLocaleString('en-US')+' '+f.unit)));
  button.setAttribute('aria-controls',tip.id);
  button.setAttribute('aria-describedby',tip.id);
  input.setAttribute('aria-describedby',tip.id);
  const show=()=>{
    if(opened?.button===button)return;
    dismissHelp();
    opened={button,wrap,tip,pinned:false};
    tip.hidden=false;
    button.setAttribute('aria-expanded','true');
    const rect=button.getBoundingClientRect();
    tip.classList.toggle('above',innerHeight-rect.bottom<tip.offsetHeight+16&&rect.top>innerHeight-rect.bottom);
  };
  button.onpointerenter=e=>{if(e.pointerType==='mouse')show()};
  button.onfocus=()=>{if(button.matches(':focus-visible'))show()};
  button.onclick=()=>{
    if(opened?.button===button&&opened.pinned){dismissHelp();return}
    show();opened.pinned=true;
  };
  wrap.onpointerleave=()=>{if(opened?.button===button&&!opened.pinned&&!button.matches(':focus-visible'))dismissHelp()};
  button.onblur=()=>{if(opened?.button===button)dismissHelp()};
  wrap.append(button,tip);
  row.append(label,wrap,input,node('em',f.unit));
  return row;
}

async function init(){
  [spec,network,express]=await Promise.all([get('settings.json'),get('network/manifest.json'),get('express.json')]);
  if(network.dataset!==spec.dataset||network.algorithm!==spec.algorithm)throw Error('Network version mismatch');
  base=Object.fromEntries(Object.entries(spec.fields).map(([k,f])=>[k,f.default]));
  for(const id of Object.keys(network.routes).sort((a,b)=>a.localeCompare(b,'en',{numeric:true})))$('route').add(new Option(id,id));
  $('fields').append(node('p','Hover, focus or tap ⓘ for examples and defaults.','help-intro'));
  const groups=new Map();
  for(const [k,f] of Object.entries(spec.fields)){
    if(!groups.has(f.group)){
      const d=node('details','');d.open=!groups.size;d.append(node('summary',f.group));groups.set(f.group,d);$('fields').append(d);
    }
    f.label=guidance[k][0];
    if(k==='local-barrier-ft'){
      groups.get(f.group).append(node('p','Barrier thresholds flag possible obstacles by distance alone. They use the original stop layout once. New gaps never qualify, even after multiple removals.','help-intro'));
    }
    groups.get(f.group).append(settingRow(k,f));
  }
  $('version').textContent=network.algorithm+' · '+network.dataset+' · 10,755 stop IDs';
  $('run').onclick=run;$('csv').onclick=exportResults;
  await show(fresh(),'50');$('app').hidden=false;
  planMap=createPlanMap(edit,renderRoute);refreshRecords();
  $('app').oninput=e=>{if(e.target.type==='number'||spec.fields[e.target.id]?.toggle||e.target.id==='name'){dirty=true;stand()}};
  $('defaults').onclick=()=>{for(const k in base)$(k).value=base[k];dirty=true;stand()};
  $('reset').onclick=async()=>{if(!dirty||confirm('Discard this draft and restore Sherman defaults?')){cancel();await show(fresh(),'50');dirty=false}};
  $('route').onchange=$('scope').onchange=async()=>{
    const id=$('route').value,scope=$('scope').value==='all'?'all':id;
    if(scope!=='all'&&state.history.some(e=>e.route!==scope)){
      $('route').value=route;$('scope').value=state.route==='all'?'all':'single';message('Select all routes to keep your edits when switching routes.',true);return;
    }
    $('app').inert=true;
    try{await show({...state,route:scope},id);dirty=true}catch(e){$('route').value=route;$('scope').value=state.route==='all'?'all':'single';message(e.message,true)}finally{$('app').inert=false}
  };
  $('search').oninput=$('filter').onchange=()=>{drawList();$('list').scrollTop=0};
  $('targets').onchange=$('decision').onchange=warn;
  $('cancel').onclick=()=>$('edit').close();
  $('apply').onclick=applyEdit;$('undo').onclick=undo;
  $('open').onclick=()=>$('file').click();
  $('file').onchange=async()=>{
    const file=$('file').files[0];$('file').value='';if(!file)return;
    $('app').inert=true;
    try{
      const s=JSON.parse(await file.text());
      const added=['protect-express','express-barriers','barrier-max-ft'];
      if(s?.algorithm==='sherman-rail-1')added.push('local-barrier-ft','rapid-barrier-ft');
      const legacy=['sherman-rail-1','sherman-barrier-2'].includes(s?.algorithm)&&s.settings&&
        sameKeys(s.settings,Object.fromEntries(Object.entries(base).filter(([k])=>!added.includes(k))));
      if(legacy){
        s.algorithm=spec.algorithm;
        s.settings={...base,...s.settings};
      }
      await validate(s);
      if(dirty&&!confirm('Replace your unsaved draft?'))return;
      await loadScope(s,s.route==='all'?'50':s.route);cancel();await show(s,s.route==='all'?(s.history.at(-1)?.route||'50'):s.route);dirty=false;
      if(legacy)message('Older scenario loaded. New settings use the Sherman defaults for original gaps and express endpoints. Run again to see updated decisions.');
    }catch(e){message('Import failed. '+e.message,true)}finally{$('app').inert=false}
  };
  $('save').onclick=async()=>{
    try{
      stand();await validate(state);
      const a=node('a','');a.href=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:'application/json'}));a.download='scenario.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);dirty=false;
    }catch(e){message(e.message,true)}
  };
  window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=true}};
}
init().catch(e=>message(e.message,true));
