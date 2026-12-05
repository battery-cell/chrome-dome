// Tile definitions, destructibility, hazards, and interactive props

export const TILES = {
  FLOOR: 0,
  WALL: 1,
  WALL_NEON: 2,
  DOOR_CLOSED: 3,
  DOOR_OPEN: 4,
  GLASS_WALL: 5,
  CRATE: 6,          // Destructible cover (blocks movement, transparent to LOS)
  WATER: 7,          // Conducts EMP/Electric!
  ACID: 8,           // Corrodes AV & deals acid dmg
  FIRE: 9,           // Burns actors standing in it
  LASER_GATE: 10,    // Deals thermal dmg unless cloaked or disabled by terminal
  STAIRS_DOWN: 11,
  STAIRS_UP: 12,
  TRANSIT_PAD: 13,   // World map fast travel pad
  TERMINAL: 14,      // Hackable terminal (disables lasers/turrets, yields Eddies/Bits/Intel)
  BARREL_FUEL: 15,   // Explodes in fiery radius 2 when shot or hit!
  BARREL_CRYO: 16,   // Explodes in cryo freeze/cool burst when hit!
  CHEST: 17,         // Cyber-Loot cache
  RIPPER_CHAIR: 18,  // Safe Hub: Open Ripperdoc Clinic
  SHOP_KIOSK: 19,    // Safe Hub: Open Black Market Arms Dealer
  FIXER_TERM: 20,    // Safe Hub: Open Fixer Contracts
  TINKER_BENCH: 21,  // Safe Hub: Open Tinker & Modding Bench
  TERMINAL_HACKED: 22,
  CHEST_OPEN: 23,
  RUBBLE: 24,
  STREET_GATE: 25,   // Seamless N/S/E/W city district crosswalk border
  NOODLE_BAR: 26,    // Neon Noodle Bar counter
  BUILDING_WALL: 27, // Heavy architectural building exterior facade wall
  BUILDING_FLOOR: 28,// Polished building interior lobby / suite floor
  ELEVATOR_WALL: 29, // Reinforced steel elevator shaft casing
  ELEVATOR_FLOOR: 30,// Diamond-plate elevator cab interior floor
  ELEVATOR_DOOR: 31, // Animated sliding double elevator doors
  ELEVATOR_PANEL: 32,// Wall-mounted floor selector console inside/by cab
  SECURITY_DESK: 33, // Building lobby security / reception counter
  DOOR_LOCKED: 34,   // Sealed Ripperdoc clinic blast door during street fighting
};

export const TILE_INFO = {
  [TILES.FLOOR]: { name: 'Composite Floor', walkable: true, opaque: false, cost: 1.0 },
  [TILES.WALL]: { name: 'Reinforced Bulkhead', walkable: false, opaque: true, destructible: true, hp: 30 },
  [TILES.WALL_NEON]: { name: 'Neon Conduit Wall', walkable: false, opaque: true, destructible: false },
  [TILES.DOOR_CLOSED]: { name: 'Auto-Bulkhead Door', walkable: true, opaque: true, opensOnBump: true, cost: 1.2 },
  [TILES.DOOR_OPEN]: { name: 'Open Doorway', walkable: true, opaque: false, cost: 1.0 },
  [TILES.GLASS_WALL]: { name: 'Armored Glass', walkable: false, opaque: false, destructible: true, hp: 12 },
  [TILES.CRATE]: { name: 'Cargo Cover Crate', walkable: false, opaque: false, destructible: true, hp: 14, cover: true },
  [TILES.WATER]: { name: 'Conductive Coolant Pool', walkable: true, opaque: false, cost: 1.4, conductive: true },
  [TILES.ACID]: { name: 'Corrosive Acid Leak', walkable: true, opaque: false, cost: 4.5, hazard: 'acid' },
  [TILES.FIRE]: { name: 'Burning Plasma Fire', walkable: true, opaque: false, cost: 5.0, hazard: 'fire' },
  [TILES.LASER_GATE]: { name: 'Security Laser Grid', walkable: true, opaque: false, cost: 5.5, hazard: 'laser' },
  [TILES.STAIRS_DOWN]: { name: 'City Lift — Descend Layer (>)', walkable: true, opaque: false, cost: 1.0, interact: 'down' },
  [TILES.STAIRS_UP]: { name: 'City Lift — Ascend Layer (<)', walkable: true, opaque: false, cost: 1.0, interact: 'up' },
  [TILES.TRANSIT_PAD]: { name: 'Street Mag-Signage (M)', walkable: true, opaque: false, cost: 1.0, interact: 'worldmap' },
  [TILES.STREET_GATE]: { name: 'City Crosswalk — Adjacent District', walkable: true, opaque: false, cost: 1.0, interact: 'gate' },
  [TILES.NOODLE_BAR]: { name: 'Neon Noodle Bar Counter', walkable: false, opaque: false, interact: 'noodle' },
  [TILES.TERMINAL]: { name: 'Encrypted Data Terminal (E)', walkable: false, opaque: false, interact: 'terminal' },
  [TILES.TERMINAL_HACKED]: { name: 'Breached Terminal', walkable: false, opaque: false },
  [TILES.BARREL_FUEL]: { name: 'Volatile Fuel Canister', walkable: false, opaque: false, destructible: true, explosive: 'fuel', hp: 6 },
  [TILES.BARREL_CRYO]: { name: 'Pressurized Cryo Tank', walkable: false, opaque: false, destructible: true, explosive: 'cryo', hp: 6 },
  [TILES.CHEST]: { name: 'Cyber-Loot Stash (E)', walkable: false, opaque: false, interact: 'chest' },
  [TILES.CHEST_OPEN]: { name: 'Looted Stash', walkable: true, opaque: false, cost: 1.0 },
  [TILES.RIPPER_CHAIR]: { name: 'Ripperdoc Surgical Chair (E)', walkable: false, opaque: false, interact: 'ripperdoc' },
  [TILES.SHOP_KIOSK]: { name: 'Arms Dealer & Contraband Fence (E)', walkable: false, opaque: false, interact: 'shop' },
  [TILES.FIXER_TERM]: { name: 'Fixer Mission & Bounty Board (E)', walkable: false, opaque: false, interact: 'contracts' },
  [TILES.TINKER_BENCH]: { name: 'Gunsmith & Weapon Mod Counter (E)', walkable: false, opaque: false, interact: 'shop' },
  [TILES.RUBBLE]: { name: 'Shattered Debris', walkable: true, opaque: false, cost: 1.2 },
  [TILES.BUILDING_WALL]: { name: 'Megablock Exterior Wall', walkable: false, opaque: true, destructible: false },
  [TILES.BUILDING_FLOOR]: { name: 'Building Interior Floor', walkable: true, opaque: false, cost: 1.0 },
  [TILES.ELEVATOR_WALL]: { name: 'Armored Elevator Shaft', walkable: false, opaque: true, destructible: false },
  [TILES.ELEVATOR_FLOOR]: { name: 'Elevator Cab Floor (E — Select Layer)', walkable: true, opaque: false, cost: 1.0, interact: 'elevator' },
  [TILES.ELEVATOR_DOOR]: { name: 'Sliding Elevator Doors', walkable: true, opaque: false, cost: 1.0, isElevatorDoor: true },
  [TILES.ELEVATOR_PANEL]: { name: 'Elevator Floor Selector Panel (E)', walkable: false, opaque: false, interact: 'elevator' },
  [TILES.SECURITY_DESK]: { name: 'Building Security Desk', walkable: false, opaque: false },
  [TILES.DOOR_LOCKED]: { name: 'Sealed Clinic Blast Door (Lockdown)', walkable: false, opaque: true, destructible: false, locked: true },
};

export function getTileInfo(tileId) {
  return TILE_INFO[tileId] || TILE_INFO[TILES.FLOOR];
}
