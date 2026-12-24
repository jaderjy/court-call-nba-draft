import { useState, useEffect } from 'react';
import { HelpCircle, Star, Trophy, Award, ShieldQuestion } from 'lucide-react';
import { PublicPlayer } from '../types';
import { useAvatarMode } from '../utils/avatarPrefs';

function getInitials(name = 'NBA') {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
}

export function PlayerAvatar({
  player,
  size = 'md',
}: {
  player: PublicPlayer;
  size?: 'xs' | 'sm' | 'md' | 'lg';
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const [avatarMode] = useAvatarMode();

  useEffect(() => {
    setImgFailed(false);
  }, [player.nbaId, player.id]);

  const sizeClass =
    size === 'xs'
      ? 'h-8 w-8 text-[10px]'
      : size === 'sm'
      ? 'h-10 w-10 text-xs'
      : size === 'lg'
      ? 'h-32 w-32 text-3xl'
      : 'h-20 w-20 text-lg';

  const bg = player.teamColor || '#334155';
  const accent = player.secondaryColor || '#F59E0B';
  const headshotUrl = player.nbaId
    ? `https://cdn.nba.com/headshots/nba/latest/1040x760/${player.nbaId}.png`
    : null;

  if (avatarMode === 'headshots' && headshotUrl && !imgFailed) {
    return (
      <div
        className={`relative shrink-0 overflow-hidden rounded-xl border border-white/15 bg-gradient-to-b from-slate-800/90 to-slate-950 ${sizeClass}`}
        style={{ boxShadow: `inset 0 -10px 24px ${bg}55` }}
      >
        <img
          src={headshotUrl}
          alt={player.name || 'Basketball Player'}
          className="h-full w-full object-cover object-top"
          onError={() => setImgFailed(true)}
          loading="lazy"
        />
      </div>
    );
  }

  // Crisp custom SVG basketball jersey (ad-network safe & zero broken images)
  const jerseyNum = player.jersey || getInitials(player.name).slice(0, 2);
  const teamCode = (player.team || 'HD').slice(0, 3);
  const isTiny = size === 'xs' || size === 'sm';
  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-gradient-to-b from-slate-900 to-slate-950 shadow-inner ${sizeClass}`}
      style={{ boxShadow: `inset 0 -12px 24px ${bg}44` }}
      title={player.name || 'Player'}
    >
      <svg viewBox="0 0 100 100" className="h-full w-full p-0.5" aria-hidden="true">
        {/* Jersey silhouette */}
        <path
          d="M22,12 L34,12 C36,24 42,29 50,29 C58,29 64,24 66,12 L78,12 L84,32 C76,34 74,40 74,48 L74,90 L26,90 L26,48 C26,40 24,34 16,32 Z"
          fill={bg}
          stroke={accent}
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
        {/* Side accent stripes */}
        <rect x="27" y="45" width="4.5" height="43" fill={accent} opacity="0.85" />
        <rect x="68.5" y="45" width="4.5" height="43" fill={accent} opacity="0.85" />
        {/* V-neck trim */}
        <path
          d="M34,12 C36,24 42,29 50,29 C58,29 64,24 66,12"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2"
          opacity="0.7"
        />
        {/* Team abbr */}
        {!isTiny && (
          <text
            x="50"
            y="45"
            textAnchor="middle"
            fill="#FFFFFF"
            fillOpacity="0.88"
            fontSize="12"
            fontWeight="800"
            fontFamily="Oswald, sans-serif"
            letterSpacing="1"
          >
            {teamCode}
          </text>
        )}
        {/* Jersey number */}
        <text
          x="50"
          y={isTiny ? '66' : '74'}
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize={isTiny ? '34' : '30'}
          fontWeight="800"
          fontFamily="JetBrains Mono, monospace"
        >
          {jerseyNum}
        </text>
      </svg>
    </div>
  );
}

interface PlayerCardProps {
  player: PublicPlayer;
  variant?: 'stage' | 'compact' | 'reveal';
  pricePaid?: number;
  gradeTag?: string;
  gradeTone?: 'emerald' | 'red' | 'amber' | 'blue' | 'slate';
  hideRatings?: boolean;
  hideStats?: boolean;
}

export function PlayerCard({
  player,
  variant = 'stage',
  pricePaid,
  gradeTag,
  gradeTone = 'slate',
  hideRatings = false,
  hideStats = false,
}: PlayerCardProps) {
  // === MYSTERY: BLIND CLUE CARD ===
  if (player.isHidden && player.revealMode !== 'mystery-stats') {
    const isCompact = variant === 'compact';
    const clues = player.displayClues && player.displayClues.length > 0
      ? player.displayClues
      : ['Mystery NBA superstar or sneaky trap pick!'];
    return (
      <div className={`relative overflow-hidden rounded-xl border border-zinc-700 bg-[#121419] ${isCompact ? 'p-3' : 'p-5'}`}>
        <div className="relative flex flex-col items-center text-center">
          <div className={`flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 font-bold uppercase tracking-[0.2em] text-amber-300 ${isCompact ? 'mb-2 px-2 py-0.5 text-[9px]' : 'mb-3 px-3 py-1 text-[11px]'}`}>
            <HelpCircle className={isCompact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
            Blind Clue Mystery
          </div>

          <div className={`flex items-center justify-center rounded-2xl border-2 border-dashed border-amber-400/50 bg-slate-950/70 shadow-inner ${isCompact ? 'mb-2.5 h-12 w-12' : 'mb-4 h-24 w-24'}`}>
            <span className={`font-display font-bold text-amber-400 ${isCompact ? 'text-2xl' : 'text-5xl'}`}>?</span>
          </div>

          <div className={`w-full ${isCompact ? 'space-y-1.5' : 'space-y-2.5'}`}>
            {clues.map((clue, idx) => (
              <div
                key={idx}
                className={`rounded-xl border text-left ${isCompact ? 'px-2.5 py-2' : 'px-4 py-3'} ${
                  idx === 0
                    ? 'border-amber-500/35 bg-slate-950/75 text-white'
                    : 'border-sky-500/30 bg-sky-950/30 text-sky-100'
                }`}
              >
                <div className={`mb-0.5 font-bold uppercase tracking-[0.18em] text-amber-400/90 ${isCompact ? 'text-[9px]' : 'text-[10px]'}`}>
                  {idx === 0 ? 'Primary Clue' : `Bonus Clue #${idx}`}
                </div>
                <p className={`font-semibold leading-snug ${isCompact ? 'text-xs sm:text-sm' : 'text-base sm:text-lg'}`}>
                  “{clue}”
                </p>
              </div>
            ))}
          </div>

          {!isCompact && (
            <div className="mt-3 text-[11px] font-medium text-slate-400">
              Identity stays locked until the Grand Reveal
            </div>
          )}
        </div>
      </div>
    );
  }

  // === MYSTERY: STAT SHEET CARD ===
  if (player.isHidden && player.revealMode === 'mystery-stats') {
    const s = player.stats;
    return (
      <div className="relative overflow-hidden rounded-2xl border border-sky-500/45 bg-gradient-to-br from-[#0D1A2D] via-[#111726] to-[#0B0F1A] p-5 shadow-2xl shadow-sky-500/10">
        <div className="relative flex flex-col items-center">
          <div className="mb-3 flex items-center gap-2 rounded-full border border-sky-400/40 bg-sky-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-sky-300">
            <ShieldQuestion className="h-3.5 w-3.5" />
            Mystery Stat Sheet
          </div>

          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-16 w-16 items-center justify-center rounded-xl border border-sky-400/40 bg-slate-950/80 font-display text-3xl font-bold text-sky-300">
              ???
            </div>
            <div>
              <div className="font-display text-2xl font-bold uppercase tracking-wider text-white">
                Redacted Player
              </div>
              <div className="text-xs font-semibold text-sky-300/90">
                Drafted {s?.draftYear} ({s?.draftPick ? `#${s.draftPick} overall` : 'Undrafted'}) • {s?.height}
              </div>
            </div>
          </div>

          <div className="grid w-full grid-cols-3 gap-2">
            {[
              { label: 'Career PPG', val: s?.ppg.toFixed(1) },
              { label: 'Career RPG', val: s?.rpg.toFixed(1) },
              { label: 'Career APG', val: s?.apg.toFixed(1) },
            ].map((item) => (
              <div key={item.label} className="rounded-xl border border-slate-700/80 bg-slate-950/70 p-2.5 text-center">
                <div className="font-mono-num text-2xl font-extrabold text-white">{item.val}</div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{item.label}</div>
              </div>
            ))}
          </div>

          <div className="mt-2.5 flex flex-wrap justify-center gap-2">
            <span className="flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-300">
              <Trophy className="h-3.5 w-3.5" /> {s?.rings} Rings
            </span>
            <span className="flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-bold text-emerald-300">
              <Star className="h-3.5 w-3.5" /> {s?.allStars}x All-Star
            </span>
            <span className="flex items-center gap-1 rounded-lg border border-violet-500/30 bg-violet-500/10 px-2.5 py-1 text-xs font-bold text-violet-300">
              <Award className="h-3.5 w-3.5" /> {s?.mvps} MVP • {s?.dpoys} DPOY
            </span>
          </div>

          {player.displayClues && player.displayClues.length > 0 && (
            <div className="mt-3 w-full rounded-xl border border-sky-500/35 bg-sky-950/35 px-3 py-2 text-center text-sm font-medium text-sky-100">
              Bonus Clue: “{player.displayClues[0]}”
            </div>
          )}
        </div>
      </div>
    );
  }

  // === REVEALED / OPEN NBA PLAYER CARD ===
  const accent = player.teamColor || '#F59E0B';
  const tierColor =
    player.tier === 'S'
      ? 'border-amber-400/60 bg-amber-500/20 text-amber-300'
      : player.tier === 'A'
      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300'
      : player.tier === 'B'
      ? 'border-sky-400/50 bg-sky-500/20 text-sky-300'
      : 'border-rose-400/50 bg-rose-500/20 text-rose-300';

  const gradeClass =
    gradeTone === 'emerald'
      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-300'
      : gradeTone === 'red'
      ? 'border-red-400/60 bg-red-500/20 text-red-300'
      : gradeTone === 'amber'
      ? 'border-amber-400/60 bg-amber-500/20 text-amber-300'
      : 'border-sky-400/50 bg-sky-500/20 text-sky-300';

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-slate-700/90 bg-gradient-to-br from-[#141B2D] via-[#0F1422] to-[#0A0D14] shadow-2xl ${
        variant === 'compact' ? 'p-3' : 'p-5'
      }`}
      style={{
        boxShadow: `0 18px 40px -18px ${accent}55`,
      }}
    >
      {/* Top team color accent stripe */}
      <div
        className="absolute inset-x-0 top-0 h-1.5"
        style={{ background: `linear-gradient(90deg, ${accent}, ${player.secondaryColor || '#F59E0B'})` }}
      />

      <div className={`flex ${variant === 'compact' ? 'items-center gap-3' : 'flex-col items-center gap-4 sm:flex-row sm:items-start'}`}>
        <PlayerAvatar player={player} size={variant === 'compact' ? 'sm' : 'lg'} />

        <div className={`min-w-0 flex-1 ${variant === 'compact' ? 'text-left' : 'text-center sm:text-left'}`}>
          <div className="mb-1 flex flex-wrap items-center justify-center gap-1.5 sm:justify-start">
            <span
              className="rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white"
              style={{ backgroundColor: accent }}
            >
              {player.team} #{player.jersey}
            </span>
            <span className="rounded-md border border-slate-600 bg-slate-800 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-200">
              {(player.eligiblePos || [player.primaryPos]).join(' / ')}
            </span>
            {!hideRatings && player.tier && (
              <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${tierColor}`}>
                Tier {player.tier}
              </span>
            )}
            {gradeTag && (
              <span className={`rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${gradeClass}`}>
                {gradeTag}
              </span>
            )}
          </div>

          <div className="flex items-center justify-center gap-2.5 sm:justify-between">
            <div>
              <h3 className={`font-display font-bold uppercase leading-tight text-white ${variant === 'compact' ? 'text-lg' : 'text-2xl sm:text-3xl'}`}>
                {player.name}
              </h3>
              {variant !== 'compact' && player.nickname && (
                <div className="text-xs font-medium text-slate-400">
                  “{player.nickname}”{!hideStats && player.stats?.height ? ` • ${player.stats.height}` : ''}
                </div>
              )}
            </div>
            {!hideRatings && player.ovr !== undefined && (
              <div className="flex shrink-0 flex-col items-center rounded-xl border border-amber-400/40 bg-slate-950/90 px-2.5 py-1">
                <span className="font-mono-num text-xl font-extrabold leading-none text-amber-400 sm:text-2xl">
                  {player.ovr}
                </span>
                <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400">OVR</span>
              </div>
            )}
          </div>

          {variant !== 'compact' && !hideStats && player.stats && (
            <>
              {player.statsSeason && (
                <div className="mt-2.5 flex items-center justify-center sm:justify-start">
                  <span className="rounded border border-sky-500/35 bg-sky-500/12 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
                    {player.statsSeason} Season{player.stats.gp ? ` • ${player.stats.gp} GP` : ''}
                  </span>
                </div>
              )}
              <div className={`${player.statsSeason ? 'mt-1.5' : 'mt-3'} grid grid-cols-4 gap-1.5`}>
                {[
                  { label: player.statsSeason ? 'PPG' : 'PPG', val: player.stats.ppg.toFixed(1) },
                  { label: player.statsSeason ? 'RPG' : 'RPG', val: player.stats.rpg.toFixed(1) },
                  { label: player.statsSeason ? 'APG' : 'APG', val: player.stats.apg.toFixed(1) },
                  { label: 'RINGS', val: String(player.stats.rings) },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-lg border border-slate-800 bg-slate-950/65 px-2 py-1.5 text-center">
                    <div className="font-mono-num text-sm font-bold text-white sm:text-base">{stat.val}</div>
                    <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">{stat.label}</div>
                  </div>
                ))}
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold text-slate-400 sm:justify-start">
                <span>{player.stats.allStars}x All-Star</span>
                {player.stats.mvps > 0 && <span className="text-amber-300">• {player.stats.mvps}x MVP</span>}
                {player.stats.dpoys > 0 && <span className="text-sky-300">• {player.stats.dpoys}x DPOY</span>}
                <span>• Draft {player.stats.draftYear}</span>
                {pricePaid !== undefined && (
                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono-num text-emerald-300">
                    Paid ${pricePaid}
                  </span>
                )}
              </div>
            </>
          )}
          {variant !== 'compact' && hideStats && pricePaid !== undefined && (
            <div className="mt-2.5 flex justify-center sm:justify-start">
              <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono-num text-[11px] font-semibold text-emerald-300">
                Paid ${pricePaid}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
