import type { ItemDef } from './item_types';

/**
 * Blunt melee weapons, sporting gear, concussive tools, and electroshock weapons.
 */
export const BLUNT_ITEMS: ItemDef[] = [
  {
    id: 'CricketBat', name: 'Crick Crack Bat', category: 'WEAPON', weight: 2.2, value: 16, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.35, range: 1.4, arcDeg: 110, swingTime: 0.9, maxHits: 2, knockdown: 0.45, soundRadius: 8 },
    maxCondition: 65, description: 'Cricket bat carved from solid willow wood, offering wider striking surface and higher durability than a standard bat.',
  },
  {
    id: 'AluminiumBat', name: 'Aluminium Softball Bat', category: 'WEAPON', weight: 1.6, value: 18, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.2, range: 1.35, arcDeg: 100, swingTime: 0.75, maxHits: 2, knockdown: 0.35, soundRadius: 14 },
    maxCondition: 80, description: 'Lighter, faster-swinging metallic bat that produces a sharp ringing sound upon skull impact.',
  },
  {
    id: 'SpikedBat', name: 'Spiked Bat', category: 'WEAPON', weight: 2.3, value: 20, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.6, range: 1.35, arcDeg: 100, swingTime: 0.9, maxHits: 2, knockdown: 0.4, soundRadius: 8 },
    maxCondition: 50, description: 'Bat modified with driven carpenter nails or wrapped in barbed wire to add puncturing lacerations.',
  },
  {
    id: 'RiotBaton', name: 'Police Riot Baton', category: 'WEAPON', weight: 0.9, value: 22, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.05, range: 1.15, arcDeg: 80, swingTime: 0.55, maxHits: 1, knockdown: 0.45, soundRadius: 8 },
    maxCondition: 85, description: 'Expandable friction-lock steel baton that deploys instantly for quick, concussive swings.',
  },
  {
    id: 'CricketMallet', name: 'Cricket Mallet', category: 'WEAPON', weight: 1.8, value: 14, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.15, range: 1.05, arcDeg: 75, swingTime: 0.7, maxHits: 1, knockdown: 0.35, soundRadius: 8 },
    maxCondition: 60, description: 'Heavy wooden mallet used for flattening bats, repurposed into a compact blunt skull-crusher.',
  },
  {
    id: 'TrenchClub', name: 'Trench Club', category: 'WEAPON', weight: 2.0, value: 24, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.4, range: 1.15, arcDeg: 80, swingTime: 0.7, maxHits: 1, knockdown: 0.5, soundRadius: 8 },
    maxCondition: 75, description: 'Weighted wooden club studded with gear teeth or steel studs modeled after Great War trench weapons.',
  },
  {
    id: 'PickaxeHandle', name: 'Pickaxe Handle', category: 'WEAPON', weight: 1.7, value: 12, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.25, range: 1.3, arcDeg: 85, swingTime: 0.8, maxHits: 1, knockdown: 0.4, soundRadius: 8 },
    maxCondition: 100, description: 'Unmounted hickory tool handle serving as an ultra-durable, balanced two-handed wooden cudgel.',
  },
  {
    id: 'PipeWrench', name: 'Pipe Wrench (Stillson)', category: 'WEAPON', weight: 2.8, value: 18, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.3, range: 1.05, arcDeg: 75, swingTime: 0.75, maxHits: 1, knockdown: 0.35, soundRadius: 8 },
    maxCondition: 90, description: 'Heavy cast-iron plumbing tool delivering brutal crushing blows while serving as a heavy mechanical repair key.',
  },
  {
    id: 'TireIron', name: 'Tire Iron / Lug Wrench', category: 'WEAPON', weight: 1.9, value: 15, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.1, range: 1.1, arcDeg: 80, swingTime: 0.7, maxHits: 1, knockdown: 0.35, soundRadius: 8 },
    maxCondition: 85, description: 'L-shaped or cross forged-steel bar that exerts massive rotational leverage against zombie joints.',
  },
  {
    id: 'CastIronSkillet', name: 'Cast Iron Skillet', category: 'WEAPON', weight: 2.2, value: 14, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.25, range: 1.0, arcDeg: 75, swingTime: 0.75, maxHits: 1, knockdown: 0.4, soundRadius: 18 },
    maxCondition: 100, description: 'Heavy cookware that deflects incoming bites and dishes out high-impact concussions with a loud clattering ring.',
  },
  {
    id: 'RollingPin', name: 'Rolling Pin', category: 'WEAPON', weight: 0.6, value: 5, stackable: false,
    weapon: { kind: 'BLUNT', damage: 0.7, range: 0.9, arcDeg: 65, swingTime: 0.5, maxHits: 1, knockdown: 0.15, soundRadius: 7 },
    maxCondition: 30, description: 'Lightweight wooden or marble baking tool used as an emergency close-range club inside residential kitchens.',
  },
  {
    id: 'PoolCue', name: 'Pool Cue', category: 'WEAPON', weight: 0.7, value: 8, stackable: false,
    weapon: { kind: 'BLUNT', damage: 0.85, range: 1.45, arcDeg: 70, swingTime: 0.6, maxHits: 1, knockdown: 0.2, soundRadius: 8 },
    maxCondition: 20, description: 'Long-tapered wooden cue stick providing fast, light reach strikes before shattering on heavy impact.',
  },
  {
    id: 'BilliardBallSock', name: 'Billiard Ball in Sock', category: 'WEAPON', weight: 0.4, value: 6, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.1, range: 1.05, arcDeg: 70, swingTime: 0.55, maxHits: 1, knockdown: 0.3, soundRadius: 5 },
    maxCondition: 35, description: 'Improvised prison-style flail that focuses high kinetic energy into a swift, quiet concussive strike.',
  },
  {
    id: 'BoatOar', name: 'Boat Oar / Canoe Paddle', category: 'WEAPON', weight: 2.5, value: 16, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.2, range: 1.6, arcDeg: 120, swingTime: 1.05, maxHits: 3, knockdown: 0.6, soundRadius: 8 },
    maxCondition: 50, description: 'Long-reach composite or wooden paddle providing massive sweep arcs to push back multiple waterlogged corpses.',
  },
  {
    id: 'FirePoker', name: 'Fire Poker', category: 'WEAPON', weight: 1.4, value: 10, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.05, range: 1.3, arcDeg: 75, swingTime: 0.7, maxHits: 1, knockdown: 0.35, soundRadius: 8 },
    maxCondition: 80, description: 'Heavy wrought-iron rod with a pointed hook, ideal for blunt strikes and hooking zombie legs from behind fences.',
  },
  {
    id: 'WalkingCane', name: 'Metal Walking Cane', category: 'WEAPON', weight: 0.9, value: 12, stackable: false,
    weapon: { kind: 'BLUNT', damage: 0.95, range: 1.25, arcDeg: 70, swingTime: 0.6, maxHits: 1, knockdown: 0.25, soundRadius: 8 },
    maxCondition: 60, description: 'Sturdy aluminum or steel-core mobility cane that hides surprisingly fast blunt defensive capability.',
  },
  {
    id: 'WarMaul', name: 'Two-Handed War Maul', category: 'WEAPON', weight: 6.5, value: 35, stackable: false,
    weapon: { kind: 'BLUNT', damage: 3.2, range: 1.5, arcDeg: 95, swingTime: 1.55, maxHits: 3, knockdown: 0.9, soundRadius: 12 },
    maxCondition: 130, description: 'Massive industrial steel sledge built for demolition, pulverizing entire torsos at the expense of player stamina.',
  },
  {
    id: 'AnvilHammer', name: "Blacksmith's Anvil Hammer", category: 'WEAPON', weight: 2.4, value: 20, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.4, range: 0.9, arcDeg: 65, swingTime: 0.7, maxHits: 1, knockdown: 0.45, soundRadius: 10 },
    maxCondition: 180, description: 'Short, ultra-dense forging hammer with minimal reach but nearly unbreakable durability.',
  },
  {
    id: 'ClawHammer', name: 'Claw Hammer', category: 'TOOL', weight: 0.9, value: 12, stackable: false,
    weapon: { kind: 'BLUNT', damage: 0.95, range: 1.0, arcDeg: 70, swingTime: 0.58, maxHits: 1, knockdown: 0.25, soundRadius: 8 },
    maxCondition: 55, description: 'Standard carpentry hammer with a hardened steel face for crushing and curved rear claws for tearing bone.',
  },
  {
    id: 'HockeyStick', name: 'Hockey Stick', category: 'WEAPON', weight: 1.1, value: 12, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.0, range: 1.5, arcDeg: 100, swingTime: 0.8, maxHits: 2, knockdown: 0.55, soundRadius: 8 },
    maxCondition: 45, description: 'Flexible composite sports stick offering long-reach sweeps and tripping maneuvers against charging sprinters.',
  },
  {
    id: 'ExhaustPipe', name: 'Car Exhaust Pipe', category: 'WEAPON', weight: 2.0, value: 6, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.15, range: 1.25, arcDeg: 80, swingTime: 0.75, maxHits: 1, knockdown: 0.35, soundRadius: 10 },
    maxCondition: 40, description: 'Corroded steel pipe section scavenged from car undercarriages, functioning as a crude, hollow bludgeon.',
  },
  {
    id: 'ConcreteBlock', name: 'Concrete Block / Paver', category: 'WEAPON', weight: 8.0, value: 4, stackable: false,
    weapon: { kind: 'BLUNT', damage: 2.5, range: 0.9, arcDeg: 60, swingTime: 1.3, maxHits: 1, knockdown: 0.85, soundRadius: 14 },
    maxCondition: 25, description: 'Heavy architectural brick hoisted with two hands and dropped to crush prone zombies on the asphalt.',
  },
  {
    id: 'StunGun', name: 'Stun Gun / Taser', category: 'WEAPON', weight: 0.5, value: 30, stackable: false,
    weapon: { kind: 'BLUNT', damage: 0.7, range: 0.85, arcDeg: 60, swingTime: 0.5, maxHits: 1, knockdown: 0.9, soundRadius: 12 },
    maxCondition: 40, description: 'High-voltage close-contact electroshock weapon that causes instant muscular collapse in living opponents.',
  },
  {
    id: 'CattleProd', name: 'Cattle Prod', category: 'WEAPON', weight: 1.5, value: 35, stackable: false,
    weapon: { kind: 'BLUNT', damage: 0.9, range: 1.35, arcDeg: 70, swingTime: 0.65, maxHits: 1, knockdown: 0.8, soundRadius: 10 },
    maxCondition: 60, description: 'Long livestock baton with exposed metal prongs that zaps zombies, causing erratic muscle spasms and drop-outs.',
  },
  {
    id: 'Bullwhip', name: 'Whip / Bullwhip', category: 'WEAPON', weight: 1.0, value: 20, stackable: false,
    weapon: { kind: 'BLUNT', damage: 0.8, range: 2.1, arcDeg: 50, swingTime: 0.65, maxHits: 1, knockdown: 0.6, soundRadius: 24 },
    maxCondition: 50, description: 'Braided leather whip used at medium distance to entangle limbs, disarm living targets, and create loud sonic snaps.',
  },
  {
    id: 'ScaffoldingPipe', name: 'Scaffolding Pipe', category: 'WEAPON', weight: 3.5, value: 15, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.8, range: 1.55, arcDeg: 100, swingTime: 1.2, maxHits: 3, knockdown: 0.7, soundRadius: 12 },
    maxCondition: 90, description: 'Long galvanized hollow steel tube offering heavy swing momentum and wide sweeping knockdown arcs.',
  },
  {
    id: 'CarBatteryShockWhip', name: 'Car Battery Shock Whip', category: 'WEAPON', weight: 5.2, value: 28, stackable: false,
    weapon: { kind: 'BLUNT', damage: 1.4, range: 1.2, arcDeg: 75, swingTime: 0.75, maxHits: 1, knockdown: 0.75, soundRadius: 16 },
    maxCondition: 45, description: 'Jumper cables connected to an automotive lead-acid battery, shocking and blistering targets touched with the clamps.',
  },
];
