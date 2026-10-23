import { SeenState } from '../core/types';
import { grayTint } from './color';

/**
 * Fog-of-war and lighting rules, expressed as per-sprite tint/alpha.
 *  - UNSEEN: not drawn (pure black background).
 *  - FOG: static architecture only, desaturated texture at 35% brightness.
 *  - VISIBLE: full colour scaled by ambient daylight (darker indoors).
 *  - ABOVE: storeys above the viewer (exterior shell / roofs), daylight-lit.
 */
export type TileVisibility = 'UNSEEN' | 'FOG' | 'VISIBLE' | 'ABOVE';

export const FOG_BRIGHTNESS = 0.35;

export function visibilityOf(seen: SeenState, aboveViewer: boolean): TileVisibility {
  if (aboveViewer) return 'ABOVE';
  return seen === SeenState.VISIBLE ? 'VISIBLE' : seen === SeenState.FOG ? 'FOG' : 'UNSEEN';
}

/** Brightness of a lit tile for the current ambient light (0.15..1). */
export function litBrightness(ambient: number, interior: boolean): number {
  const b = 0.38 + 0.62 * ambient;
  return interior ? b * 0.88 : b;
}

export function tintFor(vis: TileVisibility, ambient: number, interior: boolean): number {
  switch (vis) {
    case 'VISIBLE': return grayTint(litBrightness(ambient, interior));
    case 'FOG': return grayTint(FOG_BRIGHTNESS);
    case 'ABOVE': return grayTint(litBrightness(ambient, false) * 0.92);
    case 'UNSEEN': return 0x000000;
  }
}

/** Fog tiles use the desaturated texture variant. */
export function variantFor(vis: TileVisibility): 'normal' | 'fog' {
  return vis === 'FOG' ? 'fog' : 'normal';
}

/** Combine two seen-states (a wall is as visible as its best-seen side). */
export function bestSeen(a: SeenState, b: SeenState): SeenState {
  return a > b ? a : b;
}

/** Background colour for the void (UNSEEN) at a given ambient level. */
export function voidColor(): number {
  return 0x050506;
}
