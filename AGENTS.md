# AGENTS.md — Master Architecture & Phased Implementation Plan (rev. 2)
**Project:** 2.5D Post-Apocalyptic Survival RPG (Isometric Multi-Floor Simulation)
**Inspiration:** *Project Zomboid* meets classic isometric CRPGs
**Tech Stack:** TypeScript 5 (strict), PixiJS v8 (WebGPU → WebGL fallback), Vite 7, Vitest 3

> Revision 2 corrects contradictions in the original plan (body-region count, chunk depth,
> missing door/window state, stair geometry, timing units, phase ordering of shared modules)
> and pins every number an implementer would otherwise have to guess. See §7 for the change log.
>
> **Status:** Phases 1–27 implemented; `npm run check` = 3 strict typechecks + 758 Vitest tests.

---

## 1. GLOBAL AGENT RULES (STRICT ENFORCEMENT)

1. **Strict headless separation**
   - `src/core/`, `src/data/` and `src/sim/` MUST NEVER import `pixi.js` or touch `window`,
     `document`, `localStorage` or any DOM API. Enforced twice:
     `tsconfig.sim.json` compiles those folders **without the DOM lib**, and
     `tests/architecture.test.ts` scans imports.
   - The simulation is 100% deterministic: no `Math.random()`, no `Date.now()` in `src/sim`.
     All randomness flows through the seeded `Rng` stored in `GameState`.
   - The sim never reads devices. The view converts input into a `PlayerIntent` per tick.
2. **File size & modularity** — no source file may exceed **300 lines** (enforced by
   `tests/architecture.test.ts`). Prefer pure functions over plain data; no deep class hierarchies.
3. **PixiJS v8 standards** — async init: `await app.init({ preference: 'webgpu', ... })`.
   Procedural textures are generated once and `.destroy()`ed with the renderer; sprites are pooled.
4. **Coordinate spaces**
   - **World:** continuous `(x, y, z)`; `x` = East, `y` = South (tile units), `z` = floor level.
     `pos.z` is fractional only while on a staircase; `actor.level` is the integer floor.
   - **Screen:** pixels, used exclusively inside `src/view/`.
5. **Time units** — fixed **60 Hz** step. One tick = 1/60 *sim second* = 1 *game second*
   (so 1 real second = 1 game minute; a game day = 24 real minutes).
   Combat, movement, bleeding and stamina use **sim seconds**; hunger, thirst, fatigue,
   healing and infection use **game seconds**.
6. **Phase discipline** — implement only the active phase’s features, but shared contracts
   listed for a phase (types, bus, RNG) must be complete when introduced.
7. **Definition of done** — `npm run check` (3 × `tsc` + Vitest) passes; each phase’s
   verification criteria have automated tests where the behaviour is headless.

---

## 2. REPOSITORY STRUCTURE

```text
project-root/
├── AGENTS.md  package.json  tsconfig.json  tsconfig.sim.json  tsconfig.test.json
├── vite.config.ts  index.html
├── tests/                          # Vitest (Node) — one file per system + architecture rules
└── src/
    ├── main.ts                     # Boot, fixed-step Sim→View loop, hotkeys, menus, save slots, autosave
    ├── style.css                   # DOM UI styling
    ├── core/                       # Pure, dependency-free
    │   ├── types.ts                # Vec2/Vec3/AABB, TileFlags, SeenState, TileCell, BodyRegionId, Wound, EdgeRef
    │   ├── iso_math.ts             # 2:1 dimetric projection, depth keys
    │   ├── event_bus.ts            # Strongly-typed synchronous pub/sub
    │   ├── rng.ts                  # Mulberry32 (state = one uint32)
    │   ├── clock.ts                # 60 Hz clock, day/time, ambient daylight curve
    │   ├── vec.ts  base64.ts  rle.ts  # Small math helpers; typed-array codecs for saves (raw, run-length)
    ├── data/                       # Static registries (pure data)
    │   ├── item_types.ts           # ItemDef / WeaponStats / WearStats contracts
    │   ├── items_registry.ts       # Weapons, ammo, food, medical, materials (+ merges items_gear)
    │   ├── items_gear.ts  books_registry.ts   # Clothing, armour, bags, repair; literature (+ merges books)
    │   ├── items_county.ts  vehicles_registry.ts  animals_registry.ts # County gear, vehicles, wildlife
    │   ├── zombies_registry.ts     # Shambler, Sprinter, Brute, Screamer, Crawler, Riot, Bloater, Stalker, Soldier
    │   ├── skills_registry.ts      # Skills, XP thresholds/awards, occupations, traits
    │   ├── buildings_registry.ts   # Building archetypes, guaranteed loot, lot mix, car loot
    │   ├── rooms_registry.ts       # Room types: floor, furniture rules, loot tables
    │   ├── furniture_registry.ts  structures_registry.ts   # Furniture & buildable carpentry defs
    │   ├── buildings_county.ts  rooms_county.ts  # Prison buildings/rooms, farm co-op
    │   └── materials.ts            # Floor / wall material ids and colours
    ├── sim/
    │   ├── game_state.ts           # Root serializable state + entity interfaces
    │   ├── save_load.ts            # serialize / deserialize / hashState (strings only), version migrations
    │   ├── settings.ts             # Game mode, difficulty presets, living-world flag
    │   ├── stats.ts  campaign.ts  tutorial.ts   # Run statistics; campaign chain, First Night tutorial
    │   ├── sim_loop.ts             # Simulation: tick order, FoV refresh, bodies, corpses
    │   ├── spawn.ts  spawn_county.ts  spawn_entities.ts  # New game (fixed maps / county); factories
    │   ├── context.ts  events.ts  intent.ts  # SimContext, SimEvents + sound radii, PlayerIntent
    │   ├── world/
    │   │   ├── chunk_manager.ts    # WorldGrid of 32×32×4 SoA chunks
    │   │   ├── tile_flags.ts       # Edge semantics: movement/vision blocking, structures
    │   │   ├── stairs.ts           # StairRun geometry and carving
    │   │   ├── raycast.ts          # Edge-aware DDA traversal: LoS, walkability, occlusion
    │   │   ├── fov.ts              # Vision cone + awareness + vertical sightlines
    │   │   ├── construction.ts     # Doors/windows, barricades, bash damage
    │   │   ├── fire_spread.ts  fire_spill.ts  fire_collapse.ts  # Spreading fire; Molotov splash catches walls; burnt floors, stairs & roofs collapse
    │   │   ├── world_builder.ts    # Carving helpers (shells, walls, furniture)
    │   │   ├── test_map.ts         # Phase 1 hand-made fixture
    │   │   ├── proc_gen.ts  building_gen.ts  furnisher.ts  map_types.ts  # Phase 5 generator
    │   │   ├── proc_population.ts  # Player home, zombies, survivors, raider gang
    │   │   ├── streaming.ts  stream_types.ts  # Sector generation on approach, chunk (de)activation, migrants
    │   │   ├── environment.ts  seasons.ts  map_notes.ts # Weather, utilities, seasons, custom map notes & noise
    │   │   └── county/             # County plan (12×12 sectors), terrain fields, road routing,
    │   │                           #   sector generators: town, rural, special, prison, co-op (+ helpers / props)
    │   ├── entities/
    │   │   ├── actor.ts  movement.ts  separation.ts   # Spatial entity, collision, stairs
    │   │   ├── player_controller.ts                   # Intent → stance/move/combat/actions
    │   │   ├── body_health.ts  body_penalties.ts      # 12 regions, wounds, treatment, penalties
    │   │   ├── survival_vitals.ts                     # Endurance, hunger, thirst, fatigue, pain, infection
    │   │   ├── inventory.ts  actions.ts  interactions.ts  ui_commands.ts
    │   │   ├── rest_and_light.ts                      # Sleeping in beds, battery flashlight
    │   │   ├── carpentry.ts                           # Crates, lifting/placing furniture, furniture HP
    │   │   ├── placement.ts                           # Click-to-place: targets, reach, why-not, PLACE dispatch
    │   │   ├── wearables.ts  item_condition.ts        # Clothing/armour/bags; weapon durability
    │   │   ├── food.ts  crafting.ts  locks.ts         # Spoilage/cooking; recipes; locked doors
    │   │   ├── throwables.ts                          # Alarm clocks, firecrackers, Molotovs, fire
    │   │   ├── item_info.ts                           # Read-only UI facts: spoil clocks, condition, gear compare, notes
    │   │   ├── body_temperature.ts  utilities.ts      # Wetness / cold; generators, campfires, barrels, fridges, radio
    │   │   ├── moodles.ts  reading.ts  traps.ts   # Mental vitals, reading, defensive ground traps
    │   │   ├── building.ts  farming.ts  vehicle.ts  animals.ts  fishing.ts  foraging.ts # Base, vehicles, wilderness
    │   │   ├── wildlife.ts                            # Deer/rabbit/crow spawns near the player; prunes far animals
    │   │   └── skills_tracker.ts  skill_hooks.ts      # XP ledger + event-driven learn-by-doing
    │   ├── combat/
    │   │   ├── combat_resolver.ts  # Melee arcs, stamina, shove / knockdown / stomp
    │   │   ├── firearms.ts         # Scatter cone, raycast shots, reload
    │   │   └── damage.ts           # Shared damage + wound creation
    │   └── ai/
    │       ├── pathfinder.ts  binary_heap.ts  steering.ts   # 3D A* across floors/stairs/doors
    │       ├── perception.ts  zombie_fsm.ts  zombie_modes.ts  animal_brain.ts # Senses + FSM + wildlife AI
│       ├── scent.ts  zombie_memory.ts                   # Player scent trail, 3h target memory, noise heat
    │       ├── meta_director.ts  flow_field.ts              # Off-screen hordes, meta-events, BFS horde flow fields
    │       ├── npc_brain.ts  npc_trade.ts                   # Survivor AI + barter
    │       ├── npc_companion.ts  companion_orders.ts  factions.ts # Recruiting, orders, factions
    └── view/
        ├── iso_renderer.ts         # Application, camera, zoom, shake, per-storey containers, rebuild scheduling
        ├── textures.ts  tex_codes.ts  color.ts  # Baked texture bank (normal + fog tone) + numeric lookup codes
        ├── tile_layer.ts  tile_scan.ts  sprite_pool.ts  tile_rules.ts  # Pooled architecture sprites; discovery; roof cache; stair fade, road dashes, sun pools
        ├── actor_layer.ts          # Layered procedural characters (shared GraphicsContexts, tinted)
        ├── depth_sorter.ts         # zIndex keys for each storey's sorted object layer
        ├── cutaway.ts              # Multi-floor cutaway + occluder fading
        ├── wall_holes.ts           # Bullet holes on the camera-facing wall face (store in fx/fx_state)
        ├── wall_marks.ts  graffiti_source.ts  # Decor/graffiti per wall face; read-only sim facts for warnings
        ├── lighting_mask.ts        # UNSEEN / FOG / VISIBLE / ABOVE visibility rules
        ├── frame_stats.ts          # F2 view / rebuild timing
        ├── combat_overlay.ts       # Aim arc, tracers
        ├── hazard_layer.ts         # Fires and ticking distractions
        ├── wire_layer.ts           # Copper wire nodes, solar panels and their cables
        ├── crop_layer.ts           # Planted crops by growth stage (depth-sorted per storey)
        ├── debug_overlay.ts        # F2: sound rings, AI paths, hordes
        ├── input.ts  input_gamepad.ts            # Keyboard/mouse & Gamepad → PlayerIntent (rebindable keys)
        ├── placement_mode.ts       # Ghost placement mode (LMB place, RMB/Esc cancel); facing frozen in panels
        ├── prefs.ts  storage.ts    # Player prefs + key bindings (localStorage); IndexedDB save slots, records
        ├── art/                    # Procedural art baked to textures / contexts (Phase 8)
        │   ├── variants.ts         # PURE: tile hash, variants, art RNG, hip-roof heights, road-line axis
        │   ├── flora.ts            # PURE: tree species/size per tile, season phases, foliage palettes, ground cover
        │   ├── tree_art.ts  ground_cover.ts   # Seasonal trees & bushes (lazy, per season); snow / leaf overlays
        │   ├── iso_draw.ts  floor_art.ts  wall_art.ts  wall_detail.ts  roof_art.ts
        │   ├── furniture_art.ts  furniture_kit.ts  furniture_home.ts  furniture_misc.ts
        │   ├── furniture_vehicles.ts  vehicle_kit.ts   # Cars from tapered prisms (glass cabins, sloped screens)
        │   ├── wall_decor.ts       # Paintings, clock, poster, shelf, mirror on interior walls
        │   └── character_art.ts  weapon_art.ts
        ├── anim/                   # PURE: pose.ts (8 dirs, pose/frame choice), skeleton.ts, looks.ts, gait.ts (animal walk / hop)
        ├── light/                  # light_math.ts (PURE), light_map.ts (blurred), shadows.ts, power_lookup.ts
        ├── fx/                     # particles.ts, fx_state.ts, fx_events.ts (PURE); fx_layer.ts,
        │                           #   fx_textures.ts, weather_layer.ts
        ├── audio/                  # Procedural Web Audio (no asset files)
        │   ├── audio_engine.ts  sfx.ts  sound_director.ts
        │   └── spatial.ts          # Pure distance/floor/pan rules (unit-tested)
        └── ui/                     # DOM overlay UI
            ├── hud_overlay.ts  body_diagram_ui.ts  inventory_ui.ts
            ├── character_ui.ts  menu_ui.ts  dom.ts
            ├── item_rows.ts  trade_view.ts  # Inventory rows, worn gear; barter/recruit view
            ├── vehicle_view.ts     # F at a vehicle: fuel, parts, hotwire / refuel / repair / armor, trunk
            ├── world_map_ui.ts  journal_ui.ts  hints_ui.ts  # County map (M), journal (J), first-day tips
            └── settings_ui.ts  pause_ui.ts  # Settings form (audio, hints, key bindings); Esc pause menu
```

---

## 3. SHARED DATA CONTRACTS (`src/core/types.ts`)

```typescript
export interface Vec2 { x: number; y: number; }
export interface Vec3 { x: number; y: number; z: number; }

// A tile stores only its NORTH and WEST edge. The south edge of (x,y) is the north edge
// of (x,y+1); the east edge is the west edge of (x+1,y). One structure per edge.
export enum TileFlags {
  NONE = 0, SOLID_FLOOR = 1<<0, WALL_NORTH = 1<<1, WALL_WEST = 1<<2,
  WINDOW_NORTH = 1<<3, WINDOW_WEST = 1<<4, DOOR_NORTH = 1<<5, DOOR_WEST = 1<<6,
  STAIRS_UP = 1<<7,      // part of a stair run at this level
  STAIRS_DOWN = 1<<8,    // stairwell opening above a run (no floor)
  BLOCKS_VISION = 1<<9, BLOCKS_MOVEMENT = 1<<10, INTERIOR_TILE = 1<<11,
  OPEN_NORTH = 1<<12, OPEN_WEST = 1<<13,       // door/window open
  BROKEN_NORTH = 1<<14, BROKEN_WEST = 1<<15,   // door/window destroyed
  ROOF = 1<<16,                                // render-only roof slab
}
export enum SeenState { UNSEEN = 0, FOG = 1, VISIBLE = 2 }

// Storage is struct-of-arrays per chunk; TileCell is a read-only snapshot.
export interface TileCell {
  floorId: number; northId: number; westId: number; furnitureId: number;
  flags: number;
  barricadeNorth: number; barricadeWest: number;  // plank HP per edge (25 per plank, max 100)
  edgeHpNorth: number; edgeHpWest: number;        // door 60 / window 8
  buildingId: number;                             // 0 = outdoors (drives cutaway)
  seenState: SeenState;
}

export enum BodyRegionId { Head='HEAD', Neck='NECK', TorsoUpper='TORSO_UPPER', TorsoLower='TORSO_LOWER',
  ArmLeft='ARM_L', HandLeft='HAND_L', ArmRight='ARM_R', HandRight='HAND_R',
  LegLeft='LEG_L', FootLeft='FOOT_L', LegRight='LEG_R', FootRight='FOOT_R' }   // 12 regions

export type WoundType = 'SCRATCH' | 'LACERATION' | 'DEEP_WOUND' | 'BITE' | 'FRACTURE';
export interface Wound {
  type: WoundType; bleedRate: number /* health per SIM second */; pain: number;
  isBandaged: boolean; bandageDirty: boolean; isDisinfected: boolean; isStitched: boolean; isSplinted: boolean;
  causesZombieInfection: boolean; age: number; bandageAge: number; healRemaining: number; // game seconds
}
```

**Edge semantics** (`tile_flags.ts`): WALL blocks movement + vision (stair *railings* block
movement only). DOOR blocks both unless open/broken. WINDOW blocks movement unless open/broken,
never blocks vision (glass). Any barricade (> 0 HP) blocks movement; barricade
**≥ 30 HP (2 planks)** blocks vision.

---

## 4. CORE SYSTEM SPECIFICATIONS

### A. Isometric projection (`iso_math.ts`)
- `TILE_WIDTH = 64`, `TILE_HEIGHT = 32`, `FLOOR_HEIGHT_PX = 96`.
- World→screen: `sx = (x − y)·32`, `sy = (x + y)·16 − z·96`. Screen→world on floor z:
  `ay = sy + z·96; x = ½(sx/32 + ay/16); y = ½(ay/16 − sx/32)`.
- Depth key: `z·100000 + (tileX + tileY)·100 + layerOffset (+ fraction·20)` using **integer tile
  coordinates** (continuous x+y mis-sorts actors against thin walls). Layers: floor 0,
  walls 10/11, planks 15, stairs 20 (in front of their tile's back-edge walls), furniture 30, corpses 40, actors 50–70.
- Input mapping: W = world (−1,−1) = straight up the screen; D = (+1,−1); S/A mirror.

### B. Multi-floor world
- `WorldGrid` = grid of **32 × 32 × 4** chunks (z = 0..3). Out-of-bounds reads are empty air.
- **Stairs** (`StairRun {x,y,z,dir,length}`): bottom tile (x,y,z), ascends `length` tiles in `dir`,
  exits onto the landing at z+1. Run tiles carry `STAIRS_UP`; tiles above carry `STAIRS_DOWN`
  (no floor). Runs are enclosed by railings; elevation `pos.z = z + progress` is continuous.
- **Cutaway:** while the viewer stands on an `INTERIOR_TILE` at floor L, every tile/wall above L
  belonging to the same `buildingId` is culled (within 6 tiles only for interiors without a
  building id); other buildings whose roof or upper storeys cover the viewer fade as a whole. Upper geometry that would
  cover the player on screen is faded to α = 0.28. Indoors, the walls of the viewer’s building
  that stand between the player and the camera render as low stubs (PZ-style wall cutaway);
  outdoors, walls covering the player fade. Unexplored floor on the viewer’s storey renders
  black (hides the storey below). Storeys above the viewer follow building discovery: hidden
  until any tile of (or beside) the building was seen, fogged while out of view, lit in view.
- **Procedural furnishing:** rooms come from BSP subdivision with one door per split
  (guaranteed connectivity). Furniture is placed flush against walls (north/west preferred),
  never on door or stair clearance tiles, and is rejected if it disconnects any free room tile.

### C. Vision (`fov.ts`)
- 200° cone around `facing`, range `18 · (0.3 + 0.7·ambient)` tiles (+trait bonus), plus a 360°
  awareness radius of 5.0 tiles. Occlusion via exact thin-wall DDA rays to the tile centre and
  4 inset corners (permissive). Recomputed every 3 ticks (20 Hz) and on floor change.
- Vertical sightlines: a visible tile with no floor (open air beside an upper storey, or a
  stairwell) also reveals the tile below — looking out of a z=1 window shows the street.
- Render states: UNSEEN = black; FOG = static architecture only, desaturated at 35 %;
  VISIBLE = full colour × daylight; dynamic actors render **only** on VISIBLE tiles.
- Daylight: `0.15 + 0.85·(½ − ½cos(2π·t/day))` → 1.0 at noon, 0.15 at midnight.

### D. Anatomical health & vitals
| Wound | Bleed (HP/s) | Pain | Heal (game h) | Zombie infection chance |
|---|---|---|---|---|
| Scratch | 0.04 (clots after 30 s) | 10 | 4 | 15 % |
| Laceration | 0.18 (**neck 1.75 → death < 60 s**) | 20 | 10 | 25 % |
| Deep wound | 0.45 (needs stitches) | 35 | 24 | — |
| Bite | 0.30 | 30 | 30 | **95 %** |
| Fracture | 0 | 50 | 72 (needs splint) | — |
- Treatments: bandage (laceration ×0.04, bite ×0.08, deep ×0.3 bleed; dirty ×2), disinfect,
  stitch (stops bleeding), splint. Bandages turn dirty after 2 game hours. A bandaged laceration or
  bite still oozes (health drain) but no longer counts as *bleeding* (sleep, natural healing, warnings);
  an open wound or an unstitched deep wound does. Feral-dog bites raise `WOUND_INFLICTED` like any wound.
- Penalties: melee swing speed ×0.65 per injured arm; firearm scatter +25 % per injured arm;
  leg/foot wounds slow movement; unsplinted leg fracture → ×0.4 speed and **no sprint**.
- Infection reaches 100 (death) over 2 game days. Vitals: hunger +100/41.7 h,
  thirst +100/25 h, fatigue +100/16.7 h; hunger/thirst > 60 lower the endurance cap and > 50
  slow its recovery.

### E. Deliberate combat
- Movement: walk 2.8, sprint 4.6 (drains 8 endurance/s), sneak 1.3, `AIM_STANCE` = 45 % of walk.
- Melee: windup = 40 % of swing time, endurance cost `2 + 3.5·weight`; below 25 endurance swing
  speed −35 % and damage −50 %. A swing that hits nothing smashes a closed window in reach.
- Shove (Space): 120° arc, 1.25 tiles, 55 % knockdown → `PRONE` 2.5 s (Brutes need 2 shoves
  within 4 s). Space over a prone zombie = Ground Stomp to the HEAD for 3.0× damage.
- 9mm pistol (Left-Click while aiming): hitscan with scatter `6° × injuries × (1.6 → 0.6 aim
  settle) × skill`, bullets stop at walls/doors, shatter glass, 80-tile gunshot.

### F. Sound & zombies
- Radii: sneak 2, walk 5, sprint 12, melee 8, window smash 25, 9mm 80, shotgun 120,
  rummage 4, hammering 18, bash 10, shriek 65, meta-event 160.
- Hearing: `radius · archetype.hearing · 0.65^walls · 0.6^floors` (dormant ×0.6).
  Shrieks and meta-events ignore occlusion.
- Sight: archetype range × `(0.35 + 0.65·ambient)`, ×0.55 vs sneaking, ×0.85 vs indoor
  targets, cone 100–130°, plus 1.2-tile proximity sense (0.72 vs sneakers).
- FSM: `DORMANT → WANDER → INVESTIGATE_SOUND → PURSUE → ATTACK`, plus `BASH`, `SCREAM`, `PRONE`.
  A* (≤ 6 path requests per tick) treats closed doors/windows/barricades as bashable edges.
- MetaDirector: hordes live 10–26 tiles outside the map; noise with radius ≥ 30 pulls every
  horde within 2.5× radius at 1.4 tiles/s; they materialise on the nearest street-edge tile
  (≤ 160 active zombies). Sirens/helicopters every 5–9 game hours.

---

## 5. PHASE-BY-PHASE IMPLEMENTATION PLAN
Feed phases sequentially; do not advance until every verification criterion passes.

### PHASE 1 — 3D Isometric Grid, Multi-Floor Cutaway & Movement
**Build:** scaffold (`package.json`, 3 tsconfigs, `vite.config.ts`, `index.html`), `core/*`
(types, iso_math, rng, clock), `chunk_manager`, `tile_flags`, `stairs`, `world_builder`,
`test_map`, `actor`, `movement`, minimal `game_state`/`sim_loop`/`intent`, and the view
(`iso_renderer`, `textures`, `tile_layer`, `actor_layer`, `depth_sorter`, `cutaway`, `input`).
**Test map** (1 chunk): street + sidewalks (y 22–28), yard, 2-storey house `x,y ∈ [10,18)`,
front door `DOOR_NORTH (14,18,0)`, 3-tile stair run ascending south from `(11,11,0)` to the
landing `(11,14,1)`, furnished z=1, roof at z=2.
**Verify:** `npm run dev` shows a PixiJS v8 canvas at 60 fps · WASD movement collides with thin
walls and passes open doorways (F opens doors) · entering the ground floor hides z ≥ 1 ·
climbing the stairs elevates smoothly to z = 1, reveals that storey and still hides the roof.
**Tests:** `iso_math`, `chunk_manager`, `movement`.

### PHASE 2 — Vision Cone, Line-of-Sight & Time/Lighting
**Build:** `raycast`, `fov`, `clock` daylight, `lighting_mask`; 5 DORMANT dummy zombies on the
test map (kitchen, living room, upstairs, behind the west wall, across the yard).
**Verify:** the cone sweeps with the mouse and through windows · zombies behind the player or
behind walls/closed doors are never drawn, even in FOG rooms · looking through a window reveals
that room only. **Tests:** `fov`, `clock_rng_bus`.

### PHASE 3 — Anatomical Health, Survival Vitals & Deliberate Combat
**Build:** `event_bus` sound events, `body_health`, `body_penalties`, `survival_vitals`,
`combat_resolver`, `firearms`, `damage`, `actions`, `hud_overlay`, `body_diagram_ui` (H).
**Verify:** RMB enters AIM_STANCE; LMB swings and drains endurance · Space shoves to PRONE;
Space over a prone zombie stomps the head · a zombie hit creates a specific wound on a specific
region that bleeds until bandaged in the H menu. **Tests:** `body_health`, `combat`.

### PHASE 4 — Zombie Ecology, Sound Bus & Off-Screen Meta-Director
**Build:** `zombies_registry`, `perception`, `pathfinder`, `steering`, `zombie_fsm`,
`zombie_modes`, `meta_director`, `debug_overlay` (F2).
**Verify:** sneaking behind shamblers avoids detection; sprinting or smashing a window makes
them path into the house (via stairs to z=1) · a pistol shot shows an 80-tile ring in F2 and
hordes reach the street edges within 30 s · screamers shriek and pull dormant zombies into
INVESTIGATE_SOUND. **Tests:** `pathfinder`, `zombie_ai`, `meta_director`.

### PHASE 5 — Hybrid Procedural Map, Looting & Carpentry/Barricading
**Build:** `buildings_registry`, `furniture_registry`, `proc_gen`, `building_gen`, `furnisher`,
`inventory`, `interactions` (F: 2.0 s scavenge, rummage radius 4), `construction` (B: hammer +
2 nails + 1 plank → +25 HP, max 4 planks, hammering radius 18), `inventory_ui` (I).
**Neighbourhood:** 96×96 tiles (3×3 chunks), minor roads at 20–22 / 73–75 and a 5-lane main cross
at 44–48 (all reach the map edge), 16 lots → 9 two-storey houses, a 2-storey clinic, a 2-storey
hardware store, a corner grocery and 4 parks; hardware store and clinic pharmacy have
guaranteed hammer/nails/planks and bandage/disinfectant/sutures/splint.
**Verify:** deterministic from seed with furnished multi-storey rooms and clear doors/stairs ·
tools from the hardware store, medicine from the clinic · B boards ground-floor windows
(visible planks, vision blocked at 2+ planks, zombies must bash through). **Tests:** `proc_gen`,
`inventory_construction`.

### PHASE 6 — Learn-by-Doing Progression, Rare Human NPCs, Save/Load
**Build:** `skills_registry`, `skills_tracker`, `skill_hooks`, `npc_brain`, `npc_trade`,
`save_load`, `character_ui` (K), barter mode of `inventory_ui` (T), F5/F9 in `main.ts`.
XP thresholds `[0,60,160,320,560,900,1350,1950,2700,3600,4800]`; awards in `skills_registry`.
NPCs (1–2): FRIENDLY_TRADER (markup 1.15), CAUTIOUS_NEUTRAL (1.5), HOSTILE_RAIDER; flee when > 3
zombies within 5 tiles, fight closer threats, bandage themselves when safe.
Flee has hysteresis (≥ 4 s, until ≤ 2 zombies within 8 tiles) and re-homes the NPC; dead
survivors leave a lootable “Body of …” container with their gear.
**Verify:** actions raise XP bars and mechanical stats · NPCs fight, flee and trade · F5 saves the
whole world (floors, zombies, barricades, wounds, RNG) and F9 restores it exactly (hash-equal
continuation). **Tests:** `skills`, `npc`, `save_load`, `architecture`.

### PHASE 7 — v0.2 Gap Fixes: Sleep, Flashlight, Audio, Crates & Furniture
**Build:** `rest_and_light`, `carpentry`, `view/audio/*`, HUD/inventory additions.
- **Sleep:** F on a bed (fatigue ≥ 25, not bleeding, no zombie in sight within 12 tiles).
  Fatigue −100 per 8 game hours; the view fast-forwards time ×40 (`main.ts`). Wakes at
  fatigue ≤ 1, on any movement, on injury, or on a sound within 50 % of its radius
  (×0.6 per floor) — sirens and helicopters included. FoV is empty while asleep. Fatigue > 70
  now also lowers the endurance cap (−0.5 per point).
- **Flashlight** (everyone starts with one at 70 %; Flashlight/Battery in loot): V toggles;
  drains 100 % per 8 game hours; Battery (Use) refills. While on, FoV range uses light
  `max(ambient, 0.85)`, a 60° / 14-tile beam is drawn warm-lit, and zombies see the carrier as
  if in full daylight.
- **Crates:** inventory button; Hammer + 3 planks + 4 nails, 3 s (−6 %/Carpentry level),
  hammering noise, empty "Crate" container on the faced tile, +25 Carpentry XP.
- **Furniture moving:** G lifts the faced indoor furniture (contents included) and puts it
  down on a free faced tile; carrying = ×0.55 speed, no sprint/aim/attack. Zombies may path
  through movable furniture (A* cost +10) and smash it (40 HP; bash damage 2 × barricade
  multiplier), leaving a lootable "Wreckage" container.
- **Audio:** every sim sound type maps to a synthesized recipe, positioned by distance
  (audible to `clamp(1.2·radius, 8, 60)` tiles), floors (×0.6 each) and screen-x pan; zombie
  groans, horde moans, siren/helicopter cues, hurt grunts and a wind bed. N mutes (remembered).
- Saves are version 2; version-1 saves are migrated on load.
**Tests:** `rest_light_carpentry`, `audio_spatial`.

### PHASE 8 — Graphics v1: Procedural Art + Lighting (view-only)
**Rules:** only `src/view/`, `src/main.ts` hotkeys, `index.html`/`style.css` change; no assets, no new
runtime dependencies; sim behaviour, determinism and save hashes are untouched (`tests/view_fx.test.ts`
proves bus listeners leave the hash identical). Pure view logic lives in Pixi-free modules
(`art/variants`, `anim/*`, `light/light_math`, `fx/particles|fx_state|fx_events`, `tex_codes`),
enforced by `tests/architecture.test.ts` and unit-tested in `tests/view_*.test.ts`.
- **Floors:** 1–7 variants per material picked by `mix32((x·73856093 ^ y·19349663) >>> 0) % n`
  (the raw hash's low bits are `x ^ y`, which stripes); one ambient-occlusion sprite per floor tile
  from a 4-bit mask of solid neighbouring edges.
- **Walls:** half-thickness `T = 0.04` tiles, camera face at `n = +T`, cap + end face; per material
  (siding, brick, plaster, concrete) with an interior finish (wallpaper + baseboard) when the tile the
  face looks into is `INTERIOR_TILE`; windows (frame, sill, muntins, curtains inside, shards), panelled
  doors, nailed planks. **Roofs:** hip roofs — height = min distance to the eaves (cap 4 tiles,
  14 px/tile), four facets per tile, shingle rows on the contours; shapes baked lazily.
- **Furniture:** a dedicated silhouette for every registry key (coverage test).
- **Characters:** 8 facing directions (5 drawn, 2/3/4 screen-mirrored), skeletons per build (human,
  shambler, sprinter, brute, screamer, crawler); poses idle/walk/run/sneak (8 frames, phase from
  distance moved), aim (pistol / long gun / melee ready), 4-frame melee swing recovered from
  `windup`/`cooldown`, carry, lying, dead, zombie shamble/lunge/scream/crawl. Layers pants / shirt /
  skin / hair / detail / weapon are cached `GraphicsContext`s shared by all actors and tinted per actor
  (colours from an id hash). Actors still render only on VISIBLE tiles.
- **Scene:** one container per storey: `ground` (floors, AO, sun shadows) → `decals` → **light map**
  (multiply) → depth-sorted `objects` (walls, stairs, furniture, roofs, actors) → particles.
- **Light map:** each lit floor tile adds a tinted diamond to a 1/8-scale render texture, stretched
  with bilinear filtering → soft VISIBLE/FOG seams and cone edges; re-rendered only on tile rebuilds.
  Objects get the same light as tints: `visibleLight` = graded daylight with the cone/range falloff
  (never below FOG brightness) and the warm flashlight cone (feathered, flickers below 15 % charge).
  FOG stays desaturated at 35 %. **Grading:** neutral noon, golden ~07:00/18:30, blue night.
- **Shadows:** stylised sun east → north → west; baked wall-shadow parallelograms per half-hour onto
  outdoor tiles, sun-stretched blobs for trees/cars/actors; round blobs indoors and at night.
- **FX:** bus-driven (MELEE_HIT, SHOT_FIRED/HIT, STOMP, WOUND_INFLICTED, ZOMBIE_KILLED, ACTOR_DIED,
  EDGE_BROKEN, PLANK_NAILED, FURNITURE_CHANGED): blood, glass, splinters, dust, muzzle flash + smoke
  (≤ 600 particles, spawned only where VISIBLE); persistent decals (≤ 200) drawn only on explored,
  non-cut tiles and lit by the light map; screen shake on the player's shots and wounds.
  **Weather:** F4 cycles clear → rain → fog → storm (view-only, slowly varying intensity).
- **Budget:** F2 shows view ms (update + Pixi submit), rebuild ms, texture MB, sprite/frame counts.
  Target ≤ 4 ms view, ≤ 2 ms rebuild on a mid-range laptop, < 64 MB textures, WebGPU + WebGL.
- **Later additions:** floor textures bleed 1 px past the diamond (no seam grid); trees are 6 species
  (oak, maple, birch, pine, spruce, snag) chosen per tile (conifer-heavy on forest floor), 130–205 px
  tall, with foliage for 8 half-seasons (day 1 = early autumn; bare and snowy in winter) and fade while
  their crown covers the player; outdoor ground gets fallen leaves (autumn) and snow (winter; roads
  stay slushy); road dashes follow the road axis; a building whose roof/upper storeys cover the player
  fades as a whole; characters have cylinder-shaded limbs and shaded torsos/heads. At night powered
  interiors take warm lamp light and their windows glow from outside (power memoised per building);
  the light map is blurred (soft cone/vision edges); sunlight pools inside sun-facing windows;
  ~1 interior wall in 5 carries decor (paintings, clock, poster, shelf, mirror); stairs fade while
  they hide the player.
**Tests:** `view_art`, `view_anim`, `view_light`, `view_fx`, `view_flora`, `view_night_interiors`, `architecture`.

### PHASE 9 — Survival Depth, New Buildings, New Enemies & Survivors
**Items (56 total).** Every item is obtainable (test-enforced).
- **Clothing/armour** in 7 slots (HEAD, NECK, TORSO, HANDS, LEGS, FEET, BACK). Each piece covers
  body regions with block chances vs bites and scratches/lacerations (bullets/knives use 60 % of the
  bite value; fractures are never blocked), scaled by condition `0.5 + 0.5·cond/max`. Blocking costs
  condition (bites 6–12, others 3–8); at 0 the piece is destroyed. Worn gear weighs 50 %.
  The player starts in Hoodie + Jeans + Sneakers; cloth items tear into 2–3 Ripped Sheets.
- **Bags** add carry capacity (School +6, Duffel +10, Hiking +15).
- **Weapon durability:** melee weapons lose 1 condition per successful swing and break at 0;
  Duct Tape (+40 %) / Wood Glue (+30 %) repair the held weapon.
- **Food:** perishables keep `bornAt` (oldest wins on merge): FRESH → STALE (60 % nutrition,
  15 % mild sickness) → ROTTEN (30 %, +45 sickness). Raw meat: 50 % sickness unless cooked on a
  stove (5 s). Cans need a Can Opener (a knife/machete/screwdriver works with a 30 % hand cut).
  Water leaves an Empty Bottle; refill at a toilet tank. New vital `sickness` fades over ~12 game
  hours, hurts above 50 and lowers the endurance cap.
- **Locked doors:** 40 % of house and 60 % of other front doors (never the player's home). Crowbar
  pries (4 s, noise 12, always works), Screwdriver picks (6 s, quiet, 45 % + 5 %/Sneaking). L locks /
  unlocks a door from inside. Humans can't path through locked doors; zombies bash them as usual.
- **Distractions (aim + click with the item readied):** Alarm Clock (8 tiles, rings after 10 s for
  12 s, radius 30), Firecrackers (12 tiles, 1.5 s fuse, radius 35 — loud enough to pull hordes),
  Molotov (10 tiles; 3×3 fire for 10 s: zombies take 0.8/s and keep burning 8 s at 0.45/s; humans in
  fire take 4/s). Throws stop at walls and shatter glass. Molotov = Empty Bottle + Gasoline + Rag.
**Buildings.** Police station (armory with guaranteed pistol/ammo/vest/riot helmet, locker room,
riot-cop zombies), gas station (pumps outside, gasoline/firecrackers/duct tape), school
(classrooms, cafeteria, nurse), church (pews and a bell: F rings it, radius 120). Lot mix: 7 civic
buildings, 6 houses, 3 parks.
**Enemies.** Riot Cop (armour: blunt ×0.5, blade/firearm ×0.6; headshots ignore it; needs 2 shoves),
Bloater (bursts on death: +30 sickness and 35 % infection within 1.8 tiles unless a face-guard
helmet is worn), Stalker (fast; sees a lit flashlight from any direction at 2.2× range).
**Survivors.** Each map has a trader, a cautious survivor and a raider gang (2–3, shared `groupId`)
in the school/church. Cautious survivors join for a gift worth ≥ 25 (max 2 companions); companions
follow (sprinting to catch up) or hold position, fight nearby zombies, swap items for free and shrug
off friendly fire. Raiders hunt the player and companions and alert gang members within 30 tiles.
**Item info UI** (pure helpers in `item_info.ts`, rendered by `item_rows.ts`): perishables show
"fresh · 9h" → "stale in 4h" (≤ 6 h, yellow) → "stale · rots in 16h" → "rotten"; non-perishable
food shows "keeps". Weapons and protective clothing show a condition bar (green > 60 %, yellow,
red ≤ 25 %; "about to break" ≤ 15 %) and the HUD shows the held weapon's condition; the player is
warned once when it drops to 25 %. Unworn clothing in any list shows slot, condition-scaled
bite/scratch block and ▲/▼/= vs the worn piece. Notes explain missing can openers, raw food,
throw range/effect and repair amount. The H screen lists the pieces covering each region and
marks unprotected regions with a dashed outline.
Saves are version 3 (v1/v2 migrate). **Tests:** `gear_food_locks`, `threats_and_survivors`, `item_info`.

---

### PHASE 10 — The County: a 144× Streamed World
- **Plan** (`county_plan.ts`): 12 × 12 sectors of 96 × 96 tiles (3 × 3 chunks) = 1152² tiles. Seeded
  template: meandering river (two summed sines, 8–11 wide) with bridges, an east–west interstate on row
  6–7, the county seat (3 × 3 sectors: downtown, town, suburbs) east of the river, a 2 × 2 small town
  south-west, a forest village, a lake with cabins (NE), farms on the southern plain, an industrial park,
  a trailer park, the WKNX radio station and Fort Halden (military base, helipad) in the far south-east.
  County roads are routed with Dijkstra on the sector grid (prefer existing roads, avoid river and lake);
  every town and landmark reaches the interstate (test-enforced). All roads use the same band
  `[43, 50)` across sector edges so neighbours line up; road over water becomes a railed bridge.
- **Sectors** are generated deterministically from `hash(seed, sx, sy)` — identical in any order.
  Town sectors: street grid + 16 lots with a building program; rural: farmsteads with fenced crops,
  meadows, forest (fbm tree density), lake shore with docks; special: industrial yards, trailer lanes,
  fenced base with barracks, HQ, tents, sandbags and helipad, radio station with mast and generator,
  truck stops; traffic jams on the interstate. Building ids: 80 per sector.
- **Streaming** (`streaming.ts`): sectors within 3 chunks of the player are generated; chunks within
  2 chunks (Chebyshev) are simulated, kept until 3; zombies (compact records), survivors and containers
  elsewhere are parked per chunk and restored on return; companions on FOLLOW travel along. Parked
  zombies hear sounds ≥ 30 at 60 % range and walk toward them as migrants (1.1 tiles/s), materialising
  when they reach the simulated area. Chunk memory beyond 6 chunks is parked RLE-encoded. Hordes (8 ×
  difficulty) roam the whole county and materialise where they enter the simulated area.
- **World storage:** sparse `WorldGrid` (absent chunk = air); stair spatial index; A* in a ≤ 192² window.
  Saves RLE-encode chunks (a fresh county save ≈ 0.5 MB). Map screen (M) shows the road atlas plus
  every tile you have seen. **Tests:** `county`.

### PHASE 11 — Living World (new-game flag)
- **Utilities:** grid fails day 3–6, water mains day 4–8 (seeded hour). Power: lamps light powered
  interiors at night (light ≥ 0.75 for both sides), fridges ×0.25 / freezers ×0.05 food ageing,
  stoves need power. After the water shut-off a toilet tank holds 2 bottles; rain barrels collect rain
  (10 bottles); rivers and lakes give Tainted Water (boil on a stove or campfire).
- **Generators** (item; set down, refuel +50 % per Gasoline, start/stop with F): power a 12-tile
  radius, burn 100 % per 12 game hours, emit a 20-tile hum every 6 s. **Campfires:** 2 planks + lighter,
  3 game hours, cook / boil / warm (+15 °C within 3.5 tiles) / dry ×4.
- **Weather:** hourly rolls (30 % rain spells of 1–6 h, intensity 0.35–1), morning fog (30 %).
  Sight ×(1 − 0.3·rain − 0.5·fog) for player and zombies; zombie hearing ×(1 − 0.35·rain).
- **Temperature:** base 14 °C − 0.35 °C/day (≥ −8) ± 6 °C daily swing, −3 °C in rain. Felt =
  outdoor (indoors +7, +6 more with power, capped 22) + 15 near fire − 0.1·wetness + 14·insulation.
  Below 12 °C `cold` rises (10 °C below: 0 → 100 in 3 h); > 40 lowers the endurance cap, > 85
  hypothermia drains health. Rain soaks the unprotected outdoors (raincoat = dry).
- Flag off: no weather, always 18 °C, utilities never fail (generators and campfires still work).
  **Tests:** `living_world`.

### PHASE 12 — Game Modes, Menus and Saves
- **Sandbox:** survive as long as possible; deaths go on a local top-10 records board.
- **Campaign “Last Broadcast”:** emergency radio hidden in a nearby building → listen at dawn
  (06–09, day ≥ 2) → reach WKNX → power it with its generator → transmit from the console → reach
  Fort Halden → call from the HQ console → hold the helipad 40 game minutes (helicopter noise every
  4 min pulls the county) → stand on the pad when it lands (it waits 20 min). Deadline: noon of day
  10 / 8 / 6 (Casual / Survivor / Nightmare); missing it fails the campaign and the run continues.
- **Difficulty:** zombie density 0.6 / 1 / 1.8, loot 1.4 / 1 / 0.7, hordes 0.6 / 1 / 1.8, hunger
  0.75 / 1 / 1.2, infection 0.6 / 1 / 1.5.
- **UI:** title screen (continue, new game, load, settings, records), pause menu (Esc), save slots in
  IndexedDB (autosave at dawn and on campaign steps, quick save, 3 manual), journal (J), objective
  tracker with arrow and distance, map marker, first-day tips, settings (volumes, hints, rebinding),
  end-of-run statistics. Save version 6. **Tests:** `campaign`.

### PHASE 13 — Mental State, Reading & New Skills
- **Vitals:** `panic` (0–100, +12/sim-s per visible pursuing zombie within 8 tiles, capped at 4 counted, −6/sim-s decay; increases aim scatter ×(1 + panic/100), narrow melee arc −20% above 60), `stress` (0–100, +4 per kill, +1/game-h per untreated wound, +2/game-h infected, +2/game-h while boredom > 60, −10/game-h asleep, −20 per Cigarette; > 50 slows sleep fatigue recovery by 25%), `boredom` (0–100, +6/game-h while indoors and idle). Shown as status moodles in HUD.
- **Reading:** Timed action `READ` (interrupted if any living zombie is in line of sight). Magazines (5 types, 30 game-min, −40 boredom, consumed). Skill books (Vol 1–3 for each skill, 2 game-h, ×3 XP for that skill while level is within range, not consumed).
- **Skills:** `Mechanics`, `Farming`, `Foraging`, `Trapping` added to skills registry, with base awards defined. Mechanic and Farmer occupations added. Save version 7 with lossless v6→v7 migration.
**Tests:** `moodles`, `reading`.

### PHASE 14 — Zombie Scent, Memory & Traps
- **Scent:** Invisible player scent trail (ring buffer of 64 nodes, 1-tile spacing), 90 sim-seconds lifetime (doubled if bleeding, halved in rain > 0.2). Zombies within 2 tiles follow the newest scent on target loss.
- **Zombie Memory & Noise Heat:** Zombies remember last-seen human location for up to 3 game hours and loiter for 60 seconds upon arrival. Geographic chunk heat accumulates from loud sounds (radius ≥ 18) and decays over time (1 heat / 30 game-min). Roaming hordes navigate toward the hottest chunk target.
- **Defensive Traps:** Crafted via inventory recipes (`EmptyCan + Twine` -> Tripwire; `Plank + Nails` -> Spikes; `ScrapMetal + Spring` -> Bear Trap; `Plank + AlarmClock` -> Lure Post). Setting a trap takes 3 seconds and awards Trapping XP.
  - Tripwire: alarm sound (radius 25) when stepped on by zombies or non-companion humans.
  - Spike strips: 30s durability, slows movement (×0.4) and damages actors walking over it.
  - Bear trap: breaks leg / fractures foot on humans; immobilizes zombie for 6 seconds (prone) with heavy damage.
  - Lure post: wound up with F, emits periodic alarm pulses (radius 30) for 12 seconds to draw hordes and zombies away.
- Save version 8 with lossless v7→v8 migration. **Tests:** `scent_memory`, `traps`.

### PHASE 15 — Base Building, Farming & Seasons
- **Base Building:** Carpentry structures placed on edges or tiles:
  - Wood wall (edge, 4 Planks + 6 Nails, Carp 2, 120 HP, blocks movement & vision)
  - Wood door frame + door (edge, 5 Planks + 8 Nails + 2 Hinges, Carp 3, 80 HP)
  - Window frame (edge, 3 Planks + 4 Nails, Carp 3, 60 HP)
  - Low fence (edge, 2 Planks + 3 Nails, Carp 1, 50 HP, blocks movement, not vision)
  - Rain collector barrel (tile, 4 Planks + 1 Garbage Bag, Carp 2, 50 HP, holds 20 bottles)
  - Workbench / Bed / Shelf (tile, various costs, Carp 1–3, 40 HP)
- **Farming:** Tilling grass/dirt plots into plowed fields with a Garden Trowel (4 s). 4 seed types (Carrot 7 d, Potato 10 d, Cabbage 8 d, Tomato 12 d) with 5 stages. Water drops -25/day (replenished by rain or Watering Can +50). Dryness for 24h or sub-zero frost (< 2 °C) kills crops. Farming level adds +5% yield and +3% growth speed per level.
- **Seasons & Winter:** 120-day year across 4 seasons (30 days each). Temperature curve replaces linear decline. Winter features sub-zero temperatures, snow when raining (footprints double scent lifetime, outdoor movement ×0.85), and frozen waterways (walkable surface, natural water collection unavailable). Spring provides ×1.2 crop growth speed.
- Save version 9 with lossless v8→v9 migration. **Tests:** `building`, `farming`, `seasons`.

### PHASE 16 — Drivable Vehicles
- **Vehicles Registry (`vehicles_registry.ts`):** 5 vehicle archetypes (Sedan, Pickup Truck, Delivery Van, Police Cruiser, Army Truck) with mass, horsepower, top speed, turn rate, seats, storage capacity, and fuel capacity.
- **Vehicle Mechanics & Controls (`vehicle.ts`, `vehicle_physics.ts`):**
  - Enter/exit with `Z` (or `F`) when standing adjacent to driver door.
  - Ignition (`toggleEngine`), hotwiring via Mechanics skill with spark/alarm risk on failure, key requirement if not hotwired.
  - Bicycle steering model with forward acceleration, braking, reverse, tire grip degradation in mud/snow/low tire condition.
  - Fuel consumption while moving/idling; refuel with Gasoline cans (+20L).
  - Repairs with Wrench and parts: EngineParts, CarBattery, CarTire, ScrapMetal (+35% condition, grants Mechanics XP).
  - Sound: Engine rumbling (radius 12–20), Police cruiser siren (radius 120).
- **Collisions & Damage (`vehicle_damage.ts`):**
  - Ramming zombies deals kinetic damage scaled by speed squared (0.6 · v² / 10); speed ≥ 6 tiles/s causes knockdown (PRONE).
  - Vehicle parts take reciprocal damage on collisions; crashing into walls or obstacles at speed inflicts blunt trauma / lacerations on passengers.
  - Swarm attack: at low speeds (< 2 tiles/s), surrounding zombies attack vehicle body and windows, breaking glass and biting occupants once body condition drops to 0.
- Save version 10 with lossless v9→v10 migration. **Tests:** `vehicle_physics`, `vehicle_rules`.

### PHASE 17 — Wilderness: Animals, Fishing, Hunting & Foraging
- **Animals Registry (`animals_registry.ts`):** 4 animal archetypes:
  - Deer (White-tailed deer, 30 HP, speed 4.4, flees from threats at 14 tiles, drops RawVenison + AnimalHide)
  - Rabbit (Wild rabbit, 10 HP, speed 3.5, flees at 8 tiles, drops RawRabbit + AnimalHide)
  - Feral dog (25 HP, speed 3.8, aggressive in packs, attacks with bites/scratches, drops RawMeat + AnimalHide)
  - Crow (5 HP, speed 5.0, perches on ground/trees, scatters noisily with alarm sound radius 10 when disturbed)
- **Hunting & Butchering (`animals.ts`, `animal_brain.ts`):**
  - Wildlife can be hunted using melee swings or firearms; bullet rays and melee sweeps hit animal collision cylinders.
  - Carcasses can be butchered with a blade (Kitchen Knife, Hunting Knife, Machete, Fire Axe) in 10 s, yielding game meat and hides and awarding Foraging & Trapping XP.
- **Wildlife spawns (`wildlife.ts`, county / neighbourhood only):** every 10 game minutes, while fewer than 6 (3 on the
  neighbourhood) wild animals are within 60 tiles, a deer herd (1–3), rabbits or crows appear on outdoor ground 24–44 tiles
  away (deer/rabbits on forest, grass, dirt, fields; crows anywhere outdoors). Wild animals and carcasses > 130 tiles away and
  crows that flew off are dropped (your dog, half-tamed strays and your dog's quarry/catch are kept).
- **Fishing (`fishing.ts`):**
  - Requires standing adjacent to water (`FloorMat.WATER`), equipped or carrying a Fishing Rod and Bait Worms.
  - In sub-zero winter temperatures with frozen water, requires an axe or crowbar to cut an ice fishing hole.
  - 4.0 s timed action; catch chance scales with Foraging skill (0.25 + 0.04 · Foraging), yielding Raw Fish and Foraging XP.
- **Foraging (`foraging.ts`):**
  - Available outdoors on natural ground (Grass, Dirt, Forest, Sand); 4.0 s timed search emitting faint rustling sound (radius 4).
  - Rolls flora and supplies: Tree Branches, Sharp Stones, Bait Worms, Wild Berries, Wild Mushrooms.
  - Foraging skill below level 3 incurs a 15% risk of gathering Poisonous Mushrooms. Awards Foraging XP.
- Save version 11 with lossless v10→v11 migration. **Tests:** `animals`, `fishing_foraging`, `wildlife`.

### PHASE 18 — Survivors 2.0: Companion Orders & Factions
- **Expanded Companion Orders (`companion_orders.ts`):**
  - `GUARD_AREA`: sets guard point, patrols radius 6, engages approaching threats and returns to post.
  - `WATCH`: stays awake while player sleeps, checks for approaching zombies within 12 tiles in LoS, and wakes the player with warning shout.
  - `LOOT_BUILDING`: transfers carried loot into target storage crate.
  - `CARRY`: gives +15 carry capacity bonus to the player.
  - `FOLLOW` & `STAY`: trails the player or holds ground.
- **Morale & Needs Simulation (`companion_orders.ts`):**
  - Companions track morale (0..100, default 80).
  - Unmet needs (hunger/thirst > 60) and untreated wounds cause gradual morale decay.
  - Morale dropping below 20 causes companion desertion (reverts to independent survivor).
- **Factions System (`factions.ts`):**
  - 3 county factions: Black Skull Raiders (hostile, -60 stance), County Defense Militia (neutral, 0 stance), Green River Commune (friendly, +25 stance).
  - Dynamic stance (-100..100) responding to trading/gifting (+5 to +30) or aggression (-30).
  - Off-screen population growth every 2 days if food supply exceeds members.
  - Periodic raider scouting parties directed at high-heat player bases.
- Save version 12 with lossless v11→v12 migration. **Tests:** `companion_orders`, `factions`.

### PHASE 19 — Game Feel & UX
- **Tutorial "The First Night" (`tutorial.ts`):**
  - 5-step interactive survival tutorial: Sneaking (silent movement) -> Scavenging (searching containers) -> First Aid (treating bleeding wounds) -> Barricading (boarding windows) -> Night Defense (surviving approaching threats).
- **Map Notes & Noise History (`map_notes.ts`):**
  - Custom map pins with icons (House, Danger, Loot, Car, Note) and colors.
  - Noise history buffer recording the last 10 acoustic events with radius ≥ 30 (gunshots, alarms, sirens).
  - Building looting tracking: identifies and marks buildings where all internal containers have been cleared.
- **Gamepad Input Controller (`input_gamepad.ts`):**
  - Arcade stick movement (left stick) and twin-stick aiming deflection (right stick > 0.3 or LT).
  - Standard button bindings: RT attack, LT aim, A interact, B shove, X reload, stick clicks for sprint & sneak.
- **Inventory & Hotbar QoL:**
  - Persisted hotbar (slots 1–9) on player state.
  - Companion carry weight bonus integration (+15 capacity with CARRY order).
- Save version 13 with lossless v12→v13 migration. **Tests:** `map_notes`, `tutorial`, `view_input_gamepad`.

### PHASE 20 — Replayability & Performance
- **Sandbox Options & Custom Presets (`settings.ts`):**
  - Granular sandbox settings: zombie density, sprinter ratio, respawn rate, power/water shutoff day, loot rarity, starting season, horde frequency (`GameSettings.custom`).
  - Seamless merge into difficulty modifiers via `difficultyOf()`.
  - Daily challenge mode with deterministic day-hashed seed (`dailyChallengeSeed('YYYY-MM-DD')`).
- **Multiple Campaign Endings (`campaign.ts`):**
  - Helicopter Evacuation: hold Fort Halden helipad for 40 min until transport touchdown.
  - Boat Escape (`escapeByBoat`): repair and fuel lake marina boat with 1 Engine Parts + 20 Gasoline.
  - Commune Membership (`joinCommune`, `deliverCommuneSupply`): achieve stance ≥ 80 with Green River Commune and deliver 3 food/medicine supply drops.
  - Hold Out (`checkHoldOutEnding`): survive 30 full days in the county.
- **Horde Flow Fields & Scalability (`flow_field.ts`):**
  - Edge-aware BFS flow field navigation when hordes pursue targets.
  - 1-second cached flow vectors replace per-zombie A* path calculations for large swarms.
  - Active zombie limit raised from 160 to 300 while maintaining 60 FPS budget.
- Save version 14 with lossless v13→v14 migration. **Tests:** `flow_field`, `sandbox_options`, `endings`.

---

### PHASE 21 — Tactical Combat & Stealth Mastery
- **Silent Assassinations (`combat_resolver.ts`):**
  - Sneak stance + blade weapon (`KitchenKnife`, `HuntingKnife`, `Machete`, `Screwdriver`) + unaware zombie + attacking from behind $\to$ instant lethal execution (deals max(99, hp*3) damage).
  - Emits only `SNEAK_STEP` level noise (radius 2 tiles instead of 8) so nearby zombies remain unaware.
- **Whisper & Whistle Lure (`player_controller.ts`, `events.ts`):**
  - Dedicated acoustic lure hotkey (`X` by default on foot; siren in vehicle).
  - Standing whistle emits `WHISTLE` acoustic sound (radius 10 tiles) to draw individual zombies out of clusters;
    dormant zombies hear whistles and whispers at full range (no ×0.6 dormant penalty).
  - Sneaking whisper emits subtle `WHISPER` click/hiss (radius 3 tiles).
  - Fully synthesized via Web Audio (`whistle` swept sine, `whisper` filtered noise).
- **Weapon Modifications & Crafting (`crafting.ts`, `items_guns.ts`):**
  - `SuppressedPistol`: Pistol9mm + OilFilter + DuctTape. Drops gunshot report from 80 tiles down to 20 tiles.
  - `SpikedBat`: BaseballBat + 8 Nails. Adds increased damage and condition.
  - `FlashlightShotgun`: Shotgun + Flashlight + DuctTape. Equipping this counts as a forward weapon-mounted flashlight.
  - `OilFilter` added to car trunk loot tables (`CAR_LOOT`).
- **Dynamic Zombie Crippling (`damage.ts`):**
  - Heavy blunt or firearm damage ($\ge 1.2$ or blunt weapon) has a 35% chance to shatter zombie legs, converting standing Shamblers and Sprinters into permanently prone `CRAWLER` zombies crawling at 0.8 tiles/s.
- Save version 15 with lossless v14→v15 migration. **Tests:** `stealth_combat`.

### PHASE 22 — Base Infrastructure: Plumbing, Electrical Grids & Build Holograms
- **Clean Water Plumbing (`plumbing.ts`):**
  - Standing adjacent to an indoor kitchen counter/sink with a `PipeWrench` and a rain barrel (`RAIN_BARREL`) on floor $z+1$ directly overhead allows plumbing the sink (`PLUMB_SINK` command).
  - Plumbed sinks appear in `state.plumbedSinks` and supply clean, filtered `WaterBottle` drinks/refills without power or water mains, drawing water from the overhead collector barrel.
- **Electrical Grid Wiring (`wiring.ts`):**
  - `CopperWire` spools placed as wire nodes (`state.wireNodes`).
  - Wire links within 8 tiles chain power from running generators or daytime rooftop `SolarPanel`s across distances.
  - Powered tiles energize indoor lighting and activate perimeter `ElectrifiedGrid` defense lines (dealing 3.0 shock damage and knocking zombies prone).
- **Construction Ghost Preview (`build_overlay.ts`):**
  - Semi-transparent isometric tile hologram rendered at cursor when carrying furniture: green indicates a walkable, valid placement tile; red indicates a blocked/invalid tile.
- Save version 16 with lossless v15→v16 migration. **Tests:** `plumbing_power`.

### PHASE 23 — Cooking, Nutrition & Corpse Ecology
- **Hearty Multi-Ingredient Cooking (`cooking.ts`):**
  - Cooking pots (`CookingPot`) and stoves/campfires used to cook multi-ingredient dishes:
    - `HeartyStew`: CookingPot + Potato + Carrot + WaterBottle $\to$ Hearty Stew (hunger -75, thirst -20, relieves 40 stress & 40 boredom).
    - `VegetableSoup`: CookingPot + Potato + Carrot + Cabbage + WaterBottle $\to$ Vegetable Broth (hunger -50, thirst -35, relieves 25 stress & boredom).
    - `MeatRoast`: Potato + Carrot $\to$ Pan-Seared Skillet Roast (hunger -65, thirst -5, relieves 30 stress & boredom).
  - Eating cooked meals significantly reduces stress and boredom moodles.
- **Corpse Decomposition & Sanitation (`sanitation.ts`):**
  - Zombie corpses age through 4 decomposition stages: `FRESH` (< 2 days), `BLOATED` (2–5 days), `ROTTING` (5–10 days), `SKELETON` (≥ 10 days).
  - Living near $\ge 2$ rotting corpses generates sickening miasma, increasing sickness (+2.5/h) and stress (+3.5/h).
  - Sanitation: Bury corpses with a `Shovel` or `Trowel` in unmarked graves, or incinerate corpses with fire/lighter into ash to permanently eliminate miasma.
- Save version 17 with lossless v16→v17 migration. **Tests:** `cooking_sanitation`.

### PHASE 24 — Vehicle Armoring & Logistics
- **Vehicle Armor Reinforcement (`vehicle_mods.ts`, `vehicle_damage.ts`):**
  - `installFrontArmor`: Bolting heavy steel cowcatchers (4 ScrapMetal + Wrench) reduces zombie collision damage and crash impact to 35%–50%.
  - `installWindowArmor`: Welding steel bars and mesh (2 ScrapMetal + 2 WoodenPlank + Wrench) mitigates zombie swarm pounding damage to 35%.
- **Logistics & Maintenance Tools (`vehicle_mods.ts`):**
  - `SiphonHose`: Drain fuel tanks of parked vehicles into Empty Bottles or Gasoline cans.
  - `JumperCables`: Boost and revive dead vehicle batteries (to 50% condition) by connecting to a nearby running vehicle or active generator.
- Save version 18 with lossless v17→v18 migration. **Tests:** `vehicle_upgrades`.

### PHASE 25 — Dynamic Meta-Events, Radio SOS Missions & Underground Bunkers
- **Military Supply Air-Drops (`air_drop.ts`):**
  - Periodic cargo plane flyover emitting loud meta-event sound (radius 160).
  - High-tier parachute crate drops with ammunition, medical supplies, silenced weaponry, and rations.
  - Marks an orange smoke flare on the map notes and attracts a converging swarm of alerted zombies.
- **Radio SOS Survivor Distress Missions (`radio_sos.ts`):**
  - Intercept emergency distress calls when tuning or listening to emergency radios.
  - Generates trapped survivor missions with map markers and surrounding threat clusters.
  - Clearing the surrounding infected rescues the survivor, granting medical rewards and recruitment opportunities.
- **Subterranean Bunkers & Storm Shelters (`basement.ts`):**
  - Reinforced underground concrete shelters with heavy blast doors and military crate caches.
  - Total pitch-black subterranean darkness (`isUnderground`: ambient 0.0), requiring flashlights or power fixtures.
- Save version 19 with lossless v18→v19 migration. **Tests:** `world_events`.

---

### PHASE 26 — Depth, UX, Tooling, Mods & Translations
Built as ten parallel feature branches plus mods and i18n, merged into one release. All new persisted state is
**optional** and created lazily where first used; save version 20 (v19→v20 is a no-op migration).
- **Tooling:** GitHub Actions (`npm run check` + build). Golden saves in `tests/fixtures/saves/v<N>_*.json` (written by
  `scripts/make_golden_save.ts`, kept forever, must load and round-trip). Perf budget: 200 awake zombies < 8 ms/tick.
  `sim/bot.ts` SurvivorBot (own RNG; A* paths + doors in `bot_nav.ts`, first aid / dressing / beds in
  `bot_care.ts`: arms up, searches nearby containers, shoves then strikes, flees crowds, guns and tough
  types, fights dogs, sleeps in beds; county runs last ~1–2 days) drives `soak_replay` (invariants, mid-run save/load hash, alive + armed + searching) and
  `npx vite-node scripts/soak.ts [seeds] [days] [map]`. `sim/replay.ts`: delta/RLE input replays from new game / load /
  dawn autosave; Download replay (pause menu, end screen); `scripts/replay.ts` replays headlessly and checks the hash.
- **Saves & death:** `.zcsave` export/import (gzip when available, `view/save_files.ts`); `sim/run_log.ts` ring buffer
  (60) of wounds/kills/thresholds → "What led to your death" timeline (the logged mark lives on the saved wound).
  Infected players reanimate with their kit; sandbox "Continue as a new survivor" (`sim/respawn.ts`). Installable PWA
  (`public/manifest.webmanifest`, network-first `sw.js`, registered in production only).
- **UX:** right-click action menu (short RMB click or `Tab`; `context_actions.ts` reuses the hotkey rules) + hover
  prompts; inventory drag-and-drop, `TAKE_ALL`/`PUT_ALL` (by group, carry-capped), hotbar `1`–`9`, sort/search
  (`inventory_commands.ts`, `view/ui/inv_*`). `view/a11y/`: visual sound cues + captions (audibility via `spatialize`),
  minimap (`O`), UI scale, larger text, reduce shake/flashes, colour-blind palettes from CSS tokens.
- **Survival:** burglar alarms (seeded, powered buildings) and car alarms (`alarms.ts`); sheet ropes and ladders
  (`climbing.ts`); hiding in wardrobes/beds (`hiding.ts`); zombie-guts masking (`guts.ts`). Body condition
  (`body_condition*.ts`): weight from calories (start 80 kg; < 65 / < 55 / > 95 effects), Exercise, fitness decay,
  unhappiness; medicines (`medicine.ts`): wound infection + Antibiotics, Painkillers, Sleeping Pills, Vitamins, Beta
  Blockers, overdoses, comfort items.
- **Combat:** bows/crossbows as projectiles (`combat/projectiles.ts`), spears, gun wear + jams + casings and Gun Oil /
  Cleaning Kit (`combat/gun_condition.ts`), Reloading Bench ammo; tameable dog (`dog_companion.ts`); animals render
  (`view/animal_layer.ts`) and strays spawn. **Dog skills** (`dog_orders.ts`, `dog_hunt.ts`, `dog_mood.ts`,
  `dog_shared.ts`; orders from the action menu, `context_dog.ts`, via the `DOG_ORDER` command): your living dog within
  15 tiles counts as a companion for unhappiness; petting (Sneak + F or the menu; fed, no awake zombie within 10 tiles,
  once per game hour) −10 stress / −8 unhappiness / −5 boredom; its death adds +25 unhappiness. **Track:** nearest
  wounded animal you hit (≤ 120 tiles), else deer/rabbit (≤ 60), else the nearest zombie group (3+ within 6 tiles, ≤ 80);
  the dog paths ahead (no doors), waits nose-down ≤ 12 tiles ahead, soft barks (radius 3) every 6 s, notes direction /
  distance every 20 s; ends when you are within 3 tiles, after 4 sim minutes, or > 40 tiles apart. Minimap pings the
  scent; the view draws a dotted trail. **Hunt:** chases rabbits / grounded crows within 30 tiles of you at 1.25× speed
  (prey flee it), kills them and drops the carcass at your feet (`fetched`: even crows can be butchered; +8 Foraging,
  +6 Trapping XP); deer are bitten and slowed to 45 % while harried; chasing doubles its hunger and each kill costs
  an hour of its meal; a hungry dog will not track or hunt. It never attacks zombies unless defending you.
  The tutorial's "Taming & Keeping a Dog" page (`sim/tutorial_dog.ts`, after Survivors) calls a calm stray
  (fed once) with Dog Food; it completes once your dog is petted, told to stay or given an order.
  **Rides along** (`dog_ride.ts`, `AnimalState.inVehicleId`): get into a vehicle moving < 1.5 tiles/s and a following
  dog (no stay, no order) within 15 tiles runs over and jumps in; it moves with the vehicle, can't be hurt, still barks,
  is not drawn, and hops out beside you when you get out (or the vehicle is gone, or it dies / deserts).
- **World:** hospital, strip mall, library, bar, gun store, fire station, motel, warehouse in towns; story notes and
  annotated stash maps (`world/story_*.ts`); zombie outfits by location (`world/outfits.ts`); day 1–3 broadcasts +
  forecasts; sprinter escalation from day 5 and horde nights from day 4 (`escalation.ts`).
  - **Prison, farm co-op, graffiti:** `county/county_landmarks.ts` adds (own `prison:<seed>` RNG, run after the rest of
    the plan so older plans are unchanged) one `PRISON` special sector on open ground, preferably the southern plain, with
    its own road to the net, plus a `coop` flag on 1–2 farm sectors. `sector_prison.ts`: chain-link outer fence + concrete
    wall with gates only where the road enters, `GUARD_TOWER`s, two cell blocks (`prison_blocks.ts`: 3×3 cells behind
    `WallMat.BARS` — low, see-through, never vaulted — metal cell doors mostly open, some locked, a sally port to the dirt
    yard, guard post), `PRISON_ADMIN` (armory: shotgun, shells, 9mm, riot helmets/vests; warden's office upstairs) and
    `PRISON_SERVICES` (canteen, infirmary); dense dead in orange `INMATE` outfits, `POLICE` guards and riot cops.
    `sector_coop.ts`: `FARM_COOP` (feed & seed store with seeds for every crop, Twine, Watering Can, Trowel; stockroom
    with Shovel/Pitchfork/Hoe; farm office), concrete loading dock with a bay door, pickup and crates, two `SILO`s.
    Wall graffiti (`view/art/graffiti.ts`, PURE picker; `graffiti_art.ts` stroke font baked white and tinted; facts from
    `view/graffiti_source.ts`): ≈3 % of exterior / 1.2 % of interior plain walls, never openings or low walls, exterior
    ones on the ground floor only; faction tags inside territories; "ALARM!" anchored mid-south/north on alarmed
    buildings, "INFECTED INSIDE" / "DON'T GO IN" / red crosses on buildings holding ≥ 5 dead (memoised at first sight).
    Words live in `i18n/en_world.ts`. **Tests:** `county_landmarks`, `view_graffiti`.
- **Factions & vehicles:** faction bases with camps, traders that restock every 2 days with stance pricing, jobs, raider
  sieges (`ai/faction_*.ts`, `raider_siege.ts`); headlights (`V` while driving, engine moved to `R`), Tow Strap towing,
  fuel/battery warnings (`vehicle_extras.ts`, `vehicle_tow.ts`).
- **View polish:** puddles and wet ground, wind sway, injury limp/hunch/shiver and bandages, zombie decay/damage
  variety, footsteps by surface, photo mode (`F8`). **Illness looks** on living humans (`view/anim/illness.ts`, PURE;
  overlays in `art/illness_art.ts` via `ActorMarksArt` kinds `veins` / `face`, applied by `actor_decor.ts`): zombie
  infection drains the skin toward an ashen grey of the person's own brightness (tones keep their order), rings the eyes
  (≥ 10), spreads dark veins from the infectious wound's region (≥ 15, wider at 45 / > 75; a healed bite or the last
  stage shows them on the neck), sweats (≥ 40), and above 75 adds a green-grey cast, bloodshot eyes, a walking stagger
  and a brief twitch every ~3 s. Food sickness: bile-green cast, retch every ~7.5 s above 50; septic wounds: flushed
  cheeks + sweat; cold ≥ 45: blue lips and cast; fatigue > 80: slump + rings. Looks are written into one reused object
  per actor; contexts are cached per build/pose/frame/dir/variant; only VISIBLE actors draw. HUD portrait
  (`view/ui/face_portrait.ts`, canvas, redrawn only when the quantised look changes, never animated) shows the
  player's own look with a text caption (`face.*`) so the cue never relies on hue alone. **Tests:** `view_illness`.
- **Mods (`sim/mods/`, `mods/README.md`):** JSON items/loot/recipes/zombie stat overrides/tweaks with strict validation;
  `applyMods` before creating or loading a game; `state.mods` fingerprint warns on mismatch; unknown item ids resolve to
  an inert "Missing item".
- **UI text (`core/i18n.ts`, `src/i18n/`):** the game is **English only** (no language setting, no browser-language
  detection). UI strings live in the `en_*` tables and are read with `t()`; view-only, so sim, core and data never import it.
**Tests:** `golden_saves`, `perf_budget`, `soak_replay`, `run_log`, `context_actions`, `inventory_qol`, `view_a11y`,
`alarms_escape`, `body_condition`, `ranged_and_dog`, `dog_skills`, `world_content`, `factions_vehicles_2`, `view_polish`, `mods`, `i18n`.

### PHASE 27 — Fun Pass: Tension, Stories & the First Fifteen Minutes
All new persisted state is optional on `StoryState` / `ZombieState` (no save-version bump). **Tests:** `fun_features`.
- **Horde nights** (`world/horde_night.ts`): seeded, so omens come at 12:00 / 16:00 / 18:00 (`HORDE_OMEN`), a dusk-to-dawn
  tally (kills, wounds, breaches ≤ 18 tiles), a dawn report + run-log `MILESTONE` + relief (−25 stress); HUD countdown and a
  blood-red night wash. **Base tiers** (`entities/base_score.ts`): the building you last slept in, scored every 10 game min
  from planks, traps, power, water, food, crops and posted companions → Shelter / Hideout / Outpost / Stronghold / Fortress
  (`BASE_TIER`); Outpost +1, Stronghold +2 horde-night hordes; sleep there eases stress ×(1 + 0.15·tier).
- **Risk & reward** (`county/sector_danger.ts`): danger 0–3 per sector kind; loot ×(1 + 0.12·danger), density ×1.3 at 3,
  bonus ammo / medicine finds at ≥ 2 from their own seeded stream; the county map washes dangerous sectors red.
- **Game feel** (`view/game_feel.ts`, PURE): hit-stop (40–90 ms clock hold on your hits, kills, stomps), harder knockback on
  kills, a red ring telegraphing a lunge at you, heartbeat sound + vignette for an unseen hunter ≤ 5 tiles. Sim: a hit
  ≥ 1.2 (after armour) breaks a winding-up lunge (0.6 s cooldown).
- **Stories:** survivors killed by the dead or infected rise 12–30 s later in their own clothes with their gear
  (`world/fallen.ts`, `ZombieState.former`), are recognised on sight and leave "Remains of <name>"; house keys
  (`world/house_keys.ts`, `HouseKey` seed = building id) drop from 14 % of your kills, pin a locked home and stock its stash;
  set pieces (`county/set_pieces.ts`: checkpoint, crash site, last stand); end-screen newspaper obituary (`sim/obituary.ts`).
- **First 15 minutes:** sandbox intro line + "Before dark" goals (`sim/first_day.ts`: weapon, search 6, board 2, sleep →
  base), start house always has Hammer + 8 Nails + 4 Planks, only shamblers / crawlers within 40 tiles of the start, the
  controls panel folds after 2 minutes.

---

## 6. CONTROLS
`Q`/`E` rotate view · `WASD` move · `Shift` sprint · `C` toggle sneak · `RMB` aim · `LMB` attack / fire · `Space`
shove / stomp · `F` interact (doors, windows, containers, sleep in beds; Sneak+F pets your dog) · `B` barricade ·
`R` reload · `V` flashlight · `G` lift / place furniture · `L` lock door · `M` map · `J` journal · `N` mute · `H` health ·
`I` inventory (wear, cook, repair, craft, build) · placing: `LMB` place, `RMB`/`Esc` cancel · `K` skills · `T` trade / recruit · `X` whistle / siren · `Z` enter / exit vehicle · `U` guide · `/` help ·
`F2` debug · `F4` weather (view only) · `F5`/`F9` quick save/load ·
`Tab` / short `RMB` click action menu · `1`–`9` hotbar · `O` minimap · `F8` photo mode · in a vehicle: `V` headlights, `R` engine, `Z` drop tow / exit ·
`P` freeze time · `Esc` close panels / pause menu · mouse wheel zoom. All keys are rebindable in Settings.
URL: `?seed=N&map=county|neighborhood|test&mode=campaign&living=0&autostart`.

---

## 7. CHANGE LOG vs. revision 1
1. Body regions are **12**, not 11 (the enum always listed 12).
2. Test chunk is 32×32×**4** like every chunk (roof at z=2, z=3 empty) — one chunk format.
3. Added door/window **open** and **broken** flags; barricades and structural HP are per edge
   (a tile can own both a north and a west window); `lightLevel` is derived, not stored.
4. Stairs are an explicit enclosed 3-tile `StairRun` (a 1-tile jump from (11,11,0) to (11,12,1)
   cannot be climbed “smoothly”).
5. Depth keys use integer tile coordinates; continuous `x+y` sorts actors wrongly against thin walls.
6. Defined sim-second vs game-second units, the 60 Hz fixed step and `PlayerIntent`.
7. `rng.ts` moves to Phase 1 and the event bus to Phase 3 (knockdown rolls and pistol noise
   need them before Phases 4–5).
8. “Recursive shadowcasting” replaced by edge-aware DDA ray sampling, which is exact for thin
   walls; vertical sightlines defined via open-air tiles.
9. Player sprint (4.6) > Sprinter (4.2) so escape is possible but costly.
10. UI panels are DOM overlays (accessible, cheap) — PixiJS draws only the world.
11. Save/load produces strings in the sim; `localStorage` lives in `main.ts` (headless rule).
12. Current defaults: sneak `C`, interact `F` (doors, containers, beds), character sheet `K`, mute `N`; `Q`/`E` rotate the view (Ctrl+W closes browser tabs, so W is never a modifier chord).
13. Crate building and furniture moving were deferred from v0.1 and landed in Phase 7.
14. Headless and 300-line rules are machine-enforced (`tsconfig.sim.json`, architecture tests).
15. Defined how upper storeys render from outside (building discovery) and indoors (wall
    cutaway) — the original cutaway rule only covered hiding storeys above the player.
16. Loading restores the saved VISIBLE set instead of recomputing FoV, so a loaded game is
    hash-identical to the uninterrupted run.
