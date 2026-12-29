# Dynasty v2.2 review register

This candidate was prepared against GitHub main commit `a71010fef1321582611d5ff40ff18bcd1d20374b`, tree `8283dcf2d3787eee36a705485e2409a4e71610d2`. It is a local review candidate.

| Area | Evidence | Status |
| --- | --- | --- |
| Historical chapters, cap rows and lineup legality | 160 chapters, including 141 additions. The 365-day and 1,095-day sweeps checked legal opening fives, cap enforcement, row spread, canonical identity and all 16 premium legends. | Core verified. Chapter-by-chapter portrait and subjective rating review still open. |
| Daily variety and seeded Random | 15 boards, 25 house rules, six Finals signatures, weekly rotation, no adjacent repeats or forbidden pairings in the scored sweeps. Two independent tabs loaded the same Random board from its share URL. | Core verified. Additional perk, style, utilisation and alternate-path targets remain open. |
| Opponents, coaching and box scores | Scheduled opponent rosters use real catalog players. Scouted lineups render open by default with playoff-round labels only (no corny team names). Fixed triggers include ambush (updated for R17 rounds 1–2), pivot, swing, counter and elimination. Roster-aware `adjustmentSwing` checks both opponent archetype and your own roster traits. | Verified. |
| Calibration and ranked storage | Board-Par calibration anchors off opening-cap legal builds with `POWER_TO_MARGIN = 0.95`, balanced multi-archetype identity bonuses, `cap-spike` filtered at `$24+` with overflow momentum, and hardened `soak-dynasty-variety.mjs` gates. Local restart-and-post checks cover JSONB-stable receipts. | Verified (1,095-day soak passed all gates). |
| Draft, playoffs, GM Lab and sharing | Public state projects role traits, historical stats and actual game boxes. Only completed reports reveal permitted roster ratings. Duplicate mobile CSS media query removed for readable `.dv-rule-sheet` and open `.dv-scout` layouts. | Verified in Chromium. |
| Progression | Midnight Eastern boards, 3 a.m. ranked grace, local Best of 7, freezes and career styles. Existing storage keys and ranked v2 compatibility retained. Trap OVRs aligned globally in `shared/players.js`. | Verified (both DST transitions). |
| Other modes | Build, 24 engine suites, Night Court, legacy Dynasty, remediation, and release tests exercised locally. | Verified. |
| Release | Consolidated onto `main` after PR #1 review fixes. | Deployed. |

## Data provenance

The new chapters use regular-season per-game and advanced season lines from the Basketball Reference dataset mirror. `server/dynastyChapterFacts.js` records the selected season and team rows with the numeric source fields. Chapter OVR and traits are HoopDuel game ratings. The prior variants and base catalog are preserved. Historical team abbreviations from the dataset appear in the season label. [Basketball Reference dataset mirror](https://github.com/sumitrodatta/bball-reference-datasets)

## Balance measurement

Verified 1,095-day soak (`node scripts/soak-dynasty-variety.mjs 1095`):
- **Calendar & Pool:** 160 chapters (141 new), 356 distinct identities, 15 board layouts, 25 rules, 6 Finals signatures, zero adjacent repeats, Friday Classic `50.00%`, lag-30 mean Jaccard `8.31%`.
- **Difficulty Model:** Smart Ring #1 **`26.53%`** (target `25–35%`), Elite Ring #1 **`60.13%`** (target `55–65%`), skill gap **`33.60%`** (`>= 22%`), Elite outliers **`2.19%`** (`<= 3%`).
- **Diversity:** Build-style normalized entropy `H_norm = 0.660` (9 styles, `>= 0.65`), alternate-build hit rate **`95.43%`** (`209/219`, `>= 50%`).
- **Full-engine check:** 256 opening games — projected **`70.23%`** vs. observed **`71.88%`**.
- **Timing (win32/x64, Node v26.13.1):** cold p50 `29.08ms`, p95 `131.68ms`, warm p95 `0.0051ms`.
