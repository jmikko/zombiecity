import { Rng } from '../core/rng';
import { itemDef } from '../data/items_registry';
import type { GameState } from './game_state';
import { emptyIntent, type PlayerIntent, type UiCommand } from './intent';
import { isBleeding } from './entities/body_health';
import { careCommand, dressCommand, nearestBed } from './bot_care';
import { getTimeOfDay } from '../core/clock';
import { isNode } from './ai/pathfinder';
import { Navigator, type Tile } from './bot_nav';

const d2 = (p: { x: number; y: number }, q: { x: number; y: number }): number => (p.x - q.x) ** 2 + (p.y - q.y) ** 2;

/** Containers further than this (tiles) are not worth a trip. */
const LOOT_RANGE = 34;
const KEEP_GROUPS = ['FOOD', 'MEDICAL', 'WEAPON', 'CLOTHING'] as const;
/** Stay this far (tiles) from hostile people with guns, and do not loot near them. */
const RAIDER_AVOID = 18;
/** Zombies that count double when deciding whether we are outnumbered. */
const TOUGH = new Set(['BRUTE', 'RIOT', 'STALKER', 'SOLDIER']);

/**
 * A scripted survivor for soak tests and balance runs. It arms itself with the best melee
 * weapon it carries, walks real paths (opening doors) to search nearby containers and keeps
 * food, medicine and weapons, fights single zombies, shoves and backs off from crowds and
 * when unarmed or badly hurt, stomps the prone, bandages, eats and drinks.
 * It owns its own RNG so it never perturbs the game's random stream.
 */
export class SurvivorBot {
  private rng: Rng;
  private tick = 0;
  private nav = new Navigator();
  private mode: 'IDLE' | 'LOOT' | 'WANDER' | 'FLEE' | 'REST' = 'IDLE';
  private bed: Tile | null = null;
  private noBedUntil = 0;
  private target: number | null = null;
  private skip = new Set<number>();
  private replanAt = 0;
  private lastShove = -1e9;
  /** No awake zombie within 10 tiles (safe to bandage). */
  private calm = true;

  constructor(seed: number) {
    this.rng = new Rng(seed ^ 0x5eed);
  }

  intent(s: GameState): PlayerIntent {
    const i = emptyIntent();
    const p = s.player;
    this.tick++;
    if (p.actor.dead || s.gameOver || p.sleeping) return i;
    const fought = this.fight(s, i);
    const cmd = this.needs(s);
    if (cmd) i.commands.push(cmd);
    if (fought) return i;
    if (p.action) return i;
    this.forage(s, i);
    return i;
  }

  /** Close combat and retreat; true when it took over this tick. */
  private fight(s: GameState, i: PlayerIntent): boolean {
    const p = s.player;
    const a = p.actor;
    const w = p.equipped ? itemDef(p.equipped).weapon : undefined;
    const armed = !!w && w.kind !== 'UNARMED' && w.kind !== 'FIREARM';
    const reach = (armed ? w.range : 0.85) + 0.45;
    type Foe = { x: number; y: number; prone: boolean; dog: boolean };
    let nearest = null as Foe | null;  // set inside see()
    let nd = Infinity;
    let awake6 = 0;
    let awake10 = 0;
    let gunner = false;
    let cx = 0;
    let cy = 0;
    const see = (pos: { x: number; y: number }, awake: boolean, prone: boolean, dog = false, weight = 1): void => {
      const d = d2(pos, a.pos);
      if (d > 144) return;
      // Dogs outrun us: they never count toward running away, we stand and fight them.
      if (awake && !dog && d < 100) { awake10++; cx += pos.x; cy += pos.y; }
      if (awake && !dog && d < 36) awake6 += weight;
      if (d < nd && (awake || prone || d < reach * reach)) { nd = d; nearest = { x: pos.x, y: pos.y, prone, dog }; }
    };
    for (const z of s.zombies) {
      if (z.actor.dead || z.actor.level !== a.level) continue;
      see(z.actor.pos, z.ai.mode !== 'DORMANT' && z.ai.mode !== 'WANDER' && z.ai.mode !== 'PRONE', z.ai.mode === 'PRONE', false, TOUGH.has(z.type) ? 2 : 1);
    }
    let dogs = 0;
    for (const an of s.animals) {
      if (an.dead || an.state !== 'ATTACK' || an.targetId !== a.id || an.actor.level !== a.level) continue;
      dogs++;
      see(an.actor.pos, true, false, true);
    }
    // Hostile people: fight one with a club, keep well away from a gun.
    for (const n of s.npcs) {
      if (n.actor.dead || !n.hostile || n.actor.level !== a.level) continue;
      const gun = !!n.equipped && itemDef(n.equipped).weapon?.kind === 'FIREARM';
      const d = d2(n.actor.pos, a.pos);
      if (gun && d < RAIDER_AVOID * RAIDER_AVOID) { gunner = true; awake10++; cx += n.actor.pos.x; cy += n.actor.pos.y; }
      else if (!gun) see(n.actor.pos, true, false);
    }
    this.calm = awake10 === 0 && dogs === 0;
    const hurt = p.body.health < 45;
    const outnumbered = awake6 >= (armed ? 3 : 2);
    const prone = nearest?.prone ?? false;
    // Retreat: crowds, no weapon, badly hurt, out of breath, or someone with a gun.
    const mustFlee = gunner || (awake10 > 0 && (outnumbered || !armed || hurt || p.vitals.endurance < 20));
    if (nearest && nd < reach * reach) {
      i.aimAt = { x: nearest.x, y: nearest.y };
      const ready = p.combat.cooldown <= 0 && p.combat.windup <= 0 && !p.action;
      if (nearest.dog) { i.attack = ready; return true; }
      // A downed one with nobody else close: stomp it (Space over a prone zombie).
      if (prone && awake6 <= 1) { i.shove = ready && this.tick % 20 === 0; return true; }
      // Shove first (often knocks it down for a stomp), then swing while it staggers.
      if (!mustFlee && armed && !prone) {
        if (ready && this.tick - this.lastShove > 150) { i.shove = true; this.lastShove = this.tick; } else i.attack = ready;
        return true;
      }
      // Too many / unarmed / hurt: shove the closest off, then back away between shoves.
      if (!prone && ready && this.tick - this.lastShove > 45) { i.shove = true; this.lastShove = this.tick; return true; }
    }
    if (dogs > 0 && !mustFlee && nearest?.dog) {
      // Close the gap on a circling dog rather than turning our back on it.
      i.aimAt = { x: nearest.x, y: nearest.y };
      i.moveX = nearest.x - a.pos.x;
      i.moveY = nearest.y - a.pos.y;
      return true;
    }
    if (mustFlee && !p.action) {
      if (this.mode !== 'FLEE' || !this.nav.goal || this.tick >= this.replanAt) this.planFlee(s, cx / awake10, cy / awake10);
      if (this.nav.goal) { this.nav.step(s, i, p.vitals.endurance > 15); return true; }
      i.moveX = Math.sign(a.pos.x - cx / awake10);
      i.moveY = Math.sign(a.pos.y - cy / awake10);
      i.sprint = p.vitals.endurance > 15;
      return true;
    }
    if (this.mode === 'FLEE') { this.mode = 'IDLE'; this.nav.clear(); }
    return false;
  }

  /** Run 10–16 tiles straight away from the threats' centre, along a real path. */
  private planFlee(s: GameState, tx: number, ty: number): void {
    const a = s.player.actor;
    const base = Math.atan2(a.pos.y - ty, a.pos.x - tx);
    this.mode = 'FLEE';
    this.replanAt = this.tick + 90;
    for (const off of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
      for (const r of [14, 10, 6]) {
        const g = { x: Math.floor(a.pos.x + Math.cos(base + off) * r), y: Math.floor(a.pos.y + Math.sin(base + off) * r), z: a.level };
        if (isNode(s.world, g.x, g.y, g.z) && this.nav.go(s, g)) return;
      }
    }
    this.nav.clear();
  }

  /** Search containers (nearest first), keep the useful finds; wander when nothing is near. */
  private forage(s: GameState, i: PlayerIntent): void {
    const p = s.player;
    if (this.mode === 'LOOT' && this.target !== null) {
      const c = s.containers.find((it) => it.id === this.target);
      if (!c) { this.mode = 'IDLE'; this.target = null; }
      else if (c.searched) {
        for (const group of KEEP_GROUPS) i.commands.push({ type: 'TAKE_ALL', containerId: c.id, group });
        this.skip.add(c.id);
        this.mode = 'IDLE';
        this.target = null;
        return;
      } else {
        const st = this.nav.step(s, i);
        if (st === 'ARRIVED') {
          i.aimAt = { x: c.x + 0.5, y: c.y + 0.5 };
          i.moveX = 0; i.moveY = 0;
          i.interact = this.tick % 20 === 0;
          if (this.tick >= this.replanAt) { this.skip.add(c.id); this.mode = 'IDLE'; }  // could not open it
        } else if (st === 'STUCK') { this.skip.add(c.id); this.mode = 'IDLE'; }
        else this.replanAt = this.tick + 240;
        return;
      }
    }
    if (this.mode === 'REST') { this.rest(s, i); return; }
    if (this.mode === 'WANDER' && this.tick < this.replanAt && this.nav.step(s, i) === 'MOVING') return;
    if (this.tick % 15 !== 0) return;
    if (this.wantSleep(s) && this.planRest(s)) return;
    if (this.pickContainer(s)) return;
    this.mode = 'WANDER';
    this.replanAt = this.tick + 900;
    const a = p.actor;
    for (let k = 0; k < 6; k++) {
      const ang = this.rng.range(0, Math.PI * 2);
      const r = this.rng.range(20, 40);
      const g = { x: Math.floor(a.pos.x + Math.cos(ang) * r), y: Math.floor(a.pos.y + Math.sin(ang) * r), z: 0 };
      if (isNode(s.world, g.x, g.y, 0) && this.nav.go(s, g)) return;
    }
  }

  /** Tired (sooner at night), safe and not bleeding: time to find a bed. */
  private wantSleep(s: GameState): boolean {
    const p = s.player;
    const h = getTimeOfDay(s.clock).hour;
    const night = h >= 21 || h < 5;
    return this.tick >= this.noBedUntil && this.calm && !isBleeding(p.body) && p.vitals.fatigue > (night ? 40 : 70);
  }

  private planRest(s: GameState): boolean {
    const b = nearestBed(s, 24);
    if (b && b.stand.some((g) => this.nav.go(s, g))) { this.mode = 'REST'; this.bed = b.bed; this.replanAt = this.tick + 1800; return true; }
    this.noBedUntil = this.tick + 3600;
    return false;
  }

  /** Walk to the bed, then press F on it until asleep (the sim refuses while threats are near). */
  private rest(s: GameState, i: PlayerIntent): void {
    if (!this.bed || this.tick >= this.replanAt) { this.mode = 'IDLE'; this.noBedUntil = this.tick + 1200; return; }
    const st = this.nav.step(s, i);
    if (st === 'STUCK') { this.mode = 'IDLE'; this.noBedUntil = this.tick + 1200; return; }
    if (st !== 'ARRIVED') return;
    i.aimAt = { x: this.bed.x + 0.5, y: this.bed.y + 0.5 };
    i.moveX = 0; i.moveY = 0;
    i.interact = this.tick % 30 === 0;
  }

  private pickContainer(s: GameState): boolean {
    const a = s.player.actor;
    const raiders = s.npcs.filter((n) => n.hostile && !n.actor.dead);
    const nearRaider = (c: { x: number; y: number }): boolean => raiders.some((n) => d2(n.actor.pos, c) < (RAIDER_AVOID + 4) ** 2);
    const cand = s.containers
      .filter((c) => !c.searched && !this.skip.has(c.id) && Math.abs(c.x - a.pos.x) < LOOT_RANGE && Math.abs(c.y - a.pos.y) < LOOT_RANGE && !nearRaider(c))
      .map((c) => ({ c, d: Math.hypot(c.x + 0.5 - a.pos.x, c.y + 0.5 - a.pos.y) + 6 * Math.abs(c.z - a.level) }))
      .sort((u, v) => u.d - v.d || u.c.id - v.c.id)
      .slice(0, 3);
    for (const { c } of cand) {
      const spots: Tile[] = [{ x: c.x, y: c.y + 1, z: c.z }, { x: c.x + 1, y: c.y, z: c.z }, { x: c.x, y: c.y - 1, z: c.z }, { x: c.x - 1, y: c.y, z: c.z }, { x: c.x, y: c.y, z: c.z }];
      if (spots.some((g) => this.nav.go(s, g))) {
        this.mode = 'LOOT';
        this.target = c.id;
        this.replanAt = this.tick + 240;
        return true;
      }
      this.skip.add(c.id);
    }
    return false;
  }

  /** First aid, arm up, eat and drink (one command every half second). */
  private needs(s: GameState): UiCommand | null {
    const p = s.player;
    if (p.action || this.tick % 30 !== 0) return null;
    const care = this.calm ? careCommand(p) : null;
    if (care) return care;
    const dress = this.calm ? dressCommand(p) : null;
    if (dress) return dress;
    const best = this.bestWeapon(s);
    if (best && best !== p.equipped) return { type: 'EQUIP', itemId: best };
    const pick = (want: (h: number, t: number) => boolean): string | null => {
      for (const st of p.inventory.items) {
        const f = itemDef(st.itemId).food;
        if (f && want(f.hunger, f.thirst)) return st.itemId;
      }
      return null;
    };
    if (p.vitals.thirst > 45) { const id = pick((_h, t) => t < 0); if (id) return { type: 'USE', itemId: id }; }
    if (p.vitals.hunger > 45) { const id = pick((h) => h < 0); if (id) return { type: 'USE', itemId: id }; }
    return null;
  }

  /** The hardest-hitting melee weapon carried (or held). */
  private bestWeapon(s: GameState): string | null {
    const p = s.player;
    let best: string | null = null;
    let score = 0;
    const ids = p.equipped ? [p.equipped, ...p.inventory.items.map((st) => st.itemId)] : p.inventory.items.map((st) => st.itemId);
    for (const id of ids) {
      const w = itemDef(id).weapon;
      if (!w || w.kind === 'UNARMED' || w.kind === 'FIREARM' || itemDef(id).throwable) continue;
      const v = w.damage * Math.min(2, w.range) * w.maxHits / w.swingTime;
      if (v > score) { score = v; best = id; }
    }
    return best;
  }
}
