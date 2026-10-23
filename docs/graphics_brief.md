# Graphics v1 brief — lighting/effects + richer procedural art

**For:** the agent implementing the graphics upgrade. **Branch:** `claude/graphics-v1`, opened as a PR into `main`.
**Read first:** `AGENTS.md` (rules, architecture, coordinate spaces), then everything under `src/view/`.

## Goal
Make the game look atmospheric and readable *without any external assets*. Everything is
still drawn in code (PixiJS v8 `Graphics` baked to textures, filters, particles). Two tracks:

- **A. Lighting & effects** — mood, depth, feedback.
- **B. Procedural art detail** — recognisable materials, furniture and animated characters.

## Hard constraints (from AGENTS.md — CI enforces most of them)
1. **View-only.** Work in `src/view/` (and `src/style.css` / `index.html` if needed). Do not change
   simulation behaviour: `src/core`, `src/data`, `src/sim` stay functionally identical. If the view
   truly needs data the sim lacks, add a read-only helper or a new *event* on the bus, never logic
   that changes outcomes. Determinism tests and save/load hashes must stay green.
2. **Rules:** no file over 300 lines, sim stays DOM-free, `npm run check` (3× `tsc` + Vitest) passes
   on every commit. `npm run build` passes.
3. **No assets, no network:** no image/audio files, no CDN fonts, no new runtime dependencies except
   `pixi-filters` if genuinely needed (pin an exact version).
4. **Keep the existing rendering contracts:** depth keys (`depth_sorter.ts`), pooled tile sprites
   (`tile_layer.ts`), the UNSEEN / FOG (desaturated 35 %) / VISIBLE / ABOVE states, building
   discovery, multi-floor cutaway, low wall stubs indoors, occluder fading, the flashlight beam.
   Dynamic actors must still render **only** on VISIBLE tiles.
5. **Performance budget:** view work ≤ 4 ms/frame on a mid-range laptop for the neighbourhood map;
   the tile rebuild stays pooled and ≤ 2 ms; nothing static is redrawn per frame; texture memory
   under ~64 MB; works on both WebGPU and the WebGL fallback.

## Track B — procedural art (do this first)
1. **Floors:** 2–4 variants per material chosen by a deterministic tile hash (`(x*73856093 ^ y*19349663) >>> 0`);
   grass tufts and dirt patches, asphalt cracks and oil stains, wood planks with grain, tile grout,
   carpet weave, concrete seams, sidewalk slabs; subtle ambient-occlusion darkening along walls.
2. **Walls:** material-specific faces — siding boards, brick courses with mortar, plaster with
   baseboard and trim; visible wall thickness on the top cap; window frames with sills (and curtains
   on interior faces), panelled doors with handles, broken glass shards, planks with nail heads;
   interior faces slightly different from exterior faces.
3. **Furniture:** a distinct silhouette for every key in `furniture_registry.ts` (fridge, stove with
   burners, sofa with cushions, bed with pillow/blanket, shelves holding items, toilet, desk,
   lockers, crates with slats, tree with layered canopy and trunk, wrecked car with windows/wheels).
4. **Roofs:** read as pitched roofs (ridge shading/shingle rows) rather than flat slabs.
5. **Characters:** procedural humanoids drawn in 8 facing directions with a walk cycle driven by
   `actor.vel` (leg/arm swing), attack and aim poses (weapon visible in hand: bat, knife, axe,
   pistol, shotgun), sneaking crouch, lying (sleep/prone), death. Clothing colours varied by actor id
   hash. Zombies: hunched, torn/stained clothes, per-type silhouettes (Brute bulky, Sprinter lean,
   Screamer gaunt with open mouth, Crawler on the ground dragging). Pre-bake frames to textures
   where possible instead of redrawing `Graphics` every frame.

## Track A — lighting & effects
1. **Soft vision:** smooth brightness falloff toward the vision-cone edge and range limit, and a
   soft edge between VISIBLE and FOG (e.g. a low-res light map render texture, blurred, multiplied
   over the scene) — no hard per-tile staircase at the cone border.
2. **Time-of-day grading:** warm golden dusk/dawn, cool blue night, neutral noon (filter or tint
   palette driven by `ambientLight` + time of day).
3. **Shadows:** cheap projected shadows for walls, furniture and actors following a sun direction
   by day; softer blob shadows at night.
4. **Flashlight:** soft-edged cone in the light map (replacing the hard per-tile warm tint), with
   slight flicker when charge < 15 %.
5. **Particles & decals (view-only, may use `Math.random`):** blood spray on hits and persistent
   floor blood decals (capped, e.g. 200), glass shards on window smash, muzzle flash + smoke,
   wood splinters on barricade/furniture bash, dust when furniture is placed/broken. Drive them
   from existing bus events (`MELEE_HIT`, `SHOT_FIRED`, `SHOT_HIT`, `EDGE_BROKEN`,
   `FURNITURE_CHANGED`, `WOUND_INFLICTED`, `ZOMBIE_KILLED`, ...). Decals must respect cutaway/fog.
6. **Weather:** view-only rain/fog overlay toggled by a debug key, intensity varying slowly.
7. **Camera feel:** small screen shake on gunshots and when the player is hit.

## Process
1. Baseline: run the game (`npm run dev`) and take screenshots with headless Chromium
   (`/opt/pw-browsers/chromium-*/chrome-linux/chrome`, install `playwright-core` outside the repo):
   test house day/night, neighbourhood street, interior, combat with F2 off. Save under
   `docs/screenshots/before/`.
2. Milestones, one or more commits each, `npm run check` green every time:
   M1 floors/walls/roofs → M2 furniture → M3 characters + animation → M4 light map, grading,
   shadows, flashlight → M5 particles, decals, weather, shake.
3. Put pure logic (variant hashing, animation frame selection, particle integration, light-map
   maths) in small view modules with no Pixi imports and **unit-test them** in `tests/`.
4. After each milestone take the same screenshots into `docs/screenshots/after/` and compare.
5. Measure frame cost (add a debug readout of view ms to the F2 HUD) and stay within budget.
6. Update `AGENTS.md`: add a "Phase 8 — Graphics v1" section and update the structure tree.
7. Open a PR into `main` with before/after screenshots and the measured frame cost.

## Out of scope
Gameplay/balance changes, sim logic, Blender or any 3D pipeline, external art packs, audio.
