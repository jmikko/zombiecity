# Zombie City

A 2.5D isometric, multi-floor survival simulation in the spirit of *Project Zomboid*:
a deterministic headless simulation (TypeScript) rendered with PixiJS v8.

```bash
npm install
npm run dev        # http://localhost:5173  (?seed=42&map=test|neighborhood&autostart)
npm run check      # strict typecheck (incl. DOM-free sim build) + Vitest suite
npm run build      # production bundle in dist/
```

The architecture, data contracts and phased plan live in [AGENTS.md](AGENTS.md).
Controls: WASD move · Shift sprint · Q sneak · RMB aim · LMB attack/fire · Space shove/stomp ·
E interact / sleep · B barricade · R reload · F flashlight · G lift furniture · L lock door · M mute ·
H health · I inventory · C skills · T trade ·
F2 debug · F5/F9 quick save/load · P pause · wheel zoom.
