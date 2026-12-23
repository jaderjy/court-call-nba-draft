# Court Call — NBA Draft Arena

Real-time multiplayer NBA auction draft games inspired by viral Blind Clue and Open Auction drafts, with **5-player** and **7-player (Bench Mode)** rosters, **Pay to Force on Opponent**, real NBA headshots, and simulated **1-Game / Best-of-3 / Best-of-5 / Best-of-7** Finals plus friend voting.

## Play With Friends Over the Internet (Instant)

Run one command to start the server AND open a free public HTTPS link (via `localhost.run` over built-in OpenSSH — no account needed, full WebSocket support):

```bash
npm run share
```

On Windows PowerShell (if script policy blocks `npm`):

```powershell
npm.cmd run share
```

The terminal prints a `PUBLIC INTERNET URL: https://...lhr.life`, and the **Copy Invite** button inside the Lobby automatically copies that public link (`https://.../?room=CODE`) so friends on any phone or PC can join in one click. *(Note: free `localhost.run` URLs periodically rotate; for a permanent 24/7 URL, deploy with `render.yaml` below.)*

## Local Development

```powershell
npm.cmd run build
npm.cmd start
# Open http://localhost:3001
```

## Run Automated Tests

```powershell
npm.cmd run test:engine
```

## Deploy 24/7 (Optional)

A ready-to-use `render.yaml` blueprint is included for free hosting on [Render](https://render.com) (push this folder to GitHub, connect the repo on Render, and it deploys with `npm install && npm run build` → `npm start` and health check `/api/health`). You can also deploy the same way on Railway or Fly.io.
