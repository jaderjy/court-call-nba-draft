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

export type RosterSize = 5 | 7;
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
export type RoomPhase = 'lobby' | 'drafting' | 'revealing' | 'showdown';

export interface PlayerStats {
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
  fit?: SlotFit | null;
  pick: RosterPick | null;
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
}

export interface ManagerState {
  id: string;
  name: string;
  isBot: boolean;
  botPersonality: string | null;
  isHostOnly: boolean;
  isYou: boolean;
  isHostSeat: boolean;
  connected: boolean;
  budget: number;
  maxLegalBid: number;
  openSlots: number;
  passedCurrent: boolean;
  wildcardUsed: boolean;
  powerUpUsed: boolean;
  frozenUntil: number;
  hasSubmittedSealed: boolean;
  hasLockedCap: boolean;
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
  allowForceDump: boolean;
  powerUpsEnabled: boolean;
  packageDealsEnabled: boolean;
  showRatings: boolean;
  seriesLength: SeriesLength;
  blindRevealTiming: BlindRevealTiming;
  hostMode: HostMode;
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
  amount: number;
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
  bidIntent: 'take' | 'force';
  forceTargetId: string | null;
  forceTargetName: string | null;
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
  mySealedBid: number | null;
  remainingPlayersCount: number;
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
}

export interface ReactionEvent {
  id: string;
  emoji: string;
  senderName: string;
  x: number;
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
  playerName: string;
  playerNbaId: number | null;
  teamColor: string;
  jersey: string;
  type: 'three' | 'dunk' | 'midrange' | 'bench-spark' | 'clutch' | 'buzzer';
  points: number;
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

export interface BoxScoreRow {
  playerId: string;
  name: string;
  nbaId: number | null;
  teamColor: string;
  jersey: string;
  slotType: string;
  isBench: boolean;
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
  mvp: SimMvp | null;
}

export interface SimulationResult {
  format: 'single-game' | 'best-of-3' | 'best-of-5' | 'best-of-7' | 'tournament';
  seriesLength: SeriesLength;
  formatLabel: string;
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

export interface RoomState {
  code: string;
  publicUrl?: string | null;
  playStyle: PlayStyle;
  isHost: boolean;
  isCustomHostViewer: boolean;
  hostName: string;
  phase: RoomPhase;
  settings: RoomSettings;
  roundNumber: number;
  managers: ManagerState[];
  spectatorsCount: number;
  auction: AuctionState | null;
  snake: SnakeState | null;
  salaryCap: SalaryCapState | null;
  deepCut?: DeepCutDuelState | null;
  sessionLeaderboard: SessionLeaderEntry[];
  feed: FeedItem[];
  lastSoldBanner: LastSoldBanner | null;
  revealRemaining: number;
  currentReveal: RevealEntry | null;
  revealedHistory: RevealEntry[];
  simulation: SimulationResult | null;
  voteCounts: Record<string, number>;
  totalVotes: number;
  awards: AwardItem[];
  availableCatalog?: CatalogItem[];
}

export const MODE_META: Record<
  DraftMode,
  { title: string; short: string; badge: string; desc: string; inspiration: string; accent: string }
> = {
  'blind-clue': {
    title: 'Blind Clue Auction',
    short: 'Blind Clue',
    badge: 'FAN FAVORITE',
    desc: 'Bid blind on mystery NBA players from cryptic wordplay clues. Dramatic Grand Reveal at the end!',
    inspiration: 'Cryptic Clues • Grand Reveal',
    accent: 'from-amber-500/20 to-orange-600/10 border-amber-500/40',
  },
  'open-auction': {
    title: 'Open Auction Draft',
    short: 'Open Auction',
    badge: 'CLASSIC',
    desc: 'Stars & role players hit the block face-up. Manage your $20 budget carefully in live bidding wars.',
    inspiration: 'Live Bidding • Face-Up Stars',
    accent: 'from-emerald-500/20 to-teal-600/10 border-emerald-500/40',
  },
  'team-auction': {
    title: 'Team Spin Auction',
    short: 'Team Auction',
    badge: 'POPULAR',
    desc: 'Spins a random NBA franchise each round — bid for the rights to draft any available player from that team!',
    inspiration: 'Team Wheel • Rights Auction',
    accent: 'from-orange-500/20 to-amber-600/10 border-orange-500/40',
  },
  'draft-class-auction': {
    title: 'Draft Class Auction',
    short: 'Draft Class',
    badge: 'NEW MODE',
    desc: 'Spins an iconic NBA Draft Year (2003, 1996, 2018…) — bid for rights to draft from that class!',
    inspiration: 'Draft Year Wheel • Bidding',
    accent: 'from-cyan-500/20 to-blue-600/10 border-cyan-500/40',
  },
  'mystery-stats': {
    title: 'Mystery Stat Sheet',
    short: 'Stat Blind',
    badge: 'BIG BRAIN',
    desc: 'Name redacted — bid purely off career PPG, RPG, APG, rings, draft year, and height.',
    inspiration: 'Hidden Names • Pure Stats',
    accent: 'from-sky-500/20 to-indigo-600/10 border-sky-500/40',
  },
  'sealed-bid': {
    title: 'Secret Sealed-Bid',
    short: 'Sealed Bid',
    badge: 'MIND GAMES',
    desc: 'Everyone locks in one hidden bid simultaneously. Bids reveal together — highest offer steals them.',
    inspiration: 'Hidden Offers • Bluffing',
    accent: 'from-violet-500/20 to-purple-600/10 border-violet-500/40',
  },
  'salary-cap': {
    title: '$15 Salary Cap',
    short: 'Salary Cap',
    badge: 'NEW MODE',
    desc: 'Build a secret squad from $5 / $4 / $3 / $2 / $1 price tiers without going over the cap!',
    inspiration: 'Tiered Board • Simultaneous Reveal',
    accent: 'from-lime-500/20 to-emerald-600/10 border-lime-500/40',
  },
  'random-team-snake': {
    title: 'Random Team Snake',
    short: 'Team Wheel',
    badge: 'WHEEL DRAFT',
    desc: 'Spin the NBA franchise wheel each turn and draft from that team. Includes 1 Wildcard re-spin!',
    inspiration: 'Franchise Wheel • Snake Order',
    accent: 'from-rose-500/20 to-pink-600/10 border-rose-500/40',
  },
  'deep-cut-duel': {
    title: 'Deep Cut Duel (Live)',
    short: 'Deep Cut Duel',
    badge: 'LIVE 1v1',
    desc: 'Race 2–6 players on the exact same 7 trivia prompts! Pure recall, secret lock-in & deeper cuts win.',
    inspiration: '5,200+ Players • Pure Recall',
    accent: 'from-violet-500/25 to-fuchsia-600/15 border-violet-500/45',
  },
};

export const POOL_LABELS: Record<PoolPreset, { label: string; desc: string }> = {
  'all-time': { label: 'All-Time Mix', desc: 'Legends, 2000s, 2010s, current stars & traps' },
  'current': { label: 'Current NBA', desc: 'Active stars, rising youth & modern role players' },
  'legends-90s': { label: '80s/90s Legends', desc: 'MJ, Magic, Bird, Hakeem, Shaq, Kobe & icons' },
  '2000s': { label: '2000s Era', desc: 'Kobe, Duncan, AI, T-Mac, Wade, Melo & more' },
  '2010s': { label: '2010s Era', desc: 'Prime LeBron, Steph, KD, Kawhi, Harden, Russ' },
  'chaos': { label: 'Chaos Trap Pool', desc: 'Superstars mixed with MAX trap picks!' },
  'international': { label: 'International', desc: 'Jokic, Luka, Giannis, Wemby, Dirk, Hakeem & more' },
  'all-defense': { label: 'All-Defense', desc: 'Elite clampers, rim protectors & DPOYs' },
  'snipers': { label: '3-Point Snipers', desc: 'Deadeye shooters & spacing superstars' },
  'dunkers': { label: 'High-Flyers', desc: 'Dunk contest legends & rim-rockers' },
};
