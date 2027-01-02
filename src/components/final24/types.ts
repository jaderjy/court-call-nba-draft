export type Final24DraftCoverage = 'drop' | 'switch' | 'blitz';
export type Final24DraftCall = 'three' | 'two';
export type Final24DraftStage =
  | 'round1'
  | 'round2'
  | 'round3'
  | 'setup1'
  | 'review'
  | 'second'
  | 'pack'
  | 'setup2'
  | 'done';

export interface Final24DraftCard {
  id: string;
  name: string;
  position: string;
  height: string;
  season: string;
}

export interface Final24DraftDefense {
  id: string;
  name: string;
  fullName: string;
  coverage: Final24DraftCoverage;
  players: string[];
  positions?: string[];
  heights?: string[];
}

export interface Final24DraftReview {
  score: number;
  beats: number;
  histogram: number[];
  shooterId: string;
  call: Final24DraftCall;
  callName: string;
}

export type Final24DraftGrade = 'High' | 'Some' | 'Low';

export interface Final24DraftCardGrades {
  shooting: Final24DraftGrade;
  playmaking: Final24DraftGrade;
  defense: Final24DraftGrade;
}

export interface Final24DraftCardStats {
  ppg?: number;
  apg?: number;
  rpg?: number;
  threePct?: number | null;
}

export interface Final24DraftSeenCard extends Final24DraftCard {
  source: 'locked' | 'round1' | 'round2' | 'round3' | 'pack';
  picked: boolean;
  dropped: boolean;
  grades: Final24DraftCardGrades;
  stats: Final24DraftCardStats;
}

export interface Final24DraftPlaySummary {
  attempt: number;
  score: number;
  beats: number;
  call: Final24DraftCall;
  callName: string;
  shooterId: string;
  shooterName: string;
  picks: string[];
}

export interface Final24DraftReason {
  kind: 'call' | 'shooter' | 'part';
  part?: 'shooter' | 'setUp' | 'screen' | 'spacing' | 'overtime';
  helped?: boolean;
  setUpId?: string;
  setUpName?: string;
  shooterId?: string;
  shooterName?: string;
  screenerId?: string | null;
  screenerName?: string | null;
}

export interface Final24DraftFinal {
  score: number;
  beats: number;
  triesUsed: number;
  histogram: number[];
  call: Final24DraftCall;
  callName: string;
  shooterId: string;
  shooterName: string;
  five: Final24DraftCard[];
  givenUpScore: number | null;
  plays: Final24DraftPlaySummary[];
  parts: Record<string, number>;
  averages: Record<string, number>;
  reason: Final24DraftReason;
  bestPlay: {
    five: Final24DraftCard[];
    picks: Final24DraftCard[];
    shooterId: string;
    shooterName: string;
    call: Final24DraftCall;
    callName: string;
  };
  cardsSeen: Final24DraftSeenCard[];
}

export interface Final24DraftRunView {
  version: 'f24-draft-v1';
  dateKey: string | null;
  challengeNumber: number | null;
  defense: Final24DraftDefense;
  locked: Final24DraftCard[];
  stage: Final24DraftStage;
  status: 'active' | 'complete';
  picks: Final24DraftCard[];
  gaveUp: boolean;
  droppedId: string | null;
  tookId: string | null;
  revision: number;
  calls: {
    three: string;
    two: string;
  };
  round?: 1 | 2 | 3;
  options?: Final24DraftCard[];
  review?: Final24DraftReview;
  firstChoice?: {
    shooterId: string;
    call: Final24DraftCall;
  };
  pack?: Final24DraftCard[];
  droppedCard?: Final24DraftCard | null;
  tookCard?: Final24DraftCard | null;
  final?: Final24DraftFinal;
}

export interface Final24DraftDailyResponse {
  ok: boolean;
  version?: string;
  dateKey: string;
  run?: Final24DraftRunView;
  started?: boolean;
  streak?: unknown;
  error?: string;
}

export interface Final24RouteProps {
  initialPractice?: boolean;
  onSyncSearch?: (search: string) => void;
  onBackHome?: () => void;
  onOpenDynasty?: () => void;
  onNavigatePath?: (path: string) => void;
}

export const COVERAGE_NOTES: Record<Final24DraftCoverage, { label: string; note: string }> = {
  drop: { label: 'Drop', note: 'the big stays at the rim' },
  switch: { label: 'Switch', note: 'they swap every screen' },
  blitz: { label: 'Blitz', note: 'two trap the ball' },
};
