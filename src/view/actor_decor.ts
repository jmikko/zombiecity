import { Container, Graphics } from 'pixi.js';
import type { Human, ZombieState } from '../sim/game_state';
import { poseOffset, type PoseFrame } from './anim/pose';
import { injuryLook, zombieDamageLevel, NO_INJURY, type InjuryLook } from './anim/injury';
import { addIllnessOffset, blankIllness, faceCode, illnessLook, illSeed, illSkin, veinCode, NO_ILLNESS, type IllnessLook } from './anim/illness';
import type { Appearance } from './anim/looks';
import { ActorMarksArt, type MarkKind } from './art/actor_marks_art';

/**
 * Injury, damage and illness visuals on top of a character's cached layers: torn
 * clothes, blood and missing limbs on zombies, bandages, limp / hunch / shiver
 * body offsets on humans, plus infection / sickness looks (anim/illness.ts):
 * skin pallor and casts, infected veins, face marks, slump / retch / twitch.
 * Overlays are shared GraphicsContexts (see art/actor_marks_art.ts); only tints
 * and the body transform are per actor.
 */
export interface ActorMarks { injury: InjuryLook; gore: number; tear: number; ill: Readonly<IllnessLook>; seed: number; }

/** One reused illness look per living human (no per-frame allocation). */
const ILL = new Map<number, IllnessLook>();

export function humanMarks(h: Human): ActorMarks {
  if (h.actor.dead) return { injury: NO_INJURY, gore: 0, tear: 0, ill: NO_ILLNESS, seed: 0 };
  let ill = ILL.get(h.actor.id);
  if (!ill) {
    if (ILL.size > 512) ILL.clear();
    ill = blankIllness();
    ILL.set(h.actor.id, ill);
  }
  return { injury: injuryLook(h.body.regions, h.vitals), gore: 0, tear: 0, ill: illnessLook(h.body, h.vitals, ill), seed: illSeed(h.actor.id) };
}

export function zombieMarks(z: ZombieState, look: Appearance): ActorMarks {
  const gore = zombieDamageLevel(z.hp, z.maxHp) + look.stains * 4 + look.missing * 16;
  return { injury: NO_INJURY, gore, tear: look.tear, ill: NO_ILLNESS, seed: 0 };
}

/** The actor's own skin with its illness applied (unchanged when healthy). */
export const markedSkin = (skin: number, m: ActorMarks): number => illSkin(skin, m.ill);

const now = (): number => performance.now() / 1000;

export class ActorDecor {
  readonly art = new ActorMarksArt();

  /** Topmost child of the actor's mirrored body: rips (skin tint), veins (skin tint), gore, bandages, face marks. */
  make(body: Container): Container {
    const c = new Container();
    c.addChild(new Graphics(), new Graphics(), new Graphics(), new Graphics(), new Graphics());
    body.addChild(c);
    return c;
  }

  /**
   * `faceX` = screen-x sign of the facing (lean direction), `skinTint` / `light`
   * are the already-lit tints of the skin layer and of fixed-colour bits.
   */
  apply(deco: Container, body: Container, m: ActorMarks, look: Appearance, pf: PoseFrame, dir: number, faceX: number, phase: number, skinTint: number, light: number): void {
    const [rips, veins, gore, band, face] = deco.children as Graphics[];
    const set = (g: Graphics, kind: MarkKind, variant: number, tint: number): void => {
      g.visible = variant !== 0;
      if (!g.visible) return;
      g.context = this.art.get(kind, look.build, pf.pose, pf.frame, dir, variant);
      g.tint = tint;
    };
    set(rips!, 'rips', m.tear, skinTint);
    set(veins!, 'veins', veinCode(m.ill), skinTint);
    set(gore!, 'gore', m.gore, light);
    set(band!, 'band', m.injury.bandages, light);
    set(face!, 'face', faceCode(m.ill), light);
    const t = now();
    const o = addIllnessOffset(poseOffset(m.injury, pf.pose, phase, t), m.ill, pf.pose, t, m.seed);
    body.position.set(o.dx, o.dy);
    body.rotation = o.tilt;
    body.skew.x = o.lean === 0 ? 0 : -Math.sign(faceX || 1) * o.lean;
    body.scale.y = o.squash;
  }

  destroy(): void {
    this.art.destroy();
  }
}
