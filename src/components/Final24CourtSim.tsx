import { useEffect, useRef, useState } from 'react';
import { FastForward } from 'lucide-react';
import type { Final24EvalResult, Final24Puzzle } from '../../shared/final24Engine';
import { ShotclockBackboard, type ShotEvent } from './ShotclockBackboard';

interface Final24CourtSimProps {
  puzzle: Final24Puzzle;
  result: Final24EvalResult;
  onComplete: () => void;
  replayNonce?: number;
}

const initialsOf = (name: string) => {
  const parts = String(name || '').trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return String(name || 'PL').slice(0, 2).toUpperCase();
};

export function Final24CourtSim({ puzzle, result, onComplete, replayNonce = 1 }: Final24CourtSimProps) {
  const [beat, setBeat] = useState(0); // 0=inbound, 1=init, 2=action, 3=backboard climax, 4=done
  const [shotEvent, setShotEvent] = useState<ShotEvent | null>(null);
  const completedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const { replay } = result;
  // Down 2 calls animate like the play they run
  const action = result.playId === 'three' ? 'flare' : result.playId === 'two' ? 'pnr' : result.playId;
  const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const finishOnce = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setBeat(4);
    onComplete();
  };

  useEffect(() => {
    completedRef.current = false;
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    setBeat(0);
    setShotEvent(null);

    if (reducedMotion) {
      const id = window.setTimeout(finishOnce, 350);
      timersRef.current.push(id);
      return () => window.clearTimeout(id);
    }

    const t1 = window.setTimeout(() => setBeat(1), 470);
    const t2 = window.setTimeout(() => setBeat(2), 1800);
    const t3 = window.setTimeout(() => {
      setBeat(3);
      setShotEvent({
        nonce: Date.now() + replayNonce,
        kind: replay.made ? 'deep-cut' : 'wrong',
        buzzerBeater: replay.buzzerBeater,
      });
    }, 3130);
    // Safety fallback if backboard callback hasn't fired
    const t4 = window.setTimeout(finishOnce, 6900);
    timersRef.current = [t1, t2, t3, t4];

    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, [replayNonce, puzzle.challengeNumber, result.playId, result.score]);

  const rolePlayers = result.roleList || [];
  const offLabels = [0, 1, 2, 3, 4].map((i) => initialsOf(rolePlayers[i]?.name || 'P'));
  const defLabels = [0, 1, 2, 3, 4].map((i) => initialsOf(puzzle.defense.players[i]?.name || 'D'));

  const currentClock =
    beat === 0 ? `${puzzle.scenario.clockSeconds.toFixed(1)}`
      : beat === 1 ? '18.2'
      : beat === 2 ? '09.4'
      : `${replay.clockLeft.toFixed(1)}`;

  const liveActionLabel =
    beat === 0 ? 'Inbounding the ball'
      : beat === 1
        ? action === 'flare' ? 'Setting the flare screen'
          : action === 'pnr' ? 'Initiating the ball screen'
          : 'Clearing the strong side'
      : beat === 2
        ? action === 'flare' ? 'Coming off the screen for 3'
          : action === 'pnr' ? 'Driving downhill'
          : 'Attacking 1-on-1'
      : beat === 3 ? 'Shot in the air'
      : replay.outcome === 'ot-win' ? 'Overtime — you win'
      : replay.outcome === 'ot-loss' ? 'Overtime — you lose'
      : replay.made ? 'Bucket — play resolved' : 'Miss — play resolved';

  const progressPct = beat === 0 ? 12 : beat === 1 ? 42 : beat === 2 ? 74 : beat === 3 ? 92 : 100;

  const isUrgent = Number(currentClock) < 10.0;
  const playRoute1 =
    action === 'pnr'
      ? 'M 250 304 Q 204 252 214 196'
      : action === 'iso'
      ? 'M 250 304 L 250 184'
      : 'M 250 304 Q 190 250 185 206';
  const playRoute2 =
    action === 'pnr'
      ? 'M 250 196 Q 262 142 256 96'
      : action === 'iso'
      ? 'M 384 212 Q 416 172 414 132'
      : 'M 384 212 Q 418 172 396 124';

  const off1Pos = beat >= 2 ? 'translate(62px, -10px)' : 'translate(0px, 0px)';
  const off2Pos = beat >= 1 ? 'translate(-48px, -32px)' : 'translate(0px, 0px)';
  const off3Pos = beat >= 2 ? 'translate(14px, -78px)' : 'translate(0px, 0px)';
  const defAnchorPos = beat >= 2 ? 'translate(28px, 32px)' : 'translate(0px, 0px)';
  const defWingPos = beat >= 2 ? 'translate(32px, -34px)' : 'translate(0px, 0px)';
  const defPoaPos = beat >= 1 ? 'translate(-32px, -20px)' : 'translate(0px, 0px)';

  const ballX = beat === 0 ? 250 : beat === 1 ? 202 : beat === 2 ? 314 : 392;
  const ballY = beat === 0 ? 285 : beat === 1 ? 256 : beat === 2 ? 174 : 130;

  return (
    <section className="f24-sim-shell" aria-label="Live 24-second simulation">
      {/* Broadcast Scorebug */}
      <div className="f24-scorebug">
        <div className="f24-scorebug-teams">
          <div className="f24-score-side">
            <span className="f24-side-tag is-you font-mono-num">YOUR FIVE</span>
            <strong className="eb-display">{beat === 4 ? replay.finalScoreYou : puzzle.scenario.scoreYou}</strong>
          </div>
          <span className="f24-score-dash font-mono-num">–</span>
          <div className="f24-score-side">
            <strong className="eb-display">{beat === 4 ? replay.finalScoreOpp : puzzle.scenario.scoreOpp}</strong>
            <span className="f24-side-tag font-mono-num">{puzzle.defense.name.toUpperCase()}</span>
          </div>
          <span className="f24-qtr-pill font-mono-num">Q4</span>
        </div>
        <div className="f24-scorebug-right">
          <span className="f24-play-pill font-mono-num">{result.playName}</span>
          <span className={`f24-led-clock font-mono-num ${isUrgent ? 'is-urgent hd-urgent-pulse' : ''}`}>{currentClock}</span>
          {beat < 4 && (
            <button type="button" onClick={finishOnce} className="f24-skip-btn font-mono-num" title="Skip to result">
              <FastForward className="h-3 w-3" /> Skip
            </button>
          )}
        </div>
      </div>

      {/* Full-width ShotclockBackboard climax for the final possession */}
      {beat === 3 ? (
        <div className="f24-backboard-wrap">
          <div className="f24-backboard-head font-mono-num">
            <span>FINAL POSSESSION · {replay.shooterName.toUpperCase()}</span>
            <span>{result.playId === 'two' ? 'TO FORCE OVERTIME (2PT)' : replay.zone === 'three' ? 'FOR THE WIN (3PT)' : 'FOR THE LEAD (2PT)'}</span>
          </div>
          <ShotclockBackboard
            secondsLeft={replay.clockLeft}
            maxSeconds={24}
            phase="live"
            speedScale={0.75}
            shotEvent={shotEvent}
            shooterName={replay.shooterName}
            onShotResolve={() => {
              timersRef.current.push(window.setTimeout(finishOnce, 700));
            }}
          />
        </div>
      ) : (
        <div className="f24-sim-grid">
          {/* Left: True-scale 500x350 open-bottom NBA half-court */}
          <div className={`f24-court-card ${beat === 4 ? ((replay.outcome ? replay.outcome.endsWith('win') : replay.made) ? 'is-made' : 'is-miss') : ''}`}>
            <div className="f24-court-head font-mono-num">
              <span>5v5 Half-Court Action</span>
              <span className="f24-court-stage">
                {beat === 0 ? 'Inbound' : beat === 1 ? 'Initiating action' : beat === 2 ? 'Advantage created' : `${replay.made ? '✓ BUCKET' : '✕ MISS'}${replay.outcome?.startsWith('ot-') ? ' · OT' : ''}`}
              </span>
            </div>
            <svg viewBox="0 0 500 350" className="f24-court-svg" role="img" aria-label="True-scale 5-on-5 NBA half-court">
              <rect x="173.2" y="10" width="153.6" height="182.4" fill="rgba(232,93,34,0.06)" />
              <line x1="10" y1="10" x2="490" y2="10" className="f24-line" strokeWidth="2" />
              <line x1="10" y1="10" x2="10" y2="350" className="f24-line" strokeWidth="2" />
              <line x1="490" y1="10" x2="490" y2="350" className="f24-line" strokeWidth="2" />
              <rect x="173.2" y="10" width="153.6" height="182.4" fill="none" className="f24-line" strokeWidth="2" />
              <path d="M 192.4 192.4 A 57.6 57.6 0 0 0 307.6 192.4" fill="none" className="f24-line" strokeWidth="2" />
              <path d="M 192.4 192.4 A 57.6 57.6 0 0 1 307.6 192.4" fill="none" className="f24-line" strokeWidth="1.5" strokeDasharray="6 6" />
              <path d="M 211.6 60.4 A 38.4 38.4 0 0 0 288.4 60.4" fill="none" className="f24-line" strokeWidth="1.8" />
              <path d="M 38.8 10 L 38.8 146.3 A 228 228 0 0 0 461.2 146.3 L 461.2 10" fill="none" className="f24-line" strokeWidth="2" />
              <line x1="221.2" y1="48.4" x2="278.8" y2="48.4" stroke="var(--text-secondary)" strokeWidth="3" strokeLinecap="round" />
              <circle cx="250" cy="60.4" r="8" fill="none" stroke="#E85D22" strokeWidth="2.5" />

              {/* Play Routes */}
              <path d={playRoute1} fill="none" stroke="#E5A93C" strokeWidth="2.5" strokeDasharray="7 6" opacity="0.68" />
              <path d={playRoute2} fill="none" stroke="#34D399" strokeWidth="2.5" strokeDasharray="7 6" opacity="0.68" />

              {/* Defenders */}
              <g style={{ transform: defPoaPos, transition: 'transform 870ms ease' }}>
                <circle cx="250" cy="260" r="16" fill="#1D4ED8" stroke="#F0F2F5" strokeWidth="2" />
                <text x="250" y="264" textAnchor="middle" fill="#FFFFFF" fontSize="10.5" fontFamily="IBM Plex Mono, monospace" fontWeight="600">{defLabels[0]}</text>
              </g>
              <g style={{ transform: defWingPos, transition: 'transform 870ms ease' }}>
                <circle cx="342" cy="184" r="16" fill="#1D4ED8" stroke="#F0F2F5" strokeWidth="2" />
                <text x="342" y="188" textAnchor="middle" fill="#FFFFFF" fontSize="10.5" fontFamily="IBM Plex Mono, monospace" fontWeight="600">{defLabels[1]}</text>
              </g>
              <g>
                <circle cx="84" cy="96" r="16" fill="#1D4ED8" stroke="#F0F2F5" strokeWidth="2" />
                <text x="84" y="100" textAnchor="middle" fill="#FFFFFF" fontSize="10.5" fontFamily="IBM Plex Mono, monospace" fontWeight="600">{defLabels[2]}</text>
              </g>
              <g>
                <circle cx="416" cy="96" r="16" fill="#1D4ED8" stroke="#F0F2F5" strokeWidth="2" />
                <text x="416" y="100" textAnchor="middle" fill="#FFFFFF" fontSize="10.5" fontFamily="IBM Plex Mono, monospace" fontWeight="600">{defLabels[3]}</text>
              </g>
              <g style={{ transform: defAnchorPos, transition: 'transform 870ms ease' }}>
                <circle cx="250" cy="118" r="16.5" fill="#1E3A8A" stroke="#EF4444" strokeWidth="2.4" />
                <text x="250" y="122" textAnchor="middle" fill="#FFFFFF" fontSize="10.5" fontFamily="IBM Plex Mono, monospace" fontWeight="600">{defLabels[4]}</text>
              </g>

              {/* Offensive Five (handler, screener, finisher, inbounder, spacer) */}
              <g style={{ transform: off1Pos, transition: 'transform 870ms ease' }}>
                <circle cx="250" cy="196" r="16" fill="#E85D22" stroke="#0E1015" strokeWidth="2.4" />
                <text x="250" y="200" textAnchor="middle" fill="#0E1015" fontSize="10.5" fontFamily="IBM Plex Mono, monospace" fontWeight="700">{offLabels[1]}</text>
              </g>
              <g style={{ transform: off2Pos, transition: 'transform 870ms ease' }}>
                <circle cx="250" cy="304" r="16" fill="#E5A93C" stroke="#0E1015" strokeWidth="2.4" />
                <text x="250" y="308" textAnchor="middle" fill="#0E1015" fontSize="10.5" fontFamily="IBM Plex Mono, monospace" fontWeight="700">{offLabels[0]}</text>
              </g>
              <g style={{ transform: off3Pos, transition: 'transform 870ms ease' }}>
                <circle cx="384" cy="212" r="16" fill="#34D399" stroke="#0E1015" strokeWidth="2.4" />
                <text x="384" y="216" textAnchor="middle" fill="#0E1015" fontSize="10.5" fontFamily="IBM Plex Mono, monospace" fontWeight="700">{offLabels[2]}</text>
              </g>
              <g>
                <circle cx="26" cy="82" r="16" fill="#9BA3B0" stroke="#0E1015" strokeWidth="2.2" />
                <text x="26" y="86" textAnchor="middle" fill="#0E1015" fontSize="10.5" fontFamily="IBM Plex Mono, monospace" fontWeight="700">{offLabels[3]}</text>
              </g>
              <g>
                <circle cx="474" cy="82" r="16" fill="#9BA3B0" stroke="#0E1015" strokeWidth="2.2" />
                <text x="474" y="86" textAnchor="middle" fill="#0E1015" fontSize="10.5" fontFamily="IBM Plex Mono, monospace" fontWeight="700">{offLabels[4]}</text>
              </g>

              <circle
                cx={ballX}
                cy={ballY}
                r="7.5"
                fill="#F97316"
                stroke="#0E1015"
                strokeWidth="1.8"
                style={{ transition: 'cx 800ms ease, cy 800ms ease' }}
              />
            </svg>
            <div className="f24-court-foot font-mono-num">
              <span>{puzzle.scenario.label.toUpperCase()} · {puzzle.scenario.clockSeconds.toFixed(1)}s</span>
              <span>Your Five vs. {puzzle.defense.name}</span>
            </div>
          </div>

          {/* Right: Live Play Action (Win Prob revealed once resolved) + Play-by-Play */}
          <div className="f24-sim-side">
            <div className="f24-wp-card">
              <div className="f24-wp-head font-mono-num">
                <span>{beat === 4 ? 'WIN PROBABILITY' : 'LIVE PLAY'}</span>
                <span>{beat === 4 ? '100-SIM MODEL' : `${puzzle.scenario.label.toUpperCase()} · ${puzzle.scenario.clockSeconds.toFixed(1)}s`}</span>
              </div>
              {beat === 4 ? (
                <>
                  <div className="f24-wp-big">
                    <strong className="eb-display">{result.winProb}%</strong>
                    <span className="font-mono-num">{result.score.toFixed(1)} score · {result.multiplierDisplay}×</span>
                  </div>
                  <div className="f24-wp-track">
                    <div className="f24-wp-fill" style={{ width: `${result.winProb}%` }} />
                  </div>
                </>
              ) : (
                <>
                  <div className="f24-wp-big">
                    <strong className="eb-display f24-live-action">{liveActionLabel}</strong>
                  </div>
                  <div className="f24-wp-track">
                    <div className="f24-wp-fill" style={{ width: `${progressPct}%`, transition: 'width 600ms ease' }} />
                  </div>
                  <p className="f24-wp-pending font-mono-num">Win chance from 100 simulations reveals at the buzzer</p>
                </>
              )}
            </div>

            <div className="f24-pbp-card">
              <div className="f24-pbp-head font-mono-num">Play-by-Play</div>
              <div className="f24-pbp-list">
                {replay.playByPlay.map((line, idx) => (
                  <div key={idx} className={`f24-pbp-row ${beat >= idx + 1 ? 'is-live' : ''}`}>
                    <span className="f24-pbp-clock font-mono-num">{line.clock}</span>
                    <span>{line.text}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
