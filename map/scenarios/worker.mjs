import {optimize,expressContext} from './engine.mjs?v=express3';
async function get(file){
  const r=await fetch(file,{cache:"no-cache"});
  if(!r.ok)throw Error('Could not load '+file);
  return r.json();
}
self.onmessage=async({data:{settings,route}})=>{
  try{
    const [spec,manifest,express]=await Promise.all([get('settings.json'),get('network/manifest.json'),get('express.json')]);
    if(spec.algorithm!==manifest.algorithm||spec.dataset!==manifest.dataset)throw Error('Version mismatch');
    const routes=route==='all'?Object.keys(manifest.routes):[route];
    const results={};
    let loaded=0,done=0;
    async function run(){
      while(loaded<routes.length){
        const id=routes[loaded++];
        if(!Object.hasOwn(manifest.routes,id))throw Error('Invalid route');
        const [rows,geometry]=await Promise.all([get('network/'+id+'.json'),get('geometry/'+id+'.json')]);
        const output=optimize(rows,geometry,manifest.routes[id].type,settings,spec.fixed['beam-width'],expressContext(express,id));
        results[id]=output.map((r,i)=>({...r,name:rows[i].name,baseline:rows[i].algorithm}));
        postMessage({done:++done,total:routes.length,id});
      }
    }
    await Promise.all(Array.from({length:Math.min(routes.length,5)},run));
    postMessage({results});
  }catch(e){postMessage({error:e.message})}
};
