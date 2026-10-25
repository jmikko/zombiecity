#!/usr/bin/env node
import { writeFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';

/**
 * Automated Sound Effects Generator for ZombieCity using the ElevenLabs SFX API.
 * 
 * Usage:
 *   $env:ELEVENLABS_API_KEY = "your_api_key_here"
 *   node scripts/generate_audio.mjs
 * 
 * Flags:
 *   --category=zombies | vehicles | sfx   (default: all)
 *   --force                               (overwrite existing files)
 */

const API_KEY = process.env.ELEVENLABS_API_KEY;

if (!API_KEY) {
  console.error('\n❌ ERROR: ELEVENLABS_API_KEY environment variable is not set.\n');
  console.log('To generate sound effects automatically:');
  console.log('1. Get a free API key at: https://elevenlabs.io');
  console.log('2. In PowerShell, run:');
  console.log('   $env:ELEVENLABS_API_KEY = "sk_your_key_here"');
  console.log('   node scripts/generate_audio.mjs\n');
  process.exit(1);
}

const MANIFEST = [
  // --- ZOMBIES ---
  {
    category: 'zombies',
    filename: 'shambler_1.mp3',
    text: 'Low hollow zombie groan, decaying corpse voice, dry raspy throat exhale, walking dead, horror creature vocal, close mic, dry, no reverb',
    duration: 1.4,
  },
  {
    category: 'zombies',
    filename: 'shambler_2.mp3',
    text: 'Guttural dragging zombie moan, rotting undead voice, dry raspy throat exhale, horror',
    duration: 1.4,
  },
  {
    category: 'zombies',
    filename: 'sprinter_1.mp3',
    text: 'Terrifying rabid infected snarl, aggressive wet human panting, feral rabid scream, 28 Days Later style, fast zombie vocal',
    duration: 0.9,
  },
  {
    category: 'zombies',
    filename: 'brute_1.mp3',
    text: 'Cavernous subterranean monster chest roar, deep sub-bass vibration growl, massive mutated giant creature, guttural rumble',
    duration: 1.8,
  },
  {
    category: 'zombies',
    filename: 'screamer_1.mp3',
    text: 'Blood-curdling banshee shriek, piercing high-pitched woman horror scream, shrill vocal flutter, terrifying alarm screech',
    duration: 1.4,
  },
  {
    category: 'zombies',
    filename: 'bloater_1.mp3',
    text: 'Disgusting wet bubbling flesh, thick viscous liquid churning, noxious vomit gurgle, bile sloshing, horror creature',
    duration: 1.3,
  },
  {
    category: 'zombies',
    filename: 'crawler_1.mp3',
    text: 'Raspy throat choking wheeze, floor scraping, dragging zombie desperate exhale, dying breath',
    duration: 1.0,
  },
  {
    category: 'zombies',
    filename: 'riot_1.mp3',
    text: 'Muffled resonant zombie groan behind thick plastic riot visor helmet, enclosed hollow moan',
    duration: 1.3,
  },
  {
    category: 'zombies',
    filename: 'stalker_1.mp3',
    text: 'Sinister clicking throat sounds, quiet chittering predator hiss, eerie horror creature',
    duration: 1.0,
  },
  {
    category: 'zombies',
    filename: 'soldier_1.mp3',
    text: 'Harsh choked military combat grunt, aggressive undead bark, guttural shout',
    duration: 0.8,
  },

  // --- VEHICLES ---
  {
    category: 'vehicles',
    filename: 'car_door.mp3',
    text: 'Heavy vintage metal car door slamming shut, solid metal latch click and deep chassis thud',
    duration: 0.6,
  },
  {
    category: 'vehicles',
    filename: 'car_horn.mp3',
    text: '1990s vintage dual-tone sedan car horn honk, classic vehicle horn burst',
    duration: 0.8,
  },
  {
    category: 'vehicles',
    filename: 'car_siren.mp3',
    text: '1990s police cruiser wail siren, high-pitched emergency vehicle electronic siren burst',
    duration: 3.5,
  },
  {
    category: 'vehicles',
    filename: 'engine_idle.mp3',
    text: '1980s beat-up station wagon V8 engine idling, low steady mechanical rumble, exhaust sputtering, steady continuous loop',
    duration: 3.0,
  },

  // --- SFX & COMBAT ---
  {
    category: 'sfx',
    filename: 'gunshot.mp3',
    text: 'Realistic 9mm pistol gunshot outdoor suburban echo, sharp crack, distant street reverb tail',
    duration: 0.8,
  },
  {
    category: 'sfx',
    filename: 'shotgun.mp3',
    text: '12 gauge pump action shotgun blast, deafening initial crack, deep booming bass punch echoing down empty road',
    duration: 1.2,
  },
  {
    category: 'sfx',
    filename: 'hit.mp3',
    text: 'Heavy baseball bat smashing into watermelon, wet bone crunch, splat, visceral combat impact',
    duration: 0.4,
  },
  {
    category: 'sfx',
    filename: 'glass.mp3',
    text: 'Window glass shattering completely, heavy impact, glass shards falling and tinkling on wooden floor',
    duration: 0.9,
  },
  {
    category: 'sfx',
    filename: 'bash.mp3',
    text: 'Heavy wooden door being violently bashed and splintered, wood stress impact',
    duration: 0.5,
  },
];

const args = process.argv.slice(2);
const force = args.includes('--force');
const catFilter = args.find((a) => a.startsWith('--category='))?.split('=')[1];

const targetSounds = catFilter ? MANIFEST.filter((m) => m.category === catFilter) : MANIFEST;
const BASE_DIR = resolve(process.cwd(), 'public', 'audio');

async function generateSound(item) {
  const destDir = join(BASE_DIR, item.category);
  const destPath = join(destDir, item.filename);

  if (existsSync(destPath) && !force) {
    console.log(`⏩ [SKIP] ${item.category}/${item.filename} already exists (use --force to overwrite)`);
    return;
  }

  process.stdout.write(`⏳ Generating ${item.category}/${item.filename}... `);

  try {
    const res = await fetch('https://api.elevenlabs.io/v1/sound-generation', {
      method: 'POST',
      headers: {
        'xi-api-key': API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: item.text,
        duration_seconds: item.duration,
        prompt_influence: 0.35,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      console.log(`❌ Failed (${res.status}): ${errText}`);
      return;
    }

    const arrayBuffer = await res.arrayBuffer();
    writeFileSync(destPath, Buffer.from(arrayBuffer));
    console.log(`✅ Saved (${(arrayBuffer.byteLength / 1024).toFixed(1)} KB)`);
  } catch (err) {
    console.log(`❌ Network Error: ${err.message}`);
  }
}

async function main() {
  console.log(`\n🎧 ZombieCity Audio Generator`);
  console.log(`Found ${targetSounds.length} sounds to process in "${BASE_DIR}".\n`);

  for (let i = 0; i < targetSounds.length; i++) {
    await generateSound(targetSounds[i]);
    // Courtesy 1.5s delay between requests to avoid rate limits
    if (i < targetSounds.length - 1) {
      await new Promise((r) => setTimeout(r, 1500));
    }
  }

  console.log('\n✨ Done! Sound files are ready in public/audio/\n');
}

void main();
