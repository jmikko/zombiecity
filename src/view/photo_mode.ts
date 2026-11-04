import { ColorMatrixFilter, Rectangle, Sprite, Texture, TilingSprite } from 'pixi.js';
import type { Simulation } from '../sim/sim_loop';
import { voidColor } from './lighting_mask';
import type { IsoRenderer } from './iso_renderer';
import type { Prefs } from './prefs';
import { clampToRadius, gradeMatrix, nextGrade, panDirection, photoFilename, GRADE_NAMES, type GradeId } from './photo_math';

/**
 * Photo mode: pauses the sim (main.ts checks `active`), hides the HUD and world
 * overlays, frees the camera (WASD / arrows pan, Shift faster, wheel zoom, Q/E
 * rotate), cycles colour grades (G), toggles vignette + film grain (V) and saves
 * a PNG of the canvas (Enter). Esc or the photo key leaves. View-only.
 */
const PAN_SPEED = 9;          // tiles / s at zoom 1
const MAX_DISTANCE = 60;      // tiles from the player
const PASS_THROUGH = new Set(['KeyQ', 'KeyE', 'F4']);

export class PhotoMode {
  active = false;
  private sim: Simulation | null = null;
  private down = new Set<string>();
  private grade: GradeId = 'live';
  private fx = true;
  private help = true;
  private filter: ColorMatrixFilter | null = null;
  private vignette: Sprite | null = null;
  private grain: TilingSprite | null = null;
  private hint: HTMLDivElement | null = null;
  private ticking = false;
  private flash = '';
  private flashTimer = 0;

  constructor(private renderer: IsoRenderer, private prefs: () => Prefs) {
    window.addEventListener('keydown', (e) => { if (this.active) this.down.add(e.code); });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => this.down.clear());
  }

  /** Hotkey hook: enters on `binding`; while active swallows every key except rotation / weather preview. */
  key(code: string, binding: string, sim: Simulation | null): boolean {
    if (!this.active) {
      if (code !== binding || !sim || sim.state.gameOver) return false;
      this.enter(sim);
      return true;
    }
    if (code === 'Escape' || code === binding) this.exit();
    else if (code === 'Enter' || code === 'NumpadEnter') this.capture();
    else if (code === 'KeyG') { this.grade = nextGrade(this.grade); this.applyLook(); }
    else if (code === 'KeyV') { this.fx = !this.fx; this.applyLook(); }
    else if (code === 'KeyH') this.help = !this.help;
    else return !PASS_THROUGH.has(code);
    this.updateHint();
    return true;
  }

  private enter(sim: Simulation): void {
    this.active = true;
    this.sim = sim;
    const p = sim.state.player.actor.pos;
    this.renderer.freeCam = { x: p.x, y: p.y, z: p.z };
    this.renderer.overlay.visible = false;
    this.setUi(false);
    if (!this.ticking) {
      this.ticking = true;
      this.renderer.app.ticker.add((t) => this.tick(t.deltaMS / 1000));
    }
    this.ensureOverlays();
    this.applyLook();
    this.updateHint();
  }

  exit(): void {
    if (!this.active) return;
    this.active = false;
    this.renderer.freeCam = null;
    this.renderer.overlay.visible = true;
    this.renderer.app.stage.filters = null;
    if (this.vignette) this.vignette.visible = false;
    if (this.grain) this.grain.visible = false;
    this.setUi(true);
    this.hint?.remove();
    this.hint = null;
    this.sim = null;
  }

  private setUi(show: boolean): void {
    const ui = document.getElementById('ui');
    if (ui) ui.style.visibility = show ? '' : 'hidden';
  }

  private ensureOverlays(): void {
    const stage = this.renderer.app.stage;
    if (!this.vignette) {
      this.vignette = new Sprite(Texture.from(vignetteCanvas()));
      this.grain = new TilingSprite({ texture: Texture.from(grainCanvas()), width: 64, height: 64 });
      this.grain.alpha = 0.16;
      this.filter = new ColorMatrixFilter();
    }
    stage.addChild(this.vignette, this.grain!); // keep them on top of weather / atmosphere
  }

  private applyLook(): void {
    const stage = this.renderer.app.stage;
    if (this.filter && this.grade !== 'live') {
      this.filter.matrix = gradeMatrix(this.grade) as typeof this.filter.matrix;
      stage.filters = [this.filter];
    } else stage.filters = null;
    if (this.vignette) this.vignette.visible = this.active && this.fx;
    if (this.grain) this.grain.visible = this.active && this.fx;
  }

  private tick(dt: number): void {
    if (!this.active) return;
    const sim = this.sim;
    const cam = this.renderer.freeCam;
    if (sim && cam) {
      const d = this.down;
      const dir = panDirection(d.has('KeyW') || d.has('ArrowUp'), d.has('KeyS') || d.has('ArrowDown'), d.has('KeyA') || d.has('ArrowLeft'), d.has('KeyD') || d.has('ArrowRight'), this.renderer.viewAngle);
      if (dir) {
        const fast = d.has('ShiftLeft') || d.has('ShiftRight') ? 3 : 1;
        const step = (PAN_SPEED * fast * Math.min(dt, 0.1)) / this.renderer.zoom;
        const p = sim.state.player.actor.pos;
        const c = clampToRadius({ x: cam.x + dir.x * step, y: cam.y + dir.y * step }, p, MAX_DISTANCE);
        cam.x = c.x;
        cam.y = c.y;
      }
    }
    const { width: w, height: h } = this.renderer.app.screen;
    if (this.vignette) { this.vignette.width = w; this.vignette.height = h; }
    if (this.grain) {
      this.grain.width = w;
      this.grain.height = h;
      // Animated grain flickers; with "reduce flashes" it stays still.
      if (!this.prefs().reduceFlashes) this.grain.tilePosition.set(Math.random() * 128, Math.random() * 128);
    }
    if (this.flashTimer > 0) { this.flashTimer -= dt; if (this.flashTimer <= 0) { this.flash = ''; this.updateHint(); } }
  }

  /** Save the current frame (grade and vignette included, no HUD) as a PNG download. */
  private capture(): void {
    const app = this.renderer.app;
    const name = photoFilename(new Date());
    try {
      app.renderer.extract.download({ target: app.stage, frame: new Rectangle(0, 0, app.screen.width, app.screen.height), clearColor: voidColor(), filename: name });
      this.flash = `Saved ${name}`;
    } catch (err) {
      this.flash = `Screenshot failed: ${String(err)}`;
    }
    this.flashTimer = 3;
  }

  private updateHint(): void {
    if (!this.active) return;
    if (!this.hint) {
      this.hint = document.createElement('div');
      Object.assign(this.hint.style, {
        position: 'fixed', left: '16px', bottom: '16px', maxWidth: 'calc(100vw - 32px)', padding: '6px 10px', borderRadius: '6px',
        background: 'rgba(10,12,16,0.72)', color: '#e8e4d8', font: '12px/1.5 system-ui, sans-serif', zIndex: '50', pointerEvents: 'none',
      } satisfies Partial<CSSStyleDeclaration>);
      document.body.appendChild(this.hint);
    }
    const flash = this.flash ? `<div style="color:#9cf0b0">${this.flash}</div>` : '';
    this.hint.style.display = this.help || this.flash ? '' : 'none';
    this.hint.innerHTML = this.help
      ? `<b>PHOTO MODE</b> · WASD pan (Shift fast) · wheel zoom · Q/E rotate · F4 weather · G grade: ${GRADE_NAMES[this.grade]} · V vignette &amp; grain: ${this.fx ? 'on' : 'off'} · Enter save PNG · H hide help · Esc exit${flash}`
      : flash;
  }
}

function vignetteCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(256, 256, 120, 256, 256, 362);
  r.addColorStop(0, 'rgba(0,0,0,0)');
  r.addColorStop(0.55, 'rgba(0,0,0,0.18)');
  r.addColorStop(1, 'rgba(0,0,0,0.72)');
  g.fillStyle = r;
  g.fillRect(0, 0, 512, 512);
  return c;
}

function grainCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const img = g.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() < 0.5 ? 0 : 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = Math.floor(Math.random() * 90);
  }
  g.putImageData(img, 0, 0);
  return c;
}
