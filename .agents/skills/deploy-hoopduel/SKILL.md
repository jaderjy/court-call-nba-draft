---
name: deploy-hoopduel
description: >-
  Build, verify, and deploy HoopDuel changes to GitHub main (auto-deploying to Google Cloud Run)
  using the GitHub Git Data API via gh.cmd without local git or gcloud binaries. Use whenever a
  task is ready to ship or the user invokes /deploy-hoopduel.
---

# Deploy HoopDuel

HoopDuel auto-deploys to Google Cloud Run (`https://hoopduel-485273708777.us-central1.run.app`) whenever commits land on `jaderjy/court-call-nba-draft` `main`. Local `git.exe` and `gcloud` are not installed — deploy with [push-to-main.mjs](./scripts/push-to-main.mjs) via the GitHub Git Data API.

## Steps

1. **Build and test locally (use `npm.cmd` on Windows):**
   ```powershell
   npm.cmd run build
   ```
   Run the suites relevant to your changes (all before major feature ships):
   ```powershell
   npm.cmd run test:engine
   node scripts/verify-remediation.mjs
   node scripts/verify-release.mjs
   node scripts/verify-night-court.mjs
   ```
   Delete `server/data/` after local tests if created:
   ```powershell
   if (Test-Path server/data) { Remove-Item -Recurse -Force server/data }
   ```

2. **Dry-run the push (optional sanity check for multi-file deploys):**
   ```powershell
   node .agents/skills/deploy-hoopduel/scripts/push-to-main.mjs --dry-run <file1> <file2> ...
   ```

3. **Push changed files to `main`:**
   ```powershell
   node .agents/skills/deploy-hoopduel/scripts/push-to-main.mjs --message "<concise commit message>" <file1> <file2> ...
   ```
   - Use `--delete <relpath>` (repeatable) to remove tracked files.
   - The script verifies current `main` HEAD dynamically, asserts exact local-to-remote git blob SHA-1 parity for every uploaded file, and updates `refs/heads/main` with `force: false`.
   - Record the returned `newCommitSha` and `commitUrl`.

4. **Monitor Cloud Run auto-deploy:**
   Schedule a ~90-second timer (never use a shell `sleep` loop), then check:
   ```powershell
   & 'C:\Users\jiayu\.gemini\config\plugins\github\skills\github\scripts\gh.cmd' api "repos/jaderjy/court-call-nba-draft/commits/<newCommitSha>/check-runs" --jq '.check_runs[] | {name, status, conclusion, completed_at, html_url}'
   ```
   Repeat only if `status` is not yet `completed`, until `cloudrun-hoopduel-us-central1-jaderjy-court-call-nba-draft-muij` finishes with `conclusion === "success"`.

5. **Verify live endpoints (read-only only — never mutate production data):**
   ```powershell
   $r = Invoke-WebRequest -Uri 'https://hoopduel-485273708777.us-central1.run.app/' -UseBasicParsing
   $h = Invoke-RestMethod -Uri 'https://hoopduel-485273708777.us-central1.run.app/api/health'
   [pscustomobject]@{ homeStatus = $r.StatusCode; health = $h } | ConvertTo-Json -Depth 4
   ```
   Confirm `homeStatus` is `200`, `health.ok` is `true`, and `health.leaderboardStorage` is `"postgres"`.
