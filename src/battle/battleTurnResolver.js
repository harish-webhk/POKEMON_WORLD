import { canInflictStatus, isWeatherNegated } from './battleAbilityResolver.js';
import {
  STRUGGLE_FALLBACK_MOVE,
  calculateBattleDamage,
  getStatStageMultiplier,
  getTypeMultiplier,
} from './battleDamageCalculator.js';

/**
 * Deterministic turn-order resolver using priority brackets + effective Speed + seeded RNG tiebreak.
 * Switches always resolve before moves; higher move priority acts before lower priority;
 * within the same priority bracket, higher effective `spe` goes first.
 */
export function resolveTurnOrder({
  actionA,
  actionB,
  monA,
  monB,
  weather = null,
  rng = () => 0.5,
}) {
  const isSwitchA = actionA?.actionType === 'switch';
  const isSwitchB = actionB?.actionType === 'switch';
  const prioA = isSwitchA ? 6 : Number(actionA?.move?.priority ?? 0);
  const prioB = isSwitchB ? 6 : Number(actionB?.move?.priority ?? 0);
  const weatherNeg = isWeatherNegated(monA, monB);
  const speA = monA ? getEffectiveSpeed(monA, weather, weatherNeg) : 0;
  const speB = monB ? getEffectiveSpeed(monB, weather, weatherNeg) : 0;

  let firstSide = 'A';
  if (prioA !== prioB) {
    firstSide = prioA > prioB ? 'A' : 'B';
  } else if (speA !== speB) {
    firstSide = speA > speB ? 'A' : 'B';
  } else {
    firstSide = rng() < 0.5 ? 'A' : 'B';
  }

  return {
    order: firstSide === 'A' ? ['A', 'B'] : ['B', 'A'],
    firstSide,
    prioA,
    prioB,
    speA,
    speB,
    speedTie: prioA === prioB && speA === speB,
  };
}

export function getEffectiveSpeed(mon, weather, weatherNegated) {
  let spd = mon.baseBattleStats.spe * getStatStageMultiplier(mon.stages.spe);

  if (mon.status === 'paralysis') {
    spd *= 0.5;
  }

  if (!weatherNegated && weather && mon.ability?.rule?.category === 'weather_speed') {
    if (mon.ability.rule.weather === weather) {
      spd *= mon.ability.rule.multiplier;
    }
  }

  return Math.max(1, Math.floor(spd));
}

export function applyStatStages(mon, changes = {}) {
  const applied = [];
  for (const [stat, delta] of Object.entries(changes || {})) {
    if (!(stat in mon.stages) || !delta) continue;
    const prev = mon.stages[stat];
    const next = Math.max(-6, Math.min(6, prev + delta));
    if (next !== prev) {
      mon.stages[stat] = next;
      applied.push({ stat, delta: next - prev, stage: next });
    }
  }
  return applied;
}

export function triggerEntryAbilities({
  entering,
  opponent,
  state,
  emitEvent,
  recordAbilityImpact,
}) {
  if (!entering || entering.fainted) return;
  const ab = entering.ability;
  if (!ab?.supported || !ab.rule) return;

  if (ab.rule.category === 'weather') {
    if (state.weather !== ab.rule.weather) {
      state.weather = ab.rule.weather;
      state.weatherTurns = 5;
      recordAbilityImpact(entering, `${ab.displayName} summoned ${ab.rule.weather}`);
      emitEvent({
        type: 'weather_change',
        actorSide: entering.side,
        actorName: entering.displayName,
        weather: state.weather,
        message: `${entering.displayName}'s ${ab.displayName} whipped up ${state.weather}!`,
      });
    }
    return;
  }

  if (ab.rule.category === 'entry_drop' && opponent && !opponent.fainted) {
    const oppAb = opponent.ability?.rule?.category;
    if (oppAb === 'stat_drop_immune' || (ab.rule.stat === 'atk' && oppAb === 'atk_drop_immune')) {
      recordAbilityImpact(opponent, `${opponent.ability.displayName} blocked ${ab.displayName}`);
      emitEvent({
        type: 'ability',
        actorSide: opponent.side,
        actorName: opponent.displayName,
        message: `${opponent.displayName}'s ${opponent.ability.displayName} prevents its stats from being lowered!`,
      });
      return;
    }
    const changed = applyStatStages(opponent, { [ab.rule.stat]: ab.rule.stages });
    if (changed.length > 0) {
      recordAbilityImpact(entering, `${ab.displayName} lowered ${opponent.displayName}'s Attack`);
      emitEvent({
        type: 'stat_change',
        actorSide: entering.side,
        actorName: entering.displayName,
        targetSide: opponent.side,
        targetName: opponent.displayName,
        stat: ab.rule.stat,
        delta: ab.rule.stages,
        message: `${entering.displayName}'s ${ab.displayName} cut ${opponent.displayName}'s Attack!`,
      });
    }
    return;
  }

  if (ab.rule.category === 'entry_adaptive' && opponent && !opponent.fainted) {
    const boostStat =
      opponent.baseBattleStats.def < opponent.baseBattleStats.spd ? 'atk' : 'spa';
    const changed = applyStatStages(entering, { [boostStat]: 1 });
    if (changed.length > 0) {
      recordAbilityImpact(entering, `${ab.displayName} boosted ${boostStat.toUpperCase()}`);
      emitEvent({
        type: 'stat_change',
        actorSide: entering.side,
        actorName: entering.displayName,
        targetSide: entering.side,
        targetName: entering.displayName,
        stat: boostStat,
        delta: 1,
        message: `${entering.displayName}'s ${ab.displayName} raised its ${
          boostStat === 'atk' ? 'Attack' : 'Sp. Atk'
        }!`,
      });
    }
  }
}

export function chooseBattleMove({
  attacker,
  defender,
  typeMatrix,
  weather,
  weatherNegated,
  rng,
}) {
  const usable = attacker.moves.filter((m) => m.pp > 0);
  if (usable.length === 0) {
    return { ...STRUGGLE_FALLBACK_MOVE };
  }

  let bestMove = usable[0];
  let bestScore = -1;

  for (const move of usable) {
    let score = 0;

    if (move.damage_class !== 'status' && (move.power || 0) > 0) {
      const eff = getTypeMultiplier(move.type_name, defender.types, typeMatrix);
      if (eff === 0) {
        score = 0.5;
      } else {
        const stab = attacker.types.includes(move.type_name)
          ? attacker.ability?.name === 'adaptability'
            ? 2.0
            : 1.5
          : 1.0;
        const isPhys = move.damage_class === 'physical';
        const atkRatio = isPhys
          ? attacker.baseBattleStats.atk / Math.max(1, defender.baseBattleStats.def)
          : attacker.baseBattleStats.spa / Math.max(1, defender.baseBattleStats.spd);
        const acc = move.accuracy == null ? 1 : move.accuracy / 100;
        let weatherMult = 1;
        if (!weatherNegated && weather === 'rain') {
          if (move.type_name === 'water') weatherMult = 1.5;
          if (move.type_name === 'fire') weatherMult = 0.5;
        } else if (!weatherNegated && weather === 'sun') {
          if (move.type_name === 'fire') weatherMult = 1.5;
          if (move.type_name === 'water') weatherMult = 0.5;
        }
        const prioBonus = move.priority > 0 && defender.currentHp <= defender.maxHp * 0.35 ? 25 : 0;
        score = move.power * stab * eff * acc * Math.min(2.2, Math.max(0.5, atkRatio)) * weatherMult + prioBonus;
      }
    } else if (move.damage_class === 'status' && move.supportedStatusMove) {
      if (move.healFraction > 0) {
        const hpRatio = attacker.currentHp / attacker.maxHp;
        score = hpRatio <= 0.45 ? 95 : hpRatio <= 0.65 ? 40 : 0;
      } else if (move.statBoostSelf) {
        const alreadyBoosted =
          (attacker.stages.atk >= 2 && (move.statBoostSelf.atk || 0) > 0) ||
          (attacker.stages.spa >= 2 && (move.statBoostSelf.spa || 0) > 0) ||
          (attacker.stages.def >= 2 && (move.statBoostSelf.def || 0) > 0);
        score =
          !alreadyBoosted && attacker.currentHp >= attacker.maxHp * 0.55 ? 72 : 4;
      } else if (move.statusInflict) {
        const canApply = canInflictStatus(defender, move.statusInflict);
        const typeImm =
          move.statusInflict === 'paralysis' &&
          move.type_name === 'electric' &&
          getTypeMultiplier('electric', defender.types, typeMatrix) === 0;
        score = canApply && !typeImm ? 68 : 0;
      } else if (move.statDropTarget) {
        score = 22;
      }
    }

    // Slight deterministic jitter to keep near-tied moves natural
    const jitter = rng() * 3;
    if (score + jitter > bestScore) {
      bestScore = score + jitter;
      bestMove = move;
    }
  }

  return bestMove;
}

export function executeSingleAction({
  attacker,
  defender,
  move,
  state,
  typeMatrix,
  emitEvent,
  recordAbilityImpact,
}) {
  if (!attacker || attacker.fainted || !defender || defender.fainted) return;

  // 1. Pre-action status restrictions (Sleep, Freeze, Paralysis, Flinch, Confusion)
  if (attacker.flinched) {
    attacker.flinched = false;
    emitEvent({
      type: 'status_blocked',
      actorSide: attacker.side,
      actorName: attacker.displayName,
      message: `${attacker.displayName} flinched and couldn't move!`,
    });
    return;
  }

  if (attacker.status === 'sleep') {
    if (attacker.sleepTurns > 0) {
      attacker.sleepTurns -= 1;
      emitEvent({
        type: 'status_blocked',
        actorSide: attacker.side,
        actorName: attacker.displayName,
        status: 'sleep',
        message: `${attacker.displayName} is fast asleep.`,
      });
      return;
    }
    attacker.status = null;
    emitEvent({
      type: 'status_cure',
      actorSide: attacker.side,
      actorName: attacker.displayName,
      status: 'sleep',
      message: `${attacker.displayName} woke up!`,
    });
  }

  if (attacker.status === 'freeze') {
    const thaws = move.type_name === 'fire' || state.rng() < 0.2;
    if (!thaws) {
      emitEvent({
        type: 'status_blocked',
        actorSide: attacker.side,
        actorName: attacker.displayName,
        status: 'freeze',
        message: `${attacker.displayName} is frozen solid!`,
      });
      return;
    }
    attacker.status = null;
    emitEvent({
      type: 'status_cure',
      actorSide: attacker.side,
      actorName: attacker.displayName,
      status: 'freeze',
      message: `${attacker.displayName} thawed out!`,
    });
  }

  if (attacker.status === 'paralysis' && state.rng() < 0.25) {
    emitEvent({
      type: 'status_blocked',
      actorSide: attacker.side,
      actorName: attacker.displayName,
      status: 'paralysis',
      message: `${attacker.displayName} is paralyzed and can't move!`,
    });
    return;
  }

  if (attacker.confusedTurns > 0) {
    attacker.confusedTurns -= 1;
    if (attacker.confusedTurns === 0) {
      emitEvent({
        type: 'status_cure',
        actorSide: attacker.side,
        actorName: attacker.displayName,
        status: 'confusion',
        message: `${attacker.displayName} snapped out of confusion!`,
      });
    } else if (state.rng() < 0.33) {
      const selfDmg = Math.max(1, Math.floor(attacker.maxHp / 8));
      attacker.currentHp = Math.max(0, attacker.currentHp - selfDmg);
      attacker.damageTaken += selfDmg;
      emitEvent({
        type: 'status_damage',
        actorSide: attacker.side,
        actorName: attacker.displayName,
        targetSide: attacker.side,
        targetName: attacker.displayName,
        damage: selfDmg,
        status: 'confusion',
        message: `${attacker.displayName} hurt itself in its confusion! (-${selfDmg} HP)`,
      });
      if (attacker.currentHp === 0) {
        attacker.fainted = true;
        emitEvent({
          type: 'faint',
          actorSide: attacker.side,
          actorName: attacker.displayName,
          targetSide: attacker.side,
          targetName: attacker.displayName,
          message: `${attacker.displayName} fainted!`,
        });
      }
      return;
    }
  }

  // Protean / Libero type shift before move execution
  if (
    (attacker.ability?.name === 'protean' || attacker.ability?.name === 'libero') &&
    !move.isStruggle &&
    (attacker.types.length !== 1 || attacker.types[0] !== move.type_name)
  ) {
    attacker.types = [move.type_name];
    recordAbilityImpact(attacker, `${attacker.ability.displayName} shifted type to ${move.type_name}`);
    emitEvent({
      type: 'ability',
      actorSide: attacker.side,
      actorName: attacker.displayName,
      message: `${attacker.displayName}'s ${attacker.ability.displayName} transformed it into the ${move.type_name.toUpperCase()} type!`,
    });
  }

  if (!move.isFallbackMove && move.pp > 0) {
    move.pp -= 1;
  }
  attacker.movesUsedSet.add(move.display_name);

  emitEvent({
    type: 'move_use',
    actorSide: attacker.side,
    actorName: attacker.displayName,
    targetSide: defender.side,
    targetName: defender.displayName,
    moveName: move.display_name,
    moveType: move.type_name,
    damageClass: move.damage_class,
    priority: move.priority,
    isFallbackMove: Boolean(move.isFallbackMove),
    message: `${attacker.displayName} used ${move.display_name}!`,
  });

  // 2. Accuracy check
  const noGuard =
    attacker.ability?.name === 'no-guard' || defender.ability?.name === 'no-guard';
  if (!noGuard && move.accuracy != null && move.accuracy < 100) {
    let accMult = 1;
    if (attacker.ability?.name === 'compound-eyes') accMult *= 1.3;
    if (attacker.ability?.name === 'hustle' && move.damage_class === 'physical') accMult *= 0.8;
    const hitChance = Math.min(1, (move.accuracy / 100) * accMult);
    if (state.rng() > hitChance) {
      emitEvent({
        type: 'attack_miss',
        actorSide: attacker.side,
        actorName: attacker.displayName,
        targetSide: defender.side,
        targetName: defender.displayName,
        moveName: move.display_name,
        message: `${attacker.displayName}'s ${move.display_name} missed!`,
      });
      return;
    }
  }

  // 3. Status move execution
  if (move.damage_class === 'status') {
    if (!move.supportedStatusMove) {
      emitEvent({
        type: 'status_blocked',
        actorSide: attacker.side,
        actorName: attacker.displayName,
        moveName: move.display_name,
        message: `${move.display_name} failed (status effect not supported in simulator).`,
      });
      return;
    }

    if (move.healFraction > 0) {
      const healAmt = Math.max(1, Math.floor(attacker.maxHp * move.healFraction));
      const actualHeal = Math.min(attacker.maxHp - attacker.currentHp, healAmt);
      attacker.currentHp += actualHeal;
      emitEvent({
        type: 'heal',
        actorSide: attacker.side,
        actorName: attacker.displayName,
        targetSide: attacker.side,
        targetName: attacker.displayName,
        amount: actualHeal,
        message: `${attacker.displayName} restored ${actualHeal} HP!`,
      });
      return;
    }

    if (move.statBoostSelf) {
      const applied = applyStatStages(attacker, move.statBoostSelf);
      emitEvent({
        type: 'stat_change',
        actorSide: attacker.side,
        actorName: attacker.displayName,
        targetSide: attacker.side,
        targetName: attacker.displayName,
        changes: applied,
        message:
          applied.length > 0
            ? `${attacker.displayName} boosted its stats!`
            : `${attacker.displayName}'s stats won't go any higher!`,
      });
      return;
    }

    if (move.statDropTarget) {
      if (defender.ability?.rule?.category === 'stat_drop_immune') {
        emitEvent({
          type: 'ability',
          actorSide: defender.side,
          actorName: defender.displayName,
          message: `${defender.displayName}'s ${defender.ability.displayName} prevents stat drops!`,
        });
        return;
      }
      const applied = applyStatStages(defender, move.statDropTarget);
      emitEvent({
        type: 'stat_change',
        actorSide: attacker.side,
        actorName: attacker.displayName,
        targetSide: defender.side,
        targetName: defender.displayName,
        changes: applied,
        message:
          applied.length > 0
            ? `${defender.displayName}'s stats fell!`
            : `${defender.displayName}'s stats won't go any lower!`,
      });
      return;
    }

    if (move.statusInflict) {
      const electricImmune =
        move.statusInflict === 'paralysis' &&
        move.type_name === 'electric' &&
        getTypeMultiplier('electric', defender.types, typeMatrix) === 0;
      if (electricImmune || !canInflictStatus(defender, move.statusInflict)) {
        emitEvent({
          type: 'status_blocked',
          actorSide: attacker.side,
          actorName: attacker.displayName,
          targetSide: defender.side,
          targetName: defender.displayName,
          message: `It doesn't affect ${defender.displayName}...`,
        });
        return;
      }
      inflictStatusOnTarget(defender, move.statusInflict, state.rng);
      emitEvent({
        type: 'status_inflict',
        actorSide: attacker.side,
        actorName: attacker.displayName,
        targetSide: defender.side,
        targetName: defender.displayName,
        status: move.statusInflict,
        message: `${defender.displayName} was afflicted with ${move.statusInflict}!`,
      });
    }
    return;
  }

  // 4. Damaging attack execution
  const weatherNegated = isWeatherNegated(attacker, defender);
  const dmgResult = calculateBattleDamage(attacker, defender, move, {
    typeMatrix,
    weather: state.weather,
    weatherNegated,
    rng: state.rng,
  });

  for (const trig of dmgResult.abilityTriggers) {
    const mon = trig.side === attacker.side ? attacker : defender;
    recordAbilityImpact(mon, `${trig.ability} (${trig.reason})`);
  }

  if (dmgResult.immuneByAbility) {
    const abInfo = dmgResult.immuneByAbility;
    if (abInfo.type === 'absorb_heal') {
      const healAmt = Math.min(
        defender.maxHp - defender.currentHp,
        Math.max(1, Math.floor(defender.maxHp * abInfo.healFraction))
      );
      defender.currentHp += healAmt;
      emitEvent({
        type: 'attack_immune',
        actorSide: attacker.side,
        actorName: attacker.displayName,
        targetSide: defender.side,
        targetName: defender.displayName,
        moveName: move.display_name,
        message: `${defender.displayName}'s ${abInfo.abilityName} absorbed ${move.display_name} (+${healAmt} HP)!`,
      });
    } else if (abInfo.type === 'flash_fire') {
      defender.flashFireBoosted = true;
      emitEvent({
        type: 'attack_immune',
        actorSide: attacker.side,
        actorName: attacker.displayName,
        targetSide: defender.side,
        targetName: defender.displayName,
        moveName: move.display_name,
        message: `${defender.displayName}'s Flash Fire powered up its Fire moves!`,
      });
    } else if (abInfo.type === 'absorb_stat') {
      applyStatStages(defender, { [abInfo.stat]: abInfo.stages });
      emitEvent({
        type: 'attack_immune',
        actorSide: attacker.side,
        actorName: attacker.displayName,
        targetSide: defender.side,
        targetName: defender.displayName,
        moveName: move.display_name,
        message: `${defender.displayName}'s ${abInfo.abilityName} absorbed the hit and boosted ${abInfo.stat.toUpperCase()}!`,
      });
    } else {
      emitEvent({
        type: 'attack_immune',
        actorSide: attacker.side,
        actorName: attacker.displayName,
        targetSide: defender.side,
        targetName: defender.displayName,
        moveName: move.display_name,
        message: `${defender.displayName} is immune due to ${abInfo.abilityName}!`,
      });
    }
    return;
  }

  if (dmgResult.effectiveness === 0) {
    emitEvent({
      type: 'attack_immune',
      actorSide: attacker.side,
      actorName: attacker.displayName,
      targetSide: defender.side,
      targetName: defender.displayName,
      moveName: move.display_name,
      effectiveness: 0,
      message: `It doesn't affect ${defender.displayName}!`,
    });
    return;
  }

  const dealt = Math.min(defender.currentHp, dmgResult.finalDamage ?? dmgResult.damage);
  defender.currentHp = Math.max(0, defender.currentHp - dealt);
  attacker.damageDealt += dealt;
  attacker.successfulMoves = (attacker.successfulMoves || 0) + 1;
  if (dmgResult.isCrit) {
    attacker.criticalHits = (attacker.criticalHits || 0) + 1;
  }
  defender.damageTaken += dealt;

  const effText =
    dmgResult.effectiveness >= 4
      ? "It's doubly super effective!"
      : dmgResult.effectiveness >= 2
        ? "It's super effective!"
        : dmgResult.effectiveness <= 0.25
          ? "It's barely effective..."
          : dmgResult.effectiveness < 1
            ? "It's not very effective..."
            : '';

  emitEvent({
    type: 'attack_hit',
    actorSide: attacker.side,
    actorName: attacker.displayName,
    targetSide: defender.side,
    targetName: defender.displayName,
    moveName: move.display_name,
    moveType: move.type_name,
    damage: dealt,
    effectiveness: dmgResult.effectiveness,
    effectivenessLabel: dmgResult.effectivenessLabel,
    isCrit: dmgResult.isCrit,
    sturdySurvived: dmgResult.sturdySurvived,
    ohkoFlagged: Boolean(dmgResult.ohkoFlagged),
    damageBreakdown: dmgResult.breakdown || null,
    message: [
      `${move.display_name} hit ${defender.displayName} for ${dealt} dmg!`,
      dmgResult.isCrit ? 'A critical hit!' : '',
      effText,
      dmgResult.sturdySurvived ? `${defender.displayName} endured the hit with Sturdy!` : '',
    ]
      .filter(Boolean)
      .join(' '),
  });

  // Drain / Recoil / Struggle
  if (move.drainFraction > 0 && dealt > 0 && attacker.currentHp < attacker.maxHp) {
    const drained = Math.min(
      attacker.maxHp - attacker.currentHp,
      Math.max(1, Math.floor(dealt * move.drainFraction))
    );
    attacker.currentHp += drained;
    emitEvent({
      type: 'heal',
      actorSide: attacker.side,
      actorName: attacker.displayName,
      targetSide: attacker.side,
      targetName: attacker.displayName,
      amount: drained,
      message: `${attacker.displayName} drained ${drained} HP!`,
    });
  }

  if (move.isStruggle || move.recoilFraction > 0) {
    const recoil = move.isStruggle
      ? Math.max(1, Math.floor(attacker.maxHp * 0.25))
      : Math.max(1, Math.floor(dealt * move.recoilFraction));
    const appliedRecoil = Math.min(attacker.currentHp, recoil);
    attacker.currentHp = Math.max(0, attacker.currentHp - appliedRecoil);
    attacker.damageTaken += appliedRecoil;
    emitEvent({
      type: 'recoil',
      actorSide: attacker.side,
      actorName: attacker.displayName,
      targetSide: attacker.side,
      targetName: attacker.displayName,
      damage: appliedRecoil,
      message: `${attacker.displayName} was damaged by recoil (-${appliedRecoil} HP)!`,
    });
  }

  if (move.statBoostSelf && attacker.currentHp > 0) {
    const selfChanges = applyStatStages(attacker, move.statBoostSelf);
    if (selfChanges.length > 0) {
      emitEvent({
        type: 'stat_change',
        actorSide: attacker.side,
        actorName: attacker.displayName,
        targetSide: attacker.side,
        targetName: attacker.displayName,
        changes: selfChanges,
        message: `${attacker.displayName}'s stats shifted after ${move.display_name}!`,
      });
    }
  }

  // Contact ability retaliation (Rough Skin, Iron Barbs, Static, Flame Body, Poison Point)
  if (move.makesContact && attacker.currentHp > 0) {
    const defRule = defender.ability?.rule;
    if (defRule?.category === 'contact_damage') {
      const chip = Math.min(
        attacker.currentHp,
        Math.max(1, Math.floor(attacker.maxHp * defRule.fraction))
      );
      attacker.currentHp = Math.max(0, attacker.currentHp - chip);
      attacker.damageTaken += chip;
      recordAbilityImpact(defender, `${defender.ability.displayName} dealt ${chip} contact recoil`);
      emitEvent({
        type: 'recoil',
        actorSide: defender.side,
        actorName: defender.displayName,
        targetSide: attacker.side,
        targetName: attacker.displayName,
        damage: chip,
        message: `${attacker.displayName} was hurt by ${defender.displayName}'s ${defender.ability.displayName} (-${chip} HP)!`,
      });
    } else if (
      defRule?.category === 'contact_status' &&
      canInflictStatus(attacker, defRule.status) &&
      state.rng() < defRule.chance
    ) {
      inflictStatusOnTarget(attacker, defRule.status, state.rng);
      recordAbilityImpact(defender, `${defender.ability.displayName} inflicted ${defRule.status}`);
      emitEvent({
        type: 'status_inflict',
        actorSide: defender.side,
        actorName: defender.displayName,
        targetSide: attacker.side,
        targetName: attacker.displayName,
        status: defRule.status,
        message: `${defender.displayName}'s ${defender.ability.displayName} inflicted ${defRule.status} on ${attacker.displayName}!`,
      });
    }
  }

  // Secondary status / flinch if defender survived and Sheer Force / Shield Dust didn't block
  const sheerForceBlocked = attacker.ability?.name === 'sheer-force';
  const shieldDustBlocked = defender.ability?.name === 'shield-dust';
  if (defender.currentHp > 0 && !sheerForceBlocked && !shieldDustBlocked) {
    const chanceMult = attacker.ability?.name === 'serene-grace' ? 2 : 1;
    if (move.secondaryStatus && move.secondaryChance > 0) {
      const rollChance = Math.min(1, (move.secondaryChance / 100) * chanceMult);
      if (canInflictStatus(defender, move.secondaryStatus) && state.rng() < rollChance) {
        inflictStatusOnTarget(defender, move.secondaryStatus, state.rng);
        emitEvent({
          type: 'status_inflict',
          actorSide: attacker.side,
          actorName: attacker.displayName,
          targetSide: defender.side,
          targetName: defender.displayName,
          status: move.secondaryStatus,
          message: `${defender.displayName} was afflicted with ${move.secondaryStatus}!`,
        });
      }
    }
    if (move.flinchChance > 0) {
      const flinchRoll = Math.min(1, (move.flinchChance / 100) * chanceMult);
      if (state.rng() < flinchRoll) {
        defender.flinched = true;
      }
    }
  }

  // Check knockouts
  if (defender.currentHp === 0) {
    defender.fainted = true;
    attacker.kos += 1;
    emitEvent({
      type: 'faint',
      actorSide: attacker.side,
      actorName: attacker.displayName,
      targetSide: defender.side,
      targetName: defender.displayName,
      message: `${defender.displayName} fainted!`,
    });

    if (attacker.currentHp > 0 && attacker.ability?.rule?.category === 'ko_boost') {
      let targetStat = attacker.ability.rule.stat;
      if (targetStat === 'highest') {
        const pairs = [
          ['atk', attacker.baseBattleStats.atk],
          ['def', attacker.baseBattleStats.def],
          ['spa', attacker.baseBattleStats.spa],
          ['spd', attacker.baseBattleStats.spd],
          ['spe', attacker.baseBattleStats.spe],
        ].sort((a, b) => b[1] - a[1]);
        targetStat = pairs[0][0];
      }
      const changed = applyStatStages(attacker, { [targetStat]: attacker.ability.rule.stages });
      if (changed.length > 0) {
        recordAbilityImpact(attacker, `${attacker.ability.displayName} boosted ${targetStat.toUpperCase()} on KO`);
        emitEvent({
          type: 'stat_change',
          actorSide: attacker.side,
          actorName: attacker.displayName,
          targetSide: attacker.side,
          targetName: attacker.displayName,
          changes: changed,
          message: `${attacker.displayName}'s ${attacker.ability.displayName} raised its ${targetStat.toUpperCase()}!`,
        });
      }
    }
  }

  if (attacker.currentHp === 0 && !attacker.fainted) {
    attacker.fainted = true;
    emitEvent({
      type: 'faint',
      actorSide: attacker.side,
      actorName: attacker.displayName,
      targetSide: attacker.side,
      targetName: attacker.displayName,
      message: `${attacker.displayName} fainted from recoil!`,
    });
  }
}

function inflictStatusOnTarget(target, statusType, rng) {
  if (statusType === 'confusion') {
    target.confusedTurns = 2 + Math.floor(rng() * 3);
    return;
  }
  target.status = statusType;
  target.toxicCounter = statusType === 'toxic' ? 1 : 0;
  target.sleepTurns = statusType === 'sleep' ? 1 + Math.floor(rng() * 3) : 0;
}

export function applyEndOfTurnEffects({
  activeA,
  activeB,
  state,
  emitEvent,
  recordAbilityImpact,
}) {
  const activeMons = [activeA, activeB].filter((m) => m && !m.fainted);
  const weatherNegated = isWeatherNegated(activeA, activeB);

  for (const mon of activeMons) {
    mon.flinched = false;

    // Weather chip damage (Sandstorm / Hail)
    if (!weatherNegated && state.weather === 'sandstorm') {
      const immune =
        mon.types.some((t) => ['rock', 'ground', 'steel'].includes(t)) ||
        ['magic-guard', 'sand-rush', 'sand-veil', 'sand-force'].includes(mon.ability?.name);
      if (!immune && mon.currentHp > 0) {
        const chip = Math.min(mon.currentHp, Math.max(1, Math.floor(mon.maxHp / 16)));
        mon.currentHp -= chip;
        mon.damageTaken += chip;
        emitEvent({
          type: 'weather_damage',
          actorSide: mon.side,
          actorName: mon.displayName,
          targetSide: mon.side,
          targetName: mon.displayName,
          damage: chip,
          weather: 'sandstorm',
          message: `${mon.displayName} was buffeted by the sandstorm (-${chip} HP)!`,
        });
      }
    } else if (!weatherNegated && state.weather === 'hail') {
      const immune =
        mon.types.includes('ice') ||
        ['magic-guard', 'slush-rush'].includes(mon.ability?.name);
      if (!immune && mon.currentHp > 0) {
        const chip = Math.min(mon.currentHp, Math.max(1, Math.floor(mon.maxHp / 16)));
        mon.currentHp -= chip;
        mon.damageTaken += chip;
        emitEvent({
          type: 'weather_damage',
          actorSide: mon.side,
          actorName: mon.displayName,
          targetSide: mon.side,
          targetName: mon.displayName,
          damage: chip,
          weather: 'hail',
          message: `${mon.displayName} was buffeted by hail (-${chip} HP)!`,
        });
      }
    }

    if (mon.currentHp <= 0 && !mon.fainted) {
      mon.fainted = true;
      emitEvent({
        type: 'faint',
        targetSide: mon.side,
        targetName: mon.displayName,
        message: `${mon.displayName} fainted!`,
      });
      continue;
    }

    // Burn / Poison / Toxic chip damage (unless Magic Guard)
    if (mon.ability?.name !== 'magic-guard' && mon.status) {
      if (mon.status === 'burn' || mon.status === 'poison') {
        const frac = mon.status === 'burn' ? 1 / 16 : 1 / 8;
        const dmg = Math.min(mon.currentHp, Math.max(1, Math.floor(mon.maxHp * frac)));
        mon.currentHp -= dmg;
        mon.damageTaken += dmg;
        emitEvent({
          type: 'status_damage',
          targetSide: mon.side,
          targetName: mon.displayName,
          damage: dmg,
          status: mon.status,
          message: `${mon.displayName} took ${dmg} damage from ${mon.status}!`,
        });
      } else if (mon.status === 'toxic') {
        mon.toxicCounter = (mon.toxicCounter || 1) + 1;
        const dmg = Math.min(
          mon.currentHp,
          Math.max(1, Math.floor((mon.maxHp * mon.toxicCounter) / 16))
        );
        mon.currentHp -= dmg;
        mon.damageTaken += dmg;
        emitEvent({
          type: 'status_damage',
          targetSide: mon.side,
          targetName: mon.displayName,
          damage: dmg,
          status: 'toxic',
          message: `${mon.displayName} was badly hurt by poison (-${dmg} HP)!`,
        });
      }
    }

    if (mon.currentHp <= 0 && !mon.fainted) {
      mon.fainted = true;
      emitEvent({
        type: 'faint',
        targetSide: mon.side,
        targetName: mon.displayName,
        message: `${mon.displayName} fainted!`,
      });
      continue;
    }

    // Shed Skin cure check
    if (
      mon.ability?.name === 'shed-skin' &&
      mon.status &&
      state.rng() < 0.3
    ) {
      const prev = mon.status;
      mon.status = null;
      recordAbilityImpact(mon, `Shed Skin cured ${prev}`);
      emitEvent({
        type: 'status_cure',
        actorSide: mon.side,
        actorName: mon.displayName,
        status: prev,
        message: `${mon.displayName}'s Shed Skin cured its ${prev}!`,
      });
    }

    // Speed Boost end-of-turn
    if (mon.ability?.name === 'speed-boost') {
      const changed = applyStatStages(mon, { spe: 1 });
      if (changed.length > 0) {
        recordAbilityImpact(mon, 'Speed Boost raised Speed');
        emitEvent({
          type: 'stat_change',
          actorSide: mon.side,
          actorName: mon.displayName,
          targetSide: mon.side,
          targetName: mon.displayName,
          changes: changed,
          message: `${mon.displayName}'s Speed Boost raised its Speed!`,
        });
      }
    }

    // Solar Power HP cost in sun
    if (
      !weatherNegated &&
      state.weather === 'sun' &&
      mon.ability?.name === 'solar-power' &&
      mon.currentHp > 0
    ) {
      const chip = Math.min(mon.currentHp, Math.max(1, Math.floor(mon.maxHp / 8)));
      mon.currentHp -= chip;
      mon.damageTaken += chip;
      if (mon.currentHp === 0) {
        mon.fainted = true;
        emitEvent({
          type: 'faint',
          targetSide: mon.side,
          targetName: mon.displayName,
          message: `${mon.displayName} fainted from Solar Power!`,
        });
      }
    }
  }

  if (state.weather && state.weatherTurns > 0) {
    state.weatherTurns -= 1;
    if (state.weatherTurns === 0) {
      state.weather = null;
    }
  }
}
