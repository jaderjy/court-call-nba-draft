# HoopDuel — Agent Handoff & Coding Guide

Welcome! This file gives coding agents (Antigravity, Codex, Cursor, etc.) full context to work safely on **HoopDuel** without breaking live multiplayer, daily leaderboards, or auto-deployment.

## Overview
**HoopDuel** is a full-stack real-time multiplayer + solo daily NBA web game:
- **Live Drafts (2–6 players or vs CPU bots):** Blind Clue Auction, Open Auction Draft, Team Spin Auction, Draft Class Auction, Mystery Stat Sheet, Secret Sealed-Bid, Salary Cap Board, Random Team Snake, and **Shotclock Duel**.
- **Shotclock (`/shotclock`, alias `/deep-cut`):** Daily & endless 7-prompt trivia across 5,200+ historical & active NBA players with no autocomplete dropdown, typo forgiveness, `10–100` pt continuous rarity scoring, and `1x–100x` combo odds.
  - Tiers: `Common 10–39` • `Solid 40–69` • `Deep Cut 70–89` • `Mythic 90–100`.
  - Current UX standards: Krillion-style inline autocorrect confirmation inside the input (`“raw” → “Suggestion” · submit again to confirm · or edit`), shake + `navigator.vibrate(35)` on invalid answers (no robotic error banner), 680ms transition beat before the next 25s clock, no rarity bar / `"Miss"` label on skipped/missed cards, and natural colloquial mismatch/status copy (never spreadsheet-style `(need ...)` strings).
- **$15 Dynasty (`/daily`):** Daily & random cap-building playoff challenge. Currently PG–C under `$15` with hidden OVR numbers. See `docs/dynasty-v2-spec.md` for the locked v2 redesign spec.

## Hosting, Auto-Deploy & Persistence
- **Primary (auto-deploys on push to `main`):** Google Cloud Run (`us-central1`, service `hoopduel`, `/Dockerfile`)
  - Live URL: `https://hoopduel-485273708777.us-central1.run.app`
  - **Trigger:** `cloudrun-hoopduel-us-central1-jaderjy-court-call-nba-draft-muij`
  - **CRITICAL:** Keep Cloud Run **`max-instances = 1`** and **session affinity ON** while active multiplayer rooms live in server RAM.
  - Env vars (`DATABASE_URL`, etc.) live in Cloud Run & Render — **never** print, hardcode, or commit secrets.
- **Database:** Neon Postgres (`DATABASE_URL`) stores daily leaderboards, ranked daily attempts, friend leagues, and `/match/:id` recaps. Without `DATABASE_URL`, `server/leaderboardStore.js` falls back to local `server/data/leaderboards.json` (gitignored).
- **Backup Host:** Render (`https://court-call-nba-draft.onrender.com`, manual deploy via `render.yaml`).
- **Daily Rollover Timezone:** Midnight **US Eastern Time (`America/New_York`)** in both `shared/soloEngine.js` (`getTodayDateKey`) and `server/leaderboardStore.js` (`sanitizeDateKey`).
- **Legacy Keys & Contracts (DO NOT break):**
  - Keep internal IDs `mode: 'deep-cut'`, `mode: 'deep-cut-duel'`, `hd_deepcut_v2`, `hd_deepcut_runs_v1`, `hd_dynasty_v1`, `hd_dynasty_runs_v1`, `hd_theme_v1`, `deepcut:*` socket events, and `ADSENSE_SLOT_DEEPCUT` intact so existing Neon Postgres leaderboards, user streaks, and archives stay valid.
  - Keep `/api/daily-feature` completely free of `ovr`/`ratings` leakage (`scripts/verify-night-court.mjs` enforces this).
  - Keep all files under `public/night-court/` intact (`scripts/verify-night-court.mjs` asserts them).

## Design System — Editorial Broadcast (`DESIGN.md`)
Read `DESIGN.md` before any UI change (also enforced via `.agents/rules/ui-design.md`):
- **Dark Mode (Default — Arena Slate + Hardwood Orange):** Canvas `#0E1015`, Card `#161922`, Hover/Secondary `#1E222E`, Input `#0A0C10`, Subtle Border `#272C3A`, Primary Ink `#F0F2F5`, Secondary Ink `#9BA3B0`, Tertiary Ink `#788292`, Primary CTA `#E85D22` (paired with `#0E1015` ink), Gold `#E5A93C`, LED Red `#EF4444`.
- **Light Mode (`[data-theme="light"]`, `hd_theme_v1` — Editorial Paper):** Canvas `#F6F5F0`, Card `#FFFFFF`, Hover/Secondary `#ECEAE3`, Input `#F0EEE8`, Border `#D8D5CC`, Primary CTA `#D94E14` with `#FFFFFF` ink.
- **3-Role Typography:** `Barlow Condensed` (700/800, upright uppercase) for display headlines/wordmark, `Inter` (400/500/600) for UI/nav/buttons/body, `IBM Plex Mono` (`tabular-nums`) for clocks, `#N` daily IDs, prices, codes, and rankings.
- **Brand & Chrome:** Unified `HoopBrandMark` SVG + upright `HoopDuel` wordmark in header and footer; `Daily #N` nav pill (hide live online count below `25` concurrent users while keeping socket tracking active); uniform `256×256` duotone vector format icons; Lobby **Draft settings** (`<details open>`) auto-open by default.
- **Copy Voice:** Short, dry, colloquial, human phrasing. Avoid robotic/spreadsheet errors (`"(need Kansas)"`, `"timed out"` when a daily run is simply used up, `"entered the war room"`, excessive exclamation marks).
- **Player Portraits:** Existing Set 2 portraits live in `public/caricatures/`. **Do not generate new player portraits** — future portraits are produced separately via Nano Banana.

## Key Repo Layout
```text
src/
  App.tsx                  # Routes (/, /shotclock, /deep-cut, /daily, /rankings, /match/:id, guides), Socket.IO state
  night-court.css          # Editorial Broadcast tokens, light/dark themes & shared styles
  components/
    EditorialGraphics.tsx  # HoopBrandMark, DraftBroadcastCard, ShotclockScoreboard, FormatDuotoneIcon
    HomeScreen.tsx         # Hero broadcast preview, 8 format tiles, Shotclock & $15 Dynasty cards
    LobbyScreen.tsx        # Draft lobby, presets, auto-opened Draft settings
    AuctionStage.tsx       # Live bidding desk, shot clock bar, Team Spin wheel
    RosterBoard.tsx        # Live & post-draft roster boards
    PrepScreen.tsx         # Pre-game rotation, Closing 5 & trades
    ShowdownScreen.tsx     # Play-by-play sim, Draft Review, Rematch
    DeepCutGame.tsx        # Shotclock solo daily + endless (Krillion-style UX)
    DeepCutDuelStage.tsx   # Shotclock Duel live multiplayer mode
    DailyCapGame.tsx       # $15 Dynasty (OVR intentionally hidden)
    DailyLeaderboardPanel.tsx # Shared daily & group standings UI
    PlayerCaricature.tsx   # Set 2 JPG lookup + harmonized SVG fallback
    GuidePages.tsx         # /how-to-play, /about, /contact
    LegalFooter.tsx        # Unified brand mark + /privacy, /terms
  utils/
    themePrefs.ts          # Dark/Light theme persistence (hd_theme_v1)
    matchupCard.ts         # Canvas PNG share card generators
server/
  index.js                 # Express API, Socket.IO, live presence/queue, OG tags, /api/shotclock/attempt
  rankedDaily.js           # Server-authoritative daily attempt & verification helpers
  roomManager.js           # In-memory rooms, auctions, bots, trades, Shotclock Duel
  leaderboardStore.js      # Neon Postgres / local JSON fallback store (America/New_York keys)
shared/
  players.js               # 362 curated draft players + era/theme pools
  allPlayers.js            # 5,203 historical & active NBA directory (code-split)
  currentSeasonStats.js    # 2026–27 season stats/OVRs
  gameEngine.js            # Roster fit, archetype tags, synergy, bench, matchup physics, simulation
  soloEngine.js            # Shotclock prompts/rarity/mismatch copy + $15 Dynasty bosses & simulation
  dailyCalendar.js         # Eastern Time date keys & streak helpers
scripts/
  verify-engine.mjs        # 24 engine + Socket.IO E2E suites
  verify-remediation.mjs   # Multiplayer remediation checks
  verify-release.mjs       # Release verification suite
  verify-night-court.mjs   # Editorial/asset/API leakage checks
.agents/
  rules/ui-design.md       # Glob-scoped UI/copy/responsive rules
  skills/deploy-hoopduel/  # Reusable build + GitHub API deploy runbook & push-to-main.mjs
docs/
  dynasty-v2-spec.md       # Locked $15 Dynasty v2 redesign specification
```

## Windows Commands & Standing Workflow Rules
- **Use `npm.cmd`** (PowerShell ExecutionPolicy blocks `npm.ps1`). In PowerShell 5.1, chain with `;` and check `$LASTEXITCODE` (never `&&` or `||`).
- **No local `git.exe` or `gcloud`:** Do not install them. Deploy via `.agents/skills/deploy-hoopduel/SKILL.md` (`push-to-main.mjs` using `gh.cmd` + GitHub Git Data API with `--input -`, SHA-1 blob parity, `force: false`).
- **Auto-deploy when done (standing owner instruction):** After completing and verifying a requested change locally (`npm.cmd run build` + relevant tests), push directly to `main`, wait for Cloud Run check-run `success` (use a scheduled timer, never shell `sleep`), and verify read-only `GET /` (`200`) and `GET /api/health` (`ok: true`, `leaderboardStorage: "postgres"`). Never mutate production data.
- **Clean up local test state:** Always remove `server/data/` after running local tests so fallback files never linger.
- **Verification commands:**
  ```powershell
  npm.cmd run build
  npm.cmd run test:engine
  node scripts/verify-remediation.mjs
  node scripts/verify-release.mjs
  node scripts/verify-night-court.mjs
  ```
