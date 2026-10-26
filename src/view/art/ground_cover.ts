import type { Graphics } from 'pixi.js';
import { artRng } from './variants';
import { uv } from './iso_draw';
import { COVER_PATCHY_SNOW, COVER_SNOW } from './flora';

/**
 * Seasonal ground overlays baked like floor tiles (same frame and 1 px bleed):
 * full snow, patchy snow and fallen leaves. Drawn over outdoor floors only;
 * which tile gets which is decided by flora.groundCoverOf.
 */

const SNOW = 0xe4eaf1;
const SNOW_SHADOW = 0xcfd9e6;
const SNOW_BLEED = [0, -1, 34, 16, 0, 33, -34, 16];
const LEAF_COLORS = [0xc8642a, 0xd88e2e, 0xa8432a, 0xe0b040, 0x8a5a2a, 0xb87a30];

function drift(g: Graphics, r: () => number, cx: number, cy: number, size: number, color: number, alpha: number): void {
  for (let k = 0; k < 4; k++) {
    g.ellipse(cx + (r() - 0.5) * size, cy + (r() - 0.5) * size * 0.5, size * (0.45 + r() * 0.3), size * 0.25 * (0.8 + r() * 0.4))
      .fill({ color, alpha });
  }
}

export function drawCover(g: Graphics, kind: number, variant: number): void {
  const r = artRng(kind * 7919 + variant * 104729 + 3);
  if (kind === COVER_SNOW) {
    g.poly(SNOW_BLEED).fill(SNOW);
    if (variant % 2 === 0) {
      const [x, y] = uv(0.3 + r() * 0.4, 0.3 + r() * 0.4);
      drift(g, r, x, y, 18 + r() * 6, SNOW_SHADOW, 0.14);
    }
    for (let i = 0; i < 6; i++) {
      const [x, y] = uv(0.06 + r() * 0.88, 0.06 + r() * 0.88);
      g.rect(x, y, 1, 1).fill({ color: 0xffffff, alpha: 0.9 });
    }
    return;
  }
  if (kind === COVER_PATCHY_SNOW) {
    const n = 1 + (variant % 2);
    for (let i = 0; i < n; i++) {
      const [x, y] = uv(0.3 + r() * 0.4, 0.3 + r() * 0.4);
      const size = 14 + r() * 8;
      drift(g, r, x, y + 1, size, SNOW_SHADOW, 0.3);
      drift(g, r, x, y, size * 0.8, SNOW, 0.55);
    }
    return;
  }
  const n = 6 + variant * 3;
  for (let i = 0; i < n; i++) {
    const [x, y] = uv(0.08 + r() * 0.84, 0.08 + r() * 0.84);
    const c = LEAF_COLORS[Math.floor(r() * LEAF_COLORS.length)]!;
    const a = r() * Math.PI;
    g.ellipse(x + 0.6, y + 0.6, 2.2, 1.1).fill({ color: 0x000000, alpha: 0.2 });
    g.poly([x - Math.cos(a) * 2.4, y - Math.sin(a) * 1.2, x, y - 1, x + Math.cos(a) * 2.4, y + Math.sin(a) * 1.2, x, y + 1]).fill(c);
  }
}
