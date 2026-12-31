import { useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { dynastyIdentity } from '../../../shared/dynastyLineup.js';
import { PlayerAvatar } from '../PlayerCard';
import type { Attempt, BoxRow, Zones } from './types';

function pct(m: number, a: number) {
  return a > 0 ? Math.round((m / a) * 100) : 0;
}

function zoneColor(yourM: number, yourA: number, theirM: number, theirA: number) {
  const diff = pct(yourM, yourA) - pct(theirM, theirA);
  if (diff >= 5) return 'rgba(232, 93, 34, 0.72)';
  if (diff >= 1) return 'rgba(232, 93, 34, 0.36)';
  if (diff <= -5) return 'rgba(100, 116, 139, 0.65)';
  return 'rgba(100, 116, 139, 0.28)';
}

function HalfCourtZones({ your, their }: { your: Zones; their: Zones }) {
  return (
    <svg className="dv-halfcourt" viewBox="0 0 180 155" role="img" aria-label="Half-court zone efficiency chart">
      {/* 3PT Zone */}
      <rect x="4" y="4" width="172" height="147" rx="6" fill={zoneColor(your.three.m, your.three.a, their.three.m, their.three.a)} stroke="var(--border-strong)" strokeWidth="1.5" />
      {/* Mid-Range Arc */}
      <path d="M 22 4 L 22 60 A 68 68 0 0 0 158 60 L 158 4 Z" fill={zoneColor(your.mid.m, your.mid.a, their.mid.m, their.mid.a)} stroke="var(--border-strong)" strokeWidth="1.2" />
      {/* Paint */}
      <rect x="62" y="4" width="56" height="72" fill={zoneColor(your.paint.m, your.paint.a, their.paint.m, their.paint.a)} stroke="var(--text-primary)" strokeWidth="1.4" />
      <circle cx="90" cy="76" r="18" fill="none" stroke="var(--border-strong)" strokeWidth="1" strokeDasharray="3 3" />
      {/* Labels */}
      <text x="90" y="34" textAnchor="middle" className="dv-zone-lbl">PAINT</text>
      <text x="90" y="50" textAnchor="middle" className="dv-zone-val">{pct(your.paint.m, your.paint.a)}%</text>
      <text x="90" y="108" textAnchor="middle" className="dv-zone-lbl">MID {pct(your.mid.m, your.mid.a)}%</text>
      <text x="90" y="138" textAnchor="middle" className="dv-zone-val">3PT {pct(your.three.m, your.three.a)}%</text>
    </svg>
  );
}

function FourBarCauses({ channels }: { channels: { paint: number; three: number; tov: number; glass: number } }) {
  const rows = [
    { key: 'Paint', val: channels.paint },
    { key: '3PT', val: channels.three },
    { key: 'TOV', val: channels.tov },
    { key: 'Glass', val: channels.glass },
  ];
  const max = Math.max(8, ...rows.map(r => Math.abs(r.val)));
  return (
    <div className="dv-four-bars" aria-label="4-factor channel deltas">
      {rows.map(r => {
        const w = Math.min(50, (Math.abs(r.val) / max) * 50);
        const pos = r.val >= 0;
        return (
          <div key={r.key} className="dv-bar-row">
            <span className="dv-bar-key">{r.key}</span>
            <div className="dv-bar-track">
              <div className="dv-bar-mid" />
              <div
                className="dv-bar-fill"
                data-pos={pos}
                style={pos ? { left: '50%', width: `${w}%` } : { right: '50%', width: `${w}%` }}
              />
            </div>
            <strong className="dv-bar-num" data-pos={pos}>{pos ? `+${r.val}` : r.val}</strong>
          </div>
        );
      })}
    </div>
  );
}

function CompactBox({ rows, label }: { rows: BoxRow[]; label: string }) {
  return (
    <div className="dv-table-wrap">
      <table className="dv-box">
        <caption>{label}</caption>
        <thead><tr>{['Player', 'MIN', 'PTS', 'REB', 'AST', 'FG', '3PT', 'TOV'].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map(r => (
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

export function DynastyPostG2({ attempt, busy, onSimRest }: {
  attempt: Attempt;
  busy: boolean;
  onSimRest: (payload: { primaryId: string; stopperId: string; secondaryId: string; coverage: 'drop' | 'switch' | 'blitz'; closingSwapOutId: string | null }) => void;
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
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [causeTab, setCauseTab] = useState<'chart' | 'bars'>('bars');
  const [showBox, setShowBox] = useState(false);

  if (!series || !analysis) return null;

  const keysLockId = attempt.keysActive?.playerId || null;
  const coverages = attempt.coverages || [
    { id: 'drop', label: 'DROP', subtitle: 'Protects the rim, gives up pull-up threes' },
    { id: 'switch', label: 'SWITCH', subtitle: 'Denies threes, opens post mismatches' },
    { id: 'blitz', label: 'BLITZ', subtitle: 'Traps #1 for turnovers; beaten by short-roll bigs or 4+ shooters' },
  ];
  const activeCov = coverages.find(c => c.id === coverage) || coverages[1];
  const changed = primaryId !== init.primaryId || stopperId !== init.stopperId || secondaryId !== init.secondaryId || coverage !== init.coverage || closingOutId !== (attempt.closingSwapOutId || null);
  const pausePill = series.pauseReason?.pill || `GAME ${series.games.length + 1} PIVOT`;
  const ctaLabel = series.wins === 3 && series.losses === 3
    ? 'SIM GAME 7'
    : ((series.pausesUsed || 1) >= 2 || series.target < 4)
      ? 'SIM REST OF SERIES'
      : `SIM FROM GAME ${series.games.length + 1}`;

  return (
    <section className="dv-postg2" aria-label="Mid-Series Pivot">
      {/* 1. Series Strip (~52px) */}
      <div className="dv-g2-strip">
        <div className="dv-g2-score">
          <span>YOU</span>
          <strong>{series.wins} – {series.losses}</strong>
          <span>{attempt.boss.stage || 'OPP'}</span>
        </div>
        <span className="dv-g2-pill">{pausePill}</span>
        <button type="button" className="dv-g2-boxbtn" onClick={() => setShowBox(true)}>
          {series.games.length === 1 ? 'Game 1 Box Score' : `Games 1–${series.games.length} Box Score`}
        </button>
      </div>

      {/* 2. Visual Cause Card (~190px; collapses to tabs at <= 360px) */}
      <div className="dv-cause-card">
        <div className="dv-cause-tabs" role="tablist" aria-label="Cause chart view">
          <button type="button" role="tab" aria-selected={causeTab === 'chart'} onClick={() => setCauseTab('chart')}>Shot Chart</button>
          <button type="button" role="tab" aria-selected={causeTab === 'bars'} onClick={() => setCauseTab('bars')}>4 Factors</button>
        </div>
        <div className="dv-cause-grid" data-tab={causeTab}>
          <div className="dv-cause-chart">
            <span className="dv-cause-cap">Your FG% · Orange = beating opp</span>
            <HalfCourtZones your={analysis.zones.your} their={analysis.zones.their} />
          </div>
          <div className="dv-cause-bars">
            <span className="dv-cause-cap">{series.games.length}-Game Net Margin (pts)</span>
            <FourBarCauses channels={analysis.channels} />
          </div>
        </div>
      </div>

      {/* 3. Scout Adaptation Chyron (~68px) */}
      <div className="dv-chyron" role="status">
        <span className="dv-meta">Game {series.games.length + 1} Read</span>
        <p>{series.pauseReason?.note ? `${series.pauseReason.note} ` : ''}{analysis.adaptation.chyron}</p>
      </div>

      {/* 3b. Opponent Five + Live Form Badges directly on Pivot Screen */}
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
            {attempt.boss.squad.map(p => {
              const chip = analysis.theirChips[p.id];
              return (
                <li key={p.id} className="dv-g2-opp-card" data-hot={chip?.state || undefined}>
                  <PlayerAvatar player={p} size="xs" />
                  <div className="dv-g2-opp-copy">
                    <span className="dv-locker-pos">{p.slot || p.boardPos || p.primaryPos || '—'}</span>
                    <strong>{p.name.split(' ').at(-1)}</strong>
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

      {/* 4. Compact 5-Card Lineup Dock (~168px) */}
      <div className="dv-g2-roster-wrap">
        <ul className="dv-g2-roster" aria-label="Starting five chips">
          {starters.map(player => {
            const chip = analysis.yourChips[player.id];
            const isPrimary = player.id === primaryId;
            const isStopper = player.id === stopperId;
            const isSec = player.id === secondaryId && !isPrimary;
            const cont = attempt.continuity?.[dynastyIdentity(player)] || 0;
            const open = activeCardId === player.id;
            return (
              <li key={player.id} className="dv-g2-card" data-open={open} data-hot={chip?.state}>
                <button
                  type="button"
                  className="dv-g2-card-tap"
                  aria-expanded={open}
                  onClick={() => setActiveCardId(open ? null : player.id)}
                >
                  <span className="dv-g2-yr">{(player.seasonLabel || '').slice(0, 7)}</span>
                  <strong>{player.name.split(' ').at(-1)}</strong>
                  <span className="dv-g2-sub">${player.capCost}{cont > 0 ? ` · 🔥${cont}` : ''}</span>
                  <span className="dv-g2-badges">
                    {isPrimary && <em>👑</em>}
                    {isStopper && <em>🛡️</em>}
                    {isSec && <em>②</em>}
                  </span>
                  {chip?.label && <span className="dv-hc-chip" data-state={chip.state}>{chip.label}</span>}
                  {chip?.wearBadge && <span className="dv-wear-chip">{chip.wearBadge}</span>}
                  {chip?.statLine && <small className="dv-g2-stat">{chip.statLine}</small>}
                </button>
                {open && (
                  <div className="dv-g2-pop">
                    <button
                      type="button"
                      aria-pressed={isPrimary}
                      disabled={Boolean(keysLockId) && keysLockId !== player.id}
                      onClick={() => { setPrimaryId(player.id); if (secondaryId === player.id) setSecondaryId(starters.find(p => p.id !== player.id)?.id || player.id); }}
                    >👑 #1</button>
                    <button type="button" aria-pressed={isStopper} onClick={() => setStopperId(player.id)}>🛡️ Stop</button>
                    {!isPrimary && (
                      <button type="button" aria-pressed={isSec} onClick={() => setSecondaryId(player.id)}>② 2nd</button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {sixth && (
          <div className="dv-closer-pill">
            <span>CLOSER:</span>
            <select value={closingOutId || ''} onChange={e => setClosingOutId(e.target.value || null)}>
              <option value="">Keep starters</option>
              {starters.map(p => <option key={p.id} value={p.id}>Swap {p.name.split(' ').at(-1)} → {sixth.name.split(' ').at(-1)}</option>)}
            </select>
          </div>
        )}
      </div>

      {/* 5. Coverage Toggle (~64px) */}
      <div className="dv-cov-block">
        <div className="dv-cov-pills" role="group" aria-label="Defensive coverage">
          {coverages.map(c => (
            <button key={c.id} type="button" aria-pressed={coverage === c.id} onClick={() => setCoverage(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
        <p className="dv-cov-sub">{activeCov.subtitle}</p>
      </div>

      {/* 6. Sticky CTA (~68px) */}
      <div className="dv-g2-cta">
        <button
          type="button"
          className="dv-primary dv-cta-full"
          disabled={busy}
          onClick={() => onSimRest({ primaryId, stopperId, secondaryId, coverage, closingSwapOutId: closingOutId })}
        >
          {busy ? 'Simulating…' : ctaLabel}
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        <span className="dv-g2-adjusted" aria-live="polite">{changed ? 'Pivot locked in' : '\u00A0'}</span>
      </div>

      {showBox && (
        <div className="dv-drawer-backdrop" role="dialog" aria-modal="true" aria-label="Series box scores">
          <div className="dv-drawer">
            <div className="dv-drawer-head">
              <h3>Games 1–{series.games.length} Box Scores</h3>
              <button type="button" onClick={() => setShowBox(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <div className="dv-drawer-opp">
              <span className="dv-meta">Opponent Form</span>
              <div className="dv-opp-chips">
                {attempt.boss.squad.map(p => {
                  const chip = analysis.theirChips[p.id];
                  return (
                    <span key={p.id} className="dv-opp-chip">
                      <strong>{p.name.split(' ').at(-1)}</strong>
                      {chip?.label && <em className="dv-hc-chip" data-state={chip.state}>{chip.label}</em>}
                      <small>{chip?.statLine}</small>
                    </span>
                  );
                })}
              </div>
            </div>
            {series.games.map(g => (
              <div key={g.game} className="dv-drawer-game">
                <h4>Game {g.game} · {g.scoreFor}–{g.scoreAgainst} ({g.userWon ? 'W' : 'L'})</h4>
                {g.yourBox && <CompactBox rows={g.yourBox} label="Your team" />}
                {g.theirBox && <CompactBox rows={g.theirBox} label={attempt.boss.stage || 'Opponent'} />}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
