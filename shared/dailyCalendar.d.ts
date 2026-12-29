export function getTodayDateKey(date?: Date): string;
export function getDailyChallengeNumber(dateKey?: string): number;
export function daysBetween(first: string, second: string): number;
export function nextDailyStreak(streak: number, previous: string, today: string): number;
export function getEasternGraceDate(date?: Date): string;
export function nextEasternMidnight(date?: Date): number;
