import { Heart, ShieldCheck, FileText, ArrowLeft } from 'lucide-react';

interface LegalFooterProps {
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
}

export function LegalFooter({ onOpenPrivacy, onOpenTerms }: LegalFooterProps) {
  return (
    <footer className="border-t border-slate-800/80 bg-[#080B12]/90 px-4 py-6 text-xs text-slate-400">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 sm:flex-row">
        <div className="text-center sm:text-left">
          <span className="font-display text-sm font-bold tracking-wider text-white">
            HOOP<span className="text-amber-400">DUEL</span>
          </span>{' '}
          <span className="text-slate-500">
            • Independent hoops trivia &amp; draft game. Not affiliated with any league or players union.
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4 font-semibold">
          <button
            type="button"
            onClick={onOpenPrivacy}
            className="flex items-center gap-1 transition hover:text-amber-300"
          >
            <ShieldCheck className="h-3.5 w-3.5" /> Privacy
          </button>
          <button
            type="button"
            onClick={onOpenTerms}
            className="flex items-center gap-1 transition hover:text-amber-300"
          >
            <FileText className="h-3.5 w-3.5" /> Terms
          </button>
          <a
            href="https://ko-fi.com"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-3 py-1 text-amber-300 transition hover:bg-amber-500/20"
            title="Support HoopDuel hosting"
          >
            <Heart className="h-3 w-3" /> Support HoopDuel
          </a>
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
        className="mb-6 inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-200 transition hover:border-amber-400 hover:text-amber-300"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to HoopDuel
      </button>

      <div className="rounded-3xl border border-slate-800 bg-[#111726]/95 p-6 shadow-2xl sm:p-8">
        <h1 className="font-display text-4xl font-bold uppercase text-white">
          {isPrivacy ? 'Privacy Policy' : 'Terms of Use'}
        </h1>
        <p className="mt-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Effective Date: December 24, 2026 • HoopDuel
        </p>

        {isPrivacy ? (
          <div className="mt-6 space-y-4 text-sm leading-relaxed text-slate-300">
            <p>
              HoopDuel respects your privacy. We do not require account registration, passwords, or email addresses to play solo challenges or multiplayer draft rooms.
            </p>
            <section>
              <h2 className="font-display text-xl font-bold uppercase text-amber-300">
                1. Local Browser Storage
              </h2>
              <p className="mt-1">
                We store gameplay preferences and progress locally in your browser using <code className="rounded bg-slate-800 px-1.5 py-0.5 text-amber-200">localStorage</code>, including your display GM name, daily challenge streaks, room reconnection tokens, jersey/headshot preference, and Streamer Mode setting. You can clear this data anytime via your browser settings.
              </p>
            </section>
            <section>
              <h2 className="font-display text-xl font-bold uppercase text-amber-300">
                2. Temporary Multiplayer Room Data
              </h2>
              <p className="mt-1">
                Active multiplayer rooms, bids, rosters, and emoji reactions are held temporarily in server memory solely to synchronize live gameplay between players in the same room. Inactive rooms are automatically purged.
              </p>
            </section>
            <section>
              <h2 className="font-display text-xl font-bold uppercase text-amber-300">
                3. Third-Party Services &amp; Future Advertising
              </h2>
              <p className="mt-1">
                HoopDuel loads web fonts from Google Fonts and optional player headshots when Headshot Mode is enabled (you can switch to stylized SVG jerseys anytime from the top bar). If advertising or analytics are enabled in the future, this policy will be updated to explain cookies and consent choices.
              </p>
            </section>
          </div>
        ) : (
          <div className="mt-6 space-y-4 text-sm leading-relaxed text-slate-300">
            <p>
              By accessing or playing HoopDuel, you agree to use the site fairly for personal entertainment and community game nights.
            </p>
            <section>
              <h2 className="font-display text-xl font-bold uppercase text-amber-300">
                1. Entertainment &amp; No Real-Money Gambling
              </h2>
              <p className="mt-1">
                All budgets, auction dollars, salary caps, and simulated games on HoopDuel are purely virtual and hold zero real-world monetary value. HoopDuel is not a sportsbook or gambling platform.
              </p>
            </section>
            <section>
              <h2 className="font-display text-xl font-bold uppercase text-amber-300">
                2. Fair Play &amp; Room Conduct
              </h2>
              <p className="mt-1">
                Do not abuse, flood, or exploit multiplayer rooms or server endpoints, and keep custom GM names and custom host clues respectful.
              </p>
            </section>
            <section>
              <h2 className="font-display text-xl font-bold uppercase text-amber-300">
                3. Independence &amp; Intellectual Property
              </h2>
              <p className="mt-1">
                HoopDuel is an independent fan-built game and is not sponsored, endorsed by, or affiliated with any professional basketball league, team, or players association. Historical statistics and career accomplishments are presented as factual trivia data.
              </p>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
