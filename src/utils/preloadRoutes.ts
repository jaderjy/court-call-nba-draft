// Memoized route & stage chunk loaders with idle and intent preloading.
// Each loader caches its in-flight/resolved Promise and clears it on rejection so transient errors can recover.

function memoizeLoader<T>(fn: () => Promise<T>): () => Promise<T> {
  let cached: Promise<T> | null = null;
  return () => {
    if (!cached) {
      cached = fn().catch((err) => {
        cached = null;
        throw err;
      });
    }
    return cached;
  };
}

export const loadLobby = memoizeLoader(() =>
  import('../components/LobbyScreen').then((m) => ({ default: m.LobbyScreen }))
);
export const loadAuctionStage = memoizeLoader(() =>
  import('../components/AuctionStage').then((m) => ({ default: m.AuctionStage }))
);
export const loadRosterBoard = memoizeLoader(() =>
  import('../components/RosterBoard').then((m) => ({ default: m.RosterBoard }))
);
export const loadRevealCeremony = memoizeLoader(() =>
  import('../components/RevealCeremony').then((m) => ({ default: m.RevealCeremony }))
);
export const loadPrepScreen = memoizeLoader(() =>
  import('../components/PrepScreen').then((m) => ({ default: m.PrepScreen }))
);
export const loadShowdown = memoizeLoader(() =>
  import('../components/ShowdownScreen').then((m) => ({ default: m.ShowdownScreen }))
);
export const loadLiveShowdown = memoizeLoader(() =>
  import('../components/LiveShowdown').then((m) => ({ default: m.LiveShowdown }))
);
export const loadDeepCutDuel = memoizeLoader(() =>
  import('../components/DeepCutDuelStage').then((m) => ({ default: m.DeepCutDuelStage }))
);
export const loadFinal24 = memoizeLoader(() =>
  import('../components/final24/Final24Route').then((m) => ({ default: m.Final24Route }))
);
export const loadDailyCap = memoizeLoader(() =>
  import('../components/DailyCapGame').then((m) => ({ default: m.DailyCapGame }))
);
export const loadMatchRecap = memoizeLoader(() =>
  import('../components/MatchRecapPage').then((m) => ({ default: m.MatchRecapPage }))
);
export const loadGuidePages = memoizeLoader(() =>
  import('../components/GuidePages')
);
export const loadRankings = memoizeLoader(() =>
  import('../components/RankingsScreen').then((m) => ({ default: m.RankingsScreen }))
);
export const loadAuthPages = memoizeLoader(() =>
  import('../components/AuthPages')
);
export const loadAccountSettings = memoizeLoader(() =>
  import('../components/AccountSettingsPage').then((m) => ({ default: m.AccountSettingsPage }))
);
export const loadGmProfile = memoizeLoader(() =>
  import('../components/GmProfilePage').then((m) => ({ default: m.GmProfilePage }))
);
export const loadComparePage = memoizeLoader(() =>
  import('../components/ComparePage').then((m) => ({ default: m.ComparePage }))
);
export const loadChallengePage = memoizeLoader(() =>
  import('../components/ChallengePage').then((m) => ({ default: m.ChallengePage }))
);
export const loadCrewPage = memoizeLoader(() =>
  import('../components/CrewPage').then((m) => ({ default: m.CrewPage }))
);

export function canIdlePreload(): boolean {
  if (typeof window === 'undefined') return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return conn?.saveData !== true;
}

export function scheduleIdlePreload(task: () => void, delayMs = 1500): () => void {
  if (!canIdlePreload()) return () => {};
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  let idleId: number | null = null;
  let cancelled = false;
  const timerId = window.setTimeout(() => {
    if (cancelled) return;
    if (typeof win.requestIdleCallback === 'function') {
      idleId = win.requestIdleCallback(task, { timeout: 2000 });
    } else {
      task();
    }
  }, delayMs);
  return () => {
    cancelled = true;
    window.clearTimeout(timerId);
    if (idleId !== null) win.cancelIdleCallback?.(idleId);
  };
}

export function preloadHomeIdle(): void {
  void loadDailyCap().catch(() => {});
  void loadLobby().catch(() => {});
}

export function preloadDraftStart(mode?: string): void {
  if (mode === 'deep-cut-duel') {
    void loadDeepCutDuel().catch(() => {});
  } else {
    void loadAuctionStage().catch(() => {});
    void loadRosterBoard().catch(() => {});
  }
}

export function preloadPostDraft(): void {
  void loadRevealCeremony().catch(() => {});
  void loadPrepScreen().catch(() => {});
}

export function preloadShowdown(): void {
  void loadLiveShowdown().catch(() => {});
  void loadShowdown().catch(() => {});
}
