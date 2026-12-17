# GTFS archive and express service

## Reusing local feeds

The 2026-12-14 snapshot includes the full [CTA schedule feed](https://www.transitchicago.com/downloads/sch_data/google_transit.zip) and [Metra schedule feed](https://schedules.metrarail.com/gtfs/schedule.zip). The snapshot date records when these files were saved. It does not describe the service dates covered by either feed.

The ZIPs live in data/gtfs/archive/2026-12-14 as cta.zip and metra.zip. The adjacent sources.json records provider URLs, byte sizes and SHA-256 hashes. Archive ZIPs are ignored by Git and excluded from the map folder. Back up the dated folder if moving to another computer. A Git clone by itself contains the derived data and manifest, but cannot reconstruct the original feeds after providers replace them. A local feed copy does not grant permission to redistribute a provider's data.

Run these commands from the project root.

```sh
python tools/gtfs_archive.py
python run_project.py --stage gtfs --route 147
```

The first verifies both archived feeds. The second filters the pinned CTA schedule, generating data/gtfs/filtered_147/ and its timetable workbook. Use --feed with a ZIP or extracted directory to select a different input. This utility does not replace the Route 50 research inputs.

| Purpose | Source |
| --- | --- |
| Existing Route 50 analysis | data/gtfs/03_GTFS.zip, original filtered schedule and configured historical service date |
| Ridership and original stop order | 2025 CTA weekday stop/pick averages |
| Route timetables and GTFS express connections | Pinned full CTA archive |
| Rail station protection | Both archived feeds, via data/gtfs/rail_stations.csv |
| Browser optimizer | Static network and geometry files plus map/scenarios/express.json |

The archived feeds have the same SHA-256 values used to generate the rail station table. No raw feed is fetched when a user runs a scenario.

## Express segment rule

Evaluate routes whose CTA GTFS long name contains Express, plus J14. Consider trips with calendar service on at least one weekday. Sort stop_times by stop_sequence separately within each trip. A consecutive pair more than one mile apart in straight-line distance is treated as a scheduled express segment. Store the route, direction, ordered IDs, distance and count of scheduled trip records. Trip counts include calendar variants and are not counts for one particular service date.

This rule identifies long nonstop segments. It is a planning assumption, not a CTA designation of each individual segment. Shorter express runs can be missed and a naturally long gap on an express route could qualify. Neither a route name alone nor distance alone protects an endpoint. No classification is inferred solely from a large gap in a combined stop sequence. If a trip variant qualifies, protection applies to that route and direction across the model. Endpoint protection also extends to the paired location. Verify IDs after feed changes because the source years differ.

The pinned feed identifies 43 directed segments on 16 routes with 77 unique route-direction-stop endpoints. On the 147, 1128 → 4847 northbound and 4846 → 1097 southbound receive protection. Regular spacing classes stay unchanged. X routes and J14 use the wider spacing band. The 147 and similar routes use local spacing outside protected endpoints.

The maximum eligible original barrier gap defaults to 5,280 ft on every route. Longer gaps alone confer no exemption or protection. The express exception switch controls whether qualifying shorter original gaps on the GTFS Express routes and J14 can be used. Turning off endpoint protection alone leaves the ceiling in place. A new gap can never supply an exemption.

## Refresh procedure

Keep each new pair of provider downloads in its own dated folder. For example, with newly downloaded files in the repository root, use

```sh
python tools/gtfs_archive.py --save google_transit.zip schedule.zip
```

This refuses to overwrite an existing date. Use --date YYYY-MM-DD to specify a capture date. New downloads do not silently switch published defaults. For a deliberate refresh, select the new snapshot in tools/gtfs_archive.py, update the dataset version and documentation, then rebuild derived inputs. Reproduction commands for the current snapshot follow.

```sh
python tools/build_rail_stations.py data/gtfs/archive/2026-12-14/cta.zip data/gtfs/archive/2026-12-14/metra.zip
python tools/build_express.py data/gtfs/archive/2026-12-14/cta.zip
python run_project.py --all-routes --stage optimize
python run_project.py --route 50 --stage optimize
python run_project.py --route 50 --stage analysis
python run_project.py --all-routes --stage map
python tools/build_scenarios.py
python tools/build_engine.py
python tests/check_express.py
python tests/check_map_defaults.py
node tests/check_engine.mjs
```

For new feeds, review differences before changing pinned tests or counts. The [change audit](express_changes.csv) compares this release with the preceding published rail baseline. It covers both the one-mile ceiling and express protections, including optimizer substitutions near affected stops.
