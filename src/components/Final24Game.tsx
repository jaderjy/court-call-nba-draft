import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, Lock, RotateCcw, Search, Shield, X } from 'lucide-react';
import {
  FINAL24_PLAYS,
  buildFinal24ShareText,
  evaluateFinal24,
  getFinal24DailyPuzzle,
  getFinal24PracticePuzzle,
  getLineupSlotLayout,
  resolveFinal24Player,
  sanitizeFinal24PuzzleForClient,
  searchFinal24Players,
  validateFinal24PartialPick,
  validateFinal24Submission,
  type Final24EvalResult,
  type Final24PlayId,
  type Final24Puzzle,
} from '../../shared/final24Engine.js';
import { getTodayDateKey } from '../../shared/dailyCalendar.js';
import { local } from '../utils/browserStorage';
import { copyText } from '../utils/copyText';
import { getOrCreateClientId } from '../utils/challengeLink';
import { downloadFinal24Card } from '../utils/final24Card';
import { PlayerAvatar } from './PlayerCard';
import { Final24CourtSim } from './Final24CourtSim';
import { DailyLeaderboardPanel } from './DailyLeaderboardPanel';

const STATS_KEY = 'hd_final24_v1';
const RUNS_KEY = 'hd_final24_runs_v1';

interface AttemptEntry {
  tryNumber: number;
  recalledIds: string[];
  playId: Final24PlayId;
  playName: string;
  playSubtitle?: string;
  winProb: number;
  avgUnderdog: number;
  multiplier: number;
  multiplierDisplay: string;
  formulaText: string;
  score: number;
  status: 'CLEARED' | 'SHORT';
  targetWinProb: number;
  takeaway: string;
  roleList: { role: string; id: string; name: string }[];
  recalledBreakdown: {
    id: string;
    name: string;
    underdogTier: number;
    primaryStrength: string;
    primaryFlaw: string | null;
    role: string;
  }[];
  made: boolean;
  clockLeft: number;
  replay: Final24EvalResult['replay'];
}

interface ServerAttempt {
  dateKey: string;
  status: 'active' | 'pending_decision' | 'complete';
  triesUsed: number;
  tries: AttemptEntry[];
  pendingTry: AttemptEntry | null;
  blockedPlayerIds: string[];
  forfeitedScores: number[];
  officialResult: {
    status: 'CLEARED' | 'SHORT';
    cleared: boolean;
    score: number;
    winProb: number;
    avgUnderdog: number;
    multiplier: number;
    multiplierDisplay: string;
    formulaText: string;
    playId: Final24PlayId;
    playName: string;
    triesUsed: number;
    forfeitedScore: number | null;
    made: boolean;
    clockLeft: number;
    takeaway: string;
    targetWinProb: number;
  } | null;
}

interface Final24GameProps {
  initialPractice?: boolean;
  onBackHome?: () => void;
}

function writeLocalRunCache(dateKey: string, attempt: ServerAttempt) {
  try {
    const rawRuns = JSON.parse(local.getItem(RUNS_KEY) || '{}') || {};
    if (attempt.officialResult) {
      rawRuns[dateKey] = {
        dateKey,
        score: attempt.officialResult.score,
        status: attempt.officialResult.status,
        winProb: attempt.officialResult.winProb,
        multiplierDisplay: attempt.officialResult.multiplierDisplay,
        triesUsed: attempt.officialResult.triesUsed,
        forfeitedScore: attempt.officialResult.forfeitedScore,
        playName: attempt.officialResult.playName,
      };
      local.setItem(RUNS_KEY, JSON.stringify(rawRuns));
    }
    if (attempt.status === 'complete' && attempt.officialResult) {
      const prev = JSON.parse(local.getItem(STATS_KEY) || '{}') || {};
      const lastDate = prev.lastPlayedDate;
      const streak = lastDate === dateKey ? (prev.streak || 1) : (prev.streak || 0) + 1;
      local.setItem(
        STATS_KEY,
        JSON.stringify({
          streak,
          lastPlayedDate: dateKey,
          todayScore: attempt.officialResult.score,
          todayStatus: attempt.officialResult.status,
        })
      );
    }
  } catch {}
}

export function Final24Game({ initialPractice = false }: Final24GameProps) {
  const dateKey = getTodayDateKey();
  const clientId = useMemo(() => getOrCreateClientId(), []);

  const [tab, setTab] = useState<'daily' | 'practice'>(initialPractice ? 'practice' : 'daily');
  const [practiceSeed, setPracticeSeed] = useState(() => `p-${Math.random().toString(36).slice(2, 9)}`);
  const [puzzle, setPuzzle] = useState<Final24Puzzle>(() =>
    initialPractice
      ? sanitizeFinal24PuzzleForClient(getFinal24PracticePuzzle(`p-${Date.now()}`))
      : sanitizeFinal24PuzzleForClient(getFinal24DailyPuzzle(dateKey))
  );
  const [attempt, setAttempt] = useState<ServerAttempt | null>(null);
  const [loading, setLoading] = useState(!initialPractice);
  const [submitting, setSubmitting] = useState(false);

  const [recalledIds, setRecalledIds] = useState<(string | null)[]>([null, null, null]);
  const [focusedOpenIdx, setFocusedOpenIdx] = useState(0);
  const [query, setQuery] = useState('');
  const [acOpen, setAcOpen] = useState(false);
  const [playId, setPlayId] = useState<Final24PlayId>('flare');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [simResult, setSimResult] = useState<Final24EvalResult | null>(null);
  const [simPlaying, setSimPlaying] = useState(false);
  const [replayNonce, setReplayNonce] = useState(1);
  const [forfeitConfirm, setForfeitConfirm] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isShaking, setIsShaking] = useState(false);
  const shakeTimerRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const triggerInputShake = useCallback((msg: string) => {
    setErrorMsg(msg);
    setIsShaking(false);
    if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
    // Double RAF ensures CSS animation retriggers cleanly without remounting/blurring input
    window.requestAnimationFrame(() => {
      setIsShaking(true);
      shakeTimerRef.current = window.setTimeout(() => setIsShaking(false), 480);
    });
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(35); } catch {}
    }
  }, []);

  useEffect(() => () => {
    if (shakeTimerRef.current) window.clearTimeout(shakeTimerRef.current);
  }, []);

  const loadDaily = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/final24/daily?clientId=${encodeURIComponent(clientId)}`);
      const json = await res.json();
      if (json.ok && json.puzzle) {
        setPuzzle(json.puzzle);
        if (json.attempt) {
          setAttempt(json.attempt);
          writeLocalRunCache(dateKey, json.attempt);
        }
      }
    } catch {
      setPuzzle(sanitizeFinal24PuzzleForClient(getFinal24DailyPuzzle(dateKey)));
    } finally {
      setLoading(false);
    }
  }, [clientId, dateKey]);

  useEffect(() => {
    if (tab === 'daily') {
      void loadDaily();
    } else {
      setPuzzle(sanitizeFinal24PuzzleForClient(getFinal24PracticePuzzle(practiceSeed)));
      setAttempt(null);
      setSimResult(null);
      setSimPlaying(false);
      setRecalledIds([null, null, null]);
      setFocusedOpenIdx(0);
      setErrorMsg(null);
      setForfeitConfirm(false);
      setLoading(false);
    }
  }, [tab, practiceSeed, loadDaily]);

  const layout = useMemo(() => getLineupSlotLayout(puzzle.lockedPair), [puzzle.lockedPair]);
  const blockedIds = useMemo(() => (tab === 'daily' ? attempt?.blockedPlayerIds || [] : []), [tab, attempt]);

  const excludeForSearch = useMemo(() => {
    const out = [...puzzle.lockedPair.map((p) => p.id)];
    for (const id of recalledIds) if (id) out.push(id);
    for (const id of blockedIds) out.push(id);
    return out;
  }, [puzzle.lockedPair, recalledIds, blockedIds]);

  // Blind name-only autocomplete: zero pos/team/OVR/tier/eligibility spoilers!
  const suggestions = useMemo(() => {
    if (query.trim().length < 2) return [];
    return searchFinal24Players(query, excludeForSearch, 8);
  }, [query, excludeForSearch]);

  const handleSelectCandidate = (candidateId: string) => {
    setErrorMsg(null);
    const check = validateFinal24PartialPick(puzzle, recalledIds, focusedOpenIdx, candidateId, blockedIds);
    if (!check.ok) {
      setAcOpen(false);
      triggerInputShake(check.error);
      inputRef.current?.focus();
      return;
    }
    setRecalledIds(check.recalledIds);
    setQuery('');
    setAcOpen(false);
    const nextEmpty = check.recalledIds.findIndex((x) => x === null);
    if (nextEmpty >= 0) setFocusedOpenIdx(nextEmpty);
  };

  const handleRemoveSlot = (openIdx: number) => {
    setRecalledIds((prev) => {
      const next = [...prev];
      next[openIdx] = null;
      return next;
    });
    setFocusedOpenIdx(openIdx);
    setErrorMsg(null);
    inputRef.current?.focus();
  };

  const handleRunPlay = async () => {
    if (submitting) return;
    setErrorMsg(null);
    setForfeitConfirm(false);
    const filled = recalledIds.filter((x): x is string => Boolean(x));
    if (filled.length < 3) {
      setErrorMsg('Fill all 3 open spots before running the play.');
      return;
    }
    // Client-side pre-check (authoritative check still runs on server for Daily!)
    const pre = validateFinal24Submission(puzzle, filled, blockedIds);
    if (!pre.ok) {
      setErrorMsg(pre.error);
      return;
    }

    setSubmitting(true);
    try {
      if (tab === 'daily') {
        const res = await fetch('/api/final24/attempt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: 'submit', dateKey, clientId, recalledIds: filled, playId }),
        });
        const json = await res.json();
        if (!res.ok || !json.ok) {
          setErrorMsg(json.error || 'Could not submit that lineup.');
          if (json.attempt) setAttempt(json.attempt);
          return;
        }
        setAttempt(json.attempt);
        writeLocalRunCache(dateKey, json.attempt);
        if (json.latestTry) {
          setSimResult(json.latestTry as unknown as Final24EvalResult);
          setReplayNonce((n) => n + 1);
          setSimPlaying(true);
        }
      } else {
        const fullPuzzle = getFinal24PracticePuzzle(practiceSeed);
        const evalRes = evaluateFinal24(fullPuzzle, filled, playId);
        setSimResult(evalRes);
        setReplayNonce((n) => n + 1);
        setSimPlaying(true);
      }
    } catch {
      setErrorMsg('Network hiccup — try running the play again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBank = async () => {
    if (submitting || tab !== 'daily') return;
    setSubmitting(true);
    setErrorMsg(null);
    setForfeitConfirm(false);
    try {
      const res = await fetch('/api/final24/attempt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'bank', dateKey, clientId }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Could not bank that score.');
        return;
      }
      setAttempt(json.attempt);
      writeLocalRunCache(dateKey, json.attempt);
    } finally {
      setSubmitting(false);
    }
  };

  const handleForfeit = async () => {
    if (submitting || tab !== 'daily') return;
    if (!forfeitConfirm) {
      setForfeitConfirm(true);
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    setForfeitConfirm(false);
    try {
      const res = await fetch('/api/final24/attempt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'forfeit', dateKey, clientId }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setErrorMsg(json.error || 'Could not forfeit that try.');
        return;
      }
      setAttempt(json.attempt);
      writeLocalRunCache(dateKey, json.attempt);
      setSimResult(null);
      setSimPlaying(false);
      setRecalledIds([null, null, null]);
      setFocusedOpenIdx(0);
    } finally {
      setSubmitting(false);
    }
  };

  const handleTryAgain = () => {
    setSimResult(null);
    setSimPlaying(false);
    setForfeitConfirm(false);
    setErrorMsg(null);
  };

  const official = tab === 'daily' && attempt?.status === 'complete' ? attempt.officialResult : null;
  const pendingTry = tab === 'daily' && attempt?.status === 'pending_decision' ? attempt.pendingTry : null;
  const displayedTry = !simPlaying
    ? (simResult || (pendingTry as unknown as Final24EvalResult | null) || null)
    : null;
  const triesUsed = tab === 'daily' ? attempt?.triesUsed || 0 : 0;
  const activeTryNum = Math.min(3, triesUsed + 1);
  const lastForfeited = attempt?.forfeitedScores?.length ? attempt.forfeitedScores[attempt.forfeitedScores.length - 1] : null;

  const shareText = useMemo(() => {
    if (!official) return '';
    return buildFinal24ShareText({
      challengeNumber: puzzle.challengeNumber,
      defenseName: puzzle.defense.name,
      scenarioLabel: puzzle.scenario.label,
      clockSeconds: puzzle.scenario.clockSeconds,
      playName: official.playName,
      winProb: official.winProb,
      multiplier: official.multiplier,
      score: official.score,
      status: official.status,
      triesUsed: official.triesUsed,
      made: official.made,
      clockLeft: official.clockLeft,
      forfeitedScore: official.forfeitedScore,
    });
  }, [official, puzzle]);

  const handleCopyShare = async () => {
    if (!shareText) return;
    if (await copyText(shareText)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownloadShare = async () => {
    if (!official) return;
    await downloadFinal24Card({
      challengeNumber: puzzle.challengeNumber,
      defenseName: puzzle.defense.name,
      playName: official.playName,
      winProb: official.winProb,
      multiplierDisplay: official.multiplierDisplay,
      score: official.score,
      status: official.status,
      triesUsed: official.triesUsed,
      made: official.made,
      clockLeft: official.clockLeft,
      forfeitedScore: official.forfeitedScore,
    });
  };

  if (loading) {
    return (
      <main className="f24-page">
        <div className="f24-loading">Loading today’s Final 24…</div>
      </main>
    );
  }

  return (
    <main className="f24-page">
      {/* Top Bar / Mode Toggle */}
      <div className="f24-hud">
        <div className="f24-hud-left">
          <h1 className="eb-display f24-title">Final 24</h1>
          <span className="f24-meta-pill font-mono-num">
            {tab === 'daily' ? `#${puzzle.challengeNumber}` : 'FREE PLAY'} · {puzzle.scenario.label.toUpperCase()} · {puzzle.scenario.clockSeconds.toFixed(1)}s
          </span>
          <span className="f24-goal-pill font-mono-num">Goal: ≥ {puzzle.targetWinProb}%</span>
        </div>
        <div className="f24-hud-right">
          {tab === 'daily' && (
            <span className="f24-try-pill font-mono-num">
              {official ? `${official.triesUsed}/3 tries · ${official.status}` : `Try ${activeTryNum}/3`}
            </span>
          )}
          <div className="f24-mode-tabs" role="tablist" aria-label="Final 24 mode">
            <button type="button" role="tab" aria-selected={tab === 'daily'} onClick={() => setTab('daily')}>Daily</button>
            <button type="button" role="tab" aria-selected={tab === 'practice'} onClick={() => setTab('practice')}>Free Play</button>
          </div>
        </div>
      </div>

      {/* Opponent Defense Card */}
      <section className="f24-defense-card" aria-label="Opposing defense">
        <div className="f24-defense-head">
          <div>
            <span className="f24-kicker font-mono-num">TODAY’S DEFENSE</span>
            <h2 className="eb-display f24-defense-name">{puzzle.defense.headline}</h2>
          </div>
          <span className="f24-cov-tag font-mono-num">{puzzle.defense.coverage.toUpperCase()}</span>
        </div>
        <div className="f24-def-grid">
          {puzzle.defense.players.map((df) => (
            <div key={df.id} className="f24-def-chip">
              <PlayerAvatar
                player={{
                  id: df.id,
                  name: df.name,
                  primaryPos: df.pos,
                  team: df.team,
                  teamColor: df.teamColor,
                  secondaryColor: df.secondaryColor,
                  jersey: df.jersey,
                }}
                size="sm"
              />
              <div className="min-w-0">
                <div className="f24-def-pos font-mono-num">{df.pos}</div>
                <div className="f24-def-name">{df.name}</div>
                {df.note && <div className="f24-def-note font-mono-num">{df.note}</div>}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Active Sim Animation */}
      {simPlaying && simResult && (
        <Final24CourtSim
          puzzle={puzzle}
          result={simResult}
          replayNonce={replayNonce}
          onComplete={() => setSimPlaying(false)}
        />
      )}

      {/* Official Completed Run View */}
      {!simPlaying && official && tab === 'daily' && (
        <div className="f24-results-wrap">
          <section className="f24-result-hero">
            <div className="f24-result-top">
              <div>
                <div className="f24-kicker font-mono-num">
                  FINAL 24 #{puzzle.challengeNumber} · OFFICIAL · VS. {puzzle.defense.name.toUpperCase()}
                </div>
                <div className="f24-score-line">
                  <strong className="eb-display f24-big-score">{official.score.toFixed(1)}</strong>
                  <span className={`f24-status-badge font-mono-num ${official.status === 'CLEARED' ? 'is-cleared' : 'is-short'}`}>
                    {official.triesUsed}/3 · {official.status}
                  </span>
                </div>
                <p className="f24-formula font-mono-num">{official.formulaText}</p>
                <p className="f24-wp-caption font-mono-num">{official.winProb}% Win Prob (100-sim model)</p>
                {official.forfeitedScore != null && (
                  <p className="f24-forfeit-note font-mono-num">forfeited {official.forfeitedScore.toFixed(1)}</p>
                )}
              </div>
              <span className={`f24-shot-badge font-mono-num ${official.made ? 'is-made' : 'is-miss'}`}>
                {official.made ? `✓ MADE · ${official.clockLeft.toFixed(1)}s` : '✕ MISS'}
              </span>
            </div>
            <p className="f24-takeaway">{official.takeaway}</p>
          </section>

          {/* Locked Share Card (header: Share Card + Copy + Download, NO raw text box!) */}
          <section className="f24-share-wrap" aria-label="Share card">
            <div className="f24-share-head">
              <span className="f24-kicker font-mono-num">Share Card</span>
              <div className="f24-share-btns">
                <button type="button" onClick={handleCopyShare} className="eb-btn eb-btn-primary">
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button type="button" onClick={handleDownloadShare} className="eb-btn eb-btn-secondary">
                  <Download className="h-3.5 w-3.5" /> Download
                </button>
              </div>
            </div>
            <div className="f24-share-card">
              <div className="f24-share-card-top font-mono-num">
                <span>HOOPDUEL · FINAL 24 #{puzzle.challengeNumber}</span>
                <span className="f24-share-def">VS. {puzzle.defense.name.toUpperCase()}</span>
              </div>
              <div className="f24-share-card-mid">
                <div>
                  <strong className="eb-display">{official.score.toFixed(1)}</strong>
                  <span className={`f24-share-status font-mono-num ${official.status === 'CLEARED' ? 'is-cleared' : 'is-short'}`}>
                    Try {official.triesUsed}/3 · {official.status}
                  </span>
                  {official.forfeitedScore != null && (
                    <span className="f24-share-forfeit font-mono-num">forfeited {official.forfeitedScore.toFixed(1)}</span>
                  )}
                </div>
                <span className="f24-share-play font-mono-num">{official.playName}</span>
              </div>
              <div className="f24-share-stats font-mono-num">
                <div>
                  <span>WIN PROB</span>
                  <strong>{official.winProb}%</strong>
                </div>
                <div>
                  <span>UNDERDOG</span>
                  <strong>{official.multiplierDisplay}×</strong>
                </div>
                <div>
                  <span>RESULT</span>
                  <strong className={official.made ? 'is-made' : 'is-miss'}>
                    {official.made ? `✓ MADE · ${official.clockLeft.toFixed(1)}s` : '✕ MISS'}
                  </strong>
                </div>
              </div>
              <div className="f24-share-foot font-mono-num">
                <span>No names spoiled · Can you clear it?</span>
                <span>hoopduel.app/final-24</span>
              </div>
            </div>
          </section>

          <DailyLeaderboardPanel
            mode="final24"
            dateKey={dateKey}
            mySubmission={{
              score: official.score,
              tiebreaker: official.winProb,
              meta: {
                cleared: official.status === 'CLEARED',
                status: official.status,
                winProb: official.winProb,
                multiplierDisplay: official.multiplierDisplay,
                playName: official.playName,
                triesUsed: official.triesUsed,
                forfeitedScore: official.forfeitedScore,
                made: official.made,
                clockLeft: official.clockLeft,
              },
            }}
          />
        </div>
      )}

      {/* Pending Try Result (Bank vs Forfeit & Replay, or SHORT Retry, or Practice result) */}
      {!simPlaying && !official && displayedTry && (
        <section className="f24-result-hero">
          <div className="f24-result-top">
            <div>
              <div className="f24-kicker font-mono-num">
                {tab === 'daily' ? `TRY ${pendingTry?.tryNumber ?? triesUsed}/3` : 'FREE PLAY'} · {displayedTry.playName.toUpperCase()}
              </div>
              <div className="f24-score-line">
                <strong className="eb-display f24-big-score">{displayedTry.score.toFixed(1)}</strong>
                <span className={`f24-status-badge font-mono-num ${displayedTry.status === 'CLEARED' ? 'is-cleared' : 'is-short'}`}>
                  {displayedTry.status}
                </span>
              </div>
              <p className="f24-formula font-mono-num">{displayedTry.formulaText}</p>
              <p className="f24-wp-caption font-mono-num">{displayedTry.winProb}% Win Prob (100-sim model) · Goal ≥ {displayedTry.targetWinProb}%</p>
            </div>
            <span className={`f24-shot-badge font-mono-num ${displayedTry.replay.made ? 'is-made' : 'is-miss'}`}>
              {displayedTry.replay.made ? `✓ MADE · ${displayedTry.replay.clockLeft.toFixed(1)}s` : '✕ MISS'}
            </span>
          </div>

          <p className="f24-takeaway">{displayedTry.takeaway}</p>

          {/* Recalled Trio Breakdown + Auto-Assigned Roles */}
          <div className="f24-breakdown-grid">
            {displayedTry.recalledBreakdown.map((p) => (
              <div key={p.id} className="f24-breakdown-chip">
                <div>
                  <strong>{p.name}</strong>
                  <span className="font-mono-num">{p.role} · {p.primaryStrength}</span>
                </div>
                <span className="f24-tier-pill font-mono-num">+{p.underdogTier}</span>
              </div>
            ))}
          </div>

          {/* Bank vs Forfeit & Replay (CLEARED Try 1-2) OR Try Again */}
          <div className="f24-decision-row">
            {tab === 'daily' && pendingTry ? (
              <>
                <button type="button" onClick={handleBank} disabled={submitting} className="eb-btn eb-btn-primary">
                  Bank {pendingTry.score.toFixed(1)}
                </button>
                <button
                  type="button"
                  onClick={handleForfeit}
                  disabled={submitting}
                  className={`eb-btn ${forfeitConfirm ? 'f24-btn-danger' : 'eb-btn-secondary'}`}
                >
                  {forfeitConfirm ? `Confirm: Drop ${pendingTry.score.toFixed(1)}?` : 'Forfeit & Replay'}
                </button>
                {forfeitConfirm && (
                  <button type="button" onClick={() => setForfeitConfirm(false)} className="eb-link-quiet">
                    Cancel
                  </button>
                )}
              </>
            ) : tab === 'daily' ? (
              <button type="button" onClick={handleTryAgain} className="eb-btn eb-btn-primary">
                <RotateCcw className="h-3.5 w-3.5" /> Try Again ({activeTryNum}/3)
              </button>
            ) : (
              <>
                <button type="button" onClick={handleTryAgain} className="eb-btn eb-btn-secondary">
                  Adjust Lineup
                </button>
                <button
                  type="button"
                  onClick={() => setPracticeSeed(`p-${Math.random().toString(36).slice(2, 9)}`)}
                  className="eb-btn eb-btn-primary"
                >
                  New Defense
                </button>
              </>
            )}
          </div>
          {forfeitConfirm && (
            <p className="f24-forfeit-warn font-mono-num">
              Drops {pendingTry?.score.toFixed(1)} permanently and blocks these 3 players for your remaining tries.
            </p>
          )}
        </section>
      )}

      {/* Untimed 2 Locked + Recall 3 Lineup Builder */}
      {!simPlaying && !official && !pendingTry && (
        <section className="f24-builder" aria-label="Lineup builder">
          <div className="f24-rule-banner">
            <div>
              <span className="f24-rule-tag font-mono-num">RULE</span>
              <strong>{puzzle.ruleSummary}</strong>
            </div>
            <span className="f24-rule-meta font-mono-num">Locked pair excluded from rule &amp; underdog score</span>
          </div>

          {blockedIds.length > 0 && (
            <div className="f24-blocked-bar font-mono-num">
              <Lock className="h-3.5 w-3.5" />
              <span>
                Forfeited ({lastForfeited != null ? lastForfeited.toFixed(1) : '—'}):{' '}
                {blockedIds.map((id) => resolveFinal24Player(id)?.name || id).join(', ')}
              </span>
            </div>
          )}

          {/* Flexible G / G / F / F / FLEX 5-Man Board */}
          <div className="f24-slots-grid">
            {layout.slots.map((slotType, slotIdx) => {
              const lockedPlayer = layout.assigned[slotIdx];
              if (lockedPlayer) {
                return (
                  <div key={slotIdx} className="f24-slot-card is-locked">
                    <div className="f24-slot-top font-mono-num">
                      <span>{slotType}</span>
                      <span className="f24-locked-badge"><Lock className="h-2.5 w-2.5" /> LOCKED</span>
                    </div>
                    <div className="f24-slot-body">
                      <PlayerAvatar
                        player={{
                          id: lockedPlayer.id,
                          name: lockedPlayer.name,
                          primaryPos: lockedPlayer.pos,
                          team: lockedPlayer.team,
                          teamColor: lockedPlayer.teamColor,
                          secondaryColor: lockedPlayer.secondaryColor,
                          jersey: lockedPlayer.jersey,
                        }}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="f24-slot-name">{lockedPlayer.name}</div>
                        <div className="f24-slot-strength font-mono-num">{lockedPlayer.strength}</div>
                      </div>
                    </div>
                    {lockedPlayer.primaryFlaw && (
                      <div className="f24-flaw-pill font-mono-num">{lockedPlayer.primaryFlaw}</div>
                    )}
                  </div>
                );
              }
              const openIdx = layout.openSlotIndices.indexOf(slotIdx);
              const pickedId = recalledIds[openIdx];
              const picked = pickedId ? resolveFinal24Player(pickedId) : null;
              const isFocused = focusedOpenIdx === openIdx;
              return (
                <div
                  key={slotIdx}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setFocusedOpenIdx(openIdx);
                    inputRef.current?.focus();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setFocusedOpenIdx(openIdx);
                      inputRef.current?.focus();
                    }
                  }}
                  className={`f24-slot-card ${isFocused ? 'is-focused' : ''} ${picked ? 'is-filled' : 'is-empty'}`}
                >
                  <div className="f24-slot-top font-mono-num">
                    <span>{slotType}</span>
                    {picked ? (
                      <button
                        type="button"
                        aria-label={`Remove ${picked.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveSlot(openIdx);
                        }}
                        className="f24-slot-clear"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <span>OPEN</span>
                    )}
                  </div>
                  {picked ? (
                    <div className="f24-slot-body">
                      <PlayerAvatar
                        player={{
                          id: picked.id,
                          name: picked.name,
                          primaryPos: picked.pos,
                          team: picked.team,
                          teamColor: picked.teamColor,
                          secondaryColor: picked.secondaryColor,
                          jersey: picked.jersey,
                        }}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="f24-slot-name">{picked.name}</div>
                        <div className="f24-slot-picked-meta font-mono-num">Locked into slot</div>
                      </div>
                    </div>
                  ) : (
                    <div className="f24-slot-empty-copy">
                      <span>Pick a player</span>
                      <span className="font-mono-num">No timer</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Blind Name-Only Autocomplete */}
          {(() => {
            const slotCode = layout.openSlotTypes[focusedOpenIdx] || 'FLEX';
            const slotLabel = slotCode === 'G' ? 'Guard' : slotCode === 'F' ? 'Forward' : 'Flex (any position)';
            return (
          <div className="f24-search-box">
            <div className={`f24-search-wrap ${isShaking ? 'is-invalid' : ''}`}>
              <Search className="f24-search-icon h-4 w-4" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setAcOpen(true);
                  setErrorMsg(null);
                }}
                onFocus={() => setAcOpen(true)}
                onBlur={() => window.setTimeout(() => setAcOpen(false), 160)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (suggestions.length > 0) {
                      handleSelectCandidate(suggestions[0].id);
                    } else if (query.trim().length > 0) {
                      setAcOpen(false);
                      triggerInputShake(`No NBA player found for "${query.trim()}".`);
                    }
                  }
                }}
                placeholder={`Type any NBA player name for ${slotLabel}...`}
                aria-label={`Search NBA player by name for ${slotLabel}`}
                className="f24-search-input"
              />
            </div>
            {acOpen && suggestions.length > 0 && (
              <ul className="f24-ac-list" role="listbox" aria-label="Player suggestions">
                {suggestions.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="f24-ac-item"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleSelectCandidate(item.id);
                      }}
                    >
                      {item.displayName}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {errorMsg && <p className="f24-error" role="alert">{errorMsg}</p>}
          </div>
            );
          })()}

          {/* 3-Play Selector */}
          <div className="f24-plays-section">
            <div className="f24-kicker font-mono-num">Call the Play</div>
            <div className="f24-plays-grid">
              {FINAL24_PLAYS.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  aria-pressed={playId === pl.id}
                  onClick={() => setPlayId(pl.id as Final24PlayId)}
                  className={`f24-play-card ${playId === pl.id ? 'is-active' : ''}`}
                >
                  <svg viewBox="0 0 120 88" className="f24-play-svg" aria-hidden="true">
                    <line x1="6" y1="6" x2="114" y2="6" className="f24-line" strokeWidth="1.3" />
                    <line x1="6" y1="6" x2="6" y2="88" className="f24-line" strokeWidth="1.3" />
                    <line x1="114" y1="6" x2="114" y2="88" className="f24-line" strokeWidth="1.3" />
                    <rect x="40" y="6" width="40" height="44" fill="none" className="f24-line" strokeWidth="1.2" />
                    <circle cx="60" cy="18" r="3.5" fill="none" stroke="#E85D22" strokeWidth="1.5" />
                    <path d="M14 6 L14 38 A48 48 0 0 0 106 38 L106 6" fill="none" className="f24-line" strokeWidth="1.2" />
                    {pl.id === 'flare' && (
                      <>
                        <path d="M84 68 Q94 42 102 26" stroke="#34D399" strokeWidth="2.5" fill="none" strokeDasharray="4 3" />
                        <path d="M58 64 L82 48" stroke="#E5A93C" strokeWidth="2" fill="none" />
                        <circle cx="58" cy="64" r="5.5" fill="#E85D22" />
                        <circle cx="48" cy="44" r="5.5" fill="#E5A93C" />
                        <circle cx="84" cy="68" r="5.5" fill="#34D399" />
                      </>
                    )}
                    {pl.id === 'pnr' && (
                      <>
                        <path d="M55 72 Q55 44 68 24" stroke="#E85D22" strokeWidth="2.5" fill="none" strokeDasharray="4 3" />
                        <circle cx="38" cy="54" r="5.5" fill="#E5A93C" />
                        <circle cx="55" cy="72" r="5.5" fill="#E85D22" />
                        <circle cx="96" cy="40" r="5.5" fill="#34D399" />
                      </>
                    )}
                    {pl.id === 'iso' && (
                      <>
                        <path d="M60 74 L60 32" stroke="#E5A93C" strokeWidth="2.5" fill="none" strokeDasharray="4 3" />
                        <circle cx="18" cy="30" r="5.5" fill="#E85D22" />
                        <circle cx="60" cy="74" r="5.5" fill="#E5A93C" />
                        <circle cx="102" cy="30" r="5.5" fill="#34D399" />
                      </>
                    )}
                  </svg>
                  <div className="min-w-0">
                    <div className="eb-display f24-play-name">{pl.name}</div>
                    <div className="f24-play-sub">{pl.subtitle}</div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="f24-submit-row">
            <span className="f24-submit-note">
              <Shield className="h-3.5 w-3.5" /> Scored by 100-sim Win Prob × Underdog multiplier (goal ≥ {puzzle.targetWinProb}%)
            </span>
            <button
              type="button"
              onClick={handleRunPlay}
              disabled={submitting || recalledIds.some((x) => !x)}
              className="eb-btn eb-btn-primary f24-run-btn"
            >
              {submitting ? 'Simulating…' : 'Inbound & Run 24.0s →'}
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
