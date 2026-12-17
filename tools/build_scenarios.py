"""Compile the published Sherman baseline. Run from the repository root."""
from pathlib import Path
import hashlib, json, sys, shutil, tempfile
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'consolidation'))
import cta_stop_optimization as opt
from openpyxl import load_workbook
import pandas as pd
from collections import Counter

DEST=ROOT/'map/scenarios'
def write(path,value):
    path.write_text(json.dumps(value,separators=(',',':'),allow_nan=False,ensure_ascii=False),encoding='utf8')
def compile_network(folder):
    cfg=json.loads((ROOT/'config.json').read_text())
    raw=ROOT/cfg['ridership']
    book=ROOT/'consolidation/outputs/routeall.xlsx'
    stations=ROOT/'data/gtfs/rail_stations.csv'
    settings=json.loads((DEST/'settings.json').read_text())
    defaults={k:v['default'] for k,v in settings['fields'].items()}
    frame,_,_=opt.average_by_stop(opt.load_raw(raw),False,100,True)
    pairs=opt.pair_stops(frame,defaults['max-dist'])
    paired={}
    for a,b in zip(pairs.IDX_A,pairs.IDX_B):
        paired[a]=b
        paired[b]=a
    rows=iter(load_workbook(book,read_only=True,data_only=True)['Individual Stops'].values)
    keys=next(rows)
    records={}
    for v in rows:
        r=dict(zip(keys,v))
        key=(str(r['ROUTE']),r['DIRECTION'],str(r['CTASTOPID']))
        if key in records: raise ValueError(key)
        records[key]=r
    routes={}
    statuses=Counter()
    ids=set()
    primary=frame.assign(_n=[' '.join(sorted(opt.norm_streets(s,''))) for s in frame.STREET]).groupby('ROUTEA')['_n'].agg(lambda x:x.value_counts().idxmax())
    for route in sorted(frame.ROUTEA.unique(),key=opt.route_sort_key):
        group=frame[frame.ROUTEA==route]
        payload=[]
        for i,row in group.sort_values(['DIRECTION','SORTORDER'],kind='stable').iterrows():
            sid=opt._norm_id(row.CTASTOPID)
            key=(route,row.DIRECTION,sid)
            r=records.pop(key)
            status='removed' if r['STOP_DECISION']=='REMOVED' else 'protected' if r['LOCATION_DECISION']=='PROTECTED' else 'kept'
            statuses[status]+=1
            ids.add(sid)
            payload.append(dict(id=sid,direction=row.DIRECTION,name=r['STOP_NAME'],lat=row.LAT,lon=row.LON,
                sequence=None if pd.isna(row.SORTORDER) else float(row.SORTORDER),group=int(min(i,paired.get(i,i))),
                board=row.AVG_BOARDINGS,alight=row.AVG_ALIGHTINGS,total=row.AVG_TOTAL,rank=r['RANK_IN_ROUTE'],
                locationTotal=r['LOCATION_TOTAL'],previousFt=r['PREV_ORIGINAL_FT'],nextFt=r['NEXT_ORIGINAL_FT'],
                rail=r['RAIL_MATCH'],interlined=r['INTERLINED_ROUTES'],algorithm=status,
                reason=r['REMOVAL_REASON'] or r['LOCATION_REASON'],manual=None,final=status,note=''))
        routes[route]=dict(count=len(payload),street=primary[route],type='rapid' if route.startswith('X') or route=='J14' else 'local')
        write(folder/(route+'.json'),payload)
    if records or statuses!=Counter(removed=4197,protected=5317,kept=5125) or len(ids)!=10755 or len(routes)!=123:
        raise ValueError(f'Published baseline changed. Review and version before rebuilding. {statuses}')
    write(folder/'stations.json',pd.read_csv(stations,dtype={'id':str}).to_dict('records'))
    write(folder/'manifest.json',dict(dataset=settings['dataset'],algorithm=settings['algorithm'],routes=routes,
        decisions=sum(statuses.values()),uniqueStops=len(ids),counts=statuses,
        hashes={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in [raw,stations,book,DEST/'settings.json',DEST/'express.json']}))
    print(len(routes),len(ids),statuses)
if __name__=='__main__':
    with tempfile.TemporaryDirectory(dir=DEST) as d:
        compile_network(Path(d))
        (DEST/'network').mkdir(exist_ok=True)
        for p in Path(d).iterdir(): p.replace(DEST/'network'/p.name)
