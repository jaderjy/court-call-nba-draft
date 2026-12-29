# HoopDuel `$15 Dynasty` v2 Specification

Status: **Locked for implementation** (Two-Act Tactical Basketball Roguelike).

## Design Authority & Repo Baseline
- Read `AGENTS.md` and `DESIGN.md` first. Style all UI strictly with **Editorial Broadcast** tokens (Arena Slate dark default + Editorial Paper light mode, `Barlow Condensed` display / `Inter` UI / `IBM Plex Mono` tabular numerals, Hardwood Orange `#E85D22` primary CTA, zero pure `#000000` canvases or `#FFFFFF` portrait boxes).
- Deploy via `.agents/skills/deploy-hoopduel/SKILL.md` (`push-to-main.mjs`) once all soak tests, regression suites, and visual QA pass.

---

## Core Design Spec (All Decisions Locked)

### 1. Two-Act Tournament Loop & Cap Economy
- **Act I — Championship Run (Rounds 1–4):**
  - R1 First Round (`$15`) → R2 Conf. Semis (`$17`) → R3 Conf. Finals (`$19`) → R4 NBA Finals (`$21`).
  - Winning R1–R3 advances you through the playoffs (**0 Rings** yet).
  - Winning **R4 (NBA Finals)** awards **Ring #1** and displays a Championship Victory Banner, share-card prompt, and an immediate **"Defend Your Title →"** button.
- **Act II — Optional Endless Title Defense (Rounds 5+):**
  - Each series win defends the crown and adds `+1 Ring` (R5 win = Ring #2 / Back-to-Back, R6 = Ring #3 / Three-Peat, etc.).
  - Cap ramp: `+$2` per Act I win (`$15 → $17 → $19 → $21`), `+$1` per Act II win up to `$25` (`$22 → $23 → $24 → $25` at R8).
  - Surplus past `$25`: `+0.50` **Dynasty Momentum** Team OVR per win (capped at `+1.50` total).
- **Tighter "Earned Ring" Difficulty Curve:**
  - Ring #1 must feel genuinely earned — not an automatic daily freebie.
  - Tune `bossTargets(round)` against the real engine via the 10,000-seed Monte Carlo soak test (gates below) so Casual players rarely clear Act I (`~3–5%`), Smart synergy players win Ring #1 roughly `25%–35%` of days, and Elite counter-builders + smart mid-series coaches win Ring #1 `55%–65%` of days and push into R7–R10 (`4–7 Rings`) before hitting an accelerating endgame wall by R11–R12.

### 2. Roster Rules: `G / G / F / F / FLEX` + "Scout on the Court" Information Model
- Preserve the iconic **5×5 board** (`$5–$1` rows, `PG / SG / SF / PF / C` columns as a sorting guide) so Round 1 stays readable in 5 seconds.
- Show a compact dual-position pill (`SG/SF`, `PF/C`) only on multi-eligible players (`player.eligiblePos` in `shared/players.js`).
- Pin a sticky bottom Lineup Dock: `[G] [G] [F] [F] [FLEX]` + remaining budget. Tapping a player auto-assigns all selected players across `5! = 120` permutations to the lowest-penalty legal layout; allow manual slot swap if desired. Keep **100% sell-back refunds**.
- **3-Tier Out-of-Position (OOP) Penalty (in Player OVR; ÷5 for Team OVR):**
  - `0` — Primary slot match (`PG/SG → G`, `SF/PF → F`, anyone → `FLEX`).
  - `-1` — Secondary eligibility (`eligiblePos.slice(1)`) or adjacent stretch (`SF → G`, `SG/C → F`).
  - `-5` — Severe mismatch (`PG → F`, `C → G`) with a clean amber/red slot badge warning.
- **"Scout on the Court" (Keep Drafting a Real Basketball IQ Challenge):**
  - **During drafting:** **Hide exact live Team OVR and hide live fit/trap warnings.** Players must read spacing, playmaking, rim protection, and ball-dominance using basketball knowledge — never clicking cards while watching a green OVR calculator tick up.
    - *Only two exceptions shown in the dock:* (1) severe `-5` OOP slot badge warning, and (2) a simple `Active` / `Needs X` check pill on conditional **Perks** the player explicitly drafted.
  - **Under the hood (evaluated in sim & revealed on the court):**
    - *Anti-synergy traps:* **Usage Clash** (`-2.0` for 3+ heliocentric / low off-ball stars), **Clogged Paint** (`-1.5` for 2+ non-shooters), **No Rim Anchor** (`-2.0` interior/rebounding punish vs. paint-heavy teams if you skip a rim-protecting big via `FLEX`), **No Floor General** (`-1.5` if nobody has strong playmaking).
    - *Positive combos:* **5-Out Spacing**, **Wing Clamps**, **Inside-Out Duo**, **Playmaking Hub**.
  - **On-court reveal:** Every triggered flaw or strength is surfaced in plain, natural coaching language during the **Games 1–2 Series Diagnostic** so losses are always fair, readable, and actionable.

### 3. Interactive Best-of-7 Series (Mid-Series Adjustments + Clutch Call)
Replace single-click passive 7-game auto-sim with **2–3 fast tactical beats** (~25–35s per series):
- **Beat 1 — Sim Games 1 & 2:** Display scores + a sharp 1–2 line **Series Diagnostic** explaining *why* the series looks the way it does (surfacing any Usage Clash, Clogged Paint, No Rim Anchor, Boss matchup edge, or opponent star going off).
- **Mid-Series Coaching Adjustment (Before Game 3):** Choose **1 tactical adjustment** for Games 3–7, each with a real upside *and* real risk:
  1. **Double the Star** — Cools off the Boss's top scorer, *but* boosts opponent 3PT spacing (great vs. *Iso Superteam*, dangerous vs. *Splash Dynasty*).
  2. **Crash the Glass** — Patches rebounding / *No Rim Anchor* / Paint Mismatch deficits, *but* gives up transition buckets to fast/small-ball bosses.
  3. **Push the Pace** — Punishes slow twin-big lineups with tempo & spacing, *but* softens half-court defense.
  4. **Attack the Weak Link** — Hunts the Boss's lowest-Defense starter for extra offense, *but* risks turnovers against elite rim protectors.
  5. **Stay the Course** — Locks in your existing identity with a small stability bonus (no tradeoff; ideal when up `2–0`).
- **Beat 2 — Sim Games 3–5:** Series resolves if someone hits 4 wins (`4–0`, `4–1`), or pauses if entering Game 6/7.
- **Beat 3 — Clutch Call (Game 6 or Game 7 only):** When facing elimination or tied `3–3`, pause for 1 quick **Clutch Call** (*Feed Your Closer* / *Lockdown Stop* / *Trust the System*) before resolving the finish.

### 4. Telegraphed Boss Archetypes (5 Archetypes With Real Rules) & Daily House Rule
- **5 Boss Archetypes** built from real `shared/gameEngine.js` player tags (`isSpacer`, `isRimProtector`, `isWingStopper`, `isBallDominant`, etc.):
  1. **Paint Bruisers** (*Bully Ball*): Extra interior punish if you lack a Rim Anchor; vulnerable to *5-Out Spacing* + *Push the Pace*.
  2. **Splash Dynasty** (*Rainmakers*): Extra 3PT burst unless you bring *Wing Clamps* or slow pace (*Grit & Grind*).
  3. **Iso Superteam** (*Closer Tax*): Strong Game 5–7 clutch edge unless you *Double the Star* or bring a Lockdown Wing.
  4. **Lockdown Factory** (*Half-Court Grind*): Amplifies *Usage Clash* penalties; beaten by high playmaking / off-ball movement.
  5. **Small-Ball Chaos** (*Full-Court Press*): Punishes lineups without a Floor General; beaten by dominating the glass.
- Guarantee during daily board/FA generation that every Boss's telegraphed weakness is counterable by `≥2` purchasable players across `baseBoard ∪ FA offers`.
- **Daily House Rule / Era Twist:** Stamp **1 short date-seeded rule** at the top of each daily board (e.g., *90s Hand-Checking: Defense & Rim Protection +25%*, *Pace & Space Era: Spacing bonus +1.2, Clogged Paint hurts more*, *Clutch Playoffs: Tighter Game 5–7 swings*, *Deep Bench Economy: Start at $14, +$2.50 / +$3 early ramp*, etc.) so days feel distinct right out of the gate.

### 5. Per-Player Continuity Stacks & Single Compact Offseason Screen
- **Continuity Stacks:** Each returning starter earns `+1` Stack (`+0.15` Team OVR/stack, max `3` stacks = `+0.45`/player; max `4` with *Dynasty Core* Tier II). Swapping one starter only resets that player's stack. Display compact `🔥1 / 🔥2 / 🔥3` badges on returning starters.
- **One Compact Offseason Screen After Every Win:**
  1. **Next Boss Scouting Card** — Name, Round, Archetype Rule, Strength, Scouted Weakness.
  2. **Pick 1 of 3 Playoff Perks / Coaching Schemes:**
     - Hold up to **4 Playoff Perks** + **1 swappable Coaching Scheme**.
     - **12-Modifier Catalog** (9 Perks + 3 Schemes, each with **Tier I** and **Tier II**):
       - *Perks:* **Cap Spike** (`+$2` cap; past `$25` adds Momentum), **Five-Out Pace** (all 5 shoot 3s or max height ≤6'9"), **Twin Towers Tax** (2+ PF/C eligible), **Ball-Movement Clinic** (eliminates Usage Clash + Off-Ball boost), **Wing Switch Army** (3+ SG/SF/PF eligible; dampens top opposing scorer), **Dynasty Core** (lifts Continuity `0.15 → 0.22`/stack; Tier II lifts max stacks `3 → 4`), **Clutch DNA** (Games 5–7 boost; Tier II adds Games 1–4 floor), **Draft Wire** (expands future FA offers `3 → 4` choices and softens OOP `-1 → 0`, `-5 → -2.5`), **Playoff Whistle** (boosts Paint Mismatch offense + foul pressure).
       - *Coaching Schemes (1 swappable slot):* **7 Seconds or Less** (offense/spacing up, defense down), **Grit & Grind** (defense/rebounding up, lowers upset variance), **Switch-Everything Iso** (top closer boost + half-court D, small off-ball hit).
     - Seed 2 Perks + 1 Scheme in R2–R4; in **Act II (R5+)** always guarantee at least **1 Tier II Upgrade** for an already-held Perk or Scheme so Endless rounds R6–R12 keep offering meaningful choices after hitting `$25`. If all 4 Perk slots are full and picking a new Perk, provide a clean 1-click slot replacement.
  3. **Recruit 1 of 3 Seeded Free Agents (Low-RNG 3-Choose-1):**
     - Offer **3 seeded Free Agents** covering distinct roles (**Guard · Wing · Big**), with at least 1 directly countering the upcoming Boss's weakness.
     - Priced `$4–$5` in Act I (`R2–R3`) and guaranteed **`$5` superstars** in Act II (`R4+`).
     - Picking 1 permanently unlocks them on a compact **Free Agent Shelf** beneath the 5×5 board (zero duplicates, zero 27-card drawer bloat; everyone on today's daily board sees the exact same seeded 3-player choices).
  4. **Retool Lineup & Sim Series** (sticky dock + Continuity trade-offs + Sim CTA).

### 6. Explicitly Deferred from v1
- Do NOT implement 4–0 Sweep Rerolls, Mastery Ribbons, Community "Chalk vs. Unicorn" Meta Reveal, or 1v1 Dynasty Duel.

---

## Architecture, Anti-Cheat & UI Requirements

1. **Deterministic Shared Engine (`shared/dynastyEngine.js` wired cleanly with `shared/soloEngine.js` & `shared/gameEngine.js`):**
   - BigInt-free **`sfc32`** PRNG seeded from domain-separated **SHA-256** strings (`hoopduel:dynasty:v2:${dateKey}:...`) with 100% browser/Node parity.
   - Pre-series modifier pass on top of `calculateTeamMetrics()` + `simulateDynastySeries()` supporting step-by-step beat resolution (Games 1–2 → Adjustment → Games 3–5 → optional Clutch Call → Game 6–7) and returning plain-English basketball diagnostics.
2. **Server-Authoritative Ranked Daily Flow (`server/index.js`, `server/rankedDaily.js`, `server/leaderboardStore.js`):**
   - Mirror the existing Shotclock Postgres attempt pattern (`/api/shotclock/attempt`) with a Dynasty attempt endpoint (e.g. `POST /api/dynasty/attempt`) keyed by `(dateKey, clientId)`.
   - First daily run (`attemptIndex === 1`) is **Ranked**; replays on the same date automatically run as **Unranked Practice** with colloquial, human copy.
   - Server validates cap, player pool (`baseBoard ∪ recruitedFA`), `G/G/F/F/FLEX` slot legality, seeded Perk/Scheme/FA offers, mid-series adjustment / clutch call actions, and runs game RNG with an HMAC-SHA256 secret seed (`process.env.DYNASTY_DAILY_SECRET` with safe dev fallback) so DevTools seed-fishing is impossible.
   - Store canonical action log + SHA-256 receipt in Postgres (and JSON file fallback when `DATABASE_URL` is unset).
   - Keep **Random Practice** and **Archive Practice** working smoothly.
3. **Leaderboard & Compatibility:**
   - Single continuous daily leaderboard for `mode = 'dynasty'` ranked by `(1) Rings Won`, `(2) Furthest Round Reached`, `(3) Total Game Wins`.
   - Update `DailyLeaderboardPanel.tsx` formatting for Dynasty v2 (e.g. `🏆 3 Rings · R7 · 24–11` or `Conf. Finals · 8–6` when 0 rings).
   - Safely migrate existing `localStorage` keys (`hd_dynasty_v1`, `hd_dynasty_runs_v1`) and preserve zero `ovr`/`ratings` leakage on `/api/daily-feature`.
4. **UI Polish & Share Card (`src/components/DailyCapGame.tsx`, `src/night-court.css`, `src/components/HomeScreen.tsx`, `src/components/GuidePages.tsx`, `src/utils/matchupCard.ts`):**
   - Replace legacy light-mode inline Tailwind colors in `DailyCapGame.tsx` with `DESIGN.md` Editorial Broadcast tokens so both Dark and Light modes look cohesive.
   - Spoiler-free share card (Act I + Defense round-by-round emoji scores, Rings, W-L, Perk icons, zero player names) + updated downloadable card.
   - Update homepage `$15 Dynasty` blurb and Rules/How to Play copy concisely.

---

## Mandatory Verification & Soak-Test Gates (Must Pass Before Deploy)

1. **10,000-Seed 3-Bot Monte Carlo Soak Test (`scripts/soak-dynasty.mjs`) against the REAL engine:**
   - **Naive Highest-OVR Bot** (ignores fit traps + random mid-series calls): `~1.0–1.5` mean rounds cleared, **`≤8%` Ring #1** (target ~3–5%).
   - **Smart Synergy Bot** (avoids fit traps + solid perks + reasonable adjustments): **`25%–35%` Ring #1**, `~2.4–3.2` mean rounds cleared.
   - **Elite Counter-Builder + Coach Bot** (optimizes counters, FA recruits, continuity, perks, and optimal mid-series/clutch calls): **`55%–65%` Ring #1**, pushes to **R7–R10 (`4–7 Rings`)** on strong runs, and **`0%` clearing R14+**.
   - **Perk & Adjustment Pick-Rate Audit:** No single Perk > `65%` or < `10%` pick rate; no single Mid-Series Adjustment dominates every boss archetype. Tune weights/`bossTargets` until all gates pass.
2. **Full Regression & Anti-Cheat Suite:**
   - `npm.cmd run build`
   - `npm.cmd run test:engine`
   - `node scripts/verify-remediation.mjs`
   - `node scripts/verify-release.mjs`
   - `node scripts/verify-night-court.mjs`
   - Unit + anti-cheat tests covering `≥2,700` legal `$15` lineups, zero base/FA duplicates, `≥2` Boss counter options per round, browser/Node PRNG parity, and server rejection of tampered cap/slot/FA/perk/adjustment/replay payloads.
3. **Real Browser Visual & Responsive QA:**
   - Inspect screenshots at `1440×900` (dark + light), `390×844`, and `320×568` across Build Board, Games 1–2 Diagnostic + Mid-Series Adjustment, Clutch Call, Offseason (Boss Scout + Perks/Schemes + 3-Choose-1 FA), Act I Finals Banner (`Defend Your Title →`), Act II Endless, and Summary/Share Card. Zero clipping or horizontal overflow.
4. **Clean Up & Deploy:**
   - Remove temporary `server/data/` and QA artifacts from repo.
   - Push to `main` via `.agents/skills/deploy-hoopduel/SKILL.md` (`push-to-main.mjs`), confirm Cloud Run check-run `success`, and verify live `GET /`, `GET /api/health`, and `GET /api/daily-feature`.
