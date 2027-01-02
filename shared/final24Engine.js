// Pure-JS Final 24 Tactical Clutch Engine (Browser & Node Parity)
// Built on top of shared/possessionKernel.js and shared/simProfiles.js.

import { ALL_NBA_DIRECTORY } from './soloEngine.js';
import { getDailyChallengeNumber, getTodayDateKey } from './dailyCalendar.js';
import {
  COMPILED_SIM_PROFILES_BY_NBA_ID,
  HISTORICAL_DEFENSE_SUMMARIES,
  SLUG_TO_NBA_ID,
  buildFallbackSimProfile,
  getSimProfileByNbaId,
} from './simProfiles.js';
import {
  clamp,
  compileLineupContext,
  computeShotPartition,
  createSfc32,
  finite,
  hashSeed,
  normalizeSimPlayer,
  sigmoid,
} from './possessionKernel.js';

export const FINAL24_VERSION = 'f24-v1';
export const UNDERDOG_WEIGHT = 0.4;
// Win chance that counts as a strong clear. Down 2 averages about 40% with the better call.
export const FINAL24_STRONG_CLEAR_WIN_PROB = 50;
export const FINAL24_SLOTS = ['G', 'G', 'F', 'F', 'FLEX'];
export const FINAL24_ROLES = ['handler', 'screener', 'finisher', 'inbounder', 'spacer'];

export const FINAL24_SCENARIOS = {
  // Every game from FINAL24_DOWN2_START on. Make a 3 to win, or a 2 to reach overtime.
  down2: { id: 'down2', label: 'Down 2', deficit: 2, clockSeconds: 24.0, scoreYou: 96, scoreOpp: 98, targetWinProb: 40 },
  // Dailies before FINAL24_DOWN2_START
  down1: { id: 'down1', label: 'Down 1', deficit: 1, clockSeconds: 24.0, scoreYou: 97, scoreOpp: 98, targetWinProb: 50 },
};

// Earlier dailies keep Down 1 and its three plays, so a puzzle never changes while people are playing it.
export const FINAL24_DOWN2_START = '2027-01-11';
// Dailies before this date keep the original 10 defenses and 14 rules, so a played puzzle never changes.
export const FINAL24_EXPANSION_START = '2027-01-18';
// From this date a daily rule must leave enough players for every open position.
export const FINAL24_FAIR_RULES_START = '2027-01-09';
export const FINAL24_WIN_BONUS = 10;

export const FINAL24_PLAYS = [
  { id: 'flare', name: 'Flare Screen 3', subtitle: 'Open catch-and-shoot' },
  { id: 'pnr',   name: 'Pick-and-Roll Attack', subtitle: 'Drive and kick' },
  { id: 'iso',   name: 'ISO Clear-Out',  subtitle: '1-on-1 bucket' },
];
// The Down 2 decision. Each call runs one of the actions above and always ends in its own kind of shot.
export const FINAL24_CALLS = [
  { id: 'three', name: 'Go for the Win', subtitle: 'Shoot a 3. Make it and you win.', action: 'flare' },
  { id: 'two', name: 'Play for Overtime', subtitle: 'Shoot a 2. Make it, then win in overtime.', action: 'pnr' },
];
function resolveFinal24Call(playId) {
  return FINAL24_CALLS.find((c) => c.id === playId)
    || (playId === 'pnr' || playId === 'iso' ? FINAL24_CALLS[1] : FINAL24_CALLS[0]);
}
const PLAY_BY_ID = new Map(FINAL24_PLAYS.map((p) => [p.id, p]));

// Lookup directory by id / nbaId
const DIR_BY_ID = new Map(ALL_NBA_DIRECTORY.map((p) => [p.id, p]));
const DIR_BY_NBA_ID = new Map(ALL_NBA_DIRECTORY.map((p) => [Number(p.nbaId), p]));

// Exact duplicate-name detector for blind name-only autocomplete
const NAME_COUNTS = new Map();
for (const p of ALL_NBA_DIRECTORY) {
  NAME_COUNTS.set(p.name, (NAME_COUNTS.get(p.name) || 0) + 1);
}

function formatYearSpan(fromYear, toYear) {
  if (!fromYear) return '';
  if (!toYear || toYear === fromYear) return `(${fromYear})`;
  const endShort = String(toYear).slice(-2);
  return `(${fromYear}–${endShort})`;
}

export function getFinal24DisplayName(dirEntry) {
  if (!dirEntry) return '';
  const count = NAME_COUNTS.get(dirEntry.name) || 1;
  if (count <= 1) return dirEntry.name;
  const span = formatYearSpan(dirEntry.fromYear, dirEntry.toYear);
  return span ? `${dirEntry.name} ${span}` : dirEntry.name;
}

// Unicode-normalized search helper (strips combining diacritics, folds case, normalizes apostrophes/punctuation/whitespace)
export function normalizeFinal24SearchText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`´.]/g, '')
    .replace(/[-_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const SEARCH_INDEX = ALL_NBA_DIRECTORY.map((p) => {
  const normName = normalizeFinal24SearchText(p.name);
  return {
    p,
    normName,
    normParts: normName ? normName.split(' ') : [],
    pop: (p.curated ? 500 : 0) + (p.allStars || 0) * 40 + (p.ppg || 0) * 5 + (p.toYear >= 2010 ? 30 : 0),
  };
});

// Blind name-only autocomplete: ZERO pos/team/OVR/tier/eligibility spoilers!
export function searchFinal24Players(query, excludeIds = [], limit = 8) {
  const q = normalizeFinal24SearchText(query);
  if (q.length < 2) return [];
  const excluded = new Set(excludeIds);
  const scored = [];
  for (let i = 0; i < SEARCH_INDEX.length; i++) {
    const item = SEARCH_INDEX[i];
    if (excluded.has(item.p.id)) continue;
    let rank = -1;
    if (item.normName === q) rank = 0;
    else if (item.normName.startsWith(q)) rank = 1;
    else if (item.normParts.some((part) => part.startsWith(q))) rank = 2;
    else if (item.normName.includes(q)) rank = 3;
    if (rank === -1) continue;
    scored.push({ p: item.p, rank, pop: item.pop });
  }
  scored.sort((a, b) => a.rank - b.rank || b.pop - a.pop || a.p.name.localeCompare(b.p.name));
  return scored.slice(0, limit).map(({ p }) => ({
    id: p.id,
    displayName: getFinal24DisplayName(p),
  }));
}

// Resolve a full player + sim profile bundle for any directory id / slug / nbaId
export function resolveFinal24Player(idOrSlug) {
  if (!idOrSlug) return null;
  const str = String(idOrSlug);
  let dir = DIR_BY_ID.get(str) || null;
  let nbaId = dir ? Number(dir.nbaId) : null;
  if (!dir && SLUG_TO_NBA_ID[str]) {
    nbaId = SLUG_TO_NBA_ID[str];
    dir = DIR_BY_NBA_ID.get(nbaId) || null;
  }
  if (!dir && /^nba_\d+$/.test(str)) {
    nbaId = Number(str.slice(4));
    dir = DIR_BY_NBA_ID.get(nbaId) || null;
  }
  if (!dir) return null;
  const compiled = nbaId ? getSimProfileByNbaId(nbaId) : null;
  const prof = compiled
    ? { ...compiled, id: dir.id, name: dir.name }
    : buildFallbackSimProfile(dir);
  const sim = normalizeSimPlayer({ ...prof, id: dir.id, name: dir.name });
  return {
    id: dir.id,
    nbaId: Number(dir.nbaId),
    name: dir.name,
    displayName: getFinal24DisplayName(dir),
    pos: prof.pos,
    posGroup: prof.posGroup,
    eligibleGroups: prof.eligibleGroups,
    team: dir.team,
    teamColor: dir.teamColor,
    secondaryColor: dir.secondaryColor,
    jersey: dir.jersey,
    fromYear: dir.fromYear ?? prof.fromYear ?? null,
    toYear: dir.toYear ?? prof.toYear ?? null,
    active: dir.active,
    country: dir.country || prof.country || '',
    college: dir.college,
    draftYear: dir.draftYear ?? prof.draftYear ?? null,
    draftPick: dir.draftPick ?? prof.draftPick ?? null,
    draftRound: dir.draftRound ?? prof.draftRound ?? null,
    teams: prof.teams && prof.teams.length ? prof.teams : (dir.team ? [dir.team] : []),
    allNba: prof.allNba || 0,
    allStars: prof.allStars || dir.allStars || 0,
    mvps: prof.mvps || dir.mvps || 0,
    dpoys: prof.dpoys || dir.dpoys || 0,
    rings: prof.rings ?? dir.rings ?? 0,
    underdogTier: prof.underdogTier || 95,
    primaryStrength: prof.primaryStrength || 'Spot-up spacing',
    primaryFlaw: prof.primaryFlaw || null,
    flaws: prof.flaws || [],
    compiled: Boolean(compiled),
    freeThrowPercent: prof.freeThrowPercent ?? null,
    sim,
  };
}

// Iconic historical defenses (built from real BRef profiles + Team Summaries)
export const HISTORICAL_DEFENSES = [
  {
    id: '2004-det',
    name: "'04 Pistons",
    fullName: '2003–04 Detroit Pistons',
    summary: 'Elite rim protection, switchy wings',
    coverage: 'switch',
    players: ['chauncey-billups', 'richard-hamilton', 'tayshaun-prince', 'rasheed-wallace', 'ben-wallace'],
    notes: ['On-ball defense', 'Chases screens', 'Long wingspan', 'Switch & help', 'Rim anchor'],
  },
  {
    id: '2008-bos',
    name: "'08 Celtics",
    fullName: '2007–08 Boston Celtics',
    summary: 'Aggressive help, physical paint wall',
    coverage: 'drop',
    players: ['rajon-rondo', 'ray-allen', 'paul-pierce', 'kevin-garnett', 'kendrick-perkins'],
    notes: ['Ball pressure', 'Off-ball chase', 'Strong wing', 'Help rover', 'Paint body'],
  },
  {
    id: '1996-chi',
    name: "'96 Bulls",
    fullName: '1995–96 Chicago Bulls',
    summary: 'Relentless perimeter traps, switching wings',
    coverage: 'blitz',
    players: ['ron-harper', 'michael-jordan', 'scottie-pippen', 'dennis-rodman', 'luc-longley'],
    notes: ['Size at PG', 'Elite ballhawk', 'Switch ace', 'Glass & pest', 'Drop big'],
  },
  {
    id: '2019-tor',
    name: "'19 Raptors",
    fullName: '2018–19 Toronto Raptors',
    summary: 'Long switching wings, tight paint gaps',
    coverage: 'switch',
    players: ['kyle-lowry', 'danny-green', 'kawhi-leonard', 'pascal-siakam', 'marc-gasol'],
    notes: ['Takes charges', 'Transition defense', 'Lockdown ace', 'Length & roam', 'Smart anchor'],
  },
  {
    id: '2014-sas',
    name: "'14 Spurs",
    fullName: '2013–14 San Antonio Spurs',
    summary: 'Disciplined drop, crisp screen navigation',
    coverage: 'drop',
    players: ['tony-parker', 'danny-green', 'kawhi-leonard', 'boris-diaw', 'tim-duncan'],
    notes: ['Stays attached', 'Closeout wing', 'On-ball stopper', 'Post smarts', 'Rim protector'],
  },
  {
    id: '2020-lal',
    name: "'20 Lakers",
    fullName: '2019–20 Los Angeles Lakers',
    summary: 'Giant rim protection, scrambling closeouts',
    coverage: 'drop',
    players: ['alex-caruso', 'kentavious-caldwell-pope', 'lebron-james', 'anthony-davis', 'dwight-howard'],
    notes: ['Screen pest', 'Chase guard', 'Free safety', 'Versatile big', 'Rim eraser'],
  },
  {
    id: '2013-mia',
    name: "'13 Heat",
    fullName: '2012–13 Miami Heat',
    summary: 'Hard ball-screen blitzes, fast rotations',
    coverage: 'blitz',
    players: ['mario-chalmers', 'dwyane-wade', 'lebron-james', 'shane-battier', 'chris-bosh'],
    notes: ['Ball pressure', 'Passing lanes', 'Help monster', 'High IQ wing', 'Blitz recover'],
  },
  {
    id: '2017-gsw',
    name: "'17 Warriors",
    fullName: '2016–17 Golden State Warriors',
    summary: 'Seamless switching, elite weak-side help',
    coverage: 'switch',
    players: ['stephen-curry', 'klay-thompson', 'kevin-durant', 'draymond-green', 'andre-iguodala'],
    notes: ['Active hands', 'Perimeter chase', 'Weakside length', 'Defensive anchor', 'Strips drives'],
  },
  {
    id: '2024-min',
    name: "'24 Wolves",
    fullName: '2023–24 Minnesota Timberwolves',
    summary: 'Lockdown on-ball pressure, towering drop anchor',
    coverage: 'drop',
    players: ['mike-conley', 'anthony-edwards', 'jaden-mcdaniels', 'karl-anthony-towns', 'rudy-gobert'],
    notes: ['Steady vet', 'On-ball juice', 'Long stopper', 'Physical big', '4x DPOY rim'],
  },
  {
    id: '2001-phi',
    name: "'01 Sixers",
    fullName: '2000–01 Philadelphia 76ers',
    summary: 'Gamble steals, towering shot-blocker behind',
    coverage: 'drop',
    players: ['allen-iverson', 'eric-snow', 'george-lynch', 'tyrone-hill', 'dikembe-mutombo'],
    notes: ['Steal hawk', 'Physical on-ball', 'Wing glue', 'Box-out big', 'Shot blocker'],
  },
  // Added for the FINAL24_EXPANSION_START rotation. Keep the first 10 entries first and never
  // rename an id: older dailies and saved runs depend on both.
  {
    id: "1989-det",
    name: "'89 Pistons",
    fullName: "1988–89 Detroit Pistons",
    summary: "Bad Boys contact, nothing easy at the rim",
    coverage: "drop",
    players: ["isiah-thomas", "nba_247", "dennis-rodman", "nba_328", "nba_100263"],
    notes: ["Quick hands", "Lockdown guard", "Switch stopper", "Hard screens", "Box-out big"],
  },
  {
    id: "2011-dal",
    name: "'11 Mavericks",
    fullName: "2010–11 Dallas Mavericks",
    summary: "Veteran help, a vocal rim protector",
    coverage: "drop",
    players: ["jason-kidd", "nba_2052", "shawn-marion", "dirk-nowitzki", "tyson-chandler"],
    notes: ["Strong hands", "Physical wing", "Guards anyone", "Long contests", "Defensive anchor"],
  },
  {
    id: "1994-nyk",
    name: "'94 Knicks",
    fullName: "1993–94 New York Knicks",
    summary: "Physical half-court, crowded paint",
    coverage: "drop",
    players: ["nba_157", "john-starks", "nba_293", "charles-oakley", "patrick-ewing"],
    notes: ["Hand pressure", "Fiery stopper", "Long forward", "Enforcer", "Shot blocker"],
  },
  {
    id: "2025-okc",
    name: "'25 Thunder",
    fullName: "2024–25 Oklahoma City Thunder",
    summary: "Swarming ball pressure, constant steals",
    coverage: "blitz",
    players: ["shai-gilgeous-alexander", "luguentz-dort", "nba_1631114", "chet-holmgren", "isaiah-hartenstein"],
    notes: ["Passing lanes", "On-ball wall", "Long wing", "Rim protector", "Paint body"],
  },
  {
    id: "1983-phi",
    name: "'83 Sixers",
    fullName: "1982–83 Philadelphia 76ers",
    summary: "Steals up top, Moses on the glass",
    coverage: "blitz",
    players: ["nba_76385", "nba_78351", "julius-erving", "nba_77193", "moses-malone"],
    notes: ["Steal artist", "Scoring guard", "Chase-down blocks", "Help defender", "Glass king"],
  },
  {
    id: "2014-ind",
    name: "'14 Pacers",
    fullName: "2013–14 Indiana Pacers",
    summary: "Wall at the rim, long wings outside",
    coverage: "drop",
    players: ["nba_201588", "lance-stephenson", "paul-george", "david-west", "roy-hibbert"],
    notes: ["Long guard", "Physical wing", "Lockdown ace", "Post strength", "Verticality"],
  },
  {
    id: "1996-sea",
    name: "'96 SuperSonics",
    fullName: "1995–96 Seattle SuperSonics",
    summary: "Trapping pressure led by The Glove",
    coverage: "blitz",
    players: ["gary-payton", "nba_765", "detlef-schrempf", "shawn-kemp", "nba_64"],
    notes: ["The Glove", "Passing lanes", "Smart forward", "Explosive help", "Long arms"],
  },
  {
    id: "2005-sas",
    name: "'05 Spurs",
    fullName: "2004–05 San Antonio Spurs",
    summary: "Funnel drives to Duncan, no free corners",
    coverage: "drop",
    players: ["tony-parker", "manu-ginobili", "bruce-bowen", "tim-duncan", "nba_1737"],
    notes: ["Stays attached", "Jumps lanes", "Wing stopper", "Rim protector", "Paint body"],
  },
  {
    id: "2021-mil",
    name: "'21 Bucks",
    fullName: "2020–21 Milwaukee Bucks",
    summary: "Deep drop, size everywhere",
    coverage: "drop",
    players: ["jrue-holiday", "khris-middleton", "nba_200782", "giannis-antetokounmpo", "brook-lopez"],
    notes: ["On-ball thief", "Long wing", "Strong switcher", "Help monster", "Drop anchor"],
  },
  {
    id: "1997-mia",
    name: "'97 Heat",
    fullName: "1996–97 Miami Heat",
    summary: "Bruising help in front of Mourning",
    coverage: "drop",
    players: ["tim-hardaway", "nba_702", "dan-majerle", "nba_136", "alonzo-mourning"],
    notes: ["Low stance", "Chase guard", "Veteran wing", "Box-out big", "Shot blocker"],
  },
  {
    id: "2011-chi",
    name: "'11 Bulls",
    fullName: "2010–11 Chicago Bulls",
    summary: "Loaded strong side, nonstop rotations",
    coverage: "drop",
    players: ["derrick-rose", "nba_2586", "nba_2736", "carlos-boozer", "joakim-noah"],
    notes: ["Athletic guard", "Chase wing", "Wing stopper", "Rebounder", "Mobile anchor"],
  },
  {
    id: "1986-bos",
    name: "'86 Celtics",
    fullName: "1985–86 Boston Celtics",
    summary: "Huge front line, smart team defense",
    coverage: "drop",
    players: ["nba_77141", "nba_76017", "larry-bird", "kevin-mchale", "robert-parish"],
    notes: ["On-ball ace", "Pesky guard", "Reads passes", "Endless arms", "Rim protector"],
  },
  {
    id: "2018-uta",
    name: "'18 Jazz",
    fullName: "2017–18 Utah Jazz",
    summary: "Everything funnels to Gobert",
    coverage: "drop",
    players: ["nba_201937", "donovan-mitchell", "nba_204060", "nba_202324", "rudy-gobert"],
    notes: ["Quick hands", "Long arms", "Crafty wing", "Paint body", "Rim anchor"],
  },
  {
    id: "2004-ind",
    name: "'04 Pacers",
    fullName: "2003–04 Indiana Pacers",
    summary: "DPOY on the wing, size behind him",
    coverage: "drop",
    players: ["nba_2224", "reggie-miller", "ron-artest", "jermaine-oneal", "nba_1902"],
    notes: ["Active hands", "Savvy vet", "DPOY stopper", "Shot blocker", "Energy big"],
  },
  {
    id: "2022-bos",
    name: "'22 Celtics",
    fullName: "2021–22 Boston Celtics",
    summary: "Switches everything, no weak link",
    coverage: "switch",
    players: ["marcus-smart", "jaylen-brown", "jayson-tatum", "al-horford", "nba_1629057"],
    notes: ["DPOY guard", "Strong wing", "Long wing", "Switch big", "Roaming blocker"],
  },
  {
    id: "1991-chi",
    name: "'91 Bulls",
    fullName: "1990–91 Chicago Bulls",
    summary: "Jordan and Pippen trapping the ball",
    coverage: "blitz",
    players: ["nba_77820", "michael-jordan", "scottie-pippen", "nba_270", "nba_76362"],
    notes: ["Steady guard", "Elite ballhawk", "Point-of-attack", "Trap & recover", "Post body"],
  },
  {
    id: "2009-orl",
    name: "'09 Magic",
    fullName: "2008–09 Orlando Magic",
    summary: "Stay home on shooters, trust Dwight",
    coverage: "drop",
    players: ["jameer-nelson", "nba_201584", "hedo-turkoglu", "rashard-lewis", "dwight-howard"],
    notes: ["Strong guard", "Rookie stopper", "Big wing", "Long forward", "DPOY rim"],
  },
  {
    id: "2013-mem",
    name: "'13 Grizzlies",
    fullName: "2012–13 Memphis Grizzlies",
    summary: "Grit and grind, stoppers everywhere",
    coverage: "drop",
    players: ["mike-conley", "tony-allen", "tayshaun-prince", "zach-randolph", "marc-gasol"],
    notes: ["Steal guard", "Grindfather", "Long wingspan", "Strong base", "DPOY anchor"],
  },
  {
    id: "2000-lal",
    name: "'00 Lakers",
    fullName: "1999–2000 Los Angeles Lakers",
    summary: "Kobe on the ball, Shaq in the paint",
    coverage: "drop",
    players: ["nba_166", "kobe-bryant", "nba_779", "nba_920", "shaquille-oneal"],
    notes: ["Big guard", "On-ball ace", "Scoring wing", "Iron man", "Paint wall"],
  },
  {
    id: "2024-bos",
    name: "'24 Celtics",
    fullName: "2023–24 Boston Celtics",
    summary: "Two stopper guards, switches all over",
    coverage: "switch",
    players: ["jrue-holiday", "derrick-white", "jaylen-brown", "jayson-tatum", "kristaps-porzingis"],
    notes: ["Guards anyone", "Blocks guards", "On-ball wing", "Strong switcher", "Rim length"],
  },
  {
    id: "1999-sas",
    name: "'99 Spurs",
    fullName: "1998–99 San Antonio Spurs",
    summary: "Twin Towers guarding the rim",
    coverage: "drop",
    players: ["nba_422", "nba_53", "nba_251", "tim-duncan", "david-robinson"],
    notes: ["Quick feet", "Tough vet", "Steady wing", "Twin Tower", "Twin Tower"],
  },
  {
    id: "2012-okc",
    name: "'12 Thunder",
    fullName: "2011–12 Oklahoma City Thunder",
    summary: "Length, blocks and young legs",
    coverage: "drop",
    players: ["russell-westbrook", "nba_200757", "kevin-durant", "serge-ibaka", "nba_2570"],
    notes: ["Explosive guard", "Wing stopper", "Endless arms", "Block leader", "Paint body"],
  },
  {
    id: "2003-njn",
    name: "'03 Nets",
    fullName: "2002–03 New Jersey Nets",
    summary: "Athletic forwards, turnovers into breaks",
    coverage: "switch",
    players: ["jason-kidd", "nba_954", "richard-jefferson", "kenyon-martin", "nba_2215"],
    notes: ["Rebounding guard", "Passing lanes", "Athletic wing", "Versatile big", "Takes charges"],
  },
  {
    id: "2018-hou",
    name: "'18 Rockets",
    fullName: "2017–18 Houston Rockets",
    summary: "Switch-everything scheme, strong hands",
    coverage: "switch",
    players: ["chris-paul", "james-harden", "nba_2772", "nba_200782", "clint-capela"],
    notes: ["Steal artist", "Post strength", "Long wing", "Small-ball wall", "Mobile big"],
  },
  {
    id: "1987-lal",
    name: "'87 Lakers",
    fullName: "1986–87 Los Angeles Lakers",
    summary: "Showtime length, quick traps",
    coverage: "blitz",
    players: ["magic-johnson", "byron-scott", "james-worthy", "nba_920", "kareem-abdul-jabbar"],
    notes: ["Giant guard", "Chase guard", "Jumps lanes", "Box-out big", "Long contests"],
  },
  {
    id: "2009-cle",
    name: "'09 Cavaliers",
    fullName: "2008–09 Cleveland Cavaliers",
    summary: "LeBron chase-downs, two big bodies",
    coverage: "drop",
    players: ["mo-williams", "nba_2753", "lebron-james", "anderson-varejao", "zydrunas-ilgauskas"],
    notes: ["Active guard", "Scrappy wing", "Chase-downs", "Takes charges", "Tall wall"],
  },
  {
    id: "2023-cle",
    name: "'23 Cavaliers",
    fullName: "2022–23 Cleveland Cavaliers",
    summary: "Two shot-blockers behind quick guards",
    coverage: "drop",
    players: ["darius-garland", "donovan-mitchell", "nba_1630171", "evan-mobley", "jarrett-allen"],
    notes: ["Quick guard", "Long arms", "On-ball wing", "Free safety", "Rim protector"],
  },
  {
    id: "1994-hou",
    name: "'94 Rockets",
    fullName: "1993–94 Houston Rockets",
    summary: "Hakeem erases every mistake",
    coverage: "drop",
    players: ["nba_181", "nba_137", "robert-horry", "nba_901", "hakeem-olajuwon"],
    notes: ["Steady guard", "Fearless wing", "Help blocks", "Strong base", "DPOY & MVP"],
  },
  {
    id: "2010-lal",
    name: "'10 Lakers",
    fullName: "2009–10 Los Angeles Lakers",
    summary: "Artest and Kobe out front, giants inside",
    coverage: "drop",
    players: ["derek-fisher", "kobe-bryant", "ron-artest", "pau-gasol", "andrew-bynum"],
    notes: ["Veteran tricks", "On-ball ace", "Lockdown strength", "Long contests", "Paint size"],
  },
  {
    id: "1997-uta",
    name: "'97 Jazz",
    fullName: "1996–97 Utah Jazz",
    summary: "Hard-nosed help, strong hands inside",
    coverage: "drop",
    players: ["john-stockton", "nba_204", "nba_935", "karl-malone", "nba_156"],
    notes: ["Steals king", "Smart guard", "Jordan's shadow", "Strips the post", "Physical big"],
  },
  {
    id: "2007-hou",
    name: "'07 Rockets",
    fullName: "2006–07 Houston Rockets",
    summary: "Battier on your star, Yao at the rim",
    coverage: "drop",
    players: ["rafer-alston", "tracy-mcgrady", "shane-battier", "nba_101236", "yao-ming"],
    notes: ["Pesky guard", "Long wing", "No-stats stopper", "Undersized wall", "7'6\" rim"],
  },
  {
    id: "2016-cle",
    name: "'16 Cavaliers",
    fullName: "2015–16 Cleveland Cavaliers",
    summary: "LeBron roaming, big on-ball switches",
    coverage: "switch",
    players: ["kyrie-irving", "jr-smith", "lebron-james", "kevin-love", "tristan-thompson"],
    notes: ["Quick hands", "Strong wing", "Chase-downs", "Glass cleaner", "Switch big"],
  },
  {
    id: "2006-mia",
    name: "'06 Heat",
    fullName: "2005–06 Miami Heat",
    summary: "Wade steals, Shaq in the middle",
    coverage: "drop",
    players: ["jason-williams", "dwyane-wade", "antoine-walker", "udonis-haslem", "shaquille-oneal"],
    notes: ["Steady guard", "Steals & blocks", "Big forward", "Takes charges", "Paint wall"],
  },
];
const ORIGINAL_DEFENSE_COUNT = 10;

const DEF_POS = ['PG', 'SG', 'SF', 'PF', 'C'];

export function resolveDefense(defId) {
  const meta = HISTORICAL_DEFENSES.find((d) => d.id === defId) || HISTORICAL_DEFENSES[0];
  const players = meta.players.map((slug, idx) => {
    const found = resolveFinal24Player(slug);
    if (found) return { ...found, pos: DEF_POS[idx] || found.pos, note: meta.notes[idx] || '' };
    // Guaranteed safe fallback if a role-player slug isn't in PLAYERS
    const dirHit = ALL_NBA_DIRECTORY.find((p) => p.name.toLowerCase().replace(/[^a-z0-9]/g, '') === slug.replace(/[^a-z0-9]/g, ''));
    const f = dirHit ? resolveFinal24Player(dirHit.id) : resolveFinal24Player('derrick-white');
    return { ...f, pos: DEF_POS[idx] || f.pos, note: meta.notes[idx] || '' };
  });
  return {
    id: meta.id,
    name: meta.name,
    fullName: meta.fullName,
    summary: meta.summary,
    headline: `vs. ${meta.name} · ${meta.summary}`,
    coverage: meta.coverage,
    teamDefMod: HISTORICAL_DEFENSE_SUMMARIES[meta.id] || null,
    players,
  };
}

// --- Crunchy, Unambiguous Themes (>= 40 rated players each) + Anti-OP Star Caps ---
const hasAnyTeam = (p, codes) => Array.isArray(p.teams) && p.teams.some((t) => codes.includes(t));

const debutedBetween = (p, from, to) => p.fromYear != null && p.fromYear >= from && p.fromYear <= to;

const THEME_RULES = [
  { id: '2nd-or-undrafted', label: 'Drafted 2nd round or Undrafted', test: (p) => (p.draftRound ?? 0) >= 2 || p.draftPick == null },
  { id: 'top-5-pick', label: 'Drafted Top 5 overall', test: (p) => p.draftPick != null && p.draftPick <= 5 },
  { id: 'late-first', label: 'Drafted late 1st round (#15–#30)', test: (p) => p.draftPick != null && p.draftPick >= 15 && p.draftPick <= 30 },
  { id: 'non-us', label: 'Born outside the USA', test: (p) => Boolean(p.country && p.country !== 'USA') },
  { id: 'one-franchise', label: 'One-franchise lifer', test: (p) => (p.teams?.length || 0) === 1 },
  { id: 'journeyman-4', label: 'Journeyman (4+ franchises)', test: (p) => (p.teams?.length || 0) >= 4 },
  { id: 'no-ring', label: 'Never won an NBA ring', test: (p) => (p.rings || 0) === 0 },
  { id: 'short-63', label: '6\'3" or shorter', test: (p) => (p.sim?.heightIn ?? 0) > 0 && p.sim.heightIn <= 75 },
  { id: 'tall-68', label: '6\'8" or taller', test: (p) => (p.sim?.heightIn ?? 0) >= 80 },
  { id: 'bos-lal', label: 'Played for BOS or LAL', test: (p) => hasAnyTeam(p, ['BOS', 'LAL']) },
  { id: 'chi-det-mia', label: 'Played for CHI, DET, or MIA', test: (p) => hasAnyTeam(p, ['CHI', 'DET', 'MIA']) },
  { id: 'sas-dal-hou', label: 'Played for SAS, DAL, or HOU', test: (p) => hasAnyTeam(p, ['SAS', 'DAL', 'HOU']) },
  { id: '1990s', label: 'Played in the 1990s', test: (p) => (p.fromYear ?? 9999) <= 1999 && (p.toYear ?? 0) >= 1990 },
  { id: 'pre-2005', label: 'Debuted before 2005', test: (p) => p.fromYear != null && p.fromYear < 2005 },
  // Added for the FINAL24_EXPANSION_START rotation. Keep the first 14 entries first.
  { id: 'top-10-pick', label: 'Drafted in the Top 10', test: (p) => p.draftPick != null && p.draftPick <= 10 },
  { id: 'nyk-bkn-phi', label: 'Played for NYK, BKN/NJN, or PHI', test: (p) => hasAnyTeam(p, ['NYK', 'BKN', 'BRK', 'NJN', 'NYN', 'PHI']) },
  { id: 'debut-1980s', label: 'Debuted in the 1980s', test: (p) => debutedBetween(p, 1980, 1989) },
  { id: 'height-67-69', label: '6\'7" to 6\'9"', test: (p) => (p.sim?.heightIn ?? 0) >= 79 && p.sim.heightIn <= 81 },
  { id: 'duke-unc-uk', label: 'Went to Duke, North Carolina, or Kentucky', test: (p) => ['Duke', 'North Carolina', 'Kentucky'].includes(p.college) },
  { id: 'phx-den-uta', label: 'Played for PHX, DEN, or UTA', test: (p) => hasAnyTeam(p, ['PHX', 'PHO', 'DEN', 'UTA']) },
  { id: 'first-name-j', label: 'First name starts with J', test: (p) => /^j/i.test(p.name || '') },
  { id: 'debut-2010s', label: 'Debuted in the 2010s', test: (p) => debutedBetween(p, 2010, 2019) },
  { id: 'mil-ind-cle', label: 'Played for MIL, IND, or CLE', test: (p) => hasAnyTeam(p, ['MIL', 'IND', 'CLE']) },
  { id: 'pick-6-14', label: 'Drafted #6–#14', test: (p) => p.draftPick != null && p.draftPick >= 6 && p.draftPick <= 14 },
  { id: 'gsw-sac-lac', label: 'Played for GSW, SAC, or LAC', test: (p) => hasAnyTeam(p, ['GSW', 'SAC', 'LAC']) },
  { id: 'height-64-66', label: '6\'4" to 6\'6"', test: (p) => (p.sim?.heightIn ?? 0) >= 76 && p.sim.heightIn <= 78 },
  { id: 'big-ten-four', label: 'Went to Indiana, Michigan, Michigan State, or Ohio State', test: (p) => ['Indiana', 'Michigan', 'Michigan State', 'Ohio State'].includes(p.college) },
  { id: 'debut-1990s', label: 'Debuted in the 1990s', test: (p) => debutedBetween(p, 1990, 1999) },
  { id: 'atl-cha-orl', label: 'Played for ATL, CHA, or ORL', test: (p) => hasAnyTeam(p, ['ATL', 'CHA', 'CHH', 'CHO', 'ORL']) },
  { id: 'never-all-star', label: 'Never an All-Star', test: (p) => (p.allStars || 0) === 0 },
  { id: 'por-min-okc', label: 'Played for POR, MIN, or OKC/SEA', test: (p) => hasAnyTeam(p, ['POR', 'MIN', 'OKC', 'SEA']) },
  { id: 'first-name-d', label: 'First name starts with D', test: (p) => /^d/i.test(p.name || '') },
  { id: 'debut-2000s', label: 'Debuted in the 2000s', test: (p) => debutedBetween(p, 2000, 2009) },
  { id: 'ucla-ari-kan', label: 'Went to UCLA, Arizona, or Kansas', test: (p) => ['UCLA', 'Arizona', 'Kansas'].includes(p.college) },
  { id: 'tor-was-mem', label: 'Played for TOR, WAS, or MEM', test: (p) => hasAnyTeam(p, ['TOR', 'WAS', 'WSB', 'MEM']) },
];
const ORIGINAL_THEME_COUNT = 14;

const STAR_CAPS = [
  {
    id: 'max-1-allstar',
    label: 'Max 1 All-Star',
    isStar: (p) => (p.allStars || 0) >= 1,
    maxStars: 1,
    maxTier15: 1,
    check: (trio) => trio.filter((p) => (p.allStars || 0) >= 1).length <= 1,
    failMsg: 'Too many All-Stars — this rule allows at most 1.',
  },
  {
    id: 'max-1-allnba',
    label: 'Max 1 All-NBA',
    isStar: (p) => (p.allNba || 0) >= 1,
    maxStars: 1,
    maxTier15: 1,
    check: (trio) => trio.filter((p) => (p.allNba || 0) >= 1).length <= 1,
    failMsg: 'Too many All-NBA picks — this rule allows at most 1.',
  },
  {
    id: 'max-1-ring',
    label: '≤ 1 combined ring',
    isStar: (p) => (p.rings || 0) >= 1,
    maxStars: 1,
    maxTier15: 1,
    check: (trio) => trio.reduce((s, p) => s + (p.rings || 0), 0) <= 1,
    failMsg: 'Too many rings — your 3 picks can have at most 1 combined ring.',
  },
  {
    id: 'max-1-tier15',
    label: 'Max 1 superstar (All-NBA / 3× All-Star)',
    isStar: (p) => p.underdogTier === 15,
    maxStars: 1,
    maxTier15: 1,
    check: (trio) => trio.filter((p) => p.underdogTier === 15).length <= 1,
    failMsg: 'At most 1 All-NBA / 3× All-Star pick allowed today.',
  },
];

// Precompute rated eligible candidate pool (all 1,207 compiled profiles linked to directory!)
const RATED_POOL = [];
for (const [nbaId] of COMPILED_SIM_PROFILES_BY_NBA_ID.entries()) {
  const dir = DIR_BY_NBA_ID.get(nbaId);
  if (!dir) continue;
  const resolved = resolveFinal24Player(dir.id);
  if (resolved) RATED_POOL.push(resolved);
}

// Check if a player matches a slot requirement (C eligible for F and FLEX)
export function playerFitsSlot(player, slot) {
  if (!player) return false;
  if (slot === 'FLEX') return true;
  const groups = Array.isArray(player.eligibleGroups) && player.eligibleGroups.length
    ? player.eligibleGroups
    : [player.posGroup || 'F'];
  if (slot === 'G') return groups.includes('G');
  if (slot === 'F') return groups.includes('F') || groups.includes('C');
  return true;
}

// Preference score for placing a player into a slot (exact position > FLEX > spillover)
// Pure Centers prefer FLEX (3) BEFORE F (1); Guards prefer G (3) before FLEX (2); Forwards prefer F (3) before FLEX (2).
function getSlotPreferenceScore(player, slot) {
  if (!player || !playerFitsSlot(player, slot)) return -1;
  const groups = Array.isArray(player.eligibleGroups) && player.eligibleGroups.length
    ? player.eligibleGroups
    : [player.posGroup || 'F'];
  const isPureCenter = player.posGroup === 'C' || (groups.includes('C') && !groups.includes('F') && !groups.includes('G'));
  if (isPureCenter) {
    if (slot === 'FLEX') return 3;
    if (slot === 'F') return 1;
    return -1;
  }
  if (groups.includes('G') && !groups.includes('F')) {
    return slot === 'G' ? 3 : slot === 'FLEX' ? 2 : -1;
  }
  if (groups.includes('F') && !groups.includes('G')) {
    return slot === 'F' ? 3 : slot === 'FLEX' ? 2 : -1;
  }
  if (slot === player.posGroup) return 3;
  if (slot === 'G' || slot === 'F') return 2;
  return 1;
}

// Exact backtracking matcher: assigns players[] to openSlots[] (size <= 5, instant!),
// maximizing position-preference score so exact fits & C->FLEX win over spillover.
export function matchPlayersToSlots(players, openSlots) {
  const n = players.length;
  if (n > openSlots.length) return null;
  let bestScore = -1;
  let bestAssignment = null;
  const assignment = new Array(openSlots.length).fill(null);

  function bt(pi, scoreSum) {
    if (pi === n) {
      if (scoreSum > bestScore) {
        bestScore = scoreSum;
        bestAssignment = assignment.slice();
      }
      return;
    }
    const pl = players[pi];
    for (let si = 0; si < openSlots.length; si++) {
      if (assignment[si] !== null) continue;
      const pref = getSlotPreferenceScore(pl, openSlots[si]);
      if (pref < 0) continue;
      assignment[si] = pl;
      bt(pi + 1, scoreSum + pref);
      assignment[si] = null;
    }
  }
  bt(0, 0);
  return bestAssignment;
}

// Compute which 3 slots remain open after placing the 2 locked teammates
export function getLineupSlotLayout(lockedPair) {
  const assigned = new Array(FINAL24_SLOTS.length).fill(null);
  const lockedIdx = new Set();
  // Try deterministic placement of locked pair into G/G/F/F/FLEX
  const l0 = lockedPair[0];
  const l1 = lockedPair[1];
  const placements = [
    [0, 2], [0, 3], [0, 4], [2, 3], [2, 4], [3, 4], [0, 1], [1, 2], [1, 3], [1, 4],
  ];
  let chosen = [3, 4];
  for (const [i, j] of placements) {
    if (playerFitsSlot(l0, FINAL24_SLOTS[i]) && playerFitsSlot(l1, FINAL24_SLOTS[j])) {
      chosen = [i, j];
      break;
    }
    if (playerFitsSlot(l1, FINAL24_SLOTS[i]) && playerFitsSlot(l0, FINAL24_SLOTS[j])) {
      chosen = [j, i];
      break;
    }
  }
  assigned[chosen[0]] = { ...l0, locked: true };
  assigned[chosen[1]] = { ...l1, locked: true };
  lockedIdx.add(chosen[0]);
  lockedIdx.add(chosen[1]);
  const openSlotIndices = [];
  const openSlotTypes = [];
  for (let i = 0; i < FINAL24_SLOTS.length; i++) {
    if (!lockedIdx.has(i)) {
      openSlotIndices.push(i);
      openSlotTypes.push(FINAL24_SLOTS[i]);
    }
  }
  return { slots: FINAL24_SLOTS, assigned, lockedIndices: [...lockedIdx], openSlotIndices, openSlotTypes };
}

// Auto-route a newly picked player into a compatible open recall slot (re-packs if needed!)
export function placePlayerInLineup(lockedPair, recalledIds, focusedOpenIdx, candidateId) {
  const lockedIds = new Set(lockedPair.map((p) => p.id));
  if (lockedIds.has(candidateId)) {
    return { ok: false, error: 'That player is already locked in your lineup.' };
  }
  const current = [recalledIds[0] || null, recalledIds[1] || null, recalledIds[2] || null];
  if (current.some((id, idx) => id === candidateId && idx !== focusedOpenIdx)) {
    return { ok: false, error: 'You already have that player in your lineup.' };
  }
  const cand = resolveFinal24Player(candidateId);
  if (!cand) return { ok: false, error: "Couldn't find that player — try another name." };

  const layout = getLineupSlotLayout(lockedPair);
  const openTypes = layout.openSlotTypes;

  // If the focused slot is already filled and directly fits, replace it cleanly
  if (
    focusedOpenIdx >= 0 &&
    focusedOpenIdx < 3 &&
    current[focusedOpenIdx] !== null &&
    playerFitsSlot(cand, openTypes[focusedOpenIdx])
  ) {
    const next = [...current];
    next[focusedOpenIdx] = cand.id;
    const validPack = matchPlayersToSlots(next.filter(Boolean).map(resolveFinal24Player), openTypes);
    if (validPack) return { ok: true, recalledIds: next, placedIndex: focusedOpenIdx, player: cand };
  }

  // Auto-route into the best-matching empty slot (exact position > FLEX > spillover; C prefers FLEX over F!)
  let bestEmptyIdx = -1;
  let bestEmptyPref = -1;
  for (let oi = 0; oi < 3; oi++) {
    if (current[oi] !== null) continue;
    const pref = getSlotPreferenceScore(cand, openTypes[oi]);
    if (pref < 0) continue;
    const tieBetter = pref === bestEmptyPref && oi === focusedOpenIdx;
    if (pref > bestEmptyPref || tieBetter) {
      bestEmptyPref = pref;
      bestEmptyIdx = oi;
    }
  }
  if (bestEmptyIdx >= 0) {
    const next = [...current];
    next[bestEmptyIdx] = cand.id;
    return { ok: true, recalledIds: next, placedIndex: bestEmptyIdx, player: cand };
  }

  // Bipartite re-packing with existing filled picks + candidate (replacing focused slot if full)
  const others = current
    .map((id, idx) => (idx === focusedOpenIdx ? null : id))
    .filter(Boolean)
    .map(resolveFinal24Player);
  const all = [...others, cand];
  const packed = matchPlayersToSlots(all, openTypes);
  if (!packed) {
    return { ok: false, error: `No open guard/forward spot left for ${cand.name}.` };
  }
  const nextIds = packed.map((p) => (p ? p.id : null));
  const placedIndex = nextIds.indexOf(cand.id);
  return { ok: true, recalledIds: nextIds, placedIndex, player: cand };
}

// Validate a full 3-player recall submission (post-pick, zero spoiler hints)
export function validateFinal24Submission(puzzle, recalledIds, blockedIds = []) {
  if (!Array.isArray(recalledIds) || recalledIds.length !== 3) {
    return { ok: false, error: 'Fill all 3 open spots before running the play.' };
  }
  const blocked = new Set(blockedIds || []);
  const lockedIds = new Set(puzzle.lockedPair.map((p) => p.id));
  const seen = new Set();
  const players = [];

  for (const rawId of recalledIds) {
    if (!rawId || typeof rawId !== 'string') {
      return { ok: false, error: 'Fill all 3 open spots before running the play.' };
    }
    if (lockedIds.has(rawId)) {
      return { ok: false, error: 'That player is already locked in your five.' };
    }
    if (seen.has(rawId)) {
      return { ok: false, error: 'No duplicate players across your five.' };
    }
    if (blocked.has(rawId)) {
      return { ok: false, error: "You forfeited that player earlier — pick someone else." };
    }
    const p = resolveFinal24Player(rawId);
    if (!p) return { ok: false, error: "Couldn't recognize one of your picks." };
    seen.add(rawId);
    players.push(p);
  }

  // Position check across remaining G/G/F/F/FLEX slots
  const layout = getLineupSlotLayout(puzzle.lockedPair);
  if (!matchPlayersToSlots(players, layout.openSlotTypes)) {
    return { ok: false, error: 'Lineup needs valid guards and forwards for G / G / F / F / FLEX.' };
  }

  // Theme eligibility (locked teammates are excluded from rule checks!)
  const theme = THEME_RULES.find((t) => t.id === puzzle.themeId);
  if (theme) {
    for (const p of players) {
      if (!theme.test(p)) {
        return { ok: false, error: `${p.name} doesn't qualify for "${theme.label}".` };
      }
    }
  }

  // Star cap check (lead with the displayed named cap before the secondary superstar check)
  if (puzzle.starCapId && puzzle.starCapId !== 'freestyle') {
    const cap = STAR_CAPS.find((c) => c.id === puzzle.starCapId);
    if (cap) {
      if (!cap.check(players)) {
        return { ok: false, error: cap.failMsg };
      }
      if (players.filter((p) => p.underdogTier === 15).length > 1) {
        return { ok: false, error: 'Too many superstars — Max 1 superstar (All-NBA / 3× All-Star) also applies today.' };
      }
    }
  }

  return { ok: true, players };
}

// Validate a single candidate pick immediately upon selection so capped/ineligible
// players never enter a slot — keeps the input open for instant retry with red shake.
export function validateFinal24PartialPick(puzzle, currentRecalledIds, focusedOpenIdx, candidateId, blockedIds = []) {
  const blocked = new Set((blockedIds || []).map(String));
  if (blocked.has(String(candidateId))) {
    return { ok: false, error: 'You forfeited that player earlier — pick someone else.' };
  }
  const placed = placePlayerInLineup(puzzle.lockedPair, currentRecalledIds, focusedOpenIdx, candidateId);
  if (!placed.ok) return placed;

  const pickedPlayers = placed.recalledIds
    .filter(Boolean)
    .map((id) => resolveFinal24Player(id))
    .filter(Boolean);

  // Theme eligibility
  const theme = THEME_RULES.find((t) => t.id === puzzle.themeId);
  if (theme && !theme.test(placed.player)) {
    return { ok: false, error: `${placed.player.name} doesn't qualify for "${theme.label}".` };
  }

  // Monotonic star cap checks (lead with displayed named cap before secondary superstar check)
  if (puzzle.starCapId && puzzle.starCapId !== 'freestyle') {
    const cap = STAR_CAPS.find((c) => c.id === puzzle.starCapId);
    if (cap) {
      if (!cap.check(pickedPlayers)) {
        return { ok: false, error: cap.failMsg };
      }
      if (pickedPlayers.filter((p) => p.underdogTier === 15).length > 1) {
        return { ok: false, error: 'Too many superstars — Max 1 superstar (All-NBA / 3× All-Star) also applies today.' };
      }
    }
  }

  return { ok: true, recalledIds: placed.recalledIds, placedIndex: placed.placedIndex, player: placed.player };
}

// --- Full 5-Man Role Auto-Assign (All 120 Permutations, Canonical Tie-Break) ---
const PERMS_5 = (() => {
  const out = [];
  const arr = [0, 1, 2, 3, 4];
  function permute(k) {
    if (k === 1) { out.push(arr.slice()); return; }
    permute(k - 1);
    for (let i = 0; i < k - 1; i++) {
      const swapIdx = k % 2 === 0 ? i : 0;
      const tmp = arr[swapIdx]; arr[swapIdx] = arr[k - 1]; arr[k - 1] = tmp;
      permute(k - 1);
    }
  }
  permute(5);
  return out;
})();

function roleScoreForPlay(p, role, playId) {
  if (role === 'handler') {
    const base = 0.35 * p.creation + 0.25 * p.ballSecurity + 0.25 * p.passing + 0.15 * p.rimPressure;
    if (playId === 'iso') return base * 1.25 + 0.15 * p.pullup;
    if (playId === 'pnr') return base * 1.15 + 0.12 * p.passing;
    return (0.55 * p.passing + 0.30 * p.ballSecurity + 0.15 * p.creation) * 0.78;
  }
  if (role === 'screener') {
    const base = 0.35 * p.screenQuality + 0.25 * p.rimPressure + 0.20 * (p.heightIn - 72) / 14 + 0.20 * p.shortRoll;
    if (playId === 'pnr') return (0.30 * p.screenQuality + 0.36 * p.rimPressure + 0.18 * p.rimPct + 0.16 * p.cutting) * 1.25;
    if (playId === 'flare') return base * 1.05 + 0.10 * p.screenQuality;
    return base * 0.70;
  }
  if (role === 'finisher') {
    if (playId === 'flare') return 0.40 * p.catchShoot + 0.26 * p.gravity + 0.22 * (p.threePct * 2) + 0.12 * p.offBall;
    if (playId === 'pnr') return 0.34 * p.catchShoot + 0.26 * p.gravity + 0.20 * p.cutting + 0.20 * p.rimPct;
    return 0.35 * p.catchShoot + 0.25 * p.gravity + 0.25 * p.creation + 0.15 * p.rimPct;
  }
  if (role === 'inbounder') {
    return 0.45 * p.passing + 0.30 * p.ballSecurity + 0.15 * clamp((p.heightIn - 72) / 14, 0, 1) + 0.10 * (1 - p.tunnelVision);
  }
  // spacer
  return 0.45 * p.gravity + 0.30 * p.catchShoot + 0.15 * p.offBall + 0.10 * p.passing;
}

export function assignFinal24Roles(fiveInput, playId = 'flare') {
  // Sort canonically by id so output is 100% invariant to input order!
  const five = fiveInput
    .map((p) => (p.sim ? p.sim : normalizeSimPlayer(p)))
    .slice(0, 5)
    .sort((a, b) => a.id.localeCompare(b.id));

  // Precompute 5x5 score matrix
  const mat = new Array(5);
  for (let pi = 0; pi < 5; pi++) {
    mat[pi] = new Array(5);
    for (let ri = 0; ri < 5; ri++) {
      mat[pi][ri] = roleScoreForPlay(five[pi], FINAL24_ROLES[ri], playId);
    }
  }

  let bestScore = -Infinity;
  let bestPerm = PERMS_5[0];
  let bestKey = '';

  const rw = playId === 'flare'
    ? [0.75, 1.00, 1.65, 0.68, 0.88]
    : playId === 'pnr'
      ? [1.30, 1.45, 1.02, 0.45, 0.90]
      : [1.45, 0.80, 1.05, 0.72, 1.00];

  for (let k = 0; k < 120; k++) {
    const perm = PERMS_5[k];
    // perm[roleIdx] = playerIdx
    const h = five[perm[0]];
    const sc = five[perm[1]];
    const f = five[perm[2]];
    let s =
      mat[perm[0]][0] * rw[0] +
      mat[perm[1]][1] * rw[1] +
      mat[perm[2]][2] * rw[2] +
      mat[perm[3]][3] * rw[3] +
      mat[perm[4]][4] * rw[4];

    // Pairwise interaction synergy terms
    if (playId === 'flare') s += 0.14 * h.passing * f.catchShoot + 0.16 * sc.screenQuality * f.gravity;
    else if (playId === 'pnr') s += 0.22 * h.passing * sc.rimPressure + 0.15 * sc.shortRoll * five[perm[4]].gravity;
    else s += 0.18 * h.creation * five[perm[4]].gravity + 0.10 * h.passing * f.catchShoot;

    const tieKey = `${h.id}|${sc.id}|${f.id}|${five[perm[3]].id}|${five[perm[4]].id}`;
    if (s > bestScore + 1e-12 || (Math.abs(s - bestScore) <= 1e-12 && tieKey < bestKey)) {
      bestScore = s;
      bestPerm = perm;
      bestKey = tieKey;
    }
  }

  return {
    handler: five[bestPerm[0]],
    screener: five[bestPerm[1]],
    finisher: five[bestPerm[2]],
    inbounder: five[bestPerm[3]],
    spacer: five[bestPerm[4]],
    ordered: [five[bestPerm[0]], five[bestPerm[1]], five[bestPerm[2]], five[bestPerm[3]], five[bestPerm[4]]],
    roleById: {
      [five[bestPerm[0]].id]: 'Handler',
      [five[bestPerm[1]].id]: 'Screener',
      [five[bestPerm[2]].id]: 'Finisher',
      [five[bestPerm[3]].id]: 'Inbounder',
      [five[bestPerm[4]].id]: 'Spacer',
    },
  };
}

// --- Continuation Value V(d, t, p, b) (§9.5) ---
// Estimates win probability after the controlled possession ends with scoreDiff d,
// timeRemaining t (seconds), and opponent having possession (oppHasBall = true).
export function continuationWinValue(scoreDiff, timeLeftSec, oppHasBall = true) {
  const t = Math.max(0, finite(timeLeftSec, 0));
  if (t <= 0.3) {
    if (scoreDiff > 0) return 1.0;
    if (scoreDiff === 0) return 0.50;
    return 0.0;
  }
  if (!oppHasBall) {
    // Offensive recovery (rare)
    if (scoreDiff > 0) return clamp(0.88 + 0.08 * (1 - t / 24), 0.85, 0.99);
    if (scoreDiff === 0) return clamp(0.55 + 0.08 * (1 - t / 24), 0.52, 0.72);
    return clamp(0.28 + 0.10 * (1 - t / 24), 0.12, 0.45);
  }
  // Opponent has ball with t seconds left (realistic late-game scoring chance ~0.35-0.48 per short trip)
  const oppScoreProb = clamp(0.06 + 0.042 * Math.sqrt(t) + Math.min(0.26, t * 0.018), 0.05, 0.46);
  const oppThreeShare = t <= 3.0 ? 0.55 : 0.35;
  const opp2Prob = oppScoreProb * (1 - oppThreeShare);
  const opp3Prob = oppScoreProb * oppThreeShare;
  const oppMissProb = Math.max(0, 1 - opp2Prob - opp3Prob);

  if (scoreDiff >= 3) return clamp(oppMissProb + opp2Prob * 0.96 + opp3Prob * 0.50, 0.78, 0.99);
  if (scoreDiff === 2) return clamp(oppMissProb + opp2Prob * 0.50 + opp3Prob * 0.0, 0.58, 0.96);
  if (scoreDiff === 1) return clamp(oppMissProb + opp2Prob * 0.0 + opp3Prob * 0.0, 0.54, 0.95);
  if (scoreDiff === 0) return clamp(oppMissProb * 0.50, 0.25, 0.48);
  return clamp(0.04 * (t / 15), 0.0, 0.08);
}

// --- Scoring Formula (Exact Locked Specification) ---
export function computeFinal24Score({ winProb, recalledTiers, targetWinProb = 50, winBonus = 0 }) {
  const tiers = [0, 1, 2].map((i) => {
    const v = recalledTiers?.[i];
    return Number.isFinite(v) && v > 0 ? v : 0;
  });
  const avgUnderdog = (tiers[0] + tiers[1] + tiers[2]) / 3;
  const multiplier = 1 + UNDERDOG_WEIGHT * (avgUnderdog / 100); // unrounded!
  const wp = Math.max(0, Math.min(100, Math.round(finite(winProb, 0))));
  const score = Math.round((wp * multiplier + winBonus) * 10) / 10;
  const status = wp >= targetWinProb ? 'CLEARED' : 'SHORT';
  return {
    winProb: wp,
    avgUnderdog,
    multiplier,
    multiplierDisplay: multiplier.toFixed(2),
    score,
    status,
    targetWinProb,
    winBonus,
    formulaText: `${wp}% × ${multiplier.toFixed(2)}${winBonus ? ` + ${winBonus} for the win` : ''} = ${score.toFixed(1)}`,
  };
}

const teamAverage = (players, skills) =>
  players.reduce((sum, p) => sum + skills.reduce((a, k) => a + p[k], 0) / skills.length, 0) / players.length;

// Chance of winning a full overtime: creation and defense over five minutes, not one shot.
export function getFinal24OvertimeChance(five) {
  const offense = teamAverage(five, ['creation', 'passing', 'rimPressure', 'ballSecurity']);
  const defense = teamAverage(five, ['perimeterDefense', 'interiorDefense', 'helpDefense', 'defensiveRebound']);
  return clamp(sigmoid(((offense + defense) / 2 - OT_AVERAGE) * OT_SPREAD) * 100, 25, 80);
}

// Turns execution quality into the chance that call's shot falls. Tuned with the overtime numbers below so
// each call is the better one for about half of lineups (scripts/verify-final24-down2.mjs checks this).
const CALL_CURVES = {
  three: { center: 0.508, low: 8, high: 62 },
  two: { center: 0.493, low: 42, high: 84 },
};
const OT_AVERAGE = 0.45;
const OT_SPREAD = 24;

// Result wording shared by every result badge. Runs saved before Down 2 have no outcome.
export function getFinal24ResultLabel({ made, outcome, clockLeft }) {
  if (outcome === 'win') return 'WIN';
  if (outcome === 'ot-win') return 'WIN IN OT';
  if (outcome === 'ot-loss') return 'LOSS IN OT';
  if (outcome === 'loss') return 'LOSS';
  return made ? `✓ MADE · ${Number(clockLeft ?? 0.4).toFixed(1)}s` : '✕ MISS';
}

// Stratified common-random-numbers generator for 100 deterministic trials (<1ms!)
function buildStratifiedScenarios(seedKey) {
  const rng = createSfc32(`f24-crn:${seedKey}`);
  const STREAMS = ['inbound', 'action', 'help', 'pass', 'shot', 'foul', 'reb', 'time'];
  const scenarios = Array.from({ length: 100 }, (_, i) => ({ idx: i }));
  for (const s of STREAMS) {
    const perm = Array.from({ length: 100 }, (_, i) => i);
    for (let i = 99; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = perm[i]; perm[i] = perm[j]; perm[j] = tmp;
    }
    for (let i = 0; i < 100; i++) {
      scenarios[i][s] = (perm[i] + rng()) / 100;
    }
  }
  return scenarios;
}

// 100-Trial Tactical Clutch Evaluator (<5ms, CRN + Stratified + Conditional Expectation + V(d,t,p,b))
export function evaluateFinal24(puzzle, recalledIds, playId = 'flare', opts = {}) {
  const scenario = puzzle.scenario || FINAL24_SCENARIOS.down1;
  const call = scenario.id === 'down2' ? resolveFinal24Call(playId) : null;
  const play = call || PLAY_BY_ID.get(playId) || FINAL24_PLAYS[0];
  const action = call ? call.action : play.id;
  // Down 2, the possession only measures how good the shot is; what a make is worth is applied after.
  const deficit = call ? 1 : scenario.deficit;
  const clockStart = scenario.clockSeconds || 24.0;
  const defense = puzzle.defense?.players?.[0]?.sim ? puzzle.defense : resolveDefense(puzzle.defenseId);
  const recalledPlayers = (recalledIds || []).map((id) => resolveFinal24Player(id)).filter(Boolean);
  const five = [...puzzle.lockedPair, ...recalledPlayers].slice(0, 5);
  const roles = assignFinal24Roles(five, action);

  // Compile lineup contexts once
  const offCtx = compileLineupContext(roles.ordered, { primaryId: roles.handler.id });
  const defCtx = compileLineupContext(defense.players.map((p) => p.sim), {
    coverage: defense.coverage,
    teamDefMod: defense.teamDefMod,
  });

  // Sort defenders canonically for matchup lookups
  const defByHeight = defense.players
    .slice()
    .sort((a, b) => b.sim.heightIn - a.sim.heightIn || a.id.localeCompare(b.id));
  const rimAnchor = defByHeight[0];
  const poaDefender = defByHeight[defByHeight.length - 1];
  const wingDefender = defByHeight[1] || poaDefender;

  const scenarios = buildStratifiedScenarios(`${puzzle.seed || puzzle.dateKey || 'daily'}:${defense.id}:${deficit}`);
  let totalValue = 0;

  // Causal diagnostic counters (occurrences + counterfactual win-prob pp loss)
  const diag = {
    spacing: { count: 0, loss: 0 },
    creation: { count: 0, loss: 0 },
    tunnel: { count: 0, loss: 0 },
    screen: { count: 0, loss: 0 },
    noRim: { count: 0, loss: 0 },
    shakyFt: { count: 0, loss: 0 },
    rimProtect: { count: 0, loss: 0 },
    clock: { count: 0, loss: 0 },
  };

  const h = roles.handler;
  const sc = roles.screener;
  const fin = roles.finisher;
  const inb = roles.inbounder;
  const sp = roles.spacer;

  // Spacing context & off-ball gravity read
  const nonShooters = roles.ordered.filter((p) => p.gravity < 0.34);
  const eliteSpacers = roles.ordered.filter((p) => p.gravity >= 0.68);
  const spacingPenalty = Math.max(0, offCtx.spacing.extraHelp);

  for (let i = 0; i < 100; i++) {
    const u = scenarios[i];

    // 1. Inbound safety (rare 5s violation or deflection)
    const inboundErrP = clamp(0.015 + (0.50 - inb.passing) * 0.045 + (0.50 - inb.ballSecurity) * 0.035, 0.006, 0.085);
    if (u.inbound < inboundErrP) {
      totalValue += continuationWinValue(-deficit, clockStart - 1.5, true);
      diag.creation.count++;
      diag.creation.loss += 0.45;
      continue;
    }

    // Hold-for-the-last-shot release window: concentrated around 0.2–2.2s so a made bucket
    // isn't arbitrarily drained by an unrealistic full opponent possession.
    const playClockBias = action === 'iso' ? -0.18 : action === 'pnr' ? 0.14 : 0.0;
    let timeLeft = clamp(1.15 + playClockBias + (u.time - 0.5) * 1.9, 0.2, 2.2);
    if (timeLeft < 0.45) {
      diag.clock.count++;
      diag.clock.loss += 0.04;
    }

    // 2. Determine play action outcome, shooter, zone, contest & defender
    let shooter = fin;
    let zone = action === 'flare' ? 'three' : action === 'pnr' ? 'rim' : 'mid';
    let defender = wingDefender.sim;
    let isAssisted = false;
    let isBailout = false;
    let shotBonus = 0;
    let helpHit = false;

    if (action === 'flare') {
      // Flare screen separation (§9.3)
      const pSep = sigmoid(-0.45 + 1.35 * fin.catchShoot + 1.05 * sc.screenQuality + 0.65 * h.passing - 1.15 * (wingDefender.sim.screenNavigation - 0.40) - 0.55 * (defense.coverage === 'switch' ? 0.65 : 0.2));
      if (u.action < pSep) {
        shooter = fin;
        zone = 'three';
        isAssisted = true;
        shotBonus = 0.22 + (sp.gravity - 0.45) * 0.22;
      } else {
        diag.screen.count++;
        diag.screen.loss += 0.09;
        // Fallback: handler attacks closeout or kicks to spacer
        if (u.pass < h.passing * 0.72 && sp.gravity >= 0.48) {
          shooter = sp;
          zone = 'three';
          isAssisted = true;
          shotBonus = 0.06;
        } else {
          shooter = h;
          zone = u.shot < 0.52 ? 'mid' : 'three';
          isBailout = h.creation < 0.42;
          defender = poaDefender.sim;
        }
      }
    } else if (action === 'pnr') {
      // Pick-and-roll vs coverage
      const blitzTrap = defense.coverage === 'blitz';
      const pDrive = sigmoid(-0.15 + 1.25 * h.creation + 0.90 * sc.screenQuality + 0.55 * h.rimPressure - 0.85 * (poaDefender.sim.perimeterDefense - 0.45) - (spacingPenalty * 2.2));
      if (blitzTrap) {
        const pEsc = sigmoid(0.30 + 1.35 * (h.ballSecurity - 0.45) + 1.20 * (h.passing - 0.45) + 1.0 * (sc.shortRoll - 0.42) - 1.25 * h.tunnelVision);
        if (u.action >= pEsc) {
          const tovP = clamp(0.26 + (h.hasFlawTunnelVision ? 0.14 : 0), 0.12, 0.48);
          if (u.pass < tovP) {
            totalValue += continuationWinValue(-deficit, timeLeft, true);
            diag.tunnel.count++;
            diag.tunnel.loss += 0.48;
            continue;
          }
          isBailout = true;
          shooter = h;
          zone = 'mid';
        } else {
          // Escaped trap -> 4v3 short roll or open kick-out!
          if (u.help < 0.52 && (fin.gravity > 0.48 || sp.gravity > 0.52)) {
            shooter = fin.gravity >= sp.gravity ? fin : sp;
            zone = 'three';
            isAssisted = true;
            shotBonus = 0.24;
          } else {
            shooter = sc;
            zone = 'rim';
            isAssisted = true;
            shotBonus = 0.20;
            defender = rimAnchor.sim;
          }
        }
      } else if (u.action < pDrive) {
        // Handler got downhill! Check off-ball help driven by non-shooters
        const pHelp = clamp(0.28 + spacingPenalty * 1.65 + (rimAnchor.sim.helpDefense - 0.45) * 0.45, 0.12, 0.88);
        helpHit = u.help < pHelp;
        if (helpHit) {
          diag.spacing.count += (nonShooters.length >= 2 ? 1 : 0);
          diag.spacing.loss += (nonShooters.length >= 2 ? 0.08 : 0);
          const pKick = sigmoid(-0.40 + 2.1 * h.passing + 1.0 * Math.max(fin.gravity, sp.gravity) - 1.8 * h.tunnelVision);
          if (u.pass < pKick && Math.max(fin.gravity, sp.gravity) >= 0.40) {
            shooter = fin.gravity >= sp.gravity ? fin : sp;
            zone = 'three';
            isAssisted = true;
            shotBonus = 0.18 + (eliteSpacers.length >= 2 ? 0.08 : 0);
          } else {
            if (h.hasFlawTunnelVision) { diag.tunnel.count++; diag.tunnel.loss += 0.10; }
            shooter = h;
            zone = 'rim';
            defender = rimAnchor.sim;
            shotBonus = -0.06;
            diag.rimProtect.count++;
            diag.rimProtect.loss += 0.08;
          }
        } else {
          shooter = h;
          zone = defense.coverage === 'drop' && h.pullup > 0.58 && u.shot > 0.58 ? 'three' : 'rim';
          shotBonus = defense.coverage === 'drop' && zone === 'three' ? 0.18 : 0.12;
          defender = zone === 'rim' ? rimAnchor.sim : poaDefender.sim;
        }
      } else {
        // Contested pull-up or stalled PnR
        diag.creation.count++;
        diag.creation.loss += 0.07;
        shooter = h;
        zone = u.shot < 0.45 ? 'mid' : 'three';
        isBailout = h.creation < 0.45;
        defender = poaDefender.sim;
      }
    } else {
      // ISO Clear-Out
      const pBeat = sigmoid(-0.20 + 1.45 * h.creation + 0.55 * h.rimPressure - 1.05 * (poaDefender.sim.perimeterDefense - 0.45) - spacingPenalty * 1.4);
      if (u.action < pBeat) {
        shooter = h;
        const pHelp = clamp(0.24 + spacingPenalty * 1.5, 0.10, 0.85);
        helpHit = u.help < pHelp;
        if (helpHit && offCtx.teamRimPressure >= 0.42) {
          const pKick = sigmoid(-0.45 + 2.0 * h.passing + 1.0 * fin.gravity - 1.8 * h.tunnelVision);
          if (u.pass < pKick && fin.gravity >= 0.45) {
            shooter = fin;
            zone = 'three';
            isAssisted = true;
            shotBonus = 0.16;
          } else {
            if (h.hasFlawTunnelVision) { diag.tunnel.count++; diag.tunnel.loss += 0.09; }
            zone = 'rim';
            defender = rimAnchor.sim;
            diag.rimProtect.count++;
            diag.rimProtect.loss += 0.07;
          }
        } else {
          zone = deficit >= 3 ? 'three' : (u.shot < 0.48 ? 'rim' : u.shot < 0.78 ? 'mid' : 'three');
          shotBonus = 0.12;
          defender = zone === 'rim' ? rimAnchor.sim : poaDefender.sim;
        }
      } else {
        diag.creation.count++;
        diag.creation.loss += 0.09;
        shooter = h;
        zone = deficit >= 3 ? 'three' : (u.shot < 0.55 ? 'mid' : 'three');
        isBailout = true;
        defender = poaDefender.sim;
      }
    }

    if (call?.id === 'three') zone = 'three';
    if (call?.id === 'two' && zone === 'three') zone = 'mid';

    // No rim pressure check
    if (offCtx.teamRimPressure < 0.36 && zone === 'three') {
      diag.noRim.count++;
      diag.noRim.loss += 0.05;
      shotBonus -= 0.08;
    }

    // Turnover check on contested dribble/pass
    const liveTovP = clamp(
      shooter.turnoverRate * 0.62 + offCtx.spacing.tov * 0.9 + (isBailout ? 0.045 : 0) + (offCtx.usageConflict * 0.025),
      0.03,
      0.22
    );
    if (u.pass > 1 - liveTovP) {
      totalValue += continuationWinValue(-deficit, timeLeft, true);
      continue;
    }

    // 3. Conditional Expectation over Coherent Shot/Block/Foul/And-One Partition + ORB!
    const part = computeShotPartition({
      shooter,
      zone,
      defender,
      helper: helpHit ? rimAnchor.sim : null,
      helped: helpHit,
      spacing: offCtx.spacing,
      offCtx,
      defCtx,
      isAssisted,
      isBailout,
      mismatchAdv: defense.coverage === 'switch' ? clamp((shooter.heightIn - defender.heightIn) / 16, 0, 0.35) : 0,
      coverageRimDelta: defense.coverage === 'drop' ? -0.10 : 0,
      coverageMidDelta: 0,
      coverageThreeDelta: defense.coverage === 'drop' ? 0.08 : -0.02,
      wearPenaltyLogit: 0,
      shotQualityBonus: shotBonus,
    });

    const vMake = continuationWinValue(part.points - deficit, timeLeft, true);
    const vOrbChance = timeLeft >= 1.5
      ? clamp(0.18 + (offCtx.avgOreb - defCtx.avgDreb) * 0.25, 0.10, 0.30) * (deficit <= 1 ? 0.38 : 0.24)
      : 0;
    const vMiss = vOrbChance;

    // Exact FT conditional expectation (honors real Shaky FT%!)
    const pFt = shooter.ftPctSim;
    let vFoul = 0;
    if (zone === 'three') {
      // 3 FTs
      const p3 = pFt ** 3;
      const p2 = 3 * pFt ** 2 * (1 - pFt);
      const p1 = 3 * pFt * (1 - pFt) ** 2;
      vFoul = p3 * continuationWinValue(3 - deficit, timeLeft, true)
        + p2 * continuationWinValue(2 - deficit, timeLeft, true)
        + p1 * continuationWinValue(1 - deficit, timeLeft, true);
    } else {
      const p2 = pFt * pFt;
      const p1 = 2 * pFt * (1 - pFt);
      vFoul = p2 * continuationWinValue(2 - deficit, timeLeft, true)
        + p1 * continuationWinValue(1 - deficit, timeLeft, true);
    }
    if (shooter.hasFlawShakyFT && part.f >= 0.10) {
      diag.shakyFt.count++;
      diag.shakyFt.loss += (0.80 - pFt) * 0.35;
    }

    const vAndOne = pFt * continuationWinValue(part.points + 1 - deficit, timeLeft, true)
      + (1 - pFt) * vMake;

    // Conditional expectation for this trial (ultra-low variance!)
    const trialV =
      part.pCleanMake * vMake
      + part.pAndOne * vAndOne
      + part.pMissFoul * vFoul
      + (part.pMiss + part.pBlock) * vMiss;

    totalValue += trialV;
  }

  // Calibrated tactical execution & synergy curve (keeps possessionKernel untouched):
  // - Raw single-possession EV is compressed (~0.35–0.58 against historic defenses).
  // - Combine raw EV with continuous spacing, gravity, role execution, and play-call fit
  //   so weak/clunky fits land < 45%, solid balanced fits hit 55%–75%, and elite synergy
  //   with the optimal play-call genuinely breaks 90%+.
  const rawAvgEv = clamp(totalValue / 100, 0, 1);
  const spacingScore = clamp(1 - spacingPenalty * 2.5, 0, 1);
  const avgGravity = roles.ordered.reduce((s, p) => s + p.gravity, 0) / 5;
  const avgShooting = roles.ordered.reduce((s, p) => s + p.catchShoot, 0) / 5;
  const playExecScore = action === 'flare'
    ? (0.40 * fin.catchShoot + 0.25 * sc.screenQuality + 0.20 * h.passing + 0.15 * sp.gravity)
    : action === 'pnr'
      ? (0.34 * h.creation + 0.24 * h.passing + 0.22 * sc.screenQuality + 0.20 * Math.max(sc.rimPressure, fin.gravity))
      : (0.48 * h.creation + 0.20 * h.pullup + 0.18 * sp.gravity + 0.14 * (1 - h.tunnelVision));
  const clogPenalty = Math.max(0, nonShooters.length - 1) * 0.035;
  const rawQuality =
    0.34 * rawAvgEv +
    0.26 * playExecScore +
    0.16 * spacingScore +
    0.12 * avgGravity +
    0.10 * avgShooting +
    0.10 * h.creation -
    clogPenalty;
  const rawWinProb = clamp(sigmoid((rawQuality - 0.508) * 10.6) * 100, 12, 96);

  // Down 2: a made 3 wins; a made 2 still has to win overtime
  let winProb = rawWinProb;
  let makeChance = null;
  let overtimeChance = null;
  if (call) {
    const curve = CALL_CURVES[call.id];
    makeChance = Math.round(curve.low + (curve.high - curve.low) * sigmoid((rawQuality - curve.center) * 10.6));
    if (call.id === 'two') overtimeChance = Math.round(getFinal24OvertimeChance(roles.ordered));
    winProb = overtimeChance == null ? makeChance : (makeChance * overtimeChance) / 100;
  }

  const replaySeedIds = call ? recalledIds.slice().sort() : recalledIds; // same five, same result
  const repRng = createSfc32(`f24-replay:${puzzle.seed || puzzle.dateKey}:${replaySeedIds.join(',')}:${play.id}`);
  const shotRoll = repRng() * 100;
  const made = shotRoll < (makeChance ?? Math.round(winProb));
  const outcome = !call ? undefined
    : !made ? 'loss'
    : call.id === 'three' ? 'win'
    : repRng() * 100 < overtimeChance ? 'ot-win' : 'ot-loss';
  const won = Boolean(outcome?.endsWith('win'));

  const scoring = computeFinal24Score({
    winProb,
    winBonus: won ? FINAL24_WIN_BONUS : 0,
    recalledTiers: [0, 1, 2].map((i) => recalledPlayers[i]?.underdogTier ?? 0),
    targetWinProb: scenario.targetWinProb,
  });

  // Select single causal 1-line diagnostic (>= 10 occurrences && > 2 pp impact)
  const diagCandidates = [
    { key: 'spacing', loss: diag.spacing.loss, count: diag.spacing.count, text: `${nonShooters.length} non-shooters let ${rimAnchor.name} camp in the paint.` },
    { key: 'tunnel', loss: diag.tunnel.loss, count: diag.tunnel.count, text: `Pressure on ${h.name} forced tough looks despite open shooters.` },
    { key: 'screen', loss: diag.screen.loss, count: diag.screen.count, text: `${wingDefender.name} blew up the screen before ${fin.name} got clean space.` },
    { key: 'creation', loss: diag.creation.loss, count: diag.creation.count, text: `Nobody consistently beat ${poaDefender.name} off the bounce.` },
    { key: 'noRim', loss: diag.noRim.loss, count: diag.noRim.count, text: `The defense stayed home because nobody threatened the rim.` },
    { key: 'shakyFt', loss: diag.shakyFt.loss, count: diag.shakyFt.count, text: `You drew contact, but shaky free-throw shooting cost value.` },
    { key: 'rimProtect', loss: diag.rimProtect.loss, count: diag.rimProtect.count, text: `${rimAnchor.name} swallowed drives at the rim when help slid over.` },
    { key: 'clock', loss: diag.clock.loss, count: diag.clock.count, text: `Slow initiation squeezed the release window near the buzzer.` },
  ].filter((d) => d.count >= 10 && d.loss > 2.0);

  diagCandidates.sort((a, b) => b.loss - a.loss);
  const takeaway = diagCandidates[0]?.text
    || (eliteSpacers.length >= 2
      ? `Off-ball gravity from ${eliteSpacers.slice(0, 2).map((p) => p.name.split(' ').slice(-1)[0]).join(' & ')} stretched ${defense.name} and opened clean looks.`
      : scoring.winProb >= (call ? 45 : 75)
        ? `Sharp execution against ${defense.name} — spacing, ball movement, and role fit opened a great look.`
        : scoring.winProb >= (call ? 30 : 50)
          ? `Solid look against ${defense.name}'s coverage — room to climb with sharper spacing or a better play call.`
          : `Tough look against ${defense.name}'s coverage — tighten the spacing or find a stronger closer.`);

  // Representative 24.0s replay trace for court animation + ShotclockBackboard climax
  const pnrRoller = (sc.rimPressure + sc.rimPct) >= (fin.rimPressure + fin.rimPct) ? sc : fin;
  const repShooter = action === 'flare' ? fin : action === 'pnr' ? (repRng() < 0.55 ? h : pnrRoller) : h;
  const repZone = action === 'flare' ? 'three' : action === 'pnr' ? 'rim' : ('mid');
  const repPts = repZone === 'three' ? 3 : 2;
  const clockLeft = Number((0.2 + repRng() * 1.4).toFixed(1));
  const spacingLine = eliteSpacers.length >= 2
    ? `Off-ball gravity from ${eliteSpacers[0].name} and ${eliteSpacers[1].name} pins the corners wide.`
    : nonShooters.length >= 2
      ? `With ${nonShooters.length} non-shooters on the floor, ${rimAnchor.name} hugs the paint.`
      : `Both wings space the arc so ${defense.name} has to pick its poison.`;

  const replay = {
    made,
    outcome,
    points: made ? repPts : 0,
    zone: repZone,
    shooterName: repShooter.name,
    shooterId: repShooter.id,
    clockLeft,
    buzzerBeater: clockLeft <= 0.6,
    finalScoreYou: scenario.scoreYou + (made ? repPts : 0) + (outcome === 'ot-win' ? 9 : outcome === 'ot-loss' ? 6 : 0),
    finalScoreOpp: scenario.scoreOpp + (outcome === 'ot-win' ? 6 : outcome === 'ot-loss' ? 9 : 0),
    playByPlay: [
      { clock: '18.2s', wp: Math.max(12, scoring.winProb - 16), text: `${h.name} brings it across as ${spacingLine}` },
      { clock: '09.4s', wp: Math.max(15, scoring.winProb - 7), text: `${sc.name} sets the angle ${call ? 'up top' : `off ${play.name}`}, pulling ${rimAnchor.name} into space.` },
      { clock: `${(clockLeft + 2.1).toFixed(1)}s`, wp: scoring.winProb, text: `${repShooter.name} rises for the ${repZone === 'three' ? 'go-ahead three' : call ? 'game-tying two' : repZone === 'rim' ? 'contested finish' : 'pull-up jumper'} over ${made ? 'a late closeout' : 'tight contest'}…` },
    ],
  };

  return {
    ...scoring,
    makeChance,
    overtimeChance,
    playId: play.id,
    playName: play.name,
    playSubtitle: play.subtitle,
    takeaway,
    roles: roles.roleById,
    roleList: FINAL24_ROLES.map((r) => ({ role: r, id: roles[r].id, name: roles[r].name })),
    recalledBreakdown: recalledPlayers.map((p) => ({
      id: p.id,
      name: p.name,
      underdogTier: p.underdogTier,
      primaryStrength: p.primaryStrength,
      primaryFlaw: p.primaryFlaw,
      role: roles.roleById[p.id] || 'Spacer',
    })),
    replay,
    ...(opts.debug ? { rawQuality } : {}),
  };
}

// --- Balanced Locked-Pair + Anti-OP Daily Puzzle Generator ---
const PAIR_ROTATIONS = [['G', 'F'], ['G', 'C'], ['F', 'C']];
const DOUBLE_BANNED_FLAWS = new Set(['Non-shooter', 'Tunnel vision', 'Shaky FT%']);

function pickTierPair(rng) {
  // ~45% 95+95, ~35% 95+70, ~10% 70+70, ~10% 95+40 (hard ban: NEVER 15, NEVER 40+40, NEVER 40+70)
  const r = rng();
  if (r < 0.45) return [95, 95];
  if (r < 0.80) return [95, 70];
  if (r < 0.90) return [70, 70];
  return [95, 40];
}

function flawsCompatible(p1, p2, tier1, tier2) {
  // At least 1 locked teammate must carry an offensive flaw
  if (p1.flaws.length === 0 && p2.flaws.length === 0) return false;
  // On 95+40 days, specifically the Tier 40 player must carry an offensive flaw
  if (tier1 === 40 && p1.flaws.length === 0) return false;
  if (tier2 === 40 && p2.flaws.length === 0) return false;
  // Max 1 Non-shooter, ban double Tunnel vision, ban double Shaky FT% (allow double Can't create!)
  for (const f of DOUBLE_BANNED_FLAWS) {
    if (p1.flaws.includes(f) && p2.flaws.includes(f)) return false;
  }
  return true;
}

function pickLockedPair(rng, dayIdx, excludeIds = new Set()) {
  const [g1, g2] = PAIR_ROTATIONS[dayIdx % PAIR_ROTATIONS.length];
  const [tA, tB] = pickTierPair(rng);

  // Shuffle pools deterministically
  const eligible = RATED_POOL.filter((p) => p.underdogTier !== 15 && !excludeIds.has(p.id) && p.compiled);
  const poolA = eligible.filter((p) => p.underdogTier === tA && p.posGroup === g1);
  const poolB = eligible.filter((p) => p.underdogTier === tB && p.posGroup === g2);
  const poolAAlt = eligible.filter((p) => p.underdogTier === tB && p.posGroup === g1);
  const poolBAlt = eligible.filter((p) => p.underdogTier === tA && p.posGroup === g2);

  const tryMatch = (pa, pb, tier1, tier2) => {
    for (let attempt = 0; attempt < 160; attempt++) {
      if (!pa.length || !pb.length) return null;
      const p1 = pa[Math.floor(rng() * pa.length)];
      const p2 = pb[Math.floor(rng() * pb.length)];
      if (p1.id === p2.id) continue;
      if (flawsCompatible(p1, p2, tier1, tier2)) return [p1, p2];
    }
    return null;
  };

  return tryMatch(poolA, poolB, tA, tB)
    || tryMatch(poolAAlt, poolBAlt, tB, tA)
    || tryMatch(
      eligible.filter((p) => p.underdogTier === 95 && p.posGroup === g1),
      eligible.filter((p) => p.underdogTier === 95 && p.posGroup === g2),
      95,
      95
    );
}

function sanitizeLockedCard(p) {
  return {
    id: p.id,
    nbaId: p.nbaId,
    name: p.name,
    pos: p.pos,
    posGroup: p.posGroup,
    eligibleGroups: p.eligibleGroups,
    team: p.team,
    teamColor: p.teamColor,
    secondaryColor: p.secondaryColor,
    jersey: p.jersey,
    strength: p.primaryStrength,
    primaryFlaw: p.primaryFlaw,
    underdogTier: p.underdogTier,
    locked: true,
  };
}

const DEFENSE_STEP = 17;
const THEME_STEP = 16;

const MIN_PLAYERS_PER_SLOT = 8;

export function buildFinal24Puzzle({ dateKey = getTodayDateKey(), seed = null, challengeNumber = null, mode = 'daily', starCapEnabled = null } = {}) {
  const effectiveSeed = seed || `hoopduel-final24-v1:${dateKey}`;
  const num = challengeNumber ?? getDailyChallengeNumber(dateKey);
  const rng = createSfc32(effectiveSeed);
  const dayIdx = Math.abs(num);

  // Every defense comes up once per cycle. Stepping through the full lists mixes old and new
  // entries; each step shares no factor with its list length, so nothing is skipped.
  const expanded = mode === 'practice' || dateKey >= FINAL24_EXPANSION_START;
  const defenseMeta = expanded
    ? HISTORICAL_DEFENSES[(dayIdx * DEFENSE_STEP) % HISTORICAL_DEFENSES.length]
    : HISTORICAL_DEFENSES[dayIdx % ORIGINAL_DEFENSE_COUNT];
  const defense = resolveDefense(defenseMeta.id);
  const defIds = new Set(defense.players.map((p) => p.id));

  const scenario = mode === 'practice' || dateKey >= FINAL24_DOWN2_START
    ? FINAL24_SCENARIOS.down2
    : FINAL24_SCENARIOS.down1;

  // Pick balanced locked pair with tier weights & flaw-stacking bans
  const lockedRaw = pickLockedPair(rng, dayIdx, defIds);
  const lockedIds = new Set(lockedRaw.map((p) => p.id));

  // Daily preserves 6-of-7 capped days; explicit starCapEnabled overrides (used by Free Play toggle)
  const isFreestyleDay = starCapEnabled === false
    ? true
    : starCapEnabled === true
      ? false
      : (dayIdx % 7 === 6);

  // Pick star cap (when disabled, show ONLY the house rule — no "Freestyle" label)
  const capChoice = isFreestyleDay
    ? { id: 'freestyle', label: '' }
    : STAR_CAPS[(dayIdx % 3 === 0 ? 0 : (dayIdx % STAR_CAPS.length))];

  // Pick theme with >= 40 rated eligible players (excluding locked pair)
  const themeCount = expanded ? THEME_RULES.length : ORIGINAL_THEME_COUNT;
  const themeStart = expanded ? dayIdx * THEME_STEP : dayIdx;
  let theme = THEME_RULES[themeStart % themeCount];
  let eligibleCount = 0;
  // Some rules clash with the open positions: "6'3\" or shorter" has almost no forwards. Skip a rule
  // unless enough non-star players fit every open spot.
  const checkSlots = mode === 'practice' || dateKey >= FINAL24_FAIR_RULES_START;
  const openSlots = new Set(getLineupSlotLayout(lockedRaw).openSlotTypes);
  const fillsOpenSlots = (pool) => {
    const easy = pool.filter((p) => p.underdogTier !== 15 && !capChoice.isStar?.(p));
    return [...openSlots].every((slot) => easy.filter((p) => playerFitsSlot(p, slot)).length >= MIN_PLAYERS_PER_SLOT);
  };
  // Jump ahead when skipping, so the replacement isn't tomorrow's rule too
  const skipStep = checkSlots ? 11 : 1;
  for (let off = 0; off < themeCount; off++) {
    const candTheme = THEME_RULES[(themeStart + off * skipStep) % themeCount];
    const pool = RATED_POOL.filter((p) => !lockedIds.has(p.id) && candTheme.test(p));
    if (pool.length >= 40 && (!checkSlots || fillsOpenSlots(pool))) {
      theme = candTheme;
      eligibleCount = pool.length;
      break;
    }
  }

  const puzzle = {
    version: FINAL24_VERSION,
    mode,
    dateKey,
    seed: effectiveSeed,
    challengeNumber: num,
    scenario,
    targetWinProb: scenario.targetWinProb,
    defenseId: defense.id,
    defense: {
      id: defense.id,
      name: defense.name,
      fullName: defense.fullName,
      summary: defense.summary,
      headline: defense.headline,
      coverage: defense.coverage,
      teamDefMod: defense.teamDefMod,
      players: defense.players.map((p) => ({
        id: p.id,
        nbaId: p.nbaId,
        name: p.name,
        pos: p.pos,
        note: p.note || '',
        team: p.team,
        teamColor: p.teamColor,
        secondaryColor: p.secondaryColor,
        jersey: p.jersey,
        sim: p.sim,
      })),
    },
    themeId: theme.id,
    themeLabel: theme.label,
    starCapId: capChoice.id,
    starCapLabel: capChoice.label,
    ruleSummary: isFreestyleDay
      ? theme.label
      : capChoice.id === 'max-1-tier15' || capChoice.id === 'max-1-allstar'
        ? `${theme.label} · ${capChoice.label}`
        : `${theme.label} · ${capChoice.label} · Max 1 superstar (All-NBA / 3× All-Star)`,
    eligiblePoolCount: eligibleCount,
    lockedPair: lockedRaw.map(sanitizeLockedCard),
    plays: scenario.id === 'down2' ? FINAL24_CALLS : FINAL24_PLAYS,
  };

  return puzzle;
}

export function getFinal24DailyPuzzle(dateKey = getTodayDateKey()) {
  return buildFinal24Puzzle({ dateKey, mode: 'daily' });
}

export function getFinal24PracticePuzzle(seed = `practice-${Date.now()}`, opts = {}) {
  const num = (hashSeed(seed)[0] % 900) + 100;
  const starCapEnabled = typeof opts.starCapEnabled === 'boolean' ? opts.starCapEnabled : false;
  return buildFinal24Puzzle({
    dateKey: getTodayDateKey(),
    seed: `f24-prac:${seed}`,
    challengeNumber: num,
    mode: 'practice',
    starCapEnabled,
  });
}

// Strip internal sim vectors before sending daily puzzle to the browser
export function sanitizeFinal24PuzzleForClient(puzzle) {
  return {
    version: puzzle.version,
    mode: puzzle.mode,
    dateKey: puzzle.dateKey,
    challengeNumber: puzzle.challengeNumber,
    scenario: puzzle.scenario,
    targetWinProb: puzzle.targetWinProb,
    defenseId: puzzle.defenseId,
    defense: {
      id: puzzle.defense.id,
      name: puzzle.defense.name,
      fullName: puzzle.defense.fullName,
      summary: puzzle.defense.summary,
      headline: puzzle.defense.headline,
      coverage: puzzle.defense.coverage,
      players: puzzle.defense.players.map(({ sim: _sim, ...rest }) => rest),
    },
    themeId: puzzle.themeId,
    themeLabel: puzzle.themeLabel,
    starCapId: puzzle.starCapId,
    starCapLabel: puzzle.starCapLabel,
    ruleSummary: puzzle.ruleSummary,
    lockedPair: puzzle.lockedPair,
    plays: puzzle.plays,
  };
}

// Exact locked clipboard share text formatter
export function buildFinal24ShareText({
  challengeNumber,
  defenseName,
  scenarioLabel = 'Down 1',
  clockSeconds = 24.0,
  playName,
  winProb,
  multiplier,
  score,
  status,
  triesUsed,
  made,
  outcome,
  clockLeft,
  forfeitedScore = null,
}) {
  const multStr = Number(multiplier).toFixed(2);
  const scoreStr = Number(score).toFixed(1);
  const clockStr = Number(clockSeconds).toFixed(1);
  const leftStr = Number(clockLeft ?? 0.4).toFixed(1);
  const shotToken = outcome ? getFinal24ResultLabel({ made, outcome }) : made ? `✓ MADE · ${leftStr}s left` : '✕ MISS';
  const forfeitTag = forfeitedScore != null ? ` (forfeited ${Number(forfeitedScore).toFixed(1)})` : '';
  return [
    `HOOPDUEL · FINAL 24 #${challengeNumber}`,
    `vs. ${defenseName} (${scenarioLabel} · ${clockStr}s)`,
    `Play: ${playName}`,
    `Win Chance: ${winProb}% · Underdog: ${multStr}×`,
    `Score: ${scoreStr} · ${shotToken} · ${triesUsed}/3 tries${forfeitTag}`,
    `hoopduel.app/final-24`,
  ].join('\n');
}
