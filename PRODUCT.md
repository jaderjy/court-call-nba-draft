# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- **Primary (confirmed by the owner, 2027-01-02):** groups of friends who love the NBA, drafting against each other in a live room, on phones or computers. Live drafts come first.
- Secondary: the same people playing the daily solo games.
- Confirmed: only the owner's friends play today (January 2027). The site has not been publicly launched.

## Product Purpose
HoopDuel is a browser NBA draft game. People draft a team under a budget, then see it play out in a simulated matchup or playoff run. The owner's goal is to finish the site and make it a better product and a better game.

## Positioning
Live drafts for 2 to 6 managers (friends or CPU) across eight formats, plus daily solo games on the same player pool. Drafted teams are simulated game by game, so the draft has a result.

## Operating Context
- Live drafts are timed and shared, with bidding and chat happening at once.
- Daily games roll over at midnight US Eastern. Friends compare results.
- Sign-in is optional. Every game can be played as a guest.

## Capabilities and Constraints
- Live drafts: Open Auction, Blind Auction, Mystery Stats, Sealed Bid, Team Spin, Draft Class, Salary Cap, Snake Draft. Default is a $20 budget, five roster spots and a best-of-7 series.
- $15 Dynasty (`/15-dollar-dynasty`): a daily and free-play team builder. Player overall ratings are hidden on purpose.
- Final 24 (`/final-24`): **frozen by the owner on 2027-01-01.** No features, fixes, refactors or visual polish to its files, routes or assets until the owner reopens it.
- Dark only. The light theme is off in `src/utils/themePrefs.ts`, although `DESIGN.md` still calls light the default.
- Pushing to `main` deploys the live site and ends live drafts. The owner approves each release.
- Keep files in `public/night-court/` and the legacy internal IDs listed in `AGENTS.md`.

## Brand Commitments
- Name: HoopDuel, with the `HoopBrandMark` logo.
- No fox mascot and no graphics that look AI-made. Build visuals from type, team colors, real stats and game UI.
- The draft day arena image stays. The live draft must not reuse the Final 24 arena.
- No flashing or pulsing in the live draft.
- No fake controls: anything that looks playable must work.
- Copy is plain, short and literal. Rules are in `.agents/rules/ui-design.md`.
- No NBA or team logos. Do not generate new player portraits.

## Evidence on Hand
- Real player data and statistics in `shared/`, and caricatures in `public/caricatures/`.
- No testimonials, press or public user numbers. Do not invent any.

## Product Principles
- Rules stay simple for players.
- A new player should know what to do at a glance.
- On phones, a game screen should fit without scrolling up and down.
- Show real game content, not demonstrations that do nothing.

## Accessibility & Inclusion
Project rules already ask for WCAG AA contrast, reduced-motion support and layouts that hold at 320px wide.
