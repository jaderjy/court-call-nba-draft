import { local } from './browserStorage';

const GROUP_STORAGE_KEY = 'hd_group_code'; // shared with the Friends tab on daily standings
export const CREW_CHANGE_EVENT = 'hoopduel:crew-change';

export const getMyCrew = () => local.getItem(GROUP_STORAGE_KEY) || '';

export function setMyCrew(code: string) {
  local.setItem(GROUP_STORAGE_KEY, code);
  window.dispatchEvent(new Event(CREW_CHANGE_EVENT));
}

export interface CrewDaily {
  finished: boolean;
  played: number;
  scoringVersion?: string;
  rows: { rank: number; name: string; score: number; isYou: boolean }[];
}

export interface FrontOffice {
  cup: {
    weekStart: string;
    weekEnd: string;
    rows: { rank: number; name: string; isYou: boolean; final24: number; dynasty: number; drafts: number; total: number }[];
    lastWinners: string[];
  };
  rivals: { name: string; rival: string; isYou: boolean; wins: number; losses: number; ties: number }[];
}
