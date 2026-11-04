# Zombie City mods

A mod is one JSON file. Install it from the title screen: **Mods → Import mod (.json)**.
Installed mods are kept in the browser (localStorage). Each one can be enabled, disabled,
moved up or down in the load order, or removed. Enabled mods are applied when the game
starts and again right before a game is started or loaded.

A new game records the mods it was created with (`id`, `version` and a content hash).
Loading a save made with other mods shows a warning, but the save still loads. Items from a
mod that is no longer active show up as inert "Missing item" entries.

See [`example_mod.json`](example_mod.json) ("Hardware Store Plus").

## Manifest

```jsonc
{
  "id": "hardware-store-plus",   // required: lower-case letters, digits, "_", "-" or "."; at most 40 characters
  "name": "Hardware Store Plus", // required
  "version": "1.0.0",            // required: 1, 1.2 or 1.2.3 (an optional -suffix is allowed)
  "author": "You",               // optional
  "description": "…",            // optional
  "items":   [ … ],              // optional sections, described below
  "recipes": [ … ],
  "loot":    [ … ],
  "zombies": { … },
  "tweaks":  { … }
}
```

Validation is strict. A field the format does not know is an error, and every error names
its JSON path, for example `items[0].weapon.damage: must be between 0 and 50, got 80`.
If a mod has any error, none of it is applied.

### `items`: new items or overrides

- **A new id** needs every required field: `id`, `name`, `category`, `weight`, `value`,
  `stackable` and `description`.
- **An existing id**, from the base game or an earlier mod, is a *partial override*. Only the
  fields you list change. Stat blocks (`weapon`, `wear`, `food`, `perishable`, `throwable`,
  `reading`, `comfort`) merge field by field, so `{ "id": "BaseballBat", "weapon": { "damage": 1.4 } }`
  only changes the bat's damage.

| Field | Type / range |
|---|---|
| `category` | `WEAPON` `FIREARM` `AMMO` `FOOD` `DRINK` `MEDICAL` `MATERIAL` `TOOL` `CLOTHING` `BAG` `THROWABLE` `LITERATURE` `MISC` |
| `weight` 0–100, `value` 0–10000, `stackable` bool, `description` text ≤ 300 | |
| `weapon` | `kind` (`BLUNT` `BLADE` `FIREARM` `UNARMED`), `damage` 0–50, `range` 0.3–60, `arcDeg` 0–360, `swingTime` 0.05–10 s, `maxHits` 1–10, `knockdown` 0–1, `soundRadius` 0–200; optional `ammoItem`, `magazine`, `spreadDeg`, `pellets`, `auto`. Firearms need `ammoItem` and `magazine`. |
| `maxCondition` | melee durability, measured in successful hits |
| `food` | `{ hunger, thirst }`: negative values feed or quench, −200 to 200 |
| `perishable` | `{ freshHours, rotHours }` |
| `needsOpener`, `opener`, `cookInto`, `emptyInto` | `cookInto` and `emptyInto` take item ids |
| `medical` | `BANDAGE` `DIRTY_BANDAGE` `DISINFECTANT` `SUTURE` `SPLINT` `PAINKILLERS` |
| `wear` | `slot` (`HEAD` `NECK` `TORSO` `HANDS` `LEGS` `FEET` `BACK`), `covers` (list of body regions such as `TORSO_UPPER` or `HAND_L`), `bite` / `scratch` block chance 0–1, `maxCondition`; optional `capacity`, `tearable`, `faceGuard`, `insulation`, `waterproof` |
| `throwable` | `{ kind: ALARM / FIRECRACKER / MOLOTOV, range, heat? }` |
| `repair`, `stressRelief`, `boredomRelief`, `calories`, `drug`, `reading`, `comfort` | as in `src/data/item_types.ts` |

Items need no art. Held weapons are drawn from their stats: blunt, blade, pistol or long gun.

### `recipes`: simple instant crafts

```json
{ "id": "REBAR_CLUB", "name": "Rebar Club",
  "inputs": [{ "itemId": "ScrapMetal", "count": 2 }, { "itemId": "DuctTape", "count": 1 }],
  "output": { "itemId": "RebarClub", "count": 1 },
  "bench": "WORKBENCH", "skill": { "id": "Carpentry", "level": 0 }, "xp": 10 }
```

- The recipe is registered as `<modId>:<id>` and appears in the inventory's craft row.
- `bench` is optional. It names the furniture the crafter must stand within 2 tiles of, for
  example `WORKBENCH`, `RELOADING_BENCH` or `STOVE`.
- `skill` is optional: a minimum skill level. Its `xp` is awarded on each craft.
- Skills: `Fitness` `Strength` `Blunt` `Blade` `Firearms` `Carpentry` `FirstAid` `Sneaking`
  `Mechanics` `Farming` `Foraging` `Trapping`.

### `loot`: weighted entries added to room loot tables

```json
{ "room": "HARDWARE", "itemId": "FramingHammer", "weight": 2, "min": 1, "max": 1 }
```

- `room` is any room type in `src/data/rooms_registry.ts` / `rooms_world.ts`, such as
  `KITCHEN`, `BEDROOM`, `HARDWARE`, `GARAGE`, `PHARMACY` or `GUN_SHOP`. Use `CAR` for car
  trunks.
- `weight` is relative to the table's other entries. Most vanilla entries weigh 0.5–5.
- `min` and `max` set the stack size and default to 1.
- Loot is rolled when a map or county sector is generated. Mods change only worlds
  generated after they are enabled.

### `zombies`: stat overrides for the existing types

```json
"zombies": { "SPRINTER": { "speed": 3.9 }, "BRUTE": { "hp": 9 } }
```

- Types: `SHAMBLER` `SPRINTER` `BRUTE` `SCREAMER` `CRAWLER` `RIOT` `BLOATER` `STALKER` `SOLDIER`.
- Tunable stats: `speed`, `wanderSpeed`, `hp`, `hearing`, `sightRange`, `sightConeDeg`,
  `attackInterval`, `damageMult` and `barricadeMult`.
- New zombie types are not supported, because every type needs its own art, animation and
  voice.

### `tweaks`: global multipliers

| Tweak | Range | Effect |
|---|---|---|
| `zombieDensity` | 0.1–5 | × zombies generated in county sectors (and the active-zombie cap) |
| `lootMult` | 0.1–5 | × county loot stack sizes (and loot chance when below 1) |
| `hordeMult` | 0–5 | × roaming hordes |
| `hungerMult` | 0.1–5 | × hunger and thirst rates |
| `infectionMult` | 0–5 | × zombie infection speed |
| `damageTakenMult` | 0.1–5 | × wound severity taken by the player |
| `zombieSpeedMult` | 0.25–3 | × every zombie's speed (applied after `zombies`) |
| `zombieHpMult` | 0.25–5 | × every zombie's health |
| `zombieHearingMult` | 0–3 | × every zombie's hearing |
| `zombieSightMult` | 0–3 | × every zombie's sight range |

The tweaks of several mods multiply together. They stack on top of the chosen difficulty.

## Load order and determinism

Mods apply in list order. A later mod can override, or add loot for, items from an earlier
one. A mod is pure data: the same seed with the same mods in the same order always produces
the same world and the same simulation.
