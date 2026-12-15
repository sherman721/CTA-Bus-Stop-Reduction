"""Versioned local scenarios. No user paths or CLI arguments come from the JSON."""
from pathlib import Path
from datetime import datetime,timezone
import json, csv, hashlib, math, tempfile, shutil
from openpyxl import load_workbook
ROOT=Path(__file__).resolve().parent
ASSETS=ROOT/'map/scenarios'
def read(path):
    return json.loads(path.read_text(encoding='utf8'))
SPEC=read(ASSETS/'settings.json')
VERSIONS={k:SPEC[k] for k in ('schema','algorithm','dataset')}
DEFAULTS={k:v['default'] for k,v in SPEC['fields'].items()}
def new(route='50'):
    return dict(**VERSIONS,name='Sherman defaults',route=route,settings=DEFAULTS.copy(),history=[])
def options(values):
    if not isinstance(values,dict) or values.keys()!=DEFAULTS.keys():
        raise ValueError('Expected the complete set of scenario settings')
    for key,v in values.items():
        spec=SPEC['fields'][key]
        if spec.get('toggle') and type(v) is not int:
            raise ValueError('Expected 0 or 1')
        if type(v) not in (float,int) or not math.isfinite(v) or not spec['min']<=v<=spec['max']:
            raise ValueError(f'Invalid {key}')
    if values['protect-pct']>values['neighbor-logic-pct']:
        raise ValueError('Protected percentage exceeds the neighbor tier')
    result={**SPEC['fixed'],**values}
    for kind in ['local','rapid']:
        lo,hi=[result.pop(kind+'-'+k) for k in ('min','max')]
        if lo*(1+values['tolerance']/100)>hi+1e-8:
            raise ValueError(f'{kind} trigger including tolerance exceeds maximum')
        result[kind+'-spacing']=[lo/5280,hi/5280]
    return result

def validate(s):
    if not isinstance(s,dict) or s.keys()!=new().keys() or any(s.get(k)!=v or type(s.get(k))!=type(v) for k,v in VERSIONS.items()):
        raise ValueError('Incompatible scenario format or version')
    if not isinstance(s['name'],str) or not 1<=len(s['name'].strip())<=100 or not isinstance(s['history'],list):
        raise ValueError('Invalid name or history')
    options(s['settings'])
    manifest=read(ASSETS/'network/manifest.json')
    routes=manifest['routes']
    if s['route'] not in ['all',*routes]:
        raise ValueError('Unknown scope')
    edits={}
    known={}
    for e in s['history']:
        if not isinstance(e,dict) or set(e)!={'route','direction','id','manual','note','at'} or not all(isinstance(x,str) for x in e.values()):
            raise ValueError('Invalid edit')
        route=e['route']
        if route not in routes or s['route'] not in ('all',route) or e['manual'] not in ('keep','remove','reset') or len(e['note'])>1000:
            raise ValueError('Invalid override')
        stamp=datetime.fromisoformat(e["at"].replace("Z","+00:00"))
        if stamp.isoformat(timespec="milliseconds").replace("+00:00","Z")!=e["at"] or not e["at"].endswith("Z"): raise ValueError("Invalid timestamp")
        if route not in known:
            known[route]={(r['direction'],r['id']) for r in read(ASSETS/'network'/(route+'.json'))}
        key=(route,e['direction'],e['id'])
        if key[1:] not in known[route]: raise ValueError('Unknown stop')
        if e['manual']=='reset': edits.pop(key,None)
        else: edits[key]=e
    return edits

def run_scenario(path,cfg,optimize):
    s=read(path)
    legacy={"sherman-rail-1","sherman-barrier-2"}
    if isinstance(s,dict) and s.get("algorithm") in legacy and isinstance(s.get("settings"),dict):
        added={"barrier-max-ft","protect-express","express-barriers"}
        if s["algorithm"]=="sherman-rail-1": added.update(["local-barrier-ft","rapid-barrier-ft"])
        if s["settings"].keys()==DEFAULTS.keys()-added:
            s["algorithm"]=SPEC["algorithm"]
            s["settings"]={**DEFAULTS,**s["settings"]}
            print("Imported older scenario with current barrier and express defaults. Results may change.")
    edits=validate(s)
    manifest=read(ASSETS/'network/manifest.json')
    for p in [ROOT/cfg['ridership'],ROOT/'data/gtfs/rail_stations.csv',ASSETS/'settings.json',ASSETS/'express.json']:
        if hashlib.sha256(p.read_bytes()).hexdigest()!=manifest['hashes'][p.name]:
            raise ValueError('Input differs from published snapshot '+p.name)
    route=s['route']
    parent=ROOT/'scenario_runs'
    parent.mkdir(exist_ok=True)
    dest=Path(tempfile.mkdtemp(prefix=datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S-'),dir=parent))
    try:
        optimize(dict(cfg,optimizer=options(s['settings'])),route,dest)
        rows=iter(load_workbook(dest/f'route{route}.xlsx',read_only=True,data_only=True)['Individual Stops'].values)
        headers=next(rows)
        with (dest/'decisions.csv').open('w',newline='',encoding='utf8') as out:
            writer=csv.writer(out)
            writer.writerow(['route','direction','id','algorithm','manual','final','note','warning'])
            for row in rows:
                r=dict(zip(headers,row))
                key=(str(r['ROUTE']),r['DIRECTION'],str(r['CTASTOPID']))
                e=edits.pop(key,{})
                algo='protected' if r['LOCATION_DECISION']=='PROTECTED' else r['STOP_DECISION'].lower()
                manual=e.get('manual','')
                final={'keep':'kept','remove':'removed'}.get(manual,algo)
                note=e.get('note','')
                if note.lstrip().startswith(('=','+','-','@')): note="'"+note
                writer.writerow([*key,algo,manual,final,note,'Protected removal' if algo=='protected' and final=='removed' else ''])
        if edits: raise ValueError('Unmatched overrides')
        (dest/'scenario.json').write_text(json.dumps(s,indent=2))
    except Exception:
        shutil.rmtree(dest)
        raise
    print('Scenario results',dest)
