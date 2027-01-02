import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { drawShot, shotFrame, timing, type ShotEnding, type ShotImages } from './rimShotFrame.js';

export type RimShotOutcome = ShotEnding;

export interface RimShotProps {
  score: number;
  beatsText?: string;
  initialDone?: boolean;
  onDone?: () => void;
  children?: ReactNode;
}

export const COUNT_UP_MS = 900;
const ASSET_WAIT_MS = 1000;
const HOOP_ASSET_BASE = '/night-court/final24-hoop';

const SHOT_IMAGE_URLS: Record<keyof ShotImages, string> = {
  arena: `${HOOP_ASSET_BASE}/arena.webp`,
  soft: `${HOOP_ASSET_BASE}/arena-soft.webp`,
  off: `${HOOP_ASSET_BASE}/back-off.webp`,
  on: `${HOOP_ASSET_BASE}/back-on.webp`,
  front: `${HOOP_ASSET_BASE}/front.webp`,
  ball: `${HOOP_ASSET_BASE}/ball.webp`,
};

let cachedImages: ShotImages | null = null;
let imagesFailed = false;
let preloadPromise: Promise<ShotImages | null> | null = null;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {}).finally(() => resolve(img));
      } else {
        resolve(img);
      }
    };
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

export function preloadShotImages(): Promise<ShotImages | null> {
  if (typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }
  if (cachedImages) return Promise.resolve(cachedImages);
  if (imagesFailed) return Promise.resolve(null);
  if (preloadPromise) return preloadPromise;

  const entries = Object.entries(SHOT_IMAGE_URLS) as Array<[keyof ShotImages, string]>;
  preloadPromise = Promise.all(
    entries.map(async ([key, src]) => [key, await loadImage(src)] as const)
  )
    .then((pairs) => {
      const bundle = Object.fromEntries(pairs) as unknown as ShotImages;
      cachedImages = bundle;
      return bundle;
    })
    .catch(() => {
      imagesFailed = true;
      preloadPromise = null;
      return null;
    });

  return preloadPromise;
}

// Kick off image preloading as soon as the Final 24 Draft module opens (Round 1).
if (typeof window !== 'undefined' && typeof Image !== 'undefined') {
  void preloadShotImages();
}

export function getRimShotOutcome(score: number): RimShotOutcome {
  if (score < 50) return 'miss';
  if (score <= 64) return 'bank';
  if (score <= 84) return 'roll';
  return 'swish';
}

export function getRimShotCaption(score: number): string {
  const outcome = getRimShotOutcome(score);
  if (outcome === 'miss') return 'Off the rim';
  if (outcome === 'bank') return 'Off the glass';
  if (outcome === 'roll') return 'Rolled in';
  return 'Swish';
}

export function getRimShotAnnouncement(score: number): string {
  return `${getRimShotCaption(score)}. Score ${score}.`;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeOutCubic(t: number): number {
  const u = clamp01(t);
  return 1 - (1 - u) ** 3;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function RimShot({ score, beatsText, initialDone = false, onDone, children }: RimShotProps) {
  const outcome = getRimShotOutcome(score);
  const marks = useMemo(() => timing(outcome), [outcome]);
  const scoreStartMs = marks.score;
  const endMs = scoreStartMs + COUNT_UP_MS;

  const reduced = useMemo(() => prefersReducedMotion(), []);
  const startDone = initialDone || reduced;

  const [images, setImages] = useState<ShotImages | null>(() => cachedImages);
  const [elapsedMs, setElapsedMs] = useState<number>(startDone ? endMs : 0);
  const elapsedRef = useRef<number>(startDone ? endMs : 0);
  elapsedRef.current = elapsedMs;

  const sceneRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef<{ w: number; h: number }>({ w: 0, h: 0 });
  const doneCalledRef = useRef(startDone);
  const skippedRef = useRef(startDone);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const paintFrame = useCallback(
    (tMs: number, imgs: ShotImages | null) => {
      const canvas = canvasRef.current;
      const { w, h } = viewRef.current;
      if (!canvas || !imgs || w <= 0 || h <= 0) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pw = Math.max(1, Math.round(w * dpr));
      const ph = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawShot(ctx, shotFrame(tMs, outcome), imgs, { w, h });
    },
    [outcome]
  );

  const finishNow = useCallback(() => {
    skippedRef.current = true;
    elapsedRef.current = endMs;
    setElapsedMs(endMs);
    paintFrame(endMs, cachedImages);
    if (!doneCalledRef.current) {
      doneCalledRef.current = true;
      onDoneRef.current?.();
    }
  }, [endMs, paintFrame]);

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [score, startDone]);

  // Track scene CSS dimensions and redraw cleanly on resize.
  useLayoutEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const measure = () => {
      const rect = scene.getBoundingClientRect();
      viewRef.current = { w: Math.round(rect.width), h: Math.round(rect.height) };
      paintFrame(elapsedRef.current, images ?? cachedImages);
    };
    measure();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    ro?.observe(scene);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [images, paintFrame]);

  // Load images (ready in background from Round 1) with 1s bailout during active playback.
  useEffect(() => {
    let active = true;
    if (cachedImages) {
      setImages(cachedImages);
      return () => { active = false; };
    }
    if (imagesFailed) {
      if (!startDone) finishNow();
      return () => { active = false; };
    }

    let timerId = 0;
    if (!startDone) {
      timerId = window.setTimeout(() => {
        if (active && !cachedImages) finishNow();
      }, ASSET_WAIT_MS);
    }

    void preloadShotImages().then((loaded) => {
      if (!active) return;
      if (timerId) window.clearTimeout(timerId);
      if (loaded) {
        setImages(loaded);
      } else if (!startDone) {
        finishNow();
      }
    });

    return () => {
      active = false;
      if (timerId) window.clearTimeout(timerId);
    };
  }, [startDone, finishNow]);

  // Drive animation once images are ready; stop rAF immediately when finished or skipped.
  useEffect(() => {
    if (startDone) {
      elapsedRef.current = endMs;
      setElapsedMs(endMs);
      paintFrame(endMs, images);
      if (!initialDone && reduced && !doneCalledRef.current) {
        doneCalledRef.current = true;
        onDoneRef.current?.();
      }
      return;
    }

    if (!images || skippedRef.current) return;

    doneCalledRef.current = false;
    let rafId = 0;
    let lastScoreShown = -1;
    let lastShowNum = false;
    const startAt = performance.now() - elapsedRef.current;

    const tick = (now: number) => {
      if (skippedRef.current) return;
      const dt = Math.max(0, now - startAt);
      if (dt >= endMs) {
        elapsedRef.current = endMs;
        paintFrame(endMs, images);
        setElapsedMs(endMs);
        if (!doneCalledRef.current) {
          doneCalledRef.current = true;
          onDoneRef.current?.();
        }
        return;
      }

      elapsedRef.current = dt;
      paintFrame(dt, images);

      const showNum = dt >= scoreStartMs;
      const nextShown = showNum ? Math.round(score * easeOutCubic((dt - scoreStartMs) / COUNT_UP_MS)) : 0;
      if (showNum !== lastShowNum || nextShown !== lastScoreShown) {
        lastShowNum = showNum;
        lastScoreShown = nextShown;
        setElapsedMs(dt);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [score, endMs, scoreStartMs, startDone, initialDone, reduced, images, paintFrame]);

  // Allow Enter or Space anywhere to skip while in flight.
  useEffect(() => {
    if (startDone) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        if (!doneCalledRef.current) {
          ev.preventDefault();
          finishNow();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [startDone, finishNow]);

  const done = elapsedMs >= endMs;
  const showScoreNumber = elapsedMs >= scoreStartMs || done;
  const countP = clamp01((elapsedMs - scoreStartMs) / COUNT_UP_MS);
  const shownScore = done ? score : Math.round(score * easeOutCubic(countP));
  const caption = getRimShotCaption(score);
  const announcement = done ? getRimShotAnnouncement(score) : '';

  return (
    <div className={`f24d-shot-stage f24d-rimshot${done ? ' is-done' : ''}${showScoreNumber ? ' is-scored' : ''}`}>
      <div ref={sceneRef} className="f24d-shot-scene" aria-hidden="true">
        <canvas ref={canvasRef} className="f24d-shot-canvas" />
      </div>

      {/* Content area beside canvas on desktop, underneath net on phone */}
      <div className="f24d-shot-wrap">
        <div className="f24d-shot-in">
          {showScoreNumber ? (
            <>
              <div className="f24d-shot-score-row">
                <div className="f24d-shot-num f24d-score-num" data-outcome={outcome}>
                  {shownScore}
                </div>
                <div className="f24d-shot-side">
                  <div className="f24d-shot-caption">{caption}</div>
                  {beatsText && (
                    <p className={`f24d-shot-beats${done ? '' : ' is-waiting'}`}>{beatsText}</p>
                  )}
                </div>
              </div>
              {/* Holds its space while the score counts up, so the score never jumps */}
              <div className={done ? undefined : 'is-waiting'}>{children}</div>
            </>
          ) : (
            <div className="f24d-shot-skip">Tap or press Space to skip</div>
          )}
        </div>
      </div>

      {/* Transparent skip overlay only while shot is in flight — never covers result buttons */}
      {!done && (
        <button
          type="button"
          className="f24d-shot-skip-layer"
          aria-label="Shot in flight. Tap or press Space to skip to score."
          onClick={finishNow}
        />
      )}

      {/* Screen reader single-line announcement after the shot ends */}
      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>
    </div>
  );
}
