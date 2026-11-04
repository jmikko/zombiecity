import { getTimeOfDay } from '../../core/clock';
import type { SimContext } from '../context';
import { message } from '../context';
import type { GameState } from '../game_state';
import { furnitureDef } from '../../data/furniture_registry';
import type { ItemStack } from '../entities/inventory';
import { addItem } from '../entities/inventory';
import { isPowered } from './environment';
import { seasonBaseTemperature } from './seasons';
import { addMapNote } from './map_notes';
import { inRect } from './world_builder';
import { countyPlan } from './county/county_plan';
import { allContainers } from './story_stash';
import { logStory, storyOf } from './story_types';

/**
 * Early broadcasts. For days 1–3 the emergency radio and powered TVs carry a
 * schedule of news bulletins that point at real places (a relief station at
 * the school, an abandoned police station, a looted pharmacy); after that
 * only the emergency tone remains. The radio also reads tomorrow's forecast
 * from the living-world season model.
 */

export const BROADCAST_LAST_DAY = 3;

interface Bulletin {
  id: string;
  day: number;
  from: number;                // hour the bulletin starts airing
  text: string;                // {town} = the county seat
  mark?: { kinds: string[]; label: string; kit?: ItemStack[] };
}

export const BULLETINS: Bulletin[] = [
  { id: 'd1a', day: 1, from: 0, text: 'Officials urge {town} residents to stay indoors and lock their doors. Reports of violent attacks are "isolated".' },
  { id: 'd1b', day: 1, from: 12, text: 'The county has opened a relief station at the school. Water, food and first aid are being handed out — bring identification.',
    mark: { kinds: ['SCHOOL'], label: 'Relief station (broadcast)', kit: [{ itemId: 'WaterBottle', count: 4 }, { itemId: 'MRE', count: 2 }, { itemId: 'Bandage', count: 3 }] } },
  { id: 'd1c', day: 1, from: 18, text: 'Hospitals are at capacity. Do not bring bitten family members to the emergency room. Treat bleeding, keep wounds clean.' },
  { id: 'd2a', day: 2, from: 0, text: 'Looters have stripped the pharmacy at the hospital. Police advise against travel after dark.',
    mark: { kinds: ['HOSPITAL', 'CLINIC'], label: 'Pharmacy looted (broadcast)' } },
  { id: 'd2b', day: 2, from: 9, text: 'The police department is pulling officers back to the station. Residents near downtown should barricade ground-floor windows.',
    mark: { kinds: ['POLICE_STATION'], label: 'Police holdout (broadcast)', kit: [{ itemId: 'Ammo9mm', count: 15 }, { itemId: 'PoliceVest', count: 1 }] } },
  { id: 'd2c', day: 2, from: 17, text: 'Contact lost with the relief station. Volunteers report the gymnasium doors were found open.' },
  { id: 'd3a', day: 3, from: 0, text: 'Fire crews have abandoned the fire station; their trucks were seen heading for Fort Halden. Gear may have been left behind.',
    mark: { kinds: ['FIRE_STATION'], label: 'Abandoned fire station (broadcast)' } },
  { id: 'd3b', day: 3, from: 10, text: 'Power and water outages expected county-wide. Fill bathtubs and bottles now. Generators: never run them indoors.' },
  { id: 'd3c', day: 3, from: 20, text: 'This is the final scheduled broadcast. Stay quiet. Stay hidden. They follow noise. God help us all.' },
];

/** The bulletin airing now, or null once the schedule has ended. */
export function currentBulletin(state: GameState): Bulletin | null {
  const t = getTimeOfDay(state.clock);
  if (t.day > BROADCAST_LAST_DAY) return null;
  let best: Bulletin | null = null;
  for (const b of BULLETINS) if (b.day === t.day && b.from <= t.hour) best = b;
  return best;
}

function townName(state: GameState): string {
  return state.mapKind === 'county' ? countyPlan(state.seed).towns[0]?.name ?? 'town' : 'town';
}

/** Tomorrow's forecast from the season model (and today's rain). */
export function forecast(state: GameState): string {
  const day = getTimeOfDay(state.clock).day + 1;
  if (!state.env.living) return 'Forecast for tomorrow: clear and mild, around 18 °C.';
  const base = seasonBaseTemperature(day);
  const lo = Math.round(base - 6);
  const hi = Math.round(base + 6);
  const wet = Math.round(30 + (state.env.weather.rain > 0.1 ? 20 : 0));
  const sky = base < 1 ? `${wet} % chance of snow` : `${wet} % chance of showers`;
  return `Forecast for tomorrow, day ${day}: lows of ${lo} °C, highs of ${hi} °C, ${sky}${lo <= 0 ? '; frost overnight' : ''}.`;
}

/** First time a bulletin is heard: journal it, pin its place and (once) stock it. */
function hear(ctx: SimContext, b: Bulletin, text: string): void {
  const s = ctx.state;
  const story = storyOf(s);
  if (story.heard.includes(b.id)) return;
  story.heard.push(b.id);
  logStory(s, 'BROADCAST', text);
  if (!b.mark) return;
  const p = s.player.actor.pos;
  const target = s.buildings
    .filter((it) => b.mark?.kinds.includes(it.kind))
    .sort((x, y) => Math.hypot(x.rect.x0 - p.x, x.rect.y0 - p.y) - Math.hypot(y.rect.x0 - p.x, y.rect.y0 - p.y) || x.id - y.id)[0];
  if (!target) return;
  const r = target.rect;
  addMapNote(s, { x: Math.floor((r.x0 + r.x1) / 2), y: Math.floor((r.y0 + r.y1) / 2), text: b.mark.label, icon: b.mark.kit ? 'LOOT' : 'NOTE', color: '#9cc8f0' });
  if (!b.mark.kit) return;
  const c = allContainers(s).filter((it) => !it.searched && it.z === 0 && inRect(r, it.x, it.y)).sort((x, y) => x.id - y.id)[0];
  if (c) for (const it of b.mark.kit) addItem(c.items, it.itemId, it.count);
}

function play(ctx: SimContext, source: 'radio' | 'tv'): void {
  const s = ctx.state;
  const b = currentBulletin(s);
  if (!b) {
    if (source === 'radio') message(ctx, `Only the emergency tone: “This is the Emergency Alert System. Remain indoors.” ${forecast(s)}`, 'info');
    else message(ctx, 'The TV shows only static and a test card.', 'info');
    return;
  }
  const text = b.text.replace('{town}', townName(s));
  message(ctx, `${source === 'radio' ? 'Radio' : 'TV'} news: “${text}”${source === 'radio' ? ` ${forecast(s)}` : ''}`, b.mark ? 'warn' : 'info');
  hear(ctx, b, text);
}

export function attachBroadcasts(ctx: SimContext): void {
  ctx.bus.on('RADIO_LISTEN', (e) => {
    if (e.actorId === ctx.state.player.actor.id) play(ctx, 'radio');
  });
  ctx.bus.on('CONTAINER_SEARCHED', (e) => {
    const s = ctx.state;
    if (e.actorId !== s.player.actor.id) return;
    const c = s.containers.find((it) => it.id === e.containerId);
    if (!c || furnitureDef(s.world.get('furnitureId', c.x, c.y, c.z))?.key !== 'TV_STAND') return;
    if (isPowered(s, c.x + 0.5, c.y + 0.5, c.z)) play(ctx, 'tv');
  });
}
