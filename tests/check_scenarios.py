"""Verify scenario validation and compare every published decision to its workbook."""
import sys,json
from pathlib import Path
from collections import Counter
from openpyxl import load_workbook
root=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(root))
import scenarios as s

defaults=s.new()
cfg=s.read(root/'config.json')['optimizer']
opts=s.options(defaults['settings'])
for k in cfg:
    assert opts[k]==cfg[k],k
edit=dict(route='49',direction='South',id='8239',manual='remove',note='',at='2026-12-14T19:00:00.000Z')
case=s.new('all')
case['history'].append(edit)
assert s.validate(json.loads(json.dumps(case)))[('49','South','8239')]==edit
case['history'].append(dict(edit,manual='reset',note='Restore connection'))
assert not s.validate(case)
for bad in [dict(case,schema=999),dict(case,route='50'),dict(case,history=[dict(edit,id='absent')]),
            dict(case,settings={**s.DEFAULTS,'local-min':1600}),dict(case,settings={**s.DEFAULTS,'rail-radius-m':-1}),
            dict(case,settings={**s.DEFAULTS,'ratio':float('nan')}), dict(case,settings={**s.DEFAULTS,'protect-file':'x'})]:
    try: s.validate(bad)
    except ValueError: continue
    raise AssertionError('Invalid scenario accepted')
network=s.ASSETS/'network'
m=s.read(network/'manifest.json')
assert m['dataset']==s.SPEC['dataset'] and m['algorithm']==s.SPEC['algorithm']
records={}
for route,t in m['routes'].items():
    data=s.read(network/(route+'.json'))
    assert len(data)==t['count']
    for r in data:
        assert r['algorithm']==r['final'] and r['manual'] is None and not r['note']
        records[route,r['direction'],r['id']]=r['algorithm']
assert len(records)==14639 and len({k[-1] for k in records})==10755
assert Counter(records.values())==m['counts']
assert len(s.read(network/'stations.json'))==384
rows=iter(load_workbook(root/'consolidation/outputs/routeall.xlsx',read_only=True)['Individual Stops'].values)
keys=next(rows)
for values in rows:
    r=dict(zip(keys,values))
    expected='protected' if r['LOCATION_DECISION']=='PROTECTED' else r['STOP_DECISION'].lower()
    assert records.pop((str(r['ROUTE']),r['DIRECTION'],str(r['CTASTOPID'])))==expected
assert not records
print('Scenario validation, 384 stations and all 14,639 published decisions passed')
