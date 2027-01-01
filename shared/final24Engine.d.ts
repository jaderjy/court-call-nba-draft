/** 'three' and 'two' are the Down 2 calls; the rest belong to dailies before FINAL24_DOWN2_START */
export type Final24PlayId = 'three' | 'two' | 'flare' | 'pnr' | 'iso';
export type Final24Outcome = 'win' | 'loss' | 'ot-win' | 'ot-loss';
export type Final24Status = 'CLEARED' | 'SHORT';
export type Final24SlotType = 'G' | 'F' | 'FLEX';

export interface Final24Scenario {
  id: string;
  label: string;
  deficit: number;
  clockSeconds: number;
  scoreYou: number;
  scoreOpp: number;
  targetWinProb: number;
}

export interface Final24Play {
  id: Final24PlayId;
  name: string;
  subtitle: string;
}

export interface Final24LockedCard {
  id: string;
  nbaId: number;
  name: string;
  pos: string;
  posGroup: 'G' | 'F' | 'C';
  eligibleGroups: string[];
  team: string;
  teamColor: string;
  secondaryColor: string;
  jersey: string;
  strength: string;
  primaryFlaw: string | null;
  underdogTier: 15 | 40 | 70 | 95;
  locked: true;
}

export interface Final24DefenderCard {
  id: string;
  nbaId: number;
  name: string;
  pos: string;
  note: string;
  team: string;
  teamColor: string;
  secondaryColor: string;
  jersey: string;
}

export interface Final24Puzzle {
  version: string;
  mode: 'daily' | 'practice';
  dateKey: string;
  challengeNumber: number;
  scenario: Final24Scenario;
  targetWinProb: number;
  defenseId: string;
  defense: {
    id: string;
    name: string;
    fullName: string;
    summary: string;
    headline: string;
    coverage: string;
    players: Final24DefenderCard[];
  };
  themeId: string;
  themeLabel: string;
  starCapId: string;
  starCapLabel: string;
  ruleSummary: string;
  lockedPair: Final24LockedCard[];
  plays: Final24Play[];
}

export interface Final24AutocompleteItem {
  id: string;
  displayName: string;
}

export interface Final24Replay {
  made: boolean;
  /** Missing on Down 1 runs */
  outcome?: Final24Outcome;
  points: number;
  zone: 'rim' | 'mid' | 'three';
  shooterName: string;
  shooterId: string;
  clockLeft: number;
  buzzerBeater: boolean;
  finalScoreYou: number;
  finalScoreOpp: number;
  playByPlay: { clock: string; wp: number; text: string }[];
}

export interface Final24EvalResult {
  winProb: number;
  winBonus?: number;
  makeChance?: number | null;
  overtimeChance?: number | null;
  avgUnderdog: number;
  multiplier: number;
  multiplierDisplay: string;
  score: number;
  status: Final24Status;
  targetWinProb: number;
  formulaText: string;
  playId: Final24PlayId;
  playName: string;
  playSubtitle: string;
  takeaway: string;
  roles: Record<string, string>;
  roleList: { role: string; id: string; name: string }[];
  recalledBreakdown: {
    id: string;
    name: string;
    underdogTier: number;
    primaryStrength: string;
    primaryFlaw: string | null;
    role: string;
  }[];
  replay: Final24Replay;
}

export const FINAL24_STRONG_CLEAR_WIN_PROB: number;
export const FINAL24_VERSION: string;
export const UNDERDOG_WEIGHT: number;
export const FINAL24_STRONG_CLEAR_WIN_PROB: number;
export const FINAL24_SLOTS: Final24SlotType[];
export const FINAL24_ROLES: string[];
export const FINAL24_SCENARIOS: Record<string, Final24Scenario>;
export const FINAL24_PLAYS: Final24Play[];
export const FINAL24_CALLS: Final24Play[];
export const FINAL24_DOWN2_START: string;
export const FINAL24_FAIR_RULES_START: string;
export const FINAL24_WIN_BONUS: number;
export function getFinal24OvertimeChance(five: any[]): number;
export function getFinal24ResultLabel(args: { made: boolean; outcome?: Final24Outcome; clockLeft?: number }): string;

export function normalizeFinal24SearchText(value: string): string;
export function searchFinal24Players(query: string, excludeIds?: string[], limit?: number): Final24AutocompleteItem[];
export function resolveFinal24Player(idOrSlug: string): any;
export function playerFitsSlot(player: any, slot: Final24SlotType): boolean;
export function matchPlayersToSlots(players: any[], openSlots: Final24SlotType[]): any[] | null;
export function getLineupSlotLayout(lockedPair: Final24LockedCard[]): {
  slots: Final24SlotType[];
  assigned: (Final24LockedCard | null)[];
  lockedIndices: number[];
  openSlotIndices: number[];
  openSlotTypes: Final24SlotType[];
};
export function placePlayerInLineup(
  lockedPair: Final24LockedCard[],
  recalledIds: (string | null)[],
  focusedOpenIdx: number,
  candidateId: string
): { ok: true; recalledIds: (string | null)[]; placedIndex: number; player: any } | { ok: false; error: string };
export function validateFinal24Submission(puzzle: Final24Puzzle, recalledIds: string[], blockedIds?: string[]): { ok: true; players: any[] } | { ok: false; error: string };
export function validateFinal24PartialPick(
  puzzle: Final24Puzzle,
  currentRecalledIds: (string | null)[],
  focusedOpenIdx: number,
  candidateId: string,
  blockedIds?: string[]
): { ok: true; recalledIds: (string | null)[]; placedIndex: number; player: any } | { ok: false; error: string };
export function assignFinal24Roles(fiveInput: any[], playId?: Final24PlayId): any;
export function continuationWinValue(scoreDiff: number, timeLeftSec: number, oppHasBall?: boolean): number;
export function computeFinal24Score(args: { winProb: number; recalledTiers: number[]; targetWinProb?: number; winBonus?: number }): {
  winProb: number; avgUnderdog: number; multiplier: number; multiplierDisplay: string; score: number; status: Final24Status; targetWinProb: number; formulaText: string;
};
export function evaluateFinal24(puzzle: Final24Puzzle, recalledIds: string[], playId?: Final24PlayId, opts?: Record<string, unknown>): Final24EvalResult;
export function getFinal24DailyPuzzle(dateKey?: string): Final24Puzzle;
export function getFinal24PracticePuzzle(seed?: string, opts?: { starCapEnabled?: boolean }): Final24Puzzle;
export function sanitizeFinal24PuzzleForClient(puzzle: Final24Puzzle): Final24Puzzle;
export function buildFinal24ShareText(args: {
  challengeNumber: number;
  defenseName: string;
  scenarioLabel?: string;
  clockSeconds?: number;
  playName: string;
  winProb: number;
  multiplier: number;
  score: number;
  status: Final24Status;
  triesUsed: number;
  made: boolean;
  outcome?: Final24Outcome;
  clockLeft?: number;
  forfeitedScore?: number | null;
}): string;
