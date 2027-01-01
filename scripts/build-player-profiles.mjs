// Offline Basketball-Reference Player Profile Compiler
// Fetches public CSV tables from sumitrodatta/bball-reference-datasets and compiles:
//   - shared/simProfiles.js (versioned runtime vectors, era baselines, underdog tiers, flaw tags)
//   - shared/simProfiles.d.ts
//
// Usage: node scripts/build-player-profiles.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLAYERS } from '../shared/players.js';
import { ALL_PLAYERS_RAW } from '../shared/allPlayers.js';
import { CHAPTER_FACTS } from '../server/dynastyChapterFacts.js';
import { DYNASTY_TRAPS } from '../server/dynastyChapters.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_JS = path.join(ROOT, 'shared', 'simProfiles.js');
const OUT_DTS = path.join(ROOT, 'shared', 'simProfiles.d.ts');

const BASE_URL = 'https://raw.githubusercontent.com/sumitrodatta/bball-reference-datasets/master/Data/';
const FILES = {
  totals: 'Player%20Totals.csv',
  advanced: 'Advanced.csv',
  shooting: 'Player%20Shooting.csv',
  allStars: 'All-Star%20Selections.csv',
  eosTeams: 'End%20of%20Season%20Teams.csv',
  awards: 'Player%20Award%20Shares.csv',
  careerInfo: 'Player%20Career%20Info.csv',
  teamSummaries: 'Team%20Summaries.csv',
};

const TARGET_DEFENSES = [
  { key: '2004-det', season: 2004, abbrev: 'DET' },
  { key: '2008-bos', season: 2008, abbrev: 'BOS' },
  { key: '1996-chi', season: 1996, abbrev: 'CHI' },
  { key: '2019-tor', season: 2019, abbrev: 'TOR' },
  { key: '2014-sas', season: 2014, abbrev: 'SAS' },
  { key: '2020-lal', season: 2020, abbrev: 'LAL' },
  { key: '2001-phi', season: 2001, abbrev: 'PHI' },
  { key: '2013-mia', season: 2013, abbrev: 'MIA' },
  { key: '2017-gsw', season: 2017, abbrev: 'GSW' },
  { key: '2024-min', season: 2024, abbrev: 'MIN' },
  { key: '1989-det', season: 1989, abbrev: 'DET' },
  { key: '2011-dal', season: 2011, abbrev: 'DAL' },
  { key: '1994-nyk', season: 1994, abbrev: 'NYK' },
  { key: '2025-okc', season: 2025, abbrev: 'OKC' },
  { key: '1983-phi', season: 1983, abbrev: 'PHI' },
  { key: '2014-ind', season: 2014, abbrev: 'IND' },
  { key: '1996-sea', season: 1996, abbrev: 'SEA' },
  { key: '2005-sas', season: 2005, abbrev: 'SAS' },
  { key: '2021-mil', season: 2021, abbrev: 'MIL' },
  { key: '1997-mia', season: 1997, abbrev: 'MIA' },
  { key: '2011-chi', season: 2011, abbrev: 'CHI' },
  { key: '1986-bos', season: 1986, abbrev: 'BOS' },
  { key: '2018-uta', season: 2018, abbrev: 'UTA' },
  { key: '2004-ind', season: 2004, abbrev: 'IND' },
  { key: '2022-bos', season: 2022, abbrev: 'BOS' },
  { key: '1991-chi', season: 1991, abbrev: 'CHI' },
  { key: '2009-orl', season: 2009, abbrev: 'ORL' },
  { key: '2013-mem', season: 2013, abbrev: 'MEM' },
  { key: '2000-lal', season: 2000, abbrev: 'LAL' },
  { key: '2024-bos', season: 2024, abbrev: 'BOS' },
  { key: '1999-sas', season: 1999, abbrev: 'SAS' },
  { key: '2012-okc', season: 2012, abbrev: 'OKC' },
  { key: '2003-njn', season: 2003, abbrev: 'NJN' },
  { key: '2018-hou', season: 2018, abbrev: 'HOU' },
  { key: '1987-lal', season: 1987, abbrev: 'LAL' },
  { key: '2009-cle', season: 2009, abbrev: 'CLE' },
  { key: '2023-cle', season: 2023, abbrev: 'CLE' },
  { key: '1994-hou', season: 1994, abbrev: 'HOU' },
  { key: '2010-lal', season: 2010, abbrev: 'LAL' },
  { key: '1997-uta', season: 1997, abbrev: 'UTA' },
  { key: '2007-hou', season: 2007, abbrev: 'HOU' },
  { key: '2016-cle', season: 2016, abbrev: 'CLE' },
  { key: '2006-mia', season: 2006, abbrev: 'MIA' },
];

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const round = (n, dp = 3) => {
  if (n == null || !Number.isFinite(n)) return null;
  const f = 10 ** dp;
  return Math.round(n * f) / f;
};
const logit = (p) => {
  const c = clamp(p, 0.002, 0.998);
  return Math.log(c / (1 - c));
};
const sigmoid = (x) => 1 / (1 + Math.exp(-x));

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function parseCsv(text) {
  const lines = text.split(/\r?\n/);
  if (!lines.length) return [];
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line || !line.trim()) continue;
    const vals = parseCsvLine(line);
    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      const raw = vals[j] ?? '';
      obj[headers[j]] = raw === '' || raw === 'NA' ? null : raw;
    }
    rows.push(obj);
  }
  return rows;
}

function num(v) {
  if (v === null || v === undefined || v === '' || v === 'NA') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function normName(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripSuffix(norm) {
  return norm.replace(/\s+(jr|sr|ii|iii|iv|v)$/, '').trim();
}

function posGroupOf(posRaw) {
  const s = String(posRaw || '').toUpperCase();
  const primary = s.split(/[-/,\s]+/)[0] || 'SF';
  if (primary === 'PG' || primary === 'SG' || primary === 'G') return 'G';
  if (primary === 'C') return 'C';
  return 'F';
}

function primaryPosOf(posRaw, fallback = 'SF') {
  const s = String(posRaw || '').toUpperCase().split(/[-/,\s]+/)[0];
  if (['PG', 'SG', 'SF', 'PF', 'C'].includes(s)) return s;
  if (s === 'G') return 'SG';
  if (s === 'F') return 'SF';
  return fallback;
}

function eligibleGroupsOf(posRaw, primaryPos) {
  const s = String(posRaw || '').toUpperCase();
  const groups = new Set();
  for (const tok of s.split(/[-/,\s]+/)) {
    if (tok === 'PG' || tok === 'SG' || tok === 'G') groups.add('G');
    else if (tok === 'SF' || tok === 'PF' || tok === 'F') groups.add('F');
    else if (tok === 'C') groups.add('C');
  }
  if (!groups.size) groups.add(posGroupOf(primaryPos));
  return [...groups];
}

function isAggregateTeam(team) {
  return team === 'TOT' || /^\d+TM$/i.test(String(team || ''));
}

async function fetchTable(key) {
  const url = BASE_URL + FILES[key];
  const res = await fetch(url, { headers: { 'User-Agent': 'hoopduel-profile-compiler/1.0' } });
  if (!res.ok) throw new Error(`Failed to fetch ${key} (${url}): HTTP ${res.status}`);
  const text = await res.text();
  const rows = parseCsv(text);
  console.log(`Fetched ${key}: ${rows.length} rows`);
  return rows;
}

console.log('Downloading public Basketball-Reference datasets...');
const [totalsRows, advRows, shootRows, asRows, eosRows, awardRows, careerRows, teamRows] = await Promise.all([
  fetchTable('totals'),
  fetchTable('advanced'),
  fetchTable('shooting'),
  fetchTable('allStars'),
  fetchTable('eosTeams'),
  fetchTable('awards'),
  fetchTable('careerInfo'),
  fetchTable('teamSummaries'),
]);

// 1. Era Baselines & Modern Reference (2021-2025)
const eraBaselines = {};
const leagueAvgRows = [];
const teamSummaryMap = new Map();
for (const r of teamRows) {
  const season = num(r.season);
  const lg = r.lg;
  if (!season || (lg !== 'NBA' && lg !== 'BAA')) continue;
  if (r.team === 'League Average') {
    const row = {
      season,
      oRtg: round(num(r.o_rtg), 1) ?? 108,
      pace: round(num(r.pace), 1) ?? 98,
      ftr: round(num(r.f_tr), 3) ?? 0.25,
      threeRate: round(num(r.x3p_ar), 3) ?? (season < 1980 ? null : 0.35),
      ts: round(num(r.ts_percent), 3) ?? 0.56,
      efg: round(num(r.e_fg_percent), 3) ?? 0.52,
      tovPct: round(num(r.tov_percent), 1) ?? 13.0,
      orbPct: round(num(r.orb_percent), 1) ?? 25.0,
      drbPct: round(num(r.drb_percent), 1) ?? 75.0,
    };
    eraBaselines[season] = row;
    if (season >= 2022 && season <= 2025) leagueAvgRows.push(row);
  } else if (r.abbreviation) {
    teamSummaryMap.set(`${season}:${r.abbreviation}`, {
      season,
      abbrev: r.abbreviation,
      team: r.team,
      oRtg: num(r.o_rtg),
      dRtg: num(r.d_rtg),
      pace: num(r.pace),
      oppEfg: num(r.opp_e_fg_percent),
      oppTovPct: num(r.opp_tov_percent),
      drbPct: num(r.drb_percent),
      oppFtFga: num(r.opp_ft_fga),
      ts: num(r.ts_percent),
      efg: num(r.e_fg_percent),
      threeRate: num(r.x3p_ar),
      ftr: num(r.f_tr),
      tovPct: num(r.tov_percent),
      orbPct: num(r.orb_percent),
      w: num(r.w),
      l: num(r.l),
    });
  }
}

const avgField = (arr, k, fb) => {
  const vals = arr.map((x) => x[k]).filter((v) => v != null && Number.isFinite(v));
  return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : fb;
};
const MODERN_REFERENCE = {
  oRtg: round(avgField(leagueAvgRows, 'oRtg', 114.2), 1),
  pace: round(avgField(leagueAvgRows, 'pace', 98.5), 1),
  ts: round(avgField(leagueAvgRows, 'ts', 0.578), 3),
  efg: round(avgField(leagueAvgRows, 'efg', 0.543), 3),
  threeRate: round(avgField(leagueAvgRows, 'threeRate', 0.402), 3),
  threePct: 0.363,
  ftr: round(avgField(leagueAvgRows, 'ftr', 0.254), 3),
  tovPct: round(avgField(leagueAvgRows, 'tovPct', 12.4), 1),
  orbPct: round(avgField(leagueAvgRows, 'orbPct', 24.4), 1),
  rimPct: 0.675,
  midPct: 0.425,
  ftPct: 0.782,
  astPct: 14.5,
};

// Compute league average 3P% per season from Player Totals for era-relative 3P shrinkage
const lg3Sum = new Map();
for (const r of totalsRows) {
  const season = num(r.season);
  if (!season || season < 1980 || r.lg !== 'NBA') continue;
  if (isAggregateTeam(r.team)) continue;
  const x3p = num(r.x3p) ?? 0;
  const x3pa = num(r.x3pa) ?? 0;
  const cur = lg3Sum.get(season) || { m: 0, a: 0 };
  cur.m += x3p;
  cur.a += x3pa;
  lg3Sum.set(season, cur);
}
for (const [season, s] of lg3Sum.entries()) {
  if (eraBaselines[season] && s.a > 100) {
    eraBaselines[season].threePct = round(s.m / s.a, 3);
  }
}

// Compute historical defense team summaries normalized vs their own era
const HISTORICAL_DEFENSE_SUMMARIES = {};
for (const def of TARGET_DEFENSES) {
  const tm = teamSummaryMap.get(`${def.season}:${def.abbrev}`);
  const lg = eraBaselines[def.season];
  if (!tm || !lg) continue;
  const relDRtg = lg.oRtg - tm.dRtg; // positive = better than era avg
  const oppEfg = tm.oppEfg ?? lg.efg;
  const oppTov = tm.oppTovPct ?? lg.tovPct;
  const drb = tm.drbPct ?? lg.drbPct;
  const oppFtFga = tm.oppFtFga ?? lg.ftr * 0.78;
  HISTORICAL_DEFENSE_SUMMARIES[def.key] = {
    season: def.season,
    abbrev: def.abbrev,
    team: tm.team,
    w: tm.w,
    l: tm.l,
    pace: round(tm.pace, 1),
    dRtg: round(tm.dRtg, 1),
    lgORtg: round(lg.oRtg, 1),
    relDRtg: round(relDRtg, 1),
    oppEfgDelta: round(oppEfg - lg.efg, 3),
    oppTovDelta: round(oppTov - lg.tovPct, 1),
    drbPctDelta: round(drb - lg.drbPct, 1),
    oppFtFgaDelta: round(oppFtFga - lg.ftr * 0.76, 3),
  };
}

// 2. Career Info, Awards, All-Stars, All-NBA
const careerMap = new Map();
for (const r of careerRows) {
  const id = r.player_id;
  if (!id) continue;
  careerMap.set(id, {
    brefId: id,
    name: r.player,
    pos: r.pos || null,
    heightIn: num(r.ht_in_in),
    from: num(r.from),
    to: num(r.to),
    hof: String(r.hof || '').toUpperCase() === 'TRUE',
  });
}

const allStarCounts = new Map();
for (const r of asRows) {
  const id = r.player_id;
  if (!id || r.lg !== 'NBA') continue;
  allStarCounts.set(id, (allStarCounts.get(id) || 0) + 1);
}

const allNbaCounts = new Map();
const allDefCounts = new Map();
for (const r of eosRows) {
  const id = r.player_id;
  if (!id || r.lg !== 'NBA') continue;
  if (r.type === 'All-NBA') allNbaCounts.set(id, (allNbaCounts.get(id) || 0) + 1);
  if (r.type === 'All-Defense') allDefCounts.set(id, (allDefCounts.get(id) || 0) + 1);
}

const mvpCounts = new Map();
const dpoyCounts = new Map();
for (const r of awardRows) {
  const id = r.player_id;
  if (!id || String(r.winner || '').toUpperCase() !== 'TRUE') continue;
  const aw = String(r.award || '').toLowerCase();
  if (aw === 'nba mvp') mvpCounts.set(id, (mvpCounts.get(id) || 0) + 1);
  if (aw === 'nba dpoy') dpoyCounts.set(id, (dpoyCounts.get(id) || 0) + 1);
}

// 3. Join Totals + Advanced + Shooting per (brefId, season)
const advByKey = new Map();
for (const r of advRows) {
  const id = r.player_id;
  const season = num(r.season);
  if (!id || !season || (r.lg !== 'NBA' && r.lg !== 'BAA')) continue;
  const key = `${id}:${season}`;
  const existing = advByKey.get(key);
  if (!existing || isAggregateTeam(r.team) || (!isAggregateTeam(existing.team) && (num(r.mp) ?? 0) > (num(existing.mp) ?? 0))) {
    advByKey.set(key, r);
  }
}

const shootByKey = new Map();
for (const r of shootRows) {
  const id = r.player_id;
  const season = num(r.season);
  if (!id || !season || r.lg !== 'NBA') continue;
  const key = `${id}:${season}`;
  const existing = shootByKey.get(key);
  if (!existing || isAggregateTeam(r.team) || (!isAggregateTeam(existing.team) && (num(r.mp) ?? 0) > (num(existing.mp) ?? 0))) {
    shootByKey.set(key, r);
  }
}

// Group totals by player_id -> seasons[] + unique teams[]
const seasonsByBref = new Map();
const teamsByBref = new Map();
for (const r of totalsRows) {
  const id = r.player_id;
  const season = num(r.season);
  if (!id || !season || (r.lg !== 'NBA' && r.lg !== 'BAA')) continue;
  if (r.team && !isAggregateTeam(r.team)) {
    let tset = teamsByBref.get(id);
    if (!tset) { tset = new Set(); teamsByBref.set(id, tset); }
    tset.add(r.team);
  }
  let smap = seasonsByBref.get(id);
  if (!smap) { smap = new Map(); seasonsByBref.set(id, smap); }
  const existing = smap.get(season);
  if (!existing || isAggregateTeam(r.team) || (!isAggregateTeam(existing.team) && (num(r.mp) ?? 0) > (num(existing.mp) ?? 0))) {
    smap.set(season, r);
  }
}

// Index BRef players by normalized name for identity reconciliation
const brefByNorm = new Map();
for (const [brefId, info] of careerMap.entries()) {
  if (!seasonsByBref.has(brefId)) continue;
  const n = normName(info.name);
  const list = brefByNorm.get(n) || [];
  list.push(info);
  brefByNorm.set(n, list);
  const stripped = stripSuffix(n);
  if (stripped !== n) {
    const slist = brefByNorm.get(stripped) || [];
    slist.push(info);
    brefByNorm.set(stripped, slist);
  }
}

// Specific disambiguation overrides for tricky names
const MANUAL_BREF = {
  'luka-doncic': 'doncilu01',
  'nikola-jokic': 'jokicni01',
  'nikola-vucevic': 'vucevni01',
  'bogdan-bogdanovic': 'bogdabo01',
  'bojan-bogdanovic': 'bogdabo02',
  'goran-dragic': 'dragigo01',
  'kristaps-porzingis': 'porzikr01',
  'jonas-valanciunas': 'valanjo01',
  'jusuf-nurkic': 'nurkiju01',
  'manu-ginobili': 'ginobma01',
  'peja-stojakovic': 'stojape01',
  'drazen-petrovic': 'petrodr01',
  'toni-kukoc': 'kukocto01',
  'vlade-divac': 'divacvl01',
  'arvidas-sabonis': 'sabonar01',
  'arvydas-sabonis': 'sabonar01',
  'jose-calderon': 'caldejo01',
  'hakeem-olajuwon': 'olajuha01',
  'nene': 'hilarne01',
  'metta-world-peace': 'artesro01',
  'ron-artest': 'artesro01',
  'dennis-schroder': 'schrode01',
  'alperen-sengun': 'sengual01',
  'franz-wagner': 'wagnefr01',
  'victor-wembanyama': 'wembavi01',
  'giannis-antetokounmpo': 'antetgi01',
  'shai-gilgeous-alexander': 'gilgesh01',
  'p-j-tucker': 'tuckepj01',
  'pj-tucker': 'tuckepj01',
  'j-r-smith': 'smithjr01',
  'jr-smith': 'smithjr01',
  'c-j-mccollum': 'mccolcj01',
  'cj-mccollum': 'mccolcj01',
  'o-g-anunoby': 'anunoog01',
  'og-anunoby': 'anunoog01',
  'r-j-barrett': 'barrerj01',
  'rj-barrett': 'barrerj01',
  'jaren-jackson-jr': 'jacksja02',
  'tim-hardaway-jr': 'hardati02',
  'gary-payton-ii': 'paytoga02',
  'larry-nance-jr': 'nancela02',
  'kenyon-martin-jr': 'martike04',
  'michael-porter-jr': 'portemi01',
  'wendell-carter-jr': 'cartewe01',
  'kelly-oubre-jr': 'oubreke01',
  'jabari-smith-jr': 'smithja05',
  'scottie-pippen-jr': 'pippesc02',
  'domantas-sabonis': 'sabondo01',
  'nic-claxton': 'claxtni01',
  'moe-harkless': 'harklma01',
  'herb-jones': 'joneshe01',
  'trey-murphy-iii': 'murphtr02',
  'lu-dort': 'dortlu01',
  'scoot-henderson': 'hendesc01',
  'gg-jackson': 'jacksgg01',
  'cam-thomas': 'thomaca02',
  'cam-johnson': 'johnsca02',
  'naz-reid': 'reidna01',
  'amen-thompson': 'thompam01',
  'ausar-thompson': 'thompau01',
  'penny-hardaway': 'hardaan01',
  'muggsy-bogues': 'boguemu01',
  'spud-webb': 'webbsp01',
  'white-chocolate': 'willija02',
  'jason-williams': 'willija02',
  'fat-lever': 'leverfa01',
  'tiny-archibald': 'archina01',
  'sleepy-floyd': 'floydsl01',
  'doc-rivers': 'riversdo01',
  'world-b-free': 'freewo01',
  'magic-johnson': 'johnsma02',
  'isaiah-thomas': 'thomais02',
  'isiah-thomas': 'thomais01',
  'patrick-ewing': 'ewingpa01',
  'tim-hardaway': 'hardati01',
  'gary-payton': 'paytoga01',
  'larry-nance': 'nancela01',
  'glen-rice': 'ricegl01',
  'steve-smith': 'smithst01',
  'kenny-smith': 'smithke01',
  'michael-smith': 'smithmi01',
  'kevin-porter': 'porteke01',
  'terry-porter': 'portete01',
  'mike-dunleavy': 'dunlemi02',
};

function findBrefId(name, slugId, fromYear, toYear) {
  if (slugId && MANUAL_BREF[slugId] && seasonsByBref.has(MANUAL_BREF[slugId])) {
    return MANUAL_BREF[slugId];
  }
  const n = normName(name);
  let candidates = brefByNorm.get(n);
  if (!candidates || !candidates.length) {
    // Also try removing punctuation/middle initials
    candidates = brefByNorm.get(stripSuffix(n));
  }
  if (!candidates || !candidates.length) return null;
  if (candidates.length === 1) {
    // Sanity check career overlap if both years present
    const c = candidates[0];
    if (fromYear && toYear && c.from && c.to) {
      if (c.to < fromYear - 3 || c.from > toYear + 3) return null;
    }
    return c.brefId;
  }
  // Disambiguate by career overlap (note BRef `from`/`to` use seasonEndYear = startYear + 1)
  let best = null;
  let bestScore = -1e9;
  for (const c of candidates) {
    const exactName = normName(c.name) === n ? 50 : 0;
    let overlap = 0;
    if (fromYear != null && toYear != null && c.from != null && c.to != null) {
      const bStart = c.from - 1;
      const bEnd = c.to - 1;
      const lo = Math.max(fromYear, bStart);
      const hi = Math.min(toYear, bEnd);
      overlap = hi >= lo ? (hi - lo + 1) * 10 : -Math.min(Math.abs(bStart - toYear), Math.abs(bEnd - fromYear)) * 5;
      const spanDiff = Math.abs((bEnd - bStart) - (toYear - fromYear));
      overlap -= spanDiff * 2;
    }
    // Prefer higher total minutes on tie
    let mp = 0;
    for (const row of (seasonsByBref.get(c.brefId)?.values() || [])) mp += num(row.mp) ?? 0;
    const score = exactName + overlap + Math.min(5, mp / 10000);
    if (score > bestScore) {
      bestScore = score;
      best = c.brefId;
    }
  }
  return best;
}

// Compute peak/representative season & career aggregates for a BRef player
function summarizeBrefPlayer(brefId) {
  const smap = seasonsByBref.get(brefId);
  if (!smap || !smap.size) return null;
  const info = careerMap.get(brefId);
  const seasons = [...smap.values()].sort((a, b) => (num(a.season) || 0) - (num(b.season) || 0));

  let careerGp = 0, careerGs = 0, careerMp = 0, careerFga = 0, careerFta = 0, careerFtm = 0;
  let peakMpg = 0, peakPpg = 0;
  let repRow = seasons[0];
  let bestScore = -1;

  for (const r of seasons) {
    const g = num(r.g) ?? 0;
    const gs = num(r.gs) ?? 0;
    const mp = num(r.mp) ?? 0;
    const pts = num(r.pts) ?? 0;
    const fga = num(r.fga) ?? 0;
    const fta = num(r.fta) ?? 0;
    const ft = num(r.ft) ?? 0;
    const season = num(r.season) ?? 2000;
    careerGp += g;
    careerGs += gs;
    careerMp += mp;
    careerFga += fga;
    careerFta += fta;
    careerFtm += ft;
    if (g >= 20 && mp > 0) {
      const mpg = mp / g;
      const ppg = pts / g;
      if (mpg > peakMpg) peakMpg = mpg;
      if (ppg > peakPpg) peakPpg = ppg;
    }
    // Choose representative peak healthy season (prioritize 45+ games, real minutes, and value)
    if (g > 0 && mp > 0) {
      const adv = advByKey.get(`${brefId}:${season}`);
      const ws = num(adv?.ws) ?? 0;
      const mpg = mp / g;
      const ppg = pts / g;
      const gameFactor = g >= 50 ? 1.0 : g >= 35 ? 0.85 : g >= 20 ? 0.65 : 0.35;
      const sScore = gameFactor * (ws * 1.4 + mpg * 0.25 + ppg * 0.35 + (season >= 1997 ? 1.2 : 0));
      if (sScore > bestScore) {
        bestScore = sScore;
        repRow = r;
      }
    }
  }

  const season = num(repRow.season) ?? 2005;
  const adv = advByKey.get(`${brefId}:${season}`) || null;
  const shoot = season >= 1997 ? (shootByKey.get(`${brefId}:${season}`) || null) : null;
  const lg = eraBaselines[season] || MODERN_REFERENCE;

  const gp = num(repRow.g) ?? 1;
  const mp = num(repRow.mp) ?? gp * 20;
  const fga = num(repRow.fga) ?? 0;
  const fgm = num(repRow.fg) ?? 0;
  const fg3a = season < 1980 ? null : num(repRow.x3pa);
  const fg3m = season < 1980 ? null : num(repRow.x3p);
  const fta = num(repRow.fta) ?? 0;
  const ftm = num(repRow.ft) ?? 0;
  const oreb = season < 1974 ? null : num(repRow.orb);
  const dreb = season < 1974 ? null : num(repRow.drb);
  const reb = num(repRow.trb) ?? ((oreb ?? 0) + (dreb ?? 0));
  const ast = num(repRow.ast) ?? 0;
  const stl = season < 1974 ? null : num(repRow.stl);
  const blk = season < 1974 ? null : num(repRow.blk);
  const tov = season < 1978 ? null : num(repRow.tov);
  const pf = num(repRow.pf) ?? 0;
  const pts = num(repRow.pts) ?? 0;

  const mpg = mp / Math.max(1, gp);
  const ppg = pts / Math.max(1, gp);
  const rpg = reb / Math.max(1, gp);
  const apg = ast / Math.max(1, gp);
  const ptsPer36 = mp > 0 ? (pts / mp) * 36 : 0;
  const astPer36 = mp > 0 ? (ast / mp) * 36 : 0;
  const fgaPer36 = mp > 0 ? (fga / mp) * 36 : 0;
  const careerMpg = careerGp > 0 ? careerMp / careerGp : mpg;
  const careerFtPct = careerFta >= 100 ? careerFtm / careerFta : null;

  const freeThrowPercent = (fta >= 50 && ftm != null)
    ? ftm / fta
    : (careerFtPct != null ? careerFtPct : (fta > 0 ? ftm / fta : null));
  const ftAttempts = (fta >= 50) ? fta : (careerFta >= 100 ? careerFta : fta);

  const efg = num(repRow.e_fg_percent) ?? (fga > 0 ? (fgm + 0.5 * (fg3m ?? 0)) / fga : null);
  const ts = num(adv?.ts_percent) ?? (fga + 0.44 * fta > 0 ? pts / (2 * (fga + 0.44 * fta)) : null);
  const usg = season < 1978 ? null : num(adv?.usg_percent);
  const astPct = num(adv?.ast_percent);
  const tovPct = season < 1978 ? null : num(adv?.tov_percent);
  const orbPct = season < 1974 ? null : num(adv?.orb_percent);
  const drbPct = season < 1974 ? null : num(adv?.drb_percent);
  const stlPct = season < 1974 ? null : num(adv?.stl_percent);
  const blkPct = season < 1974 ? null : num(adv?.blk_percent);
  const bpm = num(adv?.bpm);
  const dbpm = num(adv?.dbpm);
  const obpm = num(adv?.obpm);
  const ftr = num(adv?.f_tr) ?? (fga > 0 ? fta / fga : null);
  const threeRate = season < 1980 ? null : (num(adv?.x3p_ar) ?? (fga > 0 && fg3a != null ? fg3a / fga : null));
  const rawThreePct = season < 1980 || fg3a == null || fg3a <= 0 ? null : (fg3m ?? 0) / fg3a;
  const astToTov = (tov != null && tov > 0) ? ast / tov : null;

  // Shooting zones (1996-97+)
  const sRimShare = num(shoot?.percent_fga_from_x0_3_range);
  const sRimPct = num(shoot?.fg_percent_from_x0_3_range);
  const s3_10 = num(shoot?.percent_fga_from_x3_10_range);
  const s10_16 = num(shoot?.percent_fga_from_x10_16_range);
  const s16_3p = num(shoot?.percent_fga_from_x16_3p_range);
  const s3_10Pct = num(shoot?.fg_percent_from_x3_10_range);
  const s10_16Pct = num(shoot?.fg_percent_from_x10_16_range);
  const s16_3pPct = num(shoot?.fg_percent_from_x16_3p_range);
  const assisted2Pct = num(shoot?.percent_assisted_x2p_fg);
  const assisted3Pct = num(shoot?.percent_assisted_x3p_fg);
  const dunkPct = num(shoot?.percent_dunks_of_fga);

  let sMidShare = null;
  let sMidPct = null;
  if (s3_10 != null || s10_16 != null || s16_3p != null) {
    const a1 = s3_10 ?? 0, a2 = s10_16 ?? 0, a3 = s16_3p ?? 0;
    const sum = a1 + a2 + a3;
    sMidShare = clamp(sum, 0, 1);
    if (sum > 0.01) {
      const mSum = a1 * (s3_10Pct ?? 0.41) + a2 * (s10_16Pct ?? 0.40) + a3 * (s16_3pPct ?? 0.39);
      sMidPct = clamp(mSum / sum, 0.25, 0.65);
    }
  }

  let overallAssistedPct = null;
  if (assisted2Pct != null || assisted3Pct != null) {
    const twoMakes = fgm - (fg3m ?? 0);
    const threeMakes = fg3m ?? 0;
    const totM = Math.max(1, twoMakes + threeMakes);
    overallAssistedPct = (twoMakes * (assisted2Pct ?? 0.5) + threeMakes * (assisted3Pct ?? 0.85)) / totM;
  }

  // Missing mask bitflags
  let missingMask = 0;
  if (season < 1980 || fg3a == null) missingMask |= 1;      // 3PT
  if (season < 1978 || tov == null) missingMask |= 2;       // TOV/USG
  if (season < 1974 || stl == null) missingMask |= 4;       // STL
  if (season < 1974 || blk == null) missingMask |= 8;       // BLK
  if (season < 1974 || oreb == null) missingMask |= 16;     // ORB/DRB
  if (sRimShare == null) missingMask |= 32;                 // Shot zones
  if (overallAssistedPct == null) missingMask |= 64;        // Assisted splits
  if (freeThrowPercent == null) missingMask |= 128;         // Verified FT%

  const pos = primaryPosOf(repRow.pos || info?.pos);
  const posGroup = posGroupOf(pos);
  const eligGroups = eligibleGroupsOf(repRow.pos || info?.pos, pos);
  const heightIn = info?.heightIn ?? (posGroup === 'G' ? 75 : posGroup === 'C' ? 83 : 80);

  // --- Era-Normalized Runtime Simulation Vector (2022-25 Modern Reference) ---
  const lg3Pct = lg.threePct ?? 0.355;
  const lg3Rate = lg.threeRate ?? 0.25;
  const lgTS = lg.ts ?? 0.54;

  // Role-specific Bayesian shrinkage prior for 3P% (never pull 0-for-1 centers to 35.5%!)
  const volFactor = threeRate != null ? clamp((threeRate - 0.03) / 0.17, 0, 1) : 0;
  const roleMu3 = posGroup === 'C'
    ? (0.19 + volFactor * (lg3Pct - 0.19))
    : (0.26 + volFactor * (lg3Pct - 0.26));
  const shrunkThreePct = (fg3a != null && fg3a > 0)
    ? ((fg3m ?? 0) + 250 * roleMu3) / (fg3a + 250)
    : (freeThrowPercent != null
      ? clamp(0.22 + (freeThrowPercent - 0.65) * 0.42 + (posGroup === 'C' ? -0.06 : 0), 0.16, 0.39)
      : (posGroup === 'C' ? 0.20 : 0.30));

  // Cross-era relative TS% translated to modern reference
  const rTS = ts != null ? (ts - lgTS) : 0;
  const tsTrans = clamp(MODERN_REFERENCE.ts + 0.88 * rTS, 0.44, 0.72);

  // Cross-era 3PT share translated cleanly (don't turn Shaq/Russell into stretch bigs, or 2006 guards into 2024 Curry!)
  let threeShareSim;
  if (threeRate != null && season >= 1980) {
    if (threeRate < 0.025) {
      threeShareSim = clamp(threeRate, 0.005, 0.03);
    } else if (season >= 2016) {
      threeShareSim = clamp(threeRate, 0.01, 0.72);
    } else {
      const roleBaseEra = Math.max(0.05, lg3Rate * (posGroup === 'G' ? 1.35 : posGroup === 'C' ? 0.35 : 1.0));
      const roleBaseMod = MODERN_REFERENCE.threeRate * (posGroup === 'G' ? 1.05 : posGroup === 'C' ? 0.38 : 0.96);
      const rel = logit(threeRate) - logit(roleBaseEra);
      const lam = season >= 2011 ? 0.62 : season >= 2000 ? 0.50 : 0.42;
      const cap = threeRate < 0.18 ? 0.28 : threeRate < 0.30 ? 0.40 : 0.58;
      threeShareSim = clamp(Math.min(cap, sigmoid(logit(roleBaseMod) + lam * rel)), 0.01, 0.62);
    }
  } else {
    // Pre-1980 era fallback: conservative using FT% and position
    const shooterSignal = freeThrowPercent != null ? (freeThrowPercent - 0.72) : 0;
    threeShareSim = posGroup === 'C' ? 0.02 : posGroup === 'F' ? clamp(0.14 + shooterSignal * 0.55, 0.03, 0.30) : clamp(0.20 + shooterSignal * 0.70, 0.06, 0.36);
  }

  // Shot-zone reconstruction matching observed 2P%
  const twoA = Math.max(1, fga - (fg3a ?? 0));
  const twoM = Math.max(0, fgm - (fg3m ?? 0));
  const fg2 = fga > 0 ? clamp(twoM / twoA, 0.30, 0.78) : 0.50;
  let rimShareSim, rimPctSim, midPctSim;
  if (sRimShare != null && sRimPct != null) {
    // Normalize relative to remaining 2PT share so rimShare + midShare + threeShare = 1
    const rawTwo = Math.max(0.08, 1 - (num(shoot?.percent_fga_from_x3p_range) ?? threeShareSim));
    const rimOfTwo = clamp(sRimShare / rawTwo, 0.12, 0.88);
    const remTwo = Math.max(0.05, 1 - threeShareSim);
    rimShareSim = clamp(remTwo * rimOfTwo, 0.05, 0.82);
    // Shrink rim & mid toward priors
    const rimAtt = Math.max(10, twoA * rimOfTwo);
    const midAtt = Math.max(10, twoA * (1 - rimOfTwo));
    const priorRim = posGroup === 'C' ? 0.69 : 0.64;
    const priorMid = 0.415;
    rimPctSim = clamp((rimAtt * sRimPct + 140 * priorRim) / (rimAtt + 140), 0.48, 0.82);
    const obsMid = sMidPct ?? priorMid;
    midPctSim = clamp((midAtt * obsMid + 180 * priorMid) / (midAtt + 180), 0.30, 0.58);
  } else {
    // Constrained reconstruction to reproduce observed FG2%
    const rimOfTwoPrior = posGroup === 'C' ? 0.56 : posGroup === 'F' ? 0.42 : 0.34;
    const rimBoost = ftr != null ? clamp((ftr - 0.26) * 0.45, -0.10, 0.16) : 0;
    const rimOfTwo = clamp(rimOfTwoPrior + rimBoost, 0.18, 0.78);
    const remTwo = Math.max(0.05, 1 - threeShareSim);
    rimShareSim = clamp(remTwo * rimOfTwo, 0.08, 0.75);
    const muR = posGroup === 'C' ? 0.68 : 0.63;
    const muM = 0.415;
    const pred2 = rimOfTwo * muR + (1 - rimOfTwo) * muM;
    const delta2 = clamp(fg2 - pred2, -0.10, 0.12);
    rimPctSim = clamp(muR + delta2 * 0.95, 0.48, 0.80);
    midPctSim = clamp(muM + delta2 * 0.85, 0.30, 0.56);
  }

  // Era-adjust rim/mid/3PT slightly so translated TS stays honest without runaway
  const effDelta = clamp((rTS || 0) * 0.65, -0.06, 0.06);
  const threePctSim = clamp(
    threeShareSim < 0.05
      ? Math.min(0.28, shrunkThreePct)
      : shrunkThreePct + (MODERN_REFERENCE.threePct - lg3Pct) * 0.45 + (threeShareSim > 0.25 ? effDelta * 0.18 : 0),
    0.16,
    0.47
  );
  rimPctSim = clamp(rimPctSim + effDelta * 0.45, 0.48, 0.81);
  midPctSim = clamp(midPctSim + effDelta * 0.45, 0.31, 0.56);

  const ftPctSim = clamp(freeThrowPercent != null ? (ftAttempts * freeThrowPercent + 100 * MODERN_REFERENCE.ftPct) / (ftAttempts + 100) : 0.75, 0.40, 0.95);

  const usgSim = clamp((usg ?? (15 + ppg * 0.45 + apg * 0.35)) / 100, 0.10, 0.42);
  const tovRateSim = clamp(tovPct != null ? tovPct / 100 : (0.10 + (posGroup === 'G' ? 0.025 : 0.02) + usgSim * 0.08), 0.06, 0.24);
  const foulDrawRate = clamp((ftr ?? 0.24) * 0.48, 0.04, 0.36);

  // Role skill indices [0, 1]
  const astPctVal = astPct ?? clamp(apg * 4.2, 3, 45);
  const passing = clamp(sigmoid((astPctVal - 15) / 8.5 + (astToTov != null ? clamp((astToTov - 1.8) * 0.28, -0.5, 0.6) : 0)), 0.08, 0.98);
  const ballSecurity = clamp(1 - (tovRateSim - 0.06) / 0.16, 0.10, 0.96);
  const selfCreateSignal = (overallAssistedPct != null ? (1 - overallAssistedPct) : clamp((usgSim - 0.13) * 2.5, 0.15, 0.75));
  const creation = clamp(0.45 * clamp((usgSim - 0.12) / 0.24, 0, 1) + 0.30 * passing + 0.25 * clamp(selfCreateSignal, 0, 1), 0.08, 0.98);
  const initiation = clamp(0.40 * creation + 0.32 * passing + 0.18 * ballSecurity + 0.10 * (posGroup === 'G' ? 0.75 : posGroup === 'F' ? 0.45 : 0.25), 0.08, 0.98);
  const scoringLoadNorm = clamp((ppg - 5) / 22, 0.15, 1.0);
  const rimPressure = clamp(
    (0.42 * clamp(rimShareSim / 0.52, 0, 1) + 0.30 * clamp((ftr ?? 0.22) / 0.48, 0, 1) + 0.16 * clamp((dunkPct ?? (posGroup === 'C' ? 0.10 : 0.03)) / 0.16, 0, 1) + 0.12 * scoringLoadNorm)
      * (0.58 + 0.42 * scoringLoadNorm)
      - (threeShareSim > 0.52 && (ftr ?? 0.22) < 0.22 ? 0.10 : 0),
    0.08,
    0.98
  );
  const vol3Norm = clamp(threeShareSim / 0.48, 0, 1);
  const acc3Norm = clamp((threePctSim - 0.25) / 0.18, 0, 1);
  const movNorm = clamp(assisted3Pct != null ? assisted3Pct : (threeShareSim > 0.3 ? 0.75 : 0.45), 0, 1);
  const pullup = clamp(0.48 * creation + 0.32 * clamp((threePctSim - 0.28) / 0.14, 0, 1) * clamp(threeShareSim / 0.35, 0, 1) + 0.20 * clamp((midPctSim - 0.36) / 0.12, 0, 1) * (posGroup === 'C' ? 0.4 : 1), 0.08, 0.98);
  const gravity = clamp(0.35 * vol3Norm + 0.30 * acc3Norm + 0.20 * movNorm * vol3Norm + 0.15 * pullup * clamp(threeShareSim / 0.30, 0.2, 1), 0.05, 0.99);
  const interiorGravity = clamp(0.55 * rimPressure + 0.25 * clamp((heightIn - 75) / 11, 0, 1) + 0.20 * clamp(ppg / 28, 0, 1) * (posGroup === 'C' ? 1.15 : posGroup === 'F' ? 0.85 : 0.55), 0.08, 0.99);
  const catchShoot = clamp(0.52 * acc3Norm + 0.28 * vol3Norm + 0.20 * movNorm, 0.08, 0.98);
  const offBall = clamp(0.42 * gravity + 0.24 * catchShoot + 0.18 * clamp(overallAssistedPct ?? 0.55, 0, 1) + 0.16 * passing, 0.10, 0.98);
  const tunnelVision = clamp(clamp((usgSim - 0.20) / 0.16, 0, 1) * (1 - passing) * 1.35 + (astToTov != null && astToTov < 1.3 && usgSim > 0.22 ? 0.18 : 0), 0.0, 0.95);
  const screenQuality = clamp(0.48 * clamp((heightIn - 74) / 12, 0, 1) + 0.30 * (posGroup === 'C' ? 0.88 : posGroup === 'F' ? 0.62 : 0.25) + 0.22 * clamp((orbPct ?? 5) / 12, 0, 1), 0.12, 0.98);
  const shortRoll = clamp(0.50 * passing + 0.30 * clamp((heightIn - 76) / 10, 0, 1) + 0.20 * clamp((midPctSim - 0.35) / 0.15, 0, 1), 0.10, 0.96);
  const cutting = clamp(0.45 * rimPressure + 0.30 * clamp((rimPctSim - 0.52) / 0.22, 0, 1) + 0.25 * clamp(overallAssistedPct ?? 0.55, 0, 1), 0.12, 0.96);

  // Rebounding & Defense (zero-centered around 0.50 = NBA average)
  const orebRate = clamp(orbPct != null ? orbPct / 100 : (posGroup === 'C' ? 0.095 : posGroup === 'F' ? 0.05 : 0.025), 0.008, 0.18);
  const drebRate = clamp(drbPct != null ? drbPct / 100 : (posGroup === 'C' ? 0.22 : posGroup === 'F' ? 0.15 : 0.10), 0.04, 0.38);
  const offensiveRebound = clamp(orebRate / 0.14, 0.08, 0.98);
  const defensiveRebound = clamp(drebRate / 0.30, 0.10, 0.98);
  const stlRateSim = clamp(stlPct != null ? stlPct / 100 : 0.015, 0.004, 0.042);
  const blkRateSim = clamp(blkPct != null ? blkPct / 100 : (posGroup === 'C' ? 0.032 : 0.009), 0.001, 0.095);
  const foulRateSim = clamp(mp > 0 ? (pf / mp) * 36 / 100 : 0.030, 0.012, 0.065);
  const dbpmVal = dbpm ?? 0;
  const allDefBonus = Math.min(0.18, (allDefCounts.get(brefId) || 0) * 0.03);
  const dpoyBonus = Math.min(0.16, (dpoyCounts.get(brefId) || 0) * 0.08);
  const sizeNorm = clamp((heightIn - 72) / 14, 0, 1);

  const interiorDefense = clamp(0.42 + dbpmVal * 0.075 + (blkRateSim - 0.018) * 3.8 + (sizeNorm - 0.45) * 0.26 + allDefBonus * 0.65 + dpoyBonus * 0.8, 0.12, 0.99);
  const perimeterDefense = clamp(0.44 + dbpmVal * 0.075 + (stlRateSim - 0.015) * 6.5 + (posGroup === 'C' ? -0.14 : posGroup === 'F' ? 0.05 : 0.06) + allDefBonus * 0.75 + dpoyBonus * 0.5, 0.12, 0.99);
  const helpDefense = clamp(0.45 * interiorDefense + 0.35 * perimeterDefense + 0.20 * clamp(0.5 + dbpmVal * 0.10, 0.1, 0.95), 0.12, 0.98);
  const switchDefense = clamp(0.50 * perimeterDefense + 0.25 * interiorDefense + 0.25 * (posGroup === 'F' ? 0.78 : posGroup === 'G' ? 0.55 : clamp(0.45 + dbpmVal * 0.08, 0.2, 0.8)), 0.12, 0.98);
  const screenNavigation = clamp(0.65 * perimeterDefense + 0.20 * (posGroup === 'G' ? 0.72 : posGroup === 'F' ? 0.55 : 0.25) + 0.15 * (1 - sizeNorm), 0.12, 0.96);

  return {
    brefId,
    seasonYear: season,
    pos,
    posGroup,
    eligibleGroups: eligGroups,
    heightIn,
    teams: [...(teamsByBref.get(brefId) || [])],
    careerGp,
    careerStarts: careerGs,
    careerMpg: round(careerMpg, 1),
    peakMpg: round(peakMpg, 1),
    peakPpg: round(peakPpg, 1),
    allNba: allNbaCounts.get(brefId) || 0,
    allStars: allStarCounts.get(brefId) || 0,
    allDef: allDefCounts.get(brefId) || 0,
    mvps: mvpCounts.get(brefId) || 0,
    dpoys: dpoyCounts.get(brefId) || 0,
    raw: {
      gp, mp, fga, fgm, fg3a, fg3m, fta, ftm, oreb, dreb, reb, ast, stl, blk, tov, pf, pts,
      efg: round(efg, 3),
      ts: round(ts, 3),
      usg: round(usg, 1),
      astPct: round(astPct, 1),
      tovPct: round(tovPct, 1),
      threeRate: round(threeRate, 3),
      threePct: round(rawThreePct, 3),
      shrunkThreePct: round(shrunkThreePct, 3),
      ftr: round(ftr, 3),
      freeThrowPercent: round(freeThrowPercent, 3),
      ftAttempts,
      astToTov: round(astToTov, 2),
      fgaPer36: round(fgaPer36, 1),
      astPer36: round(astPer36, 1),
      ptsPer36: round(ptsPer36, 1),
      ppg: round(ppg, 1),
      rpg: round(rpg, 1),
      apg: round(apg, 1),
      rimShare: round(sRimShare, 3),
      rimPct: round(sRimPct, 3),
      midShare: round(sMidShare, 3),
      midPct: round(sMidPct, 3),
      assisted2Pct: round(assisted2Pct, 3),
      assisted3Pct: round(assisted3Pct, 3),
      overallAssistedPct: round(overallAssistedPct, 3),
      bpm: round(bpm, 1),
      dbpm: round(dbpm, 1),
      obpm: round(obpm, 1),
      missingMask,
    },
    sim: {
      usage: round(usgSim, 3),
      naturalMinutes: round(clamp(mpg, 12, 40), 1),
      initiation: round(initiation, 3),
      creation: round(creation, 3),
      ballSecurity: round(ballSecurity, 3),
      passing: round(passing, 3),
      offBall: round(offBall, 3),
      rimPressure: round(rimPressure, 3),
      tunnelVision: round(tunnelVision, 3),
      rimShare: round(rimShareSim, 3),
      threeShare: round(threeShareSim, 3),
      rimPct: round(rimPctSim, 3),
      midPct: round(midPctSim, 3),
      threePct: round(threePctSim, 3),
      ftPctSim: round(ftPctSim, 3),
      foulDrawRate: round(foulDrawRate, 3),
      turnoverRate: round(tovRateSim, 3),
      gravity: round(gravity, 3),
      interiorGravity: round(interiorGravity, 3),
      pullup: round(pullup, 3),
      catchShoot: round(catchShoot, 3),
      screenQuality: round(screenQuality, 3),
      shortRoll: round(shortRoll, 3),
      cutting: round(cutting, 3),
      offensiveRebound: round(offensiveRebound, 3),
      defensiveRebound: round(defensiveRebound, 3),
      perimeterDefense: round(perimeterDefense, 3),
      interiorDefense: round(interiorDefense, 3),
      helpDefense: round(helpDefense, 3),
      switchDefense: round(switchDefense, 3),
      screenNavigation: round(screenNavigation, 3),
      stealRate: round(stlRateSim, 4),
      blockRate: round(blkRateSim, 4),
      foulRate: round(foulRateSim, 4),
    },
    tsTrans: round(tsTrans, 3),
    missingMask,
  };
}

// --- Exact Pre-Flight Gate Rules: 4 Static Underdog Tiers & 5 Offensive Flaw Tags ---
function classifyUnderdogTier(meta) {
  const allNba = meta.allNba || 0;
  const allStars = meta.allStars || 0;
  if (allNba >= 1 || allStars >= 3) return 15;
  if (allStars >= 1 && allStars <= 2) return 40;
  if (
    (meta.peakMpg >= 28 && meta.peakPpg >= 12.5 && meta.careerGp >= 200) ||
    (meta.careerMpg >= 26 && meta.careerGp >= 250) ||
    (meta.careerStarts >= 200 && meta.careerMpg >= 24) ||
    (meta.curated && (meta.ovr || 0) >= 79 && !meta.isTrap)
  ) {
    return 70;
  }
  if (meta.careerGp == null && meta.ppg != null && meta.careerSpan != null) {
    if (
      (meta.ppg >= 12.0 && meta.careerSpan >= 4) ||
      (meta.ppg >= 10.0 && ((meta.rpg || 0) >= 6.5 || (meta.apg || 0) >= 4.5) && meta.careerSpan >= 4)
    ) {
      return 70;
    }
  }
  return 95;
}

const FLAW_PRIORITY = ['Non-shooter', 'Shaky FT%', 'Tunnel vision', "Can't create", 'No rim pressure'];

function classifyOffensiveFlaws(summary) {
  const r = summary.raw;
  const s = summary.sim;
  const posGroup = summary.posGroup;
  const flaws = [];

  // 1. Non-shooter
  let isNonShooter = false;
  if (summary.seasonYear >= 1980 && r.threeRate != null) {
    isNonShooter = r.threeRate < 0.08 || ((r.shrunkThreePct ?? 0.35) < 0.295 && r.threeRate < 0.22) || s.gravity < 0.28;
  } else {
    isNonShooter =
      (posGroup === 'C' && !((r.freeThrowPercent ?? 0) >= 0.78 && r.ppg >= 18)) ||
      (posGroup === 'F' && (r.freeThrowPercent ?? 0.70) < 0.72) ||
      (r.freeThrowPercent != null && r.freeThrowPercent < 0.68);
  }
  if (isNonShooter) flaws.push('Non-shooter');

  // 2. Shaky FT% — STRICT verified real freeThrowPercent < 0.68 only! Never positional fallback!
  if (r.freeThrowPercent != null && (r.ftAttempts ?? 0) >= 50 && r.freeThrowPercent < 0.68) {
    flaws.push('Shaky FT%');
  }

  // 3. Tunnel vision (excludes low-usage spacers usg < 21)
  const usg = r.usg;
  const astPct = r.astPct;
  const astToTov = r.astToTov;
  let isTunnel = false;
  if (usg != null && usg >= 21) {
    if (usg >= 23.0 && astPct != null && astPct < 11.5 && astToTov != null && astToTov < 1.25) isTunnel = true;
    else if (usg >= 26.0 && astPct != null && astPct < 14.0 && posGroup !== 'C') isTunnel = true;
    else if (r.fgaPer36 >= 14.5 && r.astPer36 < 2.4 && posGroup !== 'C') isTunnel = true;
  } else if (usg == null) {
    if ((r.ppg >= 16.0 && r.apg < 2.2 && posGroup !== 'C') || (r.ppg >= 20.0 && r.apg < 2.8 && posGroup === 'G')) isTunnel = true;
  }
  if (isTunnel) flaws.push('Tunnel vision');

  // 4. Can't create
  const cantCreate =
    (s.creation < 0.36 && s.initiation < 0.38) ||
    (astPct != null && usg != null && astPct < 12.0 && usg < 20.5) ||
    (r.overallAssistedPct != null && r.overallAssistedPct >= 0.72 && (astPct ?? 10) < 14.0) ||
    (r.astPer36 < 2.6 && r.ptsPer36 < 16.0);
  if (cantCreate) flaws.push("Can't create");

  // 5. No rim pressure
  let noRim = false;
  if (summary.seasonYear >= 1997 && r.rimShare != null) {
    noRim =
      (r.rimShare < 0.17 && (r.ftr ?? 0.25) < 0.22) ||
      (r.rimShare < 0.13 && (r.ftr ?? 0.25) < 0.28) ||
      s.rimPressure < 0.30;
  } else if (r.ftr != null) {
    noRim = r.ftr < 0.19 && posGroup !== 'C' && (r.threeRate != null ? r.threeRate >= 0.28 : r.ppg < 16.0);
  }
  if (noRim) flaws.push('No rim pressure');

  const primaryFlaw = FLAW_PRIORITY.find((f) => flaws.includes(f)) || null;
  return { flaws, primaryFlaw };
}

function classifyPrimaryStrength(summary) {
  const s = summary.sim;
  const r = summary.raw;
  if (summary.posGroup === 'C' && s.interiorDefense >= 0.80 && s.rimPressure < 0.70) return 'Rim protection';
  if (s.passing >= 0.72 && s.ballSecurity >= 0.58) return 'Playmaking';
  if (s.gravity >= 0.72 && s.catchShoot >= 0.68) return 'Catch-and-shoot';
  if (s.creation >= 0.72 && s.pullup >= 0.62) return 'Shot creation';
  if (summary.posGroup === 'C' && s.rimPressure >= 0.62) return 'Screen & roll';
  if (s.rimPressure >= 0.68) return 'Rim pressure';
  if (s.catchShoot >= 0.60 && (r.threePct ?? 0) >= 0.36) return 'Floor spacing';
  if (s.offensiveRebound >= 0.62 || s.defensiveRebound >= 0.72) return 'Rebounding';
  if (summary.posGroup === 'C' && s.rimPct >= 0.63) return 'Interior finishing';
  if (s.passing >= 0.56) return 'Ball movement';
  if (s.perimeterDefense >= 0.66) return 'Wing defense';
  if (s.interiorDefense >= 0.66) return 'Rim protection';
  if (s.screenQuality >= 0.66) return 'Screening';
  return 'Spot-up spacing';
}

// 4. Build Compiled Pool: all 362 curated players + expanded ~1,200+ rotation pool
const curatedByNbaId = new Map();
const curatedBySlug = new Map();
for (const p of PLAYERS) {
  if (p.nbaId) curatedByNbaId.set(Number(p.nbaId), p);
  curatedBySlug.set(p.id, p);
}

const compiledMap = new Map(); // key: nbaId (number)
const slugToNbaId = {};
// NBA champion by season-ending year, 1947 onward. Append each new champion before rebuilding.
const CHAMPIONS = ('PHW BLB MNL MNL ROC MNL MNL MNL SYR PHW BOS STL BOS BOS BOS BOS BOS BOS BOS BOS PHI BOS BOS NYK MIL LAL NYK BOS GSW BOS '
  + 'POR WSB SEA LAL BOS LAL PHI BOS LAL BOS LAL LAL DET DET CHI CHI CHI HOU HOU CHI CHI CHI SAS LAL LAL LAL SAS DET SAS MIA SAS BOS LAL LAL '
  + 'DAL MIA MIA SAS GSW CLE GSW GSW TOR LAL MIL GSW DEN BOS OKC NYK').split(' ');
// Played for the champion that season but left (waived, traded or retired) before the title.
const NOT_ON_TITLE_TEAM = new Set(['1972:bayloel01', '1986:willisl01', '1989:dawkida01', '2005:glovedi01', '2009:mihmch01', '2016:harrijo01', '2017:varejan01']);

// Rings = seasons finished on the champion's roster, from Basketball Reference season rows.
function countRings(brefId) {
  const teamRows = new Map();
  for (const row of totalsRows) {
    if (row.player_id !== brefId || /^(TOT|\dTM)$/.test(row.team)) continue;
    teamRows.set(Number(row.season), row.team); // rows run in order, so the last team is where the season ended
  }
  let rings = 0;
  for (const [season, team] of teamRows) {
    if (team === CHAMPIONS[season - 1947] && !NOT_ON_TITLE_TEAM.has(`${season}:${brefId}`)) rings++;
  }
  return rings;
}

const brefSummaryCache = new Map();
function getBrefSummary(brefId) {
  if (brefSummaryCache.has(brefId)) return brefSummaryCache.get(brefId);
  const sum = summarizeBrefPlayer(brefId);
  brefSummaryCache.set(brefId, sum);
  return sum;
}

let curatedMatched = 0;
let curatedMissed = [];
const allPlayersByNbaId = new Map();
const allPlayersByNormName = new Map();
for (const row of ALL_PLAYERS_RAW) {
  allPlayersByNbaId.set(Number(row[0]), row);
  const nn = normName(row[1]);
  if (!allPlayersByNormName.has(nn)) allPlayersByNormName.set(nn, row);
}

function compileEntry({ nbaId, name, slugId = null, curated = null, fromYear = null, toYear = null, ppg = null, rpg = null, apg = null, heightIn = null, active = false }) {
  const brefId = findBrefId(name, slugId, fromYear, toYear);
  if (!brefId) return null;
  const summary = getBrefSummary(brefId);
  if (!summary) return null;

  // Use maximum of curated vs BRef awards; rings are counted from championship rosters
  const allNba = summary.allNba;
  const allStars = Math.max(summary.allStars, curated?.stats?.allStars || 0);
  const mvps = Math.max(summary.mvps, curated?.stats?.mvps || 0);
  const dpoys = Math.max(summary.dpoys, curated?.stats?.dpoys || 0);
  const rings = countRings(brefId);
  const isTrap = Boolean(slugId && DYNASTY_TRAPS[slugId]);

  const underdogTier = classifyUnderdogTier({
    allNba,
    allStars,
    peakMpg: summary.peakMpg,
    peakPpg: summary.peakPpg,
    careerGp: summary.careerGp,
    careerMpg: summary.careerMpg,
    careerStarts: summary.careerStarts,
    curated: Boolean(curated),
    ovr: curated?.ovr || 0,
    isTrap,
    ppg,
    rpg,
    apg,
    careerSpan: fromYear && toYear ? (toYear - fromYear + 1) : null,
  });

  const { flaws, primaryFlaw } = classifyOffensiveFlaws(summary);
  const primaryStrength = classifyPrimaryStrength(summary);

  const s = summary.sim;
  const vec = [
    s.usage, s.naturalMinutes, s.initiation, s.creation, s.ballSecurity, s.passing, s.offBall,
    s.rimPressure, s.tunnelVision, s.rimShare, s.threeShare, s.rimPct, s.midPct, s.threePct,
    s.ftPctSim, s.foulDrawRate, s.turnoverRate, s.gravity, s.interiorGravity, s.pullup,
    s.catchShoot, s.screenQuality, s.shortRoll, s.cutting, s.offensiveRebound, s.defensiveRebound,
    s.perimeterDefense, s.interiorDefense, s.helpDefense, s.switchDefense, s.screenNavigation,
    s.stealRate, s.blockRate, s.foulRate,
  ];
  if (vec.some((v) => !Number.isFinite(v))) {
    throw new Error(`Non-finite vector value for ${name} (${brefId})`);
  }

  return [
    nbaId,                       // 0
    summary.brefId,              // 1
    summary.seasonYear,          // 2
    summary.pos,                 // 3
    summary.posGroup,            // 4
    summary.eligibleGroups.join(''), // 5
    summary.heightIn ?? heightIn ?? 78, // 6
    underdogTier,                // 7
    allNba,                      // 8
    allStars,                    // 9
    mvps,                        // 10
    dpoys,                       // 11
    rings,                       // 12
    summary.raw.freeThrowPercent, // 13 (strict verified real FT% or null)
    summary.raw.ftAttempts,      // 14
    summary.missingMask,         // 15
    primaryStrength,             // 16
    primaryFlaw,                 // 17
    flaws,                       // 18
    summary.teams,               // 19
    vec,                         // 20 (34 finite simulation values)
  ];
}

// Pass A: ALL 362 curated players
for (const p of PLAYERS) {
  const raw = (p.nbaId ? allPlayersByNbaId.get(Number(p.nbaId)) : null) || allPlayersByNormName.get(normName(p.name)) || null;
  const canonicalNbaId = raw ? Number(raw[0]) : Number(p.nbaId);
  const fromYear = raw?.[14] ?? (p.stats?.draftYear || 1995);
  const toYear = raw?.[15] ?? Math.min(2026, fromYear + 12);
  const entry = compileEntry({
    nbaId: canonicalNbaId,
    name: p.name,
    slugId: p.id,
    curated: p,
    fromYear,
    toYear,
    ppg: p.stats?.ppg ?? raw?.[11] ?? null,
    rpg: p.stats?.rpg ?? raw?.[12] ?? null,
    apg: p.stats?.apg ?? raw?.[13] ?? null,
    heightIn: raw?.[5] ?? null,
    active: Boolean(raw?.[16]),
  });
  if (entry) {
    compiledMap.set(canonicalNbaId, entry);
    slugToNbaId[p.id] = canonicalNbaId;
    curatedMatched++;
  } else {
    curatedMissed.push(p.name);
  }
}

// Pass B: Expanded rotation pool (real BRef players with GP >= 150 && peakMpg >= 18, OR active rotation ppg >= 8, OR career ppg >= 10)
let extraCount = 0;
for (const row of ALL_PLAYERS_RAW) {
  const [nbaId, name, , , , heightIn, , , , , , ppg, rpg, apg, fromYear, toYear, activeFlag] = row;
  if (compiledMap.has(Number(nbaId))) continue;
  const span = fromYear && toYear ? (toYear - fromYear + 1) : 1;
  const qualifies =
    (activeFlag === 1 && (ppg ?? 0) >= 8.0) ||
    ((ppg ?? 0) >= 10.0 && span >= 3) ||
    ((ppg ?? 0) >= 7.5 && span >= 6 && (fromYear ?? 0) >= 1980);
  if (!qualifies) continue;
  const entry = compileEntry({
    nbaId: Number(nbaId),
    name,
    fromYear,
    toYear,
    ppg,
    rpg,
    apg,
    heightIn,
    active: activeFlag === 1,
  });
  if (!entry) continue;
  const bSum = getBrefSummary(entry[1]);
  // Require meaningful rotation sample so bench 10-day guys don't bloat bundle
  if ((bSum.careerGp >= 150 && bSum.peakMpg >= 18) || (activeFlag === 1 && bSum.careerGp >= 35)) {
    compiledMap.set(Number(nbaId), entry);
    extraCount++;
  }
}

// Ensure every chapter fact base player has a mapping
const chapterYears = new Map();
for (const row of CHAPTER_FACTS) {
  const key = row[0];
  if (!chapterYears.has(key)) chapterYears.set(key, []);
  chapterYears.get(key).push(row[1]);
}

// Compute summary stats
const tierDist = { 15: 0, 40: 0, 70: 0, 95: 0 };
const flawDist = {};
for (const e of compiledMap.values()) {
  tierDist[e[7]] = (tierDist[e[7]] || 0) + 1;
  for (const f of e[18]) flawDist[f] = (flawDist[f] || 0) + 1;
}
console.log(`Curated matched: ${curatedMatched}/${PLAYERS.length} (${((curatedMatched / PLAYERS.length) * 100).toFixed(1)}%)`);
if (curatedMissed.length) console.log('Curated missed:', curatedMissed);
console.log(`Expanded rotation pool added: ${extraCount}`);
console.log(`Total compiled profiles: ${compiledMap.size}`);
console.log('Underdog tier distribution:', tierDist);
console.log('Offensive flaw distribution:', flawDist);

// Spot checks
for (const checkName of ['LeBron James', 'Stephen Curry', 'Shaquille O\'Neal', 'Ben Wallace', 'Kyle Korver', 'Boris Diaw', 'Manu Ginobili', 'Klay Thompson', 'Bruce Bowen', 'Rasheed Wallace', 'Chauncey Billups', 'Tayshaun Prince', 'Richard Hamilton', 'Tim Duncan']) {
  const raw = ALL_PLAYERS_RAW.find((r) => r[1] === checkName);
  const e = raw ? compiledMap.get(Number(raw[0])) : null;
  if (e) {
    console.log(`  CHECK ${checkName}: yr=${e[2]} pos=${e[3]}(${e[4]}/${e[5]}) tier=${e[7]} as=${e[9]} anba=${e[8]} ft=${e[13]} str=${e[16]} flaw=${e[17]} allFlaws=[${e[18].join(',')}] grav=${e[20][17]} rimP=${e[20][7]} 3r=${e[20][10]} 3p=${e[20][13]}`);
  } else {
    console.log(`  CHECK ${checkName}: NOT FOUND`);
  }
}

// Keep era baselines compact (1947..2027)
const compactBaselines = {};
for (const [yr, b] of Object.entries(eraBaselines)) {
  compactBaselines[yr] = [b.oRtg, b.pace, b.ts, b.efg, b.threeRate, b.threePct ?? null, b.ftr, b.tovPct, b.orbPct];
}

const rowsSorted = [...compiledMap.values()].sort((a, b) => a[0] - b[0]);

const jsOutput = `// Auto-generated by scripts/build-player-profiles.mjs from public Basketball-Reference datasets.
// DO NOT EDIT BY HAND. Re-run: node scripts/build-player-profiles.mjs
//
// Tuple schema (COMPILED_SIM_PROFILES_RAW):
//   [0:nbaId, 1:brefId, 2:seasonYear, 3:pos, 4:posGroup, 5:eligGroups, 6:heightIn, 7:underdogTier,
//    8:allNba, 9:allStars, 10:mvps, 11:dpoys, 12:rings, 13:ftPctVerified, 14:ftAttempts,
//    15:missingMask, 16:primaryStrength, 17:primaryFlaw, 18:flaws, 19:teams, 20:vec(34)]
//
// vec(34) order:
//   [0:usage, 1:naturalMinutes, 2:initiation, 3:creation, 4:ballSecurity, 5:passing, 6:offBall,
//    7:rimPressure, 8:tunnelVision, 9:rimShare, 10:threeShare, 11:rimPct, 12:midPct, 13:threePct,
//    14:ftPctSim, 15:foulDrawRate, 16:turnoverRate, 17:gravity, 18:interiorGravity, 19:pullup,
//    20:catchShoot, 21:screenQuality, 22:shortRoll, 23:cutting, 24:offensiveRebound, 25:defensiveRebound,
//    26:perimeterDefense, 27:interiorDefense, 28:helpDefense, 29:switchDefense, 30:screenNavigation,
//    31:stealRate, 32:blockRate, 33:foulRate]

export const SIM_PROFILES_VERSION = 'bref-v1-${new Date().toISOString().slice(0, 10)}';

export const MODERN_REFERENCE = ${JSON.stringify(MODERN_REFERENCE)};

export const HISTORICAL_DEFENSE_SUMMARIES = ${JSON.stringify(HISTORICAL_DEFENSE_SUMMARIES, null, 2)};

export const ERA_BASELINES_RAW = ${JSON.stringify(compactBaselines)};

export const SLUG_TO_NBA_ID = ${JSON.stringify(slugToNbaId)};

export const COMPILED_SIM_PROFILES_RAW = [
${rowsSorted.map((r) => '  ' + JSON.stringify(r)).join(',\n')}
];

export const FLAW_PRIORITY = ['Non-shooter', 'Shaky FT%', 'Tunnel vision', "Can't create", 'No rim pressure'];

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function decodeRow(r) {
  const v = r[20];
  return {
    nbaId: r[0],
    id: 'nba_' + r[0],
    brefId: r[1],
    seasonYear: r[2],
    pos: r[3],
    posGroup: r[4],
    eligibleGroups: String(r[5] || r[4]).split(''),
    heightIn: r[6],
    underdogTier: r[7],
    allNba: r[8],
    allStars: r[9],
    mvps: r[10],
    dpoys: r[11],
    rings: r[12],
    freeThrowPercent: r[13],
    ftAttempts: r[14],
    missingMask: r[15],
    primaryStrength: r[16],
    primaryFlaw: r[17],
    flaws: r[18],
    teams: r[19],
    compiled: true,
    usage: v[0],
    naturalMinutes: v[1],
    initiation: v[2],
    creation: v[3],
    ballSecurity: v[4],
    passing: v[5],
    offBall: v[6],
    rimPressure: v[7],
    tunnelVision: v[8],
    rimShare: v[9],
    threeShare: v[10],
    rimPct: v[11],
    midPct: v[12],
    threePct: v[13],
    ftPctSim: v[14],
    foulDrawRate: v[15],
    turnoverRate: v[16],
    gravity: v[17],
    interiorGravity: v[18],
    pullup: v[19],
    catchShoot: v[20],
    screenQuality: v[21],
    shortRoll: v[22],
    cutting: v[23],
    offensiveRebound: v[24],
    defensiveRebound: v[25],
    perimeterDefense: v[26],
    interiorDefense: v[27],
    helpDefense: v[28],
    switchDefense: v[29],
    screenNavigation: v[30],
    stealRate: v[31],
    blockRate: v[32],
    foulRate: v[33],
  };
}

export const COMPILED_SIM_PROFILES_BY_NBA_ID = new Map(
  COMPILED_SIM_PROFILES_RAW.map((row) => [row[0], decodeRow(row)])
);

export function getEraBaseline(seasonYear) {
  const r = ERA_BASELINES_RAW[String(seasonYear)];
  if (!r) return MODERN_REFERENCE;
  return {
    oRtg: r[0], pace: r[1], ts: r[2], efg: r[3], threeRate: r[4],
    threePct: r[5], ftr: r[6], tovPct: r[7], orbPct: r[8],
  };
}

export function classifyUnderdogTier(meta = {}) {
  const allNba = Number(meta.allNba || 0);
  const allStars = Number(meta.allStars || 0);
  if (allNba >= 1 || allStars >= 3) return 15;
  if (allStars >= 1 && allStars <= 2) return 40;
  if (
    (meta.peakMpg >= 28 && meta.peakPpg >= 12.5 && meta.careerGp >= 200) ||
    (meta.careerMpg >= 26 && meta.careerGp >= 250) ||
    (meta.careerStarts >= 200 && meta.careerMpg >= 24) ||
    (meta.curated && Number(meta.ovr || 0) >= 79 && !meta.isTrap)
  ) return 70;
  const span = meta.careerSpan ?? (meta.fromYear != null && meta.toYear != null ? (meta.toYear - meta.fromYear + 1) : null);
  const ppg = meta.ppg ?? null;
  if (ppg != null && span != null) {
    if ((ppg >= 12.0 && span >= 4) || (ppg >= 10.0 && (Number(meta.rpg || 0) >= 6.5 || Number(meta.apg || 0) >= 4.5) && span >= 4)) {
      return 70;
    }
  }
  return 95;
}

export function classifyOffensiveFlaws(entry = {}) {
  // Compiled profile already has exact BRef-grounded flaws
  if (entry.compiled && Array.isArray(entry.flaws)) {
    return { flaws: entry.flaws, primaryFlaw: entry.primaryFlaw ?? null };
  }
  const posGroup = entry.posGroup || 'F';
  const ppg = Number(entry.ppg ?? 0);
  const rpg = Number(entry.rpg ?? 0);
  const apg = Number(entry.apg ?? 0);
  const fromYear = Number(entry.fromYear ?? 2005);
  const heightIn = entry.heightInches ?? entry.heightIn ?? null;
  const flaws = [];

  // 1. Non-shooter fallback (uncompiled directory)
  if (posGroup === 'C' && ((fromYear < 2014 && ppg < 18) || (apg < 2.0 && ppg < 12))) {
    flaws.push('Non-shooter');
  }
  // 2. Shaky FT% — NEVER inferred from position! Only if verified real freeThrowPercent < 0.68
  if (entry.freeThrowPercent != null && Number(entry.ftAttempts || 0) >= 50 && entry.freeThrowPercent < 0.68) {
    flaws.push('Shaky FT%');
  }
  // 3. Tunnel vision fallback
  if ((ppg >= 16.0 && apg < 2.2 && posGroup !== 'C') || (ppg >= 20.0 && apg < 2.8 && posGroup === 'G')) {
    flaws.push('Tunnel vision');
  }
  // 4. Can't create fallback
  if ((apg < 2.4 && ppg < 15.0) || (posGroup === 'C' && apg < 2.2 && ppg < 18.0)) {
    flaws.push("Can't create");
  }
  // 5. No rim pressure fallback
  if (posGroup !== 'C' && rpg < 3.5 && ppg < 14.0 && heightIn != null && heightIn <= 78) {
    flaws.push('No rim pressure');
  }
  const primaryFlaw = FLAW_PRIORITY.find((f) => flaws.includes(f)) || null;
  return { flaws, primaryFlaw };
}

export function buildFallbackSimProfile(entry = {}) {
  const rawPos = String(entry.pos || entry.primaryPos || 'SF').toUpperCase();
  const primaryPos = ['PG', 'SG', 'SF', 'PF', 'C'].includes(rawPos.split('-')[0])
    ? rawPos.split('-')[0]
    : rawPos.startsWith('G') ? 'SG' : rawPos.startsWith('C') ? 'C' : 'SF';
  const posGroup = primaryPos === 'PG' || primaryPos === 'SG' ? 'G' : primaryPos === 'C' ? 'C' : 'F';
  const eligSet = new Set();
  for (const tok of rawPos.split(/[-/,\\s]+/)) {
    if (tok === 'PG' || tok === 'SG' || tok === 'G') eligSet.add('G');
    else if (tok === 'SF' || tok === 'PF' || tok === 'F') eligSet.add('F');
    else if (tok === 'C') eligSet.add('C');
  }
  if (!eligSet.size) eligSet.add(posGroup);

  const ppg = clamp(Number(entry.ppg ?? 6.5), 1, 35);
  const rpg = clamp(Number(entry.rpg ?? 2.8), 0.5, 16);
  const apg = clamp(Number(entry.apg ?? 1.4), 0.2, 11);
  const fromYear = Number(entry.fromYear ?? 2005);
  const heightIn = Number(entry.heightInches ?? entry.heightIn ?? (posGroup === 'G' ? 75 : posGroup === 'C' ? 83 : 80));
  const { flaws, primaryFlaw } = classifyOffensiveFlaws({
    posGroup, ppg, rpg, apg, fromYear, heightInches: heightIn,
    freeThrowPercent: entry.freeThrowPercent ?? null, ftAttempts: entry.ftAttempts ?? 0,
  });
  const underdogTier = classifyUnderdogTier({
    allNba: entry.allNba || 0,
    allStars: entry.allStars || 0,
    curated: Boolean(entry.curated),
    ovr: entry.ovr || 0,
    ppg: entry.ppg ?? null,
    rpg: entry.rpg ?? null,
    apg: entry.apg ?? null,
    fromYear: entry.fromYear ?? null,
    toYear: entry.toYear ?? null,
  });

  const modernShooter = fromYear >= 2012 && posGroup !== 'C';
  const threeShare = posGroup === 'C' ? 0.06 : modernShooter ? 0.34 : 0.16;
  const rimShare = posGroup === 'C' ? 0.58 : 0.30;
  const usg = clamp(0.12 + ppg * 0.0085 + apg * 0.005, 0.11, 0.32);
  const passing = clamp(0.15 + apg * 0.085, 0.12, 0.85);
  const creation = clamp(0.16 + ppg * 0.018 + apg * 0.032, 0.12, 0.82);
  const gravity = posGroup === 'C' ? 0.18 : modernShooter ? 0.44 : 0.30;
  const rimPressure = posGroup === 'C' ? clamp(0.38 + ppg * 0.014, 0.32, 0.72) : clamp(0.22 + ppg * 0.013, 0.18, 0.62);

  return {
    nbaId: Number(entry.nbaId || 0),
    id: entry.id || ('nba_' + (entry.nbaId || 'unknown')),
    name: entry.name || 'Player',
    brefId: null,
    seasonYear: Number(entry.toYear || fromYear || 2010),
    pos: primaryPos,
    posGroup,
    eligibleGroups: [...eligSet],
    heightIn,
    underdogTier,
    allNba: Number(entry.allNba || 0),
    allStars: Number(entry.allStars || 0),
    mvps: Number(entry.mvps || 0),
    dpoys: Number(entry.dpoys || 0),
    rings: Number(entry.rings || 0),
    freeThrowPercent: entry.freeThrowPercent ?? null,
    ftAttempts: Number(entry.ftAttempts || 0),
    missingMask: 255,
    primaryStrength: posGroup === 'C' ? 'Interior finishing' : apg >= 4 ? 'Ball movement' : 'Spot-up spacing',
    primaryFlaw,
    flaws,
    teams: entry.team ? [entry.team] : [],
    compiled: false,
    usage: usg,
    naturalMinutes: clamp(14 + ppg * 0.9, 12, 34),
    initiation: clamp(0.35 * creation + 0.35 * passing + 0.2 * 0.55 + 0.1 * 0.35, 0.12, 0.80),
    creation,
    ballSecurity: 0.56,
    passing,
    offBall: clamp(0.38 * gravity + 0.30 * 0.52 + 0.32 * passing, 0.18, 0.78),
    rimPressure,
    tunnelVision: clamp((usg - 0.20) * 1.4 * (1 - passing), 0, 0.75),
    rimShare,
    threeShare,
    rimPct: posGroup === 'C' ? 0.61 : 0.57,
    midPct: 0.385,
    threePct: posGroup === 'C' ? 0.26 : 0.335,
    ftPctSim: entry.freeThrowPercent != null ? clamp(entry.freeThrowPercent, 0.45, 0.93) : 0.75,
    foulDrawRate: clamp(0.08 + rimPressure * 0.09, 0.06, 0.20),
    turnoverRate: clamp(0.115 + (usg - 0.15) * 0.15, 0.09, 0.19),
    gravity,
    interiorGravity: posGroup === 'C' ? 0.54 : 0.28,
    pullup: clamp(0.25 + ppg * 0.015, 0.15, 0.65),
    catchShoot: clamp(posGroup === 'C' ? 0.22 : 0.46, 0.18, 0.68),
    screenQuality: posGroup === 'C' ? 0.68 : posGroup === 'F' ? 0.48 : 0.26,
    shortRoll: posGroup === 'C' ? 0.36 + passing * 0.25 : 0.32,
    cutting: clamp(0.35 + rimPressure * 0.35, 0.25, 0.72),
    offensiveRebound: clamp(rpg / 12, 0.12, 0.75),
    defensiveRebound: clamp(rpg / 9.5, 0.18, 0.80),
    perimeterDefense: posGroup === 'C' ? 0.34 : 0.44,
    interiorDefense: posGroup === 'C' ? 0.52 : 0.36,
    helpDefense: 0.42,
    switchDefense: posGroup === 'F' ? 0.48 : 0.38,
    screenNavigation: posGroup === 'G' ? 0.48 : 0.36,
    stealRate: 0.013,
    blockRate: posGroup === 'C' ? 0.025 : 0.007,
    foulRate: 0.032,
  };
}

export function getSimProfileByNbaId(nbaId) {
  return COMPILED_SIM_PROFILES_BY_NBA_ID.get(Number(nbaId)) || null;
}

export function getSimProfile(playerOrId) {
  if (!playerOrId) return null;
  if (typeof playerOrId === 'string') {
    const clean = playerOrId.startsWith('nba_') ? Number(playerOrId.slice(4)) : SLUG_TO_NBA_ID[playerOrId];
    if (clean) return getSimProfileByNbaId(clean);
    return null;
  }
  if (typeof playerOrId === 'number') return getSimProfileByNbaId(playerOrId);
  if (playerOrId.nbaId) {
    const hit = getSimProfileByNbaId(playerOrId.nbaId);
    if (hit) return { ...hit, name: playerOrId.name || hit.name, id: playerOrId.id || hit.id };
  }
  if (playerOrId.id && SLUG_TO_NBA_ID[playerOrId.id]) {
    const hit = getSimProfileByNbaId(SLUG_TO_NBA_ID[playerOrId.id]);
    if (hit) return { ...hit, name: playerOrId.name || hit.name, id: playerOrId.id };
  }
  return buildFallbackSimProfile(playerOrId);
}
`;

const dtsOutput = `export type UnderdogTier = 15 | 40 | 70 | 95;
export type OffensiveFlaw = 'Non-shooter' | 'Shaky FT%' | 'Tunnel vision' | "Can't create" | 'No rim pressure';
export type PosGroup = 'G' | 'F' | 'C';

export interface SimProfile {
  nbaId: number;
  id: string;
  name?: string;
  brefId: string | null;
  seasonYear: number;
  pos: string;
  posGroup: PosGroup;
  eligibleGroups: PosGroup[];
  heightIn: number;
  underdogTier: UnderdogTier;
  allNba: number;
  allStars: number;
  mvps: number;
  dpoys: number;
  rings: number;
  freeThrowPercent: number | null;
  ftAttempts: number;
  missingMask: number;
  primaryStrength: string;
  primaryFlaw: OffensiveFlaw | null;
  flaws: OffensiveFlaw[];
  teams: string[];
  compiled: boolean;
  usage: number;
  naturalMinutes: number;
  initiation: number;
  creation: number;
  ballSecurity: number;
  passing: number;
  offBall: number;
  rimPressure: number;
  tunnelVision: number;
  rimShare: number;
  threeShare: number;
  rimPct: number;
  midPct: number;
  threePct: number;
  ftPctSim: number;
  foulDrawRate: number;
  turnoverRate: number;
  gravity: number;
  interiorGravity: number;
  pullup: number;
  catchShoot: number;
  screenQuality: number;
  shortRoll: number;
  cutting: number;
  offensiveRebound: number;
  defensiveRebound: number;
  perimeterDefense: number;
  interiorDefense: number;
  helpDefense: number;
  switchDefense: number;
  screenNavigation: number;
  stealRate: number;
  blockRate: number;
  foulRate: number;
}

export const SIM_PROFILES_VERSION: string;
export const MODERN_REFERENCE: Record<string, number>;
export const HISTORICAL_DEFENSE_SUMMARIES: Record<string, {
  season: number; abbrev: string; team: string; w: number | null; l: number | null;
  pace: number; dRtg: number; lgORtg: number; relDRtg: number;
  oppEfgDelta: number; oppTovDelta: number; drbPctDelta: number; oppFtFgaDelta: number;
}>;
export const SLUG_TO_NBA_ID: Record<string, number>;
export const FLAW_PRIORITY: OffensiveFlaw[];
export const COMPILED_SIM_PROFILES_BY_NBA_ID: Map<number, SimProfile>;
export function getEraBaseline(seasonYear: number): Record<string, number | null>;
export function classifyUnderdogTier(meta: Record<string, unknown>): UnderdogTier;
export function classifyOffensiveFlaws(entry: Record<string, unknown>): { flaws: OffensiveFlaw[]; primaryFlaw: OffensiveFlaw | null };
export function buildFallbackSimProfile(entry: Record<string, unknown>): SimProfile;
export function getSimProfileByNbaId(nbaId: number): SimProfile | null;
export function getSimProfile(playerOrId: string | number | Record<string, unknown> | null | undefined): SimProfile | null;
`;

fs.writeFileSync(OUT_JS, jsOutput, 'utf8');
fs.writeFileSync(OUT_DTS, dtsOutput, 'utf8');
const kb = (fs.statSync(OUT_JS).size / 1024).toFixed(1);
console.log(`Wrote ${OUT_JS} (${kb} KB) and ${OUT_DTS}`);
