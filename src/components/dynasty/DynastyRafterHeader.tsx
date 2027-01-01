import { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { normalizeSeasonLabel, normalizeTeamCode } from '../../utils/teamCode';
import { PlayerAvatar } from '../PlayerCard';
import { SegmentedToggle } from '../SegmentedToggle';
import type { Board, Boss, BracketPreviewItem, Mode, Round } from './types';
import type { UnifiedStreak } from '../../../shared/streakEngine.js';
import { firstNameOf, lastNameOf } from '../../utils/playerName';

function BasketballGlyph() {
  return (
    <svg
      className="dv-banner-ball"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" />
      <path d="M2.5 12h19" />
      <path d="M12 2.5v19" />
      <path d="M5.4 5.4c3.6 3.5 3.6 9.7 0 13.2" />
      <path d="M18.6 5.4c-3.6 3.5-3.6 9.7 0 13.2" />
    </svg>
  );
}

interface DynastyRafterHeaderProps {
  mode: Mode;
  stamp: string;
  today: string;
  dateKey: string;
  archiveDates: { dateKey: string; label: string }[];
  busy: boolean;
  finished: boolean;
  inRun: boolean;
  rings: number;
  round: number;
  roundResults: Round[];
  cap: number;
  board: Board | null;
  boss?: Boss | null;
  preview?: BracketPreviewItem[];
  showOpponentPill: boolean;
  stats: { streak: number; bestRings: number; freezes?: number };
  unifiedStreak?: UnifiedStreak | null;
  qualifyingDays: number;
  canEndFreePlay: boolean;
  copied: string;
  onSwitchMode: (mode: 'daily' | 'random') => void;
  onSelectArchive: (dateKey: string) => void;
  onPlayToday: () => void;
  onCopyBoardLink: () => void;
  onToggleEndRun: () => void;
  onNewBoard: () => void;
}

const MAX_VISIBLE_BANNERS = 5;

export function DynastyRafterHeader({
  mode,
  stamp,
  today,
  dateKey,
  archiveDates,
  busy,
  finished,
  inRun,
  rings,
  round,
  roundResults,
  cap,
  board,
  boss,
  preview = [],
  showOpponentPill,
  stats,
  unifiedStreak,
  qualifyingDays,
  canEndFreePlay,
  copied,
  onSwitchMode,
  onSelectArchive,
  onPlayToday,
  onCopyBoardLink,
  onToggleEndRun,
  onNewBoard,
}: DynastyRafterHeaderProps) {
  const [oppOpen, setOppOpen] = useState(true);
  const [phoenixIgniting, setPhoenixIgniting] = useState(false);

  // Strict in-run banner state (never leak historical career banners onto Round 1)
  const hasConfWin = rings === 0 && (
    roundResults.some((r) => r.round === 3 && r.won) || round >= 4
  );
  const prevRingsRef = useRef(rings);
  const prevHadConfRef = useRef(hasConfWin);

  useEffect(() => {
    const prevRings = prevRingsRef.current;
    const prevHadConf = prevHadConfRef.current;
    prevRingsRef.current = rings;
    prevHadConfRef.current = hasConfWin;

    if (prevRings === 0 && rings >= 1 && (prevHadConf || round >= 4)) {
      setPhoenixIgniting(true);
      const timer = window.setTimeout(() => setPhoenixIgniting(false), 950);
      return () => window.clearTimeout(timer);
    }
    if (rings === 0) {
      setPhoenixIgniting(false);
    }
  }, [rings, hasConfWin, round]);

  // Every new board or round starts with the opponent open
  useEffect(() => {
    setOppOpen(true);
  }, [mode, stamp, round]);

  const eyebrowLabel = mode === 'daily'
    ? `DAILY · ${stamp}`
    : mode === 'random'
      ? `FREE PLAY · ${stamp}`
      : mode === 'archive'
        ? `ARCHIVE · ${stamp}`
        : `PRACTICE · ${stamp}`;

  const visibleRings = Math.min(rings, MAX_VISIBLE_BANNERS);
  const extraRings = Math.max(0, rings - MAX_VISIBLE_BANNERS);
  const hasAnyBanner = hasConfWin || rings >= 1;

  // Build 4-step playoff ladder
  const activeStep = rings >= 1 ? 4 : Math.min(4, Math.max(1, round));
  const ladderSteps = [
    { step: 1, label: 'R1', sub: `$${activeStep === 1 ? cap : (board?.rule.budget ?? 15)}` },
    { step: 2, label: 'SEMIS', sub: activeStep === 2 ? `$${cap}` : undefined },
    { step: 3, label: 'CONF', sub: activeStep === 3 ? `$${cap}` : undefined },
    { step: 4, label: 'FINALS', sub: rings >= 1 ? `Ring #${rings}` : activeStep === 4 ? `$${cap}` : 'Ring' },
  ];

  const oppStageShort = boss?.stage
    ? boss.stage
        .replace(/^First Round$/i, 'R1')
        .replace(/^Conference Semis$/i, 'SEMIS')
        .replace(/^Conf\. Semis$/i, 'SEMIS')
        .replace(/^Conference Finals$/i, 'CONF')
        .replace(/^Conf\. Finals$/i, 'CONF')
        .replace(/^NBA Finals$/i, 'FINALS')
    : `R${Math.max(1, round)}`;

  const showDailyToggleValue = mode === 'random' ? 'random' : 'daily';

  return (
    <header
      className="dv-rafter-hero"
      data-has-banners={hasAnyBanner ? 'true' : undefined}
      data-in-run={inRun || undefined}
      aria-label="$15 Dynasty header"
    >
      {/* Steel truss rail + soft downward track spotlights */}
      <div className="dv-truss-rail" aria-hidden="true">
        <span className="dv-spot dv-spot-1" />
        <span className="dv-spot dv-spot-2" />
        <span className="dv-spot dv-spot-3" />
      </div>

      {/* Main 3-column hero row */}
      <div className="dv-rafter-top">
        {/* Left: Title & Run Context */}
        <div className="dv-rafter-brand">
          <p className="dv-rafter-eyebrow">{eyebrowLabel}</p>
          <h1>
            $15 Dynasty <span className="eb-h1-sub dv-visually-hidden">$15 NBA Team Builder</span>
          </h1>
          <p className="dv-rafter-sub">
            Build five real seasons under the cap · fit and spacing beat raw stars
          </p>

          {mode === 'daily' && (
            <>
              <p className="dv-rafter-stats">
                <span>{unifiedStreak ? unifiedStreak.currentStreak : stats.streak} day streak</span>
                <span aria-hidden="true">·</span>
                <span>{stats.bestRings} {stats.bestRings === 1 ? 'ring' : 'rings'} best</span>
                <span aria-hidden="true">·</span>
                <span>{qualifyingDays >= 4 ? 'Bo7 earned' : `${qualifyingDays}/4 wk`}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {unifiedStreak
                    ? `${unifiedStreak.timeoutsAvailable}/2 timeouts${unifiedStreak.timeoutsAvailable < 2 ? ` (${unifiedStreak.timeoutProgress}/${unifiedStreak.timeoutThreshold})` : ''}`
                    : `${stats.freezes || 0} ${stats.freezes === 1 ? 'freeze' : 'freezes'}`}
                </span>
                {unifiedStreak?.todayStatus.dailyDouble && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="hd-dd-inline-stamp font-mono-num">DAILY DOUBLE</span>
                  </>
                )}
                {dateKey !== today && (
                  <button type="button" className="dv-rafter-link" disabled={busy} onClick={onPlayToday}>
                    Play today
                  </button>
                )}
              </p>
              {unifiedStreak?.playIn?.armed && (
                <div className="hd-playin-strip hd-playin-strip--compact" role="status">
                  <strong>Save your {unifiedStreak.playIn.droppedStreak}-day streak</strong>
                  <span>
                    Final 24 {unifiedStreak.playIn.final24Done ? '✓' : '○'} · Dynasty R1 {unifiedStreak.playIn.dynastyDone ? '✓' : '○'} · by 3:00 AM ET
                  </span>
                </div>
              )}
            </>
          )}

          {mode === 'random' && !finished && (
            <div className="dv-rafter-stats">
              <span>Shareable board</span>
              <span aria-hidden="true">·</span>
              <button type="button" className="dv-rafter-link dv-rafter-copy-board" onClick={onCopyBoardLink}>
                {copied || 'Copy board link'}
              </button>
              <button
                type="button"
                className="dv-rafter-link dv-rafter-mobile-run-action"
                disabled={busy}
                onClick={canEndFreePlay ? onToggleEndRun : onNewBoard}
              >
                {canEndFreePlay ? 'End run' : 'New board'}
              </button>
            </div>
          )}
        </div>

        {/* Center: Dynamic In-Run Rafters */}
        <div
          className="dv-rafter-center"
          data-has-banners={hasAnyBanner}
          aria-live="polite"
          aria-label={
            rings >= 1
              ? `${rings} championship ${rings === 1 ? 'banner' : 'banners'} hanging`
              : hasConfWin
                ? 'Conference Champions banner hanging'
                : 'Rafters awaiting first banner'
          }
        >
          {!hasAnyBanner && (
            <span className="dv-rafter-empty-label">Win Conf Finals to raise a banner</span>
          )}

          {hasConfWin && (
            <div className="dv-banner-slot">
              <div className="dv-banner-rig" aria-hidden="true">
                <span className="dv-banner-cables" />
                <span className="dv-banner-bar" />
              </div>
              <div className="dv-banner dv-banner-conf dv-banner-drop">
                <span className="dv-banner-inner">
                  <span className="dv-banner-kicker">PLAYOFFS</span>
                  <span className="dv-banner-emblem">
                    <span className="dv-banner-rule" aria-hidden="true" />
                    <BasketballGlyph />
                    <span className="dv-banner-rule" aria-hidden="true" />
                  </span>
                  <span className="dv-banner-top">CONF</span>
                  <span className="dv-banner-bot">CHAMPS</span>
                </span>
              </div>
            </div>
          )}

          {rings >= 1 && (
            <div className="dv-banners-row">
              {Array.from({ length: visibleRings }, (_, idx) => {
                const ringNum = idx + 1;
                const isFirstIgnite = ringNum === 1 && phoenixIgniting;
                return (
                  <div key={ringNum} className="dv-banner-slot">
                    <div className="dv-banner-rig" aria-hidden="true">
                      <span className="dv-banner-cables" />
                      <span className="dv-banner-bar" />
                    </div>
                    {isFirstIgnite && (
                      <div className="dv-banner dv-banner-conf dv-banner-ignite-out" aria-hidden="true">
                        <span className="dv-banner-inner">
                          <span className="dv-banner-kicker">PLAYOFFS</span>
                          <span className="dv-banner-emblem">
                            <span className="dv-banner-rule" />
                            <BasketballGlyph />
                            <span className="dv-banner-rule" />
                          </span>
                          <span className="dv-banner-top">CONF</span>
                          <span className="dv-banner-bot">CHAMPS</span>
                        </span>
                      </div>
                    )}
                    <div
                      className={`dv-banner dv-banner-ring ${isFirstIgnite ? 'dv-banner-ignite-in' : 'dv-banner-drop'}`}
                      style={isFirstIgnite ? undefined : { animationDelay: `${Math.min(idx * 65, 260)}ms` }}
                    >
                      <span className="dv-banner-inner">
                        <span className="dv-banner-kicker">DYNASTY</span>
                        <span className="dv-banner-emblem">
                          <span className="dv-banner-rule" aria-hidden="true" />
                          <BasketballGlyph />
                          <span className="dv-banner-rule" aria-hidden="true" />
                        </span>
                        <span className="dv-banner-top">RING #{ringNum}</span>
                        <span className="dv-banner-bot">CHAMPS</span>
                      </span>
                    </div>
                  </div>
                );
              })}
              {extraRings > 0 && (
                <span className="dv-banner-overflow" title={`${rings} total rings`}>
                  +{extraRings}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right: Mode Toggle + Archive (+ Desktop Run Action) */}
        <div className="dv-rafter-controls">
          <div className="dv-rafter-control-row">
            <SegmentedToggle
              className="dv-rafter-toggle"
              size="sm"
              ariaLabel="Dynasty game mode"
              value={showDailyToggleValue}
              onChange={(val) => {
                if (busy) return;
                onSwitchMode(val === 'random' ? 'random' : 'daily');
              }}
              options={[
                { id: 'daily', label: 'Daily', disabled: busy },
                { id: 'random', label: 'Free Play', disabled: busy },
              ]}
            />
            <label className="dv-rafter-archive">
              <span className="dv-visually-hidden">Dynasty archive</span>
              <select
                aria-label="Dynasty archive"
                value={mode === 'random' || mode === 'practice' ? '' : dateKey}
                disabled={busy}
                onChange={(e) => onSelectArchive(e.target.value)}
              >
                <option value="" disabled>Archive</option>
                {archiveDates.map((d) => (
                  <option key={d.dateKey} value={d.dateKey}>{d.label}</option>
                ))}
              </select>
            </label>
          </div>
          {mode === 'random' && (
            <button
              type="button"
              className="dv-rafter-run-btn dv-rafter-desktop-run-action"
              disabled={busy}
              onClick={canEndFreePlay ? onToggleEndRun : onNewBoard}
            >
              {canEndFreePlay ? 'End run' : 'New board'}
            </button>
          )}
        </div>
      </div>

      {/* House Rule banner (the only place the rule is shown) + Playoff Ladder + Opponent Pill */}
      {board && (
        <div className="dv-rafter-strip">
          <div className="dv-rafter-rule" role="note" aria-label={mode === 'daily' ? "Today's House Rule" : 'House Rule'}>
            <div>
              <span className="dv-rafter-rule-kicker">{mode === 'daily' ? "Today's House Rule" : 'House Rule'}</span>
              <strong>{board.rule.name}</strong>
              <p>{board.rule.desc}</p>
            </div>
            {board.signature && (!inRun || activeStep === 4) && (
              <div data-finals={activeStep === 4}>
                <span className="dv-rafter-rule-kicker">In the Finals</span>
                <strong>{board.signature.name}</strong>
                <p>{board.signature.desc}</p>
              </div>
            )}
          </div>

          <div className="dv-rafter-strip-right">
            <ol className="dv-ladder" aria-label="Playoff ladder">
              {ladderSteps.map((item) => {
                const done = rings >= 1 ? item.step < 4 : item.step < activeStep;
                const active = item.step === activeStep;
                return (
                  <li
                    key={item.step}
                    className="dv-ladder-step"
                    data-active={active || undefined}
                    data-done={done || undefined}
                  >
                    <span className="dv-ladder-label">{item.label}</span>
                    {item.sub && <span className="dv-ladder-sub">{item.sub}</span>}
                  </li>
                );
              })}
            </ol>

            {showOpponentPill && boss && (
              <button
                type="button"
                className="dv-opp-pill"
                aria-expanded={oppOpen}
                aria-controls="dv-header-opp-panel"
                onClick={() => setOppOpen((v) => !v)}
              >
                <span className="dv-opp-pill-label">VS. {oppStageShort}</span>
                <span className="dv-opp-pill-avatars" aria-hidden="true">
                  {boss.squad.slice(0, 5).map((p) => (
                    <span key={p.id} className="dv-opp-mini-avatar">
                      <PlayerAvatar player={p} size="xs" />
                    </span>
                  ))}
                </span>
                <ChevronDown size={14} className="dv-opp-chevron" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Smooth Accordion Opponent Drawer inside Header Card */}
      {showOpponentPill && boss && (
        <div
          id="dv-header-opp-panel"
          className="dv-opp-accordion"
          data-open={oppOpen || undefined}
        >
          <div className="dv-opp-accordion-inner">
            <div className="dv-opp-expanded-head">
              <div>
                <span className="dv-rafter-eyebrow">Current Opponent</span>
                <strong>{boss.stage || 'First Round'}</strong>
                {boss.styleLabel && <span className="dv-rafter-style-pill">{boss.styleLabel}</span>}
              </div>
              {boss.signature && (
                <p className="dv-opp-expanded-sig">
                  <strong>{boss.signature.name}</strong> · {boss.signature.desc}
                </p>
              )}
            </div>
            <ul className="dv-opp-expanded-five">
              {boss.squad.map((p, idx) => (
                <li
                  key={p.id}
                  className="dv-opp-expanded-card"
                  style={{ animationDelay: oppOpen ? `${idx * 30}ms` : '0ms' }}
                >
                  <PlayerAvatar player={p} size="xs" />
                  <div className="dv-opp-expanded-copy">
                    <span className="dv-opp-expanded-pos">{p.slot || p.primaryPos}</span>
                    <strong title={p.name}><span>{firstNameOf(p.name)} </span>{lastNameOf(p.name)}</strong>
                    <small>{normalizeSeasonLabel(p.seasonLabel || normalizeTeamCode(p.team))}</small>
                  </div>
                </li>
              ))}
            </ul>
            {preview.length > 0 && (
              <div className="dv-opp-expanded-peek" aria-label="Upcoming provisional opponents">
                <span className="dv-opp-expanded-peek-kicker">Upcoming (provisional) · May change as you recruit</span>
                <div className="dv-opp-expanded-peek-list">
                  {preview.map((item) => (
                    <span key={item.round} className="dv-opp-expanded-chip">
                      <strong>{item.stage}</strong>
                      <span>{item.styleLabel}</span>
                      <small>{item.keyPlayers.map((k) => lastNameOf(k.name)).join(' · ')}</small>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
