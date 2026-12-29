# Night Court Release Notes (Development Branch `night-court`)

The approved Night Court sports-poster identity supersedes Hoops Ledger visual styling across the entire application.

## Design System
- Palette: near-black ink canvas `#070B0C`, charcoal `#101516` / `#141A1B`, cream `#FFF6E7`, muted warm grey `#B7BDBB`, orange primary `#FF7900`, mint accent `#55F5C4`, amber `#FFB65F`, coral `#FF8C87`.
- Typography: self-hosted `Barlow Condensed` extra-bold italic athletic headings, `Inter` body copy, and `IBM Plex Mono` numerical data (loaded from `/fonts/`).
- Artwork: original screenprinted fox mascot, draft-stage art (`draft-stage.jpg` / `draft-stage-mobile.jpg`), eight draft-format illustrations, Shotclock art (`shotclock.jpg`), and favicon in `public/night-court/`, blended seamlessly into `#070B0C` via `mix-blend-mode: lighten`. Zero NBA logos. Zero new player portraits generated.
- All secondary views, live drafts (all 8 formats), Shotclock, Shotclock Duel, `$15 Dynasty`, Reveal Ceremony, Prep, Live Showdown, Final Showdown, Match Recaps, Rankings, Guides, Legal pages, loading/error/disconnected banners, and canvas share cards follow Night Court styling with high contrast.
- Seven-segment `DigitalReadout` component displays server-authoritative Shotclock timers.

## Preserved Guarantees
- Every existing mode ID (`deep-cut`, `deep-cut-duel`, etc.), server clock, ranked daily rule, ET midnight rollover (`America/New_York`), persistence key (`hd_deepcut_v2`, `hd_deepcut_runs_v1`, `hd_dynasty_v1`, `hd_dynasty_runs_v1`, `cc_name`, `cc_tok_*`, `hd_active_room_v1`), socket event (`deepcut:*`, `room:*`, `auction:*`, `queue:*`, `presence:*`), matchmaking behavior, AdSense/analytics config, and Cloud Run / Neon architecture remain intact.
- Genuine server-based online presence deduplicates duplicate browser tabs using `presenceId`.
- Featured `$15 Dynasty` homepage cards are sourced from the genuine daily board (`/api/daily-feature`), only use finished portraits in `public/caricatures/`, expose no hidden OVR ratings, and fall back to an intentional 5-position board when portraits are unavailable.
- Endless Shotclock and Random Dynasty remain accessible inside `/shotclock` and `/daily` without being promoted on the homepage. No payment UI or paywalls are implemented.

## Verification
- Automated scripts: `npm run build`, `npm run test:engine` (24 suites), `node scripts/verify-remediation.mjs`, `node scripts/verify-release.mjs`, `node scripts/verify-night-court.mjs`, and `node scripts/verify-live-remediation.mjs <loopback-url>`.
- Production is untouched. Never deploy from `night-court` without explicit owner approval.
