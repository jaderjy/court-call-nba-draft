---
name: motion-react
description: >-
  Guides React 19 UI animations in HoopDuel using the `motion` package (`motion/react`).
  Use when adding or polishing transitions, drawers, modals, tabs, score reveals,
  list reordering, or micro-interactions in HoopDuel components.
---

# Motion for React (HoopDuel)

Use this skill whenever adding UI animation with the `motion` package (`motion/react`, React 19.1+).

## Imports & Bundle Hygiene

- Always import from `motion/react` (never legacy `framer-motion`).
- Protect HoopDuel's Wave 3 load-speed budget by wrapping animated trees in `<LazyMotion features={domAnimation} strict>` and rendering `m.div`, `m.button`, etc. instead of full `motion.*` components.
- Only load `domMax` (for drag/layout projections) inside lazy-loaded route chunks that actually need it.
- Wrap the root (or animated section) in `<MotionConfig reducedMotion="user">` so OS reduced-motion preferences are automatically respected.

```tsx
import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from 'motion/react';

export function Panel({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={domAnimation} strict>
        <AnimatePresence>
          {open && (
            <m.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            >
              {children}
            </m.div>
          )}
        </AnimatePresence>
      </LazyMotion>
    </MotionConfig>
  );
}
```

## Layout Stability & Compositor Rules

- Animate compositor-only properties (`transform`, `opacity`, `clip-path`) to preserve HoopDuel's Wave 2 zero-layout-shift standard.
- Do **not** animate `height`, `width`, `top`, `left`, `margin`, or `padding` on content that pushes siblings around unless wrapped in a reserved container or using `layout` carefully inside a lazy feature boundary.
- Reserve fixed heights for transient status badges, score deltas, and alerts so appearing/disappearing motion never jumps the page.

## Editorial Broadcast Motion Feel (`DESIGN.md`)

- Match HoopDuel's sports-broadcast editorial tone: **crisp, taut, decisive** — never bouncy or floaty.
- Preferred timings:
  - Micro-interactions (button press, chip select, hover lift): `120–160ms`, `ease: [0.22, 1, 0.36, 1]`.
  - Panels, drawers, modals, phase swaps: `180–240ms`, `ease: [0.22, 1, 0.36, 1]`.
  - Score / reveal beats: taut spring (`{ type: 'spring', stiffness: 420, damping: 34, mass: 0.8 }`).
- Use `AnimatePresence mode="wait"` cleanly on phase/tab content swaps, and reserve `layoutId` for subtle shared active indicators (nav underlines, segmented pill backgrounds) inside `<MotionConfig reducedMotion="user">`.
- Keep CSS keyframes / transitions for trivial hover color changes and always respect `prefers-reduced-motion`.

## Verification

1. Run `npm.cmd run build` and confirm the initial `index-*.js` chunk stays lean (no unintended `domMax` or full `motion` bloat on `/`).
2. Confirm animated drawers/dialogs keep focus management, `Escape` close, and `aria-*` semantics intact.
3. Verify no horizontal overflow at `320px` and `390px` viewports and smooth fallback under `prefers-reduced-motion: reduce`.
