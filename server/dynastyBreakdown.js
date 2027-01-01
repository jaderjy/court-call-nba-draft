// Post-series Team Breakdown for $15 Dynasty.
// Reuses the live draft's calculateTeamMetrics so TEAM OVR, the five rating bars, and fit tags
// always mean the same thing in both games. Only ever attached to series that have finished.

import { calculateTeamMetrics } from '../shared/gameEngine.js';
import { DYNASTY_POSITIONS, slotDynastyPlayers } from '../shared/dynastyLineup.js';
import { evaluateV3Fit } from '../shared/dynastyV3Profile.js';

const BARS = ['offense', 'defense', 'playmaking', 'rebounding', 'clutch'];
// The sim gives the 6th Man 20 minutes and leaves the starters about 36.
const STARTER_MIN = 36;
const SIXTH_MIN = 20;

function metricsFor(slotted, sixth = null, strategy = false) {
  const roster = slotted.map(({ player, slotType }, slotIndex) => ({
    slotIndex, slotType, isBench: false, minutes: STARTER_MIN, pick: { player },
  }));
  if (sixth) roster.push({ slotIndex: 5, slotType: '6TH', isBench: true, minutes: SIXTH_MIN, pick: { player: sixth } });
  return calculateTeamMetrics(roster, true, { ballClash: !strategy });
}

// Lineup quality inputs shared by the sim and the breakdown, so a tag shown to the player is one the sim used.
export function dynastyLineupMetrics(starters, sixth, rule, systems = [], strategy = false) {
  const slots = slotDynastyPlayers(starters, rule, 0, systems);
  const slotted = (slots || starters.map(player => ({ player, slot: 'FLEX', penalty: 0 })))
    .map(({ player, slot, penalty }) => ({ player, slotType: penalty > 0 ? slot : player.primaryPos }));
  return {
    metrics: metricsFor(slotted, sixth, strategy),
    oopPenalty: (slots || []).reduce((sum, s) => sum + s.penalty, 0),
  };
}

export function dynastyOpponentMetrics(players, strategy = false) {
  return metricsFor(players.map((player, i) => ({ player, slotType: DYNASTY_POSITIONS[i] })), null, strategy);
}

function publicMetrics(m) {
  return {
    teamOvr: m.teamOvr,
    bars: Object.fromEntries(BARS.map(key => [key, m[key]])),
    fitLabel: m.synergy.label,
    fitBonus: m.synergy.bonus,
    tags: m.synergy.badges.map(({ label, delta }) => ({ label, delta })),
    oopCount: m.oopCount,
  };
}

const perGame = (games, pick) => games.reduce((sum, g) => sum + pick(g), 0) / Math.max(1, games.length);

function leadingScorer(games, key) {
  const totals = new Map();
  for (const g of games) {
    for (const r of g[key] || []) {
      const t = totals.get(r.playerId) || { name: r.name, pts: 0, fgm: 0, fga: 0 };
      t.pts += r.pts; t.fgm += r.fgm; t.fga += r.fga;
      totals.set(r.playerId, t);
    }
  }
  const top = [...totals.values()].sort((a, b) => b.pts - a.pts)[0];
  return top && { name: top.name, ppg: (top.pts / games.length).toFixed(1), fg: Math.round((100 * top.fgm) / Math.max(1, top.fga)) };
}

// Usage = a player's share of the listed players' shots, free-throw trips, and turnovers.
// 20% is an even split between five starters.
export function seriesUsage(games, key) {
  const totals = new Map();
  for (const g of games) {
    for (const r of g[key] || []) {
      const t = totals.get(r.playerId) || { id: r.playerId, name: r.name, pts: 0, fga: 0, fta: 0, tov: 0 };
      t.pts += r.pts || 0; t.fga += r.fga || 0; t.fta += r.fta || 0; t.tov += r.tov || 0;
      totals.set(r.playerId, t);
    }
  }
  const plays = t => t.fga + 0.44 * t.fta + t.tov;
  const all = [...totals.values()].reduce((sum, t) => sum + plays(t), 0) || 1;
  return [...totals.values()]
    .map(t => ({
      id: t.id,
      name: t.name,
      usage: Math.round((1000 * plays(t)) / all) / 10,
      ppg: Math.round((10 * t.pts) / Math.max(1, games.length)) / 10,
      ts: Math.round((100 * t.pts) / Math.max(1, 2 * (t.fga + 0.44 * t.fta))),
    }))
    .sort((a, b) => b.usage - a.usage);
}

const CARD_FIT = {
  'pace-and-space': f => (f.shooter >= 4 ? [5, `You start ${f.shooter} shooters`] : [2.5, 'Helps every three you take']),
  'motion-read': f => (f.creator >= 2 ? [5.5, `You start ${f.creator} creators`] : [1]),
  'grit-and-grind': () => [3.5, 'Helps any lineup on defense'],
  'heliocentric-spread': f => (f.shooter >= 3 ? [5, `You start ${f.shooter} shooters`] : [1]),
  'twin-towers': f => (f.pureCenter >= 2 ? [4, 'You start 2 Centers'] : [1]),
  'seven-seconds': f => (f.pureCenter === 0 ? [4, 'You start no Center'] : [0]),
  'heliocentric-iso': () => [1],
  'no-threes': f => (f.nonshooter >= 2 ? [f.nonshooter, `You start ${f.nonshooter} non-shooters`] : [1]),
  'spurs-motion': () => [5, 'Helps any lineup on offense'],
  'switch-heavy-lab': () => [3, 'More ways to set your lineup'],
  'thibs-ironman': () => [2],
};

// Points new players at one sensible card. Uses only who is in the lineup, and never the Keys gamble.
export function suggestCard(offers, starters, coach) {
  const { counts } = evaluateV3Fit(starters);
  const best = offers
    .filter(c => CARD_FIT[c.id] && !(c.kind === 'coach' && coach))
    .map(c => ({ id: c.id, fit: CARD_FIT[c.id](counts) }))
    .sort((a, b) => b.fit[0] - a.fit[0])[0];
  return best?.fit[1] ? { id: best.id, reason: best.fit[1] } : null;
}

// One or two literal sentences, built only from what the box scores and the sim's own fit checks recorded.
export function seriesTakeaway({ games, won, yourOvr, oppOvr, issues = [] }) {
  const sign = won ? 1 : -1;
  const pts = n => `${n} ${n === 1 ? 'point' : 'points'} a game`;
  const edges = [
    { value: perGame(games, g => g.channels?.paint || 0), say: n => `${won ? 'won' : 'lost'} the paint by ${pts(n)}` },
    { value: perGame(games, g => g.channels?.three || 0), say: n => `${won ? 'outscored them' : 'were outscored'} from three by ${pts(n)}` },
    { value: perGame(games, g => g.channels?.tov || 0), say: () => (won ? 'took better care of the ball' : 'gave the ball away more often') },
    { value: perGame(games, g => g.channels?.glass || 0), say: () => (won ? 'got more second chances on the glass' : 'gave up more second chances on the glass') },
  ].map(e => ({ ...e, edge: e.value * sign })).sort((a, b) => b.edge - a.edge);
  const margin = Math.abs(perGame(games, g => g.scoreFor - g.scoreAgainst)).toFixed(1);
  const cause = edges[0].edge >= 1
    ? edges[0].say(Math.round(edges[0].edge))
    : `${won ? 'won' : 'lost'} without one clear edge; the average margin was ${margin} points`;

  const gap = yourOvr - oppOvr;
  const upset = won ? gap <= -1 : gap >= 1;
  const first = upset
    ? `Your Team OVR was ${won ? 'lower' : 'higher'} (${yourOvr.toFixed(1)} to ${oppOvr.toFixed(1)}), but you ${cause}.`
    : `You ${cause}.`;

  const losses = games.filter(g => !g.userWon).length;
  const worst = [...issues].sort((a, b) => b.penalty - a.penalty)[0];
  if (worst && (!won || losses >= 2)) return `${first} ${worst.label} cost you${won ? ' the games you lost' : ''}: ${worst.copy.charAt(0).toLowerCase()}${worst.copy.slice(1)}`;
  // A scorer who used far more than an even share and shot poorly explains a loss better than a stat line.
  const ballHog = !won && seriesUsage(games, 'yourBox')[0];
  if (ballHog && ballHog.usage >= 28 && ballHog.ts < 52) {
    return `${first} ${ballHog.name} used ${Math.round(ballHog.usage)}% of your plays at ${ballHog.ts}% true shooting.`;
  }
  const star = leadingScorer(games, won ? 'yourBox' : 'theirBox');
  if (!star) return first;
  return `${first} ${star.name} ${won ? 'led you with' : 'averaged'} ${star.ppg} points on ${star.fg}% shooting${won ? '' : ' against you'}.`;
}

const TOUCH_LABELS = ['Crowded touches', 'Needs a primary creator'];
const FIT_TO_OVR = 1.24; // the sim weighs a point of fit penalty like this much Team OVR

// Team-level only: says what went wrong with touches, never which player caused it.
export function touchesNote(starters, coach, systems, strategy) {
  if (!strategy) return null;
  const issue = evaluateV3Fit(starters, { coaches: coach ? [coach] : [], systems, strategy }).issues.find(i => TOUCH_LABELS.includes(i.label));
  return issue ? { label: issue.label, copy: issue.copy } : null;
}

export function buildSeriesBreakdown({ games, won, starters, sixth, rule, coach, systems, bossPlayers, strategy = false }) {
  const you = dynastyLineupMetrics(starters, sixth, rule, systems, strategy).metrics;
  const opponent = dynastyOpponentMetrics(bossPlayers, strategy);
  const { issues } = evaluateV3Fit(starters, { coaches: coach ? [coach] : [], systems, strategy });
  const yours = publicMetrics(you);
  for (const i of issues) if (TOUCH_LABELS.includes(i.label)) yours.tags.push({ label: i.label, delta: -Math.round(i.penalty * FIT_TO_OVR * 10) / 10 });
  return {
    you: { ...yours, usage: seriesUsage(games, 'yourBox') },
    opponent: { ...publicMetrics(opponent), usage: seriesUsage(games, 'theirBox') },
    takeaway: seriesTakeaway({ games, won, yourOvr: you.teamOvr, oppOvr: opponent.teamOvr, issues }),
  };
}
