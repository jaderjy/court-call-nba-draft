import { ArrowLeft } from 'lucide-react';

interface LegalFooterProps {
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
}

export function LegalFooter({ onOpenPrivacy, onOpenTerms }: LegalFooterProps) {
  return (
    <footer className="border-t-2 border-[#0E0E0E] bg-[#FAF7F0] px-4 py-5 text-xs text-[#27272A]">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2.5 sm:flex-row">
        <div className="text-center sm:text-left">
          <span className="font-display text-sm uppercase tracking-tight text-[#0E0E0E]">
            HOOP<span className="text-[#FF4D00]">DUEL</span>
          </span>
          <span className="ml-2 font-medium text-[#52525B]">
            Independent basketball game. Not affiliated with any league or players union.
          </span>
        </div>

        <div className="flex items-center gap-3 font-mono-num font-bold uppercase text-[#0E0E0E]">
          <button
            type="button"
            onClick={onOpenPrivacy}
            className="inline-flex min-h-[36px] items-center px-2 py-1.5 underline decoration-2 underline-offset-2 transition hover:text-[#FF4D00]"
          >
            Privacy
          </button>
          <button
            type="button"
            onClick={onOpenTerms}
            className="inline-flex min-h-[36px] items-center px-2 py-1.5 underline decoration-2 underline-offset-2 transition hover:text-[#FF4D00]"
          >
            Terms
          </button>
        </div>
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
        className="zine-btn mb-6 inline-flex items-center gap-1.5 bg-[#FFFFFF] px-3.5 py-2 font-mono-num text-xs font-bold uppercase text-[#0E0E0E]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back
      </button>

      <div className="border-2 border-[#0E0E0E] bg-[#FFFFFF] p-6 shadow-[4px_4px_0_#0E0E0E] sm:p-8">
        <h1 className="font-display text-3xl uppercase text-[#0E0E0E] sm:text-4xl">
          {isPrivacy ? 'Privacy Policy' : 'Terms of Use'}
        </h1>
        <p className="mt-1 font-mono-num text-xs font-bold uppercase text-[#52525B]">
          Updated December 25, 2026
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
                (display name, group code, streaks, room reconnect token, avatar toggle, and streamer mode).
              </p>
            </section>
            <section>
              <h2 className="font-display text-lg uppercase text-[#0E0E0E]">
                2. Leaderboard &amp; Room Data
              </h2>
              <p className="mt-1">
                Submitted daily scores store your display name, anonymous client ID, group code, and score. Multiplayer rooms live in server memory only while active and are cleared once idle.
              </p>
            </section>
            <section>
              <h2 className="font-display text-lg uppercase text-[#0E0E0E]">
                3. External Assets
              </h2>
              <p className="mt-1">
                Fonts load from Google Fonts. Optional player headshots load when Photos mode is selected; switch to Jerseys in the top bar anytime.
              </p>
            </section>
          </div>
        ) : (
          <div className="mt-6 space-y-5 text-sm leading-relaxed text-[#27272A]">
            <p className="font-medium">
              By playing HoopDuel, you agree to use the site for personal entertainment.
            </p>
            <section>
              <h2 className="font-display text-lg uppercase text-[#0E0E0E]">
                1. No Real-Money Value
              </h2>
              <p className="mt-1">
                All budgets, auction bids, salary caps, and simulated games are virtual and have no real-world value.
              </p>
            </section>
            <section>
              <h2 className="font-display text-lg uppercase text-[#0E0E0E]">
                2. Conduct
              </h2>
              <p className="mt-1">
                Keep display names and custom clues respectful, and do not spam or exploit rooms or API routes.
              </p>
            </section>
            <section>
              <h2 className="font-display text-lg uppercase text-[#0E0E0E]">
                3. Availability
              </h2>
              <p className="mt-1">
                The game is provided as-is without warranties. Player ratings and stats are for entertainment purposes only.
              </p>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
