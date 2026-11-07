import type { Simulation } from '../../sim/sim_loop';
import { ambientLight } from '../../core/clock';
import { weaponOf } from '../../data/items_registry';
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
import { FacePortrait } from './face_portrait';
import { threatLines, goalsLine } from './hud_threat';
import { t, tOr, itemName, vehicleName, clockText } from '../../i18n';

export class HudOverlay {
  private root: HTMLElement;
  private vitals: HTMLElement;
  private clock: HTMLElement;
  private weapon: HTMLElement;
  private prompt: HTMLElement;
  private log: HTMLElement;
  private help: HTMLElement;
  private objective: HTMLElement;
  private face: FacePortrait;
  showHelp = true;
  /** The full controls panel folds to one line after the first two minutes (it covers the message log). */
  private helpAuto = true;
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
    this.face = new FacePortrait(this.root);
  }

  update(sim: Simulation, extra: { debug: boolean; renderer: string; fps: number; paused: boolean; viewAngleName?: string; perf?: string }): void {
    const s = sim.state;
    const p = s.player;
    const v = p.vitals;
    const bleeding = isBleeding(p.body);
    this.face.update(p);
    setHtml(this.vitals, [
      bar(t('hud.health'), p.body.health, 100, 'var(--meter-health, #c84a3c)'),
      bar(t('hud.endurance'), v.endurance, 100, 'var(--meter-endurance, #d6b13c)'),
      bar(t('hud.hunger'), v.hunger, 100, 'var(--meter-hunger, #a8703a)', true),
      bar(t('hud.thirst'), v.thirst, 100, 'var(--meter-thirst, #3c8ad6)', true),
      bar(t('hud.fatigue'), v.fatigue, 100, 'var(--meter-fatigue, #7a6ab8)', true),
      bar(t('hud.pain'), v.pain, 100, 'var(--meter-pain, #d65a8a)', true),
      `<div class="moodles">${[...moodles(v, bleeding), ...conditionMoodles(p)].map((m) => `<span class="moodle${BAD_MOODLES.has(m) ? ' bad' : ''}">${esc(tOr(`moodle.${m}`, m))}</span>`).join('')}</div>`,
      bleeding ? `<div class="warn">${t('hud.bleeding', { rate: totalBleed(p.body).toFixed(2), key: this.key('health') })}</div>` : '',
    ].join(''));
    const amb = ambientLight(s.clock);
    const lvl = viewLevel(p.actor);
    const compass = extra.viewAngleName ? ` · 🧭 <b>${esc(extra.viewAngleName)}</b> <span class="dim">(${esc(this.key('rotateLeft'))}/${esc(this.key('rotateRight'))})</span>` : '';
    setHtml(this.clock, `<div class="clock-time">${esc(clockText(s.clock))}</div><div class="clock-sub">${amb > 0.6 ? t('hud.day') : amb > 0.3 ? t('hud.dusk') : t('hud.night')} · ${t('hud.floor', { n: lvl })}${compass}${extra.paused ? ` · <b>${t('hud.paused')}</b>` : ''}</div>` +
      envLine(sim) + threatLines(sim) +
      (extra.debug ? `<div class="clock-sub">${esc(extra.renderer)} · ${extra.fps.toFixed(0)} fps · zombies ${s.zombies.filter((z) => !z.actor.dead).length} · hordes ${s.director.hordes.length}</div>` +
        (extra.perf ? `<div class="clock-sub perf">${esc(extra.perf)}</div>` : '') : ''));
    const w = weaponOf(p.equipped);
    const name = p.equipped ? itemName(p.equipped) : t('hud.fists');
    const ammo = w.ammoItem
      ? (w.ammoItem === 'Gasoline'
        ? ` · ⛽ ${p.loadedAmmo}/${w.magazine} ${t('hud.fuel')}`
        : ` · ${p.loadedAmmo}/${w.magazine} (+${countOf(p.inventory.items, w.ammoItem)})`)
      : '';
    const held = equippedStack(p);
    const cond = held ? conditionFraction(held) : null;
    const condLine = cond === null ? '' : `<div class="weapon-cond"><span class="dim">${t('hud.condition')}</span>${conditionBar(cond)}${cond <= CRITICAL_CONDITION ? ` <span class="bad">${t('hud.aboutToBreak')}</span>` : cond <= LOW_CONDITION ? ` <span class="warnc">${t('hud.worn')}</span>` : ''}</div>`;
    const action = p.action ? `<div class="action"><span>${esc(tOr(`hud.act.${p.action.kind}`, p.action.kind.toLowerCase()))}…</span><div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, (p.action.elapsed / p.action.duration) * 100).toFixed(0)}%;background:var(--meter-action, #9ad08a)"></div></div></div>` : '';
    const light = hasFlashlight(p)
      ? `<div class="clock-sub">🔦 ${p.flashlightOn ? `<b>${t('hud.on')}</b>` : t('hud.off')} · ${p.flashlightCharge.toFixed(0)}% <kbd>${esc(this.key('flashlight'))}</kbd></div>` : '';
    const carry = p.carrying ? `<div class="clock-sub warnc">${t('hud.carrying', { what: esc(furnitureDef(p.carrying.furnitureId)?.name ?? t('hud.furniture')), key: `<kbd>${esc(this.key('grab'))}</kbd>` })}</div>` : '';
    const kg = carriedWeight(p);
    const cap = carryCapacity(p, skillLevel(p.skills, 'Strength'));
    const load = kg >= cap * IMMOBILE_LOAD_RATIO ? ` <span class="bad">${t('hud.tooHeavy')}</span>`
      : kg > cap ? ` <span class="warnc">${t('hud.overloaded')}</span>` : '';
    setHtml(this.weapon, `<div class="weapon-name">${esc(name)}${esc(ammo)}${held?.jammed ? ` <span class="bad">${t('hud.jammed', { key: esc(this.key('reload')) })}</span>` : ''}</div>${condLine}<div class="clock-sub">${esc(t(`hud.stance.${p.actor.stance}`))} · ${kg.toFixed(1)}/${cap.toFixed(1)} kg${load}</div>${light}${carry}${action}`);
    const veh = vehicleNear(s, p.actor.pos.x, p.actor.pos.y, viewLevel(p.actor), 2.5);
    const npc = nearestTalkableNpc(s);
    const prompts: string[] = [];
    const kb = (a: string): string => `<kbd>${esc(this.key(a))}</kbd>`;
    if (p.inVehicleId !== null) {
      const curVeh = s.vehicles?.find((v) => v.id === p.inVehicleId);
      prompts.push(`${kb('vehicle')} ${t('hud.exitVehicle')}`);
      prompts.push(`<kbd>W/S</kbd> ${t('hud.drive')} <kbd>A/D</kbd> ${t('hud.steer')}`);
      if (curVeh && VEHICLES[curVeh.type]?.hasSiren) {
        prompts.push(`${kb('siren')} ${t('hud.siren')}: <b>${curVeh.sirenOn ? t('hud.ON') : t('hud.OFF')}</b>`);
      } else {
        prompts.push(`${kb('siren')} ${t('hud.horn')}`);
      }
      if (curVeh) {
        const eng = Math.round(curVeh.parts.engine.condition);
        const bod = Math.round(curVeh.parts.body.condition);
        if (eng <= 0 || bod <= 0) prompts.push(`<span class="bad"><b>${t('hud.wrecked')}</b></span>`);
        else prompts.push(t('hud.engBody', { eng: `<b>${eng}%</b>`, body: `<b>${bod}%</b>` }));
      }
    } else if (veh) {
      const vName = esc(vehicleName(veh.type));
      prompts.push(`${kb('interact')} ${t('hud.vehiclePanel', { name: vName })}`);
      prompts.push(`${kb('vehicle')} ${t('hud.board', { name: vName })}`);
      if (VEHICLES[veh.type]?.hasSiren) {
        prompts.push(`${kb('siren')} ${t('hud.siren')}: <b>${veh.sirenOn ? t('hud.ON') : t('hud.OFF')}</b>`);
      }
    } else {
      const it = findInteractable(s, p);
      if (it) prompts.push(`${kb('interact')} ${esc(tOr(`prompt.${it.label}`, it.label))}`);
      if (it && (it.kind === 'DOOR' || it.kind === 'WINDOW')) prompts.push(`${kb('barricade')} ${t('hud.barricade')}`);
      const lift = !p.carrying && liftableInFront(s, p);
      if (lift) prompts.push(`${kb('grab')} ${t('hud.lift', { what: esc(furnitureDef(s.world.get('furnitureId', lift.x, lift.y, lift.z))?.name ?? '') })}`);
      if (!it && !lift) {
        // Nothing to do here, but always say what the player is facing.
        const f = frontTile(p);
        const faced = furnitureDef(s.world.get('furnitureId', f.x, f.y, f.z));
        const node = s.wireNodes.findIndex((n) => n.x === f.x && n.y === f.y && n.z === f.z);
        const name = node >= 0 ? wireNodeLabel(s, node) : faced && !faced.vehicle ? faced.name : '';
        if (name) prompts.push(`<span class="dim">${esc(name)}</span>`);
      }
    }
    if (npc) prompts.push(`${kb('trade')} ${t('hud.talkTo', { name: esc(npc.name) })}`);
    if (p.sleeping) prompts.splice(0, prompts.length, `<span class="sleep">${t('hud.sleeping', { fatigue: p.vitals.fatigue.toFixed(0) })}</span>`);
    if (this.placingHint) prompts.splice(0, prompts.length, this.placingHint);
    setHtml(this.prompt, prompts.join(' &nbsp; '));
    const recent = sim.messages.slice(-6);
    setHtml(this.log, recent.map((m) => {
      const age = (s.tick - m.tick) / 60;
      return `<div class="msg ${m.tone}" style="opacity:${Math.max(0.15, 1 - age / 14).toFixed(2)}">${esc(tOr(`msg.${m.text}`, m.text))}</div>`;
    }).join(''));
    const k = (a: string): string => `<kbd>${esc(this.key(a))}</kbd>`;
    const ks: Record<string, string> = {};
    for (const a of ['help', 'rotateLeft', 'rotateRight', 'up', 'left', 'down', 'right', 'sprint', 'sneak', 'shove', 'interact', 'vehicle', 'siren', 'barricade', 'reload',
      'flashlight', 'grab', 'lock', 'health', 'inventory', 'character', 'trade', 'map', 'journal', 'guide', 'mute', 'quicksave', 'quickload', 'debug']) ks[a] = k(a);
    if (this.helpAuto && s.tick > 7200) { this.showHelp = false; this.helpAuto = false; }
    setHtml(this.help, this.showHelp ? t('hud.helpPanel', ks) : t('hud.helpShort', ks));
    setHtml(this.objective, objectiveLine(sim) || goalsLine(sim));
  }
}

function envLine(sim: Simulation): string {
  const s = sim.state;
  const env = s.env;
  if (!env.living) return '';
  const w = env.weather;
  const now = s.clock.totalSeconds;
  const sky = w.rain > 0.6 ? t('hud.downpour') : w.rain > 0.15 ? t('hud.rain') : w.fog > 0.3 ? t('hud.fog') : t('hud.dry');
  const air = Math.round(outdoorTemperature(env, s.clock));
  const felt = Math.round(feltTemperature(s, s.player));
  const p = s.player.actor.pos;
  const power = gridPowered(env, now) ? t('hud.powerGrid') : isPowered(s, p.x, p.y, Math.round(p.z)) ? t('hud.powerLocal') : `<span class="warnc">${t('hud.powerOff')}</span>`;
  const water = mainsWater(env, now) ? t('hud.waterOn') : `<span class="warnc">${t('hud.waterOff')}</span>`;
  return `<div class="clock-sub">${sky} · ${t('hud.temp', { air, felt })}</div><div class="clock-sub">${power} · ${water}</div>`;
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
    dir = d < 6 ? ` · <b>${t('hud.here')}</b>` : ` · <span class="arrow" style="display:inline-block;transform:rotate(${ang.toFixed(0)}deg)">➜</span> ${d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(1)} km`}`;
  }
  return `<div class="obj-title">${esc(obj.title)}${dir}</div><div class="obj-detail">${esc(obj.detail)}</div>`;
}
