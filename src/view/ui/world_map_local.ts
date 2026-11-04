import type { Simulation } from '../../sim/sim_loop';
import { CHUNK_SIZE } from '../../sim/world/chunk_manager';
import { TileFlags } from '../../core/types';
import { FloorMat } from '../../data/materials';
import type { MapNote, MapNoiseRecord } from '../../sim/world/map_notes';
import type { VehicleState } from '../../sim/entities/vehicle';
import { tOr, vehicleName } from '../../i18n';

export interface MapLandmark {
  x: number;
  y: number;
  label: string;
  color: string;
}

export const TUTORIAL_LANDMARKS: MapLandmark[] = [
  { x: 16.5, y: 16.5, label: 'map.lm.dais', color: '#f0ece2' },
  { x: 15.5, y: 14.2, label: 'map.lm.chest', color: '#e8c050' },
  { x: 25.5, y: 15.5, label: 'map.lm.shelter', color: '#88ccff' },
  { x: 25.5, y: 9.5, label: 'map.lm.farm', color: '#8fe08a' },
  { x: 16.5, y: 22, label: 'map.lm.fleet', color: '#f0a050' },
  { x: 20.5, y: 12.2, label: 'map.lm.generator', color: '#ffb347' },
  { x: 20.5, y: 17.8, label: 'map.lm.workbench', color: '#c49a45' },
];

const FLOOR_COLORS: Record<number, string> = {
  [FloorMat.GRASS]: '#2c4722',
  [FloorMat.ASH]: '#262321',
  [FloorMat.SCORCHED]: '#2a2620',
  [FloorMat.SIDEWALK]: '#6b726c',
  [FloorMat.GRAVEL]: '#544d43',
  [FloorMat.DIRT]: '#4a3826',
  [FloorMat.WOOD]: '#684d33',
  [FloorMat.ASPHALT]: '#27292c',
  [FloorMat.CARPET]: '#503535',
  [FloorMat.ROOF]: '#36383b',
};

const VEHICLE_COLORS: Record<string, string> = {
  SEDAN: '#8899aa',
  POLICE_CRUISER: '#3388ff',
  PICKUP: '#d97724',
  VAN: '#e2cf63',
  ARMY_TRUCK: '#4d693d',
};

export function paintLocalBase(canvas: HTMLCanvasElement, sim: Simulation, tilePx = 8): void {
  const w = sim.state.world;
  const widthTiles = w.chunksX * CHUNK_SIZE;
  const heightTiles = w.chunksY * CHUNK_SIZE;
  canvas.width = widthTiles * tilePx;
  canvas.height = heightTiles * tilePx;
  const g = canvas.getContext('2d') as CanvasRenderingContext2D;
  g.imageSmoothingEnabled = false;

  for (let ty = 0; ty < heightTiles; ty++) {
    for (let tx = 0; tx < widthTiles; tx++) {
      const fid = w.get('floorId', tx, ty, 0);
      const flags = w.flags(tx, ty, 0);
      const px = tx * tilePx;
      const py = ty * tilePx;

      g.fillStyle = FLOOR_COLORS[fid] ?? '#2c4722';
      if ((flags & TileFlags.INTERIOR_TILE) && fid !== FloorMat.WOOD) g.fillStyle = '#5c422c';
      g.fillRect(px, py, tilePx, tilePx);

      const furnId = w.get('furnitureId', tx, ty, 0);
      if (furnId > 0) {
        g.fillStyle = '#c49a45';
        g.fillRect(px + 2, py + 2, tilePx - 4, tilePx - 4);
      }

      if (flags & TileFlags.DOOR_NORTH) {
        g.fillStyle = '#4da6ff';
        g.fillRect(px, py, tilePx, 2);
      } else if (flags & TileFlags.WINDOW_NORTH) {
        g.fillStyle = '#a3e0ff';
        g.fillRect(px, py, tilePx, 1);
      } else if (flags & TileFlags.WALL_NORTH) {
        g.fillStyle = '#141414';
        g.fillRect(px, py, tilePx, 2);
      }

      if (flags & TileFlags.DOOR_WEST) {
        g.fillStyle = '#4da6ff';
        g.fillRect(px, py, 2, tilePx);
      } else if (flags & TileFlags.WINDOW_WEST) {
        g.fillStyle = '#a3e0ff';
        g.fillRect(px, py, 1, tilePx);
      } else if (flags & TileFlags.WALL_WEST) {
        g.fillStyle = '#141414';
        g.fillRect(px, py, 2, tilePx);
      }
    }
  }
}

export function drawLocalVehicles(
  g: CanvasRenderingContext2D,
  vehicles: VehicleState[],
  toMap: (x: number, y: number) => [number, number],
  label: (x: number, y: number, text: string, color: string, dy?: number) => void,
): void {
  for (const v of vehicles) {
    const [vx, vy] = toMap(v.x, v.y);
    const col = VEHICLE_COLORS[v.type] ?? '#999999';
    g.fillStyle = col;
    g.strokeStyle = '#000000';
    g.lineWidth = 1.5;
    g.save();
    g.translate(vx, vy);
    g.rotate(v.angle);
    g.fillRect(-5, -8, 10, 16);
    g.strokeRect(-5, -8, 10, 16);
    g.fillStyle = '#ffffff';
    g.fillRect(-3, -7, 6, 3);
    g.restore();
    label(v.x, v.y, vehicleName(v.type), col, -18);
  }
}

export function drawMapNotes(
  g: CanvasRenderingContext2D,
  notes: MapNote[],
  toMap: (x: number, y: number) => [number, number],
  label: (x: number, y: number, text: string, color: string, dy?: number) => void,
): void {
  for (const n of notes) {
    const [mx, my] = toMap(n.x, n.y);
    const col = n.color || '#f0c040';
    g.fillStyle = col;
    g.strokeStyle = '#000000';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(mx, my, 6, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(mx, my, 2, 0, Math.PI * 2);
    g.fill();
    label(n.x, n.y, tOr(`prompt.${n.text}`, n.text), col, -16);
  }
}

export function drawNoiseHistory(
  g: CanvasRenderingContext2D,
  history: MapNoiseRecord[],
  toMap: (x: number, y: number) => [number, number],
  curTick: number,
  k: number,
  scale: number,
): void {
  for (const h of history) {
    const age = curTick - h.tick;
    if (age > 60 * 30) continue;
    const alpha = Math.max(0, 1 - age / (60 * 30)) * 0.45;
    const [hx, hy] = toMap(h.x, h.y);
    g.strokeStyle = `rgba(235, 77, 75, ${alpha.toFixed(2)})`;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(hx, hy, Math.min(80, h.radius * scale * k), 0, Math.PI * 2);
    g.stroke();
  }
}
