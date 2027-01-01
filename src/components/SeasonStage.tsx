import { useEffect, useState } from 'react';
import { Check, FastForward, Play } from 'lucide-react';
import { RoomState, SeasonPlayback, ShowdownCursor, ShowdownPlayback } from '../types';
import { GAME_END_PLAY_IDX } from '../../shared/spoilerCursor.js';
import { PlayerAvatar } from './PlayerCard';
import { GameDayScene } from './Scenes';

const STEPS = [
  { id: 'season', label: 'Regular season' },
  { id: 'finals', label: 'Finals' },
  { id: 'champion', label: 'Champion' },
] as const;

export function SeasonSteps({ current }: { current: (typeof STEPS)[number]['id'] }) {
  const at = STEPS.findIndex((s) => s.id === current);
  return (
    <ol className="season-steps" aria-label="Where you are in the tournament">
      {STEPS.map((step, i) => (
        <li key={step.id} data-state={i < at ? 'done' : i === at ? 'now' : 'next'} aria-current={i === at ? 'step' : undefined}>
          <span>{i < at ? <Check size={12} aria-label="Done" /> : i + 1}</span>
          {step.label}
        </li>
      ))}
    </ol>
  );
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

export function SeasonStage({
  room,
  progress,
  season,
  onContinue,
  onCursorChange,
}: {
  room: RoomState;
  progress: ShowdownPlayback;
  season: SeasonPlayback;
  onContinue: () => void;
  onCursorChange?: (cursor: ShowdownCursor) => void;
}) {
  const shown = season.games.filter((g) => g.winnerId).length;
  const [seconds, setSeconds] = useState(() => Math.ceil(progress.timeLeft / 1000));

  useEffect(() => {
    onCursorChange?.({
      matchId: progress.matchId ?? null,
      stage: 'regular',
      gameIdx: Math.max(0, shown - 1),
      playIdx: shown > 0 ? GAME_END_PLAY_IDX : 0,
    });
  }, [onCursorChange, progress.matchId, shown]);

  useEffect(() => {
    const deadline = performance.now() + progress.timeLeft;
    setSeconds(Math.ceil(progress.timeLeft / 1000));
    if (progress.timeLeft <= 0) return;
    const timer = window.setInterval(() => setSeconds(Math.max(0, Math.ceil((deadline - performance.now()) / 1000))), 250);
    return () => window.clearInterval(timer);
  }, [progress.timeLeft, progress.stage]);

  const { over } = season;
  const me = room.playStyle === 'online' ? room.managers.find((m) => m.isYou && !m.isBot && !m.isHostOnly) : undefined;
  const myRank = me ? season.standings.findIndex((t) => t.id === me.id) : -1;
  const waiting = season.voters.filter((v) => season.waitingOn.includes(v.id));
  const headline = !over
    ? `Game ${Math.min(shown + 1, season.games.length)} of ${season.games.length}. The top two teams make the Finals.`
    : myRank === -1
    ? 'The top two teams move on to the Finals.'
    : myRank < 2
    ? `You finished ${ORDINALS[myRank]}. You’re in the Finals.`
    : `You finished ${ORDINALS[myRank]} and missed the Finals. Stay and watch who wins it.`;

  return (
    <GameDayScene>
      <main className="season">
        <SeasonSteps current="season" />
        <header className="season-head">
          <h1>{over ? 'Regular season results' : 'Regular season'}</h1>
          <p role="status">{headline}</p>
        </header>

        {over && season.finalists && (
          <section className="season-finals" aria-label="Finals matchup">
            {season.finalists.map(({ id, leader }, i) => {
              const team = season.standings.find((t) => t.id === id);
              return (
                <div key={id} className="season-finalist" data-side={i === 0 ? 'left' : 'right'}>
                  {leader && <PlayerAvatar player={{ id: leader.playerId, ...leader }} size="md" />}
                  <div>
                    <p>#{i + 1} seed · {team?.wins}–{team?.losses}</p>
                    <h2>{team?.name}</h2>
                    {leader && (
                      <p>
                        {leader.name}, <span className="font-mono-num">{leader.pts.toFixed(1)}</span> points a game
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
            <div className="season-versus">
              <strong>Finals</strong>
              <span>{progress.bestOf > 1 ? `Best of ${progress.bestOf}` : 'One game'}</span>
            </div>
          </section>
        )}

        <div className="season-grid">
          <section className="season-card season-table" aria-label="Standings">
            <table>
              <thead>
                <tr><th>Team</th><th>W</th><th>L</th><th title="Points scored minus points allowed">+/-</th></tr>
              </thead>
              <tbody>
                {season.standings.map((team, i) => (
                  <tr key={team.id} data-in={over && i < 2} data-me={team.id === me?.id}>
                    <td><span className="font-mono-num">{i + 1}</span><b>{team.name}</b>{over && i < 2 && <em>Finals</em>}</td>
                    <td>{team.wins}</td>
                    <td>{team.losses}</td>
                    <td>{signed(team.pointDiff)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p>Teams tied on wins are split by point difference (+/-).</p>
          </section>

          <ol className="season-games" aria-label="Regular season games">
            {season.games.map((game, i) => {
              const done = Boolean(game.winnerId);
              const live = !done && i === shown;
              return (
                <li key={i} className="season-card season-game" data-state={done ? 'done' : live ? 'live' : 'next'}>
                  <p className="season-game-top">
                    <span>Game {i + 1}</span>
                    <span>{done ? (game.overtime ? 'Final, overtime' : 'Final') : live ? 'Playing now' : 'Up next'}</span>
                  </p>
                  {[
                    { id: game.teamAId, name: game.teamAName, score: game.scoreA },
                    { id: game.teamBId, name: game.teamBName, score: game.scoreB },
                  ].map((side) => (
                    <p key={side.id} className="season-side" data-won={done ? game.winnerId === side.id : undefined}>
                      <b>{side.name}</b>
                      <span className="font-mono-num">{done ? side.score : '–'}</span>
                    </p>
                  ))}
                  <p className="season-game-star">
                    {game.top ? `${game.top.name}: ${game.top.pts} pts, ${game.top.reb} reb, ${game.top.ast} ast` : '\u00A0'}
                  </p>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="prep-ready-dock season-dock">
          <p>
            {over && progress.timeLeft > 0 && <strong className="font-mono-num">{seconds}s</strong>}
            {over && waiting.length > 0 && season.voters.length > 1 && (
              <span>Waiting for {waiting.map((v) => (v.id === me?.id ? 'you' : v.name)).join(', ')}</span>
            )}
          </p>
          {season.canContinue && (
            <button
              type="button"
              className="prep-ready hd-tactile-btn"
              data-quiet={!over}
              data-ready={over && season.continueRequested}
              disabled={season.continueRequested}
              onClick={onContinue}
            >
              {over ? season.continueRequested ? <Check size={15} /> : <Play size={15} /> : <FastForward size={15} />}
              {over
                ? season.continueRequested ? 'You’re ready' : 'Continue to Finals'
                : season.continueRequested ? 'Waiting for others' : 'Skip to results'}
            </button>
          )}
        </div>
      </main>
    </GameDayScene>
  );
}
