# HoopDuel Design System — Editorial Broadcast

This document locks in the **Editorial Broadcast** design system (Option B) so future updates stay cohesive and never drift back to generic defaults.

## Color Tokens

### Dark Mode (Default — Arena Slate + Hardwood Orange)
| Token | Value | Role |
| --- | --- | --- |
| `--surface-input` | `#0A0C10` | Recessed text inputs and inset wells |
| `--bg-canvas` | `#0E1015` | Global page canvas |
| `--surface-card` | `#161922` | Elevated cards (format tiles, daily cards, Join card) |
| `--surface-hover` | `#1E222E` | Card hover lift and secondary button fill |
| `--border-subtle` | `#272C3A` | Quiet structural edges (never double-nested) |
| `--text-primary` | `#F0F2F5` | Headlines, titles, primary body & secondary button ink |
| `--text-secondary` | `#9BA3B0` | Descriptions, subheads, default icons, inactive nav |
| `--text-tertiary` | `#788292` | Metadata, footer links, captions |
| `--accent-court` | `#E85D22` | Sole primary CTA fill (pair with `#0E1015` ink) |
| `--accent-court-hi` | `#F4733B` | Active nav indicator, hover accents |
| `--accent-gold` | `#E5A93C` | Championship accents (`Pick #1`, `$5` legends) |
| `--accent-led-red` | `#EF4444` | Live Shotclock & Bid Clock LED digits only |

### Light Mode (`[data-theme="light"]` — Editorial Paper)
- Canvas `#F6F5F0`, Card `#FFFFFF`, Hover/Secondary `#ECEAE3`, Input `#F0EEE8`, Border `#D8D5CC`.
- Ink: Primary `#14171F`, Secondary `#4B5563`, Tertiary `#6B7280`.
- Primary CTA: `#D94E14` with `#FFFFFF` ink.

## Typography (3-Role System)
1. **Display (`Barlow Condensed`, 700/800, upright uppercase):** `HOOPDUEL` wordmark, `NBA DRAFT`, `SHOTCLOCK`, `$15 DYNASTY`, jersey-number watermarks.
2. **UI & Body (`Inter`, 400/500/600, upright Title/Sentence Case):** Navigation links, buttons, all 8 draft format names + descriptors, descriptions, Join a Room panel.
3. **Data & Clocks (`IBM Plex Mono`, 400/600, `tabular-nums`):** Clocks, `#N` daily IDs, prices, room codes, rankings.

## Explicit Constraints
- Never use pure `#000000` canvases or pure `#FFFFFF` portrait boxes pasted onto dark cards.
- Never nest wireframe borders around the Hero + Format grid (use tonal elevation and spacing rhythm).
- Keep `Host a Draft` as the sole filled Hardwood Orange primary button above the fold; never use neon mint green for primary CTA fills.
- Use uniform `256×256` duotone vector icons (`FormatDuotoneIcon`) rather than mismatched raster stickers.
- Use the identical `HoopBrandMark` + upright `HoopDuel` wordmark in both header and footer.
- Hide live online presence counts below `25` concurrent users (keep the real socket running in the background; show a `Daily #N` pill instead).
- Lobby **Draft settings** (`<details open>`) open automatically by default.
