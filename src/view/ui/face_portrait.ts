import type { Human } from '../../sim/game_state';
import { humanLook, PLAYER_SHIRT, type Appearance } from '../anim/looks';
import { blankIllness, decodeFace, faceCode, faceLabel, illnessLook, illSkin, portraitKey, veinCode } from '../anim/illness';
import { el } from './dom';
import { t } from '../../i18n';

/**
 * A small face next to the vitals that shows the player's own illness look
 * (anim/illness.ts): skin pallor / casts, eye rings, bloodshot eyes, flushed
 * cheeks, blue lips, sweat and veins. Shapes as well as colours carry each cue
 * and a caption names the most telling one (colour-blind safe); it is static —
 * redrawn only when the quantised look changes, never animated.
 */

const W = 46;
const H = 52;

const css = (c: number): string => `#${(c & 0xffffff).toString(16).padStart(6, '0')}`;
const darker = (c: number, k: number): number =>
  (Math.round(((c >> 16) & 255) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k);

export class FacePortrait {
  private root: HTMLElement;
  private canvas: HTMLCanvasElement;
  private caption: HTMLElement;
  private ctx: CanvasRenderingContext2D | null;
  private ill = blankIllness();
  private key = '';
  private lookId = -1;
  private look: Appearance | null = null;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'hud-face panel-glass', parent);
    this.canvas = el('canvas', 'hud-face-img', this.root);
    const dpr = Math.min(3, Math.max(1, Math.round(globalThis.devicePixelRatio || 1)));
    this.canvas.width = W * dpr;
    this.canvas.height = H * dpr;
    this.canvas.style.width = `${W}px`;
    this.canvas.style.height = `${H}px`;
    this.ctx = this.canvas.getContext('2d');
    this.ctx?.scale(dpr, dpr);
    this.caption = el('div', 'hud-face-cap', this.root);
  }

  update(p: Human): void {
    if (this.lookId !== p.actor.id || !this.look) {
      this.look = humanLook(p.actor.id, PLAYER_SHIRT, null);
      this.lookId = p.actor.id;
    }
    const il = illnessLook(p.body, p.vitals, this.ill);
    const key = portraitKey(il, this.look.skin);
    if (key === this.key) return;
    this.key = key;
    const state = t(`face.${faceLabel(il)}`);
    this.caption.textContent = state;
    this.root.title = t('face.title', { state });
    this.root.setAttribute('aria-label', this.root.title);
    this.draw(this.look);
  }

  private draw(look: Appearance): void {
    const g = this.ctx;
    if (!g) return;
    const il = this.ill;
    const f = decodeFace(faceCode(il));
    const skin = illSkin(look.skin, il);
    const droop = il.slump > 0 ? 1.5 : 0;
    const cx = W / 2;
    const cy = 25 + droop;
    g.clearRect(0, 0, W, H);
    // Neck and shoulders.
    g.fillStyle = css(darker(skin, 0.82));
    g.fillRect(cx - 5, cy + 13, 10, 10);
    g.fillStyle = css(PLAYER_SHIRT);
    g.beginPath();
    g.ellipse(cx, H + 4, 20, 10, 0, Math.PI, 0);
    g.fill();
    // Head.
    g.fillStyle = css(skin);
    g.strokeStyle = '#2a2420';
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(cx, cy, 12.5, 15.5, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    if (look.hair !== 2) {
      g.fillStyle = css(look.hairColor);
      g.beginPath();
      g.ellipse(cx, cy - 8, 13, 9, 0, Math.PI, 0);
      g.fill();
    }
    const eyeY = cy + 1;
    for (const ex of [cx - 5.5, cx + 5.5]) {
      if (f.rings > 0) {
        g.fillStyle = f.rings > 1 ? 'rgba(58,34,50,0.7)' : 'rgba(58,34,50,0.4)';
        g.beginPath();
        g.ellipse(ex, eyeY + 2.8, 3.6, 1.6, 0, 0, Math.PI);
        g.fill();
      }
      g.fillStyle = f.bloodshot ? '#e09a8c' : '#f2eee6';
      g.beginPath();
      g.ellipse(ex, eyeY, 3.2, 2, 0, 0, Math.PI * 2);
      g.fill();
      if (f.bloodshot) {
        g.strokeStyle = '#b02a22';
        g.lineWidth = 0.6;
        g.beginPath();
        g.moveTo(ex - 3, eyeY); g.lineTo(ex - 1.2, eyeY - 0.5);
        g.moveTo(ex + 3, eyeY + 0.3); g.lineTo(ex + 1.3, eyeY);
        g.stroke();
      }
      g.fillStyle = '#1a120e';
      g.beginPath();
      g.arc(ex, eyeY, 1.3, 0, Math.PI * 2);
      g.fill();
      if (droop > 0) {
        // Heavy lids.
        g.fillStyle = css(darker(skin, 0.9));
        g.fillRect(ex - 3.4, eyeY - 2.2, 6.8, 2.2);
      }
    }
    if (f.flush > 0) {
      g.fillStyle = f.flush > 1 ? 'rgba(210,72,58,0.55)' : 'rgba(210,72,58,0.35)';
      for (const ex of [cx - 7, cx + 7]) { g.beginPath(); g.ellipse(ex, cy + 6, 3, 2, 0, 0, Math.PI * 2); g.fill(); }
    }
    g.strokeStyle = css(darker(skin, 0.6));
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(cx, eyeY + 1); g.lineTo(cx + 1, cy + 6); g.lineTo(cx - 0.5, cy + 6.5);
    g.stroke();
    // Mouth: flat, a sick downturn when retching, blue when cold.
    g.strokeStyle = f.blueLips ? '#4c5c9e' : '#6a3a30';
    g.lineWidth = f.blueLips ? 2 : 1.2;
    g.beginPath();
    if (il.retch > 0) { g.moveTo(cx - 4, cy + 11.5); g.quadraticCurveTo(cx, cy + 9, cx + 4, cy + 11.5); }
    else { g.moveTo(cx - 3.5, cy + 10.5); g.lineTo(cx + 3.5, cy + 10.5); }
    g.stroke();
    if (f.sweat > 0) {
      g.fillStyle = 'rgba(234,244,255,0.9)';
      g.strokeStyle = 'rgba(40,60,90,0.6)';
      g.lineWidth = 0.5;
      const drops: [number, number][] = [[cx - 8, cy - 4], [cx + 8.5, cy - 1], [cx + 3, cy - 6]];
      for (let i = 0; i < f.sweat + 1; i++) {
        const [x, y] = drops[i]!;
        g.beginPath();
        g.moveTo(x, y - 2.2);
        g.quadraticCurveTo(x + 1.6, y + 0.6, x, y + 1.2);
        g.quadraticCurveTo(x - 1.6, y + 0.6, x, y - 2.2);
        g.fill();
        g.stroke();
      }
    }
    const vc = veinCode(il);
    if (vc !== 0) {
      const level = vc >> 7;
      g.strokeStyle = 'rgba(52,44,64,0.85)';
      g.lineWidth = 0.8;
      g.beginPath();
      for (let i = 0; i < level + 1; i++) {
        const x = cx - 3 + i * 3;
        g.moveTo(x, cy + 23); g.lineTo(x + (i % 2 ? 1.5 : -1.5), cy + 17); g.lineTo(x + (i % 2 ? 0.5 : -2.5), cy + 13 - level);
      }
      if (level >= 3) { g.moveTo(cx - 11, cy - 2); g.lineTo(cx - 8, cy - 6); g.lineTo(cx - 9, cy - 9); }
      g.stroke();
    }
  }
}
