import type { DynastyRosterPlayer, DynastyRosterRule } from '../../../shared/dynastyLineup.js';

export type Mode = 'daily' | 'archive' | 'practice' | 'random';
export interface DynastyPlayer extends DynastyRosterPlayer {
  name: string;
  nbaId?: number | null;
  seasonLabel?: string;
  team?: string;
  teamName?: string;
  teamColor?: string;
  secondaryColor?: string;
  jersey?: string;
  boardPos?: string;
  slot?: string;
  role?: string;
  traits?: string[];
  era?: string;
  statLine?: { points: number | null; rebounds: number | null; assists: number | null };
}

export interface Choice {
  id: string;
  name: string;
  desc?: string;
  upside?: string;
  risk?: string;
  tier?: number;
  kind?: 'scheme' | 'perk';
}

export interface Board {
  rows: { cost: number; players: DynastyPlayer[] }[];
  archetype: { id: string; name: string };
  rule: DynastyRosterRule & { id: string; name: string; desc: string; budget: number; slots: string[]; preScheme?: boolean };
  signature: Choice | null;
  market: string | null;
  spotlight: Choice[];
  openingBoss?: Boss;
}

export interface Boss {
  name: string;
  stage?: string;
  strength?: string;
  weakness?: string;
  signature?: Choice | null;
  squad: DynastyPlayer[];
}

export interface BoxRow {
  playerId: string;
  name: string;
  min: number;
  pts: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  fgm: number;
  fga: number;
  tpm: number;
  tpa: number;
  ftm: number;
}

export interface Game {
  game: number;
  userWon: boolean;
  scoreFor: number;
  scoreAgainst: number;
  overtime: boolean;
  diagnostic?: string;
  keyPlay?: string | null;
  yourBox?: BoxRow[];
  theirBox?: BoxRow[];
  fitNotes?: { label: string; copy: string }[];
}
export interface Round {
  round: number;
  stage: string;
  wins: number;
  losses: number;
  won: boolean;
  games: Game[];
  decisions?: { trigger: string; game: number; choice: string }[];
}

interface Report {
  distribution: number[];
  source: string;
  sample: number;
  measured: number;
  band: number;
  percentile: number;
  draftIq: number;
  expectedWins: number;
  playedWins: number;
  initialWinChance: number;
  capShape: number[];
  style: string;
  turningPoint: string | null;
  fit: { strength: string; issues: { label: string; copy: string }[]; roster: (DynastyPlayer & { overall: number; strengths: string[] })[] };
  alternate: { chance: number; players: DynastyPlayer[] } | null;
  tomorrow: { board: string; rule: string; modifier: string } | null;
}

export interface Attempt {
  version: number;
  seed: string;
  dateKey: string | null;
  revision: number;
  status: 'build'|'coach'|'offseason'|'champion'|'complete';
  mode: Mode;
  cap: number;
  round: number;
  rings: number;
  totalWins: number;
  totalLosses: number;
  boss: Boss;
  lastLineupIds: string[];
  continuity: Record<string, number>;
  recruited: DynastyPlayer[];
  perks: Choice[];
  scheme: Choice | null;
  options: Choice[];
  series: { wins: number; losses: number; target: number; headStart: number; trigger: string | null;
    decisions: { trigger: string; game: number; choice: string }[];
    counter: { name: string; copy: string } | null; games: Game[] } | null;
  offseason: { boss: Boss; perkOffers: Choice[]; freeAgents: DynastyPlayer[]; perkPicked: boolean; faPicked: boolean } | null;
  roundResults: Round[];
  rankedBoard?: Board;
  report: Report | null;
}

export interface SavedResult {
  version?: number;
  rings?: number;
  furthestRound?: number;
  currentRound?: number;
  totalWins?: number;
  totalLosses?: number;
  roundResults?: (Round | { round: number; stage?: string; userWins: number; bossWins: number; won: boolean })[];
  completedAt?: number;
  snapshot?: Pick<Attempt, 'roundResults'|'rings'|'round'|'totalWins'|'totalLosses'|'report'|'version'>;
  board?: Board;
}
