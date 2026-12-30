# HoopDuel — Project Status & Continuity Snapshot

- **Last updated:** 2026-12-31 (Asia/Singapore)
- **Latest verified code commit:** `e2afa4bf` (8 live QA fixes) + Wave 1 UX Audit & Typography Pass pending push on `jaderjy/court-call-nba-draft` `main`
- **Live URL:** https://hoopduel-485273708777.us-central1.run.app (Google Cloud Run `us-central1`, `max-instances = 1`)
- **Database:** Neon Postgres (`DATABASE_URL`, `leaderboardStorage: "postgres"`)
- **Source of truth:** Read this file at the start of every new conversation. Keep **Shipped & Live**, **Pending Roadmap**, and **Discussed / Open Decisions** strictly separated.

---

## 1. Shipped & Live Right Now

### Visual & UX Overhaul (Phase A1 + Live Follow-ups)
- **Draft-first homepage (`src/components/HomeScreen.tsx`):** Hero + interactive `2012–13 LeBron James` auction card (`YOUR BUDGET $20`, `SPOTS LEFT 5`, `MAX BID $16 ($1 reserve)`, `Current bid $10`, `Bid $11` / `Pass`, `26.8 PPG · 8.0 RPG · 7.3 APG`, emphasizes team fit & synergy; no redundant `Sample Lot` / `preview` label) → `8 Draft Formats` grid directly below using duotone icons → 2-column `Daily Games / #N · New games at midnight ET` row (`$15 Dynasty` + `Shotclock`).
- **Navigation (`src/components/TopBar.tsx`, `src/night-court.css`):** `Play` tab split into scroll-synced **`Draft`** and **`Daily`** tabs (both on `/`, smooth scrolling to draft and daily sections with `scroll-margin-top: 76px`); single right-hand `Daily #N` pill (duplicate Hero Daily pill reverted); simplified Art ↔ Jerseys toggle.
- **Player art (`src/components/PlayerCaricature.tsx`, `src/components/PlayerCard.tsx`, `src/utils/avatarPrefs.ts`):** All `cdn.nba.com` headshot hotlinks and `SILHOUETTE_NBA_IDS` removed; `AvatarMode` restricted to `'caricatures' | 'jerseys'`; `hd_avatar_mode_v2` defaults every browser to warm-paper `#F4F2EC` editorial ink caricatures (Set 2 JPGs + deterministic synthesized `#F4F2EC` SVG fallback; zero dark initials circles). Toggling Art ↔ Jerseys updates the homepage LeBron card immediately.
- **Draft lobby (`src/components/LobbyScreen.tsx`, `src/components/GuidePages.tsx`):** All 11 real Advanced Rules preserved and open by default (`useState(true)`); section numbering fixed (`1. / 2. / 3.`); `"Ball Knower"` / `"Pure Ball Knowledge"` renamed to **`Pro`** / **`Pro Mode`** (internal keys untouched).
- **Live auction desk (`src/components/AuctionStage.tsx`):** `YOUR BUDGET` (never `"YOUR CAP"`), `Bid to Take` / `Force on Opponent` tabs (`aria-pressed`), target row shown even for 1 opponent, editable `$` stepper, `+$2 / +$5 / Max ($X)` chips, two-line live consequence math (`getForceBailoutCost`), crimson `#DC2626` Force CTA.
- **WCAG AA contrast (`src/night-court.css`, `DESIGN.md`):** Dark `--text-tertiary` `#8993A4` (`5.12:1` on `#1E222E`); Light `--accent-court` `#C4420B` (`5.08:1` on `#FFFFFF`), `--accent-court-hi` `#A33407`, `--text-tertiary` `#5B6472`. Self-hosted `Barlow Condensed`, `Inter`, and `IBM Plex Mono` preserved with full Dark + Light parity.

### `$15 Dynasty` v3 (LIVE — Unified Kernel in Phase C)
- `G/G/F/F/FLEX` 5×5 daily & random cap draft (`$15` Act I → Act II endless defense with `$20` soft cap ceiling), hidden OVRs, 25 house rules (`server/dynastyVariety.js`), 15 board layouts, Head Coach / System cards, 6th Man, Hand Him the Keys, Post-G2 Pivot (`src/components/dynasty/DynastyPostG2.tsx`), and 30-day archive already live.
- **Unified possession kernel (`shared/dynastyV3Engine.js` → `shared/possessionKernel.js` + `shared/simProfiles.js`):** Chapter-aware BRef profile adapter preserving season-specific overrides (`FT%`, `3P%`, `3PA`, `usage`, pre-prime → prime caliber shift), 4-rest-stint 48-min rotation (`38.1–38.2 MIN` stars, positive replacement bench PPG), optional tactical hooks (`tovDelta`, `zoneBias`, `orbDelta`, `shooterLogitDelta`, `hackCheck`, `onShotOutcome`), and all 6 Finals Wrinkles (`press`, `drop`, `box-one`, `small`, `hack`, `crowd`).
- **Modern scoring band & verified 10,000-seed soak (`scripts/soak-dynasty-v3.mjs`, `B_SOFT_20`, `343.3s`):** `111.4 PPG` (`46.8% FG`, `34.3%–36.1% 3PT`, `76.5% FT`, fixing the prior `80s` depression); Naive **`7.4%`**, Smart **`31.9%`**, Elite **`56.5%`**, `R7` **`15.8%`**, `R14+` **`0.0%`**, `sixthDelta` **`+20.4pp`**, `keysClear` **`85.2%`**, `HOT` momentum **`88.9%` vs `65.8%`**.
- **Rule honesty & coaching visibility:** Updated honest literal descriptions for 11 House Rules (`R05, R06, R07, R08, R09, R15, R18, R19, R21, R22, R24`) and 5 Coach/System/Coverage cards. Opponent 5-man lineup visible on all drafting & coaching screens (`DynastyDraftBoard`, `DynastyPreTip`, `DynastyPostG2`, `DynastyLockerRoom`) with inline cap-hold clarity.

### Live 1v1–6P Draft Showdowns (LIVE — Unified Kernel in Phase C)
- **Possession-driven simulation (`shared/gameEngine.js` → `shared/possessionKernel.js` + `shared/simProfiles.js`):** Replaced legacy aggregate score-then-box-score generation with a minute-proportional stint scheduler (`EXACT 240` reg / `265` OT min, `0m => 0pts`, emergency replacement rows for `<5`-healthy 5-man injury edge cases, Closing 5 final 5 min of Q4 + OT) and single authoritative event stream reconciling final scores, box scores, and `plays[]` **1-to-1 across every stat column (`PTS/REB/AST/STL/BLK/FGM/FGA/3PM/3PA`)**.
- **Verified (`scripts/verify-phase-c.mjs`, `npm.cmd run test:engine`, `verify-remediation.mjs`, `verify-release.mjs`):** `113.6 PPG` across 5/7/8/10-man rosters, all 5 gameplans, season variant differentiation, `24/24` engine + Socket.IO suites, `10,000` remediation games (`172` OT, zero clock/score/workload/MVP discrepancies), and `160` release series (`close: 78`, `blowout: 198`, `overtime: 20`, `sweep: 25`, `seven: 31`).

### `Final 24` (`/final-24`, Replaces Shotclock)
- **Offline BRef profile compiler (`scripts/build-player-profiles.mjs` → `shared/simProfiles.js` + `.d.ts`):** Compiled `1,207` real Basketball-Reference profiles (`358/362` curated = `98.9%`, plus `849` rotation players) and `10` era-relative historical defense summaries from public CSV tables, preserving `null` for unrecorded pre-1980 3PT / pre-1978 TOV / pre-1974 STL-BLK-ORB-DRB stats.
- **Unified possession kernel (`shared/possessionKernel.js` + `.d.ts`):** Deterministic `sfc32` PRNG, log-odds shooting, single softmax shot-zone draw, zero-centered defense, Initiation → Creation → Finishing, portability Usage Clash + usage-efficiency curve, piecewise nonlinear spacing/gravity cliff + off-ball helper model, coherent shot/block/foul/and-one partition, final-FT-only live rebounds, multi-ORB continuations, all 5 flaw hooks, and `Drop` / `Switch` / `Blitz` coverages. Calibrated via `scripts/calibrate-kernel.mjs` (`1,000` modern games in `~3.1s`, `111.1 PPG`, `99.2` pace, `66.2%` rim, `42.8%` mid, `38.6%` 3PT, `78.5%` FT, `11.4%` TOV%, `23.2%` ORB%, `6.6` replacement bench PPG, all 7 sensitivity tests passing).
- **Game engine & persistence (`shared/final24Engine.js`, `server/final24Attempt.js`, `server/leaderboardStore.js`, `server/index.js`):** Default `Down 1 · 24.0s` (`Goal: ≥ 50%`), `2 Locked + Recall 3` on flexible `G/G/F/F/FLEX`, balanced `G+F`/`G+C`/`F+C` locked pairs (tier weights + flaw pairing/stacking bans, `1-strength · 1-primary-flaw`), blind name-only autocomplete (`{ id, displayName }` only), 120-perm order-invariant 5-man role auto-assign, 100-trial CRN+stratified+conditional-expectation+continuation-value evaluator (`0.83ms` avg), exact multiplicative underdog scoring (`winProb * (1 + 0.4 * avgUnderdog / 100)`), 3 tries/day with server-persisted `Bank` vs inline 2-tap `Forfeit & Replay` (permanent discard + blocked trio IDs), dedicated `final24_leaderboard_entries` with strict status-first sort (`CLEARED` above `SHORT`, then `score`, then `winProb`), and `/shotclock` + `/deep-cut` 302 redirects to `/final-24`.
- **UI (`src/components/Final24Game.tsx`, `src/components/Final24CourtSim.tsx`, `src/utils/final24Card.ts`):** True-scale `500×350` open-bottom 5v5 half-court sim cutting full-width to existing `ShotclockBackboard.tsx` for the final `2.5s`, Editorial Broadcast dark/light parity, `Copy` + PNG `Download` Share Card (no raw text box, no `/ 100`). Legacy `DeepCutGame.tsx`, `DeepCutDuelStage.tsx`, `hd_deepcut_*` keys, and Postgres tables remain intact.

### Already-Shipped Bug Fixes (Do Not Redo)
- Phase A2/A3 fixes: ranked Shotclock buzzer/7th-round edge case, undrafted player bug, Duel tiebreaker, Dynasty DB clamp, share links, Privacy Policy, and the 4 `shared/dynastyV3Engine.js` P0 simulation bugs.
- **Wave 1 UX Audit v2 (P0s 01–04, 33 + P1s 05, 07, 42, 43, 48, 49) & Site-Wide Typography Pass:**
  - `#33` Dynasty Short Rotation (`DailyCapGame.tsx`, `DynastyDraftBoard.tsx`): single `effectiveSixth` source of truth, authoritative attempt reconciliation, auto-clears `addingSixth`, `"Short Rotation removed {name}. ${cash} left."` status note.
  - `#01`/`#02` Final 24 (`Final24Game.tsx`, `App.tsx`): isolated Daily vs Free Play transient state + `?mode=practice` URL/history sync, `AbortController` + generation guards, safe JSON parsing + `catch` + read-only `reconcileDailyAttempt` on Bank/Forfeit/Run Play, visible `role="alert"` banner inside pending-decision panel.
  - `#05`/`#07` Final 24 (`shared/final24Engine.js`, `Final24Game.tsx`, `night-court.css`): Unicode NFD diacritic/punctuation blind search (`Luka Doncic` → `Luka Dončić`, `Nikola Jokic` → `Nikola Jokić`), accessible ARIA combobox (ArrowDown/ArrowUp/Enter/Escape, unique exact normalized match), zero nested interactive controls with sibling `44×44` remove button, numbered slot labels (`Guard 1/2`, `Forward 1/2`, `Flex`), `"Selected · Change"` copy.
  - `#03` Streamer Mode privacy (`App.tsx`, `TopBar.tsx`, `LobbyScreen.tsx`, `HomeScreen.tsx`, `copyText.ts`): removed raw room codes from disconnect/reconnecting UI, masked resume link & match toast, suppressed raw URL fallback dialog when Streamer Mode is active.
  - `#04`/`#42`/`#43` Multiplayer safety (`shared/keyboardGuards.js`, `AuctionStage.tsx`, `RevealCeremony.tsx`, `ShowdownScreen.tsx`, `DeepCutDuelStage.tsx`): global shortcut guards (modifiers, repeat, composing, open dialogs, interactive targets, turn/pause state); host-only Grand Reveal controls/autoplay/keys with guest waiting status; `clockPaused` render & dispatch guards across Salary Cap, Snake, Team Spin, Draft Class, Auction, Sealed Bid, and Shotclock Duel.
  - `#48`/`#49` Home join & nav (`shared/roomCode.js`, `HomeScreen.tsx`, `shared/navScroll.js`, `TopBar.tsx`): 4-character room code + HoopDuel invite URL paste/validation without truncation; reachable clamped Daily nav scroll trigger honoring `prefers-reduced-motion` + `aria-current="location"|"page"`.
  - **Typography & Spacing Pass (`src/index.css`, `src/night-court.css`, `src/dynasty-v22.css`, TSX):** positive `Barlow Condensed` tracking (`0.01em`/`0.02em`), lifted sub-1.0 display line-heights (`1.02–1.12`), removed cramped mono score negative tracking, increased heading→subtitle gaps (`mt-2`/`mt-2.5`/`0.45rem`), replaced all 22 synthetic `font-mono-num font-extrabold` pairs with `font-semibold`.

---

## 2. Pending Roadmap (Not Yet Started)

- **UX Audit Waves 2–4 (deferred):** Dynasty Post-G2 layout overhaul, Final 24 mobile fold redesign, and blanket copy rewrites.
- **Phase 1 monetization / Pro boundary** (awaiting owner go-ahead; see Section 3 below) or new content packs (e.g., 30–50+ additional `Final 24` scenarios).

---

## 3. Discussed Strategy & Open Decisions (Not Yet Built)

### Monetization, Pro Boundary & Trust Strategy (discussed 2026-12-30; NOT implemented)
- **Cold-start rule:** Stay 100% free during early/zero-traffic phase. **No** live ads, **no** forced login wall, and **no** active Stripe charges yet.
- **Sequencing:** Ship **Phase B (`Final 24`)** *before* implementing Phase 1 painted-door Pro badges/waitlist so `Shotclock` isn't half-retired prematurely.
- **Pricing:** One-time, no-subscription unlock. Owner considers `$9.99` list too steep for a web game; current preferred direction is an honest flat **`$4.99` one-time** (or **`$3.99` early / `$5.99` standard**). Avoid `$1.99–$2.99` because Stripe Singapore international USD card fees (`3.9% + $0.50`, `+2%` FX if applicable) and the non-refundable `SGD 15.00` (~`US$11.50`) dispute fee crush sub-`$4` margins.
- **Hard Pro boundaries:**
  - Never gate incoming friend links (challenge links or joining any Live Draft lobby).
  - Never re-gate already-free features (Lobby budget/timer/series sliders, existing 30-day `$15 Dynasty` archive, all 8 standard Live Draft formats).
  - No pay-to-win (no hidden-OVR peeks, extra budget, or extra daily tries).
  - No player-likeness/caricature portrait packs — sell **software utilities only** (archives, sandboxes, diagnostics, commissioner tools, ad-free later).
  - Keep painted-door badges minimal (~3 spots max) and never promise unbuilt perks in modal copy.
- **Future Phase 2 payment rail (behind `PRO_CHECKOUT_ENABLED=false` when scaffolded):** Stripe Singapore USD (Google Pay, Apple Pay, PayNow for SG). Do **not** use Lemon Squeezy (sunsetting March 31, 2027). Use Neon Postgres entitlement storage + magic-link restore + `support@hoopduel.app`.
- **Open owner decisions before Phase 1 monetization:**
  1. `$15 Dynasty` Free Play: unlimited & free forever (Option A, recommended) vs. capped at 1–2/day (Option B).
  2. Final painted-door price label (`$4.99` flat vs. `$3.99` early / `$5.99` standard).
  3. Pre-seeding 30–50+ `Final 24` scenarios before ever turning checkout on.
- **Audit notes on existing pages:** `/about`, `/contact`, `/privacy`, `/terms`, `/how-to-play`, `LegalFooter.tsx`, and `playMetrics.ts` already exist — extend rather than duplicate them during Phase 1 monetization.

### IP & Content Guardrails
- Public factual player names/stats, original SVG jerseys, and `#F4F2EC` editorial ink caricatures only.
- Zero NBA/team logos, zero `cdn.nba.com` or scraped player photos, zero gambling/sportsbook/DFS links or phrasing.
- Never generate new player portraits during coding sessions (future portraits are produced separately via Nano Banana).

---

## 4. Recent Shipped Commits

| Commit | Summary |
| --- | --- |
| *(pending)* | **Wave 1 UX Audit (P0s 01–04, 33 + P1s 05, 07, 42, 43, 48, 49) & Site-Wide Typography Pass:** Added `shared/keyboardGuards.js`, `shared/roomCode.js`, `shared/navScroll.js` (+ `.d.ts`) and `scripts/verify-wave1.mjs`; fixed Dynasty Short Rotation soft-lock, Final 24 mode isolation/reconciliation/diacritic combobox/sibling keyboard remove, Streamer Mode code masking, global shortcut guards, host-only Grand Reveal, paused room guards, 4-char paste/URL validation, clamped Daily nav `aria-current`, Barlow Condensed tracking/line-height/spacing, and all 22 mono faux-bold weights. |
| `e2afa4bf` | **8 Live QA Fixes:** Fixed Final 24 search icon overlap, full position labels (`Guard` / `Forward` / `Flex (any position)`), immediate partial-pick star-cap/theme rejection with Shotclock-style red shake; changed `"Draft YYYY"` → `"Drafted YYYY"` / `"Undrafted (YYYY)"`; fixed Dark Mode `AutoSetMenu` & final scoreboard contrast (`123`/`118`/`GAME N · OT`); added `Auto-Set` inline confirmation badge; fixed `optimizeRosterPositions` positional-distance + height alignment (no `6'1"` PG at `C`) + stronger extreme-OOP & No-Big interior collapse physics; restricted Draft Class Auction to full classes (`>= 5` players in `all-time`); fixed spinning class/team card proportions. |
| `24914ece` | **Phase C — Full Engine Unification:** Migrated `$15 Dynasty` v3 (`shared/dynastyV3Engine.js`) and Live Draft Showdowns (`shared/gameEngine.js`) onto `shared/possessionKernel.js` + `shared/simProfiles.js` with optional tactical hooks, exact 240/265-min stint scheduling, 1-to-1 PBP === box-score reconciliation, hot-path `assignMatchups`/`WeakMap` speedups, and `scripts/verify-phase-c.mjs`. Verified `10,000`-seed Dynasty soak (`B_SOFT_20`: Naive `7.4%`, Smart `31.9%`, Elite `56.5%`, `R14+` `0.0%`, `111.4 PPG`), `10,000`-game remediation (`0` discrepancies), `24/24` engine suites, and `160`-series release highlights. |
| `fe463a3c` | **Phase B — Shared Possession Kernel, BRef Profiles & `Final 24`:** Compiled `1,207` BRef profiles (`shared/simProfiles.js`), built `shared/possessionKernel.js` (`111.1 PPG` calibrated), shipped `Final 24` (`/final-24`) replacing Shotclock in nav/home/rankings/sitemap with `/shotclock` & `/deep-cut` 302 redirects and strict status-first Postgres leaderboard. |
| `79a7b3f6` | Reverted duplicate Hero Daily pill; split `Play` nav tab into scroll-synced `Draft` / `Daily` tabs (Cloud Run check `success`, `GET /` 200, `GET /api/health` postgres ok). |
| `6c9c7095` | Bumped `AVATAR_KEY` to `hd_avatar_mode_v2` so all browsers default cleanly to caricatures. |
| `0914a31e` | Earlier Hero Daily jump pill experiment (reverted in `79a7b3f6`). |
| `dc0a0dbb` | Removed all `cdn.nba.com` headshot hotlinks and `SILHOUETTE_NBA_IDS`; restricted `AvatarMode` to `'caricatures' | 'jerseys'`; switched Hero LeBron card to `<PlayerAvatar />`. |
| `e2243fdc` | Rebalanced `.eb-hero` grid to remove middle dead space, scaled up LeBron auction card, emphasized team fit & synergy. |
| `86ad8945` | Removed redundant `Sample Lot` / `Opening lot · preview` header row on homepage Hero card. |
| `946e1e97` | **Phase A1 full ship (19 files):** WCAG AA contrast tokens, `#F4F2EC` SVG caricature fallback, draft-first homepage, Lobby `Advanced Rules` open + `Pro` rename, Auction Desk `YOUR BUDGET`/force math, Dynasty honesty copy (11 rules + 5 cards), all 6 Finals Wrinkles wired into engine, opponent 5-man lineup on `DynastyPostG2`, cap-hold clarity. |
