import { useState } from 'react';
import { Trophy } from 'lucide-react';
import { dynastyIdentity } from '../../../shared/dynastyLineup.js';
import { capForRound } from '../../../shared/dynastyV3Catalog.js';
import { normalizeSeasonLabel } from '../../utils/teamCode';
import { PlayerAvatar } from '../PlayerCard';
import { DynastyScout } from './DynastyDraftBoard';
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
  const [replaceSys, setReplaceSys] = useState('');
  const [keysTarget, setKeysTarget] = useState('');
  const [pendingCardId, setPendingCardId] = useState<string | null>(null);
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
  const rule = attempt.rankedBoard?.rule;
  const prevCap = rule ? capForRound(attempt.round, rule) : null;
  const maxCap = rule ? capForRound(20, rule) : null;
  const capPhrase = prevCap !== null && attempt.cap <= prevCap
    ? maxCap !== null && attempt.cap >= maxCap
      ? `Cap at $${attempt.cap} max`
      : rule?.id === 'R19'
        ? `Cap holds at $${attempt.cap} · Run It Back`
        : `Cap holds at $${attempt.cap}`
    : `Cap now $${attempt.cap}`;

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

        <GameChipStrip
          games={lastRound.games}
          selectedGame={selectedGame}
          onSelect={setSelectedGame}
          oppName={defeatedOppName}
        />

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

        <div className="dv-recap-actions">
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

  function getCardImpact(card: Choice): { destructive: boolean; needsConfirm: boolean; summary: string; actionLabel: string } {
    const isKeys = card.id === 'hand-him-the-keys';
    const isCoach = card.kind === 'coach';
    const isIronman = card.id === 'thibs-ironman';
    const replacingCoach = isCoach && Boolean(attempt.coach);
    const replacingSystem = card.kind === 'scheme' && systems.length >= 2 && !systems.some((s) => s.id === card.id);
    const removingSixth = isIronman && Boolean(sixth);
    const replacedSysObj = replacingSystem ? systems.find((s) => s.id === replaceSys) : null;
    const keysPlayer = isKeys && keysTarget ? starters.find((s) => s.id === keysTarget) : null;

    const notes: string[] = [];
    if (replacingCoach && attempt.coach) {
      notes.push(`Replaces Head Coach ${attempt.coach.name}.`);
    }
    if (replacingSystem) {
      notes.push(`Replaces held System: ${replacedSysObj ? replacedSysObj.name : '(choose above)'}.`);
    }
    if (removingSixth && sixth) {
      notes.push(`Removes 6th Man ${sixth.name} (+$${sixth.capCost} freed → $${openCash + sixth.capCost} open) and locks the bench.`);
    }
    if (isKeys && keysPlayer) {
      notes.push(`Locks ${keysPlayer.name} as #1 option for the next series.`);
    }

    const actionLabel = isKeys
      ? (keysPlayer ? `Give Keys to ${keysPlayer.name.split(' ').at(-1)}` : 'Choose a player first')
      : isCoach
        ? (attempt.coach ? `Replace ${attempt.coach.name} with ${card.name}` : `Hire ${card.name}`)
        : replacingSystem
          ? `Swap in ${card.name}`
          : `Add ${card.name}`;

    const destructive = replacingCoach || replacingSystem || removingSixth;
    const needsConfirm = destructive || isKeys;
    return { destructive, needsConfirm, summary: notes.join(' '), actionLabel };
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
            oppName={defeatedOppName}
          />
        </details>
      )}

      {lastRound?.evolved && (
        <div className="dv-evolved-banner">
          <span className="dv-meta">Keys paid off</span>
          <strong>{lastRound.evolved.name} jumped to his prime: {lastRound.evolved.from} → {lastRound.evolved.to}</strong>
          <small>Kept at his ${lastRound.evolved.cost} contract.</small>
        </div>
      )}

      <div className="dv-locker-head">
        <div>
          <p className="dv-meta dv-accent">Locker Room · {capPhrase}</p>
          <h2 data-phase-heading tabIndex={-1}>
            {isChampion ? 'Prep for Title Defense #1' : `Prep for ${locker.boss.stage || `Round ${locker.nextRound}`}`}
          </h2>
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
          <strong>{systems.length ? systems.map((s) => s.name).join(' · ') : 'None yet'}</strong>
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
            {starters.map((p) => {
              const cont = attempt.continuity?.[dynastyIdentity(p)] || 0;
              return (
                <li key={p.id} className="dv-locker-player">
                  <PlayerAvatar player={p} size="xs" />
                  <div>
                    <span className="dv-locker-pos">{p.slot || p.boardPos || p.primaryPos || '—'}</span>
                    <strong>{p.name}</strong>
                    <small>{normalizeSeasonLabel(p.seasonLabel)} · ${p.capCost}{cont > 0 ? ` · Cont +${cont}` : ''}</small>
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
                  <small>{normalizeSeasonLabel(sixth.seasonLabel)} · ${sixth.capCost}</small>
                </div>
              </li>
            )}
          </ul>
        </div>
      )}

      {/* Opponent shown before recruitment choices (#30) */}
      <DynastyScout boss={locker.boss} preview={attempt.bracketPreview} expanded />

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

      {!isChampion && !locker.cardPicked && (
        <div className="dv-locker-step">
          <h3>Pick 1 Coach or System card</h3>
          {systems.length >= 2 && (
            <label className="dv-select">
              Replace if full:
              <select
                value={replaceSys}
                onChange={(e) => {
                  setReplaceSys(e.target.value);
                  setPendingCardId(null);
                }}
              >
                <option value="">Choose held System</option>
                {systems.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
          )}
          <div className="dv-choice-grid">
            {locker.cardOffers.map((card) => {
              const isKeys = card.id === 'hand-him-the-keys';
              const needsReplace = card.kind === 'scheme' && systems.length >= 2 && !systems.some((s) => s.id === card.id) && !replaceSys;
              const impact = getCardImpact(card);
              const isConfirming = pendingCardId === card.id;
              return (
                <div key={card.id} className="dv-mod-card" data-kind={card.kind} data-confirming={isConfirming || undefined}>
                  <span className="dv-meta">{card.kind === 'coach' ? 'Head Coach' : isKeys ? 'Rare Gamble' : 'System'}</span>
                  <strong>{card.name}</strong>
                  <p>{card.desc || card.tagline}</p>
                  {impact.summary && <p className="dv-impact-note">{impact.summary}</p>}
                  {isKeys && locker.eligibleKeysIds.length > 0 && (
                    <label className="dv-keys-select">
                      Target:
                      <select
                        value={keysTarget}
                        onChange={(e) => {
                          setKeysTarget(e.target.value);
                          setPendingCardId(null);
                        }}
                      >
                        <option value="">Choose a player…</option>
                        {locker.eligibleKeysIds.map((id) => {
                          const p = attempt.activeStarters?.find((s) => s.id === id);
                          return <option key={id} value={id}>{p ? `${p.name} (${normalizeSeasonLabel(p.seasonLabel)})` : id}</option>;
                        })}
                      </select>
                    </label>
                  )}
                  {isConfirming ? (
                    <div className="dv-confirm-pair">
                      <button
                        type="button"
                        className="dv-primary"
                        disabled={busy || needsReplace || (isKeys && !keysTarget)}
                        onClick={() => {
                          setPendingCardId(null);
                          onAction({
                            type: 'locker-pick',
                            cardId: card.id,
                            replaceSystemId: replaceSys || undefined,
                            keysPlayerId: isKeys ? keysTarget : undefined,
                          });
                        }}
                      >
                        Confirm {card.name}
                      </button>
                      <button
                        type="button"
                        className="dv-secondary"
                        disabled={busy}
                        onClick={() => setPendingCardId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={isKeys ? 'dv-primary' : 'dv-secondary'}
                      disabled={busy || needsReplace || (isKeys && !keysTarget)}
                      onClick={() => {
                        if (impact.needsConfirm) {
                          setPendingCardId(card.id);
                          return;
                        }
                        onAction({
                          type: 'locker-pick',
                          cardId: card.id,
                          replaceSystemId: replaceSys || undefined,
                          keysPlayerId: isKeys ? keysTarget : undefined,
                        });
                      }}
                    >
                      {impact.actionLabel}
                    </button>
                  )}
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
            {locker.freeAgents.map((p) => (
              <button
                key={p.id}
                type="button"
                className="dv-market-player"
                aria-label={`${p.name}, ${p.seasonLabel || p.team || 'All-Time'}, $${p.capCost} fee`}
                disabled={busy}
                onClick={() => onAction({ type: 'locker-pick', faId: p.id })}
              >
                <PlayerAvatar player={p} size="sm" />
                <div className="dv-market-copy">
                  <strong>{p.name}</strong>
                  <small>{normalizeSeasonLabel(p.seasonLabel)}</small>
                </div>
                <span className="dv-price dv-market-fee">${p.capCost}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
