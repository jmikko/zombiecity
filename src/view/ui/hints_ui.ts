import type { Simulation } from '../../sim/sim_loop';
import { getTimeOfDay } from '../../core/clock';
import { findInteractable } from '../../sim/entities/interactions';
import { isBleeding } from '../../sim/entities/body_health';
import { carriedWeight, carryCapacity } from '../../sim/entities/wearables';
import { skillLevel } from '../../sim/entities/skills_tracker';
import { gridPowered } from '../../sim/world/environment';
import { countOf } from '../../sim/entities/inventory';
import { DEFAULT_BINDINGS, keyName, savePrefs, type ActionId, type Prefs } from '../prefs';
import { t } from '../../i18n';
import { el, esc, setHtml } from './dom';

/**
 * First-day hints: short tips triggered by what is happening (a container in
 * reach, the first zombie, dusk, hunger, bleeding, rain…). Each shows once;
 * the settings can turn them off or show them all again.
 */
interface Hint { id: string; when: (sim: Simulation) => boolean; }

const zombieNear = (sim: Simulation, r: number): boolean => {
  const p = sim.state.player.actor.pos;
  return sim.state.zombies.some((z) => !z.actor.dead && sim.isVisible(z.actor.pos.x, z.actor.pos.y, z.actor.level) && Math.hypot(z.actor.pos.x - p.x, z.actor.pos.y - p.y) < r);
};

const HINTS: Hint[] = [
  { id: 'move', when: () => true },
  { id: 'search', when: (s) => findInteractable(s.state, s.state.player)?.kind === 'CONTAINER' },
  { id: 'zombie', when: (s) => zombieNear(s, 12) },
  { id: 'map', when: (s) => s.state.mapKind === 'county' && s.state.tick > 60 * 90 },
  { id: 'dusk', when: (s) => getTimeOfDay(s.state.clock).hour >= 18 },
  { id: 'hunger', when: (s) => s.state.player.vitals.hunger > 40 },
  { id: 'bleed', when: (s) => isBleeding(s.state.player.body) },
  { id: 'heavy', when: (s) => {
    const p = s.state.player;
    return carriedWeight(p) > carryCapacity(p, skillLevel(p.skills, 'Strength')) * 0.85;
  } },
  { id: 'wet', when: (s) => s.state.player.vitals.wetness > 30 },
  { id: 'cold', when: (s) => s.state.player.vitals.cold > 30 },
  { id: 'power', when: (s) => s.state.env.living && !gridPowered(s.state.env, s.state.clock.totalSeconds) },
  { id: 'radio', when: (s) => countOf(s.state.player.inventory.items, 'EmergencyRadio') > 0 },
];

const SHOW_SECONDS = 9;

export class HintsUi {
  readonly root: HTMLElement;
  private current: Hint | null = null;
  private timer = 0;

  constructor(parent: HTMLElement, private prefs: () => Prefs) {
    this.root = el('div', 'hint-toast', parent);
  }

  update(sim: Simulation, dt: number): void {
    const p = this.prefs();
    if (this.current) {
      this.timer -= dt;
      if (this.timer <= 0) { this.current = null; setHtml(this.root, ''); this.root.classList.remove('show'); }
      return;
    }
    if (!p.hints || sim.state.gameOver) return;
    const next = HINTS.find((h) => !p.seenHints.includes(h.id) && h.when(sim));
    if (!next) return;
    this.current = next;
    this.timer = SHOW_SECONDS;
    p.seenHints.push(next.id);
    savePrefs(p);
    const keys: Record<string, string> = {};
    for (const a of Object.keys(DEFAULT_BINDINGS) as ActionId[]) keys[a] = `<kbd>${esc(keyName(p.bindings[a]))}</kbd>`;
    setHtml(this.root, `<span class="hint-tag">${t('hint.tag')}</span> ${t(`hint.${next.id}`, keys)}`);
    this.root.classList.add('show');
  }
}
