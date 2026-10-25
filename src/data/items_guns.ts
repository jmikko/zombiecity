import type { ItemDef } from './item_types';

/**
 * Firearms, bows, crossbows, pneumatic tools, and projectile ammunition.
 */
export const GUN_ITEMS: ItemDef[] = [
  // ---- Firearms ----
  {
    id: 'MagnumRevolver', name: '.44 Magnum Revolver', category: 'FIREARM', weight: 1.8, value: 55, stackable: false,
    weapon: { kind: 'FIREARM', damage: 4.5, range: 24, arcDeg: 0, swingTime: 0.9, maxHits: 1, knockdown: 0.7, soundRadius: 110, ammoItem: 'MagnumAmmo', magazine: 6, spreadDeg: 5.0 },
    description: 'Heavy-caliber hand cannon delivering devastating single-shot stopping power at the cost of immense recoil and sound.',
  },
  {
    id: 'Snubnose22', name: 'Snubnose .22 Pistol', category: 'FIREARM', weight: 0.7, value: 25, stackable: false,
    weapon: { kind: 'FIREARM', damage: 1.1, range: 18, arcDeg: 0, swingTime: 0.3, maxHits: 1, knockdown: 0.05, soundRadius: 25, ammoItem: 'Ammo22', magazine: 6, spreadDeg: 6.5 },
    description: 'Very low sound profile and lightweight ammo, though it demands headshots to reliably down targets.',
  },
  {
    id: 'MachinePistol', name: 'Machine Pistol', category: 'FIREARM', weight: 1.6, value: 45, stackable: false,
    weapon: { kind: 'FIREARM', damage: 1.6, range: 16, arcDeg: 0, swingTime: 0.14, maxHits: 1, knockdown: 0.15, soundRadius: 85, ammoItem: 'Ammo9mm', magazine: 30, spreadDeg: 12.0, auto: true },
    description: 'Spray-and-pray secondary weapon with wild recoil and high burst DPS in panic encounters.',
  },
  {
    id: 'LeverActionRifle', name: 'Lever-Action Rifle', category: 'FIREARM', weight: 3.2, value: 65, stackable: false,
    weapon: { kind: 'FIREARM', damage: 3.2, range: 26, arcDeg: 0, swingTime: 0.85, maxHits: 1, knockdown: 0.45, soundRadius: 90, ammoItem: 'MagnumAmmo', magazine: 8, spreadDeg: 3.5 },
    description: 'Smooth, tube-fed carbine using heavy pistol rounds that bridges the gap between sidearms and hunting rifles.',
  },
  {
    id: 'MarksmanRifle', name: 'Designated Marksman Rifle', category: 'FIREARM', weight: 4.2, value: 85, stackable: false,
    weapon: { kind: 'FIREARM', damage: 3.8, range: 30, arcDeg: 0, swingTime: 0.55, maxHits: 1, knockdown: 0.5, soundRadius: 105, ammoItem: 'RifleAmmo', magazine: 20, spreadDeg: 2.0 },
    description: 'Semi-automatic long rifle firing full-power battle rounds for high precision and barrier penetration.',
  },
  {
    id: 'CombatShotgun', name: 'Combat Shotgun', category: 'FIREARM', weight: 3.8, value: 75, stackable: false,
    weapon: { kind: 'FIREARM', damage: 1.3, range: 14, arcDeg: 0, swingTime: 0.45, maxHits: 1, knockdown: 0.65, soundRadius: 125, ammoItem: 'ShotgunShells', magazine: 8, spreadDeg: 9.0, pellets: 6 },
    description: 'Semi-automatic tactical shotgun offering rapid follow-up spreads without manual pumping between shots.',
  },
  {
    id: 'SawedOffShotgun', name: 'Sawed-Off Shotgun', category: 'FIREARM', weight: 2.4, value: 35, stackable: false,
    weapon: { kind: 'FIREARM', damage: 1.4, range: 9, arcDeg: 0, swingTime: 0.5, maxHits: 1, knockdown: 0.75, soundRadius: 130, ammoItem: 'ShotgunShells', magazine: 2, spreadDeg: 16.0, pellets: 7 },
    description: 'Concealable shotgun modification with extreme close-range spread and heavy recoil, firing from the hip.',
  },
  {
    id: 'BullpupRifle', name: 'Bullpup Assault Rifle', category: 'FIREARM', weight: 3.4, value: 80, stackable: false,
    weapon: { kind: 'FIREARM', damage: 2.6, range: 26, arcDeg: 0, swingTime: 0.22, maxHits: 1, knockdown: 0.3, soundRadius: 95, ammoItem: 'RifleAmmo', magazine: 30, spreadDeg: 3.5, auto: true },
    description: 'Compact service rifle featuring high maneuverability in tight hallways with standard assault-round lethality.',
  },
  {
    id: 'LightMachineGun', name: 'Light Machine Gun', category: 'FIREARM', weight: 8.5, value: 95, stackable: false,
    weapon: { kind: 'FIREARM', damage: 3.5, range: 28, arcDeg: 0, swingTime: 0.18, maxHits: 1, knockdown: 0.6, soundRadius: 130, ammoItem: 'RifleAmmo', magazine: 100, spreadDeg: 8.0, auto: true },
    description: 'Squad automatic weapon fed by 100-round belts to lay down suppressive fire through dense zombie hordes.',
  },
  {
    id: 'FlintlockPistol', name: 'Flintlock Pistol', category: 'FIREARM', weight: 1.4, value: 30, stackable: false,
    weapon: { kind: 'FIREARM', damage: 3.5, range: 12, arcDeg: 0, swingTime: 2.0, maxHits: 1, knockdown: 0.75, soundRadius: 85, ammoItem: 'LeadBalls', magazine: 1, spreadDeg: 10.0 },
    description: 'Scavenged antique gun using black powder and lead balls; single-shot, smokes heavily, but hits with blunt lead shock.',
  },
  {
    id: 'PuntGun', name: 'Punt Gun', category: 'FIREARM', weight: 14.0, value: 70, stackable: false,
    weapon: { kind: 'FIREARM', damage: 1.8, range: 10, arcDeg: 0, swingTime: 2.5, maxHits: 1, knockdown: 0.95, soundRadius: 140, ammoItem: 'ShotgunShells', magazine: 1, spreadDeg: 22.0, pellets: 14 },
    description: 'Massive boat-mounted shotgun filled with scrap metal and lead, acting as a one-shot hallway clearer.',
  },
  // ---- Bows, Launchers & Projectile Tools ----
  {
    id: 'RiotGasGun', name: 'Riot Gas Gun', category: 'FIREARM', weight: 3.6, value: 60, stackable: false,
    weapon: { kind: 'FIREARM', damage: 1.5, range: 18, arcDeg: 0, swingTime: 1.2, maxHits: 1, knockdown: 0.95, soundRadius: 75, ammoItem: 'GasCanister', magazine: 1, spreadDeg: 6.0 },
    description: '37mm launcher loaded with crowd-dispersal canisters that stun living hostiles and disorient infected clusters.',
  },
  {
    id: 'CompoundBow', name: 'Compound Hunting Bow', category: 'FIREARM', weight: 1.8, value: 50, stackable: false,
    weapon: { kind: 'FIREARM', damage: 2.8, range: 24, arcDeg: 0, swingTime: 0.9, maxHits: 1, knockdown: 0.3, soundRadius: 3, ammoItem: 'Arrow', magazine: 1, spreadDeg: 2.0 },
    description: 'High-tension archery bow that fires silent arrows with flat trajectories and high headshot multipliers.',
  },
  {
    id: 'RecurveBow', name: 'Recurve Survival Bow', category: 'FIREARM', weight: 1.2, value: 30, stackable: false,
    weapon: { kind: 'FIREARM', damage: 2.0, range: 18, arcDeg: 0, swingTime: 1.0, maxHits: 1, knockdown: 0.2, soundRadius: 4, ammoItem: 'Arrow', magazine: 1, spreadDeg: 4.0 },
    description: 'Lightweight, craftable wooden bow useful for low-noise hunting and mid-range stealth dispatch.',
  },
  {
    id: 'Slingshot', name: 'Survival Slingshot', category: 'FIREARM', weight: 0.3, value: 15, stackable: false,
    weapon: { kind: 'FIREARM', damage: 0.6, range: 14, arcDeg: 0, swingTime: 0.7, maxHits: 1, knockdown: 0.15, soundRadius: 2, ammoItem: 'SteelBearing', magazine: 1, spreadDeg: 5.0 },
    description: 'Silent pocket launcher firing steel bearings or pebbles, ideal for picking off windows or distracting threats.',
  },
  {
    id: 'NailGun', name: 'Pneumatic Nail Gun', category: 'FIREARM', weight: 2.8, value: 40, stackable: false,
    weapon: { kind: 'FIREARM', damage: 1.1, range: 10, arcDeg: 0, swingTime: 0.25, maxHits: 1, knockdown: 0.1, soundRadius: 12, ammoItem: 'Nails', magazine: 30, spreadDeg: 7.0, auto: true },
    description: 'Construction tool modified for self-defense, driving heavy framing nails quietly at point-blank range.',
  },
  {
    id: 'FlareGun', name: 'Flare Gun', category: 'FIREARM', weight: 0.9, value: 30, stackable: false,
    weapon: { kind: 'FIREARM', damage: 2.5, range: 20, arcDeg: 0, swingTime: 1.4, maxHits: 1, knockdown: 0.5, soundRadius: 60, ammoItem: 'FlareAmmo', magazine: 1, spreadDeg: 4.0 },
    description: 'Emergency distress pistol that ignites target flesh and illuminates dark areas with lingering blinding light.',
  },
  {
    id: 'Speargun', name: 'Industrial Speargun', category: 'FIREARM', weight: 3.2, value: 50, stackable: false,
    weapon: { kind: 'FIREARM', damage: 3.6, range: 12, arcDeg: 0, swingTime: 1.5, maxHits: 1, knockdown: 0.8, soundRadius: 6, ammoItem: 'SpearDart', magazine: 1, spreadDeg: 3.0 },
    description: 'High-torque underwater hunting tool firing tethered steel darts with massive impalement force on land.',
  },
  {
    id: 'PepperGun', name: 'Tear Gas Pepper Gun', category: 'FIREARM', weight: 0.8, value: 35, stackable: false,
    weapon: { kind: 'FIREARM', damage: 0.4, range: 8, arcDeg: 0, swingTime: 0.5, maxHits: 1, knockdown: 0.9, soundRadius: 15, ammoItem: 'PepperCanister', magazine: 4, spreadDeg: 9.0 },
    description: 'Non-lethal civilian projector firing pressurized capsicum rounds to blind human raiders and stun runners.',
  },
  {
    id: 'HeavyCrossbow', name: 'Heavy Crossbow', category: 'FIREARM', weight: 4.0, value: 65, stackable: false,
    weapon: { kind: 'FIREARM', damage: 4.2, range: 25, arcDeg: 0, swingTime: 1.8, maxHits: 1, knockdown: 0.85, soundRadius: 5, ammoItem: 'CrossbowBolt', magazine: 1, spreadDeg: 1.5 },
    description: 'Crank-cocked steel crossbow delivering armor-piercing bolts capable of pinning zombies to wooden walls.',
  },
  {
    id: 'RivetGun', name: 'Industrial Rivet Gun', category: 'FIREARM', weight: 3.0, value: 45, stackable: false,
    weapon: { kind: 'FIREARM', damage: 2.2, range: 8, arcDeg: 0, swingTime: 0.35, maxHits: 1, knockdown: 0.4, soundRadius: 18, ammoItem: 'SteelRivets', magazine: 15, spreadDeg: 6.0, auto: true },
    description: 'Pneumatic fastener firing heavy steel rivets at high velocity into armor plating or skulls at point-blank range.',
  },
  {
    id: 'SuppressedPistol', name: 'Suppressed 9mm Pistol', category: 'FIREARM', weight: 1.3, value: 65, stackable: false,
    weapon: { kind: 'FIREARM', damage: 1.9, range: 20, arcDeg: 0, swingTime: 0.35, maxHits: 1, knockdown: 0.15, soundRadius: 20, ammoItem: 'Ammo9mm', magazine: 15, spreadDeg: 6.0 },
    maxCondition: 35, description: '9mm pistol fitted with an oil-filter baffle suppressor. Murmurs quietly (20 tiles) instead of ringing the neighborhood.',
  },
  {
    id: 'FlashlightShotgun', name: 'Tactical Shotgun (Mounted Light)', category: 'FIREARM', weight: 3.9, value: 75, stackable: false,
    weapon: { kind: 'FIREARM', damage: 1.3, range: 12, arcDeg: 0, swingTime: 1.0, maxHits: 1, knockdown: 0.6, soundRadius: 120, ammoItem: 'ShotgunShells', magazine: 6, spreadDeg: 10.0, pellets: 5 },
    maxCondition: 50, description: 'Pump shotgun with a heavy-duty flashlight taped beneath the barrel.',
  },
  // ---- Ammunition ----
  { id: 'MagnumAmmo', name: '.44 Magnum Rounds', category: 'AMMO', weight: 0.025, value: 2, stackable: true, description: 'Heavy magnum ammunition.' },
  { id: 'Ammo22', name: '.22 LR Rounds', category: 'AMMO', weight: 0.005, value: 0.5, stackable: true, description: 'Lightweight rimfire rounds.' },
  { id: 'GasCanister', name: '37mm Gas Canister', category: 'AMMO', weight: 0.25, value: 6, stackable: true, description: 'Dispersal canister for riot gas guns.' },
  { id: 'Arrow', name: 'Hunting Arrow', category: 'AMMO', weight: 0.04, value: 2, stackable: true, description: 'Fletched broadhead arrow.' },
  { id: 'SteelBearing', name: 'Steel Bearings', category: 'AMMO', weight: 0.02, value: 0.5, stackable: true, description: 'Dense steel ball ammunition for slingshots.' },
  { id: 'FlareAmmo', name: 'Signal Flares', category: 'AMMO', weight: 0.1, value: 3, stackable: true, description: 'Pyrotechnic distress cartridge.' },
  { id: 'SpearDart', name: 'Steel Spear Dart', category: 'AMMO', weight: 0.2, value: 4, stackable: true, description: 'Heavy barbed speargun dart.' },
  { id: 'LeadBalls', name: 'Lead Ball & Powder', category: 'AMMO', weight: 0.03, value: 1, stackable: true, description: 'Black powder and cast lead balls.' },
  { id: 'PepperCanister', name: 'Pepper Gas Cartridge', category: 'AMMO', weight: 0.08, value: 4, stackable: true, description: 'Pressurized oleoresin capsicum propellant.' },
  { id: 'CrossbowBolt', name: 'Crossbow Bolt', category: 'AMMO', weight: 0.05, value: 2.5, stackable: true, description: 'Heavy carbon-steel crossbow bolt.' },
  { id: 'SteelRivets', name: 'Steel Rivets', category: 'AMMO', weight: 0.02, value: 1, stackable: true, description: 'Heavy industrial fastener rivets.' },
];
