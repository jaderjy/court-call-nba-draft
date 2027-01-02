// The three finite Mastery Ledgers: House Rules, Board Layouts and Classic Defenses.
// Stamps are worked out from runs already saved, so wins from before this feature count too.
// Totals always come from the game catalogs, so new rules, boards or defenses extend a ledger by themselves.

import { getDailyChallengeNumber, getTodayDateKey } from '../shared/dailyCalendar.js';
import {
  FINAL24_STRONG_CLEAR_WIN_PROB,
  HISTORICAL_DEFENSES,
  getFinal24DailyPuzzle,
} from '../shared/final24Engine.js';
import { BOARDS, RULES, getDynastySchedule } from './dynastyVariety.js';
import { buildDailyPuzzle, isFinal24DraftDay } from './final24Draft.js';

// Final 24 runs saved before `defenseId` / `strongClear` existed all used this rotation. Do not edit.
const ORIGINAL_DEFENSE_ROTATION = [
  '2004-det', '2008-bos', '1996-chi', '2019-tor', '2014-sas',
  '2020-lal', '2013-mia', '2017-gsw', '2024-min', '2001-phi',
];
// Down 1 puzzles (average win chance 50%) keep this bar, whatever FINAL24_STRONG_CLEAR_WIN_PROB becomes for harder ones.
const DOWN_1_TARGET_WIN_PROB = 50;
const DOWN_1_STRONG_CLEAR_WIN_PROB = 70;

function strongClearBar(targetWinProb = DOWN_1_TARGET_WIN_PROB) {
  return targetWinProb < DOWN_1_TARGET_WIN_PROB ? FINAL24_STRONG_CLEAR_WIN_PROB : DOWN_1_STRONG_CLEAR_WIN_PROB;
}

export function isFinal24StrongClear({ winProb, targetWinProb }) {
  return winProb >= strongClearBar(targetWinProb);
}

// Rings saved before milestones carried ids only have the display name.
function findCatalogItem(catalog, id, name) {
  return catalog.find((item) => item.id === id) || catalog.find((item) => item.name === name) || null;
}

function dynastyStampFor(dateKey, milestoneMeta) {
  const rule = findCatalogItem(RULES, milestoneMeta?.houseRuleId, milestoneMeta?.houseRule);
  const board = findCatalogItem(BOARDS, milestoneMeta?.boardLayoutId, milestoneMeta?.boardLayout);
  if (rule && board) return { ruleId: rule.id, boardId: board.id };
  const schedule = getDynastySchedule('daily', dateKey);
  return { ruleId: (rule || schedule.rule).id, boardId: (board || schedule.board).id };
}

function final24StampFor(run) {
  if (run.isDraft) {
    return run.defenseId || buildDailyPuzzle(run.dateKey).defense.id;
  }
  if (run.defenseId) return run.strongClear ? run.defenseId : null;
  if (!isFinal24StrongClear(run)) return null;
  return ORIGINAL_DEFENSE_ROTATION[getDailyChallengeNumber(run.dateKey) % ORIGINAL_DEFENSE_ROTATION.length];
}

function buildLedger(catalog, stamps) {
  const firstStamp = new Map();
  for (const { id, dateKey } of stamps) {
    if (!firstStamp.has(id) || dateKey < firstStamp.get(id)) firstStamp.set(id, dateKey);
  }
  const items = catalog.map(({ id, name }) => ({ id, name, stampedOn: firstStamp.get(id) || null }));
  return { total: items.length, stamped: items.filter((item) => item.stampedOn).length, items };
}

/**
 * @param ringMilestones [{ dateKey, meta }] Ring #1 milestones
 * @param ringDates      [dateKey] daily Dynasty runs with at least one ring
 * @param final24Runs    [{ dateKey, winProb, targetWinProb, defenseId, strongClear }] completed daily Final 24 runs
 * @param dateKey        the daily whose strong-clear bar is shown to the player
 */
export function buildMasteryLedgers({
  ringMilestones = [], ringDates = [], final24Runs = [], dateKey: todayKey = getTodayDateKey(),
} = {}) {
  const ringMetaByDate = new Map(ringDates.map((dateKey) => [dateKey, null]));
  for (const { dateKey, meta } of ringMilestones) ringMetaByDate.set(dateKey, meta);
  const dynastyStamps = [...ringMetaByDate].map(([dateKey, meta]) => ({ dateKey, ...dynastyStampFor(dateKey, meta) }));

  return {
    houseRules: buildLedger(RULES, dynastyStamps.map((s) => ({ id: s.ruleId, dateKey: s.dateKey }))),
    boardLayouts: buildLedger(BOARDS, dynastyStamps.map((s) => ({ id: s.boardId, dateKey: s.dateKey }))),
    defenses: buildLedger(
      HISTORICAL_DEFENSES,
      final24Runs.map((run) => ({ id: final24StampFor(run), dateKey: run.dateKey })).filter((s) => s.id)
    ),
    strongClearWinProb: strongClearBar(getFinal24DailyPuzzle(todayKey).targetWinProb),
    final24DraftActive: isFinal24DraftDay(todayKey),
  };
}

export function getMasteryToday(dateKey, { draftDefenseId = null } = {}) {
  const schedule = getDynastySchedule('daily', dateKey);
  const defenseId = isFinal24DraftDay(dateKey)
    ? (draftDefenseId || buildDailyPuzzle(dateKey).defense.id)
    : getFinal24DailyPuzzle(dateKey).defenseId;
  return {
    dateKey,
    houseRuleId: schedule.rule.id,
    boardLayoutId: schedule.board.id,
    defenseId,
  };
}
