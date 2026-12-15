import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {optimize} from '../map/scenarios/engine.mjs';
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url)));
const settings=read('damen_barrier.json').settings;
function trial(gaps,threshold=1500){
  let m=0;
  const rows=[0,...gaps].map((gap,i)=>({
    id:String(i),name:'Stop '+i,direction:'North',total:1,order:i,
    m:m+=gap*0.3048,rail:[],inter:[],transfers:{},named:false
  }));
  return optimize(rows,{rows,runs:[],pairs:[]},'local',{...settings,'local-barrier-ft':threshold,'protect-pct':0,'neighbor-logic-pct':0});
}
const removed=out=>out.filter(r=>r.algorithm==='removed').length;
// A first removal can create a 1,600 ft gap. The second would make 2,400 ft.
assert.equal(removed(trial([800,800,800])),1);
// The original 1,700 ft gap can supply the exception once, never from both ends.
assert.equal(removed(trial([500,1700,500])),1);
assert.equal(removed(trial([1500,600])),0);
assert.equal(removed(trial([1501,600])),1);
assert.equal(removed(trial([1501,600],1600)),0);
const data=read('../map/scenarios/network/50.json'),geo=read('../map/scenarios/geometry/50.json');
for(const [threshold,n] of [[1500,77],[2000,75]]){
  const out=optimize(data,geo,'local',{...settings,'local-barrier-ft':threshold});
  assert.equal(removed(out),n);
  for(const id of ['8897','8883'])assert.equal(out.find(r=>r.id===id).algorithm,n===77?'removed':'kept');
  assert.equal(out.find(r=>r.id==='8897').usedBarrier,n===77);
  assert.equal(out.find(r=>r.id==='8883').usedBarrier,false);
}
console.log('Original, merged, boundary, repeat-use and Damen tests passed');
