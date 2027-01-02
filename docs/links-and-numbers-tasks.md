# Link pictures, room invites and player numbers (January 2027)

Planned by Claude, built by Antigravity, then checked and released by Claude. The owner approved these three tasks on 2027-01-02. Follow "Saving Work" in `AGENTS.md`.

- Do the tasks in order, in one conversation, without a swarm. They edit the same files.
- Use one branch, `batch/links-and-numbers`, started from `origin/claude/project-thread-hfplyq`. Make one commit per task and push only that branch.
- Change only the lines a task needs, and don't reformat files. `server/index.js` and `server/leaderboardStore.js` are also used by Final 24 work.
- Don't touch any Final 24 file, rule or wording, including the Final 24 text inside the link pictures.
- No new packages. Delete `server/data` after local runs.
- Never put the owner's email, user id or any other personal detail in the code, tests or commits. The repository is public.

## Task 1: Stop link pictures being cut off

GOAL: pictures shown when someone shares a link lose their right edge and footer. The 36px padding is added outside the 1200x630 frame.

FILE: `server/ogRenderer.js` only.

CHANGE (Claude tried these values and they work):
- In `frameShell`, add `boxSizing: 'border-box'` to the outer div, next to `padding: '36px'`.
- Add `flexShrink: 0` to the 8px accent bar, the header row and the footer row, so tall cards can't squash them.
- Change the main body padding from `32px 46px` to `20px 46px`.
- In `renderChallengeOgPng`, make the title `92px` for names up to 10 characters, `64px` for 11 to 16, and `48px` above that.

DON'T TOUCH: colors, wording, the cache, `buildOgPosterSvg` in `server/index.js`.

DONE WHEN: you have saved and looked at a 1200x630 picture of each type: default, room, `view=final-24`, `view=daily`, compare (both games), challenge, match, and GM. In every one, all four rounded corners, the accent bar and the whole footer are visible, with an even margin. Also check a challenge from a sender named `WWWWWWWWWWWWWWWWWWWW`. Don't commit the pictures.

CHECK: `npm.cmd run build`, then `node scripts/verify-stage2-identity.mjs` and `verify-stage3-challenges.mjs`.

## Task 2: Show the host's name on room invites

GOAL: an invite link says "Join a HoopDuel 1v1 NBA Draft Room". It should say whose draft it is, like "Join Sam's draft".

FILES: `server/index.js`, `server/seoPrerender.js`, `server/ogRenderer.js`, and a new `scripts/verify-room-invites.mjs`.

HOST NAME (`server/index.js`): add one helper, `getRoomHostName(roomCode)`.
- Find the room with `roomManager.getRoom(roomCode)`. Return `null` unless it exists and `playStyle` is `online`.
- The host is the manager whose `socketId` equals `room.hostSocketId`, and who isn't a bot.
- Collapse spaces and line breaks, trim, and cut to 20 characters. Return `null` for an empty name or for `Guest`, `Host`, `Hooper` or `Manager` in any case.

PAGE TEXT (`getRouteSeoData`, the `roomCode` branch): take a new `roomHostName = null` option, passed from the page handler in `server/index.js`.
- With a name: title `Join Sam's draft | HoopDuel`, description `Sam is hosting a live NBA draft on HoopDuel. Join free in your browser.`, and the heading `Join Sam's draft`.
- Without one, keep today's wording exactly.
- Use `escapeHtml` for the heading, which is raw HTML. Title and description are already escaped by `injectSeoIntoHtml`, so don't escape them twice.
- Keep `noindex, follow` and the canonical address.

PICTURE:
- `/api/og/default.png?room=CODE` looks up the host itself with the same helper. Never take a name from the address, or anyone could put words in the picture.
- Pass it to `renderDefaultOgPng` as `hostName`. With a name the title is `JOIN SAM'S DRAFT`; without one it stays `JOIN DRAFT ROOM CODE`. Keep the `ROOM CODE` badge.
- Title size: keep today's sizes up to 28 characters, `64px` for 29 to 32, and `48px` above that.
- Room codes get reused, so put the host name in the cache key. In the picture address, add `&v=` and the first 8 characters of a SHA-256 of the host name, so chat apps fetch a new picture for a new host. The server ignores `v`. Leave `v` out when there is no name.

DON'T TOUCH: joining a room, room codes, `og.svg`, challenge and match links.

DONE WHEN:
- A room hosted by Sam shows the name in the page title, description, heading and picture.
- A room that is gone, a same-screen room and a host called Guest show today's wording.
- If the host leaves and someone else becomes host, the next request shows the new name.
- A host named `<b>"A&B"</b>` appears as plain text with no working HTML.
- A 20-letter name of W's fits in the picture with the footer fully visible.

CHECK: the new script starts a server on a free port below 32768, makes rooms over Socket.IO, and tests the points above except the picture's look. Copy the setup of an existing script. Then `npm.cmd run build`, `node scripts/verify-room-invites.mjs`, `verify-stage2-identity.mjs` and `verify-night-court.mjs`.

## Task 3: A private page with player numbers

GOAL: the owner can see how many players are new, how many come back, and which posts bring them. Nobody else can.

FILES: `server/leaderboardStore.js`, `server/roomManager.js`, `server/index.js`, `server/seoPrerender.js`, `src/App.tsx`, `src/components/LegalFooter.tsx`, new `src/components/OwnerNumbersPage.tsx`, new `src/utils/visitSource.ts`, new `scripts/verify-owner-numbers.mjs`, and `scripts/verify-storage-remediation.mjs`.

WHO CAN SEE IT
- New setting `OWNER_USER_IDS`: account ids separated by commas. Empty or missing means nobody.
- `GET /api/owner/numbers` uses `auth.attachAuthUser`. Unless `req.authUser.id` is in the list, answer exactly like an unknown address: status 404 and `{ ok: false }`. Always send `Cache-Control: no-store`.
- Check ids only, never emails. New accounts here don't have to confirm their email, so an email proves nothing.
- Page address `/owner/numbers`. For everyone else it shows the normal "page not found" screen. In `getRouteSeoData` give it `noindex, nofollow` and the same title and text as an unknown page. Don't link to it or add it to the sitemap or `robots.txt`.

SAVED DATA (add both to the Postgres tables and to the local file version, like the tables around them)
- `player_sources`: `client_id` primary key, `source`, `date_key`, `created_at`.
- `live_drafts`: `match_id` primary key, `date_key`, `people`, `started_at`, `finished_at` (empty until finished).
- In `deleteProfile`, delete `player_sources` rows for that account's linked browsers, before the links go. Do it in both versions.

DRAFTS STARTED AND FINISHED
- In `roomManager.js`, add an optional `onDraftStart` callback beside `onDraftComplete`. Call it at the end of `startDraft`, once the draft has really started, for `online` rooms with 2 or more connected people (not bots).
- Mark the same `room.matchId` finished where `onDraftComplete` is called. A finish with no saved start is ignored.
- A failed save must never stop or slow a draft. Catch errors, like the code beside it.

WHERE PLAYERS CAME FROM
- `visitSource.ts` reads `?from=` once when the site loads. Allow only `a-z`, `0-9` and `-`, up to 24 characters, in lower case. Ignore anything else. Then remove only `from` from the address with `history.replaceState`, keeping `room`, other values and the `#` part.
- Once `authLoading` is false, wait 2 seconds and send `POST /api/visit-source` with `{ source }`, once. This lets the guest cookie settle first. Ignore errors.
- The server checks the format again and limits requests per address like `checkCompareRateLimit`, with its own map. It uses `req.guestClientId`, never an id from the request body.
- Save it only when this browser has no saved source, no `user_daily_activity` row and no linked account. The first source stays.

COUNTING: add `getOwnerNumbers({ todayDate })` to the store. All days are US Eastern.
- A player counts once per day they finished a game, from `user_daily_activity`. This misses people who leave before finishing one, and the page says so.
- One person is one account or one guest browser. Guest rows stay after a guest signs up, so match a `g:` row to its account through `user_client_links` before counting.
- **New players:** people whose first day ever is that day.
- **Back the next day:** share of that day's new players who also played on the following day. Show it only when that following day is over.
- **Back within 7 days:** share who played on any of the next 7 days. Show it only when all 7 are over.
- **Players per game:** Final 24, $15 Dynasty and live drafts, per day.
- **Drafts with 2+ people:** started and finished per day, by start day, from `live_drafts`. Include Quick 1v1.
- **Sources:** for each tag, browsers that arrived, how many finished a game, and how many came back on a later day.
- Return totals only. No names, ids, room codes or match ids.

PAGE (`OwnerNumbersPage.tsx`, loaded with `lazy`)
- Title "Player numbers". At the top, four figures for the last 7 full days: new players, back the next day, back within 7 days (from the newest 7 days that have a full result), and drafts finished out of started.
- Then one table for the last 30 days, newest first, and one for sources. Mark today "so far".
- Show percentages with their counts, such as `40% (4 of 10)`, and `–` when there's no result yet or nobody new.
- One line under the title: "Counts people who finished a game. Draft and source counts start on [first saved day]."
- Dark only, using the site's fonts and spacing in `DESIGN.md`. No charts. On phones the tables scroll inside their own box, and the page doesn't scroll sideways at 320 wide.

PRIVACY PAGE (`LegalFooter.tsx`, section 2), add: "We count which days a browser or account finishes a game, when online drafts start and finish, and, if you arrive through a link with a label such as ?from=reddit, that label. We use these as totals to see how many players come back." Set the privacy date to today.

DON'T TOUCH: streaks, leaderboards, `recordDailyActivity`, sign-in, the opt-in play counts (`playMetrics`), and existing tables.

DONE WHEN:
- With `OWNER_USER_IDS` empty, for a guest, and for a signed-in account not in the list, the numbers answer is a 404 and the page looks like any missing page.
- A guest who plays Monday, signs up and plays Tuesday is one new player who came back.
- Results for days that aren't over show `–`, not 0%.
- A 2-person online draft is counted as started, then finished. A CPU or same-screen draft isn't counted.
- `/?from=webgames&room=ABCD` keeps `room` and drops `from`. An existing player who opens a tagged link isn't counted under it.
- The saved source belongs to the same guest id as the browser's cookie 5 seconds later.

CHECK:
- `scripts/verify-owner-numbers.mjs` tests access, the counting and the sources. Use `AUTH_TEST_MODE=1` like `verify-auth.mjs`, the local file version, and fixed dates passed to `getOwnerNumbers`.
- Add the same counting cases to `verify-storage-remediation.mjs` for Postgres. It needs a Postgres test database, so if you don't have one, say it wasn't run. Claude will run it.
- Then `npm.cmd run build` and the full `npm.cmd test`. Compare any failure with the same script on `origin/claude/project-thread-hfplyq` before calling it new.

## Finish

Report the branch, the files changed, each check's result, and anything you noticed but left alone.
