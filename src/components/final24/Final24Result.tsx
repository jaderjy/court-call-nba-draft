import { useState } from 'react';
import { useAuth } from '../../utils/authContext';
import { session } from '../../utils/browserStorage';
import { copyText } from '../../utils/copyText';
import { buildFinal24DraftShareText, downloadFinal24DraftCard } from '../../utils/final24Card';
import { COMPARE_RETURN_KEY } from '../ComparePage';
import { DailyCrewStrip } from '../DailyCrewStrip';
import { DailyLeaderboardPanel } from '../DailyLeaderboardPanel';
import { ScoreCurve } from './ScoreCurve';
import type {
  Final24DraftFinal,
  Final24DraftReason,
  Final24DraftRunView,
  Final24DraftSeenCard,
} from './types';

export interface Final24ResultProps {
  run: Final24DraftRunView;
  final: Final24DraftFinal;
  isPractice?: boolean;
  headingRef?: React.RefObject<HTMLHeadingElement | null>;
  onStartPractice?: () => void;
  onNewPractice?: () => void;
  onOpenDynasty?: () => void;
  onNavigatePath?: (path: string) => void;
}

const PART_META: Array<{ key: string; label: string }> = [
  { key: 'shooter', label: 'The shot' },
  { key: 'setUp', label: 'The setup' },
  { key: 'screen', label: 'The screen' },
  { key: 'spacing', label: 'Spacing' },
  { key: 'overtime', label: 'Overtime' },
];

export function buildReasonSentence(reason: Final24DraftReason): string {
  if (reason.kind === 'call') return 'Right team, wrong call.';
  if (reason.kind === 'shooter') return 'Right team, wrong shooter.';

  const helped = Boolean(reason.helped);
  const shooter = reason.shooterName || 'Your shooter';
  const setup = reason.setUpName || 'Your lead handler';
  const screener = reason.screenerName || '';

  switch (reason.part) {
    case 'shooter':
      return helped
        ? `${shooter} was the right shooter for this look.`
        : `${shooter} wasn’t the shooter for this look.`;
    case 'setUp':
      return helped
        ? `${setup} set it up better than most could today.`
        : `${setup} couldn’t create enough separation to set it up.`;
    case 'screen':
      return helped
        ? (screener
            ? `${screener} set a screen that freed up the look.`
            : 'A strong screen freed up the look.')
        : 'Nobody set a good enough screen.';
    case 'spacing':
      return helped
        ? 'The floor spacing kept help defenders away.'
        : 'The spacing let the defense crowd the play.';
    case 'overtime':
      return helped
        ? 'This five was built to hold up in overtime.'
        : 'This five didn’t have enough two-way punch for overtime.';
    default:
      return helped
        ? 'This five fit together well against the coverage.'
        : 'This five left too much on the table against the coverage.';
  }
}

export function buildDraftShareText(run: Final24DraftRunView, final: Final24DraftFinal): string {
  return buildFinal24DraftShareText({
    challengeNumber: run.challengeNumber,
    defenseName: run.defense.name,
    score: final.score,
    beats: final.beats,
    triesUsed: final.triesUsed,
    histogram: final.histogram,
  });
}

function formatCardStats(card: Final24DraftSeenCard): string {
  const parts: string[] = [];
  if (card.stats.ppg && card.stats.ppg > 0) parts.push(`${card.stats.ppg} PPG`);
  if (card.stats.apg && card.stats.apg > 0) parts.push(`${card.stats.apg} APG`);
  if (card.stats.rpg && card.stats.rpg > 0) parts.push(`${card.stats.rpg} RPG`);
  if (card.stats.threePct && card.stats.threePct > 0) parts.push(`${card.stats.threePct}% 3P`);
  return parts.join(' · ');
}

function sourceLabel(card: Final24DraftSeenCard): string {
  if (card.source === 'locked') return 'Teammate';
  if (card.dropped) return 'Given up';
  if (card.picked) return 'Your five';
  if (card.source === 'pack') return 'Pack';
  return `Round ${card.source.slice(-1)}`;
}

export function Final24Result({
  run,
  final,
  isPractice = false,
  headingRef,
  onStartPractice,
  onNewPractice,
  onOpenDynasty,
  onNavigatePath,
}: Final24ResultProps) {
  const { user } = useAuth();
  const [copied, setCopied] = useState(false);
  const [compareState, setCompareState] = useState<'idle' | 'busy' | 'copied'>('idle');
  const reasonText = buildReasonSentence(final.reason);

  const visibleParts = PART_META.filter(({ key }) => typeof final.parts[key] === 'number');

  const compareReturnToken = (() => {
    if (isPractice || !run.dateKey) return null;
    try {
      const raw = session.getItem(COMPARE_RETURN_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed?.mode === 'final24' && parsed?.dateKey === run.dateKey && typeof parsed?.token === 'string') {
        return parsed.token;
      }
    } catch {}
    return null;
  })();

  const handleShare = async () => {
    const text = buildDraftShareText(run, final);
    const ok = await copyText(text);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownloadCard = async () => {
    await downloadFinal24DraftCard({
      challengeNumber: run.challengeNumber,
      defenseName: run.defense.name,
      score: final.score,
      beats: final.beats,
      triesUsed: final.triesUsed,
      histogram: final.histogram,
    });
  };

  const handleCompareLink = async () => {
    if (!run.dateKey || !user || compareState === 'busy') return;
    setCompareState('busy');
    try {
      const res = await fetch('/api/compare', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'final24', dateKey: run.dateKey }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok && json.url) {
        await copyText(json.url);
        setCompareState('copied');
        window.setTimeout(() => setCompareState('idle'), 2000);
        return;
      }
    } catch {}
    setCompareState('idle');
  };

  const submission = !isPractice && run.dateKey
    ? {
        score: final.score,
        tiebreaker: 0,
        meta: {
          version: 'f24-draft-v1',
          beats: final.beats,
          triesUsed: final.triesUsed,
        },
      }
    : null;

  return (
    <div className="f24d-result">
      <h2
        ref={headingRef}
        tabIndex={-1}
        className="sr-only"
      >
        Final score {final.score}
      </h2>

      {/* 1. Score and curve */}
      <ScoreCurve
        score={final.score}
        beats={final.beats}
        histogram={final.histogram}
        subline={final.givenUpScore != null ? `First try: ${final.givenUpScore}, given up.` : null}
      />

      {/* 2. One sentence on why */}
      <p className="f24d-reason" data-final-part="reason">
        {reasonText}
      </p>

      {/* 3. The parts as bars, each with a tick at today's average */}
      <section className="f24d-section" aria-label="Play breakdown">
        <div className="f24d-section-head">
          <h3 className="f24d-subhead">How the play broke down</h3>
          <span className="f24d-legend">Tick = today’s average</span>
        </div>
        <div className="f24d-parts-list">
          {visibleParts.map(({ key, label }) => {
            const valPct = Math.max(4, Math.min(100, Math.round((final.parts[key] ?? 0) * 100)));
            const avgPct = Math.max(2, Math.min(98, Math.round((final.averages[key] ?? 0.5) * 100)));
            const isHighlighted = final.reason.kind === 'part' && final.reason.part === key;
            return (
              <div
                key={key}
                className={`f24d-part-row${isHighlighted ? ' is-featured' : ''}`}
                data-part-key={key}
              >
                <div className="f24d-part-label">{label}</div>
                <div className="f24d-part-track" aria-hidden="true">
                  <div className="f24d-part-fill" style={{ width: `${valPct}%` }} />
                  <div className="f24d-part-tick" style={{ left: `${avgPct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Best play today */}
      <section className="f24d-section f24d-best-box" aria-label="Best play today">
        <h3 className="f24d-subhead">Best play today</h3>
        <p className="f24d-best-five">
          {final.bestPlay.five.map((c) => c.name).join(' · ')}
        </p>
        <p className="f24d-best-meta">
          Shooter: <strong>{final.bestPlay.shooterName}</strong> · {final.bestPlay.callName}
        </p>
      </section>

      {/* 5. Every card seen: Shooting, Playmaking, Defense + real stats */}
      <section className="f24d-section" aria-label="Cards seen">
        <div className="f24d-section-head">
          <h3 className="f24d-subhead">Every card seen</h3>
          <span className="f24d-legend">{final.cardsSeen.length} players</span>
        </div>
        <div className="f24d-cards-grid">
          {final.cardsSeen.map((card) => {
            const statLine = formatCardStats(card);
            return (
              <div
                key={card.id}
                className={`f24d-seen-card${card.picked ? ' is-picked' : ''}${card.dropped ? ' is-dropped' : ''}`}
              >
                <div className="f24d-seen-top">
                  <span className="f24d-seen-name">{card.name}</span>
                  <span className="f24d-seen-tag">{sourceLabel(card)}</span>
                </div>
                <div className="f24d-seen-bio">
                  {card.position} · {card.height} · {card.season}
                </div>
                <div className="f24d-seen-grades">
                  <span>Shooting: <strong>{card.grades.shooting}</strong></span>
                  <span>Playmaking: <strong>{card.grades.playmaking}</strong></span>
                  <span>Defense: <strong>{card.grades.defense}</strong></span>
                </div>
                {statLine && <div className="f24d-seen-stats">{statLine}</div>}
              </div>
            );
          })}
        </div>
      </section>

      {/* 6. Share, leaderboard, Free Play and $15 Dynasty */}
      <section className="f24d-section f24d-actions-section" aria-label="Next steps">
        <div className="f24d-action-row">
          {!isPractice && (
            <>
              <button
                type="button"
                className="f24d-primary-btn hd-tactile-btn"
                onClick={() => void handleShare()}
              >
                {copied ? 'Copied' : 'Copy share text'}
              </button>
              <button
                type="button"
                className="f24d-secondary-btn hd-tactile-btn"
                onClick={() => void handleDownloadCard()}
              >
                Share image
              </button>
              {user && (
                <button
                  type="button"
                  className="f24d-secondary-btn hd-tactile-btn"
                  disabled={compareState === 'busy'}
                  onClick={() => void handleCompareLink()}
                >
                  {compareState === 'copied' ? 'Compare link copied' : 'Send Compare Link'}
                </button>
              )}
              {compareReturnToken && onNavigatePath && (
                <button
                  type="button"
                  className="f24d-secondary-btn hd-tactile-btn"
                  onClick={() => onNavigatePath(`/c/${compareReturnToken}`)}
                >
                  Return to Compare →
                </button>
              )}
            </>
          )}
          {isPractice ? (
            <button
              type="button"
              className="f24d-primary-btn hd-tactile-btn"
              onClick={onNewPractice}
            >
              New puzzle
            </button>
          ) : (
            onStartPractice && (
              <button
                type="button"
                className="f24d-secondary-btn hd-tactile-btn"
                onClick={onStartPractice}
              >
                Free Play
              </button>
            )
          )}
          {onOpenDynasty && (
            <button
              type="button"
              className="f24d-secondary-btn hd-tactile-btn"
              onClick={onOpenDynasty}
            >
              Play $15 Dynasty
            </button>
          )}
        </div>

        {!isPractice && run.dateKey && submission && (
          <div className="f24d-lb-wrap">
            <DailyCrewStrip mode="final24" dateKey={run.dateKey} mySubmission={submission} />
            <DailyLeaderboardPanel
              mode="final24"
              dateKey={run.dateKey}
              mySubmission={submission}
            />
          </div>
        )}
      </section>
    </div>
  );
}
