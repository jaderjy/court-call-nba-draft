import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { getDailyChallengeNumber, getTodayDateKey } from '../../shared/dailyCalendar.js';
import { DraftMode, MODE_META, PublicPlayer } from '../types';
import { hasLocalStorage, local } from '../utils/browserStorage';
import { useEasternDate } from '../utils/useEasternDate';
import { buildChallengeUrl } from '../utils/challengeLink';
import { copyText } from '../utils/copyText';

export interface PresenceInfo {
  online: number;
  inRooms: number;
  queue: { 'open-auction': number; 'blind-clue': number };
}

interface HomeScreenProps {
  onCreateOnline: (name: string, mode?: DraftMode, cpu?: boolean) => Promise<void>;
  onCreateLocal: (name: string, mode?: DraftMode) => Promise<void>;
  onJoinRoom: (code: string, name: string) => Promise<void>;
  onFindMatch: (name: string, mode: 'open-auction' | 'blind-clue') => void;
  onCancelMatch: () => void;
  quickMatchMode: 'open-auction' | 'blind-clue' | null;
  presence?: PresenceInfo | null;
  onOpenDeepCut: (endless?: boolean) => void;
  onOpenDailyCap: (random?: boolean, pick?: string) => void;
  onOpenRankings: (mode: 'deep-cut' | 'dynasty') => void;
  error: string | null;
  busy: boolean;
  resume?: { code: string; name: string } | null;
}

type FeaturedPlayer = PublicPlayer & { position: string; cost: number; portrait: string };
const FORMATS: { id: DraftMode; title: string; art: string; example: string; setup: string }[] = [
  { id: 'open-auction', title: 'Open Auction', art: 'open-auction', example: 'Curry comes up. Raise the bid, pass, or save your cash for the next lot.', setup: 'Budget, roster size, player pool and bidding clock.' },
  { id: 'blind-clue', title: 'Blind Auction', art: 'blind-auction', example: 'A four-time MVP with a famous chalk toss: decide how much to bid before the identity is revealed.', setup: 'Reveal timing, budget, clues and player pool.' },
  { id: 'mystery-stats', title: 'Mystery Stats', art: 'mystery-stats', example: 'A player averages 30.1 points with six rings. Bid using the numbers, not the name.', setup: 'Budget, roster size, player pool and clock.' },
  { id: 'sealed-bid', title: 'Sealed Bid', art: 'sealed-bid', example: 'Bid $6 in secret. A rival bids $5; the player is yours.', setup: 'Budget, roster size, player pool and clock.' },
  { id: 'team-auction', title: 'Team Spin', art: 'team-spin', example: 'The wheel lands on Chicago. Win the auction to pick an eligible player from that franchise.', setup: 'Team pool, budget, roster and bidding clock.' },
  { id: 'draft-class-auction', title: 'Draft Class', art: 'draft-class', example: 'The wheel lands on 2003. Win the pick and choose from the available class.', setup: 'Player pool, budget, roster and bidding clock.' },
  { id: 'salary-cap', title: 'Salary Cap', art: 'salary-cap', example: 'Spend $5 on a star and balance the rest of your squad with cheaper players.', setup: 'Cap, roster size and exclusive selection rules.' },
  { id: 'random-team-snake', title: 'Snake Draft', art: 'snake-draft', example: 'Spin a franchise, pick a player, then wait for the order to reverse.', setup: 'Roster size, team pool and turn clock.' },
];

function readLocal<T>(key: string, fallback: T): T {
  try { return JSON.parse(local.getItem(key) || 'null') ?? fallback; } catch { return fallback; }
}
type ShotRun = { totalPoints: number; hits: number; totalMultiplier: number; results?: { valid: boolean; points: number }[] };
type DynastyRun = { rings: number; roundResults: { userWins?: number; bossWins?: number }[] };
type DailyStats = { streak?: number; lastPlayedDate?: string; todayPoints?: number; todayHits?: number };
const ASSET = '/night-court/';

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
  return <span className="nc-reset">Next game in <strong className="font-mono-num">{clock}</strong> · midnight ET</span>;
}
function NightDialog({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); return () => ref.current?.close(); }, []);
  return <dialog ref={ref} className="nc-dialog" aria-label={title} onCancel={e => { e.preventDefault(); close(); }}
    onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <div className="nc-dialog-content">
      <div className="nc-dialog-head"><h2 className="nc-display">{title}</h2><button className="nc-icon" type="button" onClick={close} aria-label="Close"><X size={24}/></button></div>
      {children}
    </div>
  </dialog>;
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
  const [queueMode, setQueueMode] = useState<'open-auction' | 'blind-clue'>('open-auction');
  const [featured, setFeatured] = useState<FeaturedPlayer[]>([]);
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
  const waiting = (mode: 'open-auction' | 'blind-clue') => Math.max(0, (presence?.queue[mode] || 0) - Number(quickMatchMode === mode));
  const selected = FORMATS.find(item => item.id === format);
  useEffect(() => {
    setFeatured([]);
    const abort = new AbortController();
    fetch('/api/daily-feature', { signal: abort.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (data?.dateKey === today && Array.isArray(data.players)) setFeatured(data.players); })
      .catch(() => {});
    return () => abort.abort();
  }, [today]);

  function choose(mode: DraftMode) { setFormat(mode); setDialog('format'); }
  function open(intent: 'host' | 'cpu' | 'local') { setFormat('open-auction'); setDialog(intent); }
  const nameField = <label className="nc-field">Your name<input className="ledger-input w-full" maxLength={20} value={name} placeholder="Guest" autoComplete="nickname" onChange={e => { setName(e.target.value); local.setItem('cc_name', e.target.value); }}/></label>;
  const formatsSelect = <label className="nc-field">Draft format<select className="ledger-input w-full" value={format} onChange={e => setFormat(e.target.value as DraftMode)}>{FORMATS.map(f => <option key={f.id} value={f.id}>{f.title}</option>)}</select></label>;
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
    if (await copyText(challenge ? url : result + '\n' + url)) { setCopied(mode + (challenge ? '-challenge' : '-share')); window.setTimeout(() => setCopied(''), 2200); }
  };
  const resultLinks = (mode: 'deep-cut' | 'dynasty', available: boolean) => <div className="nc-result-links">
    {available && <><button onClick={() => void copyResult(mode, false)}>{copied === mode + '-share' ? 'Copied' : 'Share result'}</button><button onClick={() => void copyResult(mode, true)}>{copied === mode + '-challenge' ? 'Copied' : 'Challenge a friend'}</button></>}
    <button onClick={() => onOpenRankings(mode)}>Leaderboard</button>
  </div>;

  return <main className="night-home">
    <section className="nc-draft" aria-labelledby="draft-heading">
      <div className="nc-hero">
        <div className="nc-hero-copy">
          <h1 className="nc-display" id="draft-heading">NBA Draft</h1>
          <p>Draft your team. Take on friends<br className="nc-desktop-break"/> or the CPU.</p>
          <div className="nc-hero-actions">
            <button className="nc-button nc-orange" onClick={() => open('host')}>Host a draft</button>
            <button className="nc-button nc-mint" onClick={() => setDialog('quick')}>Quick 1v1</button>
          </div>
        </div>
        <div className="nc-stage-art" aria-hidden="true"><picture><source media="(max-width: 767px)" srcSet={ASSET + 'draft-stage-mobile.jpg'}/><img src={ASSET + 'draft-stage.jpg'} alt="" fetchPriority="high"/></picture></div>
        <aside className="nc-join" aria-label="Join a draft">
          <h2 className="nc-display">Join a room</h2>
          <form className="nc-join-form" onSubmit={e => { e.preventDefault(); setDialog('join'); }}>
            <label className="sr-only" htmlFor="room-code">Room code</label>
            <input id="room-code" className="ledger-input min-w-0" value={code} maxLength={6} placeholder="ROOM CODE" autoCapitalize="characters" onChange={e => setCode(e.target.value.replace(/[^A-Z0-9]/gi,'').toUpperCase())}/>
            <button type="submit" className="nc-button nc-cream" disabled={code.length < 4 || busy}>Join</button>
          </form>
          <button className="nc-join-action nc-display" onClick={() => open('cpu')}>Play vs CPU</button>
          <button className="nc-join-action nc-display" onClick={() => open('local')}>Same screen</button>
          {resume && <button className="nc-resume" onClick={() => void onJoinRoom(resume.code, resume.name)}>Resume room {resume.code}</button>}
        </aside>
      </div>
      <div className="nc-section-heading"><h2 className="nc-display">8 Draft Formats</h2><span/><button className="nc-format-toggle" aria-expanded={formatsOpen} onClick={() => setFormatsOpen(v => !v)}>{formatsOpen ? 'Hide' : 'Show'} formats</button></div>
      <div className={'nc-format-grid' + (formatsOpen ? ' is-open' : '')}>
        {FORMATS.map(f => <button key={f.id} className="nc-format" onClick={() => choose(f.id)}><img src={ASSET + f.art + '.jpg'} alt="" loading="eager"/><span className="nc-display">{f.title}</span></button>)}
      </div>
    </section>
    <div className="nc-section-heading nc-daily-divider"><h2 className="nc-display">Daily games <span className="nc-daily-number">/ &nbsp;#{number}</span></h2><span/></div>
    <div className="nc-daily-grid">
      <section className="nc-daily-card nc-shotclock">
        <div className="nc-daily-copy"><h2 className="nc-display">Shotclock</h2>
          {shotDone ? <><p className="nc-result">{shotRun?.totalPoints ?? shotStats.todayPoints ?? '—'} points · {shotStats.streak ?? 0} day streak</p><ResetClock key={today}/></> : <><p>Name a player for each clue.<br/>Rarer answers score more.</p><p className="nc-meta">7 clues · 25 seconds each</p></>}
          <div className="nc-daily-actions"><button className="nc-button nc-mint" onClick={() => onOpenDeepCut(false)}>{shotDone ? 'Today’s result' : 'Play today'}</button><button className="nc-inline nc-duel-link" onClick={() => choose('deep-cut-duel')}>1v1 Duel</button></div>
          {shotDone ? resultLinks('deep-cut', !!shotRun) : <button className="nc-inline nc-leaderboard" onClick={() => onOpenRankings('deep-cut')}>Leaderboard <ArrowRight size={13}/></button>}
        </div>
        <div className="nc-clock-art" aria-hidden="true"><img src={ASSET + 'shotclock.jpg'} alt=""/></div>
      </section>
      <section className="nc-daily-card nc-dynasty">
        <div className="nc-daily-copy"><h2 className="nc-display">$15 Dynasty</h2>
          {dynastyDone ? <><p className="nc-result">{dynastyRun ? dynastyRun.rings + ' rings · ' : ''}{dynastyStats.streak ?? 0} day streak</p><ResetClock key={today}/></> : <p>Pick five for $15. Win a series and get $1 for upgrades.</p>}
          <div className="nc-daily-actions"><button className="nc-button nc-mint" onClick={() => onOpenDailyCap(false)}>{dynastyDone ? 'Today’s result' : 'Build my five'}</button></div>
          {dynastyDone ? resultLinks('dynasty', !!dynastyRun) : <button className="nc-inline nc-leaderboard" onClick={() => onOpenRankings('dynasty')}>Leaderboard <ArrowRight size={13}/></button>}
        </div>
        {!dynastyDone && <div className="nc-players" aria-label="Illustrated players on today's board">
          {featured.length > 0 ? featured.map((p, i) => <button key={p.id} className={'nc-player nc-player-' + i} onClick={() => onOpenDailyCap(false, p.id)} aria-label={'Pick ' + p.name + ' for $' + p.cost}>
            <div className="nc-player-art"><img src={"/caricatures/" + p.portrait + ".jpg"} alt="" loading="eager"/></div><div className="nc-nameplate"><strong className="nc-display">{(() => { const parts = (p.name || '').trim().split(/\s+/); return parts.length > 1 && /^(Jr\.?|Sr\.?|II|III|IV)$/i.test(parts[parts.length - 1]) ? parts.slice(-2).join(' ') : parts[parts.length - 1] || p.name; })()}</strong><span>{p.position} · ${p.cost}</span></div>
          </button>) : <div className="nc-five-board" aria-label="Five positions to fill"><div className="nc-court-markings"/><span>PG</span><span>SG</span><span>SF</span><span>PF</span><span>C</span><strong className="nc-display">5 picks · $15</strong></div>}
        </div>}
      </section>
    </div>
    {error && !dialog && <p role="alert" className="nc-error">{error}</p>}
    {!storageAvailable && <p role="status">Browser storage is unavailable. Progress may be lost when you reload.</p>}
    {dialog && <NightDialog title={dialog === 'quick' ? 'Quick 1v1' : dialog === 'join' ? 'Join a room' : dialog === 'format' ? selected?.title || 'Shotclock Duel' : dialog === 'host' ? 'Host a draft' : dialog === 'cpu' ? 'Play vs CPU' : 'Same screen'} close={close}>
      {dialog === 'join' ? <form onSubmit={e => { e.preventDefault(); void onJoinRoom(code, displayName); }}>
        <label className="nc-field">Room code<input className="ledger-input" value={code} maxLength={6} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,''))}/></label>{nameField}
        <button type="submit" disabled={code.length < 4 || busy} className="nc-button nc-mint">Join room</button>
      </form> : dialog === 'quick' ? <>
        <p>Each player has $20 to draft five players. Your matchup is then simulated.</p>
        <div className="nc-match-options">{(['open-auction','blind-clue'] as const).map(mode => <button key={mode} className="nc-match-option" aria-pressed={queueMode === mode} disabled={!!quickMatchMode} onClick={() => setQueueMode(mode)}><strong>{mode === 'open-auction' ? 'Open Auction' : 'Blind Auction'}</strong><span>{mode === 'open-auction' ? 'Bid on visible players.' : 'Bid on clues before the reveal.'}</span><small>{presence ? waiting(mode) + ' compatible opponents waiting' : 'Checking queue…'}</small></button>)}</div>
        {nameField}
        {quickMatchMode ? <><p role="status">Waiting for an opponent…</p><button className="nc-button nc-cream" onClick={onCancelMatch}>Cancel search</button></> : <button className="nc-button nc-mint" disabled={!presence || busy} onClick={() => onFindMatch(displayName, queueMode)}>Find opponent</button>}
      </> : <>
        {dialog === 'format' && selected && <div className="nc-format-detail"><img src={ASSET + selected.art + '.jpg'} alt=""/><div><p>{MODE_META[format].desc}</p><p><strong>Example:</strong> {selected.example}</p><p>2–6 players · {selected.setup}</p></div></div>}
        {dialog === 'format' && !selected && <p>Race 2–6 players through seven clues. Rarer answers score more; the server controls the timer.</p>}
        {dialog !== 'format' && formatsSelect}{nameField}
        <div className="nc-dialog-actions">{dialog === 'format' ? <><button className="nc-button nc-orange" disabled={busy} onClick={() => launch(format, 'host')}>Host a room</button><button className="nc-button nc-mint" disabled={busy} onClick={() => launch(format, 'cpu')}>Play vs CPU</button><button className="nc-button nc-cream" disabled={busy} onClick={() => launch(format, 'local')}>Same screen</button></> : <button className="nc-button nc-orange" disabled={busy} onClick={() => launch(format, dialog)}>{busy ? 'Connecting…' : 'Continue to lobby'}</button>}</div>
      </>}
      {error && <p role="alert" className="nc-error">{error}</p>}
    </NightDialog>}
  </main>;
}
