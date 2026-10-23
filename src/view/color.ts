/** Tiny 0xRRGGBB colour helpers for procedural art and lighting tints. */

export function rgb(c: number): [number, number, number] {
  return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
}

export function pack(r: number, g: number, b: number): number {
  const cl = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
  return (cl(r) << 16) | (cl(g) << 8) | cl(b);
}

/** Multiply brightness (f < 1 darkens, f > 1 lightens). */
export function shade(c: number, f: number): number {
  const [r, g, b] = rgb(c);
  return pack(r * f, g * f, b * f);
}

export function mix(a: number, b: number, t: number): number {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  return pack(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

/** Pull a colour toward its own luminance grey. */
export function desaturate(c: number, amount = 0.85): number {
  const [r, g, b] = rgb(c);
  const l = 0.299 * r + 0.587 * g + 0.114 * b;
  return pack(r + (l - r) * amount, g + (l - g) * amount, b + (l - b) * amount);
}

/** Grey sprite tint for a 0..1 brightness. */
export function grayTint(brightness: number): number {
  const v = Math.max(0, Math.min(1, brightness)) * 255;
  return pack(v, v, v);
}
