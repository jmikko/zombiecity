import type { Vec2 } from '../core/types';
import type { Simulation } from '../sim/sim_loop';
import type { UiCommand } from '../sim/intent';
import { viewLevel } from '../sim/entities/actor';
import {
  placeLabel, placementProblem, placeShortfall, placeTargetAt, type PlaceAt, type PlaceWhat,
} from '../sim/entities/placement';
import { esc } from './ui/dom';
import { t, tOr, itemName, structureName } from '../i18n';
import { buildingsInArea, POWER_PROPAGATION_RADIUS } from '../sim/entities/wiring';
import { GENERATOR_RADIUS } from '../sim/world/environment';
import type { InputController } from './input';

/** What the build overlay draws this frame: the ghost target and why it is red (null = green). */
export interface PlacingView { what: PlaceWhat; at: PlaceAt | null; problem: string | null }

/**
 * Click-to-place mode: "Lay wire", "Set down", "Build …" pick something up as a ghost
 * that follows the cursor; left click places it on that tile / edge, right click or Esc
 * cancels. Carried furniture uses the same mode. While a panel is open (and nothing is
 * being placed) the player's facing is frozen, so browsing the inventory never turns them.
 */
export class PlacementMode {
  what: PlaceWhat | null = null;
  view: PlacingView | null = null;
  hint = '';

  constructor(
    private input: InputController,
    private send: (cmd: UiCommand) => void,
    private uiOpen: () => boolean,
    private closePanels: () => void,
  ) {}

  start(w: PlaceWhat): void {
    this.what = w;
    this.input.placing = true;
    this.closePanels();
  }

  /** Esc / right click: drop out of placement (carried furniture has to be put down). */
  cancel(): boolean {
    if (!this.what || this.what.kind === 'FURNITURE') return false;
    this.stop();
    return true;
  }

  private stop(): void {
    this.what = null;
    this.view = null;
    this.hint = '';
    this.input.placing = false;
  }

  /** The aim point for this sim tick: frozen while a panel is open, unless placing. */
  aim(cursor: Vec2 | null): Vec2 | null {
    return this.uiOpen() && !this.what ? null : cursor;
  }

  /** Once per frame: follow carried furniture, handle clicks, refresh the ghost and the HUD hint. */
  update(sim: Simulation, cursor: Vec2 | null): void {
    const s = sim.state;
    const p = s.player;
    if (p.carrying && !this.what) { this.what = { kind: 'FURNITURE' }; this.input.placing = true; }
    const cancel = this.input.takePlaceCancel();
    const click = this.input.takePlaceClick();
    const w = this.what;
    if (!w) return;
    if (cancel && this.cancel()) return;
    if (p.actor.dead || (!p.action && placeShortfall(p, w))) { this.stop(); return; }
    const at = cursor ? placeTargetAt(w, cursor.x, cursor.y, viewLevel(p.actor)) : null;
    const problem = at ? placementProblem(s, p, w, at) : t('place.point');
    if (click && at) this.send({ type: 'PLACE', what: w, at });
    this.view = { what: w, at, problem };
    const powers = at && !problem && (w.kind === 'WIRE' || w.kind === 'SOLAR' || w.kind === 'GENERATOR')
      && buildingsInArea(s, { x: at.x + 0.5, y: at.y + 0.5, z: at.z, r: w.kind === 'GENERATOR' ? GENERATOR_RADIUS : POWER_PROPAGATION_RADIUS, generator: w.kind === 'GENERATOR' }).size > 0;
    const cancelNote = w.kind === 'FURNITURE' ? '' : ` · ${t('place.cancel')}`;
    const en = placeLabel(s, w);
    const label = w.kind === 'TRAP' ? itemName(w.itemId) : w.kind === 'STRUCTURE' ? structureName(w.id) : tOr(`prompt.${en}`, en);
    this.hint = `<b>${esc(label)}</b> · ${t('place.click')}${cancelNote}`
      + (problem ? ` · <span class="bad">${esc(tOr(`prompt.${problem}`, problem))}</span>` : ` · <span class="good">${t(powers ? 'place.okPowers' : 'place.ok')}</span>`);
  }
}
