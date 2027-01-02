import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, Lock, Settings, Trophy, X } from 'lucide-react';
import type { UnifiedStreak } from '../../shared/streakEngine.js';
import type { JerseyConfig } from '../../shared/authValidation.js';
import type { ArenaMilestone } from '../utils/authContext';
import { copyText } from '../utils/copyText';
import { CONTAINER } from '../utils/layout';
import type { MasteryLedgerSet } from '../utils/mastery';
import { MasteryLedgers } from './MasteryLedgers';
import { MODE_META, type DraftMode } from '../types';
import { PlayerAvatar } from './PlayerCard';

interface SignatureFinal24 {
  id: string;
  name: string;
  team: string;
  teamColor: string;
  secondaryColor: string;
  jersey: string;
  nbaId: number | null;
  picks: number;
}

interface SignatureDynasty {
  id: string;
  name: string;
  seasonLabel: string;
  team: string;
  teamColor: string;
  secondaryColor: string;
  jersey: string;
  nbaId: number | null;
  rings: number;
  wins: number;
  runs: number;
}

interface GmProfilePayload {
  profile: {
    displayName: string;
    avatarUrl: string;
    handle: string;
    jerseyConfig: JerseyConfig;
    isPublic: boolean;
    createdAt: number;
  };
  isOwner: boolean;
  streak: UnifiedStreak;
  stats: {
    final24: { runsCompleted: number; bestScore: number; avgScore: number; scoringVersion?: string };
    dynasty: { totalRings: number; bestRunRings: number; runsCompleted: number; record: string };
    liveDrafts: { draftsPlayed: number; titles: number; bestOvr: number; recent: { mode: DraftMode; teams: number; place: number; won: boolean; wins: number; losses: number; dateKey: string; recapId: string | null }[] };
  };
  signaturePlayers: {
    final24: SignatureFinal24 | null;
    dynasty: SignatureDynasty | null;
  };
  rafters: {
    pinned: ArenaMilestone[];
    all: ArenaMilestone[];
  };
  mastery: MasteryLedgerSet;
}

const MILESTONE_TITLE: Record<string, { top: string; bot: string }> = {
  dynasty_ring_1: { top: 'RING #1', bot: 'CHAMPS' },
  dynasty_back_to_back: { top: 'BACK-TO-BACK', bot: 'CHAMPS' },
  dynasty_3peat: { top: '3-PEAT', bot: 'DYNASTY' },
  dynasty_5ring: { top: '5 RINGS', bot: 'LEGEND' },
};

function JerseyBadge({ name, config }: { name: string; config?: JerseyConfig }) {
  const color = config?.color || '#D24B0C';
  const num = config?.number || (name || 'H').slice(0, 2).toUpperCase();
  return (
    <svg width="64" height="70" viewBox="0 0 64 70" aria-hidden="true" className="shrink-0">
      <path
        d="M15 5h10l7 9 7-9h10l7 15-6 6v39H14V26l-6-6 7-15Z"
        fill={color}
        stroke="rgba(255,244,228,0.28)"
        strokeWidth="2"
      />
      <text
        x="32"
        y="46"
        textAnchor="middle"
        fill="#FFFFFF"
        fontFamily="Barlow Condensed, sans-serif"
        fontWeight="700"
        fontSize={num.length > 2 ? '19' : '24'}
      >
        {num}
      </text>
    </svg>
  );
}

export function GmProfilePage({
  handle,
  onBackHome,
  onOpenSettings,
}: {
  handle: string;
  onBackHome: () => void;
  onOpenSettings: () => void;
}) {
  const [data, setData] = useState<GmProfilePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [inspected, setInspected] = useState<ArenaMilestone | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setInspected(null);
    fetch(`/api/gm/${encodeURIComponent(handle)}`, { credentials: 'same-origin' })
      .then(async (res) => {
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.ok) throw new Error(json?.error || 'GM profile not found.');
        if (!cancelled) setData(json);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'GM profile unavailable.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [handle]);

  const handleCopy = async () => {
    if (await copyText(window.location.href)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  if (loading) {
    return (
      <main className={`${CONTAINER} py-12`}>
        <div className="hd-gm-card text-center font-mono-num text-xs text-[var(--text-secondary)]">
          Loading GM resume for @{handle}…
        </div>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className={`${CONTAINER} max-w-xl py-14`}>
        <div className="hd-gm-card space-y-4 text-center">
          <h1 className="eb-display text-3xl text-[var(--text-primary)]">GM Profile Unavailable</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            This GM resume does not exist or is set to private.
          </p>
          <button
            type="button"
            onClick={onBackHome}
            className="eb-btn eb-btn-primary hd-tactile-btn inline-flex items-center gap-2"
          >
            <ArrowLeft className="h-4 w-4" /> Back to HoopDuel
          </button>
        </div>
      </main>
    );
  }

  const { profile, isOwner, streak, stats, signaturePlayers, rafters } = data;
  const joinedYear = profile.createdAt ? new Date(profile.createdAt).getFullYear() : 2026;
  const displayRafters = rafters.pinned.length > 0 ? rafters.pinned : rafters.all.slice(0, 3);
  const moreRafters = rafters.all.filter((m) => !displayRafters.some((d) => d.id === m.id));

  return (
    <main className={`${CONTAINER} hd-gm-page py-8 pb-20 sm:py-10`}>
      <button
        type="button"
        onClick={onBackHome}
        className="mb-5 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to HoopDuel
      </button>

      {/* Header Ledger */}
      <section className="hd-gm-hero">
        <div className="flex flex-wrap items-center gap-5">
          <JerseyBadge name={profile.displayName} config={profile.jerseyConfig} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-num text-[11px] font-semibold uppercase tracking-widest text-[var(--accent-gold)]">
                @{profile.handle}
              </span>
              <span className="text-[var(--text-tertiary)]">·</span>
              <span className="font-mono-num text-[11px] text-[var(--text-tertiary)]">
                GM since {joinedYear}
              </span>
              {isOwner && !profile.isPublic && (
                <span className="inline-flex items-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--surface-pill)] px-2 py-0.5 font-mono-num text-[11px] font-semibold text-[var(--text-secondary)]">
                  <Lock className="h-3 w-3" /> Private preview
                </span>
              )}
            </div>
            <h1 className="eb-display mt-1 text-4xl leading-[1.02] text-[var(--text-primary)] sm:text-5xl">
              {profile.displayName}
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="eb-btn eb-btn-secondary hd-tactile-btn inline-flex items-center gap-1.5 text-xs"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[var(--accent-success)]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Link copied' : 'Copy profile link'}
            </button>
            {isOwner && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="eb-btn eb-btn-secondary hd-tactile-btn inline-flex items-center gap-1.5 text-xs"
              >
                <Settings className="h-3.5 w-3.5" /> Edit profile
              </button>
            )}
          </div>
        </div>

        {/* Unified Streak Ribbon */}
        <div className="hd-gm-streak-row font-mono-num">
          <span><strong>{streak.currentStreak}</strong> day streak</span>
          <span aria-hidden="true">·</span>
          <span><strong>{streak.maxStreak}</strong> best streak</span>
          <span aria-hidden="true">·</span>
          <span><strong>{streak.totalActiveDays}</strong> active days</span>
        </div>
      </section>

      {/* Arena Rafters Truss */}
      <section className="hd-gm-rafters" aria-label="Arena Rafters">
        <div className="hd-gm-sec-head">
          <h2 className="eb-display">Arena Rafters</h2>
          <span className="font-mono-num text-[11px] text-[var(--text-tertiary)]">
            {rafters.all.length} earned {rafters.all.length === 1 ? 'banner' : 'banners'} · tap any banner to inspect
          </span>
        </div>

        {rafters.all.length === 0 ? (
          <p className="py-4 text-xs text-[var(--text-secondary)]">
            No championship banners raised yet. Win Ring #1 in $15 Dynasty to hang the first banner.
          </p>
        ) : (
          <>
            <div className="hd-gm-banner-row">
              {displayRafters.map((m) => {
                const label = MILESTONE_TITLE[m.kind] || { top: 'CHAMP', bot: 'BANNER' };
                const active = inspected?.id === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setInspected((prev) => (prev?.id === m.id ? null : m))}
                    className={`hd-rafter-banner hd-rafter-banner--btn${active ? ' is-selected' : ''}`}
                    title={`Inspect #${m.meta?.challengeNumber || m.dateKey}`}
                  >
                    <span className="hd-rafter-banner-num">#{m.meta?.challengeNumber || m.dateKey}</span>
                    <Trophy className="h-4 w-4 text-[#E5B54F]" aria-hidden="true" />
                    <span className="hd-rafter-banner-lbl">{label.top}</span>
                    <span className="hd-rafter-banner-sub">{label.bot}</span>
                  </button>
                );
              })}
            </div>

            {moreRafters.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {moreRafters.map((m) => {
                  const label = MILESTONE_TITLE[m.kind] || { top: 'CHAMP', bot: '' };
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setInspected((prev) => (prev?.id === m.id ? null : m))}
                      className={`rounded-md border px-2.5 py-1 font-mono-num text-[11px] font-semibold transition ${
                        inspected?.id === m.id
                          ? 'border-[#E5B54F] bg-[#821D24] text-white'
                          : 'border-[var(--border-subtle)] bg-[var(--surface-pill)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      #{m.meta?.challengeNumber || m.dateKey} · {label.top}
                    </button>
                  );
                })}
              </div>
            )}

            {inspected && (
              <div className="hd-gm-banner-detail" role="region" aria-label="Banner details">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="font-mono-num text-[11px] font-semibold uppercase text-[#E5B54F]">
                      {inspected.dateKey} · #{inspected.meta?.challengeNumber || '—'} · {inspected.meta?.rings ?? 1} {(inspected.meta?.rings ?? 1) === 1 ? 'Ring' : 'Rings'} ({inspected.meta?.record || '—'})
                    </span>
                    <h3 className="eb-display mt-0.5 text-2xl text-[var(--text-primary)]">
                      {inspected.meta?.houseRule || 'Championship Run'}
                    </h3>
                    {inspected.meta?.boardLayout && (
                      <p className="text-xs text-[var(--text-secondary)]">{inspected.meta.boardLayout}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="Close banner details"
                    onClick={() => setInspected(null)}
                    className="rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {Array.isArray(inspected.meta?.lineup) && inspected.meta.lineup.length > 0 && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-5">
                    {inspected.meta.lineup.map((p) => (
                      <div key={p.id} className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-2">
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
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-[var(--text-primary)]">{p.name}</div>
                          <div className="font-mono-num text-[11px] text-[var(--text-tertiary)]">
                            {p.pos}{p.capCost != null ? ` · $${p.capCost}` : ''}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>

      <MasteryLedgers ledgers={data.mastery} />

      {/* Career Ledger — Strictly 3 numbers per mode */}
      <section className="grid gap-4 md:grid-cols-3" aria-label="Career numbers">
        <article className="hd-gm-card">
          <div className="hd-gm-mode-label">Final 24</div>
          <dl className="hd-gm-trio">
            <div><dt>Runs</dt><dd className="font-mono-num">{stats.final24.runsCompleted}</dd></div>
            <div>
              <dt>Best</dt>
              <dd className={`font-mono-num${stats.final24.scoringVersion === 'f24-draft-v1' ? '' : ' text-[#FF3B5C]'}`}>
                {stats.final24.scoringVersion === 'f24-draft-v1'
                  ? Math.round(stats.final24.bestScore)
                  : stats.final24.bestScore.toFixed(1)}
              </dd>
            </div>
            <div>
              <dt>Avg</dt>
              <dd className="font-mono-num">
                {stats.final24.scoringVersion === 'f24-draft-v1'
                  ? Math.round(stats.final24.avgScore)
                  : stats.final24.avgScore.toFixed(1)}
              </dd>
            </div>
          </dl>
        </article>

        <article className="hd-gm-card">
          <div className="hd-gm-mode-label">$15 Dynasty</div>
          <dl className="hd-gm-trio">
            <div><dt>Rings</dt><dd className="font-mono-num text-[#E5B54F]">{stats.dynasty.totalRings}</dd></div>
            <div><dt>Best Run</dt><dd className="font-mono-num">{stats.dynasty.bestRunRings}</dd></div>
            <div><dt>Runs</dt><dd className="font-mono-num">{stats.dynasty.runsCompleted}</dd></div>
          </dl>
        </article>

        <article className="hd-gm-card">
          <div className="hd-gm-mode-label">Live Drafts</div>
          <dl className="hd-gm-trio">
            <div><dt>Drafts</dt><dd className="font-mono-num">{stats.liveDrafts.draftsPlayed}</dd></div>
            <div><dt>Titles</dt><dd className="font-mono-num text-[#2EE59D]">{stats.liveDrafts.titles}</dd></div>
            <div><dt>Best OVR</dt><dd className="font-mono-num">{stats.liveDrafts.bestOvr ? stats.liveDrafts.bestOvr.toFixed(1) : '—'}</dd></div>
          </dl>
        </article>
      </section>

      {stats.liveDrafts.recent.length > 0 && (
        <section className="hd-gm-card">
          <h2 className="hd-gm-mode-label">Recent live drafts</h2>
          <ul className="mt-2 divide-y divide-[var(--border-subtle)] text-sm text-[var(--text-primary)]">
            {stats.liveDrafts.recent.map((draft, index) => (
              <li key={index} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
                <span>
                  <strong>{draft.won ? 'Won' : `Finished ${draft.place} of ${draft.teams}`}</strong>{' · '}{MODE_META[draft.mode].title}
                  {draft.wins + draft.losses > 0 && <span className="font-mono-num text-[var(--text-secondary)]"> {draft.wins}–{draft.losses}</span>}
                </span>
                <span className="text-xs text-[var(--text-secondary)]">
                  {new Date(`${draft.dateKey}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                  {draft.recapId && <>{' · '}<a className="ledger-link" href={`/match/${draft.recapId}`}>Match page</a></>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Signature Players */}
      <section className="grid gap-4 md:grid-cols-2" aria-label="Signature players">
        <article className="hd-gm-card">
          <div className="hd-gm-mode-label">Signature Final 24 Pick</div>
          {signaturePlayers.final24 ? (
            <div className="mt-3 flex items-center gap-3.5">
              <PlayerAvatar
                player={{
                  id: signaturePlayers.final24.id,
                  name: signaturePlayers.final24.name,
                  nbaId: signaturePlayers.final24.nbaId,
                  team: signaturePlayers.final24.team,
                  teamColor: signaturePlayers.final24.teamColor,
                  secondaryColor: signaturePlayers.final24.secondaryColor,
                  jersey: signaturePlayers.final24.jersey,
                }}
                size="sm"
              />
              <div className="min-w-0">
                <div className="eb-display truncate text-2xl text-[var(--text-primary)]">{signaturePlayers.final24.name}</div>
                <div className="font-mono-num text-xs text-[var(--text-secondary)]">
                  Picked {signaturePlayers.final24.picks} {signaturePlayers.final24.picks === 1 ? 'time' : 'times'}
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-xs text-[var(--text-tertiary)]">Complete a Final 24 run to crown a go-to clutch pick.</p>
          )}
        </article>

        <article className="hd-gm-card">
          <div className="hd-gm-mode-label">Signature $15 Dynasty Cornerstone</div>
          {signaturePlayers.dynasty ? (
            <div className="mt-3 flex items-center gap-3.5">
              <PlayerAvatar
                player={{
                  id: signaturePlayers.dynasty.id,
                  name: signaturePlayers.dynasty.name,
                  nbaId: signaturePlayers.dynasty.nbaId,
                  team: signaturePlayers.dynasty.team,
                  teamColor: signaturePlayers.dynasty.teamColor,
                  secondaryColor: signaturePlayers.dynasty.secondaryColor,
                  jersey: signaturePlayers.dynasty.jersey,
                }}
                size="sm"
              />
              <div className="min-w-0">
                <div className="eb-display truncate text-2xl text-[var(--text-primary)]">{signaturePlayers.dynasty.name}</div>
                <div className="font-mono-num text-xs text-[var(--text-secondary)]">
                  {signaturePlayers.dynasty.rings} {signaturePlayers.dynasty.rings === 1 ? 'ring' : 'rings'} · {signaturePlayers.dynasty.wins} wins · {signaturePlayers.dynasty.runs} {signaturePlayers.dynasty.runs === 1 ? 'run' : 'runs'}
                </div>
              </div>
            </div>
          ) : (
            <p className="mt-3 text-xs text-[var(--text-tertiary)]">Finish a $15 Dynasty run to crown a franchise cornerstone.</p>
          )}
        </article>
      </section>
    </main>
  );
}
