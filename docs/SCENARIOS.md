# Scenario planner · phases 1–5

Start the usual local server with `python -m http.server 8000 --directory map` and open [the planner](http://localhost:8000/scenarios/). The map also opens the planner in a new tab. GitHub Pages can serve the same files from the existing map directory. No account, database or server-side computation is required for editing or optimization.

## 1. Standards

The versioned settings in `map/scenarios/settings.json` supply the Sherman defaults, bounds, units and labels for both Python and the planner. Restore defaults resets just the parameters. Reset clears the draft. The regular project runner still honors local config.json optimizer overrides. Scenario runs use their own saved values. Python converts feet to miles internally for the existing optimizer.

The local trigger is 660 ft with 5% tolerance (693 ft), capped at 1,500 ft after removal. Express routes X* and J14 start at 1,056 ft with a 1,760 ft maximum. The tolerance changes the trigger only. The 400 ft exception applies to one-sided removals near a protected stop. The existing group trigger, same-direction comparisons and barrier rules remain active.

By default the top 15% qualify for protection with at least 10 weekday boardings plus alightings. Neighbor comparisons extend through the top 50%. The multiplier scales the busier original neighbor. Zero disables the low-volume exception. Transfers use 75 m, opposite-direction pairing uses 100 m and [rail matching](RAIL.md) uses 175 m. Zero rail radius disables geographic matching only. The Loop has no special exclusion. The bounds are input checks, not recommended standards.

### Barrier gap thresholds

Set the threshold for potential obstacles independently of the maximum spacing after removal. Only **original consecutive same-direction gaps strictly longer than the threshold** and at or below the 5,280 ft default ceiling qualify. The default is 1,500 ft for local routes and 1,760 ft for express routes. Raising the maximum leaves these thresholds alone. New or enlarged gaps never qualify. A lower threshold flags more original gaps and can allow more exceptions. See [methodology](METHODOLOGY.md#original-barrier-gaps).

Older sherman-rail-1 and sherman-barrier-2 files import with defaults for any newly introduced settings. Re-run and save a new copy. See [express segments and GTFS](GTFS_ARCHIVE.md) for the ceiling and independent endpoint and exception switches. The browser CSV flags whether each automatic removal actually needed the exception. An override does not change this historical flag. In Python use --local-barrier-ft and --rapid-barrier-ft on the optimizer, or local-barrier-ft and rapid-barrier-ft in scenario settings.

## 2. Scenario files

Choose one route or all routes. All-route drafts retain edits while the preview shows a single route. Select a directional stop to keep, remove or reset it. Notes are optional. The latest event for each route, direction and stop ID controls the manual decision. Reset removes that override and preserves its history. Explicitly keeping a protected stop is recorded as a manual keep. The original protection remains in the algorithm field.

Download JSON to save a draft before closing the tab. Import JSON to reopen or share it. The file includes all previous notes and decisions, even after resetting one stop. Review before sharing. The site keeps drafts in memory only. The map and other visitors are unaffected.

Schema 1 includes name, route (string or all), settings, dataset, algorithm and history. Each history event has route, direction, id, manual (keep/remove/reset), note and at (UTC ISO time with milliseconds). The file references a versioned baseline instead of copying its results. Incompatible files are rejected.

From the repository root, run a downloaded draft with

```sh
python run_project.py --scenario ~/Downloads/scenario.json
```

To create a default file directly in Python, use a new filename.

```sh
python run_project.py --route 50 --new-scenario damen.json
python run_project.py --scenario damen.json
```

Use --all-routes in place of --route 50 for the full network. Each scenario run creates a separate scenario_runs folder with a timestamped subfolder. The XLSX and removed-stops CSV contain algorithm results before edits. The decisions.csv file lists algorithm, manual, final, note and protected removal warnings. The JSON retains the full history. Manual changes apply after optimization. The browser previews gaps before edits, but users can still override constraints. Neither workbook metrics nor analytical impacts are recalculated after overrides. Before a run the preview uses the published baseline with manual edits. After a run the preview uses the new algorithm decisions with those same edits.

## 3. Network build

Run `python tools/build_scenarios.py` from the root against the published default rail workbook, then `python tests/check_scenarios.py`. No rebuild is needed for a normal installation. Route files under map/scenarios/network use string stop IDs, original directional sequence, paired group IDs, original spacing in feet, coordinates, activity, rail evidence, interlining and separate algorithm/manual/final fields. The manifest stores versions, counts and SHA-256 input hashes. stations.json contains both agencies. The page fetches route files on demand. The baseline check is intentionally pinned to the published rail run.

Before publishing a different baseline, review the changes, bump dataset or algorithm versions, update expected counts, rebuild and validate. Never publish a custom workbook as the default. The static planner is independent of the comparison map's current layer selection.

## 4. Browser optimization

Select one route or all routes and click **Run optimization**. The worker fetches static files from this site. It sends no notes or standards to a remote solver. Cancel discards an unfinished run. Changing the standards or run scope clears computed results. Switching the inspected route during an all-route run preserves the network scope.

The summary counts distinct stop IDs within the selected scope. Reduced service means a mix of removed and retained records. The route detail counts directional records, which can include multiple records for one ID. Algorithm changes compare the new automatic decisions to the published decisions before edits. The Download results CSV button includes both, plus manual decisions, notes, protection warnings and the final status. Reopen a downloaded scenario JSON and run again to regenerate the results. The separate comparison map keeps its published layers. Use the proposal map in the planner to inspect custom runs.

The geometry files contain cumulative distance, possible mutual-nearest opposite-direction pairs, rail and transfer distances, name checks and interlined runs. The browser applies the chosen radii, computes groups and protections, ranks locations, checks original neighbors and searches compatible removal combinations with beam width 12. The action ordering is deterministic. The worker uses one canonical traversal and does not produce Python's multi-traversal diagnostics, sensitivity sheets or travel-time model. This is a bounded search with no global optimality guarantee.

After refreshing the baseline in step 3, use these commands from the repository root.

```sh
python tools/build_engine.py
node tests/check_engine.mjs
```

The second command checks every route, direction and stop against the published workbook-derived data and a separate Python run. It withholds published decision fields from the solver. The custom reference uses tests/engine_example.json. Import it to reproduce the benchmark. It changes 12 settings, including both maximum gaps, protection percentage and rail radius. Its values are for testing only. On this release the default run removes 4,197 records and the custom run removes 4,719. Both matched all 14,639 Python decisions. Other combinations have not been exhaustively verified.

## 5. Proposal map

From the [planner](http://localhost:8000/scenarios/), select a route or all routes and run optimization. Use **Compare** to switch views without moving the map.

| View | Markers |
| --- | --- |
| Existing service | Every original stop ID in the selected scope |
| Sherman defaults | Published decisions with the original parameters |
| Your settings only | Current run before manual changes |
| Your settings + manual edits | Current run with manual decisions and purple outlines on edited stops |

Until a run completes, the last two views use the published baseline. Changes only compares algorithm decisions with Sherman defaults. Manual changes only includes all active overrides, even explicit confirmations of the same decision. Map counts use unique IDs. Route detail below the map counts directional records. The map, route list and directional counts follow the selected comparison. The run summary and CSV preserve final decisions across view changes. Search by name or ID and press **Map** to locate one.

Select **All 123 routes** to load shared stops. Choose **Full network** under Map coverage to see all in-scope routes together. Yellow indicates partial service loss across records at an ID. In selected-route coverage the color reflects the inspected route alone. The popup still lists other in-scope services. For example, stop 4804 appears removed on 50, retained on 92 and yellow in the published full network.

Select a marker and choose **Review / edit** for the relevant direction. Available scopes depend on the data. You can select the current record, both sides of its matched pair, all directions of the route at the same ID when applicable, or every in-scope route at the same ID. Shared edits do not automatically include the opposite sidewalk. A bulk edit uses one optional note for the selected records. Choosing the algorithm decision clears the override. **Undo edit** restores the last batch including prior notes. Undo is session-only and clears on import or reset. Saved history includes reversals.

Removal previews sum original directional distances between surviving neighbors and flag gaps over the applicable limit, including possible pre-existing exceptions. They flag protected removals, terminal risks, shared corridors, split pairs and loss of all in-scope service at an ID. These are review prompts. They do not reoptimize or recalculate travel time, ridership redistribution or walking impacts. Check manually edited proposals again after changing standards.

The planner reuses the existing Leaflet files and local Jawg tile directories. Outside detailed coverage the map uses a lower-resolution local tile when available. Map layers stay local to this tab. The original Sherman, Hunder and CTA comparison page remains separate.
