# Final 24: the Backboard look

Six tasks for Antigravity. The owner picked this look on 2027-01-02. It changes how Final 24 looks on the homepage and in the game. The rules, scoring, puzzles and saved games stay exactly as they are.

**The idea:** Final 24 is a glass backboard in navy and white with a red light strip, like the one that lights up when time runs out. The homepage card and the game now look like the same place. Draft and $15 Dynasty keep their own looks.

**Pictures, in `docs/final24-design/backboard/`:** `home.jpg`, `draft.jpg`, `setup.jpg`, `score.jpg` and `final.jpg` for phones; `d-home.jpg` and `d-draft.jpg` for computers. Match them. `mockup-source.js` has the exact sizes and CSS used to draw them, for reference only: don't import it or copy its structure.

**The moving demo:** https://claude.ai/artifact/CW8XNeekqYw35XTfrdnvh4. `shot-wide.jpg`, `shot-roll.jpg`, `shot-bank.jpg` and `shot-swish.jpg` are frames from it. The owner asked for a premium hoop, so the hoop and the arena are rendered from one 3D model with one camera. It starts as a TV view from the side and zooms in to the rim. Don't redraw it in SVG or CSS.

**The hoop files, in `docs/final24-design/backboard/hoop/`:**

| File | What it is |
|---|---|
| `shot.js` | The finished physics, timing and drawing for the shot. Use it as it is. |
| `back-off.webp`, `back-on.webp` | The backboard with the red strip off and on |
| `front.webp` | The near half of the rim, drawn over the ball and net |
| `arena.webp`, `arena-soft.webp` | The court and crowd from the same camera, in focus and out of focus |
| `ball.webp` | 48 frames of the ball spinning |
| `rim-net.webp` | The rim and net alone, for the homepage card |

## Rules

- Start from `claude/project-thread-si77q6`. Work on one branch, `final24/backboard`, with one commit per task, and push after each one. One agent, not a swarm. Don't merge, don't open a pull request and don't touch `main`.
- Only change the files each task names. Never change `server/final24Draft.js`, `server/final24DraftRun.js`, `server/final24SeasonStats.js`, `shared/`, or the old `Final24Game.tsx` and its CSS.
- No new packages. The only new images are the seven `.webp` files above. Copy them to `public/night-court/final24-hoop/`. Dark only.
- No flashing or pulsing. The red strip turns on once and stays on.
- No grades, stats, strengths or weaknesses before the final screen. No win or lose wording. The score screen button still says "Give it up and try again".
- Keep every existing class name and button text that `scripts/verify-final24-draft-browser.mjs` looks for. Change a check only where a task says so.
- All text must have a contrast of at least 4.5 to 1. Buttons are at least 44px tall. Everything works by keyboard, with a white focus outline.
- Nothing may scroll sideways at 320px.

## Colors

| Use | Value |
|---|---|
| Page ground | `#080C15` |
| Glass | `linear-gradient(180deg, #1B3570, #0C1838)` with two faint white diagonal shines |
| Glass card | `linear-gradient(180deg, #1D3874, #10204A)` with one shine, 3px `#F4F7FD` border |
| White frame | `#F4F7FD` |
| Metal edge | `linear-gradient(165deg, #F3F7FF, #8D9CBE 38%, #D5DEF0 62%, #66769E)` |
| Red strip, on | `#F0313F` with a soft red glow |
| Red strip, off | `#4A1524` |
| Small red text on navy | `#FF7681` |
| Soft text | `#D0DCF4` |
| Dark text on white | `#0A1020` |
| Court planks | the four current tones, slightly darker: `#B27A42`, `#A9713B`, `#B88149`, `#A16A36` |

Cream and brown are gone from the new game. The opponent's color stays on their score box and the painted area. Their score box always has a 2px white outline, so a red team doesn't blend into the red.

## Task 1: Navy, red and the court frame

GOAL: every game screen uses the new colors, and the court sits in the backboard frame.

FILES: `src/final24-draft.css`, `Final24Court.tsx`, `Final24Draft.tsx`, `ScoreCurve.tsx`.

CHANGE:

- Swap the colors above into the variables at the top of `final24-draft.css`, then replace the leftover cream and brown values.
- The arena photo stays, tinted navy: a navy layer with the `color` blend mode over the photo, then a dark fade to the ground color.
- Court frame, from the outside in: a 5px metal edge, a 5px red strip with a soft glow, a 4px white line, then the court. Rounded corners. The `.bb` and `.gl` rules in `mockup-source.js` have the exact CSS. The frame must not make the court taller than now on a phone shorter than 740px.
- Your players are white circles and labels. Defenders are `#0A1020`.
- Player cards are glass cards: white name, soft text for the position and season, height in `#FF7681`.

DONE WHEN: `draft.jpg` and `d-draft.jpg` match at 390 × 844 and 1440 × 900, and at 390 × 664 all four cards still fit.

## Task 2: Calling the shot

GOAL: it's obvious what you've chosen, and pressing the button feels like hitting a buzzer.

FILES: `Final24Draft.tsx`, `src/final24-draft.css`.

CHANGE:

- Shooters and the two calls are navy. The chosen one turns white with dark text and a 3px red ring. Nothing is chosen for you.
- The shooter's spot on the court gets a red ring.
- **Finalise Possession** is a wide red buzzer: a silver ring around a red dome. It sinks 3px when pressed. Before you've made both choices it is a flat navy button that is clearly off.
- The give-up, drop a pick and take one steps use the same cards and buttons.

DONE WHEN: `setup.jpg` matches, and at 390 × 664 the shooters, calls and buzzer still fit.

## Task 3: The shot

GOAL: the shot looks and moves exactly like the demo.

FILES: `RimShot.tsx`, a new `rimShotFrame.js` and `rimShotFrame.d.ts` beside it, the new images, `src/final24-draft.css`, `scripts/verify-final24-draft-browser.mjs`.

CHANGE:

- Copy `hoop/shot.js` to `rimShotFrame.js`. **Don't change its numbers.** It exports `shotFrame(t, ending)`, `timing(ending)` and `drawShot(ctx, frame, images, view)`. Write the types in the `.d.ts` file.
- `RimShot.tsx` draws on one canvas that fills the scene, at up to 2x pixel density. Each animation frame calls `drawShot` with the time since the shot started. Remove the old SVG hoop, net and ball.
- The ending comes from the score: under 50 `miss`, 50 to 64 `bank`, 65 to 84 `roll`, 85 and up `swish`. Captions: "Off the rim", "Off the glass", "Rolled in", "Swish".
- `view` is `{ w, h }`, the scene's size in CSS pixels. `drawShot` does the framing, the zoom and the background for any size. Draw nothing else behind it: the old arena photo isn't used on this screen.
- On a computer, the scene fills the left column and the score sits on the right.
- The score starts to appear at `timing(ending).score`, once the ball has left the screen, and counts up over 900 ms. The end time depends on the ending instead of the fixed `TOTAL_MS`.
- Load the six images (all but `rim-net.webp`) as soon as Round 1 opens, so they're ready. If one fails or isn't ready within a second of the button press, go straight to the result. Never leave an empty box.
- Keep: tap, Enter or Space to skip; no replay after reloading; reduced motion goes straight to the result with the strip on; the screen reader line; starting at the top of the page.
- Stop the animation loop when the shot ends or the page closes.

DONE WHEN: at 390 × 664, 390 × 844 and 1440 × 900, the shot starts wide with the whole backboard in view, the ball flies in from the right, and the whole rim and net stay in view to the end. Nothing covers the net when the score appears. This holds for all four endings.

CHECK: in `scripts/verify-final24-draft-browser.mjs`, import `rimShotFrame.js` and check that:

- on a bank, the ball never rises after the top of its arc: once `s` is past 0.68, `y` never goes up;
- for the first 900 ms, all four endings give exactly the same `x`, `y` and `z`;
- time never jumps: the change in `s` from one millisecond to the next never differs by more than 0.00001 from the one before;
- the strip is off before `timing(ending).lights` and fully on at the end, for all four endings.

## Task 4: The score and the final screen

FILES: `RimShot.tsx`, `Final24Draft.tsx`, `Final24Result.tsx`, `ScoreCurve.tsx`, `src/final24-draft.css`, `src/utils/final24Card.ts`.

CHANGE:

- Score screen: the huge score on the left, with the caption and "Better than …" beside it. Under it, the curve: white up to your score, `#2B4079` after it, and a red line marked "You".
- "Keep 77" is white. "Give it up and try again" is navy with a white border. At 390 × 664 both show without scrolling.
- Final screen: the court in its frame, the reason, the score, and the bars in white on navy. The line for today's average is red. Best play, every card and the buttons use glass cards.
- The share picture uses the same navy, white and red. It still has no player names.

DONE WHEN: `score.jpg` and `final.jpg` match.

## Task 5: The homepage card

GOAL: the card looks like the game it opens.

FILES: `src/components/HomeScreen.tsx` (only the Final 24 card and its button in the dailies strip), the Final 24 rules in `src/home-overhaul.css`, `src/arena-visuals.css` and `src/night-court.css`, `src/components/TopBar.tsx` (only the Final 24 line), and `server/index.js` (only the `final24` part of `/api/daily-feature` and the Final 24 words in `/api/og.svg`), and `server/ogRenderer.js` (only the Final 24 words in `renderDefaultOgPng`).

CHANGE:

- Replace the clipboard with the backboard. On a phone, from the top: "Daily #14", FINAL 24, the score with the opponent and coverage note, the court, then **Play Today** inside the shooter's square at the bottom edge. The rim and net hang under the board: use `rim-net.webp`, 132px wide on a phone. Don't draw it again. The board has the same metal edge, red strip and white line as the court frame in the game.
- **Free Play** and **Leaderboard** are real buttons, one on each side of the net: navy, 2px white border, 50px tall, and the same width. At 320px they must still fit on one line each.
- On a computer, the words are on the left and the whole court is on the right, inside one wide board. The card is the same height as $15 Dynasty.
- Reuse the game's court drawing, loaded only when needed, so the homepage doesn't get heavier at first load. Keep its space reserved so nothing jumps.
- Your two teammates stay hidden: two white circles with "?" and the label "Locked". Add the five defenders' last names to `/api/daily-feature`. **Never send the teammates or the cards there.**
- Say each thing once: no second "Down 2", no "24.0s" box, no "Clutch situation", no second line for the defense. Keep the mastery line (`MasteryCallout`) as one short line under the net, without repeating the defense's name.
- After playing: the score, "Better than …", the number of tries and the time to the next game replace the court, and the button says "Today's result". If someone stopped halfway: "You've started today's game." and "Open today's game".
- The arena photo behind the card is tinted navy like the game.
- The small Final 24 button in the dailies strip and the line in the top bar's menu use navy and red, and say "Down 2" instead of "24.0s".
- The link preview still describes the old game. In both places, use: "Down 2 with 24 seconds left. Pick 3 teammates and call the last shot." Footer: "ONE PUZZLE A DAY". The three labels: "3 rounds of 4 cards", "Call the shot", "Daily + Free Play". Change only the words, not the picture's design.
- The old-rules version of this card is no longer shown to anyone. Leave its code path working, but it doesn't need the new look.

DONE WHEN: `home.jpg` and `d-home.jpg` match, before playing, halfway and after playing.

## Task 6: Check everything

- Update the browser checks for the new homepage card only where the old words are gone. Don't loosen any other check.
- Play one full daily with a second try, and one Free Play, at 390 × 664 and 1440 × 900. Look at a red opponent and a pale one as well as today's.
- Run `npm.cmd test` once, at the end, and delete `server/data`.

## When you finish

Say which tasks are pushed, paste the last lines of the checks, and attach screenshots of: the homepage card on a phone and a computer, Round 1, the shooter step, the ball circling the rim, the score and the final screen.
