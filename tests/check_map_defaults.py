"""Compare the static main map with every planner default by route, direction and ID."""
from pathlib import Path
import json
import re

root=Path(__file__).resolve().parents[1]/'map'
html=(root/'index.html').read_text()
widget=json.loads(re.search(r'<script[^>]*type="application/json"[^>]*>(.*?)</script>',html,re.S)[1])
places=widget['jsHooks']['render'][0]['data']['places']
main={(r['route'],r['direction'],p['id']):r['status'] for p in places for r in p['rows']}
folder=root/'scenarios/network'
planner={}
for route in json.loads((folder/'manifest.json').read_text())['routes']:
    for row in json.loads((folder/(route+'.json')).read_text()):
        planner[route,row['direction'],row['id']]=row['algorithm']
assert planner['50','North','8957']==planner['50','South','8820']=='removed'
diff=[k for k in main.keys()|planner.keys() if main.get(k)!=planner.get(k)]
assert not diff,(len(diff),diff[:10])
print(len(main),'published decisions match, including both Damen & Wilson stops')
