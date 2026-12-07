// Living Megacity NPCs: Daily Schedules, Specialized Ripperdocs, Specialized Gunrunners,
// Fixers, Chefs, Mechanics, Citizens & Interactive Dialogue Trees

export const TIME_PHASES = [
  { id: 'late_night', label: 'LATE NIGHT', start: 0, end: 5, tint: 'rgba(6, 10, 28, 0.34)', color: '#818cf8' },
  { id: 'dawn',       label: 'DAWN',       start: 5, end: 8, tint: 'rgba(42, 24, 38, 0.16)', color: '#fb923c' },
  { id: 'morning',    label: 'MORNING',    start: 8, end: 12, tint: 'rgba(18, 30, 42, 0.04)', color: '#38bdf8' },
  { id: 'midday',     label: 'MIDDAY',     start: 12, end: 17, tint: 'rgba(0, 0, 0, 0)', color: '#fde68a' },
  { id: 'dusk',       label: 'DUSK',       start: 17, end: 20, tint: 'rgba(48, 18, 34, 0.18)', color: '#f472b6' },
  { id: 'night',      label: 'NIGHT',      start: 20, end: 24, tint: 'rgba(6, 12, 32, 0.28)', color: '#22d3ee' },
];

export function getTimePhase(hour) {
  const h = ((hour % 24) + 24) % 24;
  return TIME_PHASES.find((p) => h >= p.start && h < p.end) || TIME_PHASES[0];
}

export function formatCityTime(totalMinutes) {
  const minsInDay = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  const hour = Math.floor(minsInDay / 60);
  const minute = minsInDay % 60;
  const day = Math.floor(totalMinutes / 1440) + 1;
  return {
    day,
    hour,
    minute,
    clockStr: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    phase: getTimePhase(hour),
  };
}

// Helper to check if an hour falls inside a possibly-wrapping [startHour, endHour) window
export function isHourInRange(hour, startHour, endHour) {
  const h = ((hour % 24) + 24) % 24;
  if (startHour === endHour) return true;
  if (startHour < endHour) return h >= startHour && h < endHour;
  return h >= startHour || h < endHour;
}

// Specialized NPC Roster across multiple city districts and vertical layers!
// Coordinates align with crafted civic sectors (1,1 L1/L2, 1,0 L1, 1,2 L1, 3,2 L1).
export const NPC_DEFINITIONS = [
  // ==========================================================
  // RUST MARKET BOULEVARD (1,1 — Layer 1 Street Level)
  // ==========================================================
  {
    id: 'doc_vex',
    name: 'Doc Vex',
    title: 'Street Ripperdoc — Mobility & Blades',
    role: 'ripperdoc',
    faction: 'free_runners',
    sprite: 'npc_doc',
    color: '#22d3ee',
    districtName: 'Rust Market Blvd',
    wx: 1, wy: 1, depth: 1,
    specialty: 'Mobility, Blades & Field Surgery',
    cyberStock: ['mantis_blades', 'gorilla_arms', 'grapple_winch', 'thruster_legs', 'lynx_paws', 'autodoc_rig', 'internal_coolant', 'cryo_dermal', 'cyberdeck_pyro'],
    openHoursText: '07:00 – 22:00',
    schedule: [
      { start: 7,  end: 13, x: 14, y: 10, activity: 'Operating Ripperdoc Clinic', open: true },
      { start: 13, end: 14, x: 27, y: 26, activity: 'Lunch break at Neon Noodle Bar', open: false },
      { start: 14, end: 22, x: 14, y: 10, activity: 'Operating Ripperdoc Clinic', open: true },
      { start: 22, end: 7,  x: 11, y: 27, activity: 'Sleeping in Clinic Back-Bunk', open: false },
    ],
    greetings: {
      open: '"Chair\'s warm and the surgical laser\'s calibrated. I specialize in Mantis Blades, Jump-Jets, Winches, and Field Auto-Docs—plus I\'ll wire any chrome you haul in."',
      closed: '"Clinic\'s shuttered for now, runner. Come catch me at the chair between 07:00 and 22:00—even a ripperdoc needs noodles and sleep."',
    },
    rumors: [
      '"Want stealth or netrunning decks? Find Dr. Kora Lin north in Neon Alley (1,0) after 18:00. She works the night shift."',
      '"Need heavy combat plates or a Spider-Rig? Butcher-9 runs a brutal trauma clinic east at Mech Hangar B (3,2)."',
      '"Take the street elevator right here in Rust Market down to Layer 2 after 20:00—The Architect deals military Sandevistans and Quantum Chrono-Tethers down in the Undercity."',
    ],
  },
  {
    id: 'kestrel_arms',
    name: 'Kestrel',
    title: 'Street Arms & Surplus Dealer',
    role: 'gunrunner',
    faction: 'free_runners',
    sprite: 'npc_vendor',
    color: '#fbbf24',
    districtName: 'Rust Market Blvd',
    wx: 1, wy: 1, depth: 1,
    specialty: 'Street Firearms, Shotguns, Meds & Cells',
    gunStock: ['street_pistol', 'sawed_off', 'micro_smg', 'flechette_shotgun', 'knuckle_dusters', 'cyber_machete', 'vibro_knife', 'shock_baton'],
    armorStock: ['street_hoodie', 'cryo_mesh_hoodie', 'coolant_cowl', 'exhaust_boots', 'synth_jacket', 'ballistic_helm', 'holo_visor', 'mag_boots'],
    modStock: ['mod_compensator', 'mod_serrated', 'mod_ablative'],
    consumableStock: ['maxdoc', 'coolant', 'ammo_pack', 'frag_grenade', 'flashbang'],
    openHoursText: '06:00 – 21:00',
    schedule: [
      { start: 6,  end: 17, x: 41, y: 10, activity: 'Running Kestrel Arms Counter', open: true },
      { start: 17, end: 18, x: 28, y: 25, activity: 'Grabbing synth-ramen', open: false },
      { start: 18, end: 21, x: 41, y: 10, activity: 'Evening Arms Shift', open: true },
      { start: 21, end: 6,  x: 45, y: 27, activity: 'Off-duty in Hab-Block East', open: false },
    ],
    greetings: {
      open: '"Best street iron on the boulevard—sidearms, micro-SMGs, flechette shotguns, and fresh MaxDocs. What are you packing?"',
      closed: '"Shutters are bolted till 06:00, choom. If you want midnight contraband, take the elevator down to Rust Undercity and talk to Null-Pointer."',
    },
    rumors: [
      '"Sable over at Holo-Strip (south of here, 1,2) stocks Smart-Pistols, EMP Carbines, and Mono-Katanas from noon till 02:00."',
      '"Garrick in Mech Hangar B (3,2) smuggles Foundry Plasma Rifles and Hydraulic Crushers straight off OmniCorp trucks."',
      '"Null-Pointer runs a midnight black-ops gun locker right beneath our feet in Rust Undercity (Layer 2) from 21:00 to 05:00—Railguns and Neural Lances."',
    ],
  },
  {
    id: 'fixer_nyx',
    name: 'Fixer Nyx',
    title: 'Sprawl Information Broker & Fixer',
    role: 'fixer',
    faction: 'free_runners',
    sprite: 'npc_fixer',
    color: '#f472b6',
    districtName: 'Rust Market Blvd',
    wx: 1, wy: 1, depth: 1,
    specialty: 'Bounty Contracts & City Intel',
    openHoursText: '10:00 – 04:00',
    schedule: [
      { start: 10, end: 19, x: 14, y: 24, activity: 'Running Fixer Booth', open: true },
      { start: 19, end: 20, x: 26, y: 26, activity: 'Meeting informants at Noodle Bar', open: true },
      { start: 20, end: 4,  x: 14, y: 24, activity: 'Night Shift Contract Desk', open: true },
      { start: 4,  end: 10, x: 10, y: 28, activity: 'Catching sleep in Backroom', open: false },
    ],
    greetings: {
      open: '"Every corridor in this megacity connects—walk any street gate or ride the elevators down to the sub-levels. Ready for paying work?"',
      closed: '"It\'s past 04:00... leave a message on the dataterm or come back after 10:00."',
    },
    rumors: [
      '"Krom-Jaw controls Chrome Bazaar Ruins (east of here, 2,1 — Layer 2). Bring EMP or armor-shred."',
      '"Titan-09 guards OmniCorp Logistics (4,2 — Layer 2). Take out that dreadnought before you push east into The Spire."',
      '"The Apex Archon waits in Apex Penthouse (6,2 — Layer 2). You\'ll want top-tier chrome from all four Ripperdocs before storming it."',
    ],
  },
  {
    id: 'mina_gunsmith',
    name: 'Mina Chen',
    title: 'Black-Market Gunsmith & Mod Dealer',
    role: 'gunrunner',
    faction: 'free_runners',
    sprite: 'npc_tinker',
    color: '#34d399',
    districtName: 'Rust Market Blvd',
    wx: 1, wy: 1, depth: 1,
    specialty: 'Weapon Mods, AP Sabot Cores & Armor Upgrades',
    gunStock: ['heavy_revolver', 'burst_rifle'],
    armorStock: [],
    modStock: ['mod_ap_sabot', 'mod_mono', 'mod_compensator', 'mod_overcharge', 'mod_thermal', 'mod_serrated', 'mod_ablative', 'mod_reflex', 'mod_cooling'],
    consumableStock: ['ammo_pack', 'coolant'],
    openHoursText: '08:00 – 21:00',
    schedule: [
      { start: 8,  end: 15, x: 41, y: 24, activity: 'Tuning Weapon Mods at Gunsmith Bay', open: true },
      { start: 15, end: 16, x: 29, y: 26, activity: 'Coffee break at Noodle Bar', open: false },
      { start: 16, end: 21, x: 41, y: 24, activity: 'Selling Weapon & Armor Mods', open: true },
      { start: 21, end: 8,  x: 44, y: 28, activity: 'Resting in Garage Loft', open: false },
    ],
    greetings: {
      open: '"Want to crack OmniCorp HQ armor? Buy an AP Sabot Core or Voltaic Capacitor right here, then drag it straight onto your weapon in Inventory [I]."',
      closed: '"Workshop\'s locked till 08:00! You can still attach any Weapon Mods you already looted right inside your Inventory [I]."',
    },
    rumors: [
      '"OmniCorp Foundry and Spire HQ guards wear AV 9–14 plating. Starter guns bounce right off—slot AP Sabot Cores or Monomolecular Edges first!"',
      '"Drag any Mod item in your 10×7 storage case directly onto an equipped gun or armor slot to bolt it on permanently."',
    ],
  },
  {
    id: 'chef_riku',
    name: 'Chef Riku',
    title: 'Neon Noodle Bar Proprietor',
    role: 'bartender',
    faction: 'free_runners',
    sprite: 'npc_chef',
    color: '#fb923c',
    districtName: 'Rust Market Blvd',
    wx: 1, wy: 1, depth: 1,
    specialty: 'Hot Synth-Ramen (Full Heal & Heat Flush)',
    openHoursText: '11:00 – 03:00',
    schedule: [
      { start: 11, end: 3,  x: 27, y: 24, activity: 'Cooking spicy synth-ramen', open: true },
      { start: 3,  end: 11, x: 24, y: 29, activity: 'Prepping broth & napping', open: false },
    ],
    greetings: {
      open: '"Sit down, sit down! 25 Eddies gets you a steaming bowl of Cryo-Chili Synth-Ramen—patches your meat, recharges your shield, and tops off your RAM!"',
      closed: '"Kitchen\'s cooling down till 11:00, friend. Smell that broth simmering?"',
    },
    rumors: [
      '"Doc Vex eats here around 13:00, Kestrel drops by at 17:00, and Fixer Nyx holds court around 19:00."',
      '"Lots of shady types take the central street elevator down to Rust Undercity once the clock hits 20:00..."',
    ],
  },
  {
    id: 'citizen_juno',
    name: 'Juno-7',
    title: 'Off-Duty Courier',
    role: 'citizen',
    faction: 'free_runners',
    sprite: 'npc_citizen',
    color: '#94a3b8',
    districtName: 'Rust Market Blvd',
    wx: 1, wy: 1, depth: 1,
    specialty: 'Street Gossip',
    openHoursText: 'Always roaming',
    schedule: [
      { start: 6,  end: 12, x: 22, y: 18, activity: 'Checking Mag-Notice boards', open: true },
      { start: 12, end: 18, x: 33, y: 18, activity: 'Window-shopping on the Boulevard', open: true },
      { start: 18, end: 23, x: 25, y: 26, activity: 'Hanging out at Neon Noodle Bar', open: true },
      { start: 23, end: 6,  x: 20, y: 29, activity: 'Crashing in public alcove', open: true },
    ],
    greetings: {
      open: '"Careful walking east out of the boulevard—Chrome Scavs own Chrome Bazaar Ruins, and they shoot first."',
      closed: '"Zzz... five more minutes..."',
    },
    rumors: [
      '"Every street gate on the North, South, East, and West edges leads straight to the next city block. No teleporter needed!"',
      '"If you\'re looking for different ripperdocs, head North to Neon Alley at night, South to Holo-Strip, East to Mech Hangar B, or ride the elevator down to Rust Undercity!"',
    ],
  },

  // ==========================================================
  // RUST UNDERCITY NIGHT-MARKET (1,1 — Layer 2 Beneath Street!)
  // ==========================================================
  {
    id: 'doc_architect',
    name: 'The Architect',
    title: 'Black-ICE Experimental Ripperdoc',
    role: 'ripperdoc',
    faction: 'free_runners',
    sprite: 'npc_doc_elite',
    color: '#c084fc',
    districtName: 'Rust Undercity (Layer 2)',
    wx: 1, wy: 1, depth: 2,
    specialty: 'Apex Spine, Quantum & Boss-Tier Chrome',
    cyberStock: ['sandevistan', 'berserk_spine', 'chrono_tether', 'cyberdeck_cascade', 'spider_rig', 'biomonitor', 'monowire_whip'],
    openHoursText: '20:00 – 06:00 (Night Market)',
    schedule: [
      { start: 20, end: 6,  x: 16, y: 14, activity: 'Running Undercity Quantum Table', open: true },
      { start: 6,  end: 20, x: 14, y: 24, activity: 'Calibrating Quantum Core (Closed)', open: false },
    ],
    greetings: {
      open: '"You found the Undercity. I only deal apex hardware: Sandevistan Mk.IV spines, Spider-Rigs, Biomonitors, and Chrono-Tether precognition loops."',
      closed: '"I only open my surgical table during the Night Market (20:00 – 06:00). Come back after dark, or wait by the conduits."',
    },
    rumors: [
      '"Null-Pointer across the hall opens his black-ops gun vault at 21:00. Best Gauss Railguns outside the Spire."',
      '"Chrono-Tether will literally rewind your own death—wire it before you challenge the Apex Archon."',
    ],
  },
  {
    id: 'null_pointer',
    name: 'Null-Pointer',
    title: 'Midnight Black-Ops Gunrunner',
    role: 'gunrunner',
    faction: 'free_runners',
    sprite: 'npc_vendor_elite',
    color: '#22d3ee',
    districtName: 'Rust Undercity (Layer 2)',
    wx: 1, wy: 1, depth: 2,
    specialty: 'Gauss Railguns, Neural Lances, Zero-Blades & Wedges',
    gunStock: ['gauss_railgun', 'singularity_lance', 'mono_whip', 'plasma_glaive', 'zero_blade'],
    armorStock: ['carbon_carapace', 'optic_shroud', 'net_crown', 'shield_belt'],
    modStock: ['mod_ap_sabot', 'mod_smart', 'mod_mono', 'mod_cooling'],
    consumableStock: ['license_wedge', 'adrenaline_shot', 'breach_charge', 'stim', 'emp_grenade', 'acid_vial', 'ammo_pack'],
    openHoursText: '21:00 – 05:00 (Night Market)',
    schedule: [
      { start: 21, end: 5,  x: 39, y: 14, activity: 'Opening Black-Ops Arms Vault', open: true },
      { start: 5,  end: 21, x: 41, y: 24, activity: 'Hiding from Corp Sweeps (Closed)', open: false },
    ],
    greetings: {
      open: '"No serial numbers, no receipts. Gauss Railguns, Black-ICE Neural Lances, Carbon Carapace, and Cyber-License Wedges—if you have the Eddies."',
      closed: '"Too much OmniCorp drone traffic upstairs right now. Vault unlocks at 21:00 sharp."',
    },
    rumors: [
      '"Every Railgun shot punches clean through walls and lines up collateral kills down narrow corridors."',
      '"Keep climbing deeper into the Undercity (Layer 3) if you want raw salvage vaults—just watch for Rogue AIs."',
    ],
  },

  // ==========================================================
  // NEON ALLEY (1,0 — North of Rust Market, Layer 1)
  // ==========================================================
  {
    id: 'doc_kora',
    name: 'Dr. Kora Lin',
    title: 'Netrunner & Stealth Ripperdoc',
    role: 'ripperdoc',
    faction: 'free_runners',
    sprite: 'npc_doc',
    color: '#34d399',
    districtName: 'Neon Alley (1,0)',
    wx: 1, wy: 0, depth: 1,
    specialty: 'Cyberdecks, Optical Cloaks, Smart-Optics & Drones',
    cyberStock: ['cyberdeck', 'cyberdeck_pyro', 'cyberdeck_emp', 'cyberdeck_cascade', 'optical_cloak', 'smart_optics', 'kestrel_recon_eye', 'drone_bay', 'internal_coolant', 'cryo_dermal'],
    openHoursText: '18:00 – 08:00 (Night Shift)',
    schedule: [
      { start: 18, end: 8,  x: 10, y: 8,  activity: 'Running Net-Clinic in Safe Alcove', open: true },
      { start: 8,  end: 18, x: 7,  y: 11, activity: 'Jacked into the Deep Net (Closed)', open: false },
    ],
    greetings: {
      open: '"Welcome to my alley clinic. Kiroshi Cyberdecks, Phase-Shift Optical Cloaks, Smart-Link Optics, and Micro-Drone Bays—pure ghost tech."',
      closed: '"I\'m deep in a subnet run during daylight hours. Come back between 18:00 and 08:00."',
    },
    rumors: [
      '"Install Smart-Link Optics with a Skippy Smart-Pistol from Sable in Holo-Strip (1,2) and you\'ll curve bullets around corners."',
      '"Watch the east end of Neon Alley—Scav rippers prowl outside my security glass."',
    ],
  },

  // ==========================================================
  // HOLO-STRIP (1,2 — South of Rust Market, Layer 1)
  // ==========================================================
  {
    id: 'sable_ballistics',
    name: 'Sable',
    title: 'Valkyrie Precision Arms Dealer',
    role: 'gunrunner',
    faction: 'free_runners',
    sprite: 'npc_vendor',
    color: '#f472b6',
    districtName: 'Holo-Strip (1,2)',
    wx: 1, wy: 2, depth: 1,
    specialty: 'Smart-Pistols, EMP Carbines, Mono-Katanas & Stealth Gear',
    gunStock: ['heavy_revolver', 'smart_pistol', 'burst_rifle', 'emp_carbine', 'monokatana', 'riot_maul', 'chain_ripper'],
    armorStock: ['radiator_trench', 'vented_cloak', 'stealth_shroud', 'optic_shroud', 'shield_belt', 'kevlar_trench', 'sprint_greaves'],
    modStock: ['mod_smart', 'mod_overcharge', 'mod_reflex'],
    consumableStock: ['adrenaline_shot', 'stim', 'flashbang', 'emp_grenade', 'maxdoc', 'ammo_pack'],
    openHoursText: '12:00 – 02:00',
    schedule: [
      { start: 12, end: 2,  x: 10, y: 8,  activity: 'Dealing Precision Arms on Holo-Strip', open: true },
      { start: 2,  end: 12, x: 7,  y: 11, activity: 'Sleeping off the neon glare (Closed)', open: false },
    ],
    greetings: {
      open: '"Precision chrome for classy killers. Smart-Pistols, Voltaic EMP Carbines, Monofilament Katanas, and Refractive Cloaks."',
      closed: '"Holo-Strip doesn\'t wake up till noon, darling. Come back between 12:00 and 02:00."',
    },
    rumors: [
      '"Neo-Syndicate ronin respect smart work—take Fixer Nyx\'s contracts and you can push their rep into Neutral."',
      '"EMP Carbines chew straight through robotic drones and OmniCorp shields."',
    ],
  },

  // ==========================================================
  // MECH HANGAR B (3,2 — Central Foundry Border, Layer 1)
  // ==========================================================
  {
    id: 'doc_butcher9',
    name: 'Butcher-9',
    title: 'Heavy Combat & Armor Ripperdoc',
    role: 'ripperdoc',
    faction: 'free_runners',
    sprite: 'npc_doc_heavy',
    color: '#fb923c',
    districtName: 'Mech Hangar B (3,2)',
    wx: 3, wy: 2, depth: 1,
    specialty: 'Shield Cores, Biomonitors, Plasma Vents & Spider-Rigs',
    cyberStock: ['reactive_shield', 'subdermal_carapace', 'biomonitor', 'titanium_bones', 'plasma_vent', 'gorilla_arms', 'berserk_spine', 'spider_rig', 'internal_coolant', 'cryo_dermal'],
    openHoursText: '10:00 – 02:00',
    schedule: [
      { start: 10, end: 2,  x: 10, y: 8,  activity: 'Welding Heavy Chrome in Hangar Bay', open: true },
      { start: 2,  end: 10, x: 7,  y: 11, activity: 'Recharging Hydraulic Limbs (Closed)', open: false },
    ],
    greetings: {
      open: '"You survived the Sewers to get out here? Good. I bolt on Subdermal Shields, Adrenal Biomonitors, Plasma Vents, and 4-arm Spider-Rigs."',
      closed: '"Hydraulic saws are cooling down till 10:00. Clear some Foundry mechs while you wait."',
    },
    rumors: [
      '"Garrick next door smuggles Foundry Plasma Rifles and Ballistic Exovests—gear up before pushing east to Titan-09 in OmniCorp Logistics (4,2)."',
      '"Thermoptic Plasma Vent makes you completely immune to fire and turns overheat into a flamethrower cone."',
    ],
  },
  {
    id: 'garrick_foundry',
    name: 'Garrick',
    title: 'Foundry Heavy Munitions Smuggler',
    role: 'gunrunner',
    faction: 'free_runners',
    sprite: 'npc_vendor',
    color: '#fbbf24',
    districtName: 'Mech Hangar B (3,2)',
    wx: 3, wy: 2, depth: 1,
    specialty: 'Plasma Rifles, Hydraulic Hammers, Heavy Armor & Explosives',
    gunStock: ['riot_shotgun', 'plasma_rifle', 'sniper_rifle', 'chem_launcher', 'thermal_axe', 'hydraulic_hammer'],
    armorStock: ['trauma_plate', 'corp_exovest', 'carbon_carapace', 'sprint_greaves'],
    modStock: ['mod_ap_sabot', 'mod_thermal', 'mod_ablative', 'mod_compensator'],
    consumableStock: ['breach_charge', 'frag_grenade', 'acid_vial', 'adrenaline_shot', 'maxdoc', 'ammo_pack', 'license_wedge'],
    openHoursText: '08:00 – 22:00',
    schedule: [
      { start: 8,  end: 22, x: 15, y: 8,  activity: 'Fence-trading Foundry Munitions', open: true },
      { start: 22, end: 8,  x: 15, y: 11, activity: 'Running night cargo drop (Closed)', open: false },
    ],
    greetings: {
      open: '"Fresh off the OmniCorp assembly line—Helios Plasma Rifles, wall-smashing Hydraulic Crushers, and Corp Ballistic Rigs."',
      closed: '"Out hauling scrap till 08:00. Come back in the morning."',
    },
    rumors: [
      '"Hydraulic Crushers can smash straight through reinforced bulkhead walls—make your own shortcuts!"',
      '"Acid Canisters strip 3 AV off Foundry mechs and bosses instantly."',
    ],
  },
];

export function getNpcScheduleEntry(npcDef, hour) {
  if (!npcDef?.schedule || npcDef.schedule.length === 0) {
    return { x: 20, y: 20, activity: 'Idle', open: true };
  }
  for (const block of npcDef.schedule) {
    if (isHourInRange(hour, block.start, block.end)) {
      return block;
    }
  }
  return npcDef.schedule[0];
}

export function getNpcById(id) {
  return NPC_DEFINITIONS.find((n) => n.id === id) || null;
}

export function getNpcsForSector(wx, wy, depth) {
  return NPC_DEFINITIONS.filter((n) => n.wx === wx && n.wy === wy && n.depth === depth);
}

// === BUILDING ENTRANCE GUARD PROFILES & PROXIMITY "BUGGER OFF" BARKS ===
export const GUARD_PROFILES = {
  hub: {
    names: ['Guard Briggs', 'Watchman Kowalski', 'Bouncer Rook', 'Sentry Hal'],
    title: 'Rust Market Lift Guard',
    factionLabel: 'Rust Market Watch',
    sprite: 'npc_guard_civic',
    color: '#38bdf8',
    bribeBase: 25,
    warningBarks: [
      'Oi! Personal space, runner—back up a step!',
      'Easy there, choom! Don\'t crowd the lift doors—bugger off!',
      'Whoa, watch the boots! Give me some elbow room, yeah?',
      'Keep moving or take the lift—quit breathing down my neck!',
    ],
    shoveBarks: [
      'I said back off, runner! Quit shoving up against me!',
      'Oi, bugger off outta my face before I toss you back to the noodle stall!',
      'Too close, choom! Step back!',
    ],
    clearedBarks: [
      'Lift\'s clear, runner. Watch yourself in the Undercity.',
      'All good, choom. Go right on in.',
    ],
    greetings: {
      calm: '"Watching the Undercity Lift House. Step inside and take the cab down to B1 Night-Market if you\'ve got business—just don\'t crowd me at the door."',
      annoyed: '"Yeah, what do you want? You were practically stepping on my boots two seconds ago. Spit it out or bugger off."',
      cleared: '"Hey, no hard feelings, runner. Lift cab\'s right through those doors—takes you down to B1 Night-Market and B2 Deep Tunnels."',
    },
    intel: [
      '"The lift inside drops straight down to B1 — The Architect and Null-Pointer open their Night-Market stalls between 20:00 and 06:00."',
      '"Keep riding down to B2 and you hit the Deep Undercity Tunnels. Unmapped salvage vaults down there, plus rogue drones."',
      '"Wait inside the cab while the doors shut—old hydraulic shaft takes a few seconds to haul you down."',
    ],
    bribeSuccess: '"Heh... alright, appreciate the synth-coffee money, runner. Go on in—I won\'t hassle you at the door."',
    intimidateSuccess: '"Whoa, alright, alright—didn\'t mean to bark at a wired-up edgerunner. Door\'s all yours."',
    intimidateFail: '"Ha! Nice chrome, rookie, now bugger off before I call Doc Vex to collect your spare parts."',
    bluffSuccess: '"Lift maintenance? Fine, go inspect the cab—just don\'t jam the doors again."',
    bluffFail: '"Sure you\'re city maintenance, and I\'m the CEO of OmniCorp. Bugger off."',
  },
  slums: {
    names: ['Scav Bouncer "Knuckles"', 'Viper Doorman', 'Block Bruiser', 'Chrome-Jaw Sentry', 'Alley Enforcer'],
    title: 'Megablock Entrance Guard',
    factionLabel: 'Tower Gang Security',
    sprite: 'npc_guard_gang',
    color: '#fb7185',
    bribeBase: 35,
    warningBarks: [
      'Oi! Bugger off, gutter-rat! Private tower!',
      'Back the hell up! You\'re way too close, choom!',
      'Piss off! Nobody goes upstairs uninvited!',
      'Step off the threshold before I peel your optics!',
      'Hey! Sod off! This block belongs to us!',
    ],
    shoveBarks: [
      'I SAID BUGGER OFF! Get outta my face!',
      'Touch my jacket again and you\'re flatlined—BACK UP!',
      'Scram, chrome-rat! Don\'t make me break your jaw!',
    ],
    clearedBarks: [
      'Yeah, yeah, go on inside. Keep your iron holstered in the lobby.',
      'You\'re cleared for the lift. Don\'t start a mess on my shift.',
    ],
    greetings: {
      calm: '"This megablock\'s locked down, street-rat. Unless you\'ve got business—or Eddies—bugger off back to the plaza."',
      annoyed: '"You deaf or just stupid?! I told you to bugger off! State your business fast."',
      cleared: '"Look, you paid your dues—head into the lobby and ride the elevator upstairs. Whatever happens on FL-02 is between you and the boys."',
    },
    intel: [
      '"Got three hostile decks above this lobby: FL-02 Security Mezzanine, FL-03 Hab-Block Gang Deck, and the FL-04 Penthouse at the top."',
      '"The main lobby lift only goes to floors you\'ve cleared—fight across a floor to the East Express Lift to unlock the next layer up."',
      '"If you\'re crazy enough to ride up, wait inside the cab till the doors open—the boys upstairs love watching the lift lights."',
    ],
    bribeSuccess: '"Now you\'re talking my language. Go on in—I\'ll even punch the override on the FL-02 laser grid for you. Don\'t tell the boss."',
    intimidateSuccess: '"Tch... alright, psycho, keep your blades sheathed. Go on through—I don\'t get paid enough to die on sidewalk duty."',
    intimidateFail: '"Pfft! You think that cheap street-chrome scares me? Bugger off before I feed you a shotgun shell!"',
    bluffSuccess: '"Supply courier? Ugh, fine—head to the lobby lift. Don\'t linger in my face."',
    bluffFail: '"Delivery? Without a gang tag? Nice try, gonk—now piss off!"',
  },
  sewers: {
    names: ['Conduit Sentry', 'Haz-Guard Vex', 'Sub-Deck Watchman', 'Valve Enforcer'],
    title: 'Conduit Station Guard',
    factionLabel: 'Sub-Level Security',
    sprite: 'npc_guard_gang',
    color: '#a3e635',
    bribeBase: 50,
    warningBarks: [
      'Step back from the hatch, drifter! Bugger off!',
      'Restricted conduit station—back away from the doors!',
      'Oi, too close! Keep your boots off the hazard line!',
      'Move along, runner. Sod off before you catch a shock-baton!',
    ],
    shoveBarks: [
      'BACK OFF! I told you to bugger off from this entrance!',
      'Out of my personal space, surface-scum!',
      'One more step and I\'m tasing your spine—scram!',
    ],
    clearedBarks: [
      'Shaft\'s unlocked for you. Watch the acid leaks on B1.',
      'Go on into the station. Don\'t fry yourself down there.',
    ],
    greetings: {
      calm: '"Bio-hazard quarantine on the sub-surface server vaults. Turn around and bugger off unless you have clearance."',
      annoyed: '"You\'re standing right in my respirator vent! Back up and tell me what you want!"',
      cleared: '"Clearance verified. Elevator cab\'s inside the lobby—takes you down to B1 Conduit Vaults, B2 Server Core, and B3 Abyssal Crypt."',
    },
    intel: [
      '"Three subterranean layers beneath this station: B1 Coolant Vaults, B2 Flooded Server Core, and B3 Abyssal Data-Crypt."',
      '"Watch the conductive water pools down there—one EMP blast arcs across the whole room."',
      '"Net-Witches and Rogue AIs nest below. Bring EMP or a Cyberdeck."',
    ],
    bribeSuccess: '"Eddies clear any quarantine, huh? Fine—head inside, and I\'ll kill the security lasers on B1 for you."',
    intimidateSuccess: '"Alright, alright! You look meaner than the bots down there. Step inside—just leave me out of it."',
    intimidateFail: '"Save the tough-guy act for the scavs. Bugger off before I call a sweep drone."',
    bluffSuccess: '"Coolant grid tech? Finally—the pumps on B1 have been screaming all night. Go right in."',
    bluffFail: '"That badge code expired three months ago. Get lost before I log your biometrics."',
  },
  foundry: {
    names: ['OmniCorp Gate-Officer', 'Foundry Sec-Trooper', 'Armored Guard Unit', 'OmniCorp Enforcer'],
    title: 'OmniCorp HQ Security Guard',
    factionLabel: 'OmniCorp Security Division',
    sprite: 'npc_guard_corp',
    color: '#fbbf24',
    bribeBase: 75,
    warningBarks: [
      'HALT, citizen! Step away from OmniCorp property—bugger off!',
      'You are violating the HQ perimeter! Back up immediately!',
      'Too close, gutter-trash! Remove yourself from this entrance!',
      'Unauthorized proximity detected. Move along or be detained!',
    ],
    shoveBarks: [
      'STEP BACK! I warned you—bugger off from OmniCorp HQ!',
      'Physical perimeter breach! Back away from the lobby doors!',
      'Back off, street-scum, before I request lethal authorization!',
    ],
    clearedBarks: [
      'Contractor pass acknowledged. Proceed to the lobby elevator.',
      'Move along to the lift, contractor. Keep your weapons concealed.',
    ],
    greetings: {
      calm: '"OmniCorp Industrial Foundry HQ. Armored perimeter—civilians are ordered to keep clear. State your clearance or bugger off."',
      annoyed: '"You are dangerously close to an armed corporate officer. Step back and state your business."',
      cleared: '"Your temporary entry is logged. Proceed through the lobby to the armored freight elevator."',
    },
    intel: [
      '"Fair warning, freelance: every trooper upstairs wears AV 9–12 ceramic plating. Street pistols bounce right off."',
      '"Three upper decks: FL-02 Assembly & Security, FL-03 Munitions Wing, and FL-04 Overseer Penthouse."',
      '"Slot AP Sabot Cores or carry Acid/EMP canisters before stepping out of that elevator on FL-02."',
    ],
    bribeSuccess: '"...Discreet. I appreciate professionalism. I\'ve disabled the FL-02 laser checkpoints and flagged you as an auditor. Move along."',
    intimidateSuccess: '"Heavy military-grade cyberware detected... Understood. I won\'t obstruct you at the lobby door—command upstairs can deal with you."',
    intimidateFail: '"Amusing. My riot armor is rated AV 11. Bugger off before I file a termination report."',
    bluffSuccess: '"Corporate Logistics Audit? Credentials check out... barely. Head to the lobby lift."',
    bluffFail: '"Spoofed OmniCorp handshake detected! Scramble out of here before I alert dispatch!"',
  },
  spire: {
    names: ['Spire Sentinel', 'Citadel Praetorian', 'Apex Gate-Guard', 'OmniCorp Elite Guard'],
    title: 'Spire Citadel Security',
    factionLabel: 'Apex Citadel Command',
    sprite: 'npc_guard_corp',
    color: '#22d3ee',
    bribeBase: 100,
    warningBarks: [
      'BACK OFF, plebeian! Trespassing on Spire grounds is a Class-A felony!',
      'You\'re breathing on titanium carapace. Bugger off immediately!',
      'Clear the Spire entrance! One more step and you leave in a bag!',
      'Perimeter violation! Sod off back to the slums, runner!',
    ],
    shoveBarks: [
      'I SAID BACK OFF! Get away from the Spire Citadel doors!',
      'Step back before I paint the marble with your chrome—BUGGER OFF!',
      'Final warning, mercenary! Clear my personal space!',
    ],
    clearedBarks: [
      'Executive clearance recognized. The Spire lift awaits inside.',
      'Pass granted. May the Archon show more mercy than I would.',
    ],
    greetings: {
      calm: '"THE SPIRE — OmniCorp Executive Citadel. Unless you carry Executive Authorization, turn around and bugger off."',
      annoyed: '"Crowding a Spire Praetorian is a bold way to end your career. Explain yourself."',
      cleared: '"You have lobby clearance. Ride the Spire Express inside—FL-02 Security Deck, FL-03 Executive Atrium, FL-04 Apex Crown."',
    },
    intel: [
      '"Spire forces carry AV 10–14 titanium plating and hard-light shields. Unprepared runners die the second the elevator doors open."',
      '"The Spire rises through FL-02 Security Deck, FL-03 Executive Atrium, and FL-04 Apex Crown Penthouse."',
      '"If you\'re here for the Apex Archon... make sure you\'ve visited all four city Ripperdocs first."',
    ],
    bribeSuccess: '"Hmph. Even Praetorians have off-ledger accounts. Lobby\'s open, and I\'ve cycled down the FL-02 laser grid. Good luck—you\'ll need it."',
    intimidateSuccess: '"...Scan confirms Apex-tier combat implants. I\'m stepping aside. Let the Security Deck handle you."',
    intimidateFail: '"Pathetic. You wouldn\'t survive ten seconds on FL-02. Bugger off while you still have lungs."',
    bluffSuccess: '"Executive Security Consultant... encrypted token verified. Proceed to the lobby elevator."',
    bluffFail: '"Black-ICE counter-intrusion flagged your spoofed token! Bugger off before I summon a gunship!"',
  },
};

export function getGuardProfile(biomeId) {
  return GUARD_PROFILES[biomeId] || GUARD_PROFILES.slums;
}
