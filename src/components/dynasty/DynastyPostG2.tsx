import { useEffect, useRef, useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { sortByCourtPosition } from '../../../shared/dynastyLineup.js';
import { PlayerAvatar } from '../PlayerCard';
import { DynastyCoverageSelector, buildGameReadCoverageNote } from './DynastyCoverageSelector';
import { DynastyRoleStrip } from './DynastyRoleStrip';
import type { Attempt, BoxRow, Zones } from './types';
import { firstNameOf, lastNameOf } from '../../utils/playerName';

function pctOrNull(m: number, a: number): number | null {
  return a > 0 ? Math.round((m / a) * 100) : null;
}

function zoneFill(your: { m: number; a: number }, their: { m: number; a: number }): string {
  const yp = pctOrNull(your.m, your.a);
  const tp = pctOrNull(their.m, their.a);
  if (yp === null || tp === null) return 'rgba(100, 116, 139, 0.22)';
  const diff = yp - tp;
  if (diff >= 5) return 'rgba(232, 93, 34, 0.72)';
  if (diff >= 1) return 'rgba(232, 93, 34, 0.36)';
  if (diff <= -5) return 'rgba(100, 116, 139, 0.65)';
  return 'rgba(100, 116, 139, 0.28)';
}

function formatZoneRate(z: { m: number; a: number }): string {
  if (z.a <= 0) return 'No attempts';
  return `${Math.round((z.m / z.a) * 100)}% (${z.m}/${z.a})`;
}

function formatZoneGap(your: { m: number; a: number }, their: { m: number; a: number }): string {
  const yp = pctOrNull(your.m, your.a);
  const tp = pctOrNull(their.m, their.a);
  if (yp === null || tp === null) return 'No attempts';
  const diff = yp - tp;
  return `${diff > 0 ? '+' : ''}${diff}%`;
}

function HalfCourtZones({ your, their }: { your: Zones; their: Zones }) {
  const paintYour = pctOrNull(your.paint.m, your.paint.a);
  const midYour = pctOrNull(your.mid.m, your.mid.a);
  const threeYour = pctOrNull(your.three.m, your.three.a);

  const zoneRows = [
    { key: 'Paint', y: your.paint, t: their.paint },
    { key: 'Mid', y: your.mid, t: their.mid },
    { key: '3PT', y: your.three, t: their.three },
  ];

  return (
    <div className="dv-zone-block">
      <svg className="dv-halfcourt" viewBox="0 0 180 155" role="img" aria-label="Half-court zone efficiency chart comparing your team and opponent">
        <rect x="4" y="4" width="172" height="147" rx="6" fill={zoneFill(your.three, their.three)} stroke="var(--border-strong)" strokeWidth="1.5" />
        <path d="M 22 4 L 22 60 A 68 68 0 0 0 158 60 L 158 4 Z" fill={zoneFill(your.mid, their.mid)} stroke="var(--border-strong)" strokeWidth="1.2" />
        <rect x="62" y="4" width="56" height="72" fill={zoneFill(your.paint, their.paint)} stroke="var(--text-primary)" strokeWidth="1.4" />
        <circle cx="90" cy="76" r="18" fill="none" stroke="var(--border-strong)" strokeWidth="1" strokeDasharray="3 3" />
        <text x="90" y="34" textAnchor="middle" className="dv-zone-lbl">PAINT</text>
        <text x="90" y="50" textAnchor="middle" className="dv-zone-val">{paintYour === null ? '—' : `${paintYour}%`}</text>
        <text x="90" y="108" textAnchor="middle" className="dv-zone-lbl">{midYour === null ? 'MID —' : `MID ${midYour}%`}</text>
        <text x="90" y="138" textAnchor="middle" className="dv-zone-val">{threeYour === null ? '3PT —' : `3PT ${threeYour}%`}</text>
      </svg>

      <ul className="dv-zone-list" aria-label="Zone shooting rates and gap">
        {zoneRows.map(({ key, y, t }) => {
          const yp = pctOrNull(y.m, y.a);
          const tp = pctOrNull(t.m, t.a);
          const gap = yp !== null && tp !== null ? yp - tp : null;
          return (
            <li key={key} className="dv-zone-row">
              <span className="dv-zone-row-name">{key}</span>
              <span className="dv-zone-row-rates">
                You {formatZoneRate(y)} · Opponent {formatZoneRate(t)}
              </span>
              <strong
                className="dv-zone-row-gap"
                data-pos={gap !== null ? (gap > 0 ? 'true' : gap < 0 ? 'false' : 'even') : 'none'}
              >
                {formatZoneGap(y, t)}
              </strong>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function FactorGroup({ title, rows, max }: { title: string; rows: { key: string; val: number }[]; max: number }) {
  return (
    <div className="dv-factor-group">
      <span className="dv-factor-subcap">{title}</span>
      {rows.map((r) => {
        const w = Math.min(50, (Math.abs(r.val) / max) * 50);
        const pos = r.val > 0 ? 'true' : r.val < 0 ? 'false' : 'even';
        const formatted = r.val > 0 ? `+${r.val}` : String(r.val);
        return (
          <div key={r.key} className="dv-bar-row">
            <span className="dv-bar-key">{r.key}</span>
            <div className="dv-bar-track" aria-hidden="true">
              <div className="dv-bar-mid" />
              <div
                className="dv-bar-fill"
                data-pos={r.val >= 0}
                style={r.val >= 0 ? { left: '50%', width: `${w}%` } : { right: '50%', width: `${w}%` }}
              />
            </div>
            <strong className="dv-bar-num" data-pos={pos}>{formatted}</strong>
          </div>
        );
      })}
    </div>
  );
}

function FourBarCauses({ channels }: { channels: { paint: number; three: number; tov: number; glass: number } }) {
  const actualRows = [
    { key: 'Paint', val: channels.paint },
    { key: '3PT', val: channels.three },
  ];
  const estRows = [
    { key: 'Turnovers', val: channels.tov },
    { key: 'Rebounding', val: channels.glass },
  ];
  const max = Math.max(8, ...actualRows.map((r) => Math.abs(r.val)), ...estRows.map((r) => Math.abs(r.val)));
  return (
    <div className="dv-four-bars" aria-label="Scoring evidence separating actual points from estimated possession value">
      <FactorGroup title="Actual shot points" rows={actualRows} max={max} />
      <FactorGroup title="Estimated possession value" rows={estRows} max={max} />
    </div>
  );
}

function CompactBox({ rows, label }: { rows: BoxRow[]; label: string }) {
  return (
    <div className="dv-table-wrap" tabIndex={0} role="region" aria-label={`${label} box score`}>
      <table className="dv-box">
        <caption>{label}</caption>
        <thead><tr>{['Player', 'MIN', 'PTS', 'REB', 'AST', 'FG', '3PT', 'TOV'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.playerId}>
              <th scope="row">{r.name}</th>
              <td>{r.min}</td><td>{r.pts}</td><td>{r.reb}</td><td>{r.ast}</td>
              <td>{r.fgm}-{r.fga}</td><td>{r.tpm}-{r.tpa}</td><td>{r.tov ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DynastyPostG2({ attempt, busy, moveError = '', onSimRest }: {
  attempt: Attempt;
  busy: boolean;
  moveError?: string;
  onSimRest: (payload: { primaryId: string; stopperId: string; secondaryId: string; coverage: 'drop' | 'switch' | 'blitz'; closingSwapOutId: string | null; simSeries: boolean }) => void;
}) {
  const series = attempt.series;
  const analysis = series?.analysis;
  const starters = attempt.activeStarters || [];
  const sixth = attempt.sixthMan || null;
  const init = attempt.hierarchy || {
    primaryId: starters[0]?.id || '',
    stopperId: starters[0]?.id || '',
    secondaryId: starters[1]?.id || '',
    coverage: 'switch' as const,
  };

  const [primaryId, setPrimaryId] = useState(init.primaryId);
  const [stopperId, setStopperId] = useState(init.stopperId);
  const [secondaryId, setSecondaryId] = useState(init.secondaryId);
  const [coverage, setCoverage] = useState<'drop' | 'switch' | 'blitz'>(init.coverage);
  const [closingOutId, setClosingOutId] = useState<string | null>(attempt.closingSwapOutId || null);
  const [causeTab, setCauseTab] = useState<'chart' | 'bars'>('bars');
  const [showBox, setShowBox] = useState(false);

  const boxDialogRef = useRef<HTMLDialogElement | null>(null);
  const boxOpenerRef = useRef<HTMLButtonElement | null>(null);
  const boxCloseRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const dialog = boxDialogRef.current;
    if (!dialog) return;
    if (showBox) {
      if (!dialog.open) dialog.showModal();
      boxCloseRef.current?.focus();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [showBox]);

  if (!series || !analysis) return null;

  const keysLockId = attempt.keysActive?.playerId || null;
  // Mirror server secondary-role fallback whenever #1 matches current secondary
  const effectiveSecondaryId = secondaryId === primaryId
    ? (starters.find((p) => p.id !== primaryId)?.id || primaryId)
    : secondaryId;
  const changed =
    primaryId !== init.primaryId ||
    stopperId !== init.stopperId ||
    effectiveSecondaryId !== init.secondaryId ||
    coverage !== init.coverage ||
    closingOutId !== (attempt.closingSwapOutId || null);

  const pausePill = series.pauseReason?.pill || `GAME ${series.games.length + 1} PIVOT`;
  // Another turning point can still stop the series, so offer to play it out in one click.
  const mayPauseAgain = (series.pausesUsed || 1) < 2 && series.target >= 4;
  const ctaLabel = series.wins === 3 && series.losses === 3
    ? 'SIMULATE GAME 7'
    : ((series.pausesUsed || 1) >= 2 || series.target < 4)
      ? 'SIMULATE REST OF SERIES'
      : `SIMULATE FROM GAME ${series.games.length + 1}`;
  const gameReadTradeoff = buildGameReadCoverageNote(analysis);
  const oppLabel = attempt.boss.styleLabel || attempt.boss.name || 'Opponent';

  const calls = { primaryId, stopperId, secondaryId: effectiveSecondaryId, coverage, closingSwapOutId: closingOutId };

  const handleCloseBox = () => {
    setShowBox(false);
    window.requestAnimationFrame(() => {
      boxOpenerRef.current?.focus();
    });
  };

  return (
    <section className="dv-postg2" aria-label="Mid-Series Pivot">
      <div className="dv-g2-head">
        <h2 data-phase-heading tabIndex={-1} className="dv-g2-heading">
          {pausePill} · {attempt.boss.stage || `Round ${attempt.round}`}
        </h2>
      </div>

      {/* 1. Series Strip */}
      <div className="dv-g2-strip">
        <div className="dv-g2-score">
          <span>YOU</span>
          <strong>{series.wins} – {series.losses}</strong>
          <span>{attempt.boss.stage || 'OPPONENT'}</span>
        </div>
        <button
          ref={boxOpenerRef}
          type="button"
          className="dv-g2-boxbtn"
          onClick={() => setShowBox(true)}
        >
          {series.games.length === 1 ? 'Game 1 Box Score' : `Games 1–${series.games.length} Box Score`}
        </button>
      </div>

      {/* 2. Scoring Evidence Card (folded on phones so the choices come first) */}
      <details className="dv-more dv-evidence" open={typeof window === 'undefined' || window.innerWidth >= 768 || undefined}>
        <summary>Shot chart and margins</summary>
      <div className="dv-cause-card">
        <div className="dv-cause-tabs" role="tablist" aria-label="Cause chart view">
          <button type="button" role="tab" aria-selected={causeTab === 'bars'} onClick={() => setCauseTab('bars')}>Scoring &amp; Factors</button>
          <button type="button" role="tab" aria-selected={causeTab === 'chart'} onClick={() => setCauseTab('chart')}>Zone Rates</button>
        </div>
        <div className="dv-cause-grid" data-tab={causeTab}>
          <div className="dv-cause-chart">
            <span className="dv-cause-cap">Zone FG% vs opponent (margin)</span>
            <HalfCourtZones your={analysis.zones.your} their={analysis.zones.their} />
          </div>
          <div className="dv-cause-bars">
            <span className="dv-cause-cap">{series.games.length}-game margin (actual vs estimated)</span>
            <FourBarCauses channels={analysis.channels} />
          </div>
        </div>
      </div>

      </details>

      {/* 3. Scout Adaptation Chyron with Coverage Trade-Off */}
      <div className="dv-chyron" role="status">
        <span className="dv-meta">Game {series.games.length + 1} Read</span>
        <p>{series.pauseReason?.note ? `${series.pauseReason.note} ` : ''}{analysis.adaptation.chyron}</p>
        <p className="dv-chyron-tradeoff">{gameReadTradeoff}</p>
        {analysis.touches && <p className="dv-touches"><strong>{analysis.touches.label}:</strong> {analysis.touches.copy}</p>}
      </div>

      {/* 4. Opponent Five + Live Form Badges (shown before coaching choices) */}
      {attempt.boss.squad?.length > 0 && (
        <div className="dv-g2-opp-strip" aria-label="Opponent starting five and form">
          <div className="dv-locker-roster-head">
            <span className="dv-meta">
              Opponent five · {attempt.boss.stage || `Round ${attempt.round}`}
            </span>
            <div className="dv-g2-opp-pills">
              {attempt.boss.styleLabel && <span className="dv-style-pill">{attempt.boss.styleLabel}</span>}
              {attempt.boss.signature?.name && <span className="dv-keys-pill">{attempt.boss.signature.name}</span>}
            </div>
          </div>
          <ul className="dv-g2-opp-grid">
            {attempt.boss.squad.map((p) => {
              const chip = analysis.theirChips[p.id];
              return (
                <li key={p.id} className="dv-g2-opp-card" data-hot={chip?.state || undefined}>
                  <PlayerAvatar player={p} size="xs" />
                  <div className="dv-g2-opp-copy">
                    <span className="dv-locker-pos">{p.slot || p.boardPos || p.primaryPos || '—'}</span>
                    <strong title={p.name}><span>{firstNameOf(p.name)} </span>{lastNameOf(p.name)}</strong>
                    {chip?.statLine && <small>{chip.statLine}</small>}
                    {(chip?.label || chip?.wearBadge) && (
                      <div className="dv-g2-opp-badges">
                        {chip?.label && <em className="dv-hc-chip" data-state={chip.state}>{chip.label}</em>}
                        {chip?.wearBadge && <em className="dv-wear-chip">{chip.wearBadge}</em>}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* 5. Shared Text-Labelled Role Strip */}
      <div className="dv-g2-roster-wrap">
        <DynastyRoleStrip
          starters={sortByCourtPosition(starters)}
          primaryId={primaryId}
          stopperId={stopperId}
          secondaryId={effectiveSecondaryId}
          continuity={attempt.continuity}
          keysLockId={keysLockId}
          chips={analysis.yourChips}
          onSelectPrimary={(id) => {
            setPrimaryId(id);
            if (secondaryId === id) {
              setSecondaryId(starters.find((p) => p.id !== id)?.id || id);
            }
          }}
          onSelectStopper={setStopperId}
          onSelectSecondary={setSecondaryId}
        />

        {sixth && (
          <div className="dv-closer-pill">
            <span className="dv-meta">Closing 5</span>
            <label htmlFor="dv-g2-closer">Swap for {lastNameOf(sixth.name)}:</label>
            <select id="dv-g2-closer" value={closingOutId || ''} onChange={(e) => setClosingOutId(e.target.value || null)}>
              <option value="">Keep starters</option>
              {starters.map((p) => <option key={p.id} value={p.id}>Swap out {p.name}</option>)}
            </select>
          </div>
        )}
      </div>

      {/* 6. All 3 Coverage Cards Visible Simultaneously */}
      <DynastyCoverageSelector
        coverage={coverage}
        options={attempt.coverages}
        boss={attempt.boss}
        analysis={analysis}
        onChange={setCoverage}
      />

      {/* 7. Pending/Confirmed CTA */}
      <div className="dv-g2-cta">
        <p className="dv-inline-alert" role={moveError ? 'alert' : undefined} aria-live="polite">
          {moveError || '\u00A0'}
        </p>
        <div className="dv-action-bar">
          {mayPauseAgain && (
            <button
              type="button"
              className="dv-secondary"
              disabled={busy}
              onClick={() => onSimRest({ ...calls, simSeries: true })}
            >
              Sim to the end
            </button>
          )}
          <button type="button" className="dv-primary" disabled={busy} onClick={() => onSimRest({ ...calls, simSeries: false })}>
            {busy ? 'Simulating…' : ctaLabel}
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
        <span className="dv-g2-adjusted" aria-live="polite">
          {busy ? 'Simulating pivot…' : changed ? 'Pivot ready — simulate to confirm' : '\u00A0'}
        </span>
      </div>

      {/* Native <dialog> Box Score Drawer (#23) */}
      <dialog
        ref={boxDialogRef}
        className="dv-box-dialog"
        aria-labelledby="dv-box-dialog-title"
        onClose={handleCloseBox}
        onCancel={(e) => {
          e.preventDefault();
          handleCloseBox();
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) handleCloseBox();
        }}
      >
        <div className="dv-drawer">
          <div className="dv-drawer-head">
            <h3 id="dv-box-dialog-title">Games 1–{series.games.length} Box Scores</h3>
            <button
              ref={boxCloseRef}
              type="button"
              className="dv-box-close"
              onClick={handleCloseBox}
              aria-label="Close box scores"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <div className="dv-drawer-opp">
            <span className="dv-meta">Opponent Form</span>
            <div className="dv-opp-chips">
              {attempt.boss.squad.map((p) => {
                const chip = analysis.theirChips[p.id];
                return (
                  <span key={p.id} className="dv-opp-chip">
                    <strong>{p.name}</strong>
                    {chip?.label && <em className="dv-hc-chip" data-state={chip.state}>{chip.label}</em>}
                    <small>{chip?.statLine}</small>
                  </span>
                );
              })}
            </div>
          </div>
          {series.games.map((g) => (
            <div key={g.game} className="dv-drawer-game">
              <h4>Game {g.game} · {g.scoreFor}–{g.scoreAgainst} ({g.userWon ? 'W' : 'L'})</h4>
              {g.yourBox && <CompactBox rows={g.yourBox} label="Your team" />}
              {g.theirBox && <CompactBox rows={g.theirBox} label={`Opponent (${oppLabel})`} />}
            </div>
          ))}
        </div>
      </dialog>
    </section>
  );
}
