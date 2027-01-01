// Pure-JS Dynasty v3 Catalog (browser & Node parity, zero Node-only imports)

export const DYNASTY_V3_VERSION = '3.0';

export const OPPONENT_STYLE_LABELS = Object.freeze({
  'paint-bruisers': 'Double Bigs',
  'splash-dynasty': '5-Out',
  'iso-superteam': 'Iso Heavy',
  'lockdown-factory': 'Half-Court D',
  'small-ball-chaos': 'Push the Pace',
});

// First US Eastern daily on the strategy rules: star clashes, smaller boards, specialist free agents
// and the $22 Act II cap. Earlier dailies, and runs already started on them, keep the old rules.
// Free Play uses the new rules for every new run. The start date must be in the future on release day.
export const DYNASTY_STRATEGY_START = '2027-01-02';
export const usesStrategyRules = (mode, dateKey) => mode === 'random' || String(dateKey || '') >= DYNASTY_STRATEGY_START;

export const CAP_CURVES = Object.freeze({
  A_FLAT_18: Object.freeze({ id: 'A_FLAT_18', label: 'Flat $18', act1: [15, 16, 17, 18], act2: () => 18 }),
  B_SOFT_20: Object.freeze({ id: 'B_SOFT_20', label: 'Soft Ceiling $20', act1: [15, 16, 17, 18], act2: round => (round === 5 ? 19 : 20) }),
  C_TRICKLE_21: Object.freeze({ id: 'C_TRICKLE_21', label: 'Slow Trickle $21', act1: [15, 16, 17, 18], act2: round => (round <= 6 ? 19 : round <= 8 ? 20 : 21) }),
  D_RETAIN_22: Object.freeze({ id: 'D_RETAIN_22', label: 'Act II $22 with raises', act1: [15, 16, 17, 18], act2: () => 22 }),
});

export const DEFAULT_CAP_CURVE = 'B_SOFT_20';
export const STRATEGY_CAP_CURVE = 'D_RETAIN_22';

// What a player from your first title team costs from Round 5 on.
const RETURN_RAISE = { 3: 1, 4: 1, 5: 2, 6: 2 };
export const returningPrice = price => price + (RETURN_RAISE[price] || 0);

export function capForRound(round, rule, curveId = DEFAULT_CAP_CURVE) {
  const curve = CAP_CURVES[curveId] || CAP_CURVES[DEFAULT_CAP_CURVE];
  const r = Math.max(1, Math.floor(Number(round) || 1));
  let base = r <= 4 ? curve.act1[r - 1] : curve.act2(r);
  if (rule?.budget && rule.budget !== 15) {
    base = Math.max(12, base + (rule.budget - 15));
  }
  if (rule?.smallerRaise && r > 1) {
    base = Math.max(rule.budget || 15, base - Math.min(2, Math.floor((r - 1) / 2)));
  }
  return base;
}

// Why the cap did or didn't move going into `round`. Shown right beside the cap.
export function capChangeNote(round, rule, curveId = DEFAULT_CAP_CURVE) {
  const now = capForRound(round, rule, curveId);
  if (round <= 1) return { raise: 0, note: '' };
  const raise = now - capForRound(round - 1, rule, curveId);
  if (raise > 0) return { raise, note: `+$${raise} this round` };
  if (now >= capForRound(20, rule, curveId)) return { raise: 0, note: `No raise: $${now} is the max cap` };
  return { raise: 0, note: rule?.smallerRaise ? `No raise this round: ${rule.name} adds $1 every other round` : 'No raise this round' };
}

export const COACHES_V3 = Object.freeze([
  {
    id: 'pace-and-space',
    kind: 'coach',
    name: 'Pace & Space',
    tagline: 'Faster pace and more threes',
    desc: 'Faster pace and more threes; more turnovers, plus softer rim defense and glass without a rim anchor',
    gains: ['Pace up', 'Threes up'],
    costs: ['Turnovers up'],
    short: 'Weaker rim defense without a rim protector.',
  },
  {
    id: 'motion-read',
    kind: 'coach',
    name: 'Read & React',
    tagline: 'Halves Usage Clash',
    desc: 'Halves Usage Clash; 2+ creators boost 3PT% and cut turnovers, slightly lower #1 clutch usage',
    gains: ['Half Usage Clash', '3PT% up', 'Turnovers down'],
    costs: [],
    short: '3PT and turnover boosts need 2+ creators.',
  },
  {
    id: 'grit-and-grind',
    kind: 'coach',
    name: 'Grit & Grind',
    tagline: 'Slower pace and paint defense',
    desc: 'Slower pace, tighter paint defense, stronger boards, and heavier opponent wear; fewer threes',
    gains: ['Paint defense up', 'Rebounds up'],
    costs: ['Pace down', 'Threes down'],
    short: 'Opponents tire faster over a series.',
  },
  {
    id: 'heliocentric-spread',
    kind: 'coach',
    name: 'Spread Pick-and-Roll',
    tagline: 'Higher #1 usage with shooters',
    desc: 'Higher #1 usage and 3PT/rim efficiency with 3+ shooters; extra turnovers if #1 is blitzed',
    gains: ['#1 option shoots better'],
    costs: ['Turnovers vs Blitz'],
    short: 'Shooting boost needs 3+ shooters.',
  },
]);

export const SYSTEMS_V3 = Object.freeze([
  {
    id: 'twin-towers',
    kind: 'scheme',
    name: 'Twin Towers',
    tagline: '2 Centers with zero position penalty',
    desc: 'Play 2 Centers with zero position penalty; stronger rim defense and offensive boards',
    gains: ['2 Centers, no penalty', 'Offensive boards up'],
    costs: [],
    short: 'Rim defense goes up with both Centers on the floor.',
  },
  {
    id: 'seven-seconds',
    kind: 'scheme',
    name: '7 Seconds or Less',
    tagline: 'No pure Center, faster pace',
    desc: 'No Center on the floor: faster pace, more threes, and a Game 4+ shooting boost',
    gains: ['Pace up', 'Threes up', 'Game 4+ shooting'],
    costs: [],
    short: 'Only works with no Center in the lineup.',
  },
  {
    id: 'heliocentric-iso',
    kind: 'scheme',
    name: 'One Star, Four Shooters',
    tagline: 'Disables Usage Clash',
    desc: 'One $5+ star + four $1–$3 teammates disables Usage Clash',
    gains: ['No Usage Clash'],
    costs: [],
    short: 'Needs one $5+ star and four $1–$3 teammates.',
  },
  {
    id: 'no-threes',
    kind: 'scheme',
    name: 'No Threes',
    tagline: 'Lowers opponent late 3PT%',
    desc: 'Each non-shooter lowers opponent clutch and Game 4+ 3PT%',
    gains: ['Opponent 3PT% down'],
    costs: [],
    short: 'Clutch time and Game 4+. Grows with each non-shooter you start.',
  },
  {
    id: 'spurs-motion',
    kind: 'scheme',
    name: 'Spurs Motion',
    tagline: 'Even touches, 2× Continuity',
    desc: 'Even touches, disables Usage Clash, better rim/3PT shooting, and 2× Continuity',
    gains: ['No Usage Clash', 'Rim and 3PT up', '2× Continuity'],
    costs: [],
    short: 'Touches are shared evenly, with no #1 option.',
  },
  {
    id: 'switch-heavy-lab',
    kind: 'scheme',
    name: 'Switch Everything',
    tagline: 'Zero wing position penalty',
    desc: 'SG/SF/PF play any Guard or Forward spot with zero position penalty; tighter switch defense on threes',
    gains: ['No wing penalty', '3PT defense up'],
    costs: [],
    short: 'SG, SF and PF can fill any Guard or Forward spot.',
  },
  {
    id: 'thibs-ironman',
    kind: 'scheme',
    name: 'Short Rotation',
    tagline: 'Lower fatigue, no 6th Man',
    desc: 'Nearly halves starter fatigue across a series; removes and locks out the 6th Man',
    gains: ['Starter fatigue −45%'],
    costs: ['No 6th Man'],
    short: 'Your bench spot stays locked while you hold this card.',
  },
]);

// Under the strategy rules only Spurs Motion lets several ball-dominant stars share the floor.
const STRATEGY_CARD_TEXT = {
  'motion-read': {
    tagline: 'Better threes, fewer turnovers',
    desc: '2+ creators boost 3PT% and cut turnovers, slightly lower #1 clutch usage',
    gains: ['3PT% up', 'Turnovers down'],
    short: 'Both boosts need 2+ creators.',
  },
  'heliocentric-iso': {
    tagline: '#1 option shoots better',
    desc: 'One $5+ star + four $1–$3 teammates: your #1 option shoots better',
    gains: ['#1 option shoots better'],
  },
  'spurs-motion': {
    tagline: 'Ball-dominant stars can play together',
    desc: 'The only system that lets several ball-dominant stars play together. Better rim/3PT shooting and 2× Continuity',
    gains: ['No crowded touches', 'Rim and 3PT up', '2× Continuity'],
    short: 'The only system that lets several ball-dominant stars play together. Touches are shared evenly, with no #1 option.',
  },
};
export const cardForRules = (card, strategy) => (card && strategy && STRATEGY_CARD_TEXT[card.id] ? { ...card, ...STRATEGY_CARD_TEXT[card.id] } : card);

const STRATEGY_RULE_TEXT = {
  R06: '-$2 cap every round (starts $13, max $20); tougher opponents',
  R07: '+$1 cap every round (starts $16, max $23); tougher opponents',
  R19: '2× continuity gain; cap rises +$1 every other round, then $20 in Act II',
};
export const ruleText = (rule, strategy) => (strategy && STRATEGY_RULE_TEXT[rule.id]) || rule.desc;

export const HAND_HIM_THE_KEYS_CARD = Object.freeze({
  id: 'hand-him-the-keys',
  kind: 'keys',
  name: 'Hand Him the Keys',
  tagline: 'Win one series as #1 to jump to his prime season',
  desc: 'Make a pre-prime $2–$3 player your #1 option for 1 series. Win and he jumps to his prime season at the same price.',
  gains: ['Prime season, same price'],
  costs: ['One series only'],
  short: 'He runs as your #1 option. Win the series and he jumps to his prime.',
});

// 18 authentic pre-prime ($2-$3, OVR 79-86) -> real prime season pairs
export const EVOLUTION_PAIRS = Object.freeze({
  'dv22-james-harden-2012-okc': 'dv22-james-harden-2019-hou',
  'dv3-nikola-jokic-2017-den': 'dv22-nikola-jokic-2023-den',
  'dv22-shai-gilgeous-alexander-2020-okc': 'dv22-shai-gilgeous-alexander-2025-okc',
  'dv3-jayson-tatum-2019-bos': 'dv3-jayson-tatum-2024-bos',
  'dv3-dirk-nowitzki-2001-dal': 'dv3-dirk-nowitzki-2007-dal',
  'dv3-paul-george-2013-ind': 'dv3-paul-george-2019-okc',
  'dv22-kawhi-leonard-2014-sas': 'dv22-kawhi-leonard-2019-tor',
  'dv3-kobe-bryant-1999-lal': 'dv22-kobe-bryant-2006-lal',
  'dv22-stephen-curry-2013-gsw': 'dv22-stephen-curry-2016-gsw',
  'dv3-giannis-antetokounmpo-2016-mil': 'dv22-giannis-antetokounmpo-2021-mil',
  'dv3-kevin-durant-2009-okc': 'dv22-kevin-durant-2014-okc',
  'dv3-dwyane-wade-2004-mia': 'dv22-dwyane-wade-2009-mia',
  'dv3-kevin-garnett-1998-min': 'dv22-kevin-garnett-2004-min',
  'dv3-dwight-howard-2006-orl': 'dwight-howard-2011',
  'dv22-damian-lillard-2014-por': 'dv22-damian-lillard-2020-por',
  'dv3-anthony-edwards-2022-min': 'dv3-anthony-edwards-2024-min',
  'dv3-bam-adebayo-2020-mia': 'dv3-bam-adebayo-2023-mia',
  'dv3-luka-doncic-2019-dal': 'dv22-luka-doncic-2024-dal',
});

export const COVERAGES_V3 = Object.freeze([
  {
    id: 'drop',
    label: 'DROP',
    stops: 'Rim drives & paint shots',
    givesUp: 'Pull-up threes & mid-range',
    subtitle: 'Stops rim drives & paint shots; gives up pull-up threes & mid-range',
  },
  {
    id: 'switch',
    label: 'SWITCH',
    stops: 'Clean threes & screen actions',
    givesUp: 'Size & post mismatches',
    subtitle: 'Stops clean threes & screen actions; gives up size & post mismatches',
  },
  {
    id: 'blitz',
    label: 'BLITZ',
    stops: 'Ball-handler rhythm (forces turnovers)',
    givesUp: 'Open rolls & threes if they pass out',
    subtitle: 'Forces turnovers on the ball-handler; gives up open rolls & threes if they pass out',
  },
]);

export const ALL_COACH_IDS = new Set(COACHES_V3.map(c => c.id));
export const ALL_SYSTEM_IDS = new Set(SYSTEMS_V3.map(s => s.id));
export const ALL_MODIFIER_LOOKUP = new Map([
  ...COACHES_V3.map(c => [c.id, c]),
  ...SYSTEMS_V3.map(s => [s.id, s]),
  [HAND_HIM_THE_KEYS_CARD.id, HAND_HIM_THE_KEYS_CARD],
]);

export function isKeysEligibleId(id) {
  return Boolean(id && Object.prototype.hasOwnProperty.call(EVOLUTION_PAIRS, id));
}

export function isSystemId(id) {
  return ALL_SYSTEM_IDS.has(id);
}

export function isCoachId(id) {
  return ALL_COACH_IDS.has(id);
}
