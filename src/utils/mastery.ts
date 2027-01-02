import { useEffect, useState } from 'react';
import { useAuth } from './authContext';
import { useEasternDate } from './useEasternDate';

export interface MasteryItem {
  id: string;
  name: string;
  stampedOn: string | null;
}

export interface MasteryLedger {
  total: number;
  stamped: number;
  items: MasteryItem[];
}

export interface MasteryLedgerSet {
  houseRules: MasteryLedger;
  boardLayouts: MasteryLedger;
  defenses: MasteryLedger;
  strongClearWinProb: number;
  final24DraftActive?: boolean;
}

export interface Mastery {
  today: { dateKey: string; houseRuleId: string; boardLayoutId: string; defenseId: string };
  ledgers: MasteryLedgerSet;
}

/** The player's Mastery Ledgers, or null until loaded (or when unavailable). */
export function useMastery(): Mastery | null {
  const today = useEasternDate();
  const { user, loading, milestones, streak } = useAuth();
  const [mastery, setMastery] = useState<Mastery | null>(null);
  // Reload when the player signs in or out, or finishes a run
  const progressKey = `${user?.id || ''}:${milestones.length}:${streak?.totalActiveDays ?? 0}`;

  useEffect(() => {
    if (loading) return;
    const abort = new AbortController();
    fetch('/api/mastery', { credentials: 'same-origin', signal: abort.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setMastery(data?.ok ? data : null))
      .catch(() => {});
    return () => abort.abort();
  }, [today, loading, progressKey]);

  return mastery;
}
