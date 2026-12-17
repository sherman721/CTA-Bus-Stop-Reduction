"""Build static express endpoint evidence from CTA GTFS and the planner inventory."""
import csv, hashlib, io, json, sys, zipfile
from collections import Counter, defaultdict
from pathlib import Path
from math import sin,cos,atan2,sqrt,radians
root=Path(__file__).resolve().parents[1]
assets=root/'map/scenarios'
def distance(a,b):
    y,x=map(radians,a)
    v,u=map(radians,b)
    d=sin((y-v)/2)**2+cos(y)*cos(v)*sin((x-u)/2)**2
    return 6371000*2*atan2(sqrt(d),sqrt(1-d))/.3048

def build(feed):
    with zipfile.ZipFile(feed) as z:
        def read(name):
            with z.open(name+'.txt') as stream:
                yield from csv.DictReader(io.TextIOWrapper(stream,encoding='utf-8-sig'))
        routes={r['route_id']:r['route_long_name'].strip() for r in read('routes') if r['route_type']=='3' and ('express' in r['route_long_name'].lower() or r['route_id']=='J14')}
        weekday={r['service_id'] for r in read('calendar') if any(r[k]=='1' for k in ['monday','tuesday','wednesday','thursday','friday'])}
        trips={r['trip_id']:(r['route_id'],r['direction']) for r in read('trips') if r['route_id'] in routes and r['service_id'] in weekday}
        coords={r['stop_id']:(float(r['stop_lat']),float(r['stop_lon'])) for r in read('stops')}
        patterns=defaultdict(list)
        with z.open('stop_times.txt') as f:
            reader=csv.reader(io.TextIOWrapper(f,encoding='utf-8-sig'))
            header=next(reader)
            ti,si,seq=[header.index(k) for k in ('trip_id','stop_id','stop_sequence')]
            for row in reader:
                if row[ti] in trips: patterns[row[ti]].append((int(row[seq]),row[si]))
    counts=Counter()
    for tid,records in patterns.items():
        ordered=[v for _,v in sorted(records)]
        counts.update((trips[tid]+(a,b)) for a,b in zip(ordered,ordered[1:]))
    edges=[]
    for (route,d,a,b),count in sorted(counts.items()):
        gap=distance(coords[a],coords[b])
        if gap>5280:
            edges.append(dict(route=route,direction=d,start=a,end=b,feet=round(gap,1),trips=count))
    return dict(feed_sha256=hashlib.sha256(feed.read_bytes()).hexdigest(),routes=routes,edges=edges)

if __name__=='__main__':
    data=build(Path(sys.argv[1]))
    if not data['edges']:raise ValueError('No express segments found')
    (assets/'express.json').write_text(json.dumps(data,indent=2)+'\n')
    print(len(data['edges']))
