// Fails when a Final 24 change would start on a daily people may already be playing.
// A start date is safe if main (the live site) already has it, or if it is still in the future in US Eastern time.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// The owner asked for the card draft to start mid-day on 2027-01-02. That day had no scores on the
// leaderboard, and unfinished old games restart under the new rules. Nothing else gets this exception.
const OWNER_APPROVED_SAME_DAY = { FINAL24_DRAFT_START: '2027-01-02' };

export function isStartSafe(ours, live, today) {
  if (ours === live) return true;
  return ours > today && (!live || live > today);
}

export function assertFinal24StartSafe(name, ours, file = 'shared/final24Engine.js') {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  let liveSource = '';
  try {
    git('rev-parse', '--verify', 'origin/main');
    try { liveSource = git('show', `origin/main:${file}`); } catch { /* a new file: nothing is live yet */ }
  } catch {
    console.log(`• ${name}: origin/main isn't available here, so its start date was not checked.`);
    return;
  }
  const live = liveSource.match(new RegExp(`${name} = '([\\d-]+)'`))?.[1] ?? null;
  if (OWNER_APPROVED_SAME_DAY[name] === ours && (!live || live >= ours)) {
    console.log(`✓ ${name} ${ours}: same-day start approved by the owner.`);
    return;
  }
  assert.ok(
    isStartSafe(ours, live, today),
    `${name} is ${ours} but today is ${today} (live value: ${live ?? 'none'}). Move it to a future day before releasing, or today's puzzle changes mid-play.`
  );
  console.log(`✓ ${name} ${ours} can't change a daily that is already being played.`);
}
