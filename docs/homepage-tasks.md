# Homepage tasks (January 2027)

Planned by Claude, built by Antigravity, then checked and released by Claude. Follow "Saving Work" in `AGENTS.md`.

Three tracks. Tasks inside a track are done in order on one branch, with one commit per task.

| Track | Branch | Tasks | Port |
| --- | --- | --- | --- |
| A | `homepage/track-a` | 1, 2, 3, 6 | 3001 |
| B | `homepage/track-b` | 4, 5 | 3002 |
| C | `homepage/track-c` | 7, 8 | 3003 |

- Each branch starts from `origin/claude/project-thread-hfplyq`. Don't merge the tracks together. Claude does that.
- Tracks A and C both edit `HomeScreen.tsx`, in different places. Change only the lines a task needs, and don't reformat the file.
- To look at the site, run `npm.cmd run build`, then start it on the track's own port. In PowerShell: `$env:PORT=3001; npm.cmd start`. Stop it afterwards and delete `server/data`.
- The `verify-*.mjs` scripts use fixed ports. Never run them for two tracks at the same time.
- Don't touch Final 24 anywhere, including its homepage card (`.hd-f24-card`).

## Task 1: Make the top Play buttons open the games

GOAL: the two tiles in the "Today's Dailies" banner only scroll down the page, so people must press Play twice.

FILE: `src/components/HomeScreen.tsx` only.

CHANGE:
- Turn both `.hd-daily-mini` buttons into links. Keep their classes, contents and "Played" state.
- $15 Dynasty: `<a href="/15-dollar-dynasty">`, with `onPointerEnter`, `onFocus` and `onTouchStart` set to `warmDailyCap`, and `onClick={spaClick(() => onOpenDailyCap(false))}`.
- Final 24: `<a href="/final-24">`, with the same three events set to `warmFinal24`, and `onClick={spaClick(() => onOpenDeepCut(false))}`.
- Keep the `smoothScrollTo` function even though nothing calls it now. Task 2 uses it.

DON'T TOUCH: the two large daily cards, the Daily menu in the top bar, any CSS.

DONE WHEN: one click on each tile opens its game, Ctrl+click opens it in a new tab, and the tiles look the same as before at 1440 and 390 pixels wide.

CHECK: `npm.cmd run build`, then `node scripts/verify-wave1.mjs`, `verify-wave4.mjs` and `verify-night-court.mjs`.

## Task 2: Reorder the page and add jump buttons

GOAL: the page should run from playing, to daily games, to daily progress, to help. People who need help should reach it in one press.

FILES: `src/components/HomeScreen.tsx`, `src/components/HowDraftWorks.tsx`, `src/arena-visuals.css`.

ORDER:
- Move the `<HowDraftWorks ... />` block so it comes right after `{mastery && <MasteryLedgers ... />}` and before the How to Play accordion.
- The page becomes: Today's Dailies banner, draft arena, Daily Games, Mastery, How a draft works, How to Play.

JUMP LINK BY THE FORMATS (`HomeScreen.tsx`, inside `.hd-modes`):
- Change "Pick one to see how it works and start a draft." to "Pick one to start a draft. New here?" followed by `<button type="button" className="hd-jump">` with the text "How a draft works ↓". It calls `smoothScrollTo('how-a-draft-works')`.

BUTTONS IN "HOW A DRAFT WORKS" (`HowDraftWorks.tsx`):
- Give the `<section>` `id="how-a-draft-works"`.
- Wrap the buttons in `<div className="hd-how-actions">`, in this order:
  1. `<a className="eb-btn eb-btn-secondary" href="/how-to-play">Full rules</a>`, using a new prop `onFullRules`. HomeScreen passes `spaClick(onOpenHowToPlay)`.
  2. `<button type="button" className="eb-btn eb-btn-secondary">Choose a format</button>`, using a new prop `onSeeFormats`. HomeScreen passes `() => smoothScrollTo('formats-section')`.
  3. The existing Play vs CPU button, unchanged.
- Update the comment above the component: the buttons are the only controls.

CSS (`arena-visuals.css`). Put these beside the other `.hd-how` rules, BEFORE the phone rules, or they will override the phone layout:

```css
.hd-how { scroll-margin-top: 64px; }
.hd-how-actions { display: flex; gap: 10px; }
.hd-jump { min-height: 44px; margin: -12px 0; color: #F4F6FB; font-weight: 600; text-decoration: underline; text-underline-offset: 4px; cursor: pointer; }
```

In the 719px phone rules, replace `.hd-how .eb-btn { order: 1; margin-top: 20px; }` with:

```css
.hd-how-actions { order: 1; margin-top: 20px; display: grid; grid-template-columns: 1fr 1fr; }
.hd-how-actions .eb-btn { padding: 0 10px; }
.hd-how-actions .eb-btn-primary { grid-column: 1 / -1; grid-row: 1; }
```

DON'T TOUCH: either daily card, the gap between the cards on phones, the arena, `MasteryLedgers.tsx`, and the id `daily-games` (the top bar uses it).

DONE WHEN:
- The order matches the list above at 1440 and 390 wide, with no hard lines between backgrounds.
- "How a draft works ↓" scrolls to that section, "Choose a format" scrolls back up to the 8 formats, and "Full rules" opens `/how-to-play`.
- On phones Play vs CPU is full width, with the other two side by side under it.
- There is no sideways scrolling at 320, 390 or 1440 wide. Daily in the top bar still scrolls to the games.

CHECK: `npm.cmd run build`, then `node scripts/verify-wave1.mjs`, `verify-wave4.mjs` and `verify-night-court.mjs`.

## Task 3: Put Play vs CPU ahead of Quick 1v1

GOAL: the second biggest button leads to "0 opponents waiting", and Open Auction looks chosen before anyone picks it.

FILES: `src/components/HomeScreen.tsx`, `src/arena-visuals.css`.

MAIN BUTTONS:
- The second button (class `hd-home-btn-ink`) becomes "Play vs CPU" and calls `open('cpu')`.
- The text link (class `eb-hero-cpu-link`) becomes "Quick 1v1 →" and calls `setDialog('quick')`.
- Keep the `warmLobby` events on both.

QUICK 1V1 WINDOW:
- Change the Pro line to: `7-man rotation · $24 · ratings hidden · some players from their best or worst seasons · 240 minutes`
- When nobody is waiting for the chosen format and no search is running, show a button under "Find opponent" with class `eb-btn eb-btn-secondary w-full` and the text "Play vs CPU instead". It calls `launch(queueMode, 'cpu')` and is disabled while busy.

8 FORMAT TILES:
- Remove the `previewMode` state, `aria-pressed` and the `is-preview` class. Keep `warmLobby` on hover and focus.
- In `arena-visuals.css`, change the `.eb-fmt.is-preview` rule inside `.hd-modes` to `.eb-fmt:focus-visible`, so the keyboard highlight stays.

DON'T TOUCH: what each format does, the lobby, matchmaking, the "How a draft works" section.

DONE WHEN: no tile is highlighted on load, each tile still opens its window, Play vs CPU opens the CPU window, and the Quick 1v1 window offers the CPU when its queue is empty. At 390 wide all three main actions fit on one row.

CHECK: `npm.cmd run build`, then `node scripts/verify-wave1.mjs`, `verify-wave3.mjs`, `verify-wave4.mjs` and `verify-night-court.mjs`.

## Task 4: Fix the phone top bar

GOAL: on phones the icons are 28 pixels wide and 4 apart, Log in is 28 tall, the logo sits 10 pixels left of the page, and Log in appears late and pushes the icons sideways.

FILES: `src/components/TopBar.tsx`, `src/night-court.css`, `src/arena-visuals.css`.

`TopBar.tsx`:
- Add the class `is-room` to the `<header>` when `room` is set.
- While `authLoading` is true (no room, `onNavigateSolo` present), render a hidden copy of the Log in button to hold its space: a `<span className="eb-login-btn">` with visibility hidden and `aria-hidden="true"`, holding the same icon and text.
- Show the "Daily #N" menu whenever there is no room, even when 25 or more people are online. Show "N online" beside it. Outside a room, hide "N online" below 1200 pixels wide.

CSS, only for `.app-masthead:not(.is-room)`, at 767 pixels and below. Put the new rules after the existing phone rules so they win:
- `.nc-nav-inner` side padding 20px. At 359 and below: 12px, with a 4px gap.
- `.eb-icon-btn` 44x44. `.eb-login-btn` 44 tall, padding `0 12px`, 13px text (at 359 and below: `0 8px`, 12px). `.eb-account-btn` 44x44. `.eb-nav-links` 44 tall.

Other CSS:
- In `arena-visuals.css`, the rule that hides `.eb-daily-pill-wrap` at 379 pixels and below changes to 480. The Daily tab and the banner already lead to the same games.
- On `.eb-login-btn`, remove the blue outer glow and keep the inset highlight.

DON'T TOUCH: the top bar inside a draft room (it has more buttons and no spare space), and the links' order or names.

DONE WHEN: at 390 and 320 wide the logo, both icons and Log in fit on one row with no sideways scrolling. Both icons and Log in are at least 44 tall. At 390 the logo lines up with the banner below it. The icons don't move while the page loads. The top bar inside a draft room looks the same as before at 390 wide.

CHECK: `npm.cmd run build`, then `node scripts/verify-wave1.mjs`, `verify-wave4.mjs` and `verify-night-court.mjs`.

## Task 5: Make the orange buttons readable

GOAL: white on `#FF5A1F` has a contrast of 3.1 to 1. The accessibility minimum is 4.5. White on `#C93D0A` is 5.0, and the draft board already uses that orange.

FILE: `src/arena-visuals.css` only.

CHANGE: add one rule, with background and border color `#C93D0A` (hover `#A93206`), for these when not disabled:
- `.hd-arena .eb-btn-primary`
- `.hd-how .eb-btn-primary`
- `.eb-home .nc-dialog .eb-btn-primary`
- `.eb-home .hd-arena .eb-join-strip-form .eb-join-submit.is-ready`

DON'T TOUCH: the `--accent-court` variables (Final 24 and the draft screens use them), `.eb-btn-primary` itself, the Final 24 card and its "Play Today" button, the gold Dynasty button, and orange used for text, icons or lines.

DONE WHEN: Host a Draft, Play vs CPU under "How a draft works", the main button in each homepage window, and Join with a 4-letter code are all `#C93D0A` with white text. "Play Today" on the Final 24 card, the `/final-24` page and the lobby are unchanged.

CHECK: `npm.cmd run build`, then `node scripts/verify-night-court.mjs`.

## Task 6: Fix joining a room

GOAL: after "Room not found", closing the window leaves the error at the very bottom of the page, and it shows up again inside Host a Draft.

FILES: `src/App.tsx`, `src/components/HomeScreen.tsx`, `src/arena-visuals.css`.

CHANGE:
- Add a required prop `onClearError: () => void` to HomeScreen. In `App.tsx` pass `onClearError={() => setError(null)}`.
- Call `onClearError` when any homepage window opens or closes (`close`, `choose`, `open`, the Quick 1v1 button, and the join window) and when the room code changes or is pasted.
- Remove the error paragraph near the bottom of the page. Show it inside `.eb-join-strip` instead, after the code error, when there is an error, no code error and no open window. Keep `role="alert"`. Errors inside an open window stay where they are.
- In `handleStripJoinSubmit`, when the code is valid and a name is already saved (`name.trim()` is not empty), call `onJoinRoom(parsed.code, displayName)` directly. With no name, open the join window as now.
- In the join bar, make the code box, Join and Same Screen 44 pixels tall.

DON'T TOUCH: how codes are read (`parseRoomCodeInput`), the line that keeps a bad pasted code editable (a test checks it), invite links (`?room=CODE` must still open the join window), and the resume button.

DONE WHEN:
- With no saved name, ZZZZ then Join opens the window. Joining shows "Room not found". After closing, the error is gone from the page and from every other window.
- With a saved name, ZZZZ then Join shows the error inside the join bar with no window.
- A real room code still joins.

CHECK: `npm.cmd run build`, then `node scripts/verify-wave1.mjs`, `verify-wave2.mjs`, `verify-wave4.mjs` and `verify-night-court.mjs`. If `verify-wave2` fails, say at which line, and whether it also fails without your change.

## Task 7: Fix keyboard and screen reader use

GOAL: on phone-width screens the arrow keys can pick a hidden player, closing a window loses your place, and "LeBron James" is the first heading on the page.

FILES: `src/components/HomeArena.tsx`, `src/components/HomeScreen.tsx`, `src/arena-visuals.css`.

`HomeArena.tsx`:
- At 639 pixels wide and below, only the first 12 of the 20 players are visible. Make the arrow keys wrap within the visible number: 12 there, 20 otherwise. Use `window.matchMedia('(max-width: 639px)')`.
- When the screen becomes narrow and the selected player is hidden, select the first player. Remove the listener on unmount.
- Change the player name `<h2>` in `.hd-arena-stats` to `<div className="hd-arena-name">`, keeping its style. In `arena-visuals.css` rename `.hd-arena-stats h2` to `.hd-arena-name`, including the phone rule.

`HomeScreen.tsx` (`EditorialDialog` only):
- Remember `document.activeElement` before `showModal()`. When the window goes away, call `focus({ preventScroll: true })` on it.

DON'T TOUCH: how the arena looks, the players, the confetti.

DONE WHEN: at 390 wide, selecting K. Durant and pressing Right goes to L. James. At 1440 it goes to A. Iverson. Closing any homepage window with Escape puts focus back on the button that opened it. The first heading on the page is "THE $20 NBA DRAFT". The arena looks the same as before at both sizes.

CHECK: `npm.cmd run build`, then `node scripts/verify-wave4.mjs` and `verify-night-court.mjs`.

## Task 8: Small text, tap sizes and wording

FILES: `src/components/HomeScreen.tsx`, `src/components/LegalFooter.tsx`, `src/home-overhaul.css`, `src/night-court.css`, `src/arena-visuals.css`.

TEXT SIZE, $15 Dynasty card only: make `.hd-rafters-eyebrow`, `.hd-dynasty-rule-kicker`, `.hd-dynasty-rule-cap` and `.hd-dynasty-step-lbl` 11px. They are 9.5 to 10.5 now.

TAP SIZE, at least 44 pixels tall:
- `.eb-link-quiet` and `.eb-lb-link` inside `.hd-dynasty-card` only
- `.eb-foot-links a`
- `.nc-icon`, 44 wide as well
- the phone rows of `.hd-arena-board` (`grid-auto-rows` is 42px)

WORDING:
- Add the `plain` prop to the `MasteryCallout` on the $15 Dynasty card, so "1 of 25 left to clear" becomes "Not cleared yet, 25 to go". Leave the one on the Final 24 card.
- On phones, show "New games at midnight ET" beside Daily Games: `.hd-daily-sec-head .eb-sec-meta { display: inline; }`, placed so it beats the phone rule that hides `.eb-sec-meta`.
- In the main paragraph, replace "then sim a Best-of-7 scored on team fit, spacing, and synergy." with "then watch your team play a best-of-7." Keep the LeBron line.
- In the privacy policy, remove only the words about Photos mode: "; external player photos only load if you explicitly cycle the top-bar toggle to Photos mode". Set the "Updated" date to today.

DON'T TOUCH: `MasteryLedgers.tsx`, and all other legal text.

DONE WHEN: the $15 Dynasty card has no text under 11px, the listed controls measure 44 or more, the card still fits at 320 wide, and the two daily cards are still the same height at 1440.

CHECK: `npm.cmd run build`, then the full `npm.cmd test`. Compare any failure with the same script on `origin/claude/project-thread-hfplyq` before calling it new.
