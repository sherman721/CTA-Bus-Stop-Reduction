"""Check every GTFS-backed endpoint and the two Lake Shore Drive directions."""
import json
from pathlib import Path
root=Path(__file__).resolve().parents[1]/'map/scenarios'
feed=json.loads((root/'express.json').read_text())
expected=set()
for edge in feed['edges']:
    assert edge['feet']>5280 and edge['trips']>0
    r=edge['route']
    assert 'express' in feed['routes'][r].lower() or r=='J14'
    stops={(x['id'],x['direction']):x for x in json.loads((root/'network'/(r+'.json')).read_text())}
    for endpoint in ['start','end']:
        sid=edge[endpoint]
        row=stops[sid,edge['direction']]
        assert row['algorithm']=='protected' and 'PROTECTED_EXPRESS_ENDPOINT' in row['reason'],row
        expected.add((r,edge['direction'],sid))
assert all((r,'North','1128') in expected for r in ['143','146','147','148'])
assert ('147','South','1097') in expected
assert ('147','North','4847') in expected and ('147','South','4846') in expected
assert not any(r=='50' for r,d,i in expected)
print(len(feed['edges']),'directed segments,',len(expected),'distinct endpoint records verified')
