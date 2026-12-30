---
trigger: glob
globs: "src/**/*.tsx, src/**/*.css, index.html"
description: Enforce HoopDuel's Editorial Broadcast design system (DESIGN.md), dark/light parity, responsive checks, and colloquial copy voice on all UI edits.
---

# HoopDuel UI & Copy Rules

- **Design system authority:** Follow `DESIGN.md` (**Editorial Broadcast**) for all visual edits.
  - Use CSS tokens/classes from `src/night-court.css` so both **Dark Mode** (Arena Slate `#0E1015` / `#161922` / `#1E222E`, `#E85D22` primary CTA with `#0E1015` ink) and **Light Mode** (`[data-theme="light"]`, Editorial Paper `#F6F5F0` / `#FFFFFF` / `#ECEAE3`, `#D94E14` primary CTA with `#FFFFFF` ink) render cleanly.
  - Avoid hardcoded legacy light-only Tailwind colors (e.g., `bg-[#FFFFFF]`, `text-[#141413]`, `border-[#D6D3CB]`) in components.
  - Never use pure `#000000` canvases, pure `#FFFFFF` portrait boxes pasted onto dark cards, nested wireframe borders, or neon mint-green primary CTA fills.
  - Use the 3-role font system: `Barlow Condensed` (upright uppercase display), `Inter` (UI/controls/body), `IBM Plex Mono` (`tabular-nums` for clocks, prices, IDs, codes, rankings).
  - Keep `HoopBrandMark` + upright `HoopDuel` wordmark unified in header and footer, keep online counts hidden below `25` concurrent users, keep Lobby Draft settings `<details open>`, and keep `public/night-court/` assets intact.
- **Player portraits:** Do **not** generate new player portraits. Future portraits are produced separately via Nano Banana; reuse `public/caricatures/` or dark-integrated typographic/SVG fallbacks.
- **Copy voice:** Keep text concise, natural, and colloquial. Never write robotic/spreadsheet messages like `"(need Kansas)"`, `"Player not found: Check the spelling..."`, or misleading status copy (`"timed out"` when a daily run is actually used up).
- **Microcopy & Anti-AI Voice:**
  - **Two-Slot Rule:** Personality lives only in 1–3 word Names/Titles (e.g., `Lockdown`, `Track Meet`, `Grit & Grind`). Rules, tooltips, and descriptions must be 100% literal mechanical statements with zero counterplay coaching.
  - **Hard bans:**
    - Synthetic compounds: `Trap Board`, `Pricing Squeeze`, `Minefield`, `Crucible`, `Lab`, `Splurge`, `Frenzy`.
    - Theatrical verbs on abstract nouns: `ramps up`, `drags down`, `surges`, `punishes`, `shines`, `crowds`, `unleashes`.
    - RPG/fantasy terms: `evolve`/`evolved`, `Ironman`, `Glass-Cannon`, `Crown`, `Outcoach`.
    - Em-dashes (`—`) in 1-line tooltips/rules, `X. Y.` two-beat slogans, and `A, B, and C` marketing triplets.
  - **Pre-draft restraint:** Never narrate what is already visible on the 5×5 board, and never label soft-weighted pool sampling biases as hard bans or sim buffs pre-draft (reveal Draft Board archetype names post-run/share only).
- **Responsive verification:** After meaningful UI or layout changes, verify in a real browser at `1440×900` (dark + light), `390×844`, and `320×568` — confirm zero horizontal overflow, zero clipping, and clean contrast.
