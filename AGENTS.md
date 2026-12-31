# HoopDuel — Agent Handoff & Coding Guide

Welcome! This file gives coding agents (Antigravity, Codex, Cursor, etc.) full context to work safely on **HoopDuel** without breaking live multiplayer, daily leaderboards, or auto-deployment.

## Project State & Continuity (REQUIRED)
- **Read `PROJECT_STATUS.md` first** at the start of every new conversation or task before planning or assuming what is shipped, pending, or decided.
- **Update `PROJECT_STATUS.md` before finishing** whenever code changes ship OR product, architecture, roadmap, design, or monetization decisions are settled (also enforced via `.agents/rules/project-state.md`).
- Keep **Shipped & Live Right Now**, **Pending Roadmap**, and **Discussed Strategy & Open Decisions** strictly separated. Include updated doc files in `push-to-main.mjs` commits.

## Overview
**HoopDuel** is a full-stack real-time multiplayer + solo daily NBA web game:
- **Live Drafts (2–6 players or vs CPU bots):** Blind Clue Auction, Open Auction Draft, Team Spin Auction, Draft Class Auction, Mystery Stat Sheet, Secret Sealed-Bid, Salary Cap Board, Random Team Snake, and **Shotclock Duel**.
- **Shotclock (`/shotclock`, alias `/deep-cut`):** Daily & endless 7-prompt trivia across 5,200+ historical & active NBA players with no autocomplete dropdown, typo forgiveness, `10–100` pt continuous rarity scoring, and `1x–100x` combo odds.
  - Tiers: `Common 10–39` • `Solid 40–69` • `Deep Cut 70–89` • `Mythic 90–100`.
  - Current UX standards: Krillion-style inline autocorrect confirmation inside the input (`“raw” → “Suggestion” · submit again to confirm · or edit`), shake + `navigator.vibrate(35)` on invalid answers (no robotic error banner), 680ms transition beat before the next 25s clock, no rarity bar / `"Miss"` label on skipped/missed cards, and natural colloquial mismatch/status copy (never spreadsheet-style `(need ...)` strings).
  - **Roadmap status:** Frozen pending **Phase B** replacement with **`Final 24`** (do not redesign Shotclock's entry screen or expand its prompts). See `PROJECT_STATUS.md` and `docs/simulation-engine-research.md`.
- **$15 Dynasty (`/daily`):** Live **v3** daily & random cap-building playoff challenge (`G/G/F/F/FLEX` 5×5 board, `$15` Act I → Act II endless defense with `$20` soft cap ceiling, hidden OVRs, 25 house rules, 15 board layouts, Head Coach / System cards, 6th Man, Hand Him the Keys, Post-G2 Pivot, and all 6 Finals Wrinkles wired into `shared/dynastyV3Engine.js`). Opponent 5-man lineup stays visible on every drafting & coaching screen. See `docs/dynasty-v2-spec.md` (historical v2 spec) and `docs/simulation-engine-research.md` (Phase C unification spec).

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
  - Keep internal IDs `mode: 'deep-cut'`, `mode: 'deep-cut-duel'`, `hd_deepcut_v2`, `hd_deepcut_runs_v1`, `hd_dynasty_v1`, `hd_dynasty_runs_v1`, `hd_theme_v1`, `hd_avatar_mode_v2`, `deepcut:*` socket events, and `ADSENSE_SLOT_DEEPCUT` intact so existing Neon Postgres leaderboards, user streaks, archives, and avatar defaults stay valid.
  - Keep `/api/daily-feature` completely free of `ovr`/`ratings` leakage (`scripts/verify-night-court.mjs` enforces this).
  - Keep all files under `public/night-court/` intact (`scripts/verify-night-court.mjs` asserts them).

## Design System — Editorial Broadcast (`DESIGN.md`)
Read `DESIGN.md` before any UI change (also enforced via `.agents/rules/ui-design.md`):
- **Dark Mode (Default — Arena Slate + Hardwood Orange):** Canvas `#0E1015`, Card `#161922`, Hover/Secondary `#1E222E`, Input `#0A0C10`, Subtle Border `#272C3A`, Primary Ink `#F0F2F5`, Secondary Ink `#9BA3B0`, Tertiary Ink `#8993A4` (`5.12:1` on `#1E222E`), Primary CTA `#E85D22` (paired with `#0E1015` ink), Gold `#E5A93C`, LED Red `#EF4444`.
- **Light Mode (`[data-theme="light"]`, `hd_theme_v1` — Editorial Paper):** Canvas `#F6F5F0`, Card `#FFFFFF`, Hover/Secondary `#ECEAE3`, Input `#F0EEE8`, Border `#D8D5CC`, Tertiary Ink `#5B6472`, Primary CTA `#C4420B` (`5.08:1` with `#FFFFFF` ink), Hover `#A33407`.
- **3-Role Typography:** `Barlow Condensed` (700/800, upright uppercase) for display headlines/wordmark, `Inter` (400/500/600) for UI/nav/buttons/body, `IBM Plex Mono` (`tabular-nums`) for clocks, `#N` daily IDs, prices, codes, and rankings.
- **Brand & Chrome:** Unified `HoopBrandMark` SVG + upright `HoopDuel` wordmark in header and footer; scroll-synced **`Draft`** / **`Daily`** nav tabs (both on `/`); single right-hand `Daily #N` nav pill (hide live online count below `25` concurrent users while keeping socket tracking active); uniform `256×256` duotone vector format icons; Lobby **Advanced Rules** open by default (`useState(true)`) with `Pro` / `Pro Mode` naming (formerly `"Ball Knower"` / `"Pure Ball Knowledge"`).
- **Copy Voice:** Short, dry, colloquial, human phrasing. Avoid robotic/spreadsheet errors (`"(need Kansas)"`, `"timed out"` when a daily run is simply used up, `"entered the war room"`, excessive exclamation marks).
- **Player Portraits:** `AvatarMode` is `'caricatures' | 'jerseys'` (`hd_avatar_mode_v2` defaults to warm-paper `#F4F2EC` editorial ink caricatures — Set 2 JPGs in `public/caricatures/` + deterministic synthesized `#F4F2EC` SVG fallback; zero `cdn.nba.com` headshot hotlinks and zero dark initials circles). **Do not generate new player portraits** — future portraits are produced separately via Nano Banana.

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
    LobbyScreen.tsx        # Draft lobby, presets, auto-opened Advanced Rules (Pro Mode)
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
    GuidePages.tsx         # /how-to-play, /about, /contact
    LegalFooter.tsx        # Unified brand mark + /privacy, /terms
  utils/
    avatarPrefs.ts         # Art/Jerseys mode persistence (hd_avatar_mode_v2, default caricatures)
    themePrefs.ts          # Dark/Light theme persistence (hd_theme_v1)
    matchupCard.ts         # Canvas PNG share card generators
server/
  index.js                 # Express API, Socket.IO, live presence/queue, OG tags, /api/shotclock/attempt
  rankedDaily.js           # Server-authoritative daily attempt & verification helpers
  roomManager.js           # In-memory rooms, auctions, bots, trades, Shotclock Duel
  dynastyRun30.js          # $15 Dynasty v3 run/series orchestration & Finals signature wiring
  dynastyVariety.js        # 25 house rules, 15 board layouts, weekly rotation
  leaderboardStore.js      # Neon Postgres / local JSON fallback store (America/New_York keys)
shared/
  players.js               # 362 curated draft players + era/theme pools
  allPlayers.js            # 5,203 historical & active NBA directory (code-split)
  currentSeasonStats.js    # 2026–27 season stats/OVRs
  gameEngine.js            # Roster fit, archetype tags, synergy, bench, matchup physics, simulation
  dynastyV3Catalog.js      # Dynasty v3 coaches, systems, coverages, capForRound (+ .d.ts)
  dynastyV3Engine.js       # Dynasty v3 game sim engine + Finals Wrinkle hooks
  soloEngine.js            # Shotclock prompts/rarity/mismatch copy + $15 Dynasty bosses & simulation
  dailyCalendar.js         # Eastern Time date keys & streak helpers
scripts/
  verify-engine.mjs        # 24 engine + Socket.IO E2E suites
  verify-dynasty-v3.mjs    # $15 Dynasty v3 verification suite
  soak-dynasty-v3.mjs      # $15 Dynasty v3 balance & win-rate soak suite
  verify-remediation.mjs   # Multiplayer remediation checks
  verify-release.mjs       # Release verification suite
  verify-night-court.mjs   # Editorial/asset/API leakage checks
  verify-phase-c.mjs       # Phase C unified kernel checks (Dynasty v3 + Live Drafts)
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
- **No local `git.exe` or `gcloud`:** Do not install them. Deploy via `.agents/skills/deploy-hoopduel/SKILL.md` (`push-to-main.mjs` using `gh.cmd` + GitHub Git Data API with `--input -`, SHA-1 blob parity, `force: false`).
- **Auto-deploy when done (standing owner instruction):** Update `PROJECT_STATUS.md` with the latest live state/decisions, verify locally (`npm.cmd run build` + relevant tests), push directly to `main` (including updated docs), wait for Cloud Run check-run `success` (use a scheduled timer, never shell `sleep`), and verify read-only `GET /` (`200`) and `GET /api/health` (`ok: true`, `leaderboardStorage: "postgres"`). Never mutate production data.
- **Clean up local test state:** Always remove `server/data/` after running local tests so fallback files never linger.
- **Verification commands:**
  ```powershell
  npm.cmd run build
  npm.cmd run test:engine
  node scripts/verify-dynasty-v3.mjs
  node scripts/verify-remediation.mjs
  node scripts/verify-release.mjs
  node scripts/verify-night-court.mjs
  ```
