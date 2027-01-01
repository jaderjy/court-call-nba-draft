// Hidden ball-dominance tiers for $15 Dynasty. Server and sim only: never send a tier to the browser
// or import this from src/, because players are meant to work it out from basketball knowledge and real stats.

const ON_BALL = new Set(`michael-jordan kobe-bryant lebron-james magic-johnson nikola-jokic luka-doncic james-harden
  russell-westbrook trae-young chris-paul allen-iverson damian-lillard steve-nash shai-gilgeous-alexander
  giannis-antetokounmpo oscar-robertson dwyane-wade john-wall jason-kidd john-stockton isiah-thomas kevin-johnson
  deron-williams tyrese-haliburton cade-cunningham ja-morant lamelo-ball derrick-rose tim-hardaway stephon-marbury
  baron-davis rajon-rondo ben-simmons pete-maravich gilbert-arenas tracy-mcgrady`.split(/\s+/));

const OFF_BALL = new Set(`stephen-curry klay-thompson kevin-durant ray-allen reggie-miller anthony-davis kevin-garnett
  dirk-nowitzki tim-duncan kawhi-leonard paul-george hakeem-olajuwon david-robinson bill-russell dwight-howard
  moses-malone kevin-mchale peja-stojakovic mitch-richmond chris-mullin richard-hamilton michael-redd chris-bosh
  karl-anthony-towns victor-wembanyama patrick-ewing willis-reed alonzo-mourning kyle-korver`.split(/\s+/));

// Young seasons before these stars ran the offense. Hand Him the Keys turns them into the on_ball version.
const NEUTRAL_SEASONS = new Set([
  'dv22-james-harden-2012-okc', 'dv3-nikola-jokic-2017-den', 'dv22-shai-gilgeous-alexander-2020-okc',
  'dv3-kobe-bryant-1999-lal', 'dv3-giannis-antetokounmpo-2016-mil', 'dv3-dwyane-wade-2004-mia',
]);

/** @returns {'on_ball' | 'off_ball' | 'neutral'} */
export function starTier(player) {
  if (!player || NEUTRAL_SEASONS.has(player.id)) return 'neutral';
  const key = player.basePlayerKey || player.id;
  return ON_BALL.has(key) ? 'on_ball' : OFF_BALL.has(key) ? 'off_ball' : 'neutral';
}

export const isOnBall = (player) => starTier(player) === 'on_ball';
