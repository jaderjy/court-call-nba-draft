# Dynasty v2.2 review register

This candidate was prepared against GitHub main commit `a71010fef1321582611d5ff40ff18bcd1d20374b`, tree `8283dcf2d3787eee36a705485e2409a4e71610d2`. It is a local review candidate.

| Area | Evidence | Status |
| --- | --- | --- |
| Historical chapters, cap rows and lineup legality | 160 chapters, including 141 additions. The 365-day and 1,095-day sweeps checked legal opening fives, cap enforcement, row spread, canonical identity and all 16 premium legends. | Core verified. Chapter-by-chapter portrait and subjective rating review still open. |
| Daily variety and seeded Random | 15 boards, 25 house rules, six Finals signatures, weekly rotation, no adjacent repeats or forbidden pairings in the scored sweeps. Two independent tabs loaded the same Random board from its share URL. | Core verified. Additional perk, style, utilisation and alternate-path targets remain open. |
| Opponents, coaching and box scores | Scheduled opponent rosters use real catalog players. Scouted lineups persist across the market. Fixed triggers include ambush, pivot, swing, counter and elimination. Ranked and practice both use the real simulation engine. | Phase and score accounting tests passed. Coaching balance and full Act II journeys need more coverage. |
| Calibration and ranked storage | Server calibrates before lineup-specific simulation, isolates its data and uses existing ranked attempt persistence. Local and Postgres restart-and-post checks cover JSONB-stable receipts. | Integrity verified. Championship balance remains a release blocker. |
| Draft, playoffs, GM Lab and sharing | Public state projects role traits, historical stats and actual game boxes. Only completed reports reveal permitted roster ratings. Spoiler-free text and seed links exercised in Chromium. | Browser draft, coaching, results and replay verified. Additional themes, zoom, download and offseason fixtures listed in the handoff. |
| Progression | Midnight Eastern boards, 3 a.m. ranked grace, local Best of 7, freezes and career styles. Existing storage keys and ranked v2 compatibility retained. | Both DST transitions verified. More browser fixtures needed for historical saves, streak freezes and progress from two open tabs. |
| Other modes | Build, 24 engine suites, Night Court, legacy Dynasty, release, and audit-specific tests exercised locally. | See evidence for the first live Snake timeout and retry. |
| Release | Local patch exported and checked against the exact base tree. | Held for Gemini review. |

## Data provenance

The new chapters use regular-season per-game and advanced season lines from the Basketball Reference dataset mirror. `server/dynastyChapterFacts.js` records the selected season and team rows with the numeric source fields. Chapter OVR and traits are HoopDuel game ratings. The prior variants and base catalog are preserved. Historical team abbreviations from the dataset appear in the season label. [Basketball Reference dataset mirror](https://github.com/sumitrodatta/bball-reference-datasets)

## Balance measurement

The soak samples legal opening builds. The Smart policy chooses a strong opening matchup build near the cutoff for the top quartile and uses no estimated tactical swing. The Elite policy ranks opening builds by modeled championship probability across all four opponents and accounts for a fractional coaching contribution. Both allow modeled between-round lifts, and neither is a substitute for measuring full sequential drafts, actual market decisions and coaching. The full-engine comparison reports opening game predictions and observations for a seeded subset. The two championship figures are model output and currently miss the requested ranges.
