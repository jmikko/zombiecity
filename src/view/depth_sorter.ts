import type { Container } from 'pixi.js';
import { computeDepthKey, actorDepthKey, DepthLayer } from '../core/iso_math';

/**
 * Render-layer ordering for the single sorted scene container. Every sprite
 * gets a zIndex from the topological depth key so floors, thin walls,
 * furniture, actors and upper storeys interleave correctly.
 */
export const depthFloor = (x: number, y: number, z: number): number => computeDepthKey(x, y, z, DepthLayer.FLOOR);
export const depthStairs = (x: number, y: number, z: number): number => computeDepthKey(x, y, z, DepthLayer.STAIRS);
export const depthWall = (x: number, y: number, z: number, edge: 'N' | 'W'): number =>
  computeDepthKey(x, y, z, DepthLayer.WALL + (edge === 'W' ? 1 : 0));
export const depthPlanks = (x: number, y: number, z: number): number => computeDepthKey(x, y, z, DepthLayer.WALL + 5);
export const depthFurniture = (x: number, y: number, z: number): number => computeDepthKey(x, y, z, DepthLayer.FURNITURE);
export const depthCorpse = (x: number, y: number, z: number): number => computeDepthKey(Math.floor(x), Math.floor(y), z, DepthLayer.CORPSE);
export const depthActor = (x: number, y: number, level: number): number => actorDepthKey(x, y, level);

/** Configure a container for zIndex sorting (PixiJS v8 sorts lazily when dirty). */
export function makeSorted(c: Container): void {
  c.sortableChildren = true;
}
