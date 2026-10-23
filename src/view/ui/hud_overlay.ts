import type { Simulation } from '../../sim/sim_loop';
import { formatTime, ambientLight } from '../../core/clock';
import { ITEMS, weaponOf } from '../../data/items_registry';
import { isBleeding, totalBleed } from '../../sim/entities/body_health';
import { moodles } from '../../sim/entities/survival_vitals';
import { countOf } from '../../sim/entities/inventory';
import { carriedWeight, carryCapacity } from '../../sim/entities/wearables';
import { skillLevel } from '../../sim/entities/skills_tracker';
import { findInteractable } from '../../sim/entities/interactions';
import { nearestTalkableNpc } from '../../sim/ai/npc_trade';
import { viewLevel } from '../../sim/entities/actor';
import { hasFlashlight } from '../../sim/entities/rest_and_light';
import { liftableInFront } from '../../sim/entities/carpentry';
import { furnitureDef } from '../../data/furniture_registry';
import { equippedStack } from '../../sim/entities/item_condition';
import { conditionFraction, LOW_CONDITION, CRITICAL_CONDITION } from '../../sim/entities/item_info';
import { conditionBar } from './item_rows';
import { outdoorTemperature, gridPowered, mainsWater, isPowered } from '../../sim/world/environment';
import { feltTemperature } from '../../sim/entities/body_temperature';
import { el, esc, setHtml, bar } from './dom';

/** Always-on HUD: vitals, moodles, clock, weapon/ammo, prompts, message log. */
export class HudOverlay {
  private root: HTMLElement;
  private vitals: HTMLElement;
  private clock: HTMLElement;
  private weapon: HTMLElement;
  private prompt: HTMLElement;
  private log: HTMLElement;
  private help: HTMLElement;
  showHelp = true;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'hud', parent);
    this.vitals = el('div', 'hud-vitals panel-glass', this.root);
    this.clock = el('div', 'hud-clock panel-glass', this.root);
    this.weapon = el('div', 'hud-weapon panel-glass', this.root);
    this.prompt = el('div', 'hud-prompt', this.root);
    this.log = el('div', 'hud-log', this.root);
    this.help = el('div', 'hud-help panel-glass', this.root);
  }

  update(sim: Simulation, extra: { debug: boolean; renderer: string; fps: number; paused: boolean }): void {
    const s = sim.state;
    const p = s.player;
    const v = p.vitals;
    const bleeding = isBleeding(p.body);
    setHtml(this.vitals, [
      bar('Health', p.body.health, 100, '#c84a3c'),
      bar('Endurance', v.endurance, 100, '#d6b13c'),
      bar('Hunger', v.hunger, 100, '#a8703a', true),
      bar('Thirst', v.thirst, 100, '#3c8ad6', true),
      bar('Fatigue', v.fatigue, 100, '#7a6ab8', true),
      bar('Pain', v.pain, 100, '#d65a8a', true),
      `<div class="moodles">${moodles(v, bleeding).map((m) => `<span class="moodle${m === 'Bleeding' || m === 'Agony' || m === 'Fever' ? ' bad' : ''}">${esc(m)}</span>`).join('')}</div>`,
      bleeding ? `<div class="warn">Bleeding ${totalBleed(p.body).toFixed(2)} HP/s — press H</div>` : '',
    ].join(''));
    const amb = ambientLight(s.clock);
    const lvl = viewLevel(p.actor);
    setHtml(this.clock, `<div class="clock-time">${esc(formatTime(s.clock))}</div><div class="clock-sub">${amb > 0.6 ? '☀ Day' : amb > 0.3 ? '◐ Dusk' : '☾ Night'} · Floor ${lvl}${extra.paused ? ' · <b>PAUSED</b>' : ''}</div>` +
      envLine(sim) +
      (extra.debug ? `<div class="clock-sub">${esc(extra.renderer)} · ${extra.fps.toFixed(0)} fps · zombies ${s.zombies.filter((z) => !z.actor.dead).length} · hordes ${s.director.hordes.length}</div>` : ''));
    const w = weaponOf(p.equipped);
    const name = p.equipped ? ITEMS.get(p.equipped)?.name ?? p.equipped : 'Fists';
    const ammo = w.kind === 'FIREARM' && w.ammoItem ? ` · ${p.loadedAmmo}/${w.magazine} (+${countOf(p.inventory.items, w.ammoItem)})` : '';
    const held = equippedStack(p);
    const cond = held ? conditionFraction(held) : null;
    const condLine = cond === null ? '' : `<div class="weapon-cond"><span class="dim">condition</span>${conditionBar(cond)}${cond <= CRITICAL_CONDITION ? ' <span class="bad">about to break!</span>' : cond <= LOW_CONDITION ? ' <span class="warnc">worn — repair it</span>' : ''}</div>`;
    const action = p.action ? `<div class="action"><span>${esc(p.action.kind.toLowerCase())}…</span><div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, (p.action.elapsed / p.action.duration) * 100).toFixed(0)}%;background:#9ad08a"></div></div></div>` : '';
    const light = hasFlashlight(p)
      ? `<div class="clock-sub">🔦 ${p.flashlightOn ? '<b>ON</b>' : 'off'} · ${p.flashlightCharge.toFixed(0)}% <kbd>F</kbd></div>` : '';
    const carry = p.carrying ? `<div class="clock-sub warnc">Carrying ${esc(furnitureDef(p.carrying.furnitureId)?.name ?? 'furniture')} — <kbd>G</kbd> put down</div>` : '';
    setHtml(this.weapon, `<div class="weapon-name">${esc(name)}${esc(ammo)}</div>${condLine}<div class="clock-sub">${esc(p.actor.stance.replace('_', ' '))} · ${carriedWeight(p).toFixed(1)}/${carryCapacity(p, skillLevel(p.skills, 'Strength')).toFixed(1)} kg</div>${light}${carry}${action}`);
    const t = findInteractable(s, p);
    const npc = nearestTalkableNpc(s);
    const prompts: string[] = [];
    if (t) prompts.push(`<kbd>E</kbd> ${esc(t.label)}`);
    if (t && (t.kind === 'DOOR' || t.kind === 'WINDOW')) prompts.push(`<kbd>B</kbd> Barricade`);
    if (npc) prompts.push(`<kbd>T</kbd> Talk to ${esc(npc.name)}`);
    const lift = !p.carrying && liftableInFront(s, p);
    if (lift) prompts.push(`<kbd>G</kbd> Lift ${esc(furnitureDef(s.world.get('furnitureId', lift.x, lift.y, lift.z))?.name ?? '')}`);
    if (p.sleeping) prompts.splice(0, prompts.length, '<span class="sleep">Zzz… sleeping (fatigue ' + p.vitals.fatigue.toFixed(0) + ') — move to wake up</span>');
    setHtml(this.prompt, prompts.join(' &nbsp; '));
    const recent = sim.messages.slice(-6);
    setHtml(this.log, recent.map((m) => {
      const age = (s.tick - m.tick) / 60;
      return `<div class="msg ${m.tone}" style="opacity:${Math.max(0.15, 1 - age / 14).toFixed(2)}">${esc(m.text)}</div>`;
    }).join(''));
    setHtml(this.help, this.showHelp
      ? `<b>Controls</b> <span class="dim">(? to hide)</span><br><kbd>WASD</kbd> move <kbd>Shift</kbd> sprint <kbd>Q</kbd> sneak<br><kbd>RMB</kbd> aim <kbd>LMB</kbd> attack/fire <kbd>Space</kbd> shove/stomp<br><kbd>E</kbd> interact / sleep <kbd>B</kbd> barricade <kbd>R</kbd> reload<br><kbd>F</kbd> flashlight <kbd>G</kbd> lift / place furniture <kbd>L</kbd> lock door <kbd>M</kbd> map <kbd>N</kbd> mute<br><kbd>H</kbd> health <kbd>I</kbd> inventory <kbd>C</kbd> skills <kbd>T</kbd> trade<br><kbd>F2</kbd> debug <kbd>F5</kbd>/<kbd>F9</kbd> save/load <kbd>P</kbd> pause <kbd>Wheel</kbd> zoom`
      : '<kbd>?</kbd> help');
  }
}

/** Weather, temperature and utilities (living world only). */
function envLine(sim: Simulation): string {
  const s = sim.state;
  const env = s.env;
  if (!env.living) return '';
  const w = env.weather;
  const now = s.clock.totalSeconds;
  const sky = w.rain > 0.6 ? '🌧 Downpour' : w.rain > 0.15 ? '🌦 Rain' : w.fog > 0.3 ? '🌫 Fog' : '☁ Dry';
  const air = Math.round(outdoorTemperature(env, s.clock));
  const felt = Math.round(feltTemperature(s, s.player));
  const p = s.player.actor.pos;
  const power = gridPowered(env, now) ? '⚡ grid' : isPowered(s, p.x, p.y) ? '⚡ generator' : '<span class="warnc">⚡ off</span>';
  const water = mainsWater(env, now) ? '💧 on' : '<span class="warnc">💧 off</span>';
  return `<div class="clock-sub">${sky} · ${air}°C (feels ${felt}°C)</div><div class="clock-sub">${power} · ${water}</div>`;
}
