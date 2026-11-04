import { Container, Graphics } from 'pixi.js';
import type { Human, ZombieState } from '../sim/game_state';
import { poseOffset, type PoseFrame } from './anim/pose';
import { injuryLook, zombieDamageLevel, NO_INJURY, type InjuryLook } from './anim/injury';
import type { Appearance } from './anim/looks';
import { ActorMarksArt } from './art/actor_marks_art';

/**
 * Injury and damage visuals on top of a character's cached layers: torn
 * clothes, blood and missing limbs on zombies, bandages, limp / hunch /
 * shiver body offsets on humans. Overlays are shared GraphicsContexts
 * (see art/actor_marks_art.ts); only tints and the body transform are per actor.
 */
export interface ActorMarks { injury: InjuryLook; gore: number; tear: number; }

export function humanMarks(h: Human): ActorMarks {
  return { injury: h.actor.dead ? NO_INJURY : injuryLook(h.body.regions, h.vitals), gore: 0, tear: 0 };
}

export function zombieMarks(z: ZombieState, look: Appearance): ActorMarks {
  const gore = zombieDamageLevel(z.hp, z.maxHp) + look.stains * 4 + look.missing * 16;
  return { injury: NO_INJURY, gore, tear: look.tear };
}

const now = (): number => performance.now() / 1000;

export class ActorDecor {
  readonly art = new ActorMarksArt();

  /** Topmost child of the actor's mirrored body: rips (skin tint), gore, bandages. */
  make(body: Container): Container {
    const c = new Container();
    c.addChild(new Graphics(), new Graphics(), new Graphics());
    body.addChild(c);
    return c;
  }

  /**
   * `faceX` = screen-x sign of the facing (lean direction), `skinTint` / `light`
   * are the already-lit tints of the skin layer and of fixed-colour bits.
   */
  apply(deco: Container, body: Container, m: ActorMarks, look: Appearance, pf: PoseFrame, dir: number, faceX: number, phase: number, skinTint: number, light: number): void {
    const [rips, gore, band] = deco.children as Graphics[];
    const set = (g: Graphics, kind: 'rips' | 'gore' | 'band', variant: number, tint: number): void => {
      g.visible = variant !== 0;
      if (!g.visible) return;
      g.context = this.art.get(kind, look.build, pf.pose, pf.frame, dir, variant);
      g.tint = tint;
    };
    set(rips!, 'rips', m.tear, skinTint);
    set(gore!, 'gore', m.gore, light);
    set(band!, 'band', m.injury.bandages, light);
    const o = poseOffset(m.injury, pf.pose, phase, now());
    body.position.set(o.dx, o.dy);
    body.rotation = o.tilt;
    body.skew.x = o.lean === 0 ? 0 : -Math.sign(faceX || 1) * o.lean;
    body.scale.y = o.squash;
  }

  destroy(): void {
    this.art.destroy();
  }
}
