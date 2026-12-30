import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Cpu, Trophy, Users, X } from 'lucide-react';
import { getDailyChallengeNumber, getTodayDateKey } from '../../shared/dailyCalendar.js';
import { DraftMode, MODE_META, QuickMatchQueueKey } from '../types';
import { hasLocalStorage, local } from '../utils/browserStorage';
import { useEasternDate } from '../utils/useEasternDate';
import { buildChallengeUrl } from '../utils/challengeLink';
import { copyText } from '../utils/copyText';
import {
  DraftBroadcastCard,
  FormatDuotoneIcon,
  ShotclockScoreboard,
} from './EditorialGraphics';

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
  onOpenRankings: (mode: 'deep-cut' | 'dynasty') => void;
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
type DynastyRun = { rings: number; roundResults: DynastyRoundEntry[]; snapshot?: { roundResults?: DynastyRoundEntry[] } };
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
  quickMatchMode, presence, onOpenDeepCut, onOpenDailyCap, onOpenRankings, error, busy, resume,
}: HomeScreenProps) {
  const incoming = new URLSearchParams(window.location.search).get('room');
  const [code, setCode] = useState(() => incoming?.toUpperCase().slice(0, 6) || '');
  const [name, setName] = useState(() => local.getItem('cc_name') || '');
  const [dialog, setDialog] = useState<'host' | 'cpu' | 'local' | 'quick' | 'format' | 'join' | null>(incoming ? 'join' : null);
  const [format, setFormat] = useState<DraftMode>('open-auction');
  const [previewMode, setPreviewMode] = useState<DraftMode>('open-auction');
  const [queueMode, setQueueMode] = useState<'open-auction' | 'blind-clue'>('open-auction');
  const [queueRuleset, setQueueRuleset] = useState<'standard' | 'ball-knower'>('standard');
  const [brief, setBrief] = useState<DailyBrief | null>(null);
  const [storageAvailable] = useState(hasLocalStorage);
  const [copied, setCopied] = useState('');
  const [formatsOpen, setFormatsOpen] = useState(false);

  const today = useEasternDate();
  const number = getDailyChallengeNumber(today);
  const shotStats = readLocal<DailyStats>('hd_deepcut_v2', {});
  const dynastyStats = readLocal<DailyStats>('hd_dynasty_v1', readLocal('hd_gauntlet_v1', {}));
  const shotRun = readLocal<Record<string, ShotRun>>('hd_deepcut_runs_v1', {})[today];
  const dynastyRun = readLocal<Record<string, DynastyRun>>('hd_dynasty_runs_v1', {})[today];
  const shotDone = shotStats.lastPlayedDate === today || !!shotRun;
  const dynastyDone = dynastyStats.lastPlayedDate === today || !!dynastyRun;
  const displayName = name.trim() || 'Guest';
  const queueKeyFor = (mode: 'open-auction' | 'blind-clue', ruleset: 'standard' | 'ball-knower'): QuickMatchQueueKey =>
    ruleset === 'ball-knower' ? `${mode}-pro` : mode;
  const activeQueueKey = queueKeyFor(queueMode, queueRuleset);
  const waiting = (key: QuickMatchQueueKey) => Math.max(0, (presence?.queue[key] || 0) - Number(quickMatchMode === key));
  const selected = FORMATS.find(item => item.id === format);

  useEffect(() => {
    setBrief(null);
    const abort = new AbortController();
    fetch('/api/daily-feature', { signal: abort.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (data?.dateKey === today && data?.brief) setBrief(data.brief); })
      .catch(() => {});
    return () => abort.abort();
  }, [today]);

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
    const wins = dynastyRun?.roundResults?.reduce((s, r) => s + (r.userWins || 0), 0) || 0;
    const losses = dynastyRun?.roundResults?.reduce((s, r) => s + (r.bossWins || 0), 0) || 0;
    const url = mode === 'deep-cut' && shotRun ? buildChallengeUrl('/shotclock', {
      n: displayName, d: today, pts: shotRun.totalPoints, hits: shotRun.hits,
      mult: Math.max(1, Math.round(shotRun.totalMultiplier)), sq: (shotRun.results || []).map(r => r.valid ? '🟩' : '⬛').join(''),
    }) : mode === 'dynasty' && dynastyRun ? buildChallengeUrl('/daily', { n: displayName, d: today, r: dynastyRun.rings, w: wins, l: losses }) : '';
    if (!url) return;
    const result = mode === 'deep-cut' ? 'Shotclock #' + number + ' · ' + shotRun?.totalPoints + ' points' : '$15 Dynasty #' + number + ' · ' + dynastyRun?.rings + ' rings';
    if (await copyText(challenge ? url : result + '\n' + url)) {
      setCopied(mode + (challenge ? '-challenge' : '-share'));
      window.setTimeout(() => setCopied(''), 2200);
    }
  };

  const resultLinks = (mode: 'deep-cut' | 'dynasty', available: boolean) => (
    <div className="eb-result-links">
      {available && (
        <>
          <button type="button" onClick={() => void copyResult(mode, false)}>{copied === mode + '-share' ? 'Copied' : 'Share result'}</button>
          <button type="button" onClick={() => void copyResult(mode, true)}>{copied === mode + '-challenge' ? 'Copied' : 'Challenge a friend'}</button>
        </>
      )}
      <button type="button" onClick={() => onOpenRankings(mode)}>Leaderboard →</button>
    </div>
  );

  return (
    <main className="eb-home">
      {/* Hero — open on Arena Slate canvas (no enclosing wireframe border) */}
      <section className="eb-hero" aria-labelledby="draft-heading">
        <div className="eb-hero-copy">
          <div className="eb-eyebrow">Live Draft &amp; Daily Trivia</div>
          <h1 className="eb-display" id="draft-heading">NBA Draft</h1>
          <p>Outbid friends or the CPU across eight distinct formats, then simulate the bracket.</p>
          <div className="eb-hero-ctas">
            <button type="button" className="eb-btn eb-btn-primary" onClick={() => open('host')}>Host a Draft</button>
            <button type="button" className="eb-btn eb-btn-secondary" onClick={() => setDialog('quick')}>Quick 1v1</button>
          </div>
        </div>

        <DraftBroadcastCard activeMode={previewMode} />

        <aside className="eb-join-card" aria-label="Join a draft">
          <div>
            <h2>Join a room</h2>
            <form className="eb-join-form" onSubmit={e => { e.preventDefault(); setDialog('join'); }}>
              <label className="sr-only" htmlFor="room-code">Room code</label>
              <input
                id="room-code"
                className="font-mono-num"
                value={code}
                maxLength={6}
                placeholder="ROOM CODE"
                autoCapitalize="characters"
                onChange={e => setCode(e.target.value.replace(/[^A-Z0-9]/gi, '').toUpperCase())}
              />
              <button
                type="submit"
                className={code.length >= 4 && !busy ? 'eb-join-submit is-ready' : 'eb-join-submit'}
                disabled={code.length < 4 || busy}
              >
                Join
              </button>
            </form>
          </div>

          <div className="eb-join-lower">
            <div className="eb-divider" aria-hidden="true" />
            <div className="eb-join-rows">
              <button type="button" className="eb-join-row" onClick={() => open('cpu')}>
                <Cpu className="eb-row-lead" aria-hidden="true" />
                <span>Play vs CPU</span>
                <ArrowRight className="eb-row-trail" aria-hidden="true" />
              </button>
              <button type="button" className="eb-join-row" onClick={() => open('local')}>
                <Users className="eb-row-lead" aria-hidden="true" />
                <span>Same Screen</span>
                <ArrowRight className="eb-row-trail" aria-hidden="true" />
              </button>
            </div>
            {resume && (
              <button type="button" className="eb-resume" onClick={() => void onJoinRoom(resume.code, resume.name)}>
                Resume room {resume.code} →
              </button>
            )}
          </div>
        </aside>
      </section>

      {/* 8 Draft Formats — Uniform Duotone Vector Grid */}
      <section aria-labelledby="formats-heading">
        <div className="eb-sec-head">
          <h2 id="formats-heading">8 Draft Formats</h2>
          <span className="eb-sec-meta">Uniform rules · Pick a format in the lobby</span>
          <button
            type="button"
            className="eb-format-toggle"
            aria-expanded={formatsOpen}
            onClick={() => setFormatsOpen(v => !v)}
          >
            {formatsOpen ? 'Hide' : 'Show'} formats
          </button>
        </div>
        <div className={'eb-formats' + (formatsOpen ? ' is-open' : '')}>
          {FORMATS.map(f => (
            <button
              type="button"
              key={f.id}
              className={'eb-fmt' + (previewMode === f.id ? ' is-preview' : '')}
              onMouseEnter={() => setPreviewMode(f.id)}
              onFocus={() => setPreviewMode(f.id)}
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
      </section>

      {/* Daily Games */}
      <section id="daily-games" aria-labelledby="daily-heading">
        <div className="eb-sec-head">
          <h2 id="daily-heading">Daily Games <span className="eb-daily-num font-mono-num">/ #{number}</span></h2>
          <span className="eb-sec-meta">Fresh board every midnight ET</span>
        </div>

        <div className="eb-daily-grid">
          <article className="eb-daily-card eb-shotclock">
            <div className="eb-daily-copy">
              <h3 className="eb-display">Shotclock</h3>
              {shotDone ? (
                <>
                  <p className="eb-result">{shotRun?.totalPoints ?? shotStats.todayPoints ?? '—'} points · {shotStats.streak ?? 0} day streak</p>
                  <ResetClock key={today} />
                </>
              ) : (
                <>
                  <p>Name a player for each clue. Rarer answers score higher.</p>
                  <span className="eb-daily-sub font-mono-num">7 clues · 25s each</span>
                </>
              )}
              <div className="eb-daily-actions">
                <button type="button" className="eb-btn eb-btn-secondary" onClick={() => onOpenDeepCut(false)}>
                  {shotDone ? 'Today’s result' : 'Play Today'}
                </button>
                <button type="button" className="eb-link-quiet" onClick={() => choose('deep-cut-duel')}>
                  1v1 Duel
                </button>
              </div>
              {shotDone ? resultLinks('deep-cut', !!shotRun) : (
                <button type="button" className="eb-lb-link" onClick={() => onOpenRankings('deep-cut')}>
                  Leaderboard →
                </button>
              )}
            </div>
            <ShotclockScoreboard seconds={25} />
          </article>

          <article className="eb-daily-card eb-dynasty">
            <div className="eb-daily-copy eb-dynasty-copy">
              <h3 className="eb-display">$15 Dynasty</h3>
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
                <>
                  <p>Draft five under $15 and coach a Best-of-7 playoff run.</p>
                  <span className="eb-daily-sub font-mono-num">G/G/F/F/FLEX · 2-Act Run</span>
                </>
              )}
              <div className="eb-daily-actions">
                <button type="button" className="eb-btn eb-btn-secondary" onClick={() => onOpenDailyCap(false)}>
                  {dynastyDone ? 'Today’s result' : 'Build My Five'}
                </button>
                <button type="button" className="eb-link-quiet" onClick={() => onOpenDailyCap(true)}>
                  Free Play
                </button>
              </div>
              {dynastyDone ? resultLinks('dynasty', !!dynastyRun) : (
                <button type="button" className="eb-lb-link" onClick={() => onOpenRankings('dynasty')}>
                  Leaderboard →
                </button>
              )}
            </div>

            <button
              type="button"
              className="eb-dynasty-ticket"
              onClick={() => onOpenDailyCap(false)}
              aria-label={dynastyDone ? 'Open today’s $15 Dynasty result' : 'Open today’s $15 Dynasty board'}
            >
              <div className="eb-ticket-top">
                <span className="eb-ticket-eyebrow font-mono-num">
                  {dynastyDone ? `Today’s Run · #${number}` : `Today’s Board · #${number}`}
                </span>
                <span className={'eb-ticket-cap font-mono-num' + (dynastyDone && (dynastyRun?.rings || 0) > 0 ? ' is-ring' : '')}>
                  {dynastyDone && (dynastyRun?.rings || 0) > 0
                    ? `${dynastyRun!.rings} ${dynastyRun!.rings === 1 ? 'RING' : 'RINGS'}`
                    : `$${brief?.budget ?? 15} CAP`}
                </span>
              </div>

              <div className="eb-ticket-brief">
                <strong>
                  {dynastyDone
                    ? (brief?.board || 'Daily $15 Board')
                    : (brief?.rule && brief.rule !== 'Standard' ? brief.rule : 'Daily $15 Board')}
                </strong>
                <span className="font-mono-num">
                  {brief
                    ? (dynastyDone ? `${brief.rule} · Finals: ${brief.finals}` : `Finals: ${brief.finals}`)
                    : '4-round playoff bracket'}
                </span>
              </div>

              <div className="eb-ticket-ladder" aria-label="Playoff bracket progress">
                {(() => {
                  const baseCap = brief?.budget ?? 15;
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
                        ? (s.r === 4 ? 'Ring #1' : `$${baseCap + (s.r - 1)}`)
                        : '—';
                    return (
                      <span key={s.r} className={`eb-ladder-step is-${state}`}>
                        <span className="eb-ladder-lbl font-mono-num">
                          {s.label}
                          {s.r === 4 && <Trophy size={11} aria-hidden="true" />}
                        </span>
                        <small className="font-mono-num">{sub}</small>
                      </span>
                    );
                  });
                })()}
              </div>
            </button>
          </article>
        </div>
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
            <form onSubmit={e => { e.preventDefault(); void onJoinRoom(code, displayName); }}>
              <label className="nc-field">
                Room code
                <input
                  className="ledger-input font-mono-num"
                  value={code}
                  maxLength={6}
                  onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                />
              </label>
              {nameField}
              <button type="submit" disabled={code.length < 4 || busy} className="eb-btn eb-btn-primary w-full">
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
                    <strong>Ball Knower</strong>
                    <span>7-man rotation · $24 · hidden OVR · Peak/Washed · 240-min</span>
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
                  <p role="status">Looking for a {queueRuleset === 'ball-knower' ? 'Ball Knower' : 'Standard'} opponent…</p>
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
                    <button type="button" className="eb-btn eb-btn-primary" disabled={busy} onClick={() => launch(format, 'host')}>Host a Draft</button>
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
