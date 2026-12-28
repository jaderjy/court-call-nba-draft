# HoopDuel

Live multiplayer NBA auction drafts and daily solo basketball games — built with React, TypeScript, Tailwind CSS, Express, Socket.IO, and Postgres.

- **Live (Google Cloud Run, `us-central1`):** https://hoopduel-485273708777.us-central1.run.app *(auto-deploys on push to `main`)*
- **Agent / Contributor Guide:** See [AGENTS.md](./AGENTS.md)
- **Cloud Run & AdSense Setup:** See [DEPLOY_CLOUD_RUN.md](./DEPLOY_CLOUD_RUN.md)

## Modes
- **Live Drafts (2–6 players or vs CPU bots):** Blind Clue Auction, Open Auction Draft, Team Spin Auction, Draft Class Auction, Mystery Stat Sheet, Secret Sealed-Bid, Salary Cap Board, Random Team Snake, and Shotclock Duel.
- **Shotclock (`/shotclock`):** 7 daily or endless trivia prompts across 5,200+ NBA players with no autocomplete dropdown and `10–100` pt / `1x–100x` rarity scoring.
- **$15 Endless Dynasty (`/daily`):** Build a PG–C five under `$15` (no visible OVR numbers), simulate best-of-7 playoffs with team synergy & chemistry, and defend your title round by round.

Daily puzzles roll over at **midnight US Eastern Time (`America/New_York`)**.

## Local Development

```bash
npm ci
npm run build
npm start
# Open http://localhost:3001
```

## Automated Tests

```bash
npm run test:engine
```

Runs all 24 engine and live Socket.IO verification suites in `scripts/verify-engine.mjs`. Remove `server/data/` afterward if created by local test runs.
