# HoopDuel — Project Status & Continuity Snapshot

- **Last updated:** 2026-12-30 (Asia/Singapore)
- **Latest verified code commit:** `79a7b3f6` on `jaderjy/court-call-nba-draft` `main`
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

### `$15 Dynasty` v3 (LIVE)
- `G/G/F/F/FLEX` 5×5 daily & random cap draft (`$15` Act I → Act II endless defense with `$20` soft cap ceiling), hidden OVRs, 25 house rules (`server/dynastyVariety.js`), 15 board layouts, Head Coach / System cards, 6th Man, Hand Him the Keys, Post-G2 Pivot (`src/components/dynasty/DynastyPostG2.tsx`), and 30-day archive already live.
- **Rule honesty & Finals Wrinkles:** All 6 `FINALS_SIGNATURES` (`press`, `drop`, `box-one`, `small`, `hack`, `crowd`) wired via `bossCfg.signatureId` into `server/dynastyRun30.js` + `shared/dynastyV3Engine.js`. Updated honest literal descriptions for 11 House Rules (`R05, R06, R07, R08, R09, R15, R18, R19, R21, R22, R24`) and 5 Coach/System/Coverage cards (`Spurs Motion`, `Short Rotation`, `7 Seconds or Less`, `Pace & Space`, `BLITZ`).
- **Coaching visibility & cap clarity:** Opponent 5-man lineup visible on **all** drafting & coaching screens (`DynastyDraftBoard`, `DynastyPreTip`, `DynastyPostG2` including Games 1–2 PPG / `HOT`/`COLD` / wear badges, `DynastyLockerRoom`) with zero invented team names. Added inline cap-hold clarity (`Cap holds at $X · Run It Back` / `Cap at $X max`).
- **Verified soak balance (`scripts/soak-dynasty-v3.mjs`, `B_SOFT_20`):** Naive `5.9%`, Smart `30.1%`, Elite `53.2%`, `R14+` `0.0%`.

### `Shotclock` (`/shotclock`, alias `/deep-cut`) & `Shotclock Duel` (LIVE — frozen pending Phase B replacement)
- Still live as the 2nd daily game and multiplayer duel mode. Do **not** redesign Shotclock's entry UI or expand its prompt bank — Phase B replaces Shotclock with `Final 24`.

### Already-Shipped Bug Fixes (Do Not Redo)
- Phase A2/A3 fixes: ranked Shotclock buzzer/7th-round edge case, undrafted player bug, Duel tiebreaker, Dynasty DB clamp, share links, Privacy Policy, and the 4 `shared/dynastyV3Engine.js` P0 simulation bugs.

---

## 2. Pending Roadmap (Not Yet Started)

### Phase B — Offline BRef Profile Compiler + Shared Possession Kernel + `Final 24`
- **Reference spec:** `docs/simulation-engine-research.md` (Sections 2–16, Phases 2–5).
- Build offline Basketball Reference per-100 / shot-zone / relative-efficiency profile compiler and minimal compiled runtime profiles.
- Build unified possession kernel (Four Factors in log-odds space, usage/portability curves, nonlinear spacing cliffs, helper modeling, Drop/Switch/Blitz coverages).
- Build **`Final 24`** (replacing Shotclock as the quick daily game): daily 24-second clutch puzzle (midnight ET reset), 3 tries, locked player pair + late-game context, `G/G/F/F/FLEX` closing lineup with unlabeled autocomplete, 1 of 3 final plays (*Flare Screen 3*, *PnR Attack*, *ISO Clear-Out*), deterministic single-possession simulation scored by win probability, daily leaderboard, local streak, spoiler-free share card, and challenge links.

### Phase C — Full Engine Unification (After Phase B)
- Unify `$15 Dynasty` (fixing current 1980s scoring depression while holding `scripts/soak-dynasty-v3.mjs` target bands) and `Live Drafts` (`shared/gameEngine.js`) onto the shared possession kernel (`docs/simulation-engine-research.md` Phases 6–8).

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
| `79a7b3f6` | Reverted duplicate Hero Daily pill; split `Play` nav tab into scroll-synced `Draft` / `Daily` tabs (Cloud Run check `success`, `GET /` 200, `GET /api/health` postgres ok). |
| `6c9c7095` | Bumped `AVATAR_KEY` to `hd_avatar_mode_v2` so all browsers default cleanly to caricatures. |
| `0914a31e` | Earlier Hero Daily jump pill experiment (reverted in `79a7b3f6`). |
| `dc0a0dbb` | Removed all `cdn.nba.com` headshot hotlinks and `SILHOUETTE_NBA_IDS`; restricted `AvatarMode` to `'caricatures' | 'jerseys'`; switched Hero LeBron card to `<PlayerAvatar />`. |
| `e2243fdc` | Rebalanced `.eb-hero` grid to remove middle dead space, scaled up LeBron auction card, emphasized team fit & synergy. |
| `86ad8945` | Removed redundant `Sample Lot` / `Opening lot · preview` header row on homepage Hero card. |
| `946e1e97` | **Phase A1 full ship (19 files):** WCAG AA contrast tokens, `#F4F2EC` SVG caricature fallback, draft-first homepage, Lobby `Advanced Rules` open + `Pro` rename, Auction Desk `YOUR BUDGET`/force math, Dynasty honesty copy (11 rules + 5 cards), all 6 Finals Wrinkles wired into engine, opponent 5-man lineup on `DynastyPostG2`, cap-hold clarity. |
