function eventSide(event) {
  return event?.actor_side || event?.actorSide || null;
}

function eventTargetSide(event) {
  return event?.target_side || event?.targetSide || null;
}

function eventType(event) {
  return String(event?.event_type || event?.type || '').toLowerCase();
}

function eventRound(event) {
  return Number(event?.round_number ?? event?.turn ?? 0);
}

function isSelfInflictedEvent(event) {
  const type = eventType(event);
  if (type === 'recoil' || type === 'status_tick' || type === 'weather_tick') return true;
  const actor = eventSide(event);
  const target = eventTargetSide(event);
  return Boolean(actor && target && actor === target);
}

/**
 * Determine which side earned credit for a faint event.
 * Never awards KO points to the side whose own Pokémon fainted.
 */
function resolveKoCreditSide(event) {
  const actor = eventSide(event);
  const target = eventTargetSide(event);
  if (target && ['A', 'B'].includes(target)) {
    return target === 'A' ? 'B' : 'A';
  }
  if (actor && ['A', 'B'].includes(actor)) {
    return actor;
  }
  return null;
}

/**
 * Calculate live combat points synchronized with actual slot HP deltas, KOs, and opponent fainted counts.
 * Backward compatible: `calculateCombatPoints(slots, events)` or `calculateCombatPoints(slots, events, { opponentSlots, side })`.
 */
export function calculateCombatPoints(slots = [], events = [], options = {}) {
  const { opponentSlots = null, side = null } = options || {};
  const slotDamage = slots.reduce((sum, slot) => sum + Number(slot?.damage_dealt || 0), 0);
  const slotKos = slots.reduce((sum, slot) => sum + Number(slot?.kos || 0), 0);
  const criticalHits = slots.reduce((sum, slot) => sum + Number(slot?.critical_hits || 0), 0);
  const successfulMoves = slots.reduce((sum, slot) => sum + Number(slot?.successful_moves || 0), 0);

  // Reconcile KOs against actual opponent fainted count (so Remaining/Fainted and KOs never disagree)
  const oppFaintedCount = Array.isArray(opponentSlots)
    ? opponentSlots.filter((s) => s?.fainted || Number(s?.current_hp ?? 0) <= 0).length
    : null;
  const kos = oppFaintedCount != null ? Math.max(slotKos, oppFaintedCount) : slotKos;

  // Exclude self-recoil / weather / status ticks from offensive event damage
  const offensiveEvents = (events || []).filter((event) => {
    if (isSelfInflictedEvent(event)) return false;
    if (side && eventSide(event) !== side) return false;
    return Number(event?.damage || 0) > 0;
  });
  const eventDamage = offensiveEvents.reduce((sum, event) => sum + Number(event.damage), 0);

  // Reconcile damage against actual opponent HP lost when opponentSlots are supplied
  const oppHpLost = Array.isArray(opponentSlots)
    ? opponentSlots.reduce(
        (sum, s) => sum + Math.max(0, Number(s?.max_hp || 0) - Number(s?.current_hp ?? s?.max_hp ?? 0)),
        0
      )
    : 0;
  const damage = Math.max(slotDamage, side ? eventDamage : 0, oppHpLost > 0 && slotDamage === 0 ? oppHpLost : 0);

  const rawPoints = kos * 3 + Math.floor(damage / 50) + criticalHits * 0.5 + successfulMoves * 0.25;
  const points = Math.round(rawPoints * 100) / 100;

  return {
    points,
    damage,
    eventDamage,
    kos,
    criticalHits,
    successfulMoves,
  };
}

/**
 * Per-round Combat Points ledger synchronized with offensive damage and KO attribution.
 * Self-recoil, burn/poison ticks, and weather chips never grant points to the hurt side.
 */
export function buildRoundPointLedger(events = []) {
  const rounds = new Map();
  for (const event of events) {
    const round = eventRound(event);
    if (!round) continue;
    const type = eventType(event);
    const isKo =
      type === 'faint' ||
      (type !== 'battle_end' && event?.message?.toLowerCase?.().includes('fainted'));

    if (isKo) {
      const creditSide = resolveKoCreditSide(event);
      if (!creditSide) continue;
      const entry = rounds.get(round) || { round, A: 0, B: 0, A_damage: 0, B_damage: 0, A_kos: 0, B_kos: 0 };
      entry[`${creditSide}_kos`] += 1;
      entry[creditSide] = Math.round((entry[creditSide] + 3) * 100) / 100;
      rounds.set(round, entry);
      continue;
    }

    if (isSelfInflictedEvent(event)) continue;

    const side = eventSide(event);
    if (!['A', 'B'].includes(side)) continue;
    const damage = Math.max(0, Number(event?.damage || 0));
    if (damage <= 0) continue;

    const entry = rounds.get(round) || { round, A: 0, B: 0, A_damage: 0, B_damage: 0, A_kos: 0, B_kos: 0 };
    entry[`${side}_damage`] += damage;
    const dmgPts = Math.floor(damage / 50) + (event?.is_crit || event?.isCrit ? 0.5 : 0) + 0.25;
    entry[side] = Math.round((entry[side] + dmgPts) * 100) / 100;
    rounds.set(round, entry);
  }
  return [...rounds.values()].sort((a, b) => a.round - b.round);
}
