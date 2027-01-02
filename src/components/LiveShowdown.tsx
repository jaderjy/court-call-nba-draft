import { useEffect, useRef, useState } from 'react';
import { FastForward, SkipForward, Trophy } from 'lucide-react';
import { BoxScoreRow, GameplanId, ManagerState, RoomState, ShowdownCursor, ShowdownPlayback } from '../types';
import { FINAL_GAME_IDX, GAME_END_PLAY_IDX } from '../../shared/spoilerCursor.js';
import { PlayerAvatar } from './PlayerCard';
import { GameDayScene } from './Scenes';
import { SeasonSteps } from './SeasonStage';
import { formatTeamOvr } from '../utils/formatOvr';

const PLANS: { id: GameplanId; label: string; detail: string }[] = [
  { id: 'balanced', label: 'Balanced', detail: 'Keep a mix of shots and matchups.' },
  { id: 'pace-and-space', label: 'Pace and space', detail: 'Push the tempo and look for threes.' },
  { id: 'lockdown', label: 'Lockdown defense', detail: 'Prioritize stops and slow the game down.' },
  { id: 'paint-bully', label: 'Attack the paint', detail: 'Work inside and put pressure on the rim.' },
  { id: 'feed-star', label: 'Feed the star', detail: 'Give your top scorer more possessions.' },
];

function BoxTable({ teamName, rows }: { teamName: string; rows: BoxScoreRow[] }) {
  const sorted = [...rows].sort((a, b) => Number(a.isBench) - Number(b.isBench) || b.pts - a.pts);
  return (
    <div className="bc-box-card">
      <div className="bc-box-head">{teamName}</div>
      <div className="bc-box-scroll">
        <table className="bc-box-table">
          <thead>
            <tr>
              <th>Player</th>
              <th>PTS</th>
              <th>REB</th>
              <th>AST</th>
              <th>STL</th>
              <th>BLK</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => (
              <tr key={row.playerId} className={row.isBench ? 'is-bench' : ''}>
                <td>
                  <span className="bc-box-pos">{row.slotType}</span>
                  <span className="bc-box-name">{row.name}</span>
                </td>
                <td className="font-mono-num is-pts">{row.pts}</td>
                <td className="font-mono-num">{row.reb}</td>
                <td className="font-mono-num">{row.ast}</td>
                <td className="font-mono-num">{row.stl}</td>
                <td className="font-mono-num">{row.blk}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TeamBreakdownCard({
  manager,
  showRatings,
}: {
  manager: ManagerState;
  showRatings: boolean;
}) {
  const m = manager.metrics;
  const bars = m
    ? [
        { label: 'Offense', value: m.offense },
        { label: 'Defense', value: m.defense },
        { label: 'Playmaking', value: m.playmaking },
        { label: 'Rebounding', value: m.rebounding },
        { label: 'Clutch', value: m.clutch },
      ]
    : [];
  const scouting = m?.scouting;

  return (
    <article className="bc-team-card">
      <div className="bc-team-card-head">
        <div>
          <span className="bc-eyebrow-sm">{manager.isChallengeTeam ? 'Challenge team' : manager.isBot ? 'CPU' : manager.isYou ? 'Your squad' : 'Opponent'}</span>
          <h3>{manager.name}</h3>
        </div>
        {showRatings && m && (
          <div className="bc-team-ovr">
            <strong className="font-mono-num">{formatTeamOvr(m.teamOvr)}</strong>
            <span>Team OVR</span>
          </div>
        )}
      </div>

      {showRatings && m && (
        <div className="bc-stat-bars">
          {bars.map((bar) => (
            <div key={bar.label} className="bc-stat-bar-row">
              <span>{bar.label}</span>
              <div className="bc-stat-bar-track">
                <div
                  className="bc-stat-bar-fill"
                  style={{ width: `${Math.max(8, Math.min(100, ((bar.value - 55) / 45) * 100))}%` }}
                />
              </div>
              <strong className="font-mono-num">{bar.value}</strong>
            </div>
          ))}
        </div>
      )}

      {scouting && scouting.strengths.length > 0 && (
        <p className="bc-team-scout">
          <strong>{scouting.verdict}:</strong> {scouting.strengths[0]}
        </p>
      )}

      <ul className="bc-lineup-list">
        {manager.roster.map((slot) => {
          const p = slot.pick?.player;
          if (!p) return null;
          return (
            <li key={slot.slotIndex} className={slot.isBench ? 'is-bench' : ''}>
              <span className="bc-slot-chip">{slot.slotType}</span>
              <PlayerAvatar player={p} size="xs" />
              <span className="bc-lineup-name">{p.name}</span>
              {showRatings && p.ovr !== undefined && (
                <span className="bc-lineup-ovr font-mono-num">{p.ovr}</span>
              )}
            </li>
          );
        })}
      </ul>
    </article>
  );
}

export function LiveShowdown({
  room,
  progress,
  onPlan,
  onSkip,
  onCursorChange,
}: {
  room: RoomState;
  progress: ShowdownPlayback;
  onPlan: (id: string, plan: GameplanId, completed: number) => void;
  onSkip: (skipAll?: boolean) => void;
  onCursorChange?: (cursor: ShowdownCursor) => void;
}) {
  const [seconds, setSeconds] = useState(() => Math.ceil(progress.timeLeft / 1000));
  const [feedTab, setFeedTab] = useState<'pbp' | 'box'>('pbp');

  useEffect(() => {
    if (!onCursorChange) return;
    const cursor: ShowdownCursor =
      progress.stage === 'final'
        ? {
            matchId: progress.matchId ?? null,
            stage: 'final',
            gameIdx: FINAL_GAME_IDX,
            playIdx: GAME_END_PLAY_IDX,
          }
        : progress.stage === 'coach'
        ? {
            matchId: progress.matchId ?? null,
            stage: 'finals',
            gameIdx: Math.max(0, progress.completed - 1),
            playIdx: GAME_END_PLAY_IDX,
          }
        : {
            matchId: progress.matchId ?? null,
            stage: 'finals',
            gameIdx: progress.completed,
            playIdx:
              typeof progress.currentPlayIdx === 'number'
                ? progress.currentPlayIdx
                : Math.max(0, (progress.livePlays?.length ?? 1) - 1),
          };
    onCursorChange(cursor);
  }, [
    onCursorChange,
    progress.matchId,
    progress.stage,
    progress.completed,
    progress.currentPlayIdx,
    progress.livePlays?.length,
  ]);

  useEffect(() => {
    const deadline = performance.now() + progress.timeLeft;
    setSeconds(Math.ceil(progress.timeLeft / 1000));
    const timer = window.setInterval(
      () => setSeconds(Math.max(0, Math.ceil((deadline - performance.now()) / 1000))),
      200
    );
    return () => window.clearInterval(timer);
  }, [progress.timeLeft, progress.completed, progress.stage]);

  const teams = [progress.teamA, progress.teamB];
  const coaching = progress.stage === 'coach';
  const index = coaching ? progress.completed : progress.completed + 1;
  const latest = progress.highlights.at(-1);
  const play = latest?.play;
  const scores = coaching
    ? [progress.lastGame?.scoreA, progress.lastGame?.scoreB]
    : [play?.scoreA, play?.scoreB];
  const wins = [progress.winsA, progress.winsB];
  const clock = coaching
    ? progress.lastGame?.overtime
      ? 'Final / OT'
      : 'Final'
    : play?.type === 'buzzer'
    ? `Final${play.quarter.startsWith('OT') ? ' / OT' : ''}`
    : play?.quarter ?? 'Q1';
  const clockTime = !coaching && play?.type !== 'buzzer' ? play?.clock ?? '12:00' : '';

  const myTeams = room.managers.filter(
    (manager) =>
      !manager.isBot &&
      (room.playStyle === 'local' ? room.isHost : manager.isYou) &&
      teams.some((team) => team.id === manager.id)
  );
  const myMove = coaching && myTeams.length > 0;
  // Until a plan is picked, the plan box is the only orange thing on screen.
  const myMoveOpen = myMove && myTeams.some((team) => !progress.lockedTeams.includes(team.id));
  const moveRef = useRef<HTMLElement>(null);
  // The plan choice sits at the top, so bring it back into view for anyone reading the box score below.
  useEffect(() => {
    if (myMove) moveRef.current?.scrollIntoView({ block: 'nearest' });
  }, [myMove, progress.completed]);
  const mgrA = room.managers.find((m) => m.id === progress.teamA.id);
  const mgrB = room.managers.find((m) => m.id === progress.teamB.id);
  const showRatings = room.settings.showRatings !== false && !room.settings.pureBallKnowledge;
  const playedMap = new Map((progress.playedGames || []).map((g) => [g.game, g]));
  const totalSlots = Math.max(1, progress.bestOf);
  const qScores = progress.quarterScores;
  const totalA = scores[0] ?? 0;
  const totalB = scores[1] ?? 0;

  return (
    <GameDayScene>
    <main className="broadcast">
      {progress.qualifying && <SeasonSteps current="finals" />}
      <header className="broadcast-heading">
        <div>
          <p className="ledger-eyebrow">
            {progress.qualifying ? 'The Finals' : 'Showdown'}
            {progress.bestOf > 1 ? ` · Best of ${progress.bestOf}` : ''}
          </p>
          <h1>{coaching ? 'Between games' : 'Game night'}</h1>
        </div>
        <div className="bc-heading-right">
          <span className="broadcast-game">
            Game {index}
            {coaching ? ' final' : ' · Live'}
          </span>
        </div>
      </header>

      {myMove && (
        <section ref={moveRef} className="bc-move" aria-labelledby="coach-title">
          <div className="bc-move-head">
            <h2 id="coach-title">Your move: coach Game {index + 1}</h2>
            <span className="font-mono-num bc-move-timer" aria-label={`${seconds} seconds remaining`}>
              {seconds}s
            </span>
          </div>
          {myTeams.map((team) => {
            const current = team.gameplan || 'balanced';
            const plans = [...PLANS].sort((a, b) => Number(b.id === current) - Number(a.id === current));
            return (
              <fieldset key={team.id}>
                <legend className={myTeams.length > 1 ? undefined : 'sr-only'}>{team.name}</legend>
                {progress.lockedTeams.includes(team.id) ? (
                  <p role="status" className="bc-muted">
                    Plan locked. Waiting for the next tip-off.
                  </p>
                ) : (
                  <>
                    <p className="bc-move-help">Pick a plan before time runs out. No pick keeps {plans[0].label}.</p>
                    <div className="bc-move-plans">
                      {plans.map((plan) => (
                        <button
                          key={plan.id}
                          type="button"
                          disabled={seconds === 0}
                          onClick={() => onPlan(team.id, plan.id, progress.completed)}
                        >
                          <strong>{plan.id === current ? `Keep ${plan.label}` : plan.label}</strong>
                          <span>{plan.detail}</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </fieldset>
            );
          })}
        </section>
      )}

      {/* Main Broadcast Scoreboard */}
      <section aria-label="Game scoreboard" className="broadcast-score">
        {teams.map((team, position) => {
          const isScoring = Boolean(play?.points && play.teamId === team.id);
          return (
            <div key={team.id} className="broadcast-team" data-side={position === 0 ? 'away' : 'home'}>
              <h2>{team.name}</h2>
              <strong className="broadcast-total font-mono-num">{scores[position] ?? 0}</strong>
              <span className="broadcast-series">
                {progress.bestOf > 1 ? `${wins[position]} ${wins[position] === 1 ? 'win' : 'wins'}` : ''}
              </span>
              {isScoring ? <span className="broadcast-scoring font-mono-num">+{play?.points}</span> : null}
            </div>
          );
        })}
        <div className="broadcast-clock font-mono-num">
          <strong>{clock}</strong>
          {clockTime && <span className="bc-clock-digits">{clockTime}</span>}
        </div>
      </section>

      {/* Game 1..N Series Strip */}
      {totalSlots > 1 && (
        <div className="bc-series-strip" aria-label="Series games">
          {Array.from({ length: totalSlots }, (_, idx) => {
            const gameNum = idx + 1;
            const done = playedMap.get(gameNum);
            const isCurrent = !coaching && gameNum === index;
            const isJustFinished = coaching && gameNum === index;
            const needed = Math.ceil(totalSlots / 2);
            const clinched = progress.winsA >= needed || progress.winsB >= needed;
            return (
              <div
                key={gameNum}
                className={`bc-game-chip${isCurrent || isJustFinished ? ' is-active' : ''}${done ? ' is-done' : ''}`}
              >
                <span className="bc-game-chip-top">
                  G{gameNum} {isCurrent ? '· LIVE' : done ? (done.overtime ? '· OT' : '· FINAL') : ''}
                </span>
                <strong className="font-mono-num">
                  {done
                    ? `${done.scoreA}–${done.scoreB}`
                    : isCurrent
                    ? `${totalA}–${totalB}`
                    : clinched
                    ? 'If nec.'
                    : 'Upcoming'}
                </strong>
              </div>
            );
          })}
        </div>
      )}

      {/* Quarter Line Score + Momentum / Leaders */}
      {qScores && (
        <section className="bc-linescore-row" aria-label="Quarter scores and momentum">
          <div className="bc-linescore-card">
            <table className="bc-linescore-table font-mono-num">
              <thead>
                <tr>
                  <th>Team</th>
                  {qScores.labels.map((lbl) => (
                    <th key={lbl}>{lbl}</th>
                  ))}
                  <th className="is-tot">Total</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="bc-team-label">{progress.teamA.name}</td>
                  {qScores.a.map((val, i) => (
                    <td key={i}>{val}</td>
                  ))}
                  <td className="is-tot">{totalA}</td>
                </tr>
                <tr>
                  <td className="bc-team-label">{progress.teamB.name}</td>
                  {qScores.b.map((val, i) => (
                    <td key={i}>{val}</td>
                  ))}
                  <td className="is-tot">{totalB}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="bc-momentum-card">
            <div className="bc-momentum-top">
              <span className="bc-momentum-status">
                {totalA === totalB
                  ? 'Tied game'
                  : totalA > totalB
                  ? `${progress.teamA.name} +${totalA - totalB}`
                  : `${progress.teamB.name} +${totalB - totalA}`}
              </span>
              {progress.runInfo && (
                <span className="bc-run-pill font-mono-num">{progress.runInfo.text}</span>
              )}
            </div>
            <div className="bc-leaders-grid">
              <div>
                <span className="bc-eyebrow-sm">{progress.teamA.name} leaders</span>
                <p>
                  {progress.leadersA?.length
                    ? progress.leadersA.map((l) => `${l.name} ${l.pts}`).join(' · ')
                    : 'Tip-off pending'}
                </p>
              </div>
              <div>
                <span className="bc-eyebrow-sm">{progress.teamB.name} leaders</span>
                <p>
                  {progress.leadersB?.length
                    ? progress.leadersB.map((l) => `${l.name} ${l.pts}`).join(' · ')
                    : 'Tip-off pending'}
                </p>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Featured Highlight or Between-Game Coaching Desk */}
      <div className="broadcast-desk" data-my-move={myMove || undefined}>
        {myMove ? null : coaching ? (
          <section className="broadcast-coaching" aria-label="Coaching">
            <p className="bc-muted">Waiting for the finalists to set their plans.</p>
          </section>
        ) : (
          <section className="broadcast-feature" aria-label="Current highlight">
            <div className="broadcast-moment">
              {play?.playerId && (
                <PlayerAvatar
                  player={{
                    id: play.playerId,
                    name: play.playerName,
                    nbaId: play.playerNbaId,
                    teamColor: play.teamColor,
                    jersey: play.jersey,
                  }}
                  size="md"
                />
              )}
              <div>
                <p className="ledger-eyebrow">{latest?.label ?? 'Tip-off'}</p>
                <h2>{play?.type === 'buzzer' ? 'That’s the game' : play?.playerName ?? 'The floor is set'}</h2>
                <p>{play?.type === 'buzzer' ? 'Game complete.' : play?.text ?? 'The first possession is coming up.'}</p>
                {latest?.context && <p className="broadcast-context font-mono-num">{latest.context}</p>}
              </div>
            </div>
          </section>
        )}

        <aside className="broadcast-notebook">
          {coaching && progress.lastGame?.gameMvp && (
            <section className="bc-standout" aria-label="Game standout">
              <p className="ledger-eyebrow">Game standout</p>
              <h2>{progress.lastGame.gameMvp.name}</h2>
              <p className="font-mono-num bc-muted">
                {progress.lastGame.gameMvp.pts} PTS · {progress.lastGame.gameMvp.reb} REB ·{' '}
                {progress.lastGame.gameMvp.ast} AST
              </p>
            </section>
          )}
          {!coaching && (
            <section aria-labelledby="broadcast-log">
              <h2 id="broadcast-log">Key highlights</h2>
              <ol>
                {progress.highlights
                  .slice(-4)
                  .reverse()
                  .map(({ play: entry, label }) => (
                    <li key={entry.id}>
                      <span className="font-mono-num">
                        {entry.quarter} {entry.clock}
                      </span>
                      <strong>{label === 'Final buzzer' ? label : entry.playerName}</strong>
                      <span className="font-mono-num">
                        {entry.scoreA}–{entry.scoreB}
                      </span>
                    </li>
                  ))}
              </ol>
            </section>
          )}
          {progress.qualifying && (
            <details>
              <summary className="ledger-link cursor-pointer">Regular season standings</summary>
              <ol>
                {progress.qualifying.map((team) => (
                  <li key={team.id}>
                    <strong>{team.name}</strong>
                    <span className="font-mono-num">
                      {team.wins}–{team.losses}
                    </span>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </aside>
      </div>

      {/* Tabbed Play-by-Play & Live Box Score */}
      {(progress.livePlays?.length || progress.liveBoxScore) && (
        <section className="bc-feed-card" aria-label="Play-by-play and box score">
          <div className="bc-feed-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={feedTab === 'pbp'}
              className={`bc-feed-tab${feedTab === 'pbp' ? ' is-active' : ''}`}
              onClick={() => setFeedTab('pbp')}
            >
              Play-by-play
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={feedTab === 'box'}
              className={`bc-feed-tab${feedTab === 'box' ? ' is-active' : ''}`}
              onClick={() => setFeedTab('box')}
            >
              Live box score
            </button>
          </div>

          {feedTab === 'pbp' ? (
            <div className="bc-pbp-list" role="tabpanel">
              {(progress.livePlays || []).length === 0 ? (
                <p className="bc-muted bc-empty-note">Waiting for the opening whistle…</p>
              ) : (
                (progress.livePlays || []).map((entry) => (
                  <div key={entry.id} className="bc-pbp-row">
                    <span className="bc-pbp-clock font-mono-num">
                      {entry.quarter} {entry.clock}
                    </span>
                    {entry.points > 0 ? (
                      <span className="bc-pbp-pts font-mono-num">+{entry.points}</span>
                    ) : (
                      <span className="bc-pbp-pts is-stop">—</span>
                    )}
                    <span className="bc-pbp-text">{entry.text}</span>
                    <span className="bc-pbp-score font-mono-num">
                      {entry.scoreA}–{entry.scoreB}
                    </span>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="bc-box-grid" role="tabpanel">
              {progress.liveBoxScore && (
                <>
                  <BoxTable teamName={progress.teamA.name} rows={progress.liveBoxScore.teamA} />
                  <BoxTable teamName={progress.teamB.name} rows={progress.liveBoxScore.teamB} />
                </>
              )}
            </div>
          )}
        </section>
      )}

      {/* Draft Awards Strip */}
      {progress.awards && progress.awards.length > 0 && (
        <section className="bc-awards-grid" aria-label="Draft awards">
          {progress.awards.slice(0, 3).map((award, idx) => (
            <div key={`${award.title}-${idx}`} className="bc-award-card" data-tone={award.tone || 'slate'}>
              <span className="bc-award-title">
                <Trophy size={12} aria-hidden="true" /> {award.title}
              </span>
              <strong>{award.playerName}</strong>
              <span>{award.managerName} · {award.detail}</span>
            </div>
          ))}
        </section>
      )}

      {/* Team Breakdown & Lineups */}
      {(mgrA || mgrB) && (
        <section className="bc-breakdown-grid" aria-label="Team breakdown and lineups">
          {mgrA && <TeamBreakdownCard manager={mgrA} showRatings={showRatings} />}
          {mgrB && <TeamBreakdownCard manager={mgrB} showRatings={showRatings} />}
        </section>
      )}

      <div className="prep-ready-dock bc-dock">
        <p>
          Game {index} {coaching ? 'final' : 'live'}
        </p>
        {(progress.canSkip || progress.canSkipAll) && (
          <div className="bc-skip-controls">
            {progress.canSkip && (
              <button
                type="button"
                className="eb-btn eb-btn-secondary bc-ctrl-btn min-w-[128px] justify-center"
                onClick={() => onSkip(false)}
                disabled={progress.skipRequested}
              >
                <SkipForward size={14} aria-hidden="true" />
                <span>{progress.skipRequested ? 'Waiting…' : 'Skip game'}</span>
              </button>
            )}
            {progress.canSkipAll && (
              <button
                type="button"
                className={`eb-btn ${myMoveOpen ? 'eb-btn-secondary' : 'eb-btn-primary'} bc-ctrl-btn min-w-[148px] justify-center`}
                onClick={() => onSkip(true)}
                disabled={progress.skipAllRequested}
              >
                <FastForward size={14} aria-hidden="true" />
                <span>{progress.skipAllRequested ? 'Waiting…' : 'Skip to winner'}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </main>
    </GameDayScene>
  );
}
