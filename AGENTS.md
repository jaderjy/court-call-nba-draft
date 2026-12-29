# HoopDuel — Agent Handoff & Coding Guide

Welcome! This file gives coding agents (OpenAI Codex, Antigravity, Cursor, etc.) full context to work safely on **HoopDuel** without breaking live multiplayer, daily leaderboards, or auto-deployment.

## Overview
**HoopDuel** is a full-stack real-time multiplayer + solo daily NBA web game:
- **Live Drafts (2–6 players or vs CPU bots):** Blind Clue Auction, Open Auction Draft, Team Spin Auction, Draft Class Auction, Mystery Stat Sheet, Secret Sealed-Bid, Salary Cap Board, Random Team Snake, and **Shotclock Duel**.
- **Shotclock (`/shotclock`, alias `/deep-cut`):** Daily & endless 7-prompt trivia across 5,200+ historical & active NBA players with no autocomplete dropdown, typo forgiveness, `10–100` pt continuous rarity scoring, and `1x–100x` combo odds.
  - Tiers: `Star 10–39` • `Solid 40–69` • `Deep Cut 70–89` • `Mythic 90–100`.
- **$15 Endless Dynasty (`/daily`):** Build a PG–C five under `$15` from a balanced board, simulate best-of-7 playoff series, gain `+$1` cap per ring, and defend until eliminated. **No visible OVR numbers** (removed to reward ball knowledge).

## Hosting, Auto-Deploy & Persistence
- **Primary (Auto-Deploys on push to `main`):** Google Cloud Run (`us-central1`, service `hoopduel`, `/Dockerfile`)
  - Live URL: `https://hoopduel-485273708777.us-central1.run.app`
  - **CRITICAL:** Keep Cloud Run **`max-instances = 1`** and **session affinity ON** while active multiplayer rooms live in server RAM.
  - Env vars (`DATABASE_URL`, etc.) live in Cloud Run & Render — **never** print, hardcode, or commit secrets.
- **Database:** Neon Postgres (`DATABASE_URL`) stores daily leaderboards, friend leagues, and `/match/:id` recaps. Without `DATABASE_URL`, `server/leaderboardStore.js` falls back to local `server/data/leaderboards.json` (gitignored).
- **Backup Host:** Render (`https://court-call-nba-draft.onrender.com`, manual deploy via `render.yaml`).
- **Daily Rollover Timezone:** Midnight **US Eastern Time (`America/New_York`)** in both `shared/soloEngine.js` (`getTodayDateKey`) and `server/leaderboardStore.js` (`sanitizeDateKey`).
- **Legacy Keys (DO NOT break):** Keep internal IDs `mode: 'deep-cut'`, `mode: 'deep-cut-duel'`, `hd_deepcut_v2`, `hd_deepcut_runs_v1`, `deepcut:*` socket events, and `ADSENSE_SLOT_DEEPCUT` intact so existing Neon Postgres leaderboards, user streaks, and archives stay valid.

## Commands (Node >= 20)
```bash
npm ci                     # Install dependencies
npm run build              # tsc --noEmit && vite build
npm run test:engine        # Runs all 24 engine + live Socket.IO test suites (scripts/verify-engine.mjs)
npm start                  # Starts Express + Socket.IO server (serves ./dist when built)
```
> Always delete `server/data/` after running `npm run test:engine` locally so test leaderboard files never linger or get committed.

## Key Repo Layout
```text
src/
  App.tsx                  # Routes (/, /shotclock, /deep-cut, /daily, /match/:id, guides), Socket.IO state & live presence
  types.ts                 # Shared TypeScript types + MODE_META
  index.css                # Tailwind v4 + Night Court theme + animations
  components/
    HomeScreen.tsx         # Side-by-side Today's daily games + Live drafts + Quick 1v1 live online/queue counter
    LobbyScreen.tsx        # Draft lobby, presets, Advanced Rules accordion
    AuctionStage.tsx       # Turn-based bidding desk, shot clock bar, Team Spin wheel
    RosterBoard.tsx        # Live & post-draft roster boards (2-col max compact layout for readability)
    PrepScreen.tsx         # Pre-game 240-min rotation, Closing 5 & trades
    ShowdownScreen.tsx     # Play-by-play sim (1x–8x), Draft Review (steals/overpays/grades), Rematch
    DeepCutGame.tsx        # Shotclock solo daily + endless mode
    DeepCutDuelStage.tsx   # Shotclock Duel live multiplayer mode
    DailyCapGame.tsx       # $15 Endless Dynasty (OVR intentionally hidden)
    PlayerCaricature.tsx   # Unified Set 2 static JPG lookup + harmonized SVG caricature fallback
    PlayerCard.tsx         # Avatar mode switcher (Art -> Jerseys -> Photos)
    AdSlot.tsx             # Hidden unless ADSENSE_PUB_ID & slot env vars are set
    GuidePages.tsx         # /how-to-play, /about, /contact
    LegalFooter.tsx        # /privacy, /terms (AdSense/fan-game disclosures)
  utils/
    avatarPrefs.ts         # Default avatar mode: 'caricatures' (Art)
    dailyArchive.ts        # 30-day archive helpers
    matchupCard.ts         # Canvas PNG share card generators
server/
  index.js                 # Express API, Socket.IO handlers, live presence/queue, OG tags, /robots.txt, /sitemap.xml, /ads.txt
  roomManager.js           # In-memory room state, auctions, bots, trades, Shotclock Duel, Draft Review
  leaderboardStore.js      # Postgres / local file fallback store (America/New_York default date keys)
shared/
  players.js               # 362 curated draft players + era/theme pools
  allPlayers.js            # 5,203 historical & active NBA directory (code-split chunk)
  currentSeasonStats.js    # 2026-27 season stats/OVRs
  gameEngine.js            # Roster slot fit, archetype synergy, bench unit, fatigue, matchup physics, simulation, Draft Review
  soloEngine.js            # Shotclock prompts/rarity/fuzzy lookup + $15 Dynasty bosses & simulation
  roomConstraints.js       # Mode/roster/pool guardrails
public/
  caricatures/*.jpg        # 26 unified Set 2 (Editorial Ink & Flat Gouache) 256×256 portraits
scripts/
  verify-engine.mjs        # 24 automated engine & Socket.IO E2E suites
Dockerfile                 # Multi-stage node:22-alpine build for Cloud Run (port 8080)
DEPLOY_CLOUD_RUN.md        # Cloud Run, Cloudflare, custom domain & AdSense checklist
```

## Aesthetic & Design Standards
- **Aesthetic ("Night Court"):** Near-black ink `#070B0C`, charcoal `#101516` / `#141A1B`, cream `#FFF6E7`, muted warm grey `#B7BDBB`, orange `#FF7900`, mint `#55F5C4`, amber `#FFB65F`, coral `#FF8C87`. Self-hosted athletic `Barlow Condensed` extra-bold italic headings, `Inter` supporting type, and `IBM Plex Mono` statistics (`/fonts/`). Original screenprinted basketball illustrations and orange fox mascot with mint backwards cap in `public/night-court/` (blended via `mix-blend-mode: lighten`). Dedicated `/rankings` page, seven-segment `DigitalReadout` Shotclock timer, and Night Court styling across all gameplay screens, dialogs, errors, and canvas share cards. See `NIGHT_COURT.md`.
- **Caricatures:** Unified style is **Set 2 — Editorial Ink & Flat Gouache** on `#F4F2EC` paper, **zero text, numbers, wordmarks, or NBA logos** on jerseys (AdSense/trademark safety).
  - Existing illustrated portrait library remains in `public/caricatures/`; maintain the registered IDs when Nano Banana produces approved additional portraits.
  - All other players fall back seamlessly to the harmonized SVG caricatures in `PlayerCaricature.tsx` (blank tank jerseys, bare shoulders, `#1C1917` ink, `#F4F2EC` curved bust fade).
  - Default `avatarMode` is `'caricatures'` (`Art`), never `cdn.nba.com` hotlinking.
- **Copy Voice:** Short, dry, human phrasing. Avoid robotic/AI-sounding messages (`"5,203-player database"`, `"entered the war room"`, `"Chaos!"`, excessive exclamation marks).

## Known Open Next Steps
1. **Expand Set 2 Caricatures (Nano Banana workflow only):** Have the owner’s Nano Banana pipeline generate remaining Top ~100 draft stars in **Set 2 (Editorial Ink & Flat Gouache)** using 3×3 grids, crop to `256×256` borderless `.jpg`, drop into `public/caricatures/`, and add their IDs to `ILLUSTRATED_CARICATURE_IDS` in `src/components/PlayerCaricature.tsx`.
2. **$15 Dynasty Fit Upgrade:** `simulateDynastySeries` already uses `calculateTeamMetrics` (skills, OOP penalties, archetype synergy, usage clash, chemistry), but does **not** yet apply player-vs-player head-to-head matchup physics (paint mismatches / wing clamps) or display a spoiler-free **Fit** verdict after each series.
3. **Daily `#` Counter:** `getDailyChallengeNumber` epoch is currently `2026-12-20 = #1` (`Dec 28 = #9`). Optionally reset epoch to public launch day or simplify Home card links from `Play today's #9 →` to `Play →`.
4. **Launch & Monetization:** Set a `$5/mo` GCP billing budget alert, attach a custom domain + Cloudflare proxy to Cloud Run, and configure `PUBLIC_URL`, `CONTACT_EMAIL`, `ADSENSE_PUB_ID`, and `ADSENSE_SLOT_*` env vars once AdSense is approved (see `DEPLOY_CLOUD_RUN.md`).

## Working Rules
- Always run `npm run build` and `npm run test:engine` before pushing to `main` (remembering that pushing to `main` auto-deploys to Cloud Run).
- Preserve mobile responsiveness (`390×844`, `0` horizontal overflow) alongside desktop (`1280×800`).
- Remove `server/data/` after running local tests.

