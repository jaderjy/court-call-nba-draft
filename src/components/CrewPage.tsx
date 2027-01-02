import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy } from 'lucide-react';
import { MODE_META, type DraftMode, type LeagueStandingEntry } from '../types';
import { local } from '../utils/browserStorage';
import { getOrCreateClientId } from '../utils/challengeLink';
import { getMyCrew, setMyCrew, type CrewDaily, type FrontOffice } from '../utils/crew';
import { copyText } from '../utils/copyText';
import { CONTAINER } from '../utils/layout';

const DRAFT_MODES = (Object.keys(MODE_META) as DraftMode[]).filter((mode) => mode !== 'deep-cut-duel');

type Loaded<T> = T | 'loading' | 'failed';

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
  const [standings, setStandings] = useState<Loaded<LeagueStandingEntry[]>>('loading');
  const [daily, setDaily] = useState<Loaded<{ final24: CrewDaily; dynasty: CrewDaily }>>('loading');
  const [office, setOffice] = useState<Loaded<FrontOffice>>('loading');
  const [name, setName] = useState(() => local.getItem('cc_name') || '');
  const [mode, setMode] = useState<DraftMode>('open-auction');
  const [myCrew, setMyCrewState] = useState(getMyCrew);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = <T,>(path: string, set: (value: Loaded<T>) => void, pick = (json: any): T => json) => {
      set('loading');
      getJson(`/api/league/${code}${path}`).then((json) => { if (!cancelled) set(pick(json)); }, () => { if (!cancelled) set('failed'); });
    };
    const viewer = new URLSearchParams({ clientId: getOrCreateClientId() });
    load<LeagueStandingEntry[]>('', setStandings, (json) => json.standings);
    load<FrontOffice>(`/front-office?${viewer}`, setOffice);
    load<{ final24: CrewDaily; dynasty: CrewDaily }>(`/daily?${viewer}`, setDaily);
    return () => { cancelled = true; };
  }, [code]);

  const loadedOffice = office === 'loading' || office === 'failed' ? null : office;
  const cup = loadedOffice?.cup;
  const rivals = loadedOffice?.rivals || [];

  const copyLink = async () => {
    if (await copyText(`${window.location.origin}/league/${code}`)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const dailyCard = (title: string, mode: 'final24' | 'dynasty', path: string, scoreText: (score: number, game: CrewDaily) => string) => {
    const game = daily === 'loading' || daily === 'failed' ? null : daily[mode];
    const message = daily === 'loading' ? 'Loading scores…'
      : !game ? 'Scores are unavailable right now.'
        : game.played === 0 ? 'No crew scores yet today.'
          : !game.finished ? `${game.played} in this crew ${game.played === 1 ? 'has' : 'have'} played. Finish today’s game to see scores.`
            : null;
    return (
      <section className="hd-gm-card">
        <h2 className="eb-display text-2xl text-[var(--text-primary)]">{title} today</h2>
        {message || !game ? <p className="mt-2 text-sm text-[var(--text-secondary)]">{message}</p> : (
          <ol className="mt-3 space-y-1.5">
            {game.rows.slice(0, 8).map((row, idx) => (
              <li key={`${row.rank}-${idx}-${row.name}`} className="flex items-center justify-between gap-3 text-sm text-[var(--text-primary)]">
                <span className="truncate">{row.rank}. {row.name}{row.isYou ? ' (you)' : ''}</span>
                <span className="font-mono-num shrink-0">{scoreText(row.score, game)}</span>
              </li>
            ))}
          </ol>
        )}
        {!game?.finished && (
          <button type="button" className="ledger-link mt-2 min-h-11" onClick={() => onNavigatePath(path)}>Play {title}</button>
        )}
      </section>
    );
  };
  const shortDate = (dateKey: string) => new Date(`${dateKey}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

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
          <p className="mt-4 text-sm text-[var(--text-secondary)]">This is your crew. Your daily scores post here when you finish.</p>
        ) : (
          <button type="button" className="ledger-link mt-3 min-h-11" onClick={() => {
            setMyCrew(code);
            setMyCrewState(code);
          }}>
            {myCrew ? `Make this my crew instead of ${myCrew}` : 'Make this my crew'}
          </button>
        )}
      </section>

      <section className="hd-gm-card">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 className="eb-display text-2xl text-[var(--text-primary)]">Weekly Front Office Cup</h2>
          {cup && <p className="text-xs text-[var(--text-secondary)]">{shortDate(cup.weekStart)} – {shortDate(cup.weekEnd)}</p>}
        </div>
        <p className="mt-1 max-w-2xl text-sm text-[var(--text-secondary)]">
          Each daily game and crew draft pays 10 points for first, 7 for second, 5 for third and 3 for finishing. Your best five Final 24s, three Dynasties and three crew drafts count. Drafts need at least two crew members. Dailies are added the next morning.
        </p>
        {!cup || cup.rows.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--text-secondary)]">
            {office === 'loading' ? 'Loading the cup…' : !cup ? 'The cup is unavailable right now.' : 'No points yet this week.'}
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm text-[var(--text-primary)]">
              <thead className="text-xs text-[var(--text-secondary)]">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-medium">GM</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Final 24</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Dynasty</th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">Drafts</th>
                  <th scope="col" className="py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody>
                {cup.rows.map((row, index) => (
                  <tr key={index} className="border-t border-[var(--border-subtle)]">
                    <td className="py-2.5 pr-3 font-semibold">{row.rank}. {row.name}{row.isYou ? ' (you)' : ''}</td>
                    <td className="font-mono-num py-2.5 pr-3 text-right">{row.final24}</td>
                    <td className="font-mono-num py-2.5 pr-3 text-right">{row.dynasty}</td>
                    <td className="font-mono-num py-2.5 pr-3 text-right">{row.drafts}</td>
                    <td className="font-mono-num py-2.5 text-right font-semibold">{row.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {cup && cup.lastWinners.length > 0 && (
          <p className="mt-3 text-sm text-[var(--text-secondary)]">Last week: {cup.lastWinners.join(', ')}</p>
        )}
      </section>

      {rivals.length > 0 && (
        <section className="hd-gm-card">
          <h2 className="eb-display text-2xl text-[var(--text-primary)]">Head to head</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Who finished higher in every daily and crew draft both people played.</p>
          <ul className="mt-2 divide-y divide-[var(--border-subtle)] text-sm text-[var(--text-primary)]">
            {rivals.map((pair, index) => (
              <li key={index} className="flex items-center justify-between gap-3 py-2.5">
                <span className="min-w-0 truncate">{pair.isYou ? 'You' : pair.name} vs {pair.rival}</span>
                <span className="font-mono-num shrink-0">{pair.wins}–{pair.losses}{pair.ties > 0 ? `–${pair.ties}` : ''}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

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
        {dailyCard('Final 24', 'final24', '/final-24', (score, game) =>
          game.scoringVersion === 'f24-draft-v1' ? String(Math.round(score)) : score.toFixed(1))}
        {dailyCard('$15 Dynasty', 'dynasty', '/15-dollar-dynasty', (score) => `${score} ${score === 1 ? 'ring' : 'rings'}`)}
      </div>
    </main>
  );
}
