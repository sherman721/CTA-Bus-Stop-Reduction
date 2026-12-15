"""CTA consolidation workflow. Run from any directory."""
import argparse
from mapping.network import build
import hashlib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parent
OUT = ROOT / 'consolidation/outputs'


def run(script, *args):
    subprocess.run([sys.executable, str(ROOT / script), *map(str, args)], check=True)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def optimize(cfg, route, destination=OUT):
    from scenarios import DEFAULTS, options as scenario_options
    parameters = {**scenario_options(DEFAULTS), **cfg["optimizer"]}
    destination.mkdir(parents=True, exist_ok=True)
    options = [] if route == 'all' else ['--routes', route]
    if route == 'all' and 'workers' not in cfg['optimizer']:
        options.extend(['--workers', 4])
    for key, value in parameters.items():
        if isinstance(value, bool):
            if value:
                options.append('--' + key)
        else:
            options.extend(['--' + key, *(value if isinstance(value, list) else [value])])
    with TemporaryDirectory(dir=destination) as tmp:
        book = Path(tmp) / f'route{route}.xlsx'
        run('consolidation/cta_stop_optimization.py', ROOT / cfg['ridership'], '-o', book, *options)
        for file in Path(tmp).iterdir():
            file.replace(destination / file.name)


def signature(cfg, book, scope):
    return dict(config=cfg, workbook=digest(book), scope=scope,
                inputs={k:digest(ROOT / cfg[k]) for k in ('gtfs','observations','ridership')})


def analyze(cfg, book, scope, costs):
    # Isolate the legacy scripts so a failed calculation leaves published files intact.
    with TemporaryDirectory(dir=ROOT) as folder:
        work = Path(folder)
        for pattern in ('*.py','results_template.xlsx'):
            for file in (ROOT/'analysis').glob(pattern):
                shutil.copy(file, work)
        for doc in (ROOT/"docs").glob("*.md"):
            shutil.copy(doc, work)
        raw = work/'data/raw'
        raw.mkdir(parents=True)
        shutil.copy(book, raw/'optimized.xlsx')
        shutil.copy(ROOT/cfg['gtfs'], raw/'03_GTFS.zip')
        shutil.copy(ROOT/cfg['observations'], raw/'02_Field_Observations.xlsx')
        (work/'config.json').write_text(json.dumps(cfg))
        extra = ['--cost-inputs', costs.resolve()] if costs else []
        run(work/'run_analysis.py', '--scope', scope, *extra)
        results = work/'outputs'
        (results/'manifest.json').write_text(json.dumps(signature(cfg,book,scope),indent=2))
        dest = ROOT/'analysis/outputs'
        dest.mkdir(exist_ok=True)
        for file in results.iterdir():
            file.replace(dest/file.name)
        if not costs:
            (dest/'my_cost_results.json').unlink(missing_ok=True)


def build_map(cfg, book, scope):
    network = OUT/'routeall.xlsx'
    override = book if book != network and network.exists() else None
    with TemporaryDirectory(dir=ROOT) as folder:
        page = Path(folder)/'index.html'
        build(network if network.exists() else book, page, cfg,
              full=network.exists(), override=override)
        page.replace(ROOT/'map/index.html')


def main():
    p = argparse.ArgumentParser(description=__doc__)
    target = p.add_mutually_exclusive_group()
    target.add_argument('--route')
    target.add_argument('--all-routes',action='store_true')
    p.add_argument('--stage',choices=['all','optimize','analysis','map','gtfs'])
    p.add_argument('--feed',type=Path,help='GTFS directory or ZIP. Defaults to the pinned CTA archive')
    p.add_argument('--no-cta',action='store_true')
    p.add_argument('--scope',choices=['permanent','scheduled'],default='permanent')
    p.add_argument('--cost-inputs',type=Path)
    p.add_argument('--scenario',type=Path,help='Run a scenario JSON in a separate output folder')
    p.add_argument('--new-scenario',type=Path,help='Save a reusable Sherman default scenario')
    a = p.parse_args()
    cfg = json.loads((ROOT/'config.json').read_text())
    route = 'all' if a.all_routes else (a.route or cfg['route']).upper()
    if not re.fullmatch('[A-Za-z0-9_-]+',route):
        p.error('Invalid route identifier')
    if a.scenario or a.new_scenario:
        import scenarios
        if a.stage or a.feed or a.no_cta or a.cost_inputs or (a.scenario and (a.new_scenario or a.route or a.all_routes)):
            p.error('Scenario files specify their own scope. Use --scenario FILE alone.')
        if a.scenario:
            scenarios.run_scenario(a.scenario,cfg,optimize)
        else:
            s=scenarios.new(route)
            scenarios.validate(s)
            with a.new_scenario.open('x') as stream:
                json.dump(s,stream,indent=2)
        return
    stage = a.stage or ('all' if route in ('50','all') else 'optimize')
    if stage == 'gtfs':
        if a.all_routes:
            p.error('Specify one route for GTFS extraction')
        from zipfile import ZipFile
        from tools.gtfs_archive import verify
        feed=a.feed.resolve() if a.feed else verify()/'cta.zip'
        with TemporaryDirectory() as temp:
            if feed.is_file():
                with ZipFile(feed) as z:
                    for name in ('routes','trips','stops','calendar','calendar_dates','frequencies','stop_times','shapes'):
                        if name+'.txt' in z.namelist():z.extract(name+'.txt',temp)
                feed=Path(temp)
            run('tools/filter_gtfs_route.py',feed,'--routes',route,'-o',ROOT/f'data/gtfs/filtered_{route}')
        return
    if a.all_routes and stage=='analysis':
        p.error('Network analysis needs route-specific GTFS profiles.')
    if not a.all_routes and stage != 'optimize' and (route != '50' or cfg['route'] != '50'):
        p.error('Analysis and mapping require the Damen profile. Use --stage optimize.')
    if a.no_cta:
        cfg['cta_removals'] = None
    if stage in ('optimize','all'):
        optimize(cfg,route)
    book = OUT / f'route{route}.xlsx'
    if not a.all_routes and stage in ('analysis','all'):
        analyze(cfg,book,a.scope,a.cost_inputs)
    if stage in ('map','all'):
        build_map(cfg,book,a.scope)


if __name__ == '__main__':
    main()
