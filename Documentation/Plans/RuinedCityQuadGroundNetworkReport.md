# Ruined City Quad Ground Network — Architecture, Integration & Verification Report

**TL;DR:** `RuinedCityStreetGenerator.html` now plans streets first, fills every junction with clean convex quads, places all 5–24 facade presets onto yawed street/curve/diagonal lots, paves blocks with 8 untextured patterns, cuts pedestrian and alley-vehicle ramps, and settles rubble on a `0.5 m` ground heightfield plus exact ramp/curb/plinth height lookup. The standalone Node matrix passes **64/64** (`1,157,327` prisms / `14,301,224` triangles audited) and headless WebGL captures across all four presets report `ERRORS: []`, `rigidBelowGround: 0`, and `settledSplinterHeightMismatch: 0`.

| Milestone | Commit | Status |
| :--- | :--- | :--- |
| Baseline restore (`0569fbb` import) + local `vendor/` + preview server `8097` | `b8f0843` → `aa9b5d4` | 🟢 Pushed |
| Geometry, surface, network, validator modules (`3,545` lines) | `13fe9d1` | 🟢 Pushed · 64/64 |
| HTML lot placement, ground merge, heightfield physics, UI, cameras, OBJ | `cf44d01` | 🟢 Pushed · `ERRORS: []` |
| Plan renders, WebGL captures, Markdown Studio report | `Documentation/Plans/RuinedCityQuadGroundNetworkReport.md` | 🏁 This report |

## 1. Module Responsibilities & Pipeline

| File | Responsibility | Key Exports |
| :--- | :--- | :--- |
| `PlanarPolygonPartition.mjs` | XZ clipping, concave→convex partition, exact N-gon obstacle subtraction, junction quad patches, edge-weld audit | `constructJunctionQuadPatch`, `subtractObstaclesXZ`, `verifyConvexXZ`, `auditPolygonEdgeWeldingXZ` |
| `GroundSurfaceBuilder.mjs` | Level constants, road/paver/curb/ramp palettes, prism builders, 8 paving patterns, line-crack banks, winding check | `GROUND_LEVELS`, `GROUND_MATERIAL_SHADES`, `PAVING_PATTERNS`, `constructGroundPrism`, `constructCurbRampQuad`, `crackConvexRegionXZ`, `verifyPrismWinding` |
| `GroundNetwork.mjs` | Street-first planner, miters, arm ribbons, curb/walk carving, blocks, alleys, pinwheel/curve/diagonal lots, ramps, solids, height lookup, audits | `NETWORK_PRESETS`, `planGroundRoadNetwork`, `constructGroundNetworkSolids`, `constructGroundHeightLookup`, `auditGroundNetwork`, `summarizeNetworkForHud` |
| `ValidateGroundNetwork.mjs` | Standalone Node matrix + crack/winding/height/determinism gates (`--report <json>`) | CLI: `node Experimental/RuinedCityStreetGenerator/ValidateGroundNetwork.mjs` |

```text
FACADE_REGISTRY (5 / 8 / 15 / 24 specs) + seed + networkPreset
        │
        ▼
planGroundRoadNetwork ──► street corridors ──► junction miters (100% convex quads)
        │                                          │
        │                                          ▼
        │                              arm stations reuse exact cap R/L
        │                              (two-column quads on wide boulevards)
        ▼                                          │
blocks + alleys + medallions ◄── curb / walk / corner landings carved against road quads + miters
        │
        ▼
placedLots { cx, cz, yaw, footPoly, plinthPoly } ──► transformPolyhedraOntoLot (shared-vertex cache)
        │                                          ──► applyDestructionAndGlassBlast (buildings only)
        ▼
constructGroundNetworkSolids ──► tray + junction quads + road banks + curbs + 8 paving patterns + ramps
        │                            (line cracks at levels 1..3 + blast proximity; never inside miters)
        ▼
constructGroundHeightLookup (0.5 m) ──► CANNON.Heightfield (rigid boulders) + sampleY (ballistic splinters)
```

## 2. Levels, Surfaces & Non-Negotiable Invariants

| Element | Top `y` [m] | Material / Pattern Rule |
| :--- | ---: | :--- |
| Subgrade tray (`bounds ± 1.2 m`) | `0.000` | `subgradeDust` (`0.30 m` thick beneath crack channels) |
| Carriageway (junction `+0.002`) | `0.055` | Boulevard → `roadAsphalt`; street → `roadConcrete`; lane → `roadBasalt` |
| Alley / service cut | `0.095` | `alleySett` / `alleySettAlt` |
| Lot apron / courtyard | `0.150` | Seeded per-block / per-apron pattern from `PAVING_PATTERNS` |
| Sidewalk / corner landing | `0.168` | Boulevard `banded_courses`; lane `running_bond`; street `flagstone_grid` |
| Curb stone | `0.182` | `curbGranite` (boulevard) / `curbStone` |
| Building plinth | `0.240` | Existing `slabConcrete` plinth (`W+0.6 × D+0.6`), part of building solids |
| Curb / alley ramps | `yLow → yHigh` | `constructCurbRampQuad` sloped prisms (`rampConcrete` / `rampClay`), holes subtracted from curb + walk |

- 🔴 **Quads only at junctions:** convex 4-gon miters stay one quad; higher-valence or non-convex miters fan into `[vertex, edgeMid, centre, prevMid]` convex quads. `junctionQuadRatio = 1` on all 64 runs (`3-way ×328`, `4-way ×332`, `5-way ×8`, `6-way ×24`).
- 🔴 **No textures, no road markings, no Voronoi ground cracks:** fracture on ground is jagged **through-line crack banks** (`halfGap 13–17 mm`, `faultDrop 11–15 mm`) only; junction miters never carry `cut` faces (`maxJunctionIntrusion = 0 m²`).
- 🔴 **Strict ground isolation:** roles `ground`, `ground_junction`, `ground_ramp` never enter building booleans, support flood-fill, Voronoi fracture, or rebar spawning; ground meshes receive building shadows without redundant paver self-shadow casting.

| Paving Pattern | Paver / Free-Bedding Coverage | | Paving Pattern | Paver / Free-Bedding Coverage |
| :--- | ---: | :--- | :--- | ---: |
| `flagstone_grid` | `89.1%` | | `banded_courses` | `88.8%` |
| `running_bond` | `84.2%` | | `large_pads` | `91.8%` |
| `herringbone` | `84.8%` | | `hex_pavers` | `87.6%` |
| `basketweave` | `83.8%` | | `terracotta_sq` | `85.7%` |

## 3. Root-Cause Fixes During Junction & Visual Verification

*Severity / defect cost: 🔴 = blocking visual or geometric defect; verification gain: 🔴 = highest (catches silent regressions).*

| Defect | Cost | Root Cause | Fix | Regression Gate |
| :--- | :---: | :--- | :--- | :--- |
| 🐞 Cream flanks beside T through-streets | 🔴 | Collinear T gap fell through `miterCCW.length === N` (`3 === 3`), leaving a triangular miter + diagonal arm cap | Opposite gaps emit two corners (`startC`, `endC`): rectangular T miter, flush perpendicular caps, continuation seams without fake curb quads | `capFlushFailures` (cap endpoints + midpoint on miter edge `≤ 0.03 m`, slant `sin ≤ 0.75`, length `[1.8, 3.0]·halfW`) |
| 🐞 Missing ~`5.7 m` strip across half of street links | 🔴 | `armB.capR/capL` are outward-arm relative; reusing them verbatim at `sign = -1` made the end quad a bowtie dropped by `cleanPolygonXZ` | Order cap `(R, L)` against link `nLeft` (`dot(L - R, nLeft) ≥ 0`) at both ends | `linkRibbonDefects` + `bowtieArmQuads` (fan area vs shoelace, span count, min area) |
| 🐞 Corner landings / walk strips overlapping curved or acute diagonal road ends | 🚩 | Local-tangent corner quads and long acute miters crossed angled end quads (`0.03–5.89 m²`) | `subtractObstaclesXZ` against own road quads + endpoint miters for curb/walk, and against miter + all incident link quads for corner curbs/landings | `curbRoadArea ≤ 0.08 m²` across `curbPieces`, `walkBands`, `cornerLandings` |
| 🐞 Curved ramp toe / plinth height blur | 🚩 | Bilinear/min-corner cell blur; short curved ramp run; unclipped landing precedence | `prismRun = curbW + run + 0.03`, ramp `max(py, roadY)` precedence, 8 m tile exact `sampleY` | Validator ramp monotonicity + endpoint checks; browser `settledSplinterHeightMismatch = 0` |
| 🐞 Street camera tilted up into sky; junction camera behind towers; skew aerial washed out | 🚩 | `maxPolarAngle = 88.9°` clamped upward pitch; low oblique junction eye occluded by adjacent towers; fixed `FogExp2(0.0046)` hid far end of `292 m` district | Flush orbit inertia with damping off; inward-looking downward street pitch; steep `30 m` junction eye; span-scaled aerial, `maxDistance`, fog, sun frustum | `window.__frontierCity.inspect()` camera + multi-preset screenshot review |
| 🐞 4-way `curbQuad` road-overlap hypothesis | ✔️ | Disproved: corner curbs `0.068 m²`, `0` convex intrusions, `0/188` curb bowties | Not patched; kept single-quad X miters | Partition + bbox-filtered `curbRoadArea` audit |

## 4. Standalone Validator Results (Post-Fix)

Matrix: `{5, 8, 15, 24} facades × {boulevard_grid, skew_diagonal, curved_crescent, seeded_unique} × seeds {20261206, 123456, 77, 90210}` at crack level `2`, plus level `0..3`, blast-cutter, winding, height-lookup, and FNV-1a determinism checks on 24-facade districts.

| Gate | Result |
| :--- | :--- |
| Matrix runs | **64 / 64 `ok: true`** · `failures: []` · `26.1 s` total |
| Lots placed | `5/5`, `8/8`, `15/15`, `24/24` on every preset × seed (`missingLots = 0`) |
| Geometry audited | `1,157,327` prisms · `14,301,224` triangles · `0` winding failures |
| Junction / cap / ribbon / intrusion | `junctionQuadRatio = 1` · `capFlushFailures = 0` · `linkRibbonDefects = 0` · `bowtieArmQuads = 0` · `curbRoadArea ≤ 0.08 m²` · crack miter intrusion `0 m²` |
| Plan / solids timing (Node) | `maxPlanMs 34.4 ms` · `maxSolidsMs 429.8 ms` |
| Crack totals (24-facade × 4 presets) | Level `0: 0` · `1: 362` · `2: 622` · `3: 964` (strictly ordered; level `0` has `0` cut faces even with blast cutters) |
| Determinism | Identical options → identical FNV-1a over `faces[].verts` + `cut`; distinct seeds → distinct fingerprints |
| Planar / surface suites | `test-planar.mjs` **15/15** · `test-surfaces.mjs` **all passed** |
| Naming / emoji governance | `0` banned-identifier hits across modules and `87` new HTML declarations (urban noun `setback(s)` retained); `SKILL-Emoji.md` set only |

| 24-Facade Preset (seed `20261206`) | Prisms | Cut Prisms | Blast Line Cracks | Height Lookup | Height Samples (J / Arm / Plinth / Ramp) | FNV-1a |
| :--- | ---: | ---: | ---: | ---: | :--- | :--- |
| `boulevard_grid` | `14,060` | `877` | `9` | `30.5 ms` | `12 / 55 / 24 / 102` (`0` fail) | `432bc51a` |
| `skew_diagonal` | `28,480` | `2,808` | `36` | `45.8 ms` | `15 / 77 / 24 / 108` (`0` fail) | `6e5bb135` |
| `curved_crescent` | `17,981` | `1,365` | `24` | `26.5 ms` | `12 / 55 / 24 / 98` (`0` fail) | `55d439e8` |
| `seeded_unique` | `14,220` | `833` | `9` | `20.4 ms` | `12 / 55 / 24 / 102` (`0` fail) | `648e78a6` |

## 5. Live WebGL, Physics & Export Verification

Headless Chromium (`1440×900`, ANGLE SwiftShader WebGL2) against `ServePreview.py` (`0.0.0.0:8097`), driving real UI controls and `window.__frontierCity.inspect()`:

| Browser Check | Observed Result |
| :--- | :--- |
| Default `new_a` + `boulevard_grid` | `5/5` lots · `6,054` ground prisms / `73,292` tris · plan `28.8 ms` · ground+lookup `203 ms` · `25–27 FPS` (software GL) |
| Fast-forward settle (`240` steps) | `97%` rigid settled · `rigidBelowGround = 0` · `settledSplinterHeightMismatch = 0` (`322` settled splinters checked) |
| Live crack-level slider (`0 → 2 → 3`) | `0 → 39 → 75` line cracks; ground-only rebuild (buildings + rubble untouched) |
| `all_24` + `skew_diagonal` | `24/24` lots · `8` blocks · `8` paving patterns · `7×3-way, 6×4-way, 1×5-way, 1×6-way` · `~25 FPS` |
| `all_24` + `curved_crescent` | `24/24` lots · `18,032` prisms · `~1.21 M` rendered tris · `rigidBelowGround = 0` · `3` blast line cracks · `25 FPS` |
| `all_15` + `seeded_unique` | `15/15` lots · N/S/E/W lobby frontages (`0° / 180° / -90° / 90°`) · `rigidBelowGround = 0` · `26 FPS` |
| Ground rebar / role isolation | `groundRoles: ["ground", "ground_junction", "ground_ramp"]` · zero rebar bars emitted for ground |
| OBJ export (`btnExportObj`) | `RuinedCityStreet_boulevard_grid_5Bldgs.obj` (`30.48 MB`, `898,221 v` / `299,407 f`) with groups `GroundRoadNetworkCurbsPavingRamps` (`219,876 v`, `y ∈ [-0.30, 0.186]`), `HollowedBuildingsAndRebar`, `SettledVoronoiAndGlassRubble` |
| Console / page / request errors | `ERRORS: []` across every step |

💡 **Ground cache key:** `preset | effectivePreset | specCount | seed | crackLevel | cutter signature`. Rebar, blast-radius, and Voronoi slider releases reuse cached ground geometry; cutter changes or crack-level changes rebuild ground deterministically via `constructNetworkRng` without consuming the building PRNG.

## 6. Visual Evidence

### 6.1 Exact 2D Plan Audits (24/24 Lots; red tick = lobby frontage)

| Boulevard Quad Grid | Skewed Grid + Diagonal Avenue |
| :---: | :---: |
| ![Boulevard plan](../../Exhibits/Images/RuinedCityGroundNetwork/PlanBoulevardGrid.png) | ![Skew plan](../../Exhibits/Images/RuinedCityGroundNetwork/PlanSkewDiagonal.png) |
| **Curved Crescent** | **Seeded Unique** |
| ![Curved plan](../../Exhibits/Images/RuinedCityGroundNetwork/PlanCurvedCrescent.png) | ![Unique plan](../../Exhibits/Images/RuinedCityGroundNetwork/PlanSeededUnique.png) |

### 6.2 Live WebGL Captures

| Default Street Corridor | 4-way X Junction, Corner Ramps & Settled Shards |
| :---: | :---: |
| ![Default street](../../Exhibits/Images/RuinedCityGroundNetwork/WebGlDefaultStreet.png) | ![Grid junction](../../Exhibits/Images/RuinedCityGroundNetwork/WebGlGridJunctionRamps.png) |
| **24-Building Skew District** | **6-way Diagonal Quad Fan (UI hidden)** |
| ![Skew aerial](../../Exhibits/Images/RuinedCityGroundNetwork/WebGlSkew24Aerial.png) | ![Skew 6-way](../../Exhibits/Images/RuinedCityGroundNetwork/WebGlSkewSixWayJunction.png) |
| **24-Building Curved District** | **Curved Boulevard Crossing (UI hidden)** |
| ![Curved aerial](../../Exhibits/Images/RuinedCityGroundNetwork/WebGlCurved24Aerial.png) | ![Curved junction](../../Exhibits/Images/RuinedCityGroundNetwork/WebGlCurvedJunction.png) |
| **Seeded Unique 15: Street-Facing Lobby Portal** | |
| ![Unique street lobby](../../Exhibits/Images/RuinedCityGroundNetwork/WebGlUnique15StreetLobby.png) | |

## 7. Reproduce

```bash
# Standalone geometry / physics-lookup gate (~26 s)
node Experimental/RuinedCityStreetGenerator/ValidateGroundNetwork.mjs --report /tmp/network-validation.json

# Interactive generator preview (ES modules + local three / cannon-es vendor)
python3 Experimental/RuinedCityStreetGenerator/ServePreview.py --port 8097

# Rebuild this report into Markdown Studio, then browse live on port 8080
python3 Automation/BuildMarkdownViewer.py
python3 Automation/ServeMarkdownStudio.py --host 0.0.0.0 --port 8080
```

⚠️ **Scope note:** the earlier reverted ±Z-only placement, crack-through-junction, inverted south-ramp, and ground-into-building-destruction defects (`cdbb805` / `a999f76`) were not re-applied. Physical-GPU frame timing is not claimed; FPS above is software SwiftShader in the headless sandbox.
