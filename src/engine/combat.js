// Rebalanced PV / AV Multi-Penetration Combat Resolution Engine (Zero Dodge RNG)

export function statMod(statValue) {
  return Math.floor((statValue - 14) / 2);
}

// Exploding penetration die: 1d10 - 3 (range -2..7, explodes on 10 -> adds 1d8-2)
// Prevents low-PV Tier 1 enemies from randomly triple-penetrating armored players,
// while rewarding high-PV cyberware, STR melee, & armor shredding with reliable 2x-5x penetrations!
function rollQudPenDie(rng) {
  let total = 0;
  let roll = rng.int(1, 10);
  total += roll - 3;
  let safety = 0;
  while (roll === 10 && safety < 5) {
    safety++;
    roll = rng.int(1, 8);
    total += roll - 2;
  }
  return total;
}

/**
 * Multi-Penetration Calculation:
 * - Roll 3 exploding penetration dice + PV vs target AV.
 * - At least 1 die > AV => 1 penetration.
 * - All 3 dice > AV => bonus penetration and re-roll with PV - 3!
 * - Caps at 5x penetration so fights stay tactical instead of instant random 1-shots.
 */
export function resolvePenetrations(rng, pv, av, guaranteedCrit = false) {
  let effectivePV = pv;
  let penetrations = 0;
  let iterations = 0;

  while (iterations < 5) {
    iterations++;
    let beats = 0;
    for (let i = 0; i < 3; i++) {
      const roll = rollQudPenDie(rng) + effectivePV;
      if (roll > av) beats++;
    }
    if (beats > 0) {
      penetrations++;
    }
    if (beats === 3) {
      effectivePV -= 3;
      continue;
    }
    break;
  }

  if (guaranteedCrit) {
    penetrations = Math.min(5, Math.max(1, penetrations) + 1);
  }
  return penetrations;
}

/**
 * Resolves a single melee or ranged attack using PV/AV multi-penetration (no dodge chance!).
 * - STR powers Melee PV & flat Melee Damage
 * - TOU powers Toughness Resistance (applied on damage) & baseline firewall
 */
export function resolveAttack({
  rng,
  attacker,
  defender,
  weapon,
  isRanged = false,
  bonusPV = 0,
  bonusCritChance = 0,
  guaranteedCrit = false,
}) {
  const strStat = typeof attacker.getStat === 'function' ? attacker.getStat('STR') : (attacker.stats?.STR || 14);
  const agiStat = typeof attacker.getStat === 'function' ? attacker.getStat('AGI') : (attacker.stats?.AGI || 14);
  const strMod = statMod(strStat);
  const agiMod = statMod(agiStat);
  const rawAV = typeof defender.getAV === 'function' ? defender.getAV() : (defender.baseAV ?? 2);
  const effectiveAV = Math.max(0, rawAV);

  const isBlinded = (attacker.statuses?.blind || 0) > 0;
  const blindPVPenalty = isBlinded ? 3 : 0;
  const markedCrit = (defender.statuses?.marked || 0) > 0 ? 40 : 0;
  const markedPV = (defender.statuses?.marked || 0) > 0 ? 5 : 0;

  const d20 = rng.int(1, 20);
  const totalCritChance = bonusCritChance + markedCrit + (weapon.critBonus || 0);
  const critThreshold = Math.max(14, 20 - Math.floor(totalCritChance / 5));
  const isCrit = guaranteedCrit || d20 >= critThreshold;

  // Determine PV: melee scales with STR (or AGI for finesse/monoblades) up to weapon pvCap
  let basePV = weapon.pv || 4;
  if (!isRanged) {
    const scaleStat = weapon.finesse ? Math.max(strMod, agiMod) : strMod;
    const cap = weapon.pvCap ?? basePV + 5;
    basePV = Math.min(cap, basePV + Math.max(0, scaleStat));
  }
  const totalPV = Math.max(0, basePV + bonusPV + markedPV - blindPVPenalty);

  // Neural/ICE attacks bypass physical AV and test against light TOU neural resistance
  const defTou = typeof defender.getStat === 'function' ? defender.getStat('TOU') : (defender.stats?.TOU || 14);
  const defenseAV =
    weapon.damageType === 'neural'
      ? Math.max(1, Math.floor(defTou / 6))
      : weapon.damageType === 'vibro'
      ? Math.min(effectiveAV, totalPV) // Vibro matches armor!
      : effectiveAV;

  const penetrations = resolvePenetrations(rng, totalPV, defenseAV, isCrit);

  if (penetrations <= 0) {
    return {
      hit: true,
      crit: isCrit,
      penetrations: 0,
      damage: 0,
      glanced: true,
      damageType: weapon.damageType || 'kinetic',
      totalPV,
      targetAV: defenseAV,
    };
  }

  let totalDamage = 0;
  for (let p = 0; p < penetrations; p++) {
    totalDamage += rng.rollDice(weapon.damage || '1d6');
  }

  // STR directly empowers melee damage!
  if (!isRanged && strMod > 0) {
    totalDamage += strMod * 2;
  }

  if (weapon.bonusDamage) {
    totalDamage += rng.rollDice(weapon.bonusDamage);
  }

  if (isBlinded) {
    totalDamage = Math.max(1, Math.round(totalDamage * 0.7));
  }

  // Armor provides reliable damage soak against physical hits
  const dmgType = weapon.damageType || 'kinetic';
  if (dmgType !== 'neural' && dmgType !== 'acid') {
    const soak = Math.floor(defenseAV * 0.35);
    totalDamage = Math.max(penetrations * 2, totalDamage - soak);
  }

  // Electric bonus vs robots and augmented units
  if (dmgType === 'electric' && (defender.isRobotic || defender.hasCyberware)) {
    totalDamage = Math.round(totalDamage * 1.35);
  }

  return {
    hit: true,
    crit: isCrit,
    penetrations,
    damage: Math.max(1, totalDamage),
    damageType: dmgType,
    totalPV,
    targetAV: defenseAV,
    shredAV: weapon.shredAV || 0,
    bleedChance: weapon.bleedChance || 0,
    burnChance: weapon.burnChance || 0,
    empStunChance: weapon.empStunChance || 0,
  };
}
