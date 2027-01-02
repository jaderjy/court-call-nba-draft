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

const SLOT_SPOTS: Record<string, number[]> = { PG: [0], SG: [1], SF: [2], PF: [3], C: [4], G: [0, 1], F: [2, 3] };

/** Rating change for playing in a spot, for bid labels. Same rule as evaluateSlotFit in shared/gameEngine.js. */
export function slotPenalty(player: { eligiblePos?: string[] | null; primaryPos?: string }, slotType: string): number {
  const spots = SLOT_SPOTS[slotType];
  if (!spots) return 0;
  const list = player.eligiblePos && player.eligiblePos.length > 0 ? player.eligiblePos : [player.primaryPos ?? ''];
  const gap = Math.min(...list.flatMap((p) => spots.map((s) => Math.abs(rank(p) - s))));
  return gap === 0 ? 0 : gap === 1 ? -1 : -3;
}
