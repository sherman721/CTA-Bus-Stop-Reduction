"""Archive two downloaded provider ZIPs, or verify the saved snapshot."""
import argparse
import hashlib
import json
import shutil
from datetime import date
from pathlib import Path
from zipfile import ZipFile
ROOT=Path(__file__).resolve().parents[1]/'data/gtfs/archive'
URLS={'cta':'https://www.transitchicago.com/downloads/sch_data/google_transit.zip',
      'metra':'https://schedules.metrarail.com/gtfs/schedule.zip'}
PIN='2026-12-14'
def describe(path):
    with ZipFile(path) as z:
        for file in ('stops','routes','trips','stop_times','calendar'):
            z.getinfo(file+'.txt')
        if z.testzip() is not None: raise ValueError('Corrupt ZIP')
    return dict(bytes=path.stat().st_size,sha256=hashlib.sha256(path.read_bytes()).hexdigest())
def verify(day=PIN):
    folder=ROOT/day
    meta=json.loads((folder/'sources.json').read_text())
    for provider in URLS:
        info=describe(folder/(provider+'.zip'))
        if info!=meta['feeds'][provider]['archive']: raise ValueError('Incorrect snapshot for '+provider)
    return folder
if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--date',type=date.fromisoformat)
    ap.add_argument('--save',nargs=2,type=Path,metavar=('CTA_ZIP','METRA_ZIP'))
    a=ap.parse_args()
    day=str(a.date or (date.today() if a.save else PIN))
    folder=ROOT/day
    if a.save:
        feeds={k:dict(source=URLS[k],archive=describe(p)) for k,p in zip(URLS,a.save)}
        folder.mkdir(parents=True,exist_ok=False)
        for k,p in zip(URLS,a.save):shutil.copyfile(p,folder/(k+'.zip'))
        (folder/'sources.json').write_text(json.dumps(dict(snapshot=day,feeds=feeds),indent=2)+'\n')
    print('Verified CTA and Metra',verify(day))
