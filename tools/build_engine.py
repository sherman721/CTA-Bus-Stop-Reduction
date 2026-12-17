"""Compile geometry and static relationships, independent of any proposed removals."""
from pathlib import Path
import json
import pandas as pd
from build_scenarios import ROOT, DEST, write, opt
import numpy as np
from collections import defaultdict
from tempfile import TemporaryDirectory
from scipy.spatial import cKDTree

def build(folder):
    cfg=json.loads((ROOT/'config.json').read_text())
    f,_,_=opt.average_by_stop(opt.load_raw(ROOT/cfg['ridership']),False,100,True)
    pairs=opt.pair_stops(f,1000)
    primary=f.assign(_n=[' '.join(sorted(opt.norm_streets(s,''))) for s in f.STREET]).groupby('ROUTEA')['_n'].agg(lambda x:x.value_counts().idxmax())
    rail=defaultdict(list)
    for st in pd.read_csv(ROOT/'data/gtfs/rail_stations.csv').itertuples():
        d=opt.hav(f.LAT.values,f.LON.values,st.lat,st.lon)
        near=f.loc[d<=1000].assign(dist=d[d<=1000])
        for i,r in near[near.dist==near.groupby(['ROUTEA','DIRECTION']).dist.transform('min')].iterrows():
            rail[i].append([r.dist,f'{st.agency} {st.station} ({r.dist:.0f} m from stop {opt._norm_id(r.CTASTOPID)})'])
    xy=f[['LAT','LON']].to_numpy()*[100000,78000]
    tree=cKDTree(xy)
    positions={i:j for j,i in enumerate(f.index)}
    routes=f.ROUTEA.to_numpy()
    streets=f.ROUTEA.map(primary).to_numpy()
    lat,lon=f.LAT.to_numpy(),f.LON.to_numpy()
    for route,g in f.groupby('ROUTEA'):
        groups,inter=opt.detect_interline_sections(f,route,g)
        g=g.sort_values(['DIRECTION','SORTORDER'],kind='stable')
        idx={i:j for j,i in enumerate(g.index)}
        sequence={}
        for _,a in g.dropna(subset=['SORTORDER']).groupby('DIRECTION'):
            ds=opt.hav(a.LAT.values[:-1],a.LON.values[:-1],a.LAT.values[1:],a.LON.values[1:])
            sequence.update(zip(a.index,np.r_[0.,np.cumsum(ds)]))
        rows=[]
        for i,r in g.iterrows():
            j=positions[i]
            candidates=np.array(tree.query_ball_point(xy[j],1010))
            candidates=candidates[streets[candidates]!=primary[route]]
            transfer={}
            if len(candidates):
                distances=opt.haversine_matrix(lat[[j]],lon[[j]],lat[candidates],lon[candidates])[0]
                for k,d in zip(candidates,distances):
                    if d<=1000: transfer[routes[k]]=min(d,transfer.get(routes[k],np.inf))
            rows.append(dict(id=opt._norm_id(r.CTASTOPID),direction=r.DIRECTION,order=j,
                m=sequence.get(i),rail=rail[i],named=bool(opt.RAIL_RE.search(f'{r.STREET} {r.CROSS_ST}'.upper())),
                transfers=transfer,inter=sorted(inter.get(i,[]))))
        payload=dict(rows=rows,pairs=[[idx[a],idx[b],d] for a,b,d in zip(pairs.IDX_A,pairs.IDX_B,pairs.DIST_M) if a in idx],
                     runs=[[idx[i] for i in run] for run in groups])
        write(folder/(route+'.json'),payload)
    print('Compiled',len(primary),'routes',flush=True)
if __name__=='__main__':
    with TemporaryDirectory(dir=DEST) as d:
        build(Path(d))
        (DEST/'geometry').mkdir(exist_ok=True)
        for p in Path(d).iterdir():p.replace(DEST/'geometry'/p.name)
