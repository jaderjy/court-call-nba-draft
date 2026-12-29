import { useState, useEffect } from 'react';
import { HelpCircle, Star, Trophy, Award, ShieldQuestion } from 'lucide-react';
import { PublicPlayer } from '../types';
import { PlayerCaricature } from './PlayerCaricature';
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

function isLightHex(hex: string) {
  const clean = String(hex || '').replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 >= 155;
}

// NBA.com returns a blank grey silhouette PNG (HTTP 200, 12,430 bytes) for these 52 legend IDs.
// Render crisp custom colored SVG jerseys directly instead of waiting for a broken image.
const SILHOUETTE_NBA_IDS = new Set([
  2, 84, 96, 109, 121, 177, 246, 296, 317, 467, 469, 714, 717, 892, 896, 897,
  899, 913, 965, 979, 1451, 1536, 1712, 1740, 1885, 1888, 1890, 1905, 1952,
  2072, 2198, 2202, 2203, 2243, 2246, 2430, 2478, 2545, 76015, 76210, 76444,
  76632, 76673, 77193, 77322, 77438, 77626, 101115, 101126, 200750, 201141, 201934,
]);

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
  const hasRealPhoto = Boolean(player.nbaId && !SILHOUETTE_NBA_IDS.has(Number(player.nbaId)));
  const headshotUrl = hasRealPhoto
    ? `https://cdn.nba.com/headshots/nba/latest/1040x760/${player.nbaId}.png`
    : null;

  if (avatarMode === 'caricatures') {
    return <PlayerCaricature player={player} size={size} />;
  }

  if (avatarMode === 'headshots' && headshotUrl && !imgFailed) {
    return (
      <div
        className={`relative shrink-0 overflow-hidden rounded-md border border-[#D6D3CB] shadow-2xs ${sizeClass}`}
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
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-[#D6D3CB] shadow-2xs ${sizeClass}`}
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
            fontFamily="Barlow Condensed, sans-serif"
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
          fontFamily="IBM Plex Mono, monospace"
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
      <div className={`relative overflow-hidden rounded-md border border-[#D6D3CB] bg-[#FFFFFF] ${isCompact ? 'p-3' : 'p-5'}`}>
        <div className="relative flex flex-col items-center text-center">
          <div className={`flex items-center gap-1.5 rounded-full border border-[#D97706]/50 bg-[#FEF3C7] font-bold uppercase tracking-[0.2em] text-[#141413] ${isCompact ? 'mb-2 px-2 py-0.5 text-[9px]' : 'mb-3 px-3 py-1 text-[11px]'}`}>
            <HelpCircle className={isCompact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
            Blind Clue Mystery
          </div>

          <div className={`flex items-center justify-center rounded-md border border-dashed border-[#C8C4BA] bg-[#F4F3EE] ${isCompact ? 'mb-2.5 h-12 w-12' : 'mb-4 h-24 w-24'}`}>
            <span className={`font-display font-bold text-[#141413] ${isCompact ? 'text-2xl' : 'text-5xl'}`}>?</span>
          </div>

          <div className={`w-full ${isCompact ? 'space-y-1.5' : 'space-y-2.5'}`}>
            {clues.map((clue, idx) => (
              <div
                key={idx}
                className={`rounded-md border text-left ${isCompact ? 'px-2.5 py-2' : 'px-4 py-3'} ${
                  idx === 0
                    ? 'border-[#D6D3CB] bg-[#F4F3EE] text-[#141413]'
                    : 'border-[#D97706]/40 bg-[#FEF3C7] text-[#141413]'
                }`}
              >
                <div className={`mb-0.5 font-bold uppercase tracking-[0.18em] text-[#141413] ${isCompact ? 'text-[9px]' : 'text-[10px]'}`}>
                  {idx === 0 ? 'Primary Clue' : `Bonus Clue #${idx}`}
                </div>
                <p className={`font-semibold leading-snug ${isCompact ? 'text-xs sm:text-sm' : 'text-base sm:text-lg'}`}>
                  “{clue}”
                </p>
              </div>
            ))}
          </div>

          {!isCompact && (
            <div className="mt-3 text-[11px] font-medium text-[#52525B]">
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
      <div className="relative overflow-hidden rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 shadow-xs">
        <div className="relative flex flex-col items-center">
          <div className="mb-3 flex items-center gap-2 rounded-full border border-[#D97706]/50 bg-[#FEF3C7] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-[#141413]">
            <ShieldQuestion className="h-3.5 w-3.5" />
            Mystery Stat Sheet
          </div>

          <div className="mb-3 flex items-center gap-3">
            <div className="flex h-16 w-16 items-center justify-center rounded-md border border-[#D6D3CB] bg-[#F4F3EE] font-display text-3xl font-bold text-[#141413]">
              ???
            </div>
            <div>
              <div className="font-display text-2xl font-bold uppercase tracking-wider text-[#141413]">
                Redacted Player
              </div>
              <div className="text-xs font-semibold text-[#141413]">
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
              <div key={item.label} className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] p-2.5 text-center">
                <div className="font-mono-num text-2xl font-extrabold text-[#141413]">{item.val}</div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#52525B]">{item.label}</div>
              </div>
            ))}
          </div>

          <div className="mt-2.5 flex flex-wrap justify-center gap-2">
            <span className="flex items-center gap-1 rounded-md border border-[#D97706]/50 bg-[#FEF3C7] px-2.5 py-1 text-xs font-bold text-[#141413]">
              <Trophy className="h-3.5 w-3.5" /> {s?.rings} Rings
            </span>
            <span className="flex items-center gap-1 rounded-md border border-[#D6D3CB] bg-[#DCFCE7] px-2.5 py-1 text-xs font-bold text-[#15803D]">
              <Star className="h-3.5 w-3.5" /> {s?.allStars}x All-Star
            </span>
            <span className="flex items-center gap-1 rounded-md border border-[#D97706]/50 bg-[#FEF3C7] px-2.5 py-1 text-xs font-bold text-[#141413]">
              <Award className="h-3.5 w-3.5" /> {s?.mvps} MVP • {s?.dpoys} DPOY
            </span>
          </div>

          {player.displayClues && player.displayClues.length > 0 && (
            <div className="mt-3 w-full rounded-md border border-[#D97706]/50 bg-[#FEF3C7] px-3 py-2 text-center text-sm font-medium text-[#141413]">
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
      ? 'border-[#FCD34D] bg-[#FEF3C7] text-[#92400E]'
      : player.tier === 'A'
      ? 'border-[#86EFAC] bg-[#DCFCE7] text-[#15803D]'
      : player.tier === 'B'
      ? 'border-[#D6D3CB] bg-[#E8E6DF] text-[#141413]'
      : 'border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C]';

  const gradeClass =
    gradeTone === 'emerald'
      ? 'border-[#86EFAC] bg-[#DCFCE7] text-[#15803D]'
      : gradeTone === 'red'
      ? 'border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C]'
      : gradeTone === 'amber'
      ? 'border-[#FCD34D] bg-[#FEF3C7] text-[#92400E]'
      : 'border-[#D6D3CB] bg-[#E8E6DF] text-[#141413]';

  return (
    <div
      className={`relative overflow-hidden rounded-md border border-[#D6D3CB] bg-[#F4F3EE] ${
        variant === 'compact' ? 'p-2.5' : 'p-3.5 sm:p-4'
      }`}
    >
      {/* Thin team-color top accent stripe */}
      <div
        className="absolute inset-x-0 top-0 h-1"
        style={{ background: accent }}
      />

      <div className={`flex ${variant === 'compact' ? 'items-center gap-2.5' : 'items-start gap-3.5'}`}>
        <div className={variant === 'stage' ? 'auction-portrait' : 'shrink-0'}>
          <PlayerAvatar player={player} size={variant === 'compact' ? 'sm' : 'md'} />
        </div>

        <div className="min-w-0 flex-1 text-left">
          <div className={`mb-1 flex flex-wrap items-center gap-1 ${variant === 'stage' ? 'auction-player-meta' : ''}`}>
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                isLightHex(accent) ? 'border border-[#D6D3CB] text-[#141413]' : 'text-white'
              }`}
              style={{ backgroundColor: accent }}
            >
              {player.team} #{player.jersey}
            </span>
            <span className="rounded border border-[#D6D3CB] bg-[#FFFFFF] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#141413]">
              {(player.eligiblePos || [player.primaryPos]).join(' / ')}
            </span>
            {player.seasonLabel && (
              <span className="border border-[#D97706]/50 bg-[#FEF3C7] px-1.5 py-0.5 font-mono-num text-[10px] font-bold uppercase text-[#141413]">
                {player.seasonLabel}
              </span>
            )}
            {!hideRatings && player.tier && (
              <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${tierColor}`}>
                Tier {player.tier}
              </span>
            )}
            {player.archetype && (
              <span className="border border-[#141413] bg-[#141413] px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase tracking-wide text-[#FDE68A]">
                {player.archetype}
              </span>
            )}
            {gradeTag && (
              <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${gradeClass}`}>
                {gradeTag}
              </span>
            )}
          </div>

          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <h3 className={`font-display font-bold leading-tight text-[#141413] ${variant === 'stage' ? 'auction-player-name' : variant === 'compact' ? 'truncate text-lg uppercase' : 'line-clamp-2 text-xl uppercase sm:truncate sm:text-[26px]'}`}>
                {player.name}
              </h3>
              {variant !== 'compact' && (
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#52525B]">
                  {player.nickname && <span>“{player.nickname}”</span>}
                  {!hideStats && player.stats?.height && (
                    <span>{player.nickname ? '• ' : ''}{player.stats.height}</span>
                  )}
                  {!hideStats && player.statsSeason && (
                    <span className="rounded border border-[#D97706]/50 bg-[#FEF3C7] px-1.5 py-0 text-[10px] font-semibold text-[#141413]">
                      {player.statsSeason}{player.stats?.gp ? ` • ${player.stats.gp} GP` : ''}
                    </span>
                  )}
                </div>
              )}
            </div>
            {!hideRatings && player.ovr !== undefined && (
              <div className="flex shrink-0 flex-col items-center rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-2 py-1">
                <span className="font-mono-num text-xl font-extrabold leading-none text-[#141413]">
                  {player.ovr}
                </span>
                <span className="text-[8px] font-bold uppercase tracking-widest text-[#52525B]">OVR</span>
              </div>
            )}
          </div>

          {variant !== 'compact' && !hideStats && player.stats && (
            <>
              <div className={`mt-2.5 grid grid-cols-4 gap-1 sm:gap-1.5 ${variant === 'stage' ? 'auction-stat-line' : ''}`}>
                {[
                  { label: 'PPG', val: player.stats.ppg.toFixed(1) },
                  { label: 'RPG', val: player.stats.rpg.toFixed(1) },
                  { label: 'APG', val: player.stats.apg.toFixed(1) },
                  { label: 'RINGS', val: String(player.stats.rings) },
                ].map((stat) => (
                  <div key={stat.label} className="min-w-0 rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-1 py-1 text-center sm:px-1.5">
                    <div className="font-mono-num text-xs font-bold text-[#141413] sm:text-sm">{stat.val}</div>
                    <div className="text-[8px] font-semibold uppercase tracking-wide text-[#52525B] sm:text-[9px] sm:tracking-wider">{stat.label}</div>
                  </div>
                ))}
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-medium text-[#52525B]">
                <span>{player.stats.allStars}x AS</span>
                {player.stats.mvps > 0 && <span className="text-[#141413]">• {player.stats.mvps}x MVP</span>}
                {player.stats.dpoys > 0 && <span className="text-[#141413]">• {player.stats.dpoys}x DPOY</span>}
                <span>• Draft {player.stats.draftYear}</span>
                {pricePaid !== undefined && (
                  <span className="rounded bg-[#DCFCE7] px-1.5 py-0.5 font-mono-num text-[#15803D]">
                    Paid ${pricePaid}
                  </span>
                )}
              </div>
            </>
          )}
          {variant !== 'compact' && hideStats && pricePaid !== undefined && (
            <div className="mt-2">
              <span className="rounded bg-[#DCFCE7] px-1.5 py-0.5 font-mono-num text-[11px] font-semibold text-[#15803D]">
                Paid ${pricePaid}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
