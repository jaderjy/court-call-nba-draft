import { local } from '../utils/browserStorage';
import { useEffect, useState, useCallback, useRef } from 'react';
import { Globe, RefreshCw, Trophy, Users } from 'lucide-react';
import { getOrCreateClientId } from '../utils/challengeLink';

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
}

const NAME_STORAGE_KEY = 'cc_name';
const GROUP_STORAGE_KEY = 'hd_group_code';
const autoPostedKeys = new Map<string, 'pending' | 'done' | 'failed'>();

export function DailyLeaderboardPanel({
  mode,
  dateKey,
  mySubmission = null,
  compact = false,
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
      const res = await fetch(`/api/leaderboard/${mode}?${params}`);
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
    // Auto-post completed daily score once per (mode, dateKey, clientId) on global scope using saved name or 'Anonymous'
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
      if (scope === 'group') local.setItem(GROUP_STORAGE_KEY, cleanGroup);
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

  const rankColor = (rank: number) => {
    if (rank === 1) return 'text-[var(--accent-gold)]';
    if (rank === 2) return 'text-[var(--text-primary)]';
    if (rank === 3) return 'text-[var(--accent-court-hi)]';
    return 'text-[var(--text-tertiary)]';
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

  return (
    <div className={`rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-card)] ${compact ? 'p-4' : 'p-5'} text-left text-[var(--text-primary)]`}>
      {/* Header + Scope Tabs */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            <Trophy className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
            {scope === 'global' ? 'Daily Leaderboard' : `Group: ${groupCode || '—'}`}
          </div>
          {visibleData?.myRank && (
            <div className="mt-0.5 text-xs font-medium text-[var(--text-secondary)]">
              Rank <span className="font-mono-num font-bold text-[var(--accent-court-hi)]">#{visibleData.myRank}</span> of{' '}
              <span className="font-mono-num">{visibleData.totalEntries}</span>
              {visibleData.percentile ? ` (Top ${visibleData.percentile}%)` : ''}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-input)] p-0.5">
            <button
              type="button"
              onClick={() => setScope('global')}
              className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                scope === 'global' ? 'bg-[var(--accent-court)] text-[var(--primary-ink)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Globe className="h-3 w-3" /> Global
            </button>
            <button
              type="button"
              onClick={() => setScope('group')}
              className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                scope === 'group' ? 'bg-[var(--accent-court)] text-[var(--primary-ink)]' : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Users className="h-3 w-3" /> Friends
            </button>
          </div>

          <button
            type="button"
            onClick={() => (scope === 'group' && !groupCode ? null : fetchBoard())}
            title="Refresh"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-hover)] p-1.5 text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Name & Group Code */}
      <form onSubmit={handleSaveProfile} className="mb-2 flex flex-wrap items-center gap-2">
        {mySubmission && <input
          type="text"
          maxLength={20}
          value={gmName}
          onChange={(e) => setGmName(e.target.value)}
          aria-label="Name shown beside score"
          placeholder="Display name (optional)"
          className="min-w-[120px] flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-input)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-court)] focus:outline-none"
        />}
        {scope === 'group' && <input
          type="text"
          maxLength={10}
          value={draftGroup}
          onChange={(e) => setDraftGroup(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          aria-label="Group code"
          placeholder="Group code"
          className="w-32 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-input)] px-3 py-1.5 font-mono-num text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)] placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-[var(--text-tertiary)] focus:border-[var(--accent-court)] focus:outline-none"
        />}
        {(mySubmission || scope === 'group') && <button
          type="submit"
          disabled={saving}
          className="min-w-[116px] justify-center rounded-lg bg-[var(--accent-court)] px-3.5 py-1.5 text-xs font-bold uppercase text-[var(--primary-ink)] transition hover:bg-[var(--accent-court-hi)] disabled:opacity-50"
        >
          {saving ? 'Saving…' : mySubmission ? scope === 'global' ? (hasPostedGlobal ? 'Save name' : 'Post score') : 'Post to group' : 'Open group'}
        </button>}
        {mySubmission && <p className="w-full text-xs text-[var(--text-tertiary)]">Put a name to your result on the leaderboard.</p>}
      </form>

      <div className="mb-2 flex min-h-[22px] items-center">
        {error ? (
          <div role="alert" className="w-full rounded-lg border border-[var(--accent-led-red)]/40 bg-[var(--accent-led-red)]/10 px-3 py-1 text-[11px] font-medium text-[var(--accent-led-red)]">
            {error}
          </div>
        ) : statusMsg ? (
          <div role="status" className="text-[11px] font-medium text-[var(--accent-success)]">{statusMsg}</div>
        ) : null}
      </div>

      {scope === 'group' && !groupCode ? (
        <div className="rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--surface-input)] p-4 text-center text-xs text-[var(--text-secondary)]">
          Enter a group code to see its standings.
        </div>
      ) : loading && !visibleData ? (
        <div className="py-6 text-center text-xs text-[var(--text-secondary)]">Loading…</div>
      ) : visibleData && visibleData.top.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--surface-input)] p-4 text-center text-xs text-[var(--text-secondary)]">
          {scope === 'global' ? (
            <>No scores posted yet today.</>
          ) : (
            <>
              No scores in <span className="font-mono-num text-[var(--text-primary)]">{groupCode}</span> yet today.
            </>
          )}
        </div>
      ) : (
        <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
          {(visibleData?.top || []).map((row) => (
            <div
              key={`${row.rank}-${row.name}-${row.updatedAt || ''}`}
              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                row.isYou
                  ? 'border-[var(--accent-court)] bg-[color-mix(in_srgb,var(--accent-court)_14%,var(--surface-card))]'
                  : 'border-[var(--border-subtle)] bg-[var(--surface-hover)] text-[var(--text-primary)]'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className={`w-6 shrink-0 text-center font-mono-num text-xs font-bold ${rankColor(row.rank)}`}>
                  {row.rank}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 truncate font-semibold text-[var(--text-primary)]">
                    <span className="truncate">{row.name}</span>
                    {row.isYou && (
                      <span className="rounded bg-[var(--accent-court)] px-1 text-[9px] font-bold uppercase text-[var(--primary-ink)]">
                        You
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {mode === 'final24'
                      ? `${row.meta?.winProb ?? row.tiebreaker}% · ${row.meta?.multiplierDisplay || '1.00'}× · ${row.meta?.triesUsed ?? 1}/3 tries${row.meta?.forfeitedScore != null ? ` · forfeited ${Number(row.meta.forfeitedScore).toFixed(1)}` : ''}`
                      : mode === 'deep-cut'
                        ? `${row.meta?.hits ?? '?'}/7 correct`
                        : renderDynastyMeta(row)}
                  </div>
                </div>
              </div>

              <div className="shrink-0 text-right font-mono-num text-sm font-bold text-[var(--text-primary)]">
                {mode === 'final24' ? (
                  <div className="flex flex-col items-end gap-0.5">
                    <span>{Number(row.score).toFixed(1)}</span>
                    <span className={`text-[9.5px] font-bold uppercase ${(row.cleared || row.meta?.cleared) ? 'text-[var(--accent-success)]' : 'text-[var(--accent-court-hi)]'}`}>
                      {(row.cleared || row.meta?.cleared) ? 'CLEARED' : 'SHORT'}
                    </span>
                  </div>
                ) : mode === 'deep-cut' ? (
                  <>
                    {row.score} <span className="text-[10px] font-normal text-[var(--text-tertiary)]">pts</span>
                  </>
                ) : row.meta?.furthestRound ? (
                  row.score >= 1 ? (
                    <>
                      🏆 {row.score} <span className="text-[10px] font-normal text-[var(--text-tertiary)]">{row.score === 1 ? 'Ring' : 'Rings'}</span>
                    </>
                  ) : (
                    <span className="text-xs font-semibold text-[var(--text-secondary)]">{row.meta.stageLabel || `R${row.meta.furthestRound}`}</span>
                  )
                ) : (
                  <>
                    {row.score} <span className="text-[10px] font-normal text-[var(--text-tertiary)]">{row.score === 1 ? 'series win' : 'series wins'}</span>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
