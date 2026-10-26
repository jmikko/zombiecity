import { describe, it, expect } from 'vitest';
import { tileHash, mix32, variantOf, floorVariantCount, artRng, roofShape, roofKey, ROOF_CAP_TILES } from '../src/view/art/variants';
import { FloorMat } from '../src/data/materials';

describe('procedural art variants', () => {
  it('uses the brief hash and is deterministic', () => {
    expect(tileHash(3, 5)).toBe(((3 * 73856093) ^ (5 * 19349663)) >>> 0);
    expect(variantOf(10, 20, 4)).toBe(variantOf(10, 20, 4));
    expect(mix32(12345)).toBe(mix32(12345));
  });

  it('spreads variants evenly without diagonal stripes', () => {
    const n = 4;
    const counts = [0, 0, 0, 0];
    let sameAsDiagonal = 0;
    for (let x = 0; x < 64; x++) {
      for (let y = 0; y < 64; y++) {
        const v = variantOf(x, y, n);
        counts[v]!++;
        if (v === variantOf(x + 1, y + 1, n)) sameAsDiagonal++;
      }
    }
    for (const c of counts) expect(c / 4096).toBeGreaterThan(0.2);
    expect(sameAsDiagonal / 4096).toBeLessThan(0.35);
  });

  it('every floor material has at least one variant and single-variant tiles return 0', () => {
    for (const id of Object.values(FloorMat)) expect(floorVariantCount(id)).toBeGreaterThanOrEqual(1);
    expect(variantOf(7, 9, 1)).toBe(0);
  });

  it('artRng is a reproducible stream in [0, 1)', () => {
    const a = artRng(42);
    const b = artRng(42);
    for (let i = 0; i < 50; i++) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('hip roof heights', () => {
  it('is zero at the eaves and rises toward the middle', () => {
    // Tile in the south-west corner of an 8x8 roof.
    const corner = roofShape(0, 7, 7, 0);
    expect(corner.sw).toBe(0);
    expect(corner.nw).toBe(0);
    expect(corner.se).toBe(0);
    expect(corner.ne).toBe(1);
    expect(corner.edgeS).toBe(true);
    expect(corner.edgeE).toBe(false);
    // Centre tiles of an 8x8 roof meet at the ridge height 4.
    const mid = roofShape(3, 4, 3, 4);
    expect(mid.se).toBe(4);
  });

  it('adjacent tiles share corner heights (continuous surface)', () => {
    const W = 6;
    const D = 9;
    for (let x = 0; x < W; x++) {
      for (let y = 0; y < D; y++) {
        const a = roofShape(x, W - 1 - x, y, D - 1 - y);
        if (x + 1 < W) {
          const b = roofShape(x + 1, W - 2 - x, y, D - 1 - y);
          expect(b.nw).toBe(a.ne);
          expect(b.sw).toBe(a.se);
        }
        if (y + 1 < D) {
          const c = roofShape(x, W - 1 - x, y + 1, D - 2 - y);
          expect(c.nw).toBe(a.sw);
          expect(c.ne).toBe(a.se);
        }
      }
    }
  });

  it('caps large buildings with a flat top and keys shapes compactly', () => {
    const big = roofShape(10, 10, 10, 10);
    expect(big.c).toBe(ROOF_CAP_TILES);
    expect(big.nw).toBe(ROOF_CAP_TILES);
    expect(roofKey(big)).toBe(roofKey(roofShape(12, 9, 11, 20)));
  });
});

describe('furniture art coverage', () => {
  it('every furniture registry key has a dedicated silhouette', async () => {
    const { FURNITURE } = await import('../src/data/furniture_registry');
    const { FURNITURE_ART_KEYS } = await import('../src/view/art/furniture_art');
    const missing = [...FURNITURE.values()].map((d) => d.key).filter((k) => !FURNITURE_ART_KEYS.has(k));
    expect(missing).toEqual([]);
  }, 15000);

  it('vehicle furniture definitions are scaled up and have multi-tile frames', async () => {
    const { FURNITURE, VEHICLE_KEYS } = await import('../src/data/furniture_registry');
    const { furnitureFrame } = await import('../src/view/art/furniture_art');
    for (const key of VEHICLE_KEYS) {
      const def = [...FURNITURE.values()].find((d) => d.key === key);
      expect(def).toBeDefined();
      expect(def!.vehicle).toBe(true);
      expect(def!.outdoor).toBe(true);
      expect(def!.height).toBeGreaterThanOrEqual(32);
      const frame = furnitureFrame(def!);
      expect(frame.width).toBeGreaterThanOrEqual(120);
      expect(frame.height).toBeGreaterThanOrEqual(90);
    }
  });

  it('procedural generation spawns varied vehicle types', async () => {
    const { generateNeighborhood } = await import('../src/sim/world/proc_gen');
    const { FURNITURE } = await import('../src/data/furniture_registry');
    const vehicleFids = new Set([...FURNITURE.values()].filter((d) => d.vehicle).map((d) => d.id));
    const foundVehicleKeys = new Set<string>();
    for (const seed of [42, 43, 44]) {
      const map = generateNeighborhood(seed);
      for (let y = 0; y < 96; y++) {
        for (let x = 0; x < 96; x++) {
          const fid = map.world.get('furnitureId', x, y, 0);
          if (vehicleFids.has(fid)) foundVehicleKeys.add(FURNITURE.get(fid)!.key);
        }
      }
    }
    expect(foundVehicleKeys.size).toBeGreaterThanOrEqual(4);
  });
});

describe('character art rendering', () => {
  it('generates contexts across human and zombie looks for all layers and facings', async () => {
    const { CharacterArt, LAYERS } = await import('../src/view/art/character_art');
    const art = new CharacterArt();
    const humanLook = { build: 'HUMAN' as const, zombie: false, hair: 0, stains: 0 };
    const zombieLook = { build: 'SHAMBLER' as const, zombie: true, hair: 1, stains: 2 };
    for (const look of [humanLook, zombieLook, { ...humanLook, hair: 2 }, { ...humanLook, hair: 3 }]) {
      for (const dir of [0, 1, 5, 6, 7]) {
        for (const layer of LAYERS) {
          const ctx = art.layer(look, 'idle', 0, dir, layer);
          expect(ctx).toBeDefined();
        }
      }
    }
    expect(art.size).toBeGreaterThan(0);
    art.destroy();
  });

  it('every weapon in the item registry has a distinct graphics art mapping', async () => {
    const { ITEMS } = await import('../src/data/items_registry');
    const { weaponArtFor } = await import('../src/view/art/weapon_art');
    for (const [id, def] of ITEMS) {
      if (def.category === 'WEAPON' || def.category === 'FIREARM' || def.weapon || def.throwable) {
        const art = weaponArtFor(id);
        expect(art, `Weapon ${id} should have valid graphics art`).not.toBe('none');
      }
    }
  });

  it('generates distinct texture codes for window and door barricade planks', async () => {
    const { plankCode } = await import('../src/view/tex_codes');
    for (const edge of ['N', 'W'] as const) {
      for (let n = 1; n <= 4; n++) {
        const winCode = plankCode(edge, n, false);
        const doorCode = plankCode(edge, n, true);
        expect(winCode).not.toBe(doorCode);
        expect(plankCode(edge, n)).toBe(winCode);
      }
    }
  });
});
