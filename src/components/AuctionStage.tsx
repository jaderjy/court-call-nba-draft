import { useState, useEffect } from 'react';
import {
  Flame,
  Gavel,
  Hand,
  Lightbulb,
  Lock,
  Package,
  RefreshCw,
  Search,
  Shuffle,
  Snowflake,
  Timer,
  Trophy,
  Wallet,
} from 'lucide-react';
import { ManagerState, POOL_LABELS, RoomState } from '../types';
import { PlayerAvatar, PlayerCard } from './PlayerCard';

interface AuctionStageProps {
  room: RoomState;
  onBid: (managerId: string, amount: number, slotIndex?: number | null) => void;
  onForceBid: (managerId: string, targetManagerId: string, amount: number) => void;
  onPass: (managerId: string) => void;
  onAcceptFree: (managerId: string, slotIndex?: number | null) => void;
  onBonusClue: () => void;
  onNextLeftover: () => void;
  onPickTeamPlayer: (playerId: string, slotIndex?: number | null) => void;
  onUsePowerUp: (payload: { managerId: string; type: 'respin' | 'freeze'; targetManagerId?: string }) => void;
  onSubmitSalaryCap: (managerId: string, playerIds: string[]) => void;
  onSealedBid: (managerId: string, amount: number, slotIndex?: number | null) => void;
  onHostPutPlayer: (payload: { playerId?: string; customName?: string; customPos?: string; customClue?: string }) => void;
  onSpinWheel: (managerId?: string) => void;
  onPickSnake: (playerId: string, slotIndex?: number | null) => void;
  onWildcard: () => void;
}

export function AuctionStage({
  room,
  onBid,
  onForceBid,
  onPass,
  onAcceptFree,
  onBonusClue,
  onNextLeftover,
  onPickTeamPlayer,
  onUsePowerUp,
  onSubmitSalaryCap,
  onSealedBid,
  onHostPutPlayer,
  onSpinWheel,
  onPickSnake,
  onWildcard,
}: AuctionStageProps) {
  const [customAmount, setCustomAmount] = useState<string>('');
  const [forceCustomAmount, setForceCustomAmount] = useState<string>('');
  const [localBidInputs, setLocalBidInputs] = useState<Record<string, string>>({});
  const [localTargets, setLocalTargets] = useState<Record<string, string>>({});
  const [sealedInputs, setSealedInputs] = useState<Record<string, string>>({});
  const [forceTargetId, setForceTargetId] = useState<string>('');
  const [capSelection, setCapSelection] = useState<Record<string, string[]>>({});
  const [localCapMgrId, setLocalCapMgrId] = useState<string>('');
  const [hostSearch, setHostSearch] = useState('');
  const [hostCustomClue, setHostCustomClue] = useState('');
  const [hostCustomName, setHostCustomName] = useState('');
  const [hostCustomPos, setHostCustomPos] = useState('SF');
  const [wheelLabel, setWheelLabel] = useState('SPIN');
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number | null>(null);
  const [localSlotByMgr, setLocalSlotByMgr] = useState<Record<string, number | null>>({});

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
  useEffect(() => {
    setSealedInputs({});
    setCustomAmount('');
    setForceCustomAmount('');
    setLocalBidInputs({});
    setSelectedSlotIdx(null);
    setLocalSlotByMgr({});
  }, [auction?.roundNumber, snake?.pickIndex, room.code]);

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

  // Fun spinning ticker for Random Team Snake, Team Spin Auction & Draft Class Auction
  useEffect(() => {
    const isTeamSpinning = Boolean(snake?.spinning || auction?.status === 'team-spinning');
    if (!isTeamSpinning) {
      if (auction?.spunTeam) setWheelLabel(auction.spunTeam.code);
      else if (snake?.currentTeam) setWheelLabel(snake.currentTeam.code);
      return;
    }
    const isClass = room.settings.mode === 'draft-class-auction';
    const codes = isClass
      ? ['1984', '1996', '1999', '2003', '2007', '2009', '2011', '2014', '2017', '2018', '2021']
      : ['LAL', 'BOS', 'CHI', 'GSW', 'MIA', 'SAS', 'NYK', 'PHI', 'DAL', 'PHX', 'DEN', 'OKC', 'MIL', 'HOU'];
    let i = 0;
    const id = setInterval(() => {
      setWheelLabel(codes[i % codes.length]);
      i++;
    }, 80);
    return () => clearInterval(id);
  }, [snake?.spinning, snake?.spinNonce, snake?.currentTeam, auction?.status, auction?.spinNonce, auction?.spunTeam, room.settings.mode]);

  const slotMatchesPlayer = (slotType: string, player?: any | null) => {
    if (!player || player.isHidden) return 'neutral';
    if (slotType === '6TH' || slotType === 'BN') return 'natural';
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
      <div className={`flex flex-wrap items-center gap-1 ${compact ? 'pt-0.5' : 'rounded-lg border border-zinc-800 bg-[#0D0F13] px-2.5 py-2'}`}>
        <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          Slot
        </span>
        <button
          type="button"
          onClick={() => onSelect(null)}
          className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
            effective === null
              ? 'border-[#F97316] bg-[#F97316] text-zinc-950'
              : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200'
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
                  ? 'border-[#F97316] bg-[#F97316] text-zinc-950'
                  : fit === 'natural'
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300 hover:border-emerald-400'
                  : fit === 'oop'
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-300 hover:border-amber-400'
                  : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-zinc-500'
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

  // ===================== SALARY CAP BUILDER MODE =====================
  if (room.settings.mode === 'salary-cap' && salaryCap) {
    const humanDrafters = room.managers.filter((m) => !m.isBot && !m.isHostOnly);
    const activeMgr =
      room.playStyle === 'online'
        ? myManager
        : humanDrafters.find((m) => m.id === localCapMgrId) || humanDrafters[0];

    const selectedIds = activeMgr ? capSelection[activeMgr.id] || [] : [];
    const costMap = new Map<string, number>();
    salaryCap.tiers.forEach((t) => t.players.forEach((p) => costMap.set(p.id, t.cost)));
    const spent = selectedIds.reduce((sum, id) => sum + (costMap.get(id) || 0), 0);
    const remainingCap = salaryCap.cap - spent;
    const need = room.settings.rosterSize;
    const isLocked = Boolean(activeMgr?.hasLockedCap);

    const togglePick = (pid: string, cost: number) => {
      if (!activeMgr || isLocked) return;
      const cur = capSelection[activeMgr.id] || [];
      if (cur.includes(pid)) {
        setCapSelection((prev) => ({ ...prev, [activeMgr.id]: cur.filter((x) => x !== pid) }));
      } else if (cur.length < need && spent + cost <= salaryCap.cap) {
        setCapSelection((prev) => ({ ...prev, [activeMgr.id]: [...cur, pid] }));
      }
    };

    return (
      <div className="rounded-xl border border-zinc-800 bg-[#121419] p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.2em] text-lime-300">
              <Wallet className="h-3.5 w-3.5" /> Salary Cap Builder • Pick {need} Players
            </div>
            <h2 className="font-display text-2xl font-bold uppercase text-white sm:text-3xl">
              Build Under ${salaryCap.cap} Cap
            </h2>
          </div>
          <div className="flex items-center gap-3">
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/50 px-3 py-1.5 text-center">
              <div className="font-mono-num text-xl font-extrabold text-emerald-300">${remainingCap}</div>
              <div className="text-[9px] font-bold uppercase text-emerald-200/70">Left</div>
            </div>
            <div className="flex items-center gap-1 font-mono-num text-lg font-extrabold text-amber-300">
              <Timer className="h-4 w-4" /> {salaryCap.timeLeft}s
            </div>
          </div>
        </div>

        {/* Local Manager Switcher */}
        {room.playStyle === 'local' && humanDrafters.length > 1 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {humanDrafters.map((m) => (
              <button
                key={m.id}
                onClick={() => setLocalCapMgrId(m.id)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-extrabold uppercase ${
                  activeMgr?.id === m.id
                    ? 'border-lime-400 bg-lime-500/20 text-lime-200'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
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
                className="rounded-lg bg-slate-900/90 py-1 text-center font-display text-xs font-bold uppercase text-amber-300"
              >
                {pos}
              </div>
            ))}
          </div>
          {salaryCap.tiers.map((tier) => (
            <div key={tier.cost} className="rounded-2xl border border-slate-800 bg-slate-950/75 p-2.5">
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="rounded-md bg-amber-500/20 px-2 py-0.5 font-mono-num text-xs font-extrabold text-amber-300">
                  ${tier.cost} TIER
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{tier.label}</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                {tier.players.map((p) => {
                  const picked = selectedIds.includes(p.id);
                  const disabled = isLocked || (!picked && (selectedIds.length >= need || spent + tier.cost > salaryCap.cap));
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => togglePick(p.id, tier.cost)}
                      className={`flex flex-col items-center rounded-xl border p-2 text-center transition ${
                        picked
                          ? 'border-lime-400 bg-lime-500/20 ring-1 ring-lime-400'
                          : 'border-slate-800 bg-slate-900/80 hover:border-slate-600'
                      } disabled:opacity-35`}
                    >
                      <PlayerAvatar player={p} size="sm" />
                      <div className="mt-1 line-clamp-1 text-[11px] font-bold text-white">{p.name}</div>
                      <div className="text-[9px] font-semibold text-slate-400">
                        {p.primaryPos}
                        {showRatings && p.ovr !== undefined && (
                          <>
                            {' '}• <span className="text-amber-300">{p.ovr}</span>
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

        {/* Lock In Footer */}
        {activeMgr && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-950/85 p-3">
            <div className="text-xs font-bold text-slate-300">
              {activeMgr.name}: <span className="text-white">{selectedIds.length}/{need}</span> selected •{' '}
              <span className="font-mono-num text-emerald-400">${spent}/${salaryCap.cap}</span>
            </div>
            {isLocked ? (
              <span className="rounded-xl bg-emerald-500/20 px-4 py-2 text-xs font-extrabold uppercase text-emerald-300">
                Squad Locked In ✓
              </span>
            ) : (
              <button
                disabled={selectedIds.length !== need || spent > salaryCap.cap}
                onClick={() => onSubmitSalaryCap(activeMgr.id, selectedIds)}
                className="rounded-xl bg-lime-400 px-5 py-2 text-xs font-extrabold uppercase tracking-wider text-slate-950 hover:bg-lime-300 disabled:opacity-35"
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
                  m.hasLockedCap ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'
                }`}
              >
                {m.name}: {m.hasLockedCap ? 'Locked ✓' : 'Building...'}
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
    const canAct = activeMgr && (room.playStyle === 'local' || activeMgr.isYou) && !activeMgr.isBot;

    return (
      <div className="rounded-xl border border-zinc-800 bg-[#121419] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-rose-300">
              Random Team Snake • Pick {snake.pickIndex + 1} of {snake.totalPicks}
            </div>
            <h2 className="font-display text-3xl font-bold uppercase text-white">
              {activeTurn?.managerName}’s Turn
            </h2>
          </div>
          {activeMgr && !activeMgr.wildcardUsed && snake.status === 'awaiting-pick' && canAct && (
            <button
              onClick={onWildcard}
              className="flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3 py-2 text-xs font-extrabold uppercase text-amber-300 transition hover:bg-amber-500/25"
            >
              <Shuffle className="h-3.5 w-3.5" /> Wildcard Re-Spin (1x)
            </button>
          )}
        </div>

        {/* Wheel Display */}
        <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800 bg-slate-950/80 p-6">
          <div
            className={`flex h-36 w-36 flex-col items-center justify-center rounded-full border-4 shadow-2xl transition-all duration-300 ${
              snake.spinning ? 'scale-105 animate-pulse' : ''
            }`}
            style={{
              borderColor: snake.currentTeam && !snake.spinning ? snake.currentTeam.accent : '#F59E0B',
              background:
                snake.currentTeam && !snake.spinning
                  ? `radial-gradient(circle, ${snake.currentTeam.color}, #0B1120 90%)`
                  : 'radial-gradient(circle, #1E293B, #090D16 90%)',
            }}
          >
            <span className="font-display text-4xl font-bold tracking-wider text-white">
              {snake.status === 'awaiting-spin' ? 'NBA' : wheelLabel}
            </span>
            {snake.currentTeam && !snake.spinning && (
              <span className="text-[11px] font-bold uppercase tracking-widest text-amber-200">
                {snake.currentTeam.name}
              </span>
            )}
          </div>

          {snake.status === 'awaiting-spin' && (
            <button
              disabled={!canAct}
              onClick={() => onSpinWheel(activeMgr?.id)}
              className="mt-5 flex items-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-rose-500 px-8 py-3.5 font-display text-xl font-bold uppercase tracking-wider text-slate-950 shadow-lg transition hover:scale-105 disabled:opacity-45"
            >
              <Shuffle className="h-5 w-5" />
              {canAct ? 'Spin NBA Team Wheel' : `Waiting for ${activeTurn?.managerName}...`}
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
            <div className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-400">
              Select a {snake.currentTeam.name} player ({snake.availablePlayers.length} available)
            </div>
            <div className="grid max-h-[360px] gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
              {snake.availablePlayers.map((p) => (
                <button
                  key={p.id}
                  disabled={!canAct}
                  onClick={() => onPickSnake(p.id, selectedSlotIdx)}
                  className="flex items-center gap-3 rounded-2xl border border-slate-800 bg-slate-950/75 p-3 text-left transition hover:border-amber-400 hover:bg-slate-900 disabled:opacity-50"
                >
                  <PlayerAvatar player={p} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-lg font-bold uppercase text-white">
                      {p.name}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-400">
                      {(p.eligiblePos || [p.primaryPos]).join('/')}{showStats && p.stats?.ppg !== undefined ? ` • ${p.stats.ppg} PPG` : ''}
                    </div>
                  </div>
                  {showRatings && p.ovr !== undefined && (
                    <div className="font-mono-num text-lg font-extrabold text-amber-400">{p.ovr}</div>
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
      <div className="rounded-xl border border-zinc-800 bg-[#121419] p-5">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-violet-300">
              Auctioneer Console
            </div>
            <h2 className="font-display text-2xl font-bold uppercase text-white">
              {room.isCustomHostViewer ? 'Put the Next Player on the Block' : 'Waiting for Host to Announce Player...'}
            </h2>
          </div>
          {room.isCustomHostViewer && (
            <button
              onClick={() => onHostPutPlayer({ playerId: 'AUTO' })}
              className="rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-slate-950 hover:bg-amber-300"
            >
              Auto-Draw Next
            </button>
          )}
        </div>

        {room.isCustomHostViewer && (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Optional Custom Clue (for Blind Clue mode)
              </label>
              <input
                type="text"
                maxLength={140}
                value={hostCustomClue}
                onChange={(e) => setHostCustomClue(e.target.value)}
                placeholder='e.g. "ChatGPT", "2003 top 3 pick", "EuroLeague MVP"...'
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
              />
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="relative mb-2">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  value={hostSearch}
                  onChange={(e) => setHostSearch(e.target.value)}
                  placeholder="Search 360+ players..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-900 py-2 pl-9 pr-3 text-sm text-white focus:border-amber-400 focus:outline-none"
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
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/90 px-3 py-2 text-left transition hover:border-amber-400"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-white">{item.name}</div>
                      <div className="text-[10px] text-slate-400">
                        {item.team} • {item.primaryPos}
                        {showRatings && item.tier ? ` • Tier ${item.tier}` : ''}
                      </div>
                    </div>
                    {showRatings && item.ovr !== undefined && (
                      <span className="font-mono-num text-sm font-bold text-amber-400">{item.ovr}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            {/* Or type a completely custom player */}
            <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-800 bg-slate-950/70 p-3">
              <input
                type="text"
                placeholder="Or custom player name..."
                value={hostCustomName}
                onChange={(e) => setHostCustomName(e.target.value)}
                className="min-w-[160px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
              />
              <select
                value={hostCustomPos}
                onChange={(e) => setHostCustomPos(e.target.value)}
                className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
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
                className="rounded-xl bg-violet-500 px-4 py-2 text-xs font-extrabold uppercase text-white hover:bg-violet-400 disabled:opacity-40"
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
    <div
      className={`relative overflow-hidden rounded-xl border bg-[#121419] p-4 transition-all sm:p-5 ${
        urgent
          ? 'border-red-500/70 animate-urgent'
          : isForceActive
          ? 'border-rose-500/60'
          : 'border-slate-800'
      }`}
    >
      {/* Top Status + Shot Clock */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono-num text-[11px] font-bold uppercase text-slate-300">
            Lot #{auction.roundNumber}
          </span>
          <span
            className={`rounded-lg px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider ${
              auction.status === 'sold' || auction.status === 'sealed-revealed'
                ? 'bg-emerald-500/20 text-emerald-300 animate-gavel-slam'
                : isForceActive
                ? 'bg-rose-500/25 text-rose-200 border border-rose-500/40'
                : urgent
                ? 'bg-red-500/25 text-red-200'
                : 'bg-amber-500/15 text-amber-300'
            }`}
          >
            {auction.phaseLabel}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {showBonusClue && (
            <button
              onClick={onBonusClue}
              className="flex items-center gap-1 rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-300 transition hover:bg-sky-500/25"
            >
              <Lightbulb className="h-3.5 w-3.5" /> Bonus Clue
            </button>
          )}
          {isTurnBasedOpen ? (
            <div
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono-num text-sm font-extrabold sm:text-base ${
                isWaitingOnline
                  ? 'border-zinc-700 bg-[#0D0F13] text-zinc-400'
                  : urgent
                  ? 'border-red-500/60 bg-red-500/20 text-red-300'
                  : 'border-[#F97316]/60 bg-[#F97316]/15 text-[#F97316]'
              }`}
            >
              <Timer className="h-4 w-4" />
              <span>
                {room.playStyle === 'online' && isMyTurnOnline
                  ? 'YOUR TURN'
                  : `${auction.activeTurnManagerName}’s Turn`}
              </span>
              <span className={isWaitingOnline ? 'text-zinc-300' : urgent ? 'text-red-200' : 'text-white'}>
                • {auction.timeLeft}s
              </span>
            </div>
          ) : (
            <div className={`flex items-center gap-1.5 font-mono-num text-xl font-extrabold ${urgent ? 'text-red-400' : 'text-white'}`}>
              <Timer className="h-4 w-4 text-amber-400" />
              {auction.timeLeft}s
            </div>
          )}
        </div>
      </div>

      {/* Animated Shot Clock Progress Bar */}
      <div className="mb-4 h-2 w-full overflow-hidden rounded-full bg-slate-950">
        <div
          className={`h-full transition-all duration-700 ease-linear ${
            isWaitingOnline
              ? 'bg-zinc-600'
              : urgent
              ? 'bg-gradient-to-r from-red-600 to-rose-400'
              : isForceActive
              ? 'bg-gradient-to-r from-rose-500 to-orange-400'
              : 'bg-gradient-to-r from-amber-500 to-emerald-400'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Package Deal Dual Card */}
      {auction.isPackageDeal && auction.packagePlayers && auction.packagePlayers.length === 2 && (
        <div className="space-y-2">
          <div className="flex items-center justify-center gap-2 rounded-xl border border-violet-400/50 bg-violet-500/20 py-1.5 text-xs font-extrabold uppercase tracking-[0.2em] text-violet-200">
            <Package className="h-4 w-4 text-violet-300" />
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
        <PlayerCard player={auction.player} variant="stage" hideRatings={!showRatings} hideStats={!showStats} />
      )}

      {/* Team Spin / Draft Class Auction: Spinning Wheel */}
      {(room.settings.mode === 'team-auction' || room.settings.mode === 'draft-class-auction') &&
        auction.status === 'team-spinning' && (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-amber-500/40 bg-slate-950/85 py-10">
          <div className="flex h-36 w-36 animate-pulse flex-col items-center justify-center rounded-full border-4 border-amber-400 bg-gradient-to-br from-slate-800 to-slate-950 shadow-2xl">
            <span className="font-display text-4xl font-bold tracking-wider text-amber-300">
              {wheelLabel}
            </span>
            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
              Spinning
            </span>
          </div>
          <div className="mt-4 text-xs font-bold uppercase tracking-[0.2em] text-amber-300">
            {POOL_LABELS[room.settings.poolPreset].label} Pool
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
            isPicking && pickerMgr && (room.playStyle === 'local' || pickerMgr.isYou) && !pickerMgr.isBot;

          return (
            <div className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-950/85">
              <div
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                style={{ background: `linear-gradient(120deg, ${team.color}, #0B1120 88%)` }}
              >
                <div className="flex items-center gap-3">
                  <div
                    className="flex h-12 w-12 items-center justify-center rounded-xl border-2 font-display text-lg font-bold text-white shadow-lg"
                    style={{ borderColor: team.accent, backgroundColor: '#0A0D14AA' }}
                  >
                    {team.code}
                  </div>
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-200/90">
                      {POOL_LABELS[room.settings.poolPreset].label} • {isPicking ? 'Pick Rights Won!' : 'Auction For Pick Rights'}
                    </div>
                    <h3 className="font-display text-2xl font-bold uppercase leading-none text-white sm:text-3xl">
                      {team.name}
                    </h3>
                  </div>
                </div>
                <span className="rounded-lg border border-white/20 bg-slate-950/60 px-2.5 py-1 text-[11px] font-bold text-white">
                  {teamPlayers.length} Available
                </span>
              </div>

              {isPicking && (
                <div
                  className={`border-b border-slate-800 px-4 py-2.5 text-center text-xs font-extrabold uppercase tracking-wider ${
                    auction.pickForcedByName
                      ? 'bg-rose-950/50 text-rose-200'
                      : 'bg-emerald-950/40 text-emerald-200'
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
                    onClick={() => onPickTeamPlayer(p.id, selectedSlotIdx)}
                    className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition ${
                      canPickNow
                        ? 'cursor-pointer border-amber-400/50 bg-slate-900 hover:border-amber-300 hover:bg-amber-500/15'
                        : 'cursor-default border-slate-800 bg-slate-900/70'
                    }`}
                  >
                    <PlayerAvatar player={p} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-display text-base font-bold uppercase text-white">
                        {p.name}
                      </div>
                      <div className="text-[10px] font-semibold text-slate-400">
                        {(p.eligiblePos || [p.primaryPos]).join('/')}{showStats && p.stats?.ppg !== undefined ? ` • ${p.stats.ppg} PPG • ${p.stats.rings}R` : ''}
                      </div>
                    </div>
                    <div className="text-right">
                      {showRatings && p.ovr !== undefined && (
                        <div className="font-mono-num text-base font-extrabold text-amber-400">{p.ovr}</div>
                      )}
                      {canPickNow && (
                        <div className="text-[9px] font-extrabold uppercase text-emerald-300">Pick</div>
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
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/55 bg-gradient-to-r from-amber-500/20 via-orange-500/10 to-slate-950/90 px-4 py-3.5 animate-slide-up">
          <div>
            <div className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-amber-300">
              Leftover Pick • One By One
            </div>
            <div className="text-sm font-bold text-white sm:text-base">
              <span className="text-amber-300">{auction.highBidderName}</span> gets this player for{' '}
              <span className="font-mono-num text-emerald-400">${auction.highBid}</span>
              {(auction.leftoverRemaining ?? 0) > 0
                ? ` • ${auction.leftoverRemaining} spot${auction.leftoverRemaining === 1 ? '' : 's'} left to deal`
                : ' • Final pick of the draft!'}
            </div>
          </div>
          <button
            onClick={onNextLeftover}
            className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-slate-950 shadow transition hover:bg-amber-300"
          >
            {(auction.leftoverRemaining ?? 0) > 0 ? 'Next Pick →' : 'Finish Draft →'}
          </button>
        </div>
      )}

      {/* Current High Bid Banner (Open/Blind/Stats) */}
      {!isSealed &&
        auction.status !== 'leftover-deal' &&
        auction.status !== 'team-spinning' &&
        auction.status !== 'team-picking' && (
        <div
          className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${
            isForceActive
              ? 'border-rose-500/50 bg-gradient-to-r from-rose-950/70 to-slate-950/80'
              : auction.highBidderId
              ? 'border-emerald-500/40 bg-gradient-to-r from-emerald-950/50 to-slate-950/80'
              : 'border-slate-800 bg-slate-950/75'
          }`}
        >
          <div>
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
              {isForceActive ? (
                <>
                  <Flame className="h-3.5 w-3.5 text-rose-400" /> Current Force Bid
                </>
              ) : (
                <>
                  <Gavel className="h-3.5 w-3.5 text-amber-400" /> Current High Bid
                </>
              )}
            </div>
            <div className="text-sm font-bold text-white sm:text-base">
              {auction.highBidderName ? (
                isForceActive ? (
                  <>
                    <span className="text-rose-300">{auction.highBidderName}</span> is paying to{' '}
                    <span className="font-extrabold uppercase text-amber-300">FORCE</span> on{' '}
                    <span className="text-white">{auction.forceTargetName}</span>
                  </>
                ) : (
                  <>
                    <span className="text-emerald-300">{auction.highBidderName}</span> leads (taking player)
                  </>
                )
              ) : (
                <span className="text-slate-400">No bids yet — open at $1!</span>
              )}
            </div>
          </div>

          <div className="flex items-baseline gap-1">
            <span className="text-xs font-bold uppercase text-slate-400">$</span>
            <span
              className={`font-mono-num text-4xl font-extrabold leading-none ${
                isForceActive ? 'text-rose-400' : auction.highBid > 0 ? 'text-emerald-400' : 'text-slate-500'
              }`}
            >
              {auction.highBid}
            </span>
          </div>
        </div>
      )}

      {/* === ONLINE CONTROLS (SINGLE MANAGER) === */}
      {!isSealed && auction.status === 'open' && room.playStyle === 'online' && myManager && myManager.openSlots > 0 && (
        <div className="mt-4 space-y-3">
          {(() => {
            const isPkg = Boolean(auction.isPackageDeal);
            const needsTwoBlocked = isPkg && myManager.openSlots < 2;
            const isHighLeaderTaking =
              auction.highBidderId === myManager.id && auction.bidIntent === 'take';
            const canAffordNext = myManager.maxLegalBid >= nextMinBid;
            const opps = room.managers.filter(
              (m) => m.id !== myManager.id && !m.isHostOnly && m.openSlots >= (isPkg ? 2 : 1)
            );
            const maxForce = calcMaxForce(myManager);
            const canForce = room.settings.allowForceDump && opps.length > 0 && maxForce >= nextMinBid;
            const targetOpp = opps.find((o) => o.id === forceTargetId) || opps[0];
            const beingTargeted = auction.bidIntent === 'force' && auction.forceTargetId === myManager.id;
            const isFrozen = myManager.frozenUntil > Date.now();
            const frozenSec = isFrozen ? Math.ceil((myManager.frozenUntil - Date.now()) / 1000) : 0;
            const notMyTurn = isWaitingOnline;
            const bidBlocked = isHighLeaderTaking || isFrozen || needsTwoBlocked || notMyTurn;

            const sliderMax = Math.max(nextMinBid, myManager.maxLegalBid);
            const parsedCustom = Math.floor(Number(customAmount));
            const validCustom =
              !Number.isNaN(parsedCustom) &&
              parsedCustom >= nextMinBid &&
              parsedCustom <= myManager.maxLegalBid;
            const sliderVal = validCustom
              ? parsedCustom
              : Math.min(sliderMax, Math.max(nextMinBid, nextMinBid));

            const parsedForceCustom = Math.floor(Number(forceCustomAmount));
            const validForceCustom =
              !Number.isNaN(parsedForceCustom) &&
              parsedForceCustom >= nextMinBid &&
              parsedForceCustom <= maxForce;

            return (
              <>
                {notMyTurn ? (
                  <div className="flex items-center justify-between rounded-xl border border-zinc-700 bg-[#0D0F13] px-3.5 py-2.5 text-xs text-zinc-300">
                    <span>
                      Waiting on <strong className="text-white">{auction.activeTurnManagerName}</strong> — your clock is paused.
                    </span>
                    <span className="rounded bg-zinc-800 px-2 py-0.5 font-mono-num text-[10px] font-bold uppercase text-zinc-400">
                      Turn {auction.timeLeft}s
                    </span>
                  </div>
                ) : isTurnBasedOpen ? (
                  <div className="flex items-center justify-between rounded-xl border border-[#F97316]/50 bg-[#F97316]/12 px-3.5 py-2 text-xs text-orange-100">
                    <span className="font-bold uppercase tracking-wider text-[#F97316]">Your Turn</span>
                    <span className="font-mono-num text-[11px] font-semibold text-zinc-200">
                      Bid, force-dump, or pass ({auction.timeLeft}s)
                    </span>
                  </div>
                ) : null}

                {isFrozen && (
                  <div className="flex items-center justify-center gap-2 rounded-xl border border-sky-400/70 bg-sky-500/25 px-3 py-2 text-center text-xs font-extrabold uppercase tracking-wider text-sky-100 animate-pulse">
                    <Snowflake className="h-4 w-4" />
                    You are FROZEN for {frozenSec}s!
                  </div>
                )}

                {needsTwoBlocked && (
                  <div className="rounded-xl border border-violet-400/50 bg-violet-950/40 px-3 py-2 text-center text-xs font-extrabold uppercase tracking-wider text-violet-200">
                    Need 2 open spots for a Package Deal — you have {myManager.openSlots} left.
                  </div>
                )}

                {beingTargeted && (
                  <div className="rounded-xl border border-rose-400/60 bg-rose-500/20 px-3 py-2 text-center text-xs font-extrabold uppercase tracking-wider text-rose-200 animate-pulse">
                    Warning! {auction.highBidderName} is trying to FORCE this player onto your team! Bid to deflect or keep!
                  </div>
                )}

                {/* 1-Per-Game Power-Ups Bar */}
                {room.settings.powerUpsEnabled && !myManager.powerUpUsed && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/35 bg-sky-950/25 px-3 py-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
                      Your 1x Power-Up
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => onUsePowerUp({ managerId: myManager.id, type: 'respin' })}
                        className="flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 text-[11px] font-extrabold uppercase text-amber-200 hover:bg-amber-500/25"
                      >
                        <RefreshCw className="h-3 w-3" /> Re-Spin / Veto
                      </button>
                      {targetOpp && (
                        <button
                          type="button"
                          onClick={() =>
                            onUsePowerUp({
                              managerId: myManager.id,
                              type: 'freeze',
                              targetManagerId: targetOpp.id,
                            })
                          }
                          className="flex items-center gap-1 rounded-lg border border-sky-400/50 bg-sky-500/20 px-2.5 py-1 text-[11px] font-extrabold uppercase text-sky-100 hover:bg-sky-500/30"
                        >
                          <Snowflake className="h-3 w-3" /> Freeze {targetOpp.name} (6s)
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Target Position Slot Selector */}
                {renderSlotPicker(
                  myManager,
                  selectedSlotIdx,
                  setSelectedSlotIdx,
                  auction.player
                )}

                {/* Uncontested Free Acceptance Banner when opponents all passed at $0 */}
                {auction.uncontestedAcceptorId === myManager.id && !notMyTurn && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/50 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-100">
                    <span>Opponent passed. Take this player free for <strong>$0</strong> or pass to skip.</span>
                    <button
                      type="button"
                      onClick={() => onAcceptFree(myManager.id, selectedSlotIdx)}
                      className="rounded-md bg-emerald-500 px-3.5 py-1.5 font-display text-sm font-bold uppercase text-zinc-950 transition hover:bg-emerald-400"
                    >
                      Accept Free ($0)
                    </button>
                  </div>
                )}

                {/* Quick Bid to TAKE row */}
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { label: `Bid $${nextMinBid}`, amt: nextMinBid },
                    { label: `+$2 ($${auction.highBid + 2})`, amt: auction.highBid + 2 },
                    { label: `+$5 ($${auction.highBid + 5})`, amt: auction.highBid + 5 },
                    ...(myManager.maxLegalBid > nextMinBid
                      ? [{ label: `All-In ($${myManager.maxLegalBid})`, amt: myManager.maxLegalBid }]
                      : []),
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      disabled={bidBlocked || btn.amt > myManager.maxLegalBid}
                      onClick={() => onBid(myManager.id, btn.amt, selectedSlotIdx)}
                      className={`flex-1 rounded-xl px-3 py-2.5 font-mono-num text-xs font-extrabold shadow-lg transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-35 sm:text-sm ${
                        btn.label.startsWith('All-In')
                          ? 'bg-[#F97316] text-zinc-950 hover:bg-orange-400'
                          : 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                      }`}
                    >
                      {btn.label}
                    </button>
                  ))}

                  <button
                    disabled={notMyTurn || auction.highBidderId === myManager.id}
                    onClick={() => onPass(myManager.id)}
                    className={`flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider transition disabled:opacity-35 ${
                      myManager.passedCurrent
                        ? 'border-slate-600 bg-slate-800 text-slate-400'
                        : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-red-400/60 hover:text-red-300'
                    }`}
                  >
                    <Hand className="h-3.5 w-3.5" />
                    {myManager.passedCurrent ? 'Passed' : 'Pass'}
                  </button>
                </div>

                {/* Flexible Exact Bid Slider + Number Input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (validCustom && !bidBlocked) {
                      onBid(myManager.id, parsedCustom, selectedSlotIdx);
                      setCustomAmount('');
                    }
                  }}
                  className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-emerald-500/30 bg-emerald-950/20 px-3 py-2.5"
                >
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                    Exact Bid
                  </span>
                  <input
                    type="range"
                    min={nextMinBid}
                    max={sliderMax}
                    disabled={bidBlocked || !canAffordNext}
                    value={sliderVal}
                    onChange={(e) => setCustomAmount(e.target.value)}
                    className="min-w-[110px] flex-1 accent-emerald-400 disabled:opacity-35"
                  />
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono-num text-sm font-bold text-slate-400">$</span>
                    <input
                      type="number"
                      min={nextMinBid}
                      max={myManager.maxLegalBid}
                      disabled={bidBlocked || !canAffordNext}
                      value={customAmount}
                      onChange={(e) => setCustomAmount(e.target.value)}
                      placeholder={`${nextMinBid}-${myManager.maxLegalBid}`}
                      className="w-20 rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-center font-mono-num text-sm font-bold text-white focus:border-emerald-400 focus:outline-none disabled:opacity-35"
                    />
                    <button
                      type="submit"
                      disabled={bidBlocked || !canAffordNext || !validCustom}
                      className="rounded-xl bg-emerald-400 px-3.5 py-2 font-mono-num text-xs font-extrabold uppercase text-slate-950 hover:bg-emerald-300 disabled:opacity-35"
                    >
                      Bid {validCustom ? `$${parsedCustom}` : ''}
                    </button>
                  </div>
                </form>

                {/* Pay to FORCE on Opponent row */}
                {room.settings.allowForceDump && opps.length > 0 && targetOpp && (
                  <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-rose-500/35 bg-rose-950/25 p-2.5">
                    <div className="flex items-center gap-1.5 px-1 text-[11px] font-extrabold uppercase tracking-wider text-rose-300">
                      <Flame className="h-4 w-4" />
                      Dump on Opponent
                    </div>

                    {opps.length > 1 && (
                      <select
                        value={targetOpp.id}
                        onChange={(e) => setForceTargetId(e.target.value)}
                        className="rounded-lg border border-rose-500/40 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white"
                      >
                        {opps.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name} ({o.openSlots} open)
                          </option>
                        ))}
                      </select>
                    )}

                    <div className="ml-auto flex flex-wrap items-center gap-1.5">
                      {[nextMinBid, auction.highBid + 2].map((amt, i) => (
                        <button
                          key={i}
                          disabled={
                            notMyTurn ||
                            isFrozen ||
                            !canForce ||
                            amt > maxForce ||
                            (auction.highBidderId === myManager.id &&
                              auction.bidIntent === 'force' &&
                              auction.forceTargetId === targetOpp.id)
                          }
                          onClick={() => onForceBid(myManager.id, targetOpp.id, amt)}
                          className="rounded-xl bg-gradient-to-r from-rose-500 to-orange-500 px-3 py-2 font-mono-num text-xs font-extrabold text-white shadow transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          Force {targetOpp.name} (${amt})
                        </button>
                      ))}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (validForceCustom && !isFrozen && canForce) {
                            onForceBid(myManager.id, targetOpp.id, parsedForceCustom);
                            setForceCustomAmount('');
                          }
                        }}
                        className="flex items-center gap-1"
                      >
                        <input
                          type="number"
                          min={nextMinBid}
                          max={maxForce}
                          disabled={isFrozen || !canForce}
                          value={forceCustomAmount}
                          onChange={(e) => setForceCustomAmount(e.target.value)}
                          placeholder="$"
                          className="w-16 rounded-lg border border-rose-500/40 bg-slate-950 px-2 py-1.5 text-center font-mono-num text-xs font-bold text-white focus:border-rose-400 focus:outline-none disabled:opacity-35"
                        />
                        <button
                          type="submit"
                          disabled={
                            notMyTurn ||
                            isFrozen ||
                            !canForce ||
                            !validForceCustom ||
                            (auction.highBidderId === myManager.id &&
                              auction.bidIntent === 'force' &&
                              auction.forceTargetId === targetOpp.id)
                          }
                          className="rounded-lg border border-rose-400/50 bg-rose-500/20 px-2.5 py-1.5 font-mono-num text-xs font-extrabold text-rose-200 hover:bg-rose-500/30 disabled:opacity-35"
                        >
                          Force {validForceCustom ? `$${parsedForceCustom}` : ''}
                        </button>
                      </form>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-400">
                  <span>
                    Your cash: <span className="font-mono-num font-bold text-emerald-400">${myManager.budget}</span>
                    {' '}• Max legal bid: <span className="font-mono-num text-slate-200">${myManager.maxLegalBid}</span>
                  </span>
                  <span>{myManager.openSlots} open spot(s)</span>
                </div>
              </>
            );
          })()}
        </div>
      )}

      {/* === LOCAL / SAME-SCREEN MULTI-MANAGER CONSOLE === */}
      {!isSealed && auction.status === 'open' && room.playStyle === 'local' && (
        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {room.managers
            .filter((m) => !m.isBot && !m.isHostOnly)
            .map((m) => {
              const isPkg = Boolean(auction.isPackageDeal);
              const full = m.openSlots === 0;
              const needsTwoBlocked = isPkg && m.openSlots < 2;
              const isFrozen = m.frozenUntil > Date.now();
              const frozenSec = isFrozen ? Math.ceil((m.frozenUntil - Date.now()) / 1000) : 0;
              const isTurnActive = !activeTurnId || activeTurnId === m.id;
              const isHighTaking = auction.highBidderId === m.id && auction.bidIntent === 'take';
              const bidBlocked = isHighTaking || isFrozen || needsTwoBlocked || !isTurnActive;
              const opps = room.managers.filter(
                (x) => x.id !== m.id && !x.isHostOnly && x.openSlots >= (isPkg ? 2 : 1)
              );
              const chosenOpp = opps.find((o) => o.id === localTargets[m.id]) || opps[0];
              const maxForce = calcMaxForce(m);
              const rawAmt = localBidInputs[m.id] ?? '';
              const parsedAmt = Math.floor(Number(rawAmt));
              const validAmt =
                !Number.isNaN(parsedAmt) &&
                parsedAmt >= nextMinBid &&
                parsedAmt <= m.maxLegalBid;
              const forceAmt = !rawAmt
                ? nextMinBid
                : !Number.isNaN(parsedAmt) && parsedAmt >= nextMinBid
                ? parsedAmt
                : nextMinBid;
              const canForceAmt = isTurnActive && !isFrozen && Boolean(chosenOpp) && forceAmt <= maxForce;

              return (
                <div
                  key={m.id}
                  className={`rounded-2xl border p-3 transition ${
                    isTurnActive && isTurnBasedOpen
                      ? 'border-[#F97316] bg-orange-950/20 ring-1 ring-[#F97316]/40'
                      : auction.highBidderId === m.id
                      ? isForceActive
                        ? 'border-rose-500/60 bg-rose-950/30'
                        : 'border-emerald-500/60 bg-emerald-950/25'
                      : isFrozen
                      ? 'border-sky-400/60 bg-sky-950/25'
                      : !isTurnActive && isTurnBasedOpen
                      ? 'border-slate-800/80 bg-slate-950/60 opacity-60'
                      : 'border-slate-800 bg-slate-950/75'
                  }`}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate font-display text-base font-bold uppercase text-white">
                        {m.name}
                      </span>
                      {isTurnBasedOpen && isTurnActive && (
                        <span className="shrink-0 rounded bg-[#F97316]/25 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#F97316]">
                          Your Turn
                        </span>
                      )}
                      {isTurnBasedOpen && !isTurnActive && !full && (
                        <span className="shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-zinc-400">
                          Waiting
                        </span>
                      )}
                      {isFrozen && (
                        <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-sky-500/25 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-sky-200">
                          <Snowflake className="h-2.5 w-2.5" /> {frozenSec}s
                        </span>
                      )}
                    </div>
                    <span
                      className={`font-mono-num text-sm font-extrabold ${
                        m.budget === 0 ? 'text-red-400' : m.budget <= 4 ? 'text-amber-400' : 'text-emerald-400'
                      }`}
                    >
                      ${m.budget}
                    </span>
                  </div>

                  {full ? (
                    <div className="text-center text-xs font-bold uppercase text-slate-500">Roster Full</div>
                  ) : (
                    <div className="space-y-2">
                      {needsTwoBlocked && (
                        <div className="rounded-lg border border-violet-400/40 bg-violet-950/40 px-2 py-1 text-center text-[10px] font-bold uppercase text-violet-200">
                          Need 2 spots for Package Deal
                        </div>
                      )}

                      {/* Target Slot Selector */}
                      {renderSlotPicker(
                        m,
                        localSlotByMgr[m.id] ?? null,
                        (idx) => setLocalSlotByMgr((prev) => ({ ...prev, [m.id]: idx })),
                        auction.player,
                        true
                      )}

                      {/* Uncontested Free Acceptance when opponents passed at $0 */}
                      {auction.uncontestedAcceptorId === m.id && isTurnActive && (
                        <button
                          type="button"
                          onClick={() => onAcceptFree(m.id, localSlotByMgr[m.id] ?? null)}
                          className="w-full rounded-lg bg-emerald-500 py-2 font-display text-sm font-bold uppercase tracking-wide text-zinc-950 transition hover:bg-emerald-400"
                        >
                          Accept Free ($0)
                        </button>
                      )}

                      {/* Quick Bids */}
                      <div className="flex flex-wrap gap-1">
                        <button
                          disabled={bidBlocked || m.maxLegalBid < nextMinBid}
                          onClick={() => onBid(m.id, nextMinBid, localSlotByMgr[m.id] ?? null)}
                          className="flex-1 rounded-lg bg-emerald-500 py-1.5 font-mono-num text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-35"
                        >
                          ${nextMinBid}
                        </button>
                        <button
                          disabled={bidBlocked || m.maxLegalBid < auction.highBid + 2}
                          onClick={() => onBid(m.id, auction.highBid + 2, localSlotByMgr[m.id] ?? null)}
                          className="rounded-lg bg-emerald-500/20 px-2 py-1.5 font-mono-num text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-35"
                        >
                          +$2
                        </button>
                        <button
                          disabled={bidBlocked || m.maxLegalBid < auction.highBid + 5}
                          onClick={() => onBid(m.id, auction.highBid + 5, localSlotByMgr[m.id] ?? null)}
                          className="rounded-lg bg-emerald-500/20 px-2 py-1.5 font-mono-num text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-35"
                        >
                          +$5
                        </button>
                        {m.maxLegalBid > nextMinBid && (
                          <button
                            disabled={bidBlocked}
                            onClick={() => onBid(m.id, m.maxLegalBid, localSlotByMgr[m.id] ?? null)}
                            className="rounded-lg bg-amber-400/90 px-2 py-1.5 font-mono-num text-[11px] font-extrabold text-slate-950 hover:bg-amber-300 disabled:opacity-35"
                          >
                            All-In
                          </button>
                        )}
                        <button
                          disabled={!isTurnActive || auction.highBidderId === m.id}
                          onClick={() => onPass(m.id)}
                          className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-[11px] font-bold text-slate-300 hover:border-red-400/50 disabled:opacity-35"
                        >
                          Pass
                        </button>
                      </div>

                      {/* Flexible Exact Amount + Dump Row */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (validAmt && !bidBlocked) {
                            onBid(m.id, parsedAmt, localSlotByMgr[m.id] ?? null);
                            setLocalBidInputs((prev) => ({ ...prev, [m.id]: '' }));
                          }
                        }}
                        className="flex flex-wrap items-center gap-1"
                      >
                        <input
                          type="number"
                          min={nextMinBid}
                          max={m.maxLegalBid}
                          disabled={bidBlocked && !canForceAmt}
                          value={rawAmt}
                          onChange={(e) => setLocalBidInputs((prev) => ({ ...prev, [m.id]: e.target.value }))}
                          placeholder="$ Amt"
                          className="w-16 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-center font-mono-num text-xs font-bold text-white focus:border-emerald-400 focus:outline-none disabled:opacity-35"
                        />
                        <button
                          type="submit"
                          disabled={bidBlocked || !validAmt}
                          className="rounded-lg border border-emerald-500/40 bg-emerald-500/20 px-2 py-1 text-[10px] font-extrabold uppercase text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-35"
                        >
                          Bid
                        </button>
                        {room.settings.allowForceDump && chosenOpp && (
                          <>
                            {opps.length > 1 && (
                              <select
                                value={chosenOpp.id}
                                onChange={(e) => setLocalTargets((prev) => ({ ...prev, [m.id]: e.target.value }))}
                                className="max-w-[92px] rounded-lg border border-rose-500/40 bg-slate-900 px-1.5 py-1 text-[10px] font-bold text-white"
                              >
                                {opps.map((o) => (
                                  <option key={o.id} value={o.id}>{o.name}</option>
                                ))}
                              </select>
                            )}
                            <button
                              type="button"
                              disabled={
                                !canForceAmt ||
                                (auction.highBidderId === m.id &&
                                  auction.bidIntent === 'force' &&
                                  auction.forceTargetId === chosenOpp.id)
                              }
                              onClick={() => {
                                onForceBid(m.id, chosenOpp.id, forceAmt);
                                setLocalBidInputs((prev) => ({ ...prev, [m.id]: '' }));
                              }}
                              className="ml-auto rounded-lg bg-rose-500/90 px-2 py-1 text-[10px] font-extrabold text-white hover:bg-rose-400 disabled:opacity-35"
                              title={`Pay $${forceAmt} to force onto ${chosenOpp.name}`}
                            >
                              Dump ${forceAmt}→
                            </button>
                          </>
                        )}
                      </form>

                      {/* Local 1x Power-Ups Row */}
                      {room.settings.powerUpsEnabled && !m.powerUpUsed && (
                        <div className="flex flex-wrap gap-1 border-t border-slate-800/80 pt-1.5">
                          <button
                            type="button"
                            onClick={() => onUsePowerUp({ managerId: m.id, type: 'respin' })}
                            className="flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-[10px] font-extrabold uppercase text-amber-200 hover:bg-amber-500/20"
                          >
                            <RefreshCw className="h-2.5 w-2.5" /> 1x Re-Spin
                          </button>
                          {chosenOpp && (
                            <button
                              type="button"
                              onClick={() =>
                                onUsePowerUp({
                                  managerId: m.id,
                                  type: 'freeze',
                                  targetManagerId: chosenOpp.id,
                                })
                              }
                              className="flex items-center gap-1 rounded-md border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-extrabold uppercase text-sky-200 hover:bg-sky-500/25"
                            >
                              <Snowflake className="h-2.5 w-2.5" /> Freeze {chosenOpp.name}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}

      {/* === SEALED-BID PANEL === */}
      {isSealed && (
        <div className="mt-4 rounded-2xl border border-violet-500/40 bg-violet-950/20 p-4">
          {auction.status === 'sealed-open' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-violet-300">
                  <Lock className="h-4 w-4" /> Lock In Your Secret Bid (Revealed Together!)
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
                      onClick={() => onUsePowerUp({ managerId: respinMgr.id, type: 'respin' })}
                      className="flex items-center gap-1 rounded-lg border border-amber-400/50 bg-amber-500/15 px-2.5 py-1 text-[10px] font-extrabold uppercase text-amber-200 hover:bg-amber-500/25"
                    >
                      <RefreshCw className="h-3 w-3" /> {room.playStyle === 'local' ? `${respinMgr.name}: ` : ''}1x Re-Spin
                    </button>
                  );
                })()}
              </div>

              {(room.playStyle === 'online'
                ? myManager && myManager.openSlots > 0
                  ? [myManager]
                  : []
                : room.managers.filter((m) => !m.isBot && !m.isHostOnly && m.openSlots > 0)
              ).map((m) => {
                const locked = m.hasSubmittedSealed;
                const val = sealedInputs[m.id] ?? '';
                return (
                  <form
                    key={m.id}
                    onSubmit={(e) => {
                      e.preventDefault();
                      onSealedBid(m.id, Number(val || 0), localSlotByMgr[m.id] ?? null);
                    }}
                    className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/80 p-3"
                  >
                    <span className="font-bold text-white">{m.name}</span>
                    <span className="font-mono-num text-xs text-emerald-400">(max ${m.maxLegalBid})</span>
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
                      <span className="ml-auto rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-extrabold uppercase text-emerald-300">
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
                          placeholder="0"
                          className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-center font-mono-num text-sm font-bold text-white focus:border-violet-400 focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="rounded-lg bg-violet-500 px-3.5 py-1.5 text-xs font-extrabold uppercase text-white hover:bg-violet-400"
                        >
                          Lock Bid
                        </button>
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
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {m.name}: {m.hasSubmittedSealed ? 'Locked ✓' : 'Thinking...'}
                    </span>
                  ))}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-300">
                <Lock className="h-4 w-4 text-[#F97316]" /> Sealed bids revealed
              </div>
              {(auction.sealedResults || []).map((r, idx) => (
                <div
                  key={r.managerId}
                  className={`flex items-center justify-between rounded-xl border px-3.5 py-2 ${
                    idx === 0
                      ? 'border-amber-400/60 bg-amber-500/15 text-white'
                      : 'border-slate-800 bg-slate-950/70 text-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-2 font-bold">
                    {idx === 0 && <Trophy className="h-4 w-4 text-amber-400" />}
                    {r.managerName}
                  </span>
                  <span className="font-mono-num text-lg font-extrabold text-emerald-400">
                    ${r.amount}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Recent Bid Ticker */}
      {!isSealed && auction.bidsHistory.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          {auction.bidsHistory.slice(0, 5).map((b, i) => (
            <span
              key={b.id}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                b.intent === 'force'
                  ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                  : i === 0
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                  : 'border-slate-800 bg-slate-950/70 text-slate-400'
              }`}
            >
              {b.managerName} ${b.amount}
              {b.intent === 'force' && b.targetName ? ` → FORCE ${b.targetName}` : ''}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
