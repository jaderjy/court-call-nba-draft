import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Lock, Plus, Trophy, X } from 'lucide-react';
import { getDailyChallengeNumber, getTodayDateKey } from '../../shared/dailyCalendar.js';
import { parseRoomCodeInput } from '../../shared/roomCode.js';
import { DraftMode, MODE_META, PublicPlayer, QuickMatchQueueKey } from '../types';
import { useStreamerMode } from '../utils/avatarPrefs';
import { useAuth, type ArenaMilestone } from '../utils/authContext';
import { hasLocalStorage, local } from '../utils/browserStorage';
import { useEasternDate } from '../utils/useEasternDate';
import { buildChallengeUrl } from '../utils/challengeLink';
import { copyText } from '../utils/copyText';
import { CONTAINER } from '../utils/layout';
import { getDynastyRuns } from './dynasty/dynastyProgress';
import { DraftStageShell } from './DraftStageShell';
import { FormatDuotoneIcon } from './EditorialGraphics';
import { PlayerAvatar } from './PlayerCard';
import {
  loadDailyCap,
  loadFinal24,
  loadGuidePages,
  loadLobby,
  loadRankings,
  preloadHomeIdle,
  scheduleIdlePreload,
} from '../utils/preloadRoutes';

export interface PresenceInfo {
  online: number;
  inRooms: number;
  queue: {
    'open-auction': number;
    'blind-clue': number;
    'open-auction-pro'?: number;
    'blind-clue-pro'?: number;
  };
}

interface HomeScreenProps {
  onCreateOnline: (name: string, mode?: DraftMode, cpu?: boolean) => Promise<void>;
  onCreateLocal: (name: string, mode?: DraftMode) => Promise<void>;
  onJoinRoom: (code: string, name: string) => Promise<void>;
  onFindMatch: (name: string, mode: QuickMatchQueueKey) => void;
  onCancelMatch: () => void;
  quickMatchMode: QuickMatchQueueKey | null;
  presence?: PresenceInfo | null;
  onOpenDeepCut: (endless?: boolean) => void;
  onOpenDailyCap: (random?: boolean, pick?: string) => void;
  onOpenRankings: (mode: 'deep-cut' | 'dynasty' | 'final24') => void;
  onOpenHowToPlay?: () => void;
  onOpenDraftRoute?: () => void;
  isDraftRoute?: boolean;
  error: string | null;
  busy: boolean;
  resume?: { code: string; name: string } | null;
}

type DailyBrief = {
  board: string;
  rule: string;
  budget: number;
  finals: string;
};

type Final24Teaser = {
  ruleSummary?: string;
  defenseName?: string;
  defenseHeadline?: string;
};

type TapeRow = {
  id: string;
  actor: string;
  value: string;
  isUser: boolean;
  isFresh: boolean;
};

const SAMPLE_LEBRON: PublicPlayer = {
  id: 'lebron-james',
  name: 'LeBron James',
  primaryPos: 'SF',
  team: 'MIA',
  teamColor: '#98002E',
  secondaryColor: '#F9A01B',
  jersey: '6',
};

const FORMATS: { id: DraftMode; title: string; desc: string; example: string; setup: string }[] = [
  { id: 'open-auction', title: 'Open Auction', desc: 'Live bidding war', example: 'Curry comes up. Raise the bid, pass, or save your cash for the next lot.', setup: 'Budget, roster size, player pool and bidding clock.' },
  { id: 'blind-clue', title: 'Blind Auction', desc: 'Bid before reveal', example: 'A four-time MVP with a famous chalk toss: decide how much to bid before the identity is revealed.', setup: 'Reveal timing, budget, clues and player pool.' },
  { id: 'mystery-stats', title: 'Mystery Stats', desc: 'Draft by numbers', example: 'A player averages 30.1 points with six rings. Bid using the numbers, not the name.', setup: 'Budget, roster size, player pool and clock.' },
  { id: 'sealed-bid', title: 'Sealed Bid', desc: 'One secret offer', example: 'Bid $6 in secret. A rival bids $5; the player is yours.', setup: 'Budget, roster size, player pool and clock.' },
  { id: 'team-auction', title: 'Team Spin', desc: 'Wheel picks squad', example: 'The wheel lands on Chicago. Win the auction to pick an eligible player from that franchise.', setup: 'Team pool, budget, roster and bidding clock.' },
  { id: 'draft-class-auction', title: 'Draft Class', desc: 'Pick by era', example: 'The wheel lands on 2003. Win the pick and choose from the available class.', setup: 'Player pool, budget, roster and bidding clock.' },
  { id: 'salary-cap', title: 'Salary Cap', desc: 'Build under budget', example: 'Spend $5 on a star and balance the rest of your squad with cheaper players.', setup: 'Cap, roster size and exclusive selection rules.' },
  { id: 'random-team-snake', title: 'Snake Draft', desc: 'Classic turn order', example: 'Spin a franchise, pick a player, then wait for the order to reverse.', setup: 'Roster size, team pool and turn clock.' },
];

const SAMPLE_ROOM_CHAT = [
  { actor: 'Bot Shaq', text: 'Not letting him go cheap', isYou: false },
  { actor: 'You', text: 'Saving cash for a center', isYou: true },
  { actor: 'Bot Kobe', text: 'Bidding wars start now', isYou: false },
];

function getTapeRows(lotState: 'open' | 'bid' | 'pass'): TapeRow[] {
  if (lotState === 'bid') {
    return [
      { id: 'bid-you', actor: 'You', value: 'Bid $11', isUser: true, isFresh: true },
      { id: 'bid-kobe', actor: 'Bot Kobe', value: 'Bid $10', isUser: false, isFresh: false },
      { id: 'bid-shaq', actor: 'Bot Shaq', value: 'Bid $8', isUser: false, isFresh: false },
    ];
  }
  if (lotState === 'pass') {
    return [
      { id: 'pass-you', actor: 'You', value: 'Passed', isUser: true, isFresh: true },
      { id: 'pass-kobe', actor: 'Bot Kobe', value: 'Bid $10', isUser: false, isFresh: false },
      { id: 'pass-shaq', actor: 'Bot Shaq', value: 'Bid $8', isUser: false, isFresh: false },
    ];
  }
  return [
    { id: 'open-kobe', actor: 'Bot Kobe', value: 'Bid $10', isUser: false, isFresh: false },
    { id: 'open-shaq', actor: 'Bot Shaq', value: 'Bid $8', isUser: false, isFresh: false },
    { id: 'open-you', actor: 'You', value: 'Opened $5', isUser: true, isFresh: false },
  ];
}

function readLocal<T>(key: string, fallback: T): T {
  try { return JSON.parse(local.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
}
type DynastyRoundEntry = { round?: number; wins?: number; losses?: number; userWins?: number; bossWins?: number; won?: boolean };
type DynastyRunLocal = {
  rings: number;
  stageLabel?: string;
  totalWins?: number;
  totalLosses?: number;
  roundResults?: DynastyRoundEntry[];
  snapshot?: { roundResults?: DynastyRoundEntry[] };
};
type DailyStats = { streak?: number; lastPlayedDate?: string; todayPoints?: number; todayHits?: number };

function resetAt(now: number) {
  const key = getTodayDateKey(new Date(now));
  let lo = now, hi = now + 26 * 3600_000;
  for (let i = 0; i < 28; i++) {
    const mid = Math.floor((lo + hi) / 2);
    if (getTodayDateKey(new Date(mid)) === key) lo = mid; else hi = mid;
  }
  return hi;
}
function resetLabel(at: number, now = Date.now()) {
  const seconds = Math.max(0, Math.ceil((at - now) / 1000));
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(v => String(v).padStart(2, '0')).join(':');
}
function ResetClock() {
  const [at] = useState(() => resetAt(Date.now()));
  const [clock, setClock] = useState(() => resetLabel(at));
  useEffect(() => { const id = window.setInterval(() => setClock(resetLabel(at)), 1000); return () => window.clearInterval(id); }, [at]);
  return <span className="eb-reset">Next game in <strong className="font-mono-num">{clock}</strong> · midnight ET</span>;
}

function BannerBasketballGlyph() {
  return (
    <svg className="hd-rafter-banner-glyph" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="1.8" />
      <path d="M12 2.5v19M2.5 12h19" stroke="currentColor" strokeWidth="1.4" />
      <path d="M5.6 5.6c2.6 2.6 2.6 10.2 0 12.8M18.4 5.6c-2.6 2.6-2.6 10.2 0 12.8" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
    </svg>
  );
}

function EditorialDialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); return () => ref.current?.close(); }, []);
  return (
    <dialog
      ref={ref}
      className="nc-dialog"
      aria-label={title}
      onCancel={e => { e.preventDefault(); close(); }}
      onClick={e => { if (e.target === e.currentTarget) close(); }}
    >
      <div className="nc-dialog-content">
        <div className="nc-dialog-head">
          <h2 className="eb-display">{title}</h2>
          <button className="nc-icon" type="button" onClick={close} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function HomeScreen({
  onCreateOnline, onCreateLocal, onJoinRoom, onFindMatch, onCancelMatch,
  quickMatchMode, presence, onOpenDeepCut, onOpenDailyCap, onOpenRankings,
  onOpenHowToPlay, onOpenDraftRoute, isDraftRoute = false, error, busy, resume,
}: HomeScreenProps) {
  const incoming = new URLSearchParams(window.location.search).get('room');
  const [streamerMode] = useStreamerMode();
  const [code, setCode] = useState(() => {
    if (!incoming) return '';
    const parsed = parseRoomCodeInput(incoming, window.location.hostname);
    return parsed.ok ? parsed.code : incoming.replace(/\s+/g, '').toUpperCase();
  });
  const [codeError, setCodeError] = useState<string | null>(null);
  const [name, setName] = useState(() => local.getItem('cc_name') || '');
  const [dialog, setDialog] = useState<'host' | 'cpu' | 'local' | 'quick' | 'format' | 'join' | null>(incoming ? 'join' : null);
  const [format, setFormat] = useState<DraftMode>('open-auction');
  const [previewMode, setPreviewMode] = useState<DraftMode>('open-auction');
  const [queueMode, setQueueMode] = useState<'open-auction' | 'blind-clue'>('open-auction');
  const [queueRuleset, setQueueRuleset] = useState<'standard' | 'ball-knower'>('standard');
  const [brief, setBrief] = useState<DailyBrief | null>(null);
  const [f24Teaser, setF24Teaser] = useState<Final24Teaser | null>(null);
  const [storageAvailable] = useState(hasLocalStorage);
  const [copied, setCopied] = useState('');
  const [lotState, setLotState] = useState<'open' | 'bid' | 'pass'>('open');
  const [tapeVersion, setTapeVersion] = useState(0);
  const [formatsOpen, setFormatsOpen] = useState(() => (typeof window === 'undefined' ? true : window.innerWidth > 430));

  const today = useEasternDate();
  const { streak: unifiedStreak, milestones } = useAuth();
  const [inspectedBanner, setInspectedBanner] = useState<{
    dateKey: string;
    challengeNum: number;
    rings: number;
    record: string;
    houseRule: string;
    boardLayout: string;
    lineup: NonNullable<ArenaMilestone['meta']['lineup']>;
  } | null>(null);
  const number = getDailyChallengeNumber(today);
  const dynastyStats = readLocal<DailyStats>('hd_dynasty_v1', readLocal('hd_gauntlet_v1', {}));
  const f24Stats = readLocal<{ streak?: number; todayScore?: number; todayStatus?: string; lastPlayedDate?: string }>('hd_final24_v1', {});
  const f24Run = readLocal<Record<string, { score: number; status: string; winProb: number; multiplierDisplay: string; triesUsed: number; playName?: string }>>('hd_final24_runs_v1', {})[today];
  const f24Done = Boolean(unifiedStreak?.todayStatus.final24) || f24Stats.lastPlayedDate === today || Boolean(f24Run);

  const savedDynastyRuns = getDynastyRuns();
  const dynastyRun = savedDynastyRuns[today] as DynastyRunLocal | undefined;
  const dynastyDone = Boolean(unifiedStreak?.todayStatus.dynasty) || dynastyStats.lastPlayedDate === today || Boolean(dynastyRun);
  const displayStreak = unifiedStreak ? unifiedStreak.currentStreak : (dynastyStats.streak ?? f24Stats.streak ?? 0);

  // Up to 3 real saved ring banners — merged from synced server milestones + local runs, strictly rectangular & scoreless.
  const rafterBanners = (() => {
    const byDate = new Map<string, {
      dateKey: string;
      challengeNum: number;
      rings: number;
      record: string;
      houseRule: string;
      boardLayout: string;
      lineup: NonNullable<ArenaMilestone['meta']['lineup']>;
    }>();
    for (const m of milestones || []) {
      if (!m?.dateKey) continue;
      const existing = byDate.get(m.dateKey);
      const mRings = Number(m.meta?.rings) || 1;
      if (!existing || mRings >= existing.rings) {
        byDate.set(m.dateKey, {
          dateKey: m.dateKey,
          challengeNum: Number(m.meta?.challengeNumber) || getDailyChallengeNumber(m.dateKey),
          rings: mRings,
          record: String(m.meta?.record || '—'),
          houseRule: String(m.meta?.houseRule || 'Championship Run'),
          boardLayout: String(m.meta?.boardLayout || ''),
          lineup: Array.isArray(m.meta?.lineup) ? m.meta.lineup : [],
        });
      }
    }
    for (const [dateKey, run] of Object.entries(savedDynastyRuns)) {
      if ((run?.rings || 0) <= 0 || byDate.has(dateKey)) continue;
      const rounds = run?.roundResults || run?.snapshot?.roundResults || [];
      const wins = run?.totalWins ?? rounds.reduce((s, r) => s + (('wins' in r ? r.wins : r.userWins) ?? 0), 0);
      const losses = run?.totalLosses ?? rounds.reduce((s, r) => s + (('losses' in r ? r.losses : r.bossWins) ?? 0), 0);
      byDate.set(dateKey, {
        dateKey,
        challengeNum: getDailyChallengeNumber(dateKey),
        rings: run?.rings || 1,
        record: `${wins}-${losses}`,
        houseRule: run?.board?.rule?.name || 'Championship Run',
        boardLayout: run?.board?.archetype?.name || '',
        lineup: [],
      });
    }
    return Array.from(byDate.values())
      .sort((a, b) => b.dateKey.localeCompare(a.dateKey))
      .slice(0, 3);
  })();

  const displayName = name.trim() || 'Guest';
  const queueKeyFor = (mode: 'open-auction' | 'blind-clue', ruleset: 'standard' | 'ball-knower'): QuickMatchQueueKey =>
    ruleset === 'ball-knower' ? `${mode}-pro` : mode;
  const activeQueueKey = queueKeyFor(queueMode, queueRuleset);
  const waiting = (key: QuickMatchQueueKey) => Math.max(0, (presence?.queue[key] || 0) - Number(quickMatchMode === key));
  const selected = FORMATS.find(item => item.id === format);

  useEffect(() => scheduleIdlePreload(preloadHomeIdle, 1200), []);

  useEffect(() => {
    setBrief(null);
    setF24Teaser(null);
    const abort = new AbortController();
    fetch('/api/daily-feature', { signal: abort.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (data?.dateKey === today) {
          if (data.brief) setBrief(data.brief);
          if (data.final24) setF24Teaser(data.final24);
        }
      })
      .catch(() => {});
    return () => abort.abort();
  }, [today]);

  const handleLotAction = (next: 'open' | 'bid' | 'pass') => {
    setLotState(next);
    setTapeVersion(v => v + 1);
  };

  const handleCodeChange = (raw: string) => {
    const cleaned = raw.replace(/\s+/g, '').toUpperCase();
    setCode(cleaned);
    setCodeError(null);
  };

  const handleCodePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text');
    const parsed = parseRoomCodeInput(pasted, window.location.hostname);
    if (parsed.ok) {
      setCode(parsed.code);
      setCodeError(null);
    } else {
      setCode(pasted.replace(/\s+/g, '').toUpperCase().slice(0, 48));
      setCodeError(parsed.error);
    }
  };

  const handleStripJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseRoomCodeInput(code, window.location.hostname);
    if (!parsed.ok) {
      setCodeError(parsed.error);
      return;
    }
    setCode(parsed.code);
    setCodeError(null);
    setDialog('join');
  };

  const handleDialogJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseRoomCodeInput(code, window.location.hostname);
    if (!parsed.ok) {
      setCodeError(parsed.error);
      return;
    }
    setCode(parsed.code);
    setCodeError(null);
    void onJoinRoom(parsed.code, displayName);
  };

  function choose(mode: DraftMode) { setFormat(mode); setDialog('format'); }
  function open(intent: 'host' | 'cpu' | 'local') { setFormat('open-auction'); setDialog(intent); }

  const nameField = (
    <label className="nc-field">
      Your name
      <input
        className="ledger-input w-full"
        maxLength={20}
        value={name}
        placeholder="Guest"
        autoComplete="nickname"
        onChange={e => { setName(e.target.value); local.setItem('cc_name', e.target.value); }}
      />
    </label>
  );
  const formatsSelect = (
    <label className="nc-field">
      Draft format
      <select className="ledger-input w-full" value={format} onChange={e => setFormat(e.target.value as DraftMode)}>
        {FORMATS.map(f => <option key={f.id} value={f.id}>{f.title}</option>)}
      </select>
    </label>
  );
  const close = () => { if (quickMatchMode) onCancelMatch(); setDialog(null); };
  const launch = (mode: DraftMode, intent: 'host' | 'cpu' | 'local') => {
    if (intent === 'local') void onCreateLocal(displayName, mode);
    else void onCreateOnline(displayName, mode, intent === 'cpu');
  };

  const copyResult = async (mode: 'deep-cut' | 'dynasty', challenge: boolean) => {
    const dynastyRounds = dynastyRun?.roundResults || dynastyRun?.snapshot?.roundResults || [];
    const wins = dynastyRun?.totalWins ?? dynastyRounds.reduce((s, r) => s + (r.wins ?? r.userWins ?? 0), 0);
    const losses = dynastyRun?.totalLosses ?? dynastyRounds.reduce((s, r) => s + (r.losses ?? r.bossWins ?? 0), 0);
    const url = mode === 'dynasty' && dynastyRun
      ? buildChallengeUrl('/15-dollar-dynasty', { n: displayName, d: today, r: dynastyRun.rings, w: wins, l: losses })
      : '';
    if (!url) return;
    const result = '$15 Dynasty #' + number + ' · ' + dynastyRun?.rings + ' rings';
    if (await copyText(challenge ? url : result + '\n' + url)) {
      setCopied(mode + (challenge ? '-challenge' : '-share'));
      window.setTimeout(() => setCopied(''), 2200);
    }
  };

  const warmLobby = () => { void loadLobby().catch(() => {}); };
  const warmFinal24 = () => { void loadFinal24().catch(() => {}); };
  const warmDailyCap = () => { void loadDailyCap().catch(() => {}); };
  const warmRankings = () => { void loadRankings().catch(() => {}); };
  const warmGuides = () => { void loadGuidePages().catch(() => {}); };

  const resultLinks = (mode: 'deep-cut' | 'dynasty', available: boolean) => (
    <div className="eb-result-links">
      {available && (
        <>
          <button type="button" className="min-w-[78px] text-left" onClick={() => void copyResult(mode, false)}>{copied === mode + '-share' ? 'Copied' : 'Share result'}</button>
          <button type="button" className="min-w-[116px] text-left" onClick={() => void copyResult(mode, true)}>{copied === mode + '-challenge' ? 'Copied' : 'Challenge a friend'}</button>
        </>
      )}
      <button type="button" onPointerEnter={warmRankings} onFocus={warmRankings} onTouchStart={warmRankings} onClick={() => onOpenRankings(mode)}>Leaderboard →</button>
    </div>
  );

  const spaClick = (fn?: () => void) => (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!fn) return;
    if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
      e.preventDefault();
      fn();
    }
  };
  void onOpenDraftRoute;

  const tapeRows = getTapeRows(lotState);
  const currentBid = lotState === 'bid' ? '$11' : '$10';
  const budgetLeft = lotState === 'bid' ? '$9' : '$20';
  const spotsLeft = lotState === 'bid' ? '4' : '5';
  const maxBid = lotState === 'bid' ? '$6' : '$16';
  const baseCap = brief?.budget ?? 15;
  const rawDefense = f24Teaser?.defenseName
    || f24Teaser?.defenseHeadline?.split('·')[0]?.trim()
    || '';
  const f24DefenseText = rawDefense
    ? rawDefense.replace(/^vs\.?\s*/i, '').toUpperCase()
    : 'CLASSIC PLAYOFF DEFENSE';
  const f24RuleText = f24Teaser?.ruleSummary
    || '2 locked teammates · name 3 players · 1 possession to win.';

  return (
    <main className={`eb-home ${CONTAINER}`}>
      {/* 1. Draft-First Hero + Interactive Broadcast Draft Stage Preview */}
      <section className="eb-hero" aria-labelledby="draft-heading">
        <div className="eb-hero-copy">
          <div className="eb-eyebrow">LIVE DRAFT &amp; DAILY TRIVIA</div>
          <h1 className="eb-display" id="draft-heading">
            {isDraftRoute ? '1V1 NBA AUCTION DRAFT' : 'THE $20 NBA DRAFT'}
          </h1>
          <p>
            $20 each. Five roster spots. Outbid friends or the CPU across 8 live draft formats, then sim a Best-of-7 scored on team fit, spacing, and synergy.<br />
            <strong>How much are you spending on prime LeBron?</strong>
          </p>

          <div className="eb-hero-ctas">
            <button
              type="button"
              className="eb-btn eb-btn-primary hd-tactile-btn"
              onPointerEnter={warmLobby}
              onFocus={warmLobby}
              onTouchStart={warmLobby}
              onClick={() => open('host')}
            >
              Host a Draft
            </button>
            <button
              type="button"
              className="eb-btn hd-home-btn-ink hd-tactile-btn"
              onPointerEnter={warmLobby}
              onFocus={warmLobby}
              onTouchStart={warmLobby}
              onClick={() => setDialog('quick')}
            >
              Quick 1v1
            </button>
            <button
              type="button"
              className="eb-hero-cpu-link"
              onPointerEnter={warmLobby}
              onFocus={warmLobby}
              onTouchStart={warmLobby}
              onClick={() => open('cpu')}
            >
              Play vs CPU →
            </button>
          </div>

          <div className="hd-home-specs font-mono-num">
            <span className="hd-home-spec">Team Fit &amp; Synergy Sim</span>
            <span className="hd-home-spec">362 Legends</span>
            <span className="hd-home-spec">2–6 Players</span>
          </div>

          <aside className="eb-join-strip" aria-label="Join a draft">
            <div className="eb-join-strip-row">
              <span className="eb-join-strip-label">Join a room</span>
              <form className="eb-join-strip-form" onSubmit={handleStripJoinSubmit} noValidate>
                <label className="sr-only" htmlFor="room-code">Room code</label>
                <input
                  id="room-code"
                  className="font-mono-num"
                  value={code}
                  placeholder="Room code"
                  autoCapitalize="characters"
                  aria-invalid={Boolean(codeError) || undefined}
                  aria-describedby={codeError && !dialog ? 'room-code-error' : undefined}
                  onPaste={handleCodePaste}
                  onChange={e => handleCodeChange(e.target.value)}
                />
                <button
                  type="submit"
                  onPointerEnter={warmLobby}
                  onFocus={warmLobby}
                  onTouchStart={warmLobby}
                  className={code.trim().length === 4 && !busy ? 'eb-join-submit is-ready' : 'eb-join-submit'}
                  disabled={!code.trim() || busy}
                >
                  Join
                </button>
              </form>
              <button
                type="button"
                className="hd-home-same-screen-btn"
                onPointerEnter={warmLobby}
                onFocus={warmLobby}
                onTouchStart={warmLobby}
                onClick={() => open('local')}
              >
                Same Screen
              </button>
            </div>
            {codeError && !dialog && (
              <p id="room-code-error" role="alert" className="nc-error">{codeError}</p>
            )}
            {resume && (
              <button type="button" className="eb-resume" onClick={() => void onJoinRoom(resume.code, resume.name)}>
                {streamerMode ? 'Resume room •••• →' : `Resume room ${resume.code} →`}
              </button>
            )}
          </aside>
        </div>

        <div className="eb-hero-right">
          <DraftStageShell
            compact
            className="hd-home-stage"
            marqueeTitle="HOOPDUEL DRAFT NIGHT"
            lotLabel="LOT #01"
            teamAccentColor="#98002E"
            progressPct={lotState === 'bid' ? 80 : 64}
            leftWingTitle="LIVE BID TAPE"
            leftWingContent={
              <ul
                key={tapeVersion}
                className={`hd-home-tape ${tapeVersion > 0 ? 'is-animating' : ''} ${lotState !== 'open' && tapeVersion > 0 ? 'is-flashing' : ''}`}
                aria-label="Live bid tape"
              >
                {tapeRows.map(row => (
                  <li
                    key={row.id}
                    className={`hd-home-tape-row ${row.isUser ? 'is-user' : ''} ${row.isFresh ? 'is-fresh' : ''}`}
                  >
                    <span className="hd-home-tape-actor">{row.actor}</span>
                    <span className="hd-home-tape-val font-mono-num">{row.value}</span>
                  </li>
                ))}
              </ul>
            }
            centerContent={
              <div className="hd-home-center-card">
                <div className="hd-home-center-info">
                  <div className="hd-home-center-name eb-display">LEBRON JAMES</div>
                  <div className="hd-home-center-meta font-mono-num">2012–13 · SF · MIA</div>
                  <div className="hd-home-center-stats font-mono-num">
                    <span className="hd-home-stat-chip whitespace-nowrap">26.8 PPG</span>
                    <span className="hd-home-stat-chip whitespace-nowrap">8.0 RPG</span>
                    <span className="hd-home-stat-chip whitespace-nowrap">7.3 APG</span>
                  </div>
                </div>
                <div className="hd-home-center-avatar">
                  <PlayerAvatar player={SAMPLE_LEBRON} size="md" />
                </div>
              </div>
            }
            rightWingTitle="ROOM CHAT"
            rightWingContent={
              <ul className="hd-home-chat" aria-label="Sample room chat">
                {SAMPLE_ROOM_CHAT.map(msg => (
                  <li key={msg.actor} className={`hd-home-chat-line ${msg.isYou ? 'is-you' : ''}`}>
                    <strong>{msg.actor}:</strong>
                    {msg.text}
                  </li>
                ))}
              </ul>
            }
            leftDesk={
              <div className="hd-home-desk">
                <span className="hd-home-desk-lbl">ON THE CLOCK</span>
                <span className="hd-home-desk-val is-clock font-mono-num tabular-nums">16s</span>
              </div>
            }
            rightDesk={
              <div className="hd-home-desk hd-home-desk--right">
                <span className="hd-home-desk-lbl">CURRENT BID</span>
                <span
                  key={currentBid}
                  className={`hd-home-desk-val font-mono-num tabular-nums ${lotState === 'bid' ? 'is-bump' : ''}`}
                >
                  {currentBid}
                </span>
              </div>
            }
            footerBar={
              <div className="hd-home-stage-foot">
                <div className="hd-home-foot-metrics">
                  <div className="hd-home-foot-metric">
                    <span className="hd-home-foot-metric-lbl">YOUR BUDGET</span>
                    <span className="hd-home-foot-metric-val font-mono-num tabular-nums">{budgetLeft}</span>
                  </div>
                  <div className="hd-home-foot-metric">
                    <span className="hd-home-foot-metric-lbl">SPOTS LEFT</span>
                    <span className="hd-home-foot-metric-val font-mono-num tabular-nums">{spotsLeft}</span>
                  </div>
                  <div className="hd-home-foot-metric">
                    <span className="hd-home-foot-metric-lbl">MAX BID</span>
                    <span className="hd-home-foot-metric-val is-gold font-mono-num tabular-nums">
                      {maxBid}
                      <small>($1 reserve)</small>
                    </span>
                  </div>
                </div>
                <div className="hd-home-foot-actions">
                  <button
                    type="button"
                    className="hd-home-stage-btn hd-home-stage-btn--bid hd-tactile-btn"
                    disabled={lotState !== 'open'}
                    onClick={() => handleLotAction('bid')}
                  >
                    <span className="font-mono-num tabular-nums">Bid $11</span>
                  </button>
                  <button
                    type="button"
                    className="hd-home-stage-btn hd-home-stage-btn--pass hd-tactile-btn"
                    disabled={lotState !== 'open'}
                    onClick={() => handleLotAction('pass')}
                  >
                    Pass
                  </button>
                  {lotState !== 'open' && (
                    <button
                      type="button"
                      className="hd-home-stage-btn hd-home-stage-btn--reset"
                      onClick={() => handleLotAction('open')}
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
            }
          />
        </div>
      </section>

      {/* 2. 8 Draft Formats — Warm-paper 2×4 grid (collapsed behind Show formats on 390px) */}
      <section aria-labelledby="formats-heading">
        <details className="eb-formats-disclosure" open={formatsOpen}>
          <summary
            className="eb-sec-head eb-formats-summary"
            onClick={(e) => {
              e.preventDefault();
              setFormatsOpen(v => !v);
            }}
          >
            <h2 id="formats-heading">8 Draft Formats</h2>
            <span className="eb-sec-meta">Pick a format to start a lobby · 2–6 players or vs CPU</span>
            <span className="eb-format-toggle">{formatsOpen ? 'Hide formats' : 'Show formats'}</span>
          </summary>
          <div className="eb-formats">
            {FORMATS.map(f => (
              <button
                type="button"
                key={f.id}
                aria-pressed={previewMode === f.id}
                className={'eb-fmt' + (previewMode === f.id ? ' is-preview' : '')}
                onMouseEnter={() => { setPreviewMode(f.id); warmLobby(); }}
                onFocus={() => { setPreviewMode(f.id); warmLobby(); }}
                onTouchStart={warmLobby}
                onClick={() => choose(f.id)}
              >
                <span className="eb-icon-well">
                  <FormatDuotoneIcon mode={f.id} />
                </span>
                <span className="eb-fmt-copy">
                  <strong>{f.title}</strong>
                  <span>{f.desc}</span>
                </span>
              </button>
            ))}
          </div>
        </details>
      </section>

      {/* 3. Daily Games / #N — Equal-Height Pair ($15 Dynasty + Final 24) */}
      <section id="daily-games" className="eb-daily-section" aria-labelledby="daily-games-heading">
        <div className="eb-sec-head hd-daily-sec-head">
          <div className="eb-sec-head-left">
            <h2 id="daily-games-heading">Daily Games <span className="eb-daily-num font-mono-num">/ #{number}</span></h2>
            <span className="eb-sec-meta">New games at midnight ET</span>
          </div>
          {unifiedStreak && (
            <div className="hd-streak-strip font-mono-num" aria-label="Daily streak status">
              <span className="hd-streak-count">{displayStreak}-day streak</span>
              <span className={`hd-streak-pip${f24Done ? ' is-done' : ''}`}>Final 24 {f24Done ? '✓' : '○'}</span>
              <span className={`hd-streak-pip${dynastyDone ? ' is-done' : ''}`}>$15 Dynasty {dynastyDone ? '✓' : '○'}</span>
              {unifiedStreak.todayStatus.dailyDouble && (
                <span className="hd-dd-inline-stamp">DAILY DOUBLE</span>
              )}
              <span className="hd-timeout-pill" title="Coach's Timeouts automatically protect your streak for 1 missed day">
                {unifiedStreak.timeoutsAvailable}/2 Timeouts
                {unifiedStreak.timeoutsAvailable < 2 ? ` · ${unifiedStreak.timeoutProgress}/${unifiedStreak.timeoutThreshold}` : ''}
              </span>
            </div>
          )}
        </div>

        {unifiedStreak?.playIn?.armed && (
          <div className="hd-playin-strip" role="status">
            <strong>Save your {unifiedStreak.playIn.droppedStreak}-day streak</strong>
            <span>
              Finish today’s Final 24 ({unifiedStreak.playIn.final24Done ? '✓' : '○'}) and $15 Dynasty R1 ({unifiedStreak.playIn.dynastyDone ? '✓' : '○'}) before 3:00 AM ET.
            </span>
          </div>
        )}

        <div className="eb-daily-row items-stretch">
          {/* $15 Dynasty — Arena rafters with steel truss & real earned banners */}
          <article className="hd-daily-card hd-dynasty-card h-full flex flex-col justify-between">
            <div className="hd-rafters-truss" aria-hidden="true" />
            <div className="hd-rafters-spots" aria-hidden="true">
              <span className="hd-rafters-spot" />
              <span className="hd-rafters-spot" />
              <span className="hd-rafters-spot" />
            </div>

            <div className="hd-daily-card-top">
              <div className="hd-rafters-header">
                <div className="hd-rafters-head-text">
                  <span className="hd-rafters-eyebrow">DAILY #{number} · BUILD A DYNASTY</span>
                  <h3 className="eb-display">
                    <a
                      href="/15-dollar-dynasty"
                      onPointerEnter={warmDailyCap}
                      onFocus={warmDailyCap}
                      onTouchStart={warmDailyCap}
                      onClick={spaClick(() => onOpenDailyCap(false))}
                    >
                      $15 DYNASTY
                    </a>
                  </h3>
                </div>

                {rafterBanners.length > 0 && (
                  <div className="hd-rafters-banners" aria-label="Championship banners">
                    {rafterBanners.map(banner => (
                      <button
                        key={banner.dateKey}
                        type="button"
                        onClick={() => setInspectedBanner(banner)}
                        className="hd-rafter-banner hd-rafter-banner--btn"
                        aria-label={`Inspect championship banner Daily #${banner.challengeNum}`}
                        title={`Inspect Daily #${banner.challengeNum}`}
                      >
                        <span className="hd-rafter-banner-num">DAILY #{banner.challengeNum}</span>
                        <BannerBasketballGlyph />
                        <span className="hd-rafter-banner-lbl">CHAMPS</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {dynastyDone ? (
                <>
                  <p className="eb-result">
                    {dynastyRun
                      ? dynastyRun.rings > 0
                        ? `${dynastyRun.rings} ${dynastyRun.rings === 1 ? 'ring' : 'rings'} · `
                        : `${dynastyRun.stageLabel || `R${dynastyRun.roundResults?.length || 1}`} · `
                      : ''}
                    {displayStreak} day streak
                  </p>
                  <ResetClock key={today} />
                </>
              ) : (
                <p className="hd-dynasty-desc">
                  Starting with $15, build a starting 5 under the cap. Team fit, spacing, and roles matter across a Best-of-7 run.
                </p>
              )}

              <a
                href="/15-dollar-dynasty"
                className="hd-dynasty-rule-box"
                onPointerEnter={warmDailyCap}
                onFocus={warmDailyCap}
                onTouchStart={warmDailyCap}
                onClick={spaClick(() => onOpenDailyCap(false))}
                aria-label={dynastyDone ? 'Open today’s $15 Dynasty result' : 'Open today’s $15 Dynasty board'}
              >
                <div className="hd-dynasty-rule-head">
                  <span className="hd-dynasty-rule-kicker">TODAY&apos;S HOUSE RULE</span>
                  <span className="hd-dynasty-rule-cap">
                    {dynastyDone && (dynastyRun?.rings || 0) > 0
                      ? `${dynastyRun!.rings} ${dynastyRun!.rings === 1 ? 'RING' : 'RINGS'}`
                      : `$${baseCap} CAP`}
                  </span>
                </div>
                <strong className="hd-dynasty-rule-name eb-display">
                  {brief?.rule ? brief.rule : (brief?.board || 'Daily $15 Board')}
                </strong>
                <span className="hd-dynasty-rule-sub font-mono-num">
                  {brief
                    ? `${brief.board} · Finals: ${brief.finals}`
                    : 'G/G/F/F/FLEX · 4-round playoff bracket'}
                </span>

                <div className="hd-dynasty-ladder" aria-label="Playoff cap progression">
                  {(() => {
                    const played = dynastyRun?.snapshot?.roundResults || dynastyRun?.roundResults || [];
                    const stages = [
                      { r: 1, label: 'R1' },
                      { r: 2, label: 'SEMIS' },
                      { r: 3, label: 'CONF' },
                      { r: 4, label: 'FINALS' },
                    ];
                    return stages.map(s => {
                      const rr = played.find((item, idx) => (item.round ?? idx + 1) === s.r);
                      const state = !dynastyDone
                        ? (s.r === 1 ? 'next' : 'idle')
                        : rr?.won
                          ? 'won'
                          : rr
                            ? 'lost'
                            : (dynastyRun?.rings || 0) > 0
                              ? 'won'
                              : 'idle';
                      const sub = dynastyDone && rr
                        ? `${rr.wins ?? rr.userWins ?? 0}–${rr.losses ?? rr.bossWins ?? 0}`
                        : !dynastyDone
                          ? (s.r === 4 ? 'Ring' : `$${baseCap + (s.r - 1)}`)
                          : '—';
                      return (
                        <span key={s.r} className={`hd-dynasty-step is-${state}`}>
                          <span className="hd-dynasty-step-lbl font-mono-num">
                            {s.label}
                            {s.r === 4 && <Trophy size={10} aria-hidden="true" />}
                          </span>
                          <small className="font-mono-num">{sub}</small>
                        </span>
                      );
                    });
                  })()}
                </div>
              </a>
            </div>

            <div className="hd-daily-card-foot">
              <div className="eb-daily-actions">
                <a
                  href="/15-dollar-dynasty"
                  className="eb-btn hd-dynasty-cta hd-tactile-btn"
                  onPointerEnter={warmDailyCap}
                  onFocus={warmDailyCap}
                  onTouchStart={warmDailyCap}
                  onClick={spaClick(() => onOpenDailyCap(false))}
                >
                  {dynastyDone ? 'Today’s result' : 'Build My Five'}
                </a>
                <button
                  type="button"
                  className="eb-link-quiet"
                  onPointerEnter={warmDailyCap}
                  onFocus={warmDailyCap}
                  onTouchStart={warmDailyCap}
                  onClick={() => onOpenDailyCap(true)}
                >
                  Free Play
                </button>
              </div>
              {dynastyDone ? resultLinks('dynasty', Boolean(dynastyRun)) : (
                <button
                  type="button"
                  className="eb-lb-link"
                  onPointerEnter={warmRankings}
                  onFocus={warmRankings}
                  onTouchStart={warmRankings}
                  onClick={() => onOpenRankings('dynasty')}
                >
                  Leaderboard →
                </button>
              )}
            </div>
          </article>

          {/* Final 24 — Physical warm walnut coach's clipboard with clamped paper sheet */}
          <article className="hd-daily-card hd-f24-card h-full flex flex-col justify-between">
            <div className="hd-f24-clip" aria-hidden="true">
              <span className="hd-f24-clip-arch" />
              <span className="hd-f24-clip-jaw" />
            </div>

            <div className="hd-f24-sheet">
            <div className="hd-daily-card-top">
              <div className="hd-f24-eyebrow-row">
                <span className="hd-f24-eyebrow">DAILY #{number} · CLUTCH SITUATION</span>
                <span className="hd-f24-badge">DOWN 1 · 24.0S · CLUTCH</span>
              </div>

              <div className="hd-f24-title-row">
                <h3 className="eb-display">
                  <a
                    href="/final-24"
                    onPointerEnter={warmFinal24}
                    onFocus={warmFinal24}
                    onTouchStart={warmFinal24}
                    onClick={spaClick(() => onOpenDeepCut(false))}
                  >
                    FINAL 24
                  </a>
                </h3>
                <div className="hd-f24-led-box tabular-nums" aria-label="24.0 seconds remaining">
                  24.0s
                </div>
              </div>

              <p className="hd-f24-desc">
                Down 1 · 24.0s left · Name 3 players and run the last possession.
              </p>

              <div className="hd-f24-rule-strip">
                <span className="hd-f24-rule-tag">TODAY&apos;S RULE</span>
                <span>{f24RuleText}</span>
              </div>

              {f24Done ? (
                <div className="hd-f24-result-box" aria-label="Today’s Final 24 result">
                  <p className="eb-result">
                    {(f24Run?.score ?? f24Stats.todayScore ?? 0).toFixed(1)} pts · {displayStreak} day streak
                  </p>
                  {f24Run && (
                    <div className="hd-f24-result-grid">
                      <div className="hd-f24-result-cell">
                        <span>Win Chance</span>
                        <strong className="font-mono-num">{f24Run.winProb}%</strong>
                      </div>
                      <div className="hd-f24-result-cell">
                        <span>Underdog</span>
                        <strong className="font-mono-num">{f24Run.multiplierDisplay}×</strong>
                      </div>
                    </div>
                  )}
                  <ResetClock key={today} />
                </div>
              ) : (
                <a
                  href="/final-24"
                  className="hd-f24-lineup-wrap"
                  onPointerEnter={warmFinal24}
                  onFocus={warmFinal24}
                  onTouchStart={warmFinal24}
                  onClick={spaClick(() => onOpenDeepCut(false))}
                  aria-label="Preview Final 24 mystery lineup: 2 locked teammates and 3 open slots"
                >
                  <div className="hd-f24-lineup-head">
                    <span>2 LOCKED · 3 OPEN SLOTS</span>
                  </div>
                  <div className="hd-f24-slots">
                    <div className="hd-f24-slots-locked">
                      {[1, 2].map(slot => (
                        <div key={`locked-${slot}`} className="hd-f24-slot hd-f24-slot--locked">
                          <Lock size={14} aria-hidden="true" />
                          <strong>LOCKED</strong>
                          <span>REVEAL AT TIP-OFF</span>
                        </div>
                      ))}
                    </div>
                    <div className="hd-f24-slots-recall">
                      {[1, 2, 3].map(slot => (
                        <div key={`recall-${slot}`} className="hd-f24-slot hd-f24-slot--recall">
                          <span className="hd-f24-slot-plus" aria-hidden="true">
                            <Plus size={18} strokeWidth={2.4} />
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </a>
              )}

              <div className="hd-f24-defense-strip">
                TODAY&apos;S DEFENSE: VS. {f24DefenseText}
              </div>
            </div>

            <div className="hd-daily-card-foot">
              <div className="eb-daily-actions">
                <a
                  href="/final-24"
                  className="eb-btn eb-btn-primary hd-tactile-btn"
                  onPointerEnter={warmFinal24}
                  onFocus={warmFinal24}
                  onTouchStart={warmFinal24}
                  onClick={spaClick(() => onOpenDeepCut(false))}
                >
                  {f24Done ? 'Today’s result' : 'Play Today →'}
                </a>
                <button
                  type="button"
                  className="eb-link-quiet"
                  onPointerEnter={warmFinal24}
                  onFocus={warmFinal24}
                  onTouchStart={warmFinal24}
                  onClick={() => onOpenDeepCut(true)}
                >
                  Free Play
                </button>
              </div>
              <button
                type="button"
                className="eb-lb-link"
                onPointerEnter={warmRankings}
                onFocus={warmRankings}
                onTouchStart={warmRankings}
                onClick={() => onOpenRankings('final24')}
              >
                Leaderboard →
              </button>
            </div>
            </div>
          </article>
        </div>
      </section>

      {/* Compact, collapsed crawlable accordion just above footer */}
      <section className="eb-guide-accordion-wrap" aria-label="How to Play HoopDuel">
        <details className="eb-accordion">
          <summary className="eb-accordion-summary">
            <span>How to Play HoopDuel 1v1 NBA Draft</span>
            <span className="eb-accordion-meta">Rules &amp; Modes</span>
          </summary>
          <div className="eb-accordion-body">
            <div>
              <h3>1v1 Multiplayer Auction Draft</h3>
              <p>Each manager starts with a $20 budget to fill 5 roster slots from the 362 Legends pool across 8 draft formats: Open Auction, Blind Auction, Mystery Stats, Sealed Bid, Team Spin, Draft Class, Salary Cap, and Snake Draft. Once rosters lock, HoopDuel simulates a Best-of-7 bracket using archetype fit, synergy, and rotation minutes.</p>
            </div>
            <div>
              <h3>Final 24 Daily Clutch</h3>
              <p>Down 1 with 24.0 seconds left against a classic NBA defense. Name 3 players to join 2 locked teammates on G/G/F/F/FLEX, call the play, and beat the target win probability across 100 deterministic simulations.</p>
            </div>
            <div>
              <h3>$15 Dynasty Mode</h3>
              <p>Build a G/G/F/F/FLEX lineup under a $15 salary cap with ratings hidden. Set pre-tip roles and defensive coverage, make coaching adjustments after Game 2, and recruit a Head Coach, System cards, Free Agents, or a 6th Man through a 4-round playoff bracket.</p>
            </div>
          </div>
          <div className="eb-accordion-footer">
            <a href="/how-to-play" onPointerEnter={warmGuides} onFocus={warmGuides} onTouchStart={warmGuides} onClick={spaClick(onOpenHowToPlay)}>Read full rules &amp; scoring →</a>
            <a href="/final-24" onPointerEnter={warmFinal24} onFocus={warmFinal24} onTouchStart={warmFinal24} onClick={spaClick(() => onOpenDeepCut(false))}>Play Final 24</a>
            <a href="/15-dollar-dynasty" onPointerEnter={warmDailyCap} onFocus={warmDailyCap} onTouchStart={warmDailyCap} onClick={spaClick(() => onOpenDailyCap(false))}>Play $15 Dynasty</a>
          </div>
        </details>
      </section>

      {error && !dialog && <p role="alert" className="nc-error">{error}</p>}
      {!storageAvailable && <p role="status" className="eb-storage-note">Browser storage is unavailable. Progress may be lost when you reload.</p>}

      {dialog && (
        <EditorialDialog
          title={
            dialog === 'quick' ? 'Quick 1v1'
              : dialog === 'join' ? 'Join a room'
              : dialog === 'format' ? selected?.title || 'Draft Format'
              : dialog === 'host' ? 'Host a draft'
              : dialog === 'cpu' ? 'Play vs CPU'
              : 'Same screen'
          }
          close={close}
        >
          {dialog === 'join' ? (
            <form onSubmit={handleDialogJoinSubmit} noValidate>
              <label className="nc-field">
                Room code
                <input
                  className="ledger-input font-mono-num"
                  value={code}
                  placeholder="Room code"
                  autoCapitalize="characters"
                  aria-invalid={Boolean(codeError) || undefined}
                  aria-describedby={codeError ? 'join-room-code-error' : undefined}
                  onPaste={handleCodePaste}
                  onChange={e => handleCodeChange(e.target.value)}
                />
              </label>
              {codeError && (
                <p id="join-room-code-error" role="alert" className="nc-error">{codeError}</p>
              )}
              {nameField}
              <button type="submit" disabled={!code.trim() || busy} className="eb-btn eb-btn-primary hd-tactile-btn w-full">
                Join room
              </button>
            </form>
          ) : dialog === 'quick' ? (
            <>
              <div className="nc-queue-group">
                <span className="nc-queue-label">Ruleset</span>
                <div className="nc-match-options">
                  <button
                    type="button"
                    className="nc-match-option"
                    aria-pressed={queueRuleset === 'standard'}
                    disabled={Boolean(quickMatchMode)}
                    onClick={() => setQueueRuleset('standard')}
                  >
                    <strong>Standard</strong>
                    <span>5 starters · $20 · ratings shown · Best of 7</span>
                  </button>
                  <button
                    type="button"
                    className="nc-match-option"
                    aria-pressed={queueRuleset === 'ball-knower'}
                    disabled={Boolean(quickMatchMode)}
                    onClick={() => setQueueRuleset('ball-knower')}
                  >
                    <strong>Pro</strong>
                    <span>7-man rotation · $24 · hidden OVR · Peak/Washed · 240 minutes</span>
                  </button>
                </div>
              </div>
              <div className="nc-queue-group">
                <span className="nc-queue-label">Draft format</span>
                <div className="nc-match-options">
                  {(['open-auction', 'blind-clue'] as const).map(mode => {
                    const key = queueKeyFor(mode, queueRuleset);
                    return (
                      <button
                        type="button"
                        key={mode}
                        className="nc-match-option"
                        aria-pressed={queueMode === mode}
                        disabled={Boolean(quickMatchMode)}
                        onClick={() => setQueueMode(mode)}
                      >
                        <strong>{mode === 'open-auction' ? 'Open Auction' : 'Blind Auction'}</strong>
                        <span>{mode === 'open-auction' ? 'Bid on visible players.' : 'Bid on clues before the reveal.'}</span>
                        <small>{presence ? `${waiting(key)} ${waiting(key) === 1 ? 'opponent' : 'opponents'} waiting` : 'Checking queue…'}</small>
                      </button>
                    );
                  })}
                </div>
              </div>
              {nameField}
              {quickMatchMode ? (
                <>
                  <p role="status">Looking for a {queueRuleset === 'ball-knower' ? 'Pro' : 'Standard'} opponent…</p>
                  <button type="button" className="eb-btn eb-btn-secondary w-full" onClick={onCancelMatch}>Cancel search</button>
                </>
              ) : (
                <button type="button" className="eb-btn eb-btn-primary hd-tactile-btn w-full" disabled={!presence || busy} onClick={() => onFindMatch(displayName, activeQueueKey)}>
                  Find opponent
                </button>
              )}
            </>
          ) : (
            <>
              {inspectedBanner && (
        <EditorialDialog
          title={`Daily #${inspectedBanner.challengeNum} · Champs`}
          close={() => setInspectedBanner(null)}
        >
          <div className="space-y-3 text-xs text-[var(--text-secondary)]">
            <div className="flex flex-wrap items-center gap-2 font-mono-num text-[11px] font-semibold text-[#E5B54F]">
              <span>{inspectedBanner.dateKey}</span>
              <span>·</span>
              <span>{inspectedBanner.rings} {inspectedBanner.rings === 1 ? 'Ring' : 'Rings'}</span>
              <span>·</span>
              <span>{inspectedBanner.record}</span>
            </div>
            <div>
              <div className="text-sm font-semibold text-[var(--text-primary)]">{inspectedBanner.houseRule}</div>
              {inspectedBanner.boardLayout && <div>{inspectedBanner.boardLayout}</div>}
            </div>
            {inspectedBanner.lineup.length > 0 && (
              <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
                <div className="font-mono-num text-[10px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                  Winning Five
                </div>
                {inspectedBanner.lineup.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-input)] px-2.5 py-1.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <PlayerAvatar
                        player={{
                          id: p.id,
                          name: p.name,
                          team: p.team,
                          teamColor: p.teamColor,
                          secondaryColor: p.secondaryColor,
                          jersey: p.jersey,
                        }}
                        size="xs"
                      />
                      <span className="truncate font-semibold text-[var(--text-primary)]">{p.name}</span>
                    </div>
                    <span className="font-mono-num text-[10px] text-[var(--text-tertiary)]">
                      {p.pos}{p.capCost != null ? ` · $${p.capCost}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </EditorialDialog>
      )}

      {dialog === 'format' && selected && (
                <div className="eb-format-detail">
                  <span className="eb-icon-well eb-icon-well-lg">
                    <FormatDuotoneIcon mode={selected.id} />
                  </span>
                  <div>
                    <p>{MODE_META[format].desc}</p>
                    <p><strong>Example:</strong> {selected.example}</p>
                    <p>2–6 players · {selected.setup}</p>
                  </div>
                </div>
              )}
              {dialog === 'cpu' && (
                <p className="hd-home-dialog-note">
                  Rules, draft clock, cap, and CPU bot count can all be adjusted inside the lobby.
                </p>
              )}
              {dialog !== 'format' && formatsSelect}
              {nameField}
              <div className="nc-dialog-actions">
                {dialog === 'format' ? (
                  <>
                    <button type="button" className="eb-btn eb-btn-primary hd-tactile-btn" disabled={busy} onClick={() => launch(format, 'host')}>
                      Host a Draft
                    </button>
                    <button type="button" className="eb-btn eb-btn-secondary" disabled={busy} onClick={() => launch(format, 'cpu')}>Play vs CPU</button>
                    <button type="button" className="eb-btn eb-btn-secondary" disabled={busy} onClick={() => launch(format, 'local')}>Same Screen</button>
                  </>
                ) : (
                  <button type="button" className="eb-btn eb-btn-primary hd-tactile-btn w-full" disabled={busy} onClick={() => launch(format, dialog)}>
                    {busy ? 'Connecting…' : 'Continue to lobby'}
                  </button>
                )}
              </div>
            </>
          )}
          {error && <p role="alert" className="nc-error">{error}</p>}
        </EditorialDialog>
      )}
    </main>
  );
}
