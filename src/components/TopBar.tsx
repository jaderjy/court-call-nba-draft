import { copyText } from '../utils/copyText';
import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Home,
  LayoutGrid,
  LogIn,
  LogOut,
  Moon,
  Palette,
  Pause,
  Play,
  Settings,
  Shirt,
  Sun,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { computeDailyTriggerY, getActiveHomeSection } from '../../shared/navScroll.js';
import type { PresenceInfo } from './HomeScreen';
import { MODE_META, RoomState } from '../types';
import { useAvatarMode, useStreamerMode } from '../utils/avatarPrefs';
import { LIGHT_THEME_ENABLED, useThemeMode } from '../utils/themePrefs';
import { useAuth } from '../utils/authContext';
import { useDailyStatus } from '../utils/dailyStatus';
import { Final24BuzzerIcon, HoopBrandMark } from './EditorialGraphics';
import { CONTAINER } from '../utils/layout';
import { loadAccountSettings, loadAuthPages, loadDailyCap, loadFinal24, loadGmProfile, loadGuidePages, loadRankings } from '../utils/preloadRoutes';

interface TopBarProps {
  room: RoomState | null;
  muted: boolean;
  onToggleMute: () => void;
  onLeave: () => void;
  onReturnToLobby?: () => void;
  onTogglePause?: () => void;
  inSoloView?: boolean;
  soloView?: string;
  presence?: PresenceInfo | null;
  onNavigateSolo?: (view: 'home' | 'rankings' | 'final-24' | 'deep-cut' | 'daily-cap' | 'how-to-play' | 'login' | 'account') => void;
  onNavigatePath?: (path: string) => void;
}

function HoopLogoMark() { return <HoopBrandMark className="eb-brandmark" />; }

export function TopBar({
  room,
  muted,
  onToggleMute,
  onLeave,
  onReturnToLobby,
  onTogglePause,
  soloView = 'home',
  presence,
  onNavigateSolo,
  onNavigatePath,
}: TopBarProps) {
  const [copied, setCopied] = useState<'ok' | 'blocked' | false>(false);
  const [avatarMode, setAvatarMode] = useAvatarMode();
  const [streamerMode, setStreamerMode] = useStreamerMode();
  const [theme, toggleTheme] = useThemeMode();
  const { user, profile, loading: authLoading, logout } = useAuth();
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [dailyMenuOpen, setDailyMenuOpen] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const dailyMenuRef = useRef<HTMLDivElement | null>(null);
  const [homeSection, setHomeSection] = useState<'draft' | 'daily'>('draft');
  const headerRef = useRef<HTMLElement | null>(null);
  const { dailyNumber, dynastyDone, f24Done, playedCount, allPlayed } = useDailyStatus();
  const showPresenceCount = Boolean(presence && presence.online >= 25);

  useEffect(() => {
    setAvatarBroken(false);
  }, [profile?.avatarUrl]);

  useEffect(() => {
    if (!accountMenuOpen && !dailyMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAccountMenuOpen(false);
        setDailyMenuOpen(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (accountMenuOpen && accountMenuRef.current && !accountMenuRef.current.contains(target)) {
        setAccountMenuOpen(false);
      }
      if (dailyMenuOpen && dailyMenuRef.current && !dailyMenuRef.current.contains(target)) {
        setDailyMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClick);
    };
  }, [accountMenuOpen, dailyMenuOpen]);

  const getScrollBehavior = (): ScrollBehavior =>
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ? 'auto'
      : 'smooth';

  const getDailyMetrics = () => {
    const el = document.getElementById('daily-games');
    if (!el) return null;
    const headerHeight = headerRef.current?.getBoundingClientRect().height || 64;
    const sectionTopDoc = el.getBoundingClientRect().top + window.scrollY;
    const scrollHeight = document.documentElement.scrollHeight;
    const clientHeight = window.innerHeight;
    return { sectionTopDoc, headerHeight, scrollHeight, clientHeight };
  };

  useEffect(() => {
    if (room || soloView !== 'home') return;
    const syncSection = () => {
      const m = getDailyMetrics();
      if (!m) {
        setHomeSection('draft');
        return;
      }
      setHomeSection(
        getActiveHomeSection({
          scrollY: window.scrollY,
          ...m,
          margin: 12,
        })
      );
    };
    syncSection();
    window.addEventListener('scroll', syncSection, { passive: true });
    window.addEventListener('resize', syncSection, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSection) : null;
    if (ro) {
      ro.observe(document.body);
      const target = document.getElementById('daily-games');
      if (target) ro.observe(target);
    }
    return () => {
      window.removeEventListener('scroll', syncSection);
      window.removeEventListener('resize', syncSection);
      ro?.disconnect();
    };
  }, [room, soloView]);

  const jumpToDraft = () => {
    setHomeSection('draft');
    const behavior = getScrollBehavior();
    if (soloView !== 'home' && onNavigateSolo) {
      onNavigateSolo('home');
      window.setTimeout(() => {
        window.scrollTo({ top: 0, behavior });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior });
    }
  };

  const scrollToDailySection = () => {
    const behavior = getScrollBehavior();
    const m = getDailyMetrics();
    if (m) {
      const top = computeDailyTriggerY({ ...m, margin: 12 });
      window.scrollTo({ top, behavior });
    } else {
      document.getElementById('daily-games')?.scrollIntoView({ behavior, block: 'start' });
    }
  };

  const jumpToDaily = () => {
    setHomeSection('daily');
    if (soloView !== 'home' && onNavigateSolo) {
      onNavigateSolo('home');
      window.setTimeout(scrollToDailySection, 60);
    } else {
      scrollToDailySection();
    }
  };

  const handleCopyInvite = async () => {
    if (!room) return;
    const baseUrl = room.publicUrl || window.location.origin;
    const url = `${baseUrl}/?room=${room.code}`;
    const ok = await copyText(url, { maskFallback: streamerMode });
    if (!ok) {
      if (streamerMode) {
        setCopied('blocked');
        setTimeout(() => setCopied(false), 1800);
      }
      return;
    }
    setCopied('ok');
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <header ref={headerRef} className={`app-masthead nc-masthead sticky top-0 z-40 w-full${room ? ' is-room' : ''}`}>
      <div className={`${CONTAINER} nc-nav-inner flex h-16 items-center justify-between gap-2`}>
        {/* Brand + Mode Tabs */}
        <div className="eb-nav-left flex min-w-0 items-center">
          {!room ? (
            <a
              href="/"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  onLeave();
                }
              }}
              className="eb-brand flex shrink-0 items-center gap-2.5 text-left focus:outline-none"
              title="HoopDuel Home"
            >
              <HoopLogoMark />
              <span className="inline-flex items-start">
                <span className="eb-brand-word eb-display">HoopDuel</span>
                <span className="relative inline-flex items-center justify-center select-none border border-[#f97316]/[0.38] bg-[#f97316]/[0.12] text-[#fb923c] font-['IBM_Plex_Mono',monospace] text-[10px] font-semibold uppercase leading-none tracking-[0.1em] rounded-[3.5px] py-[2px] px-[3.5px] -top-[10px] ml-[1px]">
                  <span className="block -mr-[0.1em]">Beta</span>
                </span>
              </span>
            </a>
          ) : (
            <button
              onClick={onLeave}
              className="eb-brand flex shrink-0 items-center gap-2.5 text-left focus:outline-none"
              title="HoopDuel Home"
            >
              <HoopLogoMark />
              <span className="hidden items-start sm:inline-flex">
                <span className="eb-brand-word eb-display">HoopDuel</span>
                <span className="relative inline-flex items-center justify-center select-none border border-[#f97316]/[0.38] bg-[#f97316]/[0.12] text-[#fb923c] font-['IBM_Plex_Mono',monospace] text-[10px] font-semibold uppercase leading-none tracking-[0.1em] rounded-[3.5px] py-[2px] px-[3.5px] -top-[10px] ml-[1px]">
                  <span className="block -mr-[0.1em]">Beta</span>
                </span>
              </span>
            </button>
          )}

          {!room && onNavigateSolo && (
            <nav className="eb-nav-links" aria-label="Primary navigation">
              {([
                { id: 'draft' as const, href: '/', label: 'Draft' },
                { id: 'daily' as const, href: '/#daily-games', label: 'Daily' },
                { id: 'rankings' as const, href: '/rankings', label: 'Rankings' },
                { id: 'how-to-play' as const, href: '/how-to-play', label: 'How to Play' },
              ]).map((tab) => {
                const active =
                  tab.id === 'draft'
                    ? soloView === '1v1-nba-draft' || (soloView === 'home' && homeSection === 'draft')
                    : tab.id === 'daily'
                    ? soloView === 'final-24' || soloView === 'deep-cut' || soloView === 'daily-cap' || (soloView === 'home' && homeSection === 'daily')
                    : soloView === tab.id;
                const ariaCurrent = active
                  ? soloView === 'home' && (tab.id === 'draft' || tab.id === 'daily')
                    ? 'location'
                    : 'page'
                  : undefined;
                const warmNav = () => {
                  if (tab.id === 'daily') {
                    void loadFinal24().catch(() => {});
                    void loadDailyCap().catch(() => {});
                  } else if (tab.id === 'rankings') {
                    void loadRankings().catch(() => {});
                  } else if (tab.id === 'how-to-play') {
                    void loadGuidePages().catch(() => {});
                  }
                };
                return (
                  <a
                    key={tab.id}
                    href={tab.href}
                    aria-current={ariaCurrent}
                    onPointerEnter={warmNav}
                    onFocus={warmNav}
                    onTouchStart={warmNav}
                    onClick={(e) => {
                      if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                        e.preventDefault();
                        if (tab.id === 'draft') jumpToDraft();
                        else if (tab.id === 'daily') jumpToDaily();
                        else onNavigateSolo(tab.id);
                      }
                    }}
                    className={`eb-nav-link flex h-full items-center border-b-2 transition ${
                      active
                        ? 'eb-nav-current'
                        : 'border-transparent'
                    }`}
                  >
                    {tab.label}
                  </a>
                );
              })}
            </nav>
          )}
        </div>

        {/* Active Room Info */}
        {room && (
          <div className="hidden items-center gap-2 md:flex">
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium"
              style={{
                borderColor: 'rgba(59, 130, 246, 0.36)',
                background: 'var(--surface-pill)',
                color: 'var(--text-primary)',
              }}
            >
              <span className="font-semibold">{MODE_META[room.settings.mode].short}</span>
              {room.settings.mode !== 'deep-cut-duel' && (
                <>
                  <span style={{ color: 'var(--text-tertiary)' }}>·</span>
                  <span className="font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                    {room.settings.rosterSize} players · {room.settings.positionMode === 'flex' ? 'G/G/F/F/C' : 'PG–C'}
                  </span>
                </>
              )}
            </span>
            {room.spectatorsCount > 0 && (
              <span
                className="flex items-center gap-1 rounded-full border px-2.5 py-1 font-mono-num text-[11px] font-medium"
                style={{
                  borderColor: 'rgba(59, 130, 246, 0.36)',
                  background: 'var(--surface-pill)',
                  color: 'var(--text-primary)',
                }}
              >
                <Users className="h-3 w-3" /> {room.spectatorsCount}
              </span>
            )}
          </div>
        )}

        {/* Right Controls */}
        <div className="eb-nav-controls flex shrink-0 items-center">
          {showPresenceCount && (
            <span className={room ? 'eb-presence nc-room-presence' : 'eb-presence'} role="status" aria-live="polite">
              <span className="eb-online-dot" aria-hidden="true" />
              <span className="font-mono-num">{presence?.online} online</span>
            </span>
          )}
          {!room && (
            <div ref={dailyMenuRef} className="eb-daily-pill-wrap">
              <button
                type="button"
                aria-expanded={dailyMenuOpen}
                aria-haspopup="menu"
                onPointerEnter={() => {
                  void loadFinal24().catch(() => {});
                  void loadDailyCap().catch(() => {});
                }}
                onFocus={() => {
                  void loadFinal24().catch(() => {});
                  void loadDailyCap().catch(() => {});
                }}
                onTouchStart={() => {
                  void loadFinal24().catch(() => {});
                  void loadDailyCap().catch(() => {});
                }}
                onClick={() => {
                  setAccountMenuOpen(false);
                  setDailyMenuOpen((v) => !v);
                }}
                className="eb-daily-pill font-mono-num"
                title={`Daily #${dailyNumber} · ${playedCount}/2 played`}
              >
                <span className={`eb-daily-pill-dot${allPlayed ? ' is-done' : ''}`} aria-hidden="true" />
                <span>Daily #{dailyNumber}</span>
                <ChevronDown className="eb-daily-pill-chev" aria-hidden="true" />
              </button>
              {dailyMenuOpen && (
                <div role="menu" aria-label={`Daily #${dailyNumber} menu`} className="eb-daily-dropdown">
                  <div className={`eb-daily-dropdown-head${allPlayed ? ' is-complete' : ''}`}>
                    <span>DAILY #{dailyNumber}</span>
                    <span>{playedCount}/2 PLAYED</span>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setDailyMenuOpen(false);
                      if (onNavigateSolo) onNavigateSolo('daily-cap');
                      else jumpToDaily();
                    }}
                    className="eb-daily-dropdown-row"
                  >
                    <span className="eb-daily-dropdown-left">
                      <span className="eb-daily-dropdown-ico is-dynasty" aria-hidden="true">
                        <Trophy className="h-3.5 w-3.5" />
                      </span>
                      <span>
                        <span className="eb-daily-dropdown-title">$15 Dynasty</span>
                        <span className="eb-daily-dropdown-sub">$15 Cap · 4 rounds</span>
                      </span>
                    </span>
                    <span className={`eb-daily-dropdown-state${dynastyDone ? ' is-done' : ''}`}>
                      {dynastyDone ? '✓ Played' : 'Play →'}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setDailyMenuOpen(false);
                      if (onNavigateSolo) onNavigateSolo('final-24');
                      else jumpToDaily();
                    }}
                    className="eb-daily-dropdown-row is-f24"
                  >
                    <span className="eb-daily-dropdown-left">
                      <span className="eb-daily-dropdown-ico is-f24" aria-hidden="true">
                        <Final24BuzzerIcon className="h-4 w-4" />
                      </span>
                      <span>
                        <span className="eb-daily-dropdown-title">Final 24</span>
                        <span className="eb-daily-dropdown-sub">Down 2 · Daily clutch situation</span>
                      </span>
                    </span>
                    <span className={`eb-daily-dropdown-state is-f24${f24Done ? ' is-done' : ''}`}>
                      {f24Done ? '✓ Played' : 'Play →'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}
          {room && (
            <button
              onClick={handleCopyInvite}
              className="flex h-9 items-center gap-1.5 rounded-md border px-2.5 font-mono-num text-[11px] font-semibold transition sm:text-xs"
              style={{
                borderColor: 'rgba(59, 130, 246, 0.45)',
                background: 'var(--surface-pill)',
                color: 'var(--text-primary)',
              }}
              title={room.playStyle === 'local' || room.phase !== 'lobby' || room.managers.length >= 6 ? 'Copy spectator link' : 'Copy invite link'}
            >
              <span
                className="hidden text-[10px] font-medium uppercase sm:inline"
                style={{ color: 'var(--text-secondary)' }}
              >
                Code
              </span>
              <span className="tracking-wider sm:tracking-widest">
                {copied === 'blocked' ? 'Copy blocked' : streamerMode ? '••••' : room.code}
              </span>
              {copied === 'ok' ? (
                <Check className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent-success)' }} />
              ) : (
                <Copy className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-secondary)' }} />
              )}
            </button>
          )}

          {room && onTogglePause && (
            <button
              onClick={onTogglePause}
              className="flex h-9 min-w-[36px] items-center justify-center gap-1 whitespace-nowrap rounded-md border px-2 text-[11px] font-medium transition sm:min-w-[88px] sm:px-2.5"
              style={
                room.clockPaused
                  ? {
                      borderColor: 'rgba(229, 181, 79, 0.5)',
                      background: 'color-mix(in srgb, var(--accent-gold) 18%, var(--surface-card))',
                      color: 'var(--text-primary)',
                    }
                  : {
                      borderColor: 'var(--border-subtle)',
                      background: 'var(--surface-card)',
                      color: 'var(--text-primary)',
                    }
              }
              title={room.clockPaused ? 'Resume draft clock' : 'Pause draft clock'}
              aria-label={room.clockPaused ? 'Resume draft clock' : 'Pause draft clock'}
            >
              {room.clockPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{room.clockPaused ? 'Resume' : 'Pause'}</span>
            </button>
          )}

          {room && onReturnToLobby && (
            <button
              onClick={onReturnToLobby}
              className="flex h-9 min-w-[36px] items-center justify-center gap-1 rounded-md border px-2 text-[11px] font-medium transition sm:px-2.5"
              style={{
                borderColor: 'var(--border-subtle)',
                background: 'var(--surface-card)',
                color: 'var(--text-primary)',
              }}
              title="Return everyone to Lobby"
              aria-label="Return to Lobby"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Lobby</span>
            </button>
          )}

          {room && (
            <button
              onClick={() => setStreamerMode(!streamerMode)}
              className="hidden h-9 w-9 items-center justify-center rounded-md border transition sm:flex"
              style={
                streamerMode
                  ? {
                      borderColor: 'var(--accent-court)',
                      background: 'var(--accent-court)',
                      color: 'var(--primary-ink)',
                    }
                  : {
                      borderColor: 'var(--border-subtle)',
                      background: 'var(--surface-card)',
                      color: 'var(--text-secondary)',
                    }
              }
              title={streamerMode ? 'Room code hidden' : 'Hide room code'}
              aria-label="Toggle Streamer Mode"
            >
              {streamerMode ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          )}

          {LIGHT_THEME_ENABLED && (
            <button
              type="button"
              onClick={toggleTheme}
              className="eb-icon-btn"
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              setAvatarMode(avatarMode === 'caricatures' ? 'jerseys' : 'caricatures')
            }
            className="eb-icon-btn"
            title={
              avatarMode === 'caricatures'
                ? 'Player style: Art (click for Jerseys)'
                : 'Player style: Jerseys (click for Art)'
            }
            aria-label="Toggle player avatar style"
          >
            {avatarMode === 'caricatures' ? (
              <Palette className="h-4 w-4" />
            ) : (
              <Shirt className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="eb-icon-btn"
            aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
          >
            {muted ? <VolumeX className="h-4 w-4 text-[#EF4444]" /> : <Volume2 className="h-4 w-4" />}
          </button>

          {!room && onNavigateSolo && (
            authLoading ? (
              <span
                className="eb-login-btn"
                style={{ visibility: 'hidden' }}
                aria-hidden="true"
              >
                <LogIn className="eb-login-btn-icon h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Log in</span>
              </span>
            ) : user ? (
              <div ref={accountMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((v) => !v)}
                  onPointerEnter={() => { void loadAccountSettings().catch(() => {}); }}
                  onFocus={() => { void loadAccountSettings().catch(() => {}); }}
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="menu"
                  aria-label="Account menu"
                  title={profile?.displayName || user.email}
                  className="eb-account-btn hd-tactile-btn"
                >
                  {profile?.avatarUrl && !avatarBroken ? (
                    <img
                      src={profile.avatarUrl}
                      alt=""
                      onError={() => setAvatarBroken(true)}
                      className="eb-account-avatar-img"
                    />
                  ) : (
                    ((profile?.displayName || user.email || 'H').trim().slice(0, 2)).toUpperCase()
                  )}
                </button>
                {accountMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 top-[calc(100%+8px)] z-50 w-52 overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-card)] py-1 shadow-lg"
                  >
                    <div className="border-b border-[var(--border-subtle)] px-3 py-2">
                      <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                        {profile?.displayName || 'Hooper'}
                      </div>
                      <div className="truncate text-[11px] text-[var(--text-tertiary)]">
                        {profile?.handle ? `@${profile.handle}` : user.email}
                      </div>
                    </div>
                    {profile?.handle && onNavigatePath && (
                      <a
                        href={`/gm/${encodeURIComponent(profile.handle)}`}
                        role="menuitem"
                        onPointerEnter={() => { void loadGmProfile().catch(() => {}); }}
                        onClick={(e) => {
                          if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                            e.preventDefault();
                            setAccountMenuOpen(false);
                            onNavigatePath(`/gm/${encodeURIComponent(profile.handle!)}`);
                          }
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
                      >
                        <Shirt className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                        GM Profile (@{profile.handle})
                      </a>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        onNavigateSolo('account');
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-[var(--text-primary)] transition hover:bg-[var(--surface-hover)]"
                    >
                      <Settings className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                      Account settings
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={async () => {
                        setAccountMenuOpen(false);
                        await logout();
                        onNavigateSolo('home');
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-[#EF4444] transition hover:bg-[#EF4444]/10"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Log out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <a
                href="/login"
                onPointerEnter={() => { void loadAuthPages().catch(() => {}); }}
                onFocus={() => { void loadAuthPages().catch(() => {}); }}
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    onNavigateSolo('login');
                  }
                }}
                className="eb-login-btn hd-tactile-btn"
              >
                <LogIn className="eb-login-btn-icon h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Log in</span>
              </a>
            )
          )}

          {room && (
            <button
              onClick={onLeave}
              className="flex h-9 min-w-[36px] items-center justify-center gap-1 rounded-md border border-transparent bg-transparent px-2 text-[11px] font-medium transition hover:bg-[#EF4444]/12 hover:text-[#EF4444] sm:px-2.5"
              style={{ color: 'var(--text-secondary)' }}
              title="Leave room"
              aria-label="Leave room"
            >
              <Home className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Exit</span>
            </button>
          )}
        </div>
      </div>

    </header>
  );
}