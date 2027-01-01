// Pure helpers for pre-game trades of any size (1-for-1, 2-for-1, 3-for-2, ...).
import {
  evaluateSlotFit,
  getRosterSlots,
  normalizeClosingSlots,
  optimizeRosterMinutes,
} from './gameEngine.js';

export const MIN_TRADE_ROSTER = 5;
export const MAX_TRADE_ROSTER = 15;

// Keep every closer who still has minutes, then fill open spots with the heaviest-minute players.
export function reconcileClosingSlots(roster, closingSlots) {
  const canClose = (idx) => Boolean(roster[idx]?.pick?.player) && Number(roster[idx].minutes ?? 1) > 0;
  const kept = [...new Set(closingSlots || [])].filter(canClose).slice(0, 5);
  const byMinutes = roster
    .map((slot, idx) => ({ idx, minutes: Number(slot.minutes ?? 0) }))
    .filter(({ idx }) => canClose(idx) && !kept.includes(idx))
    .sort((a, b) => b.minutes - a.minutes || a.idx - b.idx);
  while (kept.length < 5 && byMinutes.length > 0) kept.push(byMinutes.shift().idx);
  return normalizeClosingSlots(kept, roster.length);
}

// Best total (OVR + position penalty) way to fill the open starter spots from the candidates.
function assignStarters(roster, holes, candidates, oopPenaltyEnabled) {
  const value = candidates.map((pick) =>
    holes.map((idx) => (pick.player.ovr ?? 80) + evaluateSlotFit(pick.player, roster[idx].slotType, oopPenaltyEnabled).penalty)
  );
  const count = Math.min(holes.length, candidates.length);
  let best = { score: -Infinity, picks: [] };
  const used = new Set();
  const current = [];
  const visit = (hole, score) => {
    if (hole === count) {
      if (score > best.score) best = { score, picks: [...current] };
      return;
    }
    for (let c = 0; c < candidates.length; c++) {
      if (used.has(c)) continue;
      used.add(c);
      current.push(candidates[c]);
      visit(hole + 1, score + value[c][hole]);
      current.pop();
      used.delete(c);
    }
  };
  visit(0, 0);
  return best.picks;
}

// One team's roster after a trade. Everyone who stays keeps their spot where possible. Extra
// arrivals get new bench spots at 0m; a team that gets smaller has its 240 minutes re-split.
export function buildTradedRoster({
  roster,
  closingSlots,
  outPickIds,
  incomingPicks,
  draftRosterSize = 5,
  positionMode = 'strict',
  oopPenaltyEnabled = true,
  injuriesEnabled = false,
}) {
  const out = new Set(outPickIds);
  const slots = roster.map((slot) => ({
    ...slot,
    vacated: Boolean(slot.pick && out.has(slot.pick.pickId)),
    pick: slot.pick && out.has(slot.pick.pickId) ? null : slot.pick,
  }));
  const size = roster.length - out.size + incomingPicks.length;

  const starterHoles = slots.flatMap((slot, idx) => (slot.vacated && !slot.isBench ? [idx] : []));
  const bench = slots.filter((slot) => slot.isBench);
  const promotable = starterHoles.length > incomingPicks.length ? bench.map((slot) => slot.pick).filter(Boolean) : [];
  const starters = assignStarters(slots, starterHoles, [...incomingPicks, ...promotable], oopPenaltyEnabled);
  starters.forEach((pick, i) => { slots[starterHoles[i]].pick = pick; });

  const started = new Set(starters.map((pick) => pick.pickId));
  const arrivals = incomingPicks
    .filter((pick) => !started.has(pick.pickId))
    .sort((a, b) => (b.player.ovr ?? 80) - (a.player.ovr ?? 80));
  const nextBench = [];
  for (const slot of bench) {
    if (slot.vacated) {
      if (arrivals.length) nextBench.push({ ...slot, pick: arrivals.shift() });
    } else if (!slot.pick || !started.has(slot.pick.pickId)) {
      nextBench.push(slot);
    }
  }
  for (const pick of arrivals) nextBench.push({ minutes: 0, pick });

  const slotTypes = size === roster.length ? roster.map((slot) => slot.slotType) : getRosterSlots(size, positionMode);
  const next = [...slots.filter((slot) => !slot.isBench), ...nextBench].map(({ vacated, ...slot }, idx) => ({
    ...slot,
    slotIndex: idx,
    slotType: slotTypes[idx],
    isBench: idx >= 5,
  }));

  // A team that just lost depth, or is getting back to full strength, needs a fresh minutes split.
  if (size < roster.length || (size > roster.length && roster.length < draftRosterSize)) {
    const minutes = optimizeRosterMinutes(next, { injuriesEnabled, fullGame: draftRosterSize > 5 });
    next.forEach((slot, idx) => { slot.minutes = minutes[idx]; });
  }

  const closers = normalizeClosingSlots(closingSlots, roster.length).flatMap((idx) => {
    const pickId = roster[idx]?.pick?.pickId;
    if (pickId && !out.has(pickId)) return [next.findIndex((slot) => slot.pick?.pickId === pickId)];
    // The player who took over a closer's exact spot closes in their place.
    return idx < 5 || size === roster.length ? [idx] : [];
  });
  return { roster: next, closingSlots: reconcileClosingSlots(next, closers) };
}
