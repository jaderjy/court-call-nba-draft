import { useState } from 'react';
import { Trophy } from 'lucide-react';
import { dynastyIdentity } from '../../../shared/dynastyLineup.js';
import { PlayerAvatar } from '../PlayerCard';
import { DynastyScout } from './DynastyDraftBoard';
import type { Attempt, BoxRow, Game, Round } from './types';

function SeriesCompactBox({ rows, label }: { rows: BoxRow[]; label: string }) {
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

function summarizeSeries(round: Round) {
  const games = round.games || [];
  const totals = new Map<string, { name: string; gp: number; pts: number; reb: number; ast: number }>();
  const factors = { paint: 0, three: 0, tov: 0, glass: 0 };
  for (const g of games) {
    if (g.channels) {
      factors.paint += g.channels.paint || 0;
      factors.three += g.channels.three || 0;
      factors.tov += g.channels.tov || 0;
      factors.glass += g.channels.glass || 0;
    }
    for (const r of g.yourBox || []) {
      const prev = totals.get(r.playerId) || { name: r.name, gp: 0, pts: 0, reb: 0, ast: 0 };
      prev.gp += 1; prev.pts += r.pts; prev.reb += r.reb; prev.ast += r.ast;
      totals.set(r.playerId, prev);
    }
  }
  const leaders = [...totals.values()]
    .map(l => ({
      name: l.name,
      ppg: l.pts / Math.max(1, l.gp),
      rpg: l.reb / Math.max(1, l.gp),
      apg: l.ast / Math.max(1, l.gp),
    }))
    .sort((a, b) => b.ppg - a.ppg)
    .slice(0, 2);
  return { leaders, factors };
}

function GameChipStrip({ games, selectedGame, onSelect, oppLabel }: {
  games: Game[];
  selectedGame: number | null;
  onSelect: (gameNum: number | null) => void;
  oppLabel: string;
}) {
  const active = games.find(g => g.game === selectedGame) || null;
  return (
    <div className="dv-recap-games">
      <div className="dv-game-chips" role="group" aria-label="Game scores">
        {games.map(g => (
          <button
            key={g.game}
            type="button"
            className="dv-game-chip"
            data-won={g.userWon}
            aria-pressed={selectedGame === g.game}
            onClick={() => onSelect(selectedGame === g.game ? null : g.game)}
          >
            <span className="dv-meta">G{g.game}{g.overtime ? ' · OT' : ''}</span>
            <strong>{g.scoreFor}–{g.scoreAgainst}</strong>
            <em className="dv-chip-wl">{g.userWon ? 'W' : 'L'}</em>
          </button>
        ))}
      </div>
      {active && (
        <div className="dv-recap-box-open">
          <h4>Game {active.game} · {active.scoreFor}–{active.scoreAgainst} ({active.userWon ? 'W' : 'L'})</h4>
          {active.yourBox && <SeriesCompactBox rows={active.yourBox} label="Your team" />}
          {active.theirBox && <SeriesCompactBox rows={active.theirBox} label={oppLabel} />}
        </div>
      )}
    </div>
  );
}

export function DynastyLockerRoom({ attempt, busy, onAction }: {
  attempt: Attempt;
  busy: boolean;
  onAction: (fields: Record<string, unknown>) => void;
}) {
  const locker = attempt.locker;
  const [replaceSys, setReplaceSys] = useState('');
  const [keysTarget, setKeysTarget] = useState(locker?.eligibleKeysIds?.[0] || '');
  const [dismissedKey, setDismissedKey] = useState('');
  const [selectedGame, setSelectedGame] = useState<number | null>(null);
  if (!locker) return null;

  const isChampion = attempt.status === 'champion';
  const systems = attempt.systems || [];
  const lastRound = attempt.roundResults.at(-1);
  const recapKey = `${attempt.seed}:${attempt.round}`;
  const hasRoundWin = Boolean(lastRound?.won && lastRound.round === attempt.round);
  const showRecap = hasRoundWin && !locker.cardPicked && !locker.faPicked && (isChampion || dismissedKey !== recapKey);

  const starters = attempt.activeStarters || [];
  const sixth = attempt.sixthMan || null;
  const spend = starters.reduce((s, p) => s + p.capCost, 0) + (sixth ? sixth.capCost : 0);
  const openCash = Math.max(0, attempt.cap - spend);

  if (showRecap && lastRound) {
    const { leaders, factors } = summarizeSeries(lastRound);
    const eyebrow = isChampion
      ? 'Act I Complete · Ring #1'
      : attempt.rings > 1
        ? `Ring #${attempt.rings} Defended · Cap now $${attempt.cap}`
        : `Series Won · Cap now $${attempt.cap}`;
    return (
      <section className="dv-win-recap" aria-label="Series win recap">
        <div className="dv-win-recap-head">
          {(isChampion || attempt.round >= 4) && <Trophy size={28} aria-hidden="true" />}
          <div>
            <p className="dv-meta dv-accent">{eyebrow}</p>
            <h2>{lastRound.stage} Won · {lastRound.wins}–{lastRound.losses}</h2>
            {isChampion && <p>Defend your title against sharper Act II adaptations, or bank your ring now.</p>}
          </div>
        </div>

        {lastRound.evolved && (
          <div className="dv-evolved-banner">
            <span className="dv-meta">Keys paid off</span>
            <strong>{lastRound.evolved.name} evolved: {lastRound.evolved.from} → {lastRound.evolved.to}</strong>
            <small>Kept at original ${lastRound.evolved.cost} contract.</small>
          </div>
        )}

        <GameChipStrip
          games={lastRound.games}
          selectedGame={selectedGame}
          onSelect={setSelectedGame}
          oppLabel={lastRound.stage || 'Opponent'}
        />

        <div className="dv-recap-meta-row">
          {leaders.length > 0 && (
            <div className="dv-recap-leaders">
              <span className="dv-meta">Series Leaders</span>
              {leaders.map(l => (
                <div key={l.name} className="dv-leader-line">
                  <strong>{l.name}</strong>
                  <span>{l.ppg.toFixed(1)} PPG · {l.rpg.toFixed(1)} RPG · {l.apg.toFixed(1)} APG</span>
                </div>
              ))}
            </div>
          )}
          <div className="dv-recap-factors">
            <span className="dv-meta">Series Net Margin</span>
            <div className="dv-factor-pills">
              {[
                ['Paint', factors.paint],
                ['3PT', factors.three],
                ['TOV', factors.tov],
                ['Glass', factors.glass],
              ].map(([k, v]) => {
                const n = Number(v);
                return (
                  <span key={k as string} className="dv-factor-pill" data-pos={n >= 0}>
                    {k} {n >= 0 ? `+${Math.round(n)}` : Math.round(n)}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        <div className="dv-recap-actions">
          {isChampion ? (
            <>
              <button
                type="button"
                className="dv-primary"
                disabled={busy}
                onClick={() => {
                  setDismissedKey(recapKey);
                  onAction({ type: 'locker-pick', defend: true });
                }}
              >
                Defend your title →
              </button>
              <button type="button" className="dv-secondary" disabled={busy} onClick={() => onAction({ type: 'finish' })}>
                Bank Ring #1
              </button>
            </>
          ) : (
            <>
              <button type="button" className="dv-primary" onClick={() => setDismissedKey(recapKey)}>
                Continue to Locker Room →
              </button>
              {attempt.rings > 0 && (
                <button type="button" className="dv-secondary" disabled={busy} onClick={() => onAction({ type: 'finish' })}>
                  Bank {attempt.rings === 1 ? '1 ring' : `${attempt.rings} rings`}
                </button>
              )}
            </>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="dv-locker" aria-label="Locker room">
      {hasRoundWin && lastRound && (
        <details className="dv-last-recap-mini">
          <summary>
            <span>{lastRound.stage} Won {lastRound.wins}–{lastRound.losses}</span>
            <span className="dv-meta">View game scores</span>
          </summary>
          <GameChipStrip
            games={lastRound.games}
            selectedGame={selectedGame}
            onSelect={setSelectedGame}
            oppLabel={lastRound.stage || 'Opponent'}
          />
        </details>
      )}

      {lastRound?.evolved && (
        <div className="dv-evolved-banner">
          <span className="dv-meta">Keys paid off</span>
          <strong>{lastRound.evolved.name} evolved: {lastRound.evolved.from} → {lastRound.evolved.to}</strong>
          <small>Kept at original ${lastRound.evolved.cost} contract.</small>
        </div>
      )}

      <div className="dv-locker-head">
        <div>
          <p className="dv-meta dv-accent">Locker Room · Cap now ${attempt.cap}</p>
          <h2>{isChampion ? 'Prep for Title Defense #1' : `Prep for ${locker.boss.stage || `Round ${locker.nextRound}`}`}</h2>
        </div>
        {attempt.rings > 0 && !isChampion && (
          <button type="button" className="dv-secondary" disabled={busy} onClick={() => onAction({ type: 'finish' })}>
            Bank {attempt.rings === 1 ? '1 ring' : `${attempt.rings} rings`}
          </button>
        )}
      </div>

      {/* Active Coach & Systems bar */}
      <div className="dv-active-mods">
        <div>
          <span className="dv-meta">Head Coach ({attempt.coach ? '1/1' : '0/1'})</span>
          <strong>{attempt.coach ? attempt.coach.name : 'None yet'}</strong>
        </div>
        <div>
          <span className="dv-meta">Systems ({systems.length}/2)</span>
          <strong>{systems.length ? systems.map(s => s.name).join(' · ') : 'None yet'}</strong>
        </div>
      </div>

      {/* Your current lineup */}
      {starters.length > 0 && (
        <div className="dv-locker-roster" aria-label="Your current lineup">
          <div className="dv-locker-roster-head">
            <span className="dv-meta">Your lineup</span>
            <span className="dv-locker-cap">${spend} / ${attempt.cap} spent · ${openCash} open</span>
          </div>
          <ul className="dv-locker-roster-grid" data-has-sixth={Boolean(sixth)}>
            {starters.map(p => {
              const cont = attempt.continuity?.[dynastyIdentity(p)] || 0;
              return (
                <li key={p.id} className="dv-locker-player">
                  <PlayerAvatar player={p} size="xs" />
                  <div>
                    <span className="dv-locker-pos">{p.slot || p.boardPos || p.primaryPos || '—'}</span>
                    <strong>{p.name}</strong>
                    <small>{p.seasonLabel} · ${p.capCost}{cont > 0 ? ` · 🔥${cont}` : ''}</small>
                  </div>
                </li>
              );
            })}
            {sixth && (
              <li key={sixth.id} className="dv-locker-player dv-locker-sixth">
                <PlayerAvatar player={sixth} size="xs" />
                <div>
                  <span className="dv-locker-pos">6TH</span>
                  <strong>{sixth.name}</strong>
                  <small>{sixth.seasonLabel} · ${sixth.capCost}</small>
                </div>
              </li>
            )}
          </ul>
        </div>
      )}

      {!isChampion && !locker.cardPicked && (
        <div className="dv-locker-step">
          <h3>Pick 1 Coach or System card</h3>
          {systems.length >= 2 && (
            <label className="dv-select">
              Replace if full:
              <select value={replaceSys} onChange={e => setReplaceSys(e.target.value)}>
                <option value="">Choose held System</option>
                {systems.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          )}
          <div className="dv-choice-grid">
            {locker.cardOffers.map(card => {
              const isKeys = card.id === 'hand-him-the-keys';
              const needsReplace = card.kind === 'scheme' && systems.length >= 2 && !systems.some(s => s.id === card.id) && !replaceSys;
              return (
                <div key={card.id} className="dv-mod-card" data-kind={card.kind}>
                  <span className="dv-meta">{card.kind === 'coach' ? 'Head Coach' : isKeys ? 'Rare Gamble' : 'System'}</span>
                  <strong>{card.name}</strong>
                  <p>{card.desc || card.tagline}</p>
                  {isKeys && locker.eligibleKeysIds.length > 0 && (
                    <label className="dv-keys-select">
                      Target:
                      <select value={keysTarget} onChange={e => setKeysTarget(e.target.value)}>
                        {locker.eligibleKeysIds.map(id => {
                          const p = attempt.activeStarters?.find(s => s.id === id);
                          return <option key={id} value={id}>{p ? `${p.name} (${p.seasonLabel})` : id}</option>;
                        })}
                      </select>
                    </label>
                  )}
                  <button
                    type="button"
                    className={isKeys ? 'dv-primary' : 'dv-secondary'}
                    disabled={busy || needsReplace || (isKeys && !keysTarget)}
                    onClick={() => onAction({
                      type: 'locker-pick',
                      cardId: card.id,
                      replaceSystemId: replaceSys || undefined,
                      keysPlayerId: isKeys ? keysTarget : undefined,
                    })}
                  >
                    {isKeys ? 'Lock gamble' : 'Select'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {!isChampion && locker.cardPicked && !locker.faPicked && (
        <div className="dv-locker-step">
          <div className="dv-locker-subhead">
            <h3>Recruit 1 Free Agent <small>(adds to your shelf)</small></h3>
            <button type="button" className="dv-secondary" disabled={busy} onClick={() => onAction({ type: 'locker-pick', skipFa: true })}>
              Skip free agents →
            </button>
          </div>
          <div className="dv-choice-grid">
            {locker.freeAgents.map(p => (
              <button
                key={p.id}
                type="button"
                className="dv-market-player"
                disabled={busy}
                onClick={() => onAction({ type: 'locker-pick', faId: p.id })}
              >
                <PlayerAvatar player={p} size="sm" />
                <div>
                  <strong>{p.name} <span className="dv-price">${p.capCost}</span></strong>
                  <small>{p.seasonLabel}</small>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      <DynastyScout boss={locker.boss} preview={attempt.bracketPreview} expanded />
    </section>
  );
}
