import crypto from 'node:crypto';

export const CANONICAL_ORIGIN = (process.env.CANONICAL_URL || 'https://hoopduel.app').replace(/\/+$/, '');

export function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isStagingHost(req) {
  const hostHeader = String(req.get('host') || req.hostname || '').toLowerCase().split(':')[0];
  return hostHeader.endsWith('.run.app') || hostHeader.endsWith('.onrender.com');
}

const FORMATS_LIST = [
  { id: 'open-auction', title: 'Open Auction', desc: 'Live bidding war on visible players with a $20 cap and shot clock.' },
  { id: 'blind-clue', title: 'Blind Auction', desc: 'Bid off wordplay clues before player identities are revealed.' },
  { id: 'mystery-stats', title: 'Mystery Stats', desc: 'Draft by box score numbers, rings, draft year, and height with names hidden.' },
  { id: 'sealed-bid', title: 'Sealed Bid', desc: 'Everyone submits one secret bid at once and the highest offer wins.' },
  { id: 'team-auction', title: 'Team Spin', desc: 'Spin a franchise wheel and bid for rights to draft from that team.' },
  { id: 'draft-class-auction', title: 'Draft Class', desc: 'Spin a draft year and bid to pick any available player from that class.' },
  { id: 'salary-cap', title: 'Salary Cap', desc: 'Build a 5–7 man squad off a tiered $1–$5 board under a fixed budget.' },
  { id: 'random-team-snake', title: 'Snake Draft', desc: 'Classic reversing snake draft order where each pick spins a franchise.' },
];

function renderHeader(dailyNumber = 1, activePath = '/') {
  const nav = [
    { href: '/', label: 'Play', active: activePath === '/' || activePath === '/1v1-nba-draft' || activePath === '/final-24' || activePath === '/15-dollar-dynasty' },
    { href: '/rankings', label: 'Rankings', active: activePath === '/rankings' },
    { href: '/how-to-play', label: 'How to Play', active: activePath === '/how-to-play' },
  ];
  return `<header class="app-masthead nc-masthead sticky top-0 z-40">
      <div class="nc-nav-inner mx-auto flex items-center justify-between gap-2">
        <div class="eb-nav-left flex min-w-0 items-center">
          <a href="/" class="eb-brand flex shrink-0 items-center gap-2.5 text-left" title="HoopDuel Home">
            <span class="eb-brand-word eb-display">HoopDuel</span>
          </a>
          <nav class="eb-nav-links" aria-label="Primary navigation">
            ${nav.map((item) => `<a href="${item.href}" class="eb-nav-link flex h-full items-center border-b-2 ${item.active ? 'eb-nav-current' : 'border-transparent'}">${item.label}</a>`).join('\n            ')}
          </nav>
        </div>
        <div class="eb-nav-controls flex shrink-0 items-center gap-2">
          <a href="/#daily-games" class="eb-daily-pill font-mono-num"><i aria-hidden="true"></i>Daily #${escapeHtml(dailyNumber)}</a>
        </div>
      </div>
    </header>`;
}

function renderFooter() {
  return `<footer class="eb-footer">
      <div class="eb-foot-inner">
        <div class="eb-foot-top">
          <div class="eb-foot-left">
            <span class="eb-foot-brand eb-display">HoopDuel</span>
            <span>&copy; ${new Date().getFullYear()} HoopDuel. All rights reserved.</span>
          </div>
          <nav aria-label="Footer navigation" class="eb-foot-links">
            <a href="/how-to-play">Rules</a>
            <a href="/about">About</a>
            <a href="/contact">Contact</a>
            <a href="/privacy">Privacy</a>
            <a href="/terms">Terms</a>
          </nav>
        </div>
        <p class="eb-foot-disclaimer">HoopDuel is an independent fan site and is not affiliated with the NBA, NBPA, or any basketball league. All player names, statistics, and trademarks belong to their respective owners.</p>
      </div>
    </footer>`;
}

function renderShell({ dailyNumber, activePath, mainHtml }) {
  return `<div class="eb-app min-h-screen">
    ${renderHeader(dailyNumber, activePath)}
    ${mainHtml}
    ${renderFooter()}
  </div>`;
}

function renderHomeMain({ h1, dailyNumber, final24DraftActive = false }) {
  const formatItems = FORMATS_LIST.map(
    (f) => `<article class="eb-fmt">
        <div class="eb-fmt-copy">
          <strong>${escapeHtml(f.title)}</strong>
          <span>${escapeHtml(f.desc)}</span>
        </div>
      </article>`
  ).join('\n          ');

  return `<main class="eb-home">
      <section class="eb-hero" aria-labelledby="draft-heading">
        <div class="eb-hero-copy">
          <div class="eb-eyebrow">Live Draft &amp; Daily Trivia</div>
          <h1 class="eb-display" id="draft-heading">${escapeHtml(h1)}</h1>
          <p>Outbid friends or the CPU in live 1v1 NBA auction drafts across 8 distinct formats, then simulate the bracket.</p>
          <div class="eb-hero-ctas">
            <a href="/1v1-nba-draft" class="eb-btn eb-btn-primary">Host a Draft</a>
            <a href="/1v1-nba-draft" class="eb-btn eb-btn-secondary">Quick 1v1</a>
          </div>
        </div>
        <aside class="eb-join-card" aria-label="Join a draft">
          <h2>Join a room</h2>
          <p>Enter a friend&#39;s room code, play vs CPU, or draft on the same screen.</p>
        </aside>
      </section>

      <section id="daily-games" aria-labelledby="modes-heading">
        <div class="eb-sec-head">
          <h2 id="modes-heading">Game Modes <span class="eb-daily-num font-mono-num">/ #${escapeHtml(dailyNumber)}</span></h2>
          <span class="eb-sec-meta">Fresh daily boards at midnight ET</span>
        </div>
        <div class="eb-modes-grid">
          <article class="eb-mode-card eb-draft-card">
            <div class="eb-mode-head">
              <h3 class="eb-display"><a href="/1v1-nba-draft">1v1 NBA Draft</a></h3>
              <span class="eb-pick-pill"><i aria-hidden="true"></i>Live 1v1</span>
            </div>
            <p>Live bidding war under a $20 cap. Fill 5 roster slots from 362 NBA legends across 8 formats.</p>
            <div class="eb-daily-actions">
              <a href="/1v1-nba-draft" class="eb-btn eb-btn-secondary">Play 1v1 Draft</a>
              <a href="/how-to-play" class="eb-lb-link">Rules &amp; 8 formats &rarr;</a>
            </div>
          </article>
          <article class="eb-mode-card eb-shotclock">
            <div class="eb-mode-head">
              <h3 class="eb-display"><a href="/final-24">Final 24</a></h3>
              <span class="eb-ticket-cap font-mono-num">24.0S</span>
            </div>
            <p>${final24DraftActive ? 'Down 2 · Pick 3 teammates and call the last shot.' : 'Down 2 with 24 seconds left. Recall 3 players, call the play, and run 5v5 live against a classic defense.'}</p>
            <div class="eb-daily-actions">
              <a href="/final-24" class="eb-btn eb-btn-secondary">Play Today</a>
              <a href="/rankings?game=final24" class="eb-lb-link">Leaderboard &rarr;</a>
            </div>
          </article>
          <article class="eb-mode-card eb-dynasty">
            <div class="eb-mode-head">
              <h3 class="eb-display"><a href="/15-dollar-dynasty">$15 Dynasty</a></h3>
              <span class="eb-ticket-cap font-mono-num">$15 CAP</span>
            </div>
            <p>Draft five under $15 with hidden ratings and coach a Best-of-7, 4-round playoff run.</p>
            <div class="eb-daily-actions">
              <a href="/15-dollar-dynasty" class="eb-btn eb-btn-secondary">Build My Five</a>
              <a href="/rankings?game=dynasty" class="eb-lb-link">Leaderboard &rarr;</a>
            </div>
          </article>
        </div>
      </section>

      <section aria-labelledby="formats-heading">
        <details class="eb-formats-disclosure" open>
          <summary class="eb-sec-head eb-formats-summary">
            <h2 id="formats-heading">8 Draft Formats</h2>
            <span class="eb-sec-meta">Uniform rules &middot; Pick a format in the lobby</span>
            <span class="eb-format-toggle">Show formats</span>
          </summary>
          <div class="eb-formats">
            ${formatItems}
          </div>
        </details>
      </section>

      <section class="eb-guide-accordion-wrap" aria-label="How to Play HoopDuel">
        <details class="eb-accordion">
          <summary class="eb-accordion-summary">
            <span>How to Play HoopDuel 1v1 NBA Draft</span>
            <span class="eb-accordion-meta">Rules &amp; Modes</span>
          </summary>
          <div class="eb-accordion-body">
            <div>
              <h3>1v1 Multiplayer Auction Draft</h3>
              <p>Each manager starts with a $20 budget to fill 5 roster slots from the 362 Legends pool across 8 draft formats: Open Auction, Blind Auction, Mystery Stats, Sealed Bid, Team Spin, Draft Class, Salary Cap, and Snake Draft. Once rosters lock, HoopDuel simulates a Best-of-7 bracket using archetype fit, synergy, and rotation minutes.</p>
            </div>
            <div>
              <h3>Final 24 Daily Clutch</h3>
              <p>${final24DraftActive
                ? 'Down 2 with 24 seconds left against a classic NBA defense. Pick 3 teammates across three rounds of four cards, choose who takes the shot, and call the 3 to win or the 2 for overtime. Grades stay hidden until the final screen.'
                : 'Down 2 with 24.0 seconds left against a classic NBA defense. Pair 3 recalled players with 2 locked teammates on G/G/F/F/FLEX, go for the 3 to win or the 2 for overtime, and maximize your win chance across 100 deterministic simulations.'}</p>
            </div>
            <div>
              <h3>$15 Dynasty Mode</h3>
              <p>Build a G/G/F/F/FLEX lineup under a $15 salary cap with ratings hidden. Set pre-tip roles and defensive coverage, make coaching adjustments after Game 2, and recruit a Head Coach, System cards, Free Agents, or a 6th Man through a 4-round playoff bracket.</p>
            </div>
          </div>
          <div class="eb-accordion-footer">
            <a href="/how-to-play">Read full rules &amp; scoring &rarr;</a>
            <a href="/final-24">Play Final 24</a>
            <a href="/15-dollar-dynasty">Play $15 Dynasty</a>
          </div>
        </details>
      </section>
    </main>`;
}

export function getRouteSeoData({
  pathname = '/',
  roomCode = '',
  roomHostName = null,
  origin = CANONICAL_ORIGIN,
  canonicalOrigin = CANONICAL_ORIGIN,
  matchRecap = null,
  gmProfile = null,
  compareRecord = null,
  challengeRecord = null,
  dailyNumber = 1,
  isStaging = false,
  final24DraftActive = false,
}) {
  const cleanPath = (pathname || '/').replace(/\/+$/, '') || '/';
  const cleanCanonical = canonicalOrigin.replace(/\/+$/, '');
  const baseOrigin = (origin || cleanCanonical).replace(/\/+$/, '');

  let status = 200;
  let title = 'HoopDuel — 1v1 NBA Draft Game & Multiplayer Basketball Battle';
  let description = 'Play HoopDuel, a fast 1v1 NBA auction draft and daily basketball trivia game. Outbid friends or the CPU across 8 formats, play Final 24, or build a $15 Dynasty.';
  let canonicalUrl = `${cleanCanonical}/`;
  let imageUrl = `${baseOrigin}/api/og/default.png`;
  let robots = null;
  let rootHtml = '';

  const matchHit = cleanPath.match(/^\/match\/([A-Za-z0-9]+)$/);
  const gmHit = cleanPath.match(/^\/gm\/([^/]+)$/);
  const compareHit = cleanPath.match(/^\/c\/([A-Za-z0-9_-]+)$/);
  const crewHit = cleanPath.match(/^\/league\/([A-Za-z0-9]{1,10})$/);
  const challengeHit = cleanPath.match(/^\/challenge\/([A-Za-z0-9]+)$/);

  if (roomCode) {
    if (roomHostName) {
      const v = crypto.createHash('sha256').update(roomHostName).digest('hex').slice(0, 8);
      title = `Join ${roomHostName}'s draft | HoopDuel`;
      description = `${roomHostName} is hosting a live NBA draft on HoopDuel. Join free in your browser.`;
      imageUrl = `${baseOrigin}/api/og/default.png?room=${encodeURIComponent(roomCode)}&v=${v}`;
    } else {
      title = 'Join a HoopDuel 1v1 NBA Draft Room';
      description = 'Enter this live 1v1 NBA auction draft room on HoopDuel and simulate a Best-of-7 playoff bracket.';
      imageUrl = `${baseOrigin}/api/og/default.png?room=${encodeURIComponent(roomCode)}`;
    }
    canonicalUrl = `${cleanCanonical}/`;
    robots = 'noindex, follow';
    const roomHeading = roomHostName ? `Join ${escapeHtml(roomHostName)}'s draft` : 'Join a HoopDuel Draft Room';
    rootHtml = renderShell({
      dailyNumber,
      activePath: '/',
      mainHtml: `<main class="eb-home">
      <section class="eb-hero-copy">
        <div class="eb-eyebrow">Multiplayer Draft Room</div>
        <h1 class="eb-display">${roomHeading}</h1>
        <p>Enable JavaScript to enter this live 1v1 NBA auction draft lobby and battle for the trophy.</p>
        <div class="eb-hero-ctas"><a href="/" class="eb-btn eb-btn-primary">Back to HoopDuel</a></div>
      </section>
    </main>`,
    });
  } else if (gmHit) {
    const rawHandle = decodeURIComponent(gmHit[1] || '').replace(/^@/, '');
    canonicalUrl = `${cleanCanonical}/gm/${encodeURIComponent(rawHandle)}`;
    if (gmProfile?.profile?.handle && gmProfile.profile.isPublic) {
      const h = gmProfile.profile.handle;
      const rings = gmProfile.stats?.dynasty?.totalRings ?? 0;
      const isDraftStats = gmProfile.stats?.final24?.scoringVersion === 'f24-draft-v1';
      const bestF24 = isDraftStats
        ? String(Math.round(Number(gmProfile.stats?.final24?.bestScore || 0)))
        : `${Number(gmProfile.stats?.final24?.bestScore || 0).toFixed(1)} pts`;
      title = `${gmProfile.profile.displayName} (@${h}) — GM Profile | HoopDuel`;
      description = `Final 24 best ${bestF24} · ${rings} Dynasty ${rings === 1 ? 'ring' : 'rings'} · ${gmProfile.streak?.currentStreak ?? 0}-day streak on HoopDuel.`;
      imageUrl = `${baseOrigin}/api/og/gm/${encodeURIComponent(h)}.png`;
      robots = 'index, follow';
      rootHtml = renderShell({
        dailyNumber,
        activePath: '/rankings',
        mainHtml: `<main class="eb-home"><section class="eb-hero-copy"><div class="eb-eyebrow">GM Profile</div><h1 class="eb-display">${escapeHtml(gmProfile.profile.displayName)} (@${escapeHtml(h)})</h1><p>${escapeHtml(description)}</p></section></main>`,
      });
    } else {
      status = 404;
      robots = 'noindex, nofollow';
      title = 'GM profile unavailable | HoopDuel';
      description = 'This GM profile does not exist or is set to private.';
      imageUrl = `${baseOrigin}/api/og/default.png`;
      rootHtml = renderShell({
        dailyNumber,
        activePath: '/',
        mainHtml: `<main class="eb-home"><h1 class="eb-display">GM profile unavailable</h1><p>This GM profile does not exist or is private.</p><a href="/">Back to HoopDuel</a></main>`,
      });
    }
  } else if (compareHit) {
    const tok = compareHit[1];
    canonicalUrl = `${cleanCanonical}/c/${encodeURIComponent(tok)}`;
    if (compareRecord?.payload?.summary) {
      const isDyn = compareRecord.mode === 'dynasty';
      const sum = compareRecord.payload.summary;
      const senderLabel = compareRecord.sender?.handle
        ? `@${compareRecord.sender.handle}`
        : (compareRecord.sender?.displayName || 'A friend');
      const gameLabel = isDyn ? `$15 Dynasty #${sum.challengeNumber}` : `Final 24 #${sum.challengeNumber}`;
      const scoreText = isDyn
        ? `${sum.rings} ${sum.rings === 1 ? 'ring' : 'rings'} (${sum.totalWins}-${sum.totalLosses})`
        : sum.version === 'f24-draft-v1'
          ? `${Math.round(Number(sum.score || 0))}`
          : `${Number(sum.score || 0).toFixed(1)} pts`;
      // Strictly spoiler-free metadata — zero picks, plays, or lineups!
      title = `${senderLabel} challenged you on ${gameLabel} | HoopDuel`;
      description = `${senderLabel} posted ${scoreText} on ${gameLabel}. Finish today’s run to unlock their picks and compare side-by-side.`;
      imageUrl = `${baseOrigin}/api/og/compare/${encodeURIComponent(tok)}.png`;
      robots = 'noindex, follow';
      rootHtml = renderShell({
        dailyNumber,
        activePath: isDyn ? '/15-dollar-dynasty' : '/final-24',
        mainHtml: `<main class="eb-home"><section class="eb-hero-copy"><div class="eb-eyebrow">Spoiler-Free Compare</div><h1 class="eb-display">${escapeHtml(gameLabel)}</h1><p>${escapeHtml(description)}</p><div class="eb-hero-ctas"><a href="${isDyn ? '/15-dollar-dynasty' : '/final-24'}" class="eb-btn eb-btn-primary">Play ${escapeHtml(gameLabel)}</a></div></section></main>`,
      });
    } else {
      status = 404;
      robots = 'noindex, nofollow';
      title = 'Compare link not found | HoopDuel';
      description = 'This compare link does not exist or may have been removed.';
      imageUrl = `${baseOrigin}/api/og/default.png`;
      rootHtml = renderShell({
        dailyNumber,
        activePath: '/',
        mainHtml: `<main class="eb-home"><h1 class="eb-display">Compare link not found</h1><p>This link may have expired or been removed.</p><a href="/">Back to HoopDuel</a></main>`,
      });
    }
  } else if (challengeHit) {
    const id = challengeHit[1];
    canonicalUrl = `${cleanCanonical}/challenge/${encodeURIComponent(id)}`;
    if (challengeRecord) {
      // Never name the sender's players here: link previews are public.
      title = `Beat ${challengeRecord.ownerName}'s draft | HoopDuel`;
      description = `Draft against CPUs on the same board ${challengeRecord.ownerName} used, then your team plays theirs.`;
      imageUrl = `${baseOrigin}/api/og/challenge/${encodeURIComponent(id)}.png`;
      robots = 'noindex, follow';
      rootHtml = renderShell({
        dailyNumber,
        activePath: '/',
        mainHtml: `<main class="eb-home"><section class="eb-hero-copy"><div class="eb-eyebrow">Draft challenge</div><h1 class="eb-display">Beat ${escapeHtml(challengeRecord.ownerName)}'s draft</h1><p>${escapeHtml(description)}</p></section></main>`,
      });
    } else {
      status = 404;
      robots = 'noindex, nofollow';
      title = 'Challenge not found | HoopDuel';
      description = 'This challenge does not exist or was removed.';
      rootHtml = renderShell({
        dailyNumber,
        activePath: '/',
        mainHtml: `<main class="eb-home"><h1 class="eb-display">Challenge not found</h1><p>${escapeHtml(description)}</p><a href="/">Back to HoopDuel</a></main>`,
      });
    }
  } else if (crewHit) {
    const code = crewHit[1].toUpperCase();
    canonicalUrl = `${cleanCanonical}/league/${code}`;
    title = `${code} friend crew | HoopDuel`;
    description = `Live draft standings and daily scores for the ${code} crew on HoopDuel.`;
    robots = 'noindex, follow';
    rootHtml = renderShell({
      dailyNumber,
      activePath: '/',
      mainHtml: `<main class="eb-home"><section class="eb-hero-copy"><div class="eb-eyebrow">Friend crew</div><h1 class="eb-display">${code}</h1><p>${description}</p></section></main>`,
    });
  } else if (matchHit) {
    const id = matchHit[1].toUpperCase();
    canonicalUrl = `${cleanCanonical}/match/${id}`;
    imageUrl = `${baseOrigin}/api/og/match/${encodeURIComponent(id)}.png`;
    const p = matchRecap?.payload;
    if (p?.series) {
      const a = p.series.teamA?.name || 'Team A';
      const b = p.series.teamB?.name || 'Team B';
      const score = p.series.seriesScore ? ` (${p.series.seriesScore})` : '';
      title = `${a} vs ${b}${score} — HoopDuel Match Recap`;
      description = `Champion: ${p.championName || p.series.winnerName || a} • ${p.formatLabel || 'Finals'} • Vote who drafted the better squad!`;
      rootHtml = renderShell({
        dailyNumber,
        activePath: '/rankings',
        mainHtml: `<main class="eb-home">
      <section class="eb-hero-copy">
        <div class="eb-eyebrow">Match Recap</div>
        <h1 class="eb-display">${escapeHtml(a)} vs ${escapeHtml(b)}${escapeHtml(score)}</h1>
        <p>Champion: ${escapeHtml(p.championName || p.series.winnerName || a)}. View full squads, box scores, and vote on who drafted better.</p>
      </section>
    </main>`,
      });
    } else {
      status = 404;
      robots = 'noindex, nofollow';
      title = 'Match recap unavailable | HoopDuel';
      rootHtml = renderShell({
        dailyNumber,
        activePath: '/',
        mainHtml: `<main class="eb-home"><h1 class="eb-display">Match recap unavailable</h1><p>This match recap could not be found.</p><a href="/">Back to HoopDuel</a></main>`,
      });
    }
  } else if (cleanPath === '/') {
    rootHtml = renderShell({
      dailyNumber,
      activePath: '/',
      mainHtml: renderHomeMain({ h1: '1v1 NBA Draft Game', dailyNumber, final24DraftActive }),
    });
  } else if (cleanPath === '/1v1-nba-draft') {
    title = '1v1 NBA Auction Draft Game — 8 Live Formats | HoopDuel';
    description = 'Play a live 1v1 NBA auction draft against friends or the CPU. Outbid opponents under a $20 cap across 8 draft formats, build a 5-man squad from 362 NBA legends, and sim a Best-of-7.';
    canonicalUrl = `${cleanCanonical}/`;
    rootHtml = renderShell({
      dailyNumber,
      activePath: '/1v1-nba-draft',
      mainHtml: renderHomeMain({ h1: '1v1 NBA Auction Draft', dailyNumber, final24DraftActive }),
    });
  } else if (cleanPath === '/final-24') {
    title = final24DraftActive
      ? 'Final 24 — Daily NBA Clutch Card Draft | HoopDuel'
      : 'Final 24 — Daily NBA Clutch Play & 5v5 Sim | HoopDuel';
    description = final24DraftActive
      ? 'Down 2 with 24 seconds left against a classic defense. Pick 3 teammates, choose the shooter, and call the last shot.'
      : 'Down 2 with 24.0 seconds left against a classic NBA defense. Recall 3 players around 2 locked teammates, go for the 3 to win or the 2 for overtime, and run 5v5 live across 100 deterministic sims.';
    canonicalUrl = `${cleanCanonical}/final-24`;
    imageUrl = `${baseOrigin}/api/og/default.png?view=final-24`;
    rootHtml = renderShell({
      dailyNumber,
      activePath: '/final-24',
      mainHtml: `<main class="eb-home">
      <section class="eb-hero-copy">
        <div class="eb-eyebrow">Daily #${escapeHtml(dailyNumber)} &middot; 24s</div>
        <h1 class="eb-display">${final24DraftActive ? 'Final 24 — Last Possession Draft' : 'Final 24 — Daily Clutch Sim'}</h1>
        <p>${final24DraftActive
          ? 'Down 2 with 24 seconds left. Pick 3 teammates across three rounds of four cards, choose who takes the shot, and call the 3 to win or the 2 for overtime.'
          : 'Recall 3 NBA players to join 2 locked teammates on G / G / F / F / FLEX, call the play, and run 5v5 live against a classic NBA defense. You get 3 tries, and your best one counts.'}</p>
        <div class="eb-hero-ctas">
          <a href="/1v1-nba-draft" class="eb-btn eb-btn-secondary">1v1 NBA Draft</a>
          <a href="/15-dollar-dynasty" class="eb-btn eb-btn-secondary">$15 Dynasty</a>
          <a href="/how-to-play" class="eb-btn eb-btn-secondary">Rules</a>
        </div>
      </section>
    </main>`,
    });
  } else if (cleanPath === '/shotclock' || cleanPath === '/deep-cut') {
    robots = 'noindex, follow';
    title = 'Shotclock (Archived) — Play Final 24 | HoopDuel';
    description = 'Shotclock has been replaced by Final 24, a daily 24-second 5v5 NBA clutch simulation on HoopDuel.';
    canonicalUrl = `${cleanCanonical}/final-24`;
    imageUrl = `${baseOrigin}/api/og/default.png?view=final-24`;
    rootHtml = renderShell({
      dailyNumber,
      activePath: '/final-24',
      mainHtml: `<main class="eb-home"><section class="eb-hero-copy"><h1 class="eb-display">Play Final 24</h1><p>Shotclock has been replaced by Final 24.</p><a href="/final-24" class="eb-btn eb-btn-primary">Go to Final 24</a></section></main>`,
    });
  } else if (cleanPath === '/15-dollar-dynasty' || cleanPath === '/daily') {
    title = '$15 Dynasty — $15 NBA Team Builder & Playoff Coaching Game | HoopDuel';
    description = 'Build a 5-man NBA team under a $15 salary cap in $15 Dynasty. Draft legends with hidden ratings, set pre-tip roles and coverage, adjust mid-series, and coach a 4-round playoff run.';
    canonicalUrl = `${cleanCanonical}/15-dollar-dynasty`;
    imageUrl = `${baseOrigin}/api/og/default.png?view=daily`;
    rootHtml = renderShell({
      dailyNumber,
      activePath: '/15-dollar-dynasty',
      mainHtml: `<main class="eb-home">
      <section class="eb-hero-copy">
        <div class="eb-eyebrow">Daily #${escapeHtml(dailyNumber)} &middot; $15 Cap Challenge</div>
        <h1 class="eb-display">$15 Dynasty — $15 NBA Team Builder</h1>
        <p>Draft a G/G/F/F/FLEX starting five under a $15 salary cap with ratings hidden. Set pre-tip roles and defensive coverage, adjust after Game 2, and recruit a Head Coach, System cards, Free Agents, or a 6th Man through a 4-round playoff bracket.</p>
        <div class="eb-hero-ctas">
          <a href="/1v1-nba-draft" class="eb-btn eb-btn-secondary">1v1 NBA Draft</a>
          <a href="/final-24" class="eb-btn eb-btn-secondary">Final 24</a>
          <a href="/how-to-play" class="eb-btn eb-btn-secondary">Rules</a>
        </div>
      </section>
    </main>`,
    });
  } else if (cleanPath === '/how-to-play') {
    title = 'How to Play HoopDuel — 1v1 NBA Draft Rules, Scoring & 8 Formats';
    description = 'Complete rules and scoring guide for HoopDuel 1v1 NBA auction drafts, all 8 draft formats, 240-minute rotation simulation, Final 24, and $15 Dynasty.';
    canonicalUrl = `${cleanCanonical}/how-to-play`;
    rootHtml = renderShell({
      dailyNumber,
      activePath: '/how-to-play',
      mainHtml: `<main class="mx-auto max-w-3xl px-4 py-8 pb-20">
      <article class="space-y-6">
        <header>
          <h1 class="eb-display">How to Play HoopDuel — Rules, Scoring &amp; 8 Draft Formats</h1>
          <p>Complete guide to 1v1 multiplayer NBA auction drafts ($20 cap, 5 roster slots, 362 Legends pool), the Final 24 daily challenge, and $15 Dynasty.</p>
        </header>
        <section>
          <h2>One Bid, Two Roster Spots</h2>
          <p>You have $6 and two roster spots left. You can bid all $6 on one player, and a free bench player rated 84 or lower fills your last spot. Hosts can turn on a $1 reserve, which always holds back $1 for each empty spot.</p>
        </section>
        <section>
          <h2>8 Multiplayer Draft Formats</h2>
          <ul>
            ${FORMATS_LIST.map((f) => `<li><strong>${escapeHtml(f.title)}:</strong> ${escapeHtml(f.desc)}</li>`).join('\n            ')}
          </ul>
        </section>
        <section>
          <h2>Final 24 &amp; $15 Dynasty</h2>
          <p>${final24DraftActive
            ? 'Final 24 puts you down 2 with 24 seconds left against a classic NBA defense. Pick 3 teammates from three rounds of four cards, choose who takes the shot, and call the 3 to win or the 2 for overtime. Grades stay hidden on purpose until the final screen.'
            : 'Final 24 puts you on the last possession with 24 seconds left. Recall 3 NBA players to join 2 locked teammates on G / G / F / F / FLEX, call the play, and run 5v5 live against a classic NBA defense. You get 3 tries, and your best one counts.'}</p>
          <p>$15 Dynasty challenges you to draft a G/G/F/F/FLEX five under $15 with ratings hidden, set pre-tip roles and coverage, adjust after Game 2, and coach through 4 playoff rounds.</p>
        </section>
      </article>
    </main>`,
    });
  } else if (cleanPath === '/rankings') {
    title = 'Daily Rankings | HoopDuel';
    description = 'Today’s Final 24 and $15 Dynasty standings on HoopDuel.';
    canonicalUrl = `${cleanCanonical}/rankings`;
    rootHtml = renderShell({
      dailyNumber,
      activePath: '/rankings',
      mainHtml: `<main class="nc-rankings">
      <h1 class="nc-display">Daily Rankings / #${escapeHtml(dailyNumber)}</h1>
      <p>Today&#39;s Final 24 and $15 Dynasty leaderboards.</p>
    </main>`,
    });
  } else if (cleanPath === '/about') {
    title = 'About HoopDuel — Independent NBA Draft & Trivia Game';
    description = 'Learn how HoopDuel works, our possession simulator, 5,200+ NBA trivia pool, and original editorial illustrations.';
    canonicalUrl = `${cleanCanonical}/about`;
    rootHtml = renderShell({
      dailyNumber,
      activePath: '/about',
      mainHtml: `<main class="mx-auto max-w-3xl px-4 py-8 pb-20">
      <h1 class="eb-display">About HoopDuel</h1>
      <p>HoopDuel is an independent browser game for fast 1v1 NBA auction drafts, the daily Final 24 challenge, and $15 Dynasty runs with no accounts or downloads.</p>
    </main>`,
    });
  } else if (cleanPath === '/contact') {
    title = 'Contact HoopDuel — Feedback & Inquiries';
    description = 'Report bugs, request player stat corrections, or send partnership and advertising inquiries to HoopDuel.';
    canonicalUrl = `${cleanCanonical}/contact`;
    rootHtml = renderShell({
      dailyNumber,
      activePath: '/contact',
      mainHtml: `<main class="mx-auto max-w-3xl px-4 py-8 pb-20">
      <h1 class="eb-display">Contact</h1>
      <p>Report bugs, suggest stat corrections, or send inquiries to HoopDuel.</p>
    </main>`,
    });
  } else if (cleanPath === '/privacy') {
    title = 'Privacy Policy | HoopDuel';
    description = 'HoopDuel privacy policy covering browser storage, leaderboard data, and third-party advertising cookies.';
    canonicalUrl = `${cleanCanonical}/privacy`;
    rootHtml = renderShell({
      dailyNumber,
      activePath: '/privacy',
      mainHtml: `<main class="mx-auto max-w-3xl px-4 py-8 pb-20">
      <h1 class="eb-display">Privacy Policy</h1>
      <p>HoopDuel requires no account or email to play. Preferences save locally and submitted daily scores persist in the leaderboard database.</p>
    </main>`,
    });
  } else if (cleanPath === '/terms') {
    title = 'Terms of Use | HoopDuel';
    description = 'Terms of use and independent fan-made basketball game disclaimer for HoopDuel.';
    canonicalUrl = `${cleanCanonical}/terms`;
    rootHtml = renderShell({
      dailyNumber,
      activePath: '/terms',
      mainHtml: `<main class="mx-auto max-w-3xl px-4 py-8 pb-20">
      <h1 class="eb-display">Terms of Use</h1>
      <p>Virtual budgets and simulations have no real-world monetary value. HoopDuel is an independent fan-built basketball game.</p>
    </main>`,
    });
  } else if (cleanPath === '/login' || cleanPath === '/signup' || cleanPath === '/forgot-password' || cleanPath === '/reset-password' || cleanPath === '/account') {
    robots = 'noindex, nofollow';
    const metaByPath = {
      '/login': ['Log In | HoopDuel', 'Sign in to your HoopDuel account.'],
      '/signup': ['Create Account | HoopDuel', 'Create an optional HoopDuel account in seconds.'],
      '/forgot-password': ['Forgot Password | HoopDuel', 'Request a one-time password reset link.'],
      '/reset-password': ['Reset Password | HoopDuel', 'Set a new password for your HoopDuel account.'],
      '/account': ['Account Settings | HoopDuel', 'Manage your HoopDuel profile, email, and password.'],
    };
    [title, description] = metaByPath[cleanPath];
    canonicalUrl = `${cleanCanonical}${cleanPath}`;
    rootHtml = renderShell({
      dailyNumber,
      activePath: cleanPath,
      mainHtml: `<main class="mx-auto max-w-md px-4 py-12 pb-20"><h1 class="eb-display">${escapeHtml(title.replace(' | HoopDuel', ''))}</h1><p>${escapeHtml(description)}</p></main>`,
    });
  } else if (cleanPath === '/owner/numbers') {
    status = 404;
    robots = 'noindex, nofollow';
    title = 'Page not found | HoopDuel';
    description = 'That court link does not exist or may have moved.';
    canonicalUrl = `${cleanCanonical}${cleanPath}`;
    rootHtml = renderShell({
      dailyNumber,
      activePath: '/',
      mainHtml: `<main class="eb-home"><h1 class="eb-display">Page not found</h1><p>That court link does not exist or may have moved.</p><a href="/">Back to HoopDuel</a></main>`,
    });
  } else {
    status = 404;
    robots = 'noindex, nofollow';
    title = 'Page not found | HoopDuel';
    description = 'That court link does not exist or may have moved.';
    canonicalUrl = `${cleanCanonical}${cleanPath}`;
    rootHtml = renderShell({
      dailyNumber,
      activePath: '/',
      mainHtml: `<main class="eb-home"><h1 class="eb-display">Page not found</h1><p>That court link does not exist or may have moved.</p><a href="/">Back to HoopDuel</a></main>`,
    });
  }

  if (isStaging) {
    robots = 'noindex, nofollow';
  }

  return {
    status,
    title,
    description,
    canonicalUrl,
    pageUrl: canonicalUrl,
    imageUrl,
    robots,
    rootHtml,
  };
}

export function injectSeoIntoHtml(html, seoData, runtimeConfig = {}) {
  const safeTitle = escapeHtml(seoData.title);
  const safeDesc = escapeHtml(seoData.description);
  const safeImg = escapeHtml(seoData.imageUrl);
  const safeUrl = escapeHtml(seoData.pageUrl || seoData.canonicalUrl);
  const safeCanonical = escapeHtml(seoData.canonicalUrl);
  const safeConfigJson = JSON.stringify(runtimeConfig || {}).replace(/</g, '\\u003c');

  let out = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  out = out.replace(/<meta\s+name="description"[\s\S]*?\/>/i, `<meta name="description" content="${safeDesc}" />`);
  out = out.replace(/<link\s+rel="canonical"[\s\S]*?\/>/i, `<link rel="canonical" href="${safeCanonical}" />`);
  out = out.replace(/<meta\s+property="og:title"[\s\S]*?\/>/i, `<meta property="og:title" content="${safeTitle}" />`);
  out = out.replace(/<meta\s+property="og:description"[\s\S]*?\/>/i, `<meta property="og:description" content="${safeDesc}" />`);
  out = out.replace(/<meta\s+name="twitter:title"[\s\S]*?\/>/i, `<meta name="twitter:title" content="${safeTitle}" />`);
  out = out.replace(/<meta\s+name="twitter:description"[\s\S]*?\/>/i, `<meta name="twitter:description" content="${safeDesc}" />`);

  const headExtras = [
    `<meta property="og:image" content="${safeImg}" />`,
    `<meta property="og:url" content="${safeUrl}" />`,
    `<meta name="twitter:image" content="${safeImg}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="HoopDuel basketball artwork" />',
    `<script>window.__HOOPDUEL_CONFIG__=${safeConfigJson};</script>`,
  ];
  if (seoData.robots) {
    headExtras.push(`<meta name="robots" content="${escapeHtml(seoData.robots)}" />`);
  }
  if (!/<link\s+rel="canonical"/i.test(out)) {
    headExtras.unshift(`<link rel="canonical" href="${safeCanonical}" />`);
  }
  out = out.replace('</head>', `    ${headExtras.join('\n    ')}\n  </head>`);
  if (seoData.rootHtml) {
    out = out.replace('<div id="root"></div>', `<div id="root">${seoData.rootHtml}</div>`);
  }
  return out;
}
