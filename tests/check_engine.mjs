import {gunzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {optimize,expressContext} from '../map/scenarios/engine.mjs';
import assert from 'node:assert/strict';
const read=name=>JSON.parse(readFileSync(new URL('../map/scenarios/'+name+'.json',import.meta.url)));
const spec=read('settings'),network=read('network/manifest');
const custom=JSON.parse(gunzipSync(readFileSync(new URL('engine_expected.json.gz',import.meta.url))));
assert.deepEqual(custom.settings,JSON.parse(readFileSync(new URL('engine_example.json',import.meta.url))).settings);
for(const reference of [null,custom]){
const settings=reference?.settings??Object.fromEntries(Object.entries(spec.fields).map(([k,v])=>[k,v.default]));
let count=0,wrong=0;
for(const [id,route] of Object.entries(network.routes)){
  const rows=read('network/'+id),geo=read('geometry/'+id);
  const results=optimize(rows.map(({name,total,id,direction})=>({name,total,id,direction})),geo,route.type,settings,spec.fixed['beam-width'],expressContext(read('express'),id));
  assert.equal(results.length,route.count);
  results.forEach((r,i)=>{
    const expected=reference?reference.decisions[[id,r.direction,r.id].join('|')]:rows[i].algorithm;
    if(r.algorithm!==expected){
      if(wrong++<15)console.log(id,r.id,r.direction,expected,r.algorithm,r.reason,rows[i].reason);
    }
    count++;
  });
}
console.log({count,wrong});assert.equal(count,14639);assert.equal(wrong,0);
}
