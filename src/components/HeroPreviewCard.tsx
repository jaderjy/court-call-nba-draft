import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, HelpCircle, RotateCw } from 'lucide-react';
import type { PublicPlayer } from '../types';
import { DraftStageShell } from './DraftStageShell';
import { PlayerAvatar } from './PlayerCard';

export type HeroPreviewTab = 'open-auction' | 'blind-clue' | 'mystery-stats' | 'team-spin';

interface TapeRow {
  id: string;
  actor: string;
  value: string;
  isUser: boolean;
}

interface ReelTeam {
  abbr: string;
  city: string;
  name: string;
  color: string;
}

const SAMPLE_LEBRON: PublicPlayer = {
  id: 'lebron-james',
  name: 'LeBron James',
  primaryPos: 'SF',
  team: 'MIA',
  teamColor: '#98002E',
  secondaryColor: '#F9A01B',
  jersey: '6',
};

const SAMPLE_JORDAN: PublicPlayer = {
  id: 'michael-jordan',
  name: 'Michael Jordan',
  primaryPos: 'SG',
  team: 'CHI',
  teamColor: '#CE1141',
  secondaryColor: '#111111',
  jersey: '23',
};

const SAMPLE_ROOM_CHAT = [
  { actor: 'Bot Shaq', text: 'Not letting him go cheap', isYou: false },
  { actor: 'You', text: 'Saving cash for a center', isYou: true },
  { actor: 'Bot Kobe', text: 'Bidding wars start now', isYou: false },
];

const REEL_TEAMS: ReelTeam[] = [
  { abbr: 'CHI', city: 'Chicago', name: 'Bulls', color: '#CE1141' },
  { abbr: 'LAL', city: 'Los Angeles', name: 'Lakers', color: '#552583' },
  { abbr: 'BOS', city: 'Boston', name: 'Celtics', color: '#007A33' },
  { abbr: 'MIA', city: 'Miami', name: 'Heat', color: '#98002E' },
  { abbr: 'SAS', city: 'San Antonio', name: 'Spurs', color: '#8A8D8F' },
  { abbr: 'GSW', city: 'Golden State', name: 'Warriors', color: '#1D428A' },
  { abbr: 'DET', city: 'Detroit', name: 'Pistons', color: '#C8102E' },
  { abbr: 'HOU', city: 'Houston', name: 'Rockets', color: '#CE1141' },
  { abbr: 'DAL', city: 'Dallas', name: 'Mavericks', color: '#00538C' },
  { abbr: 'PHX', city: 'Phoenix', name: 'Suns', color: '#E56020' },
  { abbr: 'PHI', city: 'Philadelphia', name: '76ers', color: '#006BB6' },
  { abbr: 'NYK', city: 'New York', name: 'Knicks', color: '#F58426' },
  { abbr: 'DEN', city: 'Denver', name: 'Nuggets', color: '#FEC524' },
  { abbr: 'MIL', city: 'Milwaukee', name: 'Bucks', color: '#00471B' },
  { abbr: 'TOR', city: 'Toronto', name: 'Raptors', color: '#CE1141' },
  { abbr: 'OKC', city: 'Oklahoma City', name: 'Thunder', color: '#007AC1' },
];

const ROW_HEIGHT = 58; // 3 visible rows * 58px = 174px recessed reel window
const TEAM_COUNT = REEL_TEAMS.length;
// Build 5 copies so we can spin 2–3 full rotations smoothly and reset silently to copy 1.
const REEL_TRACK = [
  ...REEL_TEAMS,
  ...REEL_TEAMS,
  ...REEL_TEAMS,
  ...REEL_TEAMS,
  ...REEL_TEAMS,
];

function getTapeRows(lotState: 'open' | 'bid' | 'pass'): TapeRow[] {
  if (lotState === 'bid') {
    return [
      { id: 'bid-you', actor: 'You', value: 'Bid $11', isUser: true },
      { id: 'bid-kobe', actor: 'Bot Kobe', value: 'Bid $10', isUser: false },
      { id: 'bid-shaq', actor: 'Bot Shaq', value: 'Bid $8', isUser: false },
    ];
  }
  if (lotState === 'pass') {
    return [
      { id: 'pass-you', actor: 'You', value: 'Passed', isUser: true },
      { id: 'pass-kobe', actor: 'Bot Kobe', value: 'Bid $10', isUser: false },
      { id: 'pass-shaq', actor: 'Bot Shaq', value: 'Bid $8', isUser: false },
    ];
  }
  return [
    { id: 'open-kobe', actor: 'Bot Kobe', value: 'Bid $10', isUser: false },
    { id: 'open-shaq', actor: 'Bot Shaq', value: 'Bid $8', isUser: false },
    { id: 'open-you', actor: 'You', value: 'Opened $5', isUser: true },
  ];
}

const PREVIEW_TABS: { id: HeroPreviewTab; label: string }[] = [
  { id: 'open-auction', label: 'Open Auction' },
  { id: 'blind-clue', label: 'Blind Auction' },
  { id: 'mystery-stats', label: 'Mystery Stats' },
  { id: 'team-spin', label: 'Team Spin' },
];

interface HeroPreviewCardProps {
  activeTab: HeroPreviewTab;
  onTabChange: (tab: HeroPreviewTab) => void;
  onScrollToFormats: () => void;
}

export function HeroPreviewCard({
  activeTab,
  onTabChange,
  onScrollToFormats,
}: HeroPreviewCardProps) {
  const [lotState, setLotState] = useState<'open' | 'bid' | 'pass'>('open');
  const [blindRevealed, setBlindRevealed] = useState(false);
  const [mysteryRevealed, setMysteryRevealed] = useState(false);

  // Vertical slot-machine reel state (Team Spin)
  const [teamIndex, setTeamIndex] = useState(0); // 0..TEAM_COUNT-1
  const [trackIndex, setTrackIndex] = useState(TEAM_COUNT); // center row index inside REEL_TRACK
  const [reelAnimated, setReelAnimated] = useState(false);
  const [isSpinning, setIsSpinning] = useState(false);
  const [spinCount, setSpinCount] = useState(0);
  const spinTimerRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const cancelSpinTimers = () => {
    if (spinTimerRef.current !== null) {
      window.clearTimeout(spinTimerRef.current);
      spinTimerRef.current = null;
    }
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  // Cancel any in-flight Team Spin timers cleanly on tab switch or unmount
  useEffect(() => {
    if (activeTab !== 'team-spin') {
      cancelSpinTimers();
      setIsSpinning(false);
      setReelAnimated(false);
      setTrackIndex(TEAM_COUNT + teamIndex);
    }
    return () => {
      cancelSpinTimers();
    };
  }, [activeTab, teamIndex]);

  const handleSpinTeam = () => {
    if (isSpinning) return;
    cancelSpinTimers();

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    // Pick a different next team
    const step = 1 + Math.floor(Math.random() * (TEAM_COUNT - 1));
    const nextTeamIndex = (teamIndex + step) % TEAM_COUNT;

    if (prefersReduced) {
      setTeamIndex(nextTeamIndex);
      setReelAnimated(false);
      setTrackIndex(TEAM_COUNT + nextTeamIndex);
      setSpinCount((c) => c + 1);
      return;
    }

    // Start from copy 1 (non-animated), then animate forward by 2 full rotations + offset (~3.2s)
    const startTrack = TEAM_COUNT + teamIndex;
    const rotations = 2 + (spinCount % 2); // 2 or 3 rotations
    const deltaRows = rotations * TEAM_COUNT + ((nextTeamIndex - teamIndex + TEAM_COUNT) % TEAM_COUNT);
    const targetTrack = Math.min(REEL_TRACK.length - 2, startTrack + deltaRows);
    const actualNextTeam = targetTrack % TEAM_COUNT;

    setIsSpinning(true);
    setReelAnimated(false);
    setTrackIndex(startTrack);

    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = window.requestAnimationFrame(() => {
        setReelAnimated(true);
        setTrackIndex(targetTrack);

        // After 3.2s spin completes, silently reset track position to copy 1 for infinite spins.
        spinTimerRef.current = window.setTimeout(() => {
          setReelAnimated(false);
          setTeamIndex(actualNextTeam);
          setTrackIndex(TEAM_COUNT + actualNextTeam);
          setIsSpinning(false);
          setSpinCount((c) => c + 1);
          spinTimerRef.current = null;
        }, 3220);
      });
    });
  };

  const selectedTeam = REEL_TEAMS[teamIndex] || REEL_TEAMS[0];
  const tapeRows = getTapeRows(lotState);
  const currentBid = lotState === 'bid' ? '$11' : '$10';
  const budgetLeft = lotState === 'bid' ? '$9' : '$20';
  const spotsLeft = lotState === 'bid' ? '4' : '5';
  const maxBid = lotState === 'bid' ? '$6' : '$16';

  const stageAccent =
    activeTab === 'team-spin'
      ? selectedTeam.color
      : activeTab === 'mystery-stats'
      ? '#CE1141'
      : '#98002E';

  const lotLabel =
    activeTab === 'team-spin'
      ? 'ROUND 01'
      : activeTab === 'blind-clue'
      ? 'BLIND #01'
      : activeTab === 'mystery-stats'
      ? 'STATS #01'
      : 'LOT #01';

  // Window is 174px tall (3 rows of 58px); center row sits at offset 58px.
  const trackTranslateY = (1 - trackIndex) * ROW_HEIGHT;

  const renderCenter = () => {
    if (activeTab === 'blind-clue') {
      return (
        <div className="hd-home-center-card hd-preview-blind">
          <div className="hd-home-center-info">
            <div className="hd-home-center-name eb-display">
              {blindRevealed ? 'LEBRON JAMES' : 'HIDDEN IDENTITY'}
            </div>
            <div className="hd-home-center-meta font-mono-num">
              {blindRevealed ? '2012–13 · SF · MIA' : '2012–13 · EASTERN CONF. FORWARD'}
            </div>
            <div className="hd-home-center-stats font-mono-num">
              <span className="hd-home-stat-chip whitespace-nowrap">4× MVP</span>
              <span className="hd-home-stat-chip whitespace-nowrap">4× Finals MVP</span>
              <span className="hd-home-stat-chip whitespace-nowrap">Chalk Toss</span>
            </div>
            <div className="hd-preview-inline-action">
              <button
                type="button"
                className="hd-preview-reveal-btn"
                onClick={() => setBlindRevealed((v) => !v)}
              >
                {blindRevealed ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{blindRevealed ? 'Hide Player' : 'Reveal Player'}</span>
              </button>
            </div>
          </div>
          <div className="hd-home-center-avatar">
            {blindRevealed ? (
              <PlayerAvatar player={SAMPLE_LEBRON} size="md" />
            ) : (
              <div className="hd-preview-silhouette" aria-label="Hidden player silhouette">
                <HelpCircle className="h-9 w-9" aria-hidden="true" />
                <span className="font-mono-num">BLIND LOT</span>
              </div>
            )}
          </div>
        </div>
      );
    }

    if (activeTab === 'mystery-stats') {
      return (
        <div className="hd-home-center-card hd-preview-mystery">
          <div className="hd-home-center-info">
            <div className="hd-home-center-name eb-display">
              {mysteryRevealed ? 'MICHAEL JORDAN' : 'NAME HIDDEN'}
            </div>
            <div className="hd-home-center-meta font-mono-num">
              {mysteryRevealed ? '1995–96 · SG · CHI' : 'CAREER PLAYOFF PROFILE · SG'}
            </div>
            <div className="hd-home-center-stats font-mono-num">
              <span className="hd-home-stat-chip whitespace-nowrap">30.1 PPG</span>
              <span className="hd-home-stat-chip whitespace-nowrap">6.2 RPG</span>
              <span className="hd-home-stat-chip whitespace-nowrap">5.3 APG</span>
              <span className="hd-home-stat-chip whitespace-nowrap">6 Rings</span>
            </div>
            <div className="hd-preview-inline-action">
              <button
                type="button"
                className="hd-preview-reveal-btn"
                onClick={() => setMysteryRevealed((v) => !v)}
              >
                {mysteryRevealed ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{mysteryRevealed ? 'Hide Player' : 'Reveal Player'}</span>
              </button>
            </div>
          </div>
          <div className="hd-home-center-avatar">
            {mysteryRevealed ? (
              <PlayerAvatar player={SAMPLE_JORDAN} size="md" />
            ) : (
              <div className="hd-preview-silhouette is-stats" aria-label="Mystery player silhouette">
                <span className="hd-preview-sil-num eb-display">30.1</span>
                <span className="font-mono-num">PPG · ???</span>
              </div>
            )}
          </div>
        </div>
      );
    }

    if (activeTab === 'team-spin') {
      return (
        <div className="hd-reel-stage">
          <div className="hd-reel-window" aria-label="Team spin vertical reel">
            <div
              className="hd-reel-track"
              style={{
                transform: `translate3d(0, ${trackTranslateY}px, 0)`,
                transition: reelAnimated
                  ? 'transform 3.15s cubic-bezier(0.14, 0.85, 0.22, 1)'
                  : 'none',
              }}
            >
              {REEL_TRACK.map((team, idx) => (
                <div
                  key={`${team.abbr}-${idx}`}
                  className={`hd-reel-row${!isSpinning && idx === trackIndex ? ' is-selected' : ''}`}
                >
                  <span
                    className="hd-reel-swatch font-mono-num"
                    style={{ background: team.color }}
                    aria-hidden="true"
                  >
                    {team.abbr}
                  </span>
                  <span className="hd-reel-team-copy">
                    <span className="hd-reel-city">{team.city}</span>
                    <strong className="eb-display hd-reel-name">{team.name}</strong>
                  </span>
                </div>
              ))}
            </div>
            {/* Top / bottom recessed fade masks */}
            <div className="hd-reel-fade is-top" aria-hidden="true" />
            <div className="hd-reel-fade is-bottom" aria-hidden="true" />
            {/* Static orange center payline with inward-pointing triangles */}
            <div className="hd-reel-payline" aria-hidden="true">
              <span className="hd-reel-tri is-left" />
              <span className="hd-reel-tri is-right" />
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="hd-home-center-card">
        <div className="hd-home-center-info">
          <div className="hd-home-center-name eb-display">LEBRON JAMES</div>
          <div className="hd-home-center-meta font-mono-num">2012–13 · SF · MIA</div>
          <div className="hd-home-center-stats font-mono-num">
            <span className="hd-home-stat-chip whitespace-nowrap">26.8 PPG</span>
            <span className="hd-home-stat-chip whitespace-nowrap">8.0 RPG</span>
            <span className="hd-home-stat-chip whitespace-nowrap">7.3 APG</span>
          </div>
        </div>
        <div className="hd-home-center-avatar">
          <PlayerAvatar player={SAMPLE_LEBRON} size="md" />
        </div>
      </div>
    );
  };

  const renderFooter = () => {
    if (activeTab === 'team-spin') {
      return (
        <div className="hd-home-stage-foot">
          <div className="hd-home-foot-metrics">
            <div className="hd-home-foot-metric">
              <span className="hd-home-foot-metric-lbl">PICK 1 OF 5 · 1 TEAM / ROUND</span>
              <span className="hd-home-foot-metric-val font-mono-num">
                {isSpinning ? 'Spinning reel…' : `${selectedTeam.city} ${selectedTeam.name}`}
              </span>
            </div>
          </div>
          <div className="hd-home-foot-actions">
            <button
              type="button"
              className="hd-home-stage-btn hd-home-stage-btn--bid hd-tactile-btn"
              disabled={isSpinning}
              onClick={handleSpinTeam}
            >
              <RotateCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              <span>{isSpinning ? 'Spinning…' : 'Spin Team'}</span>
            </button>
          </div>
        </div>
      );
    }

    if (activeTab === 'blind-clue') {
      return (
        <div className="hd-home-stage-foot">
          <div className="hd-home-foot-metrics">
            <div className="hd-home-foot-metric">
              <span className="hd-home-foot-metric-lbl">YOUR BUDGET</span>
              <span className="hd-home-foot-metric-val font-mono-num tabular-nums">$20</span>
            </div>
            <div className="hd-home-foot-metric">
              <span className="hd-home-foot-metric-lbl">FORMAT</span>
              <span className="hd-home-foot-metric-val font-mono-num">Bid before reveal</span>
            </div>
          </div>
          <div className="hd-home-foot-actions">
            <button
              type="button"
              className="hd-home-stage-btn hd-home-stage-btn--bid hd-tactile-btn"
              onClick={() => setBlindRevealed((v) => !v)}
            >
              {blindRevealed ? 'Hide Player' : 'Reveal Player'}
            </button>
          </div>
        </div>
      );
    }

    if (activeTab === 'mystery-stats') {
      return (
        <div className="hd-home-stage-foot">
          <div className="hd-home-foot-metrics">
            <div className="hd-home-foot-metric">
              <span className="hd-home-foot-metric-lbl">YOUR BUDGET</span>
              <span className="hd-home-foot-metric-val font-mono-num tabular-nums">$20</span>
            </div>
            <div className="hd-home-foot-metric">
              <span className="hd-home-foot-metric-lbl">FORMAT</span>
              <span className="hd-home-foot-metric-val font-mono-num">Draft by numbers</span>
            </div>
          </div>
          <div className="hd-home-foot-actions">
            <button
              type="button"
              className="hd-home-stage-btn hd-home-stage-btn--bid hd-tactile-btn"
              onClick={() => setMysteryRevealed((v) => !v)}
            >
              {mysteryRevealed ? 'Hide Player' : 'Reveal Player'}
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="hd-home-stage-foot">
        <div className="hd-home-foot-metrics">
          <div className="hd-home-foot-metric">
            <span className="hd-home-foot-metric-lbl">YOUR BUDGET</span>
            <span className="hd-home-foot-metric-val font-mono-num tabular-nums">{budgetLeft}</span>
          </div>
          <div className="hd-home-foot-metric">
            <span className="hd-home-foot-metric-lbl">SPOTS LEFT</span>
            <span className="hd-home-foot-metric-val font-mono-num tabular-nums">{spotsLeft}</span>
          </div>
          <div className="hd-home-foot-metric">
            <span className="hd-home-foot-metric-lbl">MAX BID</span>
            <span className="hd-home-foot-metric-val is-gold font-mono-num tabular-nums">
              {maxBid}
              <small>($1 reserve)</small>
            </span>
          </div>
        </div>
        <div className="hd-home-foot-actions">
          <button
            type="button"
            className="hd-home-stage-btn hd-home-stage-btn--bid hd-tactile-btn"
            disabled={lotState !== 'open'}
            onClick={() => setLotState('bid')}
          >
            <span className="font-mono-num tabular-nums">Bid $11</span>
          </button>
          <button
            type="button"
            className="hd-home-stage-btn hd-home-stage-btn--pass hd-tactile-btn"
            disabled={lotState !== 'open'}
            onClick={() => setLotState('pass')}
          >
            Pass
          </button>
          {lotState !== 'open' && (
            <button
              type="button"
              className="hd-home-stage-btn hd-home-stage-btn--reset"
              onClick={() => setLotState('open')}
            >
              Reset
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="hd-preview-wrap">
      <div className="hd-preview-tabs" role="tablist" aria-label="Draft format preview tabs">
        {PREVIEW_TABS.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`hd-preview-tab${active ? ' is-active' : ''}`}
              onClick={() => onTabChange(t.id)}
            >
              {t.label}
            </button>
          );
        })}
        <button
          type="button"
          className="hd-preview-tab hd-preview-tab--more"
          onClick={onScrollToFormats}
        >
          +4 more →
        </button>
      </div>

      <DraftStageShell
        compact
        className="hd-home-stage"
        marqueeTitle="HOOPDUEL DRAFT NIGHT"
        lotLabel={lotLabel}
        teamAccentColor={stageAccent}
        progressPct={27}
        leftWingTitle="LIVE BID TAPE"
        leftWingContent={
          <ul className="hd-home-tape" aria-label="Live bid tape">
            {tapeRows.map((row) => (
              <li
                key={row.id}
                className={`hd-home-tape-row ${row.isUser ? 'is-user' : ''}`}
              >
                <span className="hd-home-tape-actor">{row.actor}</span>
                <span className="hd-home-tape-val font-mono-num">{row.value}</span>
              </li>
            ))}
          </ul>
        }
        centerContent={renderCenter()}
        rightWingTitle="ROOM CHAT"
        rightWingContent={
          <ul className="hd-home-chat" aria-label="Sample room chat">
            {SAMPLE_ROOM_CHAT.map((msg) => (
              <li key={msg.actor} className={`hd-home-chat-line ${msg.isYou ? 'is-you' : ''}`}>
                <strong>{msg.actor}:</strong>
                {msg.text}
              </li>
            ))}
          </ul>
        }
        leftDesk={
          <div className="hd-home-desk">
            <span className="hd-home-desk-lbl">ON THE CLOCK</span>
            <span className="hd-home-desk-val is-clock font-mono-num tabular-nums">5s</span>
          </div>
        }
        rightDesk={
          <div className="hd-home-desk hd-home-desk--right">
            <span className="hd-home-desk-lbl">
              {activeTab === 'team-spin' ? 'ACTIVE TEAM' : 'CURRENT BID'}
            </span>
            <span className="hd-home-desk-val font-mono-num tabular-nums">
              {activeTab === 'team-spin' ? (isSpinning ? '---' : selectedTeam.abbr) : currentBid}
            </span>
          </div>
        }
        footerBar={renderFooter()}
      />
    </div>
  );
}
