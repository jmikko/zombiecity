# Zombie City

A 2.5D isometric, multi-floor survival simulation in the spirit of *Project Zomboid*:
a deterministic headless simulation (TypeScript) rendered with PixiJS v8.

```bash
npm install
npm run dev        # http://localhost:5173  (?seed=42&map=county|neighborhood|test&mode=campaign&autostart)
npm run check      # strict typecheck (incl. DOM-free sim build) + Vitest suite
npm run build      # production bundle in dist/
```

Play a **sandbox** run (survive as long as you can) or the **campaign** (reach the evacuation flight),
in a streamed county of 1152 × 1152 tiles with an optional living world (weather, cold, utilities failing).

The architecture, data contracts and phased plan live in [AGENTS.md](AGENTS.md).
Controls (all rebindable in Settings): WASD move · Shift sprint · Q sneak · RMB aim · LMB attack/fire/throw ·
Space shove/stomp · E interact / sleep · B barricade · R reload · F flashlight · G lift furniture ·
L lock door · H health · I inventory · C skills · T trade · M map · J journal · N mute ·
Esc pause menu · F2 debug · F4 weather preview · F5/F9 quick save/load · wheel zoom.
