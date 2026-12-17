function(el, x, data) {
  const map = this.getMap();
  const colors = {kept:'#128353', protected:'#1663bf', removed:'#cf393c', reduced:'#ffd239', review:'#8655ba'};
  const control = L.control({position:'topright'});
  const box = L.DomUtil.create('div','cta-panel');
  control.onAdd = () => box;
  control.addTo(map);
  L.DomEvent.disableClickPropagation(box);
  L.DomEvent.disableScrollPropagation(box);
  const make = (parent, tag, text='', cls='') => {
    const item = document.createElement(tag);
    item.className = cls;
    item.textContent = text;
    parent.appendChild(item);
    return item;
  };
  const title = make(box,'button','Stop comparisons','cta-title');
  const body = make(box,'div','','cta-body');
  title.setAttribute('aria-expanded','true');
  title.onclick = () => {
    body.hidden = !body.hidden;
    title.setAttribute('aria-expanded',String(!body.hidden));
  };

  const studio=make(body,'a','Plan a scenario  ↗'); studio.href='scenarios/'; studio.target='_blank'; studio.rel='noopener'; studio.className='cta-studio';
  function section(name, n) {
    const group = make(body,'details');
    const head = make(group,'summary',name);
    make(head,'small',n);

    return group;
  }
  const sherman = section('Sherman Algorithm',data.routes.length+' routes');
  const hunder = section('Hunder Algorithm','');
  const cta = section('CTA Route 50 Consolidation','');
  sherman.open = true;
  const chosen = new Set();
  const active = new Set();
  const buttons = [];
  const dot = (parent,key) => {
    const d = make(parent,'i','','cta-dot');
    d.style.backgroundColor = colors[key];
  };
  function check(parent,label,change,keys=[]) {
    const line = make(parent,'label');
    const input = make(line,'input');
    input.type='checkbox';
    buttons.push(input);
    input.onchange = () => change(input.checked);
    make(line,'span',label);
    keys.forEach(k=>dot(line,k));
    return line;
  }
  function search(parent,hint) {
    const input = make(parent,'input','','cta-filter');
    input.type = 'search';
    input.placeholder = hint;
    input.setAttribute('aria-label',hint);
    const list = make(parent,'div','','cta-routes');
    input.oninput = () => {
      const q = input.value.trim().toLowerCase();
      for (const row of list.children) row.hidden = !row.textContent.toLowerCase().includes(q);
    };
    return list;
  }
  // Avoid map keyboard shortcuts while searching for a route.
  L.DomEvent.on(box, 'keydown', L.DomEvent.stopPropagation);
  const renderer = L.canvas({padding:0.3});
  const drawn = L.layerGroup().addTo(map);
  const actual = L.layerGroup().addTo(map);
  function marker(layer,row,state,popup) {
    L.circleMarker([row.lat,row.lon],{
      renderer, radius:5.5, weight:1.5, color:state==='reduced'?'#735500':'#fff',
      fillColor:colors[state],fillOpacity:0.95,opacity:1
    }).bindPopup(popup,{maxHeight:Math.min(415,(globalThis.innerHeight||750)*0.55),maxWidth:310}).addTo(layer);
  }
  const explanation = {
    KEPT_HIGHER_THAN_BOTH_ORIGINAL_NEIGHBORS:'Ridership exceeds both original neighbors in at least one required comparison.',
    KEPT_ORIGINAL_SPACING_OK:'No member of this location was within the original spacing trigger.',
    KEPT_AFTER_NEIGHBOR_REMOVAL:'Originally within the trigger. Removing a nearby stop resolved the short spacing.',
    KEPT_OPPOSITE_SIDE:'Only the opposite direction was removed.',
    REMOVED_GROUP_TRIGGER:'One direction met the trigger. Both resulting gaps fit the limit.',
    KEPT_NEEDED_FOR_SPACING:'Removing this location would exceed the gap limit in at least one direction.',
    KEPT_LAST_INTERLINE_TRANSFER:'This stop preserves a transfer along a shared segment.',
    REMOVED_REDUNDANT:'The spacing and ridership tests allow removal.',
    REMOVED_ASYMMETRIC:'Single-direction removal beside a protected stop.'
  };
  const number = n => Number(n).toLocaleString('en-US',{maximumFractionDigits:1});
  const feet = n => number(n)+' ft';
  function fact(parent,label,value) {
    const row=make(parent,'section','','cta-fact');
    make(row,'span',label);
    make(row,'b',value);
  }
  function context(parent,r) {
    if (r.total==null) return;
    make(parent,'small','Average weekday activity · 2025','cta-subtitle');
    fact(parent,'Boardings / alightings',number(r.board)+' / '+number(r.alight));
    fact(parent,'Stop total',number(r.total));
    if (!r.rank) return;
    if (r.peers) fact(parent,'Combined location',number(r.combined));
    fact(parent,'Location rank',r.rank+' of '+r.count);
    const paired=r.mode==='PAIRED_COMBINED_STATIC';
    const automatic=r.mode==='BOTTOM_50_AUTO_PASS';
    const tier=r.status==='protected' ? 'Protected · exempt' :
      automatic ? 'Bottom 50% · auto-pass' :
      (r.rank<=Math.ceil(r.count*.15)?'Upper tier':'Middle 35%')+' · '+(r.eligible==='Yes'?'pass':'fail');
    fact(parent,'Ridership test',tier);
    const info=make(parent,'details','','cta-neighbors');
    make(info,'summary','Neighbor activity and spacing');
    info.open=['KEPT_NEEDED_FOR_SPACING','KEPT_AFTER_NEIGHBOR_REMOVAL','REMOVED_GROUP_TRIGGER'].includes(r.reason)||r.eligible==='No';
    make(info,'small','Original neighbors · '+(paired?'combined activity':'directional activity'),'cta-subtitle');
    for (const [name,total,dist] of r.neighbors) if (name) fact(info,name,number(total)+' · '+feet(dist));
    if (r.walk!=null) {
      make(info,'small','When the optimizer removed this stop','cta-subtitle');
      const showTrigger=(direction,distance,gap)=>{
        if (distance==null) return;
        fact(info,direction+' nearest',feet(distance)+(distance<=r.trigger?' · triggered':' · outside'));
        if (gap!=null) fact(info,direction+' resulting gap',feet(gap));
      };
      showTrigger(r.direction,r.walk,r.atRemoval);
      for (const [,direction,,,distance,gap] of r.peers||[]) showTrigger(direction,distance,gap);
    }
    if (r.mode==='DIRECTIONAL_SOLO_ADJACENCY_STATIC') make(info,'small','Each direction must pass separately.');
    make(info,'small','Final retained stops · '+r.direction,'cta-subtitle');
    for (const [name,gap] of r.gaps) if (name) fact(info,name,feet(gap));
    const showGap=(label,a,b)=>{
      if (a==null || b==null) return;
      const note = a+b>r.cap ? ' · over cap' : '';
      fact(info,label,feet(a+b)+note);
    };
    showGap(r.direction+' gap without stop',r.gaps[0][1],r.gaps[1][1]);
    for (const [id,d,a,b] of r.peers||[]) {
      if (a==null || b==null) continue;
      fact(info,d+' #'+id+' nearest',feet(Math.min(a,b)));
      showGap(d+' gap without stop',a,b);
    }
    fact(info,'Trigger / gap cap',feet(r.trigger)+' / '+feet(r.cap));
  }
  function popup(place,heading) {
    const panel = document.createElement('div');
    panel.className = 'cta-card';
    make(panel,'small',heading+' · Stop '+place.id);
    make(panel,'strong',place.rows[0].name);
    for (const r of place.rows) {
      const line = make(panel,'div');
      dot(line,r.status);
      make(line,'b',r.route+' · '+r.direction+' · '+r.status);
      if (r.reason) make(line,'small',explanation[r.reason] || r.reason.replaceAll('_',' ').toLowerCase());
      if (r.rail) make(line,'small','Rail station proximity · '+r.rail+' · straight-line distance');
      context(line,r);
      if (r.walk!=null) make(line,'small','Nearest stop at removal: '+feet(r.walk));
      if (r.flags) make(line,'small',String(r.flags).replaceAll('_',' '));
    }
    return panel;
  }
  function paint() {
    drawn.clearLayers();
    if (!active.size && !chosen.size) return;
    for (const place of data.places) {
      const category = place.status;
      const global = active.has(category);
      const rows = global ? place.rows : place.rows.filter(r=>chosen.has(r.route));
      if (!rows.length) continue;
      const states = new Set(rows.map(r=>r.status));
      const state = global ? place.status :
        states.has('removed') ? (states.size>1?'reduced':'removed') :
        states.has('protected') ? 'protected':'kept';
      marker(drawn,rows[0],state,()=>popup(place,'Sherman'+(place.status==='reduced'?' · Reduced service':'')));
    }
  }
  const format = n => n.toLocaleString('en-US');
  function figures(line,count,total) {
    make(line,'b',format(count),'cta-num');
    make(line,'small',(100*count/total).toFixed(1)+'%','cta-rate');
  }
  function totalLine(parent,label,total) {
    const line=make(parent,'div','','cta-total');
    make(line,'span',label);
    figures(line,total,total);
  }
  function summaryFilters(parent,records,selection,render,hasProtection) {
    const total=records.length;
    const labels={kept:'Kept',protected:'Protected',removed:'Fully Removed',reduced:'Reduced Service',review:'Needs Review'};
    const counts={kept:0,protected:0,removed:0,reduced:0,review:0};
    for (const record of records) counts[record.status]++;
    const block=make(parent,'div','','cta-stats');
    function family(title,keys) {
      const children=[];
      const head=check(block,title,on=>{
        for (const [key,input] of children) {
          input.checked=on;
          if(on) selection.add(key); else selection.delete(key);
        }
        sync(); render();
      });
      head.className='cta-parent';
      figures(head,keys.reduce((n,k)=>n+counts[k],0),total);
      function sync(){
        const n=children.filter(([,input])=>input.checked).length;
        head.firstChild.checked=n===keys.length;
        head.firstChild.indeterminate=n>0 && n<keys.length;
      }
      for(const key of keys){
        const row=check(block,labels[key],on=>{
          if(on) selection.add(key); else selection.delete(key);
          sync(); render();
        },[key]);
        row.className='cta-child';
        children.push([key,row.firstChild]);
        figures(row,counts[key],total);
      }
    }
    family('All Retained Stops',hasProtection?['kept','protected']:['kept']);
    family('All Affected Stops',['removed','reduced']);
    if(counts.review){
      const row=check(block,'Needs Review',on=>{
        if(on) selection.add('review'); else selection.delete('review');
        render();
      },['review']);
      row.className='cta-parent';
      figures(row,counts.review,total);
    }
    totalLine(block,'Unique stop IDs',total);
  }
  if (data.full) summaryFilters(sherman,data.places,active,paint,true);
  const routes = search(sherman,'Find a route by number or name');
  for (const [id,name] of data.routes) {
    check(routes,(id+' '+name).trim(),on=>{on?chosen.add(id):chosen.delete(id);paint();});
  }
  const nik=data.comparison;
  const selectedHunder=new Set();
  const comparison=L.layerGroup().addTo(map);
  function originalPopup(r){
    const card=make(document.createElement('div'),'div','','cta-card');
    make(card,'small','Hunder · Stop '+r.id);
    make(card,'strong',r.name);
    if(r.kept.length) make(card,'div','Kept on '+r.kept.join(', '));
    if(r.removed.length) make(card,'div','Removed on '+r.removed.join(', '));
    if(r.status==='review') make(card,'small','Both outcomes listed for '+r.kept.filter(k=>r.removed.includes(k)).join(', ')+'. Excluded from retained and affected totals.');
    if(r.status==='reduced') make(card,'small',r.explicit?'Listed in the original reduced-service layer.':'Inferred from different routes at this stop.');
    return card;
  }
  function renderHunder(){
    comparison.clearLayers();
    for(const r of nik.stops){
      if(selectedHunder.has(r.status)) marker(comparison,r,r.status,()=>originalPopup(r));
    }
  }
  summaryFilters(hunder,nik.stops,selectedHunder,renderHunder,false);
  make(hunder,'p','Review means the same route has both outcomes. Reduced service includes mixed decisions across distinct routes.','cta-note');
  const source=make(hunder,'details','','cta-source');
  make(source,'summary','Original Hunder layers');
  make(source,'p','Original layer counts overlap. Each row shows unique stop IDs in that layer.','cta-note');
  const original = search(hunder,'Find a Hunder route');
  const layers = [];
  for (const label of data.hunder) {
    const layer = map.layerManager.getLayerGroup(label,true);
    layers.push(layer);
    const raw=nik.raw[label];
    const line = check(raw?source:original,label,on=>on?map.addLayer(layer):map.removeLayer(layer));
    if(raw) make(line,'b',format(raw.ids),'cta-num');
    line.firstChild.checked = map.hasLayer(layer);
  }
  if (data.actual.length) {
    const block=make(cta,'div','','cta-stats');
    for (const key of ['kept','removed']) {
      const group = L.layerGroup();
      const subset=data.actual.filter(r=>r.status===key);
      const line=check(block,'50 Damen · '+(key==='kept'?'Kept':'Removed'),on=>{
        if (!on) return actual.removeLayer(group);
        if (!group.getLayers().length) {
          for (const r of subset) {
            marker(group,r,key,()=>popup({id:r.id,rows:[{...r,route:'50'}]},'CTA · Damen'));
          }
        }
        actual.addLayer(group);
      },[key]);
      figures(line,subset.length,data.actual.length);
    }
    totalLine(block,'Directional records',data.actual.length);
    make(cta,'p',new Set(data.actual.map(r=>r.id)).size+' unique stop IDs. Each terminal appears in both directions.','cta-note');
  } else make(cta,'p','CTA comparison disabled for this run.');
  function clear() {
    for (const button of buttons) {button.checked=false; button.indeterminate=false;}
    selectedHunder.clear(); comparison.clearLayers();
    for (const layer of layers) if (map.hasLayer(layer)) map.removeLayer(layer);
    active.clear(); chosen.clear(); drawn.clearLayers(); actual.clearLayers();
    map.closePopup();
  }
  make(body,'button','Clear all layers','cta-clear').onclick = clear;
  map.on('clearcomparisons',clear);
}
