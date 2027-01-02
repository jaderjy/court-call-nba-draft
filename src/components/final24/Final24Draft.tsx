import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import '../../final24-draft.css';
import { local, session } from '../../utils/browserStorage';
import { formatFinal24Beats } from '../../utils/final24Card';
import { SegmentedToggle } from '../SegmentedToggle';
import { getDefenseColor } from './defenseColors';
import {
  Final24Court,
  PICK_SPOT_ORDER,
  assignCourtSpots,
  compactPosition,
  shortPosition,
  splitCardName,
  surname,
  type PickSpot,
} from './Final24Court';
import { Final24Result } from './Final24Result';
import { RimShot } from './RimShot';
import { ScoreCurve } from './ScoreCurve';
import {
  COVERAGE_NOTES,
  type Final24DraftCall,
  type Final24DraftCard,
  type Final24DraftDailyResponse,
  type Final24DraftDefense,
  type Final24DraftRunView,
  type Final24RouteProps,
} from './types';

export interface Final24DraftProps extends Final24RouteProps {
  initialDaily?: Final24DraftDailyResponse | null;
}

const PRACTICE_STORAGE_KEY = 'hd_f24_draft_practice_v1';
const PICK_SLOTS_KEY_PREFIX = 'hd_f24_draft_slots_v1:';
const F24_STATS_KEY = 'hd_final24_v1';
const F24_RUNS_KEY = 'hd_final24_runs_v1';

function loadPickSlots(scopeKey: string): Partial<Record<string, PickSpot>> {
  try {
    const raw = session.getItem(`${PICK_SLOTS_KEY_PREFIX}${scopeKey}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function savePickSlots(scopeKey: string, map: Partial<Record<string, PickSpot>>): void {
  try {
    session.setItem(`${PICK_SLOTS_KEY_PREFIX}${scopeKey}`, JSON.stringify(map));
  } catch {}
}

function writeDraftLocalCache(dateKey: string, final: NonNullable<Final24DraftRunView['final']>): void {
  try {
    const rawRuns = JSON.parse(local.getItem(F24_RUNS_KEY) || '{}') || {};
    rawRuns[dateKey] = {
      version: 'f24-draft-v1',
      score: final.score,
      beats: final.beats,
      triesUsed: final.triesUsed,
      status: 'CLEARED',
    };
    local.setItem(F24_RUNS_KEY, JSON.stringify(rawRuns));
    const prevStats = JSON.parse(local.getItem(F24_STATS_KEY) || '{}') || {};
    local.setItem(
      F24_STATS_KEY,
      JSON.stringify({
        ...prevStats,
        version: 'f24-draft-v1',
        lastPlayedDate: dateKey,
        todayScore: final.score,
        todayBeats: final.beats,
        todayTries: final.triesUsed,
        todayStatus: 'CLEARED',
      })
    );
  } catch {}
}

interface PracticeAction {
  type: string;
  round?: number;
  playerId?: string;
  attempt?: number;
  shooterId?: string;
  call?: Final24DraftCall;
}

interface StoredPractice {
  seed: string;
  actions: PracticeAction[];
}

function jumpScrollY(top: number): void {
  if (typeof window === 'undefined') return;
  const y = Math.max(0, Math.round(top));
  window.scrollTo({ top: y, left: 0, behavior: 'instant' as ScrollBehavior });
  document.documentElement.scrollTop = y;
  document.body.scrollTop = y;
}

function getSiteMenuHeight(): number {
  if (typeof document === 'undefined') return 0;
  return Math.round(document.querySelector('.app-masthead')?.getBoundingClientRect().height ?? 0);
}

function positionForStep(): void {
  if (typeof window === 'undefined') return;
  jumpScrollY(0);
}

function useIsWide(): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(min-width: 900px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(min-width: 900px)');
    const onChange = (ev: MediaQueryListEvent) => setMatches(ev.matches);
    setMatches(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    }
    mq.addListener(onChange);
    return () => mq.removeListener(onChange);
  }, []);

  return matches;
}

function makePracticeSeed(): string {
  return `fp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadStoredPractice(): StoredPractice {
  try {
    const raw = session.getItem(PRACTICE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.seed === 'string' && parsed.seed && Array.isArray(parsed.actions)) {
        return { seed: parsed.seed, actions: parsed.actions };
      }
    }
  } catch {}
  const fresh: StoredPractice = { seed: makePracticeSeed(), actions: [] };
  saveStoredPractice(fresh);
  return fresh;
}

function saveStoredPractice(state: StoredPractice): void {
  try {
    session.setItem(PRACTICE_STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

export function FitSurname({
  text,
  className = '',
  minSize = 22,
}: {
  text: string;
  className?: string;
  minSize?: number;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      // Skip hidden subtrees so off-screen elements do zero layout work
      if (el.offsetParent === null) return;
      // Clear inline override to measure the CSS default font-size for this breakpoint
      el.style.fontSize = '';
      el.style.whiteSpace = 'nowrap';
      el.style.overflowWrap = '';
      const parent = el.parentElement;
      if (!parent) return;
      const baseSize = parseFloat(window.getComputedStyle(el).fontSize) || 33;
      const maxWidth = el.clientWidth || parent.clientWidth;
      const scrollW = el.scrollWidth;
      if (maxWidth <= 0 || scrollW <= maxWidth + 0.5) return;

      const fitted = Math.max(minSize, Math.floor(baseSize * (maxWidth / scrollW)));
      el.style.fontSize = `${fitted}px`;

      // Never clip even an extraordinarily long name at minSize on 320px
      if (fitted <= minSize && el.scrollWidth > maxWidth + 0.5) {
        el.style.whiteSpace = 'normal';
        el.style.overflowWrap = 'anywhere';
      }
    };

    fit();
    if (typeof ResizeObserver === 'function' && el.parentElement) {
      const ro = new ResizeObserver(fit);
      ro.observe(el.parentElement);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [text, minSize]);

  return (
    <span ref={ref} className={className}>
      {text}
    </span>
  );
}

function cardMetaLine(card: Final24DraftCard): string {
  return `${card.position} · ${card.height} · ${card.season}`;
}

const POSITION_WORDS: Record<string, string> = { G: 'Guard', F: 'Forward', C: 'Center' };

/** The five opponents in full. Desktop card strip inside the scoreboard, or mobile disclosure drawer. */
function OpponentList({
  defense,
  place,
}: {
  defense: Final24DraftDefense;
  place: 'top' | 'drawer';
}) {
  return (
    <section
      id={place === 'drawer' ? 'f24d-opp-panel' : undefined}
      className={`f24d-opp is-${place}`}
      aria-label={`${defense.fullName} defenders`}
    >
      <ul>
        {defense.players.map((name, i) => {
          const { first, last } = splitCardName(name);
          const posWord = POSITION_WORDS[defense.positions?.[i] ?? ''] ?? '';
          const height = defense.heights?.[i] ?? '';
          if (place === 'drawer') {
            return (
              <li key={name}>
                <span className="f24d-opp-full">{name}</span>
                <span className="f24d-opp-meta">
                  <b>{posWord}</b> {height}
                </span>
              </li>
            );
          }
          return (
            <li key={name}>
              <span className="f24d-opp-first">{first}</span>
              <FitSurname text={last} className="f24d-opp-last" minSize={15} />
              <span className="f24d-opp-meta">
                <b>{posWord}</b> {height}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Compact mobile toggle revealing all five opponents in full without squeezing the court. */
function OpponentDrawer({
  defense,
  open,
  onToggle,
}: {
  defense: Final24DraftDefense;
  open: boolean;
  onToggle: () => void;
}) {
  const preview = defense.players.map(surname).join(' · ');
  return (
    <div className="f24d-opp-mobile">
      <button
        type="button"
        className={`f24d-opp-toggle hd-tactile-btn${open ? ' is-open' : ''}`}
        aria-expanded={open}
        aria-controls="f24d-opp-panel"
        onClick={onToggle}
      >
        <span className="f24d-opp-toggle-left">
          <span className="f24d-opp-toggle-label">5 defenders</span>
          <span className="f24d-opp-toggle-preview">{preview}</span>
        </span>
        <span className="f24d-opp-toggle-right">
          <span>{open ? 'Hide' : 'Roster'}</span>
          <svg
            className="f24d-opp-chevron"
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            <path
              d="M3.25 5.25L7 9L10.75 5.25"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>
      {open && <OpponentList defense={defense} place="drawer" />}
    </div>
  );
}

/** A small half court: outside the arc for a 3, at the rim for a 2. */
function ShotSpot({ three }: { three: boolean }) {
  const y = three ? 66 : 32;
  return (
    <svg className="f24d-call-art" viewBox="0 0 80 80" aria-hidden="true" focusable="false">
      <rect width="80" height="80" fill="#B27A42" />
      <path d="M16 0V80M32 0V80M48 0V80M64 0V80" stroke="#A16A36" strokeWidth="1.5" />
      <rect x="27" y="-2" width="26" height="33" fill="var(--team)" stroke="#fff" strokeWidth="2" />
      <path d="M4 -2V22A37.5 37.5 0 0 0 76 22V-2" fill="none" stroke="#fff" strokeWidth="2.5" />
      <path d="M33 6H47" stroke="#fff" strokeWidth="3" />
      <circle cx="40" cy="10" r="3" fill="none" stroke="#fff" strokeWidth="2" />
      {three && <path d={`M40 ${y - 9}V17`} stroke="#fff" strokeWidth="2.5" strokeDasharray="2 5" strokeLinecap="round" />}
      <circle cx="40" cy={y} r="8" fill="#E77B2E" stroke="#0A1020" strokeWidth="2.5" />
    </svg>
  );
}

function TeamStrip({
  locked,
  picks,
  round,
  droppedId,
  isSetup,
}: {
  locked: Final24DraftCard[];
  picks: Final24DraftCard[];
  round: number | null;
  droppedId?: string;
  isSetup: boolean;
}) {
  const kept = picks.filter((c) => c.id !== droppedId);
  const five = [...locked, ...kept];
  const open = Math.max(0, 5 - five.length);
  return (
    <section className={`f24d-team${isSetup ? ' is-setup-stage' : ''}`} aria-label="Your team">
      <h2 className="f24d-team-title">
        Your team <span>{five.length} of 5</span>
      </h2>
      <ul className="f24d-team-row">
        {five.map((c) => (
          <li key={c.id} className="f24d-team-slot">
            <FitSurname text={surname(c.name)} className="f24d-team-name" minSize={12} />
            <span className="f24d-team-meta"><span className="is-long">{compactPosition(c.position)}</span><span className="is-short">{shortPosition(c.position)}</span>, {c.height}</span>
            <span className="f24d-team-season">{c.season}</span>
          </li>
        ))}
        {Array.from({ length: open }, (_, i) => (
          <li key={`open-${i}`} className={`f24d-team-slot is-open${round && i === 0 ? ' is-next' : ''}`}>
            {round ? (i === 0 ? 'Your pick' : `Round ${round + i}`) : 'Open'}
          </li>
        ))}
      </ul>
    </section>
  );
}

function DraftCardButton({
  card,
  disabled,
  isPicking,
  isDimmed,
  onClick,
}: {
  card: Final24DraftCard;
  disabled: boolean;
  isPicking: boolean;
  isDimmed: boolean;
  onClick: () => void;
}) {
  const { first, last } = splitCardName(card.name);
  return (
    <button
      type="button"
      className={`f24d-card hd-tactile-btn${isPicking ? ' is-picking' : ''}${isDimmed ? ' is-dimmed' : ''}`}
      disabled={disabled}
      onClick={onClick}
      aria-label={`${card.name}, ${card.position}, ${card.height}, ${card.season}`}
    >
      {first ? <span className="f24d-card-first">{first}</span> : <span className="f24d-card-first" aria-hidden="true">&nbsp;</span>}
      <FitSurname text={last} className="f24d-card-last" minSize={22} />
      <span className="f24d-card-meta">
        <span className="f24d-card-ps">
          <span>{card.position}</span>{' '}
          <span className="f24d-card-season">{card.season}</span>
        </span>
        <span className="f24d-card-height">{card.height}</span>
      </span>
    </button>
  );
}

export function Final24Draft({
  initialDaily = null,
  initialPractice = false,
  onSyncSearch,
  onOpenDynasty,
  onNavigatePath,
}: Final24DraftProps) {
  const [isPractice, setIsPractice] = useState<boolean>(initialPractice);
  const prevInitialPracticeRef = useRef<boolean>(initialPractice);

  // Daily state
  const [dailyRun, setDailyRun] = useState<Final24DraftRunView | null>(initialDaily?.run ?? null);
  const [dailyLoading, setDailyLoading] = useState<boolean>(!initialDaily?.run);

  // Practice state (persisted in sessionStorage)
  const [practiceStore, setPracticeStore] = useState<StoredPractice>(() => loadStoredPractice());
  const [practiceRun, setPracticeRun] = useState<Final24DraftRunView | null>(null);
  const [practiceLoading, setPracticeLoading] = useState<boolean>(false);

  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingPickId, setPendingPickId] = useState<string | null>(null);
  const [animatingShot, setAnimatingShot] = useState<{ score: number; attempt: number } | null>(null);

  // Setup selections
  const [shooterId, setShooterId] = useState<string>('');
  const [call, setCall] = useState<Final24DraftCall | ''>('');
  const [confirmingGiveUp, setConfirmingGiveUp] = useState<boolean>(false);
  const [keepingSameFive, setKeepingSameFive] = useState<boolean>(false);
  const [opponentsOpen, setOpponentsOpen] = useState<boolean>(false);
  const isWide = useIsWide();

  const run = isPractice ? practiceRun : dailyRun;
  const loading = isPractice ? practiceLoading : dailyLoading;

  const stageHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const prevStepKeyRef = useRef<string | null>(null);
  const positionedInitialRef = useRef<boolean>(false);
  const [menuHeight, setMenuHeight] = useState<number>(() => getSiteMenuHeight() || 101);

  useEffect(() => {
    const updateMenuHeight = () => {
      const h = getSiteMenuHeight();
      if (h > 0) setMenuHeight(h);
    };
    updateMenuHeight();
    window.addEventListener('resize', updateMenuHeight);
    return () => window.removeEventListener('resize', updateMenuHeight);
  }, []);

  // Sync URL back/forward navigation with initialPractice
  useEffect(() => {
    if (prevInitialPracticeRef.current !== initialPractice) {
      prevInitialPracticeRef.current = initialPractice;
      setIsPractice(initialPractice);
      setAnimatingShot(null);
      setError(null);
      setConfirmingGiveUp(false);
      setKeepingSameFive(false);
      setOpponentsOpen(false);
      setShooterId('');
      setCall('');
    }
  }, [initialPractice]);

  const loadDaily = useCallback(async () => {
    setDailyLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/final24/daily', {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      const data: Final24DraftDailyResponse | null = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data.run) {
        setError(data?.error || "Couldn't load today's puzzle. Try again.");
        return;
      }
      setDailyRun(data.run);
    } catch {
      setError("Couldn't load today's puzzle. Try again.");
    } finally {
      setDailyLoading(false);
    }
  }, []);

  const fetchPractice = useCallback(async (seed: string, actions: PracticeAction[]) => {
    setPracticeLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/final24/practice', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ seed, actions }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data.run) {
        setError(data?.error || "Couldn't load a practice puzzle. Try again.");
        return;
      }
      setPracticeRun(data.run);
    } catch {
      setError("Couldn't load a practice puzzle. Try again.");
    } finally {
      setPracticeLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isPractice && dailyRun?.stage === 'done' && dailyRun.dateKey && dailyRun.final) {
      writeDraftLocalCache(dailyRun.dateKey, dailyRun.final);
    }
  }, [isPractice, dailyRun]);

  useEffect(() => {
    if (!isPractice && !dailyRun) {
      void loadDaily();
    }
  }, [isPractice, dailyRun, loadDaily]);

  useEffect(() => {
    if (isPractice && !practiceRun) {
      void fetchPractice(practiceStore.seed, practiceStore.actions);
    }
  }, [isPractice, practiceRun, practiceStore, fetchPractice]);

  const switchMode = useCallback(
    (nextPractice: boolean) => {
      if (nextPractice === isPractice) return;
      setIsPractice(nextPractice);
      setAnimatingShot(null);
      setError(null);
      setConfirmingGiveUp(false);
      setKeepingSameFive(false);
      setOpponentsOpen(false);
      setShooterId('');
      setCall('');
      setPendingPickId(null);
      const nextSearch = nextPractice ? '?mode=practice' : '';
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        if (nextPractice) url.searchParams.set('mode', 'practice');
        else url.searchParams.delete('mode');
        const nextHref = `${url.pathname}${url.search}${url.hash}`;
        const curHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        if (nextHref !== curHref) {
          window.history.replaceState({}, '', nextHref);
        }
      }
      onSyncSearch?.(nextSearch);
    },
    [isPractice, onSyncSearch]
  );

  const startNewPracticePuzzle = useCallback(() => {
    const fresh: StoredPractice = { seed: makePracticeSeed(), actions: [] };
    saveStoredPractice(fresh);
    setPracticeStore(fresh);
    setPracticeRun(null);
    setAnimatingShot(null);
    setError(null);
    setConfirmingGiveUp(false);
    setKeepingSameFive(false);
    setOpponentsOpen(false);
    setShooterId('');
    setCall('');
    setPendingPickId(null);
    void fetchPractice(fresh.seed, fresh.actions);
  }, [fetchPractice]);

  const isShotView = Boolean(run && (animatingShot || (run.stage === 'review' && run.review)));
  const stepKey = run ? `${run.stage}:${keepingSameFive ? 'keep5' : 'normal'}` : null;

  // Jump immediately to the top before paint whenever the shot or review screen is shown
  useLayoutEffect(() => {
    if (animatingShot || run?.stage === 'review') {
      jumpScrollY(0);
    }
  }, [animatingShot, run?.stage]);

  // Initial step positioning on load/reload (without stealing keyboard focus)
  useLayoutEffect(() => {
    if (!run || isShotView || positionedInitialRef.current) return;
    positionedInitialRef.current = true;
    window.requestAnimationFrame(() => {
      positionForStep();
    });
  }, [run, isShotView]);

  // Move keyboard focus without scrolling and position each new step
  useEffect(() => {
    const prevKey = prevStepKeyRef.current;
    if (stepKey && prevKey && stepKey !== prevKey) {
      const nextStage = run?.stage ?? null;
      if (nextStage === 'setup1' || nextStage === 'setup2' || nextStage === 'second') {
        setShooterId('');
        setCall('');
      }
      if (nextStage !== 'review') setConfirmingGiveUp(false);
      if (nextStage !== 'second') setKeepingSameFive(false);
      window.requestAnimationFrame(() => {
        stageHeadingRef.current?.focus({ preventScroll: true });
        positionForStep();
      });
    }
    prevStepKeyRef.current = stepKey;
  }, [stepKey, run?.stage, animatingShot]);

  // Also move focus without scrolling once RimShot finishes revealing the review or done stage
  useEffect(() => {
    if (!animatingShot && (run?.stage === 'review' || run?.stage === 'done')) {
      window.requestAnimationFrame(() => {
        stageHeadingRef.current?.focus({ preventScroll: true });
        positionForStep();
      });
    }
  }, [animatingShot, run?.stage]);

  const sendAction = useCallback(
    async (payload: PracticeAction, pickedId?: string) => {
      if (!run || busy) return;
      setBusy(true);
      setError(null);
      if (pickedId) setPendingPickId(pickedId);

      if (isPractice) {
        const nextActions = [...practiceStore.actions, payload];
        try {
          const res = await fetch('/api/final24/practice', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              seed: practiceStore.seed,
              actions: nextActions,
            }),
          });
          const data = await res.json().catch(() => null);
          if (!res.ok || !data?.ok || !data.run) {
            setError(res.status === 400 && data?.error ? data.error : "Couldn't save that. Try again.");
            return;
          }
          const updated: StoredPractice = { seed: practiceStore.seed, actions: nextActions };
          saveStoredPractice(updated);
          setPracticeStore(updated);
          if (payload.type === 'play') {
            const nextScore = data.run.stage === 'review'
              ? data.run.review?.score
              : data.run.final?.score;
            if (typeof nextScore === 'number') {
              jumpScrollY(0);
              setAnimatingShot({ score: nextScore, attempt: Number(payload.attempt) || 1 });
            }
          }
          setPracticeRun(data.run);
        } catch {
          setError("Couldn't save that. Try again.");
        } finally {
          setBusy(false);
          setPendingPickId(null);
        }
        return;
      }

      if (!run.dateKey) {
        setBusy(false);
        setPendingPickId(null);
        return;
      }
      try {
        const res = await fetch('/api/final24/attempt', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            dateKey: run.dateKey,
            ...payload,
          }),
        });
        const data = await res.json().catch(() => null);
        if (res.status === 409 && data?.run) {
          setDailyRun(data.run);
          setError(data.error || null);
          return;
        }
        if (!res.ok || !data?.ok || !data.run) {
          setError(res.status === 400 && data?.error ? data.error : "Couldn't save that. Try again.");
          return;
        }
        if (payload.type === 'play') {
          const nextScore = data.run.stage === 'review'
            ? data.run.review?.score
            : data.run.final?.score;
          if (typeof nextScore === 'number') {
            jumpScrollY(0);
            setAnimatingShot({ score: nextScore, attempt: Number(payload.attempt) || 1 });
          }
        }
        setDailyRun(data.run);
      } catch {
        setError("Couldn't save that. Try again.");
      } finally {
        setBusy(false);
        setPendingPickId(null);
      }
    },
    [run, busy, isPractice, practiceStore]
  );

  const fiveCards = useMemo(() => {
    if (!run) return [];
    return [...run.locked, ...run.picks];
  }, [run]);

  const coverageInfo = run ? COVERAGE_NOTES[run.defense.coverage] : null;
  const teamColor = getDefenseColor(run?.defense.id);
  const slotScopeKey = isPractice
    ? `practice:${practiceStore.seed}`
    : run?.dateKey
      ? `daily:${run.dateKey}`
      : 'daily:pending';

  const [pickSlots, setPickSlots] = useState<Partial<Record<string, PickSpot>>>(() =>
    loadPickSlots(slotScopeKey)
  );

  // Sync pick->spot map whenever we have all 3 picks intact or drop/take one
  useEffect(() => {
    if (!run) return;
    setPickSlots((prev) => {
      const stored = Object.keys(prev).length ? prev : loadPickSlots(slotScopeKey);
      let next: Partial<Record<string, PickSpot>> = { ...stored };
      let changed = false;

      if (run.picks.length === 3 && !run.droppedId) {
        next = {};
        run.picks.forEach((p, idx) => {
          next[p.id] = PICK_SPOT_ORDER[idx];
        });
        changed = JSON.stringify(next) !== JSON.stringify(stored);
      } else if (run.picks.length > 0 && !run.droppedId) {
        run.picks.forEach((p, idx) => {
          if (!next[p.id]) {
            next[p.id] = PICK_SPOT_ORDER[idx];
            changed = true;
          }
        });
      } else if (run.droppedId && run.tookId && !next[run.tookId]) {
        const droppedSpot = next[run.droppedId];
        if (droppedSpot) {
          next[run.tookId] = droppedSpot;
          changed = true;
        }
      }

      if (changed) savePickSlots(slotScopeKey, next);
      return next;
    });
  }, [run, slotScopeKey]);

  const courtPlacement = useMemo(() => {
    if (!run) return { players: [], open: [...PICK_SPOT_ORDER], shooting: false };
    const isSetupView =
      run.stage === 'setup1' || run.stage === 'setup2' || (run.stage === 'second' && keepingSameFive);
    return assignCourtSpots({
      locked: run.locked,
      picks: run.picks,
      pickSlots,
      shooterId: isSetupView && shooterId ? shooterId : null,
    });
  }, [run, pickSlots, keepingSameFive, shooterId]);

  const isRoundStage = run?.stage === 'round1' || run?.stage === 'round2' || run?.stage === 'round3';
  const isSetupStage = run?.stage === 'setup1' || run?.stage === 'setup2' || (run?.stage === 'second' && keepingSameFive);
  const canFinalise = Boolean(shooterId && call) && !busy;

  // Task 5: Full-bleed shot & score screen — no box, no scoreboard, same hoop stays on screen
  if (run && (animatingShot || (run.stage === 'review' && run.review))) {
    const isReview = run.stage === 'review' && Boolean(run.review);
    const activeScore = animatingShot ? animatingShot.score : run.review!.score;
    return (
      <div
        className="f24d-shot-root"
        style={{ '--team': teamColor, '--f24d-menu-h': `${menuHeight}px` } as CSSProperties}
      >
        <RimShot
          key={animatingShot ? `shot-${animatingShot.attempt}` : 'review-settled'}
          score={activeScore}
          beatsText={isReview && run.review ? formatFinal24Beats(run.review.score, run.review.beats) : undefined}
          initialDone={!animatingShot && isReview}
          onDone={() => {
            if (isReview) {
              // Keep the same settled hoop on screen — just clear animatingShot
              setAnimatingShot(null);
            } else {
              window.setTimeout(() => setAnimatingShot(null), 450);
            }
          }}
        >
          {isReview && run.review && (
            <>
              <h2
                id="f24d-review-heading"
                ref={stageHeadingRef}
                tabIndex={-1}
                className="sr-only"
              >
                First try score {run.review.score}
              </h2>
              <ScoreCurve
                score={run.review.score}
                beats={run.review.beats}
                histogram={run.review.histogram}
              />
              {error && (
                <div className="f24d-error" role="alert">
                  {error}
                </div>
              )}
              {!confirmingGiveUp ? (
                <div className="f24d-review-actions">
                  <button
                    type="button"
                    className="f24d-btn-cream hd-tactile-btn"
                    disabled={busy}
                    onClick={() => void sendAction({ type: 'keep' })}
                  >
                    Keep {run.review.score}
                  </button>
                  <button
                    type="button"
                    className="f24d-btn-outline hd-tactile-btn"
                    disabled={busy}
                    onClick={() => setConfirmingGiveUp(true)}
                  >
                    Give it up and try again
                  </button>
                </div>
              ) : (
                <div className="f24d-confirm-box" role="alertdialog" aria-labelledby="f24d-confirm-msg">
                  <p id="f24d-confirm-msg" className="f24d-confirm-msg">
                    Your {run.review.score} will be gone for good.
                  </p>
                  <div className="f24d-confirm-actions">
                    <button
                      type="button"
                      className="f24d-btn-cream hd-tactile-btn"
                      disabled={busy}
                      onClick={() => setConfirmingGiveUp(false)}
                    >
                      Keep {run.review.score}
                    </button>
                    <button
                      type="button"
                      className="f24d-btn-outline hd-tactile-btn"
                      disabled={busy}
                      onClick={() => void sendAction({ type: 'giveUp' })}
                    >
                      Give it up
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </RimShot>
      </div>
    );
  }

  return (
    <div
      className="f24d-stage"
      style={{ '--team': teamColor } as CSSProperties}
    >
      <main className="f24d-wrap">
        <header className="f24d-topbar">
          <h1 className="f24d-topbar-title">
            Final 24
            {!isPractice && run?.challengeNumber != null && (
              <span className="f24d-topbar-num"> #{run.challengeNumber}</span>
            )}
          </h1>
          <div className="f24d-topbar-controls">
            <SegmentedToggle
              ariaLabel="Final 24 mode"
              size="sm"
              value={isPractice ? 'practice' : 'daily'}
              onChange={(val) => switchMode(val === 'practice')}
              options={[
                { id: 'daily', label: 'Daily' },
                { id: 'practice', label: 'Free Play' },
              ]}
            />
            {isPractice && (
              <button
                type="button"
                className="f24d-new-puzzle-btn hd-tactile-btn"
                disabled={busy || loading}
                onClick={startNewPracticePuzzle}
              >
                New puzzle
              </button>
            )}
          </div>
        </header>

        {loading && !run && (
          <div className="f24d-loading" role="status">
            <span>{isPractice ? 'Drawing up a practice board…' : 'Drawing up today’s board…'}</span>
          </div>
        )}

        {!loading && !run && (
          <div className="f24d-se">
            {error && <div className="f24d-error" role="alert">{error}</div>}
            <button
              type="button"
              className="f24d-secondary-btn hd-tactile-btn"
              onClick={() => {
                if (isPractice) void fetchPractice(practiceStore.seed, practiceStore.actions);
                else void loadDaily();
              }}
            >
              Try again
            </button>
          </div>
        )}

        {run && coverageInfo && (
          <>
            <section className="f24d-sb" aria-label="Game situation and defense">
              <div className="f24d-sc" aria-label="Score 96 to 98">
                96<i>–</i><b>98</b>
              </div>
              <div className="f24d-mid">
                <div className="f24d-mid-head">
                  <strong>{run.defense.name}</strong>
                  <span className="f24d-mid-clock">24 seconds left</span>
                </div>
                <span className="f24d-mid-cov"><b>{coverageInfo.label}</b> {coverageInfo.note}</span>
              </div>
              {isWide && <OpponentList defense={run.defense} place="top" />}
            </section>

            {!isWide && !animatingShot && run.stage !== 'review' && run.stage !== 'done' && (
              <OpponentDrawer
                defense={run.defense}
                open={opponentsOpen}
                onToggle={() => setOpponentsOpen((prev) => !prev)}
              />
            )}

            {error && (
              <div className="f24d-error" role="alert">
                {error}
              </div>
            )}

            {/* Active draft / setup / drop / pack stages share the two-column court + choices layout */}
            {!animatingShot && run.stage !== 'review' && run.stage !== 'done' && (
              <div className="f24d-main">
                <div className="f24d-court-col">
                  <Final24Court
                    teamColor={teamColor}
                    coverage={run.defense.coverage}
                    defenders={run.defense.players}
                    defenderPositions={run.defense.positions}
                    players={courtPlacement.players}
                    open={courtPlacement.open}
                    shooting={courtPlacement.shooting}
                    shooterId={isSetupStage && shooterId ? shooterId : null}
                    className={isSetupStage ? 'is-setup-court' : ''}
                  />
                  <TeamStrip locked={run.locked} picks={run.picks} round={isRoundStage ? run.round ?? null : null} droppedId={run.droppedCard?.id} isSetup={isSetupStage} />
                </div>

                {/* Draft Rounds 1-3 */}
                {isRoundStage && run.options && (
                  <section className="f24d-se" aria-labelledby="f24d-round-heading">
                    <div className="f24d-stage-head is-round">
                      <h2
                        id="f24d-round-heading"
                        ref={stageHeadingRef}
                        tabIndex={-1}
                        className="f24d-stage-title"
                      >
                        Round {run.round} of 3
                      </h2>
                      <span className="f24d-stage-hint">Pick one to fill up your team. No undos.</span>
                    </div>
                    <div className="f24d-cards">
                      {run.options.map((card) => (
                        <DraftCardButton
                          key={card.id}
                          card={card}
                          disabled={busy}
                          isPicking={pendingPickId === card.id}
                          isDimmed={Boolean(pendingPickId && pendingPickId !== card.id)}
                          onClick={() =>
                            void sendAction(
                              { type: 'pick', round: run.round, playerId: card.id },
                              card.id
                            )
                          }
                        />
                      ))}
                    </div>
                  </section>
                )}

                {/* Setup Screen: Who takes the shot + Call + Finalise Possession */}
                {isSetupStage && (
                  <section className="f24d-se" aria-labelledby="f24d-setup-heading">
                    <div className="f24d-stage-head">
                      <h2
                        id="f24d-setup-heading"
                        ref={stageHeadingRef}
                        tabIndex={-1}
                        className="f24d-stage-title"
                      >
                        Who takes the shot?
                      </h2>
                    </div>

                    <div className="f24d-shooters" role="group" aria-label="Who takes the shot">
                      {fiveCards.map((card) => {
                        const isSelected = shooterId === card.id;
                        const { first, last } = splitCardName(card.name);
                        return (
                          <button
                            key={card.id}
                            type="button"
                            className={`f24d-shooter-btn hd-tactile-btn${isSelected ? ' is-selected' : ''}`}
                            aria-pressed={isSelected}
                            disabled={busy}
                            onClick={() => setShooterId(card.id)}
                          >
                            {first ? <span className="f24d-sh-first">{first}</span> : null}
                            <FitSurname text={last} className="f24d-sh-last" minSize={12} />
                            <span className="f24d-sh-meta"><b>{compactPosition(card.position)}</b> {card.height}</span>
                          </button>
                        );
                      })}
                    </div>

                    <h2 className="f24d-stage-title f24d-calls-title">What kind of shot?</h2>
                    <div className="f24d-calls" role="group" aria-label="Choose the call">
                      <button
                        type="button"
                        className={`f24d-call-btn hd-tactile-btn${call === 'three' ? ' is-selected' : ''}`}
                        aria-pressed={call === 'three'}
                        disabled={busy}
                        onClick={() => setCall('three')}
                      >
                        <ShotSpot three={true} />
                        <b className="f24d-call-num">3</b>
                        <span className="f24d-call-copy">
                          <span className="f24d-call-title">Go for the win</span>
                          <span className="f24d-call-sub">Make it and it’s over</span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className={`f24d-call-btn hd-tactile-btn${call === 'two' ? ' is-selected' : ''}`}
                        aria-pressed={call === 'two'}
                        disabled={busy}
                        onClick={() => setCall('two')}
                      >
                        <ShotSpot three={false} />
                        <b className="f24d-call-num">2</b>
                        <span className="f24d-call-copy">
                          <span className="f24d-call-title">Play for overtime</span>
                          <span className="f24d-call-sub">Tie it, then outlast them</span>
                        </span>
                      </button>
                    </div>

                    <button
                      type="button"
                      className="f24d-go"
                      disabled={!canFinalise}
                      onClick={() => {
                        if (!call) return;
                        void sendAction({
                          type: 'play',
                          attempt: run.stage === 'setup1' ? 1 : 2,
                          shooterId,
                          call,
                        });
                      }}
                    >
                      <span className="f24d-go-dome">Finalise Possession</span>
                    </button>

                    {run.stage === 'second' && keepingSameFive && (
                      <button
                        type="button"
                        className="f24d-quiet-btn"
                        disabled={busy}
                        onClick={() => {
                          setKeepingSameFive(false);
                          setError(null);
                        }}
                      >
                        Or drop one of your picks instead
                      </button>
                    )}
                  </section>
                )}

                {/* Second try: choose which pick goes, or keep all five */}
                {run.stage === 'second' && !keepingSameFive && (
                  <section className="f24d-se" aria-labelledby="f24d-drop-heading">
                    <div className="f24d-stage-head">
                      <h2
                        id="f24d-drop-heading"
                        ref={stageHeadingRef}
                        tabIndex={-1}
                        className="f24d-stage-title"
                      >
                        Which pick goes?
                      </h2>
                      <span className="f24d-stage-hint">Teammates stay</span>
                    </div>
                    <div className="f24d-cards is-three">
                      {run.picks.map((card) => (
                        <DraftCardButton
                          key={card.id}
                          card={card}
                          disabled={busy}
                          isPicking={pendingPickId === card.id}
                          isDimmed={Boolean(pendingPickId && pendingPickId !== card.id)}
                          onClick={() =>
                            void sendAction({ type: 'drop', playerId: card.id }, card.id)
                          }
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      className="f24d-quiet-btn"
                      disabled={busy}
                      onClick={() => {
                        setKeepingSameFive(true);
                        setShooterId('');
                        setCall('');
                        setError(null);
                      }}
                    >
                      Keep all five, change the shooter or the call
                    </button>
                  </section>
                )}

                {/* Pack: 3 new cards after dropping a pick */}
                {run.stage === 'pack' && run.pack && (
                  <section className="f24d-se" aria-labelledby="f24d-pack-heading">
                    <div className="f24d-stage-head">
                      <h2
                        id="f24d-pack-heading"
                        ref={stageHeadingRef}
                        tabIndex={-1}
                        className="f24d-stage-title"
                      >
                        Take one
                      </h2>
                      {run.droppedCard && (
                        <span className="f24d-stage-hint">Replacing {run.droppedCard.name}</span>
                      )}
                    </div>
                    <div className="f24d-cards is-three">
                      {run.pack.map((card) => (
                        <DraftCardButton
                          key={card.id}
                          card={card}
                          disabled={busy}
                          isPicking={pendingPickId === card.id}
                          isDimmed={Boolean(pendingPickId && pendingPickId !== card.id)}
                          onClick={() =>
                            void sendAction({ type: 'take', playerId: card.id }, card.id)
                          }
                        />
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* Final screen */}
            {!animatingShot && run.stage === 'done' && run.final && (
              <Final24Result
                run={run}
                final={run.final}
                isPractice={isPractice}
                headingRef={stageHeadingRef}
                onStartPractice={() => switchMode(true)}
                onNewPractice={startNewPracticePuzzle}
                onOpenDynasty={onOpenDynasty}
                onNavigatePath={onNavigatePath}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
