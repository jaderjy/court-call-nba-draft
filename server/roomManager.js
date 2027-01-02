// Authoritative multiplayer & local same-screen NBA Draft room manager.
// Handles all 5 modes:
//   - blind-clue (Talk Yours style)
//   - open-auction (DKHITS style)
//   - mystery-stats (Blind by career stat sheet)
//   - sealed-bid (Simultaneous secret bids)
//   - random-team-snake (Random NBA team wheel + snake draft)

import { randomUUID } from 'node:crypto';
import { canCompleteExclusiveBoard, chooseCapSquad } from './capDraft.js';
import { selectShowdownHighlights } from './showdownHighlights.js';
import { capTierIds, createBoardLog, pickBoardSpin, replayCapTiers, replayDeck, replayPackage } from './draftChallenge.js';
import { MODE_NAMES } from '../shared/modeNames.js';
import { assignRole, resolveRoles, roleCandidates } from '../shared/teamRoles.js';
import { PLAYERS, getPoolPlayers, getPlayerBaseKey, buildSalaryCapBoard, getPlayerById, getTeamInfo, getPlayerInjuryRisk, shuffle } from '../shared/players.js';
import {
  ALL_NBA_DIRECTORY,
  getDeepCutRoundPrompts,
  resolveTypedPlayer,
  evaluateDeepCutAnswer,
  formatRarityOdds,
} from '../shared/soloEngine.js';
import {
  clampRosterSize,
  getRecommendedBudget,
  createEmptyRoster,
  getDefaultMinutes,
  normalizeMinutesArray,
  findBestSlotIndex,
  findBlindSlotIndex,
  countOpenSlots,
  isRosterFull,
  getMaxLegalBid,
  evaluateSlotFit,
  optimizeRosterPositions,
  optimizeRosterMinutes,
  calculateTeamMetrics,
  computeDraftAwards,
  computeDraftReview,
  gradePickValue,
  getPlayerArchetype,
  evaluateTeamSynergy,
  normalizeClosingSlots,
  GAMEPLANS,
  resimRemainingSeriesGames,
  simulateShowdown,
} from '../shared/gameEngine.js';
import {
  MAX_TRADE_ROSTER,
  MIN_TRADE_ROSTER,
  buildTradedRoster,
  reconcileClosingSlots,
} from '../shared/rosterTrade.js';
import {
  getMaxRosterSizeForRoom,
  getMinBudgetForSettings,
  getMinPoolSizeForDraft,
} from '../shared/roomConstraints.js';
import {
  FINAL_GAME_IDX,
  GAME_END_PLAY_IDX,
  classifySpoilerVisibility,
  clampShowdownCursor,
  containsMatchRecapLink,
  normalizeShowdownCursor,
} from '../shared/spoilerCursor.js';

const ALL_POOL_PRESETS = [
  'all-time',
  'current',
  'legends-90s',
  '2000s',
  '2010s',
  'chaos',
  'international',
  'all-defense',
  'snipers',
  'dunkers',
];
const POOL_COUNTS = Object.fromEntries(
  ALL_POOL_PRESETS.map((preset) => [preset, getPoolPlayers(preset).length])
);

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BOT_ROSTER = [
  { name: 'Bot Shaq', personality: 'star-chaser' },
  { name: 'Bot Billy', personality: 'value-sniper' },
  { name: 'Bot Pop', personality: 'balanced' },
  { name: 'Bot Pat', personality: 'star-chaser' },
  { name: 'Bot Sam', personality: 'value-sniper' },
];

export const DEFAULT_SETTINGS = {
  mode: 'blind-clue', // 'blind-clue' | 'open-auction' | 'team-auction' | 'draft-class-auction' | 'mystery-stats' | 'sealed-bid' | 'salary-cap' | 'random-team-snake'
  rosterSize: 5, // 5 | 7
  positionMode: 'strict', // 'strict' | 'flex'
  poolPreset: 'all-time', // 'all-time' | 'current' | 'legends-90s' | '2000s' | '2010s' | 'chaos' | 'international' | 'all-defense' | 'snipers' | 'dunkers'
  startingBudget: 20, // 15–50
  budgetRule: 'shorts-zero', // 'shorts-zero' | 'reserve-one'
  shotClockSeconds: 20, // 10 | 15 | 20 | 25 | 30
  oopPenaltyEnabled: true,
  minutesAllocationEnabled: false,
  injuriesEnabled: false,
  allowForceDump: true, // Pay cash to force/dump the player onto an opponent's roster!
  powerUpsEnabled: false, // 1-per-game Re-Spin / Freeze / Blind Swap power-ups
  packageDealsEnabled: false, // Occasional 2-player Star + Trap bundles
  salaryCapExclusive: false, // When true, Salary Cap runs as a live exclusive snake draft
  pureBallKnowledge: false, // Hides OVR, Tiers, Stats, Archetypes & live Team OVR during draft/prep
  seasonVariantsEnabled: false, // Mixes Peak vs. Washed season cards & low-PPG sleepers
  showRatings: true, // Toggle Tier badges & OVR ratings visibility
  showStats: true, // Toggle player PPG/RPG/APG/accolades visibility
  seriesLength: 7, // 1 | 3 | 5 | 7
  blindRevealTiming: 'end', // 'end' | 'on-win'
  hostMode: 'auto', // 'auto' | 'custom-host'
  allowSealedTableTalk: false, // When true, allow chat/reactions during sealed-open
  allowSpectatorChat: false, // When true, allow spectator chat/reactions (still muted during hidden/sealed rounds)
  leagueCode: '', // optional persistent friend league code in Neon Postgres
};

function makeId(prefix = 'm') {
  return `${prefix}_${randomUUID().slice(0, 8)}`;
}

function generateRoomCode(existing) {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)];
    }
    if (!existing.has(code)) return code;
  }
  return `NB${Math.floor(10 + Math.random() * 89)}`;
}

function listNames(names) {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

function isBlindLikeMode(mode) {
  return mode === 'blind-clue' || mode === 'mystery-stats';
}

function supportsCustomHost(mode) {
  return mode === 'blind-clue' || mode === 'open-auction' || mode === 'mystery-stats';
}

const DECK_POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'];
const isGuardPos = (pos) => pos === 'PG' || pos === 'SG';

function antiStreakOrder(players) {
  const remaining = shuffle([...players]);
  const ordered = [];
  while (remaining.length > 0) {
    const last1 = ordered[ordered.length - 1]?.primaryPos;
    const last2 = ordered[ordered.length - 2]?.primaryPos;
    const blockGuards = isGuardPos(last1) && isGuardPos(last2);
    const blockCenters = last1 === 'C' && last2 === 'C';

    let pickIdx = remaining.findIndex((p) => {
      if (blockGuards && isGuardPos(p.primaryPos)) return false;
      if (blockCenters && p.primaryPos === 'C') return false;
      return true;
    });
    if (pickIdx !== -1) {
      ordered.push(remaining.splice(pickIdx, 1)[0]);
      continue;
    }

    // Fallback: insert into the first interior position that preserves no 3-in-a-row streak
    const item = remaining.shift();
    let inserted = false;
    const itemIsG = isGuardPos(item.primaryPos);
    const itemIsC = item.primaryPos === 'C';
    for (let i = 0; i <= ordered.length; i++) {
      const p2 = ordered[i - 2]?.primaryPos;
      const p1 = ordered[i - 1]?.primaryPos;
      const n1 = ordered[i]?.primaryPos;
      const n2 = ordered[i + 1]?.primaryPos;
      const gStreak =
        itemIsG &&
        ((isGuardPos(p2) && isGuardPos(p1)) ||
          (isGuardPos(p1) && isGuardPos(n1)) ||
          (isGuardPos(n1) && isGuardPos(n2)));
      const cStreak =
        itemIsC &&
        ((p2 === 'C' && p1 === 'C') || (p1 === 'C' && n1 === 'C') || (n1 === 'C' && n2 === 'C'));
      if (!gStreak && !cStreak) {
        ordered.splice(i, 0, item);
        inserted = true;
        break;
      }
    }
    if (!inserted) ordered.push(item);
  }
  return ordered;
}

export function buildBalancedDraftDeck(poolPlayers, numDrafters = 2, rosterSize = 5, poolPreset = 'all-time') {
  const d = Math.max(2, Number(numDrafters) || 2);
  const r = Math.max(5, Number(rosterSize) || 5);
  const W = Math.min(poolPlayers.length, Math.max(12, Math.ceil(d * r * 1.45)));
  const maxGuards = Math.floor(W * 0.44);
  const isChaos = poolPreset === 'chaos';

  // Balanced, un-stacked tier quotas for non-chaos pools:
  // For W=15: 2–4 superstars (91+), ~5 starters (86–90), ~4–6 role players (80–85), max 1 low (<=79)
  const maxStars = isChaos ? W : Math.max(3, Math.round(W * 0.27));
  const minStars = isChaos ? 0 : Math.max(2, Math.floor(W * 0.16));
  const minRoles = isChaos ? 0 : Math.max(3, Math.floor(W * 0.27));
  const maxLowOvr = isChaos ? W : Math.max(1, Math.floor(W * 0.08));

  const buckets = { PG: null, SG: null, SF: null, PF: null, C: null };
  for (const pos of DECK_POSITIONS) {
    const posPlayers = shuffle(
      poolPlayers.filter((p) => (DECK_POSITIONS.includes(p.primaryPos) ? p.primaryPos : 'SF') === pos)
    );
    buckets[pos] = {
      all: posPlayers,
      star: posPlayers.filter((p) => p.ovr >= 91),
      starter: posPlayers.filter((p) => p.ovr >= 86 && p.ovr <= 90),
      role: posPlayers.filter((p) => p.ovr >= 80 && p.ovr <= 85),
      low: posPlayers.filter((p) => p.ovr <= 79),
    };
  }

  const bucketHasEligible = (b, allowLow) => {
    if (isChaos) return b.all.length > 0;
    return (
      b.star.length > 0 ||
      b.starter.length > 0 ||
      b.role.length > 0 ||
      (allowLow && b.low.length > 0)
    );
  };

  // Stochastic scarcity targets: e.g. in 1v1, 2–4 Centers (real tension if you pass early, never 0!)
  const targets = {
    C: d + (Math.random() < 0.35 ? 0 : Math.random() < 0.7 ? 1 : 2),
    SF: d + (Math.random() < 0.45 ? 0 : 1),
    PF: d + (Math.random() < 0.45 ? 0 : 1),
    PG: d + (Math.random() < 0.55 ? 0 : 1),
    SG: d + (Math.random() < 0.55 ? 0 : 1),
  };

  while (targets.PG + targets.SG > maxGuards) {
    if (targets.PG >= targets.SG && targets.PG > 1) targets.PG -= 1;
    else if (targets.SG > 1) targets.SG -= 1;
    else break;
  }

  const windowIds = new Set();
  const windowPlayers = [];
  let guardCount = 0;
  let starCount = 0;
  let roleCount = 0;
  let lowOvrCount = 0;

  const popFromBucket = (pos) => {
    const b = buckets[pos];
    if (isChaos) return b.all.pop() || null;

    const remSlots = W - windowPlayers.length;
    const takeTier = (tierKey) => (b[tierKey].length > 0 ? b[tierKey].pop() : null);

    // Guarantee minimum stars & role players before window closes
    if (starCount < minStars && remSlots <= (minStars - starCount) + 1 && b.star.length > 0) {
      return takeTier('star');
    }
    if (roleCount < minRoles && remSlots <= (minRoles - roleCount) + 1 && b.role.length > 0) {
      return takeTier('role');
    }

    // Weighted random tier selection honoring caps so drafts aren't all 93+ superstars
    const candidates = [];
    if (b.star.length > 0 && starCount < maxStars) candidates.push({ key: 'star', weight: 22 });
    if (b.starter.length > 0) candidates.push({ key: 'starter', weight: 38 });
    if (b.role.length > 0) candidates.push({ key: 'role', weight: 36 });
    if (b.low.length > 0 && lowOvrCount < maxLowOvr) candidates.push({ key: 'low', weight: 4 });

    if (candidates.length > 0) {
      const totalW = candidates.reduce((s, c) => s + c.weight, 0);
      let roll = Math.random() * totalW;
      for (const c of candidates) {
        roll -= c.weight;
        if (roll <= 0) return takeTier(c.key);
      }
      return takeTier(candidates[candidates.length - 1].key);
    }

    // Fallbacks if caps are saturated
    return (
      takeTier('starter') ||
      takeTier('role') ||
      (starCount < maxStars ? takeTier('star') : null) ||
      (lowOvrCount < maxLowOvr ? takeTier('low') : null) ||
      takeTier('star') ||
      takeTier('low') ||
      null
    );
  };

  const trackPlayer = (pos, p) => {
    windowPlayers.push(p);
    windowIds.add(p.id);
    if (isGuardPos(pos)) guardCount += 1;
    if (p.ovr >= 91) starCount += 1;
    else if (p.ovr >= 80 && p.ovr <= 85) roleCount += 1;
    else if (p.ovr <= 79) lowOvrCount += 1;
  };

  for (const pos of DECK_POSITIONS) {
    let want = targets[pos];
    while (want > 0 && windowPlayers.length < W) {
      if (isGuardPos(pos) && guardCount >= maxGuards) break;
      const p = popFromBucket(pos);
      if (!p) break;
      trackPlayer(pos, p);
      want -= 1;
    }
  }

  // Fill any shortfall up to W round-robin across positions (respecting guard & tier caps)
  const rrOrder = shuffle([...DECK_POSITIONS]);
  let safety = 0;
  while (windowPlayers.length < W && safety < 200) {
    safety += 1;
    const allowLow = lowOvrCount < maxLowOvr;
    const hasNonGuard =
      bucketHasEligible(buckets.SF, allowLow) ||
      bucketHasEligible(buckets.PF, allowLow) ||
      bucketHasEligible(buckets.C, allowLow);
    let addedAny = false;
    for (const pos of rrOrder) {
      if (windowPlayers.length >= W) break;
      if (!bucketHasEligible(buckets[pos], allowLow)) continue;
      if (isGuardPos(pos) && guardCount >= maxGuards && hasNonGuard) continue;
      const p = popFromBucket(pos);
      if (!p) continue;
      trackPlayer(pos, p);
      addedAny = true;
    }
    if (!addedAny) break;
  }

  const orderedWindow = antiStreakOrder(windowPlayers);
  const tailPool = antiStreakOrder(poolPlayers.filter((p) => !windowIds.has(p.id)));
  // drawNextDeckPlayer pops from the END of room.deck, so reverse orderedWindow at the tail
  return [...tailPool, ...[...orderedWindow].reverse()];
}

function stripPlayerRatings(player, showRatings = true, showStats = true) {
  if (!player) return player;
  let out = player;
  if (!showRatings && ('ovr' in out || 'tier' in out)) {
    const { ovr, tier, ...rest } = out;
    out = rest;
  }
  if (!showStats && ('stats' in out || 'statsSeason' in out)) {
    const { stats, statsSeason, ...rest } = out;
    out = rest;
  }
  return out;
}

function sanitizePlayerPublic(player, { hideIdentity = false, hideOvr = false, hideArchetype = false, showRatings = true, showStats = true, cluesShown = 1, customClue = null, mode = 'open-auction' } = {}) {
  if (!player) return null;
  if (!hideIdentity) {
    const base = {
      ...player,
      isHidden: false,
      injuryRisk: getPlayerInjuryRisk(player),
      ...(hideArchetype ? {} : { archetype: getPlayerArchetype(player).archetype }),
      displayClues: customClue ? [customClue] : player.clues.slice(0, Math.max(1, cluesShown)),
      totalClues: customClue ? 1 : player.clues.length,
    };
    if (hideArchetype && 'archetype' in base) delete base.archetype;
    return stripPlayerRatings(base, showRatings && !hideOvr, showStats);
  }

  // Strictly strip all identifying fields so clients CANNOT cheat via DevTools!
  if (mode === 'mystery-stats') {
    return {
      id: 'hidden',
      isHidden: true,
      revealMode: 'mystery-stats',
      stats: {
        ppg: player.stats.ppg,
        rpg: player.stats.rpg,
        apg: player.stats.apg,
        rings: player.stats.rings,
        allStars: player.stats.allStars,
        mvps: player.stats.mvps,
        dpoys: player.stats.dpoys,
        draftYear: player.stats.draftYear,
        draftPick: player.stats.draftPick,
        height: player.stats.height,
      },
      eras: player.eras,
      displayClues: customClue ? [customClue] : (cluesShown >= 2 ? [player.clues[0]] : []),
      totalClues: 2,
      ...(hideOvr || !showRatings ? {} : { tier: player.tier }),
    };
  }

  const cluePool = customClue ? [customClue] : player.clues;
  return {
    id: 'hidden',
    isHidden: true,
    revealMode: 'blind-clue',
    displayClues: cluePool.slice(0, Math.max(1, Math.min(cluesShown, cluePool.length))),
    totalClues: cluePool.length,
  };
}

/** Best rating an unfilled roster spot can be given at the end of a draft. */
export const LEFTOVER_MAX_OVR = 84;
const LEFTOVER_TEAM_CHOICES = 3;

export const MAX_ROOMS = 250;
export const IDLE_ROOM_TTL_MS = 2 * 60 * 60 * 1000;

const SEAT_GRACE_MS = 15_000;

function resetClock(clock, seconds) {
  clock.timeLeft = seconds;
  clock.deadlineAt = Date.now() + seconds * 1000;
}

function remainingSeconds(clock) {
  return Math.max(0, Math.ceil((clock.deadlineAt - Date.now()) / 1000));
}

// A team's top scorer across the regular season, as per-game averages.
function seasonLeader(matchups, teamId) {
  const totals = new Map();
  for (const game of matchups) {
    const rows = game.teamAId === teamId ? game.boxScoreA : game.teamBId === teamId ? game.boxScoreB : [];
    for (const row of rows || []) {
      const sum = totals.get(row.playerId) || { playerId: row.playerId, name: row.name, nbaId: row.nbaId, teamColor: row.teamColor, jersey: row.jersey, games: 0, pts: 0, reb: 0, ast: 0 };
      sum.games++;
      for (const stat of ['pts', 'reb', 'ast']) sum[stat] += row[stat] || 0;
      totals.set(row.playerId, sum);
    }
  }
  const best = [...totals.values()].sort((a, b) => b.pts - a.pts || b.ast - a.ast)[0];
  if (!best) return null;
  const { games, ...leader } = best;
  for (const stat of ['pts', 'reb', 'ast']) leader[stat] = Math.round((leader[stat] / games) * 10) / 10;
  return leader;
}

export class RoomManager {
  constructor(onStateChange, options = {}) {
    this.rooms = new Map();
    this.leagueReceipts = new Map();
    this.onStateChange = onStateChange; // (room) => void
    this.onLeagueRecord = typeof options.onLeagueRecord === 'function' ? options.onLeagueRecord : null;
    this.onLeagueFetch = typeof options.onLeagueFetch === 'function' ? options.onLeagueFetch : null;
    this.onDraftStart = typeof options.onDraftStart === 'function' ? options.onDraftStart : null;
    this.onDraftComplete = typeof options.onDraftComplete === 'function' ? options.onDraftComplete : null;
    this.onMatchParticipants = typeof options.onMatchParticipants === 'function' ? options.onMatchParticipants : null;
    this.onChallengeResult = typeof options.onChallengeResult === 'function' ? options.onChallengeResult : null;
    this.managedShowdown = Boolean(options.managedShowdown);
    this.coachingMs = options.coachingMs ?? 18_000;
    this.highlightMs = options.highlightMs ?? 6_000;
    this.prepSetupMs = options.prepSetupMs ?? 45_000;
    this.seasonContinueMs = options.seasonContinueMs ?? 60_000;
    this.leagueRetryDelays = options.leagueRetryDelays ?? [5_000, 30_000, 120_000, 600_000];
    this.cleanupInterval = setInterval(() => {
      this.pruneIdleRooms(IDLE_ROOM_TTL_MS);
    }, 10 * 60 * 1000);
    if (typeof this.cleanupInterval.unref === 'function') {
      this.cleanupInterval.unref();
    }
  }

  pruneIdleRooms(maxIdleMs = IDLE_ROOM_TTL_MS) {
    const cutoff = Date.now() - maxIdleMs;
    let pruned = 0;
    for (const [code, room] of this.rooms.entries()) {
      const last = room.lastActivity || room.updatedAt || room.createdAt || 0;
      if (last < cutoff) {
        this.clearTimers(room);
        if (room.hostTransferTimeout) {
          clearTimeout(room.hostTransferTimeout);
          room.hostTransferTimeout = null;
        }
        this.rooms.delete(code);
        pruned += 1;
      }
    }
    for (const [matchId, receipt] of this.leagueReceipts) {
      if (receipt.status === 'saved' && receipt.completedAt < cutoff) this.leagueReceipts.delete(matchId);
    }
    return pruned;
  }

  emit(room) {
    if (!room) return;
    this.expireMovedTrades(room);
    const now = Date.now();
    room.updatedAt = now;
    room.lastActivity = now;
    this.onStateChange(room);
  }

  clearTimers(room) {
    if (!room) return;
    if (room.timers.clockInterval) {
      clearInterval(room.timers.clockInterval);
      room.timers.clockInterval = null;
    }
    if (room.timers.phaseTimeout) {
      clearTimeout(room.timers.phaseTimeout);
      room.timers.phaseTimeout = null;
    }
    if (room.timers.highlightTimeout) {
      clearTimeout(room.timers.highlightTimeout);
      room.timers.highlightTimeout = null;
    }
    if (room.timers.botTimeouts.length) {
      for (const t of room.timers.botTimeouts) clearTimeout(t);
      room.timers.botTimeouts = [];
    }
  }

  scheduleBot(room, fn, delayMs) {
    const t = setTimeout(() => {
      room.timers.botTimeouts = room.timers.botTimeouts.filter((x) => x !== t);
      if (room.clockPaused) return;
      fn();
    }, delayMs);
    room.timers.botTimeouts.push(t);
  }

  canControlManager(room, socketId, mgr) {
    if (!mgr) return false;
    if (socketId === null || socketId === undefined) return true; // internal server / bot call
    if (mgr.isBot) return false; // no human socket may tamper with a CPU bot
    if (room.playStyle === 'online') return mgr.socketId === socketId;
    return socketId === room.hostSocketId;
  }

  togglePauseClock(room, socketId) {
    if (socketId !== room.hostSocketId) return { error: 'Only the host can pause or resume the clock.' };
    if (room.phase !== 'drafting') return { error: 'Clock pause is only available during the draft.' };
    room.clockPaused = !room.clockPaused;
    const clock = room.salaryCap || room.deepCut || room.auction;
    if (room.clockPaused) {
      room.pausedAt = Date.now();
      if (clock?.deadlineAt) clock.timeLeft = remainingSeconds(clock);
      this.clearBotTimers(room);
      this.addFeed(room, 'Clock PAUSED by host.', 'amber');
    } else {
      if (clock?.deadlineAt) clock.deadlineAt += Date.now() - room.pausedAt;
      room.pausedAt = null;
      this.addFeed(room, 'Clock RESUMED by host.', 'emerald');
      if (room.salaryCap?.exclusive && room.salaryCap.status === 'building') {
        this.scheduleExclusiveCapBotIfNeeded(room);
      } else if (room.salaryCap?.status === 'building') {
        this.scheduleSharedCapBots(room);
      } else if (room.snake) {
        this.scheduleSnakeBotIfNeeded(room);
      } else if (room.deepCut?.status === 'playing') {
        this.scheduleDeepCutBots(room);
      } else if (room.auction?.status === 'open') {
        this.scheduleActiveTurnBot(room);
      } else if (room.auction?.status === 'sealed-open') {
        this.scheduleBotActionsForRound(room);
      }
    }
    this.emit(room);
    return { ok: true, clockPaused: room.clockPaused };
  }

  computePoolSummary(room) {
    if (!room || !room.auction || room.settings.mode === 'salary-cap' || room.settings.mode === 'deep-cut-duel') {
      return null;
    }
    const undrafted = (room.deck || []).filter((p) => p && !room.draftedIds.has(p.id));
    if (undrafted.length === 0) {
      return { lotsLeft: 0, starsLeft: room.settings.showRatings === false ? null : 0, centersLeft: 0, guardsLeft: 0, wingsLeft: 0 };
    }
    const totalOpen = this.getRemainingDrafters(room).reduce((s, m) => s + countOpenSlots(m.roster), 0);
    const windowSize = Math.min(undrafted.length, Math.max(8, Math.ceil(totalOpen * 1.5)));
    // Deck pops from the end, so upcoming lots are the LAST windowSize items
    const upcoming = undrafted.slice(undrafted.length - windowSize);
    let starsLeft = 0;
    let centersLeft = 0;
    let guardsLeft = 0;
    let wingsLeft = 0;
    for (const p of upcoming) {
      if ((p.ovr ?? 0) >= 91) starsLeft += 1;
      if (p.primaryPos === 'C') centersLeft += 1;
      else if (p.primaryPos === 'PG' || p.primaryPos === 'SG') guardsLeft += 1;
      else wingsLeft += 1;
    }
    return {
      lotsLeft: upcoming.length,
      starsLeft: room.settings.showRatings === false ? null : starsLeft,
      centersLeft,
      guardsLeft,
      wingsLeft,
    };
  }

  getForceBailoutCost(highBid) {
    return (Number(highBid) || 0) <= 2 ? 1 : 2;
  }

  clearBotTimers(room) {
    for (const t of room.timers.botTimeouts) clearTimeout(t);
    room.timers.botTimeouts = [];
  }

  enforceRoomConstraints(room, { announce = true } = {}) {
    if (!room || !room.settings) return;
    const activeCount = Math.max(2, this.getActiveDrafters(room).length);
    const maxRoster = getMaxRosterSizeForRoom(room.settings.mode, activeCount, {
      salaryCapExclusive: Boolean(room.settings.salaryCapExclusive),
    });
    if (room.settings.rosterSize > maxRoster) {
      room.settings.rosterSize = maxRoster;
      room.settings.startingBudget = getRecommendedBudget(maxRoster, room.settings.mode);
      if (announce) {
        this.addFeed(room, `Roster size adjusted to ${maxRoster}P for this mode & player count.`, 'amber');
      }
    }
    const minBudget = getMinBudgetForSettings(
      room.settings.mode,
      room.settings.rosterSize,
      room.settings.budgetRule
    );
    if (room.settings.startingBudget < minBudget) {
      room.settings.startingBudget = minBudget;
    }
    const minPool = getMinPoolSizeForDraft(room.settings.mode, activeCount, room.settings.rosterSize, {
      salaryCapExclusive: Boolean(room.settings.salaryCapExclusive),
    });
    if (minPool > 0 && (POOL_COUNTS[room.settings.poolPreset] || 0) < minPool) {
      room.settings.poolPreset = 'all-time';
      if (announce) {
        this.addFeed(
          room,
          `Pool switched to All-Time Mix (need ${minPool}+ players for ${activeCount} teams × ${room.settings.rosterSize}P).`,
          'amber'
        );
      }
    }
  }

  createRoom({ hostSocketId, hostName, memberId, playStyle = 'online', initialSettings = {} }) {
    if (this.rooms.size >= MAX_ROOMS) {
      this.pruneIdleRooms(30 * 60 * 1000);
      if (this.rooms.size >= MAX_ROOMS) {
        throw new Error('Server is temporarily at room capacity. Try again shortly.');
      }
    }
    const code = generateRoomCode(this.rooms);
    const settings = { ...DEFAULT_SETTINGS, ...initialSettings };
    settings.rosterSize = clampRosterSize(settings.rosterSize);
    settings.leagueCode = /^[A-Za-z0-9]{1,10}$/.test(settings.leagueCode) ? settings.leagueCode.toUpperCase() : '';
    if (!initialSettings.startingBudget) {
      settings.startingBudget = getRecommendedBudget(settings.rosterSize, settings.mode);
    }

    const room = {
      code,
      playStyle: playStyle === 'local' ? 'local' : 'online',
      hostSocketId,
      hostClientToken: null,
      hostTransferTimeout: null,
      hostName: (hostName || 'Host').trim().slice(0, 20),
      phase: 'lobby', // 'lobby' | 'drafting' | 'revealing' | 'prep' | 'showdown'
      clockPaused: false,
      settings,
      managers: [],
      spectators: [],
      deck: [],
      poolPlayers: [],
      draftedIds: new Set(),
      draftedBaseKeys: new Set(),
      roundNumber: 0,
      spinNonce: 0,
      leftoverTurnCursor: 0,
      turnStartCursor: 0,
      auction: null, // active lot (open/blind/stats/sealed/leftover-deal/team-auction/draft-class-auction)
      snake: null, // active random-team snake state
      salaryCap: null, // active salary-cap builder state
      deepCut: null, // active live multiplayer Deep Cut Duel state
      sessionStats: {}, // persists across rematches! nameLower -> { name, titles, draftsPlayed, totalVotes, bestTeamOvr }
      sessionRecordedForDraft: false,
      leagueRecordedForDraft: false,
      leagueStandings: [],
      pendingTrades: [],
      lastDraftWinnerKey: null,
      feed: [], // recent broadcast log messages
      chat: [], // live room chat (latest 40 messages in RAM, cursor-filtered per viewer)
      viewerCursors: new Map(), // socketId -> normalized ShowdownCursor
      heldReactions: new Map(), // socketId -> queued spoiler-gated ReactionEvent[]
      lastSoldBanner: null, // { id, player, managerId, managerName, pricePaid, source, isHidden }
      revealQueue: [], // [{ managerId, slotIndex, pickId }]
      revealedHistory: [], // revealed cards during Grand Reveal
      currentReveal: null,
      simulation: null,
      boardLog: null, // random choices of the current draft, saved with a challenge link
      challenge: null, // { id, senderName, drafters, team, board } when playing a friend's challenge
      challengeSave: null, // 'pending' | 'saved' | 'failed'
      votes: {}, // voterKey -> managerId
      createdAt: Date.now(),
      updatedAt: Date.now(),
      lastActivity: Date.now(),
      timers: {
        clockInterval: null,
        phaseTimeout: null,
        botTimeouts: [],
      },
    };

    if (room.playStyle === 'local') {
      // Seed 2 friendly local managers ready to go (pick a clean non-colliding second seat name)
      const firstName = hostName?.trim() || 'Player 1';
      room.managers.push(this.makeManager({ name: firstName, socketId: hostSocketId, isBot: false }));
      const taken = new Set(room.managers.map((m) => m.name.toLowerCase().replace(/\s+/g, '')));
      const preferred = ['Player 2', 'Guest', 'Rival', 'Hooper 2'].find(
        (cand) => !taken.has(cand.toLowerCase().replace(/\s+/g, ''))
      );
      const secondName = preferred || this.uniqueManagerName(room, 'Guest');
      room.managers.push(this.makeManager({ name: secondName, socketId: hostSocketId, isBot: false }));
    } else {
      room.managers.push(this.makeManager({ name: hostName?.trim() || 'Player 1', socketId: hostSocketId, isBot: false }));
    }

    room.managers[0].memberId = /^[a-zA-Z0-9_-]{8,64}$/.test(memberId || '') ? memberId : null;
    room.hostClientToken = room.managers[0]?.clientToken || null;
    this.enforceRoomConstraints(room, { announce: false });
    this.rooms.set(code, room);
    this.addFeed(room, `Room ${code} opened by ${room.hostName}.`);
    this.emit(room);
    return room;
  }

  // A solo draft on a friend's saved board. CPUs fill the other seats, then the friend's team takes the floor.
  createChallengeRoom({ hostSocketId, hostName, memberId, challenge }) {
    const { settings, drafters, team, board } = challenge.payload;
    const room = this.createRoom({ hostSocketId, hostName, memberId, playStyle: 'online', initialSettings: settings });
    room.challenge = { id: challenge.id, senderName: challenge.ownerName, drafters, team, board };
    this.seatChallengeBots(room);
    return room;
  }

  seatChallengeBots(room) {
    room.managers = room.managers.filter((manager) => !manager.isBot);
    while (room.managers.length < room.challenge.drafters) {
      const { name, personality } = BOT_ROSTER[room.managers.length - 1];
      room.managers.push(this.makeManager({
        name: this.uniqueManagerName(room, name), isBot: true, botPersonality: personality,
      }));
    }
  }

  seatChallengeTeam(room) {
    const { senderName, team } = room.challenge;
    room.managers = room.managers.filter((manager) => !manager.isBot);
    const rival = this.makeManager({ name: this.uniqueManagerName(room, senderName), isBot: true, botPersonality: 'balanced' });
    Object.assign(rival, {
      isChallengeTeam: true, // keeps the saved lineup instead of the CPU optimizer
      budget: team.budget,
      gameplan: team.gameplan,
      roles: team.roles || null,
      closingSlots: [...team.closingSlots],
      roster: structuredClone(team.roster),
    });
    for (const slot of rival.roster) Object.assign(slot.pick, { pickId: makeId('pk'), revealed: true });
    room.managers.push(rival);
    this.addFeed(room, `${rival.name}'s team is in the building. Beat their draft!`, 'gold');
  }

  setChallengeSave(room, matchId, status) {
    if (this.rooms.get(room.code) !== room || room.matchId !== matchId) return;
    room.challengeSave = status;
    this.emit(room);
  }

  makeManager({ name, socketId = null, isBot = false, botPersonality = null, clientToken = null }) {
    return {
      id: makeId(isBot ? 'bot' : 'gm'),
      name: (name || 'Manager').trim().slice(0, 20),
      socketId,
      clientToken: clientToken || makeId('tok'),
      connected: true,
      isBot,
      botPersonality,
      budget: DEFAULT_SETTINGS.startingBudget,
      roster: [],
      passedCurrent: false,
      wildcardUsed: false,
      powerUpUsed: false,
      manualLineup: false,
      frozenUntil: 0,
      capPicks: [],
      capLocked: false,
      prepReady: false,
      gameplan: 'balanced',
      roles: null, // the player's own role picks; anything missing or no longer legal is filled in automatically
      closingSlots: [0, 1, 2, 3, 4],
    };
  }

  getRoom(code) {
    if (!code) return null;
    return this.rooms.get(String(code).toUpperCase().trim()) || null;
  }

  addFeed(room, text, tone = 'neutral') {
    room.feed.unshift({ id: makeId('f'), text, tone, ts: Date.now() });
    if (room.feed.length > 24) room.feed.length = 24;
  }

  addChat(room, senderName, rawText, opts = {}) {
    if (!room) return { error: 'Not in a room.' };
    if (!Array.isArray(room.chat)) room.chat = [];
    if (!opts.isBot && opts.senderSocketId) {
      const policy = this.getChatPolicy(room, opts.senderSocketId);
      if (!policy.canChat) {
        return { error: policy.reason || 'Chat is currently muted.' };
      }
    }
    const cleaned = String(rawText ?? '')
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);
    if (!cleaned) return { error: 'Enter a message first.' };

    // Case 8b: Prevent sharing /match/<id> recap links before everyone finishes showdown
    if (
      !opts.isBot &&
      room.phase === 'showdown' &&
      containsMatchRecapLink(cleaned) &&
      !this.allConnectedViewersAtFinal(room)
    ) {
      return { error: 'Match recap links can be shared once everyone finishes the series.' };
    }

    // Stamp sender's showdown playback cursor (clamped to server ceiling in managed showdown)
    let senderCursor = null;
    if (room.phase === 'showdown') {
      const serverCursor = this.getServerShowdownCursor(room);
      const rawNorm = normalizeShowdownCursor(opts.cursor, room.matchId);
      if (rawNorm) {
        senderCursor =
          serverCursor && serverCursor.stage !== 'final'
            ? clampShowdownCursor(rawNorm, serverCursor)
            : rawNorm;
      } else {
        senderCursor = this.getEffectiveViewerCursor(room, opts.senderSocketId);
      }
      if (opts.senderSocketId && senderCursor) {
        room.viewerCursors ??= new Map();
        room.viewerCursors.set(opts.senderSocketId, senderCursor);
      }
    }

    const cleanSender = String(senderName ?? 'Guest')
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .trim()
      .slice(0, 20) || 'Guest';
    const msg = {
      id: makeId('c'),
      senderName: cleanSender,
      text: cleaned,
      isBot: Boolean(opts.isBot),
      isSpectator: Boolean(opts.isSpectator),
      senderSocketId: opts.senderSocketId || null,
      senderManagerId: opts.senderManagerId || null,
      cursor: senderCursor,
      ts: Date.now(),
    };
    room.chat.push(msg);
    if (room.chat.length > 40) {
      room.chat = room.chat.slice(-40);
    }

    // Tell the sender ONLY if their message is hidden from viewers on an earlier game/stage
    // (NEVER flag same-game speed differences — 'silent-hold' must stay silent!)
    let hiddenFromLaterViewers = false;
    if (room.phase === 'showdown' && senderCursor) {
      const otherSockets = this.getConnectedViewerSocketIds(room).filter(
        (sid) => sid !== opts.senderSocketId
      );
      for (const sid of otherSockets) {
        const vCursor = this.getEffectiveViewerCursor(room, sid);
        if (classifySpoilerVisibility(senderCursor, vCursor, room.matchId) === 'hidden-later-game') {
          hiddenFromLaterViewers = true;
          break;
        }
      }
    }

    return {
      message: {
        id: msg.id,
        senderName: msg.senderName,
        text: msg.text,
        isBot: msg.isBot,
        isSpectator: msg.isSpectator,
        ts: msg.ts,
      },
      hiddenFromLaterViewers,
    };
  }

  hasHiddenDraftPicks(room) {
    if (!room) return false;
    if (room.phase === 'revealing' && (room.revealQueue?.length || 0) > 0) return true;
    if (room.phase !== 'drafting') return false;
    if (
      isBlindLikeMode(room.settings.mode) &&
      room.auction &&
      !(room.auction.status === 'sold' && room.settings.blindRevealTiming === 'on-win')
    ) {
      return true;
    }
    return room.managers.some((m) => m.roster?.some((s) => s.pick && !s.pick.revealed));
  }

  getChatPolicy(room, socketId) {
    if (!room) {
      return { canChat: false, canReact: false, reason: 'Not in a room.', isSpectator: false, isCustomHost: false };
    }
    const mgr = socketId ? room.managers.find((m) => m.socketId === socketId && !m.isBot) : null;
    const spec = !mgr && socketId ? (room.spectators || []).find((s) => s.socketId === socketId) : null;
    const isCustomHost =
      room.playStyle === 'online' &&
      Boolean(socketId) &&
      socketId === room.hostSocketId &&
      room.settings.hostMode === 'custom-host' &&
      supportsCustomHost(room.settings.mode);

    // Case 2: Mute Custom Host during blind/mystery drafting & Grand Reveal while hidden picks exist
    if (isCustomHost && this.hasHiddenDraftPicks(room)) {
      return {
        canChat: false,
        canReact: false,
        reason: 'Auctioneer chat is muted while hidden picks remain unrevealed.',
        isSpectator: false,
        isCustomHost: true,
      };
    }

    // Case 4: Spectator chat toggle & hidden/sealed round protection
    if (spec) {
      if (!room.settings.allowSpectatorChat) {
        return {
          canChat: false,
          canReact: false,
          reason: 'Spectator chat is off in this room.',
          isSpectator: true,
          isCustomHost: false,
        };
      }
      if (
        room.phase === 'revealing' ||
        (room.phase === 'drafting' &&
          (isBlindLikeMode(room.settings.mode) || room.settings.mode === 'sealed-bid'))
      ) {
        return {
          canChat: false,
          canReact: false,
          reason: 'Spectator chat is muted during hidden and sealed rounds.',
          isSpectator: true,
          isCustomHost: false,
        };
      }
    }

    // Case 5: Sealed-Bid table talk toggle
    if (
      room.phase === 'drafting' &&
      room.settings.mode === 'sealed-bid' &&
      room.auction?.status === 'sealed-open' &&
      !room.settings.allowSealedTableTalk
    ) {
      return {
        canChat: false,
        canReact: false,
        reason: 'Table talk is muted until sealed bids reveal.',
        isSpectator: Boolean(spec),
        isCustomHost,
      };
    }

    return {
      canChat: true,
      canReact: true,
      reason: null,
      isSpectator: Boolean(spec),
      isCustomHost,
    };
  }

  getConnectedViewerSocketIds(room) {
    const ids = new Set();
    for (const m of room.managers || []) {
      if (!m.isBot && m.connected && m.socketId) ids.add(m.socketId);
    }
    for (const s of room.spectators || []) {
      if (s.socketId) ids.add(s.socketId);
    }
    return [...ids];
  }

  getServerShowdownCursor(room) {
    if (!room || room.phase !== 'showdown' || !room.showdownPlayback) return null;
    const progress = room.showdownPlayback;
    if (progress.stage === 'season' || progress.stage === 'standings') {
      return {
        matchId: room.matchId ?? null,
        stage: 'regular',
        gameIdx: Math.max(0, progress.seasonShown - 1),
        playIdx: progress.seasonShown > 0 ? GAME_END_PLAY_IDX : 0,
      };
    }
    if (progress.stage === 'final') {
      return {
        matchId: room.matchId ?? null,
        stage: 'final',
        gameIdx: FINAL_GAME_IDX,
        playIdx: GAME_END_PLAY_IDX,
      };
    }
    if (progress.stage === 'coach') {
      return {
        matchId: room.matchId ?? null,
        stage: 'finals',
        gameIdx: Math.max(0, progress.completed - 1),
        playIdx: GAME_END_PLAY_IDX,
      };
    }
    // stage === 'tip'
    const game = room.simulation?.series?.games?.[progress.completed];
    const highlights = Array.isArray(progress.reel)
      ? progress.reel.slice(0, progress.visibleCuts || 0)
      : [];
    const lastHighlightId = highlights.at(-1)?.play?.id;
    let cutIdx = 0;
    if (game && Array.isArray(game.plays) && lastHighlightId) {
      const idx = game.plays.findIndex((p) => p.id === lastHighlightId);
      if (idx >= 0) cutIdx = idx;
    }
    return {
      matchId: room.matchId ?? null,
      stage: 'finals',
      gameIdx: progress.completed,
      playIdx: Math.max(0, cutIdx),
    };
  }

  getEffectiveViewerCursor(room, viewerSocketId) {
    if (!room || room.phase !== 'showdown') return null;
    const stored = viewerSocketId ? room.viewerCursors?.get(viewerSocketId) || null : null;
    const reported =
      stored && (!room.matchId || !stored.matchId || stored.matchId === room.matchId)
        ? stored
        : null;
    const serverCursor = this.getServerShowdownCursor(room);
    if (serverCursor) {
      if (serverCursor.stage !== 'final') {
        return reported ? clampShowdownCursor(reported, serverCursor) : serverCursor;
      }
      return reported || serverCursor;
    }
    if (reported) return reported;
    const hasReg =
      room.simulation?.format === 'tournament' &&
      (room.simulation?.matchups?.length || 0) > 0;
    return {
      matchId: room.matchId ?? null,
      stage: hasReg ? 'regular' : 'finals',
      gameIdx: 0,
      playIdx: 0,
    };
  }

  allConnectedViewersAtFinal(room) {
    if (!room || room.phase !== 'showdown') return true;
    const serverCursor = this.getServerShowdownCursor(room);
    if (serverCursor && serverCursor.stage !== 'final') return false;
    const viewers = this.getConnectedViewerSocketIds(room);
    if (viewers.length === 0) return !serverCursor || serverCursor.stage === 'final';
    return viewers.every((sid) => this.getEffectiveViewerCursor(room, sid)?.stage === 'final');
  }

  queueHeldReaction(room, targetSocketId, rxPayload) {
    if (!room || !targetSocketId) return;
    room.heldReactions ??= new Map();
    const list = room.heldReactions.get(targetSocketId) || [];
    list.push({ ...rxPayload, _storedAt: Date.now() });
    if (list.length > 12) list.splice(0, list.length - 12);
    room.heldReactions.set(targetSocketId, list);
  }

  drainUnlockedReactions(room, socketId) {
    if (!room || !socketId || !room.heldReactions?.has(socketId)) return [];
    const viewerCursor =
      room.phase === 'showdown' ? this.getEffectiveViewerCursor(room, socketId) : null;
    const now = Date.now();
    const list = room.heldReactions.get(socketId) || [];
    const toDeliver = [];
    const stillHeld = [];
    for (const item of list) {
      if (now - (item._storedAt || 0) > 60_000) continue;
      if (room.phase !== 'showdown') {
        const { _storedAt, ...clean } = item;
        void _storedAt;
        toDeliver.push(clean);
        continue;
      }
      const vis = classifySpoilerVisibility(item.cursor, viewerCursor, room.matchId);
      if (vis === 'visible') {
        // Avoid stale burst from long-ago games; deliver recent ones or final-stage reactions
        const ageMs = now - (item._storedAt || 0);
        const sameStageGame =
          item.cursor?.stage === 'final' ||
          (item.cursor?.stage === viewerCursor?.stage &&
            item.cursor?.gameIdx === viewerCursor?.gameIdx);
        if (ageMs <= 45_000 && sameStageGame) {
          const { _storedAt, ...clean } = item;
          void _storedAt;
          toDeliver.push(clean);
        }
      } else {
        stillHeld.push(item);
      }
    }
    if (stillHeld.length > 0) room.heldReactions.set(socketId, stillHeld);
    else room.heldReactions.delete(socketId);
    return toDeliver.slice(-3);
  }

  updateViewerCursor(room, socketId, rawCursor) {
    if (!room || !socketId || room.phase !== 'showdown') {
      return { changed: false, unlockedChat: false, unlockedReactions: [] };
    }
    const normalized = normalizeShowdownCursor(rawCursor, room.matchId);
    if (!normalized) {
      return { changed: false, unlockedChat: false, unlockedReactions: [] };
    }
    const serverCursor = this.getServerShowdownCursor(room);
    const nextCursor =
      serverCursor && serverCursor.stage !== 'final'
        ? clampShowdownCursor(normalized, serverCursor)
        : normalized;

    const prevCursor = this.getEffectiveViewerCursor(room, socketId);
    room.viewerCursors ??= new Map();
    room.viewerCursors.set(socketId, nextCursor);

    // Check if any chat message visibility or quarantine count changed for this viewer
    let unlockedChat = false;
    for (const c of room.chat || []) {
      if (!c.cursor) continue;
      const before = classifySpoilerVisibility(c.cursor, prevCursor, room.matchId);
      const after = classifySpoilerVisibility(c.cursor, nextCursor, room.matchId);
      if (before !== after) {
        unlockedChat = true;
        break;
      }
    }
    const unlockedReactions = this.drainUnlockedReactions(room, socketId);
    return { changed: true, unlockedChat, unlockedReactions };
  }

  uniqueManagerName(room, rawName) {
    const base = (rawName || 'Hooper').trim().slice(0, 20) || 'Hooper';
    const norm = (s) => s.toLowerCase().replace(/\s+/g, '');
    const existing = new Set(room.managers.map((m) => norm(m.name)));
    if (!existing.has(norm(base))) return base;
    for (let i = 2; i < 99; i++) {
      const suffix = ` ${i}`;
      const candidate = `${base.slice(0, Math.max(1, 20 - suffix.length))}${suffix}`;
      if (!existing.has(norm(candidate))) return candidate;
    }
    return base;
  }

  joinRoom({ code, socketId, name, clientToken, memberId }) {
    const room = this.getRoom(code);
    if (!room) return { error: 'Room not found. Check the 4-letter code and try again.' };

    const cleanName = (name || 'Hooper').trim().slice(0, 20);

    // Reconnect by clientToken if available
    if (clientToken) {
      const existing = room.managers.find((m) => m.clientToken === clientToken);
      if (existing) {
        if (room.hostTransferTimeout && (room.playStyle === 'local' || clientToken === room.hostClientToken)) {
          clearTimeout(room.hostTransferTimeout);
          room.hostTransferTimeout = null;
        }
        if (room.playStyle === 'local') {
          room.hostSocketId = socketId;
          for (const m of room.managers) {
            if (!m.isBot) {
              m.socketId = socketId;
              m.connected = true;
            }
          }
        } else {
          existing.socketId = socketId;
          existing.connected = true;
          existing.disconnectedAt = null;
          if (clientToken === room.hostClientToken) {
            room.hostSocketId = socketId;
            room.hostName = existing.name;
          }
        }
        if (existing.leftAnnounced) {
          existing.leftAnnounced = false;
          this.addFeed(room, `${existing.name} is back.`, 'emerald');
        }
        this.emit(room);
        return { room, manager: existing, role: 'manager', reconnected: true };
      }
    }

    // Reconnect by socketId
    const bySock = room.managers.find((m) => m.socketId === socketId);
    if (bySock) {
      bySock.connected = true;
      bySock.disconnectedAt = null;
      this.emit(room);
      return { room, manager: bySock, role: 'manager' };
    }

    // Allow joining as manager in lobby if room has space (<6)
    if (room.phase === 'lobby' && room.playStyle === 'online' && !room.challenge && room.managers.length < 6) {
      const mgr = this.makeManager({ name: this.uniqueManagerName(room, cleanName), socketId, isBot: false });
      mgr.memberId = /^[a-zA-Z0-9_-]{8,64}$/.test(memberId || '') ? memberId : null;
      room.managers.push(mgr);
      this.enforceRoomConstraints(room);
      this.addFeed(room, `${mgr.name} joined the draft room.`, 'emerald');
      this.emit(room);
      return { room, manager: mgr, role: 'manager' };
    }

    // Otherwise join as spectator (can watch & vote!)
    const spec = { id: makeId('spec'), socketId, name: cleanName };
    room.spectators = room.spectators.filter((s) => s.socketId !== socketId);
    room.spectators.push(spec);
    this.addFeed(room, `${cleanName} joined as a spectator.`, 'blue');
    this.emit(room);
    return { room, spectator: spec, role: 'spectator' };
  }

  leaveRoom(code, socketId) {
    const room = this.getRoom(code);
    if (!room) return;

    let changed = false;
    const prevSpec = room.spectators.length;
    room.spectators = room.spectators.filter((s) => s.socketId !== socketId);
    if (room.spectators.length !== prevSpec) changed = true;
    room.viewerCursors?.delete(socketId);
    room.heldReactions?.delete(socketId);

    if (room.phase === 'lobby' && room.playStyle === 'online') {
      const idx = room.managers.findIndex((m) => m.socketId === socketId && !m.isBot);
      if (idx !== -1) {
        const [removed] = room.managers.splice(idx, 1);
        changed = true;
        const remainingHumans = room.managers.filter((m) => !m.isBot);
        if (remainingHumans.length === 0 && room.spectators.length === 0) {
          this.clearTimers(room);
          if (room.hostTransferTimeout) {
            clearTimeout(room.hostTransferTimeout);
            room.hostTransferTimeout = null;
          }
          this.rooms.delete(room.code);
          return;
        }
        if (room.hostSocketId === socketId) {
          if (room.hostTransferTimeout) {
            clearTimeout(room.hostTransferTimeout);
            room.hostTransferTimeout = null;
          }
          const next = remainingHumans.find((m) => m.connected && m.socketId) || remainingHumans[0];
          if (next) {
            room.hostSocketId = next.socketId;
            room.hostName = next.name;
            room.hostClientToken = next.clientToken;
          }
        }
        this.addFeed(room, `${removed.name} left the lobby.`, 'neutral');
      }
    } else {
      for (const m of room.managers) {
        if (m.socketId === socketId && !m.isBot) {
          this.markDisconnected(room, m);
          if (this.gameUnderway(room)) {
            m.leftAnnounced = true;
            this.addFeed(room, `${m.name} left.${room.phase === 'drafting' ? ' The draft plays on without them until they return.' : ''}`, 'amber');
          }
          changed = true;
        }
      }
      if (room.hostSocketId === socketId && room.playStyle === 'online') {
        if (room.hostTransferTimeout) {
          clearTimeout(room.hostTransferTimeout);
          room.hostTransferTimeout = null;
        }
        const next = room.managers.find((m) => m.connected && !m.isBot && m.socketId);
        if (next) {
          room.hostSocketId = next.socketId;
          room.hostName = next.name;
          room.hostClientToken = next.clientToken;
        }
      }
    }

    if (changed) {
      this.emit(room);
    }
  }

  gameUnderway(room) {
    return room.playStyle === 'online' && (room.phase === 'drafting' || room.phase === 'prep');
  }

  markDisconnected(room, manager) {
    manager.connected = false;
    manager.disconnectedAt = Date.now();
    if (room.playStyle !== 'online') return;
    room.rematchVotes?.delete(manager.id);
    const disconnectedAt = manager.disconnectedAt;
    const grace = setTimeout(() => {
      if (manager.connected || manager.disconnectedAt !== disconnectedAt || this.getRoom(room.code) !== room) return;
      if (this.gameUnderway(room) && !manager.leftAnnounced) {
        manager.leftAnnounced = true;
        this.addFeed(room, `${manager.name} lost connection.${room.phase === 'drafting' ? ' The draft plays on without them until they return.' : ''}`, 'amber');
        this.emit(room);
      }
      if (room.snake && !room.clockPaused) this.scheduleSnakeBotIfNeeded(room);
      if (room.phase === 'prep') this.readyAbsentManager(room, manager);
      if (room.phase === 'showdown') {
        this.checkSeasonVotes(room);
        this.emit(room);
      }
    // Node timers can fire 1ms early, and hasAbsentSeat would then say no with nothing left to retry.
    }, SEAT_GRACE_MS + 50);
    grace.unref?.();
  }

  hasAbsentSeat(room, manager) {
    return room.playStyle === 'online' && !manager.connected && manager.disconnectedAt != null &&
      Date.now() - manager.disconnectedAt >= SEAT_GRACE_MS;
  }

  readyAbsentManager(room, manager) {
    if (manager.isHostOnly || manager.prepReady || !this.hasAbsentSeat(room, manager)) return;
    manager.roster = optimizeRosterPositions(manager.roster, room.settings.oopPenaltyEnabled);
    manager.prepReady = true;
    this.addFeed(room, `${manager.name} disconnected. Their lineup is set for tip-off.`, 'neutral');
    if (room.managers.filter(drafter => !drafter.isHostOnly).every(drafter => drafter.prepReady)) this.enterShowdownPhase(room);
    else this.emit(room);
  }

  handleDisconnect(socketId) {
    for (const room of this.rooms.values()) {
      let changed = false;
      for (const m of room.managers) {
        if (m.socketId === socketId && !m.isBot) {
          this.markDisconnected(room, m);
          changed = true;
        }
      }
      const prevSpec = room.spectators.length;
      room.spectators = room.spectators.filter((s) => s.socketId !== socketId);
      if (room.spectators.length !== prevSpec) changed = true;
      room.viewerCursors?.delete(socketId);
      room.heldReactions?.delete(socketId);

      if (changed) {
        // Grace period (15s) before transferring host on disconnect so page reloads keep host!
        if (room.hostSocketId === socketId && room.playStyle === 'online') {
          if (room.hostTransferTimeout) clearTimeout(room.hostTransferTimeout);
          const disconnectedHostToken = room.hostClientToken;
          room.hostTransferTimeout = setTimeout(() => {
            room.hostTransferTimeout = null;
            if (!this.rooms.has(room.code)) return;
            const origHost = room.managers.find((m) => !m.isBot && m.clientToken === disconnectedHostToken);
            if (origHost && origHost.connected) return;
            const next = room.managers.find((m) => m.connected && !m.isBot && m.socketId);
            if (next) {
              room.hostSocketId = next.socketId;
              room.hostName = next.name;
              room.hostClientToken = next.clientToken;
              this.emit(room);
            }
          }, 15_000);
          if (typeof room.hostTransferTimeout.unref === 'function') {
            room.hostTransferTimeout.unref();
          }
        }
        this.emit(room);
      }

      // Clean up completely empty abandoned rooms after 20 min
      const anyConnected =
        room.managers.some((m) => !m.isBot && m.connected) || room.spectators.length > 0;
      if (!anyConnected && Date.now() - room.updatedAt > 20 * 60 * 1000) {
        this.clearTimers(room);
        if (room.hostTransferTimeout) {
          clearTimeout(room.hostTransferTimeout);
          room.hostTransferTimeout = null;
        }
        this.rooms.delete(room.code);
      }
    }
  }

  updateSettings(room, socketId, patch) {
    if (room.phase !== 'lobby') return { error: 'Settings can only be changed in the lobby.' };
    if (patch.leagueCode && !/^[A-Za-z0-9]{1,10}$/.test(patch.leagueCode)) {
      return { error: 'League codes have up to 10 letters or digits.' };
    }
    if (socketId !== room.hostSocketId) return { error: 'Only the host can change room settings.' };

    const prevRoster = room.settings.rosterSize;
    const prevMode = room.settings.mode;
    const allowedModes = [
      'blind-clue',
      'open-auction',
      'team-auction',
      'draft-class-auction',
      'mystery-stats',
      'sealed-bid',
      'salary-cap',
      'random-team-snake',
      'deep-cut-duel',
    ];
    const allowedPools = ALL_POOL_PRESETS;

    if (patch.poolPreset && allowedPools.includes(patch.poolPreset)) {
      const activeCount = Math.max(2, this.getActiveDrafters(room).length);
      const nextMode = patch.mode && allowedModes.includes(patch.mode) ? patch.mode : room.settings.mode;
      const nextExcl =
        patch.salaryCapExclusive !== undefined
          ? Boolean(patch.salaryCapExclusive)
          : Boolean(room.settings.salaryCapExclusive);
      const maxRoster = getMaxRosterSizeForRoom(nextMode, activeCount, { salaryCapExclusive: nextExcl });
      const rawRoster = patch.rosterSize !== undefined ? clampRosterSize(patch.rosterSize) : room.settings.rosterSize;
      const nextRoster = Math.min(rawRoster, maxRoster);
      const minPool = getMinPoolSizeForDraft(nextMode, activeCount, nextRoster, { salaryCapExclusive: nextExcl });
      const count = POOL_COUNTS[patch.poolPreset] || 0;
      if (minPool > 0 && count < minPool) {
        return {
          error: `${patch.poolPreset} pool (${count} players) is too small for ${activeCount} teams × ${nextRoster}P — need ${minPool}+.`,
        };
      }
    }

    if (patch.mode && allowedModes.includes(patch.mode)) {
      room.settings.mode = patch.mode;
      if (!supportsCustomHost(room.settings.mode)) {
        room.settings.hostMode = 'auto';
      }
      if (patch.startingBudget === undefined && patch.mode !== prevMode) {
        if (patch.mode === 'salary-cap' || prevMode === 'salary-cap') {
          room.settings.startingBudget = getRecommendedBudget(room.settings.rosterSize, room.settings.mode);
        }
      }
      if (patch.shotClockSeconds === undefined && patch.mode === 'deep-cut-duel' && prevMode !== 'deep-cut-duel') {
        room.settings.shotClockSeconds = 25;
      }
    }
    if (patch.rosterSize !== undefined) {
      room.settings.rosterSize = clampRosterSize(patch.rosterSize);
      if (prevRoster !== room.settings.rosterSize && patch.startingBudget === undefined) {
        room.settings.startingBudget = getRecommendedBudget(room.settings.rosterSize, room.settings.mode);
      }
    }
    if (patch.positionMode === 'strict' || patch.positionMode === 'flex') {
      room.settings.positionMode = patch.positionMode;
    }
    if (patch.poolPreset && allowedPools.includes(patch.poolPreset)) {
      room.settings.poolPreset = patch.poolPreset;
    }
    if (patch.startingBudget !== undefined) {
      room.settings.startingBudget = clamp(Math.round(Number(patch.startingBudget) || 20), 10, 120);
    }
    if (patch.budgetRule === 'shorts-zero' || patch.budgetRule === 'reserve-one') {
      room.settings.budgetRule = patch.budgetRule;
    }
    if (patch.shotClockSeconds !== undefined) {
      room.settings.shotClockSeconds = clamp(Math.round(Number(patch.shotClockSeconds) || 20), 6, 45);
    }
    if (patch.oopPenaltyEnabled !== undefined) {
      room.settings.oopPenaltyEnabled = Boolean(patch.oopPenaltyEnabled);
    }
    if (patch.leagueCode !== undefined) {
      const cleanCode = String(patch.leagueCode || '')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
      const changed = cleanCode !== room.settings.leagueCode;
      room.settings.leagueCode = cleanCode;
      if (changed) {
        room.leagueStandings = [];
        if (cleanCode && this.onLeagueFetch) {
          Promise.resolve(this.onLeagueFetch(cleanCode))
            .then((rows) => {
              if (room.settings.leagueCode === cleanCode && Array.isArray(rows)) {
                room.leagueStandings = rows;
                this.emit(room);
              }
            })
            .catch(() => {});
        }
      }
    }
    if (patch.minutesAllocationEnabled !== undefined) {
      room.settings.minutesAllocationEnabled = Boolean(patch.minutesAllocationEnabled);
    }
    if (patch.injuriesEnabled !== undefined) {
      room.settings.injuriesEnabled = Boolean(patch.injuriesEnabled);
    }
    if (patch.allowForceDump !== undefined) {
      room.settings.allowForceDump = Boolean(patch.allowForceDump);
    }
    if (patch.powerUpsEnabled !== undefined) {
      room.settings.powerUpsEnabled = Boolean(patch.powerUpsEnabled);
    }
    if (patch.packageDealsEnabled !== undefined) {
      room.settings.packageDealsEnabled = Boolean(patch.packageDealsEnabled);
    }
    if (patch.salaryCapExclusive !== undefined) {
      room.settings.salaryCapExclusive = Boolean(patch.salaryCapExclusive);
    }
    if (patch.seasonVariantsEnabled !== undefined) {
      room.settings.seasonVariantsEnabled = Boolean(patch.seasonVariantsEnabled);
    }
    if (patch.pureBallKnowledge !== undefined) {
      const pure = Boolean(patch.pureBallKnowledge);
      room.settings.pureBallKnowledge = pure;
      if (pure) {
        room.settings.showRatings = false;
        room.settings.showStats = false;
        if (room.settings.poolPreset !== 'current') {
          room.settings.seasonVariantsEnabled = true;
        }
      } else {
        room.settings.showRatings = true;
        room.settings.showStats = true;
      }
    }
    if (patch.showRatings !== undefined) {
      room.settings.showRatings = Boolean(patch.showRatings);
    }
    if (patch.showStats !== undefined) {
      room.settings.showStats = Boolean(patch.showStats);
    }
    if (patch.seriesLength !== undefined && [1, 3, 5, 7].includes(Number(patch.seriesLength))) {
      room.settings.seriesLength = Number(patch.seriesLength);
    }
    if (patch.blindRevealTiming === 'end' || patch.blindRevealTiming === 'on-win') {
      room.settings.blindRevealTiming = patch.blindRevealTiming;
    }
    if (patch.hostMode === 'auto' || patch.hostMode === 'custom-host') {
      room.settings.hostMode =
        patch.hostMode === 'custom-host' && supportsCustomHost(room.settings.mode)
          ? 'custom-host'
          : 'auto';
    }
    if (patch.allowSealedTableTalk !== undefined) {
      room.settings.allowSealedTableTalk = Boolean(patch.allowSealedTableTalk);
    }
    if (patch.allowSpectatorChat !== undefined) {
      room.settings.allowSpectatorChat = Boolean(patch.allowSpectatorChat);
    }

    this.enforceRoomConstraints(room);
    this.emit(room);
    return { ok: true };
  }

  addLocalManager(room, socketId, name) {
    if (room.phase !== 'lobby') return { error: 'Cannot add managers after draft starts.' };
    if (room.playStyle !== 'local') return { error: 'Local managers are only for Local mode.' };
    if (room.managers.length >= 6) return { error: 'Maximum 6 managers per room.' };
    const clean = this.uniqueManagerName(room, name || `Player ${room.managers.length + 1}`);
    const mgr = this.makeManager({ name: clean, socketId, isBot: false });
    room.managers.push(mgr);
    this.enforceRoomConstraints(room);
    this.emit(room);
    return { ok: true, manager: mgr };
  }

  renameManager(room, socketId, managerId, name) {
    const mgr = room.managers.find((m) => m.id === managerId);
    if (!mgr) return { error: 'Manager not found.' };
    if (room.playStyle === 'online' && mgr.socketId !== socketId && socketId !== room.hostSocketId) {
      return { error: 'Not allowed.' };
    }
    const clean = (name || '').trim().slice(0, 20);
    if (!clean) return { error: 'Name cannot be empty.' };
    mgr.name = clean;
    this.emit(room);
    return { ok: true };
  }

  addBot(room, socketId) {
    if (room.phase !== 'lobby') return { error: 'Cannot add bots after draft starts.' };
    if (socketId !== room.hostSocketId) return { error: 'Only the host can add bots.' };
    if (room.managers.length >= 6) return { error: 'Maximum 6 managers per room.' };

    const usedNames = new Set(room.managers.map((m) => m.name));
    const pick = BOT_ROSTER.find((b) => !usedNames.has(b.name)) || {
      name: `CPU GM ${room.managers.length + 1}`,
      personality: 'balanced',
    };
    const bot = this.makeManager({
      name: pick.name,
      socketId: null,
      isBot: true,
      botPersonality: pick.personality,
    });
    room.managers.push(bot);
    this.enforceRoomConstraints(room);
    this.addFeed(room, `${bot.name} joined the lobby.`, 'blue');
    this.emit(room);
    return { ok: true, manager: bot };
  }

  removeManager(room, socketId, managerId) {
    if (room.phase !== 'lobby') return { error: 'Cannot remove managers after draft starts.' };
    if (socketId !== room.hostSocketId) return { error: 'Only the host can remove managers.' };
    if (room.managers.length <= 1) return { error: 'At least one manager is required.' };
    const idx = room.managers.findIndex((m) => m.id === managerId);
    if (idx === -1) return { error: 'Manager not found.' };
    const target = room.managers[idx];
    // Don't accidentally remove the online host's own seat
    if (room.playStyle === 'online' && target.socketId === room.hostSocketId && !target.isBot) {
      return { error: 'Host cannot remove themselves.' };
    }
    room.managers.splice(idx, 1);
    this.enforceRoomConstraints(room);
    this.emit(room);
    return { ok: true };
  }

  getActiveDrafters(room) {
    // In online custom-host mode, the host acts as dedicated Auctioneer
    if (
      room.playStyle === 'online' &&
      room.settings.hostMode === 'custom-host' &&
      supportsCustomHost(room.settings.mode)
    ) {
      return room.managers.filter((m) => m.socketId !== room.hostSocketId || m.isBot);
    }
    return room.managers;
  }

  startDraft(room, socketId) {
    if (socketId !== room.hostSocketId) return { error: 'Only the host can start the draft.' };

    const activeDrafters = this.getActiveDrafters(room);
    if (activeDrafters.length < 2) {
      return { error: 'Add at least 2 players (or a CPU Bot) to tip off!' };
    }

    this.enforceRoomConstraints(room);
    let exclusiveBoard = null;
    if (room.settings.mode === 'salary-cap' && room.settings.salaryCapExclusive) {
      const { rosterSize, startingBudget, poolPreset, seasonVariantsEnabled } = room.settings;
      const perTier = Math.max(5, Math.ceil((activeDrafters.length * rosterSize + 5) / 5));
      exclusiveBoard = replayCapTiers(room.challenge?.board, room.settings) || buildSalaryCapBoard(poolPreset, perTier, { seasonVariantsEnabled: Boolean(seasonVariantsEnabled) });
      const emptySeats = activeDrafters.map(manager => ({ id: manager.id, budget: startingBudget, capPicks: [] }));
      const cheapest = [...exclusiveBoard].sort((a, b) => a.cost - b.cost).find(tier => tier.players.length);
      if (!cheapest || !canCompleteExclusiveBoard(exclusiveBoard, {}, emptySeats, rosterSize, emptySeats[0].id, cheapest.players[0].id)) {
        return { error: 'The cap is too low for every team to finish this exclusive board. Raise the budget or choose a shared board.' };
      }
    }
    this.clearTimers(room);
    room.phase = 'drafting';
    room.matchId = 'M' + randomUUID().replace(/-/g, '').slice(0, 15).toUpperCase();
    room.rematchVotes = new Set();
    room.leagueSave = null;
    room.showdownPlayback = null;
    room.clockPaused = false;
    room.roundNumber = 0;
    room.spinNonce = 0;
    room.leftoverTurnCursor = 0;
    room.turnStartCursor = 0;
    room.draftedIds = new Set();
    room.draftedBaseKeys = new Set();
    room.poolPlayers = getPoolPlayers(room.settings.poolPreset, {
      seasonVariantsEnabled: Boolean(room.settings.seasonVariantsEnabled),
    });
    room.deck = room.challenge
      ? replayDeck(room.challenge.board, room.poolPlayers)
      : buildBalancedDraftDeck(
          room.poolPlayers,
          activeDrafters.length,
          room.settings.rosterSize,
          room.settings.poolPreset
        );
    room.boardLog = createBoardLog(room.deck);
    room.challengeSave = null;
    room.auction = null;
    room.snake = null;
    room.salaryCap = null;
    room.deepCut = null;
    room.sessionRecordedForDraft = false;
    room.lastDraftWinnerKey = null;
    room.lastSoldBanner = null;
    room.revealQueue = [];
    room.revealedHistory = [];
    room.currentReveal = null;
    room.simulation = null;
    room.showdownPlayback = null;
    room.chat = [];
    room.viewerCursors = new Map();
    room.heldReactions = new Map();
    room.votes = {};
    room.pendingTrades = [];
    room.leagueRecordedForDraft = false;
    room.sessionRecordedForDraft = false;

    // Ensure every active drafter has fresh budget & roster; host in custom-host gets empty observer roster
    for (const m of room.managers) {
      m.budget = room.settings.startingBudget;
      m.roster = createEmptyRoster(room.settings.rosterSize, room.settings.positionMode);
      m.passedCurrent = false;
      m.wildcardUsed = false;
      m.powerUpUsed = false;
      m.manualLineup = false;
      m.frozenUntil = 0;
      m.capPicks = [];
      m.capLocked = false;
      m.prepReady = false;
      m.closingSlots = [0, 1, 2, 3, 4];
      m.isHostOnly =
        room.playStyle === 'online' &&
        room.settings.hostMode === 'custom-host' &&
        supportsCustomHost(room.settings.mode) &&
        m.socketId === room.hostSocketId &&
        !m.isBot;
    }

    this.addFeed(
      room,
      `TIP OFF! ${room.settings.rosterSize}-player draft • $${room.settings.startingBudget} budget • ${MODE_NAMES[room.settings.mode] || room.settings.mode}`,
      'gold'
    );

    if (room.settings.mode === 'deep-cut-duel') {
      this.initDeepCutDuel(room);
    } else if (room.settings.mode === 'random-team-snake') {
      this.initSnakeDraft(room);
    } else if (room.settings.mode === 'salary-cap') {
      this.initSalaryCapDraft(room, exclusiveBoard);
    } else if (room.settings.mode === 'team-auction' || room.settings.mode === 'draft-class-auction') {
      this.startNextTeamAuctionRound(room);
    } else if (
      room.playStyle === 'online' &&
      room.settings.hostMode === 'custom-host' &&
      supportsCustomHost(room.settings.mode)
    ) {
      // Wait for host to put first player on the block (or host can click Auto-Draw)
      room.auction = {
        status: 'awaiting-host',
        roundNumber: 0,
        player: null,
        customClue: null,
        cluesShown: 1,
        highBid: 0,
        highBidderId: null,
        highBidderName: null,
        bidsHistory: [],
        timeLeft: room.settings.shotClockSeconds,
        maxTime: room.settings.shotClockSeconds,
        phaseLabel: 'HOST PICKING NEXT PLAYER',
        sealedBids: {},
        sealedRevealed: false,
      };
      this.emit(room);
    } else {
      this.startNextAuctionRound(room);
    }

    if (this.onDraftStart && room.playStyle === 'online') {
      const people = room.managers.filter((m) => !m.isBot && m.connected).length;
      if (people >= 2) {
        try {
          this.onDraftStart({ matchId: room.matchId, people });
        } catch {}
      }
    }

    return { ok: true };
  }

  getRemainingDrafters(room) {
    return room.managers.filter((m) => !m.isHostOnly && !isRosterFull(m.roster));
  }

  drawNextDeckPlayer(room) {
    while (room.deck.length > 0) {
      const candidate = room.deck.pop();
      const baseKey = getPlayerBaseKey(candidate);
      if (!room.draftedIds.has(candidate.id) && !room.draftedBaseKeys?.has(baseKey)) {
        return candidate;
      }
    }
    // Deck ran dry after passes: bring back an undrafted player from this draft's pool, then from everyone
    const undrafted = (list) => shuffle(
      (list || []).filter((p) => !room.draftedIds.has(p.id) && !room.draftedBaseKeys?.has(getPlayerBaseKey(p)))
    )[0];
    return undrafted(room.poolPlayers) || undrafted(PLAYERS) || PLAYERS[0];
  }

  // Empty spots get bench players. Handing out whoever was next in the deck (often a 95) let
  // someone who never bid win as often as someone who did.
  drawLeftoverPlayer(room, manager) {
    const open = (p) => !room.draftedIds.has(p.id) && !room.draftedBaseKeys?.has(getPlayerBaseKey(p));
    const bench = (list) => (list || []).filter((p) => p.ovr <= LEFTOVER_MAX_OVR && open(p));
    // From the top of the deck, so a shared challenge board deals everyone the same ones.
    const fromDeck = bench(room.deck).reverse();
    const choices = fromDeck.length ? fromDeck : bench(PLAYERS);
    const fits = (p) => manager.roster.some((s) => !s.pick && evaluateSlotFit(p, s.slotType, true).fit === 'natural');
    const player = choices.find(fits) || choices[0];
    if (!player) return this.drawNextDeckPlayer(room);
    room.deck = (room.deck || []).filter((p) => p !== player);
    return player;
  }

  awardPlayerToManager(
    room,
    manager,
    player,
    pricePaid,
    { source = 'auction', customClue = null, cluesShown = 1, forcedBy = null, forcedCost = 0, preferredSlotIndex = null } = {}
  ) {
    room.draftedIds.add(player.id);
    if (!room.draftedBaseKeys) room.draftedBaseKeys = new Set();
    room.draftedBaseKeys.add(getPlayerBaseKey(player));
    const blindEnd = isBlindLikeMode(room.settings.mode) && room.settings.blindRevealTiming === 'end';
    let slotIdx = -1;
    if (
      preferredSlotIndex !== null &&
      preferredSlotIndex !== undefined &&
      !forcedBy
    ) {
      const idx = Number(preferredSlotIndex);
      if (Number.isInteger(idx) && idx >= 0 && idx < manager.roster.length && !manager.roster[idx].pick) {
        slotIdx = idx;
        manager.manualLineup = true;
      }
    }
    if (slotIdx === -1) {
      slotIdx = blindEnd ? findBlindSlotIndex(manager.roster) : findBestSlotIndex(manager.roster, player);
    }
    if (slotIdx === -1) return null;

    if (forcedBy) {
      // The forcing manager pays the cash, while the target manager receives the player at $0!
      forcedBy.budget = Math.max(0, forcedBy.budget - forcedCost);
    } else {
      manager.budget = Math.max(0, manager.budget - pricePaid);
    }

    const pickId = makeId('pk');
    const slot = manager.roster[slotIdx];
    const clueShown = customClue || (room.settings.mode === 'mystery-stats'
      ? `${player.stats.ppg} PPG • ${player.stats.rpg} RPG • ${player.stats.apg} APG`
      : player.clues[0]);

    const options = room.snake?.availablePlayers || room.auction?.teamPlayers || [];
    const alternative = options.filter(candidate => candidate.id !== player.id).map(candidate => ({
      name: candidate.name,
      value: candidate.ovr - evaluateSlotFit(candidate, slot.slotType, room.settings.oopPenaltyEnabled).penalty,
    })).sort((a, b) => b.value - a.value)[0];
    const createdPick = {
      pickId,
      alternative: alternative?.name ?? null,
      player,
      pricePaid: forcedBy ? 0 : pricePaid,
      revealed: !blindEnd,
      clueShown,
      customClue,
      cluesShown,
      revealMode: room.settings.mode,
      source: forcedBy ? 'forced' : source,
      forcedByName: forcedBy ? forcedBy.name : null,
      forcedCost: forcedBy ? forcedCost : 0,
    };
    slot.pick = createdPick;

    // Only auto-optimize bot rosters; preserve human players' manual slot placements!
    if (!blindEnd && manager.isBot) {
      manager.roster = optimizeRosterPositions(manager.roster, room.settings.oopPenaltyEnabled);
    }

    if (blindEnd) {
      room.revealQueue.push({
        managerId: manager.id,
        managerName: manager.name,
        slotIndex: slotIdx,
        slotType: slot.slotType,
        pickId,
      });
    }

    const displayName = blindEnd ? 'MYSTERY PLAYER' : player.name;
    const showRatings = room.settings.showRatings !== false;
    const showStats = room.settings.showStats !== false;
    room.lastSoldBanner = {
      id: makeId('sold'),
      managerId: manager.id,
      managerName: manager.name,
      pricePaid: forcedBy ? forcedCost : pricePaid,
      source: forcedBy ? 'forced' : source,
      forcedByName: forcedBy ? forcedBy.name : null,
      isHidden: blindEnd,
      player: sanitizePlayerPublic(player, {
        hideIdentity: blindEnd,
        showRatings,
        showStats,
        cluesShown,
        customClue,
        mode: room.settings.mode,
      }),
    };

    if (forcedBy) {
      this.addFeed(
        room,
        `${forcedBy.name} paid $${forcedCost} to FORCE ${displayName} onto ${manager.name}!`,
        'red'
      );
    } else {
      const sourceTag = source === 'leftover' ? ' (Leftover Deal)' : source === 'snake' ? ' (Drafted)' : '';
      this.addFeed(
        room,
        `${manager.name} landed ${displayName} for $${pricePaid}${sourceTag}!`,
        blindEnd ? 'gold' : 'emerald'
      );
    }

    return createdPick;
  }

  // Handle end-of-draft & one-by-one leftover player dealing so the draft never skips straight to the end!
  checkDraftProgressOrRemainders(room) {
    const remaining = this.getRemainingDrafters(room);

    // 1. Everyone is full!
    if (remaining.length === 0) {
      this.finishDraftingPhase(room);
      return true;
    }

    // 2. Only ONE manager still has open slots -> deal next leftover player ONE BY ONE
    if (remaining.length === 1) {
      if (room.settings.mode === 'team-auction' || room.settings.mode === 'draft-class-auction') {
        this.dealNextTeamLeftoverStep(room, remaining);
      } else {
        this.dealNextLeftoverStep(room, remaining);
      }
      return true;
    }

    // 3. Everyone remaining has $0 budget -> deal next leftover player ONE BY ONE in turn order
    const anyCanAfford = remaining.some((m) => getMaxLegalBid(m, room.settings.budgetRule) > 0);
    if (!anyCanAfford && room.settings.mode !== 'random-team-snake' && room.settings.mode !== 'salary-cap') {
      if (room.settings.mode === 'team-auction' || room.settings.mode === 'draft-class-auction') {
        this.dealNextTeamLeftoverStep(room, remaining);
      } else {
        this.dealNextLeftoverStep(room, remaining);
      }
      return true;
    }

    return false;
  }

  getValidTeamsInPool(room) {
    const sourcePool = Array.isArray(room.poolPlayers) && room.poolPlayers.length > 0 ? room.poolPlayers : PLAYERS;
    const counts = new Map();
    for (const p of sourcePool) {
      if (room.draftedIds.has(p.id)) continue;
      counts.set(p.team, (counts.get(p.team) || 0) + 1);
    }
    // Fallback to global pool only if an era pool runs completely dry
    if (counts.size === 0) {
      for (const p of PLAYERS) {
        if (room.draftedIds.has(p.id)) continue;
        counts.set(p.team, (counts.get(p.team) || 0) + 1);
      }
    }
    const multipleChoices = [...counts].filter(([, count]) => count > 1);
    const eligible = multipleChoices.length ? multipleChoices : [...counts];
    return eligible.map(([code, count]) => ({ ...getTeamInfo(code), remaining: count }));
  }

  getAvailableTeamPlayers(room, teamCode) {
    const sourcePool = Array.isArray(room.poolPlayers) && room.poolPlayers.length > 0 ? room.poolPlayers : PLAYERS;
    let list = sourcePool.filter((p) => p.team === teamCode && !room.draftedIds.has(p.id));
    if (list.length === 0) {
      list = PLAYERS.filter((p) => p.team === teamCode && !room.draftedIds.has(p.id));
    }
    return list.sort((a, b) => b.ovr - a.ovr);
  }

  // Draft Class & Team Spin Auction share the exact same wheel + bid-for-rights + pick engine!
  getValidDraftClassesInPool(room) {
    const sourcePool = Array.isArray(room.poolPlayers) && room.poolPlayers.length > 0 ? room.poolPlayers : PLAYERS;
    const counts = new Map();
    for (const p of sourcePool) {
      if (room.draftedIds.has(p.id) || !p.stats?.draftYear) continue;
      counts.set(p.stats.draftYear, (counts.get(p.stats.draftYear) || 0) + 1);
    }
    let years = [];
    for (const minSize of [5, 4, 3, 2, 1]) {
      years = Array.from(counts.entries())
        .filter(([, c]) => c >= minSize)
        .map(([y]) => y);
      if (years.length > 0) break;
    }
    if (years.length === 0) {
      const globalCounts = new Map();
      for (const p of PLAYERS) {
        if (room.draftedIds.has(p.id) || !p.stats?.draftYear) continue;
        globalCounts.set(p.stats.draftYear, (globalCounts.get(p.stats.draftYear) || 0) + 1);
      }
      years = Array.from(globalCounts.keys());
    }
    return years.map((yr) => ({
      code: String(yr),
      name: `Class of ${yr}`,
      color: '#0F4C81',
      accent: '#F59E0B',
      year: yr,
    }));
  }

  getAvailableDraftClassPlayers(room, year) {
    const sourcePool = Array.isArray(room.poolPlayers) && room.poolPlayers.length > 0 ? room.poolPlayers : PLAYERS;
    let list = sourcePool.filter((p) => p.stats?.draftYear === year && !room.draftedIds.has(p.id));
    if (list.length === 0) {
      list = PLAYERS.filter((p) => p.stats?.draftYear === year && !room.draftedIds.has(p.id));
    }
    return list.sort((a, b) => b.ovr - a.ovr);
  }

  // ====================== SALARY CAP BUILDER MODE ======================
  initSalaryCapDraft(room, preparedBoard = null) {
    this.clearTimers(room);
    const cap = room.settings.startingBudget || getRecommendedBudget(room.settings.rosterSize, 'salary-cap');
    const exclusive = Boolean(room.settings.salaryCapExclusive);
    const activeDrafters = this.getActiveDrafters(room);

    if (exclusive) {
      const totalPicks = activeDrafters.length * room.settings.rosterSize;
      const perTier = Math.max(5, Math.ceil((totalPicks + 5) / 5));
      const tiers = preparedBoard || buildSalaryCapBoard(room.settings.poolPreset, perTier, {
        seasonVariantsEnabled: Boolean(room.settings.seasonVariantsEnabled),
      });
      if (room.boardLog) room.boardLog.capTiers = capTierIds(tiers);
      const turnOrder = [];
      for (let r = 0; r < room.settings.rosterSize; r++) {
        const roundList = r % 2 === 0 ? activeDrafters : [...activeDrafters].reverse();
        for (const m of roundList) {
          turnOrder.push({ round: r + 1, managerId: m.id, managerName: m.name });
        }
      }
      for (const m of activeDrafters) {
        m.budget = cap;
        m.capPicks = [];
        m.capLocked = false;
      }
      const maxTime = clamp(Math.round(Number(room.settings.shotClockSeconds) || 20), 6, 45);
      room.salaryCap = {
        cap,
        tiers,
        exclusive: true,
        turnOrder,
        pickIndex: 0,
        claimedBy: {},
        timeLeft: maxTime,
        deadlineAt: Date.now() + maxTime * 1000,
        maxTime,
        status: 'building',
      };
      this.addFeed(room, `EXCLUSIVE SALARY CAP! Snake draft off the board under $${cap}!`, 'gold');
      this.emit(room);

      room.timers.clockInterval = setInterval(() => {
        if (!room.salaryCap || room.salaryCap.status !== 'building') {
          clearInterval(room.timers.clockInterval);
          room.timers.clockInterval = null;
          return;
        }
        if (room.clockPaused) return;
        room.salaryCap.timeLeft = remainingSeconds(room.salaryCap);
        if (room.salaryCap.timeLeft <= 0) {
          const turn = room.salaryCap.turnOrder[room.salaryCap.pickIndex];
          const mgr = turn ? room.managers.find((m) => m.id === turn.managerId) : null;
          if (mgr) {
            const autoId = this.pickBestExclusiveCapPlayerId(room, mgr);
            if (autoId) {
              this.pickExclusiveSalaryCapPlayer(room, null, { managerId: mgr.id, playerId: autoId, isAuto: true });
              return;
            }
          }
          this.finalizeSalaryCapDraft(room);
        } else {
          this.emit(room);
        }
      }, 1000);

      this.scheduleExclusiveCapBotIfNeeded(room);
      return;
    }

    const tiers = replayCapTiers(room.challenge?.board, room.settings) || buildSalaryCapBoard(room.settings.poolPreset, 5, {
      seasonVariantsEnabled: Boolean(room.settings.seasonVariantsEnabled),
    });
    if (room.boardLog) room.boardLog.capTiers = capTierIds(tiers);
    room.salaryCap = {
      cap,
      tiers,
      exclusive: false,
      timeLeft: 90,
      deadlineAt: Date.now() + 90_000,
      maxTime: 90,
      status: 'building',
    };
    this.addFeed(room, `SALARY CAP OPEN! Build a ${room.settings.rosterSize}-man squad under $${cap}!`, 'gold');
    this.emit(room);

    room.timers.clockInterval = setInterval(() => {
      if (!room.salaryCap || room.salaryCap.status !== 'building') {
        clearInterval(room.timers.clockInterval);
        room.timers.clockInterval = null;
        return;
      }
      if (room.clockPaused) return;
      room.salaryCap.timeLeft = remainingSeconds(room.salaryCap);
      if (room.salaryCap.timeLeft <= 0) {
        clearInterval(room.timers.clockInterval);
        room.timers.clockInterval = null;
        this.finalizeSalaryCapDraft(room);
      } else {
        this.emit(room);
      }
    }, 1000);

    this.scheduleSharedCapBots(room);
  }

  isLegalExclusiveCapPick(room, managerId, playerId) {
    const { tiers, claimedBy } = room.salaryCap;
    return canCompleteExclusiveBoard(tiers, claimedBy, room.managers, room.settings.rosterSize, managerId, playerId);
  }

  pickBestExclusiveCapPlayerId(room, mgr) {
    const sc = room.salaryCap;
    if (!sc) return null;
    const targets = createEmptyRoster(room.settings.rosterSize, room.settings.positionMode);
    for (const id of mgr.capPicks || []) {
      const player = sc.tiers.flatMap(tier => tier.players).find(candidate => candidate.id === id);
      const index = player ? findBestSlotIndex(targets, player) : -1;
      if (index !== -1) targets[index].pick = { player };
    }
    const open = targets.filter(slot => !slot.pick);
    const utility = player => Math.max(...open.map(slot =>
      player.ovr - evaluateSlotFit(player, slot.slotType, room.settings.oopPenaltyEnabled).penalty
    ));
    const candidates = sc.tiers.flatMap(tier => tier.players).filter(player => !sc.claimedBy[player.id]);
    candidates.sort((a, b) => utility(b) - utility(a));
    return candidates.find(player => this.isLegalExclusiveCapPick(room, mgr.id, player.id))?.id ?? null;
  }

  scheduleExclusiveCapBotIfNeeded(room) {
    const sc = room.salaryCap;
    if (!sc || !sc.exclusive || sc.status !== 'building' || room.phase !== 'drafting') return;
    const turn = sc.turnOrder[sc.pickIndex];
    if (!turn) return;
    const mgr = room.managers.find((m) => m.id === turn.managerId);
    if (!mgr || !mgr.isBot) return;
    this.scheduleBot(room, () => {
      if (room.phase !== 'drafting' || room.salaryCap?.status !== 'building') return;
      const curTurn = room.salaryCap.turnOrder[room.salaryCap.pickIndex];
      if (!curTurn || curTurn.managerId !== mgr.id) return;
      const pid = this.pickBestExclusiveCapPlayerId(room, mgr);
      if (pid) this.pickExclusiveSalaryCapPlayer(room, null, { managerId: mgr.id, playerId: pid });
    }, 950 + Math.random() * 650);
  }

  pickExclusiveSalaryCapPlayer(room, socketId, { managerId, playerId, isAuto = false } = {}) {
    if (!isAuto && room.clockPaused) {
      return { error: 'Draft clock is paused by the host.' };
    }
    const sc = room.salaryCap;
    if (room.phase !== 'drafting' || !sc || !sc.exclusive || sc.status !== 'building') {
      return { error: 'Exclusive salary cap draft is not active.' };
    }
    const turn = sc.turnOrder[sc.pickIndex];
    if (!turn) return { error: 'Draft already complete.' };
    const mgr = room.managers.find((m) => m.id === turn.managerId);
    if (!mgr || mgr.isHostOnly) return { error: 'Invalid turn manager.' };
    if (managerId && managerId !== mgr.id) return { error: `It is ${mgr.name}'s turn to pick!` };
    if (!isAuto && !this.canControlManager(room, socketId, mgr)) {
      return { error: `It is ${mgr.name}'s turn to pick!` };
    }
    if (sc.claimedBy[playerId]) return { error: 'That player has already been drafted!' };

    let found = null;
    for (const tier of sc.tiers) {
      const p = tier.players.find((x) => x.id === playerId);
      if (p) {
        found = { player: p, cost: tier.cost };
        break;
      }
    }
    if (!found) return { error: 'Player not found on the board.' };

    const remAfter = Math.max(0, room.settings.rosterSize - (mgr.capPicks?.length || 0) - 1);
    const maxAffordable = Math.max(0, mgr.budget - remAfter);
    if (found.cost > maxAffordable) {
      return { error: `Over budget! Keep at least $1 per remaining slot (max $${maxAffordable}).` };
    }

    if (!this.isLegalExclusiveCapPick(room, mgr.id, playerId)) {
      return { error: 'That pick leaves a team unable to fill its roster within the cap.' };
    }

    sc.claimedBy[playerId] = { managerId: mgr.id, managerName: mgr.name, cost: found.cost };
    if (!Array.isArray(mgr.capPicks)) mgr.capPicks = [];
    mgr.capPicks.push(playerId);
    mgr.budget -= found.cost;
    sc.pickIndex += 1;
    resetClock(sc, sc.maxTime);
    this.addFeed(room, `${mgr.name} drafted ${found.player.name} ($${found.cost}) off the board!`, 'emerald');

    if (sc.pickIndex >= sc.turnOrder.length) {
      for (const m of room.managers.filter((x) => !x.isHostOnly)) {
        m.capLocked = true;
      }
      this.finalizeSalaryCapDraft(room);
    } else {
      this.emit(room);
      this.scheduleExclusiveCapBotIfNeeded(room);
    }
    return { ok: true };
  }

  pickSmartSalaryCapSquad(tiers, need, cap, settings) {
    return chooseCapSquad(tiers, need, cap, settings);
  }

  scheduleSharedCapBots(room) {
    for (const bot of this.getActiveDrafters(room).filter(m => m.isBot && !m.capLocked)) {
      this.scheduleBot(room, () => {
        if (room.phase !== 'drafting' || room.salaryCap?.status !== 'building' || bot.capLocked) return;
        const { tiers, cap } = room.salaryCap;
        const playerIds = this.pickSmartSalaryCapSquad(tiers, room.settings.rosterSize, cap, room.settings);
        this.submitSalaryCapSquad(room, null, { managerId: bot.id, playerIds });
      }, 2200 + Math.random() * 1300);
    }
  }

  submitSalaryCapSquad(room, socketId, { managerId, playerIds }) {
    if (room.clockPaused) return { error: 'Draft clock is paused by the host.' };
    if (room.phase !== 'drafting' || !room.salaryCap || room.salaryCap.status !== 'building') {
      return { error: 'Salary cap board is not open.' };
    }
    const mgr = room.managers.find((m) => m.id === managerId);
    if (!mgr || mgr.isHostOnly) return { error: 'Invalid manager.' };
    if (!this.canControlManager(room, socketId, mgr)) return { error: 'You can only lock in your own squad.' };
    if (room.salaryCap.exclusive) return { error: 'Exclusive picks must be made on your turn.' };
    if (mgr.capLocked) return { error: 'Your squad is already locked.' };
    const need = room.settings.rosterSize;
    const unique = Array.from(new Set(Array.isArray(playerIds) ? playerIds : []));
    if (unique.length !== need) {
      return { error: `Select exactly ${need} players.` };
    }
    const boardMap = new Map();
    for (const tier of room.salaryCap.tiers) {
      for (const p of tier.players) {
        boardMap.set(p.id, { player: p, cost: tier.cost });
      }
    }
    let totalCost = 0;
    const validIds = [];
    for (const pid of unique) {
      const entry = boardMap.get(pid);
      if (!entry) return { error: 'Invalid player selection.' };
      totalCost += entry.cost;
      validIds.push(pid);
    }
    if (totalCost > room.salaryCap.cap) {
      return { error: `Over the $${room.salaryCap.cap} cap ($${totalCost} selected)!` };
    }

    mgr.capPicks = validIds;
    mgr.capLocked = true;
    mgr.budget = Math.max(0, room.salaryCap.cap - totalCost);
    this.addFeed(room, `${mgr.name} locked in their squad!`, 'emerald');

    const active = room.managers.filter((m) => !m.isHostOnly);
    if (active.every((m) => m.capLocked)) {
      this.finalizeSalaryCapDraft(room);
    } else {
      this.emit(room);
    }
    return { ok: true };
  }

  finalizeSalaryCapDraft(room) {
    this.clearTimers(room);
    if (!room.salaryCap) return;
    room.salaryCap.status = 'done';

    const boardMap = new Map();
    for (const tier of room.salaryCap.tiers) {
      for (const p of tier.players) {
        boardMap.set(p.id, { player: p, cost: tier.cost });
      }
    }

    for (const m of room.managers.filter((x) => !x.isHostOnly)) {
      let ids;
      if (room.salaryCap.exclusive) {
        ids = Array.isArray(m.capPicks) ? [...m.capPicks] : [];
        while (ids.length < room.settings.rosterSize) {
          const autoId = this.pickBestExclusiveCapPlayerId(room, m);
          if (!autoId) break;
          const entry = boardMap.get(autoId);
          room.salaryCap.claimedBy[autoId] = { managerId: m.id, managerName: m.name, cost: entry?.cost || 0 };
          ids.push(autoId);
          m.capPicks = ids;
          m.budget = Math.max(0, m.budget - (entry?.cost || 0));
        }
      } else {
        ids =
          m.capLocked && m.capPicks.length === room.settings.rosterSize
            ? m.capPicks
            : this.pickSmartSalaryCapSquad(room.salaryCap.tiers, room.settings.rosterSize, room.salaryCap.cap, room.settings);
      }
      m.roster = createEmptyRoster(room.settings.rosterSize, room.settings.positionMode);
      let spent = 0;
      for (const pid of ids) {
        const entry = boardMap.get(pid);
        if (!entry) continue;
        spent += entry.cost;
        const idx = findBestSlotIndex(m.roster, entry.player);
        if (idx !== -1) {
          m.roster[idx].pick = {
            pickId: makeId('pk'),
            player: entry.player,
            pricePaid: entry.cost,
            revealed: true,
            clueShown: `$${entry.cost} tier pick`,
            source: 'auction',
            forcedByName: null,
            forcedCost: 0,
          };
        }
      }
      m.budget = Math.max(0, room.salaryCap.cap - spent);
      if (m.isBot || !room.settings.pureBallKnowledge) {
        m.roster = optimizeRosterPositions(m.roster, room.settings.oopPenaltyEnabled);
      }
    }

    room.salaryCap = null;
    this.enterPrepPhase(room);
  }

  // ====================== POWER-UPS & AUTO-OPTIMIZE ======================
  usePowerUp(room, socketId, { managerId, type, targetManagerId }) {
    if (!room.settings.powerUpsEnabled) return { error: 'Power-Ups are disabled in this room.' };
    const mgr = room.managers.find((m) => m.id === managerId);
    if (!mgr || mgr.isHostOnly) return { error: 'Invalid manager.' };
    if (!this.canControlManager(room, socketId, mgr)) {
      return { error: 'You can only use your own power-up.' };
    }
    if (mgr.powerUpUsed) return { error: 'You already used your 1-per-game power-up!' };

    if (type === 'respin') {
      if (
        room.phase !== 'drafting' ||
        !room.auction ||
        (room.auction.status !== 'open' && room.auction.status !== 'sealed-open')
      ) {
        return { error: 'Re-Spin can only be used during open bidding.' };
      }
      mgr.powerUpUsed = true;
      this.addFeed(room, `${mgr.name} used Re-Spin.`, 'gold');
      this.clearTimers(room);
      if (room.settings.mode === 'team-auction' || room.settings.mode === 'draft-class-auction') {
        this.startNextTeamAuctionRound(room);
      } else {
        this.startNextAuctionRound(room);
      }
      return { ok: true };
    }

    if (type === 'freeze') {
      if (room.phase !== 'drafting' || !room.auction || room.auction.status !== 'open') {
        return { error: 'Freeze can only be used during open bidding.' };
      }
      const target = room.managers.find((m) => m.id === targetManagerId && !m.isHostOnly && m.id !== mgr.id);
      if (!target) return { error: 'Pick a valid opponent to freeze.' };
      mgr.powerUpUsed = true;
      target.frozenUntil = Date.now() + 6000;
      this.addFeed(room, `${mgr.name} froze ${target.name} for 6s.`, 'blue');
      this.emit(room);
      setTimeout(() => {
        if (this.rooms.has(room.code) && target.frozenUntil <= Date.now()) {
          this.emit(room);
        }
      }, 6150);
      return { ok: true };
    }

    if (type === 'blind-swap') {
      if (room.phase !== 'revealing') return { error: 'Blind Swap is used during the Grand Reveal!' };
      const target = room.managers.find((m) => m.id === targetManagerId && !m.isHostOnly && m.id !== mgr.id);
      if (!target) return { error: 'Pick a valid opponent to swap with.' };
      const myUnrev = mgr.roster.filter((s) => s.pick && !s.pick.revealed);
      const theirUnrev = target.roster.filter((s) => s.pick && !s.pick.revealed);
      if (!myUnrev.length || !theirUnrev.length) {
        return { error: 'Both teams need at least 1 unrevealed pick!' };
      }
      const slotA = myUnrev[Math.floor(Math.random() * myUnrev.length)];
      const slotB = theirUnrev[Math.floor(Math.random() * theirUnrev.length)];
      const tmp = slotA.pick;
      slotA.pick = slotB.pick;
      slotB.pick = tmp;

      // Update revealQueue metadata so the swapped picks flip under their new owners!
      for (const q of room.revealQueue) {
        if (q.pickId === slotA.pick.pickId) {
          q.managerId = mgr.id; q.managerName = mgr.name; q.slotIndex = slotA.slotIndex; q.slotType = slotA.slotType;
        } else if (q.pickId === slotB.pick.pickId) {
          q.managerId = target.id; q.managerName = target.name; q.slotIndex = slotB.slotIndex; q.slotType = slotB.slotType;
        }
      }

      mgr.powerUpUsed = true;
      this.addFeed(room, `${mgr.name} swapped a mystery pick with ${target.name}.`, 'gold');
      this.emit(room);
      return { ok: true };
    }

    return { error: 'Unknown power-up.' };
  }

  autoOptimizeRoster(room, socketId, managerId, scope = 'lineup', rotationSize = null) {
    if (room.showdownPlayback) return { error: 'This match uses the starting lineups from tip-off.' };
    const mgr = room.managers.find((m) => m.id === managerId);
    if (!mgr) return { error: 'Manager not found.' };
    if (!this.canControlManager(room, socketId, mgr)) {
      return { error: 'You can only optimize your own roster.' };
    }
    const cleanScope = ['lineup', 'minutes', 'both'].includes(scope) ? scope : 'lineup';
    if (cleanScope === 'minutes' && room.settings.minutesAllocationEnabled === false) {
      return { error: 'Minutes allocation is disabled in this room.' };
    }
    const sized = rotationSize !== null && rotationSize !== undefined;
    if (sized) {
      const largest = Math.min(10, mgr.roster.length);
      if (cleanScope === 'lineup') return { error: 'A rotation size only applies to minutes.' };
      if (!Number.isInteger(rotationSize) || rotationSize < 5 || rotationSize > largest) {
        return { error: largest > 5 ? `Pick a rotation of 5 to ${largest} players.` : 'Your team only has 5 players.' };
      }
    }
    const doLineup = cleanScope === 'lineup' || cleanScope === 'both';
    const doMinutes =
      (cleanScope === 'minutes' || cleanScope === 'both') &&
      room.settings.minutesAllocationEnabled !== false;

    if (doLineup) {
      mgr.roster = optimizeRosterPositions(mgr.roster, room.settings.oopPenaltyEnabled);
      mgr.manualLineup = true;
    }
    if (doMinutes) {
      const autoMins = optimizeRosterMinutes(mgr.roster, {
        injuriesEnabled: Boolean(room.settings.injuriesEnabled),
        rotationSize: sized ? rotationSize : null,
        fullGame: room.settings.rosterSize > 5,
      });
      mgr.roster.forEach((slot, idx) => {
        slot.minutes = autoMins[idx];
      });
      // Nobody sitting at 0m can stay in the Closing 5.
      if (mgr.roster.length > 5) mgr.closingSlots = reconcileClosingSlots(mgr.roster, normalizeClosingSlots(mgr.closingSlots, mgr.roster.length));
    }

    if (room.phase === 'prep') {
      mgr.prepReady = false;
    } else if (room.phase === 'showdown') {
      room.simulation = simulateShowdown(this.simTeams(room), room.settings.oopPenaltyEnabled, room.settings.seriesLength, {
        injuriesEnabled: Boolean(room.settings.injuriesEnabled),
      });
      this.recordSessionResult(room);
    }

    const msg =
      sized
        ? `${mgr.name} set a ${rotationSize}-man rotation.`
        : doLineup && doMinutes
        ? `${mgr.name} auto-set their lineup & rotation minutes!`
        : doMinutes
        ? `${mgr.name} auto-set their rotation minutes!`
        : `${mgr.name} auto-set their lineup!`;
    this.addFeed(room, msg, 'emerald');
    this.emit(room);
    return {
      ok: true,
      scope: cleanScope,
      minutes: mgr.roster.map((s) => s.minutes),
    };
  }

  setRosterMinutes(room, socketId, managerId, minutesBySlot) {
    if (room.showdownPlayback) return { error: 'This match uses the starting lineups from tip-off.' };
    if (room.settings.minutesAllocationEnabled === false) {
      return { error: 'Minutes allocation is disabled in this room.' };
    }
    const mgr = room.managers.find((m) => m.id === managerId);
    if (!mgr) return { error: 'Manager not found.' };
    if (!this.canControlManager(room, socketId, mgr)) {
      return { error: 'You can only set minutes for your own team.' };
    }
    if (!Array.isArray(mgr.roster) || mgr.roster.length === 0) {
      return { error: 'Roster is empty.' };
    }
    const normalized = normalizeMinutesArray(minutesBySlot, mgr.roster.length, {
      fullGame: room.settings.rosterSize > 5,
    });
    mgr.roster.forEach((slot, idx) => {
      slot.minutes = normalized[idx];
    });
    if (room.phase === 'prep') {
      mgr.prepReady = false;
    }

    if (room.phase === 'showdown') {
      room.simulation = simulateShowdown(this.simTeams(room), room.settings.oopPenaltyEnabled, room.settings.seriesLength, {
        injuriesEnabled: Boolean(room.settings.injuriesEnabled),
      });
      this.recordSessionResult(room);
      this.addFeed(room, `${mgr.name} updated rotation minutes — series re-simulated.`, 'amber');
    } else {
      this.addFeed(room, `${mgr.name} updated rotation minutes.`, 'blue');
    }
    this.emit(room);
    return { ok: true, minutes: normalized };
  }

  recordSessionResult(room) {
    if (!room.simulation) return;
    const active = room.managers.filter((m) => !m.isHostOnly);
    const champ = active.find((m) => m.id === room.simulation.championId);
    const champKey = champ ? champ.name.toLowerCase() : null;

    if (!room.sessionRecordedForDraft) {
      room.sessionRecordedForDraft = true;
      room.lastDraftWinnerKey = champKey;
      for (const m of active) {
        const key = m.name.toLowerCase();
        const met = calculateTeamMetrics(m.roster, room.settings.oopPenaltyEnabled);
        if (!room.sessionStats[key]) {
          room.sessionStats[key] = {
            name: m.name,
            titles: 0,
            draftsPlayed: 0,
            totalVotes: 0,
            bestTeamOvr: 0,
          };
        }
        const entry = room.sessionStats[key];
        entry.draftsPlayed += 1;
        if (met.teamOvr > entry.bestTeamOvr) entry.bestTeamOvr = met.teamOvr;
        if (m.id === room.simulation.championId) entry.titles += 1;
      }
      this.persistLeagueIfNeeded(room, active, room.simulation.championId);
      if (this.onDraftComplete) {
        try {
          const humans = active.filter((m) => !m.isBot).map((m) => ({
            socketId: m.socketId,
            memberId: m.memberId || null,
          }));
          if (humans.length > 0) this.onDraftComplete(humans, { matchId: room.matchId });
        } catch {}
      }
      // Champion first, then the standings order.
      const standings = room.simulation.standings;
      const order = [...active].sort((a, b) =>
        Number(b.id === room.simulation.championId) - Number(a.id === room.simulation.championId) ||
        standings.findIndex((team) => team.id === a.id) - standings.findIndex((team) => team.id === b.id));
      this.reportParticipants(room, order.map((manager, index) => {
        const standing = standings.find((team) => team.id === manager.id);
        return {
          manager,
          place: index + 1,
          won: manager.id === room.simulation.championId,
          wins: standing?.wins ?? 0,
          losses: standing?.losses ?? 0,
          ovr: calculateTeamMetrics(manager.roster, room.settings.oopPenaltyEnabled).teamOvr,
        };
      }));
      this.reportChallengeResult(room);
    } else {
      for (const m of active) {
        const key = m.name.toLowerCase();
        const met = calculateTeamMetrics(m.roster, room.settings.oopPenaltyEnabled);
        const entry = room.sessionStats[key];
        if (entry && met.teamOvr > entry.bestTeamOvr) entry.bestTeamOvr = met.teamOvr;
      }
      if (champKey && champKey !== room.lastDraftWinnerKey) {
        // Update title holder cleanly on re-sim without double-counting draftsPlayed
        if (room.lastDraftWinnerKey && room.sessionStats[room.lastDraftWinnerKey]) {
          room.sessionStats[room.lastDraftWinnerKey].titles = Math.max(0, room.sessionStats[room.lastDraftWinnerKey].titles - 1);
        }
        if (room.sessionStats[champKey]) {
          room.sessionStats[champKey].titles += 1;
        }
        room.lastDraftWinnerKey = champKey;
      }
    }
  }

  startNextTeamAuctionRound(room) {
    this.clearTimers(room);
    if (this.checkDraftProgressOrRemainders(room)) return;

    const isDraftClass = room.settings.mode === 'draft-class-auction';
    const validOptions = isDraftClass ? this.getValidDraftClassesInPool(room) : this.getValidTeamsInPool(room);
    const spunTeam = pickBoardSpin(room, validOptions, (option) => (isDraftClass ? option.year : option.code));
    const teamPlayers = isDraftClass
      ? this.getAvailableDraftClassPlayers(room, spunTeam.year)
      : this.getAvailableTeamPlayers(room, spunTeam.code);

    room.roundNumber += 1;
    room.spinNonce = (room.spinNonce || 0) + 1;
    for (const m of room.managers) {
      m.passedCurrent = isRosterFull(m.roster) || m.isHostOnly;
    }

    room.auction = {
      status: 'team-spinning',
      roundNumber: room.roundNumber,
      player: teamPlayers[0] || null, // used internally for bot value estimate
      spunTeam,
      spunClassYear: isDraftClass ? spunTeam.year : null,
      teamPlayers,
      spinNonce: room.spinNonce,
      customClue: null,
      cluesShown: 1,
      highBid: 0,
      highBidderId: null,
      highBidderName: null,
      bidIntent: 'take',
      forceTargetId: null,
      forceTargetName: null,
      bidsHistory: [],
      timeLeft: room.settings.shotClockSeconds,
      maxTime: room.settings.shotClockSeconds,
      phaseLabel: isDraftClass ? 'SPINNING NBA DRAFT CLASS...' : 'SPINNING NBA FRANCHISE...',
      sealedBids: {},
      sealedRevealed: false,
      sealedResults: null,
      pickerId: null,
      pickerName: null,
      pickPrice: 0,
      pickForcedById: null,
      pickForcedByName: null,
      isLeftoverPick: false,
    };

    this.addFeed(room, isDraftClass ? `Spinning Draft Class for Round #${room.roundNumber}...` : `Spinning team wheel for Round #${room.roundNumber}...`, 'blue');
    this.emit(room);

    room.timers.phaseTimeout = setTimeout(() => {
      if (room.phase !== 'drafting' || !room.auction || room.auction.status !== 'team-spinning') return;
      room.auction.status = 'open';
      room.auction.phaseLabel = `BID FOR ${spunTeam.name.toUpperCase()} PICK RIGHTS`;
      this.setInitialAuctionTurn(room);
      this.addFeed(room, `Landed on ${spunTeam.name} (${teamPlayers.length} available) — ${room.auction.activeTurnManagerName || 'first manager'} opens the bidding!`, 'gold');
      this.startAuctionClock(room);
      this.scheduleActiveTurnBot(room);
      this.emit(room);
    }, 1200);
  }

  dealNextTeamLeftoverStep(room, remainingList = null) {
    this.clearTimers(room);
    const remaining = remainingList || this.getRemainingDrafters(room);
    if (remaining.length === 0) {
      this.finishDraftingPhase(room);
      return false;
    }
    const target =
      remaining.length === 1
        ? remaining[0]
        : remaining[(room.leftoverTurnCursor++) % remaining.length];

    const isDraftClass = room.settings.mode === 'draft-class-auction';
    const validOptions = isDraftClass ? this.getValidDraftClassesInPool(room) : this.getValidTeamsInPool(room);
    const spunTeam = pickBoardSpin(room, validOptions, (option) => (isDraftClass ? option.year : option.code));
    const allPlayers = isDraftClass
      ? this.getAvailableDraftClassPlayers(room, spunTeam.year)
      : this.getAvailableTeamPlayers(room, spunTeam.code);
    // Free picks come from the end of the bench, whoever the wheel lands on
    const teamPlayers = [...allPlayers].sort((a, b) => a.ovr - b.ovr).slice(0, LEFTOVER_TEAM_CHOICES).reverse();
    const price = room.settings.budgetRule === 'reserve-one' && target.budget > 0 ? Math.min(1, target.budget) : 0;

    room.roundNumber += 1;
    room.spinNonce = (room.spinNonce || 0) + 1;
    room.auction = {
      status: 'team-picking',
      roundNumber: room.roundNumber,
      player: teamPlayers[0] || null,
      spunTeam,
      spunClassYear: isDraftClass ? spunTeam.year : null,
      teamPlayers,
      spinNonce: room.spinNonce,
      customClue: null,
      cluesShown: 1,
      highBid: price,
      highBidderId: target.id,
      highBidderName: target.name,
      bidIntent: 'take',
      forceTargetId: null,
      forceTargetName: null,
      bidsHistory: [],
      timeLeft: 20,
      maxTime: 20,
      phaseLabel: `LEFTOVER SPIN — ${target.name.toUpperCase()} PICKS FROM ${spunTeam.name.toUpperCase()}`,
      sealedBids: {},
      sealedRevealed: false,
      sealedResults: null,
      pickerId: target.id,
      pickerName: target.name,
      pickPrice: price,
      pickForcedById: null,
      pickForcedByName: null,
      isLeftoverPick: true,
    };

    this.addFeed(room, `${target.name} spun ${spunTeam.name} for a leftover pick ($${price})!`, 'gold');
    this.startAuctionClock(room);
    this.scheduleTeamPickBotIfNeeded(room, target);
    this.emit(room);
    return true;
  }

  pickTeamAuctionPlayer(room, socketId, playerId, slotIndex = null) {
    if (room.clockPaused) return { error: 'Draft clock is paused by the host.' };
    if (room.phase !== 'drafting' || !room.auction || room.auction.status !== 'team-picking') {
      return { error: 'Not currently picking from a team.' };
    }
    const picker = room.managers.find((m) => m.id === room.auction.pickerId);
    if (!picker) return { error: 'Picker not found.' };
    if (room.playStyle === 'online' && !picker.isBot && picker.socketId !== socketId) {
      return { error: `Waiting for ${picker.name} to pick!` };
    }
    const player = (room.auction.teamPlayers || []).find((p) => p.id === playerId);
    if (!player || room.draftedIds.has(player.id)) {
      return { error: 'Player not available from this team.' };
    }

    const forcedBy = room.auction.pickForcedById
      ? room.managers.find((m) => m.id === room.auction.pickForcedById) || null
      : null;
    const price = room.auction.pickPrice ?? 0;
    const source = forcedBy ? 'forced' : room.auction.isLeftoverPick ? 'leftover' : 'auction';

    this.clearTimers(room);
    this.awardPlayerToManager(room, picker, player, forcedBy ? 0 : price, {
      source,
      forcedBy,
      forcedCost: forcedBy ? price : 0,
      preferredSlotIndex: slotIndex,
    });

    room.auction.status = 'sold';
    room.auction.player = player;
    room.auction.phaseLabel = forcedBy
      ? `${picker.name.toUpperCase()} FORCED TO TAKE ${player.name.toUpperCase()}!`
      : `${picker.name.toUpperCase()} DRAFTED ${player.name.toUpperCase()}!`;
    this.emit(room);

    room.timers.phaseTimeout = setTimeout(() => {
      if (room.phase !== 'drafting') return;
      if (!this.checkDraftProgressOrRemainders(room)) {
        this.startNextTeamAuctionRound(room);
      }
    }, 2000);

    return { ok: true };
  }

  scheduleTeamPickBotIfNeeded(room, bot) {
    if (!bot || !bot.isBot) return;
    this.scheduleBot(room, () => {
      if (room.phase !== 'drafting' || room.auction?.status !== 'team-picking' || room.auction.pickerId !== bot.id) {
        return;
      }
      const opts = room.auction.teamPlayers || [];
      if (!opts.length) return;
      const sorted = [...opts].sort((a, b) => {
        const fitA = bot.roster.some((s) => !s.pick && evaluateSlotFit(a, s.slotType, true).fit === 'natural') ? 4 : 0;
        const fitB = bot.roster.some((s) => !s.pick && evaluateSlotFit(b, s.slotType, true).fit === 'natural') ? 4 : 0;
        return (b.ovr + fitB) - (a.ovr + fitA);
      });
      this.pickTeamAuctionPlayer(room, null, sorted[0].id);
    }, 1100);
  }

  dealNextLeftoverStep(room, remainingList = null) {
    this.clearTimers(room);
    const remaining = remainingList || this.getRemainingDrafters(room);
    if (remaining.length === 0) {
      this.finishDraftingPhase(room);
      return false;
    }

    const target =
      remaining.length === 1
        ? remaining[0]
        : remaining[(room.leftoverTurnCursor++) % remaining.length];

    const leftoverPlayer = this.drawLeftoverPlayer(room, target);
    const price =
      room.settings.budgetRule === 'reserve-one' && target.budget > 0
        ? Math.min(1, target.budget)
        : 0;

    room.roundNumber += 1;
    this.awardPlayerToManager(room, target, leftoverPlayer, price, { source: 'leftover' });

    const totalOpenLeft = this.getRemainingDrafters(room).reduce((sum, m) => sum + countOpenSlots(m.roster), 0);
    const displayTag = isBlindLikeMode(room.settings.mode) && room.settings.blindRevealTiming === 'end'
      ? `LEFTOVER MYSTERY → ${target.name.toUpperCase()} ($${price})`
      : `${leftoverPlayer.name.toUpperCase()} → ${target.name.toUpperCase()} ($${price})`;

    room.auction = {
      status: 'leftover-deal',
      roundNumber: room.roundNumber,
      player: leftoverPlayer,
      customClue: null,
      cluesShown: 1,
      highBid: price,
      highBidderId: target.id,
      highBidderName: target.name,
      bidIntent: 'take',
      forceTargetId: null,
      forceTargetName: null,
      bidsHistory: [],
      timeLeft: 3,
      maxTime: 3,
      phaseLabel: displayTag,
      sealedBids: {},
      sealedRevealed: false,
      sealedResults: null,
      leftoverRemaining: totalOpenLeft,
    };

    this.emit(room);

    room.timers.phaseTimeout = setTimeout(() => {
      if (room.phase !== 'drafting') return;
      if (this.getRemainingDrafters(room).length === 0) {
        this.finishDraftingPhase(room);
      } else {
        this.checkDraftProgressOrRemainders(room);
      }
    }, 2800);

    return true;
  }

  advanceLeftoverStep(room, socketId = null) {
    if (room.phase !== 'drafting' || !room.auction || room.auction.status !== 'leftover-deal') {
      return { error: 'Not currently dealing leftover picks.' };
    }
    if (socketId !== null && socketId !== undefined) {
      const isHost = socketId === room.hostSocketId;
      const isManager = room.managers.some((m) => !m.isBot && m.socketId === socketId);
      if (!isHost && !isManager) {
        return { error: 'Only players or the host can advance leftover picks.' };
      }
    }
    this.clearTimers(room);
    if (this.getRemainingDrafters(room).length === 0) {
      this.finishDraftingPhase(room);
    } else {
      this.checkDraftProgressOrRemainders(room);
    }
    return { ok: true };
  }

  /** Hands every human seat's finish to the career record. */
  reportParticipants(room, finishes) {
    if (!this.onMatchParticipants || !room.matchId) return;
    const humans = finishes.filter(({ manager }) => manager && !manager.isBot).map(({ manager, ...finish }) => ({
      ...finish, name: manager.name, socketId: manager.socketId, memberId: manager.memberId || null,
    }));
    if (!humans.length) return;
    this.onMatchParticipants({
      matchId: room.matchId, mode: room.settings.mode, leagueCode: room.settings.leagueCode || '', teams: finishes.length,
    }, humans);
  }

  reportChallengeResult(room) {
    if (!room.challenge || !this.onChallengeResult) return;
    const challenger = room.managers.find((manager) => !manager.isBot);
    const standing = room.simulation.standings.find((team) => team.id === challenger?.id);
    if (!challenger || !standing) return;
    room.challengeSave = 'pending';
    this.onChallengeResult(room, {
      challengeId: room.challenge.id,
      matchId: room.matchId,
      socketId: challenger.socketId,
      memberId: challenger.memberId || null,
      name: challenger.name,
      won: room.simulation.championId === challenger.id,
      wins: standing.wins,
      losses: standing.losses,
    });
  }

  finishDraftingPhase(room) {
    this.clearTimers(room);
    room.auction = null;
    room.snake = null;

    if (room.revealQueue.length > 0) {
      room.phase = 'revealing';
      room.currentReveal = null;
      this.addFeed(room, `Draft complete — revealing ${room.revealQueue.length} mystery picks.`, 'gold');
      this.emit(room);
    } else {
      this.enterPrepPhase(room);
    }
  }

  enterPrepPhase(room) {
    this.clearTimers(room);
    room.phase = 'prep';
    room.prepDeadlineAt = null;
    room.auction = null;
    room.snake = null;
    room.salaryCap = null;
    room.currentReveal = null;
    if (room.challenge) this.seatChallengeTeam(room);
    const active = room.managers.filter((m) => !m.isHostOnly);
    for (const m of active) {
      if (!m.isChallengeTeam && (m.isBot || (!m.manualLineup && !room.settings.pureBallKnowledge))) {
        m.roster = optimizeRosterPositions(m.roster, room.settings.oopPenaltyEnabled);
      }
      m.prepReady = Boolean(m.isBot);
      if (this.hasAbsentSeat(room, m)) {
        m.roster = optimizeRosterPositions(m.roster, room.settings.oopPenaltyEnabled);
        m.prepReady = true;
      }
    }
    if (active.length > 0 && active.every((m) => m.prepReady)) {
      this.enterShowdownPhase(room);
      return;
    }
    this.addFeed(room, 'Draft complete! Set your lineup and roles, then Ready Up for Tip-Off.', 'gold');
    // One idle player shouldn't hold up the others. Solo and same-screen games have nobody to wait for.
    const waiting = active.filter((m) => !m.isBot && !this.hasAbsentSeat(room, m));
    if (room.playStyle === 'online' && waiting.length >= 2) {
      room.prepLatestAt = Date.now() + this.prepSetupMs * 3;
      this.schedulePrepDeadline(room, this.prepSetupMs);
    }
    this.emit(room);
  }

  schedulePrepDeadline(room, ms) {
    clearTimeout(room.timers.phaseTimeout);
    room.prepDeadlineAt = Math.min(Date.now() + ms, room.prepLatestAt);
    room.timers.phaseTimeout = setTimeout(() => {
      if (room.phase !== 'prep' || this.getRoom(room.code) !== room) return;
      for (const m of room.managers) if (!m.isHostOnly) m.prepReady = true;
      this.addFeed(room, 'Setup time is up. Tip-off with the lineups as set.', 'gold');
      this.enterShowdownPhase(room);
    }, Math.max(0, room.prepDeadlineAt - Date.now()));
  }

  // A new or accepted trade leaves at least 20 seconds to react, up to three times the normal limit.
  allowTradeTime(room) {
    const least = Math.min(20_000, this.prepSetupMs);
    if (room.prepDeadlineAt && room.prepDeadlineAt - Date.now() < least) this.schedulePrepDeadline(room, least);
  }

  // Minutes only count toward a role when the room lets players set them.
  benchRoles(room) {
    return room.settings.minutesAllocationEnabled !== false;
  }

  simTeams(room, managers = room.managers) {
    const benchRoles = this.benchRoles(room);
    return managers.filter((m) => !m.isHostOnly).map((m) => ({ ...m, benchRoles }));
  }

  setRole(room, socketId, { managerId, role, playerId } = {}) {
    if (room.phase !== 'prep') return { error: 'Roles are set before tip-off.' };
    const mgr = room.managers.find((m) => m.id === managerId && !m.isHostOnly);
    if (!mgr) return { error: 'Manager not found.' };
    if (!this.canControlManager(room, socketId, mgr)) return { error: 'You can only set roles for your own team.' };
    if (!['primary', 'secondary', 'stopper'].includes(role)) return { error: 'Invalid role.' };
    const players = roleCandidates(mgr.roster, { minutesEnabled: this.benchRoles(room) });
    if (!players.some((p) => p.id === playerId)) return { error: 'Pick a starter or a bench player with 24+ minutes.' };
    mgr.manualLineup = true; // tip-off must not reshuffle the five these roles were picked from
    mgr.roles = assignRole(resolveRoles(players, mgr.roles), role, playerId);
    mgr.prepReady = false;
    this.emit(room);
    return { ok: true, roles: mgr.roles };
  }

  togglePrepReady(room, socketId, managerId) {
    if (room.phase !== 'prep') return { error: 'Not in pre-game rotation prep.' };
    const mgr = room.managers.find((m) => m.id === managerId);
    if (!mgr || mgr.isHostOnly || mgr.isBot) return { error: 'Invalid manager.' };
    if (room.playStyle === 'online' && mgr.socketId !== socketId) {
      return { error: 'You can only ready up your own team.' };
    }
    mgr.prepReady = !mgr.prepReady;
    this.addFeed(
      room,
      mgr.prepReady ? `${mgr.name} is READY for tip-off!` : `${mgr.name} paused to adjust rotations.`,
      mgr.prepReady ? 'emerald' : 'neutral'
    );
    const active = room.managers.filter((m) => !m.isHostOnly);
    if (active.length > 0 && active.every((m) => m.prepReady)) {
      this.enterShowdownPhase(room);
      return { ok: true, started: true, prepReady: true };
    }
    this.emit(room);
    return { ok: true, started: false, prepReady: mgr.prepReady };
  }

  enterShowdownPhase(room) {
    this.clearTimers(room);
    room.prepDeadlineAt = null;
    room.phase = 'showdown';
    room.currentReveal = null;
    // Auto-optimize bots and untouched human lineups; respect manual slot choices!
    const active = room.managers.filter((m) => !m.isHostOnly);
    for (const m of active) {
      if (!m.isChallengeTeam && (m.isBot || (!m.manualLineup && !room.settings.pureBallKnowledge))) {
        m.roster = optimizeRosterPositions(m.roster, room.settings.oopPenaltyEnabled);
      }
    }
    room.simulation = simulateShowdown(this.simTeams(room), room.settings.oopPenaltyEnabled, room.settings.seriesLength, {
      injuriesEnabled: Boolean(room.settings.injuriesEnabled),
      mode: room.settings.mode,
    });
    if (this.managedShowdown) this.beginManagedShowdown(room);
    else this.recordSessionResult(room);
    this.addFeed(room, `${room.simulation.matchups?.length && this.managedShowdown ? 'Regular season' : 'Playoffs'} live (${room.simulation.formatLabel}).`, 'gold');
    this.emit(room);
  }

  beginManagedShowdown(room) {
    room.showdownPlayback = { stage: 'tip', completed: 0, plans: new Map(), skipVotes: new Set(), skipAllVotes: new Set(), deadlineAt: 0 };
    if (room.simulation.matchups?.length) this.beginRegularSeason(room);
    else this.beginHighlightReel(room);
  }

  // 3+ teams: results come in one at a time, then everyone continues to the Finals together.
  beginRegularSeason(room) {
    const progress = room.showdownPlayback;
    progress.stage = 'season';
    progress.seasonShown = 0;
    progress.continueVotes = new Set();
    const total = room.simulation.matchups.length;
    const step = Math.min(2200, Math.max(900, 12_000 / total)) * (this.highlightMs / 6000);
    const showNext = () => {
      if (room.showdownPlayback !== progress || progress.stage !== 'season') return;
      progress.seasonShown++;
      if (progress.seasonShown >= total) this.finishRegularSeason(room);
      else room.timers.highlightTimeout = setTimeout(showNext, step);
      this.emit(room);
    };
    room.timers.highlightTimeout = setTimeout(showNext, step);
  }

  finishRegularSeason(room) {
    const progress = room.showdownPlayback;
    clearTimeout(room.timers.highlightTimeout);
    room.timers.highlightTimeout = null;
    progress.seasonShown = room.simulation.matchups.length;
    progress.stage = 'standings';
    progress.continueVotes.clear();
    // The timer only keeps one idle player from holding up the others.
    const voters = this.seasonVoters(room).length;
    if (room.playStyle === 'online' && voters !== 1) this.scheduleShowdownStep(room, this.seasonContinueMs);
  }

  // A player who just dropped keeps their say until the seat grace period ends, so a page reload isn't a skip.
  seasonVoters(room) {
    return room.managers.filter(manager => !manager.isBot &&
      (manager.connected || (room.playStyle === 'online' && manager.disconnectedAt != null && !this.hasAbsentSeat(room, manager))));
  }

  voteSeasonContinue(room, socketId, { matchId, stage } = {}) {
    const progress = room.showdownPlayback;
    if (!progress || !['season', 'standings'].includes(progress.stage) || room.matchId !== matchId || progress.stage !== stage) {
      return { error: 'The season has already moved on.' };
    }
    const mine = this.seasonVoters(room).filter(manager => this.canControlManager(room, socketId, manager));
    if (!mine.length) return { error: 'Only players in this draft can continue.' };
    for (const manager of mine) progress.continueVotes.add(manager.id);
    this.checkSeasonVotes(room);
    this.emit(room);
    return { ok: true };
  }

  checkSeasonVotes(room) {
    const progress = room.showdownPlayback;
    if (!['season', 'standings'].includes(progress?.stage)) return;
    const voters = this.seasonVoters(room);
    if (!voters.length || !voters.every(manager => progress.continueVotes.has(manager.id))) return;
    if (progress.stage === 'season') this.finishRegularSeason(room);
    else this.beginFinals(room);
  }

  beginFinals(room) {
    clearTimeout(room.timers.phaseTimeout);
    room.timers.phaseTimeout = null;
    this.addFeed(room, 'The Finals are underway.', 'gold');
    this.beginHighlightReel(room);
  }

  getSeasonPlayback(room, viewerSocketId) {
    const progress = room.showdownPlayback;
    const { matchups, standings, series } = room.simulation;
    const over = progress.stage === 'standings';
    const shown = matchups.slice(0, progress.seasonShown);
    const table = standings.map(({ id, name }) => {
      const row = { id, name, wins: 0, losses: 0, pointDiff: 0 };
      for (const game of shown) {
        if (game.teamAId !== id && game.teamBId !== id) continue;
        if (game.winnerId === id) row.wins++;
        else row.losses++;
        row.pointDiff += (game.scoreA - game.scoreB) * (game.teamAId === id ? 1 : -1);
      }
      return row;
    });
    // The final order is a spoiler, so start from seat order until every game is in.
    if (!over) {
      const seat = id => room.managers.findIndex(manager => manager.id === id);
      table.sort((a, b) => b.wins - a.wins || a.losses - b.losses || b.pointDiff - a.pointDiff || seat(a.id) - seat(b.id));
    }
    const voters = this.seasonVoters(room);
    const mine = voters.filter(manager => this.canControlManager(room, viewerSocketId, manager));
    return {
      over,
      games: matchups.map((game, index) => {
        const base = { teamAId: game.teamAId, teamAName: game.teamAName, teamBId: game.teamBId, teamBName: game.teamBName };
        if (index >= progress.seasonShown) return base;
        const top = game.gameMvp;
        return {
          ...base, scoreA: game.scoreA, scoreB: game.scoreB, winnerId: game.winnerId, overtime: Boolean(game.overtime),
          top: top ? { name: top.name, pts: top.pts, reb: top.reb, ast: top.ast } : null,
        };
      }),
      standings: table,
      finalists: over ? [series.teamA.id, series.teamB.id].map(id => ({ id, leader: seasonLeader(matchups, id) })) : null,
      waitingOn: voters.filter(manager => !progress.continueVotes.has(manager.id)).map(manager => manager.id),
      voters: voters.map(({ id, name }) => ({ id, name })),
      canContinue: mine.length > 0,
      continueRequested: mine.length > 0 && mine.every(manager => progress.continueVotes.has(manager.id)),
    };
  }

  beginHighlightReel(room) {
    const progress = room.showdownPlayback;
    const game = room.simulation.series.games[progress.completed];
    progress.stage = 'tip';
    progress.skipVotes.clear();
    progress.reel = selectShowdownHighlights(game);
    progress.visibleCuts = Math.min(1, progress.reel.length);
    const interval = progress.reel.length < 2 ? this.highlightMs : this.highlightMs / 8;
    const duration = Math.max(1, progress.reel.length) * interval;
    this.scheduleShowdownStep(room, duration);
    const revealNext = () => {
      if (room.showdownPlayback !== progress || progress.stage !== 'tip' || Date.now() >= progress.deadlineAt) return;
      const startedAt = progress.deadlineAt - duration;
      progress.visibleCuts = Math.min(progress.reel.length, Math.max(progress.visibleCuts + 1, Math.floor((Date.now() - startedAt) / interval) + 1));
      this.emit(room);
      const nextAt = startedAt + progress.visibleCuts * interval;
      if (progress.visibleCuts < progress.reel.length) room.timers.highlightTimeout = setTimeout(revealNext, Math.max(1, nextAt - Date.now()));
    };
    if (progress.visibleCuts < progress.reel.length) room.timers.highlightTimeout = setTimeout(revealNext, interval);
  }

  showdownControllers(room) {
    const { teamA, teamB } = room.simulation.series;
    return room.managers.filter(manager => !manager.isBot && manager.connected &&
      (manager.id === teamA.id || manager.id === teamB.id));
  }

  voteShowdownSkip(room, socketId, { matchId, completedGames, skipAll } = {}) {
    const progress = room.showdownPlayback;
    const validStage = skipAll ? ['tip', 'coach'].includes(progress?.stage) : progress?.stage === 'tip';
    if (!progress || !validStage || room.matchId !== matchId || progress.completed !== completedGames) {
      return { error: 'That highlight reel has ended.' };
    }
    const controllers = this.showdownControllers(room);
    const mine = controllers.filter(manager => this.canControlManager(room, socketId, manager));
    if (!mine.length) return { error: 'Only finalists can skip a live reel.' };
    if (skipAll) {
      if (!progress.skipAllVotes) progress.skipAllVotes = new Set();
      for (const manager of mine) progress.skipAllVotes.add(manager.id);
      if (controllers.every(manager => progress.skipAllVotes.has(manager.id))) {
        clearTimeout(room.timers.highlightTimeout);
        clearTimeout(room.timers.phaseTimeout);
        room.timers.highlightTimeout = null;
        room.timers.phaseTimeout = null;
        progress.completed = room.simulation.series.games.length;
        progress.stage = 'final';
        progress.deadlineAt = 0;
        this.recordSessionResult(room);
      }
      this.emit(room);
      return { ok: true };
    }
    for (const manager of mine) progress.skipVotes.add(manager.id);
    if (controllers.every(manager => progress.skipVotes.has(manager.id))) this.advanceShowdown(room);
    else this.emit(room);
    return { ok: true };
  }

  scheduleShowdownStep(room, milliseconds) {
    const progress = room.showdownPlayback;
    clearTimeout(room.timers.phaseTimeout);
    progress.deadlineAt = Date.now() + milliseconds;
    room.timers.phaseTimeout = setTimeout(() => {
      if (room.showdownPlayback === progress) this.advanceShowdown(room);
    }, milliseconds);
  }

  advanceShowdown(room) {
    const progress = room.showdownPlayback;
    const series = room.simulation?.series;
    if (!progress || !series || progress.stage === 'final' || progress.stage === 'season') return;
    if (progress.stage === 'standings') {
      this.beginFinals(room);
      this.emit(room);
      return;
    }
    if (progress.stage === 'tip') {
      clearTimeout(room.timers.highlightTimeout);
      room.timers.highlightTimeout = null;
      progress.completed++;
      if (progress.completed >= series.games.length) {
        progress.stage = 'final';
        progress.deadlineAt = 0;
        this.recordSessionResult(room);
      } else {
        progress.stage = 'coach';
        this.scheduleShowdownStep(room, this.showdownControllers(room).length ? this.coachingMs : Math.min(this.coachingMs, 2000));
      }
    } else {
      const managers = [series.teamA.id, series.teamB.id].map(id => room.managers.find(manager => manager.id === id));
      let changed = false;
      for (const manager of managers) {
        const plan = progress.plans.get(manager.id);
        if (plan && plan !== manager.gameplan) {
          manager.gameplan = plan;
          changed = true;
        }
      }
      if (changed) {
        room.simulation = resimRemainingSeriesGames(room.simulation, ...this.simTeams(room, managers), progress.completed, {
          oopPenaltyEnabled: room.settings.oopPenaltyEnabled,
          injuriesEnabled: room.settings.injuriesEnabled,
        });
      }
      progress.plans.clear();
      this.beginHighlightReel(room);
    }
    this.emit(room);
  }

  lockCoachingPlan(room, socketId, { managerId, gameplan, completedGames } = {}) {
    const progress = room.showdownPlayback;
    if (!progress || progress.stage !== 'coach' || Date.now() >= progress.deadlineAt || completedGames !== progress.completed) {
      return { error: 'That coaching window has closed.' };
    }
    const series = room.simulation.series;
    const manager = room.managers.find(seat => seat.id === managerId && [series.teamA.id, series.teamB.id].includes(seat.id));
    if (!manager || !this.canControlManager(room, socketId, manager)) return { error: 'Choose a plan for your own team.' };
    if (!Object.hasOwn(GAMEPLANS, gameplan)) return { error: 'Invalid gameplan.' };
    if (progress.plans.has(managerId)) return { error: 'Your plan is already locked.' };
    progress.plans.set(managerId, gameplan);
    const eligible = this.showdownControllers(room);
    if (eligible.every(seat => progress.plans.has(seat.id))) this.advanceShowdown(room);
    else this.emit(room);
    return { ok: true };
  }

  getShowdownPlayback(room, viewerSocketId) {
    const progress = room.showdownPlayback;
    if (!progress) return null;
    const { series, matchups, standings, awards } = room.simulation;
    if (progress.stage === 'season' || progress.stage === 'standings') {
      const unknown = { id: '', name: '' };
      return {
        stage: progress.stage, matchId: room.matchId, completed: 0, bestOf: series.bestOf,
        timeLeft: Math.max(0, progress.deadlineAt - Date.now()),
        teamA: unknown, teamB: unknown, winsA: 0, winsB: 0, opening: [], highlights: [],
        lastGame: null, qualifying: null, lockedTeams: [],
        season: this.getSeasonPlayback(room, viewerSocketId),
      };
    }
    const played = series.games.slice(0, progress.completed);
    const last = played.at(-1);
    const highlights = progress.stage === 'tip' ? progress.reel.slice(0, progress.visibleCuts) : [];
    const decisivePlay = progress.stage === 'final' ?
      progress.reel.find(moment => moment.label.startsWith('Go-ahead')) ??
      progress.reel.findLast(moment => ['Comeback', 'Clutch points', 'Scoring milestone', 'Scoring run'].includes(moment.label)) ?? null
      : null;
    const mine = this.showdownControllers(room).filter(manager => this.canControlManager(room, viewerSocketId, manager));

    // Build spoiler-free live game state strictly from revealed plays (or completed last game during 'coach')
    const currentGame = progress.stage === 'tip'
      ? series.games[progress.completed]
      : progress.stage === 'coach'
        ? last
        : null;
    let revealedPlays = [];
    if (currentGame && Array.isArray(currentGame.plays)) {
      if (progress.stage === 'coach') {
        revealedPlays = currentGame.plays;
      } else {
        const lastHighlightId = highlights.at(-1)?.play?.id;
        if (lastHighlightId) {
          const cutIdx = currentGame.plays.findIndex(p => p.id === lastHighlightId);
          revealedPlays = cutIdx >= 0 ? currentGame.plays.slice(0, cutIdx + 1) : [];
        }
      }
    }

    // Quarter-by-quarter score deltas strictly from revealedPlays
    const qLabels = ['Q1', 'Q2', 'Q3', 'Q4'];
    const qA = new Map(qLabels.map(q => [q, 0]));
    const qB = new Map(qLabels.map(q => [q, 0]));
    let prevA = 0;
    let prevB = 0;
    for (const p of revealedPlays) {
      const q = p.quarter || 'Q1';
      if (!qA.has(q)) {
        qLabels.push(q);
        qA.set(q, 0);
        qB.set(q, 0);
      }
      const dA = Math.max(0, (p.scoreA ?? prevA) - prevA);
      const dB = Math.max(0, (p.scoreB ?? prevB) - prevB);
      qA.set(q, qA.get(q) + dA);
      qB.set(q, qB.get(q) + dB);
      prevA = p.scoreA ?? prevA;
      prevB = p.scoreB ?? prevB;
    }
    const quarterScores = currentGame
      ? {
          labels: qLabels,
          a: qLabels.map(q => qA.get(q) || 0),
          b: qLabels.map(q => qB.get(q) || 0),
        }
      : null;

    // Live box score (final box for completed game during 'coach', accumulated from revealedPlays during 'tip')
    let liveBoxScore = null;
    if (currentGame && progress.stage === 'coach') {
      liveBoxScore = {
        teamA: currentGame.boxScoreA || [],
        teamB: currentGame.boxScoreB || [],
      };
    } else if (currentGame) {
      const seedRows = (rows) => (rows || []).map(r => ({
        playerId: r.playerId,
        name: r.name,
        nbaId: r.nbaId,
        teamColor: r.teamColor,
        jersey: r.jersey,
        slotType: r.slotType,
        isBench: Boolean(r.isBench),
        pts: 0,
        reb: 0,
        ast: 0,
        stl: 0,
        blk: 0,
        fgm: 0,
        fga: 0,
        tpm: 0,
        tpa: 0,
      }));
      const teamARows = seedRows(currentGame.boxScoreA);
      const teamBRows = seedRows(currentGame.boxScoreB);
      const mapA = new Map(teamARows.map(r => [r.playerId, r]));
      const mapB = new Map(teamBRows.map(r => [r.playerId, r]));
      for (const p of revealedPlays) {
        const isA = p.teamId === series.teamA.id;
        const ownMap = isA ? mapA : mapB;
        const row = p.playerId ? ownMap.get(p.playerId) : null;
        if (row) {
          row.pts += p.points || 0;
          row.fgm += p.fgDelta || 0;
          row.fga += p.fgaDelta || 0;
          row.tpm += p.tpDelta || 0;
          row.tpa += p.tpaDelta || 0;
          row.stl += p.stlDelta || 0;
          row.blk += p.blkDelta || 0;
        }
        if (p.assistPlayerId && ownMap.has(p.assistPlayerId)) {
          ownMap.get(p.assistPlayerId).ast += 1;
        }
        if (Array.isArray(p.boxDeltas)) {
          for (const d of p.boxDeltas) {
            const targetMap = d.side === 'A' ? mapA : mapB;
            const tr = d.playerId ? targetMap.get(d.playerId) : null;
            if (!tr) continue;
            tr.reb += d.reb || 0;
            tr.stl += d.stl || 0;
            tr.blk += d.blk || 0;
            tr.ast += d.ast || 0;
            tr.fga += d.fga || 0;
            tr.tpa += d.tpa || 0;
          }
        }
      }
      liveBoxScore = { teamA: teamARows, teamB: teamBRows };
    }

    // Recent scoring run & top scorers
    let runInfo = null;
    if (revealedPlays.length >= 2) {
      let runTeamId = null;
      let runTeamName = '';
      let runPts = 0;
      let prevMarginA = revealedPlays.length > 0 ? 0 : 0;
      for (let i = revealedPlays.length - 1; i >= 0; i--) {
        const cur = revealedPlays[i];
        const prev = i > 0 ? revealedPlays[i - 1] : { scoreA: 0, scoreB: 0 };
        const dA = (cur.scoreA ?? 0) - (prev.scoreA ?? 0);
        const dB = (cur.scoreB ?? 0) - (prev.scoreB ?? 0);
        if (dA === 0 && dB === 0) continue;
        const sideId = dA > dB ? series.teamA.id : series.teamB.id;
        const sideName = dA > dB ? series.teamA.name : series.teamB.name;
        const pts = dA > dB ? dA : dB;
        if (!runTeamId) {
          runTeamId = sideId;
          runTeamName = sideName;
          runPts = pts;
        } else if (runTeamId === sideId) {
          runPts += pts;
        } else {
          break;
        }
      }
      void prevMarginA;
      if (runTeamId && runPts >= 4) {
        runInfo = {
          teamId: runTeamId,
          teamName: runTeamName,
          text: `${runPts}-0 run · ${runTeamName}`,
        };
      }
    }
    const leadersFor = (rows) =>
      [...(rows || [])]
        .filter(r => r.pts > 0)
        .sort((a, b) => b.pts - a.pts || b.ast - a.ast)
        .slice(0, 2)
        .map(r => ({ name: r.name, pts: r.pts }));

    const playedGames = played.map(g => ({
      game: g.game,
      scoreA: g.scoreA,
      scoreB: g.scoreB,
      winnerId: g.winnerId,
      overtime: Boolean(g.overtime),
    }));

    return {
      stage: progress.stage, matchId: room.matchId, completed: progress.completed,
      bestOf: series.bestOf, timeLeft: Math.max(0, progress.deadlineAt - Date.now()),
      teamA: series.teamA, teamB: series.teamB,
      winsA: played.filter(game => game.winnerId === series.teamA.id).length,
      winsB: played.filter(game => game.winnerId === series.teamB.id).length,
      opening: highlights.filter(moment => moment.play.quarter === 'Q1').map(moment => moment.play),
      highlights, canSkip: progress.stage === 'tip' && mine.length > 0,
      canSkipAll: ['tip', 'coach'].includes(progress.stage) && mine.length > 0,
      decisivePlay,
      skipRequested: mine.some(manager => progress.skipVotes.has(manager.id)),
      skipAllRequested: mine.some(manager => progress.skipAllVotes?.has(manager.id)),
      playedGames,
      quarterScores,
      livePlays: revealedPlays.slice(-40).reverse(),
      liveBoxScore,
      runInfo,
      leadersA: liveBoxScore ? leadersFor(liveBoxScore.teamA) : [],
      leadersB: liveBoxScore ? leadersFor(liveBoxScore.teamB) : [],
      awards: Array.isArray(awards) ? awards : null,
      lastGame: last ? { game: last.game, scoreA: last.scoreA, scoreB: last.scoreB, overtime: last.overtime, gameMvp: last.gameMvp } : null,
      qualifying: matchups?.length ? standings : null,
      lockedTeams: [...progress.plans.keys()],
      currentPlayIdx:
        progress.stage === 'final'
          ? GAME_END_PLAY_IDX
          : progress.stage === 'coach'
          ? GAME_END_PLAY_IDX
          : Math.max(0, revealedPlays.length - 1),
    };
  }

  // ====================== AUCTION & SEALED-BID LOGIC ======================

  startNextAuctionRound(room, overridePlayer = null, customClue = null) {
    if ((room.settings.mode === 'team-auction' || room.settings.mode === 'draft-class-auction') && !overridePlayer) {
      return this.startNextTeamAuctionRound(room);
    }
    this.clearTimers(room);
    if (this.checkDraftProgressOrRemainders(room)) return;

    const remaining = this.getRemainingDrafters(room);
    const eligibleForPackage = remaining.filter((m) => countOpenSlots(m.roster) >= 2).length >= 2;
    const shouldPackage =
      !overridePlayer &&
      room.settings.packageDealsEnabled &&
      (room.settings.mode === 'open-auction' || room.settings.mode === 'blind-clue') &&
      room.roundNumber >= 1 &&
      eligibleForPackage &&
      (room.challenge ? Boolean(replayPackage(room, room.roundNumber + 1)) : Math.random() < 0.22);

    let player = overridePlayer || null;
    let packagePlayers = null;
    let isPackageDeal = false;

    if (shouldPackage && room.challenge) {
      packagePlayers = replayPackage(room, room.roundNumber + 1);
      player = packagePlayers[0];
      isPackageDeal = true;
    } else if (shouldPackage) {
      const poolUndrafted = (room.poolPlayers || PLAYERS).filter(
        (p) => !room.draftedIds.has(p.id) && !room.draftedBaseKeys?.has(getPlayerBaseKey(p))
      );
      const stars = shuffle(poolUndrafted.filter((p) => p.tier === 'S' || p.tier === 'A'));
      const traps = shuffle(poolUndrafted.filter((p) => p.tier === 'C' || p.tier === 'B'));
      const trapPick =
        stars.length > 0
          ? traps.find((t) => t.id !== stars[0].id && getPlayerBaseKey(t) !== getPlayerBaseKey(stars[0]))
          : null;
      if (stars.length > 0 && trapPick) {
        player = stars[0];
        packagePlayers = [stars[0], trapPick];
        isPackageDeal = true;
      }
    }

    if (!player) {
      player = this.drawNextDeckPlayer(room);
    }

    room.roundNumber += 1;
    if (isPackageDeal && room.boardLog) room.boardLog.packages[room.roundNumber] = packagePlayers.map((p) => p.id);
    if (overridePlayer && room.boardLog) room.boardLog.hostLots.push(player.id);

    for (const m of room.managers) {
      const needsTwo = isPackageDeal && countOpenSlots(m.roster) < 2;
      m.passedCurrent = isRosterFull(m.roster) || m.isHostOnly || needsTwo;
    }

    const isSealed = room.settings.mode === 'sealed-bid';
    const maxTime = isSealed ? Math.max(12, room.settings.shotClockSeconds + 4) : room.settings.shotClockSeconds;

    room.auction = {
      status: isSealed ? 'sealed-open' : 'open',
      roundNumber: room.roundNumber,
      player,
      isPackageDeal,
      packagePlayers,
      customClue: customClue ? customClue.trim().slice(0, 140) : null,
      cluesShown: 1,
      highBid: 0,
      highBidderId: null,
      highBidderName: null,
      highBidderSlotIndex: null,
      bidIntent: 'take', // 'take' | 'force'
      forceTargetId: null,
      forceTargetName: null,
      bidsHistory: [],
      timeLeft: maxTime,
      maxTime,
      phaseLabel: isPackageDeal
        ? 'PACKAGE DEAL (2 SPOTS!)'
        : isSealed
        ? 'SECRET BIDS OPEN'
        : 'OPEN BIDDING',
      sealedBids: {}, // managerId -> amount
      sealedSlots: {}, // managerId -> preferred slotIndex
      sealedRevealed: false,
      sealedResults: null,
    };

    if (!isSealed) {
      this.setInitialAuctionTurn(room);
    }

    const label = isPackageDeal
      ? `PACKAGE DEAL #${room.roundNumber}! 2 players bundled for 2 roster spots!`
      : isBlindLikeMode(room.settings.mode)
      ? `Mystery Player #${room.roundNumber} is on the block!`
      : `Round #${room.roundNumber}: ${player.name} is on the block!`;
    this.addFeed(room, label, isPackageDeal ? 'gold' : 'blue');

    this.startAuctionClock(room);
    if (isSealed) {
      this.scheduleBotActionsForRound(room);
    } else {
      this.scheduleActiveTurnBot(room);
    }
    this.emit(room);
  }

  canManagerActInAuction(room, m) {
    if (!m || m.isHostOnly || isRosterFull(m.roster) || m.passedCurrent) return false;
    if (!room.auction || room.auction.status !== 'open') return false;
    if (room.auction.isPackageDeal && countOpenSlots(m.roster) < 2) return false;
    if (room.auction.highBidderId === m.id) return false;
    if (room.auction.highBid > 0) return this.canAffordNextBid(room, m);
    // Nobody has bid yet. A manager who can't open the bidding is skipped (not passed) until
    // every manager who can has passed, then gets the chance to claim the player for $0.
    return this.canAffordNextBid(room, m) || this.canClaimForFree(room, m);
  }

  // Can this manager still do anything that costs money on the current lot (raise, force or block)?
  canAffordNextBid(room, m) {
    const nextBid = room.auction.highBid + 1;
    const canTake = getMaxLegalBid(m, room.settings.budgetRule) >= nextBid;
    const maxForce =
      room.settings.budgetRule === 'reserve-one'
        ? Math.max(0, m.budget - countOpenSlots(m.roster))
        : Math.max(0, m.budget);
    const hasForceOpp =
      room.settings.allowForceDump &&
      maxForce >= nextBid &&
      room.managers.some(
        (o) =>
          o.id !== m.id &&
          !o.isHostOnly &&
          countOpenSlots(o.roster) >= (room.auction.isPackageDeal ? 2 : 1)
      );
    const bailoutCost = this.getForceBailoutCost(room.auction.highBid);
    const canBlockForce =
      room.auction.bidIntent === 'force' &&
      room.auction.forceTargetId === m.id &&
      maxForce >= bailoutCost;
    return canTake || hasForceOpp || canBlockForce;
  }

  // A $0 claim is open when nobody has bid and no other manager still in the lot could start the
  // bidding. A manager who can afford $1 only gets it free once everyone else has passed.
  canClaimForFree(room, m) {
    if (!room.auction || room.auction.status !== 'open') return false;
    if (room.auction.highBid > 0 || room.auction.highBidderId) return false;
    const unpassed = this.getUnpassedEligibleDrafters(room);
    if (!unpassed.some((other) => other.id === m.id)) return false;
    if (unpassed.length === 1) return true;
    return !unpassed.some((other) => this.canAffordNextBid(room, other));
  }

  // Why the turn order is skipping a manager who has not passed themselves.
  getAutoPassStatus(room, m) {
    if (!room.auction || room.auction.status !== 'open' || m.isHostOnly) return null;
    if (m.passedCurrent || isRosterFull(m.roster) || room.auction.highBidderId === m.id) return null;
    if (this.canManagerActInAuction(room, m)) return null;
    return room.auction.highBid > 0 ? 'auto-passed' : 'waiting-free';
  }

  setInitialAuctionTurn(room) {
    if (!room.auction || room.auction.status !== 'open') return;
    const drafters = room.managers.filter((m) => !m.isHostOnly);
    if (drafters.length === 0) {
      room.auction.activeTurnManagerId = null;
      room.auction.activeTurnManagerName = null;
      return;
    }
    const startIdx = (room.turnStartCursor || 0) % drafters.length;
    room.turnStartCursor = (startIdx + 1) % drafters.length;
    let first = null;
    for (let i = 0; i < drafters.length; i++) {
      const cand = drafters[(startIdx + i) % drafters.length];
      if (this.canManagerActInAuction(room, cand)) {
        first = cand;
        break;
      }
    }
    room.auction.activeTurnManagerId = first?.id || null;
    room.auction.activeTurnManagerName = first?.name || null;
    resetClock(room.auction, room.auction.maxTime);
  }

  advanceAuctionTurn(room, fromManagerId) {
    if (!room.auction || room.auction.status !== 'open') return false;
    const drafters = room.managers.filter((m) => !m.isHostOnly);
    const fromIdx = drafters.findIndex((m) => m.id === fromManagerId);
    const startIdx = fromIdx === -1 ? 0 : (fromIdx + 1) % drafters.length;
    for (let i = 0; i < drafters.length; i++) {
      const cand = drafters[(startIdx + i) % drafters.length];
      if (this.canManagerActInAuction(room, cand)) {
        room.auction.activeTurnManagerId = cand.id;
        room.auction.activeTurnManagerName = cand.name;
        resetClock(room.auction, room.auction.maxTime);
        this.scheduleActiveTurnBot(room);
        return true;
      }
    }
    this.resolveAuctionRound(room);
    return false;
  }

  handleTurnTimeout(room) {
    if (!room.auction || room.auction.status !== 'open') return;
    const activeMgr = room.managers.find((m) => m.id === room.auction.activeTurnManagerId);
    if (!activeMgr) {
      this.resolveAuctionRound(room);
      return;
    }
    activeMgr.passedCurrent = true;
    this.addFeed(room, `${activeMgr.name} ran out of time — auto-passed.`);
    if (!this.checkAllOthersPassed(room)) {
      if (this.advanceAuctionTurn(room, activeMgr.id)) {
        this.startAuctionClock(room);
        this.emit(room);
      }
    }
  }

  scheduleActiveTurnBot(room) {
    this.clearBotTimers(room);
    if (room.phase !== 'drafting' || room.auction?.status !== 'open') return;
    const bot = room.managers.find((m) => m.id === room.auction.activeTurnManagerId && m.isBot);
    if (!bot) return;
    if (this.canClaimForFree(room, bot)) {
      this.scheduleBot(room, () => {
        if (
          room.phase !== 'drafting' ||
          room.auction?.status !== 'open' ||
          room.auction.highBidderId ||
          room.auction.activeTurnManagerId !== bot.id
        ) return;
        const p = room.auction.player;
        if (isBlindLikeMode(room.settings.mode) || (p && p.ovr >= 82) || countOpenSlots(bot.roster) <= 1) {
          this.acceptUncontested(room, null, bot.id);
        } else {
          this.passTurn(room, null, bot.id);
        }
      }, 950 + Math.random() * 500);
      return;
    }
    this.scheduleSingleBotBidCheck(room, bot, 900 + Math.random() * 650);
  }

  putCustomPlayerOnBlock(room, socketId, { playerId, customName, customPos, customClue }) {
    if (room.phase !== 'drafting') return { error: 'Not currently drafting.' };
    if (socketId !== room.hostSocketId) return { error: 'Only the host can send players to the block.' };
    if (!room.auction || room.auction.status !== 'awaiting-host') {
      return { error: 'Wait for the current round to finish.' };
    }

    let player = null;
    if (playerId === 'AUTO') {
      player = this.drawNextDeckPlayer(room);
    } else if (playerId) {
      player = room.poolPlayers?.find((p) => p.id === playerId) || getPlayerById(playerId);
      if (!player) return { error: 'Player not found.' };
      if (room.draftedIds.has(player.id)) return { error: 'Player was already drafted!' };
    } else if (customName && customName.trim()) {
      const pos = ['PG', 'SG', 'SF', 'PF', 'C'].includes(customPos) ? customPos : 'SF';
      player = {
        id: makeId('custom'),
        nbaId: null,
        name: customName.trim().slice(0, 32),
        nickname: 'Custom Pick',
        primaryPos: pos,
        eligiblePos: [pos],
        team: 'NBA',
        teamName: 'Custom',
        teamColor: '#F59E0B',
        secondaryColor: '#0F172A',
        jersey: '00',
        eras: ['current'],
        ovr: 88,
        tier: 'A',
        stats: { ppg: 18.0, rpg: 6.0, apg: 4.5, rings: 1, allStars: 4, mvps: 0, dpoys: 0, draftYear: 2020, draftPick: 1, height: "6'6\"" },
        ratings: { offense: 88, defense: 82, playmaking: 82, rebounding: 78, clutch: 85 },
        clues: [customClue?.trim() || 'Mystery custom player picked by the host!'],
      };
    } else {
      player = this.drawNextDeckPlayer(room);
    }

    this.startNextAuctionRound(room, player, customClue);
    return { ok: true };
  }

  startAuctionClock(room) {
    if (room.timers.clockInterval) clearInterval(room.timers.clockInterval);

    resetClock(room.auction, room.auction.timeLeft);
    room.timers.clockInterval = setInterval(() => {
      if (
        !room.auction ||
        (room.auction.status !== 'open' &&
          room.auction.status !== 'sealed-open' &&
          room.auction.status !== 'team-picking')
      ) {
        clearInterval(room.timers.clockInterval);
        room.timers.clockInterval = null;
        return;
      }
      if (room.clockPaused) return;

      room.auction.timeLeft = remainingSeconds(room.auction);

      if (room.auction.status === 'open') {
        if (room.auction.highBid > 0) {
          if (room.auction.timeLeft === 2) {
            room.auction.phaseLabel = 'GOING ONCE!';
          } else if (room.auction.timeLeft === 1) {
            room.auction.phaseLabel = 'GOING TWICE!';
          }
        }
      }

      if (room.auction.timeLeft <= 0) {
        clearInterval(room.timers.clockInterval);
        room.timers.clockInterval = null;
        if (room.auction.status === 'sealed-open') {
          this.resolveSealedBids(room);
        } else if (room.auction.status === 'team-picking') {
          const fallback = (room.auction.teamPlayers || [])[0];
          if (fallback) {
            this.pickTeamAuctionPlayer(room, null, fallback.id);
          } else if (!this.checkDraftProgressOrRemainders(room)) {
            this.startNextTeamAuctionRound(room);
          }
        } else {
          this.handleTurnTimeout(room);
        }
      } else {
        this.emit(room);
      }
    }, 1000);
  }

  placeBid(room, socketId, managerId, amount, slotIndex = null) {
    if (room.clockPaused) {
      return { error: 'Draft clock is paused by the host.' };
    }
    if (room.phase !== 'drafting' || !room.auction || room.auction.status !== 'open') {
      return { error: 'Bidding is not currently open.' };
    }
    const mgr = room.managers.find((m) => m.id === managerId);
    if (!mgr || mgr.isHostOnly) return { error: 'Invalid manager.' };
    if (room.playStyle === 'online' && !mgr.isBot && mgr.socketId !== socketId) {
      return { error: 'You can only bid for your own team.' };
    }
    if (isRosterFull(mgr.roster)) return { error: 'Your roster is already full!' };
    if (Date.now() < (mgr.frozenUntil || 0)) {
      return { error: `You are FROZEN for ${Math.ceil((mgr.frozenUntil - Date.now()) / 1000)}s!` };
    }
    if (room.auction.activeTurnManagerId && room.auction.activeTurnManagerId !== mgr.id) {
      return { error: `Wait for ${room.auction.activeTurnManagerName}'s turn!` };
    }
    if (room.auction.isPackageDeal && countOpenSlots(mgr.roster) < 2) {
      return { error: 'Need 2 open roster spots for a Package Deal!' };
    }
    if (room.auction.highBidderId === mgr.id) return { error: 'You already hold the highest bid!' };

    const numericBid = Math.floor(Number(amount));
    const maxLegal = getMaxLegalBid(mgr, room.settings.budgetRule);
    const minBid = Math.max(1, room.auction.highBid + 1);

    if (Number.isNaN(numericBid) || numericBid < minBid) {
      return { error: `Bid must be at least $${minBid}.` };
    }
    if (numericBid > maxLegal) {
      return { error: `Max legal bid is $${maxLegal} (budget rule: ${room.settings.budgetRule === 'reserve-one' ? '$1 reserve/slot' : 'can go to $0'}).` };
    }

    mgr.passedCurrent = false;
    room.auction.highBid = numericBid;
    room.auction.highBidderId = mgr.id;
    room.auction.highBidderName = mgr.name;
    room.auction.highBidderSlotIndex =
      slotIndex !== null && slotIndex !== undefined ? Number(slotIndex) : null;
    room.auction.bidIntent = 'take';
    room.auction.forceTargetId = null;
    room.auction.forceTargetName = null;
    room.auction.bidsHistory.unshift({
      id: makeId('bid'),
      managerId: mgr.id,
      managerName: mgr.name,
      amount: numericBid,
      intent: 'take',
      targetName: null,
      ts: Date.now(),
    });
    if (room.auction.bidsHistory.length > 10) room.auction.bidsHistory.length = 10;

    // Full per-player per-turn shot clock reset on every bid!
    resetClock(room.auction, room.auction.maxTime);
    room.auction.phaseLabel = room.auction.isPackageDeal
      ? 'PACKAGE DEAL (2 SPOTS!)'
      : room.settings.mode === 'team-auction' || room.settings.mode === 'draft-class-auction'
      ? `BID FOR ${(room.auction.spunTeam?.name || 'TEAM').toUpperCase()} PICK RIGHTS`
      : 'OPEN BIDDING';

    if (!this.checkAllOthersPassed(room) && room.auction?.status === 'open') {
      if (this.advanceAuctionTurn(room, mgr.id)) {
        this.emit(room);
      }
    }
    return { ok: true };
  }

  // Pay cash to FORCE/DUMP the player onto an opponent's open roster slot!
  forceBid(room, socketId, managerId, targetManagerId, amount) {
    if (room.clockPaused) {
      return { error: 'Draft clock is paused by the host.' };
    }
    if (!room.settings.allowForceDump) {
      return { error: 'Pay-to-Force is disabled in this room.' };
    }
    if (room.phase !== 'drafting' || !room.auction || room.auction.status !== 'open') {
      return { error: 'Bidding is not currently open.' };
    }
    const mgr = room.managers.find((m) => m.id === managerId);
    if (!mgr || mgr.isHostOnly) return { error: 'Invalid manager.' };
    if (room.playStyle === 'online' && !mgr.isBot && mgr.socketId !== socketId) {
      return { error: 'You can only force using your own budget.' };
    }
    if (isRosterFull(mgr.roster)) return { error: 'Your roster is already full!' };
    if (Date.now() < (mgr.frozenUntil || 0)) {
      return { error: `You are FROZEN for ${Math.ceil((mgr.frozenUntil - Date.now()) / 1000)}s!` };
    }
    if (room.auction.activeTurnManagerId && room.auction.activeTurnManagerId !== mgr.id) {
      return { error: `Wait for ${room.auction.activeTurnManagerName}'s turn!` };
    }

    const target = room.managers.find((m) => m.id === targetManagerId);
    if (!target || target.isHostOnly || target.id === mgr.id) {
      return { error: 'Pick a valid opponent to force this player onto.' };
    }
    if (isRosterFull(target.roster)) {
      return { error: `${target.name}'s roster is already full!` };
    }
    if (room.auction.isPackageDeal && countOpenSlots(target.roster) < 2) {
      return { error: `${target.name} needs 2 open spots for a Package Deal!` };
    }
    if (
      room.auction.highBidderId === mgr.id &&
      room.auction.bidIntent === 'force' &&
      room.auction.forceTargetId === target.id
    ) {
      return { error: `You are already forcing this player onto ${target.name}!` };
    }

    const numericBid = Math.floor(Number(amount));
    const maxForceBid =
      room.settings.budgetRule === 'reserve-one'
        ? Math.max(0, mgr.budget - countOpenSlots(mgr.roster))
        : Math.max(0, mgr.budget);
    const minBid = Math.max(1, room.auction.highBid + 1);

    if (Number.isNaN(numericBid) || numericBid < minBid) {
      return { error: `Force bid must be at least $${minBid}.` };
    }
    if (numericBid > maxForceBid) {
      return { error: `Max legal force bid is $${maxForceBid}.` };
    }

    mgr.passedCurrent = false;
    room.auction.highBid = numericBid;
    room.auction.highBidderId = mgr.id;
    room.auction.highBidderName = mgr.name;
    room.auction.highBidderSlotIndex = null;
    room.auction.bidIntent = 'force';
    room.auction.forceTargetId = target.id;
    room.auction.forceTargetName = target.name;
    room.auction.bidsHistory.unshift({
      id: makeId('bid'),
      managerId: mgr.id,
      managerName: mgr.name,
      amount: numericBid,
      intent: 'force',
      targetName: target.name,
      ts: Date.now(),
    });
    if (room.auction.bidsHistory.length > 10) room.auction.bidsHistory.length = 10;

    // Full per-player per-turn shot clock reset on every force bid!
    resetClock(room.auction, room.auction.maxTime);
    room.auction.phaseLabel = `FORCING ON ${target.name.toUpperCase()}!`;
    this.addFeed(room, `${mgr.name} bid $${numericBid} to FORCE this player onto ${target.name}!`, 'red');

    if (!this.checkAllOthersPassed(room) && room.auction?.status === 'open') {
      if (this.advanceAuctionTurn(room, mgr.id)) {
        this.emit(room);
      }
    }
    return { ok: true };
  }

  rejectForceBid(room, socketId, managerId) {
    if (room.clockPaused) {
      return { error: 'Draft clock is paused by the host.' };
    }
    if (room.phase !== 'drafting' || !room.auction || room.auction.status !== 'open') {
      return { error: 'Bidding is not currently open.' };
    }
    if (room.auction.bidIntent !== 'force' || !room.auction.forceTargetId) {
      return { error: 'No active Force-Dump bid to block.' };
    }
    const mgr = room.managers.find((m) => m.id === managerId);
    if (!mgr || mgr.isHostOnly) return { error: 'Invalid manager.' };
    if (room.auction.forceTargetId !== mgr.id) {
      return { error: 'Only the targeted manager can block this dump.' };
    }
    if (room.playStyle === 'online' && !mgr.isBot && mgr.socketId !== socketId) {
      return { error: 'You can only block a dump targeting your own team.' };
    }

    const cost = this.getForceBailoutCost(room.auction.highBid);
    const maxSpend =
      room.settings.budgetRule === 'reserve-one'
        ? Math.max(0, mgr.budget - countOpenSlots(mgr.roster))
        : Math.max(0, mgr.budget);
    if (cost > maxSpend) {
      return { error: `Not enough budget left to pay the $${cost} bailout.` };
    }

    mgr.budget = Math.max(0, mgr.budget - cost);
    this.clearTimers(room);
    room.auction.status = 'sold';
    room.auction.phaseLabel = `${mgr.name.toUpperCase()} BLOCKED THE DUMP (-$${cost}) — WAIVED!`;
    this.addFeed(
      room,
      `${mgr.name} paid a $${cost} bailout to BLOCK ${room.auction.highBidderName || 'opponent'}'s dump — player waived!`,
      'amber'
    );
    this.emit(room);

    room.timers.phaseTimeout = setTimeout(() => {
      if (room.phase !== 'drafting') return;
      if (this.checkDraftProgressOrRemainders(room)) return;
      if (room.settings.mode === 'team-auction' || room.settings.mode === 'draft-class-auction') {
        this.startNextTeamAuctionRound(room);
      } else {
        this.startNextAuctionRound(room);
      }
    }, 1800);

    return { ok: true, cost };
  }

  getUnpassedEligibleDrafters(room) {
    if (!room.auction || room.auction.status !== 'open') return [];
    const remaining = this.getRemainingDrafters(room);
    return remaining.filter((m) => {
      if (m.passedCurrent) return false;
      if (room.auction.isPackageDeal && countOpenSlots(m.roster) < 2) return false;
      return true;
    });
  }

  passTurn(room, socketId, managerId) {
    if (room.clockPaused) {
      return { error: 'Draft clock is paused by the host.' };
    }
    if (room.phase !== 'drafting' || !room.auction || room.auction.status !== 'open') {
      return { error: 'Cannot pass right now.' };
    }
    const mgr = room.managers.find((m) => m.id === managerId);
    if (!mgr || mgr.isHostOnly) return { error: 'Invalid manager.' };
    if (room.playStyle === 'online' && !mgr.isBot && mgr.socketId !== socketId) {
      return { error: 'You can only pass for your own team.' };
    }
    if (room.auction.highBidderId === mgr.id) return { error: 'High bidder cannot pass!' };
    if (room.auction.activeTurnManagerId && room.auction.activeTurnManagerId !== mgr.id) {
      return { error: `Wait for ${room.auction.activeTurnManagerName}'s turn!` };
    }

    mgr.passedCurrent = true;
    this.addFeed(room, `${mgr.name} passed.`);
    if (!this.checkAllOthersPassed(room) && room.auction?.status === 'open') {
      if (this.advanceAuctionTurn(room, mgr.id)) {
        this.emit(room);
      }
    }
    return { ok: true };
  }

  acceptUncontested(room, socketId, managerId, slotIndex = null) {
    if (room.clockPaused) {
      return { error: 'Draft clock is paused by the host.' };
    }
    if (room.phase !== 'drafting' || !room.auction || room.auction.status !== 'open') {
      return { error: 'Nothing to accept right now.' };
    }
    if (room.auction.highBid > 0 || room.auction.highBidderId) {
      return { error: 'A bid is already active — raise or pass instead.' };
    }
    const mgr = room.managers.find((m) => m.id === managerId);
    if (!mgr || mgr.isHostOnly || isRosterFull(mgr.roster)) {
      return { error: 'Invalid manager.' };
    }
    if (room.playStyle === 'online' && !mgr.isBot && mgr.socketId !== socketId) {
      return { error: 'You can only accept for your own team.' };
    }
    if (!this.canClaimForFree(room, mgr)) {
      return { error: 'Opponents have not all passed yet.' };
    }
    if (room.auction.activeTurnManagerId && room.auction.activeTurnManagerId !== mgr.id) {
      return { error: `Wait for ${room.auction.activeTurnManagerName}'s turn!` };
    }

    mgr.passedCurrent = false;
    room.auction.highBidderId = mgr.id;
    room.auction.highBidderName = mgr.name;
    room.auction.highBid = 0;
    room.auction.highBidderSlotIndex =
      slotIndex !== null && slotIndex !== undefined ? Number(slotIndex) : null;
    room.auction.bidIntent = 'take';
    room.auction.forceTargetId = null;
    room.auction.forceTargetName = null;
    this.addFeed(room, `${mgr.name} accepted the player uncontested for $0!`, 'emerald');
    this.resolveAuctionRound(room);
    return { ok: true };
  }

  checkAllOthersPassed(room) {
    if (!room.auction || room.auction.status !== 'open') return false;
    const remaining = this.getRemainingDrafters(room);

    // When NO bid is on the table yet:
    // - If ALL eligible players passed -> skip cleanly right now!
    // - If ONLY 1 eligible player remains -> let them choose "Accept Free ($0)" or "Pass"!
    if (!room.auction.highBidderId) {
      const unpassed = this.getUnpassedEligibleDrafters(room);
      if (unpassed.length === 0) {
        this.resolveAuctionRound(room);
        return true;
      }
      return false;
    }

    const activeCompetitors = remaining.filter((m) => this.canManagerActInAuction(room, m));

    if (activeCompetitors.length === 0) {
      // Everyone else passed or can't outbid!
      this.resolveAuctionRound(room);
      return true;
    }
    return false;
  }

  revealBonusClue(room, socketId) {
    if (!room.auction || (room.auction.status !== 'open' && room.auction.status !== 'sealed-open')) {
      return { error: 'No active player.' };
    }
    if (!isBlindLikeMode(room.settings.mode)) return { error: 'Clues only apply in blind modes.' };
    const total = room.auction.customClue ? 1 : room.auction.player.clues.length;
    if (room.auction.cluesShown >= total) return { error: 'All clues are already revealed.' };
    room.auction.cluesShown += 1;
    resetClock(room.auction, Math.max(remainingSeconds(room.auction), 6));
    this.addFeed(room, `Bonus clue revealed!`, 'amber');
    this.emit(room);
    return { ok: true };
  }

  resolveAuctionRound(room) {
    this.clearTimers(room);
    if (!room.auction) return;

    // TEAM SPIN / DRAFT CLASS AUCTION: Winner (or forced target) picks ANY available player from the spun team/class!
    if (room.settings.mode === 'team-auction' || room.settings.mode === 'draft-class-auction') {
      const { spunTeam, teamPlayers, highBidderId, highBid, bidIntent, forceTargetId } = room.auction;
      if (!highBidderId) {
        room.auction.status = 'sold';
        room.auction.phaseLabel = 'NO BIDS — SPINNING NEXT TEAM';
        this.addFeed(room, `Nobody bid on ${spunTeam?.name || 'team'} rights — spinning again!`, 'amber');
        this.emit(room);
        room.timers.phaseTimeout = setTimeout(() => {
          if (room.phase !== 'drafting') return;
          if (!this.checkDraftProgressOrRemainders(room)) {
            this.startNextTeamAuctionRound(room);
          }
        }, 1600);
        return;
      }

      const winner = room.managers.find((m) => m.id === highBidderId);
      let picker = winner;
      let forcedBy = null;
      if (bidIntent === 'force' && forceTargetId && winner) {
        const target = room.managers.find((m) => m.id === forceTargetId);
        if (target && !isRosterFull(target.roster)) {
          picker = target;
          forcedBy = winner;
        }
      }

      if (!picker || !teamPlayers?.length) {
        this.startNextTeamAuctionRound(room);
        return;
      }

      room.auction.status = 'team-picking';
      room.auction.pickerId = picker.id;
      room.auction.pickerName = picker.name;
      room.auction.pickPrice = highBid;
      room.auction.pickForcedById = forcedBy?.id || null;
      room.auction.pickForcedByName = forcedBy?.name || null;
      resetClock(room.auction, 20);
      room.auction.maxTime = 20;
      room.auction.phaseLabel = forcedBy
        ? `${picker.name.toUpperCase()} FORCED TO PICK FROM ${spunTeam.name.toUpperCase()}!`
        : `${picker.name.toUpperCase()} — PICK YOUR ${spunTeam.name.toUpperCase()} PLAYER!`;

      this.addFeed(
        room,
        forcedBy
          ? `${forcedBy.name} paid $${highBid} to force ${picker.name} to pick from ${spunTeam.name}!`
          : `${picker.name} won ${spunTeam.name} pick rights for $${highBid}!`,
        forcedBy ? 'red' : 'emerald'
      );

      this.startAuctionClock(room);
      this.scheduleTeamPickBotIfNeeded(room, picker);
      this.emit(room);
      return;
    }

    const { player, isPackageDeal, packagePlayers, highBidderId, highBidderSlotIndex, highBid, bidIntent, forceTargetId, customClue, cluesShown } = room.auction;
    room.auction.status = 'sold';

    const awardLot = (recipient, price, forcedBy = null) => {
      if (isPackageDeal && Array.isArray(packagePlayers) && packagePlayers.length === 2) {
        this.awardPlayerToManager(room, recipient, packagePlayers[0], forcedBy ? 0 : price, {
          source: forcedBy ? 'forced' : 'auction',
          customClue,
          cluesShown,
          forcedBy,
          forcedCost: forcedBy ? price : 0,
          preferredSlotIndex: forcedBy ? null : highBidderSlotIndex,
        });
        if (countOpenSlots(recipient.roster) > 0) {
          this.awardPlayerToManager(room, recipient, packagePlayers[1], 0, {
            source: forcedBy ? 'forced' : 'auction',
            customClue: null,
            cluesShown: 1,
            forcedBy,
            forcedCost: 0,
          });
        }
      } else {
        this.awardPlayerToManager(room, recipient, player, forcedBy ? 0 : price, {
          source: forcedBy ? 'forced' : 'auction',
          customClue,
          cluesShown,
          forcedBy,
          forcedCost: forcedBy ? price : 0,
          preferredSlotIndex: forcedBy ? null : highBidderSlotIndex,
        });
      }
    };

    if (highBidderId) {
      const winner = room.managers.find((m) => m.id === highBidderId);
      if (bidIntent === 'force' && forceTargetId && winner) {
        const target = room.managers.find((m) => m.id === forceTargetId);
        const targetCanFit =
          target &&
          !isRosterFull(target.roster) &&
          (!isPackageDeal || countOpenSlots(target.roster) >= 2);
        if (targetCanFit) {
          room.auction.phaseLabel = `FORCED ONTO ${target.name.toUpperCase()} ($${highBid} PAID BY ${winner.name.toUpperCase()})!`;
          awardLot(target, highBid, winner);
          if (winner.isBot && Math.random() < 0.34) {
            const forceLines = [
              'Enjoy that contract.',
              'All yours, chef.',
              'Needed a locker room guy.',
              'Good luck fitting him in.',
              'That one is on me.',
            ];
            this.addChat(room, winner.name, forceLines[Math.floor(Math.random() * forceLines.length)], {
              isBot: true,
              senderManagerId: winner.id,
            });
          }
        } else {
          room.auction.phaseLabel = `SOLD TO ${winner.name.toUpperCase()} — $${highBid}!`;
          awardLot(winner, highBid, null);
        }
      } else if (winner) {
        room.auction.phaseLabel = `${isPackageDeal ? 'PACKAGE ' : ''}SOLD TO ${winner.name.toUpperCase()} — $${highBid}!`;
        awardLot(winner, highBid, null);
        if (winner.isBot && Math.random() < 0.34) {
          const winLines = [
            'Steal at that price.',
            'My kind of hooper.',
            'Easy check, next lot.',
            'Locks up the rotation.',
            'Worth every dollar.',
          ];
          this.addChat(room, winner.name, winLines[Math.floor(Math.random() * winLines.length)], {
            isBot: true,
            senderManagerId: winner.id,
          });
        }
      }
    } else {
      // Nobody bid (everyone passed) — skip cleanly! Only assign at $0 if deck is completely exhausted.
      const rem = this.getRemainingDrafters(room);
      if (isPackageDeal) {
        room.auction.phaseLabel = 'NO BIDS — PACKAGE PASSED!';
        this.addFeed(room, 'Nobody bid on the Package Deal — passed!', 'amber');
      } else if (room.deck.length <= 1 && rem.length > 0) {
        const target = [...rem].sort((a, b) => countOpenSlots(b.roster) - countOpenSlots(a.roster))[0];
        room.auction.phaseLabel = `ASSIGNED TO ${target.name.toUpperCase()} ($0)`;
        this.awardPlayerToManager(room, target, player, 0, { source: 'leftover', customClue, cluesShown });
      } else {
        room.auction.phaseLabel = 'NO BIDS — PASSED!';
        this.addFeed(room, 'Everyone passed — moving to next player.', 'amber');
      }
    }

    this.emit(room);

    // Pause briefly for dramatic SOLD! beat before next player
    room.timers.phaseTimeout = setTimeout(() => {
      if (room.phase !== 'drafting') return;
      if (this.checkDraftProgressOrRemainders(room)) return;
      if (
        room.playStyle === 'online' &&
        room.settings.hostMode === 'custom-host' &&
        supportsCustomHost(room.settings.mode)
      ) {
        room.auction = {
          status: 'awaiting-host',
          roundNumber: room.roundNumber,
          player: null,
          customClue: null,
          cluesShown: 1,
          highBid: 0,
          highBidderId: null,
          highBidderName: null,
          bidsHistory: [],
          timeLeft: room.settings.shotClockSeconds,
          maxTime: room.settings.shotClockSeconds,
          phaseLabel: 'HOST PICKING NEXT PLAYER',
          sealedBids: {},
          sealedRevealed: false,
        };
        this.emit(room);
      } else {
        this.startNextAuctionRound(room);
      }
    }, 2200);
  }

  submitSealedBid(room, socketId, managerId, amount, slotIndex = null) {
    if (room.clockPaused) {
      return { error: 'Draft clock is paused by the host.' };
    }
    if (room.phase !== 'drafting' || !room.auction || room.auction.status !== 'sealed-open') {
      return { error: 'Sealed bidding is not open.' };
    }
    const mgr = room.managers.find((m) => m.id === managerId);
    if (!mgr || mgr.isHostOnly || isRosterFull(mgr.roster)) return { error: 'Cannot bid right now.' };
    if (!this.canControlManager(room, socketId, mgr)) {
      return { error: 'You can only submit your own bid.' };
    }

    const maxLegal = getMaxLegalBid(mgr, room.settings.budgetRule);
    if (room.auction.sealedBids[mgr.id] !== undefined) return { error: 'Your bid is already locked.' };
    const val = amount === null ? null : amount;
    if (val !== null && (!Number.isInteger(val) || val < 0 || val > maxLegal)) {
      return { error: `Enter a whole-dollar bid between $0 and $${maxLegal}, or pass.` };
    }
    room.auction.sealedBids[mgr.id] = val;
    if (!room.auction.sealedSlots) room.auction.sealedSlots = {};
    room.auction.sealedSlots[mgr.id] =
      slotIndex !== null && slotIndex !== undefined ? Number(slotIndex) : null;

    const rem = this.getRemainingDrafters(room);
    const allSubmitted = rem.every((m) => room.auction.sealedBids[m.id] !== undefined);
    if (allSubmitted) {
      this.resolveSealedBids(room);
    } else {
      this.emit(room);
    }
    return { ok: true, amount: val };
  }

  resolveSealedBids(room) {
    this.clearTimers(room);
    if (!room.auction || room.auction.status !== 'sealed-open') return;

    const rem = this.getRemainingDrafters(room);
    const entries = rem.map((m) => ({
      managerId: m.id,
      managerName: m.name,
      amount: room.auction.sealedBids[m.id] ?? null,
      openSlots: countOpenSlots(m.roster),
      budget: m.budget,
    }));

    const compare = (a, b) => b.amount - a.amount || b.openSlots - a.openSlots || b.budget - a.budget;
    const bids = entries.filter(entry => entry.amount !== null).sort(compare);
    const tied = bids.filter(entry => compare(bids[0], entry) === 0);
    const winnerEntry = tied[Math.floor(Math.random() * tied.length)] || null;
    const winner = room.managers.find(m => m.id === winnerEntry?.managerId);
    if (!winner) room.draftedIds.add(room.auction.player.id);

    room.auction.status = 'sealed-revealed';
    room.auction.sealedRevealed = true;
    room.auction.sealedResults = [...bids, ...entries.filter(entry => entry.amount === null)];
    room.auction.highBid = winnerEntry?.amount ?? 0;
    room.auction.highBidderId = winnerEntry?.managerId ?? null;
    room.auction.highBidderName = winnerEntry?.managerName ?? null;
    room.auction.phaseLabel = winnerEntry
      ? `${winnerEntry.managerName} wins ($${winnerEntry.amount})${tied.length > 1 ? ' · tie draw' : ''}`
      : 'All passed · no sale';

    if (winner) {
      const winnerSlot = room.auction.sealedSlots?.[winner.id] ?? null;
      this.awardPlayerToManager(room, winner, room.auction.player, winnerEntry.amount, {
        source: 'sealed',
        preferredSlotIndex: winnerSlot,
      });
    }

    this.emit(room);

    room.timers.phaseTimeout = setTimeout(() => {
      if (room.phase !== 'drafting') return;
      if (!this.checkDraftProgressOrRemainders(room)) {
        this.startNextAuctionRound(room);
      }
    }, 3400);
  }

  // ====================== RANDOM TEAM SNAKE DRAFT ======================

  initSnakeDraft(room) {
    const drafters = room.managers.filter((m) => !m.isHostOnly);
    const order = [];
    for (let r = 0; r < room.settings.rosterSize; r++) {
      const roundOrder = r % 2 === 0 ? drafters : [...drafters].reverse();
      for (const m of roundOrder) {
        order.push({ round: r + 1, managerId: m.id, managerName: m.name });
      }
    }

    room.snake = {
      pickOrder: order,
      pickIndex: 0,
      currentTeam: null, // { code, name, color, accent }
      spinning: false,
      spinNonce: 0,
      availablePlayers: [], // players matching currentTeam
      status: 'awaiting-spin', // 'awaiting-spin' | 'awaiting-pick'
    };

    this.emit(room);
    this.scheduleSnakeBotIfNeeded(room);
  }

  getValidSnakeTeams(room) {
    return this.getValidTeamsInPool(room);
  }

  spinTeamWheel(room, socketId, managerId) {
    if (room.clockPaused) return { error: 'Draft clock is paused by the host.' };
    if (room.phase !== 'drafting' || !room.snake || room.snake.status !== 'awaiting-spin') {
      return { error: 'Wheel cannot be spun right now.' };
    }
    const turn = room.snake.pickOrder[room.snake.pickIndex];
    if (!turn) return { error: 'Draft already complete.' };
    const mgr = room.managers.find((m) => m.id === turn.managerId);
    if (!mgr) return { error: 'Manager missing.' };
    if (!this.canControlManager(room, socketId, mgr)) {
      return { error: `It's ${mgr.name}'s turn to spin!` };
    }

    const validTeams = this.getValidSnakeTeams(room);
    if (!validTeams.length) {
      this.finishDraftingPhase(room);
      return { ok: true, exhausted: true };
    }
    const chosen = pickBoardSpin(room, validTeams, (team) => team.code);
    const teamPlayers = this.getAvailableTeamPlayers(room, chosen.code);

    room.snake.spinning = true;
    room.snake.spinNonce += 1;
    room.snake.currentTeam = chosen;
    room.snake.availablePlayers = teamPlayers;
    room.snake.status = 'awaiting-pick';
    this.addFeed(room, `${mgr.name} spun the ${chosen.name.toUpperCase()} (${chosen.code})!`, 'gold');
    this.emit(room);

    const spin = room.snake;
    const nonce = spin.spinNonce;
    setTimeout(() => {
      if (room.snake === spin && spin.spinNonce === nonce) {
        room.snake.spinning = false;
        this.emit(room);
        this.scheduleSnakeBotIfNeeded(room);
      }
    }, 1400);

    return { ok: true, team: chosen };
  }

  pickSnakePlayer(room, socketId, playerId, slotIndex = null) {
    if (room.clockPaused) return { error: 'Draft clock is paused by the host.' };
    if (room.phase !== 'drafting' || !room.snake || room.snake.status !== 'awaiting-pick') {
      return { error: 'Spin the wheel first!' };
    }
    const turn = room.snake.pickOrder[room.snake.pickIndex];
    const mgr = room.managers.find((m) => m.id === turn.managerId);
    if (!mgr) return { error: 'Manager missing.' };
    if (!this.canControlManager(room, socketId, mgr)) {
      return { error: `It's ${mgr.name}'s turn to pick!` };
    }

    const player = room.snake.availablePlayers.find((p) => p.id === playerId);
    if (!player || room.draftedIds.has(player.id)) {
      return { error: 'Player not available from that team.' };
    }

    this.awardPlayerToManager(room, mgr, player, 0, { source: 'snake', preferredSlotIndex: slotIndex });
    room.snake.pickIndex += 1;
    room.snake.currentTeam = null;
    room.snake.availablePlayers = [];
    room.snake.status = 'awaiting-spin';

    if (room.snake.pickIndex >= room.snake.pickOrder.length) {
      this.finishDraftingPhase(room);
    } else {
      this.emit(room);
      this.scheduleSnakeBotIfNeeded(room);
    }
    return { ok: true };
  }

  useSnakeWildcard(room, socketId) {
    if (room.clockPaused) return { error: 'Draft clock is paused by the host.' };
    if (room.phase !== 'drafting' || !room.snake) return { error: 'Not in snake mode.' };
    const turn = room.snake.pickOrder[room.snake.pickIndex];
    const mgr = room.managers.find((m) => m.id === turn.managerId);
    if (!mgr || mgr.wildcardUsed) return { error: 'Wildcard already used!' };
    if (!this.canControlManager(room, socketId, mgr)) {
      return { error: `It's ${mgr.name}'s turn!` };
    }
    mgr.wildcardUsed = true;
    room.snake.status = 'awaiting-spin';
    room.snake.currentTeam = null;
    room.snake.availablePlayers = [];
    this.addFeed(room, `${mgr.name} burned their Wildcard Re-Spin!`, 'amber');
    return this.spinTeamWheel(room, socketId, mgr.id);
  }

  scheduleSnakeBotIfNeeded(room) {
    if (!room.snake || room.phase !== 'drafting') return;
    const turn = room.snake.pickOrder[room.snake.pickIndex];
    if (!turn) return;
    const mgr = room.managers.find((m) => m.id === turn.managerId);
    if (!mgr || (!mgr.isBot && !this.hasAbsentSeat(room, mgr))) return;
    const pickIndex = room.snake.pickIndex;
    const mayAct = () => room.phase === 'drafting' && room.snake?.pickIndex === pickIndex &&
      (mgr.isBot || this.hasAbsentSeat(room, mgr));

    if (room.snake.status === 'awaiting-spin') {
      this.scheduleBot(room, () => {
        if (mayAct() && room.snake.status === 'awaiting-spin') {
          this.spinTeamWheel(room, null, mgr.id);
        }
      }, 950);
    } else if (room.snake.status === 'awaiting-pick' && !room.snake.spinning) {
      this.scheduleBot(room, () => {
        if (!mayAct() || room.snake.status !== 'awaiting-pick') return;
        const options = room.snake.availablePlayers;
        if (!options.length) return;
        // Prefer natural open slot + high OVR
        const sorted = [...options].sort((a, b) => {
          const fitA = mgr.roster.some((s) => !s.pick && evaluateSlotFit(a, s.slotType, true).fit === 'natural') ? 4 : 0;
          const fitB = mgr.roster.some((s) => !s.pick && evaluateSlotFit(b, s.slotType, true).fit === 'natural') ? 4 : 0;
          return (b.ovr + fitB) - (a.ovr + fitA);
        });
        this.pickSnakePlayer(room, null, sorted[0].id);
      }, 1100);
    }
  }

  // ====================== AI BOT BIDDING ======================

  estimateBotMaxWilling(bot, player, room) {
    const budget = bot.budget;
    const open = countOpenSlots(bot.roster);
    const maxLegal = getMaxLegalBid(bot, room.settings.budgetRule);
    if (maxLegal <= 0 || open <= 0) return 0;

    // In blind mode, bots guess loosely from clues / stats (so they can get tricked too!)
    if (room.settings.mode === 'blind-clue') {
      const baseRatio = bot.botPersonality === 'star-chaser' ? 0.52 : bot.botPersonality === 'value-sniper' ? 0.30 : 0.40;
      const noise = (Math.random() - 0.32) * 0.25;
      const target = Math.round((budget / Math.max(1, open)) * (1.25 + baseRatio + noise));
      return clamp(target, 1, maxLegal);
    }

    if (room.settings.mode === 'mystery-stats') {
      // Bid from the published line. Do not infer positional fit or use private ratings.
      const { ppg, rpg, apg, allStars, mvps, dpoys } = player.stats;
      const production = (ppg || 0) + (rpg || 0) * .55 + (apg || 0) * .85 +
        Math.min(5, allStars || 0) * .75 + (mvps || 0) * 2 + (dpoys || 0) * 1.5;
      const strength = clamp(production / 18, .4, 2.6);
      return clamp(Math.round(budget / open * strength + Math.random() - .5), 1, maxLegal);
    }

    const avgBudgetPerSlot = room.settings.startingBudget / room.settings.rosterSize;
    let multiplier =
      player.ovr >= 96 ? 3.2 :
      player.ovr >= 93 ? 2.5 :
      player.ovr >= 90 ? 1.8 :
      player.ovr >= 86 ? 1.05 :
      player.ovr >= 82 ? 0.72 : 0.42;

    if (bot.botPersonality === 'star-chaser' && player.ovr >= 92) multiplier *= 1.25;
    if (bot.botPersonality === 'value-sniper') multiplier *= 0.85;

    // Check position fit urgency (value Centers higher when open, penalize duplicate guards!)
    const needsCenter =
      player.primaryPos === 'C' &&
      bot.roster.some((s) => !s.pick && !s.isBench && s.slotType === 'C');
    const hasNaturalOpen = bot.roster.some(
      (s) => !s.pick && !s.isBench && evaluateSlotFit(player, s.slotType, true).fit === 'natural'
    );
    if (needsCenter) multiplier *= 1.24;
    else if (hasNaturalOpen) multiplier *= 1.12;
    else multiplier *= 0.72;

    // Archetype-smart synergy valuation: reward playmaking, spacing, rim protection; avoid cramped/ball-dominant clashes
    const { tags } = getPlayerArchetype(player);
    const existingPlayers = bot.roster
      .filter((s) => !s.isBench && s.pick?.player)
      .map((s) => s.pick.player);
    const existingTags = existingPlayers.map((p) => getPlayerArchetype(p).tags);
    const hasPlaymaker = existingTags.some((t) => t.isPlaymaker);
    const hasRimProtector = existingTags.some((t) => t.isRimProtector);
    const nonShooterCount = existingTags.filter((t) => t.isNonShooter).length;
    const ballDomCount = existingTags.filter((t) => t.isBallDominant).length;

    if (!hasPlaymaker && tags.isPlaymaker) multiplier *= 1.14;
    if (!hasRimProtector && tags.isRimProtector) multiplier *= 1.14;
    if (tags.isSpacer && nonShooterCount >= 1) multiplier *= 1.1;
    if (tags.isNonShooter && nonShooterCount >= 2) multiplier *= 0.8;
    if (tags.isBallDominant && ballDomCount >= 3) multiplier *= 0.85;

    if (existingPlayers.length >= 2) {
      const curSyn = evaluateTeamSynergy(bot.roster, room.settings.oopPenaltyEnabled);
      const testRoster = bot.roster.map((s) => ({ ...s }));
      const targetSlotIdx = findBestSlotIndex(testRoster, player);
      if (targetSlotIdx >= 0 && !testRoster[targetSlotIdx].isBench) {
        testRoster[targetSlotIdx].pick = { pickId: 'tmp', player, pricePaid: 0, revealed: true };
        const nextSyn = evaluateTeamSynergy(testRoster, room.settings.oopPenaltyEnabled);
        const synDelta = nextSyn.bonus - curSyn.bonus;
        multiplier *= 1 + clamp(synDelta * 0.1, -0.22, 0.25);
      }
    }

    const fair = Math.round(avgBudgetPerSlot * multiplier + (Math.random() * 2 - 1));
    return clamp(Math.max(1, fair), 1, maxLegal);
  }

  scheduleBotActionsForRound(room) {
    this.clearBotTimers(room);
    if (!room.auction) return;

    const bots = this.getRemainingDrafters(room).filter((m) => m.isBot);
    for (const bot of bots) {
      if (room.auction.status === 'sealed-open') {
        const delay = 1400 + Math.random() * 2800;
        this.scheduleBot(room, () => {
          if (room.phase !== 'drafting' || room.auction?.status !== 'sealed-open') return;
          const bid = this.estimateBotMaxWilling(bot, room.auction.player, room);
          this.submitSealedBid(room, null, bot.id, Math.max(0, bid - Math.floor(Math.random() * 2)));
        }, delay);
      } else if (room.auction.status === 'open') {
        this.scheduleSingleBotBidCheck(room, bot, 1200 + Math.random() * 1800);
      }
    }
  }

  scheduleBotResponses(room) {
    this.clearBotTimers(room);
    if (!room.auction || room.auction.status !== 'open') return;
    const bots = this.getRemainingDrafters(room).filter(
      (m) => m.isBot && !m.passedCurrent && m.id !== room.auction.highBidderId
    );
    for (const bot of bots) {
      this.scheduleSingleBotBidCheck(room, bot, 900 + Math.random() * 1600);
    }
  }

  scheduleSingleBotBidCheck(room, bot, delay) {
    this.scheduleBot(room, () => {
      if (room.phase !== 'drafting' || !room.auction || room.auction.status !== 'open') return;
      if (bot.passedCurrent || bot.id === room.auction.highBidderId || isRosterFull(bot.roster)) return;
      if (room.auction.isPackageDeal && countOpenSlots(bot.roster) < 2) {
        bot.passedCurrent = true;
        this.checkAllOthersPassed(room);
        return;
      }
      const frozenRemaining = (bot.frozenUntil || 0) - Date.now();
      if (frozenRemaining > 0) {
        this.scheduleSingleBotBidCheck(room, bot, frozenRemaining + 350);
        return;
      }

      const player = room.auction.player;
      const nextBid = Math.max(1, room.auction.highBid + 1);
      const maxLegal = getMaxLegalBid(bot, room.settings.budgetRule);

      // In Open Auction, bots sometimes pay $1-$3 to FORCE trap/low-tier players onto an opponent!
      const maxForce =
        room.settings.budgetRule === 'reserve-one'
          ? Math.max(0, bot.budget - countOpenSlots(bot.roster))
          : Math.max(0, bot.budget);
      if (
        !room.auction.isPackageDeal &&
        room.settings.allowForceDump &&
        room.settings.mode === 'open-auction' &&
        player &&
        player.tier === 'C' &&
        nextBid <= 3 &&
        nextBid <= maxForce &&
        Math.random() < 0.45
      ) {
        const opps = this.getRemainingDrafters(room).filter(
          (m) =>
            m.id !== bot.id &&
            !isRosterFull(m.roster) &&
            (!room.auction.isPackageDeal || countOpenSlots(m.roster) >= 2)
        );
        if (opps.length > 0) {
          const target = opps[Math.floor(Math.random() * opps.length)];
          const fRes = this.forceBid(room, null, bot.id, target.id, nextBid);
          if (fRes?.ok) return;
        }
      }

      const rightsOptions = ['team-auction', 'draft-class-auction'].includes(room.settings.mode) ? room.auction.teamPlayers : null;
      const willingness = rightsOptions?.length
        ? Math.max(...rightsOptions.map(option => this.estimateBotMaxWilling(bot, option, room)))
        : this.estimateBotMaxWilling(bot, player, room);

      if (nextBid <= willingness && nextBid <= maxLegal) {
        const jump = nextBid + 2 <= willingness && Math.random() < 0.2 ? 2 : 1;
        this.placeBid(room, null, bot.id, Math.min(maxLegal, Math.max(1, room.auction.highBid + jump)));
      } else {
        this.passTurn(room, null, bot.id);
      }
    }, delay);
  }

  // ====================== LIVE MULTIPLAYER DEEP CUT DUEL ======================

  initDeepCutDuel(room) {
    const prompts = getDeepCutRoundPrompts({
      mode: 'endless',
      seed: Math.floor(Math.random() * 1e9),
    });
    const maxTime = clamp(Math.round(Number(room.settings.shotClockSeconds) || 25), 10, 45);
    const scores = {};
    for (const m of room.managers) {
      scores[m.id] = {
        totalPoints: 0,
        totalMultiplier: 1,
        hits: 0,
        usedPlayerIds: [],
        history: [],
      };
    }

    room.deepCut = {
      status: 'playing',
      prompts,
      roundIdx: 0,
      totalRounds: prompts.length,
      timeLeft: maxTime,
      maxTime,
      roundAnswers: {},
      scores,
      lastRoundReveal: null,
      standings: [],
    };

    this.addFeed(room, `Shotclock Duel started (${prompts.length} prompts, ${maxTime}s each).`, 'gold');
    this.startDeepCutRound(room, 0);
  }

  startDeepCutRound(room, roundIdx) {
    const dc = room.deepCut;
    if (!dc) return;
    this.clearTimers(room);

    dc.roundIdx = roundIdx;
    dc.status = 'playing';
    resetClock(dc, dc.maxTime);
    dc.lastRoundReveal = null;
    dc.roundAnswers = {};

    for (const m of room.managers) {
      dc.roundAnswers[m.id] = {
        locked: false,
        triesLeft: 3,
        triedWrongIds: [],
        valid: false,
        player: null,
        points: 0,
        multiplier: 0,
        pickPct: 0,
        rarityTier: '',
        rarityTone: 'slate',
        autocorrected: false,
        duplicatePick: false,
        reason: null,
      };
    }

    const prompt = dc.prompts[roundIdx];
    this.addFeed(room, `Prompt #${roundIdx + 1}: ${prompt.title}`, 'blue');

    room.timers.clockInterval = setInterval(() => {
      if (!room.deepCut || room.deepCut.status !== 'playing') return;
      if (room.clockPaused) return;
      room.deepCut.timeLeft = remainingSeconds(room.deepCut);
      if (room.deepCut.timeLeft <= 0) {
        this.resolveDeepCutRound(room);
      } else {
        this.emit(room);
      }
    }, 1000);

    this.scheduleDeepCutBots(room);
    this.emit(room);
  }

  scheduleDeepCutBots(room) {
    const dc = room.deepCut;
    if (!dc || dc.status !== 'playing') return;
    const prompt = dc.prompts[dc.roundIdx];
    if (!prompt) return;

    const bots = room.managers.filter((m) => m.isBot);
    for (const bot of bots) {
      const delay = Math.round(2500 + Math.random() * 6500);
      this.scheduleBot(room, () => {
        if (!room.deepCut || room.deepCut.status !== 'playing') return;
        const ans = room.deepCut.roundAnswers[bot.id];
        if (!ans || ans.locked) return;

        // Small miss chance for realism
        if (Math.random() < 0.12) {
          this.skipDeepCutRound(room, null, bot.id);
          return;
        }

        const score = room.deepCut.scores[bot.id];
        const used = new Set(score?.usedPlayerIds || []);
        const candidates = ALL_NBA_DIRECTORY.filter((p) => !used.has(p.id) && prompt.matches(p));
        if (candidates.length === 0) {
          this.skipDeepCutRound(room, null, bot.id);
          return;
        }

        // Weight pick by bot personality
        const ranked = [...candidates].sort((a, b) => {
          const scoreA = (a.curated ? 100 : 0) + (a.ppg || 0) * 3 + (a.allStars || 0) * 15;
          const scoreB = (b.curated ? 100 : 0) + (b.ppg || 0) * 3 + (b.allStars || 0) * 15;
          return scoreB - scoreA;
        });

        let poolSlice = ranked;
        if (bot.botPersonality === 'star-chaser') {
          poolSlice = ranked.slice(0, Math.max(5, Math.floor(ranked.length * 0.2)));
        } else if (bot.botPersonality === 'value-sniper') {
          const start = Math.floor(ranked.length * 0.35);
          poolSlice = ranked.slice(start, Math.max(start + 5, Math.floor(ranked.length * 0.85)));
        } else {
          const start = Math.floor(ranked.length * 0.1);
          poolSlice = ranked.slice(start, Math.max(start + 8, Math.floor(ranked.length * 0.55)));
        }
        const pick = poolSlice[Math.floor(Math.random() * poolSlice.length)] || ranked[0];
        this.submitDeepCutGuess(room, null, bot.id, pick.name);
      }, delay);
    }
  }

  submitDeepCutGuess(room, socketId, managerId, rawGuess) {
    if (room.clockPaused) return { error: 'Draft clock is paused by the host.' };
    const dc = room.deepCut;
    if (!dc || dc.status !== 'playing') return { error: 'Round is not accepting answers.' };

    const mgr = managerId
      ? room.managers.find((m) => m.id === managerId)
      : room.managers.find((m) => m.socketId === socketId && !m.isBot);
    if (!mgr) return { error: 'Player not found.' };

    if (room.playStyle === 'online' && !mgr.isBot && mgr.socketId !== socketId) {
      return { error: 'You can only answer for yourself.' };
    }

    const ans = dc.roundAnswers[mgr.id];
    const score = dc.scores[mgr.id];
    if (!ans || !score) return { error: 'Player state unavailable.' };
    if (ans.locked) return { error: 'Your answer is already locked in!' };

    const prompt = dc.prompts[dc.roundIdx];
    const raw = String(rawGuess || '').trim();
    if (!raw) return { error: 'Enter a player name.', feedbackTone: 'amber', feedbackTitle: 'Empty guess' };

    const resolved = resolveTypedPlayer(raw, [...score.usedPlayerIds, ...ans.triedWrongIds]);

    if (resolved.status === 'not-found') {
      return {
        error: `No NBA player matched "${raw}" — check the spelling.`,
        feedbackTone: 'amber',
        feedbackTitle: 'Player not found',
      };
    }

    if (resolved.status === 'ambiguous') {
      return {
        error: resolved.options ? `Add the player’s first and last season in parentheses: ${resolved.options.map(player => `${player.name} (${player.fromYear}-${player.toYear})`).join(' or ')}.` : `${resolved.count} players share that last name. Enter their full name.`,
        feedbackTone: 'amber',
        feedbackTitle: 'Clarify the player',
      };
    }

    if (resolved.status === 'duplicate' && resolved.player) {
      return {
        error: `You already picked ${resolved.player.name}.`,
        feedbackTone: 'amber',
        feedbackTitle: 'Already used',
      };
    }

    const player = resolved.player;
    if (!player) {
      return { error: 'Player not found.', feedbackTone: 'amber', feedbackTitle: 'Player not found' };
    }

    const evalRes = evaluateDeepCutAnswer(prompt, player.id, score.usedPlayerIds);

    if (evalRes.valid) {
      ans.locked = true;
      ans.valid = true;
      ans.player = evalRes.player;
      ans.points = evalRes.points;
      ans.multiplier = evalRes.multiplier;
      ans.pickPct = evalRes.pickPct;
      ans.rarityTier = evalRes.rarityTier;
      ans.rarityTone = evalRes.rarityTone;
      ans.autocorrected = Boolean(resolved.autocorrected);
      ans.reason = null;

      score.usedPlayerIds.push(evalRes.player.id);
      score.totalPoints += evalRes.points;
      score.hits += 1;
      score.totalMultiplier *= Math.max(1, evalRes.multiplier);

      this.addFeed(room, `${mgr.name} locked in.`, 'neutral');

      if (room.managers.every((m) => dc.roundAnswers[m.id]?.locked)) {
        this.resolveDeepCutRound(room);
      } else {
        this.emit(room);
      }
      return { ok: true, locked: true, valid: true };
    }

    // Wrong stat — costs 1 try!
    ans.triesLeft = Math.max(0, ans.triesLeft - 1);
    ans.triedWrongIds.push(player.id);
    const autoNote = resolved.autocorrected ? ` (matched "${player.name}")` : '';

    if (ans.triesLeft > 0) {
      this.emit(room);
      return {
        error: `${evalRes.reason}${autoNote} ${ans.triesLeft} ${ans.triesLeft === 1 ? 'try' : 'tries'} left!`,
        feedbackTone: 'red',
        feedbackTitle: 'Incorrect!',
        triesLeft: ans.triesLeft,
      };
    }

    // Out of tries — lock as miss
    ans.locked = true;
    ans.valid = false;
    ans.player = evalRes.player;
    ans.points = 0;
    ans.multiplier = 0;
    ans.pickPct = 0;
    ans.rarityTier = 'INCORRECT';
    ans.rarityTone = 'red';
    ans.autocorrected = Boolean(resolved.autocorrected);
    ans.reason = `${evalRes.reason}${autoNote}`;

    this.addFeed(room, `${mgr.name} locked in.`, 'neutral');

    if (room.managers.every((m) => dc.roundAnswers[m.id]?.locked)) {
      this.resolveDeepCutRound(room);
    } else {
      this.emit(room);
    }
    return { ok: true, locked: true, valid: false };
  }

  skipDeepCutRound(room, socketId, managerId) {
    if (room.clockPaused) return { error: 'Draft clock is paused by the host.' };
    const dc = room.deepCut;
    if (!dc || dc.status !== 'playing') return { error: 'Round is not active.' };

    const mgr = managerId
      ? room.managers.find((m) => m.id === managerId)
      : room.managers.find((m) => m.socketId === socketId && !m.isBot);
    if (!mgr) return { error: 'Player not found.' };
    if (room.playStyle === 'online' && !mgr.isBot && mgr.socketId !== socketId) {
      return { error: 'Not allowed.' };
    }

    const ans = dc.roundAnswers[mgr.id];
    if (!ans || ans.locked) return { ok: true };

    ans.locked = true;
    ans.valid = false;
    ans.points = 0;
    ans.multiplier = 0;
    ans.pickPct = 0;
    ans.rarityTier = 'SKIPPED';
    ans.rarityTone = 'red';
    ans.reason = 'Skipped prompt.';

    this.addFeed(room, `${mgr.name} locked in.`, 'neutral');

    if (room.managers.every((m) => dc.roundAnswers[m.id]?.locked)) {
      this.resolveDeepCutRound(room);
    } else {
      this.emit(room);
    }
    return { ok: true };
  }

  resolveDeepCutRound(room) {
    const dc = room.deepCut;
    if (!dc || dc.status !== 'playing') return;
    this.clearTimers(room);

    const prompt = dc.prompts[dc.roundIdx];
    const pickCounts = {};

    for (const m of room.managers) {
      const ans = dc.roundAnswers[m.id];
      if (!ans.locked) {
        ans.locked = true;
        ans.valid = false;
        ans.points = 0;
        ans.multiplier = 0;
        ans.pickPct = 0;
        ans.rarityTier = 'TIMEOUT';
        ans.rarityTone = 'red';
        ans.reason = 'Time expired — no answer locked in!';
      }
      if (ans.valid && ans.player?.id) {
        pickCounts[ans.player.id] = (pickCounts[ans.player.id] || 0) + 1;
      }
    }

    const entries = room.managers.map((m) => {
      const ans = dc.roundAnswers[m.id];
      const duplicatePick = Boolean(ans.valid && ans.player?.id && pickCounts[ans.player.id] > 1);
      ans.duplicatePick = duplicatePick;

      const entry = {
        managerId: m.id,
        managerName: m.name,
        isBot: m.isBot,
        valid: ans.valid,
        reason: ans.reason,
        player: ans.player,
        autocorrected: Boolean(ans.autocorrected),
        duplicatePick,
        points: ans.points,
        multiplier: ans.multiplier,
        pickPct: ans.pickPct,
        rarityTier: ans.rarityTier,
        rarityTone: ans.rarityTone,
        promptTitle: prompt.title,
        roundIdx: dc.roundIdx,
      };
      dc.scores[m.id].history.push(entry);
      return entry;
    });

    entries.sort((a, b) => b.points - a.points || b.multiplier - a.multiplier);

    const bestDeepCut = evaluateDeepCutAnswer(prompt, null, []).bestDeepCut;
    if (!Array.isArray(dc.roundRarestAnswers)) dc.roundRarestAnswers = [];
    dc.roundRarestAnswers[dc.roundIdx] = bestDeepCut;
    dc.lastRoundReveal = {
      roundIdx: dc.roundIdx,
      prompt: {
        id: prompt.id,
        category: prompt.category,
        title: prompt.title,
        subtitle: prompt.subtitle,
        badge: prompt.badge,
      },
      entries,
      bestDeepCut,
    };

    const topWinner = entries.find((e) => e.valid);
    if (topWinner) {
      this.addFeed(
        room,
        `Round ${dc.roundIdx + 1} winner: ${topWinner.managerName} with ${topWinner.player.name} (+${topWinner.points} pts)!`,
        'gold'
      );
    } else {
      this.addFeed(room, `Round ${dc.roundIdx + 1}: Nobody hit ${prompt.title}!`, 'red');
    }

    dc.status = 'round-reveal';
    resetClock(dc, 7);

    room.timers.clockInterval = setInterval(() => {
      if (!room.deepCut || room.deepCut.status !== 'round-reveal') return;
      if (room.clockPaused) return;
      room.deepCut.timeLeft = remainingSeconds(room.deepCut);
      if (room.deepCut.timeLeft <= 0) {
        this.advanceDeepCutRound(room, room.hostSocketId, true);
      } else {
        this.emit(room);
      }
    }, 1000);

    this.emit(room);
  }

  advanceDeepCutRound(room, socketId, isAuto = false, roundIdx) {
    if (room.clockPaused) return { error: 'Draft clock is paused by the host.' };
    const dc = room.deepCut;
    if (!dc || dc.status !== 'round-reveal') return { error: 'Not waiting for next round.' };
    if (roundIdx != null && roundIdx !== dc.roundIdx) return { error: 'That round already ended.' };
    if (!isAuto && !room.managers.some(manager =>
      !manager.isBot && manager.connected && !manager.isHostOnly && this.canControlManager(room, socketId, manager)
    )) return { error: 'Only a player can advance the duel.' };
    this.clearTimers(room);

    if (dc.roundIdx + 1 < dc.totalRounds) {
      this.startDeepCutRound(room, dc.roundIdx + 1);
    } else {
      this.finishDeepCutDuel(room);
    }
    return { ok: true };
  }

  finishDeepCutDuel(room) {
    const dc = room.deepCut;
    if (!dc) return;
    this.clearTimers(room);

    const standings = room.managers
      .map((m) => {
        const s = dc.scores[m.id];
        return {
          managerId: m.id,
          name: m.name,
          isBot: m.isBot,
          totalPoints: s.totalPoints,
          hits: s.hits,
          totalMultiplier: s.totalMultiplier,
          comboOddsText: s.hits > 0 ? formatRarityOdds(s.totalMultiplier) : '—',
          history: s.history,
        };
      })
      .sort((a, b) => b.totalPoints - a.totalPoints || b.hits - a.hits);
    const leader = standings[0];
    const champion = leader?.totalPoints > 0 &&
      !standings.slice(1).some(team => team.totalPoints === leader.totalPoints && team.hits === leader.hits)
      ? leader.managerId : null;
    for (const [index, team] of standings.entries()) {
      const firstEqual = standings.findIndex(other => other.totalPoints === team.totalPoints && other.hits === team.hits);
      team.rank = Math.min(index, firstEqual) + 1;
    }
    dc.winnerId = champion;

    dc.standings = standings;
    dc.status = 'finished';
    dc.timeLeft = 0;
    room.phase = 'showdown';

    // Record into Room Leaderboard so rematches track Deep Cut Duel wins!
    if (!room.sessionRecordedForDraft && standings.length > 0) {
      room.sessionRecordedForDraft = true;
      const champId = champion;
      for (const st of standings) {
        const key = st.name.toLowerCase();
        if (!room.sessionStats[key]) {
          room.sessionStats[key] = {
            name: st.name,
            titles: 0,
            draftsPlayed: 0,
            totalVotes: 0,
            bestTeamOvr: 0,
          };
        }
        room.sessionStats[key].draftsPlayed += 1;
        if (st.managerId === champId) room.sessionStats[key].titles += 1;
      }
      this.persistLeagueIfNeeded(
        room,
        standings.map((st) => ({ id: st.managerId, name: st.name, ovr: 0, memberId: room.managers.find(manager => manager.id === st.managerId)?.memberId })),
        champId
      );
      this.reportParticipants(room, standings.map((st) => ({
        manager: room.managers.find((manager) => manager.id === st.managerId),
        place: st.rank, won: st.managerId === champId, wins: 0, losses: 0, ovr: 0,
      })));
    }

    const winner = standings.find(team => team.managerId === champion);
    if (winner) {
      this.addFeed(
        room,
        `🏆 ${winner.name} wins Shotclock Duel (${winner.totalPoints} pts).`,
        'gold'
      );
    }

    this.emit(room);
  }

  // ====================== ROSTER SWAPPING, REVEAL, SHOWDOWN ======================

  swapRosterSlots(room, socketId, managerId, idxA, idxB) {
    if (room.showdownPlayback) return { error: 'This match uses the starting lineups from tip-off.' };
    const mgr = room.managers.find((m) => m.id === managerId);
    if (!mgr) return { error: 'Manager not found.' };
    if (!this.canControlManager(room, socketId, mgr)) {
      return { error: 'You can only rearrange your own roster.' };
    }
    const a = Number(idxA);
    const b = Number(idxB);
    if (a === b || a < 0 || b < 0 || a >= mgr.roster.length || b >= mgr.roster.length) {
      return { error: 'Invalid slot indices.' };
    }

    const temp = mgr.roster[a].pick;
    mgr.roster[a].pick = mgr.roster[b].pick;
    mgr.roster[b].pick = temp;
    mgr.manualLineup = true;
    if (room.phase === 'prep') {
      mgr.prepReady = false;
    }

    // Keep revealQueue synchronized if unrevealed blind picks moved slots
    if (Array.isArray(room.revealQueue) && room.revealQueue.length > 0) {
      for (const idx of [a, b]) {
        const slot = mgr.roster[idx];
        if (!slot?.pick) continue;
        for (const q of room.revealQueue) {
          if (q.pickId === slot.pick.pickId) {
            q.managerId = mgr.id;
            q.managerName = mgr.name;
            q.slotIndex = slot.slotIndex;
            q.slotType = slot.slotType;
          }
        }
      }
    }

    // Re-run simulation if already in showdown so ratings update live
    if (room.phase === 'showdown') {
      room.simulation = simulateShowdown(this.simTeams(room), room.settings.oopPenaltyEnabled, room.settings.seriesLength, {
        injuriesEnabled: Boolean(room.settings.injuriesEnabled),
      });
      this.recordSessionResult(room);
    }

    this.emit(room);
    return { ok: true };
  }

  revealNextPick(room, socketId = null) {
    if (room.phase !== 'revealing') return { error: 'Not in reveal phase.' };
    if (socketId !== null && socketId !== undefined && socketId !== room.hostSocketId) {
      return { error: 'Only the host can reveal picks.' };
    }
    if (room.revealQueue.length === 0) {
      this.enterPrepPhase(room);
      return { ok: true, finished: true };
    }

    const next = room.revealQueue.shift();
    const mgr = room.managers.find((m) => m.id === next.managerId);
    if (!mgr) return this.revealNextPick(room);

    const slot =
      mgr.roster.find((s) => s.pick?.pickId === next.pickId) || mgr.roster[next.slotIndex];
    if (!slot || !slot.pick) return this.revealNextPick(room);

    slot.pick.revealed = true;
    const grade = gradePickValue(slot.pick.player, slot.pick.pricePaid, { source: slot.pick.source });
    const entry = {
      id: makeId('rev'),
      managerId: mgr.id,
      managerName: mgr.name,
      slotType: slot.slotType,
      pricePaid: slot.pick.pricePaid,
      forcedByName: slot.pick.forcedByName || null,
      forcedCost: slot.pick.forcedCost || 0,
      clueShown: slot.pick.clueShown,
      player: slot.pick.player,
      grade,
    };
    room.currentReveal = entry;
    room.revealedHistory.unshift(entry);
    this.addFeed(room, `${mgr.name}'s $${slot.pick.pricePaid} pick: ${slot.pick.player.name} (${grade.tag}).`, grade.tone === 'emerald' ? 'emerald' : grade.tone === 'red' ? 'red' : 'gold');
    this.emit(room);
    return { ok: true, entry, remaining: room.revealQueue.length };
  }

  revealAllPicks(room, socketId = null) {
    if (room.phase !== 'revealing') return { error: 'Not in reveal phase.' };
    if (socketId !== null && socketId !== undefined && socketId !== room.hostSocketId) {
      return { error: 'Only the host can reveal all picks.' };
    }
    while (room.revealQueue.length > 0) {
      const next = room.revealQueue.shift();
      const mgr = room.managers.find((m) => m.id === next.managerId);
      const slot =
        mgr?.roster.find((s) => s.pick?.pickId === next.pickId) || mgr?.roster[next.slotIndex];
      if (slot?.pick) {
        slot.pick.revealed = true;
        room.revealedHistory.unshift({
          id: makeId('rev'),
          managerId: mgr.id,
          managerName: mgr.name,
          slotType: slot.slotType,
          pricePaid: slot.pick.pricePaid,
          forcedByName: slot.pick.forcedByName || null,
          forcedCost: slot.pick.forcedCost || 0,
          clueShown: slot.pick.clueShown,
          player: slot.pick.player,
          grade: gradePickValue(slot.pick.player, slot.pick.pricePaid, { source: slot.pick.source }),
        });
      }
    }
    this.enterPrepPhase(room);
    return { ok: true };
  }

  runSimulation(room, overrideSeriesLength = undefined, socketId = null) {
    if (room.showdownPlayback) return { error: 'This match uses the starting lineups from tip-off.' };
    if (room.phase !== 'showdown') return { error: 'Draft is not finished yet.' };
    if (socketId !== null && socketId !== undefined && socketId !== room.hostSocketId) {
      return { error: 'Only the host can re-simulate the series.' };
    }
    if (overrideSeriesLength !== undefined && [1, 3, 5, 7].includes(Number(overrideSeriesLength))) {
      room.settings.seriesLength = Number(overrideSeriesLength);
    }
    room.simulation = simulateShowdown(this.simTeams(room), room.settings.oopPenaltyEnabled, room.settings.seriesLength, {
      injuriesEnabled: Boolean(room.settings.injuriesEnabled),
      mode: room.settings.mode,
    });
    this.recordSessionResult(room);
    this.addFeed(
      room,
      `${room.simulation.formatLabel} simulated — tip off!`,
      'gold'
    );
    this.emit(room);
    return { ok: true };
  }

  castVote(room, voterKey, managerId) {
    if (room.phase !== 'showdown' || (room.showdownPlayback && room.showdownPlayback.stage !== 'final')) return { error: 'Voting opens after the final buzzer.' };
    const target = room.managers.find((m) => m.id === managerId && !m.isHostOnly);
    if (!target) return { error: 'Invalid team.' };
    room.votes[voterKey] = managerId;
    this.emit(room);
    return { ok: true };
  }

  persistLeagueIfNeeded(room, participants, championId) {
    const code = room.settings.leagueCode;
    const matchId = room.matchId;
    if (!code || !matchId || !this.onLeagueRecord || this.leagueReceipts.has(matchId)) return;
    const entries = participants.map((p) => {
      const ovr =
        typeof p.ovr === 'number'
          ? p.ovr
          : p.roster
          ? calculateTeamMetrics(p.roster, room.settings.oopPenaltyEnabled).teamOvr
          : 0;
      return Object.freeze({
        name: p.name,
        ...(p.memberId ? { playerKey: p.memberId } : {}),
        won: p.id === championId,
        ovr,
      });
    });
    const receipt = {
      matchId, leagueCode: code, roomCode: room.code, createdAt: Date.now(),
      entries: Object.freeze(entries), status: 'queued', attempts: 0, retryTimer: null,
    };
    this.leagueReceipts.set(matchId, receipt);
    room.leagueReceiptIds ??= new Set();
    room.leagueReceiptIds.add(matchId);
    this.writeLeagueReceipt(receipt);
  }

  writeLeagueReceipt(receipt) {
    if (receipt.status === 'pending' || receipt.status === 'saved') return;
    clearTimeout(receipt.retryTimer);
    receipt.retryTimer = null;
    receipt.attempts += 1;
    receipt.status = 'pending';
    this.publishLeagueReceipt(receipt);
    const { leagueCode, entries, matchId } = receipt;
    Promise.resolve().then(() => this.onLeagueRecord(leagueCode, entries, matchId))
      .then(rows => {
        receipt.status = 'saved';
        receipt.completedAt = Date.now();
        this.publishLeagueReceipt(receipt, rows);
      }, () => {
        receipt.status = 'failed';
        const delay = this.leagueRetryDelays[Math.min(receipt.attempts, this.leagueRetryDelays.length) - 1];
        if (delay != null) {
          receipt.retryTimer = setTimeout(() => this.writeLeagueReceipt(receipt), delay);
          receipt.retryTimer.unref?.();
        }
        this.publishLeagueReceipt(receipt);
      });
  }

  publishLeagueReceipt(receipt, rows) {
    const room = this.rooms.get(receipt.roomCode);
    if (!room?.leagueReceiptIds?.has(receipt.matchId)) return;
    if (room.matchId === receipt.matchId) {
      room.leagueSave = receipt.status;
      room.leagueRecordedForDraft = receipt.status === 'saved';
    }
    // A slow response for an earlier match can contain an older standings snapshot.
    if (rows && room.settings.leagueCode === receipt.leagueCode) {
      const appearances = new Map((room.leagueStandings || []).map(row => [row.playerKey, row.draftsPlayed]));
      if (rows.every(row => row.draftsPlayed >= (appearances.get(row.playerKey) ?? 0))) room.leagueStandings = rows;
    }
    this.emit(room);
  }

  retryLeague(room, socketId, matchId) {
    if (room.hostSocketId !== socketId && !room.managers.some(manager =>
      manager.socketId === socketId && manager.connected && !manager.isBot && !manager.isHostOnly
    )) return { error: 'Only room managers can retry a league save.' };
    const receipt = matchId
      ? this.leagueReceipts.get(matchId)
      : [...(room.leagueReceiptIds || [])].reverse().map(id => this.leagueReceipts.get(id))
        .find(result => result?.status === 'failed');
    if (!receipt || !room.leagueReceiptIds?.has(receipt.matchId)) return { error: 'There is no league save to retry.' };
    this.writeLeagueReceipt(receipt);
    return { ok: true };
  }

  expireMovedTrades(room) {
    if (!room.pendingTrades?.length) return;
    const unmoved = (manager, players) =>
      players.every((p) => manager?.roster[p.slotIndex]?.pick?.pickId === p.pickId);
    room.pendingTrades = room.pendingTrades.filter(trade => {
      const from = room.managers.find(manager => manager.id === trade.fromManagerId);
      const to = room.managers.find(manager => manager.id === trade.toManagerId);
      if (unmoved(from, trade.fromPlayers) && unmoved(to, trade.toPlayers)) return true;
      this.addFeed(room, `Trade expired: ${trade.fromPlayerName} ↔ ${trade.toPlayerName}.`, 'neutral');
      return false;
    });
  }

  // Resolve one side of an offer to its roster slots. Accepts pick ids, or a single slot index.
  getTradeSlots(mgr, pickIds, slotIndex, pickId) {
    if (pickIds === undefined) {
      const slot = mgr.roster[Number(slotIndex)];
      if (!slot?.pick?.player) return { error: 'Both slots must have players.' };
      if (pickId && pickId !== slot.pick.pickId) {
        return { error: 'A player moved. Review both lineups before sending the offer again.' };
      }
      pickIds = [slot.pick.pickId];
    }
    if (!Array.isArray(pickIds) || pickIds.length === 0) return { error: 'Pick at least one player from each team.' };
    if (new Set(pickIds).size !== pickIds.length) return { error: 'Each player can only be in an offer once.' };
    const slots = pickIds.map((id) => mgr.roster.find((slot) => slot.pick?.player && slot.pick.pickId === id));
    if (slots.some((slot) => !slot)) {
      return { error: 'A player moved. Review both lineups before sending the offer again.' };
    }
    if (slots.some((slot) => slot.pick.revealed === false)) {
      return { error: 'Cannot trade unrevealed mystery players.' };
    }
    return { slots: slots.sort((a, b) => a.slotIndex - b.slotIndex) };
  }

  getTradeSizeError(mgr, outCount, inCount) {
    const size = mgr.roster.length - outCount + inCount;
    if (size < MIN_TRADE_ROSTER) return `${mgr.name} would be left with ${size} players. Every team needs at least ${MIN_TRADE_ROSTER}.`;
    if (size > MAX_TRADE_ROSTER) return `${mgr.name} would have ${size} players. Teams can hold up to ${MAX_TRADE_ROSTER}.`;
    return null;
  }

  // Shared salary cap boards let two teams own the same player, but one team can't hold both copies.
  getTradeDuplicateError(mgr, outSlots, inSlots) {
    const held = new Set(
      mgr.roster.filter((slot) => slot.pick?.player && !outSlots.includes(slot)).map((slot) => getPlayerBaseKey(slot.pick.player))
    );
    for (const { pick } of inSlots) {
      const key = getPlayerBaseKey(pick.player);
      if (held.has(key)) return `${mgr.name} would have ${pick.player.name} twice.`;
      held.add(key);
    }
    return null;
  }

  getTradeError(fromMgr, fromSlots, toMgr, toSlots) {
    return (
      this.getTradeSizeError(fromMgr, fromSlots.length, toSlots.length) ||
      this.getTradeSizeError(toMgr, toSlots.length, fromSlots.length) ||
      this.getTradeDuplicateError(fromMgr, fromSlots, toSlots) ||
      this.getTradeDuplicateError(toMgr, toSlots, fromSlots)
    );
  }

  previewTradedTeam(room, mgr, outSlots, inSlots) {
    const { rosterSize, positionMode, oopPenaltyEnabled } = room.settings;
    const injuriesEnabled = Boolean(room.settings.injuriesEnabled);
    const team = buildTradedRoster({
      roster: mgr.roster,
      closingSlots: mgr.closingSlots,
      outPickIds: outSlots.map((slot) => slot.pick.pickId),
      incomingPicks: inSlots.map((slot) => slot.pick),
      draftRosterSize: rosterSize,
      positionMode,
      oopPenaltyEnabled,
      injuriesEnabled,
    });
    // CPU teams can't adjust their own rotation afterwards, so settle it for them now.
    if (mgr.isBot && team.roster.length !== mgr.roster.length) {
      team.roster = this.setBestRotation(room, team.roster);
      team.closingSlots = reconcileClosingSlots(team.roster, team.closingSlots);
    }
    return team;
  }

  setBestRotation(room, roster) {
    const next = optimizeRosterPositions(roster, room.settings.oopPenaltyEnabled);
    const minutes = optimizeRosterMinutes(next, {
      injuriesEnabled: Boolean(room.settings.injuriesEnabled),
      fullGame: room.settings.rosterSize > 5,
    });
    return next.map((slot, idx) => ({ ...slot, minutes: minutes[idx] }));
  }

  completeTrade(room, fromMgr, fromSlots, toMgr, toSlots) {
    const fromTeam = this.previewTradedTeam(room, fromMgr, fromSlots, toSlots);
    const toTeam = this.previewTradedTeam(room, toMgr, toSlots, fromSlots);
    for (const [mgr, team] of [[fromMgr, fromTeam], [toMgr, toTeam]]) {
      mgr.roster = team.roster;
      mgr.closingSlots = team.closingSlots;
      // CPU teams and empty seats can't ready up again, so they stay ready.
      mgr.prepReady = mgr.isBot || this.hasAbsentSeat(room, mgr);
    }
    this.allowTradeTime(room);
  }

  proposeTrade(room, socketId, payload = {}) {
    const { fromManagerId, toManagerId } = payload;
    if (room.phase !== 'prep') return { error: 'Trades are only open during Pre-Game prep.' };
    if (fromManagerId === toManagerId) return { error: 'Pick a different team to trade with.' };
    const fromMgr = room.managers.find((m) => m.id === fromManagerId && !m.isHostOnly);
    const toMgr = room.managers.find((m) => m.id === toManagerId && !m.isHostOnly);
    if (!fromMgr || !toMgr) return { error: 'Manager not found.' };
    if (toMgr.isChallengeTeam) return { error: 'A challenge team cannot trade.' };
    if (!this.canControlManager(room, socketId, fromMgr)) {
      return { error: 'You can only propose trades from your own team.' };
    }
    const from = this.getTradeSlots(fromMgr, payload.fromPickIds, payload.fromSlotIndex, payload.fromPickId);
    if (from.error) return from;
    const to = this.getTradeSlots(toMgr, payload.toPickIds, payload.toSlotIndex, payload.toPickId);
    if (to.error) return to;
    const problem = this.getTradeError(fromMgr, from.slots, toMgr, to.slots);
    if (problem) return { error: problem };

    const describe = (slots) =>
      slots.map((slot) => ({
        pickId: slot.pick.pickId,
        slotIndex: slot.slotIndex,
        slotType: slot.slotType,
        playerName: slot.pick.player.name,
      }));
    const names = (slots) => listNames(slots.map((slot) => slot.pick.player.name));
    const fromPlayerName = names(from.slots);
    const toPlayerName = names(to.slots);

    // CPU teams compare their best rotation before and after the deal.
    if (toMgr.isBot) {
      const rate = (roster) =>
        calculateTeamMetrics(this.setBestRotation(room, roster), room.settings.oopPenaltyEnabled).teamOvr;
      const after = this.previewTradedTeam(room, toMgr, to.slots, from.slots).roster;
      if (rate(after) >= rate(toMgr.roster)) {
        this.completeTrade(room, fromMgr, from.slots, toMgr, to.slots);
        this.addFeed(room, `TRADE! ${fromMgr.name} sent ${fromPlayerName} to ${toMgr.name} for ${toPlayerName}.`, 'emerald');
        this.emit(room);
        return { ok: true, accepted: true };
      }
      this.addFeed(room, `${toMgr.name} declined ${fromMgr.name}'s offer (${fromPlayerName} for ${toPlayerName}).`, 'amber');
      this.emit(room);
      return { ok: true, accepted: false, error: `${toMgr.name} declined — wants better value or fit.` };
    }

    const offerKey = (players) => players.map((p) => p.pickId).sort().join('|');
    const fromPlayers = describe(from.slots);
    const toPlayers = describe(to.slots);
    const dup = (room.pendingTrades || []).some(
      (tr) =>
        tr.fromManagerId === fromMgr.id &&
        tr.toManagerId === toMgr.id &&
        offerKey(tr.fromPlayers) === offerKey(fromPlayers) &&
        offerKey(tr.toPlayers) === offerKey(toPlayers)
    );
    if (dup) return { error: 'That trade offer is already pending.' };

    const trade = {
      id: makeId('trd'),
      fromManagerId: fromMgr.id,
      fromManagerName: fromMgr.name,
      fromPlayers,
      fromPlayerName,
      toManagerId: toMgr.id,
      toManagerName: toMgr.name,
      toPlayers,
      toPlayerName,
      createdAt: Date.now(),
    };
    room.pendingTrades.push(trade);
    this.allowTradeTime(room);
    this.addFeed(room, `${fromMgr.name} offered ${fromPlayerName} to ${toMgr.name} for ${toPlayerName}.`, 'blue');
    this.emit(room);
    return { ok: true, trade };
  }

  respondTrade(room, socketId, { tradeId, accept } = {}) {
    if (room.phase !== 'prep') return { error: 'Trades are only open during Pre-Game prep.' };
    const idx = (room.pendingTrades || []).findIndex((t) => t.id === tradeId);
    if (idx === -1) return { error: 'This trade offer expired or was cancelled.' };
    const tr = room.pendingTrades[idx];
    const fromMgr = room.managers.find((m) => m.id === tr.fromManagerId);
    const toMgr = room.managers.find((m) => m.id === tr.toManagerId);

    const isRecipient = room.playStyle === 'local' ? socketId === room.hostSocketId : toMgr?.socketId === socketId;
    const isProposer = room.playStyle === 'local' ? socketId === room.hostSocketId : fromMgr?.socketId === socketId;
    if (accept && !isRecipient) return { error: 'Only the recipient can accept this trade.' };
    if (!accept && !isRecipient && !isProposer) return { error: 'Not allowed to cancel this trade.' };

    room.pendingTrades.splice(idx, 1);

    if (!accept) {
      this.addFeed(room, `Trade cancelled: ${tr.fromPlayerName} ↔ ${tr.toPlayerName}.`, 'neutral');
      this.emit(room);
      return { ok: true, accepted: false };
    }

    const slotsFor = (mgr, players) => {
      const slots = players.map((p) => mgr?.roster[p.slotIndex]);
      return slots.every((slot, i) => slot?.pick?.pickId === players[i].pickId) ? slots : null;
    };
    const fromSlots = slotsFor(fromMgr, tr.fromPlayers);
    const toSlots = slotsFor(toMgr, tr.toPlayers);
    if (!fromSlots || !toSlots) {
      this.emit(room);
      return { error: 'This trade expired because a player moved.' };
    }
    // Another trade may have changed either team since this offer was sent.
    const problem = this.getTradeError(fromMgr, fromSlots, toMgr, toSlots);
    if (problem) {
      this.emit(room);
      return { error: problem };
    }

    this.completeTrade(room, fromMgr, fromSlots, toMgr, toSlots);
    this.addFeed(
      room,
      `TRADE ACCEPTED! ${fromMgr.name} got ${tr.toPlayerName}; ${toMgr.name} got ${tr.fromPlayerName}.`,
      'emerald'
    );
    this.emit(room);
    return { ok: true, accepted: true };
  }

  setClosingFive(room, socketId, managerId, slotIndices) {
    if (room.showdownPlayback) return { error: 'This match uses the starting lineups from tip-off.' };
    if (room.phase !== 'prep' && room.phase !== 'showdown') {
      return { error: 'Closing 5 can be set in Pre-Game Prep or Showdown.' };
    }
    const mgr = room.managers.find((m) => m.id === managerId && !m.isHostOnly);
    if (!mgr) return { error: 'Manager not found.' };
    if (!this.canControlManager(room, socketId, mgr)) {
      return { error: 'You can only set your own Closing 5.' };
    }
    if (!mgr.roster || mgr.roster.length <= 5) {
      return { error: 'Closing 5 swaps apply to 6–10 player rosters.' };
    }
    const normalized = normalizeClosingSlots(slotIndices, mgr.roster.length);
    mgr.closingSlots = normalized;
    mgr.manualLineup = true;
    if (room.phase === 'prep') {
      mgr.prepReady = false;
      this.addFeed(room, `${mgr.name} updated their Closing 5 crunch-time lineup.`, 'blue');
    } else if (room.phase === 'showdown') {
      room.simulation = simulateShowdown(this.simTeams(room), room.settings.oopPenaltyEnabled, room.settings.seriesLength, {
        injuriesEnabled: Boolean(room.settings.injuriesEnabled),
      });
      this.recordSessionResult(room);
      this.addFeed(room, `${mgr.name} updated their Closing 5 — series re-simulated.`, 'amber');
    }
    this.emit(room);
    return { ok: true, closingSlots: normalized };
  }

  setGameplan(room, socketId, { managerId, gameplan, completedGames } = {}) {
    if (room.showdownPlayback) return this.lockCoachingPlan(room, socketId, { managerId, gameplan, completedGames });
    const plan = GAMEPLANS[gameplan];
    if (!plan) return { error: 'Invalid gameplan.' };
    const mgr = room.managers.find((m) => m.id === managerId && !m.isHostOnly);
    if (!mgr) return { error: 'Manager not found.' };
    if (room.playStyle === 'online' && mgr.socketId !== socketId && socketId !== room.hostSocketId) {
      return { error: 'You can only change your own gameplan.' };
    }
    if (room.playStyle === 'online' && mgr.isBot && socketId !== room.hostSocketId) {
      return { error: 'Only the host can adjust bot gameplans.' };
    }
    mgr.gameplan = plan.id;

    // Between-game adjustment during an active Finals series: keep played games intact & re-sim remaining games!
    if (
      room.phase === 'showdown' &&
      room.simulation &&
      Number.isInteger(Number(completedGames)) &&
      Number(completedGames) > 0 &&
      Number(completedGames) < (room.simulation.series?.games?.length || 0)
    ) {
      const mA = room.managers.find((m) => m.id === room.simulation.series.teamA.id);
      const mB = room.managers.find((m) => m.id === room.simulation.series.teamB.id);
      if (mA && mB) {
        room.simulation = resimRemainingSeriesGames(
          room.simulation,
          ...this.simTeams(room, [mA, mB]),
          Number(completedGames),
          {
            oopPenaltyEnabled: room.settings.oopPenaltyEnabled,
            injuriesEnabled: Boolean(room.settings.injuriesEnabled),
          }
        );
        this.recordSessionResult(room);
        this.addFeed(room, `${mgr.name} adjusted their gameplan for remaining games.`, 'gold');
        this.emit(room);
        return { ok: true, adjustedSeries: true, gameplan: plan.id };
      }
    }

    this.addFeed(room, `${mgr.name} updated their gameplan.`, 'blue');
    this.emit(room);
    return { ok: true, gameplan: plan.id };
  }

  resetRoomToLobby(room, { silent = false } = {}) {
    this.clearTimers(room);
    room.phase = 'lobby';
    room.clockPaused = false;
    room.roundNumber = 0;
    room.matchId = null;
    room.rematchVotes = new Set();
    room.leagueSave = null;
    room.showdownPlayback = null;
    room.turnStartCursor = 0;
    room.auction = null;
    room.snake = null;
    room.salaryCap = null;
    room.deepCut = null;
    room.lastSoldBanner = null;
    room.revealQueue = [];
    room.revealedHistory = [];
    room.currentReveal = null;
    room.simulation = null;
    room.chat = [];
    room.viewerCursors = new Map();
    room.heldReactions = new Map();
    room.votes = {};
    room.pendingTrades = [];
    room.leagueRecordedForDraft = false;
    room.sessionRecordedForDraft = false;
    if (room.challenge) this.seatChallengeBots(room);
    for (const m of room.managers) {
      m.budget = room.settings.startingBudget;
      m.roster = [];
      m.passedCurrent = false;
      m.wildcardUsed = false;
      m.powerUpUsed = false;
      m.manualLineup = false;
      m.frozenUntil = 0;
      m.capPicks = [];
      m.capLocked = false;
      m.prepReady = false;
      m.gameplan = 'balanced';
      m.roles = null;
      m.closingSlots = [0, 1, 2, 3, 4];
      m.isHostOnly = false;
    }
    if (!silent) {
      this.addFeed(room, 'Returned to lobby — tweak rules or tip off again.', 'gold');
      this.emit(room);
    }
  }

  rematch(room, socketId) {
    if (room.showdownPlayback && room.showdownPlayback.stage !== 'final') return { error: 'Finish this match before returning to the lobby.' };
    if (room.challenge) return { error: 'This challenge keeps its original rules. Use Rematch to try again.' };
    if (socketId !== room.hostSocketId) return { error: 'Only the host can return to the lobby.' };
    this.resetRoomToLobby(room, { silent: false });
    return { ok: true };
  }

  rematchState(room, socketId) {
    if (room.phase !== 'showdown' ||
      (room.showdownPlayback && room.showdownPlayback.stage !== 'final') ||
      (room.settings.mode === 'deep-cut-duel' && room.deepCut?.status !== 'finished')) return null;
    const remote = this.managedShowdown && room.playStyle === 'online';
    const humans = room.managers.filter(manager => !manager.isBot && !manager.isHostOnly);
    const seats = remote ? humans.filter(manager => !this.hasAbsentSeat(room, manager)) : [];
    const seat = seats.find(manager => manager.connected && manager.socketId === socketId);
    return {
      matchId: room.matchId ?? null,
      canAct: remote ? Boolean(seat) : socketId === room.hostSocketId,
      accepted: Boolean(seat && room.rematchVotes?.has(seat.id)),
      waiting: seats.filter(manager => !room.rematchVotes?.has(manager.id))
        .map(manager => ({ id: manager.id, name: manager.name, connected: manager.connected })),
      expiresSeats: remote && seats.length < humans.length,
    };
  }

  instantRematch(room, socketId, { accept = true, matchId } = {}) {
    const state = this.rematchState(room, socketId);
    if (matchId != null && matchId !== room.matchId) return { error: 'That match has already ended.' };
    if (this.managedShowdown) {
      if (!state) return { error: 'Finish the match before requesting a rematch.' };
      if (!state.canAct) return { error: 'Only a manager can accept a rematch.' };
      if (room.playStyle === 'online') {
        const seat = room.managers.find(manager => manager.socketId === socketId && manager.connected && !manager.isHostOnly);
        room.rematchVotes ??= new Set();
        if (!accept) {
          if (room.rematchVotes.delete(seat.id)) this.emit(room);
          return { ok: true };
        }
        const alreadyAccepted = room.rematchVotes.has(seat.id);
        room.rematchVotes.add(seat.id);
        if (state.waiting.some(manager => manager.id !== seat.id)) {
          if (!alreadyAccepted) this.emit(room);
          return { ok: true, waiting: true };
        }
        if (state.expiresSeats) {
          // Refill abandoned seats with CPUs, retaining the match's team count.
          for (const [index, manager] of room.managers.entries()) {
            if (!manager.isHostOnly && !manager.isBot && this.hasAbsentSeat(room, manager)) {
              room.managers[index] = this.makeManager({ name: this.uniqueManagerName(room, 'CPU'), socketId: null, isBot: true });
            }
          }
          if (!room.managers.some(manager => manager.connected && manager.socketId === room.hostSocketId)) {
            room.hostSocketId = seat.socketId;
            room.hostClientToken = seat.clientToken;
            room.hostName = seat.name;
          }
        }
      } else if (!accept) return { ok: true };
    } else if (socketId !== room.hostSocketId) return { error: 'Only the host can start a rematch.' };
    this.resetRoomToLobby(room, { silent: true });
    return this.startDraft(room, room.hostSocketId);
  }

  // ====================== SANITIZED PUBLIC SNAPSHOT ======================

  getPublicRoomState(room, viewerSocketId) {
    const isHost = viewerSocketId === room.hostSocketId;
    const isCustomHostViewer =
      isHost &&
      room.settings.hostMode === 'custom-host' &&
      room.playStyle === 'online' &&
      supportsCustomHost(room.settings.mode);
    const isSealed = room.settings.mode === 'sealed-bid';
    const isPure = Boolean(room.settings.pureBallKnowledge);
    const hidePreShowdownHints = isPure && room.phase !== 'showdown';
    const showRatings = hidePreShowdownHints ? false : room.settings.showRatings !== false;
    const effectiveShowRatings = room.phase === 'showdown' ? true : showRatings;
    const showStats = hidePreShowdownHints ? false : room.settings.showStats !== false;

    const managers = room.managers.map((m, idx) => {
      const canSeeSecrets = isCustomHostViewer || room.phase === 'prep' || room.phase === 'showdown';
      const roster = m.roster.map((slot) => {
        if (!slot.pick) return { ...slot, pick: null };
        const hidePick = !slot.pick.revealed && !canSeeSecrets;
        const fit = !hidePick && !hidePreShowdownHints
          ? evaluateSlotFit(slot.pick.player, slot.slotType, room.settings.oopPenaltyEnabled)
          : null;
        return {
          ...slot,
          fit,
          pick: {
            pickId: slot.pick.pickId,
            pricePaid: slot.pick.pricePaid,
            revealed: slot.pick.revealed,
            clueShown: slot.pick.clueShown,
            source: slot.pick.source,
            forcedByName: slot.pick.forcedByName || null,
            forcedCost: slot.pick.forcedCost || 0,
            player: sanitizePlayerPublic(slot.pick.player, {
              hideIdentity: hidePick,
              hideArchetype: hidePreShowdownHints,
              showRatings: effectiveShowRatings,
              showStats,
              cluesShown: slot.pick.cluesShown || 1,
              customClue: slot.pick.customClue,
              mode: slot.pick.revealMode || room.settings.mode,
            }),
          },
        };
      });

      const showMetrics =
        !hidePreShowdownHints &&
        room.settings.mode !== 'deep-cut-duel' &&
        (room.phase === 'prep' || room.phase === 'showdown' || (!isBlindLikeMode(room.settings.mode) && room.phase !== 'lobby'));
      const metrics = showMetrics ? calculateTeamMetrics(m.roster, room.settings.oopPenaltyEnabled) : null;

      return {
        id: m.id,
        name: m.name,
        isBot: m.isBot,
        botPersonality: m.botPersonality,
        isHostOnly: Boolean(m.isHostOnly),
        isChallengeTeam: Boolean(m.isChallengeTeam),
        isYou: room.playStyle === 'online' ? m.socketId === viewerSocketId : true,
        isHostSeat: (room.playStyle === 'online' ? m.socketId === room.hostSocketId : idx === 0) && !m.isBot,
        connected: m.connected,
        budget: m.budget,
        maxLegalBid: getMaxLegalBid(m, room.settings.budgetRule),
        openSlots: countOpenSlots(m.roster),
        passedCurrent: m.passedCurrent,
        autoPassStatus: this.getAutoPassStatus(room, m),
        wildcardUsed: m.wildcardUsed,
        powerUpUsed: Boolean(m.powerUpUsed),
        frozenUntil: m.frozenUntil || 0,
        hasSubmittedSealed: room.auction?.sealedBids?.[m.id] !== undefined,
        hasLockedCap: Boolean(m.capLocked),
        prepReady: Boolean(m.prepReady),
        gameplan: m.gameplan || 'balanced',
        roles: ['prep', 'showdown'].includes(room.phase) && m.roster.length && room.settings.mode !== 'deep-cut-duel'
          ? resolveRoles(roleCandidates(m.roster, { minutesEnabled: this.benchRoles(room) }), m.roles) : null,
        closingSlots: normalizeClosingSlots(m.closingSlots, m.roster.length),
        roster,
        metrics,
      };
    });

    let publicAuction = null;
    if (room.auction) {
      const hideCurrent =
        room.auction.player &&
        isBlindLikeMode(room.settings.mode) &&
        !isCustomHostViewer &&
        !(room.auction.status === 'sold' && room.settings.blindRevealTiming === 'on-win');

      const myManager = room.playStyle === 'online'
        ? room.managers.find((m) => m.socketId === viewerSocketId)
        : null;

      publicAuction = {
        status: room.auction.status,
        roundNumber: room.auction.roundNumber,
        phaseLabel: room.auction.phaseLabel,
        timeLeft: room.auction.timeLeft,
        maxTime: room.auction.maxTime,
        highBid: room.auction.highBid,
        highBidderId: room.auction.highBidderId,
        highBidderName: room.auction.highBidderName,
        activeTurnManagerId: room.auction.activeTurnManagerId || null,
        activeTurnManagerName: room.auction.activeTurnManagerName || null,
        bidIntent: room.auction.bidIntent || 'take',
        forceTargetId: room.auction.forceTargetId || null,
        forceTargetName: room.auction.forceTargetName || null,
        forceBailoutCost:
          room.auction.bidIntent === 'force' && room.auction.forceTargetId
            ? this.getForceBailoutCost(room.auction.highBid)
            : 0,
        bidsHistory: room.auction.bidsHistory,
        cluesShown: room.auction.cluesShown,
        player:
          room.auction.player &&
          !(
            (room.settings.mode === 'team-auction' || room.settings.mode === 'draft-class-auction') &&
            (room.auction.status === 'team-spinning' ||
              room.auction.status === 'open' ||
              room.auction.status === 'team-picking')
          )
            ? sanitizePlayerPublic(room.auction.player, {
                hideIdentity: hideCurrent,
                hideArchetype: hidePreShowdownHints,
                showRatings,
                showStats,
                cluesShown: room.auction.cluesShown,
                customClue: room.auction.customClue,
                mode: room.settings.mode,
              })
            : null,
        isPackageDeal: Boolean(room.auction.isPackageDeal),
        packagePlayers: room.auction.isPackageDeal && Array.isArray(room.auction.packagePlayers)
          ? room.auction.packagePlayers.map((pp) =>
              sanitizePlayerPublic(pp, {
                hideIdentity: hideCurrent,
                hideArchetype: hidePreShowdownHints,
                showRatings,
                showStats,
                cluesShown: room.auction.cluesShown,
                customClue: null,
                mode: room.settings.mode,
              })
            )
          : undefined,
        sealedRevealed: Boolean(room.auction.sealedRevealed),
        sealedResults: room.auction.sealedRevealed ? room.auction.sealedResults : null,
        leftoverRemaining: room.auction.leftoverRemaining ?? 0,
        spunTeam: room.auction.spunTeam || null,
        spunClassYear: room.auction.spunClassYear || null,
        teamPlayers: room.auction.teamPlayers
          ? room.auction.teamPlayers.map((tp) => stripPlayerRatings(tp, showRatings, showStats))
          : undefined,
        spinNonce: room.auction.spinNonce || 0,
        pickerId: room.auction.pickerId || null,
        pickerName: room.auction.pickerName || null,
        pickPrice: room.auction.pickPrice ?? 0,
        pickForcedByName: room.auction.pickForcedByName || null,
        uncontestedAcceptorId: (() => {
          if (room.auction.status !== 'open' || room.auction.highBid > 0 || room.auction.highBidderId) {
            return null;
          }
          const claimants = this.getUnpassedEligibleDrafters(room).filter((m) => this.canClaimForFree(room, m));
          const onClock = claimants.find((m) => m.id === room.auction.activeTurnManagerId);
          return (onClock || (claimants.length === 1 ? claimants[0] : null))?.id || null;
        })(),
        mySealedBid:
          isSealed && room.playStyle === 'online' && myManager && room.auction.sealedBids?.[myManager.id] !== undefined
            ? room.auction.sealedBids[myManager.id]
            : null,
        remainingPlayersCount: room.deck.length,
        poolSummary: this.computePoolSummary(room),
      };
    }

    // Vote tally
    const voteCounts = {};
    for (const targetId of Object.values(room.votes)) {
      voteCounts[targetId] = (voteCounts[targetId] || 0) + 1;
    }

    return {
      code: room.code,
      playStyle: room.playStyle,
      isHost,
      isCustomHostViewer,
      hostName: room.hostName,
      phase: room.phase,
      clockPaused: Boolean(room.clockPaused),
      settings: room.settings,
      roundNumber: room.roundNumber,
      managers,
      spectatorsCount: room.spectators.length,
      auction: publicAuction,
      snake: room.snake
        ? {
            pickIndex: room.snake.pickIndex,
            totalPicks: room.snake.pickOrder.length,
            currentTurn: room.snake.pickOrder[room.snake.pickIndex] || null,
            nextTurns: room.snake.pickOrder.slice(room.snake.pickIndex + 1, room.snake.pickIndex + 5),
            currentTeam: room.snake.currentTeam,
            spinning: room.snake.spinning,
            spinNonce: room.snake.spinNonce,
            status: room.snake.status,
            availablePlayers: room.snake.availablePlayers.map((sp) => stripPlayerRatings(sp, showRatings, showStats)),
          }
        : null,
      salaryCap: room.salaryCap
        ? {
            cap: room.salaryCap.cap,
            tiers: room.salaryCap.tiers.map((t) => ({
              ...t,
              players: t.players.map((sp) => stripPlayerRatings(sp, showRatings, showStats)),
            })),
            timeLeft: room.salaryCap.timeLeft,
            maxTime: room.salaryCap.maxTime,
            status: room.salaryCap.status,
            exclusive: Boolean(room.salaryCap.exclusive),
            pickIndex: room.salaryCap.pickIndex ?? 0,
            totalPicks: room.salaryCap.turnOrder?.length ?? 0,
            currentTurn: room.salaryCap.exclusive
              ? room.salaryCap.turnOrder?.[room.salaryCap.pickIndex] || null
              : null,
            nextTurns: room.salaryCap.exclusive
              ? room.salaryCap.turnOrder?.slice((room.salaryCap.pickIndex ?? 0) + 1, (room.salaryCap.pickIndex ?? 0) + 5) || []
              : [],
            claimedBy: room.salaryCap.claimedBy || {},
            myPicks: (() => {
              const me = room.playStyle === 'online' ? room.managers.find((x) => x.socketId === viewerSocketId) : null;
              return me ? me.capPicks || [] : [];
            })(),
          }
        : null,
      deepCut: room.deepCut
        ? (() => {
            const dc = room.deepCut;
            const curr = dc.prompts[dc.roundIdx] || null;
            return {
              status: dc.status,
              roundIdx: dc.roundIdx,
              totalRounds: dc.totalRounds,
              timeLeft: dc.timeLeft,
              maxTime: dc.maxTime,
              currentPrompt: curr
                ? {
                    id: curr.id,
                    category: curr.category,
                    title: curr.title,
                    subtitle: curr.subtitle,
                    badge: curr.badge,
                  }
                : null,
              players: room.managers.map((m) => {
                const isYou = room.playStyle === 'online' ? m.socketId === viewerSocketId : true;
                const ans = dc.roundAnswers[m.id];
                const sc = dc.scores[m.id] || {
                  totalPoints: 0,
                  hits: 0,
                  totalMultiplier: 1,
                  history: [],
                };
                // Never leak an opponent's pick while the round is still playing!
                const canSeePick = dc.status !== 'playing';
                const myRoundResult =
                  canSeePick && ans && ans.locked
                    ? {
                        managerId: m.id,
                        managerName: m.name,
                        isBot: m.isBot,
                        valid: ans.valid,
                        reason: ans.reason,
                        player: ans.player,
                        autocorrected: Boolean(ans.autocorrected),
                        duplicatePick: Boolean(ans.duplicatePick),
                        points: ans.points,
                        multiplier: ans.multiplier,
                        pickPct: ans.pickPct,
                        rarityTier: ans.rarityTier,
                        rarityTone: ans.rarityTone,
                        promptTitle: curr?.title,
                        roundIdx: dc.roundIdx,
                      }
                    : null;
                return {
                  id: m.id,
                  name: m.name,
                  isBot: m.isBot,
                  isYou,
                  totalPoints: sc.history.reduce((sum, entry) => sum + entry.points, 0),
                  hits: sc.history.filter(entry => entry.valid).length,
                  totalMultiplier: sc.history.reduce((product, entry) => product * Math.max(1, entry.multiplier), 1),
                  comboOddsText: '—',
                  locked: Boolean(ans?.locked),
                  triesLeft: ans?.triesLeft ?? 3,
                  myRoundResult,
                  history: sc.history || [],
                };
              }),
              lastRoundReveal: dc.status === 'round-reveal' ? dc.lastRoundReveal : null,
              standings: dc.status === 'finished' ? dc.standings : [],
              winnerId: dc.status === 'finished' ? dc.winnerId : null,
              roundRarestAnswers: dc.status === 'finished' ? dc.roundRarestAnswers || [] : undefined,
            };
          })()
        : null,
      sessionLeaderboard: Object.values(room.sessionStats || {}).sort(
        (a, b) => b.titles - a.titles || b.bestTeamOvr - a.bestTeamOvr || b.draftsPlayed - a.draftsPlayed
      ),
      leagueStandings: room.leagueStandings || [],
      pendingTrades: room.pendingTrades || [],
      prepTimeLeft: room.phase === 'prep' && room.prepDeadlineAt ? Math.max(0, room.prepDeadlineAt - Date.now()) : null,
      feed: room.feed,
      ...(() => {
        const me = room.playStyle === 'online'
          ? room.managers.find((m) => m.socketId === viewerSocketId)
          : null;
        const policy = this.getChatPolicy(room, viewerSocketId);
        const viewerCursor =
          room.phase === 'showdown' ? this.getEffectiveViewerCursor(room, viewerSocketId) : null;
        const visibleChat = [];
        let hiddenLaterChatCount = 0;
        for (const c of room.chat || []) {
          const isMine = !c.isBot && c.senderSocketId && c.senderSocketId === viewerSocketId;
          if (!isMine && room.phase === 'showdown' && c.cursor) {
            const vis = classifySpoilerVisibility(c.cursor, viewerCursor, room.matchId);
            if (vis === 'hidden-later-game') {
              hiddenLaterChatCount += 1;
              continue;
            }
            if (vis === 'silent-hold') {
              // Same game, ahead by play/speed: hold silently with NO notice
              continue;
            }
          }
          visibleChat.push({
            id: c.id,
            senderName: c.senderName,
            text: c.text,
            isBot: Boolean(c.isBot),
            isSpectator: Boolean(c.isSpectator),
            isYou: c.isBot
              ? false
              : c.senderSocketId
              ? c.senderSocketId === viewerSocketId
              : Boolean(me && c.senderManagerId && c.senderManagerId === me.id),
            ts: c.ts,
          });
        }
        return {
          chat: visibleChat.slice(-30),
          chatPolicy: {
            canChat: policy.canChat,
            canReact: policy.canReact,
            reason: policy.reason,
          },
          hiddenLaterChatCount,
        };
      })(),
      lastSoldBanner: room.lastSoldBanner
        ? { ...room.lastSoldBanner, player: stripPlayerRatings(room.lastSoldBanner.player, showRatings, showStats) }
        : null,
      revealRemaining: room.revealQueue.length,
      currentReveal: room.currentReveal
        ? { ...room.currentReveal, player: stripPlayerRatings(room.currentReveal.player, showRatings, showStats) }
        : null,
      revealedHistory: room.revealedHistory.map((h) => ({
        ...h,
        player: stripPlayerRatings(h.player, showRatings, showStats),
      })),
      simulation: room.showdownPlayback && room.showdownPlayback.stage !== 'final' ? null : room.simulation,
      showdownPlayback: this.getShowdownPlayback(room, viewerSocketId),
      challenge: room.challenge
        ? { id: room.challenge.id, senderName: room.challenge.senderName, save: room.challengeSave }
        : null,
      leagueSave: room.leagueSave ?? null,
      leagueReceipts: [...(room.leagueReceiptIds || [])].map(id => this.leagueReceipts.get(id))
        .filter(receipt => receipt && (receipt.status !== 'saved' || receipt.matchId === room.matchId || Date.now() - receipt.completedAt < 30_000))
        .map(({ matchId, leagueCode, status, createdAt, retryTimer }) => ({
          matchId, leagueCode, status, createdAt, retryScheduled: retryTimer != null,
        })),
      rematchVotes: [...(room.rematchVotes || [])],
      rematch: this.rematchState(room, viewerSocketId),
      voteCounts,
      totalVotes: Object.keys(room.votes).length,
      awards: room.phase === 'showdown' && (!room.showdownPlayback || room.showdownPlayback.stage === 'final')
        ? computeDraftAwards(room.managers.filter((m) => !m.isHostOnly), room.settings.oopPenaltyEnabled, effectiveShowRatings, room.settings.mode, room.settings)
        : [],
      draftReview:
        room.phase === 'showdown' && room.settings.mode !== 'deep-cut-duel' && (!room.showdownPlayback || room.showdownPlayback.stage === 'final')
          ? computeDraftReview(
              room.managers.filter((m) => !m.isHostOnly),
              room.settings
            )
          : null,
      poolCounts: room.phase === 'lobby' ? POOL_COUNTS : undefined,
      availableCatalog: isCustomHostViewer
        ? hostCatalog(room).map((p) => ({
            id: p.id,
            name: p.name,
            primaryPos: p.primaryPos,
            team: p.team,
            ...(showRatings ? { ovr: p.ovr, tier: p.tier } : {}),
            clue: p.clues[0],
          }))
        : undefined,
    };
  }
}

// Every player a human auctioneer can put up. Players in the draft's pool use that pool's version.
function hostCatalog(room) {
  const byId = new Map((room.poolPlayers || []).map((p) => [p.id, p]));
  return PLAYERS.filter((p) => !room.draftedIds.has(p.id)).map((p) => byId.get(p.id) || p);
}

function isAuctionFamily(mode) {
  return (
    mode === 'blind-clue' ||
    mode === 'open-auction' ||
    mode === 'team-auction' ||
    mode === 'draft-class-auction' ||
    mode === 'mystery-stats' ||
    mode === 'sealed-bid'
  );
}
