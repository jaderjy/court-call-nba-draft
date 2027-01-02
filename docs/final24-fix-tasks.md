# Final 24: last fixes before release

Four small tasks for Antigravity. The new look passed Claude's review on 2027-01-02. These are what was left.

**Rules:** the same ones as `docs/final24-look-tasks.md`. Start from `claude/project-thread-si77q6`, work on one branch, `final24/last-fixes`, one commit per task, and push after each one. Don't merge, don't open a pull request and don't touch `main`.

## Task 1: Never play the shot off screen

GOAL: everyone sees the ball reach the rim.

WHY: on a phone with about 664 pixels of visible height (an iPhone with the browser bars showing), you scroll down to press Finalise Possession. The page stays scrolled, so the hoop is above the screen and the shot plays where nobody can see it.

FILES: `Final24Draft.tsx`, `RimShot.tsx`, `final24-draft.css`.

CHANGE:

- When the shot starts, jump to the top of the page at once, before the ball moves. Don't animate the scroll.
- Moving focus to a heading must not scroll the page: use `focus({ preventScroll: true })`, then set the position yourself. Each new step starts at the top of the page. On phones shorter than 740 pixels, it starts with the scoreboard right under the site's menu.
- While the shot plays, the arena fills the rest of the screen, so the footer isn't visible.
- After the score lands on a short phone, make the hoop area shorter, so the score, the curve and both buttons fit under the menu.

DONE WHEN: at 390 × 664 the whole rim is visible from the first frame to the last, on both tries, and both buttons show without scrolling.

## Task 2: Fit short phones

GOAL: see the court and all four cards together on a common phone.

FILES: `final24-draft.css`, and `Final24Draft.tsx` only if needed.

CHANGE: only when the screen is under 600 pixels wide and under 740 tall:

- Scoreboard on fewer pixels: a 40px score, with the name and the coverage on two lines beside it and "24 seconds left" after the name.
- Court at 92% width and centered. Cards at least 84px tall. Gaps of 6px.
- On "Who takes the shot?", hide the line with your teammates' details, because the buttons already show them.

DONE WHEN: at 390 × 664, with the page where Task 1 puts it, all four draft cards are fully visible, and so are the shooters, both calls and Finalise Possession. At 390 × 844 and on computers nothing changes.

## Task 3: Real stats on the final screen

GOAL: each card's numbers match the season printed on it.

WHY: the last round labelled these "Career". That was Claude's mistake. The player list only has career averages for retired players. For current players it holds this season so far, so Anfernee Simons shows 9.4 points next to 2024–25, when he averaged 19.3.

FILES: `server/final24DraftRun.js`, `types.ts`, `Final24Result.tsx`, `scripts/verify-final24-draft-run.mjs`, `scripts/verify-final24-draft-browser.mjs`.

CHANGE:

- Claude added `server/final24SeasonStats.js`, with real numbers for the season on every card. Use it, and delete `playerCareerStats`. Don't edit the file, and never import it from `src/` or `shared/`.
- Show "19.3 pts, 2.7 reb, 4.8 ast, 36% from three". Leave out the last part when it is null. No "Career" word, because the season is already on the card.
- Send these only when the run is finished, as now.
- Change the two checks that look for "Career:". They should now check that the word is gone, that all 17 cards have points, and that Andre Iguodala's 2007–08 reads 19.9, 5.4 and 4.8.

DONE WHEN: every card in 365 days of puzzles has a line in the new file for the same season.

## Task 4: Small things

FILES: `RimShot.tsx`, `Final24Draft.tsx`, `Final24Result.tsx`, `ScoreCurve.tsx`, `src/utils/final24Card.ts`, `HomeScreen.tsx` (only the Final 24 score line), `final24-draft.css`.

CHANGE:

- **Missed shots on phones:** the ball stops behind the words "Off the front rim". Let it fall and fade out before the words appear. Don't change anything before the ball reaches the rim.
- **A score of 100:** "Better than 100% of today's possible plays" can't be true. At 100, say "The best play there is today". Below 100, never show more than 99%. Use one shared helper for the screen, the curve's description, the share text, the share picture and the homepage card.
- **"First try: 25, given up."** uses tiny spaced-out letters and breaks over two lines. Set it in Inter at 14px.
- **Stat lines on phones** must not leave a single word on a second line. Use a slightly smaller gap or balanced wrapping.

DONE WHEN: `npm.cmd test` passes. Run it once, at the end, and delete `server/data`.

## When you finish

Say which tasks are pushed, paste the last lines of the checks, and attach screenshots at 390 × 664 of Round 1, the shooter step, the ball at the rim, and the score.
