import { Rectangle, type Graphics } from 'pixi.js';
import { shade } from '../color';
import { ROOF_CAP_TILES, ROOF_RISE_PX, type RoofShape } from './variants';
import { uv, type Paint } from './iso_draw';

/** Hip roofs: each roof tile is a fan of four facets with shingle rows along the contours. */

export const ROOF_PALETTES = [0x5a3a33, 0x4a4d52, 0x6a5440, 0x3f4a43];
const LIGHT = ((): [number, number, number] => {
  const v: [number, number, number] = [-0.1, 0.8, 0.55];
  const l = Math.hypot(...v);
  return [v[0] / l, v[1] / l, v[2] / l];
})();

export function roofFrame(): Rectangle {
  const top = ROOF_CAP_TILES * ROOF_RISE_PX + 4;
  return new Rectangle(-34, -top, 68, top + 42);
}

type P3 = [number, number, number]; // u, v, height px

function facetLight(a: P3, b: P3, c: P3): number {
  const k = 1 / 32; // px of rise -> tile units for the normal
  const e1 = [b[0] - a[0], b[1] - a[1], (b[2] - a[2]) * k];
  const e2 = [c[0] - a[0], c[1] - a[1], (c[2] - a[2]) * k];
  let nx = e1[1]! * e2[2]! - e1[2]! * e2[1]!;
  let ny = e1[2]! * e2[0]! - e1[0]! * e2[2]!;
  let nz = e1[0]! * e2[1]! - e1[1]! * e2[0]!;
  if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
  const l = Math.hypot(nx, ny, nz) || 1;
  const d = (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / l;
  return 0.25 + 0.95 * Math.max(0, d);
}

/** Contour (shingle) segments of a triangle at heights that are multiples of `step`. */
function contours(g: Graphics, tri: P3[], step: number): void {
  const hs = tri.map((q) => q[2]);
  const lo = Math.min(...hs);
  const hi = Math.max(...hs);
  if (hi - lo < 0.5) return;
  for (let L = lo + step / 2; L < hi; L += step) {
    const pts: [number, number][] = [];
    for (let i = 0; i < 3; i++) {
      const a = tri[i]!;
      const b = tri[(i + 1) % 3]!;
      if ((a[2] - L) * (b[2] - L) > 0 || a[2] === b[2]) continue;
      const f = (L - a[2]) / (b[2] - a[2]);
      pts.push(uv(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, L));
    }
    if (pts.length >= 2) g.moveTo(pts[0]![0], pts[0]![1]).lineTo(pts[1]![0], pts[1]![1]);
  }
}

export function drawRoof(g: Graphics, r: RoofShape, palette: number, p: Paint): void {
  const color = ROOF_PALETTES[palette % ROOF_PALETTES.length] as number;
  const k = ROOF_RISE_PX;
  const nw: P3 = [0, 0, r.nw * k];
  const ne: P3 = [1, 0, r.ne * k];
  const se: P3 = [1, 1, r.se * k];
  const sw: P3 = [0, 1, r.sw * k];
  const c: P3 = [0.5, 0.5, r.c * k];
  const flat = r.nw === r.ne && r.ne === r.se && r.se === r.sw && r.sw === r.c;
  // Back-to-front: north, west, east, south facets.
  for (const tri of [[nw, ne, c], [sw, nw, c], [ne, se, c], [se, sw, c]] as P3[][]) {
    const f = facetLight(tri[0]!, tri[1]!, tri[2]!);
    const poly = tri.flatMap((q) => uv(q[0], q[1], q[2]));
    g.poly(poly).fill(p(shade(flat ? shade(color, 1.25) : color, f)));
    contours(g, tri, 3);
    g.stroke({ width: 1, color: p(shade(color, f * 0.62)), alpha: 0.7 });
  }
  if (flat) {
    const [x, y] = uv(0.5, 0.5, r.c * k);
    g.ellipse(x, y, 6, 3).fill({ color: p(shade(color, 0.8)), alpha: 0.3 });
  }
  const fascia = shade(color, 0.45);
  if (r.edgeS) g.poly([...uv(0, 1, 0), ...uv(1, 1, 0), ...uv(1, 1, -4), ...uv(0, 1, -4)]).fill(p(fascia));
  if (r.edgeE) g.poly([...uv(1, 0, 0), ...uv(1, 1, 0), ...uv(1, 1, -4), ...uv(1, 0, -4)]).fill(p(shade(fascia, 0.8)));
}
