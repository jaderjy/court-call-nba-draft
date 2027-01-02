import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import '../../final24-draft.css';
import { local, session } from '../../utils/browserStorage';
import { SegmentedToggle } from '../SegmentedToggle';
import { Final24Result } from './Final24Result';
import { RimShot } from './RimShot';
import { ScoreCurve } from './ScoreCurve';
import {
  COVERAGE_NOTES,
  type Final24DraftCall,
  type Final24DraftCard,
  type Final24DraftDailyResponse,
  type Final24DraftRunView,
  type Final24RouteProps,
} from './types';

export interface Final24DraftProps extends Final24RouteProps {
  initialDaily?: Final24DraftDailyResponse | null;
}

const PRACTICE_STORAGE_KEY = 'hd_f24_draft_practice_v1';
const F24_STATS_KEY = 'hd_final24_v1';
const F24_RUNS_KEY = 'hd_final24_runs_v1';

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

function cardMetaLine(card: Final24DraftCard): string {
  return `${card.position} · ${card.height} · ${card.season}`;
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
  const [lastPickedId, setLastPickedId] = useState<string | null>(null);
  const [animatingShot, setAnimatingShot] = useState<{ score: number; attempt: number } | null>(null);

  // Setup selections
  const [shooterId, setShooterId] = useState<string>('');
  const [call, setCall] = useState<Final24DraftCall | ''>('');
  const [confirmingGiveUp, setConfirmingGiveUp] = useState<boolean>(false);
  const [keepingSameFive, setKeepingSameFive] = useState<boolean>(false);

  const run = isPractice ? practiceRun : dailyRun;
  const loading = isPractice ? practiceLoading : dailyLoading;

  const stageHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const prevStageRef = useRef<string | null>(run?.stage ?? null);

  // Sync URL back/forward navigation with initialPractice
  useEffect(() => {
    if (prevInitialPracticeRef.current !== initialPractice) {
      prevInitialPracticeRef.current = initialPractice;
      setIsPractice(initialPractice);
      setAnimatingShot(null);
      setError(null);
      setConfirmingGiveUp(false);
      setKeepingSameFive(false);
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
      setShooterId('');
      setCall('');
      setLastPickedId(null);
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
    setShooterId('');
    setCall('');
    setLastPickedId(null);
    void fetchPractice(fresh.seed, fresh.actions);
  }, [fetchPractice]);

  // Move keyboard focus to each new stage heading when stage advances
  useEffect(() => {
    const nextStage = run?.stage ?? null;
    if (nextStage && prevStageRef.current && nextStage !== prevStageRef.current) {
      if (nextStage === 'setup1' || nextStage === 'setup2' || nextStage === 'second') {
        setShooterId('');
        setCall('');
      }
      if (nextStage !== 'review') setConfirmingGiveUp(false);
      if (nextStage !== 'second') setKeepingSameFive(false);
      window.requestAnimationFrame(() => {
        stageHeadingRef.current?.focus();
      });
    }
    prevStageRef.current = nextStage;
  }, [run?.stage]);

  // Also move focus once RimShot finishes revealing the review or done stage
  useEffect(() => {
    if (!animatingShot && (run?.stage === 'review' || run?.stage === 'done')) {
      window.requestAnimationFrame(() => {
        stageHeadingRef.current?.focus();
      });
    }
  }, [animatingShot, run?.stage]);

  const sendAction = useCallback(
    async (payload: PracticeAction, pickedId?: string) => {
      if (!run || busy) return;
      setBusy(true);
      setError(null);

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
          if (pickedId) setLastPickedId(pickedId);
          if (payload.type === 'play') {
            const nextScore = data.run.stage === 'review'
              ? data.run.review?.score
              : data.run.final?.score;
            if (typeof nextScore === 'number') {
              setAnimatingShot({ score: nextScore, attempt: Number(payload.attempt) || 1 });
            }
          }
          setPracticeRun(data.run);
        } catch {
          setError("Couldn't save that. Try again.");
        } finally {
          setBusy(false);
        }
        return;
      }

      if (!run.dateKey) {
        setBusy(false);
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
        if (pickedId) setLastPickedId(pickedId);
        if (payload.type === 'play') {
          const nextScore = data.run.stage === 'review'
            ? data.run.review?.score
            : data.run.final?.score;
          if (typeof nextScore === 'number') {
            setAnimatingShot({ score: nextScore, attempt: Number(payload.attempt) || 1 });
          }
        }
        setDailyRun(data.run);
      } catch {
        setError("Couldn't save that. Try again.");
      } finally {
        setBusy(false);
      }
    },
    [run, busy, isPractice, practiceStore]
  );

  const fiveCards = useMemo(() => {
    if (!run) return [];
    return [...run.locked, ...run.picks];
  }, [run]);

  const lockedIds = useMemo(() => {
    return new Set((run?.locked ?? []).map((c) => c.id));
  }, [run?.locked]);

  const coverageInfo = run ? COVERAGE_NOTES[run.defense.coverage] : null;
  const isRoundStage = run?.stage === 'round1' || run?.stage === 'round2' || run?.stage === 'round3';
  const isSetupStage = run?.stage === 'setup1' || run?.stage === 'setup2' || (run?.stage === 'second' && keepingSameFive);
  const canFinalise = Boolean(shooterId && call) && !busy;

  return (
    <div className="f24d-shell">
      <div className="f24d-vignette" aria-hidden="true" />
      <main className="f24d-container">
        <div className="f24d-board">
          <div className="f24d-clip" aria-hidden="true" />
          <div className="f24d-sheet">
            <header className="f24d-header-row">
              <div className="f24d-brand-row">
                <h1 className="f24d-title">Final 24</h1>
                {!isPractice && run?.challengeNumber != null && (
                  <span className="f24d-day-num">#{run.challengeNumber}</span>
                )}
              </div>
              <div className="f24d-header-controls">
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
              <div className="f24d-stage">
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
                <section className="f24d-top-strip" aria-label="Game situation and defense">
                  <div className="f24d-situation">Down 2 · 96–98 · 24 seconds left</div>
                  <div className="f24d-defense-line">
                    <span className="f24d-defense-name">vs. {run.defense.name}</span>
                    <span className="f24d-coverage">
                      <strong>{coverageInfo.label}</strong> — {coverageInfo.note}
                    </span>
                  </div>
                  <p className="f24d-defenders">{run.defense.players.join(' · ')}</p>
                </section>

                {/* Show Your teammates + drafted slots during drafting rounds */}
                {isRoundStage && (
                  <section className="f24d-roster-block" aria-label="Your teammates">
                    <div className="f24d-section-kicker">Your teammates</div>
                    <div className="f24d-roster-grid">
                      {run.locked.map((card) => (
                        <div key={card.id} className="f24d-slot is-locked">
                          <span className="f24d-slot-tag">Locked</span>
                          <span className="f24d-slot-name">{card.name}</span>
                          <span className="f24d-slot-meta">{cardMetaLine(card)}</span>
                        </div>
                      ))}
                      {[0, 1, 2].map((idx) => {
                        const pick = run.picks[idx];
                        if (pick) {
                          return (
                            <div
                              key={pick.id}
                              className={`f24d-slot${lastPickedId === pick.id ? ' is-new' : ''}`}
                            >
                              <span className="f24d-slot-tag">Pick {idx + 1}</span>
                              <span className="f24d-slot-name">{pick.name}</span>
                              <span className="f24d-slot-meta">{cardMetaLine(pick)}</span>
                            </div>
                          );
                        }
                        return (
                          <div key={`empty-${idx}`} className="f24d-slot is-empty">
                            <span className="f24d-slot-tag">Pick {idx + 1}</span>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {error && (
                  <div className="f24d-error" role="alert">
                    {error}
                  </div>
                )}

                {/* Draft Rounds 1-3 */}
                {isRoundStage && run.options && (
                  <section className="f24d-stage" aria-labelledby="f24d-round-heading">
                    <div className="f24d-stage-head">
                      <h2
                        id="f24d-round-heading"
                        ref={stageHeadingRef}
                        tabIndex={-1}
                        className="f24d-stage-title"
                      >
                        Round {run.round} of 3
                      </h2>
                      <span className="f24d-stage-hint">Pick one · no undo</span>
                    </div>
                    <div className="f24d-options-list">
                      {run.options.map((card) => (
                        <button
                          key={card.id}
                          type="button"
                          className="f24d-option-row hd-tactile-btn"
                          disabled={busy}
                          onClick={() =>
                            void sendAction(
                              { type: 'pick', round: run.round, playerId: card.id },
                              card.id
                            )
                          }
                        >
                          <span className="f24d-option-info">
                            <span className="f24d-option-name">{card.name}</span>
                            <span className="f24d-option-meta">{cardMetaLine(card)}</span>
                          </span>
                          <span className="f24d-option-cta">Take</span>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {/* Setup Screen: Who takes the shot + Call + Finalise Possession */}
                {!animatingShot && isSetupStage && (
                  <section className="f24d-stage" aria-labelledby="f24d-setup-heading">
                    <div className="f24d-stage-head">
                      <h2
                        id="f24d-setup-heading"
                        ref={stageHeadingRef}
                        tabIndex={-1}
                        className="f24d-stage-title"
                      >
                        Who takes the shot?
                      </h2>
                      <span className="f24d-stage-hint">
                        {run.stage === 'setup1' ? 'Your five' : 'Second try · final'}
                      </span>
                    </div>

                    <div className="f24d-shooter-grid" role="group" aria-label="Who takes the shot">
                      {fiveCards.map((card) => {
                        const isSelected = shooterId === card.id;
                        const isLocked = lockedIds.has(card.id);
                        return (
                          <button
                            key={card.id}
                            type="button"
                            className={`f24d-shooter-btn hd-tactile-btn${isSelected ? ' is-selected' : ''}`}
                            aria-pressed={isSelected}
                            disabled={busy}
                            onClick={() => setShooterId(card.id)}
                          >
                            <span className="f24d-shooter-top">
                              <span className="f24d-shooter-name">{card.name}</span>
                              {isLocked && <span className="f24d-shooter-badge">Teammate</span>}
                            </span>
                            <span className="f24d-shooter-meta">{cardMetaLine(card)}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="f24d-calls-grid" role="group" aria-label="Choose the call">
                      <button
                        type="button"
                        className={`f24d-call-btn hd-tactile-btn${call === 'three' ? ' is-selected' : ''}`}
                        aria-pressed={call === 'three'}
                        disabled={busy}
                        onClick={() => setCall('three')}
                      >
                        <span className="f24d-call-title">Go for the Win (3)</span>
                        <span className="f24d-call-sub">Make it and it’s over</span>
                      </button>
                      <button
                        type="button"
                        className={`f24d-call-btn hd-tactile-btn${call === 'two' ? ' is-selected' : ''}`}
                        aria-pressed={call === 'two'}
                        disabled={busy}
                        onClick={() => setCall('two')}
                      >
                        <span className="f24d-call-title">Play for Overtime (2)</span>
                        <span className="f24d-call-sub">Tie it, then outlast them</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      className="f24d-primary-btn hd-tactile-btn"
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
                      Finalise Possession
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

                {/* Shot animation — plays once after each play, never again on reload */}
                {animatingShot && (
                  <section className="f24d-stage" aria-label="Shot animation">
                    <RimShot
                      score={animatingShot.score}
                      onDone={() => {
                        window.setTimeout(() => setAnimatingShot(null), 450);
                      }}
                    />
                  </section>
                )}

                {/* Review after first try: score, curve, Keep vs Give up */}
                {!animatingShot && run.stage === 'review' && run.review && (
                  <section className="f24d-stage" aria-labelledby="f24d-review-heading">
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

                    {!confirmingGiveUp ? (
                      <div className="f24d-review-actions">
                        <button
                          type="button"
                          className="f24d-primary-btn hd-tactile-btn"
                          disabled={busy}
                          onClick={() => void sendAction({ type: 'keep' })}
                        >
                          Keep {run.review.score}
                        </button>
                        <button
                          type="button"
                          className="f24d-secondary-btn hd-tactile-btn"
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
                            className="f24d-primary-btn hd-tactile-btn"
                            disabled={busy}
                            onClick={() => setConfirmingGiveUp(false)}
                          >
                            Keep {run.review.score}
                          </button>
                          <button
                            type="button"
                            className="f24d-secondary-btn hd-tactile-btn"
                            disabled={busy}
                            onClick={() => void sendAction({ type: 'giveUp' })}
                          >
                            Give it up
                          </button>
                        </div>
                      </div>
                    )}
                  </section>
                )}

                {/* Second try: choose which pick goes, or keep all five */}
                {!animatingShot && run.stage === 'second' && !keepingSameFive && (
                  <section className="f24d-stage" aria-labelledby="f24d-drop-heading">
                    <div className="f24d-stage-head">
                      <h2
                        id="f24d-drop-heading"
                        ref={stageHeadingRef}
                        tabIndex={-1}
                        className="f24d-stage-title"
                      >
                        Which pick goes?
                      </h2>
                      <span className="f24d-stage-hint">Locked teammates stay</span>
                    </div>
                    <div className="f24d-options-list">
                      {run.picks.map((card) => (
                        <button
                          key={card.id}
                          type="button"
                          className="f24d-option-row hd-tactile-btn"
                          disabled={busy}
                          onClick={() => void sendAction({ type: 'drop', playerId: card.id })}
                        >
                          <span className="f24d-option-info">
                            <span className="f24d-option-name">{card.name}</span>
                            <span className="f24d-option-meta">{cardMetaLine(card)}</span>
                          </span>
                          <span className="f24d-option-cta">Give up</span>
                        </button>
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
                {!animatingShot && run.stage === 'pack' && run.pack && (
                  <section className="f24d-stage" aria-labelledby="f24d-pack-heading">
                    <div className="f24d-stage-head">
                      <h2
                        id="f24d-pack-heading"
                        ref={stageHeadingRef}
                        tabIndex={-1}
                        className="f24d-stage-title"
                      >
                        Take one from the pack
                      </h2>
                      {run.droppedCard && (
                        <span className="f24d-stage-hint">Replacing {run.droppedCard.name}</span>
                      )}
                    </div>
                    <div className="f24d-options-list">
                      {run.pack.map((card) => (
                        <button
                          key={card.id}
                          type="button"
                          className="f24d-option-row hd-tactile-btn"
                          disabled={busy}
                          onClick={() =>
                            void sendAction({ type: 'take', playerId: card.id }, card.id)
                          }
                        >
                          <span className="f24d-option-info">
                            <span className="f24d-option-name">{card.name}</span>
                            <span className="f24d-option-meta">{cardMetaLine(card)}</span>
                          </span>
                          <span className="f24d-option-cta">Take</span>
                        </button>
                      ))}
                    </div>
                  </section>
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
          </div>
        </div>
      </main>
    </div>
  );
}
