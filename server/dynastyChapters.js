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

const OVR_OVERRIDES = {
  // Ensure Hand Him the Keys pre-prime cards sit honestly in the $2-$3 tier (79-86)
  'dv3-nikola-jokic-2017-den': 83,
  'dv3-jayson-tatum-2019-bos': 80,
  'dv3-dirk-nowitzki-2001-dal': 83,
  'dv3-paul-george-2013-ind': 82,
  'dv3-kobe-bryant-1999-lal': 81,
  'dv3-giannis-antetokounmpo-2016-mil': 82,
  'dv3-kevin-durant-2009-okc': 83,
  'dv3-dwyane-wade-2004-mia': 81,
  'dv3-kevin-garnett-1998-min': 82,
  'dv3-dwight-howard-2006-orl': 80,
  'dv3-anthony-edwards-2022-min': 81,
  'dv3-bam-adebayo-2020-mia': 82,
  'dv3-luka-doncic-2019-dal': 84,
  'dv3-jayson-tatum-2024-bos': 93,
  'dv3-dirk-nowitzki-2007-dal': 94,
  'dv3-paul-george-2019-okc': 92,
  'dv3-anthony-edwards-2024-min': 90,
  'dv3-bam-adebayo-2023-mia': 89,
};

function createChapter(row) {
  const [key, year, team, position, gp, mpg, ppg, rpg, apg, spg, bpg, threesAttempted,
    threePercent, freeThrowPercent, effectiveFg, turnovers, usage, trueShooting, bpm, defBpm, per,
    rebRate, assistRate] = row;
  const base = byId.get(key);
  if (!base) throw new Error(`Missing base player for chapter: ${key}`);
  const franchise = getTeamInfo(teamAliases[team] || team);
  const name = franchise.name.length === 3 ? team : franchise.name;
  const eligiblePos = [...new Set([position, ...base.eligiblePos])].filter(pos => ['PG','SG','SF','PF','C'].includes(pos)).slice(0, 3);
  const primaryPos = eligiblePos[0] || base.primaryPos;
  const seasonLabel = `${year - 1}-${String(year).slice(-2)} ${team}`;
  const historicalBox = 63 + .62 * ppg + .46 * rpg + .59 * apg;
  const impact = bpm == null ? historicalBox : 79 + .94 * bpm + .38 * ((per ?? 15) - 15);
  const peak = PANTHEON_PEAK[key];
  const pantheon = peak?.[0] === year;
  const isV3PreOrPrime = Object.prototype.hasOwnProperty.call(OVR_OVERRIDES, `dv3-${key}-${year}-${team.toLowerCase()}`);
  const chapterId = `${isV3PreOrPrime ? 'dv3' : 'dv22'}-${key}-${year}-${team.toLowerCase()}`;
  const ovr = pantheon ? peak[1] : (OVR_OVERRIDES[chapterId] ?? Math.round(clamp(impact, 69, 96)));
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
    ...base, id: chapterId, basePlayerKey: key,
    seasonLabel, seasonYear: year, eras: [`${Math.floor((year - 1) / 10) * 10}s`],
    primaryPos, eligiblePos: eligiblePos.length ? eligiblePos : [primaryPos],
    team, teamName: name, teamColor: franchise.color, secondaryColor: franchise.accent,
    nickname: '', ovr, pantheon, tier: ovr >= 96 ? 'S' : ovr >= 89 ? 'A' : ovr >= 81 ? 'B' : 'C',
    ratings,
    stats: { ...base.stats, gp, mpg, ppg, rpg, apg, spg, bpg, threesAttempted, threePercent, freeThrowPercent, effectiveFg, turnovers, usage, trueShooting, bpm, defBpm, per, rebRate, assistRate },
    clues: [],
  };
}

function inferSeasonLabel(player) {
  if (player.seasonLabel) return { seasonLabel: player.seasonLabel, seasonYear: player.seasonYear || Number(player.seasonLabel.slice(0, 4)) + 1 };
  const eras = player.eras || [];
  const draft = Number(player.stats?.draftYear) || 0;
  let year;
  if (eras.includes('current') && draft >= 2016) {
    year = 2025;
  } else if (eras.includes('current') && draft >= 2010) {
    year = Math.min(2025, draft + 8);
  } else if (draft >= 1950 && draft <= 2024) {
    year = Math.min(2025, draft + 6);
  } else if (eras.includes('2010s')) {
    year = 2016;
  } else if (eras.includes('2000s')) {
    year = 2006;
  } else {
    year = 1991;
  }
  if (year < 1955) year = 1962;
  const team = player.team || 'NBA';
  return { seasonLabel: `${year - 1}-${String(year).slice(-2)} ${team}`, seasonYear: year };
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
  ...PLAYERS.map(p => {
    const { seasonLabel, seasonYear } = inferSeasonLabel(p);
    return {
      ...p, basePlayerKey: getPlayerBaseKey(p), seasonLabel, seasonYear, pantheon: false,
      ...(DYNASTY_TRAPS[p.id] ? { ovr: DYNASTY_TRAPS[p.id], ratings: { ...p.ratings, clutch: p.id === 'brian-scalabrine' ? 68 : p.ratings.clutch }, trap: true } : {}),
    };
  }),
  ...DYNASTY_CHAPTERS,
];

export const DYNASTY_CATALOG_BY_ID = new Map(DYNASTY_CATALOG.map(player => [player.id, player]));
