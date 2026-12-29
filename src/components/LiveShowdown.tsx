import { useEffect, useState } from 'react';
import { GameplanId, RoomState, ShowdownPlayback } from '../types';
import { PlayerAvatar } from './PlayerCard';

const PLANS: { id: GameplanId; label: string; detail: string }[] = [
  { id: 'balanced', label: 'Balanced', detail: 'Keep a mix of shots and matchups.' },
  { id: 'pace-and-space', label: 'Pace and space', detail: 'Push the tempo and look for threes.' },
  { id: 'lockdown', label: 'Lockdown defense', detail: 'Prioritize stops and slow the game down.' },
  { id: 'paint-bully', label: 'Attack the paint', detail: 'Work inside and put pressure on the rim.' },
  { id: 'feed-star', label: 'Feed the star', detail: 'Give your top scorer more possessions.' },
];

export function LiveShowdown({ room, progress, onPlan, onSkip }: {
  room: RoomState;
  progress: ShowdownPlayback;
  onPlan: (id: string, plan: GameplanId, completed: number) => void;
  onSkip: () => void;
}) {
  const [seconds, setSeconds] = useState(() => Math.ceil(progress.timeLeft / 1000));
  useEffect(() => {
    const deadline = performance.now() + progress.timeLeft;
    setSeconds(Math.ceil(progress.timeLeft / 1000));
    const timer = window.setInterval(() => setSeconds(Math.max(0, Math.ceil((deadline - performance.now()) / 1000))), 200);
    return () => window.clearInterval(timer);
  }, [progress.timeLeft, progress.completed, progress.stage]);

  const teams = [progress.teamA, progress.teamB];
  const coaching = progress.stage === 'coach';
  const index = coaching ? progress.completed : progress.completed + 1;
  const latest = progress.highlights.at(-1);
  const play = latest?.play;
  const scores = coaching ? [progress.lastGame?.scoreA, progress.lastGame?.scoreB] : [play?.scoreA, play?.scoreB];
  const wins = [progress.winsA, progress.winsB];
  const clock = coaching ? (progress.lastGame?.overtime ? 'Final / OT' : 'Final') :
    play?.type === 'buzzer' ? `Final${play.quarter.startsWith('OT') ? ' / OT' : ''}` : (play?.quarter ?? 'Q1');
  const myTeams = room.managers.filter(manager => !manager.isBot &&
    (room.playStyle === 'local' ? room.isHost : manager.isYou) &&
    teams.some(team => team.id === manager.id));

  return (
    <main className="broadcast">
      <header className="broadcast-heading">
        <div>
          <p className="ledger-eyebrow">{progress.qualifying ? 'Tournament finals' : 'Showdown'}{progress.bestOf > 1 ? ` · Best of ${progress.bestOf}` : ''}</p>
          <h1>{coaching ? 'Between games' : 'Game night'}</h1>
        </div>
        <span className="broadcast-game">Game {index}{coaching ? ' final' : ' · Live highlights'}</span>
      </header>
      <section aria-label="Game scoreboard" className="broadcast-score">
        {teams.map((team, position) => {
          const isScoring = play?.points && play.teamId === team.id;
          return (
            <div key={team.id} className="broadcast-team" data-side={position === 0 ? 'away' : 'home'}>
              <h2>{team.name}</h2>
              <strong className="broadcast-total font-mono-num">{scores[position] ?? 0}</strong>
              <span className="broadcast-series">{progress.bestOf > 1 ? `${wins[position]} series ${wins[position] === 1 ? 'win' : 'wins'}` : ''}</span>
              {isScoring ? <span className="broadcast-scoring font-mono-num">+{play?.points}</span> : null}
            </div>
          );
        })}
        <div className="broadcast-clock font-mono-num">
          <strong>{clock}</strong>
          {!coaching && play?.type !== 'buzzer' && <span>{play?.clock ?? '12:00'}</span>}
        </div>
      </section>
      <div className="broadcast-desk">
        {coaching ? (
          <section className="broadcast-coaching" aria-labelledby="coach-title">
            <div className="broadcast-section-heading">
              <h2 id="coach-title">Coach the next game</h2>
              <span className="font-mono-num" aria-label={`${seconds} seconds remaining`}>{seconds}s</span>
            </div>
            {myTeams.length === 0 && <p>Waiting for the finalists to set their plans.</p>}
            {myTeams.map(team => (
              <fieldset key={team.id}>
                <legend>{team.name}</legend>
                {progress.lockedTeams.includes(team.id) ? <p role="status">Plan locked. Waiting for the next tip-off.</p> : (
                  <div className="broadcast-plan-options">
                    {PLANS.map(plan => (
                      <button key={plan.id} type="button" className="ledger-button" disabled={seconds === 0}
                        onClick={() => onPlan(team.id, plan.id, progress.completed)}>
                        <strong>{plan.id === (team.gameplan || 'balanced') ? 'Keep plan' : plan.label}</strong>
                        <span>{plan.id === (team.gameplan || 'balanced') ? plan.label : plan.detail}</span>
                      </button>
                    ))}
                  </div>
                )}
              </fieldset>
            ))}
          </section>
        ) : (
          <section className="broadcast-feature" aria-label="Current highlight">
            <div className="broadcast-moment">
              {play?.playerId && <PlayerAvatar player={{
                id: play.playerId, name: play.playerName, nbaId: play.playerNbaId,
                teamColor: play.teamColor, jersey: play.jersey,
              }} size="md" />}
              <div>
                <p className="ledger-eyebrow">{latest?.label ?? 'Tip-off'}</p>
                <h2>{play?.type === 'buzzer' ? 'That’s the game' : play?.playerName ?? 'The floor is set'}</h2>
                <p>{play?.type === 'buzzer' ? 'Game complete.' : play?.text ?? 'The first possession is coming up.'}</p>
                {latest?.context && <p className="broadcast-context font-mono-num">{latest.context}</p>}
              </div>
            </div>
            {progress.canSkip && (
              <button type="button" className="ledger-link min-h-11" onClick={onSkip} disabled={progress.skipRequested}>
                {progress.skipRequested ? 'Skip requested. Waiting for opponent.' : 'Skip highlights'}
              </button>
            )}
          </section>
        )}
        <aside className="broadcast-notebook">
          {coaching && progress.lastGame?.gameMvp && (
            <section aria-label="Game standout">
              <p className="ledger-eyebrow">Game standout</p>
              <h2>{progress.lastGame.gameMvp.name}</h2>
              <p className="font-mono-num text-xs">{progress.lastGame.gameMvp.pts} PTS · {progress.lastGame.gameMvp.reb} REB · {progress.lastGame.gameMvp.ast} AST</p>
            </section>
          )}
          {!coaching && (
            <section aria-labelledby="broadcast-log">
              <h2 id="broadcast-log">Highlight log</h2>
              <ol>
                {progress.highlights.slice(-4).reverse().map(({ play: entry, label }) => (
                  <li key={entry.id}>
                    <span className="font-mono-num">{entry.quarter} {entry.clock}</span>
                    <strong>{label === 'Final buzzer' ? label : entry.playerName}</strong>
                    <span className="font-mono-num">{entry.scoreA}–{entry.scoreB}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {progress.qualifying && <details>
            <summary className="ledger-link cursor-pointer">Qualifying standings</summary>
            <ol>
              {progress.qualifying.map(team => <li key={team.id}>
                <strong>{team.name}</strong><span className="font-mono-num">{team.wins}–{team.losses}</span>
              </li>)}
            </ol>
          </details>}
        </aside>
      </div>
    </main>
  );
}
