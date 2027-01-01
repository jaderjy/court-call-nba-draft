import type { TeamRoles } from '../shared/teamRoles.js';
export type DraftMode =
  | 'blind-clue'
  | 'open-auction'
  | 'team-auction'
  | 'draft-class-auction'
  | 'mystery-stats'
  | 'sealed-bid'
  | 'salary-cap'
  | 'random-team-snake'
  | 'deep-cut-duel';

export type RosterSize = 5 | 6 | 7 | 8 | 9 | 10;
export type AutoSetScope = 'lineup' | 'minutes' | 'both';
export type PositionMode = 'strict' | 'flex';
export type PoolPreset =
  | 'all-time'
  | 'current'
  | 'legends-90s'
  | '2000s'
  | '2010s'
  | 'chaos'
  | 'international'
  | 'all-defense'
  | 'snipers'
  | 'dunkers';
export type BudgetRule = 'shorts-zero' | 'reserve-one';
export type SeriesLength = 1 | 3 | 5 | 7;
export type BlindRevealTiming = 'end' | 'on-win';
export type HostMode = 'auto' | 'custom-host';
export type PlayStyle = 'online' | 'local';
export type RoomPhase = 'lobby' | 'drafting' | 'revealing' | 'prep' | 'showdown';

export interface PlayerStats {
  gp?: number;
  ppg: number;
  rpg: number;
  apg: number;
  rings: number;
  allStars: number;
  mvps: number;
  dpoys: number;
  draftYear: number;
  draftPick: number;
  height: string;
}

export interface PlayerRatings {
  offense: number;
  defense: number;
  playmaking: number;
  rebounding: number;
  clutch: number;
}

export type GameplanId = 'balanced' | 'pace-and-space' | 'lockdown' | 'paint-bully' | 'feed-star';

export interface TradePlayer {
  pickId: string;
  slotIndex: number;
  slotType: string;
  playerName: string;
}

export interface PendingTrade {
  id: string;
  fromManagerId: string;
  fromManagerName: string;
  fromPlayers: TradePlayer[];
  fromPlayerName: string;
  toManagerId: string;
  toManagerName: string;
  toPlayers: TradePlayer[];
  toPlayerName: string;
  createdAt: number;
}

export interface LeagueStandingEntry {
  playerKey: string;
  name: string;
  titles: number;
  draftsPlayed: number;
  bestOvr: number;
  updatedAt?: number;
}

export interface PublicPlayer {
  id: string;
  isHidden?: boolean;
  revealMode?: 'blind-clue' | 'mystery-stats';
  nbaId?: number | null;
  name?: string;
  nickname?: string;
  primaryPos?: string;
  eligiblePos?: string[];
  team?: string;
  teamName?: string;
  teamColor?: string;
  secondaryColor?: string;
  jersey?: string;
  eras?: string[];
  ovr?: number;
  tier?: 'S' | 'A' | 'B' | 'C';
  statsSeason?: string;
  seasonLabel?: string;
  basePlayerKey?: string;
  injuryRisk?: number;
  archetype?: string;
  stats?: PlayerStats;
  ratings?: PlayerRatings;
  clues?: string[];
  displayClues?: string[];
  totalClues?: number;
}

export interface SlotFit {
  fit: 'empty' | 'natural' | 'stretch' | 'oop';
  penalty: number;
  label: string;
}

export interface RosterPick {
  pickId: string;
  pricePaid: number;
  revealed: boolean;
  clueShown: string;
  source: 'auction' | 'sealed' | 'leftover' | 'snake' | 'forced';
  forcedByName?: string | null;
  forcedCost?: number;
  player: PublicPlayer;
}

export interface RosterSlot {
  slotIndex: number;
  slotType: string;
  isBench: boolean;
  minutes?: number;
  fit?: SlotFit | null;
  pick: RosterPick | null;
}

export interface SynergyBadge {
  label: string;
  tone: 'emerald' | 'rose';
  delta: number;
}

export interface StarterArchetype {
  playerId: string;
  name: string;
  slotType: string;
  archetype: string;
}

export interface TeamSynergy {
  bonus: number;
  label: string;
  badges: SynergyBadge[];
  archetypes: StarterArchetype[];
}

export interface BenchSynergy {
  bonus: number;
  label: string;
  badges: SynergyBadge[];
  hasBackupBig: boolean;
  hasCreator: boolean;
  hasDefSub: boolean;
  hasSpacerSub: boolean;
}

export type QuickMatchQueueKey =
  | 'open-auction'
  | 'blind-clue'
  | 'open-auction-pro'
  | 'blind-clue-pro';

export interface LineupScoutingTrait {
  label: string;
  value: string;
  detail?: string;
  tone: 'good' | 'neutral' | 'warn';
}

export interface LineupScoutingReport {
  verdict: string;
  traits: LineupScoutingTrait[];
  strengths: string[];
  watchouts: string[];
  recommendedPlan: {
    id: GameplanId;
    label: string;
    reason: string;
  };
}

export interface TeamMetrics {
  teamOvr: number;
  starterOvr: number;
  benchOvr: number;
  benchBonus: number;
  totalPenalty: number;
  oopCount: number;
  offense: number;
  defense: number;
  playmaking: number;
  rebounding: number;
  clutch: number;
  chemistry: number;
  hasBench: boolean;
  synergy?: TeamSynergy;
  benchSynergy?: BenchSynergy;
  scouting?: LineupScoutingReport;
}

export interface ManagerState {
  id: string;
  name: string;
  isBot: boolean;
  botPersonality: string | null;
  isHostOnly: boolean;
  isChallengeTeam?: boolean;
  isYou: boolean;
  isHostSeat: boolean;
  connected: boolean;
  budget: number;
  maxLegalBid: number;
  openSlots: number;
  passedCurrent: boolean;
  autoPassStatus?: 'auto-passed' | 'waiting-free' | null;
  wildcardUsed: boolean;
  powerUpUsed: boolean;
  frozenUntil: number;
  hasSubmittedSealed: boolean;
  hasLockedCap: boolean;
  prepReady?: boolean;
  gameplan?: GameplanId;
  roles?: TeamRoles | null;
  closingSlots?: number[];
  roster: RosterSlot[];
  metrics: TeamMetrics | null;
}

export interface RoomSettings {
  mode: DraftMode;
  rosterSize: RosterSize;
  positionMode: PositionMode;
  poolPreset: PoolPreset;
  startingBudget: number;
  budgetRule: BudgetRule;
  shotClockSeconds: number;
  oopPenaltyEnabled: boolean;
  minutesAllocationEnabled: boolean;
  injuriesEnabled: boolean;
  allowForceDump: boolean;
  powerUpsEnabled: boolean;
  packageDealsEnabled: boolean;
  salaryCapExclusive?: boolean;
  pureBallKnowledge?: boolean;
  seasonVariantsEnabled?: boolean;
  showRatings: boolean;
  showStats: boolean;
  seriesLength: SeriesLength;
  blindRevealTiming: BlindRevealTiming;
  hostMode: HostMode;
  allowSealedTableTalk?: boolean;
  allowSpectatorChat?: boolean;
  leagueCode?: string;
}

export interface BidEvent {
  id: string;
  managerId: string;
  managerName: string;
  amount: number;
  intent?: 'take' | 'force';
  targetName?: string | null;
  ts: number;
}

export interface SealedResultEntry {
  managerId: string;
  managerName: string;
  amount: number | null;
  openSlots: number;
  budget: number;
}

export interface AuctionState {
  status:
    | 'awaiting-host'
    | 'open'
    | 'sold'
    | 'leftover-deal'
    | 'sealed-open'
    | 'sealed-revealed'
    | 'team-spinning'
    | 'team-picking';
  roundNumber: number;
  phaseLabel: string;
  timeLeft: number;
  maxTime: number;
  highBid: number;
  highBidderId: string | null;
  highBidderName: string | null;
  activeTurnManagerId?: string | null;
  activeTurnManagerName?: string | null;
  bidIntent: 'take' | 'force';
  forceTargetId: string | null;
  forceTargetName: string | null;
  forceBailoutCost?: number;
  bidsHistory: BidEvent[];
  cluesShown: number;
  player: PublicPlayer | null;
  isPackageDeal?: boolean;
  packagePlayers?: PublicPlayer[];
  sealedRevealed: boolean;
  sealedResults: SealedResultEntry[] | null;
  leftoverRemaining?: number;
  spunTeam?: SnakeTeam | null;
  spunClassYear?: number | null;
  teamPlayers?: PublicPlayer[];
  spinNonce?: number;
  pickerId?: string | null;
  pickerName?: string | null;
  pickPrice?: number;
  pickForcedByName?: string | null;
  uncontestedAcceptorId?: string | null;
  mySealedBid: number | null;
  remainingPlayersCount: number;
  poolSummary?: {
    lotsLeft: number;
    starsLeft: number | null;
    centersLeft: number;
    guardsLeft: number;
    wingsLeft: number;
  } | null;
}

export interface SalaryCapTier {
  cost: number;
  label: string;
  players: (PublicPlayer & { capCost: number })[];
}

export interface SalaryCapState {
  cap: number;
  tiers: SalaryCapTier[];
  timeLeft: number;
  maxTime: number;
  status: 'building' | 'done';
  myPicks: string[];
  exclusive?: boolean;
  pickIndex?: number;
  totalPicks?: number;
  currentTurn?: SnakeTurn | null;
  nextTurns?: SnakeTurn[];
  claimedBy?: Record<string, { managerId: string; managerName: string; cost: number }>;
}

export interface SessionLeaderEntry {
  name: string;
  titles: number;
  draftsPlayed: number;
  totalVotes: number;
  bestTeamOvr: number;
}

export interface DeepCutDuelPrompt {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  badge: string;
}

export interface DeepCutDuelRoundEntry {
  managerId: string;
  managerName: string;
  isBot: boolean;
  valid: boolean;
  reason: string | null;
  player: PublicPlayer | null;
  autocorrected?: boolean;
  duplicatePick?: boolean;
  points: number;
  multiplier: number;
  pickPct: number;
  rarityTier: string;
  rarityTone: string;
  promptTitle?: string;
  roundIdx?: number;
}

export interface DeepCutDuelPlayer {
  id: string;
  name: string;
  isBot: boolean;
  isYou: boolean;
  totalPoints: number;
  hits: number;
  totalMultiplier: number;
  comboOddsText: string;
  locked: boolean;
  triesLeft: number;
  myRoundResult: DeepCutDuelRoundEntry | null;
  history: DeepCutDuelRoundEntry[];
}

export interface DeepCutDuelReveal {
  roundIdx: number;
  prompt: DeepCutDuelPrompt;
  entries: DeepCutDuelRoundEntry[];
  bestDeepCut: {
    id: string;
    name: string;
    team: string;
    pos: string;
    years?: string;
    statSummary?: string;
    rarityTier?: string;
    points: number;
    multiplier: number;
    pickPct: number;
  } | null;
}

export interface DeepCutDuelStanding {
  rank: number;
  managerId: string;
  name: string;
  isBot: boolean;
  totalPoints: number;
  hits: number;
  totalMultiplier: number;
  comboOddsText: string;
  history: DeepCutDuelRoundEntry[];
}

export interface DeepCutDuelState {
  status: 'playing' | 'round-reveal' | 'finished';
  roundIdx: number;
  totalRounds: number;
  timeLeft: number;
  maxTime: number;
  currentPrompt: DeepCutDuelPrompt | null;
  players: DeepCutDuelPlayer[];
  lastRoundReveal: DeepCutDuelReveal | null;
  standings: DeepCutDuelStanding[];
  winnerId?: string | null;
  roundRarestAnswers?: ({
    id: string;
    name: string;
    team: string;
    pos: string;
    years?: string;
    statSummary?: string;
    rarityTier?: string;
    points: number;
    multiplier: number;
    pickPct: number;
  } | null)[];
}

import type { ShowdownCursor } from '../shared/spoilerCursor.js';

export type { ShowdownCursor };

export interface ChatPolicy {
  canChat: boolean;
  canReact: boolean;
  reason: string | null;
}

export interface ReactionEvent {
  id: string;
  emoji: string;
  senderName: string;
  x: number;
  phase?: RoomPhase;
  matchId?: string | null;
  cursor?: ShowdownCursor | null;
  isSpectator?: boolean;
}

export interface SnakeTurn {
  round: number;
  managerId: string;
  managerName: string;
}

export interface SnakeTeam {
  code: string;
  name: string;
  color: string;
  accent: string;
}

export interface SnakeState {
  pickIndex: number;
  totalPicks: number;
  currentTurn: SnakeTurn | null;
  nextTurns: SnakeTurn[];
  currentTeam: SnakeTeam | null;
  spinning: boolean;
  spinNonce: number;
  status: 'awaiting-spin' | 'awaiting-pick';
  availablePlayers: PublicPlayer[];
}

export interface FeedItem {
  id: string;
  text: string;
  tone: 'neutral' | 'emerald' | 'gold' | 'red' | 'blue' | 'amber';
  ts: number;
}

export interface RoomChatMessage {
  id: string;
  senderName: string;
  text: string;
  isBot?: boolean;
  isSpectator?: boolean;
  isYou?: boolean;
  cursor?: ShowdownCursor | null;
  ts: number;
}

export interface LastSoldBanner {
  id: string;
  managerId: string;
  managerName: string;
  pricePaid: number;
  source: string;
  forcedByName?: string | null;
  isHidden: boolean;
  player: PublicPlayer;
}

export interface RevealEntry {
  id: string;
  managerId: string;
  managerName: string;
  slotType: string;
  pricePaid: number;
  forcedByName?: string | null;
  forcedCost?: number;
  clueShown: string;
  player: PublicPlayer;
  grade: { tag: string; tone: 'emerald' | 'red' | 'amber' | 'blue' | 'slate'; score: number };
}

export interface AwardItem {
  id: string;
  title: string;
  managerId: string;
  managerName: string;
  playerName: string;
  detail: string;
  tone: 'emerald' | 'red' | 'amber' | 'blue';
}

export interface PlayEvent {
  id: string;
  quarter: string;
  clock: string;
  teamId: string;
  teamName: string;
  playerId?: string;
  playerName: string;
  playerNbaId: number | null;
  teamColor: string;
  jersey: string;
  type: 'three' | 'dunk' | 'midrange' | 'free-throw' | 'stop' | 'bench-spark' | 'clutch' | 'injury' | 'foul' | 'buzzer';
  points: number;
  shotKind?: '3pt' | '2pt' | 'ft2' | 'ft1' | null;
  fgDelta?: number;
  fgaDelta?: number;
  tpDelta?: number;
  tpaDelta?: number;
  stlDelta?: number;
  blkDelta?: number;
  assistPlayerId?: string | null;
  assistPlayerName?: string | null;
  boxDeltas?: {
    side: 'A' | 'B';
    playerId: string;
    reb?: number;
    stl?: number;
    blk?: number;
    ast?: number;
    fga?: number;
    tpa?: number;
  }[];
  text: string;
  scoreA: number;
  scoreB: number;
}

export interface GameMvp {
  name: string;
  teamName: string;
  pts: number;
  reb: number;
  ast: number;
}

export interface InjuryEvent {
  id: string;
  game: number;
  teamId: string;
  teamName: string;
  playerId: string;
  playerName: string;
  nbaId: number | null;
  teamColor: string;
  jersey: string;
  quarter: string;
  bodyPart: string;
  outGames: number;
  statusText: string;
}

export interface BoxScoreRow {
  playerId: string;
  name: string;
  nbaId: number | null;
  teamColor: string;
  jersey: string;
  slotType: string;
  isBench: boolean;
  injured?: boolean;
  injuryNote?: string | null;
  min?: number;
  pts: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  fgm: number;
  fga: number;
  tpm: number;
  tpa: number;
}

export interface SimGame {
  game: number;
  scoreA: number;
  scoreB: number;
  winnerId: string;
  overtime: boolean;
  note: string;
  plays?: PlayEvent[];
  gameMvp?: GameMvp | null;
  boxScoreA?: BoxScoreRow[];
  boxScoreB?: BoxScoreRow[];
  injuries?: InjuryEvent[];
  matchupEdges?: string[];
  teamAId?: string;
  teamAName?: string;
  teamBId?: string;
  teamBName?: string;
}

export interface SimMvp {
  playerId: string;
  name: string;
  nbaId: number | null;
  teamColor: string;
  jersey: string;
  statLine: string;
}

export interface SimSeries {
  type: 'series';
  bestOf?: SeriesLength;
  formatLabel?: string;
  teamA: { id: string; name: string; ovr: number };
  teamB: { id: string; name: string; ovr: number };
  winsA: number;
  winsB: number;
  winnerId: string;
  winnerName: string;
  loserName: string;
  seriesScore: string;
  games: SimGame[];
  matchupEdges?: string[];
  takeaways?: string[];
  mvp: SimMvp | null;
}

export interface SimulationResult {
  format: 'single-game' | 'best-of-3' | 'best-of-5' | 'best-of-7' | 'tournament';
  seriesLength: SeriesLength;
  formatLabel: string;
  injuriesEnabled?: boolean;
  injuries?: InjuryEvent[];
  championId: string;
  championName: string;
  mvp: SimMvp | null;
  series: SimSeries;
  matchups?: SimGame[];
  standings: {
    id: string;
    name: string;
    wins: number;
    losses: number;
    ovr: number;
    pointsFor: number;
    pointsAgainst?: number;
  }[];
  awards: AwardItem[];
  simulatedAt: number;
}

export interface CatalogItem {
  id: string;
  name: string;
  primaryPos: string;
  team: string;
  ovr?: number;
  tier?: string;
  clue: string;
}

export interface SeasonPlayback {
  over: boolean;
  games: {
    teamAId: string;
    teamAName: string;
    teamBId: string;
    teamBName: string;
    scoreA?: number;
    scoreB?: number;
    winnerId?: string;
    overtime?: boolean;
    top?: { name: string; pts: number; reb: number; ast: number } | null;
  }[];
  standings: { id: string; name: string; wins: number; losses: number; pointDiff: number }[];
  finalists:
    | {
        id: string;
        leader: {
          playerId: string;
          name: string;
          nbaId?: number | null;
          teamColor?: string;
          jersey?: string;
          pts: number;
          reb: number;
          ast: number;
        } | null;
      }[]
    | null;
  waitingOn: string[];
  voters: { id: string; name: string }[];
  canContinue: boolean;
  continueRequested: boolean;
}

export interface ShowdownPlayback {
  stage: 'season' | 'standings' | 'tip' | 'coach' | 'final';
  /** Only while a 3+ team regular season is on screen. */
  season?: SeasonPlayback;
  matchId: string;
  completed: number;
  bestOf: number;
  timeLeft: number;
  teamA: { id: string; name: string };
  teamB: { id: string; name: string };
  winsA: number;
  winsB: number;
  opening: PlayEvent[];
  highlights: { play: PlayEvent; label: string; context: string }[];
  decisivePlay?: ShowdownPlayback['highlights'][number] | null;
  canSkip?: boolean;
  skipRequested?: boolean;
  canSkipAll?: boolean;
  skipAllRequested?: boolean;
  playedGames?: {
    game: number;
    scoreA: number;
    scoreB: number;
    winnerId: string;
    overtime: boolean;
  }[];
  quarterScores?: {
    labels: string[];
    a: number[];
    b: number[];
  } | null;
  livePlays?: PlayEvent[];
  liveBoxScore?: {
    teamA: BoxScoreRow[];
    teamB: BoxScoreRow[];
  } | null;
  runInfo?: {
    teamId: string;
    teamName: string;
    text: string;
  } | null;
  leadersA?: { name: string; pts: number }[];
  leadersB?: { name: string; pts: number }[];
  awards?: AwardItem[] | null;
  lastGame: Pick<SimGame, 'game' | 'scoreA' | 'scoreB' | 'overtime' | 'gameMvp'> | null;
  qualifying: SimulationResult['standings'] | null;
  lockedTeams: string[];
  currentPlayIdx?: number;
}

export interface RoomState {
  code: string;
  publicUrl?: string | null;
  playStyle: PlayStyle;
  isHost: boolean;
  isCustomHostViewer: boolean;
  hostName: string;
  phase: RoomPhase;
  clockPaused?: boolean;
  settings: RoomSettings;
  roundNumber: number;
  managers: ManagerState[];
  spectatorsCount: number;
  auction: AuctionState | null;
  snake: SnakeState | null;
  salaryCap: SalaryCapState | null;
  deepCut?: DeepCutDuelState | null;
  sessionLeaderboard: SessionLeaderEntry[];
  leagueStandings?: LeagueStandingEntry[];
  showdownPlayback?: ShowdownPlayback | null;
  challenge?: { id: string; senderName: string; save: 'pending' | 'saved' | 'failed' | null } | null;
  leagueSave?: 'pending' | 'saved' | 'failed' | null;
  leagueReceipts?: {
    matchId: string;
    leagueCode: string;
    status: 'pending' | 'saved' | 'failed';
    createdAt: number;
    retryScheduled: boolean;
  }[];
  rematchVotes?: string[];
  rematch?: {
    matchId: string | null;
    canAct: boolean;
    accepted: boolean;
    waiting: { id: string; name: string; connected: boolean }[];
    expiresSeats: boolean;
  } | null;
  pendingTrades?: PendingTrade[];
  prepTimeLeft?: number | null;
  feed: FeedItem[];
  chat?: RoomChatMessage[];
  chatPolicy?: ChatPolicy;
  hiddenLaterChatCount?: number;
  lastSoldBanner: LastSoldBanner | null;
  revealRemaining: number;
  currentReveal: RevealEntry | null;
  revealedHistory: RevealEntry[];
  simulation: SimulationResult | null;
  voteCounts: Record<string, number>;
  totalVotes: number;
  awards: AwardItem[];
  draftReview?: DraftReview | null;
  poolCounts?: Record<PoolPreset, number>;
  availableCatalog?: CatalogItem[];
}

export interface DraftReviewPick {
  alternative?: string | null;
  managerId: string;
  managerName: string;
  slotType: string;
  playerId: string;
  playerName: string;
  nbaId?: number | null;
  team: string;
  teamColor: string;
  secondaryColor: string;
  jersey: string;
  pos: string;
  ovr: number;
  tier: string;
  pricePaid: number;
  expectedPrice: number;
  diff: number;
  source: string;
  forcedByName?: string | null;
  tag: string;
  tone: 'emerald' | 'red' | 'amber' | 'blue' | 'slate';
}

export interface DraftReviewManager {
  managerId: string;
  managerName: string;
  isBot: boolean;
  spent: number;
  expectedTotal: number;
  netValue: number;
  avgOvr: number;
  stealCount: number;
  overpayCount: number;
  grade: string;
  gradeTone: 'emerald' | 'blue' | 'amber' | 'red';
  picks: DraftReviewPick[];
}

export interface DraftReview {
  usesPriceLadder?: boolean;
  managers: DraftReviewManager[];
  bestSteal: DraftReviewPick | null;
  worstOverpay: DraftReviewPick | null;
}

export const MODE_META: Record<
  DraftMode,
  { title: string; short: string; badge: string; desc: string; inspiration: string; accent: string }
> = {
  'blind-clue': {
    title: 'Blind Clue Auction',
    short: 'Blind Clue',
    badge: 'Blind',
    desc: 'Bid on players using wordplay clues. Identities stay hidden until the reveal.',
    inspiration: 'Clue-based bidding',
    accent: 'border-[#D6D3CB] bg-[#FFFFFF] hover:border-[#141413] hover:bg-[#F7F6F2]',
  },
  'open-auction': {
    title: 'Open Auction Draft',
    short: 'Open Auction',
    badge: 'Auction',
    desc: 'Face-up live bidding with a shared cash budget and optional opponent dumps.',
    inspiration: 'Live face-up bidding',
    accent: 'border-[#D6D3CB] bg-[#FFFFFF] hover:border-[#141413] hover:bg-[#F7F6F2]',
  },
  'team-auction': {
    title: 'Team Spin Auction',
    short: 'Team Auction',
    badge: 'Wheel',
    desc: 'Spins a random franchise each round. Bid for rights to draft from that team.',
    inspiration: 'Team wheel + bidding',
    accent: 'border-[#D6D3CB] bg-[#FFFFFF] hover:border-[#141413] hover:bg-[#F7F6F2]',
  },
  'draft-class-auction': {
    title: 'Draft Class Auction',
    short: 'Draft Class',
    badge: 'Wheel',
    desc: 'Spins a draft year each round. Bid for rights to pick from that class.',
    inspiration: 'Draft year + bidding',
    accent: 'border-[#D6D3CB] bg-[#FFFFFF] hover:border-[#141413] hover:bg-[#F7F6F2]',
  },
  'mystery-stats': {
    title: 'Mystery Stat Sheet',
    short: 'Stat Blind',
    badge: 'Stats',
    desc: 'Names redacted. Bid off career PPG, RPG, APG, rings, draft year, and height.',
    inspiration: 'Career stats only',
    accent: 'border-[#D6D3CB] bg-[#FFFFFF] hover:border-[#141413] hover:bg-[#F7F6F2]',
  },
  'sealed-bid': {
    title: 'Secret Sealed-Bid',
    short: 'Sealed Bid',
    badge: 'Auction',
    desc: 'Everyone submits one hidden bid at once. Highest offer takes the player.',
    inspiration: 'Simultaneous bids',
    accent: 'border-[#D6D3CB] bg-[#FFFFFF] hover:border-[#141413] hover:bg-[#F7F6F2]',
  },
  'salary-cap': {
    title: 'Salary Cap Board',
    short: 'Salary Cap',
    badge: 'Cap',
    desc: 'Build a 5–7 man squad from $5 to $1 rows under the salary cap.',
    inspiration: 'Tiered board',
    accent: 'border-[#D6D3CB] bg-[#FFFFFF] hover:border-[#141413] hover:bg-[#F7F6F2]',
  },
  'random-team-snake': {
    title: 'Random Team Snake',
    short: 'Team Wheel',
    badge: 'Wheel',
    desc: 'Spin a team on your clock and draft from it. Snake order with one re-spin.',
    inspiration: 'Snake order',
    accent: 'border-[#D6D3CB] bg-[#FFFFFF] hover:border-[#141413] hover:bg-[#F7F6F2]',
  },
  'deep-cut-duel': {
    title: 'Shotclock Duel',
    short: 'Shotclock Duel',
    badge: 'Trivia',
    desc: 'Race 2–6 players on 7 prompts. Rarer picks score higher.',
    inspiration: 'NBA history',
    accent: 'border-[#D6D3CB] bg-[#FFFFFF] hover:border-[#141413] hover:bg-[#F7F6F2]',
  },
};

export const POOL_LABELS: Record<PoolPreset, { label: string; desc: string }> = {
  'all-time': { label: 'All-Time Mix', desc: 'Legends, 2000s, 2010s, current stars & traps' },
  'current': { label: 'Current NBA', desc: '2026–27 active stars, teams & live season stats' },
  'legends-90s': { label: '80s/90s Legends', desc: 'MJ, Magic, Bird, Hakeem, Shaq, Kobe & icons' },
  '2000s': { label: '2000s Era', desc: 'Kobe, Duncan, AI, T-Mac, Wade, Melo & more' },
  '2010s': { label: '2010s Era', desc: 'Prime LeBron, Steph, KD, Kawhi, Harden, Russ' },
  'chaos': { label: 'Chaos Trap Pool', desc: 'Superstars mixed with MAX trap picks!' },
  'international': { label: 'International', desc: 'Jokic, Luka, Giannis, Wemby, Dirk, Hakeem & more' },
  'all-defense': { label: 'All-Defense', desc: 'Elite clampers, rim protectors & DPOYs' },
  'snipers': { label: '3-Point Snipers', desc: 'Deadeye shooters & spacing superstars' },
  'dunkers': { label: 'High-Flyers', desc: 'Dunk contest legends & rim-rockers' },
};
