// Exercise panel callbacks without a browser. Run from the repository root.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html=fs.readFileSync('map/index.html','utf8');
const data=JSON.parse(html.match(/<script[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/)[1]).jsHooks.render[0].data;
const nodes=[];
function node(tag) {
  const n={tag,style:{},children:[],appendChild(child){this.children.push(child);this.firstChild=this.children[0]},setAttribute(){}};
  nodes.push(n);
  return n;
}
const groups=[];
const map={active:new Set(),layerManager:{getLayerGroup:n=>n},addLayer(l){this.active.add(l)},removeLayer(l){this.active.delete(l)},hasLayer(l){return this.active.has(l)},closePopup(){},on(name,cb){this.clear=cb}};
const L={
  control:()=>({addTo(){}}),DomUtil:{create:node},DomEvent:{disableClickPropagation(){},disableScrollPropagation(){},on(){}},
  canvas:()=>({}),circleMarker:(xy,opts)=>({opts,bindPopup(p){this.popup=p;return this},addTo(g){g.addLayer(this)}}),
  layerGroup:()=>{const g={items:new Set(),addLayer(l){this.items.add(l)},removeLayer(l){this.items.delete(l)},clearLayers(){this.items.clear()},getLayers(){return [...this.items]},addTo(){return this}};groups.push(g);return g}
};
const panel=Function('L','document','return ('+fs.readFileSync('mapping/panel.js','utf8')+')')(L,{createElement:node});
panel.call({getMap:()=>map},null,null,data);
function row(text,index=0){
 return nodes.filter(n=>n.tag==='label'&&n.children[1].textContent===text)[index];
}
function toggle(text,on=true,index=0){
 const input=row(text,index).firstChild;
 input.checked=on;input.onchange();
}
const drawn=groups[0];
toggle('Protected');
assert.equal(drawn.items.size,3429);
assert(row('All Retained Stops').firstChild.indeterminate);
toggle('Kept');
assert.equal(drawn.items.size,7221);
assert(row('All Retained Stops').firstChild.checked);
toggle('Protected',false);
assert.equal(drawn.items.size,3792);
toggle('All Retained Stops',false);
assert.equal(drawn.items.size,0);
toggle('Reduced Service');
assert(row('All Affected Stops').firstChild.indeterminate);
assert.equal(drawn.items.size,333);
const text=n=>[n.textContent,...n.children.map(text)].join(' ');
const example=drawn.getLayers().map(m=>text(m.popup())).find(t=>t.includes('Stop 4804'));
assert.match(example,/50 · South · removed/);
assert.match(example,/92 · West · kept/);
toggle('All Affected Stops');
assert.equal(drawn.items.size,3534);
toggle('All Retained Stops');
assert.equal(drawn.items.size,10755);
map.clear();
toggle('50 Damen');
assert.equal(drawn.items.size,169);
assert.equal(drawn.getLayers().filter(m=>m.opts.fillColor==='#cf393c').length,63);
const cards=drawn.getLayers().map(m=>text(m.popup()));
assert.match(cards.find(t=>t.includes('Stop 4788')),/Removing a nearby stop/);
const paulina=cards.find(t=>t.includes('Stop 4789'));
assert.match(paulina,/One direction met the trigger/);
assert.match(paulina,/597.8 ft · triggered/);
assert.match(paulina,/732.5 ft · outside/);
const potomac=drawn.getLayers().map(m=>text(m.popup())).find(t=>t.includes('Stop 8925'));
assert.match(potomac,/64 of 91/);
assert.match(potomac,/32.7/);
assert.match(potomac,/1,531.4 ft · over cap/);
assert.match(potomac,/8853/);
toggle('50 Damen - Kept');
assert(map.active.has('50 Damen - Kept'));
toggle('50 Damen · Removed');
assert.equal(groups[1].getLayers()[0].items.size,12);
map.clear();
assert.equal(map.active.size+drawn.items.size+groups[1].items.size,0);
console.log('Panel callbacks, Foster corridor, layer totals and clear passed');

const nik=groups[2];
toggle('Fully Removed',true,1);
assert.equal(nik.items.size,4272);
assert(row('All Affected Stops',1).firstChild.indeterminate);
toggle('All Affected Stops',true,1);
assert.equal(nik.items.size,4407);
toggle('All Retained Stops',true,1);
assert.equal(nik.items.size,10456);
toggle('Needs Review');
assert.equal(nik.items.size,10505);
assert.match(text(row('All Kept Stops')),/6,233/);
assert.match(text(row('Reduced Service Stops')),/34/);
assert.match(text(row('50 Damen · Removed')),/12 7.0%/);
assert.match(text(row('All Affected Stops')),/3,534 32.9%/);
toggle('Kept');
map.clear();
assert(!buttonsPresent());
function buttonsPresent(){return nodes.some(n=>n.type==='checkbox'&&(n.checked||n.indeterminate))}
assert.equal(nik.items.size,0);
console.log('Summary counts, percentages, independent filters, mixed states and reset passed');
