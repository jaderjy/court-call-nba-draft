// "Beat My Draft" challenges: snapshot a finished draft, then replay its board for a friend.
import { PLAYERS, getPoolPlayers, shuffle } from '../shared/players.js';

const SNAPSHOT_VERSION = 1;
export const CHALLENGE_ID_RE = /^[a-zA-Z0-9]{10}$/;

// Random choices made during a draft. Replaying them gives the friend the same lots, wheel spins and cap board.
export function createBoardLog(deck) {
  return { deck: deck.map((player) => player.id), hostLots: [], packages: {}, spins: [], capTiers: null };
}

export const capTierIds = (tiers) => tiers.map((tier) => ({ ...tier, players: tier.players.map(({ id, capCost, boardPos }) => ({ id, capCost, boardPos })) }));

// Spins follow the recorded order. A spin with no eligible players left for this drafter falls back to random.
export function pickBoardSpin(room, options, keyOf) {
  const log = room.boardLog;
  const wanted = room.challenge?.board?.spins?.[log?.spins.length ?? 0];
  const chosen = options.find((option) => keyOf(option) === wanted) || options[Math.floor(Math.random() * options.length)];
  if (log && chosen) log.spins.push(keyOf(chosen));
  return chosen;
}

function playerLookup(poolPlayers) {
  const byId = new Map(PLAYERS.map((player) => [player.id, player]));
  for (const player of poolPlayers) byId.set(player.id, player);
  return byId;
}

// Decks are drawn from the end, so players added to the pool since the snapshot go to the front.
export function replayDeck(board, poolPlayers) {
  const byId = playerLookup(poolPlayers);
  const ordered = board.deck.map((id) => byId.get(id)).filter(Boolean);
  const known = new Set(board.deck);
  return [...shuffle(poolPlayers.filter((player) => !known.has(player.id))), ...ordered];
}

// Returns null when the board cannot be rebuilt exactly, so the caller deals a fresh one.
export function replayCapTiers(board, settings) {
  if (!board?.capTiers) return null;
  const byId = playerLookup(getPoolPlayers(settings.poolPreset, { seasonVariantsEnabled: Boolean(settings.seasonVariantsEnabled) }));
  if (!board.capTiers.every((tier) => tier.players.every((slot) => byId.has(slot.id)))) return null;
  return board.capTiers.map((tier) => ({ ...tier, players: tier.players.map((slot) => ({ ...byId.get(slot.id), ...slot })) }));
}

export function replayPackage(room, roundNumber) {
  const ids = room.challenge?.board?.packages?.[roundNumber];
  if (!ids) return null;
  const byId = playerLookup(room.poolPlayers);
  const players = ids.map((id) => byId.get(id));
  return players.every((player) => player && !room.draftedIds.has(player.id)) ? players : null;
}

export function buildDraftSnapshot(room, manager) {
  const log = room.boardLog;
  const standing = room.simulation?.standings?.find((team) => team.id === manager.id);
  if (!log || room.settings.mode === 'deep-cut-duel' || !manager.roster.length || manager.roster.some((slot) => !slot.pick)) return null;
  const hostLots = new Set(log.hostLots);
  return {
    version: SNAPSHOT_VERSION,
    // A friend plays solo against CPUs: no crew standings and no human auctioneer. Every challenge is a best of 7.
    settings: { ...room.settings, leagueCode: '', hostMode: 'auto', seriesLength: 7 },
    drafters: room.challenge?.drafters ?? room.managers.filter((seat) => !seat.isHostOnly).length,
    team: {
      roster: structuredClone(manager.roster),
      closingSlots: [...manager.closingSlots],
      gameplan: manager.gameplan,
      roles: manager.roles,
      budget: manager.budget,
    },
    result: {
      champion: room.simulation?.championId === manager.id,
      wins: standing?.wins ?? 0,
      losses: standing?.losses ?? 0,
    },
    board: {
      deck: [...log.deck.filter((id) => !hostLots.has(id)), ...[...log.hostLots].reverse()],
      packages: log.packages,
      spins: log.spins,
      capTiers: log.capTiers,
    },
  };
}

// The public view. The squad stays out until the viewer has played or owns the draft.
export function publicChallengeView(record, { isSender = false, myResult = null } = {}) {
  const { settings, drafters, team, result } = record.payload;
  const unlocked = isSender || Boolean(myResult);
  return {
    id: record.id,
    createdAt: record.createdAt,
    senderName: record.ownerName,
    senderResult: result,
    format: {
      mode: settings.mode,
      rosterSize: settings.rosterSize,
      startingBudget: settings.startingBudget,
      poolPreset: settings.poolPreset,
      seriesLength: settings.seriesLength,
      shotClockSeconds: settings.shotClockSeconds,
      pureBallKnowledge: Boolean(settings.pureBallKnowledge),
    },
    drafters,
    isSender,
    unlocked,
    // A match page shows both lineups, so its link unlocks with the picks.
    myResult,
    tally: record.tally,
    results: unlocked ? record.results : record.results.map(({ matchId: _matchId, ...row }) => row),
    squad: unlocked ? team.roster.map((slot) => ({
      slotType: slot.slotType,
      isBench: Boolean(slot.isBench),
      pricePaid: slot.pick.pricePaid,
      player: {
        id: slot.pick.player.id,
        name: slot.pick.player.name,
        team: slot.pick.player.team,
        teamColor: slot.pick.player.teamColor,
        secondaryColor: slot.pick.player.secondaryColor,
        jersey: slot.pick.player.jersey,
      },
    })) : null,
  };
}
