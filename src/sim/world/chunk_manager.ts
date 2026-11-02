import { SeenState, type TileCell } from '../../core/types';
import { base64ToTyped } from '../../core/base64';
import { encodeRle, decodeRle } from '../../core/rle';
import type { StairRun } from './stairs';

/** Chunk dimensions: 32 x 32 tiles, 4 floor levels (z = 0..3). */
export const CHUNK_SIZE = 32;
export const CHUNK_LEVELS = 4;
const CHUNK_SHIFT = 5;
const CHUNK_MASK = CHUNK_SIZE - 1;
export const CHUNK_CELLS = CHUNK_SIZE * CHUNK_SIZE * CHUNK_LEVELS;

/** Struct-of-arrays storage for one 32x32x4 chunk. */
export class Chunk {
  flags = new Uint32Array(CHUNK_CELLS);
  floorId = new Uint16Array(CHUNK_CELLS);
  northId = new Uint16Array(CHUNK_CELLS);
  westId = new Uint16Array(CHUNK_CELLS);
  furnitureId = new Uint16Array(CHUNK_CELLS);
  barricadeN = new Uint8Array(CHUNK_CELLS);
  barricadeW = new Uint8Array(CHUNK_CELLS);
  edgeHpN = new Uint8Array(CHUNK_CELLS);
  edgeHpW = new Uint8Array(CHUNK_CELLS);
  buildingId = new Uint16Array(CHUNK_CELLS);
  seen = new Uint8Array(CHUNK_CELLS);
}

export const CHUNK_FIELDS = [
  'flags', 'floorId', 'northId', 'westId', 'furnitureId',
  'barricadeN', 'barricadeW', 'edgeHpN', 'edgeHpW', 'buildingId', 'seen',
] as const;
export type ChunkField = (typeof CHUNK_FIELDS)[number];
export type EncodedChunk = Record<ChunkField, string>;

const CTORS: Record<ChunkField, typeof Uint8Array | typeof Uint16Array | typeof Uint32Array> = {
  flags: Uint32Array, floorId: Uint16Array, northId: Uint16Array, westId: Uint16Array, furnitureId: Uint16Array,
  barricadeN: Uint8Array, barricadeW: Uint8Array, edgeHpN: Uint8Array, edgeHpW: Uint8Array, buildingId: Uint16Array, seen: Uint8Array,
};

export interface WorldData {
  chunksX: number;
  chunksY: number;
  /** v4+: run-length encoded chunks keyed by chunk index (only chunks that exist). v1-3: dense raw arrays. */
  chunks: Record<string, EncodedChunk> | EncodedChunk[];
  encoding?: 'rle';
  stairs: StairRun[];
}

function encodeChunk(c: Chunk): EncodedChunk {
  const out = {} as EncodedChunk;
  for (const f of CHUNK_FIELDS) out[f] = encodeRle(c[f]);
  return out;
}

function decodeChunk(e: EncodedChunk): Chunk {
  const c = new Chunk();
  for (const f of CHUNK_FIELDS) (c as unknown as Record<ChunkField, unknown>)[f] = decodeRle(e[f], CTORS[f] as never, CHUNK_CELLS);
  return c;
}

function rawChunk(e: EncodedChunk): Chunk {
  const c = new Chunk();
  for (const f of CHUNK_FIELDS) (c as unknown as Record<ChunkField, unknown>)[f] = base64ToTyped(e[f], CTORS[f] as never);
  return c;
}

/**
 * The tile world: a grid of chunks addressed with global tile coordinates.
 * Chunks may be absent (not generated yet: reads return 0 = empty air) or
 * parked in compact encoded form (decoded transparently on first access).
 * Out-of-bounds reads return 0; out-of-bounds writes are ignored.
 */
export class WorldGrid {
  readonly width: number;
  readonly height: number;
  readonly levels = CHUNK_LEVELS;
  readonly chunks: (Chunk | null)[];
  stairs: StairRun[] = [];
  private stored = new Map<number, EncodedChunk>();
  private stairIndex = new Map<number, number[]>();

  /** `allocate` = create every chunk up front (small fixed maps); streamed worlds start empty. */
  constructor(readonly chunksX: number, readonly chunksY: number, allocate = true) {
    this.width = chunksX * CHUNK_SIZE;
    this.height = chunksY * CHUNK_SIZE;
    this.chunks = [];
    for (let i = 0; i < chunksX * chunksY; i++) this.chunks.push(allocate ? new Chunk() : null);
  }

  inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && y >= 0 && z >= 0 && x < this.width && y < this.height && z < this.levels;
  }

  chunkIndex(cx: number, cy: number): number {
    return cx + cy * this.chunksX;
  }

  /** Chunk containing tile (x, y), created if missing; caller guarantees bounds. */
  chunkAt(x: number, y: number): Chunk {
    const i = (x >> CHUNK_SHIFT) + (y >> CHUNK_SHIFT) * this.chunksX;
    return this.chunks[i] ?? this.restore(i) ?? (this.chunks[i] = new Chunk());
  }

  private peek(x: number, y: number): Chunk | null {
    const i = (x >> CHUNK_SHIFT) + (y >> CHUNK_SHIFT) * this.chunksX;
    const c = this.chunks[i];
    if (c) return c;
    return this.stored.size > 0 ? this.restore(i) : null;
  }

  private restore(i: number): Chunk | null {
    const e = this.stored.get(i);
    if (!e) return null;
    this.stored.delete(i);
    const c = decodeChunk(e);
    this.chunks[i] = c;
    return c;
  }

  /** Does the chunk exist (in memory or parked)? */
  hasChunk(cx: number, cy: number): boolean {
    const i = this.chunkIndex(cx, cy);
    return !!this.chunks[i] || this.stored.has(i);
  }

  /** Park a chunk in encoded form to save memory (reads bring it back). */
  unloadChunk(cx: number, cy: number): void {
    const i = this.chunkIndex(cx, cy);
    const c = this.chunks[i];
    if (!c) return;
    this.stored.set(i, encodeChunk(c));
    this.chunks[i] = null;
  }

  /** Indices of chunks currently decoded in memory. */
  loadedChunks(): number[] {
    const out: number[] = [];
    this.chunks.forEach((c, i) => { if (c) out.push(i); });
    return out;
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
    const c = this.peek(x, y);
    return c ? (c[field][this.local(x, y, z)] as number) : 0;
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

  /** Register a stair run (indexed by every chunk its tiles, entry and landing touch). */
  addStair(run: StairRun, tiles: readonly { x: number; y: number }[]): void {
    const idx = this.stairs.length;
    this.stairs.push({ ...run });
    this.indexStair(idx, tiles);
  }

  private indexStair(idx: number, tiles: readonly { x: number; y: number }[]): void {
    const keys = new Set<number>();
    for (const t of tiles) {
      if (t.x < 0 || t.y < 0 || t.x >= this.width || t.y >= this.height) continue;
      keys.add((t.x >> CHUNK_SHIFT) + (t.y >> CHUNK_SHIFT) * this.chunksX);
    }
    for (const k of keys) {
      const list = this.stairIndex.get(k);
      if (list) list.push(idx); else this.stairIndex.set(k, [idx]);
    }
  }

  /** Indices of stair runs that may touch tile (x, y) (same chunk). */
  stairsNear(x: number, y: number): readonly number[] {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return [];
    return this.stairIndex.get((x >> CHUNK_SHIFT) + (y >> CHUNK_SHIFT) * this.chunksX) ?? [];
  }

  /** Rebuild the stair index (after loading or a run burning away); `tilesOf` lists the tiles a run touches. */
  reindexStairs(tilesOf: (run: StairRun) => { x: number; y: number }[]): void {
    this.stairIndex.clear();
    this.stairs.forEach((r, i) => { if (!r.burnt) this.indexStair(i, tilesOf(r)); });
  }

  toData(): WorldData {
    const chunks: Record<string, EncodedChunk> = {};
    for (let i = 0; i < this.chunks.length; i++) {
      const c = this.chunks[i];
      const e = c ? encodeChunk(c) : this.stored.get(i);
      if (e) chunks[String(i)] = e;
    }
    return { chunksX: this.chunksX, chunksY: this.chunksY, encoding: 'rle', chunks, stairs: this.stairs.map((s) => ({ ...s })) };
  }

  /** Rebuild a world; encoded chunks stay parked until first touched. Call reindexStairs afterwards. */
  static fromData(data: WorldData): WorldGrid {
    const w = new WorldGrid(data.chunksX, data.chunksY, false);
    if (Array.isArray(data.chunks)) {
      data.chunks.forEach((e, i) => { w.chunks[i] = rawChunk(e); });
    } else {
      for (const [k, e] of Object.entries(data.chunks)) w.stored.set(Number(k), e);
    }
    w.stairs = data.stairs.map((s) => ({ ...s }));
    return w;
  }
}
