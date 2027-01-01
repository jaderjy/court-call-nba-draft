# HoopDuel

Live multiplayer NBA drafts and daily solo basketball games, built with React, TypeScript, Tailwind CSS, Express, Socket.IO, and Postgres.

- **Live site:** https://hoopduel.app (Google Cloud Run, `us-central1`; auto-deploys on push to `main`)
- **Current state and roadmap:** See [PROJECT_STATUS.md](./PROJECT_STATUS.md)
- **Agent / Contributor Guide:** See [AGENTS.md](./AGENTS.md)
- **Cloud Run & AdSense Setup:** See [DEPLOY_CLOUD_RUN.md](./DEPLOY_CLOUD_RUN.md)

## Games
- **Live Drafts (2–6 managers, friends or CPU bots):** Draft a roster from 362 curated players, then simulate the matchup. There are eight formats: Open Auction, Blind Auction, Mystery Stats, Sealed Bid, Team Spin, Draft Class, Salary Cap, and Snake Draft. The default is a $20 budget, five roster spots, and a best-of-7 series.
- **Final 24 (`/final-24`):** You are down 1 with 24 seconds left against a classic NBA defense. Add three players who fit the day's rule to two locked teammates, call a play, and score on win probability with a bonus for lesser-known picks. The daily puzzle allows three tries, and Free Play gives you new puzzles.
- **$15 Dynasty (`/15-dollar-dynasty`, also `/daily`):** Draft a G/G/F/F/FLEX five with team ratings hidden, starting from a $15 budget that some daily rules change. Set roles and defensive coverage, adjust after Game 2, and add coaches, systems, and free agents between playoff rounds. Win the title, then keep defending it. Play the daily board or a random one.

Final 24 replaced Shotclock, and the old `/shotclock` and `/deep-cut` links redirect to `/final-24`.

Daily puzzles roll over at **midnight US Eastern Time (`America/New_York`)**.

## Accounts

Accounts are optional, and every game can be played as a guest. Signing in with email, Google, or Discord syncs streaks and preferences across devices, and adds a GM profile page and spoiler-free compare links.

## Local Development

Requires Node.js 20 or later.

```bash
npm ci
npm run build
npm start
# Open http://localhost:3001
```

No environment variables are needed to run locally. Two optional services turn on with them:

- **Postgres:** Set `DATABASE_URL`. Without it, leaderboards are saved to `server/data/leaderboards.json`, which is gitignored.
- **Accounts:** Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`. Without them, sign-in is off and guest play still works.

Put them in a `.env.local` file at the repository root, which is gitignored. The server loads it outside production (Node.js 20.12 or later), and does not load a plain `.env`.

For hot reload, run `npm run dev:server` and `npm run dev:client` in two terminals, then open http://localhost:5173. Vite proxies API and Socket.IO traffic to port 3001.

## Automated Tests

```bash
npm run test:engine
```

Runs the 24 engine and live Socket.IO suites in `scripts/verify-engine.mjs`. Final 24, $15 Dynasty, accounts, and other areas have their own `scripts/verify-*.mjs` scripts, such as `node scripts/verify-final24.mjs`. Remove `server/data/` afterward if local runs created it.
