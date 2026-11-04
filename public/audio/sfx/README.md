# ZombieCity Gun & Combat SFX

Place your weapon and combat audio clips in this directory (`public/audio/sfx/`).
The engine automatically detects `.mp3` files, pools multiple variations (e.g. `gunshot_1.mp3`, `gunshot_2.mp3`), and applies pitch jitter.

## Firearms

### 1. Pistol / Rifle / General Gunshot (`gunshot.mp3`)
- **Filenames:** `gunshot.mp3` or `gunshot_1.mp3`, `gunshot_2.mp3`, `gunshot_3.mp3`, `gunshot_4.mp3`
- **Used by:** 9mm Pistol, Magnum Revolver, Hunting Rifle, Assault Rifle, Submachine Gun.
- **ElevenLabs Prompt:**
  > `Realistic 9mm pistol gunshot outdoor suburban echo, sharp crack, loud bang, distant street reverb tail`
- **Duration:** ~0.8s

### 2. Shotgun Blast (`shotgun.mp3`)
- **Filenames:** `shotgun.mp3` or `shotgun_1.mp3`, `shotgun_2.mp3`, `shotgun_3.mp3`, `shotgun_4.mp3`
- **Used by:** Pump Shotgun, Double Barrel, Sawed-off.
- **ElevenLabs Prompt:**
  > `12 gauge pump action shotgun blast, deafening initial crack, deep booming bass punch echoing down empty road, heavy gunpowder report`
- **Duration:** ~1.2s

### 3. Dry Fire / Empty Click (`click.mp3`)
- **Filenames:** `click.mp3`
- **Used by:** Out-of-ammo trigger pull, lockpicking.
- **ElevenLabs Prompt:**
  > `Metallic gun trigger dry fire click, empty gun chamber hammer drop, sharp mechanical latch`
- **Duration:** ~0.3s

---

## Melee & Impact SFX

### 4. Melee Impact / Skull Crunch (`hit.mp3`)
- **Filenames:** `hit.mp3` or `hit_1.mp3` through `hit_4.mp3`
- **Used by:** Baseball bat, crowbar, axe, sledgehammer, knife, fists hitting a zombie.
- **ElevenLabs Prompt:**
  > `Heavy baseball bat smashing into watermelon, wet bone crunch, splat, visceral combat impact, flesh strike`
- **Duration:** ~0.4s

### 5. Weapon Swing Air Whoosh (`whoosh.mp3`)
- **Filenames:** `whoosh.mp3` or `whoosh_1.mp3` through `whoosh_4.mp3`
- **Used by:** Swings that miss.
- **ElevenLabs Prompt:**
  > `Heavy weapon swing through the air, fast whoosh, air displacement`
- **Duration:** ~0.3s

### 6. Window Glass Shatter (`glass.mp3`)
- **Filenames:** `glass.mp3` or `glass_1.mp3` through `glass_4.mp3`
- **Used by:** Zombies breaking windows, bullets shattering glass.
- **ElevenLabs Prompt:**
  > `Window glass shattering completely, heavy impact, glass shards falling and tinkling on wooden floor`
- **Duration:** ~0.9s

### 7. Door / Barricade Bash (`bash.mp3`)
- **Filenames:** `bash.mp3` or `bash_1.mp3` through `bash_4.mp3`
- **Used by:** Zombies banging on wooden doors or wooden plank barricades.
- **ElevenLabs Prompt:**
  > `Heavy wooden door violently bashed, loud thud, wood stress impact, splintering thud`
- **Duration:** ~0.5s

### 8. Player Hurt / Damage Grunt (`hurt.mp3`)
- **Filenames:** `hurt.mp3` or `hurt_1.mp3` through `hurt_4.mp3`
- **Used by:** Receiving a wound, scratch, bite, or blunt damage.
- **ElevenLabs Prompt:**
  > `Male survivor visceral pain grunt, sharp intake of breath, injured impact groan`
- **Duration:** ~0.4s

---

## Animals

### 9. Dog Bark (`bark.mp3`)
- **Filenames:** `bark.mp3` or `bark_1.mp3` through `bark_4.mp3`
- **Used by:** Your dog warning of nearby zombies (loud) and its soft "this way" barks while tracking (same clip, quieter). Falls back to the synthesized yaps when no file is present.
- **ElevenLabs Prompt:**
  > `Single medium-sized mixed-breed dog barking twice, sharp alert warning barks, gruff and tense, close microphone, dry outdoor recording, no reverb, no background noise, no other animals`
- **Duration:** ~1.0s (set the duration manually; "auto" tends to produce long barking runs)
