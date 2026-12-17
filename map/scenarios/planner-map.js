// Map state is a projection of the planner's current run and active override history.
const $=id=>document.getElementById(id);
const el=(tag,text='',className='')=>Object.assign(document.createElement(tag),{textContent:text,className});
const colors={existing:'#53677f',kept:'#128353',protected:'#1663bf',removed:'#d23738',reduced:'#ffd239'};
const labels={existing:'Existing',kept:'Kept',protected:'Protected',removed:'Removed',reduced:'Reduced service'};
export function classify(records,field){
  if(field==='existing')return 'existing';
  const states=new Set(records.map(r=>r[field]));
  if(states.has(undefined))throw Error('Missing decision for '+field);
  if(states.has('removed'))return states.size>1?'reduced':'removed';
  return states.has('protected')?'protected':'kept';
}
export function createPlanMap(edit,syncView){
  const map=L.map('planMap',{fadeAnimation:false,preferCanvas:true,minZoom:10,maxZoom:17,scrollWheelZoom:true});
  map.setView([41.88,-87.67],11);
  // Local Jawg coverage. Crop a coarser tile outside a zoom's available strip.
  const ranges={10:[261,263,378,381],11:[523,526,759,763],12:[1047,1052,1518,1526],
    13:[2094,2104,3037,3052],14:[4189,4208,6074,6104],15:[8379,8417,12149,12208],
    16:[16759,16835,24298,24416],17:[33518,33670,48597,48832]};
  const LocalTiles=L.GridLayer.extend({
    createTile({x,y,z}){
      const tile=el('div');
      for(let level=z;level>=10;level--){
        const scale=2**(z-level),col=Math.floor(x/scale),row=Math.floor(y/scale);
        const [west,east,north,south]=ranges[level];
        if(col<west||col>east||row<north||row>south)continue;
        tile.style.backgroundImage='url(../jawg_tiles/'+level+'/'+col+'/'+row+'.png)';
        tile.style.backgroundSize=scale*256+'px';
        tile.style.backgroundPosition=(-(x%scale)*256)+'px '+(-(y%scale)*256)+'px';
        break;
      }
      return tile;
    }
  });
  new LocalTiles({minZoom:10,maxZoom:17,noWrap:true,
    attribution:'© <a href="https://www.jawg.io/">Jawg</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
  const layer=L.layerGroup().addTo(map);
  const view=$('view'),coverage=$('coverage'),changes=$('changes');
  const resize=new ResizeObserver(()=>map.invalidateSize({pan:false}));
  resize.observe($('planMap'));
  let model,fitKey='',places=new Map(),extent;
  function size(manual){
    if(manual)return 8;
    return coverage.value==='all'?Math.min(7,Math.max(2,map.getZoom()-8)):6;
  }
  map.on('zoomend',()=>{
    if(coverage.value==='all')for(const {marker,manual} of places.values())marker.setRadius(size(manual));
  });
  function fit(){
    if(extent?.isValid())map.fitBounds(extent,{padding:[24,24],maxZoom:16,animate:false});
  }
  function popup(id){
    const all=model.byId.get(id),card=el('div','','stopCard');
    card.append(el('small','STOP '+id+' · '+view.selectedOptions[0].textContent+' · '+labels[places.get(id).status]),el('h3',all[0].name));
    for(const r of [...all].sort((a,b)=>Number(b.route===model.route)-Number(a.route===model.route))){
      const part=el('article');
      part.append(el('b',r.route+' · '+r.direction+' · '+r.total.toFixed(1)+' weekday boardings + alightings'),
        el('div','Existing service · Served','sourceLine'));
      for(const field of ['published','algorithm','final']){
        const title=field==='published'?'Sherman defaults':field==='algorithm'?(model.computed?'Your settings':'Before edits'):'With manual edits';
        const line=el('div','', 'comparison'+(view.value===field?' current':''));
        line.append(el('span',title),el('b',labels[r[field]],'badge '+r[field]));
        part.append(line);
      }
      const original=view.value==='published';
      for(const edge of r.express){
        const other=edge.start===id?edge.end:edge.start;
        const match=model.byId.get(other)?.find(x=>x.route===r.route&&x.direction===r.direction);
        part.append(el('em','Express segment · '+(edge.start===id?'to ':'from ')+(match?.name||'#'+other)+' · '+(edge.feet/5280).toFixed(2)+' mi straight-line'));
      }
      if(view.value!=='existing'){
        const edited=view.value==='final'&&r.manual;
        const why=original?r.publishedReason:r.reason;
        const rail=original?r.publishedRail:r.rail;
        part.append(el('em',edited?'Manual '+r.manual+(r.note?' · '+r.note:''):why.replaceAll('_',' ').toLowerCase()));
        if(!original&&!edited&&r.usedBarrier)part.append(el('em','This removal exceeded the maximum gap because it bordered a qualifying original gap.'));
        if(rail)part.append(el('em',rail));
      }
      const button=el('button','Review / edit '+r.route+' '+r.direction,'primary');
      button.onclick=()=>{map.closePopup();edit(r)};
      part.append(button);card.append(part);
    }
    if(!model.all)card.append(el('em','Select All 123 routes to review other routes at this stop.'));
    L.DomEvent.disableScrollPropagation(card);
    return card;
  }
  function paint(){
    if(!model)return;
    const full=coverage.value==='all',field=view.value;
    const info={
      existing:'All stops in the original 2025 weekday data, before consolidation.',
      published:'The fixed Sherman results on the main map. Your changes never affect this view.',
      algorithm:model.computed?'Your last optimization run, before any manual edits.':'No run yet. Showing Sherman defaults until you run optimization.',
      final:model.computed?'Your last optimization run with your manual changes applied.':'Before you run optimization, edits apply to Sherman defaults.'
    };
    $('viewHelp').textContent=info[field];
    $('tag').textContent=view.selectedOptions[0].textContent;
    const scope=full?'all':model.route;
    const baseline=field==='final'?'algorithm':'published';
    if(field==='existing'||field==='published')changes.checked=false;
    changes.disabled=field==='existing'||field==='published';
    changes.parentElement.lastChild.textContent=field==='final'?' Manual changes only':' Changes vs. Sherman only';
    map.closePopup();layer.clearLayers();places.clear();
    extent=L.latLngBounds([]);
    const totals={};
    for(const [id,all] of model.byId){
      const records=full?all:all.filter(r=>r.route===model.route);
      if(!records.length)continue;
      const r=records[0],latlng=[r.lat,r.lon];
      extent.extend(latlng);
      const manual=field==='final'&&records.some(x=>x.manual);
      if(changes.checked&&!(field==='final'?manual:records.some(x=>x[field]!==x[baseline])))continue;
      const status=classify(records,field);
      totals[status]=(totals[status]||0)+1;
      const marker=L.circleMarker(latlng,{radius:size(manual),weight:manual?3:1.2,
        color:manual?'#6a28a9':status==='reduced'?'#85660a':'#fff',fillColor:colors[status],fillOpacity:.95});
      marker.bindPopup(()=>popup(id),{maxWidth:Math.min(292,map.getSize().x-60),minWidth:180,autoPanPadding:[12,14]});
      marker.addTo(layer);
      places.set(id,{marker,status,manual});
    }
    $('legend').replaceChildren();
    for(const [status,name] of Object.entries(labels)){
      if(!totals[status])continue;
      const item=el('span',name+' '+totals[status].toLocaleString()),dot=el('i');
      dot.style.background=colors[status];item.prepend(dot);$('legend').append(item);
    }
    if(field==='final')$('legend').append(el('span','◉ Manual edit','manual-key'));
    $('mapInfo').textContent=(places.size?places.size.toLocaleString()+' stop IDs shown. Select a marker to review service.':'No matching changes in this view.')+
      (!model.computed&&['algorithm','final'].includes(field)?' Using Sherman defaults until you run optimization.':'')+
      (!model.all?' Choose All 123 routes for shared-stop edits.':'');
    syncView();
    if(fitKey!==scope){fitKey=scope;fit()}
    if(field==='final')for(const p of places.values())if(p.manual)p.marker.bringToFront();
  }
  function locate(id){
    if(!places.has(id)){changes.checked=false;paint()}
    const marker=places.get(id)?.marker;
    if(!marker)return;
    $('planMap').scrollIntoView({block:'center'});
    map.setView(marker.getLatLng(),16,{animate:false});
    marker.openPopup();
  }
  $('fit').onclick=fit;
  coverage.onchange=changes.onchange=paint;
  view.onchange=()=>{changes.checked=false;$('filter').value='';paint()};
  return {locate,update(next){
    model=next;
    coverage.options[1].disabled=!model.all;
    if(!model.all)coverage.value='route';
    $('heading').textContent='Proposal map';
    $('routeDetail').textContent='Route '+model.route+' · '+model.street;
    paint();
  }};
}
