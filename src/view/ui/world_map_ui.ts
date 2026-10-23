import type { Simulation } from '../../sim/sim_loop';
import { countyPlan, SECTOR_SIZE, type SectorKind, type CountyPlan } from '../../sim/world/county/county_plan';
import { riverCenterX, riverHalfWidth, isLake } from '../../sim/world/county/county_terrain';
import { CHUNK_SIZE } from '../../sim/world/chunk_manager';
import { FLOOR_STYLES, FloorMat } from '../../data/materials';
import { TileFlags } from '../../core/types';
import { el, onAction } from './dom';

/**
 * Map of the county: the road atlas every local knows (sectors, roads,
 * river, lake, towns and landmarks) with the tiles you have actually seen
 * painted in detail, your position and any marked objectives.
 */

const PX = 2;                       // world tiles per map pixel
const KIND_COLOR: Record<SectorKind, string> = {
  DOWNTOWN: '#5e5e64', TOWN: '#66665e', SUBURB: '#5c6650', VILLAGE: '#4e5e42', FARM: '#6e6c44', FIELDS: '#4e6038',
  FOREST: '#2c4228', LAKE: '#3e5a3a', INDUSTRIAL: '#5a5650', TRAILER_PARK: '#62584a', MILITARY: '#48523c', RADIO: '#2e4428',
  TRUCK_STOP: '#5a5852',
};

export interface MapMarker { x: number; y: number; label: string; color: string; }

export class WorldMapUi {
  readonly root: HTMLElement;
  private base: HTMLCanvasElement;
  private detail: HTMLCanvasElement;
  private view: HTMLCanvasElement;
  private planSeed = -1;
  private zoom = 1;
  private painted: unknown = null;   // the GameState whose parked chunks were painted once
  markers: MapMarker[] = [];

  constructor(parent: HTMLElement) {
    this.root = el('div', 'panel map-panel', parent);
    this.base = document.createElement('canvas');
    this.detail = document.createElement('canvas');
    this.root.innerHTML = `<div class="panel-head"><span id="map-title">Map</span><span>
      <button data-action="zoom" data-z="1">1×</button><button data-action="zoom" data-z="2">2×</button><button data-action="zoom" data-z="4">4×</button>
      <button data-action="close">✕</button></span></div><canvas class="map-canvas" width="576" height="576"></canvas>
      <div class="map-legend dim small">North is up (in the game view north points up-right) · You: ▲ · Gold: objective · Detailed areas: places you have seen</div>`;
    this.view = this.root.querySelector('canvas') as HTMLCanvasElement;
    onAction(this.root, (a, d) => {
      if (a === 'close') this.toggle(false);
      if (a === 'zoom') this.zoom = Number(d.z) || 1;
    });
  }

  get open(): boolean {
    return this.root.classList.contains('open');
  }

  toggle(force?: boolean): void {
    this.root.classList.toggle('open', force);
  }

  private ensureBase(plan: CountyPlan): void {
    if (this.planSeed === plan.seed) return;
    this.planSeed = plan.seed;
    const size = (plan.size * SECTOR_SIZE) / PX;
    for (const c of [this.base, this.detail]) { c.width = size; c.height = size; }
    const g = this.base.getContext('2d') as CanvasRenderingContext2D;
    const s = SECTOR_SIZE / PX;
    for (const sp of plan.sectors) {
      g.fillStyle = KIND_COLOR[sp.kind];
      g.fillRect(sp.sx * s, sp.sy * s, s, s);
    }
    // Water.
    g.fillStyle = '#2c4a5e';
    for (let y = 0; y < size; y++) {
      const wy = y * PX + 1;
      const cx = riverCenterX(plan.river, wy);
      const hw = riverHalfWidth(plan.river, wy);
      g.fillRect((cx - hw) / PX, y, Math.max(1, (hw * 2) / PX), 1);
      for (let x = Math.floor((plan.lake.cx - plan.lake.rx * 1.3) / PX); x < (plan.lake.cx + plan.lake.rx * 1.3) / PX; x++) {
        if (isLake(plan.lake, x * PX, y * PX)) g.fillRect(x, y, 1, 1);
      }
    }
    // Roads: links between sector centres, the interstate as a thick band.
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

  /**
   * Paint seen ground-floor tiles into the detail layer: every existing chunk
   * once per game (that wakes parked chunks), then only chunks in memory.
   */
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
      {
        for (let ty = 0; ty < CHUNK_SIZE; ty += PX) {
          for (let tx = 0; tx < CHUNK_SIZE; tx += PX) {
            const x = cx * CHUNK_SIZE + tx;
            const y = cy * CHUNK_SIZE + ty;
            if (w.seen(x, y, 0) === 0) continue;
            const f = w.flags(x, y, 0);
            const fid = w.get('floorId', x, y, 0);
            const style = FLOOR_STYLES[fid];
            let col = style ? style.color : 0x202020;
            if (f & TileFlags.INTERIOR_TILE) col = 0x8a7a66;
            else if (w.get('furnitureId', x, y, 0) > 0 && fid !== FloorMat.ASPHALT) col = 0x24381e;
            const i = ((y / PX) * this.detail.width + x / PX) * 4;
            data[i] = (col >> 16) & 255;
            data[i + 1] = (col >> 8) & 255;
            data[i + 2] = col & 255;
            data[i + 3] = 255;
          }
        }
      }
    }
    g.putImageData(img, 0, 0);
  }

  update(sim: Simulation, refreshDetail: boolean): void {
    if (!this.open) return;
    const s = sim.state;
    const title = this.root.querySelector('#map-title') as HTMLElement;
    if (s.mapKind !== 'county') { title.textContent = 'Map (county maps only)'; return; }
    const plan = countyPlan(s.seed);
    this.ensureBase(plan);
    if (refreshDetail) this.paintDetail(sim);
    title.textContent = plan.name;
    const g = this.view.getContext('2d') as CanvasRenderingContext2D;
    const p = s.player.actor.pos;
    const size = this.view.width;
    const full = this.base.width;
    const span = full / this.zoom;
    const ox = Math.max(0, Math.min(full - span, p.x / PX - span / 2));
    const oy = Math.max(0, Math.min(full - span, p.y / PX - span / 2));
    const k = size / span;
    g.imageSmoothingEnabled = false;
    g.fillStyle = '#111';
    g.fillRect(0, 0, size, size);
    g.drawImage(this.base, ox, oy, span, span, 0, 0, size, size);
    g.drawImage(this.detail, ox, oy, span, span, 0, 0, size, size);
    const toMap = (x: number, y: number): [number, number] => [(x / PX - ox) * k, (y / PX - oy) * k];
    g.font = '11px system-ui, sans-serif';
    g.textAlign = 'center';
    const label = (x: number, y: number, text: string, color: string): void => {
      const [mx, my] = toMap(x, y);
      g.fillStyle = 'rgba(0,0,0,0.6)';
      const w = g.measureText(text).width + 6;
      g.fillRect(mx - w / 2, my - 8, w, 14);
      g.fillStyle = color;
      g.fillText(text, mx, my + 3);
    };
    for (const t of plan.towns) label((t.sx0 + t.w / 2) * SECTOR_SIZE, (t.sy0 + t.h / 2) * SECTOR_SIZE, t.name, '#f0ece2');
    for (const l of plan.landmarks) if (l.id !== 'village') label(l.sx * SECTOR_SIZE + 48, l.sy * SECTOR_SIZE + 70, l.name, '#cfc9b8');
    for (const m of this.markers) {
      const [mx, my] = toMap(m.x, m.y);
      g.fillStyle = m.color;
      g.beginPath(); g.arc(mx, my, 6, 0, Math.PI * 2); g.fill();
      label(m.x, m.y - 14 * PX / k, m.label, m.color);
    }
    for (const n of s.npcs) {
      if (!n.companion || n.actor.dead) continue;
      const [mx, my] = toMap(n.actor.pos.x, n.actor.pos.y);
      g.fillStyle = '#8fe08a';
      g.fillRect(mx - 3, my - 3, 6, 6);
    }
    const [px, py] = toMap(p.x, p.y);
    const ang = Math.atan2(s.player.actor.facing.y, s.player.actor.facing.x);
    g.save();
    g.translate(px, py);
    g.rotate(ang + Math.PI / 2);
    g.fillStyle = '#ff6a5a';
    g.strokeStyle = '#000';
    g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 6); g.lineTo(-6, 6); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
}
