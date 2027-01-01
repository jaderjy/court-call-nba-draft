// Wave 4 Verification Suite — $15 Dynasty UX/Clarity/Mobile Pass + Final 24 #06/#10
// Covers:
// 1. Coverage clarity: all 3 trade-off cards (Stops / Gives up) rendered simultaneously, matching COVERAGES_V3 / kernel
// 2. #41 share-text & card totals reconcile on 19-8 / 5-round title-defense fixture (R1..R4 + Defense 3-4)
// 3. #56 DYNASTY_BAND_LABELS matches server band definitions (band 5 = '2+ Rings', not 'R5+')
// 4. #51 split fee/season layout and accessible aria-label ("$X fee")
// 5. #50 stage label from scout.stage and exact bench-lock reason ("Short Rotation locks the bench")
// 6. #23 Post-G2 native <dialog> (showModal, Escape/onClose, focus return to opener, 44x44 Close, role="region" tables)
// 7. #36 inline role="alert" above Lock and moveError vs transportError separation
// 8. #35 CSS overflow guards (minmax(0, 1fr), min-width: 0, stacked 320px layouts)
// 9. #06 Final 24 builder DOM order, 44px suggestions, upward flip, Wave 2 default placeholder
// 10. #10 upfront forfeit preview + double-cap primary-rule-first error behavior

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COVERAGES_V3 } from '../shared/dynastyV3Catalog.js';
import { buildFinal24Puzzle, validateFinal24PartialPick, validateFinal24Submission } from '../shared/final24Engine.js';

const read = (p) => readFileSync(p, 'utf8');

// =========================================================================
// 1. Coverage clarity: all 3 trade-off cards simultaneously & catalog honesty
// =========================================================================
{
  assert.deepEqual(COVERAGES_V3.map((c) => c.id), ['drop', 'switch', 'blitz']);
  for (const cov of COVERAGES_V3) {
    assert.ok(cov.stops && cov.stops.length > 5, `${cov.id} missing stops copy`);
    assert.ok(cov.givesUp && cov.givesUp.length > 5, `${cov.id} missing givesUp copy`);
    assert.ok(!cov.subtitle.includes('—'), `${cov.id} subtitle must not use em-dash in 1-line rule`);
  }

  const sel = read('src/components/dynasty/DynastyCoverageSelector.tsx');
  assert.match(sel, /coverages\.map\(/, 'Must render all 3 coverage options simultaneously');
  assert.match(sel, /<em>Stops:<\/em>/, 'Coverage cards must show Stops line');
  assert.match(sel, /<em>Gives up:<\/em>/, 'Coverage cards must show Gives up line');
  assert.match(sel, /aria-pressed=\{selected\}/, 'Coverage cards must expose aria-pressed');
  assert.match(sel, /Selected/, 'Selected coverage must show text label, not color alone');
  assert.ok(!/\b(?:ovr|overall|ratings)\b/i.test(sel), 'Coverage hints must never reference hidden OVR/ratings');

  const pre = read('src/components/dynasty/DynastyPreTip.tsx');
  const post = read('src/components/dynasty/DynastyPostG2.tsx');
  assert.match(pre, /<DynastyCoverageSelector/, 'DynastyPreTip must use DynastyCoverageSelector');
  assert.match(post, /<DynastyCoverageSelector/, 'DynastyPostG2 must use DynastyCoverageSelector');
  assert.match(post, /buildGameReadCoverageNote\(analysis\)/, 'Post-G2 GAME READ must include coverage trade-off note');
  console.log('✓ Coverage clarity (all 3 Stops/Gives up cards, zero OVR, Game Read trade-off) passed.');
}

// =========================================================================
// 2. #41 Share math reconciliation on 19-8 / 5-round title-defense fixture
// =========================================================================
{
  const shareMod = await import('../src/utils/dynastyShare.ts');
  const rounds = [
    { round: 1, wins: 4, losses: 0 },
    { round: 2, wins: 4, losses: 1 },
    { round: 3, wins: 4, losses: 1 },
    { round: 4, wins: 4, losses: 2 },
    { round: 5, wins: 3, losses: 4 },
  ];
  const labels = shareMod.buildDynastyShareRounds(rounds);
  assert.deepEqual(labels, ['R1 4–0', 'R2 4–1', 'R3 4–1', 'R4 4–2', 'Defense 3–4']);
  let sumW = 0;
  let sumL = 0;
  for (const l of labels) {
    const m = l.match(/(\d+)–(\d+)$/);
    assert.ok(m, `Unparseable share round segment: ${l}`);
    sumW += Number(m[1]);
    sumL += Number(m[2]);
  }
  assert.equal(sumW, 19);
  assert.equal(sumL, 8);

  const text = shareMod.buildDynastyShareText({
    stamp: 'TEST01',
    archetype: 'Balanced',
    rule: 'Standard',
    signature: 'Hostile Gym',
    rounds: labels,
    record: '19–8',
    cap: '$15 · $16 · $17 · $18 · $19',
    style: 'Modern',
    percentile: 91,
    draftIq: 72,
    rings: 1,
    source: 'Estimated from calibrated runs',
    shareLink: 'https://hoopduel.app/15-dollar-dynasty',
  });
  assert.match(text, /19–8 overall/);
  assert.match(text, /Defense 3–4/);
  assert.match(text, /91st percentile/);
  assert.equal(shareMod.ordinal(11), '11th');
  assert.equal(shareMod.ordinal(22), '22nd');
  assert.equal(shareMod.ordinal(91), '91st');

  const cardSrc = read('src/utils/dynastyCard.ts');
  assert.match(cardSrc, /ordinal\(share\.percentile\)/, 'PNG share card must use ordinal() helper');
  console.log('✓ #41 Share math reconciliation (19-8 = 16-4 + Defense 3-4) & ordinals passed.');
}

// =========================================================================
// 3. #56 Discrete 6-bucket labels match server band definitions
// =========================================================================
{
  const shareMod = await import('../src/utils/dynastyShare.ts');
  assert.deepEqual(
    [...shareMod.DYNASTY_BAND_LABELS],
    ['R1', 'R2', 'R3', 'Finals', '1 Ring', '2+ Rings']
  );
  const resSrc = read('src/components/dynasty/DynastyResults.tsx');
  assert.ok(!resSrc.includes("'R5+'"), 'DynastyResults must not label band 5 as R5+');
  assert.ok(!resSrc.includes('dv-chart-line'), 'DynastyResults must use discrete bars instead of smoothed curve');
  assert.match(resSrc, /dv-band-bars/, 'DynastyResults must render 6 discrete labelled bars');
  assert.match(resSrc, /'You'/, 'DynastyResults must show explicit You text marker');
  console.log('✓ #56 Discrete 6-bucket distribution labels passed.');
}

// =========================================================================
// 4. #51 Split fee/season layout & accessible aria-label
// =========================================================================
{
  const locker = read('src/components/dynasty/DynastyLockerRoom.tsx');
  assert.match(locker, /aria-label=\{\`\$\{p\.name\}, \$\{p\.seasonLabel \|\| p\.team \|\| 'All-Time'\}, \$\$\{p\.capCost\} fee\`\}/, 'Locker FA must have split aria-label with fee');
  assert.match(locker, /className="dv-price dv-market-fee"/, 'Locker FA must render fee in separate track');

  const series = read('src/components/dynasty/DynastySeries.tsx');
  assert.match(series, /aria-label=\{\`\$\{p\.name\}, \$\{p\.seasonLabel \|\| p\.team \|\| 'All-Time'\}, \$\$\{p\.capCost\} fee\`\}/, 'Legacy offseason FA must have split aria-label with fee');
  assert.match(series, /aria-pressed=\{side === 'yourBox'\}/, '#54 SeriesTeamBox must use pressed buttons');
  assert.ok(!series.includes('role="tablist"'), '#54 SeriesTeamBox must not use tablist for team comparison');

  const css = read('src/dynasty-v22.css');
  assert.match(css, /\.dv-market-player\s*\{[^}]*gap:\s*8px/, '#51 Free Agent button must separate fee with 8px gap');
  console.log('✓ #51 Split fee/season track & #54 accessible team comparison buttons passed.');
}

// =========================================================================
// 5. #50 Stage label & bench-lock reason
// =========================================================================
{
  const board = read('src/components/dynasty/DynastyDraftBoard.tsx');
  assert.match(board, /\$\{stageLabel \|\| \`Round \$\{attempt\?\.round \|\| 1\}\`\} Lineup/, '#50 Heading must use scout stageLabel');
  assert.match(board, /Short Rotation locks the bench\./, '#50 Must explain Short Rotation bench lock');
  assert.match(board, /6th Man unlocks after First Round\./, '#50 Must explain Round 1 bench lock');

  const dc = read('src/components/DailyCapGame.tsx');
  assert.match(dc, /stageLabel=\{scout\?\.stage\}/, 'DailyCapGame must pass scout.stage to DynastyDraftBoard');
  console.log('✓ #50 Stage heading & bench-lock reasons passed.');
}

// =========================================================================
// 6. #23 Post-G2 native <dialog>, Escape, focus return & 44x44 Close
// =========================================================================
{
  const post = read('src/components/dynasty/DynastyPostG2.tsx');
  assert.ok(!post.includes('dv-drawer-backdrop'), 'Must replace conditional div overlay with native <dialog>');
  assert.match(post, /<dialog[\s\S]*ref=\{boxDialogRef\}[\s\S]*className="dv-box-dialog"/, 'Post-G2 must render native <dialog>');
  assert.match(post, /dialog\.showModal\(\)/, 'Post-G2 box dialog must open via showModal()');
  assert.match(post, /boxCloseRef\.current\?\.focus\(\)/, 'Post-G2 dialog must move focus to Close on open');
  assert.match(post, /boxOpenerRef\.current\?\.focus\(\)/, 'Post-G2 dialog must restore focus to opener on close');
  assert.match(post, /role="region" aria-label=\{\`\$\{label\} box score\`\}/, 'CompactBox table wrapper must be an accessible region');
  const css = read('src/dynasty-v22.css');
  assert.match(css, /\.dv-box-close\s*\{[^}]*min-width:\s*44px;[^}]*min-height:\s*44px;/, 'Box Close button must be 44x44');
  console.log('✓ #23 Post-G2 native <dialog> & accessible box-score regions passed.');
}

// =========================================================================
// 7. #36 Inline role="alert" above Lock & moveError vs transportError
// =========================================================================
{
  const board = read('src/components/dynasty/DynastyDraftBoard.tsx');
  assert.match(board, /className="dv-notice dv-dock-alert"[\s\S]*role=\{inlineAlert \? 'alert' : undefined\}/, 'DraftBoard must render inline role=alert inside dock');
  assert.match(board, /alertRef\.current\?\.focus\(\)/, 'DraftBoard must focus alert on rejected move');

  const dc = read('src/components/DailyCapGame.tsx');
  assert.match(dc, /class AttemptRequestError extends Error/, 'DailyCapGame must classify move vs transport errors');
  assert.match(dc, /moveError=\{moveError\}/, 'DailyCapGame must pass moveError inline to board/coaching');
  assert.match(dc, /\{transportError && \(/, 'Top Reconnect banner must only render for transport errors');
  console.log('✓ #36 Inline alert placement & move vs transport error split passed.');
}

// =========================================================================
// 8. #35 Overflow guards & stacked 320px rules + #18/#30/#34/#38/#39/#40/#47/#60
// =========================================================================
{
  const css = read('src/dynasty-v22.css');
  assert.match(css, /\.dv-page, \.dv-page section, \.dv-page header, \.dv-page div \{ min-width: 0; \}/, 'Missing min-width: 0 overflow guard');
  assert.match(css, /@media \(max-width: 560px\)[\s\S]*\.dv-cov-grid \{ grid-template-columns: minmax\(0, 1fr\); \}/, 'Coverage cards must stack at <= 560px');
  assert.match(css, /@media \(max-width: 480px\)[\s\S]*\.dv-role-strip \{ grid-template-columns: minmax\(0, 1fr\); \}/, 'Role strip must stack to 1 column at <= 480px');
  assert.match(css, /@media \(max-width: 420px\)[\s\S]*\.dv-g2-opp-grid \{ grid-template-columns: minmax\(0, 1fr\); \}/, 'Opponent grid must stack to 1 column at <= 420px');

  const post = read('src/components/dynasty/DynastyPostG2.tsx');
  assert.match(post, /Pivot ready — simulate to confirm/, '#18 Pending wording must replace Pivot locked in');
  assert.ok(!post.includes('Pivot locked in'), '#18 Pivot locked in must be removed');
  assert.match(post, /Actual shot points/, '#47 Must separate actual shot points');
  assert.match(post, /Estimated possession value/, '#47 Must separate estimated possession value');
  assert.match(post, /No attempts/, '#47 Must render No attempts when attempts === 0');

  const roleStrip = read('src/components/dynasty/DynastyRoleStrip.tsx');
  assert.match(roleStrip, /Stopper <span>\{last\}<\/span>/, '#37 Role buttons must include player name (hidden on phones, where the name sits in the same row)');
  assert.match(roleStrip, /aria-label=\{`Set \$\{player\.name\} as defensive stopper`\}/, '#37 Role buttons must name the player for screen readers');
  assert.ok(!/[👑🛡️②]/.test(roleStrip), '#30 Shared role strip must not use emoji role markers');

  const locker = read('src/components/dynasty/DynastyLockerRoom.tsx');
  assert.match(locker, /useState\(''\);/, '#30 Keys target must not silently preselect');
  assert.ok(locker.indexOf('locker.boss.styleLabel') < locker.indexOf('Pick 1 Coach or System card') && /<DynastyMatchup/.test(locker), '#30 Opponent must appear before Locker Room choices');
  assert.match(locker, /Removes 6th Man/, '#38 Must preview 6th Man removal + cap refund');

  const board = read('src/components/dynasty/DynastyDraftBoard.tsx');
  assert.match(board, /Upcoming \(provisional\)/, '#39 Future opponents must be marked provisional');
  assert.match(board, /May change as you recruit/, '#39 Future opponents must note recruitment changes');

  const dc = read('src/components/DailyCapGame.tsx');
  assert.match(dc, /Confirm ending Free Play run/, '#18 End run must require explicit confirmation');
  assert.match(dc, /data-phase-heading/, '#34 Phase transition focus/scroll must target [data-phase-heading]');
  assert.match(dc, /context\.mode === 'random' && !finished/, '#60 Must hide duplicate Copy board link on finished Free Play results');

  const res = read('src/components/dynasty/DynastyResults.tsx');
  assert.ok(res.indexOf('Review Summary') < res.indexOf('Round-by-Round Summary'), '#40 Review Summary must appear above Round-by-Round Summary');
  assert.match(res, /Replay this board/, '#60 Must label board replay explicitly');
  console.log('✓ #18/#30/#34/#35/#37/#38/#39/#40/#47/#60 source & CSS checks passed.');
}

// =========================================================================
// 9. #06 Final 24 mobile fold DOM order, 44px list items & upward flip
// =========================================================================
{
  const f24 = read('src/components/Final24Game.tsx');
  assert.match(f24, /Enter player name to fill positions\.\.\./, 'Wave 2 default placeholder must remain verbatim');
  assert.match(f24, /f24-slots-grid/, '#06 Must render canonical 5-slot f24-slots-grid');
  assert.match(f24, /layout\.slots\.map\(/, 'Must render all 5 slots in canonical Guard 1 / Guard 2 / Forward 1 / Forward 2 / Flex order');
  assert.ok(!f24.includes('f24-locked-row') && !f24.includes('f24-open-row'), 'Must not group locked players together separately from open slots');
  assert.match(f24, /is-flipped/, '#06 Must support upward flipping autocomplete list');

  const builderSlice = f24.slice(f24.indexOf('aria-label="Lineup builder"'));
  const ruleIdx = builderSlice.indexOf('f24-rule-banner');
  const slotsIdx = builderSlice.indexOf('f24-slots-grid');
  const searchIdx = builderSlice.indexOf('f24-search-box');
  const defIdx = builderSlice.indexOf('{defenseCard}');
  const playsIdx = builderSlice.indexOf('f24-plays-section');
  assert.ok(slotsIdx < ruleIdx && ruleIdx < searchIdx && searchIdx < defIdx && defIdx < playsIdx,
    `#06 Builder DOM order wrong: slots=${slotsIdx}, rule=${ruleIdx}, search=${searchIdx}, defense=${defIdx}, plays=${playsIdx}`);

  const nc = read('src/night-court.css');
  assert.match(nc, /\.f24-ac-item\s*\{[^}]*min-height:\s*44px;/, '#06 Autocomplete items must be >= 44px');
  assert.match(nc, /\.f24-ac-list\.is-flipped/, '#06 CSS must style upward-flipped suggestion list');
  console.log('✓ #06 Final 24 DOM order, 44px items, upward flip & placeholder passed.');
}

// =========================================================================
// 10. #10 Upfront forfeit preview & double-cap primary-rule-first errors
// =========================================================================
{
  const f24 = read('src/components/Final24Game.tsx');
  assert.match(f24, /f24-forfeit-preview/, '#10 Must render upfront forfeit preview before tapping Forfeit');
  assert.match(f24, /If you forfeit:/, '#10 Forfeit preview must state score/tries/players at stake');
  assert.match(f24, /Blocks these 3 players/, '#10 Forfeit preview must list the 3 players to be blocked');

  // Verify double-cap primary-rule-first error order on max-1-allstar
  const basePuz = buildFinal24Puzzle({ dateKey: '2026-12-30' });
  const forcedAllStarCap = { ...basePuz, themeId: '1990s', starCapId: 'max-1-allstar' };
  const partial1 = validateFinal24PartialPick(forcedAllStarCap, [null, null, null], 0, 'michael-jordan', []);
  assert.equal(partial1.ok, true);
  const partial2 = validateFinal24PartialPick(forcedAllStarCap, partial1.recalledIds, 1, 'karl-malone', []);
  assert.equal(partial2.ok, false);
  assert.match(partial2.error, /All-Star/i, `Expected primary named cap error (All-Star), got: ${partial2.error}`);

  const subRes = validateFinal24Submission(forcedAllStarCap, ['michael-jordan', 'derek-fisher', 'karl-malone'], []);
  assert.equal(subRes.ok, false);
  assert.match(subRes.error, /All-Star/i, `Expected primary named cap error on submit, got: ${subRes.error}`);
  console.log('✓ #10 Upfront forfeit preview & double-cap primary-rule-first errors passed.');
}

console.log('WAVE 4 VERIFICATION PASSED');
