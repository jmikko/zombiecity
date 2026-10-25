# ZombieCity Music Tracks (Google MusicFX / DeepMind Lyria)

Place your generated audio loop files in this folder. The game's `MusicDirector` automatically detects and loads them (`.mp3`, `.webm`, or `.wav`).

## Required Tracks

### 1. `explore.mp3` (or `.webm` / `.wav`)
- **Situation:** Calm daytime exploration, safehouse resting, reading, crafting.
- **Google MusicFX Prompt:**
  > `75 BPM, D minor, sparse fingerpicked acoustic guitar, mournful solo cello, melancholic piano, dark post-apocalyptic ambient, Project Zomboid style, minimal, cinematic room resonance`
- **Settings:** Toggle **Looping: On** (or 60–70s loop).

### 2. `suspense.mp3` (or `.webm` / `.wav`)
- **Situation:** Nighttime, dark unlit building interiors, rainstorms, lurking zombies nearby (within 16 tiles), bleeding/injury.
- **Google MusicFX Prompt:**
  > `75 BPM, D minor, dark suspense drone, high dissonant violin tremolo clusters, eerie bowed metal, muted heartbeat rhythm, tension horror soundtrack, unsettling`
- **Settings:** Toggle **Looping: On**.

### 3. `combat.mp3` (or `.webm` / `.wav`)
- **Situation:** Active pursuit (`PURSUE`), attacking zombies, horde siren events, critical danger.
- **Google MusicFX Prompt:**
  > `75 BPM, D minor, urgent tribal combat drums, distorted acoustic bass pulse, screeching strings, chaotic percussion, dark cinematic action horror`
- **Settings:** Toggle **Looping: On**.

---
*Note: If these files are absent, the game gracefully runs an internal procedural dark ambient drone so the world is never dead silent.*
