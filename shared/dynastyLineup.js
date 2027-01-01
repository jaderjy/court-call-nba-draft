export const DYNASTY_POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'];
export const DYNASTY_FLEX_SLOTS = ['G', 'G', 'F', 'F', 'FLEX'];

// Display order only: strict PG, SG, SF, PF, C by the position shown on the card.
// Slot order (G, G, F, F, FLEX) can put a guard after a center, so never show it raw.
export function sortByCourtPosition(players) {
  const rank = player => {
    const index = DYNASTY_POSITIONS.indexOf(player.boardPos || player.primaryPos);
    return index < 0 ? DYNASTY_POSITIONS.length : index;
  };
  return [...players].sort((a, b) => rank(a) - rank(b));
}

export function dynastyIdentity(player) {
  return player.basePlayerKey || player.id;
}

// Price before an Act II raise. Rules about expensive or cheap players go by this one.
export function draftPrice(player) {
  return Number(player?.draftCost ?? player?.capCost ?? 0);
}

export function pureCentre(player) {
  return player.primaryPos === 'C' && !(player.eligiblePos || []).some(pos => pos !== 'C');
}

function fitPenalty(player, slot, wire = 0, systems = []) {
  if (slot === 'FLEX') return 0;
  const primary = player.primaryPos;
  const group = pos => ['PG', 'SG'].includes(pos) ? 'G' : ['SF', 'PF'].includes(pos) ? 'F' : 'C';
  if (Array.isArray(systems) && systems.includes('switch-heavy-lab') && ['SG', 'SF', 'PF'].includes(primary) && (slot === 'G' || slot === 'F')) {
    return 0;
  }
  if (Array.isArray(systems) && systems.includes('twin-towers') && primary === 'C' && (slot === 'F' || slot === 'C')) {
    return 0;
  }
  if (group(primary) === slot) return 0;
  if ((player.eligiblePos || []).some(pos => group(pos) === slot) || (slot === 'G' && primary === 'SF') ||
      (slot === 'F' && ['SG', 'C'].includes(primary))) return wire ? 0 : 1;
  return wire === 2 ? 1.5 : wire ? 2.5 : 5;
}

export function slotDynastyPlayers(players, rule, wire = 0, systems = []) {
  if (players.length > 5 || new Set(players.map(dynastyIdentity)).size !== players.length) return null;
  const slots = rule.slots || DYNASTY_FLEX_SLOTS;
  const current = Array(5).fill(null);
  let best = null;
  let bestCost = Infinity;
  function assign(index, cost) {
    if (cost >= bestCost) return;
    if (index === players.length) {
      best = [...current];
      bestCost = cost;
      return;
    }
    const player = players[index];
    for (let slotIndex = 0; slotIndex < slots.length; slotIndex++) {
      if (current[slotIndex]) continue;
      const slot = slots[slotIndex];
      const penalty = rule.strict
        ? (player.eligiblePos || [player.primaryPos]).includes(slot) ? 0 : Infinity
        : fitPenalty(player, slot, wire, systems);
      if (!Number.isFinite(penalty)) continue;
      current[slotIndex] = { player, slot, penalty };
      assign(index + 1, cost + penalty);
      current[slotIndex] = null;
    }
  }
  assign(0, 0);
  return best;
}

export function dynastyRosterAllowed(players, rule, cap, wire = 0, systems = []) {
  if (players.length > 5 || players.reduce((total, p) => total + p.capCost, 0) > cap) return false;
  if (rule.noPureCentre && players.some(pureCentre)) return false;
  if (players.filter(p => draftPrice(p) >= (rule.premiumAt ?? 5)).length > (rule.maxPremium ?? 5)) return false;
  return Boolean(slotDynastyPlayers(players, rule, wire, systems));
}

export function dynastyV3RosterAllowed(starters, sixthMan, rule, cap, systems = []) {
  if (!Array.isArray(starters) || starters.length !== 5) return false;
  if (Array.isArray(systems) && systems.includes('thibs-ironman') && sixthMan) return false;
  const combined = sixthMan ? [...starters, sixthMan] : starters;
  if (new Set(combined.map(dynastyIdentity)).size !== combined.length) return false;
  if (combined.reduce((sum, p) => sum + p.capCost, 0) > cap) return false;
  if (rule.noPureCentre && combined.some(pureCentre)) return false;
  if (combined.filter(p => draftPrice(p) >= (rule.premiumAt ?? 5)).length > (rule.maxPremium ?? 5)) return false;
  return Boolean(slotDynastyPlayers(starters, rule, 0, systems));
}

export function canCompleteDynastyRoster(selected, available, rule, cap) {
  if (!dynastyRosterAllowed(selected, rule, cap)) return false;
  const taken = new Set(selected.map(dynastyIdentity));
  const pool = available.filter(p => !taken.has(dynastyIdentity(p))).sort((a, b) => a.capCost - b.capCost);
  const players = [...selected];
  const initialSpend = selected.reduce((sum, player) => sum + player.capCost, 0);
  function complete(index, spent) {
    if (players.length === 5) return dynastyRosterAllowed(players, rule, cap);
    const remaining = 5 - players.length;
    if (pool.length - index < remaining || spent + pool[index].capCost * remaining > cap) return false;
    for (let i = index; i <= pool.length - remaining; i++) {
      const player = pool[i];
      const nextSpend = spent + player.capCost;
      if (spent + player.capCost * remaining > cap) break;
      if (taken.has(dynastyIdentity(player)) || (rule.noPureCentre && pureCentre(player))) continue;
      taken.add(dynastyIdentity(player));
      players.push(player);
      if (complete(i + 1, nextSpend)) return true;
      players.pop();
      taken.delete(dynastyIdentity(player));
    }
    return false;
  }
  return complete(0, initialSpend);
}
