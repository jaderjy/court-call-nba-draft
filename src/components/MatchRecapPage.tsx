import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, ThumbsUp, Trophy } from 'lucide-react';
import { BoxScoreRow } from '../types';
import { PlayerAvatar } from './PlayerCard';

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
    let cid = localStorage.getItem('hd_recap_cid');
    if (!cid) {
      cid = `cid_${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem('hd_recap_cid', cid);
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
      return localStorage.getItem(`hd_recap_vote_${matchId}`) || null;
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

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(window.location.href).catch(() => {});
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
          localStorage.setItem(`hd_recap_vote_${recap.id}`, managerId);
        } catch {}
      }
    } finally {
      setVoting(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-12">
        <div className="border-2 border-[#0E0E0E] bg-[#FFFFFF] p-8 text-center font-mono-num text-xs font-bold uppercase text-[#0E0E0E] shadow-[4px_4px_0_#0E0E0E]">
          Loading Match Recap #{matchId}...
        </div>
      </main>
    );
  }

  if (error || !recap) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-12">
        <div className="space-y-4 border-2 border-[#0E0E0E] bg-[#FFFFFF] p-8 text-center shadow-[4px_4px_0_#0E0E0E]">
          <div className="font-display text-3xl uppercase text-[#0E0E0E]">Recap Not Found</div>
          <p className="text-sm text-[#52525B]">{error || 'This share link may have expired.'}</p>
          <button
            onClick={onBackHome}
            className="zine-btn inline-flex items-center gap-2 bg-[#FF4D00] px-5 py-2.5 font-mono-num text-xs font-bold uppercase text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Draft Your Own Squad
          </button>
        </div>
      </main>
    );
  }

  const p = recap.payload;
  const activeGame = p.series.games[selectedGameIdx] || p.series.games[0] || null;
  const edges = (p.series.matchupEdges?.length ? p.series.matchupEdges : activeGame?.matchupEdges) || [];

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 pb-16">
      {/* Hero Banner */}
      <section className="border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 sm:p-6 shadow-[4px_4px_0_#0E0E0E]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#0E0E0E] bg-[#FEF08A] px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#0E0E0E]">
                <Trophy className="h-3.5 w-3.5" /> Match Recap #{recap.id}
              </span>
              <span className="border-2 border-[#0E0E0E] bg-[#0E0E0E] px-2.5 py-0.5 font-mono-num text-[10px] font-bold uppercase text-[#F2EDE2]">
                {p.series.formatLabel}
              </span>
            </div>
            <h1 className="font-display text-4xl uppercase text-[#0E0E0E] sm:text-5xl">
              {p.championName} Wins ({p.series.seriesScore})
            </h1>
            <p className="mt-1 text-sm text-[#27272A]">
              {p.series.winnerName} defeated {p.series.loserName} • Drafted on HoopDuel
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {p.mvp && (
              <div className="flex items-center gap-3 border-2 border-[#0E0E0E] bg-[#FAF7F0] px-3.5 py-2.5">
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
                  <div className="text-[9px] font-extrabold uppercase tracking-widest text-[#52525B]">Finals MVP</div>
                  <div className="font-display text-lg uppercase leading-tight text-[#0E0E0E]">{p.mvp.name}</div>
                  <div className="font-mono-num text-[10px] text-[#27272A]">{p.mvp.statLine}</div>
                </div>
              </div>
            )}

            <button
              onClick={handleCopyLink}
              className="zine-btn flex items-center gap-1.5 bg-[#FACC15] px-4 py-2.5 font-mono-num text-xs font-bold uppercase text-[#0E0E0E]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#15803D]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied!' : 'Copy Link'}
            </button>
            <button
              onClick={onBackHome}
              className="zine-btn flex items-center gap-1.5 bg-[#FF4D00] px-4 py-2.5 font-mono-num text-xs font-bold uppercase text-white"
            >
              Draft Your Own
            </button>
          </div>
        </div>

        {/* Matchup Breakdown */}
        {edges.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2 border-t-2 border-[#0E0E0E] pt-3">
            {edges.map((edge, idx) => (
              <span
                key={idx}
                className="border-2 border-[#0E0E0E] bg-[#FEF08A] px-2.5 py-1 font-mono-num text-[10px] font-bold uppercase text-[#0E0E0E]"
              >
                {edge}
              </span>
            ))}
          </div>
        )}

        {/* Scouting Report: Why They Won */}
        {p.series.takeaways && p.series.takeaways.length > 0 && (
          <div className="mt-4 border-2 border-[#0E0E0E] bg-[#FEF08A] p-4">
            <div className="mb-2 inline-block border-2 border-[#0E0E0E] bg-[#0E0E0E] px-2.5 py-0.5 font-mono-num text-[10px] font-bold uppercase tracking-[0.2em] text-[#FACC15]">
              Scouting Report: Why They Won
            </div>
            <ul className="space-y-1.5 text-xs font-semibold text-[#0E0E0E] sm:text-sm">
              {p.series.takeaways.map((note, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="mt-1 h-2 w-2 shrink-0 border border-[#0E0E0E] bg-[#FF4D00]" />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Series Game Log + Box Scores */}
      {activeGame && (
        <section className="space-y-3 border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#0E0E0E]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl uppercase text-[#0E0E0E]">Series Box Scores</h2>
            <div className="flex flex-wrap gap-1.5">
              {p.series.games.map((g, idx) => (
                <button
                  key={g.game}
                  type="button"
                  onClick={() => setSelectedGameIdx(idx)}
                  className={`border-2 border-[#0E0E0E] px-3 py-1 font-mono-num text-xs font-bold uppercase transition ${
                    selectedGameIdx === idx
                      ? 'bg-[#0E0E0E] text-[#FACC15]'
                      : 'bg-[#FAF7F0] text-[#0E0E0E] hover:bg-[#FACC15]'
                  }`}
                >
                  G{g.game}: {g.scoreA}-{g.scoreB}
                  {g.overtime ? ' OT' : ''}
                </button>
              ))}
            </div>
          </div>

          <div className="border-2 border-[#0E0E0E] bg-[#FAF7F0] px-4 py-2 text-xs font-semibold text-[#0E0E0E]">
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
              <div key={tbl.name} className="overflow-x-auto border-2 border-[#0E0E0E] bg-[#FAF7F0] p-2.5">
                <div className="mb-1.5 font-display text-sm uppercase text-[#0E0E0E]">{tbl.name}</div>
                <table className="w-full text-left text-[11px]">
                  <thead>
                    <tr className="border-b border-[#0E0E0E] text-[9px] uppercase text-[#52525B]">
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
                      <tr key={r.playerId} className="border-b border-[#0E0E0E]/20 last:border-0">
                        <td className="py-1 pr-2 font-semibold text-[#0E0E0E]">{r.name}</td>
                        <td className="px-1 text-right font-mono-num text-[#52525B]">{r.min ?? '—'}</td>
                        <td className="px-1 text-right font-mono-num font-extrabold text-[#0E0E0E]">{r.pts}</td>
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
              className={`border-2 border-[#0E0E0E] p-4 shadow-[4px_4px_0_#0E0E0E] ${
                isChamp ? 'bg-[#FEF08A]' : 'bg-[#FFFFFF]'
              }`}
            >
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#0E0E0E] pb-2">
                <div>
                  <h3 className="font-display text-2xl uppercase text-[#0E0E0E]">
                    {t.name} {isChamp ? '🏆' : ''}
                  </h3>
                  <div className="font-mono-num text-[11px] font-bold text-[#27272A]">
                    {t.metrics ? `${t.metrics.teamOvr} OVR • ${t.metrics.synergy?.label || 'Balanced'}` : 'Squad'}
                    {' '}• ${t.budget} left
                  </div>
                </div>
                <button
                  type="button"
                  disabled={voting}
                  onClick={() => handleVote(t.id)}
                  className={`flex items-center gap-1.5 border-2 border-[#0E0E0E] px-3 py-1.5 font-mono-num text-[11px] font-bold uppercase transition ${
                    myVote === t.id
                      ? 'bg-[#16A34A] text-white'
                      : 'bg-[#FFFFFF] text-[#0E0E0E] hover:bg-[#FF4D00] hover:text-white'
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
                      className={`border border-[#0E0E0E] px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase ${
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
                    className="flex items-center justify-between gap-2 border-2 border-[#0E0E0E] bg-[#FAF7F0] px-2.5 py-1.5 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="w-8 shrink-0 border border-[#0E0E0E] bg-[#0E0E0E] py-0.5 text-center font-mono-num text-[9px] font-bold text-[#FACC15]">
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
                        <div className="truncate font-bold text-[#0E0E0E]">{slot.playerName}</div>
                        {slot.archetype && (
                          <div className="font-mono-num text-[9px] uppercase text-[#52525B]">{slot.archetype}</div>
                        )}
                      </div>
                    </div>
                    <div className="shrink-0 text-right font-mono-num text-[11px] font-bold text-[#0E0E0E]">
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
    </main>
  );
}
