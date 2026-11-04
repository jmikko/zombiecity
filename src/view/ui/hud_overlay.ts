import type { Simulation } from '../../sim/sim_loop';
import { formatTime, ambientLight } from '../../core/clock';
import { ITEMS, weaponOf } from '../../data/items_registry';
import { isBleeding, totalBleed } from '../../sim/entities/body_health';
import { moodles } from '../../sim/entities/survival_vitals';
import { conditionMoodles } from '../../sim/entities/body_condition';
const BAD_MOODLES = new Set(['Bleeding', 'Agony', 'Fever', 'Depressed', 'Emaciated', 'Septic Fever']);
import { countOf, IMMOBILE_LOAD_RATIO } from '../../sim/entities/inventory';
import { carriedWeight, carryCapacity } from '../../sim/entities/wearables';
import { skillLevel } from '../../sim/entities/skills_tracker';
import { findInteractable } from '../../sim/entities/interactions';
import { nearestTalkableNpc } from '../../sim/ai/npc_trade';
import { viewLevel } from '../../sim/entities/actor';
import { hasFlashlight } from '../../sim/entities/rest_and_light';
import { frontTile, liftableInFront } from '../../sim/entities/carpentry';
import { wireNodeLabel } from '../../sim/entities/wiring';
import { furnitureDef } from '../../data/furniture_registry';
import { equippedStack } from '../../sim/entities/item_condition';
import { conditionFraction, LOW_CONDITION, CRITICAL_CONDITION } from '../../sim/entities/item_info';
import { conditionBar } from './item_rows';
import { outdoorTemperature, gridPowered, mainsWater, isPowered } from '../../sim/world/environment';
import { feltTemperature } from '../../sim/entities/body_temperature';
import { campaignObjective } from '../../sim/campaign';
import { vehicleNear } from '../../sim/entities/vehicle';
import { VEHICLES } from '../../data/vehicles_registry';
import { el, esc, setHtml, bar } from './dom';

export class HudOverlay {
  private root: HTMLElement;
  private vitals: HTMLElement;
  private clock: HTMLElement;
  private weapon: HTMLElement;
  private prompt: HTMLElement;
  private log: HTMLElement;
  private help: HTMLElement;
  private objective: HTMLElement;
  showHelp = true;
  /** Set while placing something: replaces the action prompts. */
  placingHint = '';
  key: (action: string) => string = (a) => a;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'hud', parent);
    this.vitals = el('div', 'hud-vitals panel-glass', this.root);
    this.clock = el('div', 'hud-clock panel-glass', this.root);
    this.weapon = el('div', 'hud-weapon panel-glass', this.root);
    this.prompt = el('div', 'hud-prompt', this.root);
    this.log = el('div', 'hud-log', this.root);
    this.help = el('div', 'hud-help panel-glass', this.root);
    this.objective = el('div', 'hud-objective', this.root);
  }

  update(sim: Simulation, extra: { debug: boolean; renderer: string; fps: number; paused: boolean; viewAngleName?: string; perf?: string }): void {
    const s = sim.state;
    const p = s.player;
    const v = p.vitals;
    const bleeding = isBleeding(p.body);
    setHtml(this.vitals, [
      bar('Health', p.body.health, 100, 'var(--meter-health, #c84a3c)'),
      bar('Endurance', v.endurance, 100, 'var(--meter-endurance, #d6b13c)'),
      bar('Hunger', v.hunger, 100, 'var(--meter-hunger, #a8703a)', true),
      bar('Thirst', v.thirst, 100, 'var(--meter-thirst, #3c8ad6)', true),
      bar('Fatigue', v.fatigue, 100, 'var(--meter-fatigue, #7a6ab8)', true),
      bar('Pain', v.pain, 100, 'var(--meter-pain, #d65a8a)', true),
      `<div class="moodles">${[...moodles(v, bleeding), ...conditionMoodles(p)].map((m) => `<span class="moodle${BAD_MOODLES.has(m) ? ' bad' : ''}">${esc(m)}</span>`).join('')}</div>`,
      bleeding ? `<div class="warn">Bleeding ${totalBleed(p.body).toFixed(2)} HP/s — press H</div>` : '',
    ].join(''));
    const amb = ambientLight(s.clock);
    const lvl = viewLevel(p.actor);
    const compass = extra.viewAngleName ? ` · 🧭 <b>${esc(extra.viewAngleName)}</b> <span class="dim">(${esc(this.key('rotateLeft'))}/${esc(this.key('rotateRight'))})</span>` : '';
    setHtml(this.clock, `<div class="clock-time">${esc(formatTime(s.clock))}</div><div class="clock-sub">${amb > 0.6 ? '☀ Day' : amb > 0.3 ? '◐ Dusk' : '☾ Night'} · Floor ${lvl}${compass}${extra.paused ? ' · <b>PAUSED</b>' : ''}</div>` +
      envLine(sim) +
      (extra.debug ? `<div class="clock-sub">${esc(extra.renderer)} · ${extra.fps.toFixed(0)} fps · zombies ${s.zombies.filter((z) => !z.actor.dead).length} · hordes ${s.director.hordes.length}</div>` +
        (extra.perf ? `<div class="clock-sub perf">${esc(extra.perf)}</div>` : '') : ''));
    const w = weaponOf(p.equipped);
    const name = p.equipped ? ITEMS.get(p.equipped)?.name ?? p.equipped : 'Fists';
    const ammo = w.ammoItem
      ? (w.ammoItem === 'Gasoline'
        ? ` · ⛽ ${p.loadedAmmo}/${w.magazine} fuel`
        : ` · ${p.loadedAmmo}/${w.magazine} (+${countOf(p.inventory.items, w.ammoItem)})`)
      : '';
    const held = equippedStack(p);
    const cond = held ? conditionFraction(held) : null;
    const condLine = cond === null ? '' : `<div class="weapon-cond"><span class="dim">condition</span>${conditionBar(cond)}${cond <= CRITICAL_CONDITION ? ' <span class="bad">about to break!</span>' : cond <= LOW_CONDITION ? ' <span class="warnc">worn — repair it</span>' : ''}</div>`;
    const action = p.action ? `<div class="action"><span>${esc(p.action.kind.toLowerCase())}…</span><div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, (p.action.elapsed / p.action.duration) * 100).toFixed(0)}%;background:var(--meter-action, #9ad08a)"></div></div></div>` : '';
    const light = hasFlashlight(p)
      ? `<div class="clock-sub">🔦 ${p.flashlightOn ? '<b>ON</b>' : 'off'} · ${p.flashlightCharge.toFixed(0)}% <kbd>${esc(this.key('flashlight'))}</kbd></div>` : '';
    const carry = p.carrying ? `<div class="clock-sub warnc">Carrying ${esc(furnitureDef(p.carrying.furnitureId)?.name ?? 'furniture')} — <kbd>${esc(this.key('grab'))}</kbd> put down</div>` : '';
    const kg = carriedWeight(p);
    const cap = carryCapacity(p, skillLevel(p.skills, 'Strength'));
    const load = kg >= cap * IMMOBILE_LOAD_RATIO ? ' <span class="bad">too heavy to move — drop something</span>'
      : kg > cap ? ' <span class="warnc">overloaded</span>' : '';
    setHtml(this.weapon, `<div class="weapon-name">${esc(name)}${esc(ammo)}${held?.jammed ? ` <span class="bad">JAMMED — ${esc(this.key('reload'))}</span>` : ''}</div>${condLine}<div class="clock-sub">${esc(p.actor.stance.replace('_', ' '))} · ${kg.toFixed(1)}/${cap.toFixed(1)} kg${load}</div>${light}${carry}${action}`);
    const veh = vehicleNear(s, p.actor.pos.x, p.actor.pos.y, viewLevel(p.actor), 2.5);
    const npc = nearestTalkableNpc(s);
    const prompts: string[] = [];
    const kb = (a: string): string => `<kbd>${esc(this.key(a))}</kbd>`;
    if (p.inVehicleId !== null) {
      const curVeh = s.vehicles?.find((v) => v.id === p.inVehicleId);
      prompts.push(`${kb('vehicle')} Exit vehicle`);
      prompts.push(`<kbd>W/S</kbd> Drive <kbd>A/D</kbd> Steer`);
      if (curVeh && VEHICLES[curVeh.type]?.hasSiren) {
        prompts.push(`${kb('siren')} Siren: <b>${curVeh.sirenOn ? 'ON' : 'OFF'}</b>`);
      } else {
        prompts.push(`${kb('siren')} Horn`);
      }
      if (curVeh) {
        const eng = Math.round(curVeh.parts.engine.condition);
        const bod = Math.round(curVeh.parts.body.condition);
        if (eng <= 0 || bod <= 0) prompts.push(`<span class="bad"><b>WRECKED</b></span>`);
        else prompts.push(`Eng: <b>${eng}%</b> Body: <b>${bod}%</b>`);
      }
    } else if (veh) {
      const vName = VEHICLES[veh.type]?.name ?? 'Vehicle';
      prompts.push(`${kb('interact')} ${vName}: fuel, repairs, trunk`);
      prompts.push(`${kb('vehicle')} Board ${vName}`);
      if (VEHICLES[veh.type]?.hasSiren) {
        prompts.push(`${kb('siren')} Siren: <b>${veh.sirenOn ? 'ON' : 'OFF'}</b>`);
      }
    } else {
      const t = findInteractable(s, p);
      if (t) prompts.push(`${kb('interact')} ${esc(t.label)}`);
      if (t && (t.kind === 'DOOR' || t.kind === 'WINDOW')) prompts.push(`${kb('barricade')} Barricade`);
      const lift = !p.carrying && liftableInFront(s, p);
      if (lift) prompts.push(`${kb('grab')} Lift ${esc(furnitureDef(s.world.get('furnitureId', lift.x, lift.y, lift.z))?.name ?? '')}`);
      if (!t && !lift) {
        // Nothing to do here, but always say what the player is facing.
        const f = frontTile(p);
        const faced = furnitureDef(s.world.get('furnitureId', f.x, f.y, f.z));
        const node = s.wireNodes.findIndex((n) => n.x === f.x && n.y === f.y && n.z === f.z);
        const name = node >= 0 ? wireNodeLabel(s, node) : faced && !faced.vehicle ? faced.name : '';
        if (name) prompts.push(`<span class="dim">${esc(name)}</span>`);
      }
    }
    if (npc) prompts.push(`${kb('trade')} Talk to ${esc(npc.name)}`);
    if (p.sleeping) prompts.splice(0, prompts.length, '<span class="sleep">Zzz… sleeping (fatigue ' + p.vitals.fatigue.toFixed(0) + ') — move to wake up</span>');
    if (this.placingHint) prompts.splice(0, prompts.length, this.placingHint);
    setHtml(this.prompt, prompts.join(' &nbsp; '));
    const recent = sim.messages.slice(-6);
    setHtml(this.log, recent.map((m) => {
      const age = (s.tick - m.tick) / 60;
      return `<div class="msg ${m.tone}" style="opacity:${Math.max(0.15, 1 - age / 14).toFixed(2)}">${esc(m.text)}</div>`;
    }).join(''));
    const k = (a: string): string => `<kbd>${esc(this.key(a))}</kbd>`;
    setHtml(this.help, this.showHelp
      ? `<b>Controls</b> <span class="dim">(${k('help')} to hide)</span><br>${k('rotateLeft')}/${k('rotateRight')} rotate view ${k('up')}${k('left')}${k('down')}${k('right')} move ${k('sprint')} sprint ${k('sneak')} sneak<br><kbd>Right Mouse Button</kbd> aim <kbd>LMB</kbd> attack/fire/throw ${k('shove')} shove/stomp<br>${k('interact')} interact / sleep ${k('vehicle')} board/exit vehicle ${k('siren')} siren/horn ${k('barricade')} barricade ${k('reload')} reload<br>${k('flashlight')} flashlight ${k('grab')} lift furniture ${k('lock')} lock door<br>${k('health')} health ${k('inventory')} inventory ${k('character')} skills ${k('trade')} trade<br>${k('map')} map ${k('journal')} journal ${k('guide')} guide ${k('mute')} mute <kbd>Esc</kbd> menu <kbd>Wheel</kbd> zoom<br>${k('quicksave')}/${k('quickload')} quick save/load ${k('debug')} debug <kbd>F4</kbd> weather preview`
      : `${k('help')} help`);
    setHtml(this.objective, objectiveLine(sim));
  }
}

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
  const power = gridPowered(env, now) ? '⚡ grid' : isPowered(s, p.x, p.y, Math.round(p.z)) ? '⚡ powered' : '<span class="warnc">⚡ off</span>';
  const water = mainsWater(env, now) ? '💧 on' : '<span class="warnc">💧 off</span>';
  return `<div class="clock-sub">${sky} · ${air}°C (feels ${felt}°C)</div><div class="clock-sub">${power} · ${water}</div>`;
}

function objectiveLine(sim: Simulation): string {
  const obj = campaignObjective(sim.state);
  if (!obj) return '';
  let dir = '';
  if (obj.marker) {
    const p = sim.state.player.actor.pos;
    const dx = obj.marker.x - p.x;
    const dy = obj.marker.y - p.y;
    const d = Math.hypot(dx, dy);
    const ang = Math.atan2((dx + dy) * 16, (dx - dy) * 32) * (180 / Math.PI);
    dir = d < 6 ? ' · <b>here</b>' : ` · <span class="arrow" style="display:inline-block;transform:rotate(${ang.toFixed(0)}deg)">➜</span> ${d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(1)} km`}`;
  }
  return `<div class="obj-title">${esc(obj.title)}${dir}</div><div class="obj-detail">${esc(obj.detail)}</div>`;
}
