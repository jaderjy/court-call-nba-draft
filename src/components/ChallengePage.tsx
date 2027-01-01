import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, Lock } from 'lucide-react';
import { MODE_META, POOL_LABELS } from '../types';
import { local } from '../utils/browserStorage';
import { getOrCreateClientId } from '../utils/challengeLink';
import { copyText } from '../utils/copyText';
import type { DraftChallengeView } from '../utils/draftChallenge';
import { CONTAINER } from '../utils/layout';
import { PlayerAvatar } from './PlayerCard';

export function ChallengePage({ challengeId, busy, startError, onStart, onBackHome }: {
  challengeId: string;
  busy: boolean;
  startError: string | null;
  onStart: (challengeId: string, name: string) => void;
  onBackHome: () => void;
}) {
  const [data, setData] = useState<DraftChallengeView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(() => local.getItem('cc_name') || '');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    fetch(`/api/challenge/${encodeURIComponent(challengeId)}?clientId=${encodeURIComponent(getOrCreateClientId())}`, { credentials: 'same-origin' })
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok) throw new Error(json?.error || 'This challenge is unavailable.');
        if (!cancelled) setData(json.challenge);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'This challenge is unavailable.');
      });
    return () => { cancelled = true; };
  }, [challengeId]);

  if (error) {
    return (
      <main className={`${CONTAINER} max-w-xl py-14`}>
        <div className="hd-gm-card space-y-4 text-center">
          <h1 className="eb-display text-3xl text-[var(--text-primary)]">Challenge unavailable</h1>
          <p className="text-sm text-[var(--text-secondary)]">{error}</p>
          <button type="button" onClick={onBackHome} className="eb-btn eb-btn-primary hd-tactile-btn">Back to HoopDuel</button>
        </div>
      </main>
    );
  }
  if (!data) {
    return (
      <main className={`${CONTAINER} py-12`}>
        <div className="hd-gm-card text-center text-sm text-[var(--text-secondary)]" role="status">Loading challenge…</div>
      </main>
    );
  }

  const { format, senderName, senderResult, myResult, tally } = data;
  const cpus = data.drafters - 1;
  const facts = [
    MODE_META[format.mode].title,
    `$${format.startingBudget} budget`,
    `${format.rosterSize} players`,
    POOL_LABELS[format.poolPreset].label,
    format.seriesLength === 1 ? 'One game' : `Best of ${format.seriesLength}`,
    ...(format.pureBallKnowledge ? ['Ratings hidden'] : []),
  ];
  const cleanName = name.replace(/\s+/g, ' ').trim().slice(0, 20);
  const copyLink = async () => {
    if (await copyText(window.location.href)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <main className={`${CONTAINER} max-w-[920px] space-y-5 py-8 pb-20 sm:py-10`}>
      <button type="button" onClick={onBackHome} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]">
        <ArrowLeft className="h-4 w-4" /> Back to HoopDuel
      </button>

      <section className="hd-gm-hero">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="hd-gm-mode-label">Draft challenge</p>
            <h1 className="eb-display mt-1 break-words text-4xl leading-[1.04] text-[var(--text-primary)] sm:text-5xl">
              {data.isSender ? 'Your draft challenge' : `Beat ${senderName}’s draft`}
            </h1>
          </div>
          <button type="button" onClick={() => void copyLink()} className="eb-btn eb-btn-secondary hd-tactile-btn inline-flex min-h-11 items-center gap-1.5 text-xs">
            {copied ? <Check className="h-3.5 w-3.5 text-[var(--accent-success)]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Link copied' : 'Copy link'}
          </button>
        </div>
        <p className="mt-3 max-w-2xl text-sm text-[var(--text-secondary)]">
          {data.isSender
            ? `Friends draft from your board against ${cpus === 1 ? 'a CPU' : `${cpus} CPUs`}, then their team plays yours. They see your picks after they play.`
            : `Draft from the same board ${senderName} had, against ${cpus === 1 ? 'a CPU' : `${cpus} CPUs`}. Then your team plays ${senderName}’s.`}
        </p>
        <ul className="mt-4 flex flex-wrap gap-2 text-xs text-[var(--text-primary)]">
          {facts.map((fact) => (
            <li key={fact} className="rounded-md border border-[var(--border-subtle)] bg-[var(--surface-input)] px-2.5 py-1.5">{fact}</li>
          ))}
        </ul>

        {myResult && (
          <p className="mt-5 text-base font-semibold text-[var(--text-primary)]">
            {myResult.won ? `You beat ${senderName}` : `${senderName} beat you`}{' '}
            <span className="font-mono-num">{Math.max(myResult.wins, myResult.losses)}–{Math.min(myResult.wins, myResult.losses)}</span>
            {myResult.attempts > 1 && <span className="font-normal text-[var(--text-secondary)]"> on your first of {myResult.attempts} tries</span>}
            {myResult.matchId && <>{' '}<a className="ledger-link ml-2" href={`/match/${myResult.matchId}`}>Open match page</a></>}
          </p>
        )}

        <form
          className="mt-5 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            local.setItem('cc_name', cleanName);
            onStart(data.id, cleanName || 'Hooper');
          }}
        >
          <label className="text-xs font-medium text-[var(--text-secondary)]">
            Your name
            <input
              type="text"
              maxLength={20}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Hooper"
              className="hd-input mt-1 block min-h-11 w-52 px-3 text-sm"
            />
          </label>
          <button type="submit" disabled={busy} className="eb-btn eb-btn-primary hd-tactile-btn min-h-11 px-6 text-sm font-bold">
            {busy ? 'Starting…' : myResult || data.isSender ? 'Play this board again' : 'Start draft'}
          </button>
          <p className="basis-full text-xs text-[var(--text-secondary)]">
            The clock starts right away.{data.isSender ? ' Your own runs stay off the results.' : ' Only your first try counts on the results.'}
          </p>
        </form>
        {startError && <p role="alert" className="mt-3 text-sm text-[var(--accent-led-red)]">{startError}</p>}
      </section>

      <div className="grid items-start gap-5 md:grid-cols-2">
        <section className="hd-gm-card">
          <h2 className="eb-display text-2xl text-[var(--text-primary)]">{data.isSender ? 'Your team' : `${senderName}’s team`}</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {senderResult.champion ? 'Won the original draft' : 'Lost the original draft'}
          </p>
          {data.squad ? (
            <ul className="mt-3 space-y-1.5">
              {data.squad.map((slot, index) => (
                <li key={index} className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-input)] px-2.5 py-1.5 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <PlayerAvatar player={slot.player} size="xs" />
                    <span className="truncate font-semibold text-[var(--text-primary)]">{slot.player.name}</span>
                  </span>
                  <span className="font-mono-num shrink-0 text-xs text-[var(--text-secondary)]">{slot.slotType} · ${slot.pricePaid}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 flex items-center gap-2 text-sm text-[var(--text-secondary)]">
              <Lock className="h-4 w-4 shrink-0" aria-hidden="true" /> Picks unlock after you play.
            </p>
          )}
        </section>

        <section className="hd-gm-card">
          <h2 className="eb-display text-2xl text-[var(--text-primary)]">Results</h2>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {tally.played === 0 ? 'Nobody has played this yet.' : `${tally.beaten} of ${tally.played} beat this draft`}
          </p>
          {data.results.length > 0 && (
            <ol className="mt-3 space-y-1.5">
              {data.results.map((row, index) => (
                <li key={index} className="flex items-center justify-between gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3 py-2 text-sm">
                  <span className="truncate font-semibold text-[var(--text-primary)]">{row.name}</span>
                  <span className="shrink-0 text-xs text-[var(--text-secondary)]">
                    {row.won ? 'Won' : 'Lost'} <span className="font-mono-num">{row.wins}–{row.losses}</span>
                    {row.matchId && <a className="ledger-link ml-3" href={`/match/${row.matchId}`} aria-label={`Match page for ${row.name}`}>Match page</a>}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </main>
  );
}
