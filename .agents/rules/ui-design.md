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
- **Responsive verification:** After meaningful UI or layout changes, verify in a real browser at `1440×900` (dark + light), `390×844`, and `320×568` — confirm zero horizontal overflow, zero clipping, and clean contrast.
