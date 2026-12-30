import { createHash, createHmac } from 'node:crypto';
import { getTodayDateKey } from '../shared/dailyCalendar.js';
import {
  buildDailySalaryCapBoard,
  evaluateDeepCutAnswer,
  getDeepCutRoundPrompts,
} from '../shared/soloEngine.js';
import {
  CLUTCH_CALLS,
  MAX_CAP_LIMIT,
  MAX_HELD_PERKS,
  MAX_MOMENTUM,
  MID_SERIES_ADJUSTMENTS,
  buildDynastyV2Boss,
  buildOffseasonOffers,
  createSeededRng,
  flattenBoardPlayers,
  getCapRewardForWin,
  getDailyHouseRule,
  getDynastyPlayerById,
  getMaxContinuityStacks,
  getRoundMeta,
  getStageReachedLabel,
  getStartingCapForRule,
  optimizeDynastySlots,
  sanitizeBossForClient,
  sanitizePlayerForClient,
  simulateSeriesBeat1,
  simulateSeriesBeat2,
  simulateSeriesBeat3,
  updateContinuityAfterRound,
} from '../shared/dynastyEngine.js';

const PROMPT_MS = 25_000;
const ATTEMPT_MS = 20 * 60_000;
const DYNASTY_DAILY_SECRET = process.env.DYNASTY_DAILY_SECRET || 'hoopduel-dynasty-dev-secret-v2';
const VALID_ADJ_IDS = new Set(MID_SERIES_ADJUSTMENTS.map((a) => a.id));
const VALID_CLUTCH_IDS = new Set(CLUTCH_CALLS.map((c) => c.id));

// ====================== SHOTCLOCK (RANKED DAILY) ======================

export function newShotclockAttempt(now) {
  return { startedAt: now, deadlineAt: now + PROMPT_MS, lockedTimeLeft: 0, revision: 0, round: 0, status: 'question', misses: [], entries: [] };
}

export function applyShotclockAction(state, action, { dateKey, now, receivedAt = now }) {
  if (!state) return null;
  const lock = (entry, remainingMs = 0) => {
    state.entries.push(entry);
    state.lockedTimeLeft = Math.max(0, Math.round(remainingMs));
    state.deadlineAt = 0;
    state.status = state.entries.length === 7 ? 'complete' : 'review';
    state.revision++;
  };
  if (!['complete', 'expired'].includes(state.status) && receivedAt >= state.startedAt + ATTEMPT_MS) {
    state.status = 'expired';
    state.revision++;
  }
  if (state.status === 'question' && receivedAt >= state.deadlineAt) lock({ id: null }, 0);
  const current = action.revision === state.revision;
  if (current && state.status === 'question' && action.type === 'skip') {
    lock({ id: null, skipped: true }, Math.max(0, state.deadlineAt - receivedAt));
  }
  if (current && state.status === 'review' && action.type === 'next') {
    state.round++;
    state.status = 'question';
    state.deadlineAt = now + PROMPT_MS;
    state.lockedTimeLeft = 0;
    state.misses = [];
    state.revision++;
  }
  if (current && state.status === 'question' && action.type === 'guess' && typeof action.playerId === 'string') {
    const used = state.entries.filter(entry => entry.valid).map(entry => entry.id);
    const id = action.playerId;
    if (!used.includes(id) && !state.misses.includes(id)) {
      const prompt = getDeepCutRoundPrompts({ mode: 'daily', dateKey })[state.round];
      const checked = evaluateDeepCutAnswer(prompt, id, used);
      const remainingMs = Math.max(0, state.deadlineAt - receivedAt);
      if (checked.valid) lock({ id, valid: true, autocorrected: action.autocorrected === true }, remainingMs);
      else if (checked.player && state.misses.length >= 2) {
        state.misses.push(id);
        lock({ id, autocorrected: action.autocorrected === true }, remainingMs);
      } else if (checked.player) {
        state.misses.push(id);
        state.revision++;
      }
    }
  }
  return {
    dateKey, round: state.round, status: state.status, revision: state.revision,
    timeLeft: state.status === 'question' ? Math.max(0, state.deadlineAt - now) : Math.max(0, Number(state.lockedTimeLeft) || 0),
    misses: state.misses, entries: state.entries,
  };
}

// ====================== $15 DYNASTY v2 (SERVER-AUTHORITATIVE) ======================

function hmacSeed(dateKey, clientId, suffix) {
  return createHmac('sha256', DYNASTY_DAILY_SECRET)
    .update(`hoopduel:dynasty:v2:${dateKey}:${clientId}:${suffix}`)
    .digest('hex');
}

function computeDynastyReceipt(state) {
  const payload = JSON.stringify({
    v: 2,
    dateKey: state.dateKey,
    rings: state.rings,
    furthestRound: state.furthestRound,
    totalWins: state.totalWins,
    totalLosses: state.totalLosses,
    actionLog: state.actionLog,
  });
  return createHash('sha256').update(payload).digest('hex');
}

function buildRecruitedMap(state) {
  const map = new Map();
  for (const item of state.recruitedFas || []) {
    if (item?.id) map.set(item.id, item);
  }
  return map;
}

function resolveLineupFromIds(state, dateKey, lineupIds) {
  if (!Array.isArray(lineupIds) || lineupIds.length !== 5 || new Set(lineupIds).size !== 5) return null;
  const tiers = buildDailySalaryCapBoard(dateKey);
  const baseMap = new Map();
  for (const tier of tiers) {
    for (const p of tier.players) {
      if (p) baseMap.set(p.id, { ...p, capCost: tier.cost });
    }
  }
  const faMap = buildRecruitedMap(state);

  const rawPlayers = [];
  let spend = 0;
  for (const id of lineupIds) {
    if (typeof id !== 'string') return null;
    if (baseMap.has(id)) {
      const p = baseMap.get(id);
      rawPlayers.push(p);
      spend += p.capCost;
    } else if (faMap.has(id)) {
      const faMeta = faMap.get(id);
      const base = getDynastyPlayerById(id);
      if (!base) return null;
      const p = { ...base, capCost: faMeta.capCost ?? 5 };
      rawPlayers.push(p);
      spend += p.capCost;
    } else {
      return null;
    }
  }
  if (spend > state.cap) return null;
  const draftWireTier = (state.perks || []).find((p) => p.id === 'draft-wire')?.tier || 0;
  return {
    slottedPlayers: optimizeDynastySlots(rawPlayers, { draftWireTier }),
    spend,
  };
}

function rebuildBossForState(state, dateKey, round) {
  const tiers = buildDailySalaryCapBoard(dateKey);
  const baseBoardPlayers = flattenBoardPlayers(tiers);
  return buildDynastyV2Boss(round, dateKey, {
    excludeIds: state.lastLineupIds || [],
    baseBoardPlayers: round === 1 ? baseBoardPlayers : null,
  });
}

function resolveSeriesOutcome(state, finishedSeries, dateKey) {
  const round = state.round;
  const meta = getRoundMeta(round);
  const roundSummary = {
    round,
    act: meta.act,
    stage: meta.stage,
    bossName: finishedSeries.bossName,
    archetypeId: finishedSeries.archetypeId,
    userWins: finishedSeries.userWins,
    bossWins: finishedSeries.bossWins,
    won: Boolean(finishedSeries.won),
    adjustment: finishedSeries.adjustment || null,
    clutchCall: finishedSeries.clutchCall || null,
  };

  state.roundResults.push(roundSummary);
  state.totalWins += finishedSeries.userWins;
  state.totalLosses += finishedSeries.bossWins;
  state.furthestRound = Math.max(state.furthestRound || 1, round);
  state.activeSeries = finishedSeries;

  if (!finishedSeries.won) {
    state.status = 'complete';
    state.stageLabel = getStageReachedLabel(round);
    state.pendingOffers = null;
    state.receipt = computeDynastyReceipt(state);
    return;
  }

  // Won series!
  if (meta.awardsRing) {
    state.rings += 1;
    state.championBannerPending = round === 4;
  }
  const houseRule = getDailyHouseRule(dateKey);
  const reward = getCapRewardForWin(round, houseRule);
  if (state.cap < MAX_CAP_LIMIT) {
    const nextCap = Math.min(MAX_CAP_LIMIT, state.cap + reward);
    const overflow = state.cap + reward - nextCap;
    state.cap = nextCap;
    if (overflow > 0) state.momentum = Math.min(MAX_MOMENTUM, Number((state.momentum + 0.5).toFixed(2)));
  } else {
    state.momentum = Math.min(MAX_MOMENTUM, Number((state.momentum + 0.5).toFixed(2)));
  }

  const slotted = (state.lastLineupIds || []).map((id) => getDynastyPlayerById(id)).filter(Boolean);
  state.continuityMap = updateContinuityAfterRound(state.continuityMap, slotted, getMaxContinuityStacks(state.perks));

  const nextRound = round + 1;
  state.round = nextRound;
  state.status = 'offseason';
  const tiers = buildDailySalaryCapBoard(dateKey);
  const baseBoardIds = flattenBoardPlayers(tiers).map((p) => p.id);
  const nextBoss = buildDynastyV2Boss(nextRound, dateKey, { excludeIds: state.lastLineupIds || [] });
  const offers = buildOffseasonOffers({
    nextRound,
    seedKey: dateKey,
    nextBoss,
    baseBoardIds,
    recruitedFaIds: (state.recruitedFas || []).map((f) => f.id),
    previousOfferedFaIds: state.previousOfferedFaIds || [],
    heldPerks: state.perks || [],
    heldScheme: state.scheme || null,
  });

  state.previousOfferedFaIds = [...(state.previousOfferedFaIds || []), ...offers.faOffers.map((f) => f.id)];
  state.pendingOffers = {
    nextRound,
    perkOffers: offers.perkOffers,
    faOffers: offers.faOffers.map((f) => ({
      id: f.id,
      capCost: f.capCost,
      roleTag: f.roleTag,
      isCounter: Boolean(f.isCounter),
    })),
    pickedPerk: false,
    pickedFa: false,
  };
}

export function newDynastyAttempt(dateKey, now = Date.now()) {
  const houseRule = getDailyHouseRule(dateKey);
  return {
    version: 2,
    dateKey,
    startedAt: now,
    revision: 0,
    status: 'build', // 'build' | 'games12' | 'clutch' | 'offseason' | 'complete'
    round: 1,
    furthestRound: 1,
    stageLabel: 'First Round',
    rings: 0,
    cap: getStartingCapForRule(houseRule),
    momentum: 0,
    houseRuleId: houseRule.id,
    perks: [],
    scheme: null,
    continuityMap: {},
    recruitedFas: [],
    previousOfferedFaIds: [],
    lastLineupIds: [],
    activeSeries: null,
    roundResults: [],
    pendingOffers: null,
    championBannerPending: false,
    totalWins: 0,
    totalLosses: 0,
    actionLog: [],
    receipt: null,
  };
}

export function sanitizeDynastyAttemptForClient(state, dateKey) {
  if (!state) return null;
  const houseRule = getDailyHouseRule(dateKey);
  const currentBoss = rebuildBossForState(state, dateKey, state.round);
  const sanitizedOffers = state.pendingOffers
    ? {
        nextRound: state.pendingOffers.nextRound,
        pickedPerk: Boolean(state.pendingOffers.pickedPerk),
        pickedFa: Boolean(state.pendingOffers.pickedFa),
        perkOffers: state.pendingOffers.perkOffers,
        faOffers: (state.pendingOffers.faOffers || []).map((f) => {
          const full = getDynastyPlayerById(f.id);
          return sanitizePlayerForClient({
            ...full,
            capCost: f.capCost,
            roleTag: f.roleTag,
            isCounter: f.isCounter,
          });
        }).filter(Boolean),
      }
    : null;

  const recruitedFaPlayers = (state.recruitedFas || []).map((f) => {
    const full = getDynastyPlayerById(f.id);
    return full ? sanitizePlayerForClient({ ...full, capCost: f.capCost, roleTag: f.roleTag }) : null;
  }).filter(Boolean);

  return {
    version: 2,
    dateKey: state.dateKey,
    revision: state.revision,
    status: state.status,
    round: state.round,
    furthestRound: state.furthestRound,
    stageLabel: state.status === 'complete' ? state.stageLabel : getStageReachedLabel(state.round),
    rings: state.rings,
    cap: state.cap,
    momentum: state.momentum,
    houseRule,
    perks: state.perks || [],
    scheme: state.scheme || null,
    continuityMap: state.continuityMap || {},
    recruitedFas: recruitedFaPlayers,
    lastLineupIds: state.lastLineupIds || [],
    boss: sanitizeBossForClient(currentBoss),
    activeSeries: state.activeSeries,
    roundResults: state.roundResults || [],
    offers: sanitizedOffers,
    championBannerPending: Boolean(state.championBannerPending),
    totalWins: state.totalWins || 0,
    totalLosses: state.totalLosses || 0,
    receipt: state.receipt || null,
    alreadyCompleted: state.status === 'complete',
  };
}

export function applyDynastyAction(state, action, { dateKey, clientId, now = Date.now() }) {
  if (!state) return null;
  const type = action?.type;

  if (type === 'start' || type === 'sync') {
    return sanitizeDynastyAttemptForClient(state, dateKey);
  }

  // Reject stale revision on mutating actions
  if (action.revision !== state.revision) {
    return { stale: true, attempt: sanitizeDynastyAttemptForClient(state, dateKey) };
  }

  if (type === 'submit-lineup') {
    const allowedFromBuild = state.status === 'build';
    const allowedFromOffseason =
      state.status === 'offseason' &&
      state.pendingOffers?.pickedPerk &&
      state.pendingOffers?.pickedFa;
    if (!allowedFromBuild && !allowedFromOffseason) return null;

    const resolved = resolveLineupFromIds(state, dateKey, action.lineupIds);
    if (!resolved) return null;

    const boss = rebuildBossForState(state, dateKey, state.round);
    const rng = createSeededRng(hmacSeed(dateKey, clientId, `r${state.round}:b1`));
    const beat1 = simulateSeriesBeat1(
      {
        slottedPlayers: resolved.slottedPlayers,
        boss,
        perks: state.perks || [],
        scheme: state.scheme || null,
        continuityMap: state.continuityMap || {},
        momentum: state.momentum || 0,
        houseRuleId: state.houseRuleId,
      },
      rng
    );

    state.lastLineupIds = resolved.slottedPlayers.map((p) => p.id);
    state.activeSeries = beat1;
    state.championBannerPending = false;
    state.pendingOffers = null;
    state.status = 'games12';
    state.actionLog.push({ t: 'lineup', r: state.round, ids: state.lastLineupIds });
    state.revision += 1;
    return sanitizeDynastyAttemptForClient(state, dateKey);
  }

  if (type === 'choose-adjustment') {
    if (state.status !== 'games12' || !state.activeSeries) return null;
    if (!VALID_ADJ_IDS.has(action.adjustmentId)) return null;

    const resolved = resolveLineupFromIds(state, dateKey, state.lastLineupIds);
    if (!resolved) return null;
    const boss = rebuildBossForState(state, dateKey, state.round);
    const rng = createSeededRng(hmacSeed(dateKey, clientId, `r${state.round}:b2`));
    const beat2 = simulateSeriesBeat2(
      state.activeSeries,
      {
        slottedPlayers: resolved.slottedPlayers,
        boss,
        perks: state.perks || [],
        scheme: state.scheme || null,
        continuityMap: state.continuityMap || {},
        momentum: state.momentum || 0,
        houseRuleId: state.houseRuleId,
      },
      action.adjustmentId,
      rng
    );

    state.actionLog.push({ t: 'adj', r: state.round, id: action.adjustmentId });
    if (beat2.status === 'finished') {
      resolveSeriesOutcome(state, beat2, dateKey);
    } else {
      state.activeSeries = beat2;
      state.status = 'clutch';
    }
    state.revision += 1;
    return sanitizeDynastyAttemptForClient(state, dateKey);
  }

  if (type === 'choose-clutch') {
    if (state.status !== 'clutch' || !state.activeSeries) return null;
    if (!VALID_CLUTCH_IDS.has(action.clutchCallId)) return null;

    const resolved = resolveLineupFromIds(state, dateKey, state.lastLineupIds);
    if (!resolved) return null;
    const boss = rebuildBossForState(state, dateKey, state.round);
    const rng = createSeededRng(hmacSeed(dateKey, clientId, `r${state.round}:b3`));
    const beat3 = simulateSeriesBeat3(
      state.activeSeries,
      {
        slottedPlayers: resolved.slottedPlayers,
        boss,
        perks: state.perks || [],
        scheme: state.scheme || null,
        continuityMap: state.continuityMap || {},
        momentum: state.momentum || 0,
        houseRuleId: state.houseRuleId,
      },
      action.clutchCallId,
      rng
    );

    state.actionLog.push({ t: 'clutch', r: state.round, id: action.clutchCallId });
    resolveSeriesOutcome(state, beat3, dateKey);
    state.revision += 1;
    return sanitizeDynastyAttemptForClient(state, dateKey);
  }

  if (type === 'offseason-select') {
    if (state.status !== 'offseason' || !state.pendingOffers) return null;
    let changed = false;

    if (typeof action.perkId === 'string' && !state.pendingOffers.pickedPerk) {
      const offer = (state.pendingOffers.perkOffers || []).find((o) => o.id === action.perkId);
      if (!offer) return null;

      if (offer.kind === 'perk') {
        if (offer.isUpgrade) {
          if (!(state.perks || []).some((p) => p.id === offer.id)) return null;
          state.perks = state.perks.map((p) => (p.id === offer.id ? { ...p, tier: 2 } : p));
        } else if ((state.perks || []).length < MAX_HELD_PERKS) {
          state.perks = [...(state.perks || []), { id: offer.id, tier: 1 }];
        } else {
          if (typeof action.replacePerkId !== 'string' || !state.perks.some((p) => p.id === action.replacePerkId)) {
            return null;
          }
          state.perks = state.perks.map((p) => (p.id === action.replacePerkId ? { id: offer.id, tier: 1 } : p));
        }

        if (offer.id === 'cap-spike') {
          const bonusCap = offer.isUpgrade ? 1 : 2;
          if (state.cap < MAX_CAP_LIMIT) {
            const nextCap = Math.min(MAX_CAP_LIMIT, state.cap + bonusCap);
            const overflow = state.cap + bonusCap - nextCap;
            state.cap = nextCap;
            if (overflow > 0) state.momentum = Math.min(MAX_MOMENTUM, Number((state.momentum + 0.5).toFixed(2)));
          } else {
            state.momentum = Math.min(MAX_MOMENTUM, Number((state.momentum + 0.5).toFixed(2)));
          }
        }
      } else {
        state.scheme = { id: offer.id, tier: offer.tier };
      }

      state.pendingOffers.pickedPerk = true;
      state.actionLog.push({ t: 'perk', r: state.round, id: offer.id, rep: action.replacePerkId || null });
      changed = true;
    }

    if (typeof action.faId === 'string' && !state.pendingOffers.pickedFa) {
      const faOffer = (state.pendingOffers.faOffers || []).find((f) => f.id === action.faId);
      if (!faOffer) return null;
      if (!(state.recruitedFas || []).some((f) => f.id === faOffer.id)) {
        state.recruitedFas = [
          ...(state.recruitedFas || []),
          { id: faOffer.id, capCost: faOffer.capCost, roleTag: faOffer.roleTag },
        ];
      }
      state.pendingOffers.pickedFa = true;
      state.actionLog.push({ t: 'fa', r: state.round, id: faOffer.id });
      changed = true;
    }

    if (action.dismissBanner === true && state.championBannerPending) {
      state.championBannerPending = false;
      changed = true;
    }

    if (!changed) return null;
    state.revision += 1;
    return sanitizeDynastyAttemptForClient(state, dateKey);
  }

  return null;
}

// ====================== SHARED VERIFIER ======================

export function verifyDailyResult(mode, dateKey, meta, today = getTodayDateKey()) {
  if (dateKey !== today || !meta || typeof meta !== 'object') return null;

  if (mode === 'deep-cut') {
    if (!Array.isArray(meta.answers) || meta.answers.length !== 7) return null;
    const prompts = getDeepCutRoundPrompts({ mode: 'daily', dateKey });
    const used = [];
    let score = 0;
    let rarity = 1;
    for (const [index, id] of meta.answers.entries()) {
      if (id === null) continue;
      if (typeof id !== 'string') return null;
      const checked = evaluateDeepCutAnswer(prompts[index], id, used);
      if (!checked.valid) return null;
      used.push(id);
      score += checked.points;
      rarity *= Math.max(1, checked.multiplier);
    }
    return { score, tiebreaker: rarity, meta: { hits: used.length } };
  }

  // Dynasty v2: server-authoritative receipt verification only
  if (mode === 'dynasty') {
    if (meta.version !== 2 || meta.status !== 'complete' || !meta.receipt || !Array.isArray(meta.actionLog)) {
      return null;
    }
    if (meta.dateKey !== dateKey) return null;
    const expected = computeDynastyReceipt(meta);
    if (expected !== meta.receipt) return null;

    const rings = Math.max(0, Math.min(99, Math.round(Number(meta.rings) || 0)));
    const furthestRound = Math.max(1, Math.min(99, Math.round(Number(meta.furthestRound) || 1)));
    const totalWins = Math.max(0, Math.min(999, Math.round(Number(meta.totalWins) || 0)));
    const totalLosses = Math.max(0, Math.min(999, Math.round(Number(meta.totalLosses) || 0)));
    const stageLabel = typeof meta.stageLabel === 'string' && meta.stageLabel.trim()
      ? meta.stageLabel.trim().slice(0, 32)
      : getStageReachedLabel(furthestRound);

    return {
      score: rings,
      tiebreaker: furthestRound * 10000 + totalWins,
      meta: {
        gamesRecord: `${totalWins}-${totalLosses}`,
        furthestRound,
        stageLabel,
        rings,
        version: 2,
      },
    };
  }

  return null;
}
