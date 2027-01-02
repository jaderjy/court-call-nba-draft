import { useState, useEffect } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  Play,
  X,
} from 'lucide-react';
import { AutoSetScope, GameplanId, ManagerState, RoomState } from '../types';
import { PlayerAvatar } from './PlayerCard';
import { TacticsScene } from './Scenes';
import { roleCandidates, type TeamRole } from '../../shared/teamRoles.js';
import { RoleSlots } from './RoleSlots';
import { AutoSetMenu } from './AutoSetMenu';
import { SegmentedToggle } from './SegmentedToggle';
import { OpponentPanel } from './prep/OpponentPanel';
import { TradeOffer, TradePicker } from './prep/TradePicker';
import { FirstDraftTip } from './FirstDraftTip';
import { useLineupTip } from '../utils/firstDraftTips';
import { formatPositions } from '../utils/positions';
import { formatTeamOvr } from '../utils/formatOvr';
import { preloadShowdown, scheduleIdlePreload } from '../utils/preloadRoutes';

const GAMEPLAN_OPTIONS: { id: GameplanId; label: string; tip: string }[] = [
  { id: 'balanced', label: 'Balanced', tip: 'Standard tempo & defense' },
  { id: 'pace-and-space', label: 'Pace & 3s', tip: '+Offense, -Rebounding' },
  { id: 'lockdown', label: 'Lockdown', tip: '+Defense, -Offense' },
  { id: 'paint-bully', label: 'Paint', tip: '+Rebounding & grit' },
  { id: 'feed-star', label: 'Feed Star', tip: '+Clutch, -Defense' },
];

interface PrepScreenProps {
  room: RoomState;
  onSwapSlots: (managerId: string, idxA: number, idxB: number) => void;
  onAutoOptimize: (managerId: string, scope?: AutoSetScope, rotationSize?: number) => void;
  onSetMinutes: (managerId: string, minutesBySlot: number[]) => void;
  onSetClosingFive: (managerId: string, slotIndices: number[]) => void;
  onToggleReady: (managerId: string) => void;
  onSetGameplan: (managerId: string, gameplan: GameplanId) => void;
  onSetRole: (managerId: string, role: TeamRole, playerId: string) => void;
  onProposeTrade: (offer: TradeOffer) => void | Promise<unknown>;
  onRespondTrade: (tradeId: string, accept: boolean) => void;
}

const RISK_BADGES = [
  { label: 'Ironman', tone: 'good' },
  { label: 'Durable', tone: 'neutral' },
  { label: 'Moderate', tone: 'neutral' },
  { label: 'Fragile', tone: 'warn' },
  { label: 'High Risk', tone: 'bad' },
];

function getRiskBadge(risk?: number) {
  return RISK_BADGES[Math.max(1, Math.min(5, Math.round(Number(risk) || 2))) - 1];
}

function PrepClock({ timeLeft }: { timeLeft: number }) {
  const [seconds, setSeconds] = useState(() => Math.ceil(timeLeft / 1000));
  useEffect(() => {
    const deadline = performance.now() + timeLeft;
    const tick = () => setSeconds(Math.max(0, Math.ceil((deadline - performance.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [timeLeft]);
  return <span className="prep-clock" data-low={seconds <= 10}>Tip-off in {seconds}s</span>;
}

export function PrepScreen({
  room,
  onSwapSlots,
  onAutoOptimize,
  onSetMinutes,
  onSetClosingFive,
  onToggleReady,
  onSetGameplan,
  onSetRole,
  onProposeTrade,
  onRespondTrade,
}: PrepScreenProps) {
  const drafters = room.managers.filter((m) => !m.isHostOnly);
  const showRatings = room.settings.showRatings !== false;
  const isPureMode = Boolean(room.settings.pureBallKnowledge);
  const injuriesEnabled = Boolean(room.settings.injuriesEnabled);
  const minutesEnabled = room.settings.minutesAllocationEnabled !== false;

  const [selected, setSelected] = useState<{ managerId: string; slotIndex: number } | null>(null);
  const [draftMinutes, setDraftMinutes] = useState<Record<string, number[]>>({});
  const [dirtyMinutes, setDirtyMinutes] = useState<Record<string, boolean>>({});
  const [draftClosing, setDraftClosing] = useState<Record<string, number[]>>({});
  const [autoSetNotice, setAutoSetNotice] = useState<Record<string, string>>({});
  const [tradeOpen, setTradeOpen] = useState(false);
  const [openTeamId, setOpenTeamId] = useState('');

  const pendingTrades = room.pendingTrades || [];

  useEffect(() => {
    setSelected(null);
    setDraftMinutes({});
    setDirtyMinutes({});
    setDraftClosing({});
  }, [room.code, room.phase]);

  // A trade changes who is on the team, so unsaved edits for the old roster no longer apply.
  const rosterKey = drafters
    .map((m) => `${m.id}:${m.roster.map((s) => s.pick?.pickId).sort().join(',')}`)
    .join('|');
  useEffect(() => {
    setSelected(null);
    setDraftMinutes({});
    setDirtyMinutes({});
    setDraftClosing({});
  }, [rosterKey]);

  useEffect(() => scheduleIdlePreload(preloadShowdown, 1200), []);

  const defaultForRoster = (size: number) => {
    switch (size) {
      case 5: return [38, 38, 38, 38, 38];
      case 6: return [41, 41, 40, 40, 40, 38];
      case 7: return [38, 38, 36, 36, 36, 30, 26];
      case 8: return [36, 36, 36, 34, 34, 24, 22, 18];
      case 9: return [36, 35, 35, 34, 34, 22, 18, 14, 12];
      case 10: return [35, 34, 34, 33, 33, 20, 17, 14, 12, 8];
      default: return new Array(size).fill(Math.round(240 / Math.max(1, size)));
    }
  };

  const getActiveMinutes = (m: ManagerState) => {
    if (draftMinutes[m.id] && draftMinutes[m.id].length === m.roster.length) {
      return draftMinutes[m.id];
    }
    const defs = defaultForRoster(m.roster.length);
    return m.roster.map((s, idx) => s.minutes ?? defs[idx] ?? 30);
  };

  const commitMinutes = (m: ManagerState, next: number[]) => {
    setDirtyMinutes((prev) => ({ ...prev, [m.id]: false }));
    onSetMinutes(m.id, next);
  };

  const updateLocalMinute = (m: ManagerState, idx: number, val: number) => {
    const hasBench = m.roster.length > 5;
    const minLo = hasBench ? 0 : 24;
    const clamped = Math.max(minLo, Math.min(48, Math.round(val)));
    const next = [...getActiveMinutes(m)];
    next[idx] = clamped;
    setDraftMinutes((prev) => ({ ...prev, [m.id]: next }));
    setDirtyMinutes((prev) => ({ ...prev, [m.id]: true }));
  };

  const normalizeTo240 = (arr: number[]) => {
    const out = arr.map((v) => Math.max(0, Math.min(48, Math.round(v))));
    let total = out.reduce((s, v) => s + v, 0);
    let guard = 0;
    while (total !== 240 && guard < 400) {
      guard += 1;
      const step = total < 240 ? 1 : -1;
      let changed = false;
      for (let i = 0; i < out.length && total !== 240; i++) {
        const next = out[i] + step;
        if (next >= 0 && next <= 48) {
          out[i] = next;
          total += step;
          changed = true;
        }
      }
      if (!changed) break;
    }
    return out;
  };

  const applyPreset = (m: ManagerState, preset: 'balanced' | 'tight' | 'star-heavy') => {
    const size = m.roster.length;
    const hasBench = size > 5;
    let next: number[];
    if (hasBench) {
      if (preset === 'balanced') {
        const base = Math.floor(240 / size);
        next = new Array(size).fill(base);
        for (let i = 0; i < 240 - base * size; i++) next[i] += 1;
      } else if (preset === 'tight') {
        const starters = [42, 42, 40, 40, 38];
        const rem = Math.max(0, 240 - starters.reduce((s, v) => s + v, 0));
        const benchCount = size - 5;
        const bEach = Math.floor(rem / benchCount);
        const bench = new Array(benchCount).fill(bEach);
        for (let i = 0; i < rem - bEach * benchCount; i++) bench[i] += 1;
        next = [...starters, ...bench];
      } else {
        const ranked = m.roster
          .map((s, idx) => ({ idx, ovr: s.pick?.player?.ovr ?? 80 }))
          .sort((a, b) => b.ovr - a.ovr);
        const raw = ranked.map((_, i) => (i === 0 ? 44 : i === 1 ? 42 : i < 5 ? 36 : Math.max(4, 24 - (i - 5) * 4)));
        next = new Array(size).fill(24);
        const norm = normalizeTo240(raw);
        ranked.forEach((r, i) => {
          next[r.idx] = norm[i];
        });
      }
    } else {
      if (preset === 'balanced') {
        next = [38, 38, 38, 38, 38];
      } else if (preset === 'tight') {
        next = [42, 42, 40, 38, 38];
      } else {
        const ranked = m.roster
          .map((s, idx) => ({ idx, ovr: s.pick?.player?.ovr ?? 80 }))
          .sort((a, b) => b.ovr - a.ovr);
        const alloc = [46, 44, 40, 36, 34];
        next = new Array(5).fill(38);
        ranked.forEach((r, i) => {
          next[r.idx] = alloc[i] ?? 36;
        });
      }
    }
    setDraftMinutes((prev) => ({ ...prev, [m.id]: next }));
    commitMinutes(m, next);
  };

  const handleSlotClick = (m: ManagerState, slotIndex: number) => {
    const canEdit = (room.playStyle === 'local' || m.isYou) && !m.isBot && !m.prepReady;
    if (!canEdit) return;
    if (!selected || selected.managerId !== m.id) {
      setSelected({ managerId: m.id, slotIndex });
      return;
    }
    if (selected.slotIndex === slotIndex) {
      setSelected(null);
      return;
    }
    onSwapSlots(m.id, selected.slotIndex, slotIndex);
    setSelected(null);
  };

  const handleReadyClick = (m: ManagerState) => {
    if (minutesEnabled && dirtyMinutes[m.id] && !m.prepReady) {
      commitMinutes(m, getActiveMinutes(m));
    }
    if (draftClosing[m.id] && draftClosing[m.id].length !== 5) {
      setDraftClosing((prev) => {
        const next = { ...prev };
        delete next[m.id];
        return next;
      });
    }
    lineupTip?.skip();
    onToggleReady(m.id);
  };

  const readyCount = drafters.filter((m) => m.prepReady).length;
  const formatLabel =
    room.settings.seriesLength === 1 ? 'Single Game' : `Best of ${room.settings.seriesLength}`;

  const controlled = drafters.filter((m) => (room.playStyle === 'local' || m.isYou) && !m.isBot);
  const m = controlled.find((t) => t.id === openTeamId) || controlled[0];
  const lineupTip = useLineupTip(Boolean(m), Boolean(m?.prepReady));
  const opponents = drafters.filter((t) => t.id !== m?.id);
  const planFor = (team: ManagerState) =>
    GAMEPLAN_OPTIONS.find((plan) => plan.id === (team.gameplan || 'balanced')) || GAMEPLAN_OPTIONS[0];

  const renderTeam = (m: ManagerState) => {
    const canEdit = !m.prepReady;
    const mins = getActiveMinutes(m);
    const totalMins = mins.reduce((s, v) => s + v, 0);
    const hasBench = m.roster.length > 5;
    // Five players left in a room drafted with a bench have to cover every minute themselves.
    const noSubs = !hasBench && room.settings.rosterSize > 5;
    const minLo = hasBench ? 0 : 24;
    const curClosing = draftClosing[m.id] || m.closingSlots || [0, 1, 2, 3, 4];
    const inRotation = mins.filter((v) => v > 0).length;
    const largestRotation = Math.min(10, m.roster.length);

    const setRotationSize = (size: number) => {
      const drop = <T,>(prev: Record<string, T>) => {
        const next = { ...prev };
        delete next[m.id];
        return next;
      };
      setDraftMinutes(drop);
      setDirtyMinutes(drop);
      setDraftClosing(drop);
      onAutoOptimize(m.id, 'minutes', size);
    };

    const warnings: string[] = [];
    if (m.metrics && m.metrics.totalPenalty < 0) warnings.push('Check players listed out of position.');
    if (injuriesEnabled && mins.some((value) => value > 42)) warnings.push('Heavy minutes increase fatigue and injury risk.');

    return (
      <section className="prep-team" data-own-team="true" aria-label={`${m.name} rotation`}>
        {controlled.length > 1 && (
          <div className="prep-team-switch">
            <SegmentedToggle
              ariaLabel="Team to set"
              size="sm"
              value={m.id}
              onChange={(id) => { setSelected(null); setOpenTeamId(id); }}
              options={controlled.map((t) => ({ id: t.id, label: t.prepReady ? `${t.name} ✓` : t.name }))}
            />
          </div>
        )}
        <div className="prep-team-heading">
          <div className="min-w-0 flex-[1_1_260px]">
            <p className="ledger-eyebrow">Your rotation</p>
            <h2>{m.name}</h2>
            <p className="prep-lineup-warning min-h-[20px]" data-empty={warnings.length === 0}>{warnings.length > 0 ? warnings.join(' · ') : '\u00A0'}</p>
          </div>
          <div className="prep-actions">
            {canEdit && (
              <AutoSetMenu
                canSetMinutes={minutesEnabled}
                confirmedLabel={autoSetNotice[m.id] || null}
                onSelect={(scope) => {
                  if (scope === 'minutes' || scope === 'both') {
                    setDraftMinutes((prev) => {
                      const next = { ...prev };
                      delete next[m.id];
                      return next;
                    });
                    setDirtyMinutes((prev) => ({ ...prev, [m.id]: false }));
                  }
                  setDraftClosing((prev) => {
                  const next = { ...prev };
                  delete next[m.id];
                  return next;
                });
                onAutoOptimize(m.id, scope);
                  const label = scope === 'minutes' ? 'Minutes set' : scope === 'both' ? 'Rotation set' : 'Lineup set';
                  setAutoSetNotice((prev) => ({ ...prev, [m.id]: label }));
                  window.setTimeout(() => {
                    setAutoSetNotice((prev) => {
                      if (prev[m.id] !== label) return prev;
                      const next = { ...prev };
                      delete next[m.id];
                      return next;
                    });
                  }, 2000);
                }}
              />
            )}
            <div className="prep-ready-dock">
              <button type="button" onClick={() => handleReadyClick(m)} className="prep-ready hd-tactile-btn" data-ready={Boolean(m.prepReady)}>
                {m.prepReady ? <Check className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {m.prepReady ? 'Ready' : 'Ready Up'}
              </button>
            </div>
          </div>
        </div>

        {m.roles && (
          <RoleSlots
            players={roleCandidates(m.roster, { minutesEnabled })}
            roles={m.roles}
            disabled={!canEdit}
            heading="Set player roles"
            twoWayNote="Doing both jobs costs him 1.5 points of shooting percentage and 15% of his defense."
            onSetRole={(role, playerId) => onSetRole(m.id, role, playerId)}
          />
        )}

        <div className="prep-bar prep-bar-plan">
          <label htmlFor={`plan_${m.id}`}>Game plan</label>
          <select
            id={`plan_${m.id}`}
            className="ledger-input"
            value={planFor(m).id}
            disabled={!canEdit}
            onChange={(event) => onSetGameplan(m.id, event.target.value as GameplanId)}
          >
            {GAMEPLAN_OPTIONS.map((plan) => <option key={plan.id} value={plan.id}>{plan.label}</option>)}
          </select>
          <span className="prep-muted">{planFor(m).tip}</span>
        </div>

        {minutesEnabled && !noSubs && (
          <div className="prep-bar prep-bar-minutes">
            {hasBench && (
              <div className="prep-chips" role="group" aria-label="Players in the rotation">
                <span>Play</span>
                {Array.from({ length: largestRotation - 4 }, (_, i) => i + 5).map((size) => (
                  <button
                    key={size}
                    type="button"
                    disabled={!canEdit}
                    aria-pressed={inRotation === size}
                    aria-label={`${size}-man rotation`}
                    onClick={() => setRotationSize(size)}
                  >
                    {size}
                  </button>
                ))}
                <span>players</span>
              </div>
            )}
            <div className="prep-chips" role="group" aria-label="Minutes split">
              {([
                { id: 'balanced', label: 'Balanced' },
                { id: 'tight', label: 'Tight' },
                { id: 'star-heavy', label: 'Stars' },
              ] as const).map((p) => (
                <button key={p.id} type="button" disabled={!canEdit} onClick={() => applyPreset(m, p.id)}>{p.label}</button>
              ))}
            </div>
            <span className="prep-num prep-total" data-off={hasBench && totalMins !== 240}>
              {totalMins}{hasBench ? ' / 240' : ''} min
            </span>
          </div>
        )}
        {minutesEnabled && noSubs && (
          <p className="prep-bar prep-muted">No bench, so all five play the full 48 minutes.</p>
        )}
        {hasBench && (
          <p className="prep-bar prep-muted">
            <span>
              Closing 5 ({curClosing.length}/5): the players who finish close games.
              {curClosing.length < 5 && <strong> Pick {5 - curClosing.length} more to save.</strong>}
            </span>
          </p>
        )}

        <ul className="prep-rows" data-minutes={minutesEnabled} data-closers={hasBench}>
          {m.roster.map((slot) => {
            const player = slot.pick?.player;
            const slotMin = mins[slot.slotIndex] ?? 30;
            const load = slotMin > 42 ? 'heavy' : slotMin > 38 ? 'tired' : slotMin === 0 ? 'out' : 'ok';
            const isSelected = selected?.managerId === m.id && selected.slotIndex === slot.slotIndex;
            const riskBadge = getRiskBadge(player?.injuryRisk);
            const isClosing = curClosing.includes(slot.slotIndex);

            const toggleClosingSlot = () => {
              if (!canEdit || !hasBench) return;
              let next = [...curClosing];
              if (isClosing) {
                next = next.filter((i) => i !== slot.slotIndex);
                setDraftClosing((prev) => ({ ...prev, [m.id]: next }));
              } else if (next.length < 5) {
                next = [...next, slot.slotIndex].sort((a, b) => a - b);
                setDraftClosing((prev) => ({ ...prev, [m.id]: next }));
                onSetClosingFive(m.id, next);
              }
            };
            return (
              <li key={slot.slotIndex} className="prep-row" data-selected={isSelected} data-load={minutesEnabled ? load : undefined}>
                <button
                  type="button"
                  className="prep-row-player"
                  disabled={!canEdit}
                  onClick={() => handleSlotClick(m, slot.slotIndex)}
                  aria-pressed={canEdit ? isSelected : undefined}
                  title={isSelected ? 'Pick another spot to swap' : player?.name}
                >
                  <span className="prep-slot-type">{slot.slotType}</span>
                  {player ? <PlayerAvatar player={player} size="xs" /> : <span />}
                  <span className="prep-row-text">
                  <span className="prep-name">{player?.name || 'Empty slot'}</span>
                  <span className="prep-row-tags">
                    {player?.seasonLabel && <span className="prep-tag">{player.seasonLabel}</span>}
                    {slot.fit && slot.fit.penalty < 0 && (
                      <span className="prep-tag" data-tone="warn" title="Out of position">
                        <AlertTriangle className="h-2.5 w-2.5" aria-label="Out of position" /> {slot.fit.penalty}
                      </span>
                    )}
                    {injuriesEnabled && player && <span className="prep-tag" data-tone={riskBadge.tone}>{riskBadge.label}</span>}
                    {player && <span className="prep-row-pos">{formatPositions(player)}</span>}
                  </span>
                  </span>
                  {showRatings && player?.ovr !== undefined && <span className="prep-num">{player.ovr}</span>}
                </button>
                {(hasBench || minutesEnabled) && (
                  <div className="prep-row-controls">
                    {hasBench && (
                      <button
                        type="button"
                        className="prep-closer"
                        disabled={!canEdit || !player || (!isClosing && curClosing.length >= 5)}
                        aria-pressed={isClosing}
                        onClick={toggleClosingSlot}
                        title={
                          isClosing
                            ? 'In your Closing 5. Tap to open a spot.'
                            : curClosing.length >= 5
                            ? 'Take someone out of your Closing 5 first.'
                            : 'Add to your Closing 5.'
                        }
                      >
                        Closer
                      </button>
                    )}
                    {minutesEnabled && (
                      <>
                        <input
                          type="range"
                          aria-label={`Minutes for ${player?.name || slot.slotType}`}
                          min={minLo}
                          max={48}
                          value={slotMin}
                          disabled={!canEdit || noSubs}
                          onChange={(e) => updateLocalMinute(m, slot.slotIndex, Number(e.target.value))}
                          onPointerUp={() => commitMinutes(m, getActiveMinutes(m))}
                          onKeyUp={() => commitMinutes(m, getActiveMinutes(m))}
                        />
                        <span className="prep-num prep-minutes">{slotMin}m</span>
                        <span
                          className="prep-load"
                          title={
                            load === 'heavy'
                              ? `Heavy load: severe fatigue (-1.4 to -8.0 OVR)${injuriesEnabled ? ' + higher injury risk' : ''}`
                              : load === 'tired'
                              ? 'Mild fatigue above 38 minutes (-0.35 OVR per minute)'
                              : undefined
                          }
                        >
                          {load === 'heavy' ? 'Heavy' : load === 'tired' ? 'Fatigue' : load === 'out' ? 'DNP' : ''}
                        </span>
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {minutesEnabled && hasBench && totalMins !== 240 && canEdit && (
          <p className="prep-bar prep-muted">Minutes balance to 240 when saved.</p>
        )}

        {m.metrics && !isPureMode && (() => {
          const report = m.metrics.scouting;
          const currentPlan = m.gameplan || 'balanced';
          const rec = report?.recommendedPlan;
          const showApply = Boolean(canEdit && rec && rec.id !== currentPlan);
          return (
            <details className="prep-fit" open>
              <summary className="prep-fit-summary">
                <span>Scouting report</span>
                {report && (
                  <span className="prep-fit-verdict" data-tone={
                    report.verdict === 'Strong fit' || report.verdict === 'Solid fit'
                      ? 'good'
                      : report.verdict === 'Balanced fit'
                      ? 'neutral'
                      : 'warn'
                  }>
                    {report.verdict}
                  </span>
                )}
              </summary>
              <div className="prep-scouting">
                {(showRatings || m.metrics.totalPenalty < 0) && (
                  <div className="prep-scouting-meta">
                    {showRatings && <span className="font-mono-num">Team rating {formatTeamOvr(m.metrics.teamOvr)}</span>}
                    {m.metrics.totalPenalty < 0 && (
                      <span className="prep-scouting-warn font-mono-num">OOP {m.metrics.totalPenalty}</span>
                    )}
                  </div>
                )}
                {report?.traits.length ? (
                  <div className="prep-trait-grid">
                    {report.traits.map((trait) => (
                      <div key={trait.label} className="prep-trait" data-tone={trait.tone}>
                        <span className="prep-trait-label">{trait.label}</span>
                        <strong className="prep-trait-value">{trait.value}</strong>
                        {trait.detail && <span className="prep-trait-detail">{trait.detail}</span>}
                      </div>
                    ))}
                  </div>
                ) : null}
                {report?.strengths.length ? (
                  <div className="prep-scout-section">
                    <h4>What works</h4>
                    <ul>
                      {report.strengths.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {report?.watchouts.length ? (
                  <div className="prep-scout-section is-watch">
                    <h4>Watch out</h4>
                    <ul>
                      {report.watchouts.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {rec && (
                  <div className="prep-scout-plan">
                    <div>
                      <span className="prep-trait-label">Suggested game plan</span>
                      <p><strong>{rec.label}:</strong> {rec.reason}</p>
                    </div>
                    {showApply && (
                      <button
                        type="button"
                        className="eb-btn eb-btn-secondary prep-apply-plan"
                        onClick={() => onSetGameplan(m.id, rec.id)}
                      >
                        Apply
                      </button>
                    )}
                  </div>
                )}
              </div>
            </details>
          );
        })()}
      </section>
    );
  };

  return (
    <TacticsScene plan={m ? planFor(m).id : 'balanced'}>
    <main className="prep-ledger mx-auto w-full max-w-7xl space-y-4 px-4 py-6 pb-24 max-sm:py-4 max-sm:pb-24">
      {/* Coaching Header Bar */}
      <div className="prep-header border-b pb-3">
        <div className="flex justify-between gap-4 max-sm:items-end sm:items-center">
          <div>
            <div className="ledger-eyebrow">
              Before tip-off · {formatLabel}
            </div>
            <h1 className="font-display text-4xl font-bold leading-[1.08] sm:text-6xl">
              {minutesEnabled ? 'Set your rotation' : 'Set your lineup'}
            </h1>
            <p className="mt-2.5 text-xs prep-muted max-sm:hidden">
              {minutesEnabled
                ? 'Swap positions, set your minutes and choose how you want to play.'
                : 'Check your starting five before you tip off.'}
            </p>
          </div>

          <div className="shrink-0 text-right font-mono-num text-sm font-semibold max-sm:text-xs">
            {room.prepTimeLeft != null && <PrepClock timeLeft={room.prepTimeLeft} />}
            <p role="status">{readyCount}/{drafters.length}<span className="max-sm:hidden"> teams</span> ready</p>
          </div>
        </div>
      </div>

      {/* Incoming / Pending Trade Banners */}
      {pendingTrades.length > 0 && (
        <div className="space-y-2">
          {pendingTrades.map((tr) => {
            const toMgr = drafters.find((d) => d.id === tr.toManagerId);
            const fromMgr = drafters.find((d) => d.id === tr.fromManagerId);
            const canAccept = room.playStyle === 'local' ? room.isHost : Boolean(toMgr?.isYou && !toMgr.isBot);
            const canCancel = room.playStyle === 'local' ? room.isHost : Boolean(fromMgr?.isYou && !fromMgr.isBot);
            return (
              <div
                key={tr.id}
                className="prep-offer flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
              >
                <div className="flex items-center gap-2 font-bold text-[var(--text-primary)]">
                  <ArrowLeftRight className="h-4 w-4 shrink-0 text-[var(--accent-court)]" />
                  <span>
                    {tr.fromManagerName} sends {tr.fromPlayerName} to {tr.toManagerName}, who sends {tr.toPlayerName} back.
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {canAccept && (
                    <button
                      type="button"
                      onClick={() => onRespondTrade(tr.id, true)}
                      className="ledger-button ledger-primary"
                    >
                      Accept trade
                    </button>
                  )}
                  {(canAccept || canCancel) && (
                    <button
                      type="button"
                      onClick={() => onRespondTrade(tr.id, false)}
                      className="ledger-button"
                    >
                      <X className="inline h-3 w-3" /> {canAccept ? 'Decline' : 'Cancel'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {drafters.length >= 2 && controlled.length > 0 && !room.challenge && (
        <section className="prep-trades">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-bold">Trade players</h2>
            <button type="button" onClick={() => setTradeOpen((v) => !v)} aria-expanded={tradeOpen} className="ledger-button">
              {tradeOpen ? 'Close trade' : 'Propose trade'}
            </button>
          </div>
          {tradeOpen && (
            <TradePicker fromTeams={controlled} teams={drafters} showRatings={showRatings} onPropose={onProposeTrade} />
          )}
        </section>
      )}

      <FirstDraftTip tip={lineupTip} action="Got it" card />

      <div className="prep-layout" data-solo={!m || opponents.length === 0}>
        {m && renderTeam(m)}
        {opponents.length > 0 && (
          <OpponentPanel
            teams={opponents}
            planLabel={(team) => planFor(team).label}
            minutesFor={getActiveMinutes}
            minutesEnabled={minutesEnabled}
            showRatings={showRatings}
            showTeamRating={showRatings && !isPureMode}
          />
        )}
      </div>
    </main>
    </TacticsScene>
  );
}
