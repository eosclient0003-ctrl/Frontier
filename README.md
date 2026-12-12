# Frontier — Procedural World Explorer

Explore two generated Three.js worlds: a stormy **D-Day Fortress & Giant Wall** and an **Underwater Cave Labyrinth**. Choose a biome, adjust **Procedural Level Length** (1–5×), or press **New Assault / R** to build a different battlefield. Every newly started assault gets a fresh, never-reused seed during the session, including when applying a new length or returning to D-Day from underwater. The D-Day biome contains **no vehicles and no sandbags**.

## Unreal-style FreeLook camera (default)

- **Hold right mouse button and drag** to look while moving; double-click the canvas, press **P**, or select **Lock Mouse** to use pointer-lock mouselook. **Esc** releases the mouse.
- **W / A / S / D** fly forward, left, backward, right relative to your view. **Q / E** move vertically down/up; **Space** also moves up. **Shift** boosts movement.
- **Mouse wheel** adjusts fly speed (0.2–8×); the current setting is shown in the HUD. **Middle-mouse drag** trucks/pans the camera.
- FreeLook has **no ground, wall, height, or map-edge collision**: fly over the citadel, into the kill-courts, behind the wall, or out through the cave terrain. **V** toggles FreeLook and grounded Trench Walk (D-Day) / Car Drive (Underwater). Grounded modes retain their respective collisions.
- **1–5** jump to inspection viewpoints. In the fortress, **G** cycles through the five floodlit gate views; underwater, it cycles starting zones. **B** switches biome, **R** regenerates, **H** hides the HUD, and **F** toggles torch/searchlights.

## D-Day Fortress

- **The assault sector is re-planned for every seed.** Its concrete fortifications follow five different polygonal footprints—horseshoe, chevron, dogleg, crown, and angular—with open flanks or almost-enclosed walk-in courtyards, bent returns, faceted command posts, staggered gun pits and turrets. Each site changes position, orientation, handedness, and bunker type. Broken zig-zag trenches, angled communication branches, crescent-shaped dragon's teeth, curved hedgehog patches, and wire following redoubt faces replace uniform straight rows. The radar shows the actual clipped wall segments; collision and graded terrain use those same shapes. Five winding approach corridors remain clear to the illuminated gates. **New Assault / R**, biome switching, and **Apply** on a changed length each mint a different seed; the current one is shown in the HUD.
- The final wall is a **3,612-meter left-to-right array of 129 connected 28-meter modules on each of three defensive tiers**, not a single stretched box. Outer ribbed curtain (24m), second defensive curtain (53m crest), and raised inner citadel keep (88m crest) are separated by paved kill-courts, grates, and stepped foundations. **Five floodlit gates span the main battlefield, with 12 more along the distant wall** (17 aligned entrances on each of the three tiers). They replace actual wall tiles, and each double door has a real opening rather than an opaque backdrop. In Foot Scout mode, the five main gateways have grounded walk-throughs and sloped concrete ramps up through the inner courts and third tier; FreeLook can explore all 17. All 102 floodlight housings have illuminated faces and soft glows; six pooled dynamic lights follow the nearest entrances instead of slowing the whole world. Watchtowers with AP2-4 plaques, cantilevered decks, floodlight masts, riveted bastions, catwalks, battlements, and concertina wire repeat across the array. The arrays are instanced in frustum-cullable chunks.
- Czech hedgehogs have **three mutually orthogonal L-section angle-iron beams** oriented so three ends rest on notched anti-sink footplates. They include open beam-end notches, central triangular gussets, and rivets.
- Buttressed cast-concrete parapets have beveled coping with actual V expansion notches, sloped trapezoidal piers, form-tie pinhole insets, steel glacis plates, and rear firing steps. Joined zig-zag bastion segments add bolted armor straps, embrasures, crenellations, and armored corner bastions.
- A hollow octagonal flak pit has sloped riveted outer facets, recessed steel grating, ladders, quad-gun breeches/drums/barrels, and a radar/fire-control block with a parabolic dish. Tapered olive/ochre autocannon pedestals include panel seams, trunnions, asymmetric gun shields, six smoke tubes, sensor pods, and vented muzzle brakes. Regelbau-style casemates include armored glacis, shadowed gun embrasures, stepped blast roofs, and dogleg rear entrances.
- The battlefield has **seeded, walkable 3D hills and coastal ridgelines** (not just flat ground with painted textures). Hilltops reveal drier turf and chalk; trenches cut into the slopes, bunker pads are graded into the hillside, and all five gate approaches become gentle paved causeways. The minimap shows topographic contours. There are also anti-tank ditches, hedgehog and dragon's-teeth belts, coastal flanks, wire obstacles, craters, stormy skies, and searchlights. **No vehicles or sandbags appear in this biome.**

## Underwater Cave Labyrinth

Procedural, variable-length karst caves have six starting zones (three external entrances and three dead-end spawn coves) converging toward one exit, winding slalom passages, cenote skylights, and buoyant upward-streaming *Macrocystis* giant kelp. Underwater optics include Snell's Window, surface reflection, caustics, and volumetric sun shafts.

**Living reef-fish shoals:** lyretail anthias, blue-green chromis, and reef butterflyfish have volumetric sculpted bodies, paired fins, forked tails, gills, eyes, scale markings, and individually animated fin and tail beats. Seeded, fixed-step boids align, separate, and regroup while steering around cave rock. Approach a school in FreeLook: the fish notice you from a distance, peel sideways around you, and keep clear of the camera even on a fast pass. Species-colored markers track each moving shoal on the cave radar. Start at preset **1** to see fish near the kelp entrance. Toggle **V** if you want the original grounded Car Drive instead of FreeLook.

## Run and verify

```bash
npm install
npm run dev       # http://localhost:5173 (binds 0.0.0.0 for live preview)
npm test          # fortress/gate/camera and fish-anatomy/schooling/avoidance tests
npm run build
```
