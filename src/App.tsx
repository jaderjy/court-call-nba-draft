import { LeaveDialog } from './components/LeaveDialog';
import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { Flame, ScrollText } from 'lucide-react';
import { DraftMode, GameplanId, QuickMatchQueueKey, ReactionEvent, RoomSettings, RoomState, ShowdownCursor } from './types';
import { classifySpoilerVisibility } from '../shared/spoilerCursor.js';
import { emitAck, getSocket, waitForConnection } from './utils/socket';
import { LeagueSaveNotice } from './components/LeagueSaveNotice';
import { ChallengeBanner } from './components/DraftChallengeActions';
import { usePhoneLayout } from './utils/usePhoneLayout';
import { local, session as sessionStore } from './utils/browserStorage';
import { isSoundMuted, setSoundMuted, sfx } from './utils/sound';
import { getAuctionTurn } from './utils/draftTurn';
import { isTurnChimeOn } from './utils/turnChime';
import { TopBar } from './components/TopBar';
import { HomeScreen, PresenceInfo } from './components/HomeScreen';
import { GameDayScene } from './components/Scenes';
import { ReactionOverlay } from './components/ReactionOverlay';
import { RoomChatDock, ChatSendResult } from './components/RoomChatDock';
import { LegalFooter, LegalPage } from './components/LegalFooter';
import { trackPlay } from './utils/playMetrics';
import { getOrCreateClientId } from './utils/challengeLink';
import { getStreamerMode } from './utils/avatarPrefs';
import { useAuth } from './utils/authContext';
import { captureVisitSourceOnce, sendVisitSource } from './utils/visitSource';
import { CONTAINER } from './utils/layout';
import {
  loadAccountSettings,
  loadAuctionStage,
  loadAuthPages,
  loadComparePage,
  loadChallengePage,
  loadCrewPage,
  loadDailyCap,
  loadDeepCutDuel,
  loadFinal24,
  loadGmProfile,
  loadGuidePages,
  loadLiveShowdown,
  loadLobby,
  loadMatchRecap,
  loadPrepScreen,
  loadRankings,
  loadRevealCeremony,
  loadRosterBoard,
  loadShowdown,
} from './utils/preloadRoutes';

// Code-split the 5,203-player directory + solo trivia/dynasty views out of the initial bundle
const LobbyScreen = lazy(loadLobby);
const AuctionStage = lazy(loadAuctionStage);
const RosterBoard = lazy(loadRosterBoard);
const RevealCeremony = lazy(loadRevealCeremony);
const PrepScreen = lazy(loadPrepScreen);
const ShowdownScreen = lazy(loadShowdown);
const SeasonStage = lazy(() => import('./components/SeasonStage').then((m) => ({ default: m.SeasonStage })));
const LiveShowdown = lazy(loadLiveShowdown);
const DeepCutDuelStage = lazy(loadDeepCutDuel);
const Final24Game = lazy(loadFinal24);
const DailyCapGame = lazy(loadDailyCap);
const MatchRecapPage = lazy(loadMatchRecap);
const HowToPlayPage = lazy(() => loadGuidePages().then((m) => ({ default: m.HowToPlayPage })));
const RankingsScreen = lazy(loadRankings);
const AboutPage = lazy(() => loadGuidePages().then((m) => ({ default: m.AboutPage })));
const ContactPage = lazy(() => loadGuidePages().then((m) => ({ default: m.ContactPage })));
const AuthPage = lazy(() => loadAuthPages().then((m) => ({ default: m.AuthPage })));
const ForgotPasswordPage = lazy(() => loadAuthPages().then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => loadAuthPages().then((m) => ({ default: m.ResetPasswordPage })));
const AccountSettingsPage = lazy(loadAccountSettings);
const GmProfilePage = lazy(loadGmProfile);
const ComparePage = lazy(loadComparePage);
const ChallengePage = lazy(loadChallengePage);
const CrewPage = lazy(loadCrewPage);
const OwnerNumbersPage = lazy(() => import('./components/OwnerNumbersPage').then((m) => ({ default: m.OwnerNumbersPage })));

function LazyFallback() {
  return (
    <div className="flex min-h-[50vh] w-full items-center justify-center p-8" role="status" aria-live="polite">
      <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)]">
        Loading…
      </div>
    </div>
  );
}

type SoloView =
  | 'home'
  | '1v1-nba-draft'
  | 'final-24'
  | 'deep-cut'
  | 'daily-cap'
  | 'match-recap'
  | 'rankings'
  | 'how-to-play'
  | 'about'
  | 'contact'
  | 'privacy'
  | 'terms'
  | 'login'
  | 'signup'
  | 'forgot-password'
  | 'reset-password'
  | 'account'
  | 'gm-profile'
  | 'compare'
  | 'challenge'
  | 'crew'
  | 'owner-numbers'
  | 'missing';

const CANONICAL_ORIGIN = 'https://hoopduel.app';

const CLIENT_HEAD_META: Record<SoloView, { title: string; description: string; canonicalPath: string; robots?: string }> = {
  home: {
    title: 'HoopDuel — The $20 NBA Draft Game & Daily Basketball Challenges',
    description: 'Play HoopDuel, a fast 1v1 NBA auction draft and daily basketball game. Outbid friends or the CPU across 8 formats, play Final 24, or build a $15 Dynasty.',
    canonicalPath: '/',
  },
  '1v1-nba-draft': {
    title: '1v1 NBA Auction Draft Game — 8 Live Formats | HoopDuel',
    description: 'Play a live 1v1 NBA auction draft against friends or the CPU. Outbid opponents under a $20 cap across 8 draft formats, build a 5-man squad from 362 NBA legends, and simulate a Best-of-7.',
    canonicalPath: '/',
  },
  'final-24': {
    title: 'Final 24 — Daily NBA Clutch Play & 5v5 Simulation | HoopDuel',
    description: 'Down 2 with 24.0 seconds left against a classic NBA defense. Recall 3 players around 2 locked teammates, go for the 3 to win or the 2 for overtime, and run 5v5 live across 100 deterministic simulations.',
    canonicalPath: '/final-24',
  },
  'deep-cut': {
    title: 'Final 24 — Daily NBA Clutch Play & 5v5 Simulation | HoopDuel',
    description: 'Down 2 with 24.0 seconds left against a classic NBA defense. Recall 3 players around 2 locked teammates, go for the 3 to win or the 2 for overtime, and run 5v5 live across 100 deterministic simulations.',
    canonicalPath: '/final-24',
    robots: 'noindex, follow',
  },
  'daily-cap': {
    title: '$15 Dynasty — $15 NBA Team Builder & Playoff Coaching Game | HoopDuel',
    description: 'Build a 5-man NBA team under a $15 salary cap in $15 Dynasty. Draft legends with hidden ratings, set pre-tip roles and coverage, adjust mid-series, and coach a 4-round playoff run.',
    canonicalPath: '/15-dollar-dynasty',
  },
  'how-to-play': {
    title: 'How to Play HoopDuel — NBA Draft Rules, Scoring & 8 Formats',
    description: 'Complete rules and scoring guide for HoopDuel NBA auction drafts, all 8 draft formats, 240-minute rotation simulation, Final 24, and $15 Dynasty.',
    canonicalPath: '/how-to-play',
  },
  rankings: {
    title: 'Daily Rankings | HoopDuel',
    description: 'Today’s Final 24 and $15 Dynasty standings on HoopDuel.',
    canonicalPath: '/rankings',
  },
  about: {
    title: 'About HoopDuel — Independent NBA Draft & Trivia Game',
    description: 'Learn how HoopDuel works, our possession simulator, 5,200+ NBA trivia pool, and original editorial illustrations.',
    canonicalPath: '/about',
  },
  contact: {
    title: 'Contact HoopDuel — Feedback & Inquiries',
    description: 'Report bugs, request player stat corrections, or send partnership and advertising inquiries to HoopDuel.',
    canonicalPath: '/contact',
  },
  privacy: {
    title: 'Privacy Policy | HoopDuel',
    description: 'HoopDuel privacy policy covering browser storage, leaderboard data, and third-party advertising cookies.',
    canonicalPath: '/privacy',
  },
  terms: {
    title: 'Terms of Use | HoopDuel',
    description: 'Terms of use and independent fan-made basketball game disclaimer for HoopDuel.',
    canonicalPath: '/terms',
  },
  login: {
    title: 'Log In | HoopDuel',
    description: 'Sign in to your HoopDuel account.',
    canonicalPath: '/login',
    robots: 'noindex, nofollow',
  },
  signup: {
    title: 'Create Account | HoopDuel',
    description: 'Create an optional HoopDuel account.',
    canonicalPath: '/signup',
    robots: 'noindex, nofollow',
  },
  'forgot-password': {
    title: 'Forgot Password | HoopDuel',
    description: 'Request a password reset link.',
    canonicalPath: '/forgot-password',
    robots: 'noindex, nofollow',
  },
  'reset-password': {
    title: 'Reset Password | HoopDuel',
    description: 'Set a new password for your HoopDuel account.',
    canonicalPath: '/reset-password',
    robots: 'noindex, nofollow',
  },
  account: {
    title: 'Account Settings | HoopDuel',
    description: 'Manage your HoopDuel profile, email, and password.',
    canonicalPath: '/account',
    robots: 'noindex, nofollow',
  },
  'gm-profile': {
    title: 'GM Profile | HoopDuel',
    description: 'Career resume, Arena Rafters, and Signature Players on HoopDuel.',
    canonicalPath: '/',
  },
  challenge: {
    title: 'Beat My Draft | HoopDuel',
    description: 'Draft from a friend’s board, then play your team against theirs.',
    canonicalPath: '/',
    robots: 'noindex, follow',
  },
  crew: {
    title: 'Friend Crew | HoopDuel',
    description: 'Live draft standings and daily scores for your HoopDuel crew.',
    canonicalPath: '/',
    robots: 'noindex, follow',
  },
  compare: {
    title: 'Spoiler-Free Compare | HoopDuel',
    description: 'Finish today’s challenge to unlock picks and compare side-by-side.',
    canonicalPath: '/',
    robots: 'noindex, follow',
  },
  'match-recap': {
    title: 'Match Recap | HoopDuel',
    description: 'See full squads, box scores, and vote who drafted better on HoopDuel.',
    canonicalPath: '/',
  },
  'owner-numbers': {
    title: 'Page not found | HoopDuel',
    description: 'That court link does not exist or may have moved.',
    canonicalPath: '/',
    robots: 'noindex, nofollow',
  },
  missing: {
    title: 'Page not found | HoopDuel',
    description: 'That court link does not exist or may have moved.',
    canonicalPath: '/',
    robots: 'noindex, nofollow',
  },
};

const ACTIVE_ROOM_KEY = 'hd_active_room_v1';

interface ActiveRoomSession {
  code: string;
  name: string;
  clientToken?: string;
  playStyle: 'online' | 'local';
  /** They chose to leave mid-game, so offer a way back instead of rejoining on reload. */
  left?: boolean;
}

function readActiveSession(ignoreInvite = false): ActiveRoomSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const urlCode = ignoreInvite ? null : new URLSearchParams(window.location.search).get('room');
    const raw = sessionStore.getItem(ACTIVE_ROOM_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ActiveRoomSession>;
      if (parsed?.code && (!urlCode || parsed.code.toUpperCase() === urlCode.toUpperCase())) {
        const cleanCode = String(parsed.code).toUpperCase().trim();
        const savedTok = local.getItem(`cc_tok_${cleanCode}`) || undefined;
        return {
          code: cleanCode,
          name: String(parsed.name || local.getItem('cc_name') || 'Hooper'),
          clientToken: parsed.clientToken || savedTok,
          playStyle: parsed.playStyle === 'local' ? 'local' : 'online',
          left: Boolean(parsed.left) && !urlCode,
        };
      }
    }
    if (urlCode) {
      const cleanCode = urlCode.toUpperCase().trim();
      const savedTok = local.getItem(`cc_tok_${cleanCode}`);
      if (savedTok) {
        return {
          code: cleanCode,
          name: local.getItem('cc_name') || 'Hooper',
          clientToken: savedTok,
          playStyle: 'online',
        };
      }
    }
  } catch {}
  return null;
}

function getInitialMatchId(): string | null {
  if (typeof window === 'undefined') return null;
  const m = window.location.pathname.match(/^\/match\/([A-Za-z0-9]+)$/);
  return m ? m[1].toUpperCase() : null;
}

function getInitialGmHandle(): string | null {
  if (typeof window === 'undefined') return null;
  const m = window.location.pathname.match(/^\/gm\/([^/]+)$/);
  return m ? decodeURIComponent(m[1]).replace(/^@/, '') : null;
}

function getInitialCompareToken(): string | null {
  if (typeof window === 'undefined') return null;
  const m = window.location.pathname.match(/^\/c\/([A-Za-z0-9_-]+)$/);
  return m ? m[1] : null;
}

function getInitialChallengeId(): string | null {
  if (typeof window === 'undefined') return null;
  return window.location.pathname.match(/^\/challenge\/([A-Za-z0-9]+)\/?$/)?.[1] ?? null;
}

function getInitialCrewCode(): string | null {
  if (typeof window === 'undefined') return null;
  return window.location.pathname.match(/^\/league\/([A-Za-z0-9]{1,10})\/?$/)?.[1].toUpperCase() ?? null;
}

function getInitialSoloView(): SoloView {
  if (typeof window === 'undefined') return 'home';
  const p = window.location.pathname.replace(/\/+$/, '') || '/';
  if (p === '/privacy') return 'privacy';
  if (p === '/terms') return 'terms';
  if (p === '/login') return 'login';
  if (p === '/signup') return 'signup';
  if (p === '/forgot-password') return 'forgot-password';
  if (p === '/reset-password') return 'reset-password';
  if (p === '/account') return 'account';
  if (p === '/owner/numbers') return 'owner-numbers';
  if (p === '/rankings') return 'rankings';
  if (p === '/how-to-play') return 'how-to-play';
  if (p === '/about') return 'about';
  if (p === '/contact') return 'contact';
  if (p === '/1v1-nba-draft') return '1v1-nba-draft';
  if (p === '/final-24') return 'final-24';
  if (p === '/shotclock' || p === '/deep-cut') {
    window.history.replaceState({}, '', `/final-24${window.location.search}`);
    return 'final-24';
  }
  if (p === '/15-dollar-dynasty' || p === '/daily') return 'daily-cap';
  if (/^\/match\/[A-Za-z0-9]+$/.test(p)) return 'match-recap';
  if (/^\/gm\/[^/]+$/.test(p)) return 'gm-profile';
  if (/^\/c\/[A-Za-z0-9_-]+$/.test(p)) return 'compare';
  if (getInitialChallengeId()) return 'challenge';
  if (getInitialCrewCode()) return 'crew';
  return p === '/' ? 'home' : 'missing';
}

export default function App() {
  const { loading: authLoading, mergeNotice, dismissMergeNotice } = useAuth();
  const pendingSourceRef = useRef<string | null>(null);
  const [room, setRoom] = useState<RoomState | null>(null);
  const isPhone = usePhoneLayout();
  const [soloView, setSoloView] = useState<SoloView>(() => getInitialSoloView());
  const [routeSearch, setRouteSearch] = useState(() => (typeof window === 'undefined' ? '' : window.location.search));
  const [matchRecapId, setMatchRecapId] = useState<string | null>(() => getInitialMatchId());
  const [gmHandle, setGmHandle] = useState<string | null>(() => getInitialGmHandle());
  const [compareToken, setCompareToken] = useState<string | null>(() => getInitialCompareToken());
  const [challengeId, setChallengeId] = useState<string | null>(() => getInitialChallengeId());
  const [crewCode, setCrewCode] = useState<string | null>(() => getInitialCrewCode());
  const [muted, setMuted] = useState(() => isSoundMuted());
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'gold' | 'red' | 'emerald' } | null>(null);
  const [busy, setBusy] = useState(false);
  const [myVote, setMyVote] = useState<string | null>(null);
  const [logExpanded, setLogExpanded] = useState(false);
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);
  const [quickMatchMode, setQuickMatchMode] = useState<QuickMatchQueueKey | null>(null);
  const [presence, setPresence] = useState<PresenceInfo | null>(null);
  const [rejoining, setRejoining] = useState(false);

  const activeSessionRef = useRef<ActiveRoomSession | null>(null);
  const hasConnectedOnceRef = useRef(false);
  const queueWantedRef = useRef<string | null>(null);
  const creationIntentRef = useRef<{ key: string; id: string } | null>(null);
  const roomPhaseRef = useRef<RoomState['phase'] | null>(null);
  const roomMatchIdRef = useRef<string | null>(null);
  const showdownCursorRef = useRef<ShowdownCursor | null>(null);
  const lastSentCursorKeyRef = useRef<string>('');
  const [connected, setConnected] = useState(() => getSocket().connected);

  const [confirmLeave, setConfirmLeave] = useState(false);
  const [, setLeftTick] = useState(0);

  const saveActiveSession = (session: ActiveRoomSession) => {
    const cleanCode = session.code.toUpperCase().trim();
    const next: ActiveRoomSession = {
      code: cleanCode,
      name: session.name,
      clientToken: session.clientToken || local.getItem(`cc_tok_${cleanCode}`) || undefined,
      playStyle: session.playStyle,
    };
    activeSessionRef.current = next;
    try {
      sessionStore.setItem(ACTIVE_ROOM_KEY, JSON.stringify(next));
      if (next.clientToken) {
        local.setItem(`cc_tok_${cleanCode}`, next.clientToken);
      }
      const nextUrl = `/?room=${encodeURIComponent(cleanCode)}`;
      if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {}
  };

  const clearActiveSession = (clearInvite = true) => {
    activeSessionRef.current = null;
    try {
      sessionStore.removeItem(ACTIVE_ROOM_KEY);
      if (clearInvite && window.location.search.includes('room=')) {
        const params = new URLSearchParams(window.location.search);
        params.delete('room');
        const qs = params.toString();
        window.history.replaceState({}, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
      }
    } catch {}
  };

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
    myTurnKey: string | null;
    spinNonce: number;
  }>({
    highBid: 0,
    timeLeft: 10,
    soldId: null,
    revealId: null,
    phase: null,
    myTurnKey: null,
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
      if (activeSessionRef.current?.code !== next.code) return;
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

      const turn = getAuctionTurn(next);
      const myTurnKey = turn?.isYours ? `${next.auction?.roundNumber}|${next.auction?.highBid}|${turn.managerId}` : null;
      if (myTurnKey && myTurnKey !== prev.myTurnKey && isTurnChimeOn()) {
        sfx.yourTurn();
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
        myTurnKey,
        spinNonce: Math.max(next.snake?.spinNonce ?? 0, next.auction?.spinNonce ?? 0),
      };

      roomPhaseRef.current = next.phase;
      roomMatchIdRef.current = next.showdownPlayback?.matchId ?? null;
      if (next.phase !== 'showdown') {
        showdownCursorRef.current = null;
        lastSentCursorKeyRef.current = '';
      }
      setRoom(next);
      if (next.phase === 'lobby') setMyVote(null);
    };

    const handleReaction = (rx: ReactionEvent) => {
      // Client-side safety guard against WebSocket packet race between room:reaction and room:state
      if (roomPhaseRef.current === 'showdown' && rx.cursor) {
        const vis = classifySpoilerVisibility(
          rx.cursor,
          showdownCursorRef.current,
          roomMatchIdRef.current
        );
        if (vis !== 'visible') return;
      }
      setReactions((prev) => [...prev.slice(-14), rx]);
      setTimeout(() => {
        setReactions((prev) => prev.filter((item) => item.id !== rx.id));
      }, 2500);
    };

    const handleQueueMatched = (payload: { code: string; clientToken?: string | null; state: RoomState; requestId?: string }) => {
      if (!queueWantedRef.current || payload.requestId !== queueWantedRef.current) {
        if (payload.requestId) void emitAck('queue:leave', { requestId: payload.requestId });
        return;
      }
      queueWantedRef.current = null;
      setQuickMatchMode(null);
      void emitAck('queue:claim', { requestId: payload.requestId });
      saveActiveSession({
        code: payload.code,
        name: local.getItem('cc_name') || 'Hooper',
        clientToken: payload.clientToken || undefined,
        playStyle: 'online',
      });
      setRoom(payload.state);
      showToast(
        getStreamerMode()
          ? 'Matched! Entering your 1v1 room'
          : `Matched! Entering 1v1 room ${payload.code}`,
        'emerald'
      );
    };

    const handlePresence = (info: PresenceInfo) => {
      if (info && typeof info.online === 'number') setPresence(info);
    };

    const requestPresence = () => {
      socket.emit('presence:get', {}, (res?: { ok?: boolean } & PresenceInfo) => {
        if (res?.ok && typeof res.online === 'number') {
          setPresence({
            online: res.online,
            inRooms: res.inRooms,
            queue: res.queue,
          });
        }
      });
    };

    const handleConnect = () => {
      setConnected(true);
      requestPresence();
      if (!hasConnectedOnceRef.current) {
        hasConnectedOnceRef.current = true;
        return;
      }
      const sess = activeSessionRef.current;
      if (!sess) return;
      emitAck<{ code: string; clientToken?: string; state: RoomState }>('room:join', {
        code: sess.code,
        name: sess.name,
        clientToken: sess.clientToken,
      }).then((res) => {
        if (res.ok && res.state) {
          setError(null);
          saveActiveSession({
            code: res.code,
            name: sess.name,
            clientToken: res.clientToken || sess.clientToken,
            playStyle: res.state.playStyle,
          });
          setRoom(res.state);
        } else {
          clearActiveSession(false);
          setRoom(null);
          showToast('Previous room expired — start a new one!', 'gold');
        }
      });
    };

    if (socket.connected) {
      setConnected(true);
      hasConnectedOnceRef.current = true;
      requestPresence();
    }
    const handleDisconnect = () => {
      setConnected(false);
      setPresence(null);
      if (queueWantedRef.current) setError('Your search ended when the connection dropped. Find a match to rejoin the queue.');
      queueWantedRef.current = null;
      setQuickMatchMode(null);
      if (activeSessionRef.current) setError('Connection lost. Reconnecting…');
    };
    socket.on('disconnect', handleDisconnect);
    socket.on('connect', handleConnect);
    socket.on('room:state', handleState);
    socket.on('room:reaction', handleReaction);
    socket.on('queue:matched', handleQueueMatched);
    socket.on('presence:update', handlePresence);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('room:state', handleState);
      socket.off('room:reaction', handleReaction);
      socket.off('queue:matched', handleQueueMatched);
      socket.off('presence:update', handlePresence);
    };
  }, []);

  // Auto-rejoin active room after a page reload
  useEffect(() => {
    const initial = getInitialSoloView();
    if (initial !== 'home' && initial !== '1v1-nba-draft') return;
    const saved = readActiveSession();
    if (!saved || saved.left) return;
    let cancelled = false;
    activeSessionRef.current = saved;
    setRejoining(true);
    waitForConnection().then(() => emitAck<{ code: string; clientToken?: string; state: RoomState }>('room:join', {
      code: saved.code,
      name: saved.name,
      clientToken: saved.clientToken,
    })).then((res) => {
      if (cancelled) return;
      setRejoining(false);
      if (res.ok && res.state) {
        saveActiveSession({
          code: res.code,
          name: saved.name,
          clientToken: res.clientToken || saved.clientToken,
          playStyle: res.state.playStyle,
        });
        setRoom(res.state);
      } else {
        clearActiveSession(false);
        showToast('Previous room expired — start a new one!', 'gold');
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleMute = () => {
    const next = !muted;
    setSoundMuted(next);
    setMuted(next);
  };

  const createRoom = async (name: string, mode: DraftMode, playStyle: 'online' | 'local', cpu = false, leagueCode = '') => {
    setBusy(true);
    setError(null);
    if (queueWantedRef.current) await handleCancelMatch();
    const key = [name, mode, playStyle, cpu, leagueCode].join('|');
    if (creationIntentRef.current?.key !== key) {
      creationIntentRef.current = { key, id: crypto.randomUUID?.() || `room_${Date.now()}_${Math.random().toString(36).slice(2)}` };
    }
    const res = await emitAck<{ code: string; clientToken: string; state: RoomState }>('room:create', {
      hostName: name, memberId: getOrCreateClientId(), playStyle, initialSettings: { mode, leagueCode },
      cpu, requestId: creationIntentRef.current.id,
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Could not create room.');
      return;
    }
    creationIntentRef.current = null;
    saveActiveSession({ code: res.code, name, clientToken: res.clientToken || undefined, playStyle });
    setRoom(res.state);
  };
  const handleCreateOnline = (name: string, mode: DraftMode = 'open-auction', cpu = false) => createRoom(name, mode, 'online', cpu);
  const handleCreateLocal = (name: string, mode: DraftMode = 'open-auction') => createRoom(name, mode, 'local');

  const handleStartChallenge = async (id: string, name: string) => {
    setBusy(true);
    setError(null);
    if (queueWantedRef.current) await handleCancelMatch();
    const res = await emitAck<{ code: string; clientToken: string; state: RoomState }>('challenge:start', {
      challengeId: id, name, memberId: getOrCreateClientId(),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Could not start this challenge.');
      return;
    }
    saveActiveSession({ code: res.code, name, clientToken: res.clientToken, playStyle: 'online' });
    setRoom(res.state);
  };

  const handleOpenChallenge = async (id: string) => {
    clearActiveSession();
    await emitAck('room:leave');
    setRoom(null);
    setError(null);
    setMyVote(null);
    navigatePath(`/challenge/${id}`);
  };

  const handleJoinRoom = async (code: string, name: string) => {
    setBusy(true);
    if (queueWantedRef.current) await handleCancelMatch();
    setError(null);
    const clean = code.toUpperCase().trim();
    const clientToken = local.getItem(`cc_tok_${clean}`) || undefined;
    const res = await emitAck<{ code: string; clientToken: string; state: RoomState }>('room:join', {
      code: clean,
      name,
      clientToken,
      memberId: getOrCreateClientId(),
    });
    setBusy(false);
    if (!res.ok) {
      // The room they left has closed, so stop offering it
      if (readActiveSession(true)?.code === clean) {
        clearActiveSession();
        setError('That draft has ended.');
      } else setError(res.error || 'Could not join room.');
      return;
    }
    saveActiveSession({
      code: res.code,
      name,
      clientToken: res.clientToken || clientToken,
      playStyle: res.state.playStyle,
    });
    setRoom(res.state);
  };

  useEffect(() => {
    const src = captureVisitSourceOnce();
    if (src) pendingSourceRef.current = src;
    setRouteSearch(window.location.search);
  }, []);

  useEffect(() => {
    if (authLoading) return;
    const src = pendingSourceRef.current;
    if (!src) return;
    const timer = window.setTimeout(() => {
      pendingSourceRef.current = null;
      void sendVisitSource(src);
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [authLoading]);

  useEffect(() => {
    const onPopState = () => {
      const next = getInitialSoloView();
      if (next !== 'home' && queueWantedRef.current) void handleCancelMatch();
      setSoloView(next);
      setRouteSearch(window.location.search);
      setMatchRecapId(getInitialMatchId());
      setGmHandle(getInitialGmHandle());
      setCompareToken(getInitialCompareToken());
      setChallengeId(getInitialChallengeId());
      setCrewCode(getInitialCrewCode());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateSolo = (view: SoloView, search?: URLSearchParams) => {
    if (view !== 'home' && view !== '1v1-nba-draft' && queueWantedRef.current) void handleCancelMatch();
    setSoloView(view);
    const pathMap: Record<SoloView, string> = {
      home: '/',
      '1v1-nba-draft': '/1v1-nba-draft',
      'final-24': '/final-24',
      'deep-cut': '/final-24',
      'daily-cap': '/15-dollar-dynasty',
      'match-recap': matchRecapId ? `/match/${matchRecapId}` : '/',
      rankings: '/rankings',
      'how-to-play': '/how-to-play',
      about: '/about',
      contact: '/contact',
      privacy: '/privacy',
      terms: '/terms',
      login: '/login',
      signup: '/signup',
      'forgot-password': '/forgot-password',
      'reset-password': '/reset-password',
      account: '/account',
      'gm-profile': gmHandle ? `/gm/${encodeURIComponent(gmHandle)}` : '/',
      compare: compareToken ? `/c/${encodeURIComponent(compareToken)}` : '/',
      challenge: challengeId ? `/challenge/${challengeId}` : '/',
      crew: crewCode ? `/league/${crewCode}` : '/',
      'owner-numbers': '/owner/numbers',
      missing: window.location.pathname,
    };
    const nextPath = pathMap[view];
    const currentSearch = search ? (search.size ? '?' + search.toString() : '') : window.location.pathname === nextPath ? window.location.search : '';
    const targetUrl = `${nextPath}${currentSearch}`;
    if (`${window.location.pathname}${window.location.search}` !== targetUrl) {
      window.history.pushState({}, '', targetUrl);
    }
    setRouteSearch(currentSearch);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigatePath = (relativePath: string) => {
    const target = relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
    if (queueWantedRef.current) void handleCancelMatch();
    if (`${window.location.pathname}${window.location.search}` !== target) {
      window.history.pushState({}, '', target);
    }
    setSoloView(getInitialSoloView());
    setRouteSearch(window.location.search);
    setMatchRecapId(getInitialMatchId());
    setGmHandle(getInitialGmHandle());
    setCompareToken(getInitialCompareToken());
    setChallengeId(getInitialChallengeId());
    setCrewCode(getInitialCrewCode());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const footerProps = {
    onOpenHowToPlay: () => navigateSolo('how-to-play'),
    onOpenAbout: () => navigateSolo('about'),
    onOpenContact: () => navigateSolo('contact'),
    onOpenPrivacy: () => navigateSolo('privacy'),
    onOpenTerms: () => navigateSolo('terms'),
  };

  const handleFindMatch = async (name: string, mode: QuickMatchQueueKey) => {
    setError(null);
    const previousRequestId = queueWantedRef.current;
    const requestId = crypto.randomUUID?.() || `queue_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    queueWantedRef.current = requestId;
    setQuickMatchMode(mode);
    await waitForConnection();
    if (queueWantedRef.current !== requestId) return;
    const baseMode = mode.startsWith('blind-clue') ? 'blind-clue' : 'open-auction';
    const ruleset = mode.endsWith('-pro') ? 'ball-knower' : 'standard';
    const res = await emitAck<{ queued?: boolean; matched?: boolean; code?: string; clientToken?: string | null; state?: RoomState }>('queue:join', {
      name,
      mode: baseMode,
      ruleset,
      requestId,
      previousRequestId,
      memberId: getOrCreateClientId(),
    });
    if (queueWantedRef.current !== requestId) return;
    if (!res.ok) {
      queueWantedRef.current = null;
      setQuickMatchMode(null);
      void emitAck('queue:leave', { requestId });
      setError(res.error || 'Could not join 1v1 queue.');
    }
  };

  const handleCancelMatch = async () => {
    const requestId = queueWantedRef.current;
    queueWantedRef.current = null;
    setQuickMatchMode(null);
    if (requestId) await emitAck('queue:leave', { requestId });
  };

  const gameUnderway = Boolean(
    room &&
      (room.phase === 'drafting' ||
        room.phase === 'prep' ||
        (room.phase === 'showdown' && room.showdownPlayback && room.showdownPlayback.stage !== 'final'))
  );

  const handleLeave = async () => {
    const session = activeSessionRef.current;
    const keepSeat = gameUnderway && session && room?.managers.some((m) => m.isYou && !m.isBot);
    clearActiveSession();
    if (keepSeat) {
      try {
        sessionStore.setItem(ACTIVE_ROOM_KEY, JSON.stringify({ ...session, left: true }));
      } catch {}
    }
    setConfirmLeave(false);
    if (queueWantedRef.current) await handleCancelMatch();
    if (room) {
      await emitAck('room:leave');
      setRoom(null);
      setError(null);
      setMyVote(null);
    }
    navigateSolo('home', new URLSearchParams());
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hasRoom = Boolean(room || params.get('room'));
    const meta = CLIENT_HEAD_META[soloView] || CLIENT_HEAD_META.home;
    const isStaging = window.location.hostname.endsWith('.run.app') || window.location.hostname.endsWith('.onrender.com');
    const isDraftF24Active = Boolean(
      (window as Window & { __HOOPDUEL_CONFIG__?: { final24DraftActive?: boolean } }).__HOOPDUEL_CONFIG__?.final24DraftActive
    );
    const title = hasRoom
      ? 'Join a HoopDuel 1v1 NBA Draft Room'
      : isDraftF24Active && (soloView === 'final-24' || soloView === 'deep-cut')
        ? 'Final 24 — Daily NBA Clutch Card Draft | HoopDuel'
        : meta.title;
    const description = hasRoom
      ? 'Enter this live 1v1 NBA auction draft room on HoopDuel and simulate a Best-of-7 playoff bracket.'
      : isDraftF24Active && (soloView === 'final-24' || soloView === 'deep-cut')
        ? 'Down 2 with 24 seconds left against a classic defense. Pick 3 teammates, choose the shooter, and call the last shot.'
        : meta.description;
    const canonicalPath = hasRoom
      ? '/'
      : soloView === 'match-recap' && matchRecapId
      ? `/match/${matchRecapId}`
      : soloView === 'gm-profile' && gmHandle
      ? `/gm/${encodeURIComponent(gmHandle)}`
      : soloView === 'compare' && compareToken
      ? `/c/${encodeURIComponent(compareToken)}`
      : soloView === 'challenge' && challengeId
      ? `/challenge/${challengeId}`
      : soloView === 'crew' && crewCode
      ? `/league/${crewCode}`
      : meta.canonicalPath;
    const robots = isStaging ? 'noindex, nofollow' : hasRoom ? 'noindex, follow' : meta.robots || null;

    document.title = title;
    const descEl = document.querySelector('meta[name="description"]');
    if (descEl) descEl.setAttribute('content', description);
    let canonicalEl = document.querySelector('link[rel="canonical"]');
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.setAttribute('href', `${CANONICAL_ORIGIN}${canonicalPath}`);
    let robotsEl = document.querySelector('meta[name="robots"]');
    if (robots) {
      if (!robotsEl) {
        robotsEl = document.createElement('meta');
        robotsEl.setAttribute('name', 'robots');
        document.head.appendChild(robotsEl);
      }
      robotsEl.setAttribute('content', robots);
    } else if (robotsEl) {
      robotsEl.remove();
    }
  }, [soloView, room, matchRecapId, challengeId, crewCode]);

  useEffect(() => {
    if (room?.phase === 'showdown' && (room.showdownPlayback?.stage === 'final' || room.deepCut?.status === 'finished')) {
      trackPlay('completed', 'draft');
    } else if (room?.phase === 'drafting') {
      trackPlay('entry', 'draft');
    } else if (!room && (soloView === 'home' || soloView === '1v1-nba-draft')) {
      trackPlay('entry', 'home');
    }
  }, [room?.phase, room?.showdownPlayback?.stage, room?.deepCut?.status, soloView]);

  const callAction = async (event: string, payload: Record<string, unknown> = {}) => {
    setError(null);
    const res = await emitAck(event, payload);
    if (res.ok && ['auction:bid', 'auction:sealedBid', 'cap:submit', 'cap:pickExclusive', 'snake:pickPlayer'].includes(event)) trackPlay('first_action', 'draft');
    if (res.ok && event === 'room:instantRematch' && payload.accept !== false) trackPlay('rematch', 'draft');
    if (!res.ok && res.error) {
      setError(res.error);
      showToast(res.error, 'red');
    }
  };

  const handleShowdownCursor = (cursor: ShowdownCursor) => {
    const key = `${cursor.matchId || ''}|${cursor.stage}|${cursor.gameIdx}|${cursor.playIdx}`;
    showdownCursorRef.current = cursor;
    if (lastSentCursorKeyRef.current === key) return;
    lastSentCursorKeyRef.current = key;
    getSocket().emit('showdown:cursor', cursor);
  };

  const handleSendChat = async (text: string): Promise<ChatSendResult> => {
    const payload: Record<string, unknown> = { text };
    if (room?.phase === 'showdown' && showdownCursorRef.current) {
      payload.cursor = showdownCursorRef.current;
    }
    const res = await emitAck<{ hiddenFromLaterViewers?: boolean }>('room:chat', payload);
    if (!res.ok) {
      return { ok: false, error: res.error || 'Could not send message.' };
    }
    return {
      ok: true,
      hiddenFromLaterViewers: Boolean(res.hiddenFromLaterViewers),
    };
  };

  const handleSendReaction = (emoji: string) => {
    if (!room) return;
    const me = room.managers.find((m) => m.isYou && !m.isBot);
    const payload: Record<string, unknown> = { emoji, senderName: me?.name || '' };
    if (room.phase === 'showdown' && showdownCursorRef.current) {
      payload.cursor = showdownCursorRef.current;
    }
    getSocket().emit('room:reaction', payload);
  };

  const savedSession = room ? null : readActiveSession(true);
  const leftSession = savedSession?.left ? savedSession : null;

  return (
    <div className="eb-app min-h-screen">
      {room && confirmLeave && gameUnderway && (
        <LeaveDialog
          inDraft={room.phase === 'drafting'}
          playsAlone={room.playStyle === 'local' || room.managers.every((m) => m.isYou || m.isBot)}
          onStay={() => setConfirmLeave(false)}
          onLeave={() => void handleLeave()}
        />
      )}
      <TopBar
        room={room}
        muted={muted}
        onToggleMute={toggleMute}
        onLeave={() => (gameUnderway ? setConfirmLeave(true) : void handleLeave())}
        onReturnToLobby={room && !room.challenge && room.phase !== 'lobby' && room.isHost && (!room.showdownPlayback || room.showdownPlayback.stage === 'final') ? () => callAction('room:rematch') : undefined}
        onTogglePause={room && room.phase === 'drafting' && room.isHost ? () => callAction('room:togglePause') : undefined}
        inSoloView={!room && soloView !== 'home'}
        soloView={soloView}
        presence={connected ? presence : null}
        onNavigateSolo={navigateSolo}
        onNavigatePath={navigatePath}
      />

      {room && !connected && (
        <div role="alert" className="mx-auto w-full max-w-5xl border-b border-[#96713b] bg-[#2b2214] px-4 py-2.5 text-sm font-medium text-[#ffb65f]">
          Connection lost. Reconnecting… controls are paused until you reconnect.
        </div>
      )}
      {room && error && <div role="status" className="mx-auto w-full max-w-5xl border-b border-[#a34744] bg-[#2e1817] px-4 py-2.5 text-sm text-[#ff9590]">{error}</div>}
      {room && <LeagueSaveNotice room={room} onRetry={matchId => callAction('league:retry', { matchId })} />}
      {room && <ChallengeBanner room={room} onOpen={handleOpenChallenge} />}
      {/* Live Toast (bottom on mobile so it never hides the Pool strip / shot clock) */}
      {toast && (
        <div className={`pointer-events-none fixed left-1/2 z-50 w-[92%] max-w-md -translate-x-1/2 animate-slide-up sm:bottom-auto sm:top-16 ${room?.phase === 'prep' || room?.phase === 'drafting' ? 'top-2' : 'bottom-16'}`}>
          <div
            className={`flex items-center justify-center gap-2 rounded-md border px-4 py-2.5 text-center text-xs font-medium shadow-md ${
              toast.tone === 'red'
                ? 'border-[#991B1B] bg-[#B91C1C] text-white'
                : toast.tone === 'emerald'
                ? 'border-[#166534] bg-[#15803D] text-white'
                : 'border-[#141413] bg-[#141413] text-white'
            }`}
          >
            {toast.tone === 'red' && <Flame className="h-3.5 w-3.5 shrink-0" />}
            {toast.text}
          </div>
        </div>
      )}

      {/* Calm inline notice when signing in resolves a same-day account-vs-guest conflict */}
      {mergeNotice && (
        <div role="status" className="hd-merge-notice">
          <div className={`${CONTAINER} hd-merge-notice-inner`}>
            <span>{mergeNotice}</span>
            <button type="button" onClick={dismissMergeNotice} aria-label="Dismiss notice">
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Phase Router */}
      {!room && rejoining && (
        <div className="flex min-h-[50vh] w-full items-center justify-center p-8" role="status" aria-live="polite">
          <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-4 py-2.5 text-xs font-medium text-[var(--text-secondary)]">
            Restoring your room…
          </div>
        </div>
      )}

      {!room && !rejoining && (soloView === 'home' || soloView === '1v1-nba-draft') && (
        <>
          {leftSession && (
            <div className={`${CONTAINER} hd-return-bar`} role="status">
              <span>You left a draft that's still going.</span>
              <button
                type="button"
                disabled={busy}
                className="eb-btn-primary"
                onClick={() => void handleJoinRoom(leftSession.code, leftSession.name)}
              >
                Return to draft
              </button>
              <button type="button" className="hd-return-dismiss" onClick={() => { clearActiveSession(); setError(null); setLeftTick((n) => n + 1); }}>
                Dismiss
              </button>
            </div>
          )}
          <HomeScreen
            onCreateOnline={handleCreateOnline}
            onCreateLocal={handleCreateLocal}
            onJoinRoom={handleJoinRoom}
            onFindMatch={handleFindMatch}
            onCancelMatch={handleCancelMatch}
            quickMatchMode={quickMatchMode}
            presence={connected ? presence : null}
            onOpenRankings={mode => navigateSolo('rankings', new URLSearchParams({ game: mode }))}
            onOpenDeepCut={endless => navigateSolo('final-24', new URLSearchParams(endless ? { mode: 'practice' } : {}))}
            onOpenDailyCap={(random, pick) => navigateSolo('daily-cap', new URLSearchParams(random ? { mode: 'random' } : pick ? { pick } : {}))}
            onOpenHowToPlay={() => navigateSolo('how-to-play')}
            onOpenDraftRoute={() => navigateSolo('1v1-nba-draft')}
            isDraftRoute={soloView === '1v1-nba-draft'}
            error={error}
            onClearError={() => setError(null)}
            busy={busy}
            resume={leftSession ? null : readActiveSession(true)}
          />
          <LegalFooter {...footerProps} />
        </>
      )}

      {!room && soloView === 'rankings' && (
        <Suspense fallback={<LazyFallback />}>
          <RankingsScreen onNavigateSolo={(view) => navigateSolo(view)} />
          <LegalFooter {...footerProps} />
        </Suspense>
      )}

      {!room && soloView === 'owner-numbers' && (
        <>
          <Suspense fallback={<LazyFallback />}>
            <OwnerNumbersPage onBackHome={() => navigateSolo('home')} />
          </Suspense>
          <LegalFooter {...footerProps} />
        </>
      )}

      {!room && soloView === 'missing' && (
        <>
          <main className="mx-auto w-full max-w-3xl px-4 py-12">
            <div className="hd-guide-article space-y-4 p-8 text-center">
              <h1 className="eb-display text-3xl font-bold uppercase">Page not found</h1>
              <p className="text-sm text-[var(--text-secondary)]">That link doesn't exist, or it may have moved.</p>
              <button type="button" className="eb-btn-primary min-h-11 rounded-[10px] px-5 text-sm font-semibold" onClick={() => navigateSolo('home')}>Back to HoopDuel</button>
            </div>
          </main>
          <LegalFooter {...footerProps} />
        </>
      )}
      {!room && (soloView === 'final-24' || soloView === 'deep-cut') && (
        <>
          <Suspense fallback={<LazyFallback />}>
            <Final24Game
              initialPractice={new URLSearchParams(routeSearch).get('mode') === 'practice'}
              onSyncSearch={(search: string) => setRouteSearch(search)}
              onBackHome={() => navigateSolo('home')}
              onOpenDynasty={() => navigateSolo('daily-cap')}
              onNavigatePath={navigatePath}
            />
          </Suspense>
          <LegalFooter {...footerProps} />
        </>
      )}

      {!room && soloView === 'daily-cap' && (
        <>
          <Suspense fallback={<LazyFallback />}>
            <DailyCapGame onBackHome={() => navigateSolo('home')} onNavigatePath={navigatePath} />
          </Suspense>
          <LegalFooter {...footerProps} />
        </>
      )}

      {!room && soloView === 'match-recap' && matchRecapId && (
        <>
          <Suspense fallback={<LazyFallback />}>
            <MatchRecapPage
              matchId={matchRecapId}
              onBackHome={() => {
                setMatchRecapId(null);
                navigateSolo('home');
              }}
            />
          </Suspense>
          <LegalFooter {...footerProps} />
        </>
      )}

      {!room && soloView === 'how-to-play' && (
        <>
          <Suspense fallback={<LazyFallback />}>
            <HowToPlayPage
              onBack={() => navigateSolo('home')}
              onOpenDeepCut={() => navigateSolo('final-24')}
              onOpenDailyCap={() => navigateSolo('daily-cap')}
            />
          </Suspense>
          <LegalFooter {...footerProps} />
        </>
      )}

      {!room && soloView === 'about' && (
        <>
          <Suspense fallback={<LazyFallback />}>
            <AboutPage
              onBack={() => navigateSolo('home')}
              onOpenContact={() => navigateSolo('contact')}
              onOpenPrivacy={() => navigateSolo('privacy')}
            />
          </Suspense>
          <LegalFooter {...footerProps} />
        </>
      )}

      {!room && soloView === 'contact' && (
        <>
          <Suspense fallback={<LazyFallback />}>
            <ContactPage onBack={() => navigateSolo('home')} />
          </Suspense>
          <LegalFooter {...footerProps} />
        </>
      )}

      {!room && (soloView === 'privacy' || soloView === 'terms') && (
        <>
          <LegalPage kind={soloView} onBack={() => navigateSolo('home')} />
          <LegalFooter {...footerProps} />
        </>
      )}

      {!room && (soloView === 'login' || soloView === 'signup') && (
        <>
          <Suspense fallback={<LazyFallback />}>
            <AuthPage
              initialTab={soloView}
              routeSearch={routeSearch}
              onNavigate={(view, search) => navigateSolo(view, search)}
              onRedirect={(relativePath) => {
                window.history.replaceState({}, '', relativePath);
                setSoloView(getInitialSoloView());
                setRouteSearch(window.location.search);
                setMatchRecapId(getInitialMatchId());
                setGmHandle(getInitialGmHandle());
                setCompareToken(getInitialCompareToken());
                setChallengeId(getInitialChallengeId());
                setCrewCode(getInitialCrewCode());
                window.scrollTo({ top: 0, behavior: 'auto' });
              }}
            />
          </Suspense>
          <LegalFooter {...footerProps} />
        </>
      )}

      {!room && soloView === 'forgot-password' && (
        <>
          <Suspense fallback={<LazyFallback />}>
            <ForgotPasswordPage onNavigate={(view) => navigateSolo(view)} />
          </Suspense>
          <LegalFooter {...footerProps} />
        </>
      )}

      {!room && soloView === 'reset-password' && (
        <>
          <Suspense fallback={<LazyFallback />}>
            <ResetPasswordPage routeSearch={routeSearch} onNavigate={(view, search) => navigateSolo(view, search)} />
          </Suspense>
          <LegalFooter {...footerProps} />
        </>
      )}

      {!room && soloView === 'account' && (
        <>
          <Suspense fallback={<LazyFallback />}>
            <AccountSettingsPage onNavigate={(view, search) => navigateSolo(view, search)} onNavigatePath={navigatePath} />
          </Suspense>
          <LegalFooter {...footerProps} />
        </>
      )}

      {!room && soloView === 'gm-profile' && gmHandle && (
        <>
          <Suspense fallback={<LazyFallback />}>
            <GmProfilePage
              handle={gmHandle}
              onBackHome={() => navigateSolo('home')}
              onOpenSettings={() => navigateSolo('account')}
            />
          </Suspense>
          <LegalFooter {...footerProps} />
        </>
      )}

      {!room && soloView === 'compare' && compareToken && (
        <>
          <Suspense fallback={<LazyFallback />}>
            <ComparePage
              token={compareToken}
              onBackHome={() => navigateSolo('home')}
              onNavigatePath={navigatePath}
            />
          </Suspense>
          <LegalFooter {...footerProps} />
        </>
      )}

      {!room && soloView === 'challenge' && challengeId && (
        <>
          <Suspense fallback={<LazyFallback />}>
            <ChallengePage
              challengeId={challengeId}
              busy={busy}
              startError={error}
              onStart={handleStartChallenge}
              onBackHome={() => navigateSolo('home')}
            />
          </Suspense>
          <LegalFooter {...footerProps} />
        </>
      )}

      {!room && soloView === 'crew' && crewCode && (
        <>
          <Suspense fallback={<LazyFallback />}>
            <CrewPage
              code={crewCode}
              busy={busy}
              startError={error}
              onStartDraft={(name, mode, leagueCode) => createRoom(name, mode, 'online', false, leagueCode)}
              onNavigatePath={navigatePath}
              onBackHome={() => navigateSolo('home')}
            />
          </Suspense>
          <LegalFooter {...footerProps} />
        </>
      )}

      <div className="live-room" inert={Boolean(room && !connected)}>
      <Suspense fallback={<LazyFallback />}>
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

      </Suspense>
      </div>
      {room && room.phase !== 'lobby' && room.settings.mode === 'deep-cut-duel' && room.deepCut && (
        <Suspense fallback={<LazyFallback />}>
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
            onNextRound={() => callAction('deepcut:next', { roundIdx: room.deepCut?.roundIdx })}
            onRematch={accept => callAction('room:instantRematch', { accept, matchId: room.rematch?.matchId })}
            onReturnToLobby={() => callAction('room:rematch')}
            onLeave={handleLeave}
          />
        </Suspense>
      )}

      {room?.phase === 'drafting' && room.settings.mode !== 'deep-cut-duel' && (() => {
        // Only the auction stage draws both rosters itself. Snake needs them beside it, even with two managers.
        const useFullStage =
          room.settings.mode !== 'salary-cap' && room.settings.mode !== 'random-team-snake' && room.managers.length <= 2;
        // On phones the auction keeps the log and rosters in drawers, so nothing stacks below it.
        const onePhoneScreen = Boolean(room.auction) && room.auction?.status !== 'awaiting-host';
        return (
        <Suspense fallback={<LazyFallback />}>
        <div className="hd-draft-arena">
        <div className="hd-draft-arena-bg" aria-hidden="true"><div /></div>
        <main className={`${CONTAINER} overflow-x-clip py-4 sm:py-5 ${onePhoneScreen ? 'max-sm:px-3 max-sm:py-2' : 'pb-24 sm:pb-24'}`}>
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-12">
            {/* Stage + Feed */}
            <div className={`min-w-0 space-y-4 ${room.settings.mode === 'salary-cap' || useFullStage ? 'lg:col-span-12' : `lg:col-span-5 ${onePhoneScreen ? 'hd-crowd-main' : ''}`}`}>
              <AuctionStage
                room={room}
                onAutoOptimize={(managerId, scope) => callAction('roster:autoOptimize', { managerId, scope })}
                onSetMinutes={(managerId, minutesBySlot) =>
                  callAction('roster:setMinutes', { managerId, minutesBySlot })
                }
                fullStageLayout={useFullStage}
                onSendChat={(text) => {
                  void handleSendChat(text).then((res) => {
                    if (!res.ok && res.error) showToast(res.error, 'red');
                  });
                }}
                onSendReaction={handleSendReaction}
                onBid={(managerId, amount, slotIndex) =>
                  callAction('auction:bid', { managerId, amount, slotIndex })
                }
                onForceBid={(managerId, targetManagerId, amount) =>
                  callAction('auction:forceBid', { managerId, targetManagerId, amount })
                }
                onRejectForce={(managerId) =>
                  callAction('auction:rejectForce', { managerId })
                }
                onTogglePause={() => callAction('room:togglePause')}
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
                onPickExclusiveCap={(managerId, playerId) =>
                  callAction('cap:pickExclusive', { managerId, playerId })
                }
                onSealedBid={(managerId, amount, slotIndex) =>
                  callAction('auction:sealedBid', { managerId, amount, slotIndex })
                }
                onHostPutPlayer={(payload) => callAction('host:putCustomPlayer', payload)}
                onSpinWheel={(managerId) => callAction('snake:spinWheel', { managerId })}
                onPickSnake={(playerId, slotIndex) =>
                  callAction('snake:pickPlayer', { playerId, slotIndex })
                }
                onWildcard={() => callAction('snake:wildcard')}
                onSwapSlots={(managerId, idxA, idxB) =>
                  callAction('roster:swap', { managerId, idxA, idxB })
                }
              />

              {/* Draft log for screens without the live stage, whose bid tape and bottom bar already show it */}
              {!useFullStage && !onePhoneScreen && (
              <div className={`rounded-md border border-[var(--border-subtle)] bg-[var(--surface-card)] px-3.5 py-2.5`}>
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-primary)]">
                    <ScrollText className="h-3.5 w-3.5 text-[var(--accent-court)]" />
                    Draft Log
                  </div>
                  {room.feed.length > 3 && (
                    <button
                      type="button"
                      onClick={() => setLogExpanded((v) => !v)}
                      className="min-h-[28px] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] underline underline-offset-2 hover:text-[var(--text-primary)]"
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
                          ? 'font-bold text-[var(--accent-gold)]'
                          : item.tone === 'red'
                          ? 'font-bold text-[var(--accent-led-red)]'
                          : item.tone === 'emerald'
                          ? 'font-bold text-[var(--accent-success)]'
                          : item.tone === 'blue'
                          ? 'font-medium text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)]'
                      }
                    >
                      {item.text}
                    </div>
                  ))}
                </div>
              </div>
              )}
            </div>

            {/* Live Side-by-Side Rosters (3–6 manager rooms) */}
            {room.settings.mode !== 'salary-cap' && !useFullStage && (
              <div className={`min-w-0 lg:col-span-7 ${onePhoneScreen ? 'max-sm:hidden hd-crowd-rosters' : ''}`}>
                <RosterBoard
                  room={room}
                  onSwapSlots={(managerId, idxA, idxB) =>
                    callAction('roster:swap', { managerId, idxA, idxB })
                  }
                  onAutoOptimize={(managerId, scope) => callAction('roster:autoOptimize', { managerId, scope })}
                  onSetMinutes={(managerId, minutesBySlot) =>
                    callAction('roster:setMinutes', { managerId, minutesBySlot })
                  }
                  compact
                  tiles={isPhone}
                />
              </div>
            )}
          </div>
        </main>
        </div>
        </Suspense>
        );
      })()}

      {room?.phase === 'revealing' && room.settings.mode !== 'deep-cut-duel' && (
        <Suspense fallback={<LazyFallback />}>
        <RevealCeremony
          room={room}
          onRevealNext={() => { if (room.isHost) void callAction('reveal:next'); }}
          onRevealAll={() => { if (room.isHost) void callAction('reveal:all'); }}
          onSwapSlots={(managerId, idxA, idxB) =>
            callAction('roster:swap', { managerId, idxA, idxB })
          }
          onAutoOptimize={(managerId, scope) => callAction('roster:autoOptimize', { managerId, scope })}
          onUsePowerUp={(payload) => callAction('powerup:use', payload)}
        />
        </Suspense>
      )}

      {room?.phase === 'prep' && room.settings.mode !== 'deep-cut-duel' && (
        <Suspense fallback={<LazyFallback />}>
        <PrepScreen
          room={room}
          onSwapSlots={(managerId, idxA, idxB) =>
            callAction('roster:swap', { managerId, idxA, idxB })
          }
          onAutoOptimize={(managerId, scope, rotationSize) => callAction('roster:autoOptimize', { managerId, scope, rotationSize })}
          onSetMinutes={(managerId, minutesBySlot) =>
            callAction('roster:setMinutes', { managerId, minutesBySlot })
          }
          onSetClosingFive={(managerId, slotIndices) =>
            callAction('roster:setClosingFive', { managerId, slotIndices })
          }
          onToggleReady={(managerId) => callAction('prep:ready', { managerId })}
          onSetGameplan={(managerId, gameplan: GameplanId) =>
            callAction('team:setGameplan', { managerId, gameplan })
          }
          onSetRole={(managerId, role, playerId) => callAction('team:setRole', { managerId, role, playerId })}
          onProposeTrade={async (payload) => {
            const res = await emitAck<{ accepted?: boolean }>('prep:proposeTrade', { ...payload });
            if (!res.ok && res.error) showToast(res.error, 'red');
            else if (res.accepted === false && res.error) showToast(res.error, 'gold');
            else if (res.accepted === true) showToast('Trade accepted!', 'emerald');
            else showToast('Trade offer sent!', 'gold');
          }}
          onRespondTrade={(tradeId, accept) =>
            callAction('prep:respondTrade', { tradeId, accept })
          }
        />
        </Suspense>
      )}

      {room?.phase === 'showdown' && room.showdownPlayback?.season && (
        <Suspense fallback={<LazyFallback />}>
        <SeasonStage room={room} progress={room.showdownPlayback} season={room.showdownPlayback.season}
          onContinue={() => callAction('season:continue', { matchId: room.showdownPlayback?.matchId, stage: room.showdownPlayback?.stage })}
          onCursorChange={handleShowdownCursor} />
        </Suspense>
      )}
      {room?.phase === 'showdown' && room.showdownPlayback && !room.showdownPlayback.season && room.showdownPlayback.stage !== 'final' && (
        <Suspense fallback={<LazyFallback />}>
        <LiveShowdown room={room} progress={room.showdownPlayback}
          onPlan={(managerId, gameplan, completedGames) => callAction('team:setGameplan', { managerId, gameplan, completedGames })}
          onSkip={(skipAll) => callAction('showdown:skip', { matchId: room.showdownPlayback?.matchId, completedGames: room.showdownPlayback?.completed, skipAll: Boolean(skipAll) })}
          onCursorChange={handleShowdownCursor} />
        </Suspense>
      )}
      {room?.phase === 'showdown' && room.settings.mode !== 'deep-cut-duel' &&
        (!room.showdownPlayback || room.showdownPlayback.stage === 'final') && (
        <Suspense fallback={<LazyFallback />}>
        <GameDayScene>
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
          onAutoOptimize={(managerId, scope) => callAction('roster:autoOptimize', { managerId, scope })}
          onSetMinutes={(managerId, minutesBySlot) =>
            callAction('roster:setMinutes', { managerId, minutesBySlot })
          }
          onSetGameplan={(managerId, gameplan: GameplanId, completedGames?: number) =>
            callAction('team:setGameplan', { managerId, gameplan, completedGames })
          }
          onRematch={accept => callAction('room:instantRematch', { accept, matchId: room.rematch?.matchId })}
          onReturnToLobby={() => callAction('room:rematch')}
          onCursorChange={handleShowdownCursor}
        />
        </GameDayScene>
        </Suspense>
      )}

      {room && room.phase !== 'lobby' && (
        <ReactionOverlay
          raisedMobile={room.phase === 'drafting' && room.auction?.status === 'open'}
          hideTrigger={Boolean(room.phase === 'drafting' && room.auction)}
          canReact={room.chatPolicy?.canReact !== false}
          disabledReason={room.chatPolicy?.reason ?? null}
          reactions={reactions}
          onSend={handleSendReaction}
        />
      )}

      {room && room.phase !== 'lobby' && !(room.phase === 'drafting' && room.auction) && (
        <RoomChatDock
          room={room}
          onSendChat={handleSendChat}
          reactionButtonShown
          raisedMobile={false}
        />
      )}
    </div>
  );
}
