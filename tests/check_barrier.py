"""Run the same edge cases in the Python optimizer using exact synthetic gaps."""
from argparse import Namespace
from pathlib import Path
from itertools import accumulate
import numpy as np
import pandas as pd
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'consolidation'))
from cta_stop_optimization import OptimizedRouteModel,FT_M
def trial(gaps,threshold=1500):
    args=Namespace(local_barrier_ft=threshold,local_spacing=(1000/5280,2000/5280),protect_pct=0,neighbor_logic_pct=0,
                   asym_ft=400,ratio=1,low_volume=0)
    rows=pd.DataFrame([dict(CTASTOPID=i,DIRECTION='North',AVG_TOTAL=1,STREET='Main',CROSS_ST=str(i),
                            SORTORDER=i,LAT=np.degrees(feet*FT_M/6371000),LON=0)
                       for i,feet in enumerate(accumulate([0]+gaps))])
    model=OptimizedRouteModel('T','Local',rows,pd.DataFrame(columns=['IDX_A','IDX_B']),{},set(),args)
    original=model.original_barrier_edges.copy()
    run=model.run(.05)
    assert model.original_barrier_edges==original
    return len(run['removed'])
assert trial([800,800,800])==1
assert trial([500,1700,500])==1
assert trial([1500,600])==0
assert trial([1501,600])==1
assert trial([1501,600],1600)==0
print('Python original gap tests passed')
