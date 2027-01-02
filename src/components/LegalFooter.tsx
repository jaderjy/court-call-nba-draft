import { useState } from 'react';
import { local } from '../utils/browserStorage';
import { METRICS_PREFERENCE_KEY } from '../utils/playMetrics';
import { ArrowLeft } from 'lucide-react';
import { HoopBrandMark } from './EditorialGraphics';
import { CONTAINER } from '../utils/layout';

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
    { href: '/how-to-play', label: 'Rules', onClick: onOpenHowToPlay },
    { href: '/about', label: 'About', onClick: onOpenAbout },
    { href: '/contact', label: 'Contact', onClick: onOpenContact },
    { href: '/privacy', label: 'Privacy', onClick: onOpenPrivacy },
    { href: '/terms', label: 'Terms', onClick: onOpenTerms },
  ];

  return (
    <footer className="eb-footer w-full">
      <div className={`${CONTAINER} flex flex-col gap-2 py-4 text-[12.5px]`} style={{ color: 'var(--text-tertiary)' }}>
        <div className="eb-foot-top">
          <div className="eb-foot-left">
            <span className="eb-foot-brand eb-display">
              <HoopBrandMark className="eb-foot-mark" />
              HoopDuel
            </span>
            <span>© {new Date().getFullYear()} HoopDuel. All rights reserved.</span>
          </div>

          <nav aria-label="Footer navigation" className="eb-foot-links">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                    e.preventDefault();
                    link.onClick();
                  }
                }}
              >
                {link.label}
              </a>
            ))}
          </nav>
        </div>

        <p className="eb-foot-disclaimer">
          HoopDuel is an independent fan site and is not affiliated with the NBA, NBPA, or any basketball league. All player names, statistics, and trademarks belong to their respective owners.
        </p>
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
  const [metrics, setMetrics] = useState(() => local.getItem(METRICS_PREFERENCE_KEY) === 'yes');
  const isPrivacy = kind === 'privacy';
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 pb-20 text-[#141413] sm:py-10">
      <button
        type="button"
        onClick={onBack}
        className="mb-5 inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#141413] transition hover:border-[#141413]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back
      </button>

      <div className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 sm:p-8">
        <h1 className="font-display text-3xl font-bold uppercase text-[#141413] sm:text-4xl">
          {isPrivacy ? 'Privacy Policy' : 'Terms of Use'}
        </h1>
        <p className="mt-2 font-mono-num text-[11px] uppercase tracking-wider text-[#64625D]">
          {isPrivacy ? 'Updated January 3, 2027' : 'Updated December 30, 2026'}
        </p>

        {isPrivacy && window.__HOOPDUEL_CONFIG__?.metricsEnabled && (
          <label className="flex items-start gap-3 border-y border-[#D6D3CB] py-3 text-sm">
            <input type="checkbox" checked={metrics} onChange={event => {
              setMetrics(event.target.checked);
              local.setItem(METRICS_PREFERENCE_KEY, event.target.checked ? 'yes' : 'no');
            }} />
            <span>Send anonymous play counts and approximate timings. Names, answers, invitations and group codes stay out of these events.</span>
          </label>
        )}
        {isPrivacy ? (
          <div className="mt-6 space-y-5 text-sm leading-relaxed text-[#3F3E3A]">
            <p>
              HoopDuel requires no account, password, or email address to play solo or multiplayer modes.
            </p>
            <section>
              <h2 className="text-sm font-semibold text-[#141413]">
                1. Browser Storage
              </h2>
              <p className="mt-2">
                Preferences and daily streaks are saved locally in{' '}
                <code className="rounded border border-[#D6D3CB] bg-[#F4F3EE] px-1.5 py-0.5 font-mono-num text-xs text-[#141413]">
                  localStorage
                </code>{' '}
                and{' '}
                <code className="rounded border border-[#D6D3CB] bg-[#F4F3EE] px-1.5 py-0.5 font-mono-num text-xs text-[#141413]">
                  sessionStorage
                </code>{' '}
                (display name, group code, daily streaks, room reconnect token, avatar preference, and streamer mode).
              </p>
            </section>
            <section>
              <h2 className="text-sm font-semibold text-[#141413]">
                2. Leaderboard, League &amp; Room Data
              </h2>
              <p className="mt-2">
                Ranked daily Final 24 and $15 Dynasty attempts (choices, timers, and results) are stored on our server under an anonymous browser ID to verify runs and enforce shot clocks. Local preferences and streaks stay on your device unless you post a score. Public leaderboard posts show your display name and score to everyone, and group posts can be seen by anyone with the group code. Saved match recaps and friend league standings persist in our database so shared links remain accessible. Active multiplayer rooms and unranked practice sessions live in server memory only while in use and are cleared once idle. We count which days a browser or account finishes a game, when online drafts start and finish, and, if you arrive through a link with a label such as ?from=reddit, that label. We use these as totals to see how many players come back.
              </p>
            </section>
            <section>
              <h2 className="text-sm font-semibold text-[#141413]">
                3. Advertising &amp; Cookies (Google AdSense)
              </h2>
              <p className="mt-2">
                To keep HoopDuel free to play, third-party advertising vendors, including Google, may use cookies (such as the Google advertising / DoubleClick cookie) to serve ads based on your prior visits to this site or other websites on the internet.
              </p>
              <p className="mt-2">
                You can opt out of personalized advertising by visiting{' '}
                <a
                  href="https://adssettings.google.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-[#141413] underline underline-offset-2 hover:text-[#D9480F]"
                >
                  Google Ads Settings
                </a>{' '}
                or{' '}
                <a
                  href="https://www.aboutads.info/choices/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-[#141413] underline underline-offset-2 hover:text-[#D9480F]"
                >
                  aboutads.info/choices
                </a>
                . Visitors in the EEA, UK, or other regions with consent requirements may manage ad personalization preferences through the consent banner shown when ads are active.
              </p>
            </section>
            <section>
              <h2 className="text-sm font-semibold text-[#141413]">
                4. External Assets
              </h2>
              <p className="mt-2">
                Typography is self-hosted with HoopDuel. Original player portraits and SVG jerseys are displayed by default.
              </p>
            </section>
          </div>
        ) : (
          <div className="mt-6 space-y-5 text-sm leading-relaxed text-[#3F3E3A]">
            <p>
              By playing HoopDuel, you agree to use the site for personal entertainment in compliance with applicable laws.
            </p>
            <section>
              <h2 className="text-sm font-semibold text-[#141413]">
                1. No Real-Money Value
              </h2>
              <p className="mt-2">
                All budgets, auction bids, salary caps, trades, and simulated games are virtual and have no real-world monetary value.
              </p>
            </section>
            <section>
              <h2 className="text-sm font-semibold text-[#141413]">
                2. Independent Game &amp; Data Notice
              </h2>
              <p className="mt-2">
                HoopDuel is an independent, fan-made basketball game and is not affiliated with, endorsed by, or sponsored by the NBA, NBPA, or any professional basketball team or league. Historical player names and statistics are factual public records used for gameplay and trivia, and default jersey artwork is original SVG graphics generated by HoopDuel.
              </p>
            </section>
            <section>
              <h2 className="text-sm font-semibold text-[#141413]">
                3. Conduct
              </h2>
              <p className="mt-2">
                Keep display names, group codes, and custom clues respectful, and do not spam, scrape, automate, or exploit rooms or API routes.
              </p>
            </section>
            <section>
              <h2 className="text-sm font-semibold text-[#141413]">
                4. Availability
              </h2>
              <p className="mt-2">
                The game is provided as-is without warranties. Player ratings, simulation outcomes, and trivia stats are curated for entertainment purposes only.
              </p>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
