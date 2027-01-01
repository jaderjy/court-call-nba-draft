import { local } from '../utils/browserStorage';
import { copyText } from '../utils/copyText';
import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, ThumbsUp, Trophy } from 'lucide-react';
import { BoxScoreRow } from '../types';
import { AccountSoftPrompt } from './AccountSoftPrompt';
import { PlayerAvatar } from './PlayerCard';
import { formatTeamOvr } from '../utils/formatOvr';

interface RecapRosterSlot {
  slotType: string;
  isBench: boolean;
  pricePaid: number;
  playerName: string;
  nbaId: number | null;
  teamColor: string;
  jersey: string;
  ovr: number | null;
  archetype: string | null;
}

interface RecapTeam {
  id: string;
  name: string;
  budget: number;
  metrics: {
    teamOvr: number;
    offense: number;
    defense: number;
    playmaking: number;
    rebounding: number;
    clutch: number;
    chemistry: number;
    synergy?: {
      bonus: number;
      label: string;
      badges: { label: string; tone: 'emerald' | 'rose'; delta: number }[];
    };
  } | null;
  roster: RecapRosterSlot[];
}

interface RecapGame {
  game: number;
  scoreA: number;
  scoreB: number;
  winnerId: string;
  overtime: boolean;
  note: string;
  matchupEdges?: string[];
  gameMvp?: { name: string; teamName: string; pts: number; reb: number; ast: number } | null;
  boxScoreA?: BoxScoreRow[];
  boxScoreB?: BoxScoreRow[];
}

interface MatchRecapData {
  id: string;
  createdAt: number;
  voteCounts: Record<string, number>;
  totalVotes: number;
  payload: {
    mode: string;
    poolPreset: string;
    seriesLength: number;
    formatLabel: string;
    championId: string;
    championName: string;
    mvp: { name: string; nbaId: number | null; teamColor: string; jersey: string; statLine: string } | null;
    teams: RecapTeam[];
    series: {
      bestOf: number;
      formatLabel: string;
      teamA: { id: string; name: string; ovr: number };
      teamB: { id: string; name: string; ovr: number };
      winsA: number;
      winsB: number;
      winnerId: string;
      winnerName: string;
      loserName: string;
      seriesScore: string;
      matchupEdges?: string[];
      takeaways?: string[];
      games: RecapGame[];
    };
    awards?: { id: string; title: string; managerName: string; playerName: string; detail: string }[];
  };
}

function getClientId() {
  try {
    let cid = local.getItem('hd_recap_cid');
    if (!cid) {
      cid = `cid_${Math.random().toString(36).slice(2, 12)}`;
      local.setItem('hd_recap_cid', cid);
    }
    return cid;
  } catch {
    return `anon_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function MatchRecapPage({
  matchId,
  onBackHome,
}: {
  matchId: string;
  onBackHome: () => void;
}) {
  const [recap, setRecap] = useState<MatchRecapData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedGameIdx, setSelectedGameIdx] = useState(0);
  const [copied, setCopied] = useState(false);
  const [myVote, setMyVote] = useState<string | null>(() => {
    try {
      return local.getItem(`hd_recap_vote_${matchId}`) || null;
    } catch {
      return null;
    }
  });
  const [voting, setVoting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/match/${encodeURIComponent(matchId)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Recap not found.');
        if (!cancelled) {
          setRecap(data.recap);
          setSelectedGameIdx(0);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Could not load match recap.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [matchId]);

  const handleCopyLink = async () => {
    if (!await copyText(window.location.href)) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleVote = async (managerId: string) => {
    if (!recap || voting) return;
    setVoting(true);
    try {
      const res = await fetch(`/api/match/${encodeURIComponent(recap.id)}/vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId: getClientId(), managerId }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setRecap((prev) =>
          prev ? { ...prev, voteCounts: data.voteCounts, totalVotes: data.totalVotes } : prev
        );
        setMyVote(managerId);
        try {
          local.setItem(`hd_recap_vote_${recap.id}`, managerId);
        } catch {}
      }
    } finally {
      setVoting(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-12">
        <div className="rounded-xl border border-[#D6D3CB] bg-[#FFFFFF] p-8 text-center text-sm text-[#52525B] shadow-xs">
          Loading Match Recap #{matchId}...
        </div>
      </main>
    );
  }

  if (error || !recap) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-12">
        <div className="space-y-4 rounded-xl border border-[#D6D3CB] bg-[#FFFFFF] p-8 text-center shadow-xs">
          <div className="font-display text-3xl uppercase text-[#141413]">Recap not found</div>
          <p className="text-sm text-[#52525B]">{error || 'This share link may have expired.'}</p>
          <button
            onClick={onBackHome}
            className="hd-tactile-btn rounded-[10px] inline-flex items-center gap-2 bg-[#D9480F] min-h-11 px-5 text-sm font-semibold text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Start a draft
          </button>
        </div>
      </main>
    );
  }

  const p = recap.payload;
  const activeGame = p.series.games[selectedGameIdx] || p.series.games[0] || null;
  const edges = (p.series.matchupEdges?.length ? p.series.matchupEdges : activeGame?.matchupEdges) || [];

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 pb-16">
      {/* Hero Banner */}
      <section className="rounded-xl border border-[#D6D3CB] bg-[#FFFFFF] p-5 sm:p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D97706]/50 bg-[#FEF3C7] px-3 py-1 text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#141413]">
                <Trophy className="h-3.5 w-3.5" /> Match Recap #{recap.id}
              </span>
              <span className="rounded-md border border-[#141413] bg-[#141413] px-2.5 py-0.5 font-mono-num text-[11px] font-bold uppercase text-[#F7F6F2]">
                {p.series.formatLabel}
              </span>
            </div>
            <h1 className="font-display text-4xl uppercase text-[#141413] sm:text-5xl">
              {p.championName} Wins ({p.series.seriesScore})
            </h1>
            <p className="mt-2 text-sm text-[#27272A]">
              {p.series.winnerName} defeated {p.series.loserName} • Drafted on HoopDuel
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {p.mvp && (
              <div className="flex items-center gap-3 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-3.5 py-2.5">
                <PlayerAvatar
                  player={{
                    id: p.mvp.name,
                    name: p.mvp.name,
                    nbaId: p.mvp.nbaId,
                    teamColor: p.mvp.teamColor,
                    jersey: p.mvp.jersey,
                  }}
                  size="sm"
                />
                <div>
                  <div className="text-[11px] font-extrabold uppercase tracking-widest text-[#52525B]">Finals MVP</div>
                  <div className="font-display text-lg uppercase leading-tight text-[#141413]">{p.mvp.name}</div>
                  <div className="font-mono-num text-[11px] text-[#27272A]">{p.mvp.statLine}</div>
                </div>
              </div>
            )}

            <button
              onClick={handleCopyLink}
              className="hd-tactile-btn rounded-[10px] flex items-center gap-1.5 bg-[#FEF3C7] min-h-11 px-4 text-sm font-semibold text-[#141413]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#15803D]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied!' : 'Copy Link'}
            </button>
            <button
              onClick={onBackHome}
              className="hd-tactile-btn rounded-[10px] flex items-center gap-1.5 bg-[#D9480F] min-h-11 px-4 text-sm font-semibold text-white"
            >
              Draft Your Own
            </button>
          </div>
        </div>

        {/* Matchup Breakdown */}
        {edges.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-[#E6E4DC] pt-3">
            {edges.map((edge, idx) => (
              <span
                key={idx}
                className="rounded-md border border-[#D97706]/50 bg-[#FEF3C7] px-2.5 py-1 font-mono-num text-[11px] font-bold uppercase text-[#141413]"
              >
                {edge}
              </span>
            ))}
          </div>
        )}

        {/* Scouting Report: Why They Won */}
        {p.series.takeaways && p.series.takeaways.length > 0 && (
          <div className="mt-4 rounded-md border border-[#D97706]/50 bg-[#FEF3C7] p-4">
            <div className="mb-2 inline-block rounded-md border border-[#141413] bg-[#141413] px-2.5 py-0.5 font-mono-num text-[11px] font-bold uppercase tracking-[0.2em] text-[#FDE68A]">
              Scouting Report: Why They Won
            </div>
            <ul className="space-y-1.5 text-xs font-semibold text-[#141413] sm:text-sm">
              {p.series.takeaways.map((note, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1 h-2 w-2 shrink-0 rounded-md border border-[#141413] bg-[#D9480F]" />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Series Game Log + Box Scores */}
      {activeGame && (
        <section className="space-y-3 rounded-xl border border-[#D6D3CB] bg-[#FFFFFF] p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl uppercase text-[#141413]">Series Box Scores</h2>
            <div className="flex flex-wrap gap-1.5">
              {p.series.games.map((g, idx) => (
                <button
                  key={g.game}
                  type="button"
                  onClick={() => setSelectedGameIdx(idx)}
                  className={`rounded-md border border-[#D6D3CB] px-3 py-1 font-mono-num text-xs font-bold uppercase transition ${
                    selectedGameIdx === idx
                      ? 'bg-[#141413] text-[#FDE68A]'
                      : 'bg-[#F4F3EE] text-[#141413] hover:bg-[#FEF3C7]'
                  }`}
                >
                  G{g.game}: {g.scoreA}-{g.scoreB}
                  {g.overtime ? ' OT' : ''}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-4 py-2 text-xs font-semibold text-[#141413]">
            Game {activeGame.game}: {p.series.teamA.name} {activeGame.scoreA} — {activeGame.scoreB} {p.series.teamB.name}
            {' '}• {activeGame.note}
            {activeGame.gameMvp && (
              <span className="ml-2 text-[#15803D]">
                (MVP: {activeGame.gameMvp.name} {activeGame.gameMvp.pts}/{activeGame.gameMvp.reb}/{activeGame.gameMvp.ast})
              </span>
            )}
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            {[
              { name: p.series.teamA.name, rows: activeGame.boxScoreA || [] },
              { name: p.series.teamB.name, rows: activeGame.boxScoreB || [] },
            ].map((tbl) => (
              <div key={tbl.name} className="overflow-x-auto rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-2.5">
                <div className="mb-1.5 font-display text-sm uppercase text-[#141413]">{tbl.name}</div>
                <table className="w-full text-left text-[11px]">
                  <thead>
                    <tr className="border-b border-[#D6D3CB] text-[11px] uppercase text-[#52525B]">
                      <th className="py-1 pr-2">Player</th>
                      <th className="px-1 text-right">MIN</th>
                      <th className="px-1 text-right">PTS</th>
                      <th className="px-1 text-right">REB</th>
                      <th className="px-1 text-right">AST</th>
                      <th className="px-1 text-right">STL</th>
                      <th className="px-1 text-right">BLK</th>
                      <th className="pl-1 text-right">FG</th>
                      <th className="pl-1 text-right">3PT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tbl.rows.map((r) => (
                      <tr key={r.playerId} className="border-b border-[#E6E4DC] last:border-0">
                        <td className="py-1 pr-2 font-semibold text-[#141413]">{r.name}</td>
                        <td className="px-1 text-right font-mono-num text-[#52525B]">{r.min ?? '—'}</td>
                        <td className="px-1 text-right font-mono-num font-semibold text-[#141413]">{r.pts}</td>
                        <td className="px-1 text-right font-mono-num">{r.reb}</td>
                        <td className="px-1 text-right font-mono-num">{r.ast}</td>
                        <td className="px-1 text-right font-mono-num text-[#52525B]">{r.stl}</td>
                        <td className="px-1 text-right font-mono-num text-[#52525B]">{r.blk}</td>
                        <td className="pl-1 text-right font-mono-num text-[#52525B]">{r.fgm}/{r.fga}</td>
                        <td className="pl-1 text-right font-mono-num text-[#52525B]">{r.tpm}/{r.tpa}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Rosters & Synergy */}
      <section className="grid gap-4 md:grid-cols-2">
        {p.teams.map((t) => {
          const isChamp = t.id === p.championId;
          const votes = recap.voteCounts[t.id] || 0;
          const pct = recap.totalVotes > 0 ? Math.round((votes / recap.totalVotes) * 100) : 0;
          return (
            <div
              key={t.id}
              className={`rounded-xl border border-[#D6D3CB] p-4 shadow-xs ${
                isChamp ? 'bg-[#FEF3C7]' : 'bg-[#FFFFFF]'
              }`}
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E4DC] pb-2">
                <div>
                  <h3 className="font-display text-2xl uppercase text-[#141413]">
                    {t.name} {isChamp ? '🏆' : ''}
                  </h3>
                  <div className="font-mono-num text-[11px] font-bold text-[#27272A]">
                    {t.metrics ? `${formatTeamOvr(t.metrics.teamOvr)} OVR • ${t.metrics.synergy?.label || 'Balanced'}` : 'Squad'}
                    {' '}• ${t.budget} left
                  </div>
                </div>
                <button
                  type="button"
                  disabled={voting}
                  onClick={() => handleVote(t.id)}
                  className={`flex items-center gap-1.5 rounded-xl border border-[#D6D3CB] px-3 py-1.5 font-mono-num text-[11px] font-bold uppercase transition ${
                    myVote === t.id
                      ? 'bg-[#16A34A] text-white'
                      : 'bg-[#FFFFFF] text-[#141413] hover:bg-[#D9480F] hover:text-white'
                  }`}
                >
                  <ThumbsUp className="h-3.5 w-3.5" />
                  {myVote === t.id ? 'Voted' : 'Vote'} ({votes} • {pct}%)
                </button>
              </div>

              {t.metrics?.synergy?.badges && t.metrics.synergy.badges.length > 0 && (
                <div className="mb-2.5 flex flex-wrap gap-1.5">
                  {t.metrics.synergy.badges.map((b, i) => (
                    <span
                      key={i}
                      className={`rounded-md border border-[#141413] px-1.5 py-0.5 font-mono-num text-[11px] font-bold uppercase ${
                        b.tone === 'emerald' ? 'bg-[#DCFCE7] text-[#15803D]' : 'bg-[#FEE2E2] text-[#B91C1C]'
                      }`}
                    >
                      {b.label} ({b.delta > 0 ? `+${b.delta}` : b.delta})
                    </span>
                  ))}
                </div>
              )}

              <div className="space-y-1.5">
                {t.roster.map((slot, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-2.5 py-1.5 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="w-8 shrink-0 rounded-md border border-[#141413] bg-[#141413] py-0.5 text-center font-mono-num text-[11px] font-bold text-[#FDE68A]">
                        {slot.slotType}
                      </span>
                      <PlayerAvatar
                        player={{
                          id: slot.playerName,
                          name: slot.playerName,
                          nbaId: slot.nbaId,
                          teamColor: slot.teamColor,
                          jersey: slot.jersey,
                        }}
                        size="xs"
                      />
                      <div className="min-w-0">
                        <div className="truncate font-bold text-[#141413]">{slot.playerName}</div>
                        {slot.archetype && (
                          <div className="font-mono-num text-[11px] uppercase text-[#52525B]">{slot.archetype}</div>
                        )}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono-num text-[11px] font-bold text-[#141413]">
                      {slot.ovr !== null ? `${slot.ovr} ` : ''}
                      <span className="text-[#15803D]">${slot.pricePaid}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </section>

      <AccountSoftPrompt
        trigger="match_recap"
        returnTo={`/match/${encodeURIComponent(recap.id)}`}
      />
    </main>
  );
}
