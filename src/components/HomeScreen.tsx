import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { getDailyChallengeNumber } from '../../shared/dailyCalendar.js';
import { DraftMode, PublicPlayer } from '../types';
import { hasLocalStorage, local } from '../utils/browserStorage';
import { useEasternDate } from '../utils/useEasternDate';
import { PlayerCaricature } from './PlayerCaricature';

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
  error: string | null;
  busy: boolean;
  resume?: { code: string; name: string } | null;
}

type FeaturedPlayer = PublicPlayer & { position: string };

function completed(key: string, date: string, fallback = '') {
  try {
    return JSON.parse(local.getItem(key) || (fallback && local.getItem(fallback)) || '{}').lastPlayedDate === date;
  } catch {
    return false;
  }
}

export function HomeScreen({
  onCreateOnline, onCreateLocal, onJoinRoom, onFindMatch, onCancelMatch,
  quickMatchMode, presence, onOpenDeepCut, onOpenDailyCap, error, busy, resume,
}: HomeScreenProps) {
  const incoming = new URLSearchParams(window.location.search).get('room');
  const [code, setCode] = useState(() => incoming?.toUpperCase().slice(0, 6) || '');
  const [name, setName] = useState(() => local.getItem('cc_name') || '');
  const [intent, setIntent] = useState<'host' | 'join' | null>(incoming ? 'join' : null);
  const [queueMode, setQueueMode] = useState<'open-auction' | 'blind-clue'>('open-auction');
  const [featured, setFeatured] = useState<FeaturedPlayer[]>([]);
  const [storageAvailable] = useState(hasLocalStorage);
  const today = useEasternDate();
  const number = getDailyChallengeNumber(today);
  const dynastyDone = completed('hd_dynasty_v1', today, 'hd_gauntlet_v1');
  const shotclockDone = completed('hd_deepcut_v2', today);
  const displayName = name.trim() || 'Guest';
  const waiting = Math.max(0, (presence?.queue[queueMode] || 0) - Number(quickMatchMode === queueMode));

  useEffect(() => {
    const abort = new AbortController();
    fetch('/api/daily-feature', { signal: abort.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (data?.dateKey === today) setFeatured(data.players);
      })
      .catch(() => {});
    return () => abort.abort();
  }, [today]);

  const live = (
    <section className="home-live" aria-labelledby="join-draft">
      <h2 id="join-draft" className="font-display text-3xl font-bold leading-none">
        {incoming ? 'Your friend invited you' : 'Draft with friends'}
      </h2>
      <form onSubmit={e => {
        e.preventDefault();
        if (intent === 'join' || name.trim()) void onJoinRoom(code, displayName);
        else setIntent('join');
      }}>
        <label className="sr-only" htmlFor="room-code">Room code</label>
        <div className="flex gap-2">
          <input id="room-code" value={code} maxLength={6} placeholder="Room code" autoCapitalize="characters"
            onChange={e => setCode(e.target.value.replace(/[^a-z0-9]/gi, '').toUpperCase())}
            className="ledger-input min-w-0 flex-1 font-mono-num uppercase placeholder:normal-case placeholder:font-sans" />
          <button type="submit" disabled={busy || code.length < 4} className="ledger-button">Join</button>
        </div>
        {intent === 'join' && (
          <label className="mt-3 block text-sm">
            Your name
            <input className="ledger-input mt-1 w-full" maxLength={20} value={name} placeholder="Guest"
              onChange={e => { setName(e.target.value); local.setItem('cc_name', e.target.value); }} />
          </label>
        )}
      </form>
      <div className="flex flex-wrap gap-x-4">
        <button type="button" onClick={() => setIntent(intent === 'host' ? null : 'host')}
          aria-expanded={intent === 'host'} className="ledger-link">Host a draft</button>
        <button type="button" disabled={busy} onClick={() => void onCreateOnline(displayName, 'open-auction', true)}
          className="ledger-link">Play against CPU</button>
      </div>
      {intent === 'host' && (
        <form onSubmit={e => { e.preventDefault(); void onCreateOnline(displayName, 'open-auction'); }} className="space-y-3">
          <label className="block text-sm">
            Your name
            <input className="ledger-input mt-1 w-full" maxLength={20} value={name} placeholder="Guest"
              onChange={e => { setName(e.target.value); local.setItem('cc_name', e.target.value); }} />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className="ledger-button">Create room</button>
            <button type="button" disabled={busy} className="ledger-button"
              onClick={() => void onCreateLocal(displayName, 'open-auction')}>Play on one screen</button>
          </div>
        </form>
      )}
      {resume && resume.code !== code && <button type="button" className="ledger-link"
        onClick={() => void onJoinRoom(resume.code, resume.name)}>Resume room {resume.code}</button>}
      {error && <p role="alert" className="text-sm text-[#991B1B]">{error}</p>}
      <div className="home-queue">
        <label className="flex items-center gap-2">
          <span className="sr-only">Quick match format</span>
          <select className="ledger-input" value={queueMode} onChange={event => {
            const next = event.target.value === 'blind-clue' ? 'blind-clue' : 'open-auction';
            setQueueMode(next);
            if (quickMatchMode) onFindMatch(displayName, next);
          }}>
            <option value="open-auction">Open Auction</option>
            <option value="blind-clue">Blind Auction</option>
          </select>
        </label>
        {quickMatchMode
          ? <button type="button" onClick={onCancelMatch} className="ledger-link">Cancel search</button>
          : <button type="button" onClick={() => onFindMatch(displayName, queueMode)} className="ledger-link">Find a match</button>}
        <span className="basis-full" role="status">
          {quickMatchMode ? 'Waiting for an opponent' : presence && `${waiting} ${waiting === 1 ? 'opponent' : 'opponents'} waiting`}
        </span>
      </div>
    </section>
  );

  return (
    <main className="home-ledger">
      <div className={incoming ? 'home-layout has-invitation' : 'home-layout'}>
        {incoming && live}
        <section className="home-feature" aria-labelledby="home-feature-title">
          <p className="ledger-eyebrow">$15 Dynasty · #{number}</p>
          <h1 id="home-feature-title" className="font-display font-bold">Who gets your first $5?</h1>
          <p className="home-intro">Five starters, $15. Win the series and earn another dollar for your lineup.</p>
          {featured.length > 0 && !dynastyDone && (
            <ul className="home-player-strip" aria-label="Five-dollar picks on today’s board">
              {featured.map(player => (
                <li key={player.id}>
                  <button type="button" aria-label={`Pick ${player.name} for $5`} onClick={() => onOpenDailyCap(false, player.id)}>
                    <PlayerCaricature player={player} size="md" />
                    <span className="font-mono-num">{player.position} · $5</span>
                    <strong>{player.name}</strong>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="home-feature-actions">
            <button type="button" className="ledger-button ledger-primary" onClick={() => onOpenDailyCap(dynastyDone)}>
              {dynastyDone ? 'Try a random five' : 'Pick my five'} <ArrowRight size={17} aria-hidden="true" />
            </button>
            {dynastyDone && <button type="button" className="ledger-link" onClick={() => onOpenDailyCap()}>Today’s result</button>}
            <button type="button" className="home-quick-shotclock ledger-link" onClick={() => onOpenDeepCut(shotclockDone)}>
              {shotclockDone ? 'Shotclock Endless' : 'Play Shotclock'}
            </button>
          </div>
        </section>
        {!incoming && live}
        <section className="home-shotclock" aria-labelledby="home-shotclock-title">
          <div>
            <p className="ledger-eyebrow">Daily · #{number}</p>
            <h2 id="home-shotclock-title" className="font-display font-bold">Shotclock</h2>
            <p>Seven NBA prompts, 25 seconds each. The rarer the answer, the higher the score.</p>
          </div>
          <div className="flex flex-wrap gap-x-4">
            <button type="button" className="home-shotclock-desktop ledger-button" onClick={() => onOpenDeepCut(shotclockDone)}>
              {shotclockDone ? 'Play Endless' : 'Play Shotclock'} <ArrowRight size={16} aria-hidden="true" />
            </button>
            {shotclockDone && <button type="button" className="ledger-link" onClick={() => onOpenDeepCut()}>Today’s result</button>}
          </div>
        </section>
      </div>
      {!storageAvailable && <p role="status" className="mt-4 text-sm">Browser storage is unavailable. Progress may be lost when you reload.</p>}
    </main>
  );
}
