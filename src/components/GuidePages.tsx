import { copyText } from '../utils/copyText';
import { isFinal24DraftActiveClient } from '../utils/dailyStatus';
import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, ExternalLink, Mail } from 'lucide-react';
import { getRuntimeConfig } from './AdSlot';
import { CONTAINER } from '../utils/layout';

const GITHUB_ISSUES_URL = 'https://github.com/jaderjy/court-call-nba-draft/issues';

interface HowToPlayPageProps {
  onBack: () => void;
  onOpenDeepCut: () => void;
  onOpenDailyCap: () => void;
}

export function HowToPlayPage({
  onBack,
  onOpenDeepCut,
  onOpenDailyCap,
}: HowToPlayPageProps) {
  const [isDraftF24, setIsDraftF24] = useState<boolean>(() => isFinal24DraftActiveClient());

  useEffect(() => {
    if (isDraftF24) return;
    let cancelled = false;
    fetch('/api/daily-feature')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.final24?.version === 'f24-draft-v1') setIsDraftF24(true);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [isDraftF24]);

  return (
    <main className={`${CONTAINER} py-8 pb-20 sm:py-10`}>
      <div className="mx-auto max-w-3xl">
        <button
          type="button"
          onClick={onBack}
          className="hd-back-btn mb-5 inline-flex min-h-[36px] items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>

        <article className="hd-guide-article space-y-6 p-5 sm:p-8">
          <header className="hd-guide-divider border-b pb-4">
            <h1
              className="font-display text-3xl font-bold uppercase sm:text-4xl"
              style={{ color: 'var(--text-primary)' }}
            >
              How to Play HoopDuel — Rules, Scoring &amp; 8 Draft Formats
            </h1>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              How the 1v1 multiplayer auction drafts ($20 cap, 5 roster slots, 362 Legends pool), Final 24 daily challenge, and $15 Dynasty work.
            </p>
          </header>

          <section className="game-guide-example py-4">
            <h2
              className="font-display text-2xl font-bold uppercase"
              style={{ color: 'var(--text-primary)' }}
            >
              One bid, two roster spots
            </h2>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              You have $6 and two spots to fill. You can bid all $6 on one player. If you win, you pay your bid, and a free bench player rated 84 or lower fills your last spot. Bid $5 instead and you keep $1 to bid on someone better. Hosts can turn on a $1 reserve, which always holds back $1 for each empty spot.
            </p>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Send your friend the room link, or give them the code to enter on the home page.
            </p>
          </section>

          <section className="space-y-3">
            <h2
              className="font-display text-2xl font-bold uppercase"
              style={{ color: 'var(--text-primary)' }}
            >
              8 Multiplayer Draft Formats
            </h2>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Host a room and share the link, add CPU GMs, play pass-and-play on one device, or queue for a 1v1 match. Depending on mode and roster size, rooms hold 2 to 6 managers.
            </p>
            <div
              className="overflow-hidden rounded-lg border"
              style={{ borderColor: 'var(--border-subtle)', background: 'var(--surface-pill)' }}
            >
              {[
                {
                  name: 'Open Auction',
                  desc: 'Take turns bidding on a player everyone can see. The winner pays their own bid.',
                },
                {
                  name: 'Blind Auction',
                  desc: 'Only wordplay clues appear during bidding — no names, photos, or ratings. Identities flip one by one after the draft.',
                },
                {
                  name: 'Mystery Stats',
                  desc: 'Names stay hidden while you bid off PPG, RPG, APG, rings, draft year, and height.',
                },
                {
                  name: 'Sealed Bid',
                  desc: 'Everyone locks in one hidden bid at the same time. Bids reveal together and the highest offer wins.',
                },
                {
                  name: 'Team Spin',
                  desc: 'Each round spins a franchise. Bid for the right to pick any available player from that team.',
                },
                {
                  name: 'Draft Class',
                  desc: 'Each round spins a draft year. Bid for rights to draft from that class.',
                },
                {
                  name: 'Salary Cap',
                  desc: 'Pick a 5–7 man squad off a tiered $1–$5 board under a fixed cap. Supports shared or exclusive drafting.',
                },
                {
                  name: 'Snake Draft',
                  desc: 'Snake draft order where each pick spins a franchise draw. Includes one wildcard re-spin.',
                },
              ].map((m, idx) => (
                <div
                  key={m.name}
                  className="grid gap-1 p-3.5 sm:grid-cols-3 sm:gap-4"
                  style={idx > 0 ? { borderTop: '1px solid var(--border-subtle)' } : undefined}
                >
                  <div className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {m.name}
                  </div>
                  <p className="text-xs leading-relaxed sm:col-span-2" style={{ color: 'var(--text-secondary)' }}>
                    {m.desc}
                  </p>
                </div>
              ))}
            </div>

            <p
              className="hd-guide-box p-3.5 text-xs leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              <strong style={{ color: 'var(--text-primary)' }}>Turn-based clock &amp; force rules:</strong> The shot clock only runs on the manager whose turn it is to act. Passing drops you from the current player; if everyone else passes, the last manager can claim the player free or skip. With <em>Pay to Force</em> on, you can spend cash to push a player onto another roster (and they can pay to reject if they have budget left).
            </p>
          </section>

          <section className="hd-guide-divider space-y-2.5 border-t pt-6">
            <h2
              className="font-display text-2xl font-bold uppercase"
              style={{ color: 'var(--text-primary)' }}
            >
              Lineups, Synergy &amp; Simulation
            </h2>
            <ul
              className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>5–10 man rosters:</strong> Classic starting five or deeper benches that absorb fatigue across longer series.
              </li>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Slots (PG–C or Flex):</strong> Strict PG–C or G/G/F/F/C slots. Optional out-of-position penalties discourage forcing players into bad spots.
              </li>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Archetype synergy:</strong> Pairing a primary playmaker with shooters, rim runners, and wing defenders boosts team ratings beyond raw OVR.
              </li>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Minutes &amp; closing five:</strong> On 6–10 man rosters, divide 240 game minutes and pick a crunch-time five before tip-off. <em>Auto-Set</em> can handle lineup, minutes, or both.
              </li>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Player roles:</strong> Before tip-off, choose a #1 Option, a #2 Option and a Main Stopper. They start filled in. The stopper shadows the opponent&apos;s #1 Option, but a height gap of 5 or 6 inches halves the effect, and at 7 or more he guards a scorer closer to his size.
              </li>
              <li>
                <strong style={{ color: 'var(--text-primary)' }}>Injuries &amp; Pro Mode:</strong> Optional injury sim scales with durability and workload. You can also hide tiers, OVR, and stats entirely.
              </li>
            </ul>
          </section>

          <section className="hd-guide-divider space-y-3 border-t pt-6">
            <h2
              className="font-display text-2xl font-bold uppercase"
              style={{ color: 'var(--text-primary)' }}
            >
              Daily Solo Games
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="hd-guide-box p-4">
                <h3
                  className="font-display text-xl font-bold uppercase"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Final 24
                </h3>
                {isDraftF24 ? (
                  <ol className="mt-2 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    <li>You’re down 2 (96–98) with 24 seconds left. You see the defense, how it plays, what that gives up, its five players, and your two locked teammates.</li>
                    <li>Three rounds of four cards. Take one from each — a pick can’t be undone. Cards show only name, position, height, and season while you play; grades are hidden on purpose.</li>
                    <li>Tap who takes the shot, choose <strong style={{ color: 'var(--text-primary)' }}>Go for the Win (3)</strong> or <strong style={{ color: 'var(--text-primary)' }}>Play for Overtime (2)</strong>, then press <strong style={{ color: 'var(--text-primary)' }}>Finalise Possession</strong>.</li>
                    <li>Watch the shot and get your score from 0 to 100 on a curve of every possible play today.</li>
                    <li>Keep your score, or give it up for good and try again — dropping one pick for three new cards, or keeping your five and changing the shooter or the call. Your second score counts, even if it’s lower.</li>
                    <li>The final screen explains the score and reveals every card’s grades and season stats.</li>
                  </ol>
                ) : (
                  <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    Down 2 with 24.0 seconds left against a classic NBA defense. Name 3 players to join 2 locked teammates on G / G / F / F / FLEX, then choose: shoot a 3 to win, or a 2 to reach overtime, where stronger all-round lineups do better. Your score is win chance × underdog bonus, plus 10 points if you win. You get 3 tries and your best one counts.
                  </p>
                )}
              </div>
              <div className="hd-guide-box p-4">
                <h3
                  className="font-display text-xl font-bold uppercase"
                  style={{ color: 'var(--text-primary)' }}
                >
                  $15 Dynasty
                </h3>
                <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  Draft five under $15 with player ratings hidden. Team OVR shows after each round. Sim Series plays the round in one click, or Set Roles to choose them and coverage and adjust after Game 2. Between rounds add a Head Coach, System cards, Free Agents, or an optional 6th Man for your playoff run. Two or more ball-dominant stars slow your offense unless you hold Spurs Motion. After your first ring the cap is $22, and returning $3+ players cost more.
                </p>
              </div>
            </div>
          </section>

          <section className="hd-guide-divider space-y-2 border-t pt-6">
            <h2
              className="font-display text-2xl font-bold uppercase"
              style={{ color: 'var(--text-primary)' }}
            >
              Friend Leagues &amp; Recaps
            </h2>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Enter a group code on any daily leaderboard to filter scores to your friends, or set a league code inside multiplayer lobbies to keep win totals across sessions. After a series finishes, hit <strong style={{ color: 'var(--text-primary)' }}>Share Link</strong> to copy a saved recap URL with box scores and voting.
            </p>
          </section>

          <div className="hd-guide-divider flex flex-wrap gap-2 border-t pt-5">
            <a
              href="/"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  onBack();
                }
              }}
              className="hd-btn-primary inline-flex min-h-[38px] items-center px-4 py-2 text-xs font-semibold"
            >
              Start a draft
            </a>
            <a
              href="/final-24"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  onOpenDeepCut();
                }
              }}
              className="hd-btn-secondary inline-flex min-h-[38px] items-center px-4 py-2 text-xs font-medium"
            >
              Final 24
            </a>
            <a
              href="/15-dollar-dynasty"
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  onOpenDailyCap();
                }
              }}
              className="hd-btn-secondary inline-flex min-h-[38px] items-center px-4 py-2 text-xs font-medium"
            >
              $15 Dynasty
            </a>
          </div>
        </article>
      </div>
    </main>
  );
}

interface AboutPageProps {
  onBack: () => void;
  onOpenContact: () => void;
  onOpenPrivacy: () => void;
}

export function AboutPage({ onBack, onOpenContact, onOpenPrivacy }: AboutPageProps) {
  return (
    <main className={`${CONTAINER} py-8 pb-20 sm:py-10`}>
      <div className="mx-auto max-w-3xl">
        <button
          type="button"
          onClick={onBack}
          className="hd-back-btn mb-5 inline-flex min-h-[36px] items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>

        <article className="hd-guide-article space-y-5 p-5 sm:p-8">
          <header className="hd-guide-divider border-b pb-4">
            <h1
              className="font-display text-3xl font-bold uppercase sm:text-4xl"
              style={{ color: 'var(--text-primary)' }}
            >
              About HoopDuel
            </h1>
          </header>

          <div className="space-y-4 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            <p>
              HoopDuel is a browser game for running quick basketball auction drafts, blind-clue drafts, and daily solo challenges with friends — no signups or downloads.
            </p>
            <p>
              Games are simulated possession by possession using team ratings, archetype fit, rotation minutes, fatigue, and closing lineups across single games or best-of-3, 5, and 7 series. Play-by-play speed runs from 1x to 8x.
            </p>
            <p>
              {isFinal24DraftActiveClient()
                ? 'Final 24 pairs historical and active NBA players in a daily last-possession card draft, scoring every play on a curve against a classic defense.'
                : 'Final 24 pairs historical and active NBA players in a daily late-game challenge, weighting bold underdog choices with higher upside.'}
            </p>
            <div className="hd-guide-box p-4">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Independence &amp; Artwork
              </h2>
              <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                HoopDuel defaults to editorial player illustrations, with a blank-jersey graphic when artwork is unavailable. Player names and statistics are public records used in the game. HoopDuel is an independent fan project.
              </p>
            </div>
          </div>

          <div className="hd-guide-divider flex flex-wrap gap-2 border-t pt-4">
            <button
              type="button"
              onClick={onOpenContact}
              className="hd-btn-secondary inline-flex min-h-[38px] items-center px-4 py-2 text-xs font-medium"
            >
              Contact
            </button>
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="hd-btn-secondary inline-flex min-h-[38px] items-center px-4 py-2 text-xs font-medium"
            >
              Privacy Policy
            </button>
          </div>
        </article>
      </div>
    </main>
  );
}

export function ContactPage({ onBack }: { onBack: () => void }) {
  const [copied, setCopied] = useState(false);
  const contactEmail = getRuntimeConfig().contactEmail;

  const handleCopy = async () => {
    if (!contactEmail) return;
    if (!(await copyText(contactEmail))) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <main className={`${CONTAINER} py-8 pb-20 sm:py-10`}>
      <div className="mx-auto max-w-3xl">
        <button
          type="button"
          onClick={onBack}
          className="hd-back-btn mb-5 inline-flex min-h-[36px] items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>

        <article className="hd-guide-article space-y-5 p-5 sm:p-8">
          <header className="hd-guide-divider border-b pb-4">
            <h1
              className="font-display text-3xl font-bold uppercase sm:text-4xl"
              style={{ color: 'var(--text-primary)' }}
            >
              Contact
            </h1>
            <p className="mt-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
              Send bug reports, stat or nickname fixes, or partnership notes.
            </p>
          </header>

          <div className={contactEmail ? 'grid gap-4 sm:grid-cols-2' : 'grid gap-4'}>
            <div className="hd-guide-box p-4">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Bugs &amp; Stat Fixes
              </h2>
              <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Open a public issue with the game mode and what went wrong. Keep personal information and room codes out of the report.
              </p>
              <a
                href={GITHUB_ISSUES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="hd-btn-primary mt-4 inline-flex min-h-[36px] items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium"
              >
                GitHub Issues <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>

            <div className="hd-guide-box p-4">
              <h2 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Email
              </h2>
              {contactEmail ? (
                <>
                  <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    For privacy, press, advertising, or general notes:
                  </p>
                  <div
                    className="mt-3 break-all rounded-md border px-3 py-2 font-mono-num text-xs font-medium"
                    style={{
                      background: 'var(--surface-card)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {contactEmail}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <a
                      href={`mailto:${contactEmail}`}
                      className="hd-btn-primary inline-flex min-h-[34px] items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
                    >
                      <Mail className="h-3.5 w-3.5" /> Email
                    </a>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="hd-btn-secondary inline-flex min-h-[34px] items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
                    >
                      {copied ? (
                        <Check className="hd-accent-text h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                </>
              ) : (
                <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  A private contact address is currently unavailable.
                </p>
              )}
            </div>
          </div>
        </article>
      </div>
    </main>
  );
}
