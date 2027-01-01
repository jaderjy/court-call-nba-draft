// #1 Option, #2 Option and Main Stopper. Shared by the live drafts and $15 Dynasty.
// Pure functions: no Node-only imports, no game state.

export const ROLE_TIP = "Automatically shadows the opponent's #1 Option.";
export const MIN_ROLE_MINUTES = 24; // a bench player needs this many minutes to hold a role

// Points a game added on top of what the possession sim already does with the same choice
// (about 1 point for a weak #1 Option, 0.5 for a weak #2, 1.3 for a specialist stopper).
// Together: up to -3, up to -1.5 and about +2.
const WEAK_PRIMARY_COST = 2;
const WEAK_SECONDARY_COST = 1;
const FULL_COST_GAP = 12; // points per game between the best choice and the one made
const STOPPER_POINTS = { specialist: 0.7, ordinary: 0.2 };
// Shot change (log-odds) for the scorer being shadowed, and for a player doing both jobs (about 1.5 points of shooting percentage).
export const SHADOW_LOGIT = Object.freeze({ specialist: -0.14, ordinary: -0.06 });
export const TWO_WAY = Object.freeze({ shotLogit: -0.06, defense: 0.85 });
const SECOND_SCORER_VALUE = 0.7; // guarding someone other than their #1 is worth less

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const num = (value, fallback) => (Number.isFinite(Number(value)) && value != null ? Number(value) : fallback);

export function roleHeight(player) {
  if (Number.isFinite(player?.heightIn)) return player.heightIn;
  const m = String(player?.stats?.height || '').match(/(\d+)\s*['-]\s*(\d+)/);
  return m ? Number(m[1]) * 12 + Number(m[2]) : 79;
}

export function roleScoring(player) {
  return num(player?.stats?.ppg ?? player?.statLine?.points, 12);
}

const byScoring = (a, b) => roleScoring(b) - roleScoring(a) || num(b.stats?.usage, 0) - num(a.stats?.usage, 0) || num(b.ovr, 0) - num(a.ovr, 0);

// Starters who play, plus bench players with real minutes when the room sets minutes.
export function roleCandidates(roster, { minutesEnabled = true } = {}) {
  return (roster || [])
    .filter((slot) => slot.pick?.player && !slot.injured && (slot.isBench
      ? minutesEnabled && num(slot.minutes, 0) >= MIN_ROLE_MINUTES
      : slot.minutes == null || slot.minutes > 0))
    .map((slot) => slot.pick.player);
}

// Keeps every choice that is still legal and fills the rest: top scorer, second scorer, best defense rating.
export function resolveRoles(players, chosen = null) {
  const ids = new Set(players.map((p) => p.id));
  const keep = (id) => (id && ids.has(id) ? id : null);
  const scorers = [...players].sort(byScoring);
  let primaryId = keep(chosen?.primaryId);
  let secondaryId = keep(chosen?.secondaryId);
  if (secondaryId === primaryId) secondaryId = null;
  primaryId ??= scorers.find((p) => p.id !== secondaryId)?.id ?? null;
  secondaryId ??= scorers.find((p) => p.id !== primaryId)?.id ?? null;
  const isOption = (p) => (p.id === primaryId || p.id === secondaryId ? 1 : 0);
  const stopperId = keep(chosen?.stopperId) ?? [...players].sort((a, b) =>
    num(b.ratings?.defense, 0) - num(a.ratings?.defense, 0) || isOption(a) - isOption(b) || num(b.ovr, 0) - num(a.ovr, 0))[0]?.id ?? null;
  return { primaryId, secondaryId, stopperId };
}

// One new pick. Giving an Option the other Option's job swaps the two.
export function assignRole(roles, role, playerId) {
  const next = { ...roles };
  if (role === 'primary') {
    if (next.secondaryId === playerId) next.secondaryId = roles.primaryId;
    next.primaryId = playerId;
  } else if (role === 'secondary') {
    if (next.primaryId === playerId) next.primaryId = roles.secondaryId;
    next.secondaryId = playerId;
  } else if (role === 'stopper') next.stopperId = playerId;
  return next;
}

// Points a game lost by running the offense through someone other than the best scorers.
export function optionCost(players, roles) {
  const primary = players.find((p) => p.id === roles.primaryId);
  const secondary = players.find((p) => p.id === roles.secondaryId);
  if (!primary || !secondary) return 0;
  const gap = (player, pool) => clamp((Math.max(...pool.map(roleScoring)) - roleScoring(player)) / FULL_COST_GAP, 0, 1);
  return gap(primary, players) * WEAK_PRIMARY_COST +
    gap(secondary, players.filter((p) => p !== primary)) * WEAK_SECONDARY_COST;
}

const sizeStrength = (gap) => (gap <= 4 ? 1 : gap <= 6 ? 0.5 : 0.25);

// Who the stopper guards, and how well his size holds up (1 = full effect).
// At 7+ inches he takes their closest-sized other scorer and leaves the #1 Option alone.
export function shadowMatchup(stopper, opponents, oppRoles) {
  const star = opponents.find((p) => p.id === oppRoles?.primaryId);
  if (!stopper || !star) return { targetId: null, strength: 0, redirected: false };
  const gapTo = (p) => Math.abs(roleHeight(stopper) - roleHeight(p));
  if (gapTo(star) < 7) return { targetId: star.id, strength: sizeStrength(gapTo(star)), redirected: false };
  const second = opponents.find((p) => p.id === oppRoles.secondaryId);
  const third = [...opponents].sort(byScoring).find((p) => p !== star && p !== second);
  const closest = [second, third].filter(Boolean).sort((a, b) => gapTo(a) - gapTo(b))[0];
  if (!closest || gapTo(closest) >= gapTo(star)) return { targetId: star.id, strength: sizeStrength(gapTo(star)), redirected: false };
  return { targetId: closest.id, strength: sizeStrength(gapTo(closest)), redirected: true };
}

// Everything the sim needs for one team against one opponent.
export function rolePlan(players, roles, opponents, oppRoles, isSpecialist) {
  const stopper = players.find((p) => p.id === roles.stopperId);
  const twoWay = Boolean(stopper) && (stopper.id === roles.primaryId || stopper.id === roles.secondaryId);
  const shadow = shadowMatchup(stopper, opponents, oppRoles);
  const specialist = Boolean(stopper && isSpecialist(stopper));
  const strength = shadow.strength * (twoWay ? TWO_WAY.defense : 1);
  const points = STOPPER_POINTS[specialist ? 'specialist' : 'ordinary'] * strength * (shadow.redirected ? SECOND_SCORER_VALUE : 1)
    - optionCost(players, roles);
  return { ...shadow, strength, specialist, twoWayId: twoWay ? stopper.id : null, points };
}
