---
name: deploy-hoopduel
description: >-
  Build, verify, and deploy HoopDuel changes to GitHub main (auto-deploying to Google Cloud Run)
  using the GitHub Git Data API via gh.cmd. Use ONLY when the owner types /deploy-hoopduel or says
  to put something live. Finishing a task is never a reason to use it.
---

# Deploy HoopDuel

**Stop unless the owner asked, in this chat, to put this on the live site.** Finished tasks go to their own branch (see Saving Work in `AGENTS.md`), and Claude releases them. Pushing needs `--owner-approved`.

HoopDuel auto-deploys to Google Cloud Run (`https://hoopduel-485273708777.us-central1.run.app`) whenever commits land on `jaderjy/court-call-nba-draft` `main`. Local `git.exe` and `gcloud` are not installed — deploy with [push-to-main.mjs](./scripts/push-to-main.mjs) via the GitHub Git Data API.

## Steps

1. **Sync project state docs:**
   - Update `PROJECT_STATUS.md` so **Shipped & Live Right Now**, **Pending Roadmap**, and **Discussed Strategy & Open Decisions** match the changes being deployed (and any settled decisions from the session).
   - Update `AGENTS.md`, `DESIGN.md`, or `.agents/rules/*.md` if architecture, key files, verification commands, tokens, or rules changed.
   - Include all updated doc files in the `push-to-main.mjs` file list below.

2. **Build and test locally (use `npm.cmd` on Windows):**
   ```powershell
   npm.cmd run build
   ```
   Run the suites relevant to your changes (all before major feature ships):
   ```powershell
   npm.cmd run test:engine
   node scripts/verify-dynasty-v3.mjs
   node scripts/verify-remediation.mjs
   node scripts/verify-release.mjs
   node scripts/verify-night-court.mjs
   ```
   Delete `server/data/` after local tests if created:
   ```powershell
   if (Test-Path server/data) { Remove-Item -Recurse -Force server/data }
   ```

3. **Dry-run the push (optional sanity check for multi-file deploys):**
   ```powershell
   node .agents/skills/deploy-hoopduel/scripts/push-to-main.mjs --dry-run <file1> <file2> ...
   ```

4. **Push changed files to `main`:**
   ```powershell
   node .agents/skills/deploy-hoopduel/scripts/push-to-main.mjs --owner-approved --message "<concise commit message>" <file1> <file2> ...
   ```
   - Use `--delete <relpath>` (repeatable) to remove tracked files.
   - The script verifies current `main` HEAD dynamically, asserts exact local-to-remote git blob SHA-1 parity for every uploaded file, and updates `refs/heads/main` with `force: false`.
   - Record the returned `newCommitSha` and `commitUrl`.

5. **Monitor Cloud Run auto-deploy:**
   Schedule a ~90-second timer (never use a shell `sleep` loop), then check:
   ```powershell
   & 'C:\Users\jiayu\.gemini\config\plugins\github\skills\github\scripts\gh.cmd' api "repos/jaderjy/court-call-nba-draft/commits/<newCommitSha>/check-runs" --jq '.check_runs[] | {name, status, conclusion, completed_at, html_url}'
   ```
   Repeat only if `status` is not yet `completed`, until `cloudrun-hoopduel-us-central1-jaderjy-court-call-nba-draft-muij` finishes with `conclusion === "success"`.

6. **Verify live endpoints (read-only only — never mutate production data):**
   ```powershell
   $r = Invoke-WebRequest -Uri 'https://hoopduel-485273708777.us-central1.run.app/' -UseBasicParsing
   $h = Invoke-RestMethod -Uri 'https://hoopduel-485273708777.us-central1.run.app/api/health'
   [pscustomobject]@{ homeStatus = $r.StatusCode; health = $h } | ConvertTo-Json -Depth 4
   ```
   Confirm `homeStatus` is `200`, `health.ok` is `true`, and `health.leaderboardStorage` is `"postgres"`.
