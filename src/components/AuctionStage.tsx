import { useState, useEffect, useRef } from 'react';
import {
  ChevronDown,
  Flame,
  Gavel,
  Hand,
  Lightbulb,
  Lock,
  Package,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  Shuffle,
  Snowflake,
  Timer,
  Trophy,
  Wallet,
} from 'lucide-react';
import { ManagerState, POOL_LABELS, RoomState } from '../types';
import { shouldIgnoreGlobalShortcut } from '../../shared/keyboardGuards.js';
import { PlayerAvatar, PlayerCard } from './PlayerCard';
import { preloadPostDraft, scheduleIdlePreload } from '../utils/preloadRoutes';

interface AuctionStageProps {
  room: RoomState;
  onBid: (managerId: string, amount: number, slotIndex?: number | null) => void;
  onForceBid: (managerId: string, targetManagerId: string, amount: number) => void;
  onRejectForce: (managerId: string) => void;
  onTogglePause: () => void;
  onPass: (managerId: string) => void;
  onAcceptFree: (managerId: string, slotIndex?: number | null) => void;
  onBonusClue: () => void;
  onNextLeftover: () => void;
  onPickTeamPlayer: (playerId: string, slotIndex?: number | null) => void;
  onUsePowerUp: (payload: { managerId: string; type: 'respin' | 'freeze'; targetManagerId?: string }) => void;
  onSubmitSalaryCap: (managerId: string, playerIds: string[]) => void;
  onPickExclusiveCap: (managerId: string, playerId: string) => void;
  onSealedBid: (managerId: string, amount: number | null, slotIndex?: number | null) => void;
  onHostPutPlayer: (payload: { playerId?: string; customName?: string; customPos?: string; customClue?: string }) => void;
  onSpinWheel: (managerId?: string) => void;
  onPickSnake: (playerId: string, slotIndex?: number | null) => void;
  onWildcard: () => void;
  onSwapSlots?: (managerId: string, idxA: number, idxB: number) => void;
}

const getForceBailoutCost = (amt: number) => ((Number(amt) || 0) <= 2 ? 1 : 2);

export function AuctionStage({
  room,
  onBid,
  onForceBid,
  onRejectForce,
  onTogglePause,
  onPass,
  onAcceptFree,
  onBonusClue,
  onNextLeftover,
  onPickTeamPlayer,
  onUsePowerUp,
  onSubmitSalaryCap,
  onPickExclusiveCap,
  onSealedBid,
  onHostPutPlayer,
  onSpinWheel,
  onPickSnake,
  onWildcard,
  onSwapSlots,
}: AuctionStageProps) {
  const [bidIntentTab, setBidIntentTab] = useState<'take' | 'force'>('take');
  const [bidAmount, setBidAmount] = useState<number>(1);
  const [showAcceptOverride, setShowAcceptOverride] = useState(false);
  const [sealedInputs, setSealedInputs] = useState<Record<string, string>>({});
  const [sealedSeat, setSealedSeat] = useState<string | null>(null);
  const [forceTargetId, setForceTargetId] = useState<string>('');
  const [capSelection, setCapSelection] = useState<Record<string, string[]>>({});
  const [localCapMgrId, setLocalCapMgrId] = useState<string>('');
  const [hostSearch, setHostSearch] = useState('');
  const [hostCustomClue, setHostCustomClue] = useState('');
  const [hostCustomName, setHostCustomName] = useState('');
  const [hostCustomPos, setHostCustomPos] = useState('SF');

  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number | null>(null);
  const [localSlotByMgr, setLocalSlotByMgr] = useState<Record<string, number | null>>({});
  const [mobileSquadOpen, setMobileSquadOpen] = useState(false);
  const [mobileSwapIdx, setMobileSwapIdx] = useState<number | null>(null);

  const auction = room.auction;
  const snake = room.snake;
  const salaryCap = room.salaryCap;
  const showRatings = room.settings.showRatings !== false;
  const showStats = room.settings.showStats !== false;
  const myManager: ManagerState | undefined =
    room.playStyle === 'online'
      ? room.managers.find((m) => m.isYou && !m.isBot && !m.isHostOnly)
      : undefined;

  // Reset per-round bid inputs when a new lot starts or room changes
  useEffect(() => scheduleIdlePreload(preloadPostDraft, 1200), []);

  useEffect(() => {
    setSealedInputs({});
    setSealedSeat(null);
    setBidIntentTab('take');
    setShowAcceptOverride(false);
    setBidAmount(1);
    setSelectedSlotIdx(null);
    setMobileSwapIdx(null);
    setLocalSlotByMgr({});
  }, [auction?.roundNumber, snake?.pickIndex, room.code]);

  // Keep bidAmount synced to at least highBid + 1 whenever the auction moves
  useEffect(() => {
    if (!auction || auction.status !== 'open') return;
    const min = Math.max(1, auction.highBid + 1);
    setBidAmount((prev) => (prev < min ? min : prev));
  }, [auction?.highBid, auction?.status, auction?.activeTurnManagerId]);

  // Reset salary cap selections on a new room/board
  const firstCapPlayerId = salaryCap?.tiers?.[0]?.players?.[0]?.id || '';
  useEffect(() => {
    setCapSelection({});
    setLocalCapMgrId('');
  }, [room.code, firstCapPlayerId]);

  // Pick a sensible default opponent for Force-on-Opponent (respecting Package Deal 2-slot rule)
  useEffect(() => {
    if (!myManager) return;
    const isPkg = Boolean(auction?.isPackageDeal);
    const opps = room.managers.filter(
      (m) => m.id !== myManager.id && !m.isHostOnly && m.openSlots >= (isPkg ? 2 : 1)
    );
    if (opps.length > 0 && !opps.some((o) => o.id === forceTargetId)) {
      setForceTargetId(opps[0].id);
    }
  }, [myManager?.id, room.managers, forceTargetId, auction?.isPackageDeal]);



  const slotMatchesPlayer = (slotType: string, player?: any | null) => {
    if (!player || player.isHidden) return 'neutral';
    if (slotType === '6TH' || slotType === 'BN' || /^BN\d+$/.test(slotType)) return 'natural';
    const elig: string[] = Array.isArray(player.eligiblePos) && player.eligiblePos.length > 0
      ? player.eligiblePos
      : [player.primaryPos];
    if (slotType === 'G') return elig.some((p) => p === 'PG' || p === 'SG') ? 'natural' : 'oop';
    if (slotType === 'F') return elig.some((p) => p === 'SF' || p === 'PF') ? 'natural' : 'oop';
    return elig.includes(slotType) ? 'natural' : 'oop';
  };

  const renderSlotPicker = (
    mgr: ManagerState | undefined,
    chosenIdx: number | null,
    onSelect: (idx: number | null) => void,
    previewPlayer?: any | null,
    compact = false
  ) => {
    if (!mgr) return null;
    const openSlots = mgr.roster.filter((s) => !s.pick);
    if (openSlots.length === 0) return null;
    const effective = chosenIdx !== null && openSlots.some((s) => s.slotIndex === chosenIdx) ? chosenIdx : null;

    return (
      <div className={`flex flex-wrap items-center gap-1 ${compact ? 'pt-0.5' : 'rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-2.5 py-2'}`}>
        <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
          Slot
        </span>
        <button
          type="button"
          onClick={() => onSelect(null)}
          className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
            effective === null
              ? 'border-[#141413] bg-[#D9480F] text-white'
              : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#52525B] hover:border-[#141413] hover:text-[#141413]'
          }`}
        >
          Auto
        </button>
        {openSlots.map((s) => {
          const fit = slotMatchesPlayer(s.slotType, previewPlayer);
          const active = effective === s.slotIndex;
          return (
            <button
              key={s.slotIndex}
              type="button"
              onClick={() => onSelect(s.slotIndex)}
              className={`rounded-md border px-2 py-0.5 font-display text-[11px] font-bold uppercase transition ${
                active
                  ? 'border-[#141413] bg-[#D9480F] text-white'
                  : fit === 'natural'
                  ? 'border-[#141413] bg-[#DCFCE7] text-[#15803D] hover:border-[#141413]'
                  : fit === 'oop'
                  ? 'border-[#141413] bg-[#FEF3C7] text-[#141413] hover:border-[#141413]'
                  : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#27272A] hover:border-[#141413]'
              }`}
              title={
                fit === 'natural'
                  ? `${s.slotType} (natural fit)`
                  : fit === 'oop'
                  ? `${s.slotType} (out of position)`
                  : `Place in ${s.slotType}`
              }
            >
              {s.slotType}
              {fit === 'oop' && room.settings.oopPenaltyEnabled && !active ? ' -3' : ''}
            </button>
          );
        })}
      </div>
    );
  };

  // Keep latest keyboard shortcut state in a ref so listeners never see stale closures
  const shortcutRef = useRef<{
    enabled: boolean;
    minBid: number;
    maxAllowed: number;
    canSubmit: boolean;
    canPass: boolean;
    submit: () => void;
    pass: () => void;
  }>({
    enabled: false,
    minBid: 1,
    maxAllowed: 1,
    canSubmit: false,
    canPass: false,
    submit: () => {},
    pass: () => {},
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (shouldIgnoreGlobalShortcut(e, { allowShift: true })) return;
      const s = shortcutRef.current;
      if (!s.enabled) return;
      if (e.key === '+' || e.key === '=' || e.key === 'ArrowUp') {
        e.preventDefault();
        setBidAmount((prev) => Math.min(s.maxAllowed, Math.max(s.minBid, prev + 1)));
      } else if (e.key === '-' || e.key === 'ArrowDown') {
        e.preventDefault();
        setBidAmount((prev) => Math.max(s.minBid, prev - 1));
      } else if ((e.key === 'p' || e.key === 'P') && s.canPass) {
        e.preventDefault();
        s.pass();
      } else if (e.key === 'Enter' && s.canSubmit) {
        e.preventDefault();
        s.submit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Reset shortcut enablement before any early returns so stale handlers never fire
  shortcutRef.current.enabled = false;
  shortcutRef.current.canSubmit = false;
  shortcutRef.current.canPass = false;

  // ===================== SALARY CAP BUILDER MODE =====================
  if (room.settings.mode === 'salary-cap' && salaryCap) {
    const humanDrafters = room.managers.filter((m) => !m.isBot && !m.isHostOnly);
    const isExclusive = Boolean(salaryCap.exclusive);
    const claimedBy = salaryCap.claimedBy || {};
    const turnMgr = isExclusive && salaryCap.currentTurn
      ? room.managers.find((m) => m.id === salaryCap.currentTurn?.managerId)
      : undefined;
    const activeMgr = isExclusive
      ? room.playStyle === 'online'
        ? myManager
        : turnMgr && !turnMgr.isBot
        ? turnMgr
        : humanDrafters[0]
      : room.playStyle === 'online'
      ? myManager
      : humanDrafters.find((m) => m.id === localCapMgrId) || humanDrafters[0];

    const isMyExclusiveTurn = Boolean(isExclusive && turnMgr && activeMgr && turnMgr.id === activeMgr.id && !turnMgr.isBot);
    const selectedIds = activeMgr ? (capSelection[activeMgr.id] || []) : [];
    const costMap = new Map<string, number>();
    salaryCap.tiers.forEach((t) => t.players.forEach((p) => costMap.set(p.id, t.cost)));
    const spent = selectedIds.reduce((sum, id) => sum + (costMap.get(id) || 0), 0);
    const need = room.settings.rosterSize;
    const exclusivePickedCount = isExclusive && activeMgr
      ? Object.values(claimedBy).filter((c) => c.managerId === activeMgr.id).length
      : 0;
    const exclusiveRemainingBudget = isExclusive && activeMgr ? activeMgr.budget : salaryCap.cap - spent;
    const exclusiveMaxAffordable = isExclusive
      ? Math.max(0, exclusiveRemainingBudget - Math.max(0, need - exclusivePickedCount - 1))
      : salaryCap.cap - spent;
    const remainingCap = isExclusive ? exclusiveRemainingBudget : salaryCap.cap - spent;
    const isLocked = Boolean(activeMgr?.hasLockedCap);

    const togglePick = (pid: string, cost: number) => {
      if (room.clockPaused) return;
      if (isExclusive) {
        if (!activeMgr || !isMyExclusiveTurn || claimedBy[pid] || cost > exclusiveMaxAffordable) return;
        onPickExclusiveCap(activeMgr.id, pid);
        return;
      }
      if (!activeMgr || isLocked) return;
      const cur = capSelection[activeMgr.id] || [];
      if (cur.includes(pid)) {
        setCapSelection((prev) => ({ ...prev, [activeMgr.id]: cur.filter((x) => x !== pid) }));
      } else if (cur.length < need && spent + cost <= salaryCap.cap) {
        setCapSelection((prev) => ({ ...prev, [activeMgr.id]: [...cur, pid] }));
      }
    };

    return (
      <div className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-4 sm:p-5 shadow-xs">
        {room.clockPaused && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border border-[#D97706]/50 bg-[#FEF3C7] px-3 py-2 font-mono-num text-xs font-bold uppercase text-[#141413]">
            <span className="flex items-center gap-1.5">
              <Pause className="h-3.5 w-3.5" /> Clock Paused by Host
            </span>
            {room.isHost && (
              <button
                type="button"
                onClick={onTogglePause}
                className="flex items-center gap-1 border border-[#141413] bg-[#141413] px-2.5 py-1 text-[10px] font-bold uppercase text-[#FDE68A]"
              >
                <Play className="h-3 w-3" /> Resume Clock
              </button>
            )}
          </div>
        )}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#141413]">
              <Wallet className="h-3.5 w-3.5" />
              {isExclusive
                ? `Exclusive Snake Salary Cap • Pick ${(salaryCap.pickIndex ?? 0) + 1}/${salaryCap.totalPicks ?? need * 2}`
                : `Salary Cap Builder • Pick ${need} Players`}
            </div>
            <h2 className="font-display text-2xl font-bold uppercase text-[#141413] sm:text-3xl">
              {isExclusive
                ? isMyExclusiveTurn
                  ? `Your Turn (${activeMgr?.name}) — Claim 1 Player`
                  : `Waiting on ${turnMgr?.name || 'Next Pick'}...`
                : `Build Under $${salaryCap.cap} Cap`}
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <div className="rounded-md border border-[#D6D3CB] bg-[#DCFCE7] px-3 py-1.5 text-center">
              <div className="font-mono-num text-xl font-semibold text-[#15803D]">${remainingCap}</div>
              <div className="text-[9px] font-bold uppercase text-[#15803D]">
                {isExclusive ? `Max $${exclusiveMaxAffordable}` : 'Left'}
              </div>
            </div>
            <div className="flex items-center gap-1 font-mono-num text-lg font-semibold text-[#141413]">
              <Timer className="h-4 w-4" /> {salaryCap.timeLeft}s
            </div>
          </div>
        </div>

        {/* Local Manager Switcher (Simultaneous mode only) */}
        {!isExclusive && room.playStyle === 'local' && humanDrafters.length > 1 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {humanDrafters.map((m) => (
              <button
                key={m.id}
                onClick={() => setLocalCapMgrId(m.id)}
                className={`rounded-md border px-3 py-1.5 text-xs font-extrabold uppercase ${
                  activeMgr?.id === m.id
                    ? 'border-[#141413] bg-[#FEF3C7] text-[#141413]'
                    : 'border-[#D6D3CB] bg-[#FFFFFF] text-[#52525B]'
                }`}
              >
                {m.name} {m.hasLockedCap ? '✓' : ''}
              </button>
            ))}
          </div>
        )}

        {/* Tier Rows (Position-Balanced PG / SG / SF / PF / C) */}
        <div className="space-y-2.5">
          <div className="hidden grid-cols-5 gap-1.5 px-2.5 sm:grid">
            {['PG', 'SG', 'SF', 'PF', 'C'].map((pos) => (
              <div
                key={pos}
                className="rounded-md bg-[#FFFFFF] py-1 text-center font-display text-xs font-bold uppercase text-[#141413]"
              >
                {pos}
              </div>
            ))}
          </div>
          {salaryCap.tiers.map((tier) => (
            <div key={tier.cost} className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-2.5">
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="rounded-md bg-[#FEF3C7] px-2 py-0.5 font-mono-num text-xs font-semibold text-[#141413]">
                  ${tier.cost} TIER
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#52525B]">{tier.label}</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                {tier.players.map((p) => {
                  const claim = isExclusive ? claimedBy[p.id] : undefined;
                  const picked = isExclusive ? Boolean(claim) : selectedIds.includes(p.id);
                  const disabled = isExclusive
                    ? Boolean(room.clockPaused) || Boolean(claim) || !isMyExclusiveTurn || tier.cost > exclusiveMaxAffordable
                    : Boolean(room.clockPaused) || isLocked || (!picked && (selectedIds.length >= need || spent + tier.cost > salaryCap.cap));
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => togglePick(p.id, tier.cost)}
                      className={`relative flex flex-col items-center rounded-md border p-2 text-center transition ${
                        claim
                          ? 'border-[#D6D3CB] bg-[#E8E6DF] opacity-60'
                        : picked
                          ? 'border-[#ff7900] bg-[#2a1f14] ring-1 ring-[#ff7900]'
                          : 'border-[#34403d] bg-[#141a1b] hover:border-[#55f5c4] hover:bg-[#1a2825]'
                      } disabled:opacity-40`}
                    >
                      {claim && (
                        <span className="absolute inset-x-1 top-1 truncate border border-[#141413] bg-[#141413] px-1 py-0.5 font-mono-num text-[8px] font-bold uppercase text-[#FDE68A]">
                          {claim.managerName}
                        </span>
                      )}
                      <PlayerAvatar player={p} size="sm" />
                      <div className="mt-1 line-clamp-1 text-[11px] font-bold text-[#141413]">{p.name}</div>
                      <div className="text-[9px] font-semibold text-[#52525B]">
                        {p.primaryPos}
                        {showRatings && p.ovr !== undefined && (
                          <>
                            {' '}• <span className="text-[#141413]">{p.ovr}</span>
                          </>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Lock In Footer (Simultaneous mode only) */}
        {!isExclusive && activeMgr && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-3">
            <div className="text-xs font-bold text-[#27272A]">
              {activeMgr.name}: <span className="text-[#141413]">{selectedIds.length}/{need}</span> selected •{' '}
              <span className="font-mono-num text-[#15803D]">${spent}/${salaryCap.cap}</span>
            </div>
            {isLocked ? (
              <span className="rounded-md bg-[#DCFCE7] px-4 py-2 text-xs font-extrabold uppercase text-[#15803D]">
                Squad Locked In ✓
              </span>
            ) : (
              <button
                disabled={Boolean(room.clockPaused) || selectedIds.length !== need || spent > salaryCap.cap}
                onClick={() => { if (!room.clockPaused) onSubmitSalaryCap(activeMgr.id, selectedIds); }}
                className="rounded-md bg-[#ff7900] px-5 py-2 text-xs font-extrabold uppercase tracking-wider text-[#070b0c] hover:bg-[#ff9a3c] disabled:opacity-40"
              >
                Lock In Squad ({selectedIds.length}/{need})
              </button>
            )}
          </div>
        )}

        <div className="mt-3 flex flex-wrap gap-1.5">
          {room.managers
            .filter((m) => !m.isHostOnly)
            .map((m) => (
              <span
                key={m.id}
                className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${
                  isExclusive
                    ? turnMgr?.id === m.id
                      ? 'border border-[#141413] bg-[#FEF3C7] text-[#141413]'
                      : 'bg-[#E8E6DF] text-[#52525B]'
                    : m.hasLockedCap
                    ? 'bg-[#DCFCE7] text-[#15803D]'
                    : 'bg-[#E8E6DF] text-[#52525B]'
                }`}
              >
                {isExclusive
                  ? `${m.name}: $${m.budget} (${Object.values(claimedBy).filter((c) => c.managerId === m.id).length}/${need})`
                  : `${m.name}: ${m.hasLockedCap ? 'Locked ✓' : 'Building...'}`}
              </span>
            ))}
        </div>
      </div>
    );
  }

  // ===================== RANDOM TEAM SNAKE MODE =====================
  if (room.settings.mode === 'random-team-snake' && snake) {
    const activeTurn = snake.currentTurn;
    const activeMgr = room.managers.find((m) => m.id === activeTurn?.managerId);
    const canAct = Boolean(activeMgr && !room.clockPaused && (room.playStyle === 'local' || activeMgr.isYou) && !activeMgr.isBot);

    return (
      <div className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 shadow-xs">
        {room.clockPaused && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border border-[#D97706]/50 bg-[#FEF3C7] px-3 py-2 font-mono-num text-xs font-semibold uppercase text-[#141413]">
            <span className="flex items-center gap-1.5">
              <Pause className="h-3.5 w-3.5" /> Clock Paused by Host
            </span>
            {room.isHost && (
              <button
                type="button"
                onClick={onTogglePause}
                className="flex items-center gap-1 border border-[#141413] bg-[#141413] px-2.5 py-1 text-[10px] font-semibold uppercase text-[#FDE68A]"
              >
                <Play className="h-3 w-3" /> Resume Clock
              </button>
            )}
          </div>
        )}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#B91C1C]">
              Random Team Snake • Pick {snake.pickIndex + 1} of {snake.totalPicks}
            </div>
            <h2 className="font-display text-3xl font-bold uppercase text-[#141413]">
              {activeTurn?.managerName}’s Turn
            </h2>
          </div>
          {activeMgr && !activeMgr.wildcardUsed && snake.status === 'awaiting-pick' && canAct && (
            <button
              disabled={Boolean(room.clockPaused)}
              onClick={() => { if (!room.clockPaused) onWildcard(); }}
              className="flex items-center gap-1.5 rounded-md border border-[#D97706]/50 bg-[#FEF3C7] px-3 py-2 text-xs font-extrabold uppercase text-[#141413] transition hover:bg-[#FDE68A] disabled:opacity-45"
            >
              <Shuffle className="h-3.5 w-3.5" /> Draw again · once per draft
            </button>
          )}
        </div>

        <div className="draw-surface flex min-h-[148px] flex-col items-center justify-center">
          {snake.spinning ? <p role="status">Drawing a team…</p> : snake.currentTeam ? (
            <>
              <h2 className="font-display text-4xl font-bold">{snake.currentTeam.name}</h2>
              <p>{snake.availablePlayers.length} {snake.availablePlayers.length === 1 ? 'player' : 'players'} available</p>
            </>
          ) : <h2 className="font-display text-4xl font-bold">Draw an NBA team</h2>}

          {snake.status === 'awaiting-spin' && (
            <button
              disabled={!canAct}
              onClick={() => { if (!room.clockPaused) onSpinWheel(activeMgr?.id); }}
              className="mt-5 flex items-center gap-2 rounded-md bg-[#D9480F] px-8 py-3.5 font-display text-xl font-bold uppercase tracking-wider text-white transition hover:bg-[#B83B0B] disabled:opacity-45"
            >
              <Shuffle className="h-5 w-5" />
              {room.clockPaused ? 'Paused by Host' : canAct ? 'Draw team' : `Waiting for ${activeTurn?.managerName}...`}
            </button>
          )}
        </div>

        {/* Team Players Grid */}
        {snake.status === 'awaiting-pick' && !snake.spinning && snake.currentTeam && (
          <div className="mt-5">
            {canAct && (
              <div className="mb-2.5">
                {renderSlotPicker(
                  room.managers.find((m) => m.id === snake.currentTurn?.managerId),
                  selectedSlotIdx,
                  setSelectedSlotIdx
                )}
              </div>
            )}
            <div className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#52525B]">
              Select a {snake.currentTeam.name} player ({snake.availablePlayers.length} available)
            </div>
            <div className="grid max-h-[360px] gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
              {snake.availablePlayers.map((p) => (
                <button
                  key={p.id}
                  disabled={!canAct}
                  onClick={() => { if (!room.clockPaused) onPickSnake(p.id, selectedSlotIdx); }}
                  className="flex items-center gap-3 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-3 text-left transition hover:border-[#141413] hover:bg-[#FEF3C7] disabled:opacity-50"
                >
                  <PlayerAvatar player={p} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-lg font-bold uppercase text-[#141413]">
                      {p.name}
                    </div>
                    <div className="text-[11px] font-semibold text-[#52525B]">
                      {(p.eligiblePos || [p.primaryPos]).join('/')}{showStats && p.stats?.ppg !== undefined ? ` • ${p.stats.ppg} PPG` : ''}
                    </div>
                  </div>
                  {showRatings && p.ovr !== undefined && (
                    <div className="font-mono-num text-lg font-semibold text-[#141413]">{p.ovr}</div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (!auction) return null;

  // ===================== CUSTOM HOST PICKER =====================
  if (auction.status === 'awaiting-host') {
    const filtered = (room.availableCatalog || []).filter(
      (c) =>
        c.name.toLowerCase().includes(hostSearch.toLowerCase()) ||
        c.team.toLowerCase().includes(hostSearch.toLowerCase())
    );
    return (
      <div className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#141413]">
              Auctioneer Console
            </div>
            <h2 className="font-display text-2xl font-bold uppercase text-[#141413]">
              {room.isCustomHostViewer ? 'Put the Next Player on the Block' : 'Waiting for Host to Announce Player...'}
            </h2>
          </div>
          {room.isCustomHostViewer && (
            <button
              disabled={Boolean(room.clockPaused)}
              onClick={() => { if (!room.clockPaused) onHostPutPlayer({ playerId: 'AUTO' }); }}
              className="rounded-md bg-[#FEF3C7] px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-[#141413] hover:bg-[#FDE68A] disabled:opacity-45"
            >
              Auto-Draw Next
            </button>
          )}
        </div>

        {room.isCustomHostViewer && (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#52525B]">
                Optional Custom Clue (for Blind Clue mode)
              </label>
              <input
                type="text"
                maxLength={140}
                value={hostCustomClue}
                onChange={(e) => setHostCustomClue(e.target.value)}
                placeholder='e.g. "ChatGPT", "2003 top 3 pick", "EuroLeague MVP"...'
                className="w-full rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-3 py-2.5 text-sm text-[#141413] placeholder:text-[#71717A] focus:border-violet-400 focus:outline-none"
              />
            </div>

            <div className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-3">
              <div className="relative mb-2">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#52525B]" />
                <input
                  type="text"
                  value={hostSearch}
                  onChange={(e) => setHostSearch(e.target.value)}
                  placeholder="Search 360+ players..."
                  className="w-full rounded-md border border-[#D6D3CB] bg-[#FFFFFF] py-2 pl-9 pr-3 text-sm text-[#141413] focus:border-[#D9480F] focus:outline-none"
                />
              </div>
              <div className="grid max-h-56 gap-1.5 overflow-y-auto sm:grid-cols-2">
                {filtered.slice(0, 24).map((item) => (
                  <button
                    key={item.id}
                    onClick={() => {
                      onHostPutPlayer({ playerId: item.id, customClue: hostCustomClue });
                      setHostCustomClue('');
                    }}
                    className="flex items-center justify-between rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-2 text-left transition hover:border-[#141413]"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-[#141413]">{item.name}</div>
                      <div className="text-[10px] text-[#52525B]">
                        {item.team} • {item.primaryPos}
                        {showRatings && item.tier ? ` • Tier ${item.tier}` : ''}
                      </div>
                    </div>
                    {showRatings && item.ovr !== undefined && (
                      <span className="font-mono-num text-sm font-bold text-[#141413]">{item.ovr}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Or type a completely custom player */}
            <div className="flex flex-wrap gap-2 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-3">
              <input
                type="text"
                placeholder="Or custom player name..."
                value={hostCustomName}
                onChange={(e) => setHostCustomName(e.target.value)}
                className="min-w-[160px] flex-1 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-2 text-sm text-[#141413]"
              />
              <select
                value={hostCustomPos}
                onChange={(e) => setHostCustomPos(e.target.value)}
                className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-2 text-sm text-[#141413]"
              >
                {['PG', 'SG', 'SF', 'PF', 'C'].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
              <button
                disabled={!hostCustomName.trim()}
                onClick={() => {
                  onHostPutPlayer({ customName: hostCustomName, customPos: hostCustomPos, customClue: hostCustomClue });
                  setHostCustomName('');
                  setHostCustomClue('');
                }}
                className="rounded-md bg-[#FEF3C7] px-4 py-2 text-xs font-extrabold uppercase text-[#141413] hover:bg-violet-400 disabled:opacity-40"
              >
                Send Custom
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ===================== AUCTION / SEALED STAGE =====================
  const pct = auction.maxTime > 0 ? Math.max(0, Math.min(100, (auction.timeLeft / auction.maxTime) * 100)) : 0;
  const activeTurnId = auction.activeTurnManagerId || null;
  const isTurnBasedOpen = auction.status === 'open' && Boolean(activeTurnId);
  const isMyTurnOnline = Boolean(myManager && (!activeTurnId || activeTurnId === myManager.id));
  const isWaitingOnline = room.playStyle === 'online' && isTurnBasedOpen && !isMyTurnOnline;
  const urgent =
    ((auction.status === 'open' && !isWaitingOnline) || auction.status === 'sealed-open') &&
    auction.timeLeft <= 3;
  const isForceActive = auction.bidIntent === 'force' && Boolean(auction.forceTargetName);
  const nextMinBid = Math.max(1, auction.highBid + 1);
  const isSealed = room.settings.mode === 'sealed-bid';
  const showBonusClue =
    auction.player?.isHidden &&
    auction.status === 'open' &&
    (auction.player.totalClues ?? 0) > (auction.player.displayClues?.length ?? 0);

  const calcMaxForce = (m: ManagerState) =>
    room.settings.budgetRule === 'reserve-one' ? Math.max(0, m.budget - m.openSlots) : m.budget;

  return (
    <div className="auction-stage relative border-y border-[#D6D3CB] bg-white p-4 sm:p-5">
      {/* Top Status + Shot Clock */}
      {room.clockPaused && (
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border border-[#D97706]/50 bg-[#FEF3C7] px-3 py-2 font-mono-num text-xs font-bold uppercase text-[#141413]">
          <span className="flex items-center gap-1.5">
            <Pause className="h-3.5 w-3.5" /> Clock Paused by Host
          </span>
          {room.isHost && (
            <button
              type="button"
              onClick={onTogglePause}
              className="flex items-center gap-1 border border-[#141413] bg-[#141413] px-2.5 py-1 text-[10px] font-bold uppercase text-[#FDE68A]"
            >
              <Play className="h-3 w-3" /> Resume Clock
            </button>
          )}
        </div>
      )}

      {auction.poolSummary && auction.poolSummary.lotsLeft > 0 && (
        <div className="mb-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 border border-[#D6D3CB] bg-[#F4F3EE] px-2.5 py-1.5 font-mono-num text-[10px] font-bold uppercase text-[#141413]">
          <span className="bg-[#141413] px-1.5 py-0.5 text-[#FDE68A]">Pool</span>
          <span>{auction.poolSummary.lotsLeft} Lots</span>
          {auction.poolSummary.starsLeft !== null && (
            <span>• {auction.poolSummary.starsLeft} Stars</span>
          )}
          <span
            className={
              auction.poolSummary.centersLeft <= 1
                ? 'border border-[#141413] bg-[#FEE2E2] px-1 text-[#B91C1C]'
                : ''
            }
          >
            • {auction.poolSummary.centersLeft} C
          </span>
          <span>• {auction.poolSummary.guardsLeft} G</span>
          <span>• {auction.poolSummary.wingsLeft} F</span>
        </div>
      )}

      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-2 py-0.5 font-mono-num text-[11px] font-bold uppercase text-[#27272A]">
            Lot #{auction.roundNumber}
          </span>
          <span
            className={`text-[11px] font-semibold uppercase tracking-wider ${
              auction.status === 'sold' || auction.status === 'sealed-revealed'
                ? 'text-[#15803D] animate-gavel-slam'
                : isForceActive
                ? 'text-[#B91C1C]'
                : urgent
                ? 'text-[#B91C1C]'
                : 'text-[#52525B]'
            }`}
          >
            {auction.phaseLabel}
          </span>
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {showBonusClue && (
            <button
              disabled={Boolean(room.clockPaused)}
              onClick={() => { if (!room.clockPaused) onBonusClue(); }}
              className="flex items-center gap-1 rounded-md border border-[#D97706]/50 bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-semibold text-[#141413] transition hover:bg-[#FDE68A] disabled:opacity-45"
            >
              <Lightbulb className="h-3 w-3" /> Clue
            </button>
          )}
          {isTurnBasedOpen ? (
            <div
              className={`flex items-center gap-1.5 rounded-md border border-[#D6D3CB] px-2.5 py-0.5 font-mono-num text-xs font-bold sm:text-sm ${
                isWaitingOnline
                  ? 'bg-[#F4F3EE] text-[#27272A]'
                  : urgent
                  ? 'bg-[#B91C1C] text-white'
                  : 'bg-[#FEF3C7] text-[#141413]'
              }`}
            >
              <Timer className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {room.playStyle === 'online' && isMyTurnOnline
                  ? 'YOUR TURN'
                  : `${auction.activeTurnManagerName}’s Turn`}
              </span>
              <span
                className={`px-1.5 py-0.5 text-[11px] font-bold leading-none ${
                  isWaitingOnline
                    ? 'bg-[#E8E6DF] text-[#141413]'
                    : urgent
                    ? 'bg-[#141413] text-[#FDE68A]'
                    : 'bg-[#141413] text-[#FDE68A]'
                }`}
              >
                {auction.timeLeft}s
              </span>
            </div>
          ) : (
            <div className={`flex items-center gap-1.5 font-mono-num text-base font-bold ${urgent ? 'text-[#B91C1C]' : 'text-[#141413]'}`}>
              <Timer className="h-4 w-4 text-[#D9480F]" />
              {auction.timeLeft}s
            </div>
          )}
        </div>
      </div>

      {/* Slim Shot Clock Progress Bar */}
      <div className="mb-3 h-2 w-full overflow-hidden rounded-md border border-[#D6D3CB] bg-[#E8E6DF]">
        <div
          className={`h-full transition-all duration-700 ease-linear ${
            isWaitingOnline
              ? 'bg-[#71717A]'
              : urgent
              ? 'bg-[#B91C1C]'
              : isForceActive
              ? 'bg-[#B91C1C]'
              : 'bg-[#D9480F]'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Package Deal Dual Card */}
      {auction.isPackageDeal && auction.packagePlayers && auction.packagePlayers.length === 2 && (
        <div className="space-y-2">
          <div className="flex items-center justify-center gap-2 rounded-md border border-[#D97706]/50 bg-[#FEF3C7] py-1.5 text-xs font-extrabold uppercase tracking-[0.2em] text-[#141413]">
            <Package className="h-4 w-4 text-[#141413]" />
            Package Deal — Takes 2 Roster Spots!
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <PlayerCard player={auction.packagePlayers[0]} variant="compact" hideRatings={!showRatings} hideStats={!showStats} />
            <PlayerCard player={auction.packagePlayers[1]} variant="compact" hideRatings={!showRatings} hideStats={!showStats} />
          </div>
        </div>
      )}

      {/* Player / Mystery Card */}
      {!auction.isPackageDeal && auction.player && (
        <div key={`lot_${auction.roundNumber}_${auction.player.id || 'mystery'}`} className="auction-lot">
          <PlayerCard player={auction.player} variant="stage" hideRatings={!showRatings} hideStats={!showStats} />
        </div>
      )}

      {/* Team Spin / Draft Class Auction: Spinning Wheel */}
      {(room.settings.mode === 'team-auction' || room.settings.mode === 'draft-class-auction') &&
        auction.status === 'team-spinning' && (
        <div className="flex min-h-[250px] flex-col items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-5 py-10 text-center">
          <div className="draw-surface flex w-full max-w-md flex-col items-center justify-center gap-2.5 rounded-lg border border-[var(--border-strong)] px-6 py-7">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-2.5 py-0.5 font-mono-num text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--accent-gold)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-court)] animate-pulse" />
              Spinning
            </span>
            <span className="font-display text-2xl font-bold uppercase tracking-wide text-[var(--text-primary)] sm:text-3xl">
              {room.settings.mode === 'draft-class-auction' ? 'Drawing a draft class…' : 'Drawing a team…'}
            </span>
            <span className="font-mono-num text-[11px] uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              {POOL_LABELS[room.settings.poolPreset].label} Pool
            </span>
          </div>
        </div>
      )}

      {/* Team Spin / Draft Class Auction: Franchise/Class Banner + Available Players */}
      {(room.settings.mode === 'team-auction' || room.settings.mode === 'draft-class-auction') &&
        auction.spunTeam &&
        (auction.status === 'open' || auction.status === 'team-picking') && (() => {
          const team = auction.spunTeam;
          const teamPlayers = auction.teamPlayers || [];
          const isPicking = auction.status === 'team-picking';
          const pickerMgr = room.managers.find((m) => m.id === auction.pickerId);
          const canPickNow =
            isPicking &&
            !room.clockPaused &&
            Boolean(pickerMgr && (room.playStyle === 'local' || pickerMgr.isYou) && !pickerMgr.isBot);

          return (
            <div className="min-h-[250px] overflow-hidden rounded-md border border-[#D6D3CB] bg-[#F4F3EE]">
              <div
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                style={{ background: `linear-gradient(120deg, ${team.color}, #0B1120 88%)` }}
              >
                <div className="flex items-center gap-3">
                  <div
                    className="flex h-12 w-12 items-center justify-center rounded-md border font-display text-lg font-bold text-[#fff6e7]"
                    style={{ borderColor: team.accent, backgroundColor: '#0A0D14CC' }}
                  >
                    {team.code}
                  </div>
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#e7e2d5]">
                      {POOL_LABELS[room.settings.poolPreset].label} • {isPicking ? 'Pick Rights Won!' : 'Auction For Pick Rights'}
                    </div>
                    <h3 className="font-display text-2xl font-bold uppercase leading-[1.08] text-[#fff6e7] sm:text-3xl">
                      {team.name}
                    </h3>
                  </div>
                </div>
                <span className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-2.5 py-1 text-[11px] font-bold text-[#141413]">
                  {teamPlayers.length} Available
                </span>
              </div>

              {isPicking && (
                <div
                  className={`border-b border-[#E6E4DC] px-4 py-2.5 text-center text-xs font-extrabold uppercase tracking-wider ${
                    auction.pickForcedByName
                      ? 'bg-[#FEE2E2] text-[#B91C1C]'
                      : 'bg-[#DCFCE7] text-[#15803D]'
                  }`}
                >
                  {auction.pickForcedByName
                    ? `${auction.pickForcedByName} paid $${auction.pickPrice} to FORCE ${auction.pickerName} to pick!`
                    : canPickNow
                    ? `You won ${team.name} rights ($${auction.pickPrice}) — choose your player!`
                    : `Waiting for ${auction.pickerName} to pick from the ${team.name}...`}
                </div>
              )}

              {canPickNow && (
                <div className="px-3 pt-3">
                  {renderSlotPicker(
                    room.managers.find((m) => m.id === auction.pickerId),
                    selectedSlotIdx,
                    setSelectedSlotIdx
                  )}
                </div>
              )}

              <div className="grid max-h-64 gap-2 overflow-y-auto p-3 sm:grid-cols-2">
                {teamPlayers.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!canPickNow}
                    onClick={() => { if (!room.clockPaused) onPickTeamPlayer(p.id, selectedSlotIdx); }}
                    className={`flex items-center gap-2.5 rounded-md border p-2.5 text-left transition ${
                      canPickNow
                        ? 'cursor-pointer border-[#D6D3CB] bg-[#FFFFFF] hover:border-[#141413] hover:bg-[#FDE68A]'
                        : 'cursor-default border-[#D6D3CB] bg-[#FFFFFF] opacity-60'
                    }`}
                  >
                    <PlayerAvatar player={p} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-display text-base font-bold uppercase text-[#141413]">
                        {p.name}
                      </div>
                      <div className="text-[10px] font-semibold text-[#52525B]">
                        {(p.eligiblePos || [p.primaryPos]).join('/')}{showStats && p.stats?.ppg !== undefined ? ` • ${p.stats.ppg} PPG • ${p.stats.rings}R` : ''}
                      </div>
                    </div>
                    <div className="text-right">
                      {showRatings && p.ovr !== undefined && (
                        <div className="font-mono-num text-base font-semibold text-[#141413]">{p.ovr}</div>
                      )}
                      {canPickNow && (
                        <div className="text-[9px] font-extrabold uppercase text-[#15803D]">Pick</div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

      {/* One-by-One Leftover Deal Banner */}
      {auction.status === 'leftover-deal' && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#96713b] bg-[#2a1f14] px-4 py-3.5 animate-slide-up">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#141413]">
              Leftover Pick • One By One
            </div>
            <div className="text-sm font-bold text-[#141413] sm:text-base">
              <span className="text-[#141413]">{auction.highBidderName}</span> gets this player for{' '}
              <span className="font-mono-num text-[#15803D]">${auction.highBid}</span>
              {(auction.leftoverRemaining ?? 0) > 0
                ? ` • ${auction.leftoverRemaining} spot${auction.leftoverRemaining === 1 ? '' : 's'} left to deal`
                : ' • Final pick of the draft!'}
            </div>
          </div>
          <button
            disabled={Boolean(room.clockPaused)}
            onClick={() => { if (!room.clockPaused) onNextLeftover(); }}
            className="rounded-md bg-[#FEF3C7] px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-[#141413] shadow transition hover:bg-[#FDE68A] disabled:opacity-45"
          >
            {(auction.leftoverRemaining ?? 0) > 0 ? 'Next Pick →' : 'Finish Draft →'}
          </button>
        </div>
      )}

      {/* === UNIFIED BID DESK (Open / Blind / Mystery Stats / Team Rights) === */}
      {!isSealed &&
        auction.status !== 'leftover-deal' &&
        auction.status !== 'team-spinning' &&
        auction.status !== 'team-picking' && (() => {
          const activeLocalMgr =
            room.playStyle === 'local'
              ? room.managers.find((m) => m.id === activeTurnId && !m.isBot && !m.isHostOnly) ||
                room.managers.find((m) => !m.isBot && !m.isHostOnly && m.openSlots > 0)
              : undefined;
          const deskMgr = room.playStyle === 'online' ? myManager : activeLocalMgr;
          const isPkg = Boolean(auction.isPackageDeal);
          const opps = deskMgr
            ? room.managers.filter((m) => m.id !== deskMgr.id && !m.isHostOnly && m.openSlots >= (isPkg ? 2 : 1))
            : [];
          const targetOpp = opps.find((o) => o.id === forceTargetId) || opps[0];
          const maxForce = deskMgr ? calcMaxForce(deskMgr) : 0;
          const canForceOption = Boolean(
            room.settings.allowForceDump && deskMgr && opps.length > 0 && maxForce >= nextMinBid
          );
          const effectiveTab: 'take' | 'force' =
            bidIntentTab === 'force' && canForceOption ? 'force' : 'take';
          const maxAllowed = deskMgr
            ? effectiveTab === 'force'
              ? maxForce
              : deskMgr.maxLegalBid
            : nextMinBid;
          const safeAmt = Math.max(nextMinBid, Math.min(Math.max(nextMinBid, maxAllowed), Math.round(bidAmount)));
          const needsTwoBlocked = Boolean(deskMgr && isPkg && deskMgr.openSlots < 2);
          const isFrozen = Boolean(deskMgr && deskMgr.frozenUntil > Date.now());
          const frozenSec = deskMgr && isFrozen ? Math.ceil((deskMgr.frozenUntil - Date.now()) / 1000) : 0;
          const beingTargeted = Boolean(deskMgr && auction.bidIntent === 'force' && auction.forceTargetId === deskMgr.id);
          const isAlreadyLeadingTake = Boolean(deskMgr && auction.highBidderId === deskMgr.id && auction.bidIntent === 'take');
          const isAlreadyForcingSame = Boolean(
            deskMgr &&
              targetOpp &&
              auction.highBidderId === deskMgr.id &&
              auction.bidIntent === 'force' &&
              auction.forceTargetId === targetOpp.id
          );
          const canSubmitBid = Boolean(
            deskMgr &&
              !room.clockPaused &&
              !isWaitingOnline &&
              !isFrozen &&
              !needsTwoBlocked &&
              maxAllowed >= nextMinBid &&
              (effectiveTab === 'take' ? !isAlreadyLeadingTake : !isAlreadyForcingSame)
          );
          const showAcceptBanner = Boolean(
            deskMgr &&
              !room.clockPaused &&
              auction.status === 'open' &&
              !isWaitingOnline &&
              auction.uncontestedAcceptorId === deskMgr.id &&
              !showAcceptOverride
          );
          const activeSlotVal =
            deskMgr && room.playStyle === 'local' ? (localSlotByMgr[deskMgr.id] ?? null) : selectedSlotIdx;
          const setActiveSlot = (idx: number | null) => {
            if (!deskMgr) return;
            if (room.playStyle === 'local') {
              setLocalSlotByMgr((prev) => ({ ...prev, [deskMgr.id]: idx }));
            } else {
              setSelectedSlotIdx(idx);
            }
          };

          const bailoutCost = auction.forceBailoutCost || getForceBailoutCost(auction.highBid);
          const submitBudgetLeft = deskMgr ? Math.max(0, deskMgr.budget - safeAmt) : 0;
          const submitSlotsTaken = isPkg ? 2 : 1;
          const submitNextSpots = deskMgr ? Math.max(0, deskMgr.openSlots - submitSlotsTaken) : 0;
          const submitMaxNext = submitNextSpots === 0
            ? 0
            : room.settings.budgetRule === 'reserve-one'
            ? Math.max(0, submitBudgetLeft - (submitNextSpots - 1))
            : submitBudgetLeft;
          const forceRejectCost = getForceBailoutCost(safeAmt);
          const maxBailoutSpend = deskMgr
            ? room.settings.budgetRule === 'reserve-one'
              ? Math.max(0, deskMgr.budget - deskMgr.openSlots)
              : deskMgr.budget
            : 0;
          const canBlockForce = Boolean(beingTargeted && deskMgr && bailoutCost <= maxBailoutSpend && !room.clockPaused);

          shortcutRef.current = {
            enabled: Boolean(
              deskMgr &&
                !room.clockPaused &&
                auction.status === 'open' &&
                !isWaitingOnline &&
                !isFrozen &&
                !showAcceptBanner &&
                !needsTwoBlocked &&
                (room.playStyle === 'local' || (deskMgr.isYou && (!activeTurnId || activeTurnId === deskMgr.id)))
            ),
            minBid: nextMinBid,
            maxAllowed: Math.max(nextMinBid, maxAllowed),
            canSubmit: canSubmitBid,
            canPass: Boolean(deskMgr && !room.clockPaused && auction.highBidderId !== deskMgr.id),
            submit: () => {
              if (!deskMgr || !canSubmitBid || room.clockPaused) return;
              if (effectiveTab === 'force' && targetOpp) {
                onForceBid(deskMgr.id, targetOpp.id, safeAmt);
              } else {
                onBid(deskMgr.id, safeAmt, activeSlotVal);
              }
            },
            pass: () => {
              if (!deskMgr || room.clockPaused || auction.highBidderId === deskMgr.id) return;
              onPass(deskMgr.id);
            },
          };

          const mobileBidStatus = deskMgr && (
            <div className="auction-mobile-status">
              <strong className="font-mono-num">{room.clockPaused ? 'Paused' : `${auction.timeLeft}s`} · ${deskMgr.budget} left</strong>
              <span>{isWaitingOnline ? `${auction.activeTurnManagerName}’s turn` :
                auction.highBidderName ? `${auction.highBidderName} · $${auction.highBid}` : 'No bids yet'}</span>
            </div>
          );

          return (
            <div className="auction-desk mt-3 border-t border-[#D6D3CB] bg-white">
              {/* Mobile-only expandable My Squad drawer (tap to expand + swap slots in place) */}
              {deskMgr && (
                <div className="border-b border-[#E6E4DC] bg-[#FFFFFF] px-3 py-2 lg:hidden">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileSquadOpen((v) => !v);
                      setMobileSwapIdx(null);
                    }}
                    className="flex min-h-11 w-full items-center justify-between gap-2 text-left font-mono-num text-[11px] font-bold uppercase text-[#141413]"
                  >
                    <span className="truncate">
                      {room.playStyle === 'local' ? `${deskMgr.name} Squad` : 'My Squad'} (
                      {deskMgr.roster.length - deskMgr.openSlots}/{deskMgr.roster.length})
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="text-[#15803D]">${deskMgr.budget} cash</span>
                      <span className="inline-flex items-center gap-0.5 border border-[#D6D3CB] bg-[#F4F3EE] px-1.5 py-0.5 text-[9px] text-[#141413]">
                        {mobileSquadOpen ? 'Hide' : 'Swap'}
                        <ChevronDown className={`h-3 w-3 transition-transform ${mobileSquadOpen ? 'rotate-180' : ''}`} />
                      </span>
                    </span>
                  </button>

                  {!mobileSquadOpen ? (
                    <div className="mt-1.5 flex gap-1 overflow-x-auto pb-0.5">
                      {deskMgr.roster.map((slot) => {
                        const filled = Boolean(slot.pick);
                        const lastName = slot.pick?.player?.isHidden
                          ? '???'
                          : slot.pick?.player?.name?.split(' ').slice(-1)[0] || '';
                        return (
                          <div
                            key={slot.slotIndex}
                            className={`shrink-0 border px-1.5 py-0.5 text-center font-mono-num text-[9px] font-bold uppercase ${
                              filled
                                ? 'border-[#141413] bg-[#DCFCE7] text-[#15803D]'
                                : 'border-dashed border-[#D6D3CB] bg-[#F4F3EE] text-[#52525B]'
                            }`}
                          >
                            <div>{slot.slotType}</div>
                            <div className="max-w-[54px] truncate font-sans text-[9px] font-semibold normal-case text-[#141413]">
                              {filled ? lastName : 'Open'}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mt-2 space-y-1">
                      <div className="text-[10px] font-medium text-[#52525B]">
                        {mobileSwapIdx !== null
                          ? 'Tap another slot to move or swap.'
                          : 'Tap two slots to swap positions right here:'}
                      </div>
                      {deskMgr.roster.map((slot) => {
                        const p = slot.pick?.player;
                        const isPicked = Boolean(p);
                        const isSel = mobileSwapIdx === slot.slotIndex;
                        const canTap = Boolean(onSwapSlots && !deskMgr.isBot);
                        return (
                          <button
                            key={slot.slotIndex}
                            type="button"
                            disabled={!canTap}
                            onClick={() => {
                              if (!onSwapSlots) return;
                              if (mobileSwapIdx === null) {
                                setMobileSwapIdx(slot.slotIndex);
                              } else if (mobileSwapIdx === slot.slotIndex) {
                                setMobileSwapIdx(null);
                              } else {
                                onSwapSlots(deskMgr.id, mobileSwapIdx, slot.slotIndex);
                                setMobileSwapIdx(null);
                              }
                            }}
                            className={`flex min-h-[38px] w-full items-center gap-2 border px-2 py-1.5 text-left transition ${
                              isSel
                                ? 'border-[#141413] bg-[#FEF3C7]'
                                : mobileSwapIdx !== null
                                ? 'border-dashed border-[#C8C4BA] bg-[#FFEDD5]'
                                : isPicked
                                ? 'border-[#D6D3CB] bg-[#F4F3EE]'
                                : 'border-dashed border-[#D6D3CB] bg-[#FFFFFF]'
                            }`}
                          >
                            <span className="flex h-6 w-9 shrink-0 items-center justify-center bg-[#E8E6DF] font-display text-[10px] font-bold uppercase text-[#141413]">
                              {slot.slotType}
                            </span>
                            {p ? (
                              <>
                                <span className="min-w-0 flex-1 truncate text-xs font-bold text-[#141413]">
                                  {p.isHidden ? 'Mystery Pick' : p.name}
                                  {!p.isHidden && (
                                    <span className="ml-1.5 text-[10px] font-medium text-[#52525B]">
                                      {(p.eligiblePos || [p.primaryPos]).join('/')}
                                    </span>
                                  )}
                                </span>
                                <span className="shrink-0 font-mono-num text-[10px] font-bold text-[#15803D]">
                                  ${slot.pick!.pricePaid}
                                </span>
                              </>
                            ) : (
                              <span className="flex-1 text-xs text-[#52525B]">Open</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Price & Active Seat Header */}
              <div
                className={`flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E4DC] px-4 py-2.5 ${
                  isForceActive ? 'bg-[#FBF0E9]' : 'bg-white'
                }`}
              >
                <div className="flex items-baseline gap-2.5">
                  <span
                    key={`bid_${auction.roundNumber}_${auction.highBid}`}
                    className={`font-mono-num text-4xl font-semibold leading-none ${
                      isForceActive ? 'text-[#9f330c]' : 'text-[#141413]'
                    }`}
                  >
                    ${auction.highBid}
                  </span>
                  <span className="text-xs font-medium text-[#27272A]">
                    {auction.highBidderName ? (
                      isForceActive ? (
                        <>
                          <strong className="text-[#B91C1C]">{auction.highBidderName}</strong> forcing on{' '}
                          <strong className="text-[#141413]">{auction.forceTargetName}</strong>
                        </>
                      ) : (
                        <>
                          <strong>{auction.highBidderName}</strong> leads
                        </>
                      )
                    ) : (
                      <span className="text-[#52525B]">Opens at $1</span>
                    )}
                  </span>
                </div>

                {room.playStyle === 'local' ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {room.managers
                      .filter((m) => !m.isBot && !m.isHostOnly)
                      .map((m) => {
                        const isAct = activeLocalMgr?.id === m.id && auction.status === 'open';
                        return (
                          <span
                            key={m.id}
                            className={`rounded-md border px-2 py-0.5 font-mono-num text-[11px] font-semibold ${
                              isAct
                                ? 'border-[#141413] bg-[#FEF3C7] text-[#141413]'
                                : 'border-[#D6D3CB] bg-[#F4F3EE] text-[#52525B]'
                            }`}
                          >
                            {m.name} ${m.budget}
                          </span>
                        );
                      })}
                  </div>
                ) : (
                  deskMgr && (
                    <span className="font-mono-num text-xs text-[#52525B]">
                      YOUR BUDGET <strong className="text-[#141413]">${deskMgr.budget}</strong> · {deskMgr.openSlots} open · Max <strong className="text-[#141413]">${deskMgr.maxLegalBid}</strong>
                      {room.settings.budgetRule === 'reserve-one' ? ' ($1 reserve)' : ''}
                    </span>
                  )
                )}
              </div>

              {/* Sleek shot-clock progress bar */}
              {auction.status === 'open' && auction.maxTime > 0 && (
                <div className="h-1 w-full overflow-hidden bg-[#E8E6DF]">
                  <div
                    className={`h-full transition-[width] duration-700 ease-linear ${
                      room.clockPaused
                        ? 'bg-[#D97706]'
                        : auction.timeLeft <= 3
                        ? 'bg-[#B91C1C]'
                        : 'bg-[#D9480F]'
                    }`}
                    style={{
                      width: `${Math.max(0, Math.min(100, (auction.timeLeft / auction.maxTime) * 100))}%`,
                    }}
                  />
                </div>
              )}

              {/* Body */}
              {auction.status === 'open' && deskMgr && (
                <div className="space-y-3 p-3.5">
                  {beingTargeted && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#D6D3CB] bg-[#FEE2E2] px-3 py-2 text-xs font-semibold text-[#B91C1C]">
                      <span>
                        {auction.highBidderName} is trying to force this player onto your team — bid to deflect, pass, or block it!
                      </span>
                      <button
                        type="button"
                        disabled={!canBlockForce}
                        onClick={() => deskMgr && onRejectForce(deskMgr.id)}
                        className="flex items-center gap-1 border border-[#141413] bg-[#141413] px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase text-[#FDE68A] transition hover:bg-[#B91C1C] hover:text-white disabled:opacity-40"
                      >
                        <ShieldAlert className="h-3.5 w-3.5" /> Block Dump (${bailoutCost})
                      </button>
                    </div>
                  )}

                  {isFrozen && (
                    <div className="flex items-center justify-center gap-1.5 rounded-md border border-[#D97706]/50 bg-[#FEF3C7] px-3 py-1.5 text-xs font-semibold text-[#141413]">
                      <Snowflake className="h-3.5 w-3.5" /> Frozen for {frozenSec}s
                    </div>
                  )}

                  {needsTwoBlocked && (
                    <div className="rounded-md border border-[#D6D3CB] bg-[#EDE9FE] px-3 py-1.5 text-center text-xs font-medium text-[#5B21B6]">
                      Need 2 open spots for this Package Deal ({deskMgr.openSlots} left).
                    </div>
                  )}

                  {isWaitingOnline ? (
                    <div className="flex items-center justify-between py-2 text-xs text-[#52525B]">
                      <span>
                        Waiting on <strong className="text-[#141413]">{auction.activeTurnManagerName}</strong> — your timer is paused.
                      </span>
                      <span className="font-mono-num text-[11px] text-[#52525B]">{auction.timeLeft}s</span>
                      <div className="auction-actions auction-waiting">{mobileBidStatus}</div>
                    </div>
                  ) : showAcceptBanner ? (
                    <div className="space-y-2">
                      <div className="auction-actions">
                        {mobileBidStatus}
                        <button
                          type="button"
                          onClick={() => onAcceptFree(deskMgr.id, activeSlotVal)}
                          className="ledger-button ledger-primary"
                        >
                          Take for $0
                        </button>
                        <button
                          type="button"
                          onClick={() => onPass(deskMgr.id)}
                          className="flex items-center gap-1.5 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-4 py-2.5 text-xs font-bold uppercase text-[#141413] transition hover:bg-[#B91C1C] hover:text-white"
                        >
                          <Hand className="h-3.5 w-3.5" /> Pass
                        </button>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#52525B]">
                        <span>Opponent passed — take for $0 or skip.</span>
                        <button
                          type="button"
                          onClick={() => setShowAcceptOverride(true)}
                          className="font-semibold text-[#52525B] underline-offset-2 hover:text-[#141413] hover:underline"
                        >
                          Open bid / force instead
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Segmented Intent Tabs (only shown when Force-Dump is available) */}
                      {canForceOption && (
                        <div className="grid grid-cols-2 gap-1 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-1">
                          <button
                            type="button"
                            aria-pressed={effectiveTab === 'take'}
                            onClick={() => setBidIntentTab('take')}
                            className={`min-h-[38px] whitespace-nowrap rounded-md px-2 py-2 text-xs font-bold uppercase tracking-wider transition ${
                              effectiveTab === 'take'
                                ? 'bg-[#141413] text-white'
                                : 'bg-transparent text-[#57534E] hover:text-[#141413]'
                            }`}
                          >
                            Bid to Take
                          </button>
                          <button
                            type="button"
                            aria-pressed={effectiveTab === 'force'}
                            onClick={() => setBidIntentTab('force')}
                            className={`flex min-h-[38px] items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 py-2 text-xs font-bold uppercase tracking-wider transition ${
                              effectiveTab === 'force'
                                ? 'bg-[#B91C1C] text-white'
                                : 'bg-transparent text-[#57534E] hover:bg-[#FEE2E2] hover:text-[#B91C1C]'
                            }`}
                          >
                            <Flame className="h-3 w-3 shrink-0" />
                            <span className="sm:hidden">Force</span>
                            <span className="hidden sm:inline">Force on Opponent</span>
                          </button>
                        </div>
                      )}

                      {/* Target Row (shown on Force tab for clarity even with 1 opponent) */}
                      {effectiveTab === 'force' && targetOpp && (
                        <div className="flex items-center justify-between gap-2 rounded-md border border-[#FCA5A5] bg-[#FEE2E2]/50 px-3 py-2 text-xs">
                          <span className="font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
                            Target
                          </span>
                          {opps.length > 1 ? (
                            <select
                              value={targetOpp.id}
                              onChange={(e) => setForceTargetId(e.target.value)}
                              className="flex-1 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-2.5 py-1.5 text-xs font-semibold text-[#141413] focus:border-rose-500 focus:outline-none"
                            >
                              {opps.map((o) => (
                                <option key={o.id} value={o.id}>
                                  {o.name} ({o.openSlots} open spots)
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="font-semibold text-[#141413]">
                              {targetOpp.name}{' '}
                              <span className="font-mono-num font-normal text-[#52525B]">
                                ({targetOpp.openSlots} open {targetOpp.openSlots === 1 ? 'spot' : 'spots'})
                              </span>
                            </span>
                          )}
                        </div>
                      )}

                      {/* Single Clean Amount Stepper + Quick Chips + Action Row */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!canSubmitBid) return;
                          if (effectiveTab === 'force' && targetOpp) {
                            onForceBid(deskMgr.id, targetOpp.id, safeAmt);
                          } else {
                            onBid(deskMgr.id, safeAmt, activeSlotVal);
                          }
                        }}
                        className="space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          {/* Stepper */}
                          <div className="flex items-center rounded-md border border-[#D6D3CB] bg-[#F4F3EE]">
                            <button
                              type="button"
                              onClick={() => setBidAmount((prev) => Math.max(nextMinBid, Math.min(maxAllowed, prev) - 1))}
                              disabled={safeAmt <= nextMinBid}
                              className="min-h-[40px] px-3 py-2 text-sm font-bold text-[#27272A] hover:text-[#141413] disabled:opacity-30"
                            >
                              −
                            </button>
                            <div className="flex items-center border-x border-[#D6D3CB] px-2">
                              <span className="font-mono-num text-xs font-bold text-[#52525B]">$</span>
                              <input
                                aria-label="Bid amount"
                                inputMode="numeric"
                                type="number"
                                min={nextMinBid}
                                max={Math.max(nextMinBid, maxAllowed)}
                                value={safeAmt}
                                onChange={(e) => setBidAmount(Math.floor(Number(e.target.value) || nextMinBid))}
                                className="w-12 bg-transparent py-2 text-center font-mono-num text-sm font-bold text-[#141413] focus:outline-none"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => setBidAmount((prev) => Math.min(maxAllowed, Math.max(nextMinBid, prev) + 1))}
                              disabled={safeAmt >= maxAllowed}
                              className="min-h-[40px] px-3 py-2 text-sm font-bold text-[#27272A] hover:text-[#141413] disabled:opacity-30"
                            >
                              +
                            </button>
                          </div>

                          {/* Quick Bump Chips (stack incrementally on repeated presses) */}
                          {maxAllowed >= nextMinBid && (
                            <div className="flex items-center gap-1">
                              {[
                                {
                                  label: '+$2',
                                  onClick: () =>
                                    setBidAmount((prev) => Math.min(maxAllowed, Math.max(nextMinBid, prev) + 2)),
                                  active: false,
                                },
                                {
                                  label: '+$5',
                                  onClick: () =>
                                    setBidAmount((prev) => Math.min(maxAllowed, Math.max(nextMinBid, prev) + 5)),
                                  active: false,
                                },
                                {
                                  label: `Max ($${maxAllowed})`,
                                  onClick: () => setBidAmount(maxAllowed),
                                  active: safeAmt === maxAllowed,
                                },
                              ].map((c) => (
                                <button
                                  key={c.label}
                                  type="button"
                                  disabled={safeAmt >= maxAllowed || Boolean(room.clockPaused)}
                                  onClick={c.onClick}
                                  className={`min-h-[40px] rounded-md border px-2.5 py-2 font-mono-num text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-30 ${
                                    c.active
                                      ? 'border-[#D6D3CB] bg-[#E8E6DF] text-[#141413]'
                                      : 'border-[#D6D3CB] bg-[#F4F3EE] text-[#52525B] hover:border-[#141413] hover:text-[#141413]'
                                  }`}
                                >
                                  {c.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Primary CTA + Pass */}
                        <div className="auction-actions">
                          {mobileBidStatus}
                          <button
                            type="submit"
                            disabled={!canSubmitBid}
                            style={effectiveTab === 'force' && targetOpp ? { backgroundColor: '#DC2626', borderColor: '#DC2626', color: '#FFFFFF' } : undefined}
                            className={`auction-bid-button flex h-auto min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-md border px-3 py-2 text-center transition disabled:cursor-not-allowed disabled:opacity-45 ${
                              effectiveTab === 'force' && targetOpp
                                ? 'hover:opacity-95'
                                : 'ledger-button ledger-primary'
                            }`}
                          >
                            <span className="text-[14px] font-semibold leading-tight">
                              {effectiveTab === 'force' && targetOpp
                                ? `Force on ${targetOpp.name} for $${safeAmt}`
                                : `Bid $${safeAmt} to Take`}
                            </span>
                            <span className="font-mono-num text-[10.5px] font-normal leading-tight opacity-90">
                              {effectiveTab === 'force' && targetOpp
                                ? `$${submitBudgetLeft} budget left · ${deskMgr.openSlots} ${deskMgr.openSlots === 1 ? 'spot' : 'spots'} open · ${targetOpp.name} can pay $${forceRejectCost} to reject`
                                : submitNextSpots === 0
                                ? `$${submitBudgetLeft} budget left · fills final ${submitSlotsTaken === 2 ? 'spots' : 'spot'}`
                                : `$${submitBudgetLeft} budget left · ${submitNextSpots} ${submitNextSpots === 1 ? 'spot' : 'spots'} open · $${submitMaxNext} max next bid`}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(room.clockPaused) || auction.highBidderId === deskMgr.id}
                            onClick={() => onPass(deskMgr.id)}
                            className="flex min-h-[48px] items-center gap-1.5 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-[#141413] transition hover:bg-[#B91C1C] hover:text-white disabled:opacity-35"
                          >
                            <Hand className="h-3.5 w-3.5" /> Pass
                          </button>
                        </div>
                      </form>

                      {/* Minimal Inline Slot Row (only for Bid to Take) */}
                      {effectiveTab === 'take' && (
                        <div className="border-t border-[#E6E4DC] pt-2">
                          {renderSlotPicker(deskMgr, activeSlotVal, setActiveSlot, auction.player, true)}
                        </div>
                      )}

                      {/* Compact Power-Ups Footer (only when enabled) */}
                      {room.settings.powerUpsEnabled && !deskMgr.powerUpUsed && (
                        <div className="flex flex-wrap items-center gap-2 border-t border-[#E6E4DC] pt-2">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#52525B]">
                            1x Power-Up
                          </span>
                          <button
                            type="button"
                            disabled={Boolean(room.clockPaused)}
                            onClick={() => { if (!room.clockPaused) onUsePowerUp({ managerId: deskMgr.id, type: 'respin' }); }}
                            className="inline-flex items-center gap-1 rounded border border-[#D6D3CB] bg-[#FFFFFF] px-2 py-0.5 text-[10px] font-semibold text-[#141413] hover:border-[#141413] disabled:opacity-45"
                          >
                            <RefreshCw className="h-2.5 w-2.5" /> Re-Spin
                          </button>
                          {targetOpp && (
                            <button
                              type="button"
                              disabled={Boolean(room.clockPaused)}
                              onClick={() => {
                                if (room.clockPaused) return;
                                onUsePowerUp({
                                  managerId: deskMgr.id,
                                  type: 'freeze',
                                  targetManagerId: targetOpp.id,
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded border border-[#D6D3CB] bg-[#FFFFFF] px-2 py-0.5 text-[10px] font-semibold text-[#141413] hover:border-[#141413] disabled:opacity-45"
                            >
                              <Snowflake className="h-2.5 w-2.5" /> Freeze {targetOpp.name}
                            </button>
                          )}
                        </div>
                      )}

                      <div className="hidden items-center justify-end gap-2 font-mono-num text-[9px] font-bold uppercase text-[#71717A] sm:flex">
                        <span>Keys:</span>
                        <span>+/− Bid</span>
                        <span>• Enter Submit</span>
                        <span>• P Pass</span>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })()}

      {/* === SEALED-BID PANEL === */}
      {isSealed && (
        <div className="mt-4 rounded-md border border-[#3c4b46] bg-[#141a1b] p-4">
          {auction.status === 'sealed-open' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#141413]">
                  <Lock className="h-4 w-4" /> Sealed bids
                </div>
                {room.settings.powerUpsEnabled && (() => {
                  const respinMgr =
                    room.playStyle === 'online'
                      ? myManager && !myManager.powerUpUsed ? myManager : null
                      : room.managers.find((m) => !m.isBot && !m.isHostOnly && !m.powerUpUsed && m.openSlots > 0) || null;
                  if (!respinMgr) return null;
                  return (
                    <button
                      type="button"
                      disabled={Boolean(room.clockPaused)}
                      onClick={() => { if (!room.clockPaused) onUsePowerUp({ managerId: respinMgr.id, type: 'respin' }); }}
                      className="flex items-center gap-1 rounded-md border border-[#D97706]/50 bg-[#FEF3C7] px-2.5 py-1 text-[10px] font-extrabold uppercase text-[#141413] hover:bg-[#FDE68A] disabled:opacity-45"
                    >
                      <RefreshCw className="h-3 w-3" /> {room.playStyle === 'local' ? `${respinMgr.name}: ` : ''}1x Re-Spin
                    </button>
                  );
                })()}
              </div>

              <p className="text-sm text-[#514b43]">Enter $0 to bid for free, or pass. If everyone passes, the player goes unsold. Two equal bids go to the team with more open slots, then more cash. If still tied, a draw decides.</p>
              {(room.playStyle === 'online'
                ? myManager && myManager.openSlots > 0
                  ? [myManager]
                  : []
                : room.managers.filter((m) => !m.isBot && !m.isHostOnly && m.openSlots > 0)
              ).map((m) => {
                const locked = m.hasSubmittedSealed;
                const val = sealedInputs[m.id] ?? '';
                if (room.playStyle === 'local' && !locked && sealedSeat !== m.id) {
                  return sealedSeat ? null : (
                    <button key={m.id} type="button" className="ledger-button mr-2" onClick={() => setSealedSeat(m.id)}>
                      Pass device to {m.name}
                    </button>
                  );
                }
                return (
                  <form
                    key={m.id}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (room.clockPaused || !val.trim()) return;
                      onSealedBid(m.id, Number(val), localSlotByMgr[m.id] ?? null);
                      setSealedInputs({});
                      setSealedSeat(null);
                    }}
                    className="flex flex-wrap items-center gap-2 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-3"
                  >
                    <span className="font-bold text-[#141413]">{m.name}</span>
                    <span className="font-mono-num text-xs text-[#15803D]">(max ${m.maxLegalBid})</span>
                    {!locked && (
                      <div className="w-full">
                        {renderSlotPicker(
                          m,
                          localSlotByMgr[m.id] ?? null,
                          (idx) => setLocalSlotByMgr((prev) => ({ ...prev, [m.id]: idx })),
                          auction.player,
                          true
                        )}
                      </div>
                    )}
                    {locked ? (
                      <span className="ml-auto rounded-md bg-[#DCFCE7] px-3 py-1.5 text-xs font-extrabold uppercase text-[#15803D]">
                        Locked In ✓
                      </span>
                    ) : (
                      <div className="ml-auto flex items-center gap-2">
                        <input
                          type="number"
                          min={0}
                          max={m.maxLegalBid}
                          value={val}
                          onChange={(e) => setSealedInputs((prev) => ({ ...prev, [m.id]: e.target.value }))}
                          placeholder="Amount"
                          aria-label={`Bid amount for ${m.name}`}
                          className="w-28 rounded-md border border-[#46514e] bg-[#0d1213] px-2.5 py-2 text-center font-mono-num text-sm font-bold text-[#fff6e7] focus:border-[#ff7900] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={!val.trim() || room.clockPaused}
                          className="rounded-md bg-[#ff7900] px-4 py-2 text-xs font-extrabold uppercase text-[#070b0c] hover:bg-[#ff9a3c] disabled:opacity-40"
                        >
                          Lock bid
                        </button>
                        <button type="button" disabled={room.clockPaused} className="ledger-button" onClick={() => {
                          if (room.clockPaused) return;
                          onSealedBid(m.id, null);
                          setSealedInputs({});
                          setSealedSeat(null);
                        }}>Pass</button>
                      </div>
                    )}
                  </form>
                );
              })}

              <div className="flex flex-wrap gap-2">
                {room.managers
                  .filter((m) => !m.isHostOnly && m.openSlots > 0)
                  .map((m) => (
                    <span
                      key={m.id}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                        m.hasSubmittedSealed
                          ? 'bg-[#DCFCE7] text-[#15803D]'
                          : 'bg-[#E8E6DF] text-[#52525B]'
                      }`}
                    >
                      {m.name}: {m.hasSubmittedSealed ? 'Locked ✓' : 'Thinking...'}
                    </span>
                  ))}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#141413]">
                <Lock className="h-4 w-4 text-[#D9480F]" /> Sealed bids revealed
              </div>
              {(auction.sealedResults || []).map(r => (
                <div
                  key={r.managerId}
                  className={`flex items-center justify-between rounded-md border px-3.5 py-2 ${
                    r.managerId === auction.highBidderId
                      ? 'border-[#141413] bg-[#FEF3C7] text-[#141413]'
                      : 'border-[#D6D3CB] bg-[#F4F3EE] text-[#27272A]'
                  }`}
                >
                  <span className="flex items-center gap-2 font-bold">
                    {r.managerId === auction.highBidderId && <Trophy className="h-4 w-4 text-[#141413]" />}
                    {r.managerName}
                  </span>
                  <span className="font-mono-num text-lg font-semibold text-[#15803D]">
                    {r.amount === null ? 'Passed' : `$${r.amount}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
