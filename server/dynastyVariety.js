import { createSeededRng, seededShuffleV2 } from '../shared/dynastyEngine.js';

export const DYNASTY_VERSION = '2.2';
const DAY_MS = 86_400_000;
const MONDAY_EPOCH = Date.UTC(1970, 0, 5);
const random = (seed, domain) => createSeededRng(`hoopduel:dynasty:v${DYNASTY_VERSION}:${domain}:${seed}`);
const wrap = (value, length) => (value % length + length) % length;

const board = (id, name, themes, difficulty = 0, on = 6.5, off = .55) =>
  Object.freeze({ id, name, themes, difficulty, on, off });
export const BOARDS = [
  board('B01', 'Balanced Pool', ['glue']),
  board('B02', 'Guard Market', ['guard', 'creator'], .35),
  board('B03', '2004 Spacing', ['nonshooter'], .5, 7, .27),
  board('B04', 'Veteran Minimum Steals', ['glue', 'specialist'], -.3, 7.5),
  board('B05', 'Lockdown', ['stopper', 'anchor'], .15, 8),
  board('B06', 'All-Star Game', ['scorer', 'shooter', 'weakdefense'], .4),
  board('B07', 'Big Man Draft', ['big', 'anchor', 'glass'], .15),
  board('B08', 'Only One Ball', ['creator', 'usage'], .65, 8, .3),
  board('B09', 'Center Tax', ['noanchor'], .5, 7.5, .17),
  board('B10', 'Combo Guards', ['noplaymaker'], .5, 7.5, .17),
  board('B11', 'Point Forwards', ['wing', 'forwardhub'], .05),
  board('B12', 'Pre-2005', ['old'], .25, 8.5, .2),
  board('B13', 'Modern Era', ['modern', 'shooter'], -.05, 7.5),
  board('B14', 'Stars & Scrubs', ['glue', 'scorer'], .15),
  board('B15', 'Vets vs. Kids', ['closer'], .3, 8),
];

const rule = (id, name, desc, options = {}) => Object.freeze({
  id, name, desc, budget: 15, slots: ['G', 'G', 'F', 'F', 'FLEX'], maxPremium: 5,
  premiumAt: 5, difficulty: 0, forbidBoards: [], forbidArchetypes: [], ...options,
});
export const RULES = [
  rule('R00', 'Standard', 'No special rules'),
  rule('R01', "'90s Hand-Check", 'Perimeter defense boosted, 3PT% down', { difficulty: .3, forbidBoards: ['B06'] }),
  rule('R02', 'Track Meet', 'Faster pace and transition offense; softer defense', { difficulty: .15 }),
  rule('R03', 'Green Light', 'Shooters make more threes', { forbidBoards: ['B03'] }),
  rule('R04', 'Bully Ball', 'Paint scoring and rim protection boosted', { difficulty: .25 }),
  rule('R05', 'Crunch Time', 'Clutch ratings weigh heavier late in every game', { difficulty: .25 }),
  rule('R06', 'Second Apron', '-$2 cap every round (starts $13, max $18); tougher opponents', { budget: 13, difficulty: 1.35, forbidBoards: ['B02'] }),
  rule('R07', 'Luxury Tax', '+$1 cap every round (starts $16, max $21); tougher opponents', { budget: 16, difficulty: 1.15 }),
  rule('R08', 'Rookie Scale', '$1 and $2 players shoot better; softer opponents', { difficulty: -1.1 }),
  rule('R09', 'No Superteams', 'Max two $4+ players (including 6th Man)', { maxPremium: 2, premiumAt: 4, difficulty: .5 }),
  rule('R10', 'Open Market', '4 free agents per market; continuity builds 2× faster', { offerCount: 4, continuity: 2, difficulty: -.2 }),
  rule('R11', 'Positionless', 'All 5 slots are FLEX', { slots: Array(5).fill('FLEX'), difficulty: -.55 }),
  rule('R12', 'Death Lineup', 'No pure Centers; 4+ shooters get a boost', { noPureCentre: true, difficulty: .25, forbidBoards: ['B07', 'B03'], forbidArchetypes: ['paint-bruisers'] }),
  rule('R13', '1 Through 5', 'Strict PG, SG, SF, PF, C slots (no FLEX)', { slots: ['PG', 'SG', 'SF', 'PF', 'C'], strict: true, difficulty: .35 }),
  rule('R14', 'Same Era', 'Bonus if 3+ players share an era', { difficulty: -.3 }),
  rule('R15', 'One Max Slot', 'Only one $5+ player (including 6th Man)', { maxPremium: 1, difficulty: .25 }),
  rule('R16', 'The Bubble', 'No home-court advantage'),
  rule('R17', 'Early Best-of-5', 'Rounds 1 and 2 are Best-of-5', { bestOfFirst: 5, difficulty: .15 }),
  rule('R18', 'Dead Legs', 'High-usage players tire faster and turn it over more in Games 5–7', { difficulty: .4 }),
  rule('R19', 'Run It Back', '2× continuity gain; cap rises +$1 every other round (max $18)', { continuity: 2, smallerRaise: true, difficulty: .35 }),
  rule('R20', 'Down 0–1', 'Start every Act I series trailing 0–1', { startsDown: true, difficulty: 1.25 }),
  rule('R21', 'Film Room', 'Opponents adjust earlier after Game 2 and tighten defense', { difficulty: .25 }),
  rule('R22', 'No Adjustments', 'No Post-Game 2 pause; coverage, roles, and Closing 5 lock all series', { preScheme: true }),
  rule('R23', 'Make-or-Miss', 'Hot and cold streaks swing twice as hard', { difficulty: .30 }),
  rule('R24', 'Training Camp', 'Start Round 1 with a random System card', { tierTwo: true, difficulty: -.30 }),
];
export const BOSS_IDS = ['paint-bruisers', 'splash-dynasty', 'iso-superteam', 'lockdown-factory', 'small-ball-chaos'];
export const FINALS_SIGNATURES = [
  { id: 'press', name: 'Full-Court Press', desc: 'Heavy ball pressure if you only run one creator' },
  { id: 'drop', name: 'Drop Coverage', desc: 'Rim protected, pull-up jumpers open' },
  { id: 'box-one', name: 'Box-and-One', desc: 'Face-guards your #1 scorer all series; everyone else gets single coverage' },
  { id: 'small', name: 'Closing Small', desc: 'Opponent finishes 5-out and gives up the glass' },
  { id: 'hack', name: 'Hack-a-Big', desc: 'Poor free-throw shooters get fouled late' },
  { id: 'crowd', name: 'Hostile Gym', desc: 'Tougher road games, heavier clutch checks' },
];

const PERK_IDS = ['cap-spike', 'five-out-pace', 'twin-towers-tax', 'ball-movement-clinic', 'wing-switch-army',
  'dynasty-core', 'clutch-dna', 'draft-wire', 'playoff-whistle', 'second-side', 'screen-navigation',
  'transition-wall', 'extra-pass', 'corner-gravity', 'rim-runway', 'road-tested'];
const MARKETS = [
  { name: '3-and-D Wings', themes: ['wing', 'stopper', 'shooter'] },
  { name: 'Paint Protectors', themes: ['anchor', 'glass'] },
  { name: 'Second Creators', themes: ['creator', 'forwardhub'] },
  { name: 'Off-Ball Shooters', themes: ['shooter', 'glue'] },
  { name: 'Veteran Closers', themes: ['closer', 'old'] },
];

const PLAYOFF_DAYS = [['B01','B04','B13'], ['B02','B05','B08','B12'], ['B04','B07','B09','B11','B14'],
  ['B03','B05','B06','B10','B13'], ['B01','B02','B09','B11','B15'], ['B05','B07','B08','B10','B14'],
  ['B03','B06','B08','B12','B15']];

export function normalizeRandomSeed(seed) {
  const value = typeof seed === 'string' ? seed.trim().toUpperCase() : '';
  return /^[23456789A-HJ-NP-Z]{6}$/.test(value) ? value : null;
}

export function parseDynastyDate(key) {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
  const date = new Date(`${key}T00:00:00.000Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === key ? date : null;
}

function weekStart(value) {
  const iso = typeof value === 'string' && /^(\d{4})-W(\d{2})$/.exec(value);
  if (iso) {
    const jan4 = new Date(Date.UTC(+iso[1], 0, 4));
    const week = +iso[2];
    const monday = +jan4 - wrap(jan4.getUTCDay() - 1, 7) * DAY_MS + 7 * (week - 1) * DAY_MS;
    const thursday = new Date(monday + 3 * DAY_MS);
    if (week < 1 || week > 53 || thursday.getUTCFullYear() !== +iso[1]) throw new RangeError('Invalid ISO week');
    return monday;
  }
  const day = parseDynastyDate(value);
  if (!day) throw new RangeError('Invalid Eastern date key');
  return +day - wrap(day.getUTCDay() - 1, 7) * DAY_MS;
}

function shuffledCycle(values, epoch, domain) {
  return [values[0], ...seededShuffleV2(values.slice(1, -1), random(epoch, domain)), values.at(-1)];
}

function finalsAt(day) {
  const epoch = Math.floor(day / 30);
  const slot = wrap(day, 30);
  const archetypes = shuffledCycle(BOSS_IDS, epoch, 'finals-archetypes');
  const signatures = shuffledCycle(FINALS_SIGNATURES, epoch, 'finals-signatures');
  return { archetypeId: archetypes[slot % 5], signature: signatures[slot % 6] };
}

export function getWeeklyMeta(value) {
  return weeklyMarket(weekStart(value));
}

function weeklyMarket(week) {
  const deck = seededShuffleV2(PERK_IDS, random(week, 'weekly-rotation'));
  return { perks: deck.slice(0, 9), spotlight: deck.slice(0, 2), market: MARKETS[Math.floor(random(week, 'market')() * MARKETS.length)] };
}

export function compatibleRule(rule, board, finals) {
  return !rule.forbidBoards.includes(board.id) && !rule.forbidArchetypes.includes(finals.archetypeId);
}

export function generateWeekBlock(isoWeek) {
  const monday = weekStart(isoWeek);
  const week = Math.floor((monday - MONDAY_EPOCH) / (DAY_MS * 7));
  const market = weeklyMarket(week);
  const cycle = [];
  for (let i = 0; i < 7; i++) {
    const date = new Date(monday + i * DAY_MS).toISOString().slice(0, 10);
    const rng = random(date, 'board-rule-schedule');
    const finals = finalsAt(week * 7 + i);
    const choices = BOARDS.filter(b => PLAYOFF_DAYS[i].includes(b.id) && b.id !== cycle.at(-1)?.board.id);
    const selected = seededShuffleV2(choices, rng)[0];
    const classic = i === 0 || (i === 4 && wrap(week, 2) === 0);
    const eligible = RULES.filter(r => (classic ? r.id === 'R00' : r.id !== 'R00') &&
      r.id !== cycle.at(-1)?.rule.id && compatibleRule(r, selected, finals));
    cycle.push({ date, board: selected, rule: seededShuffleV2(eligible, rng)[0], finals, ...market });
  }
  return cycle;
}

export function getDynastySchedule(mode, seed) {
  if (mode !== 'random') return generateWeekBlock(seed).find(day => day.date === seed);
  if (normalizeRandomSeed(seed) !== seed) throw new RangeError('Invalid Dynasty seed');
  const rng = random(seed, 'random-schedule');
  const finals = finalsAt(Math.floor(rng() * 120_000));
  const board = BOARDS[Math.floor(rng() * BOARDS.length)];
  const rules = RULES.filter(r => compatibleRule(r, board, finals));
  return { date: null, board, rule: rules[Math.floor(rng() * rules.length)], finals, ...weeklyMarket(seed) };
}

export { random as dynastyRandom };
