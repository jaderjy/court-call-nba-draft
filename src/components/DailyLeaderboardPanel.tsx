import { local } from '../utils/browserStorage';
import { useEffect, useState, useCallback, useRef } from 'react';
import { ArrowRight, RefreshCw, Trophy } from 'lucide-react';
import { getOrCreateClientId } from '../utils/challengeLink';
import { setMyCrew } from '../utils/crew';
import { AccountSoftPrompt } from './AccountSoftPrompt';
import { SegmentedToggle } from './SegmentedToggle';

export interface LeaderboardSubmission {
  score: number;
  tiebreaker: number;
  meta: Record<string, any>;
}

interface LeaderboardEntry {
  rank: number;
  name: string;
  cleared?: boolean;
  score: number;
  tiebreaker: number;
  meta: Record<string, any>;
  seeded?: boolean;
  isYou?: boolean;
  updatedAt?: number;
}

interface LeaderboardData {
  mode: string;
  dateKey: string;
  groupCode: string;
  scoringVersion?: string;
  totalEntries: number;
  myRank: number | null;
  myEntry: LeaderboardEntry | null;
  percentile: number | null;
  top: LeaderboardEntry[];
}

interface DailyLeaderboardPanelProps {
  mode: 'deep-cut' | 'dynasty' | 'final24';
  dateKey: string;
  mySubmission?: LeaderboardSubmission | null;
  accent?: 'violet' | 'lime';
  compact?: boolean;
  onPlayToday?: () => void;
}

const NAME_STORAGE_KEY = 'cc_name';
const GROUP_STORAGE_KEY = 'hd_group_code';
const autoPostedKeys = new Map<string, 'pending' | 'done' | 'failed'>();

export function DailyLeaderboardPanel({
  mode,
  dateKey,
  mySubmission = null,
  compact = false,
  onPlayToday,
}: DailyLeaderboardPanelProps) {
  const [scope, setScope] = useState<'global' | 'group'>('global');
  const [gmName, setGmName] = useState(() => {
    try {
      return local.getItem(NAME_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [groupCode, setGroupCode] = useState(() => {
    try {
      return local.getItem(GROUP_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [draftGroup, setDraftGroup] = useState(groupCode);
  const [data, setData] = useState<LeaderboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [hasPostedGlobal, setHasPostedGlobal] = useState(false);
  const requestRef = useRef(0);
  const mountedRef = useRef(true);

  const clientIdRef = useRef<string>(getOrCreateClientId());
  const mySubmissionRef = useRef<LeaderboardSubmission | null>(mySubmission);
  mySubmissionRef.current = mySubmission;
  const hasSubmission = Boolean(mySubmission);
  const submissionScore = mySubmission?.score ?? null;
  const submissionTiebreaker = mySubmission?.tiebreaker ?? null;
  const activeGroup = scope === 'group' ? groupCode : '';
  const viewKey = [mode, dateKey, scope, activeGroup].join('|');
  const currentView = useRef(viewKey);
  currentView.current = viewKey;
  const autoKey = `${mode}:${dateKey}:${clientIdRef.current}`;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const fetchBoard = useCallback(async () => {
    const request = ++requestRef.current;
    setData(null);
    setError(null);
    setStatusMsg(null);
    if (scope === 'group' && !activeGroup) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const params = new URLSearchParams({ dateKey, clientId: clientIdRef.current });
      if (activeGroup) params.set('group', activeGroup);
      const res = await fetch(`/api/leaderboard/${mode}?${params}`, {
        credentials: 'same-origin',
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || 'Could not load standings.');
      if (mountedRef.current && requestRef.current === request && currentView.current === viewKey) {
        setData(json);
        if (scope === 'global' && json.myEntry) setHasPostedGlobal(true);
      }
    } catch (error) {
      if (mountedRef.current && requestRef.current === request && currentView.current === viewKey) {
        setError(error instanceof Error ? error.message : 'Standings unavailable.');
      }
    } finally {
      if (mountedRef.current && requestRef.current === request) setLoading(false);
    }
  }, [activeGroup, dateKey, mode, scope, viewKey]);

  useEffect(() => {
    const submission = mySubmissionRef.current;
    if (scope === 'global' && hasSubmission && submission) {
      const state = autoPostedKeys.get(autoKey);
      if (state === 'done') {
        setHasPostedGlobal(true);
        void fetchBoard();
        return () => { requestRef.current++; };
      }
      if (state === 'pending') {
        return () => { requestRef.current++; };
      }
      if (state === 'failed') {
        void fetchBoard();
        return () => { requestRef.current++; };
      }
      autoPostedKeys.set(autoKey, 'pending');
      const savedName = (() => {
        try {
          return (local.getItem(NAME_STORAGE_KEY) || '').replace(/\s+/g, ' ').trim().slice(0, 20);
        } catch {
          return '';
        }
      })();
      setLoading(true);
      setError(null);
      setStatusMsg(null);
      fetch(`/api/leaderboard/${mode}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dateKey,
          name: savedName || 'Anonymous',
          audience: 'global',
          groupCode: '',
          score: submission.score,
          meta: submission.meta,
          clientId: clientIdRef.current,
        }),
      })
        .then(async (res) => {
          const json = await res.json();
          if (!res.ok || !json.ok) throw new Error(json.error || 'Could not post score.');
          autoPostedKeys.set(autoKey, 'done');
          if (mountedRef.current && currentView.current === viewKey) {
            setData(json);
            setHasPostedGlobal(true);
          }
        })
        .catch(() => {
          autoPostedKeys.set(autoKey, 'failed');
          if (mountedRef.current && currentView.current === viewKey) {
            void fetchBoard();
          }
        })
        .finally(() => {
          if (mountedRef.current && currentView.current === viewKey) setLoading(false);
        });
      return () => { requestRef.current++; };
    }
    void fetchBoard();
    return () => { requestRef.current++; };
  }, [fetchBoard, scope, mode, dateKey, autoKey, hasSubmission, submissionScore, submissionTiebreaker]);

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    const cleanName = gmName.replace(/\s+/g, ' ').trim().slice(0, 20);
    const cleanGroup = draftGroup.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    if (scope === 'group' && !cleanGroup) {
      setError('Enter the code for this group.');
      return;
    }
    setGmName(cleanName);
    try {
      local.setItem(NAME_STORAGE_KEY, cleanName);
      if (scope === 'group' && !mySubmission) setMyCrew(cleanGroup);
    } catch {}
    if (!mySubmission) {
      if (scope === 'group') setGroupCode(cleanGroup);
      return;
    }
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    const request = ++requestRef.current;
    try {
      const res = await fetch(`/api/leaderboard/${mode}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dateKey, name: cleanName || 'Anonymous', audience: scope,
          groupCode: scope === 'group' ? cleanGroup : '',
          score: mySubmission.score, meta: mySubmission.meta, clientId: clientIdRef.current,
        }),
      });
      const result = await res.json();
      if (!res.ok || !result.ok) throw new Error(result.error || 'Could not post score.');
      if (scope === 'global') {
        autoPostedKeys.set(autoKey, 'done');
        setHasPostedGlobal(true);
      }
      if (mountedRef.current && currentView.current === viewKey && request === requestRef.current) {
        if (scope === 'group' && cleanGroup !== groupCode) setGroupCode(cleanGroup);
        else {
          setData(result);
          setStatusMsg(scope === 'global' ? 'Name saved.' : 'Score posted.');
        }
      }
      if (scope === 'group') setMyCrew(cleanGroup);
    } catch (error) {
      if (mountedRef.current && currentView.current === viewKey) {
        setError(error instanceof Error ? error.message : 'Score could not be posted.');
      }
    } finally {
      if (mountedRef.current) setSaving(false);
      if (mountedRef.current && request === requestRef.current) setLoading(false);
    }
  };

  const visibleData = data?.mode === mode && data?.dateKey === dateKey && data?.groupCode === activeGroup ? data : null;

  const rankClass = (rank: number) => {
    if (rank === 1) return 'hd-gold-text';
    if (rank === 3) return 'hd-accent-text';
    return '';
  };

  const renderDynastyMeta = (row: LeaderboardEntry) => {
    if (row.meta?.furthestRound) {
      if (row.score >= 1) {
        return `R${row.meta.furthestRound} · ${row.meta.gamesRecord || '0-0'}`;
      }
      return `${row.meta.stageLabel || `R${row.meta.furthestRound}`} · ${row.meta.gamesRecord || '0-0'}`;
    }
    return `Games ${row.meta?.gamesRecord || '0-0'}`;
  };

  const playHref = mode === 'dynasty' ? '/15-dollar-dynasty' : '/final-24';
  const playLabel = mode === 'dynasty' ? 'Play $15 Dynasty' : 'Play Final 24';

  return (
    <div
      className={`hd-lobby-card ${compact ? 'p-4' : 'p-5 sm:p-6'} text-left`}
    >
      {/* Header + Scope Tabs */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div
            className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Trophy className="hd-gold-text h-3.5 w-3.5" />
            {scope === 'global' ? 'Daily Leaderboard' : `Group: ${groupCode || '—'}`}
          </div>
          {visibleData?.myRank && (
            <div className="mt-0.5 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Rank{' '}
              <span className="hd-accent-text font-mono-num font-bold">
                #{visibleData.myRank}
              </span>{' '}
              of <span className="font-mono-num">{visibleData.totalEntries}</span>
              {visibleData.percentile ? ` (Top ${visibleData.percentile}%)` : ''}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <SegmentedToggle
            size="sm"
            ariaLabel="Leaderboard scope"
            value={scope}
            onChange={(id) => setScope(id === 'group' ? 'group' : 'global')}
            options={[
              { id: 'global', label: 'Global' },
              { id: 'group', label: 'Friends' },
            ]}
          />

          <button
            type="button"
            onClick={() => (scope === 'group' && !groupCode ? null : fetchBoard())}
            title="Refresh"
            aria-label="Refresh leaderboard"
            className="hd-icon-btn flex h-8 w-8 items-center justify-center"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {scope === 'group' && groupCode && (
        <a className="ledger-link mb-2 inline-flex min-h-11 items-center text-xs" href={`/league/${groupCode}`}>Open {groupCode} crew page</a>
      )}

      {/* Name & Group Code */}
      {(mySubmission || scope === 'group') && (
        <form onSubmit={handleSaveProfile} className="mb-2 flex flex-wrap items-center gap-2">
          {mySubmission && (
            <input
              type="text"
              maxLength={20}
              value={gmName}
              onChange={(e) => setGmName(e.target.value)}
              aria-label="Name shown beside score"
              placeholder="Display name (optional)"
              className="hd-input min-w-[140px] flex-1 px-3 py-1.5 text-xs font-medium"
            />
          )}
          {scope === 'group' && (
            <input
              type="text"
              maxLength={10}
              value={draftGroup}
              onChange={(e) => setDraftGroup(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              aria-label="Group code"
              placeholder="Group code"
              className="hd-input w-36 px-3 py-1.5 font-mono-num text-xs font-semibold uppercase tracking-wider placeholder:font-sans placeholder:font-normal placeholder:tracking-normal"
            />
          )}
          <button
            type="submit"
            disabled={saving}
            className="hd-btn-primary inline-flex min-h-[34px] min-w-[116px] items-center justify-center px-3.5 py-1.5 text-xs font-bold uppercase disabled:opacity-50"
          >
            {saving
              ? 'Saving…'
              : mySubmission
                ? scope === 'global'
                  ? hasPostedGlobal
                    ? 'Save name'
                    : 'Post score'
                  : 'Post to group'
                : 'Open group'}
          </button>
          {mySubmission && (
            <p className="w-full text-xs" style={{ color: 'var(--text-tertiary)' }}>
              Put a name to your result on the leaderboard!
            </p>
          )}
        </form>
      )}

      {(error || statusMsg) && (
        <div className="mb-3 flex min-h-[24px] items-center">
          {error ? (
            <div role="alert" className="hd-alert-error w-full rounded-lg px-3 py-1.5 text-[11px] font-medium">
              {error}
            </div>
          ) : statusMsg ? (
            <div role="status" className="text-[11px] font-semibold" style={{ color: 'var(--text-primary)' }}>
              {statusMsg}
            </div>
          ) : null}
        </div>
      )}

      {scope === 'group' && Boolean(groupCode) && (
        <AccountSoftPrompt
          trigger="friend_group"
          returnTo={typeof window !== 'undefined' ? `${window.location.pathname}${window.location.search}` : '/rankings'}
          className="mb-3"
        />
      )}

      {scope === 'group' && !groupCode ? (
        <div className="hd-empty-lb p-6 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
          Enter a group code to see its standings.
        </div>
      ) : loading && !visibleData ? (
        <div className="py-10 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
          Loading standings…
        </div>
      ) : visibleData && visibleData.top.length === 0 ? (
        <div className="hd-empty-lb flex flex-col items-center px-5 py-8 text-center">
          <div className="hd-empty-lb-icon mb-3 flex h-12 w-12 items-center justify-center rounded-full">
            <Trophy className="h-6 w-6" />
          </div>
          <p className="max-w-sm text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
            {scope === 'global'
              ? `The top spot is open. Finish today's ${mode === 'dynasty' ? 'run' : 'puzzle'} to claim #1`
              : (
                <>
                  No scores in <span className="font-mono-num">{groupCode}</span> yet today.
                </>
              )}
          </p>
          <p className="mt-1 max-w-sm text-xs" style={{ color: 'var(--text-secondary)' }}>
            {scope === 'global'
              ? 'Post the first score of the day on this leaderboard.'
              : "Be the first in your group to finish today's run."}
          </p>
          {!mySubmission && (
            <a
              href={playHref}
              onClick={(e) => {
                if (onPlayToday && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  onPlayToday();
                }
              }}
              className="hd-btn-primary mt-4 inline-flex min-h-[40px] items-center gap-1.5 px-4 py-2 text-xs font-bold"
            >
              {playLabel} <ArrowRight className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      ) : (
        <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
          {(visibleData?.top || []).map((row, rowIdx) => {
            const isDraftFinal24 = mode === 'final24' && (
              row.meta?.version === 'f24-draft-v1' || visibleData?.scoringVersion === 'f24-draft-v1'
            );
            const tries = Number(row.meta?.triesUsed ?? 1);
            return (
            <div
              key={`${row.rank}-${rowIdx}-${row.name}-${row.updatedAt || ''}`}
              className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs"
              style={
                row.isYou
                  ? {
                      borderColor: 'var(--accent-court)',
                      background: 'color-mix(in srgb, var(--accent-court) 12%, var(--surface-card))',
                      color: 'var(--text-primary)',
                    }
                  : {
                      borderColor: 'var(--border-subtle)',
                      background: 'var(--surface-pill)',
                      color: 'var(--text-primary)',
                    }
              }
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`w-6 shrink-0 text-center font-mono-num text-xs font-bold ${rankClass(row.rank)}`}
                  style={
                    row.rank === 2
                      ? { color: 'var(--text-primary)' }
                      : row.rank > 3
                        ? { color: 'var(--text-tertiary)' }
                        : undefined
                  }
                >
                  {row.rank}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 truncate font-semibold" style={{ color: 'var(--text-primary)' }}>
                    <span className="truncate">{row.name}</span>
                    {row.isYou && (
                      <span
                        className="rounded px-1 text-[9px] font-bold uppercase"
                        style={{ background: 'var(--accent-court)', color: 'var(--primary-ink)' }}
                      >
                        You
                      </span>
                    )}
                  </div>
                  <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                    {mode === 'final24'
                      ? isDraftFinal24
                        ? (tries === 1 ? '1 try' : `${tries} tries`)
                        : `${row.meta?.winProb ?? row.tiebreaker}% · ${row.meta?.multiplierDisplay || '1.00'}× · ${row.meta?.triesUsed ?? 1}/3 tries${row.meta?.forfeitedScore != null ? ` · forfeited ${Number(row.meta.forfeitedScore).toFixed(1)}` : ''}`
                      : mode === 'deep-cut'
                        ? `${row.meta?.hits ?? '?'}/7 correct`
                        : renderDynastyMeta(row)}
                  </div>
                </div>
              </div>

              <div className="shrink-0 text-right font-mono-num text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                {mode === 'final24' ? (
                  <span>{isDraftFinal24 ? Math.round(Number(row.score)) : Number(row.score).toFixed(1)}</span>
                ) : mode === 'deep-cut' ? (
                  <>
                    {row.score}{' '}
                    <span className="text-[10px] font-normal" style={{ color: 'var(--text-tertiary)' }}>
                      pts
                    </span>
                  </>
                ) : row.meta?.furthestRound ? (
                  row.score >= 1 ? (
                    <>
                      🏆 {row.score}{' '}
                      <span className="text-[10px] font-normal" style={{ color: 'var(--text-tertiary)' }}>
                        {row.score === 1 ? 'Ring' : 'Rings'}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                      {row.meta.stageLabel || `R${row.meta.furthestRound}`}
                    </span>
                  )
                ) : (
                  <>
                    {row.score}{' '}
                    <span className="text-[10px] font-normal" style={{ color: 'var(--text-tertiary)' }}>
                      {row.score === 1 ? 'series win' : 'series wins'}
                    </span>
                  </>
                )}
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
