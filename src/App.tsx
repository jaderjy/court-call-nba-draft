import { useState, useEffect, useRef } from 'react';
import { Flame, ScrollText } from 'lucide-react';
import { DraftMode, ReactionEvent, RoomSettings, RoomState } from './types';
import { emitAck, getSocket } from './utils/socket';
import { isSoundMuted, setSoundMuted, sfx } from './utils/sound';
import { TopBar } from './components/TopBar';
import { HomeScreen } from './components/HomeScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { AuctionStage } from './components/AuctionStage';
import { RosterBoard } from './components/RosterBoard';
import { RevealCeremony } from './components/RevealCeremony';
import { PrepScreen } from './components/PrepScreen';
import { ShowdownScreen } from './components/ShowdownScreen';
import { ReactionOverlay } from './components/ReactionOverlay';
import { DeepCutGame } from './components/DeepCutGame';
import { DeepCutDuelStage } from './components/DeepCutDuelStage';
import { DailyCapGame } from './components/DailyCapGame';
import { LegalFooter, LegalPage } from './components/LegalFooter';

type SoloView = 'home' | 'deep-cut' | 'daily-cap' | 'privacy' | 'terms';

function getInitialSoloView(): SoloView {
  if (typeof window === 'undefined') return 'home';
  const p = window.location.pathname;
  if (p === '/privacy') return 'privacy';
  if (p === '/terms') return 'terms';
  if (p === '/deep-cut') return 'deep-cut';
  if (p === '/daily') return 'daily-cap';
  return 'home';
}

export default function App() {
  const [room, setRoom] = useState<RoomState | null>(null);
  const [soloView, setSoloView] = useState<SoloView>(() => getInitialSoloView());
  const [muted, setMuted] = useState(() => isSoundMuted());
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'gold' | 'red' | 'emerald' } | null>(null);
  const [busy, setBusy] = useState(false);
  const [myVote, setMyVote] = useState<string | null>(null);
  const [logExpanded, setLogExpanded] = useState(false);
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);

  useEffect(() => {
    if (!room || room.phase !== 'showdown') {
      setMyVote(null);
    }
  }, [room?.phase, room?.code]);

  const prevStateRef = useRef<{
    highBid: number;
    timeLeft: number;
    soldId: string | null;
    revealId: string | null;
    phase: string | null;
    spinNonce: number;
  }>({
    highBid: 0,
    timeLeft: 10,
    soldId: null,
    revealId: null,
    phase: null,
    spinNonce: 0,
  });

  const showToast = (text: string, tone: 'gold' | 'red' | 'emerald' = 'gold') => {
    setToast({ text, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 2800);
  };

  useEffect(() => {
    const socket = getSocket();

    const handleState = (next: RoomState) => {
      const prev = prevStateRef.current;

      // Trigger tasteful synthesized Web Audio cues on state changes
      if (next.auction) {
        if (next.auction.status === 'open' && next.auction.highBid > prev.highBid && next.auction.highBid > 0) {
          sfx.bid();
        }
        if (
          next.auction.status === 'open' &&
          next.auction.timeLeft <= 3 &&
          next.auction.timeLeft > 0 &&
          next.auction.timeLeft !== prev.timeLeft
        ) {
          sfx.tick(next.auction.timeLeft === 1);
        }
      }

      if (next.lastSoldBanner && next.lastSoldBanner.id !== prev.soldId) {
        sfx.gavel();
        if (next.lastSoldBanner.source === 'forced') {
          showToast(
            `${next.lastSoldBanner.forcedByName} paid $${next.lastSoldBanner.pricePaid} to FORCE a player onto ${next.lastSoldBanner.managerName}!`,
            'red'
          );
        } else {
          showToast(
            `${next.lastSoldBanner.managerName} got ${
              next.lastSoldBanner.isHidden ? 'a Mystery Pick' : next.lastSoldBanner.player.name
            } ($${next.lastSoldBanner.pricePaid})`,
            'emerald'
          );
        }
      }

      if (next.currentReveal && next.currentReveal.id !== prev.revealId) {
        sfx.flip();
      }

      if (next.phase === 'showdown' && prev.phase && prev.phase !== 'showdown') {
        sfx.fanfare();
      }

      if ((next.snake && next.snake.spinNonce > prev.spinNonce) || (next.auction?.spinNonce && next.auction.spinNonce > prev.spinNonce)) {
        sfx.wheelTick();
      }

      prevStateRef.current = {
        highBid: next.auction?.highBid ?? 0,
        timeLeft: next.auction?.timeLeft ?? 10,
        soldId: next.lastSoldBanner?.id ?? null,
        revealId: next.currentReveal?.id ?? null,
        phase: next.phase,
        spinNonce: Math.max(next.snake?.spinNonce ?? 0, next.auction?.spinNonce ?? 0),
      };

      setRoom(next);
      if (next.phase === 'lobby') setMyVote(null);
    };

    const handleReaction = (rx: ReactionEvent) => {
      setReactions((prev) => [...prev.slice(-14), rx]);
      setTimeout(() => {
        setReactions((prev) => prev.filter((item) => item.id !== rx.id));
      }, 2500);
    };

    socket.on('room:state', handleState);
    socket.on('room:reaction', handleReaction);

    return () => {
      socket.off('room:state', handleState);
      socket.off('room:reaction', handleReaction);
    };
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setSoundMuted(next);
    setMuted(next);
  };

  const handleCreateOnline = async (name: string, mode: DraftMode = 'blind-clue') => {
    setBusy(true);
    setError(null);
    const res = await emitAck<{ code: string; clientToken: string; state: RoomState }>('room:create', {
      hostName: name,
      playStyle: 'online',
      initialSettings: { mode },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Could not create room.');
      return;
    }
    if (res.clientToken) localStorage.setItem(`cc_tok_${res.code}`, res.clientToken);
    setRoom(res.state);
  };

  const handleCreateLocal = async (name: string, mode: DraftMode = 'blind-clue') => {
    setBusy(true);
    setError(null);
    const res = await emitAck<{ code: string; clientToken: string; state: RoomState }>('room:create', {
      hostName: name,
      playStyle: 'local',
      initialSettings: { mode },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Could not start local party.');
      return;
    }
    setRoom(res.state);
  };

  const handleJoinRoom = async (code: string, name: string) => {
    setBusy(true);
    setError(null);
    const clean = code.toUpperCase().trim();
    const clientToken = localStorage.getItem(`cc_tok_${clean}`) || undefined;
    const res = await emitAck<{ code: string; clientToken: string; state: RoomState }>('room:join', {
      code: clean,
      name,
      clientToken,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Could not join room.');
      return;
    }
    if (res.clientToken) localStorage.setItem(`cc_tok_${res.code}`, res.clientToken);
    setRoom(res.state);
  };

  const navigateSolo = (view: SoloView) => {
    setSoloView(view);
    const pathMap: Record<SoloView, string> = {
      home: '/',
      'deep-cut': '/deep-cut',
      'daily-cap': '/daily',
      privacy: '/privacy',
      terms: '/terms',
    };
    const nextPath = pathMap[view];
    const currentSearch = window.location.pathname === nextPath ? window.location.search : '';
    window.history.replaceState({}, '', `${nextPath}${currentSearch}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLeave = async () => {
    if (room) {
      await emitAck('room:leave');
      setRoom(null);
      setError(null);
      setMyVote(null);
    }
    navigateSolo('home');
  };

  const callAction = async (event: string, payload: Record<string, unknown> = {}) => {
    setError(null);
    const res = await emitAck(event, payload);
    if (!res.ok && res.error) {
      setError(res.error);
      showToast(res.error, 'red');
    }
  };

  return (
    <div className="min-h-screen text-slate-100">
      <TopBar
        room={room}
        muted={muted}
        onToggleMute={toggleMute}
        onLeave={handleLeave}
        inSoloView={!room && soloView !== 'home'}
        soloView={soloView}
        onNavigateSolo={navigateSolo}
      />

      {/* Live Toast */}
      {toast && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-50 w-[92%] max-w-md -translate-x-1/2 animate-slide-up">
          <div
            className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-center text-xs font-semibold shadow-xl ${
              toast.tone === 'red'
                ? 'border-rose-500/50 bg-[#1A0E12] text-rose-200'
                : toast.tone === 'emerald'
                ? 'border-emerald-500/50 bg-[#0D1A15] text-emerald-200'
                : 'border-zinc-700 bg-[#121419] text-zinc-100'
            }`}
          >
            {toast.tone === 'red' && <Flame className="h-4 w-4 shrink-0 text-rose-400" />}
            {toast.text}
          </div>
        </div>
      )}

      {/* Phase Router */}
      {!room && soloView === 'home' && (
        <>
          <HomeScreen
            onCreateOnline={handleCreateOnline}
            onCreateLocal={handleCreateLocal}
            onJoinRoom={handleJoinRoom}
            onOpenDeepCut={() => navigateSolo('deep-cut')}
            onOpenDailyCap={() => navigateSolo('daily-cap')}
            error={error}
            busy={busy}
          />
          <LegalFooter
            onOpenPrivacy={() => navigateSolo('privacy')}
            onOpenTerms={() => navigateSolo('terms')}
          />
        </>
      )}

      {!room && soloView === 'deep-cut' && (
        <>
          <DeepCutGame
            onBackHome={() => navigateSolo('home')}
            onHostLiveDuel={() =>
              handleCreateOnline(
                (typeof localStorage !== 'undefined' && localStorage.getItem('cc_name')?.trim()) || 'Hooper',
                'deep-cut-duel'
              )
            }
          />
          <LegalFooter
            onOpenPrivacy={() => navigateSolo('privacy')}
            onOpenTerms={() => navigateSolo('terms')}
          />
        </>
      )}

      {!room && soloView === 'daily-cap' && (
        <>
          <DailyCapGame onBackHome={() => navigateSolo('home')} />
          <LegalFooter
            onOpenPrivacy={() => navigateSolo('privacy')}
            onOpenTerms={() => navigateSolo('terms')}
          />
        </>
      )}

      {!room && (soloView === 'privacy' || soloView === 'terms') && (
        <LegalPage kind={soloView} onBack={() => navigateSolo('home')} />
      )}

      {room?.phase === 'lobby' && (
        <LobbyScreen
          room={room}
          onUpdateSettings={(patch: Partial<RoomSettings>) => callAction('room:updateSettings', patch)}
          onAddBot={() => callAction('room:addBot')}
          onAddLocalManager={(name) => callAction('room:addLocalManager', { name })}
          onRemoveManager={(managerId) => callAction('room:removeManager', { managerId })}
          onRenameManager={(managerId, name) => callAction('room:renameManager', { managerId, name })}
          onStart={() => callAction('room:start')}
          error={error}
        />
      )}

      {room && room.phase !== 'lobby' && room.settings.mode === 'deep-cut-duel' && room.deepCut && (
        <DeepCutDuelStage
          room={room}
          onGuess={async (managerId, guess) => {
            const res = await emitAck<{
              locked?: boolean;
              valid?: boolean;
              feedbackTone?: string;
              feedbackTitle?: string;
            }>('deepcut:guess', { managerId, guess });
            return {
              ok: res.ok,
              error: res.error,
              feedbackTone: (res as any).feedbackTone,
              feedbackTitle: (res as any).feedbackTitle,
              locked: res.locked,
              valid: res.valid,
            };
          }}
          onSkip={(managerId) => callAction('deepcut:skip', { managerId })}
          onNextRound={() => callAction('deepcut:next')}
          onRematch={() => callAction('room:rematch')}
          onLeave={handleLeave}
        />
      )}

      {room?.phase === 'drafting' && room.settings.mode !== 'deep-cut-duel' && (
        <main className="mx-auto max-w-7xl px-4 py-5 pb-16">
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Stage + Feed */}
            <div className={`space-y-4 ${room.settings.mode === 'salary-cap' ? 'lg:col-span-12' : 'lg:col-span-6'}`}>
              <AuctionStage
                room={room}
                onBid={(managerId, amount, slotIndex) =>
                  callAction('auction:bid', { managerId, amount, slotIndex })
                }
                onForceBid={(managerId, targetManagerId, amount) =>
                  callAction('auction:forceBid', { managerId, targetManagerId, amount })
                }
                onPass={(managerId) => {
                  sfx.pass();
                  callAction('auction:pass', { managerId });
                }}
                onAcceptFree={(managerId, slotIndex) =>
                  callAction('auction:accept', { managerId, slotIndex })
                }
                onBonusClue={() => callAction('auction:bonusClue')}
                onNextLeftover={() => callAction('auction:nextLeftover')}
                onPickTeamPlayer={(playerId, slotIndex) =>
                  callAction('auction:pickTeamPlayer', { playerId, slotIndex })
                }
                onUsePowerUp={(payload) => callAction('powerup:use', payload)}
                onSubmitSalaryCap={(managerId, playerIds) => callAction('cap:submit', { managerId, playerIds })}
                onSealedBid={(managerId, amount, slotIndex) =>
                  callAction('auction:sealedBid', { managerId, amount, slotIndex })
                }
                onHostPutPlayer={(payload) => callAction('host:putCustomPlayer', payload)}
                onSpinWheel={(managerId) => callAction('snake:spinWheel', { managerId })}
                onPickSnake={(playerId, slotIndex) =>
                  callAction('snake:pickPlayer', { playerId, slotIndex })
                }
                onWildcard={() => callAction('snake:wildcard')}
              />

              {/* Compact Collapsible Draft Log */}
              <div className="rounded-xl border border-zinc-800 bg-[#121419] px-3.5 py-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    <ScrollText className="h-3.5 w-3.5 text-[#F97316]" />
                    Draft Log
                  </div>
                  {room.feed.length > 3 && (
                    <button
                      type="button"
                      onClick={() => setLogExpanded((v) => !v)}
                      className="text-[10px] font-semibold text-zinc-400 hover:text-white"
                    >
                      {logExpanded ? 'Collapse' : `Show ${Math.min(10, room.feed.length)}`}
                    </button>
                  )}
                </div>
                <div className={`mt-1.5 space-y-1 overflow-y-auto pr-1 text-xs ${logExpanded ? 'max-h-40' : ''}`}>
                  {room.feed.slice(0, logExpanded ? 10 : 3).map((item) => (
                    <div
                      key={item.id}
                      className={
                        item.tone === 'gold'
                          ? 'font-medium text-amber-300'
                          : item.tone === 'red'
                          ? 'font-medium text-rose-300'
                          : item.tone === 'emerald'
                          ? 'font-medium text-emerald-300'
                          : item.tone === 'blue'
                          ? 'text-zinc-300'
                          : 'text-zinc-400'
                      }
                    >
                      {item.text}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Live Side-by-Side Rosters */}
            {room.settings.mode !== 'salary-cap' && (
              <div className="lg:col-span-6">
                <RosterBoard
                  room={room}
                  onSwapSlots={(managerId, idxA, idxB) =>
                    callAction('roster:swap', { managerId, idxA, idxB })
                  }
                  onAutoOptimize={(managerId) => callAction('roster:autoOptimize', { managerId })}
                  onSetMinutes={(managerId, minutesBySlot) =>
                    callAction('roster:setMinutes', { managerId, minutesBySlot })
                  }
                  compact
                />
              </div>
            )}
          </div>
        </main>
      )}

      {room?.phase === 'revealing' && room.settings.mode !== 'deep-cut-duel' && (
        <RevealCeremony
          room={room}
          onRevealNext={() => callAction('reveal:next')}
          onRevealAll={() => callAction('reveal:all')}
          onSwapSlots={(managerId, idxA, idxB) =>
            callAction('roster:swap', { managerId, idxA, idxB })
          }
          onAutoOptimize={(managerId) => callAction('roster:autoOptimize', { managerId })}
          onUsePowerUp={(payload) => callAction('powerup:use', payload)}
        />
      )}

      {room?.phase === 'prep' && room.settings.mode !== 'deep-cut-duel' && (
        <PrepScreen
          room={room}
          onSwapSlots={(managerId, idxA, idxB) =>
            callAction('roster:swap', { managerId, idxA, idxB })
          }
          onAutoOptimize={(managerId) => callAction('roster:autoOptimize', { managerId })}
          onSetMinutes={(managerId, minutesBySlot) =>
            callAction('roster:setMinutes', { managerId, minutesBySlot })
          }
          onToggleReady={(managerId) => callAction('prep:ready', { managerId })}
        />
      )}

      {room?.phase === 'showdown' && room.settings.mode !== 'deep-cut-duel' && (
        <ShowdownScreen
          room={room}
          myVote={myVote}
          onSimulate={(seriesLength) =>
            callAction('showdown:simulate', seriesLength ? { seriesLength } : {})
          }
          onVote={(managerId) => {
            setMyVote(managerId);
            callAction('showdown:vote', { managerId });
          }}
          onSwapSlots={(managerId, idxA, idxB) =>
            callAction('roster:swap', { managerId, idxA, idxB })
          }
          onAutoOptimize={(managerId) => callAction('roster:autoOptimize', { managerId })}
          onSetMinutes={(managerId, minutesBySlot) =>
            callAction('roster:setMinutes', { managerId, minutesBySlot })
          }
          onRematch={() => callAction('room:rematch')}
        />
      )}

      {room && (
        <ReactionOverlay
          reactions={reactions}
          onSend={(emoji) => {
            const me = room.managers.find((m) => m.isYou && !m.isBot);
            getSocket().emit('room:reaction', { emoji, senderName: me?.name || '' });
          }}
        />
      )}
    </div>
  );
}
