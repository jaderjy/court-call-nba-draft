# HoopDuel Design System — Warm Editorial Broadcast

This document locks in the **Warm Editorial Broadcast** design system so future updates stay cohesive across Warm Paper Light (default) and Warm Espresso Dark modes.

> **The site is dark only (2027-01).** `LIGHT_THEME_ENABLED` is false in `src/utils/themePrefs.ts`. Light mode values below are kept for reference. Don't build or check light mode.


## Shared Layout Container
- Single source of truth: `export const CONTAINER = 'mx-auto w-full max-w-[1240px] px-5 sm:px-6 lg:px-8';` (`src/utils/layout.ts`, CSS var `--hd-container-max: 1240px`).
- Applied identically to the inner row of TopBar, LegalFooter, Dynasty sticky bottom dock, and every route (`/` Home, `/15-dollar-dynasty`, `/final-24`, `/rankings`, Lobby, Live Auction Stage, and all guide/legal pages).

## Color Tokens

### Light Mode (Default — Warm Paper)
| Token | Value | Role |
| --- | --- | --- |
| `--bg-canvas` | `#F6F3EC` | Global warm-paper page canvas |
| `--surface-card` | `#FFFFFF` | Primary cards and tiles |
| `--surface-pill` | `#EFEAE0` | Segmented pills, chips, secondary surfaces |
| `--surface-hover` | `#E8E2D6` | Hover lift and inset wells |
| `--surface-input` | `#F0EBE1` | Text inputs and recessed fields |
| `--border-subtle` | `rgba(28, 25, 23, 0.12)` | Quiet structural borders |
| `--border-strong` | `rgba(28, 25, 23, 0.24)` | Active/emphasized edges |
| `--text-primary` | `#1C1917` | Headlines, titles, primary ink |
| `--text-secondary` | `#57534E` | Descriptions, subheads, inactive nav |
| `--text-tertiary` | `#666059` | Metadata, footer links, captions |
| `--disabled-bg` / `--disabled-ink` | `#E5E0D8` / `#78716C` | Flat neutral disabled primary buttons |

### Dark Mode (`[data-theme="dark"]` — Warm Espresso)
| Token | Value | Role |
| --- | --- | --- |
| `--bg-canvas` | `#12100E` | Global warm-espresso page canvas |
| `--surface-card` | `#1A1714` | Elevated cards |
| `--surface-pill` | `#24201C` | Pills and secondary buttons |
| `--surface-hover` | `#2B2621` | Hover lift and active tiles |
| `--surface-input` | `#141210` | Recessed text inputs |
| `--border-subtle` | `rgba(255, 244, 228, 0.12)` | Subtle warm stone edges |
| `--border-strong` | `rgba(255, 244, 228, 0.22)` | Emphasized warm edges |
| `--text-primary` | `#F5F1EA` | Primary ink |
| `--text-secondary` | `#B8B0A4` | Secondary ink |
| `--text-tertiary` | `#958D81` | Tertiary captions |
| `--disabled-bg` / `--disabled-ink` | `#2A2520` / `#8C8378` | Flat neutral disabled primary buttons |

### Shared Accents (Both Modes)
- **Primary CTA:** `--accent-court: #D24B0C` (hover `#B83E08`) with crisp `#FFFFFF` ink (`--primary-ink`) in both themes.
- **Dynasty Accents:** Warm gold `--accent-gold: #E5B54F` (`#D4A037` deep) and banner crimson `--accent-crimson: #821D24`.
- **Final 24 / Clock Urgency:** LED red `--accent-led-red: #EF4444`.
- **Cash / Success:** `--accent-success: #34D399`.

## Typography (3-Role System)
1. **Display (`Barlow Condensed`, 700/800, upright uppercase):** `HOOPDUEL` wordmark, `THE $20 NBA DRAFT`, `$15 DYNASTY`, `FINAL 24`, player stage headlines.
2. **UI & Body (`Inter`, 400/500/600):** Navigation links, buttons, format tiles, descriptions, lobby settings.
3. **Data & Clocks (`IBM Plex Mono`, 400/600, `tabular-nums`):** Clocks, `#N` daily IDs, prices, budgets, room codes, rankings.

## Signature Venue Identities & Tactile Physics
- **Live Auction Draft Stage (+ Homepage Hero Preview):** Shared `DraftStageShell` **Draft Night Broadcast** shell — monochrome theater backdrop with spotlight beams, blue/red edge light strips, and floor glow; `LIVE` header bug + uppercase title + lot chip; glass `LIVE BID TAPE` timeline rail (left) and `ROOM CHAT` bubble rail (right); single team-tinted jumbotron screen with stat chips and haloed portrait; ESPN-style scorebug with a centered shot-clock ring medallion (`HoopBrandMark`) and embedded bottom countdown hairline. Layout uses CSS container queries (`container: hd-stage / inline-size`): 3-column rails-around-screen at `>= 900px` shell width, stacked screen-over-side-by-side rails below `900px`, single-column with 2 items per feed at `<= 520px`.
- **`$15 Dynasty`:** Arena Rafters header (`#161412`) with truss & spotlights; **active-run-only** strictly rectangular, flat-bottomed, scoreless banners (`CONF CHAMPS` after Round 3, slow phoenix crossfade into crimson `RING #1 CHAMPS` after Round 4, adding `RING #2+` on subsequent wins); tiered 5-column board (`$6/$5` charcoal-gold down to `$1` stone); full-width dock aligned to `1240px`.
- **`Final 24`:** Sleek anodized-slate coach's clipboard centered over an expansive modern NBA sideline-bench arena backdrop (Dark Mode desktop; warm paper in Light Mode), brushed-metal top clip micro-latch, bold amber rule banner directly above the blind search bar, SVG chalk-draw play cards, and `FINALISE POSSESSION →` CTA.
- **Tactile Arena Physics:** `.hd-tactile-btn` (`1.5px` press detent, `90ms` release), signal-only urgency glow (`.hd-urgent-pulse`, `<10s` / `<5s` only), `.hd-micro-shake` (`4px` rejection shake), `.hd-cta-sheen` on ready CTAs, and strict `@media (prefers-reduced-motion: reduce)` guards.

## Explicit Constraints
- Never use cold blue-slate dark mode or blinding white portrait boxes (editorial mat frames `.hd-portrait-mat` in Dark Mode).
- Never use low-opacity orange for disabled primary CTAs (use flat neutral `--disabled-bg` / `--disabled-ink`).
- Zero copyrighted NBA/team logos, zero fake social proof, zero visible `"Shotclock"` branding (legacy internal IDs/redirects stay intact).
- Use `SegmentedToggle` consistently across `Daily | Free Play`, `Global | Friends`, and `Final 24 | $15 Dynasty`.
- Hide live online presence counts below `25` concurrent users (`Daily #N` pill shown instead).
- Lobby **Advanced Rules** remain **open by default** (`useState(true)`).
