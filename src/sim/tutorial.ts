import type { GameState } from './game_state';

export type TutorialStep = 'SNEAK' | 'LOOT' | 'BANDAGE' | 'BARRICADE' | 'SURVIVE' | 'COMPLETED';

export interface TutorialState {
  step: TutorialStep;
  progress: number;
  target: number;
  title: string;
  instruction: string;
  completed: boolean;
}

const STEP_INFO: Record<TutorialStep, { title: string; instruction: string; target: number }> = {
  SNEAK: {
    title: 'Silent Movement',
    instruction: 'Press C to enter sneak stance and move silently for 2 seconds.',
    target: 2.0,
  },
  LOOT: {
    title: 'Scavenge Supplies',
    instruction: 'Approach a kitchen counter or container and search it (hold F).',
    target: 1,
  },
  BANDAGE: {
    title: 'Treat Wounds',
    instruction: 'Open Health (H) to inspect your body and apply a bandage to stop bleeding.',
    target: 1,
  },
  BARRICADE: {
    title: 'Secure the Windows',
    instruction: 'Equip your hammer, face a ground-floor window, and press B to nail a plank.',
    target: 1,
  },
  SURVIVE: {
    title: 'Survive the Night',
    instruction: 'Defend against incoming zombies using melee strikes or shoving (Space).',
    target: 20.0,
  },
  COMPLETED: {
    title: 'Night Survived',
    instruction: 'Tutorial complete! You are ready to brave the apocalypse.',
    target: 1,
  },
};

export function createTutorial(): TutorialState {
  return {
    step: 'SNEAK',
    progress: 0,
    target: STEP_INFO.SNEAK.target,
    title: STEP_INFO.SNEAK.title,
    instruction: STEP_INFO.SNEAK.instruction,
    completed: false,
  };
}

export function advanceTutorialStep(t: TutorialState, next: TutorialStep): void {
  t.step = next;
  t.progress = 0;
  t.target = STEP_INFO[next].target;
  t.title = STEP_INFO[next].title;
  t.instruction = STEP_INFO[next].instruction;
  if (next === 'COMPLETED') {
    t.completed = true;
    t.progress = 1;
  }
}

export function stepTutorial(t: TutorialState, state: GameState, dt: number): void {
  if (t.completed || t.step === 'COMPLETED') return;
  const p = state.player;

  switch (t.step) {
    case 'SNEAK':
      if (p.actor.stance === 'SNEAK' && (Math.abs(p.actor.vel.x) > 0.1 || Math.abs(p.actor.vel.y) > 0.1)) {
        t.progress += dt;
        if (t.progress >= t.target) advanceTutorialStep(t, 'LOOT');
      }
      break;

    case 'LOOT':
      // Progresses if any container has been searched
      if (state.containers.some((c) => c.searched)) {
        advanceTutorialStep(t, 'BANDAGE');
      }
      break;

    case 'BANDAGE':
      // Progresses if any wound is bandaged
      if (p.body.regions.some((r) => r.wounds.some((w) => w.isBandaged))) {
        advanceTutorialStep(t, 'BARRICADE');
      }
      break;

    case 'BARRICADE':
      // Progresses if any edge has barricade > 0
      for (const b of state.buildings) {
        for (let y = b.rect.y0; y <= b.rect.y1; y++) {
          for (let x = b.rect.x0; x <= b.rect.x1; x++) {
            if (
              state.world.get('barricadeN', x, y, 0) > 0 ||
              state.world.get('barricadeW', x, y, 0) > 0
            ) {
              advanceTutorialStep(t, 'SURVIVE');
              return;
            }
          }
        }
      }
      break;

    case 'SURVIVE':
      t.progress += dt;
      if (t.progress >= t.target || (state.zombies.length > 0 && state.zombies.every((z) => z.actor.dead))) {
        advanceTutorialStep(t, 'COMPLETED');
      }
      break;
  }
}
