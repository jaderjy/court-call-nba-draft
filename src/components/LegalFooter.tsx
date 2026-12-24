import { ArrowLeft } from 'lucide-react';

interface LegalFooterProps {
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
}

export function LegalFooter({ onOpenPrivacy, onOpenTerms }: LegalFooterProps) {
  return (
    <footer className="border-t border-zinc-800/80 bg-[#0A0B0D] px-4 py-5 text-xs text-zinc-500">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2.5 sm:flex-row">
        <div className="text-center sm:text-left">
          <span className="font-display text-sm font-bold tracking-wide text-zinc-300">
            HOOP<span className="text-[#F97316]">DUEL</span>
          </span>
          <span className="ml-2 text-zinc-500">
            Independent basketball game. Not affiliated with any league or players union.
          </span>
        </div>

        <div className="flex items-center gap-5 font-medium text-zinc-400">
          <button
            type="button"
            onClick={onOpenPrivacy}
            className="transition hover:text-zinc-100"
          >
            Privacy
          </button>
          <button
            type="button"
            onClick={onOpenTerms}
            className="transition hover:text-zinc-100"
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
    <main className="mx-auto max-w-3xl px-4 py-10 pb-20">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#121419] px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:border-zinc-600 hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back
      </button>

      <div className="rounded-xl border border-zinc-800 bg-[#121419] p-6 sm:p-8">
        <h1 className="font-display text-3xl font-bold uppercase text-white sm:text-4xl">
          {isPrivacy ? 'Privacy Policy' : 'Terms of Use'}
        </h1>
        <p className="mt-1 text-xs font-medium text-zinc-500">
          Updated December 24, 2026
        </p>

        {isPrivacy ? (
          <div className="mt-6 space-y-5 text-sm leading-relaxed text-zinc-300">
            <p>
              HoopDuel requires no account, password, or email address to play solo or multiplayer modes.
            </p>
            <section>
              <h2 className="font-display text-lg font-bold uppercase text-zinc-100">
                1. Browser Storage
              </h2>
              <p className="mt-1 text-zinc-400">
                Preferences and daily streaks are saved locally in <code className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-200">localStorage</code> (display name, group code, streaks, room reconnect token, avatar toggle, and streamer mode).
              </p>
            </section>
            <section>
              <h2 className="font-display text-lg font-bold uppercase text-zinc-100">
                2. Leaderboard &amp; Room Data
              </h2>
              <p className="mt-1 text-zinc-400">
                Submitted daily scores store your display name, anonymous client ID, group code, and score. Multiplayer rooms live in server memory only while active and are cleared once idle.
              </p>
            </section>
            <section>
              <h2 className="font-display text-lg font-bold uppercase text-zinc-100">
                3. External Assets
              </h2>
              <p className="mt-1 text-zinc-400">
                Fonts load from Google Fonts. Optional player headshots load when Photos mode is selected; switch to Jerseys in the top bar anytime.
              </p>
            </section>
          </div>
        ) : (
          <div className="mt-6 space-y-5 text-sm leading-relaxed text-zinc-300">
            <p>
              By playing HoopDuel, you agree to use the site for personal entertainment.
            </p>
            <section>
              <h2 className="font-display text-lg font-bold uppercase text-zinc-100">
                1. No Real-Money Value
              </h2>
              <p className="mt-1 text-zinc-400">
                All budgets, auction bids, salary caps, and simulated games are virtual and have no real-world value.
              </p>
            </section>
            <section>
              <h2 className="font-display text-lg font-bold uppercase text-zinc-100">
                2. Conduct
              </h2>
              <p className="mt-1 text-zinc-400">
                Keep display names and custom clues respectful, and do not spam or exploit rooms or API routes.
              </p>
            </section>
            <section>
              <h2 className="font-display text-lg font-bold uppercase text-zinc-100">
                3. Independence
              </h2>
              <p className="mt-1 text-zinc-400">
                HoopDuel is independent and not endorsed by or affiliated with any professional basketball league, team, or players association. Historical stats are presented as factual trivia data.
              </p>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
