# Network map and decision guide

See [Methodology](METHODOLOGY.md) for the full decision sequence. The current default combines the revised neighbor comparison and grouped trigger.

Extract the update over the existing unified repository on your refactor branch. Keep the existing map/index_files, map/jawg_tiles and mapping/base.html.gz. The included map/index.html is ready to serve. No new Python packages are required. Hard-refresh the browser after replacing the files.

## Run and verify

```bash
python tests/check_neighbors.py
python tests/check_route50.py
python tests/check_network.py
python -m http.server 8000 --directory map
```

The optional command `node tests/check_panel.cjs` exercises the control callbacks with simulated layers. For a visual check, select Reduced Service Stops and inspect Foster & Wolcott (4804). Route 50 southbound removes this stop and Route 92 westbound keeps it. Both routes keep Ravenswood and remove Paulina.

## Reading the map

Sherman uses the primary STOP_DECISION, with LOCATION_DECISION identifying protected stops. One checkbox shows each route. A single selected route shows that route's own stop decisions. With multiple routes selected, yellow indicates a mix of removed and continuing service among the selections. The popup includes all routes at the ID regardless of filters.

The parent checkboxes select or clear their children. A dash means only some children are selected. Counts and percentages describe the full inventory regardless of the visible filters. Each percentage uses that algorithm’s own total. Individual route layers are independent. When combining Sherman route and summary filters, a selected network category takes precedence at matching IDs.

| Summary | Sherman | Hunder |
| --- | ---: | ---: |
| All Retained Stops | 7,221 | 6,049 |
| ↳ Kept | 3,792 | 6,049 |
| ↳ Protected | 3,429 | Unavailable |
| All Affected Stops | 3,534 | 4,407 |
| ↳ Fully Removed | 3,201 | 4,272 |
| ↳ Reduced Service | 333 | 135 |
| Needs Review | 0 | 49 |
| Unique stop IDs | 10,755 | 10,505 |

Add retained, affected and review once. Child counts are already included. Reduced service indicates that some routes stop serving the location while others continue. These counts measure stop IDs rather than service frequency.

### How to interpret Hunder’s totals

The original map layers overlap. The comparison reads the stop ID and route lists from the original popups. Of 184 IDs in both kept and removed layers, 135 have distinct routes losing and retaining service. Hunder’s original reduced-service layer explicitly lists 34 of those IDs. The other 101 are inferred. The 49 remaining IDs list at least one identical route in both outcomes and are counted separately in purple. See [the overlap audit](hunder_overlap.csv) for every affected ID and its route lists.

Expand **Original Hunder layers** to reproduce the original views. They contain 6,233 unique kept IDs, 4,456 removed IDs and 34 reduced IDs. These counts overlap and should not be added. Clear layers before switching between normalization and original views to avoid stacking markers. The different source inventories limit direct comparisons of removal rates.

### Sherman and CTA inventories

Of the 7,221 retained IDs, 3,429 have at least one protected decision and appear blue. The other 3,792 are green. The workbook has 14,639 route-direction rows, including 4,197 removals. Route 50 has 171 rows and 169 unique IDs because each terminal occurs twice.

Hunder retains the original 243 layer labels and order. Sherman borrows those route names and uses supplemental labels for [10](https://www.transitchicago.com/assets/1/6/bus-tt_10.pdf) and [130](https://www.transitchicago.com/bus/130/). The CTA section uses the permanent Damen inventory and configured removal IDs. It contains 159 retained and 12 removed records. Walking impacts stay in the analysis outputs for future use.

## Updating the results

- `python run_project.py --all-routes` regenerates routeall.xlsx, its removal CSV and the map. It skips transportation analysis. Four workers run independent route searches against the same full ridership inventory. Set workers in config.json under optimizer to tune concurrency. The runner defaults to four workers for network runs.
- `python run_project.py --all-routes --stage map` rebuilds just the map from routeall.xlsx. Use this after editing mapping/panel.js or mapping/panel.css. The builder embeds both into the static widget.
- `python run_project.py --route 50` still runs the full Damen pipeline. The resulting map substitutes this new Route 50 calculation into the last network workbook in memory. Rerun the full network after any input or global setting change to avoid mixing vintages. If the network workbook is absent this command builds a Route 50 view only.
- A single non-Damen route command produces a separate workbook. Rebuild the network to refresh the combined map. The supplied regression tests target the bundled default configuration.
- The older mapping/build_integration.py and mapping/build_impacts.py are retained for reference. Running them separately on this map is unsupported. Rebuild from mapping/base.html.gz with the runner instead.

## Readiness

All 123 route codes in the supplied weekday file completed. This is a 2025 screening scenario. Routes absent from weekday observations are outside its coverage. The optimization ranks configurations per route with a bounded search. It sees other routes when evaluating transfers but does not jointly choose their retained stops. Audit transfer continuity after combining decisions. Review unusual route patterns, branch and loop sequencing, pairing mismatches, high-ridership flags, and the 775 gap records labeled PRE_EXISTING_BARRIER_GAP before adoption. No gap was labeled OVER_LIMIT. The pre-existing gap exception requires every member to trigger for a whole-group removal.

The current analytical models still use a Damen-only GTFS extract, north/south assumptions, specific stop aliases and exceptions, field observations and a route-specific chart template. Extending them requires a network feed, direction and pattern profiles, ID reconciliation, a documented calibration fallback for unobserved routes and generalized reports. No network travel-time or passenger-benefit estimates are implied by this map.

## Neighbor rule revision

The default ridership test now blocks an unprotected middle-tier location only if its original boarding plus alighting activity is strictly above both neighboring locations. Equality passes. For instance, 80 passes against 65 and 150. The default ratio is 1 and the former below-five automatic pass is disabled so that the same rule applies to low-volume local peaks. You can explicitly opt back into that exception with the optimizer option low-volume set to 5. Single-side candidates must also qualify. The independent spacing, protection and interlining constraints still apply.

Rank 1 is the busiest location. The bottom half automatically passes. With an odd number of locations the cutoff rounds down, so ranks 46–91 on Damen pass automatically. Existing top 15% protection still requires at least 10 daily activities. Adjacent paired locations use combined totals. If any original adjacent location is solo, the optimizer compares each direction separately and requires every direction to pass. On unusual patterns with different adjacent paired locations the paired comparison uses the highest activity across the original adjacent set. The original lower-neighbor ratio on All Locations remains descriptive only. The higher-neighbor diagnostics and the direction-specific values on Individual Stops explain the current test.

Sherman popups report weekday averages, location rank, eligibility and a neighbor detail panel. Activity comes from original neighbors. Spacing uses the surviving stops on either side in the final configuration. Removed-stop added walk is measured at the time of removal. The CTA comparison shows the underlying historical activity. Hunder's existing popups are unchanged.

### Damen & Potomac

The pair ranks 64 of 91 with 71.19 weekday activities. One direction must be within 693 ft of a retained neighbor and both must leave at most 1,500 ft after removal. No barrier exemption applies.

| Direction | Division | Schiller | Gap after removal |
|---|---:|---:|---:|
| North 8925 | 546.1 ft | 925.2 ft | 1,471.3 ft |
| South 8853 | 751.9 ft | 779.4 ft | 1,531.4 ft |

Northbound meets the trigger. The southbound gap exceeds the cap by 31.4 ft. Northbound does not qualify for the separate 400 ft exception near a protected stop. Both remain with KEPT_NEEDED_FOR_SPACING.

### Verification

Run `python tests/check_neighbors.py`, `python tests/check_route50.py`, `python tests/check_network.py` and optionally `node tests/check_panel.cjs`. The original baseline.zip is retained for unchanged inputs. The revised 30 CSV snapshot in group_trigger_results.zip covers the new default analysis. The independent neighbor checks verify eligibility against the original adjacent values and test strict comparisons, ties and the Potomac case.

## Group trigger comparison

Each member looks only at its own preceding and following retained stops along its direction. At least one member must be within the trigger (693 ft on local routes). For groups that qualify through one direction alone, every merged gap must fit the route's maximum. Existing original barrier exceptions still apply when all members trigger. The rapid-route thresholds and the separate asymmetric removal rule remain unchanged. Each direction retains its existing protection and ridership requirements.

Original neighbor distances, distances at removal and final distances can differ. The Individual Stops sheet and Sherman popups show those distinctions. The Removed Stops sheet uses REMOVED_REDUNDANT for whole-location removals. See Individual Stops for the specific trigger.

| Reason | Interpretation |
| --- | --- |
| REMOVED_GROUP_TRIGGER | At least one member was inside the trigger and another was outside. All resulting gaps fit. |
| KEPT_ORIGINAL_SPACING_OK | No member met the original trigger. |
| KEPT_AFTER_NEIGHBOR_REMOVAL | A member originally met the trigger. After nearby removals, no member remained within it. |
| KEPT_NEEDED_FOR_SPACING | A member meets the trigger but removing the group would exceed a gap limit. |

The 2025 weekday run changed 203 of 14,639 route-direction records across 46 routes. Of these, 157 switched to removed and 46 switched to kept. All 5,047 protected records stayed protected. A total of 67 groups used the new exception. The optimizer chose different combinations nearby, so the net change was 111 route-direction removals.

### Foster

Route 50 now removes Wolcott and Paulina and keeps Ravenswood. At Paulina the southbound nearest stop was 597.8 ft away and the northbound nearest was 732.5 ft away. Route 92 retained the previous decisions on these three locations. Its westbound Wolcott gap would reach 1,507.6 ft. Elsewhere on Route 92, both Lakewood stops changed to removed.

### Walking impact

The route comparison uses weekday boardings plus alightings as weights. Each removed record is assigned the distance to the nearest final retained stop in that direction. This is a screening estimate along the route, without pedestrian routing or passenger redistribution. Across removed records, weighted mean distance rose from 554.49 to 557.62 ft. Network ID totals collapse shared IDs across routes. Individual route totals count IDs only within that route.

The separate permanent-inventory Damen passenger model estimates 105.32 weekday walking hours versus 102.96 previously. Its redistribution assumptions differ from the nearest-stop screen. Relative to the previous proposal, the incremental net passenger time savings were negative across all three fixed-service models. The GTFS-anchored and standalone estimates each declined about 1.55 passenger-hours per weekday. Field-informed savings declined about 0.45 hours.

### Reproduce the comparison

The included docs/group_trigger/routes.csv and changed_stops.csv compare the previous neighbor-rule release with the grouped trigger. To repeat with a saved copy of the previous routeall.xlsx, run the following from the root.

```bash
python tools/compare_triggers.py /path/to/previous/routeall.xlsx consolidation/outputs/routeall.xlsx docs/group_trigger
```

In changed_stops.csv the distance is zero for a retained record. The route summary's weighted_nearest_ft is averaged over affected activity only. The previous reference data remains in tests/neighbor_results.zip. The new group_trigger_results.zip is the regression reference for the revised scenario.
