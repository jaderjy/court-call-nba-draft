// Compiles shared/decadeProfiles.js: one real season per player for each decade-themed draft pool.
// A 2010s draft then deals the Timberwolves Karl-Anthony Towns, not his current or career card.
// Source: the same public Basketball-Reference tables as build-player-profiles.mjs.
//
// Usage: node scripts/build-decade-profiles.mjs [folder with already downloaded CSV files]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PLAYERS, NBA_TEAMS, DECADE_POOLS } from '../shared/players.js';
import { getSimProfile } from '../shared/simProfiles.js';
import { DECADE_JERSEYS } from './lib/decade-jerseys.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'shared', 'decadeProfiles.js');
const BASE_URL = 'https://raw.githubusercontent.com/sumitrodatta/bball-reference-datasets/master/Data/';
const localDir = process.argv[2];

// NBA champion by season-ending year, 1980 onward.
const CHAMPIONS = ('LAL BOS LAL PHI BOS LAL BOS LAL LAL DET DET CHI CHI CHI HOU HOU CHI CHI CHI SAS LAL LAL LAL SAS DET SAS MIA SAS BOS LAL LAL '
  + 'DAL MIA MIA SAS GSW CLE GSW GSW TOR LAL').split(' ');
// On that champion's books during the season but gone before the title (same list as build-player-profiles.mjs).
const NOT_ON_TITLE_TEAM = new Set(['1986:willisl01', '1989:dawkida01', '2005:glovedi01', '2009:mihmch01', '2016:harrijo01', '2017:varejan01']);

// Basketball-Reference codes to the site's codes. Earlier names of a franchise keep their own nickname.
const TEAM_CODES = {
  PHO: ['PHX'], BRK: ['BKN'], CHO: ['CHA'], CHH: ['CHA'], NOH: ['NOP', 'Hornets'], NOK: ['NOP', 'Hornets'],
  WSB: ['WAS', 'Bullets'], VAN: ['MEM'], KCK: ['SAC'], SDC: ['LAC'], SFW: ['GSW'], PHW: ['GSW'],
  SDR: ['HOU'], STL: ['ATL'], BUF: ['LAC', 'Braves'], NOJ: ['UTA'], CIN: ['SAC', 'Royals'], BAL: ['WAS', 'Bullets'],
};
const siteTeams = new Set(NBA_TEAMS.map((t) => t.code));

function parseLine(line) {
  const out = [];
  let cur = '', quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === ',' && !quoted) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}
async function table(name) {
  let text;
  if (localDir) text = fs.readFileSync(path.join(localDir, `${name.replaceAll(' ', '_')}.csv`), 'utf8');
  else {
    const res = await fetch(`${BASE_URL}${encodeURIComponent(name)}.csv`);
    if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
    text = await res.text();
  }
  const [head, ...lines] = text.split(/\r?\n/).filter(Boolean);
  const keys = parseLine(head);
  return lines.map((line) => Object.fromEntries(parseLine(line).map((v, i) => [keys[i], v === 'NA' ? '' : v])));
}
const num = (v) => (v === '' || v == null ? null : Number(v));
const r1 = (n) => Math.round(n * 10) / 10;

const [totals, advanced, allStars, awards] = await Promise.all(
  ['Player Totals', 'Advanced', 'All-Star Selections', 'Player Award Shares'].map(table));

const isTotal = (team) => /^(TOT|\dTM)$/.test(team);
const key = (r) => `${r.player_id}:${r.season}:${r.team}`;
const advByKey = new Map(advanced.map((r) => [key(r), r]));
const stints = new Map();
for (const r of totals) {
  if (!['NBA', 'BAA'].includes(r.lg) || isTotal(r.team) || !num(r.g) || !num(r.mp)) continue;
  if (!stints.has(r.player_id)) stints.set(r.player_id, []);
  stints.get(r.player_id).push(r);
}

// A handful of games can post wild rates, so they only count when nothing longer exists.
const fullSeasons = (rows) => { const real = rows.filter((r) => num(r.g) >= 20); return real.length ? real : rows; };

// How good a season was, on one scale across a career. Short seasons are marked down.
function quality(r) {
  const adv = advByKey.get(key(r)) || {};
  const g = num(r.g), mpg = num(r.mp) / g;
  const played = num(r.season) === 1999 ? g * 82 / 50 : num(r.season) === 2012 ? g * 82 / 66 : g; // lockout seasons
  const shortSeason = played >= 55 ? 0 : played >= 45 ? 2 : played >= 35 ? 5 : played >= 20 ? 8 : 30;
  return (num(adv.per) ?? 12) * 0.6 + (num(adv.bpm) ?? (num(adv.per) ?? 15) * 0.5 - 7.5) + mpg * 0.3 - shortSeason;
}
const best = (rows, score) => rows.reduce((a, b) => (score(b) > score(a) ? b : a));
const siteTeam = (r) => TEAM_CODES[r.team] || [r.team];

const out = {};
const missing = [];
const needJersey = [];
for (const [pool, { era, from, to, preferFrom }] of Object.entries(DECADE_POOLS)) {
  out[pool] = {};
  for (const p of PLAYERS.filter((x) => x.eras.includes(era))) {
    const brefId = getSimProfile(p)?.brefId;
    const career = stints.get(brefId) || [];
    let rows = fullSeasons(career.filter((r) => num(r.season) >= from && num(r.season) <= to));
    if (!rows.length) { missing.push(`${pool}: ${p.id}`); continue; }
    // The player's familiar team wins when two seasons are about as good.
    const score = (r) => quality(r) + (siteTeam(r)[0] === p.team ? 2.5 : 0);
    const inside = preferFrom ? rows.filter((r) => num(r.season) >= preferFrom) : rows;
    // The 80s/90s pool also holds older legends, who keep their prime.
    if (inside.length && quality(best(inside, quality)) >= quality(best(rows, quality)) - 7) rows = inside;
    const pick = best(rows, score);
    const season = num(pick.season), g = num(pick.g);
    const [team, nickname] = siteTeam(pick);
    if (!siteTeams.has(team)) throw new Error(`Unknown team ${team} for ${p.id}`);

    const peak = quality(best(fullSeasons(career), quality));
    const drop = Math.min(22, Math.max(0, Math.round((peak - quality(pick)) * 0.6 - 1)));
    const inPool = (r) => num(r.season) >= from && num(r.season) <= to;
    const endTeam = new Map();
    for (const r of career.filter(inPool)) endTeam.set(num(r.season), r.team); // rows run in order, last one is the final team
    const rings = [...endTeam].filter(([s, t]) => CHAMPIONS[s - 1980] === t && !NOT_ON_TITLE_TEAM.has(`${s}:${brefId}`)).length;
    const count = (list, test) => list.filter((r) => r.player_id === brefId && inPool(r) && test(r)).length;
    const won = (award) => count(awards, (r) => r.award === award && r.winner === 'TRUE');

    const jersey = DECADE_JERSEYS[`${p.id}:${team}:${pool}`] ?? DECADE_JERSEYS[`${p.id}:${team}`] ?? (team === p.team ? p.jersey : null);
    if (jersey == null) needJersey.push(`${p.id}:${team} ${season}`);
    const older = from === 0; // trophies from before 1980 are already right on the legend's own card
    out[pool][p.id] = [season, team, nickname || null, jersey, drop, g,
      r1(num(pick.pts) / g), r1((num(pick.trb) ?? 0) / g), r1((num(pick.ast) ?? 0) / g),
      older && num(career[0].season) && Math.min(...career.map((r) => num(r.season))) < 1980 ? null
        : [rings, count(allStars, (r) => r.lg === 'NBA'), won('nba mvp'), won('nba dpoy')]];
  }
}

const body = Object.entries(out).map(([pool, players]) =>
  `  '${pool}': {\n${Object.entries(players).map(([id, row]) => `    '${id}': ${JSON.stringify(row)},`).join('\n')}\n  },`).join('\n');
fs.writeFileSync(OUT, `// Auto-generated by scripts/build-decade-profiles.mjs from public Basketball-Reference tables. Do not edit by hand.
// One real season per player for each decade-themed draft pool, read by getPoolPlayers in players.js.
// [season end year, team, older team nickname, jersey, points below the player's career-best rating, games,
//  ppg, rpg, apg, [rings, All-Star picks, MVPs, DPOYs won in that decade] or null to keep the player's own]
export const DECADE_PROFILES = {
${body}
};
`);
for (const [pool, players] of Object.entries(out)) console.log(pool, Object.keys(players).length);
console.log('No season in that decade:', missing);
console.log(`Jersey number missing (${needJersey.length}):\n${needJersey.join('\n')}`);
