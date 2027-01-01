export const TIMEOUT_START: number;
export const TIMEOUT_MAX: number;
export const TIMEOUT_THRESHOLD: number;
export const PLAY_IN_MIN_STREAK: number;

export interface DailyActivityRow {
  dateKey?: string;
  date_key?: string;
  didFinal24?: boolean;
  did_final24?: boolean;
  final24?: boolean;
  didDynasty?: boolean;
  did_dynasty?: boolean;
  dynasty?: boolean;
  didLiveDraft?: boolean;
  did_live_draft?: boolean;
  liveDraft?: boolean;
}

export interface UnifiedStreakPlayIn {
  armed: boolean;
  redeemed: boolean;
  eligibleThisMonth: boolean;
  droppedStreak: number;
  targetDate: string | null;
  final24Done: boolean;
  dynastyDone: boolean;
}

export interface UnifiedStreakTodayStatus {
  final24: boolean;
  dynasty: boolean;
  liveDraft: boolean;
  dailyDouble: boolean;
}

export interface UnifiedStreak {
  currentStreak: number;
  maxStreak: number;
  totalActiveDays: number;
  monthlyActiveDays: number;
  timeoutsAvailable: number;
  timeoutProgress: number;
  timeoutThreshold: number;
  playIn: UnifiedStreakPlayIn;
  todayStatus: UnifiedStreakTodayStatus;
}

export function addDays(dateKey: string, deltaDays: number): string;
export function isDynastyR1Won(attemptState: unknown): boolean;
export function computeUnifiedStreak(
  activityRows?: DailyActivityRow[],
  options?: { todayDate?: string; graceDate?: string; now?: Date }
): UnifiedStreak;
