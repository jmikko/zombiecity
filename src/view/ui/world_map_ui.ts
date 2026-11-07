import type { Simulation } from '../../sim/sim_loop';
import { countyPlan, SECTOR_SIZE, type SectorKind, type CountyPlan } from '../../sim/world/county/county_plan';
import { riverCenterX, riverHalfWidth, isLake } from '../../sim/world/county/county_terrain';
import { CHUNK_SIZE } from '../../sim/world/chunk_manager';
import { sectorDanger } from '../../sim/world/county/sector_danger';
import { FLOOR_STYLES, FloorMat } from '../../data/materials';
import { TileFlags } from '../../core/types';
import type { UiCommand } from '../../sim/intent';
import { addMapNote, removeMapNote } from '../../sim/world/map_notes';
import {
  paintLocalBase, TUTORIAL_LANDMARKS, drawLocalVehicles, drawMapNotes, drawNoiseHistory,
} from './world_map_local';
import { el, onAction } from './dom';
import { drawFactionTerritories } from './faction_view';
import { t, onLocaleChange } from '../../i18n';

const KIND_COLOR: Record<SectorKind, string> = {
  DOWNTOWN: '#5e5e64', TOWN: '#66665e', SUBURB: '#5c6650', VILLAGE: '#4e5e42', FARM: '#6e6c44', FIELDS: '#4e6038',
  FOREST: '#2c4228', LAKE: '#3e5a3a', INDUSTRIAL: '#5a5650', TRAILER_PARK: '#62584a', MILITARY: '#48523c', RADIO: '#2e4428',
  TRUCK_STOP: '#5a5852', PRISON: '#58544e',
};

export interface MapMarker { x: number; y: number; label: string; color: string; }

export class WorldMapUi {
  readonly root: HTMLElement;
  private base: HTMLCanvasElement;
  private detail: HTMLCanvasElement;
  private view: HTMLCanvasElement;
  private planSeed = -1;
  private zoom = 1;
  private painted: unknown = null;
  private localPainted: unknown = null;
  private curOx = 0;
  private curOy = 0;
  private curK = 1;
  private curScale = 0.5;
  private lastSim: Simulation | null = null;
  markers: MapMarker[] = [];

  constructor(parent: HTMLElement, private send?: (cmd: UiCommand) => void) {
    this.root = el('div', 'panel map-panel', parent);
    this.base = document.createElement('canvas');
    this.detail = document.createElement('canvas');
    this.root.innerHTML = `<div class="panel-head"><span id="map-title">${t('menu.map')}</span><span>
      <button data-action="zoom" data-z="1">1×</button><button data-action="zoom" data-z="2">2×</button><button data-action="zoom" data-z="4">4×</button>
      <button data-action="add-note" title="${t('map.noteTip')}">📌 <span class="map-note-label">${t('map.note')}</span></button>
      <button data-action="close">✕</button></span></div><canvas class="map-canvas" width="576" height="576"></canvas>
      <div class="map-legend dim small">${t('map.legend')}</div>`;
    onLocaleChange(() => this.relabel());
    this.view = this.root.querySelector('canvas') as HTMLCanvasElement;
    onAction(this.root, (a, d) => {
      if (a === 'close') this.toggle(false);
      if (a === 'zoom') this.zoom = Number(d.z) || 1;
      if (a === 'add-note') this.addNoteAtPlayer();
    });
    this.view.addEventListener('click', (e) => this.handleCanvasClick(e));
  }

  get open(): boolean {
    return this.root.classList.contains('open');
  }

  /** The header and legend are built once; refresh their words after a language change. */
  private relabel(): void {
    const q = (sel: string): HTMLElement | null => this.root.querySelector(sel);
    q('[data-action="add-note"]')?.setAttribute('title', t('map.noteTip'));
    const note = q('.map-note-label');
    if (note) note.textContent = t('map.note');
    const legend = q('.map-legend');
    if (legend) legend.textContent = t('map.legend');
  }

  toggle(force?: boolean): void {
    this.root.classList.toggle('open', force);
  }

  private addNoteAtPlayer(): void {
    const p = this.lastSim?.state.player.actor.pos;
    if (!p) return;
    const note = { x: Math.round(p.x), y: Math.round(p.y), text: 'Survivor Marker', icon: 'NOTE' as const, color: '#f0c040' };
    if (this.send) this.send({ type: 'ADD_MAP_NOTE', note });
    else if (this.lastSim) addMapNote(this.lastSim.state, note);
  }

  private handleCanvasClick(e: MouseEvent): void {
    const s = this.lastSim?.state;
    if (!s) return;
    const rect = this.view.getBoundingClientRect();
    const mx = (e.clientX - rect.left) * (this.view.width / rect.width);
    const my = (e.clientY - rect.top) * (this.view.height / rect.height);
    if (s.mapNotes) {
      const hit = s.mapNotes.find((n) => {
        const nx = (n.x * this.curScale - this.curOx) * this.curK;
        const ny = (n.y * this.curScale - this.curOy) * this.curK;
        return Math.hypot(nx - mx, ny - my) <= 12;
      });
      if (hit) {
        if (this.send) this.send({ type: 'REMOVE_MAP_NOTE', noteId: hit.id });
        else removeMapNote(s, hit.id);
        return;
      }
    }
    const wx = Math.round((mx / this.curK + this.curOx) / this.curScale);
    const wy = Math.round((my / this.curK + this.curOy) / this.curScale);
    const text = s.mapKind === 'tutorial' ? 'Range Note' : 'Survivor Note';
    if (this.send) this.send({ type: 'ADD_MAP_NOTE', note: { x: wx, y: wy, text, icon: 'NOTE', color: '#f0c040' } });
    else addMapNote(s, { x: wx, y: wy, text, icon: 'NOTE', color: '#f0c040' });
  }

  private ensureBase(plan: CountyPlan): void {
    if (this.planSeed === plan.seed) return;
    this.planSeed = plan.seed;
    const size = (plan.size * SECTOR_SIZE) / 2;
    for (const c of [this.base, this.detail]) { c.width = size; c.height = size; }
    const g = this.base.getContext('2d') as CanvasRenderingContext2D;
    const s = SECTOR_SIZE / 2;
    for (const sp of plan.sectors) {
      g.fillStyle = KIND_COLOR[sp.kind];
      g.fillRect(sp.sx * s, sp.sy * s, s, s);
      // Risk and reward: dangerous sectors (more dead, better loot) are washed red.
      const danger = sectorDanger(sp.kind);
      if (danger >= 2) {
        g.fillStyle = `rgba(190, 40, 36, ${0.1 * (danger - 1)})`;
        g.fillRect(sp.sx * s, sp.sy * s, s, s);
      }
    }
    g.fillStyle = '#2c4a5e';
    for (let y = 0; y < size; y++) {
      const wy = y * 2 + 1;
      const cx = riverCenterX(plan.river, wy);
      const hw = riverHalfWidth(plan.river, wy);
      g.fillRect((cx - hw) / 2, y, Math.max(1, (hw * 2) / 2), 1);
      for (let x = Math.floor((plan.lake.cx - plan.lake.rx * 1.3) / 2); x < (plan.lake.cx + plan.lake.rx * 1.3) / 2; x++) {
        if (isLake(plan.lake, x * 2, y * 2)) g.fillRect(x, y, 1, 1);
      }
    }
    g.strokeStyle = '#9a968c';
    g.lineWidth = 2;
    for (const sp of plan.sectors) {
      const cx = sp.sx * s + s / 2;
      const cy = sp.sy * s + s / 2;
      g.beginPath();
      if (sp.roads.E) { g.moveTo(cx, cy); g.lineTo(cx + s, cy); }
      if (sp.roads.S) { g.moveTo(cx, cy); g.lineTo(cx, cy + s); }
      g.stroke();
    }
    g.strokeStyle = '#c9b24a';
    g.lineWidth = 4;
    const hy = plan.highwayRow * s + s / 2;
    g.beginPath(); g.moveTo(0, hy); g.lineTo(size, hy); g.stroke();
  }

  private paintDetail(sim: Simulation): void {
    const w = sim.state.world;
    const g = this.detail.getContext('2d') as CanvasRenderingContext2D;
    const all = this.painted !== sim.state;
    if (all) g.clearRect(0, 0, this.detail.width, this.detail.height);
    this.painted = sim.state;
    const img = g.getImageData(0, 0, this.detail.width, this.detail.height);
    const data = img.data;
    const chunks: number[] = [];
    if (all) { for (let i = 0; i < w.chunksX * w.chunksY; i++) if (w.hasChunk(i % w.chunksX, Math.floor(i / w.chunksX))) chunks.push(i); }
    else chunks.push(...w.loadedChunks());
    for (const ci of chunks) {
      const cx = ci % w.chunksX;
      const cy = Math.floor(ci / w.chunksX);
      for (let ty = 0; ty < CHUNK_SIZE; ty += 2) {
        for (let tx = 0; tx < CHUNK_SIZE; tx += 2) {
          const x = cx * CHUNK_SIZE + tx;
          const y = cy * CHUNK_SIZE + ty;
          if (w.seen(x, y, 0) === 0) continue;
          const f = w.flags(x, y, 0);
          const fid = w.get('floorId', x, y, 0);
          const style = FLOOR_STYLES[fid];
          let col = style ? style.color : 0x202020;
          if (f & TileFlags.INTERIOR_TILE) col = 0x8a7a66;
          else if (w.get('furnitureId', x, y, 0) > 0 && fid !== FloorMat.ASPHALT) col = 0x24381e;
          const i = ((y / 2) * this.detail.width + x / 2) * 4;
          data[i] = (col >> 16) & 255;
          data[i + 1] = (col >> 8) & 255;
          data[i + 2] = col & 255;
          data[i + 3] = 255;
        }
      }
    }
    g.putImageData(img, 0, 0);
  }

  update(sim: Simulation, refreshDetail: boolean): void {
    if (!this.open) return;
    this.lastSim = sim;
    const s = sim.state;
    const isCounty = s.mapKind === 'county';
    const scale = isCounty ? 0.5 : 8;
    this.curScale = scale;
    const title = this.root.querySelector('#map-title') as HTMLElement;

    if (isCounty) {
      const plan = countyPlan(s.seed);
      this.ensureBase(plan);
      if (refreshDetail) this.paintDetail(sim);
      title.textContent = plan.name;
    } else {
      if (this.localPainted !== s) { this.localPainted = s; paintLocalBase(this.base, sim, 8); }
      title.textContent = s.mapKind === 'tutorial' ? t('map.tutorialTitle') : t('map.areaMap');
    }

    const g = this.view.getContext('2d') as CanvasRenderingContext2D;
    const p = s.player.actor.pos;
    const size = this.view.width;
    const full = this.base.width;
    const span = full / this.zoom;
    const ox = Math.max(0, Math.min(full - span, p.x * scale - span / 2));
    const oy = Math.max(0, Math.min(full - span, p.y * scale - span / 2));
    const k = size / span;
    this.curOx = ox; this.curOy = oy; this.curK = k;

    g.imageSmoothingEnabled = false;
    g.fillStyle = '#111';
    g.fillRect(0, 0, size, size);
    g.drawImage(this.base, ox, oy, span, span, 0, 0, size, size);
    if (isCounty) g.drawImage(this.detail, ox, oy, span, span, 0, 0, size, size);

    const toMap = (x: number, y: number): [number, number] => [(x * scale - ox) * k, (y * scale - oy) * k];
    g.font = '11px system-ui, sans-serif';
    g.textAlign = 'center';
    // dy: screen-pixel offset (negative = above the point), independent of zoom.
    const label = (x: number, y: number, text: string, color: string, dy = 0): void => {
      const [mx, my0] = toMap(x, y);
      const my = my0 + dy;
      g.fillStyle = 'rgba(0,0,0,0.65)';
      const w = g.measureText(text).width + 6;
      g.fillRect(mx - w / 2, my - 8, w, 14);
      g.fillStyle = color;
      g.fillText(text, mx, my + 3);
    };

    if (isCounty) {
      const plan = countyPlan(s.seed);
      for (const t of plan.towns) label((t.sx0 + t.w / 2) * SECTOR_SIZE, (t.sy0 + t.h / 2) * SECTOR_SIZE, t.name, '#f0ece2');
      for (const l of plan.landmarks) if (l.id !== 'village') label(l.sx * SECTOR_SIZE + 48, l.sy * SECTOR_SIZE + 70, l.name, '#cfc9b8');
    } else if (s.mapKind === 'tutorial') {
      for (const lm of TUTORIAL_LANDMARKS) label(lm.x, lm.y, t(lm.label), lm.color);
    }

    drawFactionTerritories(g, s, toMap, label);
    if (s.vehicles?.length) drawLocalVehicles(g, s.vehicles, toMap, label);
    if (s.noiseHistory?.length) drawNoiseHistory(g, s.noiseHistory, toMap, s.tick, k, scale);
    if (s.mapNotes?.length) drawMapNotes(g, s.mapNotes, toMap, label);

    for (const m of this.markers) {
      const [mx, my] = toMap(m.x, m.y);
      g.fillStyle = m.color;
      g.beginPath(); g.arc(mx, my, 6, 0, Math.PI * 2); g.fill();
      label(m.x, m.y, m.label, m.color, -14);
    }
    for (const n of s.npcs) {
      if (n.actor.dead) continue;
      const [mx, my] = toMap(n.actor.pos.x, n.actor.pos.y);
      g.fillStyle = '#8fe08a';
      g.fillRect(mx - 3, my - 3, 6, 6);
      if (!n.companion && n.archetype === 'FRIENDLY_TRADER') label(n.actor.pos.x, n.actor.pos.y, t('map.trader'), '#8fe08a', -12);
    }
    for (const z of s.zombies) {
      if (z.actor.dead) continue;
      const [zx, zy] = toMap(z.actor.pos.x, z.actor.pos.y);
      g.fillStyle = '#ff4444';
      g.beginPath(); g.arc(zx, zy, 3, 0, Math.PI * 2); g.fill();
    }

    const [px, py] = toMap(p.x, p.y);
    const ang = Math.atan2(s.player.actor.facing.y, s.player.actor.facing.x);
    g.save();
    g.translate(px, py);
    g.rotate(ang + Math.PI / 2);
    g.fillStyle = '#ff6a5a';
    g.strokeStyle = '#000';
    g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 6); g.lineTo(-6, 6); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
}
