---
trigger: always_on
description: Require agents and conversations to read PROJECT_STATUS.md first and update it whenever work ships or product, roadmap, or strategy decisions are settled so new conversations never start outdated.
---

# Project State Continuity

- **Read first in every new conversation or task:** Always read `PROJECT_STATUS.md` before planning, answering status questions, or making assumptions about what is live, pending, or decided.
- **Keep it current before finishing:** Update `PROJECT_STATUS.md` whenever you:
  1. Complete or deploy code changes (update the snapshot commit/date, move completed items into **Shipped & Live Right Now**, and add a concise row to **Recent Shipped Commits**), or
  2. Settle meaningful product, architecture, roadmap, design, pricing, or monetization decisions during a conversation (record them in **Pending Roadmap** or **Discussed Strategy & Open Decisions**).
- **Sync sibling docs when relevant:**
  - Update `AGENTS.md` when architecture, key files, verification scripts, legacy keys, or standing workflow rules change.
  - Update `DESIGN.md` and `.agents/rules/ui-design.md` when color tokens, typography, visual constraints, or copy standards change.
- **Strict status honesty:** Keep **Shipped & Live Right Now**, **Pending Roadmap**, and **Discussed Strategy & Open Decisions** strictly separated. Never describe a discussed idea or draft spec as shipped, and remove completed items from **Pending Roadmap** immediately.
- **Stay concise:** Prune older granular log rows so `PROJECT_STATUS.md` stays roughly under `220` lines.
- **Keep GitHub `main` synced:** Include `PROJECT_STATUS.md` (and any updated rule/doc files) in the `push-to-main.mjs` commit list when deploying.
