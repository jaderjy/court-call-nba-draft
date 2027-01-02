import { Fragment, useMemo, useState, type CSSProperties } from 'react';
import { useAuth } from '../../utils/authContext';
import { session } from '../../utils/browserStorage';
import { copyText } from '../../utils/copyText';
import { buildFinal24DraftShareText, downloadFinal24DraftCard, formatFinal24Beats } from '../../utils/final24Card';
import { COMPARE_RETURN_KEY } from '../ComparePage';
import { DailyCrewStrip } from '../DailyCrewStrip';
import { DailyLeaderboardPanel } from '../DailyLeaderboardPanel';
import { getDefenseColor } from './defenseColors';
import {
  Final24Court,
  PICK_SPOT_ORDER,
  assignCourtSpots,
  courtNames,
  splitCardName,
  type PickSpot,
} from './Final24Court';
import { FitSurname } from './Final24Draft';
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

const CARD_GROUPS: Array<{ source: Final24DraftSeenCard['source']; heading: string }> = [
  { source: 'locked', heading: 'Your teammates' },
  { source: 'round1', heading: 'Round 1' },
  { source: 'round2', heading: 'Round 2' },
  { source: 'round3', heading: 'Round 3' },
  { source: 'pack', heading: 'The pack' },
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

export function buildBestPlaySentence(bestPlay: Final24DraftFinal['bestPlay']): string {
  const shortNames = courtNames(bestPlay.five.map((c) => c.name));
  const fiveSentence =
    shortNames.length > 1
      ? `${shortNames.slice(0, -1).join(', ')} and ${shortNames[shortNames.length - 1]}.`
      : `${shortNames.join(', ')}.`;
  const shooterIdx = bestPlay.five.findIndex((c) => c.id === bestPlay.shooterId);
  const shooterShort = shooterIdx >= 0 ? shortNames[shooterIdx] : bestPlay.shooterName;
  const callClause =
    bestPlay.call === 'two'
      ? `${shooterShort} takes the 2 and plays for overtime.`
      : `${shooterShort} takes the 3 for the win.`;
  return `${fiveSentence} ${callClause}`;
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

function formatSeasonStatParts(card: Final24DraftSeenCard): string[] {
  const parts: string[] = [];
  if (typeof card.stats.ppg === 'number') parts.push(`${card.stats.ppg} pts`);
  if (typeof card.stats.rpg === 'number') parts.push(`${card.stats.rpg} reb`);
  if (typeof card.stats.apg === 'number') parts.push(`${card.stats.apg} ast`);
  if (typeof card.stats.threePct === 'number') parts.push(`${card.stats.threePct}% from three`);
  return parts;
}

function buildFinalCourtSpots(final: Final24DraftFinal): Partial<Record<string, PickSpot>> {
  const map: Partial<Record<string, PickSpot>> = {};
  const roundToSpot: Record<string, PickSpot> = {
    round1: PICK_SPOT_ORDER[0],
    round2: PICK_SPOT_ORDER[1],
    round3: PICK_SPOT_ORDER[2],
  };
  let droppedSpot: PickSpot | null = null;
  for (const c of final.cardsSeen) {
    if (c.source in roundToSpot) {
      if (c.picked) map[c.id] = roundToSpot[c.source];
      if (c.dropped) droppedSpot = roundToSpot[c.source];
    }
  }
  if (droppedSpot) {
    const packPick = final.cardsSeen.find((c) => c.source === 'pack' && c.picked);
    if (packPick) map[packPick.id] = droppedSpot;
  }
  return map;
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
  const teamColor = getDefenseColor(run.defense.id);
  const reasonText = buildReasonSentence(final.reason);
  const bestPlaySentence = buildBestPlaySentence(final.bestPlay);
  const visibleParts = PART_META.filter(({ key }) => typeof final.parts[key] === 'number');

  const courtPlacement = useMemo(() => {
    const lockedIds = new Set(run.locked.map((c) => c.id));
    const finalPicks = final.five.filter((c) => !lockedIds.has(c.id));
    return assignCourtSpots({
      locked: run.locked,
      picks: finalPicks,
      pickSlots: buildFinalCourtSpots(final),
      shooterId: final.shooterId,
    });
  }, [run.locked, final]);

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
      {/* Top two-column summary: Court (quiet defenders) | Reason, Score, Curve, Part Bars, Best Play */}
      <div className="f24d-main f24d-result-main">
        <div className="f24d-court-col">
          <Final24Court
            teamColor={teamColor}
            coverage={run.defense.coverage}
            defenders={run.defense.players}
            defenderPositions={run.defense.positions}
            players={courtPlacement.players}
            open={courtPlacement.open}
            shooting={courtPlacement.shooting}
            shooterId={final.shooterId}
            quiet
          />
        </div>

        <section className="f24d-se f24d-result-se" aria-label="Final result">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="f24d-why"
            data-final-part="reason"
          >
            {reasonText}
          </h2>

          <div className="f24d-fs" data-final-part="score">
            <span className="f24d-fs-num" aria-label={`Score ${final.score}`}>
              {final.score}
            </span>
            <div className="f24d-fs-copy">
              <p>{formatFinal24Beats(final.score, final.beats)}</p>
              {final.givenUpScore != null && (
                <p className="f24d-score-subline">
                  First try: {final.givenUpScore}, given up.
                </p>
              )}
            </div>
          </div>

          <ScoreCurve
            score={final.score}
            beats={final.beats}
            histogram={final.histogram}
            className="f24d-result-cv"
          />

          <div className="f24d-ba" role="region" aria-label="Play breakdown">
            {visibleParts.map(({ key, label }) => {
              const valPct = Math.max(4, Math.min(100, Math.round((final.parts[key] ?? 0) * 100)));
              const avgPct = Math.max(2, Math.min(98, Math.round((final.averages[key] ?? 0.5) * 100)));
              return (
                <div className="f24d-ba-row" key={key} data-part-key={key}>
                  <span className="f24d-ba-label">{label}</span>
                  <i
                    className="f24d-ba-track"
                    aria-hidden="true"
                    style={{ '--v': `${valPct}%`, '--a': `${avgPct}%` } as CSSProperties}
                  />
                </div>
              );
            })}
          </div>
          <p className="f24d-ba-key">The line is today’s average.</p>

          <section className="f24d-best" aria-label="Best play today">
            <h3>Best play today</h3>
            <p>{bestPlaySentence}</p>
          </section>
        </section>
      </div>

      {/* Every card today — grouped by Your teammates, Round 1, 2, 3, The pack */}
      <section className="f24d-every" aria-label="Every card today">
        <h2>Every card today</h2>
        {CARD_GROUPS.map(({ source, heading }) => {
          const groupCards = final.cardsSeen.filter((c) => c.source === source);
          if (groupCards.length === 0) return null;
          return (
            <div key={source} className="f24d-every-group">
              <h3>{heading}</h3>
              <div className="f24d-every-cards">
                {groupCards.map((card) => {
                  const { first, last } = splitCardName(card.name);
                  const isYours = card.picked && card.source !== 'locked';
                  const statParts = formatSeasonStatParts(card);
                  return (
                    <div
                      key={card.id}
                      className={`f24d-seen-card${isYours ? ' is-yours' : ''}${card.dropped ? ' is-dropped' : ''}`}
                    >
                      <div className="f24d-seen-head">
                        <span className="f24d-seen-first">{first || '\u00a0'}</span>
                        {card.dropped && <span className="f24d-given-up">Given up</span>}
                      </div>
                      <FitSurname text={last} className="f24d-seen-last" minSize={18} />
                      <span className="f24d-seen-bio">
                        {card.position}, {card.height}, {card.season}
                      </span>
                      <dl className="f24d-seen-dl">
                        <dt>Shooting</dt>
                        <dd>{card.grades.shooting}</dd>
                        <dt>Playmaking</dt>
                        <dd>{card.grades.playmaking}</dd>
                        <dt>Defense</dt>
                        <dd>{card.grades.defense}</dd>
                      </dl>
                      {statParts.length > 0 && (
                        <span className="f24d-seen-bio f24d-seen-stats">
                          {statParts.map((part, idx) => (
                            <Fragment key={part}>
                              {idx > 0 ? ' ' : ''}
                              <span className="f24d-stat-part">
                                {part}{idx < statParts.length - 1 ? ',' : ''}
                              </span>
                            </Fragment>
                          ))}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>

      {/* Share, compare, crew strip, leaderboard, Free Play & $15 Dynasty */}
      <section className="f24d-result-actions" aria-label="Next steps">
        <div className="f24d-action-row">
          {!isPractice && (
            <>
              <button
                type="button"
                className="f24d-btn-cream hd-tactile-btn"
                onClick={() => void handleShare()}
              >
                {copied ? 'Copied' : 'Copy share text'}
              </button>
              <button
                type="button"
                className="f24d-btn-outline hd-tactile-btn"
                onClick={() => void handleDownloadCard()}
              >
                Share image
              </button>
              {user && (
                <button
                  type="button"
                  className="f24d-btn-outline hd-tactile-btn"
                  disabled={compareState === 'busy'}
                  onClick={() => void handleCompareLink()}
                >
                  {compareState === 'copied' ? 'Compare link copied' : 'Send Compare Link'}
                </button>
              )}
              {compareReturnToken && onNavigatePath && (
                <button
                  type="button"
                  className="f24d-btn-outline hd-tactile-btn"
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
              className="f24d-btn-cream hd-tactile-btn"
              onClick={onNewPractice}
            >
              New puzzle
            </button>
          ) : (
            onStartPractice && (
              <button
                type="button"
                className="f24d-btn-outline hd-tactile-btn"
                onClick={onStartPractice}
              >
                Free Play
              </button>
            )
          )}
          {onOpenDynasty && (
            <button
              type="button"
              className="f24d-btn-outline hd-tactile-btn"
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
