import { Graphics, type Container } from 'pixi.js';
import { worldToScreen } from '../core/iso_math';
import type { Simulation } from '../sim/sim_loop';
import type { Actor } from '../sim/entities/actor';
import { viewLevel, isProne } from '../sim/entities/actor';
import { ZOMBIES } from '../data/zombies_registry';
import { furnitureDef } from '../data/furniture_registry';
import { depthActor, depthCorpse } from './depth_sorter';
import { grayTint } from './color';
import { litBrightness } from './lighting_mask';
import { shade } from './color';

/**
 * Dynamic actors (player, NPCs, zombies, corpses). Non-player actors render
 * only while their tile is VISIBLE; they are never drawn in FOG.
 */
interface Look { body: number; head: number; outline: number; marker?: number; }

const PLAYER_LOOK: Look = { body: 0x3d6fb5, head: 0xe0b48a, outline: 0x10213a, marker: 0xffffff };
const NPC_LOOKS: Record<string, Look> = {
  FRIENDLY_TRADER: { body: 0x3f9a5a, head: 0xd9a77c, outline: 0x10301a, marker: 0x9cf0b0 },
  CAUTIOUS_NEUTRAL: { body: 0xb59a3d, head: 0xd2a07a, outline: 0x3a3010, marker: 0xf0e09c },
  HOSTILE_RAIDER: { body: 0xa8352f, head: 0xcf9c78, outline: 0x3a1010, marker: 0xff9c9c },
};

export class ActorLayer {
  private gfx = new Map<number, Graphics>();
  private seenThisFrame = new Set<number>();

  constructor(private scene: Container) {}

  private graphicsFor(id: number): Graphics {
    let g = this.gfx.get(id);
    if (!g) {
      g = new Graphics();
      this.gfx.set(id, g);
      this.scene.addChild(g);
    }
    this.seenThisFrame.add(id);
    g.visible = true;
    g.clear();
    return g;
  }

  update(sim: Simulation, ambient: number, viewLvl: number): void {
    this.seenThisFrame.clear();
    const s = sim.state;
    const tint = grayTint(Math.max(0.55, litBrightness(ambient, false)));
    const p = s.player;
    this.drawHuman(p.actor, PLAYER_LOOK, tint, p.combat.windup > 0);
    const pg = this.gfx.get(p.actor.id);
    if (pg && p.carrying) {
      const color = furnitureDef(p.carrying.furnitureId)?.color ?? 0x8b6a3e;
      pg.rect(-13, -66, 26, 16).fill(shade(color, (tint & 255) / 255)).stroke({ width: 1.5, color: 0x1a1410 });
    }
    for (const n of s.npcs) {
      if (!this.shown(sim, n.actor, viewLvl)) continue;
      const look = NPC_LOOKS[n.hostile ? 'HOSTILE_RAIDER' : n.archetype] ?? PLAYER_LOOK;
      this.drawHuman(n.actor, look, tint, n.combat.windup > 0);
    }
    for (const z of s.zombies) {
      if (!this.shown(sim, z.actor, viewLvl)) continue;
      const def = ZOMBIES[z.type];
      if (z.actor.dead) this.drawCorpse(z.actor, def.color, tint);
      else this.drawZombie(z.actor, def.color, def.radius, tint, z.ai.mode === 'SCREAM', z.attackWindup > 0);
    }
    for (const [id, g] of this.gfx) {
      if (this.seenThisFrame.has(id)) continue;
      g.visible = false;
      if (!s.zombies.some((z) => z.actor.id === id) && !s.npcs.some((n) => n.actor.id === id) && s.player.actor.id !== id) {
        g.destroy();
        this.gfx.delete(id);
      }
    }
  }

  private shown(sim: Simulation, a: Actor, viewLvl: number): boolean {
    const lvl = viewLevel(a);
    if (lvl > viewLvl) return false;
    return sim.isVisible(a.pos.x, a.pos.y, lvl);
  }

  private place(g: Graphics, a: Actor): void {
    const sp = worldToScreen(a.pos.x, a.pos.y, a.pos.z);
    g.x = sp.x;
    g.y = sp.y;
    g.zIndex = depthActor(a.pos.x, a.pos.y, a.level);
  }

  /** Small iso-projected facing pointer at ground level. */
  private facing(g: Graphics, a: Actor, color: number, len: number): void {
    const fx = (a.facing.x - a.facing.y) * 16 * len;
    const fy = (a.facing.x + a.facing.y) * 8 * len;
    g.moveTo(0, 0).lineTo(fx, fy).stroke({ width: 2, color, alpha: 0.85 });
    g.circle(fx, fy, 2).fill({ color, alpha: 0.9 });
  }

  private drawHuman(a: Actor, look: Look, tint: number, swinging: boolean): void {
    const g = this.graphicsFor(a.id);
    this.place(g, a);
    if (a.dead) {
      g.ellipse(0, 0, 16, 7).fill({ color: 0x5a0d0d, alpha: 0.7 });
      g.ellipse(0, -3, 12, 5).fill(shade(look.body, 0.6));
      return;
    }
    if (a.stance === 'PRONE') {
      // Lying down (asleep).
      g.ellipse(0, 0, 18, 7).fill({ color: 0x000000, alpha: 0.3 });
      g.ellipse(-3, -4, 13, 5).fill(shade(look.body, (tint & 255) / 255)).stroke({ width: 1.5, color: look.outline });
      g.circle(11, -6, 5).fill(shade(look.head, (tint & 255) / 255)).stroke({ width: 1.5, color: look.outline });
      return;
    }
    const sneak = a.stance === 'SNEAK';
    const hgt = sneak ? 26 : 36;
    g.ellipse(0, 0, 11, 5.5).fill({ color: 0x000000, alpha: 0.35 });
    this.facing(g, a, look.marker ?? 0xffffff, 1.2);
    g.roundRect(-7, -hgt, 14, hgt - 4, 5).fill(shade(look.body, (tint & 255) / 255)).stroke({ width: 1.5, color: look.outline });
    g.circle(0, -hgt - 5, 6).fill(shade(look.head, (tint & 255) / 255)).stroke({ width: 1.5, color: look.outline });
    if (a.stance === 'AIM_STANCE') g.circle(0, -hgt - 14, 2.5).fill(0xffd24a);
    if (swinging) {
      const ang = Math.atan2((a.facing.x + a.facing.y) * 8, (a.facing.x - a.facing.y) * 16);
      g.arc(0, -14, 22, ang - 0.7, ang + 0.7).stroke({ width: 3, color: 0xffffff, alpha: 0.7 });
    }
  }

  private drawZombie(a: Actor, color: number, radius: number, tint: number, screaming: boolean, attacking: boolean): void {
    const g = this.graphicsFor(a.id);
    this.place(g, a);
    const f = (tint & 255) / 255;
    const body = shade(color, f);
    const scale = radius / 0.3;
    if (isProne(a)) {
      g.ellipse(0, 0, 16 * scale, 7 * scale).fill({ color: 0x000000, alpha: 0.3 });
      g.ellipse(0, -4, 14 * scale, 6 * scale).fill(body).stroke({ width: 1.5, color: 0x1b1f14 });
      const hx = (a.facing.x - a.facing.y) * 11;
      const hy = (a.facing.x + a.facing.y) * 5.5 - 5;
      g.circle(hx, hy, 5 * scale).fill(shade(0x9aa37e, f)).stroke({ width: 1, color: 0x1b1f14 });
      return;
    }
    const hgt = 34 * scale;
    g.ellipse(0, 0, 11 * scale, 5.5 * scale).fill({ color: 0x000000, alpha: 0.35 });
    this.facing(g, a, 0xc0503a, 1.0);
    g.roundRect(-7 * scale, -hgt, 14 * scale, hgt - 4, 4).fill(body).stroke({ width: 1.5, color: 0x1b1f14 });
    g.circle(0, -hgt - 5, 6 * Math.min(1.2, scale)).fill(shade(0x9aa37e, f)).stroke({ width: 1.5, color: 0x1b1f14 });
    g.circle(-2, -hgt - 6, 1.2).fill(0xff3020);
    g.circle(2, -hgt - 6, 1.2).fill(0xff3020);
    if (screaming) g.circle(0, -hgt - 5, 14).stroke({ width: 2, color: 0xffe066, alpha: 0.8 });
    if (attacking) g.circle(0, -hgt / 2, 12).stroke({ width: 2, color: 0xff4030, alpha: 0.6 });
  }

  private drawCorpse(a: Actor, color: number, tint: number): void {
    const g = this.graphicsFor(a.id);
    const sp = worldToScreen(a.pos.x, a.pos.y, a.pos.z);
    g.x = sp.x;
    g.y = sp.y;
    g.zIndex = depthCorpse(a.pos.x, a.pos.y, a.level);
    g.ellipse(2, 1, 17, 7).fill({ color: 0x4a0a0a, alpha: 0.6 });
    g.ellipse(0, -2, 13, 5).fill(shade(color, ((tint & 255) / 255) * 0.7));
  }

  destroy(): void {
    for (const g of this.gfx.values()) g.destroy();
    this.gfx.clear();
  }
}
