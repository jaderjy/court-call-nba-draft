import { ALL_NBA_DIRECTORY } from '../../shared/soloEngine.js';
import { validateFinal24PartialPick, validateFinal24Submission } from '../../shared/final24Engine.js';

// Finds `count` legal trios with no shared players for a Final 24 puzzle. It searches the whole
// player directory, because the daily theme changes and a small sample has no legal trio on some days.
export function findLegalTrios(puzzle, count = 1) {
  const used = new Set(puzzle.lockedPair.map((p) => p.id));
  const eligible = ALL_NBA_DIRECTORY
    .map((p) => p.id)
    .filter((id) => !used.has(id) && validateFinal24PartialPick(puzzle, [null, null, null], 0, id).ok);

  const extend = (slots, depth, from) => {
    if (depth === 3) return validateFinal24Submission(puzzle, slots).ok ? slots : null;
    for (let i = from; i < eligible.length; i++) {
      if (used.has(eligible[i])) continue;
      const focus = slots.indexOf(null);
      const pick = validateFinal24PartialPick(puzzle, slots, focus, eligible[i]);
      const trio = pick.ok && extend(pick.recalledIds, depth + 1, i + 1);
      if (trio) return trio;
    }
    return null;
  };

  const trios = [];
  while (trios.length < count) {
    const trio = extend([null, null, null], 0, 0);
    if (!trio) throw new Error(`Only ${trios.length} of ${count} separate legal Final 24 trios exist for ${puzzle.dateKey}`);
    trios.push(trio);
    for (const id of trio) used.add(id);
  }
  return trios;
}
