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
  publicCreation?: number;
  publicDefense?: number;
  keysEligible?: boolean;
  statLine?: { points: number | null; rebounds: number | null; assists: number | null; usage?: number | null; threesAttempted?: number | null };
  need?: string;
}

export interface Choice {
  id: string;
  name: string;
  tagline?: string;
  desc?: string;
  short?: string;
  gains?: string[];
  costs?: string[];
  upside?: string;
  risk?: string;
  tier?: number;
  kind?: 'coach' | 'scheme' | 'perk' | 'keys';
}

export interface BracketPreviewItem {
  round: number;
  stage: string;
  styleLabel: string;
  keyPlayers: { id: string; name: string; seasonLabel?: string }[];
  signature?: { id: string; name: string } | null;
}

export interface CoverageOption {
  id: 'drop' | 'switch' | 'blitz';
  label: string;
  stops?: string;
  givesUp?: string;
  subtitle: string;
}

export interface Boss {
  name: string;
  stage?: string;
  styleLabel?: string;
  strength?: string;
  weakness?: string;
  signature?: Choice | null;
  squad: DynastyPlayer[];
}

export interface Board {
  version?: number;
  strategy?: boolean;
  curveId?: string;
  rows: { cost: number; players: DynastyPlayer[] }[];
  archetype: { id: string; name: string };
  rule: DynastyRosterRule & { id: string; name: string; desc: string; budget: number; slots: string[]; preScheme?: boolean; smallerRaise?: boolean };
  signature: Choice | null;
  market: string | null;
  spotlight: Choice[];
  openingBoss?: Boss;
  bracketPreview?: BracketPreviewItem[];
}

export interface BoxRow {
  playerId: string;
  name: string;
  isSixthMan?: boolean;
  min: number;
  pts: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  tov?: number;
  pf?: number;
  fgm: number;
  fga: number;
  tpm: number;
  tpa: number;
  ftm: number;
  fta?: number;
}

export interface Zones {
  paint: { m: number; a: number };
  mid: { m: number; a: number };
  three: { m: number; a: number };
}

export interface Channels {
  paint: number;
  three: number;
  tov: number;
  glass: number;
}

export interface PlayerChip {
  state: 'HOT' | 'COLD_LOOKS' | 'COLD_CLAMPED' | null;
  label: string | null;
  wearBadge: 'GASSED' | 'FOUL TROUBLE' | null;
  statLine: string;
  ppg: number;
  ts: number;
}

export interface PostG2Analysis {
  channels: Channels;
  zones: { your: Zones; their: Zones };
  yourChips: Record<string, PlayerChip>;
  theirChips: Record<string, PlayerChip>;
  adaptation: { coverage: 'drop' | 'switch' | 'blitz'; chyron: string };
  touches?: { label: string; copy: string } | null;
}

export interface Game {
  game: number;
  userWon: boolean;
  scoreFor: number;
  scoreAgainst: number;
  overtime: boolean;
  diagnostic?: string;
  keyPlay?: string | null;
  channels?: Channels;
  zones?: { your: Zones; their: Zones };
  yourBox?: BoxRow[];
  theirBox?: BoxRow[];
  fitNotes?: { label: string; copy: string }[];
}

export interface BreakdownTeam {
  teamOvr: number;
  bars: Record<'offense' | 'defense' | 'playmaking' | 'rebounding' | 'clutch', number>;
  fitLabel: string;
  fitBonus: number;
  tags: { label: string; delta: number }[];
  oopCount: number;
  usage?: { id: string; name: string; usage: number; ppg: number; ts: number }[];
}

export interface SeriesBreakdown {
  you: BreakdownTeam;
  opponent: BreakdownTeam;
  takeaway: string;
}

export interface Round {
  round: number;
  stage: string;
  wins: number;
  losses: number;
  won: boolean;
  evolved?: { from: string; to: string; name: string; cost: number } | null;
  breakdown?: SeriesBreakdown;
  games: Game[];
  decisions?: { trigger: string; game: number; choice: string }[];
}

export interface Report {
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
  status: 'build' | 'pretip' | 'coach' | 'locker' | 'offseason' | 'champion' | 'complete';
  mode: Mode;
  cap: number;
  round: number;
  rings: number;
  totalWins: number;
  totalLosses: number;
  boss: Boss;
  bracketPreview?: BracketPreviewItem[];
  lastLineupIds: string[];
  activeStarters?: DynastyPlayer[];
  sixthMan?: DynastyPlayer | null;
  closingSwapOutId?: string | null;
  sixthUnlocked?: boolean;
  hierarchy?: { primaryId: string; stopperId: string; secondaryId: string; coverage: 'drop' | 'switch' | 'blitz' } | null;
  coverages?: CoverageOption[];
  continuity: Record<string, number>;
  recruited: DynastyPlayer[];
  coach?: Choice | null;
  systems?: Choice[];
  keysActive?: { playerId: string; originalCost: number } | null;
  evolvedKeys?: string[];
  perks?: Choice[];
  scheme?: Choice | null;
  options?: Choice[];
  series: {
    wins: number;
    losses: number;
    target: number;
    headStart: number;
    pausesUsed?: number;
    pauseReason?: { code: string; pill: string; note: string } | null;
    trigger?: string | null;
    decisions?: { trigger: string; game: number; choice: string }[];
    counter?: { name: string; copy: string } | null;
    games: Game[];
    analysis?: PostG2Analysis | null;
  } | null;
  locker?: {
    cardOffers: Choice[];
    keysOffered: boolean;
    eligibleKeysIds: string[];
    keysLeadIds?: string[];
    suggestedCard?: { id: string; reason: string } | null;
  cardPicked: boolean;
    faPicked: boolean;
    freeAgents: DynastyPlayer[];
    boss: Boss;
    nextRound: number;
  } | null;
  offseason?: { boss: Boss; perkOffers: Choice[]; freeAgents: DynastyPlayer[]; perkPicked: boolean; faPicked: boolean } | null;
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
  snapshot?: Pick<Attempt, 'roundResults' | 'rings' | 'round' | 'totalWins' | 'totalLosses' | 'report' | 'version'>;
  board?: Board;
}
