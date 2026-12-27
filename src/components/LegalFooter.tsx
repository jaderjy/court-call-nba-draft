import { ArrowLeft } from 'lucide-react';

export interface LegalFooterProps {
  onOpenHowToPlay: () => void;
  onOpenAbout: () => void;
  onOpenContact: () => void;
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
}

export function LegalFooter({
  onOpenHowToPlay,
  onOpenAbout,
  onOpenContact,
  onOpenPrivacy,
  onOpenTerms,
}: LegalFooterProps) {
  const links = [
    { href: '/how-to-play', label: 'How to Play', onClick: onOpenHowToPlay },
    { href: '/about', label: 'About', onClick: onOpenAbout },
    { href: '/contact', label: 'Contact', onClick: onOpenContact },
    { href: '/privacy', label: 'Privacy', onClick: onOpenPrivacy },
    { href: '/terms', label: 'Terms', onClick: onOpenTerms },
  ];

  return (
    <footer className="border-t-2 border-[#0E0E0E] bg-[#FAF7F0] px-4 py-5 text-xs text-[#27272A]">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 sm:flex-row">
        <div className="text-center sm:text-left">
          <span className="font-display text-sm uppercase tracking-tight text-[#0E0E0E]">
            HOOP<span className="text-[#FF4D00]">DUEL</span>
          </span>
          <span className="ml-2 font-medium text-[#52525B]">
            Independent basketball game. Not affiliated with any league or players union.
          </span>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 font-mono-num font-bold uppercase text-[#0E0E0E]"
        >
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              onClick={(e) => {
                e.preventDefault();
                link.onClick();
              }}
              className="inline-flex min-h-[36px] items-center px-2 py-1.5 underline decoration-2 underline-offset-2 transition hover:text-[#FF4D00]"
            >
              {link.label}
            </a>
          ))}
        </nav>
      </div>
    </footer>
  );
}

export function LegalPage({
  kind,
  onBack,
}: {
  kind: 'privacy' | 'terms';
  onBack: () => void;
}) {
  const isPrivacy = kind === 'privacy';
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 pb-20 text-[#0E0E0E]">
      <button
        type="button"
        onClick={onBack}
        className="zine-btn mb-6 inline-flex min-h-[38px] items-center gap-1.5 bg-[#FFFFFF] px-3.5 py-2 font-mono-num text-xs font-bold uppercase text-[#0E0E0E]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back
      </button>

      <div className="border-2 border-[#0E0E0E] bg-[#FFFFFF] p-6 shadow-[4px_4px_0_#0E0E0E] sm:p-8">
        <h1 className="font-display text-3xl uppercase text-[#0E0E0E] sm:text-4xl">
          {isPrivacy ? 'Privacy Policy' : 'Terms of Use'}
        </h1>
        <p className="mt-1 font-mono-num text-xs font-bold uppercase text-[#52525B]">
          Updated December 27, 2026
        </p>

        {isPrivacy ? (
          <div className="mt-6 space-y-5 text-sm leading-relaxed text-[#27272A]">
            <p className="font-medium">
              HoopDuel requires no account, password, or email address to play solo or multiplayer modes.
            </p>
            <section>
              <h2 className="font-display text-lg uppercase text-[#0E0E0E]">
                1. Browser Storage
              </h2>
              <p className="mt-1">
                Preferences and daily streaks are saved locally in{' '}
                <code className="border border-[#0E0E0E] bg-[#FACC15] px-1.5 py-0.5 font-mono-num text-xs font-bold text-[#0E0E0E]">
                  localStorage
                </code>{' '}
                and{' '}
                <code className="border border-[#0E0E0E] bg-[#FACC15] px-1.5 py-0.5 font-mono-num text-xs font-bold text-[#0E0E0E]">
                  sessionStorage
                </code>{' '}
                (display name, group code, daily streaks, room reconnect token, avatar preference, and streamer mode).
              </p>
            </section>
            <section>
              <h2 className="font-display text-lg uppercase text-[#0E0E0E]">
                2. Leaderboard, League &amp; Room Data
              </h2>
              <p className="mt-1">
                Submitted daily scores store your display name, anonymous client ID, group code, and score. Saved match recaps and friend league standings persist in our database so shared links remain accessible. Active multiplayer rooms live in server memory only while in use and are cleared once idle.
              </p>
            </section>
            <section>
              <h2 className="font-display text-lg uppercase text-[#0E0E0E]">
                3. Advertising &amp; Cookies (Google AdSense)
              </h2>
              <p className="mt-1">
                To keep HoopDuel free to play, third-party advertising vendors, including Google, may use cookies (such as the Google advertising / DoubleClick cookie) to serve ads based on your prior visits to this site or other websites on the internet.
              </p>
              <p className="mt-2">
                You can opt out of personalized advertising by visiting{' '}
                <a
                  href="https://adssettings.google.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline decoration-2 underline-offset-2 hover:text-[#FF4D00]"
                >
                  Google Ads Settings
                </a>{' '}
                or{' '}
                <a
                  href="https://www.aboutads.info/choices/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline decoration-2 underline-offset-2 hover:text-[#FF4D00]"
                >
                  aboutads.info/choices
                </a>
                . Visitors in the EEA, UK, or other regions with consent requirements may manage ad personalization preferences through the consent banner shown when ads are active.
              </p>
            </section>
            <section>
              <h2 className="font-display text-lg uppercase text-[#0E0E0E]">
                4. External Assets
              </h2>
              <p className="mt-1">
                Typography loads from Google Fonts. Original custom SVG basketball jerseys are displayed by default; external player photos only load if you explicitly switch the top-bar toggle to Photos mode.
              </p>
            </section>
          </div>
        ) : (
          <div className="mt-6 space-y-5 text-sm leading-relaxed text-[#27272A]">
            <p className="font-medium">
              By playing HoopDuel, you agree to use the site for personal entertainment in compliance with applicable laws.
            </p>
            <section>
              <h2 className="font-display text-lg uppercase text-[#0E0E0E]">
                1. No Real-Money Value
              </h2>
              <p className="mt-1">
                All budgets, auction bids, salary caps, trades, and simulated games are virtual and have no real-world monetary value.
              </p>
            </section>
            <section>
              <h2 className="font-display text-lg uppercase text-[#0E0E0E]">
                2. Independent Game &amp; Data Notice
              </h2>
              <p className="mt-1">
                HoopDuel is an independent, fan-made basketball game and is not affiliated with, endorsed by, or sponsored by the NBA, NBPA, or any professional basketball team or league. Historical player names and statistics are factual public records used for gameplay and trivia, and default jersey artwork is original SVG graphics generated by HoopDuel.
              </p>
            </section>
            <section>
              <h2 className="font-display text-lg uppercase text-[#0E0E0E]">
                3. Conduct
              </h2>
              <p className="mt-1">
                Keep display names, group codes, and custom clues respectful, and do not spam, scrape, automate, or exploit rooms or API routes.
              </p>
            </section>
            <section>
              <h2 className="font-display text-lg uppercase text-[#0E0E0E]">
                4. Availability
              </h2>
              <p className="mt-1">
                The game is provided as-is without warranties. Player ratings, simulation outcomes, and trivia stats are curated for entertainment purposes only.
              </p>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
