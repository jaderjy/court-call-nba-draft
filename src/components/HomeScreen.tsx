import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Trophy, X } from 'lucide-react';
import { getDailyChallengeNumber, getTodayDateKey } from '../../shared/dailyCalendar.js';
import { parseRoomCodeInput } from '../../shared/roomCode.js';
import { DraftMode, MODE_META, PublicPlayer, QuickMatchQueueKey } from '../types';
import { useStreamerMode } from '../utils/avatarPrefs';
import { hasLocalStorage, local } from '../utils/browserStorage';
import { useEasternDate } from '../utils/useEasternDate';
import { buildChallengeUrl } from '../utils/challengeLink';
import { copyText } from '../utils/copyText';
import { DigitalReadout } from './DigitalReadout';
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

function readLocal<T>(key: string, fallback: T): T {
  try { return JSON.parse(local.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
}
type ShotRun = { totalPoints: number; hits: number; totalMultiplier: number; results?: { valid: boolean; points: number }[] };
type DynastyRoundEntry = { round?: number; wins?: number; losses?: number; userWins?: number; bossWins?: number; won?: boolean };
type DynastyRun = { rings: number; totalWins?: number; totalLosses?: number; roundResults: DynastyRoundEntry[]; snapshot?: { roundResults?: DynastyRoundEntry[] } };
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
  const [storageAvailable] = useState(hasLocalStorage);
  const [copied, setCopied] = useState('');
  const [lotState, setLotState] = useState<'open' | 'bid' | 'pass'>('open');
  const [formatsOpen, setFormatsOpen] = useState(() => (typeof window === 'undefined' ? true : window.innerWidth > 430));

  const today = useEasternDate();
  const number = getDailyChallengeNumber(today);
  const shotStats = readLocal<DailyStats>('hd_deepcut_v2', {});
  const dynastyStats = readLocal<DailyStats>('hd_dynasty_v1', readLocal('hd_gauntlet_v1', {}));
  const f24Stats = readLocal<{ streak?: number; todayScore?: number; todayStatus?: string; lastPlayedDate?: string }>('hd_final24_v1', {});
  const f24Run = readLocal<Record<string, { score: number; status: string; winProb: number; multiplierDisplay: string; triesUsed: number; playName?: string }>>('hd_final24_runs_v1', {})[today];
  const f24Done = f24Stats.lastPlayedDate === today || Boolean(f24Run);
  const dynastyRun = readLocal<Record<string, DynastyRun>>('hd_dynasty_runs_v1', {})[today];
  const dynastyDone = dynastyStats.lastPlayedDate === today || !!dynastyRun;
  void shotStats;
  const displayName = name.trim() || 'Guest';
  const queueKeyFor = (mode: 'open-auction' | 'blind-clue', ruleset: 'standard' | 'ball-knower'): QuickMatchQueueKey =>
    ruleset === 'ball-knower' ? `${mode}-pro` : mode;
  const activeQueueKey = queueKeyFor(queueMode, queueRuleset);
  const waiting = (key: QuickMatchQueueKey) => Math.max(0, (presence?.queue[key] || 0) - Number(quickMatchMode === key));
  const selected = FORMATS.find(item => item.id === format);

  useEffect(() => scheduleIdlePreload(preloadHomeIdle, 1200), []);

  useEffect(() => {
    setBrief(null);
    const abort = new AbortController();
    fetch('/api/daily-feature', { signal: abort.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (data?.dateKey === today && data?.brief) setBrief(data.brief); })
      .catch(() => {});
    return () => abort.abort();
  }, [today]);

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
  void choose;

  return (
    <main className="eb-home">
      {/* 1. Draft-First Hero + Interactive Grounded Sample Lot + Compact Join Strip */}
      <section className="eb-hero" aria-labelledby="draft-heading">
        <div className="eb-hero-copy">
          <div className="eb-eyebrow">Live Draft &amp; Daily Trivia</div>
          <h1 className="eb-display" id="draft-heading">{isDraftRoute ? '1v1 NBA Auction Draft' : '1v1 NBA Draft Game'}</h1>
          <p>
            $20 each. Five roster spots. Outbid friends or the CPU across 8 live draft formats, then sim a Best-of-7 scored on team fit, spacing, and synergy.<br />
            <strong>How much are you spending on prime LeBron?</strong>
          </p>
          <div className="eb-hero-ctas">
            <button type="button" className="eb-btn eb-btn-primary" onPointerEnter={warmLobby} onFocus={warmLobby} onTouchStart={warmLobby} onClick={() => open('host')}>Host a Draft</button>
            <button type="button" className="eb-btn eb-btn-secondary" onPointerEnter={warmLobby} onFocus={warmLobby} onTouchStart={warmLobby} onClick={() => setDialog('quick')}>Quick 1v1</button>
            <button type="button" className="eb-hero-cpu-link" onPointerEnter={warmLobby} onFocus={warmLobby} onTouchStart={warmLobby} onClick={() => open('cpu')}>Play vs CPU →</button>
          </div>
          <div className="eb-hero-specs font-mono-num">
            <span>Team Fit &amp; Synergy Engine</span>
            <span>·</span>
            <span>362 Legends</span>
            <span>·</span>
            <span>2–6 Players</span>
          </div>
        </div>

        <div className="eb-hero-right">
          <div className="eb-sample-lot" aria-label="Sample auction lot">
            <div className="eb-sample-lot-player">
              <div className="eb-sample-lot-avatar">
                <PlayerAvatar player={SAMPLE_LEBRON} size="md" />
              </div>
              <div className="eb-sample-lot-info">
                <div className="eb-sample-lot-name eb-display">LeBron James</div>
                <div className="eb-sample-lot-meta font-mono-num">2012–13 · SF · MIA</div>
                <div className="eb-sample-lot-statsline font-mono-num">26.8 PPG · 8.0 RPG · 7.3 APG</div>
              </div>
              <div className="eb-sample-lot-bid">
                <div className="eb-sample-lot-bid-lbl font-mono-num">Current bid</div>
                <div className="eb-sample-lot-bid-val eb-display">{lotState === 'bid' ? '$11' : '$10'}</div>
              </div>
            </div>

            <div className="eb-sample-lot-stats">
              <div className="eb-sample-stat">
                <div className="eb-sample-stat-lbl font-mono-num">Your budget</div>
                <div className="eb-sample-stat-val font-mono-num">{lotState === 'bid' ? '$9' : '$20'}</div>
              </div>
              <div className="eb-sample-stat">
                <div className="eb-sample-stat-lbl font-mono-num">Spots left</div>
                <div className="eb-sample-stat-val font-mono-num">{lotState === 'bid' ? '4' : '5'}</div>
              </div>
              <div className="eb-sample-stat">
                <div className="eb-sample-stat-lbl font-mono-num">Max bid</div>
                <div className="eb-sample-stat-val is-gold font-mono-num">{lotState === 'bid' ? '$6' : '$16'}</div>
                <div className="eb-sample-stat-note font-mono-num">$1 reserve</div>
              </div>
            </div>

            {lotState === 'open' ? (
              <div className="eb-sample-lot-actions">
                <button type="button" className="eb-btn eb-btn-primary" onClick={() => setLotState('bid')}>
                  Bid $11
                </button>
                <button type="button" className="eb-btn eb-btn-secondary" onClick={() => setLotState('pass')}>
                  Pass
                </button>
              </div>
            ) : (
              <div className="eb-sample-lot-result" role="status">
                <span>
                  {lotState === 'bid'
                    ? 'You lead at $11 — $9 budget left for 4 spots ($6 max next bid).'
                    : 'Passed. You keep all $20 ($16 max bid) for the next lot.'}
                </span>
                <button type="button" onClick={() => setLotState('open')}>Reset</button>
              </div>
            )}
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
              <button type="button" className="eb-join-strip-link" onPointerEnter={warmLobby} onFocus={warmLobby} onTouchStart={warmLobby} onClick={() => open('local')}>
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
      </section>

      {/* 2. 8 Draft Formats — Directly below Hero (always in DOM inside native <details>) */}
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

      {/* 3. Daily Games / #N — 2-Column Row ($15 Dynasty + Shotclock) */}
      <section id="daily-games" className="eb-daily-section" aria-labelledby="daily-games-heading">
        <div className="eb-sec-head">
          <div className="eb-sec-head-left">
            <h2 id="daily-games-heading">Daily Games <span className="eb-daily-num font-mono-num">/ #{number}</span></h2>
            <span className="eb-sec-meta">New games at midnight ET</span>
          </div>
        </div>

        <div className="eb-daily-row">
          <article className="eb-mode-card eb-dynasty">
            <div className="eb-mode-head">
              <h3 className="eb-display">
                <a href="/15-dollar-dynasty" onPointerEnter={warmDailyCap} onFocus={warmDailyCap} onTouchStart={warmDailyCap} onClick={spaClick(() => onOpenDailyCap(false))}>$15 Dynasty</a>
              </h3>
              <span className={'eb-ticket-cap font-mono-num' + (dynastyDone && (dynastyRun?.rings || 0) > 0 ? ' is-ring' : '')}>
                {dynastyDone && (dynastyRun?.rings || 0) > 0
                  ? `${dynastyRun!.rings} ${dynastyRun!.rings === 1 ? 'RING' : 'RINGS'}`
                  : `$${brief?.budget ?? 15} CAP`}
              </span>
            </div>

            {dynastyDone ? (
              <>
                <p className="eb-result">
                  {dynastyRun
                    ? dynastyRun.rings > 0
                      ? `${dynastyRun.rings} ${dynastyRun.rings === 1 ? 'ring' : 'rings'} · `
                      : `${(dynastyRun as any).stageLabel || `R${dynastyRun.roundResults?.length || 1}`} · `
                    : ''}
                  {dynastyStats.streak ?? 0} day streak
                </p>
                <ResetClock key={today} />
              </>
            ) : (
              <p className="eb-mode-desc">Build a real five under $15. Team fit, spacing, and roles matter across a Best-of-7 run.</p>
            )}

            <a
              href="/15-dollar-dynasty"
              className="eb-dynasty-ticket eb-dynasty-ticket-compact"
              onPointerEnter={warmDailyCap}
              onFocus={warmDailyCap}
              onTouchStart={warmDailyCap}
              onClick={spaClick(() => onOpenDailyCap(false))}
              aria-label={dynastyDone ? 'Open today’s $15 Dynasty result' : 'Open today’s $15 Dynasty board'}
            >
              <div className="eb-ticket-brief">
                <strong>
                  {dynastyDone
                    ? (brief?.board || 'Daily $15 Board')
                    : (brief?.rule && brief.rule !== 'Standard' ? brief.rule : 'Daily $15 Board')}
                </strong>
                <span className="font-mono-num">
                  {brief
                    ? (dynastyDone ? `${brief.rule} · Finals: ${brief.finals}` : `Finals: ${brief.finals}`)
                    : 'G/G/F/F/FLEX · 4-round bracket'}
                </span>
              </div>

              <div className="eb-ticket-ladder" aria-label="Playoff bracket progress">
                {(() => {
                  const baseCap = brief?.budget ?? 15;
                  const played = dynastyRun?.snapshot?.roundResults || dynastyRun?.roundResults || [];
                  const stages = [
                    { r: 1, label: 'ROUND 1' },
                    { r: 2, label: 'SEMIS' },
                    { r: 3, label: 'CONFERENCE' },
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
                      <span key={s.r} className={`eb-ladder-step is-${state}`}>
                        <span className="eb-ladder-lbl font-mono-num">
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

            <div className="eb-mode-foot">
              <div className="eb-daily-actions">
                <a
                  href="/15-dollar-dynasty"
                  className="eb-btn eb-btn-secondary"
                  onPointerEnter={warmDailyCap}
                  onFocus={warmDailyCap}
                  onTouchStart={warmDailyCap}
                  onClick={spaClick(() => onOpenDailyCap(false))}
                >
                  {dynastyDone ? 'Today’s result' : 'Build My Five'}
                </a>
                <button type="button" className="eb-link-quiet" onPointerEnter={warmDailyCap} onFocus={warmDailyCap} onTouchStart={warmDailyCap} onClick={() => onOpenDailyCap(true)}>
                  Free Play
                </button>
              </div>
              {dynastyDone ? resultLinks('dynasty', !!dynastyRun) : (
                <button type="button" className="eb-lb-link" onPointerEnter={warmRankings} onFocus={warmRankings} onTouchStart={warmRankings} onClick={() => onOpenRankings('dynasty')}>
                  Leaderboard →
                </button>
              )}
            </div>
          </article>

          <article className="eb-mode-card eb-shotclock">
            <div className="eb-mode-head">
              <h3 className="eb-display">
                <a href="/final-24" onPointerEnter={warmFinal24} onFocus={warmFinal24} onTouchStart={warmFinal24} onClick={spaClick(() => onOpenDeepCut(false))}>Final 24</a>
              </h3>
              <div className="eb-led-housing eb-led-compact" aria-hidden="true">
                <DigitalReadout seconds={24} />
              </div>
            </div>

            {f24Done ? (
              <>
                <p className="eb-result">
                  {(f24Run?.score ?? f24Stats.todayScore ?? 0).toFixed(1)} · {f24Run?.status ?? f24Stats.todayStatus ?? 'DONE'} · {f24Stats.streak ?? 0} day streak
                </p>
                {f24Run && (
                  <div className="eb-sc-sample" aria-label="Today’s Final 24 result">
                    <div className="eb-sc-sample-head font-mono-num">
                      <strong>{f24Run.playName || 'Final 24'}</strong>
                      <span>{f24Run.triesUsed}/3 tries</span>
                    </div>
                    <div className="eb-sc-sample-rows">
                      <div className="eb-sc-sample-row">
                        <span className="eb-sc-sample-name">Win Chance</span>
                        <strong className="eb-sc-pts font-mono-num">{f24Run.winProb}%</strong>
                      </div>
                      <div className="eb-sc-sample-row">
                        <span className="eb-sc-sample-name">Underdog</span>
                        <strong className="eb-sc-pts font-mono-num">{f24Run.multiplierDisplay}×</strong>
                      </div>
                    </div>
                  </div>
                )}
                <ResetClock key={today} />
              </>
            ) : (
              <>
                <p className="eb-mode-desc">Down 1 with 24.0s left. Recall 3 players, call the play, and run 5v5 live.</p>
                <div className="eb-sc-sample" aria-label="Final 24 format preview">
                  <div className="eb-sc-sample-head font-mono-num">
                    <strong>2 Locked + Recall 3</strong>
                    <span>Goal ≥ 50%</span>
                  </div>
                  <div className="eb-sc-sample-clue eb-display">Down 1 · 24.0s</div>
                  <div className="eb-sc-sample-rows">
                    <div className="eb-sc-sample-row">
                      <span className="eb-sc-sample-name">Flare Screen 3</span>
                      <span className="eb-sc-sample-score">
                        <strong className="eb-sc-pts font-mono-num">Open catch-and-shoot</strong>
                      </span>
                    </div>
                    <div className="eb-sc-sample-row is-deepcut">
                      <span className="eb-sc-sample-name">Pick-and-Roll Attack</span>
                      <span className="eb-sc-sample-score">
                        <strong className="eb-sc-pts is-deepcut font-mono-num">Drive and kick</strong>
                      </span>
                    </div>
                  </div>
                </div>
              </>
            )}

            <div className="eb-mode-foot">
              <div className="eb-daily-actions">
                <a
                  href="/final-24"
                  className="eb-btn eb-btn-secondary"
                  onPointerEnter={warmFinal24}
                  onFocus={warmFinal24}
                  onTouchStart={warmFinal24}
                  onClick={spaClick(() => onOpenDeepCut(false))}
                >
                  {f24Done ? 'Today’s result' : 'Play Today'}
                </a>
                <button type="button" className="eb-link-quiet" onPointerEnter={warmFinal24} onFocus={warmFinal24} onTouchStart={warmFinal24} onClick={() => onOpenDeepCut(true)}>
                  Free Play
                </button>
              </div>
              <button type="button" className="eb-lb-link" onPointerEnter={warmRankings} onFocus={warmRankings} onTouchStart={warmRankings} onClick={() => onOpenRankings('final24')}>
                Leaderboard →
              </button>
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
              <p>Down 1 with 24.0 seconds left against a classic NBA defense. Recall 3 players to join 2 locked teammates on G/G/F/F/FLEX, call the play, and beat the target win probability across 100 deterministic simulations.</p>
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
              : dialog === 'format' ? selected?.title || 'Shotclock Duel'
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
              <button type="submit" disabled={!code.trim() || busy} className="eb-btn eb-btn-primary w-full">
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
                    disabled={!!quickMatchMode}
                    onClick={() => setQueueRuleset('standard')}
                  >
                    <strong>Standard</strong>
                    <span>5 starters · $20 · ratings shown · Best of 7</span>
                  </button>
                  <button
                    type="button"
                    className="nc-match-option"
                    aria-pressed={queueRuleset === 'ball-knower'}
                    disabled={!!quickMatchMode}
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
                        disabled={!!quickMatchMode}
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
                <button type="button" className="eb-btn eb-btn-primary w-full" disabled={!presence || busy} onClick={() => onFindMatch(displayName, activeQueueKey)}>
                  Find opponent
                </button>
              )}
            </>
          ) : (
            <>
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
              {dialog === 'format' && !selected && (
                <p>Race 2–6 players through seven clues. Rarer answers score more; the server controls the timer.</p>
              )}
              {dialog !== 'format' && formatsSelect}
              {nameField}
              <div className="nc-dialog-actions">
                {dialog === 'format' ? (
                  <>
                    <button type="button" className="eb-btn eb-btn-primary" disabled={busy} onClick={() => launch(format, 'host')}>
                      {format === 'deep-cut-duel' ? 'Host Shotclock Duel' : 'Host a Draft'}
                    </button>
                    <button type="button" className="eb-btn eb-btn-secondary" disabled={busy} onClick={() => launch(format, 'cpu')}>Play vs CPU</button>
                    <button type="button" className="eb-btn eb-btn-secondary" disabled={busy} onClick={() => launch(format, 'local')}>Same Screen</button>
                  </>
                ) : (
                  <button type="button" className="eb-btn eb-btn-primary w-full" disabled={busy} onClick={() => launch(format, dialog)}>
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
