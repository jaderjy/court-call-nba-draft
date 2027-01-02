import { useState, useEffect, useRef } from 'react';
import {
  Bell,
  BellOff,
  Bot,
  ChevronDown,
  Flame,
  Hand,
  HelpCircle,
  Lightbulb,
  Lock,
  MessageSquare,
  Package,
  Pause,
  Play,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Shuffle,
  Snowflake,
  Timer,
  Trophy,
  Wallet,
} from 'lucide-react';
import { AutoSetScope, ManagerState, POOL_LABELS, RoomState } from '../types';
import { shouldIgnoreGlobalShortcut } from '../../shared/keyboardGuards.js';
import { PlayerAvatar, PlayerCard } from './PlayerCard';
import { DraftStageShell, StageFeed } from './DraftStageShell';
import { BidSlider, ManagerRail, PhoneSheet, PhoneTicker } from './PhoneDraft';
import { RosterBoard } from './RosterBoard';
import { usePhoneLayout } from '../utils/usePhoneLayout';
import { lastNameOf } from '../utils/playerName';
import { CONTAINER } from '../utils/layout';
import { getAuctionTurn, isWaitingOpponent } from '../utils/draftTurn';
import { useTurnTip } from '../utils/firstDraftTips';
import { FirstDraftTip } from './FirstDraftTip';
import { isTurnChimeOn, setTurnChimeOn } from '../utils/turnChime';
import { formatPositions, slotPenalty } from '../utils/positions';
import { preloadPostDraft, scheduleIdlePreload } from '../utils/preloadRoutes';
import { formatTeamOvr } from '../utils/formatOvr';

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
  onAutoOptimize?: (managerId: string, scope?: AutoSetScope) => void;
  onSetMinutes?: (managerId: string, minutesBySlot: number[]) => void;
  onSendChat?: (text: string) => void;
  onSendReaction?: (emoji: string) => void;
  fullStageLayout?: boolean;
}

const getForceBailoutCost = (amt: number) => ((Number(amt) || 0) <= 2 ? 1 : 2);
const QUICK_REACTIONS = ['🔥', '💀', '😂', '💸', '🧱', '👑'] as const;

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
  onAutoOptimize,
  onSetMinutes,
  onSendChat,
  onSendReaction,
  fullStageLayout = false,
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

  // Tactile stepper max-shake feedback
  const [shakeTick, setShakeTick] = useState(0);
  const [isShaking, setIsShaking] = useState(false);

  // Utility bar: expandable Draft Log drawer + inline Room Chat + Reaction popover
  const [logOpen, setLogOpen] = useState(false);
  const [chatText, setChatText] = useState('');
  const [chatFocused, setChatFocused] = useState(false);
  const [hasUnreadChat, setHasUnreadChat] = useState(false);
  const [reactionsOpen, setReactionsOpen] = useState(false);
  const [floatEmoji, setFloatEmoji] = useState<{ id: number; emoji: string } | null>(null);
  const lastChatCountRef = useRef((room.chat || []).length);
  const floatSeqRef = useRef(0);
  const isPhone = usePhoneLayout();
  const turnTip = useTurnTip(room);
  // Phone drawer: 'feed' for the bid log and chat, otherwise the manager whose roster is open
  const [phoneSheet, setPhoneSheet] = useState<string | null>(null);
  const [seenChatId, setSeenChatId] = useState<string | null>(() => room.chat?.[room.chat.length - 1]?.id ?? null);
  const [chimeOn, setChimeOn] = useState(isTurnChimeOn);

  const auction = room.auction;
  const snake = room.snake;
  const salaryCap = room.salaryCap;
  const showRatings = room.settings.showRatings !== false;
  const showStats = room.settings.showStats !== false;
  const myManager: ManagerState | undefined =
    room.playStyle === 'online'
      ? room.managers.find((m) => m.isYou && !m.isBot && !m.isHostOnly)
      : undefined;

  useEffect(() => scheduleIdlePreload(preloadPostDraft, 1200), []);

  // Track incoming chat messages when the user is actively typing in chat input
  const chatPolicy = room.chatPolicy ?? { canChat: true, canReact: true, reason: null };
  const chatList = room.chat || [];
  useEffect(() => {
    const prev = lastChatCountRef.current;
    if (chatList.length > prev) {
      const latest = chatList[chatList.length - 1];
      if (chatFocused && latest && !latest.isYou) {
        setHasUnreadChat(true);
      }
    }
    lastChatCountRef.current = chatList.length;
  }, [chatList.length, chatFocused, chatList]);

  useEffect(() => {
    if (!isShaking) return;
    const t = window.setTimeout(() => setIsShaking(false), 240);
    return () => window.clearTimeout(t);
  }, [isShaking, shakeTick]);

  const triggerMaxShake = () => {
    setShakeTick((n) => n + 1);
    setIsShaking(true);
  };

  // Reset per-round bid inputs when a new lot starts or room changes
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

  const handleChatSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleaned = chatText.trim();
    if (!cleaned || !onSendChat || !chatPolicy.canChat) return;
    onSendChat(cleaned.slice(0, 120));
    setChatText('');
    setHasUnreadChat(false);
  };

  const handleReactionPick = (emoji: string) => {
    setReactionsOpen(false);
    if (!onSendReaction || !chatPolicy.canReact) return;
    onSendReaction(emoji);
    floatSeqRef.current += 1;
    const id = floatSeqRef.current;
    setFloatEmoji({ id, emoji });
    window.setTimeout(() => {
      setFloatEmoji((cur) => (cur?.id === id ? null : cur));
    }, 950);
  };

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
      <div
        className={`hd-slot-row flex flex-wrap items-center gap-1.5 ${
          compact
            ? 'pt-0.5'
            : 'rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-2.5 py-2'
        }`}
      >
        <span className="mr-0.5 font-mono-num text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
          Slot
        </span>
        <button
          type="button"
          onClick={() => onSelect(null)}
          className={`hd-slot-chip rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
            effective === null
              ? 'hd-slot-chip--auto'
              : 'border-[var(--border-subtle)] bg-[var(--surface-pill)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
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
              className={`hd-slot-chip rounded-md border px-2 py-0.5 font-display text-[11px] font-bold uppercase ${
                active
                  ? 'hd-slot-chip--auto'
                  : fit === 'natural'
                  ? 'hd-slot-chip--natural'
                  : fit === 'oop'
                  ? 'hd-slot-chip--oop'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-pill)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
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
              {fit === 'oop' && room.settings.oopPenaltyEnabled && !active ? ` ${slotPenalty(previewPlayer, s.slotType)}` : ''}
            </button>
          );
        })}
        {room.settings.oopPenaltyEnabled &&
          openSlots.some((s) => slotMatchesPlayer(s.slotType, previewPlayer) === 'oop') && (
            <span className="hd-slot-note">Rating lost out of position</span>
          )}
      </div>
    );
  };

  // Compact side manager card for balanced 3-column bottom stage layout
  const renderStageManagerCard = (m: ManagerState | undefined, label: string, previewPlayer?: any | null) => {
    if (!m) {
      return (
        <div className="hd-mgr-panel flex min-h-[240px] items-center justify-center p-4 text-xs text-[var(--text-tertiary)]">
          Waiting for opponent…
        </div>
      );
    }
    const isOnClock = room.auction?.status === 'open' && room.auction.activeTurnManagerId === m.id;
    const isLeading = room.auction?.highBidderId === m.id && room.auction.status === 'open';
    const isForcing = isLeading && room.auction?.bidIntent === 'force';
    const filledCount = m.roster.length - m.openSlots;
    const turn = getAuctionTurn(room);
    const isWaitingOpp = isWaitingOpponent(room, m);

    return (
      <div
        className={`hd-mgr-panel ${
          isOnClock
            ? 'hd-mgr-panel--active'
            : isForcing
            ? 'hd-mgr-panel--forcing'
            : isWaitingOpp
            ? `hd-mgr-panel--waiting ${isLeading ? 'hd-mgr-panel--leading' : ''}`
            : isLeading
            ? 'hd-mgr-panel--leading'
            : ''
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-hover)] px-3.5 py-2.5">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate font-display text-lg font-bold uppercase tracking-wide text-[var(--text-primary)]">
                {m.name}
              </span>
              {m.isBot && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded border border-[var(--border-subtle)] bg-[var(--surface-pill)] px-1.5 py-0.5 font-mono-num text-[11px] font-semibold uppercase text-[var(--text-tertiary)]">
                  <Bot className="h-2.5 w-2.5" /> CPU
                </span>
              )}
              {isOnClock && (
                <span className="hd-turn-pill">{turn?.isYours ? 'Your Turn' : 'On Clock'}</span>
              )}
            </div>
            <div className="font-mono-num text-[11px] font-medium uppercase tracking-wider text-[var(--text-tertiary)]">
              {label} · {filledCount}/{m.roster.length} Filled
              {showRatings && m.metrics && m.metrics.teamOvr > 0 ? ` · ${formatTeamOvr(m.metrics.teamOvr)} OVR` : ''}
            </div>
          </div>

          <div className="shrink-0 rounded-lg border border-[var(--accent-success)]/40 bg-[var(--accent-success)]/12 px-2.5 py-1 text-right">
            <div className="font-mono-num text-base font-bold leading-none text-[var(--accent-success)]">
              ${m.budget}
            </div>
            <div className="mt-0.5 font-mono-num text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-success)]/85">
              Cash
            </div>
          </div>
        </div>

        <div className="hd-mgr-slots-grid">
          {m.roster.map((slot) => {
            const p = slot.pick?.player;
            const isHidden = p?.isHidden;
            const fitHint = !p ? slotMatchesPlayer(slot.slotType, previewPlayer) : 'neutral';
            const lastName = p?.name ? p.name.split(/\s+/).slice(-1)[0] : '';
            return (
              <div
                key={slot.slotIndex}
                className={`hd-mgr-slot-tile ${
                  p
                    ? 'hd-mgr-slot-filled'
                    : fitHint === 'natural'
                    ? 'hd-mgr-slot-empty hd-mgr-slot-natural'
                    : 'hd-mgr-slot-empty'
                }`}
                title={p ? `${slot.slotType}: ${p.name}` : `${slot.slotType}: Open`}
              >
                <span className="hd-mgr-slot-pos font-display">
                  {slot.slotType}
                </span>
                {!p ? (
                  <span className="hd-mgr-slot-open font-mono-num">
                    {fitHint === 'natural' ? 'FIT' : 'OPEN'}
                  </span>
                ) : isHidden ? (
                  <div className="hd-mgr-slot-filled-body">
                    <HelpCircle className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                    <span className="hd-mgr-slot-price font-mono-num">
                      {slot.pick?.source === 'forced' ? 'FRC' : `$${slot.pick?.pricePaid ?? 0}`}
                    </span>
                  </div>
                ) : (
                  <div className="hd-mgr-slot-filled-body">
                    <PlayerAvatar player={p} size="xs" />
                    <span className="hd-mgr-slot-name">{lastName}</span>
                    <span className="hd-mgr-slot-price font-mono-num">
                      {slot.pick?.source === 'forced' ? 'FRC' : `$${slot.pick?.pricePaid ?? 0}`}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const renderChatControls = () => {
    const chimeLabel = chimeOn ? 'Turn chime on' : 'Turn chime off';
    return (
      <div className="relative flex w-full items-center gap-1.5 sm:w-auto">
        {floatEmoji && (
          <span key={floatEmoji.id} className="hd-float-reaction" aria-hidden="true">
            {floatEmoji.emoji}
          </span>
        )}

        <form onSubmit={handleChatSubmit} className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-initial">
          <input
            type="text"
            maxLength={120}
            value={chatText}
            onFocus={() => {
              setChatFocused(true);
              setHasUnreadChat(false);
            }}
            onBlur={() => setChatFocused(false)}
            onChange={(e) => setChatText(e.target.value)}
            placeholder={
              !onSendChat
                ? 'Chat unavailable'
                : !chatPolicy.canChat
                ? chatPolicy.reason || 'Chat muted'
                : 'Message room...'
            }
            title={!chatPolicy.canChat ? chatPolicy.reason || 'Chat muted' : undefined}
            disabled={!onSendChat || !chatPolicy.canChat}
            aria-label="Message room"
            className="h-9 min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-court)] focus:outline-none disabled:opacity-60 sm:w-72"
          />
          <button
            type="submit"
            disabled={!onSendChat || !chatPolicy.canChat || !chatText.trim()}
            className="hd-tactile-btn inline-flex h-9 shrink-0 items-center hd-bid-cta gap-1 rounded-lg px-3 text-xs font-bold uppercase tracking-wider transition"
          >
            <Send className="h-3 w-3" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            setTurnChimeOn(!chimeOn);
            setChimeOn(!chimeOn);
          }}
          aria-pressed={chimeOn}
          aria-label={chimeLabel}
          title={chimeLabel}
          className="hd-tactile-btn inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-pill)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
        >
          {chimeOn ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
        </button>

        <div className="relative shrink-0">
          <button
            type="button"
            disabled={!onSendReaction || !chatPolicy.canReact}
            title={!chatPolicy.canReact ? chatPolicy.reason || 'Reactions muted' : 'Send quick reaction'}
            aria-label="Send quick reaction"
            aria-expanded={reactionsOpen}
            onClick={() => setReactionsOpen((v) => !v)}
            className="hd-tactile-btn inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-pill)] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-40"
          >
            <MessageSquare className="h-4 w-4" />
          </button>

          {reactionsOpen && (
            <div className="hd-reaction-popover" role="menu" aria-label="Quick reactions">
              {QUICK_REACTIONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  role="menuitem"
                  onClick={() => handleReactionPick(emoji)}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-base transition hover:bg-[var(--surface-hover)]"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  // Bottom utility bar: left expandable Draft Log + right inline chat & speech-bubble reactions
  const renderUtilityBar = () => {
    return (
      <div className="hd-utility-bar">
        {/* Expanded Draft Log Drawer */}
        {logOpen && (
          <div className="hd-log-drawer" role="region" aria-label="Full Draft Log">
            <div className="mb-2 flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
              <span className="font-mono-num text-[11px] font-bold uppercase tracking-widest text-[var(--text-secondary)]">
                Draft Log ({room.feed.length})
              </span>
              <button
                type="button"
                onClick={() => setLogOpen(false)}
                className="font-mono-num text-[11px] font-semibold uppercase text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
              >
                Close
              </button>
            </div>
            <div className="space-y-1.5">
              {room.feed.length === 0 ? (
                <div className="text-xs text-[var(--text-tertiary)]">No actions logged yet.</div>
              ) : (
                room.feed.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-pill)] px-2.5 py-1.5 text-xs text-[var(--text-primary)]"
                  >
                    {item.text}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Left: Expandable Draft Log */}
        <button
          type="button"
          onClick={() => setLogOpen((v) => !v)}
          aria-expanded={logOpen}
          className="flex min-w-0 flex-1 basis-52 items-center gap-2 rounded-lg px-2 py-1 text-left transition hover:bg-[var(--surface-hover)]"
        >
          <span className="shrink-0 rounded bg-[var(--surface-pill)] px-1.5 py-0.5 font-mono-num text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Draft Log
          </span>
          <span className="min-w-0 flex-1 truncate text-xs text-[var(--text-primary)]">
            {logOpen ? 'Hide the full log' : `See all ${room.feed.length} moves`}
          </span>
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-[var(--text-tertiary)] transition-transform ${
              logOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {/* Right: Inline Chat Input + Send + Speech-bubble Reactions */}
        {renderChatControls()}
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
    onPastMax: () => void;
  }>({
    enabled: false,
    minBid: 1,
    maxAllowed: 1,
    canSubmit: false,
    canPass: false,
    submit: () => {},
    pass: () => {},
    onPastMax: () => {},
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (shouldIgnoreGlobalShortcut(e, { allowShift: true })) return;
      const s = shortcutRef.current;
      if (!s.enabled) return;
      if (e.key === '+' || e.key === '=' || e.key === 'ArrowUp') {
        e.preventDefault();
        setBidAmount((prev) => {
          const cur = Math.max(s.minBid, prev);
          if (cur >= s.maxAllowed) {
            s.onPastMax();
            return s.maxAllowed;
          }
          return Math.min(s.maxAllowed, cur + 1);
        });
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
      <div className="hd-cap rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-4 sm:p-5">
        {room.clockPaused && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/12 px-3 py-2 font-mono-num text-xs font-bold uppercase text-[var(--text-primary)]">
            <span className="flex items-center gap-1.5">
              <Pause className="h-3.5 w-3.5" /> Clock Paused by Host
            </span>
            {room.isHost && (
              <button
                type="button"
                onClick={onTogglePause}
                className="flex items-center gap-1 rounded-md bg-[var(--accent-court)] px-2.5 py-1 text-[11px] font-bold uppercase text-white"
              >
                <Play className="h-3 w-3" /> Resume Clock
              </button>
            )}
          </div>
        )}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
              <Wallet className="h-3.5 w-3.5" />
              {isExclusive
                ? `Exclusive Salary Cap • Pick ${(salaryCap.pickIndex ?? 0) + 1}/${salaryCap.totalPicks ?? need * 2}`
                : `Salary Cap Builder • Pick ${need} Players`}
            </div>
            <h2 className="font-display text-2xl font-bold uppercase text-[var(--text-primary)] sm:text-3xl">
              {isExclusive
                ? isMyExclusiveTurn
                  ? `Your Turn (${activeMgr?.name}) — Claim 1 Player`
                  : `Waiting on ${turnMgr?.name || 'Next Pick'}...`
                : `Build Under $${salaryCap.cap} Cap`}
            </h2>
          </div>
          <div className={`flex items-center gap-3 ${isExclusive ? '' : 'max-sm:hidden'}`}>
            <div className="rounded-lg border border-[var(--accent-success)]/45 bg-[var(--accent-success)]/12 px-3 py-1.5 text-center">
              <div className="font-mono-num text-xl font-semibold text-[var(--accent-success)]">${remainingCap}</div>
              <div className="text-[11px] font-bold uppercase text-[var(--accent-success)]">
                {isExclusive ? `Max $${exclusiveMaxAffordable}` : 'Left'}
              </div>
            </div>
            <div className="flex items-center gap-1 font-mono-num text-lg font-semibold text-[var(--text-primary)]">
              <Timer className="h-4 w-4 text-[var(--accent-gold)]" /> {salaryCap.timeLeft}s
            </div>
          </div>
        </div>

        {!isExclusive && room.playStyle === 'local' && humanDrafters.length > 1 && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {humanDrafters.map((m) => (
              <button
                key={m.id}
                onClick={() => setLocalCapMgrId(m.id)}
                className={`rounded-md border px-3 py-1.5 text-xs font-extrabold uppercase ${
                  activeMgr?.id === m.id
                    ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--text-primary)]'
                    : 'border-[var(--border-subtle)] bg-[var(--surface-pill)] text-[var(--text-secondary)]'
                }`}
              >
                {m.name} {m.hasLockedCap ? '✓' : ''}
              </button>
            ))}
          </div>
        )}

        <div className="hd-cap-board space-y-2.5">
          <div className="hd-cap-pos grid grid-cols-5 gap-1.5 px-2.5">
            {['PG', 'SG', 'SF', 'PF', 'C'].map((pos) => (
              <div
                key={pos}
                className="rounded-md bg-[var(--surface-hover)] py-1 text-center font-display text-xs font-bold uppercase text-[var(--text-secondary)]"
              >
                {pos}
              </div>
            ))}
          </div>
          {salaryCap.tiers.map((tier) => (
            <div key={tier.cost} className="hd-cap-tier rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] p-2.5">
              <div className="hd-cap-tier-head mb-2 flex items-center justify-between px-1">
                <span className="rounded-md border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/15 px-2 py-0.5 font-mono-num text-xs font-semibold text-[var(--accent-gold-deep)]">
                  ${tier.cost} TIER
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-tertiary)]">{tier.label}</span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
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
                      aria-pressed={picked}
                      aria-label={`${p.name}, ${p.primaryPos}, $${tier.cost}${showRatings && p.ovr !== undefined ? `, rated ${p.ovr}` : ''}${claim ? `, taken by ${claim.managerName}` : ''}`}
                      title={p.name}
                      onClick={() => togglePick(p.id, tier.cost)}
                      className={`hd-cap-card relative flex min-w-0 flex-col items-center rounded-lg border p-2 text-center transition ${
                        claim
                          ? 'border-[var(--border-subtle)] bg-[var(--disabled-bg)] opacity-55'
                          : picked
                          ? 'border-[var(--accent-court)] bg-[var(--accent-court)]/15 ring-1 ring-[var(--accent-court)]'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-card)] hover:border-[var(--accent-court)]/60 hover:bg-[var(--surface-hover)]'
                      } disabled:opacity-40`}
                    >
                      {claim && (
                        <span className="absolute inset-x-1 top-1 truncate rounded bg-[var(--bg-canvas)] px-1 py-0.5 font-mono-num text-[11px] font-bold uppercase text-[var(--accent-gold)]">
                          {claim.managerName}
                        </span>
                      )}
                      <PlayerAvatar player={p} size="sm" />
                      <div className="hd-cap-name mt-1 text-xs font-bold text-[var(--text-primary)]">{isPhone && p.name ? lastNameOf(p.name) : p.name}</div>
                      <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                        {!isPhone && p.primaryPos}
                        {showRatings && p.ovr !== undefined && (
                          <>
                            {isPhone ? '' : ' • '}<span className="text-[var(--text-primary)]">{p.ovr}</span>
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

        {/* Fixed to the screen, so the money, the clock and the button stay with you while you pick */}
        {!isExclusive && activeMgr && (
          <div className="hd-cap-bar"><div className={`${CONTAINER} hd-cap-bar-inner`}>
            <div className="hd-cap-bar-info">
              <span><b>{selectedIds.length}/{need}</b> picked</span>
              <span className="sm:hidden"><b className="font-mono-num">{salaryCap.timeLeft}s</b></span>
              <span><b className="font-mono-num text-[var(--accent-success)]">${remainingCap}</b> left</span>
            </div>
            {isLocked ? (
              <span className="rounded-md bg-[var(--accent-success)]/15 px-4 py-2 text-xs font-extrabold uppercase text-[var(--accent-success)]">
                Squad Locked In ✓
              </span>
            ) : (
              <button
                disabled={Boolean(room.clockPaused) || selectedIds.length !== need || spent > salaryCap.cap}
                onClick={() => { if (!room.clockPaused) onSubmitSalaryCap(activeMgr.id, selectedIds); }}
                className="hd-tactile-btn hd-bid-cta min-h-[44px] rounded-lg px-5 text-sm font-bold uppercase tracking-wide"
              >
                {isPhone ? 'Lock in' : 'Lock in squad'}
              </button>
            )}
          </div></div>
        )}

        <div className="mt-3 flex flex-wrap gap-1.5">
          {room.managers
            .filter((m) => !m.isHostOnly)
            .map((m) => (
              <span
                key={m.id}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                  isExclusive
                    ? turnMgr?.id === m.id
                      ? 'border border-[var(--accent-gold)]/55 bg-[var(--accent-gold)]/15 text-[var(--text-primary)]'
                      : 'bg-[var(--surface-pill)] text-[var(--text-secondary)]'
                    : m.hasLockedCap
                    ? 'bg-[var(--accent-success)]/15 text-[var(--accent-success)]'
                    : 'bg-[var(--surface-pill)] text-[var(--text-secondary)]'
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
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
        {room.clockPaused && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/12 px-3 py-2 font-mono-num text-xs font-semibold uppercase text-[var(--text-primary)]">
            <span className="flex items-center gap-1.5">
              <Pause className="h-3.5 w-3.5" /> Clock Paused by Host
            </span>
            {room.isHost && (
              <button
                type="button"
                onClick={onTogglePause}
                className="flex items-center gap-1 rounded-md bg-[var(--accent-court)] px-2.5 py-1 text-[11px] font-semibold uppercase text-white"
              >
                <Play className="h-3 w-3" /> Resume Clock
              </button>
            )}
          </div>
        )}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-[var(--text-secondary)]">
              Pick {snake.pickIndex + 1} of {snake.totalPicks}
            </div>
            <h2 className="font-display text-3xl font-bold uppercase text-[var(--text-primary)]">
              {room.playStyle === 'online' && activeMgr?.isYou ? 'Your turn' : `${activeTurn?.managerName}’s turn`}
            </h2>
          </div>
          {activeMgr && !activeMgr.wildcardUsed && snake.status === 'awaiting-pick' && canAct && (
            <button
              disabled={Boolean(room.clockPaused)}
              onClick={() => { if (!room.clockPaused) onWildcard(); }}
              className="flex items-center gap-1.5 rounded-lg border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/15 px-3 py-2 text-xs font-extrabold uppercase text-[var(--text-primary)] transition hover:bg-[var(--accent-gold)]/25 disabled:opacity-45"
            >
              <Shuffle className="h-3.5 w-3.5" /> Draw again · once per draft
            </button>
          )}
        </div>

        <div className="draw-surface flex min-h-[148px] flex-col items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-input)] p-6">
          {snake.spinning ? (
            <p role="status" className="text-[var(--text-secondary)]">Drawing a team…</p>
          ) : snake.currentTeam ? (
            <>
              <h2 className="font-display text-4xl font-bold text-[var(--text-primary)]">{snake.currentTeam.name}</h2>
              <p className="text-sm text-[var(--text-secondary)]">
                {snake.availablePlayers.length} {snake.availablePlayers.length === 1 ? 'player' : 'players'} available
              </p>
            </>
          ) : (
            <h2 className="font-display text-4xl font-bold text-[var(--text-primary)]">Draw an NBA team</h2>
          )}

          {snake.status === 'awaiting-spin' && (
            <button
              disabled={!canAct}
              onClick={() => { if (!room.clockPaused) onSpinWheel(activeMgr?.id); }}
              className="hd-tactile-btn hd-bid-cta mt-5 flex items-center gap-2 rounded-lg px-8 py-3.5 font-display text-xl font-bold uppercase tracking-wider transition"
            >
              <Shuffle className="h-5 w-5" />
              {room.clockPaused ? 'Paused by Host' : canAct ? 'Draw team' : `Waiting for ${activeTurn?.managerName}...`}
            </button>
          )}
        </div>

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
            <div className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Select a {snake.currentTeam.name} player ({snake.availablePlayers.length} available)
            </div>
            <div className="grid max-h-[360px] gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
              {snake.availablePlayers.map((p) => (
                <button
                  key={p.id}
                  disabled={!canAct}
                  onClick={() => { if (!room.clockPaused) onPickSnake(p.id, selectedSlotIdx); }}
                  className="flex items-center gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] p-3 text-left transition hover:border-[var(--accent-court)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
                >
                  <PlayerAvatar player={p} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-lg font-bold uppercase text-[var(--text-primary)]">
                      {p.name}
                    </div>
                    <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      {formatPositions(p)}{showStats && p.stats?.ppg !== undefined ? ` • ${p.stats.ppg} PPG` : ''}
                    </div>
                  </div>
                  {showRatings && p.ovr !== undefined && (
                    <div className="font-mono-num text-lg font-semibold text-[var(--text-primary)]">{p.ovr}</div>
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
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--text-secondary)]">
              Auctioneer Console
            </div>
            <h2 className="font-display text-2xl font-bold uppercase text-[var(--text-primary)]">
              {room.isCustomHostViewer ? 'Put the Next Player on the Block' : 'Waiting for Host to Announce Player...'}
            </h2>
          </div>
          {room.isCustomHostViewer && (
            <button
              disabled={Boolean(room.clockPaused)}
              onClick={() => { if (!room.clockPaused) onHostPutPlayer({ playerId: 'AUTO' }); }}
              className="rounded-lg bg-[var(--accent-gold)] px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider text-[#161310] hover:brightness-105 disabled:opacity-45"
            >
              Auto-Draw Next
            </button>
          )}
        </div>

        {room.isCustomHostViewer && (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Optional Custom Clue (for Blind Auction)
              </label>
              <input
                type="text"
                maxLength={140}
                value={hostCustomClue}
                onChange={(e) => setHostCustomClue(e.target.value)}
                placeholder='e.g. "2003 top 3 pick", "EuroLeague MVP"...'
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-court)] focus:outline-none"
              />
            </div>

            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] p-3">
              <div className="relative mb-2">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-[var(--text-tertiary)]" />
                <input
                  type="text"
                  value={hostSearch}
                  onChange={(e) => setHostSearch(e.target.value)}
                  placeholder="Search 360+ players..."
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] focus:border-[var(--accent-court)] focus:outline-none"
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
                    className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2 text-left transition hover:border-[var(--accent-court)]"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-[var(--text-primary)]">{item.name}</div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {item.team} • {item.primaryPos}
                        {showRatings && item.tier ? ` • Tier ${item.tier}` : ''}
                      </div>
                    </div>
                    {showRatings && item.ovr !== undefined && (
                      <span className="font-mono-num text-sm font-bold text-[var(--text-primary)]">{item.ovr}</span>
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] p-3">
              <input
                type="text"
                placeholder="Or custom player name..."
                value={hostCustomName}
                onChange={(e) => setHostCustomName(e.target.value)}
                className="min-w-[160px] flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
              <select
                value={hostCustomPos}
                onChange={(e) => setHostCustomPos(e.target.value)}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2 text-sm text-[var(--text-primary)]"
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
                className="rounded-lg bg-[var(--accent-court)] px-4 py-2 text-xs font-extrabold uppercase text-white hover:bg-[var(--accent-court-hi)] disabled:opacity-40"
              >
                Send Custom
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ===================== PHYSICAL DRAFT NIGHT AUCTION / SEALED STAGE =====================
  const lotLabel = `LOT #${String(auction.roundNumber).padStart(2, '0')}`;
  const pct = auction.maxTime > 0 ? Math.max(0, Math.min(100, (auction.timeLeft / auction.maxTime) * 100)) : 0;
  const activeTurnId = auction.activeTurnManagerId || null;
  const isTurnBasedOpen = auction.status === 'open' && Boolean(activeTurnId);
  const isMyTurnOnline = Boolean(myManager && (!activeTurnId || activeTurnId === myManager.id));
  const isWaitingOnline = room.playStyle === 'online' && isTurnBasedOpen && !isMyTurnOnline;
  const urgent =
    ((auction.status === 'open' && !isWaitingOnline) || auction.status === 'sealed-open') &&
    auction.timeLeft < 5;
  const turn = getAuctionTurn(room);
  const sealedSeats = room.managers.filter((m) => !m.isHostOnly && m.openSlots > 0);
  const owesSealedBid = Boolean(
    room.playStyle === 'online' &&
      auction.status === 'sealed-open' &&
      myManager &&
      myManager.openSlots > 0 &&
      !myManager.hasSubmittedSealed
  );
  const clockLabel = !turn
    ? owesSealedBid
      ? 'YOUR BID'
      : 'ON THE CLOCK'
    : turn.isYours
    ? 'YOUR TURN'
    : `${turn.name.toUpperCase()}'S TURN`;
  const isForceActive = auction.bidIntent === 'force' && Boolean(auction.forceTargetName);
  const nextMinBid = Math.max(1, auction.highBid + 1);
  const isSealed = room.settings.mode === 'sealed-bid';
  const showBonusClue =
    auction.player?.isHidden &&
    auction.status === 'open' &&
    (auction.player.totalClues ?? 0) > (auction.player.displayClues?.length ?? 0);

  const calcMaxForce = (m: ManagerState) =>
    room.settings.budgetRule === 'reserve-one' ? Math.max(0, m.budget - m.openSlots) : m.budget;

  const teamAccent = auction.player?.teamColor || auction.spunTeam?.color || '#D24B0C';

  // Left Wing: 3 most recent bid tape actions (no Min $1 line)
  const tapeItems = (room.feed || []).slice(0, 3);
  const leftWingContent = (
    <div className="hd-tape-list">
      {tapeItems.length === 0 ? (
        <div className="text-[11.5px] text-[#9E9589]">Waiting for first bid…</div>
      ) : (
        tapeItems.map((entry, idx) => (
          <div key={entry.id} className={`hd-tape-row hd-tape-row--${idx}`}>
            {entry.text}
          </div>
        ))
      )}
    </div>
  );

  // Right Wing: 3 most recent room chat messages + non-intrusive New pill
  const recentChat = chatList.slice(-3);
  const rightWingTitle = 'ROOM CHAT';
  const rightWingContent = (
    <div className="flex flex-1 flex-col justify-between gap-2">
      <div className="hd-chat-wing-list">
        {recentChat.length === 0 ? (
          <div className="my-auto text-[11.5px] text-[#9E9589]">No messages yet</div>
        ) : (
          recentChat.map((msg) => (
            <div
              key={msg.id}
              className={`hd-chat-wing-msg ${msg.isYou ? 'hd-chat-wing-msg--you' : ''}`}
            >
              <div className={`hd-chat-wing-sender ${msg.isYou ? 'hd-chat-wing-sender--you' : ''}`}>
                <span>{msg.senderName}</span>
                {msg.isBot && <span className="opacity-70">CPU</span>}
                {msg.isSpectator && (
                  <span className="rounded bg-white/10 px-1 py-px font-mono-num text-[11px] font-semibold uppercase tracking-wider text-[#B8C2D1]">
                    SPEC
                  </span>
                )}
              </div>
              <div>{msg.text}</div>
            </div>
          ))
        )}
      </div>
      {hasUnreadChat && (
        <button
          type="button"
          onClick={() => setHasUnreadChat(false)}
          className="hd-chat-new-pill self-end"
        >
          New
        </button>
      )}
    </div>
  );

  // Center Stage Screen
  const centerContent = (
    <div className="space-y-2.5">
      {auction.isPackageDeal && auction.packagePlayers && auction.packagePlayers.length === 2 && (
        <div className="space-y-2">
          <div className="flex items-center justify-center gap-2 rounded-lg border border-[var(--accent-gold)]/55 bg-[var(--accent-gold)]/15 py-1.5 text-xs font-extrabold uppercase tracking-[0.2em] text-[#F5F1EA]">
            <Package className="h-4 w-4 text-[var(--accent-gold)]" />
            Package Deal — Takes 2 Roster Spots
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <PlayerCard player={auction.packagePlayers[0]} variant="compact" hideRatings={!showRatings} hideStats={!showStats} />
            <PlayerCard player={auction.packagePlayers[1]} variant="compact" hideRatings={!showRatings} hideStats={!showStats} />
          </div>
        </div>
      )}

      {!auction.isPackageDeal && auction.player && (
        <div key={`lot_${auction.roundNumber}_${auction.player.id || 'mystery'}`} className="auction-lot hd-jumbotron-wrap">
          {auction.player.isHidden ? (
            <PlayerCard player={auction.player} variant="stage" hideRatings={!showRatings} hideStats={!showStats} />
          ) : (() => {
            const pl = auction.player;
            // Season labels such as "2016-17 BOS" repeat the team code, which is shown on its own.
            const season = (pl.seasonLabel || pl.statsSeason || '').replace(/\s+[A-Z]{3}$/, '');
            const metaParts = [
              pl.team,
              pl.jersey ? `#${pl.jersey}` : '',
              season,
              formatPositions(pl),
              showRatings && pl.tier ? `TIER\u00a0${pl.tier}` : '',
            ].filter(Boolean);
            return (
              <div className="hd-jumbotron-player">
                <div className="hd-jumbotron-info">
                  <div className="hd-jumbotron-name eb-display">{pl.name}</div>
                  <div className="hd-jumbotron-meta font-mono-num" title={pl.teamName}>
                    {metaParts.join(' · ')}
                  </div>
                  {showRatings && pl.ovr !== undefined && (
                    <div className="hd-jumbotron-ovr font-mono-num">
                      <span className="hd-jumbotron-ovr-num">{pl.ovr}</span>
                      <span className="hd-jumbotron-ovr-lbl">OVR</span>
                    </div>
                  )}
                  {showStats && pl.stats && (
                    <div className="hd-jumbotron-stats font-mono-num tabular-nums">
                      <span>{pl.stats.ppg} PPG</span>
                      <span>{pl.stats.rpg} RPG</span>
                      <span>{pl.stats.apg} APG</span>
                      <span>{pl.stats.rings} {pl.stats.rings === 1 ? 'RING' : 'RINGS'}</span>
                    </div>
                  )}
                </div>
                <div className="hd-jumbotron-portrait">
                  <PlayerAvatar player={pl} size="lg" />
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {(room.settings.mode === 'team-auction' || room.settings.mode === 'draft-class-auction') &&
        auction.status === 'team-spinning' && (
        <div className="flex min-h-[240px] flex-col items-center justify-center rounded-xl border border-white/10 bg-black/25 px-5 py-10 text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-gold)]/45 bg-black/30 px-2.5 py-0.5 font-mono-num text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--accent-gold)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-court)] animate-pulse" />
            Spinning
          </span>
          <span className="mt-2 font-display text-2xl font-bold uppercase tracking-wide text-[#F5F1EA] sm:text-3xl">
            {room.settings.mode === 'draft-class-auction' ? 'Drawing a draft class…' : 'Drawing a team…'}
          </span>
          <span className="mt-1 font-mono-num text-[11px] uppercase tracking-[0.16em] text-[#C7BEB1]">
            {POOL_LABELS[room.settings.poolPreset].label} Pool
          </span>
        </div>
      )}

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
            <div className="hd-team-lot min-h-[240px] overflow-hidden rounded-xl border border-white/12 bg-[#171310]">
              <div
                className="hd-team-lot-head flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                style={{ background: `linear-gradient(120deg, ${team.color}, #12100E 88%)` }}
              >
                <div className="flex items-center gap-3">
                  <div
                    className="flex h-12 w-12 items-center justify-center rounded-lg border font-display text-lg font-bold text-[#F5F1EA]"
                    style={{ borderColor: team.accent, backgroundColor: '#12100ECC' }}
                  >
                    {team.code}
                  </div>
                  <div>
                    <div className="hd-team-lot-kind text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#E6DEC8]">
                      {POOL_LABELS[room.settings.poolPreset].label} • {isPicking ? 'Pick Rights Won' : 'Auction For Pick Rights'}
                    </div>
                    <h3 className="font-display text-2xl font-bold uppercase leading-[1.08] text-[#F5F1EA] sm:text-3xl">
                      {team.name}
                    </h3>
                  </div>
                </div>
                <span className="rounded-md border border-white/15 bg-black/35 px-2.5 py-1 text-[11px] font-bold text-[#F5F1EA]">
                  {teamPlayers.length} Available
                </span>
              </div>

              {isPicking && (
                <div
                  className={`border-b border-white/10 px-4 py-2 text-center text-xs font-extrabold uppercase tracking-wider ${
                    auction.pickForcedByName
                      ? 'bg-[var(--accent-crimson)]/20 text-[#FCA5A5]'
                      : 'bg-[var(--accent-success)]/15 text-[var(--accent-success)]'
                  }`}
                >
                  {auction.pickForcedByName
                    ? `${auction.pickForcedByName} paid $${auction.pickPrice} to force ${auction.pickerName} to pick`
                    : canPickNow
                    ? `You won ${team.name} rights ($${auction.pickPrice}) — choose your player`
                    : `Waiting for ${auction.pickerName} to pick from ${team.name}…`}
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

              <div className="hd-team-lot-list grid max-h-60 gap-2 overflow-y-auto p-3 sm:grid-cols-2">
                {teamPlayers.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!canPickNow}
                    onClick={() => { if (!room.clockPaused) onPickTeamPlayer(p.id, selectedSlotIdx); }}
                    className={`flex items-center gap-2.5 rounded-lg border p-2.5 text-left transition ${
                      canPickNow
                        ? 'cursor-pointer border-white/15 bg-[#1F1B17] hover:border-[var(--accent-gold)]'
                        : 'cursor-default border-white/10 bg-[#1A1714]'
                    }`}
                  >
                    <PlayerAvatar player={p} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-display text-base font-bold uppercase text-[#F5F1EA]">
                        {p.name}
                      </div>
                      <div className="text-[11px] font-semibold text-[#C7BEB1]">
                        {formatPositions(p)}{showStats && p.stats?.ppg !== undefined ? ` • ${p.stats.ppg} PPG${isPhone || !p.stats.rings ? '' : ` • ${p.stats.rings} ${p.stats.rings === 1 ? 'ring' : 'rings'}`}` : ''}
                      </div>
                    </div>
                    <div className="text-right">
                      {showRatings && p.ovr !== undefined && (
                        <div className="font-mono-num text-base font-semibold text-[#F5F1EA]">{p.ovr}</div>
                      )}
                      {canPickNow && (
                        <div className="text-[11px] font-extrabold uppercase text-[var(--accent-success)]">Pick</div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          );
        })()}
    </div>
  );

  // Broadcast Scorebug Segments
  const leftDesk = (
    <div className="hd-desk-inner">
      <div className="hd-desk-line">
        <span className={`hd-desk-lbl ${turn?.isYours || owesSealedBid ? 'hd-desk-lbl--you' : ''}`}>{clockLabel}</span>
        <span
          className={`hd-desk-clock font-mono-num tabular-nums ${
            urgent ? 'hd-urgent-pulse text-[var(--accent-led-red)]' : ''
          }`}
        >
          {room.clockPaused ? 'PAUSED' : `${auction.timeLeft}s`}
        </span>
      </div>
      {showBonusClue && (
        <button
          type="button"
          disabled={Boolean(room.clockPaused)}
          onClick={() => { if (!room.clockPaused) onBonusClue(); }}
          className="mt-1 inline-flex items-center gap-1 rounded border border-[var(--accent-gold)]/55 bg-[var(--accent-gold)]/15 px-1.5 py-0.5 font-mono-num text-[11px] font-bold uppercase text-[var(--accent-gold)] hover:bg-[var(--accent-gold)]/25 disabled:opacity-45"
        >
          <Lightbulb className="h-2.5 w-2.5" /> Clue
        </button>
      )}
    </div>
  );

  const rightDesk = (
    <div className="hd-desk-inner">
      <div className="hd-desk-line">
        {auction.status === 'sealed-open' ? (
          <span className="hd-desk-lbl font-mono-num">BIDS IN</span>
        ) : isForceActive ? (
          <span className="hd-force-badge">
            <Flame className="h-2.5 w-2.5" aria-hidden="true" /> FORCE BID
          </span>
        ) : (
          <span className="hd-desk-lbl font-mono-num">CURRENT BID</span>
        )}
        <span
          key={`bid_${auction.roundNumber}_${auction.highBid}`}
          className={`hd-desk-bid font-mono-num tabular-nums ${
            isForceActive ? 'text-[#FCA5A5]' : ''
          }`}
        >
          {auction.status === 'sealed-open'
            ? `${sealedSeats.filter((m) => m.hasSubmittedSealed).length}/${sealedSeats.length}`
            : auction.highBid > 0
            ? `$${auction.highBid}`
            : '—'}
        </span>
      </div>
      {auction.highBidderName && (
        <span className={`hd-desk-sub ${isForceActive ? 'hd-desk-sub--force' : 'truncate font-mono-num'}`}>
          {isForceActive ? `${auction.highBidderName} forcing onto ${auction.forceTargetName}` : auction.highBidderName}
        </span>
      )}
    </div>
  );

  // Build Unified Bidding Dock (used either inside 3-col layout or full-width)
  const renderBiddingDock = () => {
    if (isSealed) {
      return (
        <div className={`hd-dock-card p-4 ${owesSealedBid ? 'hd-dock-card--your-turn' : ''}`}>
          {auction.status === 'sealed-open' ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--text-primary)]">
                  <Lock className="h-4 w-4 text-[var(--accent-gold)]" /> Sealed bids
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
                      className="flex items-center gap-1 rounded-md border border-[var(--accent-gold)]/50 bg-[var(--accent-gold)]/15 px-2.5 py-1 text-[11px] font-extrabold uppercase text-[var(--accent-gold-deep)] disabled:opacity-45"
                    >
                      <RefreshCw className="h-3 w-3" /> {room.playStyle === 'local' ? `${respinMgr.name}: ` : ''}1x Re-Spin
                    </button>
                  );
                })()}
              </div>

              <p className="hd-sealed-help text-xs text-[var(--text-secondary)]">
                Enter $0 to bid for free, or pass. Ties go to more open slots, then more cash, then a draw.
              </p>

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
                    <button
                      key={m.id}
                      type="button"
                      className="hd-tactile-btn mr-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-pill)] px-3 py-2 text-xs font-bold text-[var(--text-primary)]"
                      onClick={() => setSealedSeat(m.id)}
                    >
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
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] p-3"
                  >
                    <span className="font-bold text-[var(--text-primary)]">{m.name}</span>
                    <span className="font-mono-num text-xs text-[var(--accent-success)]">(max ${m.maxLegalBid})</span>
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
                      <span className="ml-auto rounded-md bg-[var(--accent-success)]/15 px-3 py-1.5 text-xs font-extrabold uppercase text-[var(--accent-success)]">
                        Locked In ✓
                      </span>
                    ) : (
                      <div className="hd-sealed-row ml-auto flex items-center gap-2">
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={m.maxLegalBid}
                          value={val}
                          onChange={(e) => setSealedInputs((prev) => ({ ...prev, [m.id]: e.target.value }))}
                          placeholder="$0"
                          aria-label={`Bid amount for ${m.name}`}
                          className="hd-num-input w-24 rounded-md border border-[var(--border-strong)] bg-[var(--surface-card)] px-2.5 py-2 text-center font-mono-num text-sm font-bold text-[var(--text-primary)] focus:border-[var(--accent-court)] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={!val.trim() || room.clockPaused}
                          className="hd-tactile-btn hd-bid-cta rounded-lg min-h-[40px] px-4 py-2 text-xs font-extrabold uppercase"
                        >
                          Lock bid
                        </button>
                        <button
                          type="button"
                          disabled={room.clockPaused}
                          className="min-h-[40px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface-pill)] px-4 py-2 text-xs font-bold uppercase text-[var(--text-primary)]"
                          onClick={() => {
                            if (room.clockPaused) return;
                            onSealedBid(m.id, null);
                            setSealedInputs({});
                            setSealedSeat(null);
                          }}
                        >
                          Pass
                        </button>
                      </div>
                    )}
                  </form>
                );
              })}

              <div className="flex flex-wrap gap-2 max-sm:hidden">
                {room.managers
                  .filter((m) => !m.isHostOnly && m.openSlots > 0)
                  .map((m) => (
                    <span
                      key={m.id}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                        m.hasSubmittedSealed
                          ? 'bg-[var(--accent-success)]/15 text-[var(--accent-success)]'
                          : 'bg-[var(--surface-pill)] text-[var(--text-tertiary)]'
                      }`}
                    >
                      {m.name}: {m.hasSubmittedSealed ? 'Locked ✓' : 'Thinking...'}
                    </span>
                  ))}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[var(--text-primary)]">
                <Lock className="h-4 w-4 text-[var(--accent-court)]" /> Sealed bids revealed
              </div>
              {(auction.sealedResults || []).map((r) => (
                <div
                  key={r.managerId}
                  className={`flex items-center justify-between rounded-lg border px-3.5 py-2 ${
                    r.managerId === auction.highBidderId
                      ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/12 text-[var(--text-primary)]'
                      : 'border-[var(--border-subtle)] bg-[var(--surface-input)] text-[var(--text-secondary)]'
                  }`}
                >
                  <span className="flex items-center gap-2 font-bold">
                    {r.managerId === auction.highBidderId && <Trophy className="h-4 w-4 text-[var(--accent-gold)]" />}
                    {r.managerName}
                  </span>
                  <span className="font-mono-num text-lg font-semibold text-[var(--accent-success)]">
                    {r.amount === null ? 'Passed' : `$${r.amount}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (auction.status === 'leftover-deal') {
      return (
        <div className="hd-dock-card flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <div className="font-mono-num text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--accent-gold)]">
              Leftover Pick
            </div>
            <div className="text-sm font-semibold text-[var(--text-primary)]">
              <span>{auction.highBidderName}</span> takes this player for{' '}
              <span className="font-mono-num text-[var(--accent-success)]">${auction.highBid}</span>
            </div>
          </div>
          <button
            disabled={Boolean(room.clockPaused)}
            onClick={() => { if (!room.clockPaused) onNextLeftover(); }}
            className="hd-tactile-btn hd-bid-cta rounded-lg px-4 py-2 text-xs font-extrabold uppercase tracking-wider disabled:opacity-45"
          >
            {(auction.leftoverRemaining ?? 0) > 0 ? 'Next Pick →' : 'Finish Draft →'}
          </button>
        </div>
      );
    }

    if (auction.status === 'team-spinning' || auction.status === 'team-picking' || auction.status === 'sold') {
      return (
        <div className="hd-dock-card flex min-h-[160px] flex-col items-center justify-center p-5 text-center">
          <div className="font-mono-num text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--accent-gold)]">
            {auction.status === 'sold' ? 'Lot Closed' : auction.status === 'team-spinning' ? 'Drawing' : 'Selection'}
          </div>
          <div className="mt-1.5 font-display text-2xl font-bold uppercase text-[var(--text-primary)]">
            {auction.phaseLabel}
          </div>
        </div>
      );
    }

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
      onPastMax: triggerMaxShake,
    };

    const bumpBid = (delta: number) => {
      if (safeAmt >= maxAllowed && delta > 0) {
        triggerMaxShake();
        return;
      }
      setBidAmount((prev) => Math.max(nextMinBid, Math.min(maxAllowed, Math.max(nextMinBid, prev) + delta)));
    };

    return (
      <div className={`hd-dock-card ${turn?.isYours ? 'hd-dock-card--your-turn' : ''}`}>
        <FirstDraftTip tip={turnTip} />
        {/* Mobile-only expandable My Squad drawer (hidden when fullStageLayout shows cards directly) */}
        {!fullStageLayout && !isPhone && deskMgr && (
          <div className="border-b border-[var(--border-subtle)] bg-[var(--surface-hover)] px-3 py-2 lg:hidden">
            <button
              type="button"
              onClick={() => {
                setMobileSquadOpen((v) => !v);
                setMobileSwapIdx(null);
              }}
              className="flex min-h-10 w-full items-center justify-between gap-2 text-left font-mono-num text-[11px] font-bold uppercase text-[var(--text-primary)]"
            >
              <span className="truncate">
                {room.playStyle === 'local' ? `${deskMgr.name} Squad` : 'My Squad'} (
                {deskMgr.roster.length - deskMgr.openSlots}/{deskMgr.roster.length})
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="text-[var(--accent-success)]">${deskMgr.budget} cash</span>
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${mobileSquadOpen ? 'rotate-180' : ''}`} />
              </span>
            </button>
            {mobileSquadOpen && (
              <div className="mt-2 space-y-1">
                {deskMgr.roster.map((slot) => {
                  const p = slot.pick?.player;
                  const isSel = mobileSwapIdx === slot.slotIndex;
                  return (
                    <button
                      key={slot.slotIndex}
                      type="button"
                      disabled={!onSwapSlots || deskMgr.isBot}
                      onClick={() => {
                        if (!onSwapSlots) return;
                        if (mobileSwapIdx === null) setMobileSwapIdx(slot.slotIndex);
                        else if (mobileSwapIdx === slot.slotIndex) setMobileSwapIdx(null);
                        else {
                          onSwapSlots(deskMgr.id, mobileSwapIdx, slot.slotIndex);
                          setMobileSwapIdx(null);
                        }
                      }}
                      className={`flex min-h-[36px] w-full items-center gap-2 rounded-md border px-2 py-1 text-left ${
                        isSel
                          ? 'border-[var(--accent-court)] bg-[var(--accent-court)]/15'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-card)]'
                      }`}
                    >
                      <span className="w-8 font-display text-[11px] font-bold uppercase text-[var(--text-secondary)]">
                        {slot.slotType}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-xs text-[var(--text-primary)]">
                        {p ? (p.isHidden ? 'Mystery Pick' : p.name) : 'Open'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Local seat budget strip (when local pass-and-play) */}
        {room.playStyle === 'local' && !isPhone && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--surface-hover)] px-3.5 py-2">
            {room.managers
              .filter((m) => !m.isBot && !m.isHostOnly)
              .map((m) => {
                const isAct = activeLocalMgr?.id === m.id;
                return (
                  <span
                    key={m.id}
                    className={`rounded-md border px-2 py-0.5 font-mono-num text-[11px] font-semibold ${
                      isAct
                        ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/15 text-[var(--text-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--surface-pill)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {m.name} ${m.budget}
                  </span>
                );
              })}
          </div>
        )}

        {/* Dock body */}
        {auction.status === 'open' && deskMgr && (
          <div className="flex flex-1 flex-col justify-between gap-3 p-3.5 sm:p-4">
            {beingTargeted && !(isPhone && !isWaitingOnline && !showAcceptBanner) && (
              <div className="flex sm:flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--accent-crimson)]/45 bg-[var(--accent-crimson)]/12 px-3 py-2 text-xs font-semibold text-[var(--accent-crimson)]">
                <span>{auction.highBidderName} is forcing this player onto your team.</span>
                <button
                  type="button"
                  disabled={!canBlockForce}
                  onClick={() => onRejectForce(deskMgr.id)}
                  className="inline-flex shrink-0 max-sm:min-h-9 items-center gap-1 rounded-md bg-[var(--accent-crimson)] px-2.5 py-1 font-mono-num text-[11px] font-bold uppercase text-white disabled:opacity-40"
                >
                  <ShieldAlert className="h-3.5 w-3.5" /> Block (${bailoutCost})
                </button>
              </div>
            )}

            {isFrozen && (
              <div className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--accent-gold)]/45 bg-[var(--accent-gold)]/12 px-3 py-1.5 text-xs font-semibold text-[var(--accent-gold)]">
                <Snowflake className="h-3.5 w-3.5" /> Frozen for {frozenSec}s
              </div>
            )}

            {needsTwoBlocked && (
              <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-hover)] px-3 py-1.5 text-center text-xs font-medium text-[var(--text-secondary)]">
                Need 2 open spots for this Package Deal ({deskMgr.openSlots} left).
              </div>
            )}

            {isWaitingOnline ? (
              <div className="hd-dock-waiting flex flex-1 flex-col items-center justify-center gap-1 py-6 text-center">
                <div className="font-mono-num text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--text-tertiary)]">
                  Waiting on opponent
                </div>
                <div className="font-display text-2xl font-bold uppercase text-[var(--text-primary)]">
                  {auction.activeTurnManagerName}’s Turn
                </div>
                <div className="text-xs text-[var(--text-secondary)]">
                  {deskMgr.autoPassStatus === 'auto-passed'
                    ? `Auto-passed. You can't top $${auction.highBid}.`
                    : deskMgr.autoPassStatus === 'waiting-free'
                    ? 'You can claim this player for $0 if nobody bids.'
                    : 'Your timer is paused.'}
                </div>
              </div>
            ) : showAcceptBanner ? (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onAcceptFree(deskMgr.id, activeSlotVal)}
                    className="hd-tactile-btn hd-bid-cta flex-1 rounded-xl px-4 py-3.5 text-sm font-bold uppercase tracking-wide"
                  >
                    Claim for $0
                  </button>
                  <button
                    type="button"
                    onClick={() => onPass(deskMgr.id)}
                    className="hd-tactile-btn inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-pill)] px-4 py-3.5 text-xs font-bold uppercase text-[var(--text-primary)] hover:border-[var(--accent-crimson)] hover:text-[var(--accent-crimson)]"
                  >
                    <Hand className="h-3.5 w-3.5" /> Pass
                  </button>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[var(--text-tertiary)]">
                  <span>{deskMgr.maxLegalBid >= 1 ? 'Opponent passed — take for $0 or skip.' : 'Nobody bid. Claim this player for $0 or skip.'}</span>
                  {deskMgr.maxLegalBid >= 1 && <button
                    type="button"
                    onClick={() => setShowAcceptOverride(true)}
                    className="font-semibold text-[var(--text-secondary)] underline-offset-2 hover:text-[var(--text-primary)] hover:underline"
                  >
                    Open bid instead
                  </button>}
                </div>
              </div>
            ) : (
              <>
                {/* Crisp warm-white sliding intent switch */}
                {canForceOption && (
                  <div className="hd-intent-switch" role="tablist" aria-label="Bid intent">
                    <span
                      className={`hd-intent-thumb ${
                        effectiveTab === 'force' ? 'hd-intent-thumb--force' : 'hd-intent-thumb--take'
                      }`}
                      aria-hidden="true"
                    />
                    <button
                      type="button"
                      role="tab"
                      aria-selected={effectiveTab === 'take'}
                      onClick={() => setBidIntentTab('take')}
                      className={`hd-intent-btn ${
                        effectiveTab === 'take' ? 'hd-intent-btn--active-take' : 'hd-intent-btn--inactive'
                      }`}
                    >
                      Bid to Take
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={effectiveTab === 'force'}
                      onClick={() => setBidIntentTab('force')}
                      className={`hd-intent-btn ${
                        effectiveTab === 'force' ? 'hd-intent-btn--active-force' : 'hd-intent-btn--inactive'
                      }`}
                    >
                      <Flame className="h-3 w-3 shrink-0" />
                      <span className="sm:hidden">Force</span>
                      <span className="hidden sm:inline">Force on Opponent</span>
                    </button>
                  </div>
                )}

                {effectiveTab === 'force' && targetOpp && (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--accent-crimson)]/40 bg-[var(--accent-crimson)]/10 px-3 py-2 text-xs">
                    <span className="font-mono-num text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-crimson)]">
                      Target
                    </span>
                    {opps.length > 1 ? (
                      <select
                        value={targetOpp.id}
                        onChange={(e) => setForceTargetId(e.target.value)}
                        className="flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] focus:outline-none"
                      >
                        {opps.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name} ({o.openSlots} open)
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="font-semibold text-[var(--text-primary)]">
                        {targetOpp.name}{' '}
                        <span className="font-mono-num font-normal text-[var(--text-secondary)]">
                          ({targetOpp.openSlots} open)
                        </span>
                      </span>
                    )}
                  </div>
                )}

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
                  {/* Stepper + bump chips (phones get one slider instead) */}
                  {isPhone ? (
                    <BidSlider
                      value={safeAmt}
                      min={nextMinBid}
                      max={Math.max(nextMinBid, maxAllowed)}
                      disabled={Boolean(room.clockPaused)}
                      onChange={setBidAmount}
                    />
                  ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div
                      key={isShaking ? `shake_${shakeTick}` : 'stepper'}
                      className={`flex items-center rounded-lg border border-[var(--border-strong)] bg-[var(--surface-input)] ${
                        isShaking ? 'hd-micro-shake' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => bumpBid(-1)}
                        disabled={safeAmt <= nextMinBid}
                        className="min-h-[40px] px-3 text-sm font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-30"
                        aria-label="Decrease bid"
                      >
                        −
                      </button>
                      <label className="hd-bid-amount">
                        <span aria-hidden="true">$</span>
                        <input
                          aria-label="Bid amount"
                          inputMode="numeric"
                          type="number"
                          min={nextMinBid}
                          max={Math.max(nextMinBid, maxAllowed)}
                          value={safeAmt}
                          onChange={(e) => setBidAmount(Math.floor(Number(e.target.value) || nextMinBid))}
                          className="hd-bid-amount-input hd-num-input"
                          style={{ width: `${String(safeAmt).length}ch` }}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => bumpBid(1)}
                        className="min-h-[40px] px-3 text-sm font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        aria-label="Increase bid"
                      >
                        +
                      </button>
                    </div>

                    {maxAllowed >= nextMinBid && (
                      <div className="flex items-center gap-1">
                        {[
                          { label: '+$2', action: () => bumpBid(2), active: false },
                          { label: '+$5', action: () => bumpBid(5), active: false },
                          {
                            label: `Max ($${maxAllowed})`,
                            action: () => {
                              if (safeAmt === maxAllowed) triggerMaxShake();
                              else setBidAmount(maxAllowed);
                            },
                            active: safeAmt === maxAllowed,
                          },
                        ].map((c) => (
                          <button
                            key={c.label}
                            type="button"
                            disabled={Boolean(room.clockPaused)}
                            onClick={c.action}
                            className={`hd-tactile-btn min-h-[40px] rounded-lg border px-2.5 font-mono-num text-[11px] font-semibold transition disabled:opacity-35 ${
                              c.active
                                ? 'border-[var(--accent-gold)]/60 bg-[var(--accent-gold)]/15 text-[var(--accent-gold-deep)]'
                                : 'border-[var(--border-subtle)] bg-[var(--surface-pill)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            {c.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  )}

                  {/* Primary CTA + Pass */}
                  <div className="flex items-stretch gap-2">
                    <button
                      type="submit"
                      disabled={!canSubmitBid}
                      className={`hd-tactile-btn flex min-h-[48px] flex-1 items-center justify-center rounded-xl px-4 py-2.5 text-[14px] font-bold tracking-wide transition disabled:cursor-not-allowed disabled:opacity-45 ${
                        effectiveTab === 'force' && targetOpp ? 'hd-bid-cta--force' : 'hd-bid-cta'
                      }`}
                    >
                      {effectiveTab === 'force' && targetOpp
                        ? `Force on ${targetOpp.name} · $${safeAmt}`
                        : isPhone && beingTargeted
                        ? `Bid $${safeAmt}`
                        : `Bid $${safeAmt} to Take`}
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(room.clockPaused) || auction.highBidderId === deskMgr.id}
                      onClick={() => onPass(deskMgr.id)}
                      className="hd-tactile-btn inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-input)] px-4 text-xs font-bold uppercase tracking-wider text-[var(--text-primary)] transition hover:border-[var(--accent-crimson)] hover:text-[var(--accent-crimson)] disabled:opacity-35"
                    >
                      <Hand className="h-3.5 w-3.5" /> Pass
                    </button>
                    {/* The clock bar above already says who is forcing, so phones only need the action */}
                    {isPhone && beingTargeted && (
                      <button
                        type="button"
                        disabled={!canBlockForce}
                        onClick={() => onRejectForce(deskMgr.id)}
                        className="inline-flex min-h-[48px] shrink-0 items-center gap-1 rounded-xl bg-[var(--accent-crimson)] px-3 text-xs font-bold text-white disabled:opacity-40"
                      >
                        <ShieldAlert className="h-3.5 w-3.5" /> Block ${bailoutCost}
                      </button>
                    )}
                  </div>

                  {/* Helper consequence line neatly underneath button */}
                  <div className="hd-bid-helper text-center font-sans text-[11.5px] font-medium text-[var(--text-secondary)]">
                    {effectiveTab === 'force' && targetOpp
                      ? `$${submitBudgetLeft} budget left · ${deskMgr.openSlots} open · ${targetOpp.name} can reject for $${forceRejectCost}`
                      : submitNextSpots === 0
                      ? `$${submitBudgetLeft} budget left · fills final ${submitSlotsTaken === 2 ? 'spots' : 'spot'}`
                      : `$${submitBudgetLeft} budget left · ${submitNextSpots} spots open · $${submitMaxNext} max next bid`}
                  </div>
                </form>

                {/* Calm SLOT row */}
                {effectiveTab === 'take' && (
                  <div className="border-t border-[var(--border-subtle)] pt-2">
                    {renderSlotPicker(deskMgr, activeSlotVal, setActiveSlot, auction.player, true)}
                  </div>
                )}

                {room.settings.powerUpsEnabled && !deskMgr.powerUpUsed && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-2">
                    <span className="font-mono-num text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                      1x Power-Up
                    </span>
                    <button
                      type="button"
                      disabled={Boolean(room.clockPaused)}
                      onClick={() => { if (!room.clockPaused) onUsePowerUp({ managerId: deskMgr.id, type: 'respin' }); }}
                      className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--surface-pill)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent-gold)] disabled:opacity-45"
                    >
                      <RefreshCw className="h-2.5 w-2.5" /> Re-Spin
                    </button>
                    {targetOpp && (
                      <button
                        type="button"
                        disabled={Boolean(room.clockPaused)}
                        onClick={() => {
                          if (room.clockPaused) return;
                          onUsePowerUp({ managerId: deskMgr.id, type: 'freeze', targetManagerId: targetOpp.id });
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--surface-pill)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent-gold)] disabled:opacity-45"
                      >
                        <Snowflake className="h-2.5 w-2.5" /> Freeze {targetOpp.name}
                      </button>
                    )}
                  </div>
                )}

                <div className="hidden text-center font-sans text-[11px] font-medium tracking-[0.04em] text-[var(--text-tertiary)] sm:block">
                  Keys: +/− bid · Enter submit · P pass
                </div>
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  // Determine left/right manager cards for balanced 3-column bottom layout
  const drafters = room.managers.filter((m) => !m.isHostOnly);
  const localSeat =
    room.playStyle === 'online'
      ? drafters.find((m) => m.isYou) || drafters[0]
      : drafters.find((m) => m.id === activeTurnId) || drafters[0];
  const oppSeat = drafters.find((m) => m.id !== localSeat?.id);

  const pausedBanner = room.clockPaused && (
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--accent-gold)]/55 bg-[var(--accent-gold)]/15 px-3 py-2 font-mono-num text-xs font-bold uppercase text-[var(--text-primary)]">
          <span className="flex items-center gap-1.5">
            <Pause className="h-3.5 w-3.5" /> Clock Paused by Host
          </span>
          {room.isHost && (
            <button
              type="button"
              onClick={onTogglePause}
              className="flex items-center gap-1 rounded-md bg-[var(--accent-court)] px-2.5 py-1 text-[11px] font-bold uppercase text-white"
            >
              <Play className="h-3 w-3" /> Resume Clock
            </button>
          )}
        </div>
      );

  const stage = (
    <DraftStageShell
      marqueeTitle="HOOPDUEL DRAFT NIGHT"
      lotLabel={lotLabel}
      teamAccentColor={teamAccent}
      leftWingTitle="LIVE BID TAPE"
      leftWingContent={leftWingContent}
      centerContent={centerContent}
      rightWingTitle={rightWingTitle}
      rightWingContent={rightWingContent}
      leftDesk={leftDesk}
      rightDesk={rightDesk}
      progressPct={pct}
      countdown={{
        timeLeft: auction.timeLeft,
        maxTime: auction.maxTime,
        running:
          !room.clockPaused &&
          (auction.status === 'open' || auction.status === 'sealed-open' || auction.status === 'team-picking'),
        // Every one of these changes restarts the server clock.
        resetKey: [
          auction.roundNumber,
          auction.status,
          activeTurnId,
          auction.highBid,
          auction.highBidderId,
          auction.bidIntent,
        ].join('|'),
      }}
      urgent={urgent}
      forced={isForceActive}
      hideFeeds={isPhone || !fullStageLayout}
    />
  );

  if (isPhone) {
    const railManagers = [...drafters].sort((a, b) =>
      room.playStyle === 'online' ? Number(Boolean(b.isYou)) - Number(Boolean(a.isYou)) : 0
    );
    const seenIdx = chatList.findIndex((c) => c.id === seenChatId);
    const unread = phoneSheet === 'feed' ? 0 : chatList.slice(seenIdx + 1).filter((c) => !c.isYou).length;
    const lastChatId = chatList[chatList.length - 1]?.id ?? null;
    const sheetManager = drafters.find((m) => m.id === phoneSheet);
    const closeSheet = () => {
      if (phoneSheet === 'feed') setSeenChatId(lastChatId);
      setPhoneSheet(null);
    };
    const turnNote = turn?.isYours ? `Your turn · ${auction.timeLeft}s · Back to bidding` : null;

    return (
      <div className="hd-phone">
        {pausedBanner}
        {stage}
        <ManagerRail room={room} managers={railManagers} onOpen={setPhoneSheet} />
        <PhoneTicker latest={room.feed?.[0]?.text} unread={unread} onOpen={() => setPhoneSheet('feed')} />
        <div className="hd-phone-dock">{renderBiddingDock()}</div>

        {phoneSheet === 'feed' && (
          <PhoneSheet title="Bid log and chat" turnNote={turnNote} onClose={closeSheet}>
            <div className="hd-sheet-feed">
              {room.feed.slice(0, 12).map((item) => (
                <div key={item.id}>{item.text}</div>
              ))}
            </div>
            <div className="hd-chat-wing-list">
              {chatList.length === 0 ? (
                <div className="text-xs text-[var(--text-tertiary)]">No messages yet</div>
              ) : (
                chatList.slice(-20).map((msg) => (
                  <div key={msg.id} className={`hd-chat-wing-msg ${msg.isYou ? 'hd-chat-wing-msg--you' : ''}`}>
                    <div className={`hd-chat-wing-sender ${msg.isYou ? 'hd-chat-wing-sender--you' : ''}`}>
                      {msg.senderName}
                    </div>
                    <div>{msg.text}</div>
                  </div>
                ))
              )}
            </div>
            <div className="hd-sheet-chatbar">{renderChatControls()}</div>
          </PhoneSheet>
        )}

        {sheetManager && (
          <PhoneSheet title="Roster" turnNote={turnNote} onClose={closeSheet}>
            {/* Without the auction the card shows only the roster, with no turn highlight or dimming */}
            <RosterBoard
              room={{ ...room, managers: [sheetManager], auction: null }}
              onSwapSlots={onSwapSlots}
              onAutoOptimize={onAutoOptimize}
              onSetMinutes={onSetMinutes}
              compact
            />
          </PhoneSheet>
        )}
      </div>
    );
  }

  return (
    <div className={fullStageLayout ? 'hd-duel' : 'hd-crowd'}>
      {pausedBanner}

      {stage}

      {fullStageLayout ? (
        <div className="hd-stage-lower-grid">
          {renderStageManagerCard(localSeat, room.playStyle === 'online' && localSeat?.isYou ? 'Your Roster' : 'Manager 1', auction.player)}
          {renderBiddingDock()}
          {renderStageManagerCard(oppSeat, oppSeat?.isBot ? 'Opponent · CPU' : 'Opponent', auction.player)}
        </div>
      ) : (
        // Rooms of 3+ share the width with the rosters, so bidding comes before the feeds to stay on screen.
        <>
          <div className="hd-crowd-dock">{renderBiddingDock()}</div>
          <div className="hd-stage-feeds-below">
            <StageFeed side="left" title="LIVE BID TAPE">{leftWingContent}</StageFeed>
            <StageFeed side="right" title={rightWingTitle}>{rightWingContent}</StageFeed>
          </div>
        </>
      )}

      {renderUtilityBar()}
    </div>
  );
}
