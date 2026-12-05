// Cyberpunk Faction System (Qud-style dynamic reputation & inter-faction hostility)

export const FACTIONS = {
  player: {
    id: 'player',
    name: 'Free Runner',
    color: '#00f5ff',
    desc: 'Independent mercenary and chrome-runner.',
  },
  free_runners: {
    id: 'free_runners',
    name: 'Rust Market Guild',
    color: '#39ff14',
    initialRep: 300,
    desc: 'Ripperdocs, fixers, and tinkerers keeping the underground alive.',
  },
  scavs: {
    id: 'scavs',
    name: 'Chrome Scavs',
    color: '#ff5555',
    initialRep: -300,
    desc: 'Ruthless cyberware harvesters controlling the Neon Slums.',
  },
  syndicate: {
    id: 'syndicate',
    name: 'Neo-Syndicate',
    color: '#ff2a85',
    initialRep: -150,
    desc: 'Honor-bound cyber-ronin and high-tech Yakuza clans. Can be won over via contracts.',
  },
  omnicorp: {
    id: 'omnicorp',
    name: 'OmniCorp Security',
    color: '#33bbff',
    initialRep: -350,
    desc: 'Megacorporate military enforcing the Spire lockdown.',
  },
  rogue_ai: {
    id: 'rogue_ai',
    name: 'Rogue AI Collective',
    color: '#c45cff',
    initialRep: -250,
    desc: 'Escaped Black-ICE daemons and autonomous swarms haunting the Catacombs.',
  },
};

export function getStandingLabel(rep) {
  if (rep >= 250) return { label: 'Allied', color: '#39ff14', hostile: false };
  if (rep >= 0) return { label: 'Neutral', color: '#ffd000', hostile: false };
  if (rep >= -200) return { label: 'Wary', color: '#ff8844', hostile: true };
  return { label: 'Hostile', color: '#ff3355', hostile: true };
}

// Are two NPC factions hostile to each other? (Creates emergent Qud-style faction battles!)
export function areFactionsHostile(f1, f2, playerReps) {
  if (f1 === f2) return false;
  if (f1 === 'player') {
    if (f2 === 'free_runners') return (playerReps[f2] ?? 300) < 0;
    return (playerReps[f2] ?? -250) < 0;
  }
  if (f2 === 'player') {
    if (f1 === 'free_runners') return (playerReps[f1] ?? 300) < 0;
    return (playerReps[f1] ?? -250) < 0;
  }
  // Inter-faction rivalries
  const pairs = [
    ['scavs', 'omnicorp'],
    ['syndicate', 'omnicorp'],
    ['rogue_ai', 'omnicorp'],
    ['rogue_ai', 'scavs'],
    ['syndicate', 'scavs'],
  ];
  return pairs.some(([a, b]) => (f1 === a && f2 === b) || (f1 === b && f2 === a));
}
