import { createSeededRng, seededShuffleV2 } from '../shared/dynastyEngine.js';

export const DYNASTY_VERSION = '2.2';
const DAY_MS = 86_400_000;
const MONDAY_EPOCH = Date.UTC(1970, 0, 5);
const random = (seed, domain) => createSeededRng(`hoopduel:dynasty:v${DYNASTY_VERSION}:${domain}:${seed}`);
const wrap = (value, length) => (value % length + length) % length;

const board = (id, name, themes, difficulty = 0, on = 6.5, off = .55) =>
  Object.freeze({ id, name, themes, difficulty, on, off });
export const BOARDS = [
  board('B01', 'Classic Balanced', ['glue']),
  board('B02', 'Guard-Heavy Pricing Squeeze', ['guard', 'creator'], .35),
  board('B03', 'No-Shooter Trap Board', ['nonshooter'], .5, 7, .27),
  board('B04', 'Bargain-Bin Specialists', ['glue', 'specialist'], -.3, 7.5),
  board('B05', 'All-Defense Grind', ['stopper', 'anchor'], .15, 8),
  board('B06', 'Glass-Cannon Shootout', ['scorer', 'shooter', 'weakdefense'], .4),
  board('B07', 'Twin-Tower Frontcourt', ['big', 'anchor', 'glass'], .15),
  board('B08', 'Usage-Clash Minefield', ['creator', 'usage'], .65, 8, .3),
  board('B09', 'Rim-Anchor Scarcity', ['noanchor'], .5, 7.5, .17),
  board('B10', 'Floor-General Drought', ['noplaymaker'], .5, 7.5, .17),
  board('B11', 'Wing & Point-Forward Pool', ['wing', 'forwardhub'], .05),
  board('B12', 'Old-School Pre-2005 Showcase', ['old'], .25, 8.5, .2),
  board('B13', 'Modern Pace & Space', ['modern', 'shooter'], -.05, 7.5),
  board('B14', 'Top-Heavy Superstars & $1 Glue', ['glue', 'scorer'], .15),
  board('B15', 'Clutch-Time Crucible', ['closer'], .3, 8),
];

const rule = (id, name, desc, options = {}) => Object.freeze({
  id, name, desc, budget: 15, slots: ['G', 'G', 'F', 'F', 'FLEX'], maxPremium: 5,
  premiumAt: 5, difficulty: 0, forbidBoards: [], forbidArchetypes: [], ...options,
});
export const RULES = [
  rule('R00', 'Classic', 'Standard cap and playoff rules.'),
  rule('R01', '’90s Hand-Check', 'Perimeter pressure rewards strong defenders.', { difficulty: .3, forbidBoards: ['B06'] }),
  rule('R02', 'Seven Seconds or Less', 'Fast creators gain offense and give up coverage.', { difficulty: .15 }),
  rule('R03', '3-Point Revolution', 'Reliable shooters get more clean threes.', { forbidBoards: ['B03'] }),
  rule('R04', 'Bully Ball', 'Interior scorers and rim anchors gain leverage.', { difficulty: .25 }),
  rule('R05', 'Clutch-Time Rules', 'Closers matter more in elimination games.', { difficulty: .25 }),
  rule('R06', 'Second Apron Squeeze', 'Start with a $13 cap.', { budget: 13, difficulty: 1.35, forbidBoards: ['B02'] }),
  rule('R07', 'Luxury Tax Splurge', 'Start at $16. Opponents get a momentum edge.', { budget: 16, difficulty: -.20 }),
  rule('R08', 'Rookie-Scale Bargains', '$1 and $2 players get a boost.', { difficulty: -1.1 }),
  rule('R09', 'No Superteams', 'Carry at most two players priced $4 or higher.', { maxPremium: 2, premiumAt: 4, difficulty: .5 }),
  rule('R10', 'Free Agency Frenzy', 'Four free agents per market. Retained players build chemistry faster.', { offerCount: 4, continuity: 2, difficulty: -.2 }),
  rule('R11', 'Positionless Basketball', 'Draft into five FLEX slots.', { slots: Array(5).fill('FLEX'), difficulty: -.55 }),
  rule('R12', 'Death Lineup', 'No pure centres. Four shooters unlock a bonus.', { noPureCentre: true, difficulty: .25, forbidBoards: ['B07', 'B03'], forbidArchetypes: ['paint-bruisers'] }),
  rule('R13', 'Classic Starting Five', 'Fill PG, SG, SF, PF and C by eligibility.', { slots: ['PG', 'SG', 'SF', 'PF', 'C'], strict: true, difficulty: .35 }),
  rule('R14', 'Era Chemistry', 'Three teammates from one era get a boost.', { difficulty: -.3 }),
  rule('R15', 'Heliocentric Cap', 'Carry one player priced $5 or higher.', { maxPremium: 1, difficulty: .25 }),
  rule('R16', 'Neutral Floor', 'Every game uses a neutral court.'),
  rule('R17', 'First-Round Best-of-5', 'The first series is best-of-five.', { bestOfFirst: 5, difficulty: .15 }),
  rule('R18', 'Playoff Fatigue', 'High-usage players tire faster late in a series.', { difficulty: .4 }),
  rule('R19', 'Run It Back', 'Returning players gain extra chemistry. Cap raises shrink by $1.', { continuity: 2, smallerRaise: true, difficulty: .35 }),
  rule('R20', 'Road Underdogs', 'Spot the opponent one game in each Act I series.', { startsDown: true, difficulty: 1.25 }),
  rule('R21', 'Chess Match', 'Expect another adjustment and an opponent counter.', { difficulty: .25 }),
  rule('R22', 'Trust the Process', 'Set your scheme before tip-off. Keep it all series.', { preScheme: true }),
  rule('R23', 'High-Variance Shootout', 'Coaching adjustments carry twice the upside and risk.', { difficulty: .35 }),
  rule('R24', 'System Basketball', 'Perks start at Tier II. Team fit carries more weight.', { tierTwo: true, difficulty: -.35 }),
];
export const BOSS_IDS = ['paint-bruisers', 'splash-dynasty', 'iso-superteam', 'lockdown-factory', 'small-ball-chaos'];
export const FINALS_SIGNATURES = [
  { id: 'press', name: 'Full-Court Press', desc: 'Pressure tests your ball handlers. Bring a second creator.' },
  { id: 'drop', name: 'Drop Coverage', desc: 'The big protects the rim. Pull-up shooters stretch the coverage.' },
  { id: 'box-one', name: 'Box-and-One', desc: 'Your lead scorer draws extra attention. Share the ball.' },
  { id: 'small', name: 'Small-Ball Closer', desc: 'The late lineup spreads the floor. Win the glass.' },
  { id: 'hack', name: 'Hack-a-Big', desc: 'Poor free-throw shooters draw fouls late.' },
  { id: 'crowd', name: 'Home-Crowd Surge', desc: 'Home games get louder. Experienced closers steady the offense.' },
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
