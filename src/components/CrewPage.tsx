import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy } from 'lucide-react';
import { getTodayDateKey } from '../../shared/dailyCalendar.js';
import { MODE_META, type DraftMode, type LeagueStandingEntry } from '../types';
import { local } from '../utils/browserStorage';
import { getOrCreateClientId } from '../utils/challengeLink';
import { copyText } from '../utils/copyText';
import { CONTAINER } from '../utils/layout';

const GROUP_STORAGE_KEY = 'hd_group_code'; // shared with the Friends tab on daily standings
const DRAFT_MODES = (Object.keys(MODE_META) as DraftMode[]).filter((mode) => mode !== 'deep-cut-duel');

interface DailyRow {
  rank: number;
  name: string;
  score: number;
  isYou?: boolean;
}
type Loaded<T> = T[] | 'loading' | 'failed';

async function getJson(url: string) {
  const res = await fetch(url, { credentials: 'same-origin' });
  const json = await res.json();
  if (!res.ok || !json.ok) throw new Error(json.error || 'Unavailable');
  return json;
}

export function CrewPage({ code, busy, startError, onStartDraft, onNavigatePath, onBackHome }: {
  code: string;
  busy: boolean;
  startError: string | null;
  onStartDraft: (name: string, mode: DraftMode, leagueCode: string) => void;
  onNavigatePath: (path: string) => void;
  onBackHome: () => void;
}) {
  const [standings, setStandings] = useState<Loaded<LeagueStandingEntry>>('loading');
  const [final24, setFinal24] = useState<Loaded<DailyRow>>('loading');
  const [dynasty, setDynasty] = useState<Loaded<DailyRow>>('loading');
  const [name, setName] = useState(() => local.getItem('cc_name') || '');
  const [mode, setMode] = useState<DraftMode>('open-auction');
  const [myCrew, setMyCrew] = useState(() => local.getItem(GROUP_STORAGE_KEY) || '');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = <T,>(url: string, key: string, set: (value: Loaded<T>) => void) => {
      set('loading');
      getJson(url).then((json) => { if (!cancelled) set(json[key]); }, () => { if (!cancelled) set('failed'); });
    };
    const daily = new URLSearchParams({ dateKey: getTodayDateKey(), group: code, clientId: getOrCreateClientId() });
    load<LeagueStandingEntry>(`/api/league/${code}`, 'standings', setStandings);
    load<DailyRow>(`/api/leaderboard/final24?${daily}`, 'top', setFinal24);
    load<DailyRow>(`/api/leaderboard/dynasty?${daily}`, 'top', setDynasty);
    return () => { cancelled = true; };
  }, [code]);

  const copyLink = async () => {
    if (await copyText(`${window.location.origin}/league/${code}`)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const dailyCard = (title: string, rows: Loaded<DailyRow>, path: string, scoreText: (score: number) => string) => (
    <section className="hd-gm-card">
      <h2 className="eb-display text-2xl text-[var(--text-primary)]">{title} today</h2>
      {rows === 'loading' || rows === 'failed' || rows.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          {rows === 'loading' ? 'Loading scores…' : rows === 'failed' ? 'Scores are unavailable right now.' : 'No crew scores yet today.'}
        </p>
      ) : (
        <ol className="mt-3 space-y-1.5">
          {rows.slice(0, 8).map((row) => (
            <li key={row.rank} className="flex items-center justify-between gap-3 text-sm text-[var(--text-primary)]">
              <span className="truncate">{row.rank}. {row.name}{row.isYou ? ' (you)' : ''}</span>
              <span className="font-mono-num shrink-0">{scoreText(row.score)}</span>
            </li>
          ))}
        </ol>
      )}
      <button type="button" className="ledger-link mt-2 min-h-11" onClick={() => onNavigatePath(path)}>Play {title}</button>
    </section>
  );

  return (
    <main className={`${CONTAINER} max-w-[920px] space-y-5 py-8 pb-20 sm:py-10`}>
      <button type="button" onClick={onBackHome} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]">
        <ArrowLeft className="h-4 w-4" /> Back to HoopDuel
      </button>

      <section className="hd-gm-hero">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="hd-gm-mode-label">Friend crew</p>
            <h1 className="eb-display mt-1 text-4xl leading-[1.04] text-[var(--text-primary)] sm:text-5xl">{code}</h1>
          </div>
          <button type="button" onClick={() => void copyLink()} className="eb-btn eb-btn-secondary hd-tactile-btn inline-flex min-h-11 items-center gap-1.5 text-xs">
            {copied ? <Check className="h-3.5 w-3.5 text-[var(--accent-success)]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Link copied' : 'Copy crew link'}
          </button>
        </div>
        <p className="mt-3 max-w-2xl text-sm text-[var(--text-secondary)]">
          Drafts started here count toward the crew standings. Anyone with this link can see the crew and play in it.
        </p>
        <form
          className="mt-5 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const cleanName = name.replace(/\s+/g, ' ').trim().slice(0, 20);
            local.setItem('cc_name', cleanName);
            onStartDraft(cleanName || 'Hooper', mode, code);
          }}
        >
          <label className="text-xs font-medium text-[var(--text-secondary)]">
            Your name
            <input type="text" maxLength={20} value={name} onChange={(event) => setName(event.target.value)} placeholder="Hooper"
              className="hd-input mt-1 block min-h-11 w-52 px-3 text-sm" />
          </label>
          <label className="text-xs font-medium text-[var(--text-secondary)]">
            Format
            <select value={mode} onChange={(event) => setMode(event.target.value as DraftMode)} className="hd-input mt-1 block min-h-11 w-52 px-3 text-sm">
              {DRAFT_MODES.map((key) => <option key={key} value={key}>{MODE_META[key].title}</option>)}
            </select>
          </label>
          <button type="submit" disabled={busy} className="eb-btn eb-btn-primary hd-tactile-btn min-h-11 px-6 text-sm font-bold">
            {busy ? 'Opening room…' : 'Start a crew draft'}
          </button>
        </form>
        {startError && <p role="alert" className="mt-3 text-sm text-[var(--accent-led-red)]">{startError}</p>}
        {myCrew === code ? (
          <p className="mt-4 text-sm text-[var(--text-secondary)]">This is your crew. Post daily scores to it from the Friends tab on the standings.</p>
        ) : (
          <button type="button" className="ledger-link mt-3 min-h-11" onClick={() => {
            local.setItem(GROUP_STORAGE_KEY, code);
            setMyCrew(code);
          }}>
            {myCrew ? `Make this my crew instead of ${myCrew}` : 'Make this my crew'}
          </button>
        )}
      </section>

      <section className="hd-gm-card">
        <h2 className="eb-display text-2xl text-[var(--text-primary)]">Draft standings</h2>
        {standings === 'loading' || standings === 'failed' || standings.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--text-secondary)]">
            {standings === 'loading' ? 'Loading standings…' : standings === 'failed' ? 'Standings are unavailable right now.' : 'No crew drafts yet. Start the first one above.'}
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm text-[var(--text-primary)]">
              <thead className="text-xs text-[var(--text-secondary)]">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-medium">GM</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Titles</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Drafts</th>
                  <th scope="col" className="py-2 text-right font-medium">Best OVR</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((row, index) => (
                  <tr key={index} className="border-t border-[var(--border-subtle)]">
                    <td className="py-2.5 pr-3 font-semibold">{row.name}</td>
                    <td className="font-mono-num py-2.5 pr-3 text-right">{row.titles}</td>
                    <td className="font-mono-num py-2.5 pr-3 text-right">{row.draftsPlayed}</td>
                    <td className="font-mono-num py-2.5 text-right">{row.bestOvr.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid items-start gap-5 md:grid-cols-2">
        {dailyCard('Final 24', final24, '/final-24', (score) => score.toFixed(1))}
        {dailyCard('$15 Dynasty', dynasty, '/15-dollar-dynasty', (score) => `${score} ${score === 1 ? 'ring' : 'rings'}`)}
      </div>
    </main>
  );
}
