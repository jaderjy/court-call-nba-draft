import { useEffect, useRef, useState } from 'react';
import type { RoomState } from '../types';
import { local } from './browserStorage';
import { getAuctionTurn } from './draftTurn';

export const FIRST_DRAFT_TIPS_KEY = 'hd_first_draft_tips_v1';
type Step = 'bid' | 'money' | 'lineup' | 'done';
const STEPS: Step[] = ['bid', 'money', 'lineup', 'done'];

export type DraftTip = { text: string; skip: () => void };

function useTipStep() {
  const [step, setStep] = useState<Step>(() => {
    const saved = local.getItem(FIRST_DRAFT_TIPS_KEY) as Step | null;
    return saved && STEPS.includes(saved) ? saved : 'bid';
  });
  const save = (next: Step) => {
    local.setItem(FIRST_DRAFT_TIPS_KEY, next);
    setStep(next);
  };
  return [step, save] as const;
}

/** One tip on each of the player's first two turns to bid. A tip is finished once that turn ends. */
export function useTurnTip(room: RoomState): DraftTip | null {
  const [step, save] = useTipStep();
  const isYours = Boolean(getAuctionTurn(room)?.isYours);
  const wasYours = useRef(false);

  useEffect(() => {
    if (wasYours.current && !isYours) {
      if (step === 'bid') save('money');
      else if (step === 'money') save('lineup');
    }
    wasYours.current = isYours;
  }, [isYours]);

  if (!isYours || (step !== 'bid' && step !== 'money')) return null;
  const you = room.managers.find((m) => (room.playStyle === 'online' ? m.isYou : !m.isBot && !m.isHostOnly));
  if (!you) return null;

  let text = 'Save some cash. At $0 you only get players nobody else wants.';
  if (step === 'bid') {
    const spots = you.openSlots === 1 ? '1 spot' : `${you.openSlots} spots`;
    // In Team Spin and Draft Class the bid buys the choice, not one player.
    const prize =
      room.settings.mode === 'team-auction' || room.settings.mode === 'draft-class-auction'
        ? 'Win the bid to choose a player'
        : 'Bid to win this player';
    text = `${prize}, or pass. You have $${you.budget} for ${spots}.`;
  } else if (room.settings.budgetRule === 'reserve-one') {
    text = 'Save some cash. You always keep $1 for each empty spot.';
  }
  return { text, skip: () => save('done') };
}

/**
 * One tip the first time the player sets a lineup, finished when they close it or press Ready Up.
 * Formats without bidding turns reach this screen first, so any unfinished step counts.
 */
export function useLineupTip(canEdit: boolean, isReady: boolean): DraftTip | null {
  const [step, save] = useTipStep();

  if (step === 'done' || !canEdit || isReady) return null;
  return {
    text: 'Auto-Set picks your best lineup. Set player roles and a game plan, then press Ready Up.',
    skip: () => save('done'),
  };
}
