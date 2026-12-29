import { getPlayerBaseKey, getTeamInfo, PLAYERS, SEASON_VARIANT_PLAYERS } from '../shared/players.js';
import { CHAPTER_FACTS } from './dynastyChapterFacts.js';

export const DYNASTY_TRAPS = Object.freeze({
  'brian-scalabrine': 68, 'kwame-brown': 70, 'smush-parker': 69,
  'hasheem-thabeet': 66, 'darko-milicic': 69, 'anthony-bennett': 67,
});

const PANTHEON_PEAK = {
  'michael-jordan': [1991, 99], 'lebron-james': [2013, 99], 'kareem-abdul-jabbar': [1972, 98],
  'kobe-bryant': [2006, 98], 'tim-duncan': [2003, 98], 'magic-johnson': [1987, 98],
  'larry-bird': [1986, 98], 'shaquille-oneal': [2000, 99], 'nikola-jokic': [2023, 98],
  'stephen-curry': [2016, 98], 'hakeem-olajuwon': [1994, 98], 'kevin-durant': [2014, 97],
  'giannis-antetokounmpo': [2020, 97], 'wilt-chamberlain': [1967, 98], 'oscar-robertson': [1964, 96],
  'bill-russell': [1962, 95],
};

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const byId = new Map(PLAYERS.map(p => [p.id, p]));
const rating = value => Math.round(clamp(value, 48, 99));
const teamAliases = { BRK: 'BKN', PHO: 'PHX', CHO: 'CHA', NOH: 'NOP', NJN: 'BKN', SEA: 'OKC', WSB: 'WAS' };

function createChapter(row) {
  const [key, year, team, position, gp, mpg, ppg, rpg, apg, spg, bpg, threesAttempted,
    threePercent, freeThrowPercent, effectiveFg, turnovers, usage, trueShooting, bpm, defBpm, per,
    rebRate, assistRate] = row;
  const base = byId.get(key);
  const franchise = getTeamInfo(teamAliases[team] || team);
  const name = franchise.name.length === 3 ? team : franchise.name;
  const eligiblePos = [...new Set([position, ...base.eligiblePos])].filter(pos => ['PG','SG','SF','PF','C'].includes(pos)).slice(0, 3);
  const primaryPos = eligiblePos[0] || base.primaryPos;
  const seasonLabel = `${year - 1}-${String(year).slice(-2)} ${team}`;
  const historicalBox = 63 + .62 * ppg + .46 * rpg + .59 * apg;
  const impact = bpm == null ? historicalBox : 79 + .94 * bpm + .38 * ((per ?? 15) - 15);
  const peak = PANTHEON_PEAK[key];
  const pantheon = peak?.[0] === year;
  const ovr = pantheon ? peak[1] : Math.round(clamp(impact, 69, 96));
  const shooting = threesAttempted >= 2 && threePercent != null ? (threePercent - .32) * 20 : 0;
  const ratings = {
    offense: rating(62 + ppg * .96 + ((trueShooting ?? effectiveFg ?? .52) - .52) * 45 + shooting),
    defense: rating((base.ratings.defense + 72) / 2 + (defBpm ?? 0) * 3.1 +
      (spg == null ? 0 : spg * 2) + (bpg == null ? 0 : bpg * 2.5)),
    playmaking: rating(53 + apg * 3.3 + (assistRate ?? apg * 3) * .16 - (turnovers ?? 1) * .75),
    rebounding: rating(51 + rpg * 2.8 + (rebRate ?? rpg * 1.8) * .45),
    clutch: rating(base.ratings.clutch * .7 + ovr * .3),
  };
  return {
    ...base, id: `dv22-${key}-${year}-${team.toLowerCase()}`, basePlayerKey: key,
    seasonLabel, seasonYear: year, eras: [`${Math.floor((year - 1) / 10) * 10}s`],
    primaryPos, eligiblePos: eligiblePos.length ? eligiblePos : [primaryPos],
    team, teamName: name, teamColor: franchise.color, secondaryColor: franchise.accent,
    nickname: '', ovr, pantheon, tier: ovr >= 96 ? 'S' : ovr >= 89 ? 'A' : ovr >= 81 ? 'B' : 'C',
    stats: { ...base.stats, gp, mpg, ppg, rpg, apg, spg, bpg, threesAttempted, threePercent, freeThrowPercent, effectiveFg, usage },
    clues: [],
  };
}

export const DYNASTY_NEW_CHAPTERS = CHAPTER_FACTS.map(createChapter);
const newKeys = new Set(DYNASTY_NEW_CHAPTERS.map(p => `${p.basePlayerKey}:${p.seasonLabel}`));
export const DYNASTY_CHAPTERS = [
  ...SEASON_VARIANT_PLAYERS.filter(p => !newKeys.has(`${p.basePlayerKey}:${p.seasonLabel}`)).map(p => ({
    ...p, seasonYear: Number(p.seasonLabel.slice(0, 4)) + 1, pantheon: false,
  })),
  ...DYNASTY_NEW_CHAPTERS,
];
export const DYNASTY_CATALOG = [
  ...PLAYERS.map(p => ({
    ...p, basePlayerKey: getPlayerBaseKey(p), pantheon: false,
    ...(DYNASTY_TRAPS[p.id] ? { ovr: DYNASTY_TRAPS[p.id], ratings: { ...p.ratings, clutch: p.id === 'brian-scalabrine' ? 68 : p.ratings.clutch }, trap: true } : {}),
  })),
  ...DYNASTY_CHAPTERS,
];

export const DYNASTY_CATALOG_BY_ID = new Map(DYNASTY_CATALOG.map(player => [player.id, player]));
