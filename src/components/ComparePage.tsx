import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, Lock, Trophy } from 'lucide-react';
import type { JerseyConfig } from '../../shared/authValidation.js';
import { session } from '../utils/browserStorage';
import { copyText } from '../utils/copyText';
import { CONTAINER } from '../utils/layout';
import { PlayerAvatar } from './PlayerCard';

export const COMPARE_RETURN_KEY = 'hd_compare_return_v1';

interface CompareSender {
  displayName: string;
  handle: string | null;
  jerseyConfig: JerseyConfig;
  isPublic: boolean;
}

interface Final24Full {
  version?: string;
  score: number;
  beats?: number;
  winProb?: number;
  multiplierDisplay?: string;
  triesUsed: number;
  made?: boolean;
  clockLeft?: number;
  defenseName: string;
  challengeNumber: number;
  playId?: string;
  playName?: string;
  call?: string;
  callName?: string;
  shooterId?: string;
  shooterName?: string;
  five?: { id: string; name: string; position: string; height: string; season: string }[];
  lockedIds?: string[];
  formulaText?: string;
  takeaway?: string;
  lockedPair?: { id: string; name: string; pos: string; team: string; teamColor: string; secondaryColor: string; jersey: string }[];
  recalledPlayers?: { id: string; name: string; role: string; primaryStrength: string; underdogTier: number | null }[];
}

interface DynastyFull {
  rings: number;
  totalWins: number;
  totalLosses: number;
  round: number;
  stageLabel: string;
  houseRule: string;
  boardLayout: string;
  challengeNumber: number;
  signature: string;
  coachName: string | null;
  systemNames: string[];
  lineup: { id: string; name: string; seasonLabel: string; capCost: number | null; pos: string; team: string; teamColor: string; secondaryColor: string; jersey: string }[];
  roundResults: { round: number; stage: string; wins: number; losses: number; won: boolean }[];
}

interface CompareApiResponse {
  ok: boolean;
  token: string;
  mode: 'final24' | 'dynasty';
  dateKey: string;
  challengeNumber: number;
  unlocked: boolean;
  isSender: boolean;
  sender: CompareSender;
  senderSummary: Record<string, any>;
  senderFull?: Final24Full | DynastyFull | null;
  viewerFull?: Final24Full | DynastyFull | null;
  playPath: string;
}

function CompareJersey({ name, config }: { name: string; config?: JerseyConfig }) {
  const color = config?.color || '#D24B0C';
  const num = config?.number || (name || 'H').slice(0, 2).toUpperCase();
  return (
    <svg width="48" height="52" viewBox="0 0 64 70" aria-hidden="true" className="shrink-0">
      <path d="M15 5h10l7 9 7-9h10l7 15-6 6v39H14V26l-6-6 7-15Z" fill={color} stroke="rgba(255,244,228,0.28)" strokeWidth="2" />
      <text x="32" y="46" textAnchor="middle" fill="#FFFFFF" fontFamily="Barlow Condensed, sans-serif" fontWeight="700" fontSize={num.length > 2 ? '19' : '24'}>
        {num}
      </text>
    </svg>
  );
}

export function ComparePage({
  token,
  onBackHome,
  onNavigatePath,
}: {
  token: string;
  onBackHome: () => void;
  onNavigatePath: (path: string) => void;
}) {
  const [data, setData] = useState<CompareApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/compare/${encodeURIComponent(token)}`, { credentials: 'same-origin' })
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok) throw new Error(json?.error || 'Compare link not found.');
        if (!cancelled) setData(json);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Compare link unavailable.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [token]);

  const handleCopy = async () => {
    if (await copyText(window.location.href)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handlePlayToUnlock = () => {
    if (!data) return;
    try {
      session.setItem(
        COMPARE_RETURN_KEY,
        JSON.stringify({ token: data.token, mode: data.mode, dateKey: data.dateKey })
      );
    } catch {}
    onNavigatePath(data.playPath);
  };

  if (loading) {
    return (
      <main className={`${CONTAINER} py-12`}>
        <div className="hd-gm-card text-center font-mono-num text-xs text-[var(--text-secondary)]">
          Loading comparison…
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className={`${CONTAINER} max-w-xl py-14`}>
        <div className="hd-gm-card space-y-4 text-center">
          <h1 className="eb-display text-3xl text-[var(--text-primary)]">Compare Link Unavailable</h1>
          <p className="text-sm text-[var(--text-secondary)]">{error || 'This link may have expired or been removed.'}</p>
          <button type="button" onClick={onBackHome} className="eb-btn eb-btn-primary hd-tactile-btn inline-flex items-center gap-2">
            <ArrowLeft className="h-4 w-4" /> Back to HoopDuel
          </button>
        </div>
      </main>
    );
  }

  const isDynasty = data.mode === 'dynasty';
  const isDraftF24 = data.mode === 'final24' && (data.senderSummary?.version === 'f24-draft-v1' || (data.senderFull as Final24Full | null)?.version === 'f24-draft-v1');
  const modeLabel = isDynasty ? `$15 Dynasty #${data.challengeNumber}` : `Final 24 #${data.challengeNumber}`;
  const senderDisplay = data.sender.handle ? `@${data.sender.handle}` : data.sender.displayName;

  return (
    <main className={`${CONTAINER} hd-compare-page max-w-[920px] py-8 pb-20 sm:py-10`}>
      <button
        type="button"
        onClick={onBackHome}
        className="mb-5 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to HoopDuel
      </button>

      <section className="hd-gm-hero">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <CompareJersey name={data.sender.displayName} config={data.sender.jerseyConfig} />
            <div>
              <div className="font-mono-num text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-gold)]">
                {modeLabel} · {data.unlocked ? 'Side-by-Side' : 'Spoiler-Free'}
              </div>
              <h1 className="eb-display mt-0.5 text-3xl leading-[1.04] text-[var(--text-primary)] sm:text-4xl">
                {senderDisplay}
              </h1>
              <div className="mt-1 font-mono-num text-xs text-[var(--text-secondary)]">
                {isDynasty
                  ? `${data.senderSummary.rings ?? 0} ${(data.senderSummary.rings ?? 0) === 1 ? 'Ring' : 'Rings'} · ${data.senderSummary.totalWins ?? 0}–${data.senderSummary.totalLosses ?? 0}`
                  : isDraftF24
                    ? `${Math.round(Number(data.senderSummary.score || 0))} · better than ${data.senderSummary.beats ?? 0}% of plays · ${data.senderSummary.triesUsed === 1 ? '1 try' : `${data.senderSummary.triesUsed ?? 1} tries`}`
                    : `${Number(data.senderSummary.score || 0).toFixed(1)} pts · ${data.senderSummary.winProb ?? 0}% win chance${data.senderSummary.scenarioLabel ? ` (${data.senderSummary.scenarioLabel})` : ''} · ${data.senderSummary.multiplierDisplay || '1.00'}×`}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="eb-btn eb-btn-secondary hd-tactile-btn inline-flex items-center gap-1.5 text-xs"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[var(--accent-success)]" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Link copied' : 'Copy Compare Link'}
          </button>
        </div>
      </section>

      {!data.unlocked ? (
        <section className="hd-compare-lock-card">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#E5B54F]/40 bg-[#E5B54F]/10 text-[#E5B54F]">
            <Lock className="h-5 w-5" />
          </div>
          <h2 className="eb-display text-3xl text-[var(--text-primary)]">
            Picks Hidden Until You Play
          </h2>
          <p className="mx-auto max-w-md text-sm text-[var(--text-secondary)]">
            {senderDisplay}’s {isDynasty ? 'starting five and coaching calls' : isDraftF24 ? 'five, shooter and call' : 'three recalled players and final play call'} stay locked until you complete {modeLabel}.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={handlePlayToUnlock}
              className="eb-btn eb-btn-primary hd-tactile-btn inline-flex items-center gap-2 px-6 py-3 text-sm font-bold"
            >
              Play {modeLabel} to Unlock →
            </button>
          </div>
        </section>
      ) : (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {/* Sender Full */}
          <CompareSideCard
            label={data.isSender ? 'Your Run' : senderDisplay}
            mode={data.mode}
            run={data.senderFull || null}
          />
          {/* Viewer Full */}
          {data.viewerFull && !data.isSender ? (
            <CompareSideCard
              label="Your Run"
              mode={data.mode}
              run={data.viewerFull}
              highlight
            />
          ) : (
            <div className="hd-gm-card flex flex-col items-center justify-center gap-3 text-center">
              <Trophy className="h-6 w-6 text-[#E5B54F]" aria-hidden="true" />
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                {data.isSender ? 'Share this link with a friend' : 'Run complete'}
              </p>
              <p className="max-w-xs text-xs text-[var(--text-secondary)]">
                {data.isSender
                  ? 'Friends see only your headline score until they finish today’s game, then both lineups unlock side-by-side.'
                  : 'Both runs are now unlocked.'}
              </p>
            </div>
          )}
        </div>
      )}
    </main>
  );
}

function CompareSideCard({
  label,
  mode,
  run,
  highlight = false,
}: {
  label: string;
  mode: 'final24' | 'dynasty';
  run: Final24Full | DynastyFull | null;
  highlight?: boolean;
}) {
  if (!run) return null;
  if (mode === 'final24') {
    const r = run as Final24Full;
    if (r.version === 'f24-draft-v1' && Array.isArray(r.five)) {
      const triesLabel = r.triesUsed === 1 ? '1 try' : `${r.triesUsed} tries`;
      return (
        <article className={`hd-gm-card${highlight ? ' is-accent' : ''}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="hd-gm-mode-label">{label}</span>
            <span className="font-mono-num text-xs font-semibold text-[#D9B76E]">{r.callName}</span>
          </div>
          <div className="mt-2 flex items-baseline gap-3">
            <strong className="eb-display text-5xl text-[var(--text-primary)]">{Math.round(Number(r.score || 0))}</strong>
            <span className="font-mono-num text-xs text-[var(--text-secondary)]">
              better than {r.beats ?? 0}% · {triesLabel}
            </span>
          </div>
          <p className="mt-1.5 font-mono-num text-xs text-[var(--text-secondary)]">
            Shooter: <strong className="text-[var(--text-primary)]">{r.shooterName}</strong>
          </p>
          <div className="mt-4 space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
            <div className="font-mono-num text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
              Final Five
            </div>
            {r.five.map((p) => {
              const isShooter = p.id === r.shooterId;
              return (
                <div key={p.id} className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[var(--text-primary)]">
                      {p.name}
                      {isShooter && <span className="ml-2 font-mono-num text-[10px] uppercase text-[#D9B76E]">Shooter</span>}
                    </div>
                    <div className="font-mono-num text-[11px] text-[var(--text-tertiary)]">
                      {p.position} · {p.height} · {p.season}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </article>
      );
    }
    return (
      <article className={`hd-gm-card${highlight ? ' is-accent' : ''}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="hd-gm-mode-label">{label}</span>
          <span className="font-mono-num text-xs font-semibold text-[#FF3B5C]">{r.playName}</span>
        </div>
        <div className="mt-2 flex items-baseline gap-3">
          <strong className="eb-display text-5xl text-[var(--text-primary)]">{Number(r.score || 0).toFixed(1)}</strong>
          <span className="font-mono-num text-xs text-[var(--text-secondary)]">
            {r.winProb}% · {r.multiplierDisplay}× · {r.triesUsed}/3 tries
          </span>
        </div>
        <div className="mt-4 space-y-2 border-t border-[var(--border-subtle)] pt-3">
          <div className="font-mono-num text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
            Recalled Trio
          </div>
          {(r.recalledPlayers || []).map((p) => (
            <div key={p.id} className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-input)] px-3 py-2 text-xs">
              <div className="min-w-0">
                <div className="truncate font-semibold text-[var(--text-primary)]">{p.name}</div>
                {p.role && <div className="font-mono-num text-[11px] text-[var(--text-tertiary)]">{p.role}</div>}
              </div>
              {p.underdogTier != null && (
                <span className="font-mono-num text-[11px] font-semibold text-[#E5B54F]">+{p.underdogTier}</span>
              )}
            </div>
          ))}
        </div>
      </article>
    );
  }

  const r = run as DynastyFull;
  return (
    <article className={`hd-gm-card${highlight ? ' is-accent' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="hd-gm-mode-label">{label}</span>
        <span className="font-mono-num text-xs font-semibold text-[#E5B54F]">{r.totalWins}–{r.totalLosses}</span>
      </div>
      <div className="mt-2 flex items-baseline gap-3">
        <strong className="eb-display text-5xl text-[#E5B54F]">
          {r.rings} {r.rings === 1 ? 'Ring' : 'Rings'}
        </strong>
        <span className="font-mono-num text-xs text-[var(--text-secondary)]">{r.stageLabel}</span>
      </div>
      {(r.coachName || r.systemNames.length > 0) && (
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          {[r.coachName, ...r.systemNames].filter(Boolean).join(' · ')}
        </p>
      )}
      <div className="mt-4 space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
        <div className="font-mono-num text-[11px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
          Final Five
        </div>
        {r.lineup.map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-input)] px-2.5 py-1.5 text-xs">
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
            <span className="font-mono-num text-[11px] text-[var(--text-tertiary)]">
              {p.pos}{p.capCost != null ? ` · $${p.capCost}` : ''}
            </span>
          </div>
        ))}
      </div>
    </article>
  );
}
