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
  accent = 'violet',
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
  const isViolet = accent === 'violet';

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
        if (!res.ok) throw new Error('Could not submit score.');
        const json = await res.json();
        if (json.ok) {
          setData(json);
          if (force) {
            setStatusMsg(json.improved ? 'Leaderboard updated!' : 'Name & group synced!');
            setTimeout(() => setStatusMsg(null), 2200);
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

  // Fetch when tab/mode/date/group changes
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

    const targetGroup = cleanGroup;
    if (mySubmission) {
      await submitScore(mySubmission, cleanName, targetGroup, true);
      if (scope === 'global' && targetGroup) {
        await fetchBoard('');
      }
    } else if (scope === 'group' && cleanGroup) {
      await fetchBoard(cleanGroup);
    } else {
      await fetchBoard('');
    }
  };

  const medalForRank = (rank: number) => {
    if (rank === 1) return '🥇';
    if (rank === 2) return '🥈';
    if (rank === 3) return '🥉';
    return `#${rank}`;
  };

  const accentBorder = isViolet ? 'border-violet-500/35' : 'border-lime-500/35';
  const activeTabClass = isViolet
    ? 'bg-violet-500 text-white'
    : 'bg-lime-400 text-slate-950';
  const accentText = isViolet ? 'text-violet-300' : 'text-lime-300';
  const youRowClass = isViolet
    ? 'border-violet-400/60 bg-violet-500/15'
    : 'border-lime-400/60 bg-lime-500/15';

  return (
    <div className={`rounded-2xl border ${accentBorder} bg-slate-950/80 ${compact ? 'p-3.5' : 'p-4'} text-left`}>
      {/* Header + Scope Tabs */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className={`flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.18em] ${accentText}`}>
            <Trophy className="h-3.5 w-3.5" />
            {scope === 'global' ? "Today's Global Leaderboard" : `Friends Group${groupCode ? `: ${groupCode}` : ''}`}
          </div>
          {data?.myRank && (
            <div className="mt-0.5 text-xs font-bold text-amber-300">
              You ranked <span className="font-mono-num">#{data.myRank}</span> of{' '}
              <span className="font-mono-num">{data.totalEntries}</span> today
              {data.percentile ? ` • Top ${data.percentile}%` : ''}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex gap-1 rounded-xl border border-slate-700 bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => setScope('global')}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-extrabold uppercase transition ${
                scope === 'global' ? activeTabClass : 'text-slate-400 hover:text-white'
              }`}
            >
              <Globe className="h-3 w-3" /> Global
            </button>
            <button
              type="button"
              onClick={() => setScope('group')}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-extrabold uppercase transition ${
                scope === 'group' ? activeTabClass : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="h-3 w-3" /> Friends
            </button>
          </div>

          <button
            type="button"
            onClick={() => (scope === 'group' && !groupCode ? null : fetchBoard(activeGroup))}
            title="Refresh leaderboard"
            className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-400 hover:border-amber-400/50 hover:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* GM Name & Group Code Bar */}
      <form onSubmit={handleSaveProfile} className="mb-3 flex flex-wrap items-center gap-2">
        <input
          type="text"
          maxLength={20}
          value={gmName}
          onChange={(e) => setGmName(e.target.value)}
          placeholder="Your GM Name"
          className="min-w-[120px] flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
        />
        <input
          type="text"
          maxLength={10}
          value={draftGroup}
          onChange={(e) => setDraftGroup(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          placeholder="Group Code (optional)"
          className="w-36 rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono-num text-xs font-bold uppercase tracking-wider text-amber-300 placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-amber-400 px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save'}
        </button>
      </form>

      {statusMsg && (
        <div className="mb-2 text-[11px] font-bold text-emerald-300">{statusMsg}</div>
      )}
      {error && (
        <div className="mb-2 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-1.5 text-[11px] font-semibold text-rose-200">
          {error}
        </div>
      )}

      {/* Friends Group Empty State */}
      {scope === 'group' && !groupCode ? (
        <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/50 p-4 text-center text-xs text-slate-400">
          Enter any <strong className="text-amber-300">Group Code</strong> above (e.g. <code>BOYS</code> or <code>HOOPS</code>) and click <strong>Save</strong> to create a private daily leaderboard with just your friends — zero bots!
        </div>
      ) : loading && !data ? (
        <div className="py-6 text-center text-xs font-semibold text-slate-500">Loading leaderboard...</div>
      ) : data && data.top.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-700 bg-slate-900/50 p-4 text-center text-xs text-slate-400">
          No entries yet in group <strong className="text-amber-300">{groupCode}</strong> today.
          {mySubmission ? ' Click Save above to claim #1!' : ' Finish a run to claim #1!'}
        </div>
      ) : (
        <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
          {(data?.top || []).map((row) => (
            <div
              key={`${row.rank}-${row.name}-${row.updatedAt || ''}`}
              className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                row.isYou
                  ? youRowClass
                  : 'border-slate-800/90 bg-slate-900/75 text-slate-200'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="w-7 shrink-0 text-center font-mono-num text-xs font-extrabold text-amber-300">
                  {medalForRank(row.rank)}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 truncate font-bold text-white">
                    <span className="truncate">{row.name}</span>
                    {row.isYou && (
                      <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-slate-950">
                        YOU
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] font-medium text-slate-400">
                    {mode === 'deep-cut'
                      ? `${row.meta?.hits ?? '?'}/7 • ${row.meta?.comboOddsText || '—'}`
                      : `${row.meta?.gamesRecord || '0-0'} • ${row.meta?.finalOvr ?? '—'} OVR`}
                  </div>
                </div>
              </div>

              <div className="shrink-0 text-right font-mono-num text-sm font-extrabold text-white">
                {mode === 'deep-cut' ? (
                  <>
                    {row.score} <span className="text-[10px] font-bold text-slate-400">pts</span>
                  </>
                ) : (
                  <>
                    {row.score} <span className="text-xs">🏆</span>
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
