import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/** Machine-enforced AGENTS.md rules. */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}

const ROOT = join(__dirname, '..', 'src');
const headless = ['core', 'data', 'sim'].flatMap((d) => files(join(ROOT, d)));

describe('architecture rules', () => {
  it('no source file exceeds 300 lines', () => {
    const tooLong = files(ROOT)
      .map((f) => ({ f, n: readFileSync(f, 'utf8').split('\n').length }))
      .filter((x) => x.n > 300);
    expect(tooLong).toEqual([]);
  });

  it('core/data/sim never import pixi.js or the view', () => {
    const bad = headless.filter((f) => /from\s+['"](pixi\.js|.*\/view\/)/.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });

  it('core/data/sim never touch DOM globals or nondeterministic APIs', () => {
    const pattern = /\b(window|document|navigator|globalThis)\s*[.[]|\b(localStorage|sessionStorage|requestAnimationFrame)\b|Math\.random|Date\.now|performance\.now/;
    const bad = headless.filter((f) => {
      const code = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      return pattern.test(code);
    });
    expect(bad).toEqual([]);
  });

  it('pure view logic (art variants, animation, light maths, fx state) never imports pixi.js or the DOM', () => {
    const pure = [
      'view/art/variants.ts', 'view/art/flora.ts', 'view/anim/pose.ts', 'view/anim/skeleton.ts', 'view/anim/looks.ts', 'view/light/light_math.ts',
      'view/fx/particles.ts', 'view/fx/fx_state.ts', 'view/fx/fx_events.ts', 'view/tex_codes.ts',
      'view/anim/injury.ts', 'view/fx/wet_ground.ts', 'view/fx/wind.ts', 'view/audio/footsteps.ts', 'view/photo_math.ts', 'view/art/graffiti.ts', 'view/anim/illness.ts', 'view/anim/gait.ts',
      'view/light/grading.ts', 'view/art/ground_detail.ts', 'view/fx/ambient_rules.ts', 'view/anim/hit_react.ts',
    ].map((f) => join(ROOT, f));
    const bad = pure.filter((f) => /from\s+['"]pixi\.js['"]|\b(window|document)\s*\./.test(readFileSync(f, 'utf8')));
    expect(bad).toEqual([]);
  });
});
