import { useState } from 'react';
import { Copy, Download, RotateCcw, Share2, Trophy } from 'lucide-react';
import { useAuth } from '../../utils/authContext';
import { session } from '../../utils/browserStorage';
import { copyText } from '../../utils/copyText';
import { downloadDynastyV22Card } from '../../utils/dynastyCard';
import { DYNASTY_BAND_LABELS, buildDynastyShareRounds, buildDynastyShareText, ordinal } from '../../utils/dynastyShare';
import { normalizeSeasonLabel } from '../../utils/teamCode';
import { AccountSoftPrompt } from '../AccountSoftPrompt';
import { COMPARE_RETURN_KEY } from '../ComparePage';
import { DynastyTeamBreakdown } from './DynastyTeamBreakdown';
import { DynastyRoundStrip } from './DynastySeries';
import type { Attempt, Board, DynastyPlayer, Mode } from './types';

export type Result = Pick<Attempt, 'version' | 'rings' | 'round' | 'roundResults' | 'totalWins' | 'totalLosses' | 'report'>;

const percent = (value: number) => Math.round(value * 100);

function Distribution({ report }: { report: NonNullable<Result['report']> }) {
  const maxPct = Math.max(20, ...report.distribution.map((p) => p * 100));
  const safeBand = Math.max(0, Math.min(DYNASTY_BAND_LABELS.length - 1, report.band));

  return (
    <section className="dv-distribution" aria-labelledby="dv-performance">
      <div className="dv-section-head">
        <h2 id="dv-performance">{ordinal(percent(report.percentile))} percentile</h2>
        <p>{report.source}{report.measured ? ` · ${report.measured} posted finishes` : ` · ${report.sample} simulated runs`}</p>
      </div>
      <ol
        className="dv-band-bars"
        aria-label={`Outcome distribution across six discrete buckets. Your finish: ${DYNASTY_BAND_LABELS[safeBand]}.`}
      >
        {DYNASTY_BAND_LABELS.map((label, idx) => {
          const pct = percent(report.distribution[idx] ?? 0);
          const isYou = idx === safeBand;
          const h = Math.max(6, Math.round(((report.distribution[idx] ?? 0) * 100) / maxPct * 100));
          return (
            <li key={label} className="dv-band-col" data-you={isYou || undefined}>
              <span className="dv-band-you">{isYou ? 'You' : '\u00A0'}</span>
              <span className="dv-band-pct">{pct}%</span>
              <div className="dv-band-track" aria-hidden="true">
                <div className="dv-band-fill" style={{ height: `${h}%` }} />
              </div>
              <span className="dv-band-lbl">{label}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function DynastyResults({
  result,
  board,
  mode,
  dateKey,
  stamp,
  shareLink,
  countdown,
  onPractice,
  onNewBoard,
  onNavigatePath,
}: {
  result: Result;
  board: Board;
  mode: Mode;
  dateKey?: string;
  stamp: string;
  shareLink: string;
  countdown: string;
  onPractice: (players?: DynastyPlayer[]) => void;
  onNewBoard: () => void;
  onNavigatePath?: (path: string) => void;
}) {
  const { user, streak: unifiedStreak } = useAuth();
  const [notice, setNotice] = useState('');
  const [showComparePrompt, setShowComparePrompt] = useState(false);
  const [compareBusy, setCompareBusy] = useState(false);
  const [compareReturnToken] = useState<string | null>(() => {
    try {
      const raw = session.getItem(COMPARE_RETURN_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed?.mode === 'dynasty' && parsed?.token ? String(parsed.token) : null;
    } catch {
      return null;
    }
  });
  const report = result.report;
  const record = `${result.totalWins}–${result.totalLosses}`;
  const lastRound = result.roundResults.at(-1);
  const rounds = buildDynastyShareRounds(result.roundResults);
  const share = {
    stamp,
    archetype: board.archetype.name,
    rule: board.rule.name,
    signature: board.signature?.name ?? '',
    rounds,
    record,
    cap: report?.capShape.map((n) => `$${n}`).join(' · ') || '',
    style: report?.style ?? '',
    percentile: report ? percent(report.percentile) : null,
    draftIq: report ? percent(report.draftIq) : null,
    rings: result.rings,
    source: report?.source ?? '',
  };
  const text = buildDynastyShareText({ ...share, shareLink });

  async function copy(message: string, confirmation: string) {
    if (await copyText(message)) setNotice(confirmation);
    else setNotice('Copy was unavailable. You can download the card.');
  }

  async function handleSendCompare() {
    if (compareBusy) return;
    if (!user) {
      setShowComparePrompt(true);
      return;
    }
    if (!dateKey) return;
    setCompareBusy(true);
    try {
      const res = await fetch('/api/compare', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'dynasty', dateKey }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data.url) {
        setNotice(data?.error || 'Could not create compare link.');
        return;
      }
      const ok = await copyText(data.url);
      setNotice(ok ? 'Compare link copied!' : data.url);
    } catch {
      setNotice('Network error creating compare link.');
    } finally {
      setCompareBusy(false);
    }
  }

  return (
    <section className="dv-results">
      {/* 1. Finish + Last Result + Share + Replay/New Board at the top (#40, #60) */}
      <header className="dv-result-heading">
        {result.rings > 0 && <Trophy size={28} aria-hidden="true" />}
        <p className="dv-meta">{stamp} · {board.archetype.name}{board.rule.id !== 'R00' ? ` · ${board.rule.name}` : ''} · {mode === 'daily' ? 'Official run' : 'Unranked run'}</p>
        <h2 data-phase-heading tabIndex={-1}>{result.rings > 0 ? `${result.rings} ${result.rings === 1 ? 'ring' : 'rings'}` : lastRound?.stage ? `Knocked out in the ${lastRound.stage}` : 'Playoff result'}</h2>
        <p className="dv-result-record">
          <strong>{record} overall</strong>
          {lastRound ? ` · Last series: ${lastRound.stage} ${lastRound.wins}–${lastRound.losses}` : ''}
        </p>
        <div className="dv-play-again">
          <button type="button" className="dv-primary" onClick={() => (mode === 'random' ? onNewBoard() : onPractice())}>
            <RotateCcw size={18} aria-hidden="true" /> Play Again
          </button>
          <button type="button" className="dv-secondary" onClick={() => (mode === 'random' ? onPractice() : onNewBoard())}>
            {mode === 'random' ? 'Replay this board' : 'New board in Free Play'}
          </button>
          <small>{mode === 'random' ? 'Play Again deals a new board.' : 'Play Again reruns this board, unranked.'}</small>
        </div>
        <div className="dv-actions">
          <button type="button" className="dv-secondary min-w-[130px] justify-center" onClick={() => void copy(text, 'Score copied.')}>
            <Copy size={16} aria-hidden="true" /> Copy score
          </button>
          <button type="button" className="dv-secondary" onClick={() => downloadDynastyV22Card(share)}>
            <Download size={16} aria-hidden="true" /> Download card
          </button>
          <button
            type="button"
            className="dv-secondary min-w-[152px] justify-center"
            onClick={() => void copy(shareLink, mode === 'random' ? 'Board link copied.' : 'Challenge link copied.')}
          >
            {mode === 'random' ? 'Copy board link' : 'Copy challenge link'}
          </button>
          {mode === 'daily' && dateKey && (
            <button
              type="button"
              disabled={compareBusy}
              className="dv-secondary min-w-[158px] justify-center"
              onClick={() => void handleSendCompare()}
            >
              <Share2 size={15} aria-hidden="true" />
              {compareBusy ? 'Creating…' : 'Send Compare Link'}
            </button>
          )}
        </div>
        {compareReturnToken && onNavigatePath && (
          <button
            type="button"
            onClick={() => {
              try { session.removeItem(COMPARE_RETURN_KEY); } catch {}
              onNavigatePath(`/c/${encodeURIComponent(compareReturnToken)}`);
            }}
            className="mt-2 inline-flex items-center gap-1 font-mono-num text-xs font-semibold text-[#E5B54F] underline underline-offset-2"
          >
            Return to Compare →
          </button>
        )}
        {showComparePrompt && (
          <AccountSoftPrompt
            trigger="compare_link"
            returnTo="/15-dollar-dynasty"
            bypassCooldown
            onDismiss={() => setShowComparePrompt(false)}
            className="mt-3 text-left"
          />
        )}
        {mode === 'daily' && (unifiedStreak?.currentStreak ?? 0) >= 3 && (
          <AccountSoftPrompt
            trigger="streak_3"
            returnTo="/15-dollar-dynasty"
            className="mt-3 text-left"
          />
        )}
        <p className="dv-results-notice" role="status" aria-live="polite">{notice || '\u00A0'}</p>
      </header>

      {lastRound?.breakdown && <DynastyTeamBreakdown breakdown={lastRound.breakdown} />}

      {/* 2. Review Summary directly below header (#40) */}
      {report && (
        <details className="dv-lab dv-more" aria-label="Review summary">
          <summary>Player ratings and draft review</summary>
          <div className="dv-lab-grid">
            <section>
              <h4>Draft IQ vs. series luck</h4>
              <p>Opening five fit score · <strong>{percent(report.draftIq)}/100</strong> based on spacing, creation, and rim protection.</p>
              <p>Expected {report.expectedWins.toFixed(1)} wins in the games played. Your five won {report.playedWins}.</p>
            </section>
            <section>
              <h4>Fit breakdown</h4>
              <p>{report.fit.strength}</p>
              {report.fit.issues.map((issue) => <p key={issue.label}><strong>{issue.label}</strong> · {issue.copy}</p>)}
              {report.turningPoint && <p>{report.turningPoint}</p>}
            </section>
          </div>
          {!!report.fit.roster.length && (
            <ul className="dv-lab-roster">
              {report.fit.roster.map((player) => (
                <li key={player.id}>
                  <strong>{player.name} <small>{normalizeSeasonLabel(player.seasonLabel)}</small></strong>
                  <span>{player.overall} OVR · {player.strengths.join(' / ')}</span>
                </li>
              ))}
            </ul>
          )}
          {report.alternate && (
            <details className="dv-alternate" open>
              <summary>Alternate five</summary>
              <p>{percent(report.alternate.chance)}% estimated championship chance.</p>
              <p>{report.alternate.players.map((p) => p.name).join(' · ')}</p>
              <button type="button" className="dv-secondary" onClick={() => onPractice(report.alternate?.players)}>
                Replay with alternate five
              </button>
            </details>
          )}
          <button
            type="button"
            className="dv-secondary"
            onClick={() => void copy(
              `${text}\n\n${report.fit.roster.map((p) => `${p.name} (${p.overall} OVR)`).join(' · ')}\n${report.fit.issues.map((issue) => issue.copy).join(' ')}`,
              'Full debrief copied.'
            )}
          >
            Copy full debrief
          </button>
        </details>
      )}

      {/* 3. Discrete 6-bucket Percentile Bar Chart (#56) */}
      {report && <Distribution report={report} />}

      {/* 4. Round-by-Round Summary (collapsed by default on mobile) (#40) */}
      <section className="dv-rounds-open" aria-label="Series breakdown">
        <h3>Round-by-Round Summary</h3>
        <DynastyRoundStrip rounds={result.roundResults} />
      </section>

      {report?.tomorrow && mode === 'daily' && (
        <section className="dv-next">
          <div><p className="dv-meta">Tomorrow · {countdown}</p><h2>{report.tomorrow.rule}</h2></div>
          <p>Finals: {report.tomorrow.modifier}</p>
        </section>
      )}
    </section>
  );
}
