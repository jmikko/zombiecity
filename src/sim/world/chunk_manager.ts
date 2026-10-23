import { SeenState, type TileCell } from '../../core/types';
import { typedToBase64, base64ToTyped } from '../../core/base64';
import type { StairRun } from './stairs';

/** Chunk dimensions: 32 x 32 tiles, 4 floor levels (z = 0..3). */
export const CHUNK_SIZE = 32;
export const CHUNK_LEVELS = 4;
const CHUNK_SHIFT = 5;
const CHUNK_MASK = CHUNK_SIZE - 1;
const CELLS = CHUNK_SIZE * CHUNK_SIZE * CHUNK_LEVELS;

/** Struct-of-arrays storage for one 32x32x4 chunk. */
export class Chunk {
  flags = new Uint32Array(CELLS);
  floorId = new Uint16Array(CELLS);
  northId = new Uint16Array(CELLS);
  westId = new Uint16Array(CELLS);
  furnitureId = new Uint16Array(CELLS);
  barricadeN = new Uint8Array(CELLS);
  barricadeW = new Uint8Array(CELLS);
  edgeHpN = new Uint8Array(CELLS);
  edgeHpW = new Uint8Array(CELLS);
  buildingId = new Uint16Array(CELLS);
  seen = new Uint8Array(CELLS);
}

export const CHUNK_FIELDS = [
  'flags', 'floorId', 'northId', 'westId', 'furnitureId',
  'barricadeN', 'barricadeW', 'edgeHpN', 'edgeHpW', 'buildingId', 'seen',
] as const;
export type ChunkField = (typeof CHUNK_FIELDS)[number];

export interface WorldData {
  chunksX: number;
  chunksY: number;
  chunks: Record<ChunkField, string>[];
  stairs: StairRun[];
}

/**
 * The tile world: a grid of chunks addressed with global tile coordinates.
 * Out-of-bounds reads return 0 (empty air); out-of-bounds writes are ignored.
 */
export class WorldGrid {
  readonly width: number;
  readonly height: number;
  readonly levels = CHUNK_LEVELS;
  readonly chunks: Chunk[];
  stairs: StairRun[] = [];

  constructor(readonly chunksX: number, readonly chunksY: number) {
    this.width = chunksX * CHUNK_SIZE;
    this.height = chunksY * CHUNK_SIZE;
    this.chunks = [];
    for (let i = 0; i < chunksX * chunksY; i++) this.chunks.push(new Chunk());
  }

  inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && y >= 0 && z >= 0 && x < this.width && y < this.height && z < this.levels;
  }

  /** Chunk containing tile (x, y); caller guarantees bounds. */
  chunkAt(x: number, y: number): Chunk {
    return this.chunks[(x >> CHUNK_SHIFT) + (y >> CHUNK_SHIFT) * this.chunksX] as Chunk;
  }

  /** Index of tile inside its chunk's arrays. */
  local(x: number, y: number, z: number): number {
    return (x & CHUNK_MASK) + ((y & CHUNK_MASK) << CHUNK_SHIFT) + z * CHUNK_SIZE * CHUNK_SIZE;
  }

  /** Dense global index (used by pathfinding and visibility sets). */
  index(x: number, y: number, z: number): number {
    return x + y * this.width + z * this.width * this.height;
  }

  get(field: ChunkField, x: number, y: number, z: number): number {
    if (!this.inBounds(x, y, z)) return 0;
    return this.chunkAt(x, y)[field][this.local(x, y, z)] as number;
  }

  set(field: ChunkField, x: number, y: number, z: number, value: number): void {
    if (!this.inBounds(x, y, z)) return;
    this.chunkAt(x, y)[field][this.local(x, y, z)] = value;
  }

  flags(x: number, y: number, z: number): number {
    return this.get('flags', x, y, z);
  }

  has(x: number, y: number, z: number, mask: number): boolean {
    return (this.flags(x, y, z) & mask) !== 0;
  }

  addFlags(x: number, y: number, z: number, mask: number): void {
    this.set('flags', x, y, z, (this.flags(x, y, z) | mask) >>> 0);
  }

  clearFlags(x: number, y: number, z: number, mask: number): void {
    this.set('flags', x, y, z, (this.flags(x, y, z) & ~mask) >>> 0);
  }

  seen(x: number, y: number, z: number): SeenState {
    return this.get('seen', x, y, z) as SeenState;
  }

  getCell(x: number, y: number, z: number): TileCell {
    return {
      floorId: this.get('floorId', x, y, z),
      northId: this.get('northId', x, y, z),
      westId: this.get('westId', x, y, z),
      furnitureId: this.get('furnitureId', x, y, z),
      flags: this.flags(x, y, z),
      barricadeNorth: this.get('barricadeN', x, y, z),
      barricadeWest: this.get('barricadeW', x, y, z),
      edgeHpNorth: this.get('edgeHpN', x, y, z),
      edgeHpWest: this.get('edgeHpW', x, y, z),
      buildingId: this.get('buildingId', x, y, z),
      seenState: this.seen(x, y, z),
    };
  }

  /** Fill a rectangle [x0,x1) x [y0,y1) at level z with a field value. */
  fill(field: ChunkField, x0: number, y0: number, x1: number, y1: number, z: number, value: number): void {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.set(field, x, y, z, value);
  }

  /** Add flags over a rectangle [x0,x1) x [y0,y1) at level z. */
  addFlagsRect(x0: number, y0: number, x1: number, y1: number, z: number, mask: number): void {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.addFlags(x, y, z, mask);
  }

  toData(): WorldData {
    return {
      chunksX: this.chunksX,
      chunksY: this.chunksY,
      chunks: this.chunks.map((c) => {
        const out = {} as Record<ChunkField, string>;
        for (const f of CHUNK_FIELDS) out[f] = typedToBase64(c[f]);
        return out;
      }),
      stairs: this.stairs.map((s) => ({ ...s })),
    };
  }

  static fromData(data: WorldData): WorldGrid {
    const w = new WorldGrid(data.chunksX, data.chunksY);
    data.chunks.forEach((encoded, i) => {
      const c = w.chunks[i] as Chunk;
      c.flags = base64ToTyped(encoded.flags, Uint32Array);
      c.floorId = base64ToTyped(encoded.floorId, Uint16Array);
      c.northId = base64ToTyped(encoded.northId, Uint16Array);
      c.westId = base64ToTyped(encoded.westId, Uint16Array);
      c.furnitureId = base64ToTyped(encoded.furnitureId, Uint16Array);
      c.barricadeN = base64ToTyped(encoded.barricadeN, Uint8Array);
      c.barricadeW = base64ToTyped(encoded.barricadeW, Uint8Array);
      c.edgeHpN = base64ToTyped(encoded.edgeHpN, Uint8Array);
      c.edgeHpW = base64ToTyped(encoded.edgeHpW, Uint8Array);
      c.buildingId = base64ToTyped(encoded.buildingId, Uint16Array);
      c.seen = base64ToTyped(encoded.seen, Uint8Array);
    });
    w.stairs = data.stairs.map((s) => ({ ...s }));
    return w;
  }
}
