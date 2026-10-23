import type { Simulation } from '../../sim/sim_loop';
import { getTimeOfDay } from '../../core/clock';
import { findInteractable } from '../../sim/entities/interactions';
import { isBleeding } from '../../sim/entities/body_health';
import { carriedWeight, carryCapacity } from '../../sim/entities/wearables';
import { skillLevel } from '../../sim/entities/skills_tracker';
import { gridPowered } from '../../sim/world/environment';
import { countOf } from '../../sim/entities/inventory';
import { keyName, savePrefs, type ActionId, type Prefs } from '../prefs';
import { el, esc, setHtml } from './dom';

/**
 * First-day hints: short tips triggered by what is happening (a container in
 * reach, the first zombie, dusk, hunger, bleeding, rain…). Each shows once;
 * the settings can turn them off or show them all again.
 */
interface Hint { id: string; text: (k: (a: ActionId) => string) => string; when: (sim: Simulation) => boolean; }

const zombieNear = (sim: Simulation, r: number): boolean => {
  const p = sim.state.player.actor.pos;
  return sim.state.zombies.some((z) => !z.actor.dead && sim.isVisible(z.actor.pos.x, z.actor.pos.y, z.actor.level) && Math.hypot(z.actor.pos.x - p.x, z.actor.pos.y - p.y) < r);
};

const HINTS: Hint[] = [
  { id: 'move', text: (k) => `${k('up')}${k('left')}${k('down')}${k('right')} to move, the mouse to look around. ${k('sprint')} sprints, ${k('sneak')} sneaks.`, when: () => true },
  { id: 'search', text: (k) => `Press ${k('interact')} to search containers and open doors. Searching takes a moment and makes a little noise.`, when: (s) => findInteractable(s.state, s.state.player)?.kind === 'CONTAINER' },
  { id: 'zombie', text: (k) => `A zombie! Hold the right mouse button to aim, left-click to swing. ${k('shove')} shoves it away; stomp it while it is down.`, when: (s) => zombieNear(s, 12) },
  { id: 'map', text: (k) => `Press ${k('map')} for the county map and ${k('journal')} for your journal.`, when: (s) => s.state.mapKind === 'county' && s.state.tick > 60 * 90 },
  { id: 'dusk', text: (k) => `Night is coming. Find a safe house and board the windows with ${k('barricade')} (hammer, nails, planks). ${k('flashlight')} toggles the flashlight — zombies see it too.`,
    when: (s) => getTimeOfDay(s.state.clock).hour >= 18 },
  { id: 'hunger', text: (k) => `You're getting hungry. Open the inventory (${k('inventory')}) to eat; fresh food spoils, cans keep.`, when: (s) => s.state.player.vitals.hunger > 40 },
  { id: 'bleed', text: (k) => `You're bleeding! Press ${k('health')} and bandage the wound before you bleed out.`, when: (s) => isBleeding(s.state.player.body) },
  { id: 'heavy', text: () => 'You are carrying a lot and slowing down. A backpack worn on your back adds capacity.', when: (s) => {
    const p = s.state.player;
    return carriedWeight(p) > carryCapacity(p, skillLevel(p.skills, 'Strength')) * 0.85;
  } },
  { id: 'wet', text: () => 'You are soaked. Get indoors or near a fire to dry off before the cold sets in. A raincoat keeps you dry.', when: (s) => s.state.player.vitals.wetness > 30 },
  { id: 'cold', text: () => 'You are getting cold. Warmer clothes, shelter or a campfire (2 planks + lighter, built from the inventory) will help.', when: (s) => s.state.player.vitals.cold > 30 },
  { id: 'power', text: () => 'The grid is down. Fridges warm up and stoves stop working. Generators (hardware stores, farms, factories) bring power back.',
    when: (s) => s.state.env.living && !gridPowered(s.state.env, s.state.clock.totalSeconds) },
  { id: 'radio', text: () => 'You have the emergency radio. Use it from the inventory at dawn (06:00–09:00) to hear the broadcast.', when: (s) => countOf(s.state.player.inventory.items, 'EmergencyRadio') > 0 },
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
    const k = (a: ActionId): string => `<kbd>${esc(keyName(p.bindings[a]))}</kbd>`;
    setHtml(this.root, `<span class="hint-tag">Tip</span> ${next.text(k)}`);
    this.root.classList.add('show');
  }
}
