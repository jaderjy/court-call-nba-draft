import { useState } from 'react';
import { PlayerAvatar } from '../PlayerCard';
import { DynastyScout } from './DynastyDraftBoard';
import type { Attempt, BoxRow, Game, Round } from './types';

function Box({ rows, label }: { rows: BoxRow[]; label: string }) {
  return <div className="dv-table-wrap" tabIndex={0} aria-label={label}>
    <table className="dv-box"><caption>{label}</caption>
      <thead><tr>{['Player','MIN','PTS','REB','AST','STL','BLK','FG','3PT','FTM'].map(k => <th key={k} scope="col">{k}</th>)}</tr></thead>
      <tbody>{rows.map(p => <tr key={p.playerId}><th scope="row">{p.name}</th><td>{p.min}</td><td>{p.pts}</td>
        <td>{p.reb}</td><td>{p.ast}</td><td>{p.stl}</td><td>{p.blk}</td><td>{p.fgm}–{p.fga}</td><td>{p.tpm}–{p.tpa}</td><td>{p.ftm}</td></tr>)}</tbody>
    </table>
  </div>;
}

function Score({ game }: { game: Game }) {
  return <details className="dv-game">
    <summary><span>Game {game.game}{game.overtime ? ' · OT' : ''}</span><strong>{game.scoreFor}–{game.scoreAgainst}</strong><span data-win={game.userWon}>{game.userWon ? 'W' : 'L'}</span></summary>
    {!!game.diagnostic && <p>{game.diagnostic}</p>}
    {!!game.keyPlay && <p>{game.keyPlay}</p>}
    {!!game.yourBox?.length && <Box rows={game.yourBox} label="Your five" />}
    {!!game.theirBox?.length && <Box rows={game.theirBox} label="Opposing five" />}
  </details>;
}

export function DynastyRoundStrip({ rounds, details = true }: { rounds: Round[]; details?: boolean }) {
  return <div className="dv-round-strip" aria-label="Round results">
    {rounds.map(round => <details key={round.round} open>
      <summary><span>{round.stage || round.round}</span><strong data-win={round.won}>{round.wins}–{round.losses}</strong></summary>
      {details && round.games.map(game => <Score key={game.game} game={game} />)}
    </details>)}
  </div>;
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
  return <section className="dv-series">
    <div className="dv-scorebar">
      <div><p className="dv-meta">Your five</p><strong>{series.wins}</strong></div>
      <div><p className="dv-meta">Best of {series.target * 2 - 1} · First to {series.target}</p><h2>{attempt.boss.stage || 'Playoff Series'}</h2></div>
      <div><p className="dv-meta">Opponent</p><strong>{series.losses}</strong></div>
    </div>
    {!!series.headStart && <p className="dv-footnote">Road Underdogs started the series down one game.</p>}
    <div className="dv-series-notes">
      <h2>{triggerTitles[trigger]}</h2>
      {last && <p>Game {last.game} · {last.diagnostic || `Your five ${last.userWon ? 'won' : 'lost'} ${last.scoreFor}–${last.scoreAgainst}.`}</p>}
      {last?.fitNotes?.[0] && <p>{last.fitNotes[0].copy}</p>}
      {series.counter && <p><strong>{series.counter.name}</strong> · {series.counter.copy}</p>}
    </div>
    <div className="dv-choice-grid">{(attempt.options || []).map(option => (
      <button type="button" key={option.id} disabled={busy} onClick={() => onChoice({ type: 'choose-coaching', choiceId: option.id })}>
        <strong>{option.name}</strong><span>{option.desc || option.upside}</span>
        {option.risk && <small>{option.risk}</small>}
      </button>
    ))}</div>
    <section className="dv-game-log" aria-label="Played games">
      {series.games.map(game => <Score key={game.game} game={game} />)}
    </section>
    <DynastyScout boss={attempt.boss} expanded={false} />
  </section>;
}

export function DynastyOffseason({ attempt, busy, onChoice }: {
  attempt: Attempt; busy: boolean; onChoice: (fields: Record<string, unknown>) => void;
}) {
  const [replace, setReplace] = useState('');
  const market = attempt.offseason;
  if (!market) return null;
  const wonTitle = attempt.status === 'champion';
  return <section className="dv-offseason">
    <div className="dv-section-head">
      <h2>{wonTitle ? 'Champions' : 'Between rounds'}</h2>
      <p>{wonTitle ? 'Ring #1 is yours. Defend your title or bank the run.' : `Next up: ${market.boss.stage || 'Next round'} — scout their starting five below.`}</p>
    </div>
    <DynastyScout boss={market.boss} expanded />
    {wonTitle && <button type="button" className="dv-primary" disabled={busy} onClick={() => onChoice({type: 'offseason-select', defend: true})}>Defend your title</button>}
    {!wonTitle && !market.perkPicked && <>
      <h3>Choose a perk or scheme</h3>
      {(attempt.perks || []).length >= 4 && <label className="dv-select">Replace a held perk
        <select value={replace} onChange={event => setReplace(event.target.value)}>
          <option value="">Choose a held perk</option>{(attempt.perks || []).map(p => <option value={p.id} key={p.id}>{p.name || p.id}</option>)}
        </select>
      </label>}
      <div className="dv-choice-grid">{market.perkOffers.map(p => (
        <button type="button" disabled={busy || (p.kind !== 'scheme' && (attempt.perks || []).length >= 4 && !(attempt.perks || []).some(held => held.id === p.id) && !replace)}
          key={p.id} onClick={() => onChoice({type:'offseason-select',perkId:p.id,replacePerkId:replace || undefined})}>
          <strong>{p.name || p.id} <small>Tier {p.tier === 2 ? 'II' : 'I'}</small></strong><span>{p.desc}</span>
        </button>
      ))}</div>
    </>}
    {!wonTitle && market.perkPicked && !market.faPicked && <>
      <h3>Recruit a free agent</h3>
      <div className="dv-choice-grid">{market.freeAgents.map(p => (
        <button type="button" key={p.id} className="dv-market-player" disabled={busy} onClick={() => onChoice({ type:'offseason-select',faId:p.id })}>
          <PlayerAvatar player={p} size="sm" />
          <strong>{p.name} <span className="dv-price">${p.capCost}</span></strong>
          <small>{p.seasonLabel || p.team} · {p.role || p.primaryPos}</small>
        </button>
      ))}</div>
    </>}
    {attempt.rings > 0 && attempt.version === 22 && <button type="button" className="dv-secondary" disabled={busy}
      onClick={() => onChoice({type:'finish'})}>Bank {attempt.rings === 1 ? 'the ring' : `${attempt.rings} rings`}</button>}
    <DynastyRoundStrip rounds={attempt.roundResults} />
  </section>;
}
