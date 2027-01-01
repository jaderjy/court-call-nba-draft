import { useState } from 'react';
import { normalizeSeasonLabel, normalizeTeamCode } from '../../utils/teamCode';
import { PlayerAvatar } from '../PlayerCard';
import { DynastyTeamBreakdown } from './DynastyTeamBreakdown';
import { DynastyScout } from './DynastyDraftBoard';
import type { Attempt, BoxRow, Game, Round } from './types';

function Box({ rows, label }: { rows: BoxRow[]; label: string }) {
  return (
    <div className="dv-table-wrap" tabIndex={0} role="region" aria-label={label}>
      <table className="dv-box">
        <caption>{label}</caption>
        <thead><tr>{['Player', 'MIN', 'PTS', 'REB', 'AST', 'STL', 'BLK', 'FG', '3PT', 'FTM'].map((k) => <th key={k} scope="col">{k}</th>)}</tr></thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.playerId}>
              <th scope="row">{p.name}</th>
              <td>{p.min}</td><td>{p.pts}</td><td>{p.reb}</td><td>{p.ast}</td>
              <td>{p.stl}</td><td>{p.blk}</td><td>{p.fgm}–{p.fga}</td><td>{p.tpm}–{p.tpa}</td><td>{p.ftm}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Score({ game }: { game: Game }) {
  return (
    <details className="dv-game">
      <summary><span>Game {game.game}{game.overtime ? ' · OT' : ''}</span><strong>{game.scoreFor}–{game.scoreAgainst}</strong><span data-win={game.userWon}>{game.userWon ? 'W' : 'L'}</span></summary>
      {!!game.diagnostic && <p>{game.diagnostic}</p>}
      {!!game.keyPlay && <p>{game.keyPlay}</p>}
      {!!game.yourBox?.length && <Box rows={game.yourBox} label="Your five" />}
      {!!game.theirBox?.length && <Box rows={game.theirBox} label="Opponent" />}
    </details>
  );
}

function aggregateSeriesRows(games: Game[], key: 'yourBox' | 'theirBox') {
  const map = new Map<string, {
    playerId: string; name: string; gp: number; min: number; pts: number; reb: number; ast: number;
    stl: number; blk: number; tov: number; fgm: number; fga: number; tpm: number; tpa: number; fta: number;
  }>();
  for (const g of games) {
    for (const r of g[key] || []) {
      const prev = map.get(r.playerId) || {
        playerId: r.playerId, name: r.name, gp: 0, min: 0, pts: 0, reb: 0, ast: 0,
        stl: 0, blk: 0, tov: 0, fgm: 0, fga: 0, tpm: 0, tpa: 0, fta: 0,
      };
      prev.gp += 1;
      prev.min += r.min || 0;
      prev.pts += r.pts || 0;
      prev.reb += r.reb || 0;
      prev.ast += r.ast || 0;
      prev.stl += r.stl || 0;
      prev.blk += r.blk || 0;
      prev.tov += r.tov || 0;
      prev.fgm += r.fgm || 0;
      prev.fga += r.fga || 0;
      prev.tpm += r.tpm || 0;
      prev.tpa += r.tpa || 0;
      prev.fta += r.fta || 0;
      map.set(r.playerId, prev);
    }
  }
  return [...map.values()].sort((a, b) => (b.pts / Math.max(1, b.gp)) - (a.pts / Math.max(1, a.gp)));
}

const fmtPct = (m: number, a: number) => (a > 0 ? `${Math.round((m / a) * 100)}%` : '—');

export function SeriesTeamBox({ games, oppName }: { games: Game[]; oppName?: string }) {
  const [side, setSide] = useState<'yourBox' | 'theirBox'>('yourBox');
  if (!games.some((g) => (g.yourBox?.length || 0) > 0 || (g.theirBox?.length || 0) > 0)) return null;
  const oppLabel = oppName && !/^(?:First Round|Conference Semis|Conf\. Semis|Conference Finals|Conf\. Finals|NBA Finals|Title Defense)/i.test(oppName)
    ? `Opponent (${oppName})`
    : 'Opponent';
  const rows = aggregateSeriesRows(games, side);
  const plays = (r: (typeof rows)[number]) => r.fga + 0.44 * r.fta + r.tov;
  const teamPlays = rows.reduce((sum, r) => sum + plays(r), 0) || 1;
  return (
    <div className="dv-series-team-box">
      <div className="dv-series-box-head">
        <span className="dv-meta">Series Box Score (Per Game)</span>
        <div className="dv-series-box-tabs" role="group" aria-label="Team box score">
          <button type="button" aria-pressed={side === 'yourBox'} onClick={() => setSide('yourBox')}>
            Your team
          </button>
          <button type="button" aria-pressed={side === 'theirBox'} onClick={() => setSide('theirBox')}>
            {oppLabel}
          </button>
        </div>
      </div>
      <div
        className="dv-table-wrap dv-table-sticky"
        tabIndex={0}
        role="region"
        aria-label={side === 'yourBox' ? 'Your team series box score' : `${oppLabel} series box score`}
      >
        <table className="dv-box">
          <thead>
            <tr>{['Player', 'PPG', 'USG%', 'RPG', 'APG', 'FG%', '3PT%', 'MIN', 'STL', 'BLK', 'TOV'].map((k) => <th key={k} scope="col">{k}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const gp = Math.max(1, r.gp);
              return (
                <tr key={r.playerId}>
                  <th scope="row">{r.name}</th>
                  <td>{(r.pts / gp).toFixed(1)}</td>
                  <td>{Math.round((100 * plays(r)) / teamPlays)}%</td>
                  <td>{(r.reb / gp).toFixed(1)}</td>
                  <td>{(r.ast / gp).toFixed(1)}</td>
                  <td>{fmtPct(r.fgm, r.fga)}</td>
                  <td>{fmtPct(r.tpm, r.tpa)}</td>
                  <td>{(r.min / gp).toFixed(1)}</td>
                  <td>{(r.stl / gp).toFixed(1)}</td>
                  <td>{(r.blk / gp).toFixed(1)}</td>
                  <td>{(r.tov / gp).toFixed(1)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DynastyRoundStrip({
  rounds,
  details = true,
  defaultOpen,
}: {
  rounds: Round[];
  details?: boolean;
  defaultOpen?: boolean;
}) {
  const isOpen = defaultOpen ?? (typeof window === 'undefined' ? true : window.innerWidth >= 640);
  return (
    <div className="dv-round-strip" aria-label="Round results">
      {rounds.map((round, index) => (
        <details key={round.round} open={isOpen || undefined}>
          <summary><span>{round.stage || `Round ${round.round}`}</span><strong data-win={round.won}>{round.wins}–{round.losses}</strong></summary>
          {/* The latest round's breakdown already sits at the top of the results page */}
          {details && index < rounds.length - 1 && round.breakdown && <DynastyTeamBreakdown breakdown={round.breakdown} />}
          {details && <SeriesTeamBox games={round.games} />}
          {details && round.games.map((game) => <Score key={game.game} game={game} />)}
        </details>
      ))}
    </div>
  );
}

const triggerTitles: Record<string, string> = {
  ambush: 'Early ambush', pivot: 'Make an adjustment', swing: 'The swing game', counter: 'They adjusted', clutch: 'Make the clutch call',
};

export function DynastySeries({ attempt, busy, onChoice }: {
  attempt: Attempt; busy: boolean; onChoice: (fields: Record<string, unknown>) => void;
}) {
  const series = attempt.series;
  const last = series?.games.at(-1);
  if (!series) return null;
  const trigger = series.trigger || 'pivot';
  return (
    <section className="dv-series">
      <div className="dv-scorebar">
        <div><p className="dv-meta">Your five</p><strong>{series.wins}</strong></div>
        <div><p className="dv-meta">Best of {series.target * 2 - 1} · First to {series.target}</p><h2 data-phase-heading tabIndex={-1}>{attempt.boss.stage || 'Playoff Series'}</h2></div>
        <div><p className="dv-meta">Opponent</p><strong>{series.losses}</strong></div>
      </div>
      {!!series.headStart && <p className="dv-footnote">Road Underdogs started the series down one game.</p>}
      <div className="dv-series-notes">
        <h2>{triggerTitles[trigger]}</h2>
        {last && <p>Game {last.game} · {last.diagnostic || `Your five ${last.userWon ? 'won' : 'lost'} ${last.scoreFor}–${last.scoreAgainst}.`}</p>}
        {last?.fitNotes?.[0] && <p>{last.fitNotes[0].copy}</p>}
        {series.counter && <p><strong>{series.counter.name}</strong> · {series.counter.copy}</p>}
      </div>
      <div className="dv-choice-grid">
        {(attempt.options || []).map((option) => (
          <button type="button" key={option.id} disabled={busy} onClick={() => onChoice({ type: 'choose-coaching', choiceId: option.id })}>
            <strong>{option.name}</strong><span>{option.desc || option.upside}</span>
            {option.risk && <small>{option.risk}</small>}
          </button>
        ))}
      </div>
      <section className="dv-game-log" aria-label="Played games">
        {series.games.map((game) => <Score key={game.game} game={game} />)}
      </section>
      <DynastyScout boss={attempt.boss} expanded={false} />
    </section>
  );
}

export function DynastyOffseason({ attempt, busy, onChoice }: {
  attempt: Attempt; busy: boolean; onChoice: (fields: Record<string, unknown>) => void;
}) {
  const [replace, setReplace] = useState('');
  const market = attempt.offseason;
  if (!market) return null;
  const wonTitle = attempt.status === 'champion';
  return (
    <section className="dv-offseason">
      <div className="dv-section-head">
        <h2 data-phase-heading tabIndex={-1}>{wonTitle ? 'Champions' : 'Between rounds'}</h2>
        <p>{wonTitle ? 'Ring #1 is yours. Defend your title or bank the run.' : `Next up: ${market.boss.stage || 'Next round'} — scout their starting five below.`}</p>
      </div>
      <DynastyScout boss={market.boss} expanded />
      {wonTitle && <button type="button" className="dv-primary" disabled={busy} onClick={() => onChoice({ type: 'offseason-select', defend: true })}>Defend your title</button>}
      {!wonTitle && !market.perkPicked && (
        <>
          <h3>Choose a perk or scheme</h3>
          {(attempt.perks || []).length >= 4 && (
            <label className="dv-select">
              Replace a held perk
              <select value={replace} onChange={(event) => setReplace(event.target.value)}>
                <option value="">Choose a held perk</option>
                {(attempt.perks || []).map((p) => <option value={p.id} key={p.id}>{p.name || p.id}</option>)}
              </select>
            </label>
          )}
          <div className="dv-choice-grid">
            {market.perkOffers.map((p) => (
              <button
                type="button"
                disabled={busy || (p.kind !== 'scheme' && (attempt.perks || []).length >= 4 && !(attempt.perks || []).some((held) => held.id === p.id) && !replace)}
                key={p.id}
                onClick={() => onChoice({ type: 'offseason-select', perkId: p.id, replacePerkId: replace || undefined })}
              >
                <strong>{p.name || p.id} <small>Tier {p.tier === 2 ? 'II' : 'I'}</small></strong>
                <span>{p.desc}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {!wonTitle && market.perkPicked && !market.faPicked && (
        <>
          <h3>Recruit a free agent</h3>
          <div className="dv-choice-grid">
            {market.freeAgents.map((p) => (
              <button
                key={p.id}
                type="button"
                className="dv-market-player"
                aria-label={`${p.name}, ${p.seasonLabel || p.team || 'All-Time'}, $${p.capCost} fee`}
                disabled={busy}
                onClick={() => onChoice({ type: 'offseason-select', faId: p.id })}
              >
                <PlayerAvatar player={p} size="sm" />
                <div className="dv-market-copy">
                  <strong>{p.name}</strong>
                  <small>{normalizeSeasonLabel(p.seasonLabel || normalizeTeamCode(p.team))} · {p.role || p.primaryPos}</small>
                </div>
                <span className="dv-price dv-market-fee">${p.capCost}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {attempt.rings > 0 && attempt.version === 22 && (
        <button type="button" className="dv-secondary" disabled={busy} onClick={() => onChoice({ type: 'finish' })}>
          Bank {attempt.rings === 1 ? 'the ring' : `${attempt.rings} rings`}
        </button>
      )}
      <DynastyRoundStrip rounds={attempt.roundResults} />
    </section>
  );
}
