import type { Round } from '../components/dynasty/types';

export const DYNASTY_BAND_LABELS = ['R1', 'R2', 'R3', 'Finals', '1 Ring', '2+ Rings'] as const;

export function ordinal(n: number): string {
  const m = Math.abs(n) % 100;
  if (m >= 11 && m <= 13) return `${n}th`;
  const last = Math.abs(n) % 10;
  return `${n}${last === 1 ? 'st' : last === 2 ? 'nd' : last === 3 ? 'rd' : 'th'}`;
}

export function buildDynastyShareRounds(roundResults: Pick<Round, 'round' | 'wins' | 'losses'>[]): string[] {
  const opening = roundResults
    .filter((r) => r.round <= 4)
    .map((r) => `R${r.round} ${r.wins}–${r.losses}`);
  const defenseRounds = roundResults.filter((r) => r.round > 4);
  if (defenseRounds.length > 0) {
    const defWins = defenseRounds.reduce((sum, r) => sum + (Number(r.wins) || 0), 0);
    const defLosses = defenseRounds.reduce((sum, r) => sum + (Number(r.losses) || 0), 0);
    opening.push(`Defense ${defWins}–${defLosses}`);
  }
  return opening;
}

export function buildDynastyShareText({
  stamp,
  archetype,
  rule,
  signature,
  rounds,
  record,
  cap,
  style,
  percentile,
  draftIq,
  rings,
  source,
  shareLink,
}: {
  stamp: string;
  archetype: string;
  rule: string;
  signature: string;
  rounds: string[];
  record: string;
  cap: string;
  style: string;
  percentile: number | null;
  draftIq: number | null;
  rings: number;
  source: string;
  shareLink: string;
}): string {
  return [
    `HOOPDUEL · $15 DYNASTY · ${stamp}`,
    `${archetype} · ${rule}`,
    `${rings} ${rings === 1 ? 'ring' : 'rings'} · ${record} overall`,
    rounds.join('  /  '),
    cap && `${cap} · ${style}`,
    signature && `Finals · ${signature}`,
    percentile != null && draftIq != null
      ? `${ordinal(percentile)} percentile (${source}) · Draft IQ ${draftIq}/100`
      : '',
    shareLink,
  ]
    .filter(Boolean)
    .join('\n');
}
