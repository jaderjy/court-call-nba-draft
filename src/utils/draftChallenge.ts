import type { DraftMode, PoolPreset, SeriesLength } from '../types';

export interface ChallengeResultRow {
  name: string;
  won: boolean;
  wins: number;
  losses: number;
  attempts: number;
  matchId?: string;
}

export interface DraftChallengeView {
  id: string;
  createdAt: number;
  senderName: string;
  senderResult: { champion: boolean; wins: number; losses: number };
  format: {
    mode: DraftMode;
    rosterSize: number;
    startingBudget: number;
    poolPreset: PoolPreset;
    seriesLength: SeriesLength;
    shotClockSeconds: number;
    pureBallKnowledge: boolean;
  };
  drafters: number;
  isSender: boolean;
  unlocked: boolean;
  myResult: ChallengeResultRow | null;
  tally: { played: number; beaten: number };
  results: ChallengeResultRow[];
  squad: {
    slotType: string;
    isBench: boolean;
    pricePaid: number;
    player: { id: string; name: string; team: string; teamColor: string; secondaryColor: string; jersey: string };
  }[] | null;
}
