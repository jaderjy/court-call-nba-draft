# Final 24: the new look

Seven tasks for Antigravity. The owner approved this look on 2027-01-02. The game itself is finished and doesn't change: same rules, same API, same scores.

**Why:** the owner found the finished screens bland. Everything sat in matching dark boxes, and nothing on screen looked like basketball.

## Rules for every task

- Start from `claude/project-thread-si77q6`. Work on one branch, `final24/new-look`, one commit per task, in order. Push after each one. Don't merge, don't open a pull request and don't touch `main`.
- Only change the files each task names. The homepage card, the old Final 24 screens, Draft and $15 Dynasty stay as they are. Final 24 must not share its arena photo with the live draft.
- Look at the pictures in `docs/final24-design/` before starting, and match them. The `.html` files next to them hold the exact sizes and colors. They are pictures of one day, so names and numbers must come from the real data.
- Keep everything the game does today: saved progress, reload, errors, loading, Free Play, New puzzle, keyboard use, screen reader text and reduced motion.
- Cards never show grades, stats, teams, star ratings or team colors before the final screen. Say nothing about winning or losing, and never color a score red or green.
- No clipboard, no clip, no paper sheet inside the game. No team logos, player pictures, flashing, pulsing, bright orange or shot-clock wording. No new packages.
- Text is at least 12px on screen and buttons at least 44px tall. Use the site's fonts: Barlow Condensed for names and big numbers, Inter for sentences, IBM Plex Mono for small figures.
- To play the new game locally, start the server with `$env:FINAL24_DRAFT_START_TEST="2027-01-02"` (use today's date in US Eastern time). Delete `server/data` when you finish.

## Shared values

| Name | Value | Used for |
|---|---|---|
| `--team` | the defense's color, from Task 1 | the 98, the paint, selected shooter, Finalise Possession, best play |
| `--team-light` | `color-mix(in srgb, var(--team) 65%, white)` | thin lines and outlines on dark |
| cream | `#F3ECDD` | cards and your players |
| ink | `#1B1613` | text on cream, and the defenders |
| ground | `#12100E` | page background under the arena photo |

## Task 1: Colors and the court

GOAL: both teams stand on a court, and the day takes on the defense's color.

FILES: new `src/components/final24/defenseColors.ts`, new `src/components/final24/Final24Court.tsx`, `src/final24-draft.css`.

CHANGE:

- `defenseColors.ts` holds the map at the end of this file, by defense id, and a fallback of `#4A6A9B`. White text is readable on all of them, so don't adjust them.
- Port `docs/final24-design/court.mjs` to `Final24Court`. Keep its positions, label sizes and name rules exactly. They were checked with all 43 defenses and very long names (`all-43-courts.png`).
- Spots for your five: the taller locked teammate stands at `post`, the other at `wing`. Round 1's pick is at `ball`, Round 2's at `corner`, Round 3's at `slot`. Empty ones are dashed rings.
- When a shooter is chosen, they swap places with whoever is at `ball`, and a dotted line runs to the rim. Move them over 250ms, or at once with reduced motion.
- After giving up a pick, that player's spot is a dashed ring until the new card fills it.
- Give the drawing one text description: the coverage, the five defenders and your players. Hide the individual shapes from screen readers.

DONE WHEN: all 43 defenses draw with no label covering another label, at 320, 390 and 1440 pixels wide.

CHECK: `npm.cmd run build`.

## Task 2: The page frame and scoreboard

GOAL: the score is the first thing you see.

FILES: `Final24Draft.tsx`, `final24-draft.css`.

CHANGE:

- Remove the clipboard, clip and sheet. The arena photo `f24-arena-sideline.jpg` fills the top of the page and fades into the ground color.
- Scoreboard: a huge `96–98`, with the 98 on a block of the defense's color. Beside it, the defense's name, "24 seconds left" and the coverage with a short note. Replace the notes in `COVERAGE_NOTES` with:
  - Drop: "the big stays at the rim"
  - Switch: "they swap every screen"
  - Blitz: "two trap the ball"
- Keep the Daily / Free Play switch, and New puzzle in Free Play. Put them in one slim row above the scoreboard, with "Final 24 #30" on the left. The pictures leave this row out.
- From 900px wide: the court on the left and the choices on the right, filling a 1240px page. Below that: scoreboard, court, choices.

DONE WHEN: the score, court and all four cards fit on a 390 × 844 phone without scrolling, with that row included. If space runs out, make the cards shorter before the court, but no shorter than 96px.

CHECK: `npm.cmd run build`, and screenshots at 320, 390, 768 and 1440 wide.

## Task 3: The draft cards

GOAL: the four choices are the brightest thing on the page.

FILES: `Final24Draft.tsx`, `final24-draft.css`. Picture: `1-draft`.

CHANGE:

- Four cream cards, two by two. First name small, surname huge, then position and season on the left and height large on the right.
- The whole card is the button. Remove the "Pick" label. Hover and keyboard focus lift the card with a white outline.
- When picked, the card stays lit and the others dim while it saves. Then the player appears on the court.
- A long surname shrinks to fit on one line, down to 22px. It never gets cut off.
- Remove the old list of roster boxes. The court shows your team now. Show your teammates' season and height in one small line under the court heading on computers, and under the court on phones, because ball knowledge needs the season: "Jackson, F, 6'9", 2025–26".
- Use the same cards for "Which pick goes?" (three cards) and the new pack (three cards). On phones the third card spans the full row. Shorten the pack heading to "Take one". Keep "Keep all five, change the shooter or the call".

DONE WHEN: every name from a month of puzzles fits its card at 320 pixels wide.

CHECK: `npm.cmd run build`.

## Task 4: Who takes the shot

GOAL: two clear decisions and one big button.

FILES: `Final24Draft.tsx`, `final24-draft.css`. Picture: `2-shooter`.

CHANGE:

- Five name buttons, none chosen at first. The chosen one turns the defense's color and that player moves to the ball on the court.
- Two large call buttons: a big **3**, "Go for the win", "Make it and it's over"; and a big **2**, "Play for overtime", "Tie it, then outlast them". Neither starts chosen. The chosen one turns cream.
- Finalise Possession spans the full width in the defense's color. Until both are chosen it is grey and can't be pressed.

DONE WHEN: all of it fits on a 390 × 844 phone without scrolling.

CHECK: `npm.cmd run build`.

## Task 5: The shot and the score

GOAL: the biggest moment fills the screen.

FILES: `RimShot.tsx`, `ScoreCurve.tsx`, `Final24Draft.tsx`, `final24-draft.css`. Picture: `3-score`.

CHANGE:

- The shot plays on a large, close backboard, rim and net, over a blurred arena, with no box around it. Keep the timing, the four endings and the skip exactly as they are. Nothing may hint at the ending before the ball reaches the rim.
- When it lands, the score counts up in place next to the same hoop, which stays on screen. On phones it sits under the hoop.
- The score is at least 150px tall on phones and 250px on computers, under the shot's caption, such as "Rolled in".
- Redraw the curve as one smooth filled shape from the same 20 numbers. It is light up to your score and dark after it, with a white line marked "You".
- Two buttons: **Keep 77** and **Give it up and try again**. The second must use those exact words, because the owner asked for them. Keep the step that asks "are you sure" after it.

DONE WHEN: scores 0, 30, 57, 77 and 100 all look right, the "You" label never leaves the screen, and both buttons show without scrolling on a 390 × 844 phone.

CHECK: `npm.cmd run build`, and screenshots of a miss, a bank, a roll and a swish.

## Task 6: The final screen

GOAL: the reason comes first, and every number is honest.

FILES: `Final24Result.tsx`, `types.ts`, `final24-draft.css`, `server/final24DraftRun.js` (only `playerSeasonStats`). Picture: `4-final`.

CHANGE:

- Order: the court with your play, the one-sentence reason in large type, the score with "Better than 92% of today's possible plays", the part bars, and "Best play today" on a block of the defense's color. Keep "First try: 74, given up." when there was one. The defenders fade back on this court.
- Write the best play as a sentence: "Jackson, Clingan, Harris, Sengun and McDaniels. Sengun takes the 2 and plays for overtime." For a 3: "Sengun takes the 3 for the win."
- Mark today's average on each bar with a `--team-light` line, explained once: "The line is today's average."
- The smooth curve from Task 5 appears here too, under the score.
- Group every card under Your teammates, Round 1, 2 and 3, and The pack. Outline your final five's picks. Label a card you gave up "Given up".
- **Fix:** the averages on these cards are for a whole career, but they sit beside one season. Show them on their own line as "Career: 13.1 pts, 2.6 reb, 2.8 ast". Remove the 3P% figure, because it is the game's adjusted estimate and not a real statistic. Rename `playerSeasonStats` to `playerCareerStats`.
- Keep the share buttons, compare link, friends' strip, leaderboard, Free Play and $15 Dynasty buttons below, in the same new style.

DONE WHEN: no card shows a career number without the word "Career", and no 3P% remains.

CHECK: `npm.cmd run build`, `node scripts/verify-final24-draft-run.mjs`.

## Task 7: Clean up and test

GOAL: no leftovers, and every check passes.

FILES: `final24-draft.css`, `scripts/verify-final24-draft-browser.mjs`, `scripts/verify-final24-draft-run.mjs`.

CHANGE:

- Delete the `f24d-` styles nothing uses any more.
- The browser check finds things by class name. Update those names if yours changed, but keep every step and every check it makes. Add three: the button reads "Give it up and try again", nothing scrolls sideways at 320 pixels wide, and no grade or stat is on the page before the final screen.
- Play one full daily with a second try, and one Free Play, on a phone size and a computer size.

DONE WHEN: `npm.cmd test` passes.

CHECK: `npm.cmd test`, once, at the end. Delete `server/data`.

## When you finish

Say which tasks are pushed, paste the last lines of each check, attach screenshots of every step at 390 and 1440 wide, and list anything you noticed but didn't change.

## Defense colors

```ts
export const DEFENSE_COLORS: Record<string, string> = {
  '2004-det': '#1D42BA',
  '2008-bos': '#0B7A3B',
  '1996-chi': '#B3202C',
  '2019-tor': '#B3202C',
  '2014-sas': '#5F6A72',
  '2020-lal': '#5B2C91',
  '2013-mia': '#A3183A',
  '2017-gsw': '#1D4FA8',
  '2024-min': '#2A6396',
  '2001-phi': '#1F5FB0',
  '1989-det': '#1D42BA',
  '2011-dal': '#1560BD',
  '1994-nyk': '#1F5FAF',
  '2025-okc': '#0B72B5',
  '1983-phi': '#B3202C',
  '2014-ind': '#2B4E8C',
  '1996-sea': '#1F6B45',
  '2005-sas': '#5F6A72',
  '2021-mil': '#1E6B3C',
  '1997-mia': '#A3183A',
  '2011-chi': '#B3202C',
  '1986-bos': '#0B7A3B',
  '2018-uta': '#33568F',
  '2004-ind': '#2B4E8C',
  '2022-bos': '#0B7A3B',
  '1991-chi': '#B3202C',
  '2009-orl': '#1570B8',
  '2013-mem': '#4A6A9B',
  '2000-lal': '#5B2C91',
  '2024-bos': '#0B7A3B',
  '1999-sas': '#5F6A72',
  '2012-okc': '#0B72B5',
  '2003-njn': '#2B4E8C',
  '2018-hou': '#B3202C',
  '1987-lal': '#5B2C91',
  '2009-cle': '#8A1F45',
  '2023-cle': '#8A1F45',
  '1994-hou': '#B3202C',
  '2010-lal': '#5B2C91',
  '1997-uta': '#5A3A95',
  '2007-hou': '#B3202C',
  '2016-cle': '#8A1F45',
  '2006-mia': '#A3183A',
};
```
