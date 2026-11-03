import { Rng } from '../core/rng';
import { itemDef } from '../data/items_registry';
import type { GameState } from './game_state';
import { emptyIntent, type PlayerIntent, type UiCommand } from './intent';
import { isBleeding } from './entities/body_health';

const d2 = (p: { x: number; y: number }, q: { x: number; y: number }): number => (p.x - q.x) ** 2 + (p.y - q.y) ** 2;

/**
 * A crude scripted survivor for soak tests and balance runs: fights what is close, flees
 * crowds, bandages, eats, drinks and wanders between buildings pressing F. It owns its own
 * RNG so it never perturbs the game's random stream.
 */
export class SurvivorBot {
  private rng: Rng;
  private goal: { x: number; y: number } | null = null;
  private goalTimer = 0;
  private tick = 0;

  constructor(seed: number) {
    this.rng = new Rng(seed ^ 0x5eed);
  }

  intent(s: GameState): PlayerIntent {
    const i = emptyIntent();
    const p = s.player;
    const a = p.actor;
    this.tick++;
    if (p.actor.dead || s.gameOver) return i;
    if (p.sleeping) return i;
    const cmd = this.needs(s);
    if (cmd) { i.commands.push(cmd); return i; }
    if (p.action) return i;

    let nearest: { x: number; y: number } | null = null;
    let nd = Infinity;
    let close = 0;
    for (const z of s.zombies) {
      if (z.actor.dead || z.actor.level !== a.level) continue;
      const d = d2(z.actor.pos, a.pos);
      if (d < 36) close++;
      if (d < nd) { nd = d; nearest = z.actor.pos; }
    }
    if (nearest && nd < 2.2 * 2.2) {
      i.aimAt = { x: nearest.x, y: nearest.y };
      if (close >= 3) i.shove = this.tick % 40 === 0;
      else i.attack = this.tick % 30 === 0;
      return i;
    }
    if (nearest && close >= 4 && p.vitals.endurance > 30) {
      i.moveX = Math.sign(a.pos.x - nearest.x);
      i.moveY = Math.sign(a.pos.y - nearest.y);
      i.sprint = true;
      return i;
    }
    this.goalTimer -= 1 / 60;
    if (!this.goal || this.goalTimer <= 0 || d2(this.goal, a.pos) < 1) {
      this.goal = { x: a.pos.x + this.rng.range(-20, 20), y: a.pos.y + this.rng.range(-20, 20) };
      this.goalTimer = 12;
    }
    const dx = this.goal.x - a.pos.x;
    const dy = this.goal.y - a.pos.y;
    i.moveX = Math.abs(dx) > 0.4 ? Math.sign(dx) : 0;
    i.moveY = Math.abs(dy) > 0.4 ? Math.sign(dy) : 0;
    i.aimAt = { x: this.goal.x, y: this.goal.y };
    i.interact = this.tick % 120 === 0;
    return i;
  }

  private needs(s: GameState): UiCommand | null {
    const p = s.player;
    if (p.action || this.tick % 30 !== 0) return null;
    if (isBleeding(p.body)) {
      const region = p.body.regions.find((r) => r.wounds.some((w) => w.bleedRate > 0 && !w.isBandaged));
      if (region) return { type: 'MEDICAL', action: 'BANDAGE', region: region.id };
    }
    const pick = (want: (h: number, t: number) => boolean): string | null => {
      for (const st of p.inventory.items) {
        const f = itemDef(st.itemId).food;
        if (f && want(f.hunger, f.thirst)) return st.itemId;
      }
      return null;
    };
    if (p.vitals.thirst > 50) { const id = pick((_h, t) => t < 0); if (id) return { type: 'USE', itemId: id }; }
    if (p.vitals.hunger > 50) { const id = pick((h) => h < 0); if (id) return { type: 'USE', itemId: id }; }
    return null;
  }
}
