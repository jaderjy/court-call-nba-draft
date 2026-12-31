import { copyText } from '../utils/copyText';
import { useState } from 'react';
import { ArrowLeft, Check, Copy, ExternalLink, Mail } from 'lucide-react';
import { getRuntimeConfig } from './AdSlot';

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
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 pb-20 text-[#141413] sm:py-10">
      <button
        type="button"
        onClick={onBack}
        className="mb-5 inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#141413] transition hover:border-[#141413]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Play
      </button>

      <article className="space-y-6 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 sm:p-8">
        <header className="border-b border-[#E6E4DC] pb-4">
          <h1 className="font-display text-3xl font-bold uppercase text-[#141413] sm:text-4xl">
            How to Play HoopDuel — Rules, Scoring &amp; 8 Draft Formats
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
            How the 1v1 multiplayer auction drafts ($20 cap, 5 roster slots, 362 Legends pool), Shotclock daily trivia, and $15 Dynasty work.
          </p>
        </header>

        <section className="game-guide-example">
          <h2 className="font-display text-3xl font-bold">One bid, two roster spots</h2>
          <p>You have $6 and two spots to fill. With the $1 reserve rule, you can bid up to $5 and still have $1 for your last pick. If you win at $5, you pay $5. If you pass, you sit out that player and keep your cash.</p>
          <p>Send your friend the room link, or give them the code to enter on the home page.</p>
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-2xl font-bold uppercase text-[#141413]">
            Multiplayer Draft Modes
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#3F3E3A]">
            Host a room and share the link, add CPU GMs, play pass-and-play on one device, or queue for a 1v1 match. Depending on mode and roster size, rooms hold 2 to 6 managers.
          </p>
          <div className="divide-y divide-[#E6E4DC] rounded-md border border-[#D6D3CB] bg-[#FAF9F6]">
            {[
              {
                name: 'Open Auction',
                desc: 'Take turns bidding on a player everyone can see. The winner pays their own bid.',
              },
              {
                name: 'Blind Clue Auction',
                desc: 'Only wordplay clues appear during bidding — no names, photos, or ratings. Identities flip one by one after the draft.',
              },
              {
                name: 'Mystery Stat Sheet',
                desc: 'Names stay hidden while you bid off PPG, RPG, APG, rings, draft year, and height.',
              },
              {
                name: 'Secret Sealed-Bid',
                desc: 'Everyone locks in one hidden bid at the same time. Bids reveal together and the highest offer wins.',
              },
              {
                name: 'Team Spin Auction',
                desc: 'Each round spins a franchise. Bid for the right to pick any available player from that team.',
              },
              {
                name: 'Draft Class Auction',
                desc: 'Each round spins a draft year. Bid for rights to draft from that class.',
              },
              {
                name: 'Salary Cap Board',
                desc: 'Pick a 5–7 man squad off a tiered $1–$5 board under a fixed cap. Supports shared or exclusive drafting.',
              },
              {
                name: 'Random Team Snake',
                desc: 'Snake draft order where each pick spins a franchise draw. Includes one wildcard re-spin.',
              },
              {
                name: 'Shotclock Duel',
                desc: 'Head-to-head race on 7 prompts. Lesser-known correct answers score more points.',
              },
            ].map((m) => (
              <div key={m.name} className="grid gap-1 p-3.5 sm:grid-cols-3 sm:gap-4">
                <div className="text-sm font-semibold text-[#141413]">{m.name}</div>
                <p className="text-xs leading-relaxed text-[#57534E] sm:col-span-2">{m.desc}</p>
              </div>
            ))}
          </div>

          <p className="rounded-md border border-[#E6E4DC] bg-[#F4F3EE] p-3.5 text-xs leading-relaxed text-[#3F3E3A]">
            <strong className="text-[#141413]">Turn-based clock &amp; force rules:</strong> The shot clock only runs on the manager whose turn it is to act. Passing drops you from the current player; if everyone else passes, the last manager can claim the player free or skip. With <em>Pay to Force</em> on, you can spend cash to push a player onto another roster (and they can pay to reject if they have budget left).
          </p>
        </section>

        <section className="space-y-2.5 border-t border-[#E6E4DC] pt-6">
          <h2 className="font-display text-2xl font-bold uppercase text-[#141413]">
            Lineups, Synergy &amp; Simulation
          </h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[#3F3E3A]">
            <li>
              <strong>5–10 man rosters:</strong> Classic starting five or deeper benches that absorb fatigue across longer series.
            </li>
            <li>
              <strong>Slots (PG–C or Flex):</strong> Strict PG–C or G/G/F/F/C slots. Optional out-of-position penalties discourage forcing players into bad spots.
            </li>
            <li>
              <strong>Archetype synergy:</strong> Pairing a primary playmaker with shooters, rim runners, and wing defenders boosts team ratings beyond raw OVR.
            </li>
            <li>
              <strong>Minutes &amp; closing five:</strong> On 6–10 man rosters, divide 240 game minutes and pick a crunch-time five before tip-off. <em>Auto-Set</em> can handle lineup, minutes, or both.
            </li>
            <li>
              <strong>Injuries &amp; Pro Mode:</strong> Optional injury sim scales with durability and workload. You can also hide tiers, OVR, and stats entirely.
            </li>
          </ul>
        </section>

        <section className="space-y-3 border-t border-[#E6E4DC] pt-6">
          <h2 className="font-display text-2xl font-bold uppercase text-[#141413]">
            Daily Solo Games
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-md border border-[#D6D3CB] bg-[#FAF9F6] p-4">
              <h3 className="font-display text-xl font-bold uppercase text-[#141413]">
                Final 24
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#57534E]">
                Down 1 with 24.0 seconds left against a classic NBA defense. Pair 3 recalled players with 2 locked teammates on G / G / F / F / FLEX, call the play, and clear the target win probability in 3 tries with multiplicative underdog scoring.
              </p>
            </div>
            <div className="rounded-md border border-[#D6D3CB] bg-[#FAF9F6] p-4">
              <h3 className="font-display text-xl font-bold uppercase text-[#141413]">
                $15 Dynasty
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-[#57534E]">
                Draft five under $15 with Team OVR hidden. Set pre-tip roles and defensive coverage, adjust after Game 2, and between rounds add a Head Coach, System cards, Free Agents, or an optional 6th Man for your playoff run.
              </p>
            </div>
          </div>
        </section>

        <section className="space-y-2 border-t border-[#E6E4DC] pt-6">
          <h2 className="font-display text-2xl font-bold uppercase text-[#141413]">
            Friend Leagues &amp; Recaps
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#3F3E3A]">
            Enter a group code on any daily leaderboard to filter scores to your friends, or set a league code inside multiplayer lobbies to keep win totals across sessions. After a series finishes, hit <strong>Share Link</strong> to copy a saved recap URL with box scores and voting.
          </p>
        </section>

        <div className="flex flex-wrap gap-2 border-t border-[#E6E4DC] pt-5">
          <a
            href="/"
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                e.preventDefault();
                onBack();
              }
            }}
            className="rounded-md bg-[#D9480F] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#B83B0B]"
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
            className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#141413] transition hover:border-[#141413]"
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
            className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#141413] transition hover:border-[#141413]"
          >
            $15 Dynasty
          </a>
        </div>
      </article>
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
    <main className="mx-auto w-full max-w-3xl px-4 py-8 pb-20 text-[#141413] sm:py-10">
      <button
        type="button"
        onClick={onBack}
        className="mb-5 inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#141413] transition hover:border-[#141413]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back
      </button>

      <article className="space-y-5 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 sm:p-8">
        <header className="border-b border-[#E6E4DC] pb-4">
          <h1 className="font-display text-3xl font-bold uppercase text-[#141413] sm:text-4xl">
            About HoopDuel
          </h1>
        </header>

        <div className="space-y-4 text-sm leading-relaxed text-[#3F3E3A]">
          <p>
            HoopDuel is a browser game for running quick basketball auction drafts, blind-clue drafts, and daily trivia with friends — no signups or downloads.
          </p>
          <p>
            Games are simulated possession by possession using team ratings, archetype fit, rotation minutes, fatigue, and closing lineups across single games or best-of-3, 5, and 7 series. Play-by-play speed runs from 1x to 8x.
          </p>
          <p>
            Shotclock covers historical and active NBA players, weighted by rarity so obscure picks beat obvious stars.
          </p>
          <div className="rounded-md border border-[#E6E4DC] bg-[#FAF9F6] p-4">
            <h2 className="text-sm font-semibold text-[#141413]">
              Independence &amp; Artwork
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#57534E]">
              HoopDuel defaults to editorial player illustrations, with a blank-jersey graphic when artwork is unavailable. Player names and statistics are public records used in the game. HoopDuel is an independent fan project.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-[#E6E4DC] pt-4">
          <button
            type="button"
            onClick={onOpenContact}
            className="rounded-md border border-[#D6D3CB] bg-[#F4F3EE] px-4 py-2 text-xs font-medium text-[#141413] transition hover:border-[#141413]"
          >
            Contact
          </button>
          <button
            type="button"
            onClick={onOpenPrivacy}
            className="rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-4 py-2 text-xs font-medium text-[#141413] transition hover:border-[#141413]"
          >
            Privacy Policy
          </button>
        </div>
      </article>
    </main>
  );
}

export function ContactPage({ onBack }: { onBack: () => void }) {
  const [copied, setCopied] = useState(false);
  const contactEmail = getRuntimeConfig().contactEmail;

  const handleCopy = async () => {
    if (!contactEmail) return;
    if (!await copyText(contactEmail)) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 pb-20 text-[#141413] sm:py-10">
      <button
        type="button"
        onClick={onBack}
        className="mb-5 inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#141413] transition hover:border-[#141413]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back
      </button>

      <article className="space-y-5 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] p-5 sm:p-8">
        <header className="border-b border-[#E6E4DC] pb-4">
          <h1 className="font-display text-3xl font-bold uppercase text-[#141413] sm:text-4xl">
            Contact
          </h1>
          <p className="mt-2 text-sm text-[#57534E]">
            Send bug reports, stat or nickname fixes, or partnership notes.
          </p>
        </header>

        <div className={contactEmail ? 'grid gap-4 sm:grid-cols-2' : 'grid gap-4'}>
          <div className="rounded-md border border-[#D6D3CB] bg-[#FAF9F6] p-4">
            <h2 className="text-sm font-semibold text-[#141413]">
              Bugs &amp; Stat Fixes
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#57534E]">
              Open a public issue with the game mode and what went wrong. Keep personal information and room codes out of the report.
            </p>
            <a
              href={GITHUB_ISSUES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-[#141413] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#292826]"
            >
              GitHub Issues <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="rounded-md border border-[#D6D3CB] bg-[#FAF9F6] p-4">
            <h2 className="text-sm font-semibold text-[#141413]">
              Email
            </h2>
            {contactEmail ? (
              <>
                <p className="mt-2 text-xs leading-relaxed text-[#57534E]">
                  For privacy, press, advertising, or general notes:
                </p>
                <div className="mt-3 break-all rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-2 font-mono-num text-xs font-medium text-[#141413]">
                  {contactEmail}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a
                    href={`mailto:${contactEmail}`}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md bg-[#D9480F] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#B83B0B]"
                  >
                    <Mail className="h-3.5 w-3.5" /> Email
                  </a>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[#D6D3CB] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#141413] transition hover:border-[#141413]"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-[#15803D]" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </>
            ) : (
              <p className="mt-2 text-xs leading-relaxed text-[#57534E]">
                A private contact address is currently unavailable.
              </p>
            )}
          </div>
        </div>
      </article>
    </main>
  );
}
