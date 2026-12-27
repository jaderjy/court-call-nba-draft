# Deploying HoopDuel on Google Cloud Run + AdSense Setup

This repository is pre-configured to deploy on **Google Cloud Run** directly from GitHub (`jaderjy/court-call-nba-draft`) and to serve **Google AdSense** cleanly once your domain is approved.

---

## 1. Deploy to Google Cloud Run (Console — No Local CLI Required)

1. Open [Google Cloud Console → Cloud Run](https://console.cloud.google.com/run) and click **Deploy container → Service** (or **Create Service**).
2. Choose **Continuously deploy from a repository (Source or Function)** → connect GitHub → select **`jaderjy/court-call-nba-draft`**, branch **`main`**.
3. Build configuration:
   - Build Type: **Dockerfile** (uses `/Dockerfile` at repo root).
4. Service settings:
   - **Region:** Pick `us-central1` (US traffic) or `asia-southeast1` (Singapore/SEA traffic).
   - **Authentication:** **Allow unauthenticated invocations** (public website).
   - **Container Port:** `8080`
   - **Memory / CPU:** `512 MiB` / `1 vCPU` (ample for hundreds of concurrent players).
   - **Max instances:** **`1`** *(IMPORTANT: live multiplayer rooms are currently stored in server RAM, so keeping max instances at 1 ensures two friends in the same room code always land on the same server. When you scale past one container, add Redis.)*
   - **Min instances:** `0` for `$0/mo` idle (~1–2s wakeups), or `1` for zero cold starts (~$10–$20/mo).
   - **Concurrency:** `500`
   - **Request timeout:** `3600` seconds (60 min, max WebSocket lifetime).
   - **Session affinity:** **ON** (enabled).

---

## 2. Environment Variables

Set these under **Container → Variables & Secrets** in Cloud Run (or in Render if staying on Render):

| Variable | Required? | Description |
| --- | --- | --- |
| `DATABASE_URL` | **Yes** | Your Neon Postgres pooled connection string (keeps leaderboards, friend leagues, and `/match/:id` recaps persistent). |
| `PUBLIC_URL` | Recommended | Your custom domain, e.g. `https://hoopduel.com` (no trailing slash). Used for room invite links, `sitemap.xml`, `robots.txt`, and canonical URLs. |
| `CONTACT_EMAIL` | Recommended | Support/inquiries email displayed on `/contact` (e.g. `hello@hoopduel.com`). |
| `ADSENSE_PUB_ID` | After AdSense approval | Your publisher ID, e.g. `ca-pub-1234567890123456` (automatically serves `/ads.txt` and injects the AdSense script). |
| `ADSENSE_SLOT_HOME` | Optional | Ad unit slot ID for the bottom Home banner. |
| `ADSENSE_SLOT_SHOWDOWN` | Optional | Ad unit slot ID for the post-series Showdown footer banner. |
| `ADSENSE_SLOT_DEEPCUT` | Optional | Ad unit slot ID for the Deep Cut 7 summary screen. |
| `ADSENSE_SLOT_DYNASTY` | Optional | Ad unit slot ID for the $15 Endless Dynasty summary screen. |
| `ADS_TXT_CONTENT` | Optional | Override full `/ads.txt` text if you add other ad networks later. |

> While `ADSENSE_PUB_ID` and slot IDs are unset, all `<AdSlot />` containers stay completely hidden and `/ads.txt` returns `404`.

---

## 3. Custom Domain + Cloudflare + Billing Safety

1. **Buy a custom domain** (e.g. Cloudflare Registrar or Namecheap, ~$10–$15/year). Google AdSense rejects `*.onrender.com` and `*.run.app` subdomains.
2. **Attach the domain to Cloud Run** (Cloud Run → **Manage Custom Domains** or **Domain mappings**) and add the DNS records shown.
3. **Put Cloudflare (Free) in front:** Enable the orange-cloud proxy for your domain so static assets are cached at the edge, reducing GCP outbound bandwidth (egress) fees and blocking bot spikes.
4. **Set a GCP Billing Budget Alert:** Go to **Billing → Budgets & alerts** and create a `$5` or `$10` monthly alert with email notifications.

---

## 4. Google AdSense Approval Checklist

Already built into HoopDuel:
- Default avatars set to original **custom SVG jerseys** (no NBA.com hotlinking by default).
- Crawlable pages with real `<a href>` links and `<noscript>` fallback content: `/how-to-play`, `/about`, `/contact`, `/privacy`, `/terms`.
- Dynamic `/robots.txt`, `/sitemap.xml`, and env-driven `/ads.txt`.
- AdSense cookie / DoubleClick disclosure and opt-out links inside `/privacy`.
- Safe ad placement slots far away from live bidding and skip buttons.

After your custom domain is live:
1. Submit your domain in [Google AdSense](https://www.google.com/adsense/).
2. Set `ADSENSE_PUB_ID` in Cloud Run / Render and redeploy so `/ads.txt` and the verification script go live.
3. In AdSense **Privacy & messaging**, turn on Google's free **GDPR / EEA / UK consent message (CMP)** before serving personalized ads to EU/UK visitors.
4. Once approved, create responsive display ad units and paste their slot IDs into `ADSENSE_SLOT_HOME`, `ADSENSE_SLOT_SHOWDOWN`, `ADSENSE_SLOT_DEEPCUT`, and `ADSENSE_SLOT_DYNASTY`.
