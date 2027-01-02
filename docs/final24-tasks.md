# Final 24: build the card draft version (January 2027)

Designed with the owner, planned by Claude, built by Antigravity, then checked and released by Claude. The owner approved this design on 2027-01-02 and asked for the full game.

**The freeze:** Final 24 is still frozen for everything except these tasks. Follow "Saving Work" in `AGENTS.md`, with one difference: start from `origin/claude/project-thread-si77q6`, not the homepage branch.

- **One branch:** `final24/full-game`. Do the tasks in order, one commit each, and push after each one. Each task needs the one before, so don't split them between agents.
- Don't merge, don't open a pull request and don't touch `main`.
- No new packages. Dark only.
- PowerShell: `npm.cmd run build`, then to look at the new game on any day: `$env:FINAL24_DRAFT_START_TEST="2027-01-02"; $env:PORT=3001; npm.cmd start`. Stop the server and delete `server/data` afterwards.

## The game

1. You're down 2 (96–98) with 24 seconds left. You see the defense, how it plays, what that gives up, its five players, and your two locked teammates.
2. Three rounds of four cards. Take one from each. A pick can't be undone.
3. Tap who takes the shot. Then choose **Go for the Win (3)** or **Play for Overtime (2)**. Then press **Finalise Possession**.
4. The shot plays, then your score from 0 to 100 on a curve of every possible play today.
5. **Keep 74**, or **Give it up and try again**. Giving it up is final. Choose which pick to give up, then see three new cards and take one. Or keep your five and change the shooter or the call. The second score counts, even if it's lower.
6. The final screen explains the score and shows everyone's grades and stats.

Rules the owner set. Don't soften or work around them:

- **Cards show only name, position, height and season** until the final screen. No grades, stats, strengths, weaknesses or star tiers anywhere before it, including in API responses, tooltips and `aria-label`s.
- **Never say "you win" or "you lose"**, and don't color a score red or green. There's no pass mark.
- **The score decides the shot:** under 50 misses, 50–64 banks in, 65–84 rolls around the rim and drops, 85 and up is a swish.
- No flashing or pulsing. No bright orange. No shot-clock wording. No team logos, player portraits or new pictures.
- Spell it **Finalise Possession**.

## Already done on the starting branch

- `server/final24Draft.js`: the formula, scoring and puzzle maker. Use its exports. **Don't change its numbers.** If something looks wrong, say so in your final message.
- `scripts/verify-final24-draft.mjs`: proves it makes 365 fair puzzles and that cards leak nothing.
- Exports you need: `isFinal24DraftDay(dateKey)`, `buildDailyPuzzle(dateKey)`, `buildPracticePuzzle(seed)`, `scorePlay(puzzle, { picks, shooterId, call })`, `publicCard(id)`, `playerGrades(player)`, `FINAL24_DRAFT_VERSION`.

`server/final24Draft.js` is server only. Importing it, or `shared/final24Engine.js`, from a new screen would download all 5,203 players to the phone.

**The switch:** days before `FINAL24_DRAFT_START` (2027-01-02, US Eastern) keep the old game, old scoring and old screens, working exactly as now. Always choose by the puzzle's date, never by today's date. Claude moves the start date at release if needed.

---

## Task 1: Save runs on the server

GOAL: the server runs the whole game, so reloading, two tabs or reading network traffic can't give anyone an edge.

FILES: new `server/final24DraftRun.js`, `server/index.js`, `server/leaderboardStore.js`, new `scripts/verify-final24-draft-run.mjs`.

CHANGE:

*Puzzles are made once.* Add a table `final24_draft_puzzles (date_key TEXT PRIMARY KEY, version TEXT NOT NULL, puzzle JSONB NOT NULL)`, plus a matching `_final24DraftPuzzles` entry in the local file store. Add it to the startup check that decides whether tables must be created. New store method `getFinal24DraftPuzzle(dateKey)`: return the saved row, or build it, insert with `ON CONFLICT DO NOTHING`, and read it back. Keep it in memory after that. Never rebuild a saved day.

*Runs.* Keep using `ranked_final24_attempts` and `updateFinal24Attempt`, so signing in halfway still merges as it does today. The new state has `version: 'f24-draft-run-v1'`, `dateKey`, `stage`, `picks`, `plays`, `gaveUp`, `droppedId`, `tookId`, `status` (`active` or `complete`), `officialResult`, `startedAt`, `updatedAt` and `revision`. Raise `revision` on every change, because the store uses it to decide whether to save.

| Stage | Action | Next stage |
| --- | --- | --- |
| `round1`, `round2`, `round3` | `pick { round, playerId }` | next round, then `setup1` |
| `setup1` | `play { attempt: 1, shooterId, call }` | `review` |
| `review` | `keep` | `done` |
| `review` | `giveUp` | `second` |
| `second` | `drop { playerId }` | `pack` |
| `second` | `play { attempt: 2, shooterId, call }` with the same five | `done` |
| `pack` | `take { playerId }` | `setup2` |
| `setup2` | `play { attempt: 2, shooterId, call }` | `done` |

- Repeating an action that already happened with the same values returns the current run without changing it. Any other out-of-order action returns 409 with the current run, and the page shows that run.
- A second play with the same five, shooter and call as the first returns 400, "Change something first.", and uses nothing up.
- Check every id: it must be in that round or pack, and the shooter must be in the five.
- `giveUp` saves straight away. After it, never send the first score again until the run is done. If they never finish, there's no official score for that day.
- At `done`, set `status: 'complete'` and `officialResult: { status: 'CLEARED', cleared: true, score, beats, triesUsed, call, shooterId, picks, defenseId }`.
- The daily streak counts from the first play, not from `done`. Call `recordDailyActivity` after the first play.

*API.* `GET /api/final24/daily` and `POST /api/final24/attempt` keep their addresses. For a new-rules day they return `version: 'f24-draft-v1'`, and the attempt route takes the actions above plus `start`. The 3 AM grace period and the rate limit stay. A run keeps the date it started on.

*What the browser may see.* Write one function, `viewRun(puzzle, run)`, and send nothing else:

- Always: date, number, defense (name, full name, coverage, five names), two locked cards, `stage`, picks so far as cards.
- The current round's four cards only. Never a later round. The pack only from `pack` onward.
- In `review`: first score, `beats`, and the 20-bar `histogram`. No reason, no hint, no best play.
- At `done`: everything for the final screen: both scores, parts with their averages, the reason, the best play, and grades plus real stats for all cards seen. Include the two calls' names, never raw formula results.
- Never send `puzzle.key.results`, `puzzle.key.best` or `puzzle.values` before `done`.

DON'T TOUCH: `server/final24Attempt.js` and how days before the start date work.

DONE WHEN the new script proves: a full one-try run and a full two-try run; every stage's response contains no later card's id and no grade word; repeat actions change nothing; two tabs sending different picks leave one run; a reload at every stage returns the same stage; a given-up score never comes back before `done`; the same puzzle returns after a server restart; a guest who signs in halfway keeps one run; and a day before the start date still gets the old puzzle.

CHECK: `npm.cmd run build`, `node scripts/verify-final24-draft.mjs`, `verify-final24-draft-run.mjs`, `verify-final24.mjs`, `verify-auth.mjs`, one at a time.

## Task 2: The draft screens

GOAL: from opening the page to pressing Finalise Possession in about a minute, with no typing.

FILES: new `src/components/final24/Final24Draft.tsx` and `src/components/final24/types.ts`, new `src/final24-draft.css`, new `src/components/final24/Final24Route.tsx`, `src/utils/preloadRoutes.ts`.

CHANGE:

- `Final24Route` asks `/api/final24/daily`, then loads the old `Final24Game` or the new `Final24Draft` lazily, depending on `version`. `loadFinal24` loads `Final24Route`. Pass the same props through.
- Look: keep the clipboard over the dimmed `f24-arena-sideline.jpg`, espresso and paper colors, and the site's container. IBM Plex Mono for labels and numbers, Barlow Condensed for headings, `.hd-tactile-btn` for buttons.
- Top strip on every screen: "Down 2 · 96–98 · 24 seconds left", "vs. '96 Bulls", and the coverage with its note:
  - Drop: "Big man stays back. Pull-ups are open."
  - Switch: "They swap every screen. Beat your man."
  - Blitz: "Two trap the ball. Keep it safe."
- The five defenders on one quiet line. Your two locked teammates below, marked "Your teammates".
- Rounds: "Round 1 of 3" and four full-width rows. Name large, then "Guard · 6'4" · 2024–25". Tap to pick. The pick slides into your five, then the next round arrives.
- Setup: "Who takes the shot?" with your five as buttons, none chosen. Then the two calls as equal buttons: "Go for the Win (3)", with "Make it and it's over" under it, and "Play for Overtime (2)", with "Tie it, then outlast them" under it. **Finalise Possession** is off until both are chosen.
- While a request is out, turn the buttons off. If it fails, keep the choices and show "Couldn't save that. Try again."

DONE WHEN: every round and the setup fit 390 × 844 without scrolling; nothing scrolls sideways at 320 wide; buttons are at least 44 pixels tall; the whole draft works by keyboard with focus moving to each new round; a reload returns to the same point; and the network tab shows no `allPlayers` file on a new-rules day.

CHECK: `npm.cmd run build`, then screenshots at 390 × 844 and 1440 × 900 of round 1, round 3 and setup.

## Task 3: The shot

GOAL: a few tense seconds that tell you how you did before the number lands.

FILES: new `src/components/final24/RimShot.tsx`, `src/final24-draft.css`.

CHANGE: draw the hoop, net and ball in SVG, side on. About 4 seconds:

1. Ball leaves and flies at normal speed (0.9 s). The same path and timing for every score.
2. Near the rim it drops to slow motion while the arena dims smoothly. The rim and ball stay lit (1.6 s).
3. Contact, by score: **under 50** front rim and away; **50–64** glass, then in; **65–84** once around the rim, a short hang, then in; **85+** straight through with a full net snap.
4. Light returns. Warm for a made shot, quieter for a miss. The score counts up (1.2 s).

- Nothing before contact may hint at the result.
- Tap, Enter or Space skips to the score. `prefers-reduced-motion` shows one still picture of the ending and the score.
- No sound, shaking, flashing, confetti or win and loss words. Animate only `transform` and `opacity`.
- Screen readers get one line after it ends, such as "Banked in. Score 58."
- Takes `score` and `onDone`. Plays once after each play, and never again on reload.

DONE WHEN: scores 49, 50, 64, 65, 84 and 85 each show the right ending, all six match frame for frame until contact, and skipping works at any moment.

CHECK: `npm.cmd run build`, and one screenshot of each ending.

## Task 4: The score, the second try and the final screen

GOAL: an easy score to compare, a real gamble, and a clear reason at the end.

FILES: new `src/components/final24/ScoreCurve.tsx` and `Final24Result.tsx`, `Final24Draft.tsx`, `src/final24-draft.css`.

CHANGE:

- **Score:** the number large, the 20-bar curve under it with "You" marked at the score, then "Better than 93% of today's possible plays". One neutral color for the curve and one for your mark.
- **After the first try:** "Keep 74" and "Give it up and try again". Giving up asks once: "Your 74 will be gone for good." with "Keep 74" and "Give it up".
- **Second try:** "Which pick goes?" with your three picks, and a quieter "Keep all five, change the shooter or the call". Locked teammates can't go. Then the three new cards, take one, then the setup screen again.
- **Final screen,** in this order:
  1. Score and curve. If they gave one up: "First try: 74, given up."
  2. One sentence on why. Use `reason`: `call` → "Right team, wrong call." `shooter` → "Right team, wrong shooter." Otherwise one sentence for the part, for example "Jones set it up better than most could today" or "Nobody set a good enough screen". Write a helped and a hurt version for each of `shooter`, `setUp`, `screen`, `spacing` and `overtime`. Name the player where there is one.
  3. The parts as bars, each with a tick at today's average. Labels: The shot, The setup, The screen, Spacing, and Overtime (2s only).
  4. "Best play today": five names, shooter and call, from the first 12 cards.
  5. Every card seen: Shooting, Playmaking and Defense as High, Some or Low, and real stats from that season (points, assists, rebounds, threes) where we have them. Leave out missing ones. Don't show zeros.
  6. Share, leaderboard, Free Play and $15 Dynasty.

DONE WHEN: closing the tab right after giving up never brings the first score back; the sentence always matches the longest gap in the bars, unless it's about the call or shooter; and the first two parts of the final screen fit 390 × 844 without scrolling.

CHECK: `npm.cmd run build`, `node scripts/verify-final24-draft-run.mjs`, and screenshots of the first score, the give-up question, the pack and the final screen.

## Task 5: Free Play

GOAL: the same game, any time, with nothing at stake.

FILES: `server/index.js`, `Final24Draft.tsx`, `Final24Route.tsx`.

CHANGE: new `POST /api/final24/practice { seed, actions }`. The server builds the puzzle from the seed, replays the actions through the same rules as Task 1, and answers with `viewRun`. It saves nothing. Keep the seed and actions in `sessionStorage`, so a reload continues. "New puzzle" makes a new seed. Free Play follows the same date switch as the daily. No streak, leaderboard or sharing. Use the existing `SegmentedToggle` for Daily and Free Play.

DONE WHEN: ten Free Play games in a row work, none changes the daily or the streak, and the same seed always gives the same cards.

CHECK: `npm.cmd run build`, `node scripts/verify-final24-draft-run.mjs` with a Free Play case added.

## Task 6: Leaderboards, sharing and everything that reads a score

GOAL: new scores work everywhere, and never mix with old ones.

FILES: `server/leaderboardStore.js`, `server/index.js`, `server/masteryLedgers.js`, `src/components/DailyLeaderboardPanel.tsx`, `ComparePage.tsx`, `GmProfilePage.tsx`, `CrewPage.tsx`, `DailyCrewStrip.tsx`, `MasteryLedgers.tsx`, `src/utils/final24Card.ts`.

CHANGE (each only for new-rules days; old days keep showing what they show now):

- **Posting:** verify the posted score against the saved run. Save `{ beats, triesUsed }` with it. Nothing about picks, because boards are public while others still play.
- **Ranking:** score only. Equal scores share a rank (1, 2, 2, 4), for the list and for "your rank". Show whole numbers and "1 try" or "2 tries".
- **GM profile:** best and average use new-rules runs only, once there is one. Signature pick counts both.
- **Crews:** show whole numbers. Equal scores get equal cup points.
- **Mastery:** a defense is stamped by finishing the daily against it. Stamps already earned stay. `getMasteryToday` must read the new puzzle's defense. Change the goal line to "Finish the daily Final 24 against each defense."
- **Compare page:** opens for people who finished that day. Show both fives, shooter, call and score.
- **Share text and picture:** "Final 24 #30 · vs. '96 Bulls · 86 · better than 93% of plays · 1 try", plus the link. No player names, no shooter, no call.

DONE WHEN: a board with scores 90, 86, 86, 70 shows ranks 1, 2, 2, 4 in both the database and the local file store; an old day's board, compare page and share card look exactly as before; and no public response names a pick from a day still being played.

CHECK: `npm.cmd run build`, `node scripts/verify-final24-draft-run.mjs`, `verify-mastery.mjs`, `verify-stage2-identity.mjs`, `verify-stage3-crews.mjs`, one at a time.

## Task 7: The homepage card and the words around the site

GOAL: nobody reads the old rules after the switch, or the new ones before it.

FILES: `server/index.js` (`/api/daily-feature`), `HomeScreen.tsx` (only the Final 24 card), `GuidePages.tsx`, `server/seoPrerender.js`, `src/App.tsx` (page description only), `src/utils/dailyStatus.ts`.

CHANGE: on new-rules days:

- `/api/daily-feature` returns `final24: { version, scenarioLabel: 'Down 2', defenseName, coverage }` with no rule and no players. Keep it free of ratings.
- The card says "Down 2 · Pick 3 teammates and call the last shot." Swap the house rule strip for the coverage and its note from Task 2. Keep the locked and open slots. After playing: score, "better than 93% of plays", tries and the countdown.
- How to Play: replace the old Final 24 rules with the six steps under "The game", in plain words. Say that the grades are hidden on purpose.

Everything switches by date, with no second release.

DONE WHEN: with the test date set to tomorrow the site reads as it does now, with it set to today nothing mentions naming players, house rules, win chance, underdogs or three tries in Final 24, and the card is the same height as the $15 Dynasty card.

CHECK: `npm.cmd run build`, `node scripts/verify-night-court.mjs`, `verify-wave1.mjs`, `verify-wave4.mjs`.

## Task 8: Keep every check working

GOAL: old rules stay tested until they're archived, and the new game is tested through a real browser run.

FILES: the scripts that play the daily (`verify-final24`, `verify-final24-down2`, `verify-wave1` to `4`, `verify-stage1-retention`, `verify-stage2-identity`, `verify-stage3-crews`, `verify-mastery`, `verify-auth`), and the new ones.

CHANGE: where a script starts a server and plays the old daily, give that server `FINAL24_DRAFT_START_TEST=2099-01-01`. Where it calls the code directly, use a date before the start. Don't delete, skip or loosen any check. Then add what Tasks 1 to 7 left untested.

DONE WHEN: `npm.cmd test` passes with the real start date, and passes again with `$env:FINAL24_DRAFT_START_TEST="2027-01-02"` set for the new scripts.

CHECK: `npm.cmd test`, once, at the end. Delete `server/data`.

---

## Later, not now

After two weeks without problems, Claude writes a task to move the old search, trivia rules and scoring into `src/legacy/final24-trivia/` with a short guide. Nothing gets deleted. Percentiles against real players, "picked by 4%", rolling averages, ads and Pro wait for more players.

## When you finish

Say which tasks are pushed, paste the last lines of each check, attach the screenshots, and list anything you noticed but didn't change.
