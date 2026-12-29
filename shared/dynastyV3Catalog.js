// Pure-JS Dynasty v3 Catalog (browser & Node parity, zero Node-only imports)

export const DYNASTY_V3_VERSION = '3.0';

export const OPPONENT_STYLE_LABELS = Object.freeze({
  'paint-bruisers': 'Twin-Big Paint',
  'splash-dynasty': '5-Out Shooters',
  'iso-superteam': 'Heliocentric Iso',
  'lockdown-factory': 'Half-Court Lockdown',
  'small-ball-chaos': 'Full-Court Tempo',
});

export const CAP_CURVES = Object.freeze({
  A_FLAT_18: Object.freeze({ id: 'A_FLAT_18', label: 'Flat $18', act1: [15, 16, 17, 18], act2: () => 18 }),
  B_SOFT_20: Object.freeze({ id: 'B_SOFT_20', label: 'Soft Ceiling $20', act1: [15, 16, 17, 18], act2: round => (round === 5 ? 19 : 20) }),
  C_TRICKLE_21: Object.freeze({ id: 'C_TRICKLE_21', label: 'Slow Trickle $21', act1: [15, 16, 17, 18], act2: round => (round <= 6 ? 19 : round <= 8 ? 20 : 21) }),
});

export const DEFAULT_CAP_CURVE = 'B_SOFT_20';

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

export const COACHES_V3 = Object.freeze([
  {
    id: 'pace-and-space',
    kind: 'coach',
    name: 'Pace & Space',
    tagline: 'More threes & tempo; softer paint.',
    desc: 'Boosts 3PT volume and pace. 4+ shooters shine; weaker glass without a rim anchor and looser ball security.',
  },
  {
    id: 'motion-read',
    kind: 'coach',
    name: 'Motion Read',
    tagline: 'Cuts Usage Clash in half.',
    desc: 'Halves Usage Clash and sharpens cutting/3PT looks with 2+ passers. Slightly trims pure #1 ISO volume late.',
  },
  {
    id: 'grit-and-grind',
    kind: 'coach',
    name: 'Grit & Grind',
    tagline: 'Paint lock, glass & heavy legs.',
    desc: 'Tightens paint defense, boosts second-chance boards, and wears opponents down. Shrinks your own 3PT rate.',
  },
  {
    id: 'heliocentric-spread',
    kind: 'coach',
    name: 'Heliocentric Spread',
    tagline: 'Supercharge #1 with 3+ spacers.',
    desc: 'Lifts #1 Option usage and PnR efficiency beside 3+ shooters. Harsher dip if #1 gets blitzed or gassed.',
  },
]);

export const SYSTEMS_V3 = Object.freeze([
  {
    id: 'twin-towers',
    kind: 'scheme',
    name: 'Twin Towers',
    tagline: '2 Centers, zero OOP penalty.',
    desc: 'Play two bigs together with no slot tax. Rim stops fuel transition offense.',
  },
  {
    id: 'seven-seconds',
    kind: 'scheme',
    name: '7 Seconds or Less',
    tagline: 'No-Center lineups run wild.',
    desc: 'Without a true Center, pace and 3PT volume surge—punishing slow opposing bigs late.',
  },
  {
    id: 'heliocentric-iso',
    kind: 'scheme',
    name: 'One Star, Four Shooters',
    tagline: 'One $5+ star & four $1–$3.',
    desc: 'Exactly one $5+ player beside four $1–$3 teammates disables Usage Clash and trims solo star wear.',
  },
  {
    id: 'no-threes',
    kind: 'scheme',
    name: 'No-Threes Grind',
    tagline: 'Physical defense kills 4Q legs.',
    desc: 'Each non-shooter ramps up physicality and drags down opponent 4th-quarter three-point accuracy.',
  },
  {
    id: 'spurs-motion',
    kind: 'scheme',
    name: 'Spurs Motion',
    tagline: 'Shared ball, 2× Continuity.',
    desc: 'Removes #1 usage skew, boosts off-ball efficiency, and doubles Continuity (+0.30/stack).',
  },
  {
    id: 'switch-heavy-lab',
    kind: 'scheme',
    name: 'Switch-Heavy Lab',
    tagline: 'Zero wing OOP tax & switch D.',
    desc: 'SG/SF/PF play any Guard or Forward spot penalty-free and gain sharper perimeter switching.',
  },
  {
    id: 'thibs-ironman',
    kind: 'scheme',
    name: 'Ironman Five',
    tagline: 'Less 5-man wear; no 6th Man.',
    desc: 'Cuts starter fatigue and foul wear substantially in tight series, but locks out the 6th Man slot.',
  },
]);

export const HAND_HIM_THE_KEYS_CARD = Object.freeze({
  id: 'hand-him-the-keys',
  kind: 'keys',
  name: 'Hand Him the Keys',
  tagline: 'Win one series as #1 → evolve.',
  desc: 'Lock an eligible pre-prime card as #1 for the next series. Win and he evolves into his real prime season at his original price.',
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
  { id: 'drop', label: 'DROP', subtitle: 'Guards rim; invites pull-up 3s.' },
  { id: 'switch', label: 'SWITCH', subtitle: 'Denies 3s; post mismatches open.' },
  { id: 'blitz', label: 'BLITZ', subtitle: 'Traps #1; short-roll 4v3s hurt.' },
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
