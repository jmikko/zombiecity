import type { Simulation } from '../../sim/sim_loop';
import { campaignObjective } from '../../sim/campaign';
import { el } from '../ui/dom';
import {
  MINIMAP_RADIUS, MINIMAP_SIZE, minimapPixels, toMinimap, clampToEdge, pingStyle,
} from './minimap_math';

/**
 * Corner minimap: explored ground around the player (north-up, like the M map),
 * player arrow, campaign objective (pinned to the edge when off-map), map notes
 * fading pings for recent loud noises and the scent your tracking dog follows. Redrawn at 4 Hz to a small canvas.
 */
const REDRAW = 0.25;

export class MinimapUi {
  readonly root: HTMLElement;
  private readonly view: HTMLCanvasElement;
  private readonly tiles: HTMLCanvasElement;
  private readonly img: ImageData;
  private timer = 0;
  enabled = true;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'a11y-minimap panel-glass', parent);
    this.root.setAttribute('aria-hidden', 'true');
    this.view = el('canvas', '', this.root);
    this.view.width = MINIMAP_SIZE;
    this.view.height = MINIMAP_SIZE;
    el('div', 'a11y-minimap-n', this.root).textContent = 'N';
    const side = MINIMAP_RADIUS * 2 + 1;
    this.tiles = document.createElement('canvas');
    this.tiles.width = side;
    this.tiles.height = side;
    this.img = new ImageData(side, side);
  }

  update(sim: Simulation | null, dt: number): void {
    const show = this.enabled && sim !== null;
    this.root.classList.toggle('open', show);
    if (!show || !sim) return;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = REDRAW;
    // Sit just below the clock panel, whose height varies (weather line, debug, larger text).
    const clock = this.root.parentElement?.querySelector<HTMLElement>('.hud-clock');
    if (clock) this.root.style.top = `${clock.offsetTop + clock.offsetHeight + 8}px`;
    this.draw(sim);
  }

  private draw(sim: Simulation): void {
    const s = sim.state;
    const p = s.player.actor.pos;
    minimapPixels(s.world, p.x, p.y, MINIMAP_RADIUS, s.mapKind === 'county', this.img.data);
    (this.tiles.getContext('2d') as CanvasRenderingContext2D).putImageData(this.img, 0, 0);
    const g = this.view.getContext('2d') as CanvasRenderingContext2D;
    const n = MINIMAP_SIZE;
    g.imageSmoothingEnabled = false;
    // Sub-tile offset keeps the map gliding smoothly instead of jumping a tile at a time.
    const k = n / (MINIMAP_RADIUS * 2 + 1);
    const fx = (p.x - Math.floor(p.x) - 0.5) * k;
    const fy = (p.y - Math.floor(p.y) - 0.5) * k;
    g.fillStyle = '#101214';
    g.fillRect(0, 0, n, n);
    g.drawImage(this.tiles, -fx, -fy, n, n);
    const at = (x: number, y: number): ReturnType<typeof toMinimap> => toMinimap(x, y, p.x, p.y);

    for (const h of s.noiseHistory ?? []) {
      const st = pingStyle(s.tick - h.tick);
      const m = at(h.x, h.y);
      if (!st || !m.inside) continue;
      g.strokeStyle = `rgba(255, 96, 80, ${st.alpha.toFixed(2)})`;
      g.lineWidth = 2;
      g.beginPath(); g.arc(m.x, m.y, st.radius, 0, Math.PI * 2); g.stroke();
    }
    for (const note of s.mapNotes ?? []) {
      const m = at(note.x, note.y);
      if (!m.inside) continue;
      g.fillStyle = note.color || '#f0c040';
      g.strokeStyle = '#000';
      g.lineWidth = 1;
      g.beginPath(); g.arc(m.x, m.y, 3.5, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    // Your tracking dog: where it is and a pulsing ping on the scent it follows (pinned to the edge).
    const dog = s.animals?.find((a) => a.owned && !a.dead);
    if (dog?.dogOrder === 'TRACK' && dog.dogTask) {
      const m = clampToEdge(at(dog.dogTask.tx, dog.dogTask.ty));
      const ph = (s.tick % 90) / 90;
      g.strokeStyle = `rgba(224, 207, 152, ${(1 - ph).toFixed(2)})`;
      g.lineWidth = 2;
      g.beginPath(); g.arc(m.x, m.y, 3 + 7 * ph, 0, Math.PI * 2); g.stroke();
      const d = at(dog.actor.pos.x, dog.actor.pos.y);
      if (d.inside) { g.fillStyle = '#e0cf98'; g.beginPath(); g.arc(d.x, d.y, 2.5, 0, Math.PI * 2); g.fill(); }
    }
    const obj = campaignObjective(s);
    if (obj?.marker) {
      const m = clampToEdge(at(obj.marker.x, obj.marker.y));
      g.save();
      g.translate(m.x, m.y);
      g.fillStyle = '#e8c050';
      g.strokeStyle = '#000';
      g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(0, -6); g.lineTo(6, 0); g.lineTo(0, 6); g.lineTo(-6, 0); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
    const f = s.player.actor.facing;
    g.save();
    g.translate(n / 2, n / 2);
    g.rotate(Math.atan2(f.y, f.x) + Math.PI / 2);
    g.fillStyle = '#ff6a5a';
    g.strokeStyle = '#000';
    g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -7); g.lineTo(5, 5); g.lineTo(-5, 5); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
}
