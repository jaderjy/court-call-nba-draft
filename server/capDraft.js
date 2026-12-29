import { calculateTeamMetrics, createEmptyRoster, evaluateSlotFit } from '../shared/gameEngine.js';

export function canCompleteExclusiveBoard(tiers, claimedBy, seats, rosterSize, managerId, playerId) {
  const selected = tiers.find(({ players }) => players.some(player => player.id === playerId));
  if (!selected || claimedBy[playerId]) return false;

  // Any available player can fill a roster slot. Only the number of cards at each cost matters.
  const ascending = [...tiers].sort((a, b) => a.cost - b.cost);
  const counts = ascending.map(({ players }) => players.filter(player => !claimedBy[player.id] && player.id !== playerId).length);
  const costs = ascending.map(tier => tier.cost);
  const needs = seats.filter(seat => !seat.isHostOnly).map(seat => ({
    slots: rosterSize - (seat.capPicks?.length || 0) - Number(seat.id === managerId),
    budget: seat.budget - (seat.id === managerId ? selected.cost : 0),
  })).sort((a, b) => a.budget - a.slots - (b.budget - b.slots) || b.slots - a.slots);
  if (needs.some(seat => seat.slots < 0 || seat.budget < seat.slots)) return false;

  // A legal completion can always use the cheapest remaining cards. Replacing a
  // more expensive card never raises any team's spend or changes slot eligibility.
  let missing = needs.reduce((sum, seat) => sum + seat.slots, 0);
  for (let tier = 0; tier < counts.length; tier++) {
    counts[tier] = Math.min(counts[tier], missing);
    missing -= counts[tier];
  }
  if (missing) return false;

  const failed = new Set();
  function cheapestCost(number, limit = costs.length - 1) {
    let amount = 0;
    for (let tier = 0; tier <= limit && number > 0; tier++) {
      const taken = Math.min(number, counts[tier]);
      amount += taken * costs[tier];
      number -= taken;
    }
    return number === 0 ? amount : Infinity;
  }

  function fill(index, slots, budget, tierLimit) {
    if (!slots) {
      const next = needs[index + 1];
      return !next || fill(index + 1, next.slots, next.budget, costs.length - 1);
    }
    if (cheapestCost(slots, tierLimit) > budget) return false;
    let prefixSlots = slots;
    let prefixBudget = budget;
    for (const next of needs.slice(index + 1)) {
      if (cheapestCost(next.slots) > next.budget) return false;
      prefixSlots += next.slots;
      prefixBudget += next.budget;
      if (cheapestCost(prefixSlots) > prefixBudget) return false;
    }
    const key = [index, slots, budget, tierLimit, ...counts].join(',');
    if (failed.has(key)) return false;
    for (let tier = tierLimit; tier >= 0; tier--) {
      if (!counts[tier] || costs[tier] + slots - 1 > budget) continue;
      counts[tier]--;
      const possible = fill(index, slots - 1, budget - costs[tier], tier);
      counts[tier]++;
      if (possible) return true;
    }
    failed.add(key);
    return false;
  }

  return !needs.length || fill(0, needs[0].slots, needs[0].budget, costs.length - 1);
}

export function chooseCapSquad(tiers, size, cap, settings = {}) {
  const players = tiers.flatMap(tier => tier.players.map(player => ({ player, cost: tier.cost })));
  const slots = createEmptyRoster(size, settings.positionMode || 'strict');
  const penalize = settings.oopPenaltyEnabled !== false;
  const width = 36;
  // Keep a beam at each spend so expensive early choices cannot crowd out viable cheaper starts.
  let beam = [{ used: new Set(), choices: [], spent: 0, strength: 0 }];
  for (const slot of slots) {
    const openAfter = slots.length - slot.slotIndex - 1;
    const bySpend = new Map();
    const candidates = players.map(entry => ({
      ...entry,
      strength: entry.player.ovr - evaluateSlotFit(entry.player, slot.slotType, penalize).penalty,
    }));
    for (const state of beam) {
      for (const entry of candidates) {
        const spent = state.spent + entry.cost;
        if (spent + openAfter > cap || state.used.has(entry.player.id)) continue;
        if (!bySpend.has(spent)) bySpend.set(spent, []);
        bySpend.get(spent).push({
          used: new Set([...state.used, entry.player.id]),
          choices: [...state.choices, entry],
          spent,
          strength: state.strength + entry.strength,
        });
      }
    }
    beam = [...bySpend.values()].flatMap(bucket => bucket.sort((a, b) => b.strength - a.strength).slice(0, width));
  }
  const finalists = beam.sort((a, b) => b.strength - a.strength).slice(0, 80);
  let best = null;
  for (const candidate of finalists) {
    const roster = slots.map((slot, index) => ({
      ...slot,
      pick: { player: candidate.choices[index].player },
    }));
    const rating = calculateTeamMetrics(roster, penalize).teamOvr;
    if (!best || rating > best.rating || (rating === best.rating && candidate.spent > best.spent)) {
      best = { ...candidate, rating };
    }
  }
  return best?.choices.map(entry => entry.player.id) || [];
}
