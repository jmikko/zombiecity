import { runDefense, type DefenseState } from './tutorial_defense';
import type { GameState } from './game_state';
import type { SimContext } from './context';
import { countOf } from './entities/inventory';
import { TileFlags } from '../core/types';
import { dogTutorialProgress } from './tutorial_dog';
import {
  type TutorialStep,
  type TutorialCategory,
  STEP_DEFS,
  TUTORIAL_STEP_ORDER,
} from './tutorial_steps';

export type { TutorialStep, TutorialCategory };
export { TUTORIAL_STEP_ORDER };

export interface TutorialState {
  step: TutorialStep;
  progress: number;
  target: number;
  title: string;
  category: TutorialCategory;
  instruction: string;
  hint: string;
  completed: boolean;
  stepIndex: number;
  totalSteps: number;
  maxStepIndex: number;
  reviewing: boolean;
  baselineKills: number;
  /** Final-test waves (SURVIVE page only). */
  defense?: DefenseState;
}

export function createTutorial(): TutorialState {
  const first = TUTORIAL_STEP_ORDER[0] ?? 'SNEAK';
  const def = STEP_DEFS[first];
  return {
    step: first,
    progress: 0,
    target: def.target,
    title: def.title,
    category: def.category,
    instruction: def.instruction,
    hint: def.hint,
    completed: false,
    stepIndex: 0,
    totalSteps: TUTORIAL_STEP_ORDER.length,
    maxStepIndex: 0,
    reviewing: false,
    baselineKills: -1,
  };
}

export function setTutorialStep(t: TutorialState, next: TutorialStep): void {
  const def = STEP_DEFS[next];
  t.step = next;
  t.progress = 0;
  t.target = def.target;
  t.title = def.title;
  t.category = def.category;
  t.instruction = def.instruction;
  t.hint = def.hint;
  const idx = Math.max(0, TUTORIAL_STEP_ORDER.indexOf(next));
  t.stepIndex = idx;
  const maxIdx = Math.max(t.maxStepIndex ?? 0, idx);
  t.maxStepIndex = maxIdx;
  t.reviewing = idx < maxIdx;
  t.baselineKills = -1;
  delete t.defense;
  if (next === 'COMPLETED') {
    t.completed = true;
    t.progress = def.target;
  }
}

/** Re-derive a loaded tutorial's page text from the current step list (older saves may name a retired step). */
export function normalizeTutorial(t: TutorialState): void {
  const step: TutorialStep = t.step in STEP_DEFS ? t.step : 'PLUMBING_SINK';
  const def = STEP_DEFS[step];
  t.step = step;
  t.title = def.title;
  t.category = def.category;
  t.instruction = def.instruction;
  t.hint = def.hint;
  t.target = def.target;
  t.stepIndex = Math.max(0, TUTORIAL_STEP_ORDER.indexOf(step));
  t.totalSteps = TUTORIAL_STEP_ORDER.length;
  t.maxStepIndex = Math.max(t.maxStepIndex ?? 0, t.stepIndex);
}

export function advanceTutorialStep(t: TutorialState, next?: TutorialStep, kills?: number): void {
  if (next) {
    setTutorialStep(t, next);
    if (kills !== undefined) t.baselineKills = kills;
    return;
  }
  const curIdx = TUTORIAL_STEP_ORDER.indexOf(t.step);
  const nextIdx = Math.min(TUTORIAL_STEP_ORDER.length - 1, curIdx + 1);
  const nextStep = TUTORIAL_STEP_ORDER[nextIdx] ?? 'COMPLETED';
  t.maxStepIndex = Math.max(t.maxStepIndex ?? 0, nextIdx);
  setTutorialStep(t, nextStep);
  t.reviewing = nextIdx < (t.maxStepIndex ?? 0);
  if (kills !== undefined) t.baselineKills = kills;
}

export function prevTutorialStep(t: TutorialState): void {
  const curIdx = TUTORIAL_STEP_ORDER.indexOf(t.step);
  const prevIdx = Math.max(0, curIdx - 1);
  const prevStep = TUTORIAL_STEP_ORDER[prevIdx] ?? 'SNEAK';
  t.maxStepIndex = Math.max(t.maxStepIndex ?? 0, curIdx);
  setTutorialStep(t, prevStep);
  t.reviewing = true;
}

export function onTutorialWhistle(t: TutorialState): void {
  if (t.step === 'STEALTH_LURE' && !t.completed) {
    t.progress += 1;
    if (t.progress >= t.target) {
      advanceTutorialStep(t);
    }
  }
}

export function attachTutorial(ctx: SimContext): void {
  ctx.bus.on('SOUND_EMITTED', (s) => {
    const tut = ctx.state.tutorial;
    if (!tut || tut.completed) return;
    if (s.sourceId === ctx.state.player.actor.id && (s.sourceType === 'WHISTLE' || s.sourceType === 'WHISPER')) {
      onTutorialWhistle(tut);
    }
  });
}

function hasOpenOpening(state: GameState): boolean {
  for (const b of state.buildings) {
    for (let y = b.rect.y0; y <= b.rect.y1; y++) {
      for (let x = b.rect.x0; x <= b.rect.x1; x++) {
        const fl = state.world.flags(x, y, 0);
        if ((fl & (TileFlags.OPEN_NORTH | TileFlags.OPEN_WEST | TileFlags.BROKEN_NORTH | TileFlags.BROKEN_WEST)) !== 0) {
          return true;
        }
      }
    }
  }
  return false;
}

function hasBarricade(state: GameState): boolean {
  for (const b of state.buildings) {
    for (let y = b.rect.y0; y <= b.rect.y1; y++) {
      for (let x = b.rect.x0; x <= b.rect.x1; x++) {
        if (state.world.get('barricadeN', x, y, 0) > 0 || state.world.get('barricadeW', x, y, 0) > 0) {
          return true;
        }
      }
    }
  }
  return false;
}

export function stepTutorial(t: TutorialState, state: GameState, dt: number): void {
  // The night defense runs whenever its page is open, also when replaying it after finishing.
  if (t.step === 'SURVIVE') {
    if (runDefense(t, state, dt) && !t.completed && !t.reviewing) advanceTutorialStep(t, 'COMPLETED', state.stats.kills);
    return;
  }
  if (t.completed || t.step === 'COMPLETED' || t.reviewing) return;
  if (t.baselineKills < 0) t.baselineKills = state.stats.kills;
  const p = state.player;
  const advance = (next?: TutorialStep) => advanceTutorialStep(t, next, state.stats.kills);

  switch (t.step) {
    case 'SNEAK':
      if (p.actor.stance === 'SNEAK' && (Math.abs(p.actor.vel.x) > 0.05 || Math.abs(p.actor.vel.y) > 0.05)) {
        t.progress += dt;
        if (t.progress >= t.target) advance();
      }
      break;

    case 'STEALTH_LURE':
      if (t.progress >= t.target) advance();
      break;

    case 'CAMERA_VISION':
      if (p.actor.stance === 'AIM_STANCE' || p.flashlightOn) {
        t.progress += dt;
        if (t.progress >= t.target) advance();
      }
      break;

    case 'LOOT':
      if (state.containers.some((c) => c.searched)) advance();
      break;

    case 'DOORS_WINDOWS':
      if (hasOpenOpening(state)) advance();
      break;

    case 'STAIRS_CUTAWAY':
      if (p.actor.pos.z >= 0.8 || p.actor.level >= 1) advance();
      break;

    case 'INVENTORY_GEAR':
      if (p.equipped !== null || Object.keys(p.worn).length > 0) advance();
      break;

    case 'VITALS_REST':
      if (p.sleeping || p.vitals.hunger < 100 || p.vitals.thirst < 100) advance();
      break;

    case 'BANDAGE':
      if (p.body.regions.some((r) => r.wounds.some((w) => w.isBandaged || w.isDisinfected || w.isSplinted))) advance();
      break;

    case 'MELEE_COMBAT':
      if (p.combat.cooldown > 0 || state.stats.kills > t.baselineKills || state.zombies.some((z) => !z.actor.dead && z.hp < z.maxHp)) advance();
      break;

    case 'SHOVE_STOMP':
      if (p.combat.shoveCooldown > 0 || state.zombies.some((z) => !z.actor.dead && z.ai.mode === 'PRONE')) advance();
      break;

    case 'STEALTH_KILL':
      if (state.stats.kills > t.baselineKills || (p.equipped && p.actor.stance === 'SNEAK' && p.combat.cooldown > 0)) advance();
      break;

    case 'FIREARMS':
      if (p.loadedAmmo < 15 || p.action?.kind === 'RELOAD' || state.stats.kills > t.baselineKills) advance();
      break;

    case 'THROWABLES':
      if (state.noiseMakers.length > 0 || state.fires.length > 0) advance();
      break;

    case 'BARRICADE':
      if (hasBarricade(state)) advance();
      break;

    case 'CRAFTING_BUILDING':
      if (p.carrying !== null || countOf(p.inventory.items, 'SpikedBat') > 0 || countOf(p.inventory.items, 'Splint') > 0 || countOf(p.inventory.items, 'SuppressedPistol') > 0) advance();
      break;

    case 'PLUMBING_SINK':
      // Half done once a sink is plumbed; done once the empty bottles have been filled.
      if (state.plumbedSinks.length > 0) {
        t.progress = Math.max(t.progress, 0.5);
        if (countOf(p.inventory.items, 'EmptyBottle') === 0) advance();
      }
      break;

    case 'GENERATOR_POWER':
      if (state.env.generators.some((g) => g.on)) advance();
      break;

    case 'SOLAR_POWER':
      if (state.wireNodes.some((n) => n.isSolar)) advance();
      break;

    case 'WIRE_GRID':
      if (state.wireNodes.some((n) => !n.isSolar)) advance();
      break;

    case 'VEHICLES':
      if (p.inVehicleId !== null || state.vehicles.some((v) => v.engineOn || Math.abs(v.speed) > 0.1 || v.sirenOn)) advance();
      break;

    case 'WILDERNESS':
      if (state.crops.length > 0 || state.traps.length > 0) advance();
      break;

    case 'CORPSE_SANITATION':
      if (state.zombies.some((z) => z.burnTimer > 0) || t.progress >= 1) advance();
      break;

    case 'SURVIVORS':
      if (state.npcs.some((n) => n.companion || n.brain.mode === 'TRADE')) advance();
      break;

    case 'DOG_COMPANION':
      t.progress = Math.max(t.progress, dogTutorialProgress(state));
      if (t.progress >= 1) advance();
      break;

    case 'MAP_RADIO':
      if (state.mapNotes.length > 0 || countOf(p.inventory.items, 'EmergencyRadio') > 0) advance();
      break;

  }
}
