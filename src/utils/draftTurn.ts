import { ManagerState, RoomState } from '../types';

/**
 * Whose bid the open auction is waiting on. `isYours` is true for the online viewer's own turn,
 * and on a shared screen only when there is a single human playing against CPUs.
 */
export function getAuctionTurn(room: RoomState): { managerId: string; name: string; isYours: boolean } | null {
  const auction = room.auction;
  if (!auction || auction.status !== 'open' || !auction.activeTurnManagerId) return null;
  const managerId = auction.activeTurnManagerId;
  const mgr = room.managers.find((m) => m.id === managerId);
  const humans = room.managers.filter((m) => !m.isBot && !m.isHostOnly);
  const isYours = Boolean(
    mgr && !mgr.isBot && (room.playStyle === 'online' ? mgr.isYou : humans.length === 1)
  );
  return { managerId, name: auction.activeTurnManagerName || mgr?.name || 'Opponent', isYours };
}

/** An opponent who is neither on the clock nor the viewer, so their card can recede. */
export function isWaitingOpponent(room: RoomState, manager: ManagerState): boolean {
  const turn = getAuctionTurn(room);
  if (!turn || turn.managerId === manager.id) return false;
  if (room.playStyle === 'online') return !manager.isYou;
  const humans = room.managers.filter((m) => !m.isBot && !m.isHostOnly);
  return manager.isBot || humans.length > 1;
}
