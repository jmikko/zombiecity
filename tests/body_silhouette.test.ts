import { describe, it, expect } from 'vitest';
import { BodyRegionId } from '../src/core/types';
import { REGION_ORDER, createBody, inflictWound, applyBandage } from '../src/sim/entities/body_health';
import { Rng } from '../src/core/rng';
import { createActor } from '../src/sim/entities/actor';
import { createInventory } from '../src/sim/entities/inventory';
import { createCombatState } from '../src/sim/game_state';
import { REGION_METADATA, renderMannequinSvg, bestBite } from '../src/view/ui/body_silhouette';
import type { Human } from '../src/sim/game_state';

function createMockHuman(): Human {
  return {
    actor: createActor(1, 'PLAYER', { x: 0, y: 0, z: 0 }, 0.35),
    name: 'Survivor',
    body: createBody(),
    vitals: {
      endurance: 100, fatigue: 0, hunger: 0, thirst: 0, pain: 0, zombieInfection: 0,
      sickness: 0, wetness: 0, cold: 0, panic: 0, stress: 0, boredom: 0,
    },
    inventory: createInventory(),
    equipped: null,
    loadedAmmo: 0,
    action: null,
    combat: createCombatState(),
    stepAccum: 0,
    worn: {},
    inVehicleId: null,
  };
}

describe('body silhouette & mannequin view', () => {
  it('defines metadata for all 12 anatomical regions', () => {
    for (const id of REGION_ORDER) {
      const meta = REGION_METADATA[id];
      expect(meta).toBeDefined();
      expect(meta.id).toBe(id);
      expect(meta.name.length).toBeGreaterThan(0);
      expect(meta.path.startsWith('M ')).toBe(true);
      expect(meta.cx).toBeGreaterThan(0);
      expect(meta.cy).toBeGreaterThan(0);
    }
  });

  it('renders SVG with all regions and highlights selected region', () => {
    const h = createMockHuman();
    const svg = renderMannequinSvg(h.body, h, BodyRegionId.Head);

    expect(svg).toContain('<svg');
    expect(svg).toContain('</svg>');
    for (const id of REGION_ORDER) {
      expect(svg).toContain(`data-region="${id}"`);
    }
    // Head should have 'sel' class
    expect(svg).toMatch(/class="[^"]*sel[^"]*"[^>]*data-region="HEAD"/);
  });

  it('reflects wounds, bleeding, and bandages in SVG styling', () => {
    const h = createMockHuman();
    const rng = new Rng(1);
    inflictWound(h.body, BodyRegionId.ArmRight, 'LACERATION', rng);

    // Should be bleeding initially
    let svg = renderMannequinSvg(h.body, h, BodyRegionId.TorsoUpper);
    expect(svg).toContain('bleeding');
    expect(svg).toContain('🩸');

    // Bandage the wound
    applyBandage(h.body, BodyRegionId.ArmRight);
    svg = renderMannequinSvg(h.body, h, BodyRegionId.TorsoUpper);
    expect(svg).toContain('bandaged');
    expect(svg).toContain('🩹');
  });

  it('calculates best bite correctly', () => {
    expect(bestBite([])).toBe(0);
    expect(bestBite([
      { slot: 'TORSO', stack: { itemId: 'Hoodie', count: 1 }, bite: 0.1, scratch: 0.3, condition: 1 },
      { slot: 'LEGS', stack: { itemId: 'Jeans', count: 1 }, bite: 0.25, scratch: 0.4, condition: 1 },
    ])).toBe(0.25);
  });
});
