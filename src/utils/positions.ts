const POSITION_ORDER = ['PG', 'SG', 'SF', 'PF', 'C'];

const rank = (pos: string) => {
  const i = POSITION_ORDER.indexOf(pos.toUpperCase());
  return i === -1 ? POSITION_ORDER.length : i;
};

/** Display only: eligiblePos keeps its stored order because game logic may read it. */
export function formatPositions(
  player: { eligiblePos?: string[] | null; primaryPos?: string },
  separator = '/'
): string {
  const list = player.eligiblePos && player.eligiblePos.length > 0 ? player.eligiblePos : [player.primaryPos];
  return list
    .filter((p): p is string => Boolean(p))
    .sort((a, b) => rank(a) - rank(b))
    .join(separator);
}
