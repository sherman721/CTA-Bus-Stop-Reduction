# CTA Bus Consolidation

[Scenario planner](docs/SCENARIOS.md) · [Website backlog](docs/SCENARIO_BACKLOG.md)

Choose **Plan a scenario** from the map, set the route scope and click **Run optimization**. Compare the result with existing service and Sherman defaults on the proposal map. Select a marker to review or edit a stop. Calculations stay in the browser. Save the JSON to recreate a proposal and download the CSV for stop-level results.

This project screens CTA weekday routes, runs Jordan Sherman's Route 50 Damen analysis and adds the results to Nik Hunder's CTA Bus Stop Reduction Leaflet map. It uses CTA stop/pick data for calendar year 2025, averaged over weekdays. It is a planning study. CTA has not endorsed these recommendations.

Select **All Retained Stops** or **All Affected Stops** to toggle an entire group, or select individual categories. Sherman separates kept and protected stops. The Hunder summary puts 49 ambiguous IDs in **Needs Review** and preserves the original layers separately. See the [overlap audit](docs/hunder_overlap.csv). CTA Route 50 percentages use 171 directional records covering 169 stop IDs.

## How the Sherman Algorithm selects stops

The optimizer ranks locations within each route using average weekday boardings plus alightings. Opposite-direction stops paired at one location share a rank. Each direction has its own spacing measurements.

| Ridership tier | Default rule |
| --- | --- |
| Top 15% | Protect locations with at least 10 daily boardings plus alightings. |
| Middle 35% | A location fails the ridership test only when its activity exceeds both original neighbors in a required comparison. Ties pass. |
| Bottom 50% | Skip the neighbor test. All other safeguards still apply. |

For local routes, **one member within 693 ft** of a surviving same-direction neighbor can trigger the whole group. When only one member triggers, **every resulting gap must fit the 1,500 ft cap**. A qualifying group is a candidate. The optimizer compares combinations before selecting removals.

See [Methodology](docs/METHODOLOGY.md) for directional comparisons, protection rules, original gap exceptions and scoring. [Network notes](docs/NETWORK.md) explain the map colors, popup reasons and examples at Potomac and Foster.

Original barrier thresholds are configurable independently of spacing caps. Only gaps in the original network can qualify. See [barrier rules](docs/METHODOLOGY.md#original-barrier-gaps).

[GTFS archive and express service](docs/GTFS_ARCHIVE.md) explains the two local feed snapshots, route schedules and express endpoint protection.

## Results by version

| Default run | Route 50 removals out of 171 | Network route-direction removals | Stop IDs losing all service |
| --- | ---: | ---: | ---: |
| Original network run | 55 | 3,740 | 2,792 |
| Revised neighbor test | 61 | 4,223 | 3,201 |
| Revised neighbor test and grouped trigger | 63 | 4,334 | 3,283 |
| Rail name and station proximity protections | 63 | 4,265 | 3,269 |
| Express endpoints and original gap ceiling | 63 | 4,197 | 3,201 |

The [rail update](docs/RAIL.md) kept all 5,047 existing protections and added 257, bringing the total to 5,304 protected route-direction records. See [decision and reason changes](docs/rail_changes.csv). Shared stops can appear yellow when a different route removes service. See the [route comparison](docs/group_trigger/routes.csv) and [203 changed decisions](docs/group_trigger/changed_stops.csv) for the grouped trigger's effect.

## Network map

Run `python -m http.server 8000 --directory map` and open [the map](http://localhost:8000). The included map covers all 123 routes in the 2025 weekday stop/pick input. See [network notes](docs/NETWORK.md) for counts, assumptions and checks.

## Run on macOS

Start in the complete repository with the current updates applied. Incremental update ZIPs only include changed files. Python 3.12 was used for verification.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python run_project.py --all-routes
python run_project.py --route 50
python tests/check_neighbors.py
python tests/check_rail.py
python tests/check_route50.py
python tests/check_network.py
python -m http.server 8000 --directory map
```

Open [the map](http://localhost:8000). The package includes the default results and local tiles, so you can run the server alone to preview them. Stop the server with Control-C. Run from a writable directory and avoid simultaneous runs.

## Commands

| Command | Effect |
| --- | --- |
| `python run_project.py` | Optimize Damen, run ten analysis steps and rebuild the map |
| `python run_project.py --stage optimize --route 50` | Refresh the optimization workbook and removed-stop CSV |
| `python run_project.py --stage analysis` | Use the existing Route 50 workbook and rebuild analysis outputs |
| `python run_project.py --stage map` | Refresh Route 50 in the map using route50.xlsx and the existing network workbook |
| `python run_project.py --route 49` | Optimize another route in the ridership data |
| `python run_project.py --all-routes` | Optimize the entire weekday input with four workers and rebuild the network map |
| `python run_project.py --all-routes --stage map` | Rebuild from the existing routeall.xlsx without repeating optimization |
| `python run_project.py --stage gtfs --route 49` | Filter the pinned CTA archive into data/gtfs/filtered_49 |
| `python run_project.py --no-cta` | Compare Original with New Consolidation only |
| `python run_project.py --scope scheduled` | Use scheduled inventory for distributional outputs only |

Outputs are replaced on rerun. Save a copy before switching configurations if you want both. Use the same scope and comparison flags when running stages separately. Run the default workflow to restore the reference results. Use the regression test with default inputs only.

## Data flow

- `config.json` holds route, input paths, optimizer options, analysis assumptions and the directional CTA removal list. Local spacing is in miles. The 5% trigger adjustment applies to 660 ft and the cap stays at 1,500 ft. Other optimizer flags retain their native defaults.
- `data/ridership/raw_data.csv` feeds the optimizer, which calls cleanup internally. `consolidation/outputs/route50.xlsx` supplies Individual Stops to both the analysis and map. The older reduction script remains available for comparison.
- `data/gtfs/03_GTFS.zip` and `data/field_observations/` supply the archived Damen schedule and observations. The GTFS utility is independent. Its output does not change the study feed. To substitute a compatible feed, point the gtfs setting to a ZIP with one copy of each required table and update service_date.
- `analysis/` contains the models and workbook template. The runner stages scripts, selected inputs and documentation in a temporary directory. Use the root runner to provide those dependencies. Results include `analysis/outputs/CTA_Results.xlsx`, CSVs, GeoJSON and an input manifest.
- `mapping/base.html.gz` preserves the fork's starting widget. The network builder replaces generated layers on each run. Old companion JSON and GeoJSON exports are unused by this page. Edit the template for durable base map changes. The Pages workflow uploads only `map/`. Files tracked elsewhere in a public Git repository would still be public.
- `docs/` contains methodology, sources, the audit and a file inventory. Historical instructions in docs/history apply to the previous repositories.

## Scope

The network map supports all weekday routes. Route 50 is the only supported transportation analysis profile. Direction names, historical stop aliases, inactive stops, field observations, and chart layout depend on Damen. The optimizer can select other routes. The network optimization was checked on the supplied data.

With --no-cta or a missing/null cta_removals setting, the model assumes the original inventory for field calibration and the stopping check. That is a modeling assumption for observations collected under other service patterns. The two-scenario workbook uses data tables without the three-scenario charts. All walking impact overlays are currently hidden. The no-CTA option disables the CTA section. The underlying historical map is preserved.

## Documentation

- [Methodology](docs/METHODOLOGY.md) covers the network optimizer and Route 50 transportation models.
- [Sources](docs/SOURCES.md) records the underlying data and analysis references.
- [Original repository audit](docs/AUDIT.md) records the migration baseline. Documents in `docs/history/` preserve earlier instructions and assumptions.

## Migration

Use the fork as the integration home to keep its history. Create a branch, extract this project at repository root and compare the results before retiring the old directories. Extracting over an existing checkout leaves old files in place. Keep the standalone repository and original archives until you have reviewed the branch. No remote changes are required for local use.
