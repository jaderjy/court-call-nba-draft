import { useState } from 'react';
import { Check, Trophy } from 'lucide-react';
import { sortByCourtPosition } from '../../../shared/dynastyLineup.js';
import { capChangeNote } from '../../../shared/dynastyV3Catalog.js';
import { normalizeSeasonLabel } from '../../utils/teamCode';
import { PlayerAvatar } from '../PlayerCard';
import { DynastyMatchup } from './DynastyMatchup';
import { DynastyTeamBreakdown } from './DynastyTeamBreakdown';
import { SeriesTeamBox } from './DynastySeries';
import type { Attempt, BoxRow, Choice, Game, Round } from './types';

function SeriesCompactBox({ rows, label }: { rows: BoxRow[]; label: string }) {
  return (
    <div className="dv-table-wrap dv-table-sticky" tabIndex={0} role="region" aria-label={`${label} box score`}>
      <table className="dv-box">
        <caption>{label}</caption>
        <thead><tr>{['Player', 'MIN', 'PTS', 'REB', 'AST', 'FG', '3PT', 'TOV'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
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

function summarizeFactors(round: Round) {
  const factors = { paint: 0, three: 0, tov: 0, glass: 0 };
  for (const g of round.games || []) {
    if (g.channels) {
      factors.paint += g.channels.paint || 0;
      factors.three += g.channels.three || 0;
      factors.tov += g.channels.tov || 0;
      factors.glass += g.channels.glass || 0;
    }
  }
  return factors;
}

function GameChipStrip({ games, selectedGame, onSelect, oppName }: {
  games: Game[];
  selectedGame: number | null;
  onSelect: (gameNum: number | null) => void;
  oppName?: string;
}) {
  const active = games.find((g) => g.game === selectedGame) || null;
  const oppLabel = oppName && !/^(?:First Round|Conf\. Semis|Conf\. Finals|NBA Finals|Title Defense)/i.test(oppName)
    ? `Opponent (${oppName})`
    : 'Opponent';
  return (
    <div className="dv-recap-games">
      <div className="dv-game-chips" role="group" aria-label="Game scores">
        {games.map((g) => (
          <button
            key={g.game}
            type="button"
            className="dv-game-chip"
            data-won={g.userWon}
            aria-pressed={selectedGame === g.game}
            onClick={() => onSelect(selectedGame === g.game ? null : g.game)}
          >
            <span className="dv-meta">Game {g.game}{g.overtime ? ' · OT' : ''}</span>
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

export function DynastyLockerRoom({
  attempt,
  busy,
  moveError = '',
  recruitAnnouncement = '',
  onContinueToLocker,
  onAction,
}: {
  attempt: Attempt;
  busy: boolean;
  moveError?: string;
  recruitAnnouncement?: string;
  onContinueToLocker?: () => void;
  onAction: (fields: Record<string, unknown>) => void;
}) {
  const locker = attempt.locker;
  const [dismissedKey, setDismissedKey] = useState('');
  const [selectedGame, setSelectedGame] = useState<number | null>(null);
  if (!locker) return null;

  const isChampion = attempt.status === 'champion';
  const systems = attempt.systems || [];
  const lastRound = attempt.roundResults.at(-1);
  const recapKey = `${attempt.seed}:${attempt.round}`;
  const hasRoundWin = Boolean(lastRound?.won && lastRound.round === attempt.round);
  const showRecap = hasRoundWin && !locker.cardPicked && !locker.faPicked && (isChampion || dismissedKey !== recapKey);

  const starters = sortByCourtPosition(attempt.activeStarters || []);
  const sixth = attempt.sixthMan || null;
  const spend = starters.reduce((s, p) => s + p.capCost, 0) + (sixth ? sixth.capCost : 0);
  const openCash = Math.max(0, attempt.cap - spend);
  const overCap = spend - attempt.cap;
  const capNote = attempt.rankedBoard ? capChangeNote(locker.nextRound, attempt.rankedBoard.rule, attempt.rankedBoard.curveId).note : '';
  const capPhrase = capNote ? `Cap $${attempt.cap} · ${capNote}` : `Cap $${attempt.cap}`;

  const defeatedOppName = attempt.boss?.styleLabel || attempt.boss?.name;

  if (showRecap && lastRound) {
    const factors = summarizeFactors(lastRound);
    const eyebrow = isChampion
      ? 'Act I Complete · Ring #1'
      : attempt.rings > 1
        ? `Ring #${attempt.rings} Defended · ${capPhrase}`
        : `Series Won · ${capPhrase}`;
    return (
      <section className="dv-win-recap" aria-label="Series win recap">
        <div className="dv-win-recap-head">
          {(isChampion || attempt.round >= 4) && <Trophy size={28} aria-hidden="true" />}
          <div>
            <p className="dv-meta dv-accent">{eyebrow}</p>
            <h2 data-phase-heading tabIndex={-1}>{lastRound.stage} Won · {lastRound.wins}–{lastRound.losses}</h2>
            {isChampion && <p>Defend your title against sharper Act II adaptations, or bank your ring now.</p>}
          </div>
        </div>

        {lastRound.evolved && (
          <div className="dv-evolved-banner">
            <span className="dv-meta">Keys paid off</span>
            <strong>{lastRound.evolved.name} jumped to his prime: {lastRound.evolved.from} → {lastRound.evolved.to}</strong>
            <small>Kept at his ${lastRound.evolved.cost} contract.</small>
          </div>
        )}

        {lastRound.breakdown && <DynastyTeamBreakdown breakdown={lastRound.breakdown} />}

        <GameChipStrip
          games={lastRound.games}
          selectedGame={selectedGame}
          onSelect={setSelectedGame}
          oppName={defeatedOppName}
        />

        <details className="dv-more">
          <summary>Full box score and margins</summary>
        <SeriesTeamBox games={lastRound.games} oppName={defeatedOppName} />

        <div className="dv-recap-factors">
          <span className="dv-meta">Series Margin (Actual vs Estimated)</span>
          <div className="dv-factor-pills">
            {[
              ['Paint points', factors.paint],
              ['3PT points', factors.three],
              ['Turnovers (estimated)', factors.tov],
              ['Rebounding (estimated)', factors.glass],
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

        </details>

        <div className="dv-recap-actions dv-action-bar">
          {isChampion ? (
            <>
              <button
                type="button"
                className="dv-primary"
                disabled={busy}
                onClick={() => {
                  setDismissedKey(recapKey);
                  onContinueToLocker?.();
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
              <button
                type="button"
                className="dv-primary"
                onClick={() => {
                  setDismissedKey(recapKey);
                  onContinueToLocker?.();
                }}
              >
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

  const systemsFull = systems.length >= 2;

  function cardNote(card: Choice) {
    const notes: string[] = [];
    if (card.kind === 'coach' && attempt.coach) notes.push(`Replaces Head Coach ${attempt.coach.name}.`);
    if (card.id === 'thibs-ironman' && sixth) {
      notes.push(`Removes 6th Man ${sixth.name} (+$${sixth.capCost} freed → $${openCash + sixth.capCost} open) and locks the bench.`);
    }
    if (card.id === 'hand-him-the-keys') {
      notes.push('Pick his name to lock him as #1 option next series.');
      const leads = starters.filter((p) => locker!.keysLeadIds?.includes(p.id)).map((p) => p.name).join(' and ');
      if (leads) notes.push(`In his prime, ${leads} runs the offense. That can crowd touches if you already have a lead ball handler.`);
    }
    return notes.join(' ');
  }

  // One button per outcome, so every pick is a single tap with its effect in the label.
  function cardActions(card: Choice): { key: string; verb: string; label: string; fields: Record<string, unknown> }[] {
    if (card.id === 'hand-him-the-keys') {
      return starters
        .filter((p) => locker!.eligibleKeysIds.includes(p.id))
        .map((p) => ({ key: p.id, verb: 'Keys to', label: p.name, fields: { keysPlayerId: p.id } }));
    }
    if (card.kind === 'scheme' && systemsFull && !systems.some((s) => s.id === card.id)) {
      return systems.map((s) => ({ key: s.id, verb: 'Swap for', label: s.name, fields: { replaceSystemId: s.id } }));
    }
    return [{ key: card.id, verb: card.kind === 'coach' ? 'Hire' : 'Add', label: card.name, fields: {} }];
  }

  return (
    <section className="dv-locker" aria-label="Locker room">
      {lastRound?.evolved && (
        <div className="dv-evolved-banner">
          <span className="dv-meta">Keys paid off</span>
          <strong>{lastRound.evolved.name} jumped to his prime: {lastRound.evolved.from} → {lastRound.evolved.to}</strong>
          <small>Kept at his ${lastRound.evolved.cost} contract.</small>
        </div>
      )}

      <div className="dv-locker-head">
        <div>
          <p className="dv-locker-next">
            Next: <strong>{locker.boss.stage || `Round ${locker.nextRound}`}</strong>{locker.boss.styleLabel ? ` vs ${locker.boss.styleLabel}` : ''}
          </p>
          <h2 data-phase-heading tabIndex={-1}>
            {isChampion ? 'Prep for Title Defense #1' : 'Pick 1 card, then 1 free agent'}
          </h2>
        </div>
        <p className="dv-locker-cash"><strong>{overCap > 0 ? `$${overCap} over the cap after raises` : `$${openCash} to spend`}</strong> Cap ${attempt.cap}{capNote ? ` · ${capNote}` : ''}</p>
        {(attempt.coach || systems.length > 0) && (
          <p className="dv-held">You hold: <strong>{[attempt.coach?.name, ...systems.map((s) => s.name)].filter(Boolean).join(' · ')}</strong></p>
        )}
        {attempt.rings > 0 && !isChampion && (
          <button type="button" className="dv-secondary" disabled={busy} onClick={() => onAction({ type: 'finish' })}>
            Bank {attempt.rings === 1 ? '1 ring' : `${attempt.rings} rings`}
          </button>
        )}
      </div>

      {recruitAnnouncement && (
        <p className="dv-recruit-notice" role="status" aria-live="polite">
          {recruitAnnouncement}
        </p>
      )}

      {moveError && (
        <p className="dv-inline-alert" role="alert" aria-live="polite">
          {moveError}
        </p>
      )}

      {!isChampion && (
        <div className="dv-locker-picks" data-step={locker.cardPicked ? 'agent' : 'card'}>
          <div className="dv-locker-step" data-kind="card">
            <h3><b>1</b> {locker.cardPicked ? 'Card picked' : 'Pick 1 Coach or System card'}</h3>
            <p className="dv-step-why">Lasts the rest of your run.</p>
            {locker.cardPicked ? (
              <p className="dv-step-done"><Check size={16} aria-hidden="true" /> Now pick or skip a free agent.</p>
            ) : (
              <div className="dv-card-list">
                {locker.cardOffers.map((card) => {
                  const note = cardNote(card);
                  const fits = locker.suggestedCard?.id === card.id ? locker.suggestedCard.reason : '';
                  return (
                    <div key={card.id} className="dv-mod-card" data-kind={card.kind} data-fits={Boolean(fits)}>
                      {fits && <p className="dv-fits"><strong>Good pick</strong> {fits}</p>}
                      <span className="dv-meta">
                        {card.kind === 'coach' ? 'Head Coach' : card.id === 'hand-him-the-keys' ? 'Rare Gamble' : 'System'}
                      </span>
                      <strong>{card.name}</strong>
                      <div className="dv-chip-row">
                        {(card.gains || []).map((text) => <span key={text} className="dv-stat-chip" data-tone="gain">{text}</span>)}
                        {(card.costs || []).map((text) => <span key={text} className="dv-stat-chip" data-tone="cost">{text}</span>)}
                      </div>
                      <p>{card.short || card.desc || card.tagline}</p>
                      {note && <p className="dv-impact-note">{note}</p>}
                      <div className="dv-card-actions" data-single={cardActions(card)[0]?.label === card.name}>
                        {cardActions(card).map(({ key, verb, label, fields }) => (
                          <button
                            key={key}
                            type="button"
                            className={fits ? 'dv-primary' : 'dv-secondary'}
                            disabled={busy}
                            onClick={() => onAction({ type: 'locker-pick', cardId: card.id, ...fields })}
                          >
                            {verb} <span data-repeat={label === card.name}>{label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="dv-locker-step" data-kind="agent">
            <div className="dv-locker-subhead">
              <h3><b>2</b> {locker.faPicked ? 'Free agent done' : 'Pick 1 free agent'}</h3>
              {!locker.faPicked && (
                <button type="button" className="dv-secondary" disabled={busy} onClick={() => onAction({ type: 'locker-pick', skipFa: true })}>
                  Skip
                </button>
              )}
            </div>
            <p className="dv-step-why">Joins your board. You can swap him in next.</p>
            {locker.faPicked ? (
              <p className="dv-step-done"><Check size={16} aria-hidden="true" /> Now pick a card.</p>
            ) : (
              <div className="dv-fa-list">
                {locker.freeAgents.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="dv-market-player"
                    aria-label={`${p.name}, ${p.seasonLabel || p.team || 'All-Time'}, $${p.capCost} fee`}
                    aria-description={p.need}
                    disabled={busy}
                    onClick={() => onAction({ type: 'locker-pick', faId: p.id })}
                  >
                    <PlayerAvatar player={p} size="sm" />
                    <div className="dv-market-copy">
                      <strong>{p.name}</strong>
                      {p.need && <em className="dv-need">{p.need}</em>}
                      <small>{p.boardPos || p.primaryPos} · {normalizeSeasonLabel(p.seasonLabel)}</small>
                    </div>
                    <span className="dv-price dv-market-fee">${p.capCost}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* The opponent style is named in the heading; the full matchup stays open below the picks */}
      {starters.length > 0 && <DynastyMatchup starters={starters} sixth={sixth} boss={locker.boss} />}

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
            oppName={defeatedOppName}
          />
        </details>
      )}
    </section>
  );
}
