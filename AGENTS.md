# HoopDuel — Agent Handoff & Coding Guide

Welcome! This file gives coding agents (Antigravity, Codex, Cursor, etc.) full context to work safely on **HoopDuel** without breaking live multiplayer, daily leaderboards, or auto-deployment.

## Saving Work (owner's rule, 2027-01-02, read this first)
This replaces every older instruction to deploy when finished.
- **Never save to `main`.** Anything on `main` goes live at once and ends drafts being played. Claude plans, reviews and releases. You write the code.
- **One task, one branch** (or one branch per track, when `docs/homepage-tasks.md` says so). Start each one from the newest `claude/project-thread-hfplyq`, on a new branch named in the task. Commit and push only that branch. Don't merge it, and don't open a pull request.
- **Do only what the task says.** List anything else you notice in your final message and leave it alone.
- **Final 24 is frozen.** Don't change its files, routes, assets, rules, wording or look, including its card on the homepage. **One exception:** the tasks in `docs/final24-tasks.md`, which the owner approved on 2027-01-02. They start from `claude/project-thread-si77q6` and use the branch `final24/full-game`. The same exception covers `docs/final24-look-tasks.md` (approved the same day), on the branch `final24/new-look`. It also covers `docs/final24-fix-tasks.md`, on the branch `final24/last-fixes`. And it covers `docs/final24-backboard-tasks.md` (the navy and red Backboard look, approved 2027-01-02), on the branch `final24/backboard`.
- **The site is dark only.** The light theme is off in `src/utils/themePrefs.ts`. Where `DESIGN.md` or `.agents/rules/ui-design.md` ask for light mode, skip it.
- Don't edit `PROJECT_STATUS.md`. Claude updates it at release.
- Don't run `push-to-main.mjs` unless the owner says to put something live in that same chat.

## Project State & Continuity (REQUIRED)
- **Read `PROJECT_STATUS.md` first** at the start of every new conversation or task before planning or assuming what is shipped, pending, or decided.
- **Claude updates `PROJECT_STATUS.md`** at each release. Report what changed instead of editing it.
- Keep **Shipped & Live Right Now**, **Pending Roadmap**, and **Discussed Strategy & Open Decisions** strictly separated.

## Overview
**HoopDuel** is a full-stack real-time multiplayer + solo daily NBA web game:
- **Live Drafts (2–6 players or vs CPU bots):** Blind Clue Auction, Open Auction Draft, Team Spin Auction, Draft Class Auction, Mystery Stat Sheet, Secret Sealed-Bid, Salary Cap Board, Random Team Snake, and **Shotclock Duel**.
- **Shotclock (`/shotclock`, alias `/deep-cut`):** Daily & endless 7-prompt trivia across 5,200+ historical & active NBA players with no autocomplete dropdown, typo forgiveness, `10–100` pt continuous rarity scoring, and `1x–100x` combo odds.
  - Tiers: `Common 10–39` • `Solid 40–69` • `Deep Cut 70–89` • `Mythic 90–100`.
  - Current UX standards: Krillion-style inline autocorrect confirmation inside the input (`“raw” → “Suggestion” · submit again to confirm · or edit`), shake + `navigator.vibrate(35)` on invalid answers (no robotic error banner), 680ms transition beat before the next 25s clock, no rarity bar / `"Miss"` label on skipped/missed cards, and natural colloquial mismatch/status copy (never spreadsheet-style `(need ...)` strings).
  - **Legacy status:** All visible `Shotclock` / `Shotclock Duel` references removed from Home, Lobby, Rankings, `/how-to-play`, `/about`, `/privacy`, and meta tags; replaced by **`Final 24`**. Legacy internal IDs/redirects stay intact for DB/archive safety.
- **$15 Dynasty (`/daily`, `/15-dollar-dynasty`):** Live **v3** daily & random cap-building playoff challenge (`G/G/F/F/FLEX` 5×5 board, `$15` Act I → Act II endless defense with `$20` soft cap ceiling, hidden OVRs, 25 house rules, 15 board layouts, Head Coach / System cards, 6th Man, Hand Him the Keys, Post-G2 Pivot, all 6 Finals Wrinkles, `BKN` team-code normalization, active-run-only rectangular scoreless rafters with Conf Finals → phoenix Ring #1 transition, tiered board, and full-width `1240px`-aligned dock).
- **Final 24 (`/final-24`):** Daily & Free Play clutch play designer (`2 Locked + Recall 3` on `G/G/F/F/FLEX`, pure-score leaderboard ranking without 50% `CLEARED`/`SHORT` cliff, 14 crunchy `THEME_RULES` with `>= 148` rated players each, `12%–95%` win-rate calibration, Wembanyama/pure-C `FLEX` auto-routing, bidirectional `Swap` position switching, `'96 Bulls` Ron Harper `PG`, anodized-slate clipboard over `public/night-court/f24-arena-sideline.jpg`, bold Rule Banner above search, SVG chalk-draw plays, and `FINALISE POSSESSION →` CTA).

## Hosting, Auto-Deploy & Persistence
- **Primary (auto-deploys on push to `main`):** Google Cloud Run (`us-central1`, service `hoopduel`, `/Dockerfile`)
  - Live URL: `https://hoopduel-485273708777.us-central1.run.app`
  - **Trigger:** `cloudrun-hoopduel-us-central1-jaderjy-court-call-nba-draft-muij`
  - **CRITICAL:** Keep Cloud Run **`max-instances = 1`** and **session affinity ON** while active multiplayer rooms live in server RAM.
  - Env vars (`DATABASE_URL`, etc.) live in Cloud Run & Render — **never** print, hardcode, or commit secrets.
- **Database:** Neon Postgres (`DATABASE_URL`) stores daily leaderboards, ranked daily attempts, friend leagues, `/match/:id` recaps, and user `profiles`. Without `DATABASE_URL`, `server/leaderboardStore.js` falls back to local `server/data/leaderboards.json` (gitignored).
- **Accounts (Optional, Option A):** Supabase Auth (Auth-only, server-side `@supabase/supabase-js` behind `server/auth.js` + `server/authCookies.js` using `HttpOnly; SameSite=Lax; Secure` cookies). Activate on Cloud Run by setting `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. Never import `@supabase/supabase-js` in `src/`. Guest play stays 100% open.
- **Backup Host:** Render (`https://court-call-nba-draft.onrender.com`, manual deploy via `render.yaml`).
- **Daily Rollover Timezone:** Midnight **US Eastern Time (`America/New_York`)** in both `shared/soloEngine.js` (`getTodayDateKey`) and `server/leaderboardStore.js` (`sanitizeDateKey`).
- **Legacy Keys & Contracts (DO NOT break):**
  - Keep internal IDs `mode: 'deep-cut'`, `mode: 'deep-cut-duel'`, `hd_deepcut_v2`, `hd_deepcut_runs_v1`, `hd_dynasty_v1`, `hd_dynasty_runs_v1`, `hd_theme_v1`, `hd_avatar_mode_v2`, `hd_gid`, `deepcut:*` socket events, and `ADSENSE_SLOT_DEEPCUT` intact so existing Neon Postgres leaderboards, user streaks, archives, signed guest identity, and avatar defaults stay valid.
  - Keep `/api/daily-feature` completely free of `ovr`/`ratings` leakage (`scripts/verify-night-court.mjs` enforces this).
  - Keep all files under `public/night-court/` intact (`scripts/verify-night-court.mjs` asserts them).

## Design System — Warm Editorial Broadcast (`DESIGN.md`)
Read `DESIGN.md` before any UI change (also enforced via `.agents/rules/ui-design.md`):
- **Single Shared Container:** `CONTAINER = 'mx-auto w-full max-w-[1240px] px-5 sm:px-6 lg:px-8'` (`src/utils/layout.ts`, `--hd-container-max: 1240px`) across TopBar, LegalFooter, Dynasty sticky dock, and all routes.
- **Light Mode (Default — Warm Paper, `hd_theme_v1`):** Canvas `#F6F3EC`, Card `#FFFFFF`, Pill `#EFEAE0`, Hover `#E8E2D6`, Input `#F0EBE1`, Border `rgba(28,25,23,0.12)`, Primary Ink `#1C1917`, Secondary Ink `#57534E`, Tertiary Ink `#666059`.
- **Dark Mode (`[data-theme="dark"]` — Warm Espresso):** Canvas `#12100E`, Card `#1A1714`, Pill `#24201C`, Hover `#2B2621`, Input `#141210`, Border `rgba(255,244,228,0.12)`, Primary Ink `#F5F1EA`, Secondary Ink `#B8B0A4`, Tertiary Ink `#958D81`.
- **Shared Accents:** Burnt Orange `#D24B0C` (hover `#B83E08`) with crisp `#FFFFFF` ink in both modes; Dynasty Gold `#E5B54F` / Crimson `#821D24`; Final 24 LED Red `#EF4444`; flat neutral disabled buttons (`#E5E0D8` light / `#2A2520` dark).
- **3-Role Typography:** `Barlow Condensed` (700/800, upright uppercase) for display headlines/wordmark, `Inter` (400/500/600) for UI/nav/buttons/body, `IBM Plex Mono` (`tabular-nums`) for clocks, `#N` daily IDs, prices, codes, and rankings.
- **Brand, Chrome & Physics:** Unified `HoopBrandMark` SVG + upright `HoopDuel` wordmark; `SegmentedToggle` for `Daily | Free Play`, `Global | Friends`, `Final 24 | $15 Dynasty`; monochrome `User` silhouette avatar toggle; quiet ghost `Exit`; Lobby **Advanced Rules** closed by default, seats first on phones; tactile physics (`.hd-tactile-btn`, `.hd-urgent-pulse`, `.hd-micro-shake`, `.hd-cta-sheen`).
- **Player Portraits:** `AvatarMode` is `'caricatures' | 'jerseys'` (`hd_avatar_mode_v2`); Set 2 JPGs sit inside warm editorial mats (`.hd-portrait-mat`) in Dark Mode so `#F4F2EC` never glares; `'jason-williams'` curated in `PlayerCaricature.tsx`. **Do not generate new player portraits** — future portraits are produced separately via Nano Banana.

## Key Repo Layout
```text
PROJECT_STATUS.md          # Living snapshot: live state, pending roadmap, discussed decisions
src/
  App.tsx                  # Routes (/, /shotclock, /deep-cut, /daily, /rankings, /match/:id, guides), Socket.IO state
  night-court.css          # Editorial Broadcast tokens, light/dark themes & shared styles
  dynasty-v22.css          # $15 Dynasty v2/v3 board & coaching screen styles
  components/
    dynasty/               # DynastyDraftBoard, DynastyPreTip, DynastyPostG2, DynastyLockerRoom, types
    EditorialGraphics.tsx  # HoopBrandMark, DraftBroadcastCard, ShotclockScoreboard, FormatDuotoneIcon
    TopBar.tsx             # Draft/Daily scroll-synced nav, Daily #N pill, theme & Art/Jerseys toggles
    HomeScreen.tsx         # Draft-first Hero + interactive LeBron lot, 8 formats, Daily Games cards
    LobbyScreen.tsx        # Draft lobby, presets, collapsed Advanced Rules (Pro Mode)
    AuctionStage.tsx       # Live bidding desk (YOUR BUDGET, Bid/Force tabs, live consequence math)
    RosterBoard.tsx        # Live & post-draft roster boards
    PrepScreen.tsx         # Pre-game rotation, Closing 5 & trades
    ShowdownScreen.tsx     # Play-by-play sim, Draft Review, Rematch
    DeepCutGame.tsx        # Shotclock solo daily + endless (frozen pending Final 24)
    DeepCutDuelStage.tsx   # Shotclock Duel live multiplayer mode
    DailyCapGame.tsx       # $15 Dynasty v3 (OVR intentionally hidden)
    DailyLeaderboardPanel.tsx # Shared daily & group standings UI
    PlayerCaricature.tsx   # Set 2 JPG lookup + synthesized #F4F2EC editorial ink SVG fallback
    PlayerCard.tsx         # Player card & <PlayerAvatar /> (caricatures | jerseys only)
    AuthPages.tsx          # /login, /signup, /forgot-password, /reset-password (Google/Discord + Email)
    AccountSettingsPage.tsx # Protected /account settings (@handle, jersey, public resume, pins, email, password)
    AccountSoftPrompt.tsx  # Calm inline account prompts (72h cooldown, OAuth returnTo)
    GmProfilePage.tsx      # Public /gm/:handle Basketball-Reference-style GM resume & rafters
    ComparePage.tsx        # Spoiler-free /c/:token comparison page
    GuidePages.tsx         # /how-to-play, /about, /contact
    LegalFooter.tsx        # Unified brand mark + /privacy, /terms
  utils/
    authContext.tsx        # <AuthProvider> + useAuth() (hydrates /api/me, syncs cc_name)
    avatarPrefs.ts         # Art/Jerseys mode persistence (hd_avatar_mode_v2, default caricatures)
    themePrefs.ts          # Dark/Light theme persistence (hd_theme_v1)
    matchupCard.ts         # Canvas PNG share card generators
server/
  index.js                 # Express API, Socket.IO, live presence/queue, OG tags, /api/shotclock/attempt
  auth.js                  # Supabase Auth adapter, fast read cache, claim-guest, preferences, OAuth PKCE
  authCookies.js           # HttpOnly/SameSite=Lax/Secure cookies (hd_at, hd_rt, hd_oauth_pkce, signed hd_gid)
  draftChallenge.js        # "Beat My Draft" snapshots, board replay & public challenge view
  frontOffice.js           # Weekly Front Office Cup points & crew head-to-head records
  rankedDaily.js           # Server-authoritative daily attempt & verification helpers
  roomManager.js           # In-memory rooms, auctions, bots, trades, Shotclock Duel
  dynastyRun30.js          # $15 Dynasty v3 run/series orchestration & Finals signature wiring
  dynastyVariety.js        # 25 house rules, 15 board layouts, weekly rotation
  leaderboardStore.js      # Neon Postgres / local JSON fallback store (America/New_York keys)
  ogRenderer.js            # Cached 1200x630 Night Court PNG OG renderer (satori + @resvg/resvg-js)
  assets/fonts/            # Bundled OFL .woff fonts for satori (copied into Cloud Run runner)
shared/
  players.js               # 362 curated draft players + era/theme pools
  allPlayers.js            # 5,203 historical & active NBA directory (code-split)
  currentSeasonStats.js    # 2026–27 season stats/OVRs
  gameEngine.js            # Roster fit, archetype tags, synergy, bench, matchup physics, simulation
  dynastyV3Catalog.js      # Dynasty v3 coaches, systems, coverages, capForRound (+ .d.ts)
  dynastyV3Engine.js       # Dynasty v3 game sim engine + Finals Wrinkle hooks
  soloEngine.js            # Shotclock prompts/rarity/mismatch copy + $15 Dynasty bosses & simulation
  dailyCalendar.js         # Eastern Time date keys & streak helpers
  streakEngine.js          # Unified daily streak, Daily Double, Coach's Timeouts & Play-In Redemption (+ .d.ts)
  softPromptCooldown.js    # 72h inline account soft-prompt cooldown helper (+ .d.ts)
.github/workflows/checks.yml # Build + every verify-*.mjs on pull requests and pushes to main
scripts/
  run-checks.mjs           # `npm test`: runs every verify-*.mjs (new ones are picked up automatically)
  verify-engine.mjs        # 24 engine + Socket.IO E2E suites
  verify-auth.mjs          # Account system verification (AUTH_TEST_MODE=1 isolated server)
  verify-google-direct.mjs # Direct Google sign-in against stand-in Google + Supabase servers
  verify-stage1-retention.mjs # Stage 1 hd_gid, fast auth, claim-guest, streaks & preference sync checks
  verify-stage2-identity.mjs  # Stage 2 @handle, /gm/:handle, rafters, compare & PNG OG checks
  verify-stage3-challenges.mjs # Stage 3 challenge links, board replay & crew page checks
  verify-stage3-crews.mjs  # Career records, lobby presets, cup, rivals & hidden crew scores
  verify-dynasty-v3.mjs    # $15 Dynasty v3 verification suite
  soak-dynasty-v3.mjs      # $15 Dynasty v3 cap-curve & card comparison soak
  soak-dynasty-difficulty.mjs # $15 Dynasty difficulty targets through the real run flow (run after any tuning)
  verify-remediation.mjs   # Multiplayer remediation checks
  verify-release.mjs       # Release verification suite
  verify-night-court.mjs   # Editorial/asset/API leakage checks
  verify-phase-c.mjs       # Phase C unified kernel checks (Dynasty v3 + Live Drafts)
  verify-final24-down2.mjs  # Final 24 down 2 calls, overtime, balance, best-of-3 tries
  verify-final24-content.mjs  # Final 24 defenses and daily rules: real rosters, every daily solvable
  verify-draft-fairness.mjs # Free-player cap, steal grading, leave/return messages
  verify-wave4.mjs         # Wave 4 Dynasty UX/clarity/mobile + Final 24 #06/#10 checks
.agents/
  rules/project-state.md   # Always-on rule: read & update PROJECT_STATUS.md
  rules/ui-design.md       # Glob-scoped UI/copy/responsive rules
  skills/deploy-hoopduel/  # Reusable build + GitHub API deploy runbook & push-to-main.mjs
docs/
  dynasty-v2-spec.md       # Historical $15 Dynasty v2 redesign specification
  simulation-engine-research.md # Phase B (Final 24 + kernel) & Phase C unification spec
```

## Windows Commands & Standing Workflow Rules
- **Use `npm.cmd`** (PowerShell ExecutionPolicy blocks `npm.ps1`). In PowerShell 5.1, chain with `;` and check `$LASTEXITCODE` (never `&&` or `||`).
- **Use git.** Git for Windows is installed for this workflow. See Saving Work at the top of this file.
- **Before you push a task branch:** run `npm.cmd run build` and the checks the task lists. Never mutate production data.
- **Clean up local test state:** Always remove `server/data/` after running local tests so fallback files never linger.
- **Verification commands:**
  ```powershell
  npm.cmd run build
  npm.cmd test   # every suite below and more; storage suite is skipped without HOOPDUEL_PG_TEST_URL
  node scripts/verify-engine.mjs
  node scripts/verify-auth.mjs
  node scripts/verify-dynasty-v3.mjs
  node scripts/verify-remediation.mjs
  node scripts/verify-release.mjs
  node scripts/verify-night-court.mjs
  ```
