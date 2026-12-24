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
  mode: 'deep-cut' | 'dynasty';
  dateKey: string;
  mySubmission?: LeaderboardSubmission | null;
  accent?: 'violet' | 'lime';
  compact?: boolean;
}

const NAME_STORAGE_KEY = 'cc_name';
const GROUP_STORAGE_KEY = 'hd_group_code';

export function DailyLeaderboardPanel({
  mode,
  dateKey,
  mySubmission = null,
  compact = false,
}: DailyLeaderboardPanelProps) {
  const [scope, setScope] = useState<'global' | 'group'>('global');
  const [gmName, setGmName] = useState(() => {
    try {
      return localStorage.getItem(NAME_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [groupCode, setGroupCode] = useState(() => {
    try {
      return localStorage.getItem(GROUP_STORAGE_KEY) || '';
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

  const clientIdRef = useRef<string>(getOrCreateClientId());
  const lastSubmittedKeyRef = useRef<string>('');

  const activeGroup = scope === 'group' ? groupCode : '';

  const fetchBoard = useCallback(async (targetGroup: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        dateKey,
        clientId: clientIdRef.current,
      });
      if (targetGroup) params.set('group', targetGroup);
      const res = await fetch(`/api/leaderboard/${mode}?${params.toString()}`);
      if (!res.ok) throw new Error('Could not load leaderboard.');
      const json = await res.json();
      if (json.ok) setData(json);
      else throw new Error(json.error || 'Could not load leaderboard.');
    } catch (err: any) {
      setError(err?.message || 'Leaderboard unavailable.');
    } finally {
      setLoading(false);
    }
  }, [mode, dateKey]);

  const submitScore = useCallback(
    async (sub: LeaderboardSubmission, targetName: string, targetGroup: string, force = false) => {
      const key = `${mode}|${dateKey}|${targetGroup}|${targetName}|${sub.score}|${sub.tiebreaker}`;
      if (!force && lastSubmittedKeyRef.current === key) return;
      lastSubmittedKeyRef.current = key;
      setSaving(true);
      setError(null);
      try {
        const res = await fetch(`/api/leaderboard/${mode}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dateKey,
            name: targetName.trim() || 'Hooper',
            groupCode: targetGroup,
            score: sub.score,
            tiebreaker: sub.tiebreaker,
            meta: sub.meta,
            clientId: clientIdRef.current,
          }),
        });
        if (!res.ok) throw new Error('Could not save score.');
        const json = await res.json();
        if (json.ok) {
          setData(json);
          if (force) {
            setStatusMsg(json.improved ? 'Updated.' : 'Saved.');
            setTimeout(() => setStatusMsg(null), 2000);
          }
        }
      } catch (err: any) {
        setError(err?.message || 'Failed to save score.');
      } finally {
        setSaving(false);
      }
    },
    [mode, dateKey]
  );

  useEffect(() => {
    if (scope === 'group' && !groupCode) {
      setData(null);
      return;
    }
    if (mySubmission) {
      submitScore(mySubmission, gmName, activeGroup);
    } else {
      fetchBoard(activeGroup);
    }
  }, [scope, groupCode, mode, dateKey, mySubmission?.score, mySubmission?.tiebreaker]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = gmName.replace(/\s+/g, ' ').trim().slice(0, 20);
    const cleanGroup = draftGroup.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    setGmName(cleanName);
    setGroupCode(cleanGroup);
    setDraftGroup(cleanGroup);
    try {
      localStorage.setItem(NAME_STORAGE_KEY, cleanName);
      localStorage.setItem(GROUP_STORAGE_KEY, cleanGroup);
    } catch {}

    if (mySubmission) {
      await submitScore(mySubmission, cleanName, cleanGroup, true);
      if (scope === 'global' && cleanGroup) {
        await fetchBoard('');
      }
    } else if (scope === 'group' && cleanGroup) {
      await fetchBoard(cleanGroup);
    } else {
      await fetchBoard('');
    }
  };

  const rankColor = (rank: number) => {
    if (rank === 1) return 'text-amber-400';
    if (rank === 2) return 'text-zinc-200';
    if (rank === 3) return 'text-orange-400';
    return 'text-zinc-500';
  };

  return (
    <div className={`rounded-xl border border-zinc-800 bg-[#0D0F13] ${compact ? 'p-3.5' : 'p-4'} text-left`}>
      {/* Header + Scope Tabs */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            <Trophy className="h-3.5 w-3.5 text-[#F97316]" />
            {scope === 'global' ? 'Daily Leaderboard' : `Group: ${groupCode || '—'}`}
          </div>
          {data?.myRank && (
            <div className="mt-0.5 text-xs font-medium text-zinc-300">
              Rank <span className="font-mono-num font-bold text-[#F97316]">#{data.myRank}</span> of{' '}
              <span className="font-mono-num">{data.totalEntries}</span>
              {data.percentile ? ` (Top ${data.percentile}%)` : ''}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex gap-0.5 rounded-lg border border-zinc-800 bg-[#121419] p-0.5">
            <button
              type="button"
              onClick={() => setScope('global')}
              className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                scope === 'global' ? 'bg-[#F97316] text-zinc-950' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Globe className="h-3 w-3" /> Global
            </button>
            <button
              type="button"
              onClick={() => setScope('group')}
              className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                scope === 'group' ? 'bg-[#F97316] text-zinc-950' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Users className="h-3 w-3" /> Friends
            </button>
          </div>

          <button
            type="button"
            onClick={() => (scope === 'group' && !groupCode ? null : fetchBoard(activeGroup))}
            title="Refresh"
            className="rounded-lg border border-zinc-800 bg-[#121419] p-1.5 text-zinc-400 hover:border-zinc-600 hover:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Name & Group Code */}
      <form onSubmit={handleSaveProfile} className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="text"
          maxLength={20}
          value={gmName}
          onChange={(e) => setGmName(e.target.value)}
          placeholder="Display name"
          className="min-w-[120px] flex-1 rounded-lg border border-zinc-800 bg-[#121419] px-3 py-1.5 text-xs font-medium text-white placeholder:text-zinc-600 focus:border-[#F97316] focus:outline-none"
        />
        <input
          type="text"
          maxLength={10}
          value={draftGroup}
          onChange={(e) => setDraftGroup(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          placeholder="Group code"
          className="w-32 rounded-lg border border-zinc-800 bg-[#121419] px-3 py-1.5 font-mono-num text-xs font-semibold uppercase tracking-wider text-zinc-200 placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-zinc-600 focus:border-[#F97316] focus:outline-none"
        />
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-zinc-100 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-50"
        >
          {saving ? 'Saving' : 'Save'}
        </button>
      </form>

      {statusMsg && (
        <div className="mb-2 text-[11px] font-medium text-emerald-400">{statusMsg}</div>
      )}
      {error && (
        <div className="mb-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-[11px] font-medium text-rose-300">
          {error}
        </div>
      )}

      {scope === 'group' && !groupCode ? (
        <div className="rounded-lg border border-dashed border-zinc-800 bg-[#121419] p-4 text-center text-xs text-zinc-400">
          Enter a group code (e.g. <span className="font-mono-num text-zinc-200">BOYS</span>) and hit Save to share a private daily board.
        </div>
      ) : loading && !data ? (
        <div className="py-6 text-center text-xs text-zinc-500">Loading...</div>
      ) : data && data.top.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-800 bg-[#121419] p-4 text-center text-xs text-zinc-400">
          No scores in <span className="font-mono-num text-zinc-200">{groupCode}</span> yet today.
        </div>
      ) : (
        <div className="max-h-72 space-y-1 overflow-y-auto pr-1">
          {(data?.top || []).map((row) => (
            <div
              key={`${row.rank}-${row.name}-${row.updatedAt || ''}`}
              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                row.isYou
                  ? 'border-[#F97316]/50 bg-orange-500/10'
                  : 'border-zinc-800/80 bg-[#121419] text-zinc-200'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className={`w-6 shrink-0 text-center font-mono-num text-xs font-bold ${rankColor(row.rank)}`}>
                  {row.rank}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 truncate font-semibold text-white">
                    <span className="truncate">{row.name}</span>
                    {row.isYou && (
                      <span className="rounded bg-[#F97316] px-1 py-0.2 text-[9px] font-bold uppercase text-zinc-950">
                        You
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    {mode === 'deep-cut'
                      ? `${row.meta?.hits ?? '?'}/7 • ${row.meta?.comboOddsText || '—'}`
                      : `${row.meta?.gamesRecord || '0-0'} • ${row.meta?.finalOvr ?? '—'} OVR`}
                  </div>
                </div>
              </div>

              <div className="shrink-0 text-right font-mono-num text-sm font-bold text-white">
                {mode === 'deep-cut' ? (
                  <>
                    {row.score} <span className="text-[10px] font-normal text-zinc-500">pts</span>
                  </>
                ) : (
                  <>
                    {row.score} <span className="text-[10px] font-normal text-zinc-500">{row.score === 1 ? 'ring' : 'rings'}</span>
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
