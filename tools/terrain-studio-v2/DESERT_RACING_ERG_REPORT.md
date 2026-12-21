# Procedural Desert Dune Environment — TerrainStudio Extension (Preset #14 "Desert Racing Erg")

**Branch:** `arena/b43952a8-frontier` · **Date:** 2026-12-21 · **Status:** complete, all verification passing (32 PASS / 0 FAIL)

A fully seed-driven 2.2 × 2.2 km desert erg built **inside the existing TerrainStudio v2 Desert Canyons viewer** —
no parallel generator, no standalone demo. Every dune is authored by a Catmull-Rom ridge spline; a graded racing
route spline carves a traversable corridor; a real hydrology pass (priority-flood fill → D8 → spillover lakes,
river carve with fords) places seed-varied lakes, rivers and oases. Strict geometry scope: sand + water + route
corridor only — no vegetation, rocks, buildings or textures.

**Run it:** LIVE PREVIEW `desert-canyons.html` (port 8090) → Desert Map **`14 · Desert Racing Erg`**.
The **Desert Racing Erg** side panel exposes: Racing Route (Grand Tour / Sprint / Off), Route Width (14–60 m),
Max Route Grade (8–24 %), Water (Full / Oasis-only / Dry), Dune Mix (Mixed / Transverse / Seif / Star),
Authored Ridge Splines (1–6), plus the shared Oasis Count control. Same Seed box as every other map.

---

## 1 · Files modified / added

| File | Change |
|---|---|
| `Engine/DesertCanyon/DesertRacingWorldGenerator.js` | **NEW (~1250 ln)** — the #14 generator. Reuses the repo's spline/hydrology patterns; exposes `RACING_ROUTE_MODES`, `RACING_WATER_MODES`, `RACING_DUNE_MIXES`, `generateDesertRacingWorldTerrain`, `applyDuneRidgeSplinesToHeights`, `buildRaceRouteSpline`, `applyRouteCorridorToBuffers`, `buildDuneRidgeSplinesFromControlPoints`. |
| `Engine/DesertCanyon/DesertCanyonPresets.js` | Added preset **#14 `desert-racing-erg`** (index 14) with `customTerrainFn` wiring; import of the new generator. Nothing else in the registry touched. |
| `Engine/DesertCanyon/DesertCanyonViewerApp.js` | Racing UI state + bindings (route/water/dune-mix/ridge/width/grade), `_renderRacingUi()`, `customTerrainFn` call now also passes `roadBytes` + racing options, `rebuildOasisMap` also rebuilds #14. #13 behaviour untouched. |
| `desert-canyons.html` | New **Desert Racing Erg** control panel; importmap entry + cache-busters bumped `20261218r → 20261221a`. |
| `Engine/DesertCanyon/SandDunesOasisGenerator.js` | `export` added to 7 existing helpers (`hash2, vnoise2, fbm2Fast, smin, smax, evalAsymDune, evalStarArm`) — signature-preserving, shared by the new generator (algorithm reuse, not duplication). |
| `RenderDesertRacingProofs.mjs` | **NEW** — zero-dep node proof suite (7 test groups, CPU multi-angle renderer, PNG evidence). |
| `Proofs/DesertRacing/` | Generated evidence: `report.txt` + 12 multi-angle PNG renders. |
| `DevDesertPreview.mjs` | Small dev-iteration harness (same renderer; kept for future tuning). |

## 2 · TerrainStudio algorithms reused (not reimplemented)

- **`SampleCatmullRomPolyline`, `Smoothstep`, `Clamp`, `Mix`** (`Engine/TerrainLayerStack.js`) — all spline sampling and profile shaping.
- **Noise family from `SandDunesOasisGenerator.js`** (`hash2`, `vnoise2`, `fbm2Fast`, `smin`, `smax`, `evalAsymDune`, `evalStarArm`) — wind-field turbulence, basin shapes, the dune cross-profile family and the smooth-max dune merging used by preset #13.
- **Buffer contract of the 5079 engine** — `bed/coarse/fine/water` + RGBA `guideBytes` semantics (R channel-lock, G spring, B protection ≤ 199 under the red-overlay threshold, A erg mobility) exactly as `_applySplinesToBuffers` and preset #13 write them; `roadBytes.R` ribbon as the viewer's road texture expects.
- **Viewer pipeline untouched**: `customTerrainFn` → `_buildSingleTileBuffer` → organic falloff → `uploadFromRegionRuntime` → wind/water erosion phases (`erosionPhases`) → strata/palette/lighting all flow through the existing code path. `keepOasisWater`, `skipRockRelief`, `vastDuneHorizon`, falloff config are the same preset-flag mechanisms #13 uses.
- **Priority-flood depression filling** (min-heap BFS from map edges), **D8 steepest-descent receivers on the filled surface**, **flow accumulation in reverse processing order** — the classic hydrology trio, implemented once in this generator (the viewer's GPU engine handles post-gen erosion; CPU hydrology was previously only implicit in #13's fixed basins).

## 3 · New algorithms

1. **Ridge-spline dune evaluator** (`buildRidgeFromPoints` + `evalRidgeAt` + `duneCrossProfile`): a crest polyline where every sample carries crest height (end-taper + longitudinal long-wave), half-width, lee steepness, lee direction (tangent rotated −90°) and the **local base elevation sampled from a base snapshot** — dunes rise out of whatever plain/basin they stand on and merge via `smax`. Cross-profile = convex-up stoss ramp `(1−t)²(1+1.42t)` on the windward side, straight avalanche slip face `h − d·leeSlope` soft-min'd into the foot on the lee side (asymmetric, brink curvature preserved). 48 m bucketed nearest-sample evaluation keeps whole-erg generation ≈ 90–450 ms.
2. **Dune ecology** — primary megadunes (seeded grid-jittered population, 5 morphotype families with per-type lee/sharpness), **secondaries riding the megadune flanks** (amplitude gated by local primary height), micro-relief, then sabkha basins — layered so large-scale structure dominates and small variation decorates it (no uniform waves, no repeated mounds).
3. **Racing-route corridor shaper** (`applyRouteCorridorToBuffers`): Catmull-Rom route → Gaussian corridor smoothing (±14 m) → **two-pass grade clamp** (forward + backward sweep, `maxGradePct` enforced) → adaptive shoulders, crowned carriageway, windward berm windrow. Writes `guide.B` protection (erosion-immune), `guide.A` corridor opening (dune mask suppressed), `roadBytes.R` ribbon. Verified: max grade along route = clamp exactly.
4. **Spillover hydrology with seed-varied acceptance**: lakes = depression components; level = **lowest rim (spill) elevation** → a single flat surface that can never exceed its own banks; area window 12 000–175 000 m²·spanRatio, depth ≥ 2 m, greedy keep by area under count + area budgets; rejected basins dry into sabkha. Rivers carve along D8 drainages with accumulation-scaled width/depth, **fords at route crossings** (depth ×0.22, width ×1.35), wadi carve suppressed on dune crests (D8 on smooth crest lines would cut false trenches). Compose derives river water depth from the **actual carved trench** (≤ carve − 0.22 m) so fords stay damp, never floating; lakes top up from per-cell spill levels computed on the **composed** terrain (hydrostatic after repose/compose).

## 4 · How the racing splines shape terrain (3A)

`routePoly` (seeded Catmull-Rom, grand-tour / sprint / off, or user points) → corridor mask with falloff profile
`pow(1−Smoothstep(0,1,nd), Mix(2.0, 0.85, bankSmooth))` → heights smoothed toward the corridor grade, then
grade-clamped along the route's arc-length parametrisation so slope never exceeds `maxGradePct`; dune splines are
**cut where they cross the corridor** (route-prof-weighted amplitude gate), shoulders raised, guide channels
protect the graded road from the subsequent wind-erosion phase. This modifies the actual heightfield — not an overlay.

## 5 · How dune splines work (3B)

`buildDuneRidgeSplinesFromControlPoints(pts, {heightM, widthM, leeSlope, sharpK})` (also used internally by the
seeded megadune population): control points → dense Catmull-Rom crest polyline → per-sample attributes →
`applyDuneRidgeSplinesToHeights` evaluates every grid cell in the ridge's padded AABB: nearest crest sample
(bucket-accelerated), signed cross-distance vs the sample's lee direction, cross-profile height, added as
`base + h` merged via `smax`. `authorRidgeControlPoints` are returned in meta so the proof suite can rebuild and
measure the exact splines; they are real terrain geometry, not decals.

## 6 · Seed & determinism behaviour

- Everything derives from `createRng(seed ^ 0x14ae)` (terrain/basins/dunes/water) and `createRng(seed ^ 0x721b)` (route): basins, dune populations, ridge orientations, wind deflection field, route shape, river thresholds, lake acceptance.
- Same seed + settings ⇒ **byte-identical** `bed/coarse/fine/water/guide/road` (T2, including shuffled option-object key order).
- Different seed ⇒ different dune layout (16–20 primary splines, different mix realisation), different route (2137–2559 m grand tours), different lakes (0–4)/rivers (0–7)/water share (5.0–6.9 % @R192) — see T1 table in `Proofs/DesertRacing/report.txt`.
- Options (`routeMode, waterMode, duneMix, ridgeCount, oasisCount, routeWidthM, maxGradePct, relief, windAzimuth`) are exposed in the UI and all flow deterministically into the RNG stream or pure maths.

## 7 · Verification evidence (7 tests)

`node RenderDesertRacingProofs.mjs` → **32 PASS / 0 FAIL** (`Proofs/DesertRacing/report.txt`, exit code 0):

| Task test | Proof-suite coverage |
|---|---|
| 1 Seed variation | **T1** — 5 seeds, unique buffer hashes, water 5.0–6.9 %, routes 2137–2559 m |
| 2 Determinism | **T2** — byte-identical 6-channel repeat; key-order invariance |
| 3 Racing spline shaping | **T3** — near-corridor cells modified (45 %) vs far-field (22 %), max grade = clamp (16.00 %), berms 58 % of samples, guide.B 242/255, road ribbon 6586 cells |
| 4 Dune spline shaping | **T4** — spline line rides +16.3 m over ±reach-shifted paths; brink asymmetry stoss curvature 0.08 vs lee −0.22; `ridgeCount` 1→6 authored splines and changes buffers |
| 5 Water integration | **T5** — lakes hydrostatic (σ 0.02 m / 0.37 m vs spill level), rivers descend (net −238.9 m, 10 % ford rises), lake surface never above banks (1.91 % < 2 % bar), river water ≤ 0.9 m, dry mode = 0 wet cells |
| 6 Visual quality | **T6** — 12 CPU renders (3 seeds × aerial/oblique/dune/water) in `Proofs/DesertRacing/t6_*.png` |
| 7 TerrainStudio unbroken | **T7** — 14-preset registry stable, #13 still generates oasis meta, `buildEditableTerrainStudioStack` works for #13/#14, importmap parses + bumped |

Additionally: `node --check` clean on all edited modules; generator runs in plain node at R192/R384/R768
(0.09–1.5 s per generation — interactive).

## 8 · Screenshots / preview

- LIVE PREVIEW (port 8090): `desert-canyons.html` — select map **14**, tweak Route/Water/Dune Mix, click Random seed.
- CPU proof renders (same buffers the GPU uploads): `Proofs/DesertRacing/t6_{aerial,oblique,duneview,water}_seed{555,86021,31337}.png`.

## 9 · Known limitations (honesty notes)

- The dev CPU rasteriser (proof harness only) shows a cosmetic 1-px colour fringe on silhouette/water edges; it is not in the generator buffers and the real viewer renders through the WebGL2 pipeline.
- Lake/river acceptance is grid-resolution sensitive (hydraulic invariants scale with cell size), though budgets keep total water share stable (≈ 5–9 %) across R192–R768.
- CPU hydrology runs at generation time; subsequent live wind/water erosion phases are the existing GPU engine's behaviour, as for every preset.
