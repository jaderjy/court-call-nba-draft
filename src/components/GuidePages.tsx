import { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  ExternalLink,
  Mail,
  ShieldCheck,
  Sparkles,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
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
    <main className="mx-auto max-w-4xl px-4 py-8 pb-20 text-[#0E0E0E] sm:py-10">
      <button
        type="button"
        onClick={onBack}
        className="zine-btn mb-6 inline-flex min-h-[38px] items-center gap-1.5 bg-[#FFFFFF] px-3.5 py-2 font-mono-num text-xs font-bold uppercase text-[#0E0E0E]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to Play
      </button>

      <article className="space-y-6 border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#0E0E0E] sm:p-8">
        <header className="border-b-2 border-[#0E0E0E] pb-5">
          <div className="mb-2 inline-flex items-center gap-1.5 border-2 border-[#0E0E0E] bg-[#FACC15] px-2.5 py-0.5 font-mono-num text-[10px] font-bold uppercase">
            <BookOpen className="h-3 w-3" /> Complete Game Guide
          </div>
          <h1 className="font-display text-3xl uppercase leading-tight text-[#0E0E0E] sm:text-5xl">
            How to Play HoopDuel
          </h1>
          <p className="mt-2 max-w-2xl text-sm font-medium leading-relaxed text-[#3F3F46]">
            HoopDuel combines real-time multiplayer basketball auction drafts, rotation strategy, and daily solo trivia across more than 5,200 historical and modern players. Use this guide to master every mode.
          </p>
        </header>

        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Swords className="h-5 w-5 text-[#FF4D00]" />
            <h2 className="font-display text-2xl uppercase text-[#0E0E0E]">
              1. Multiplayer Live Draft Modes
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-[#27272A]">
            Create a private online room and share the 4-letter code (or invite link) with friends, add CPU GMs, play pass-and-play locally, or jump into Quick Match 1v1. Rooms support 2 to 6 managers depending on roster size and mode rules.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="border-2 border-[#0E0E0E] bg-[#FAF7F0] p-3.5">
              <h3 className="font-display text-base uppercase">Open Auction</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#3F3F46]">
                Players hit the block face-up with a starting budget. Outbid rivals in turn-based bidding before the shot clock expires, or spend cash to trap an opponent with a bad fit.
              </p>
            </div>
            <div className="border-2 border-[#0E0E0E] bg-[#FAF7F0] p-3.5">
              <h3 className="font-display text-base uppercase">Blind Clue Auction</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#3F3F46]">
                Only cryptic basketball clues are shown during bidding — no names, photos, or OVR. Win the auction and wait for the dramatic one-by-one Grand Reveal after the draft.
              </p>
            </div>
            <div className="border-2 border-[#0E0E0E] bg-[#FAF7F0] p-3.5">
              <h3 className="font-display text-base uppercase">Mystery Stat Sheet</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#3F3F46]">
                Names are redacted while you bid purely off scoring, rebounding, assists, efficiency, championships, and draft era. Great for testing true film and box-score instincts.
              </p>
            </div>
            <div className="border-2 border-[#0E0E0E] bg-[#FAF7F0] p-3.5">
              <h3 className="font-display text-base uppercase">Secret Sealed-Bid</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#3F3F46]">
                Every manager submits one hidden bid at the same time. Bids flip together — the highest offer steals the player, turning every star into a game-theory showdown.
              </p>
            </div>
            <div className="border-2 border-[#0E0E0E] bg-[#FAF7F0] p-3.5">
              <h3 className="font-display text-base uppercase">Team Roulette</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#3F3F46]">
                Spin a random franchise first, then bid for the exclusive right to draft any available player from that team&apos;s pool.
              </p>
            </div>
            <div className="border-2 border-[#0E0E0E] bg-[#FAF7F0] p-3.5">
              <h3 className="font-display text-base uppercase">Salary Cap Board</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#3F3F46]">
                Draft a full 5–7 player squad directly from a tiered $1–$5 board under a strict cap. Supports shared boards or exclusive drafting where each star can only be picked once.
              </p>
            </div>
            <div className="border-2 border-[#0E0E0E] bg-[#FAF7F0] p-3.5">
              <h3 className="font-display text-base uppercase">Random Team Snake</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#3F3F46]">
                Classic snake order where each turn spins an NBA franchise wheel. Use your Wildcard re-spin wisely when a weak franchise lands on the board.
              </p>
            </div>
            <div className="border-2 border-[#0E0E0E] bg-[#FAF7F0] p-3.5">
              <h3 className="font-display text-base uppercase">Deep Cut Duel &amp; Host Auction</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#3F3F46]">
                Go head-to-head typing obscure players matching live trivia prompts, or run Host Custom Auction where a commissioner manually puts players and clues on the block.
              </p>
            </div>
          </div>

          <div className="border-2 border-[#0E0E0E] bg-[#FEF9C3] p-4 text-xs leading-relaxed text-[#27272A]">
            <strong className="font-mono-num uppercase text-[#0E0E0E]">Turn-Based Bidding &amp; Force Rules:</strong>{' '}
            The timer only ticks on the manager whose turn it is to act. Passing removes you from the current player; if everyone passes, the remaining manager can claim the player free or pass to send them back. When <em>Pay to Force</em> is enabled, you can spend cash to push a player onto an opponent&apos;s roster — and they can counter-reject if they have budget left.
          </div>
        </section>

        <section className="space-y-3 border-t-2 border-[#0E0E0E] pt-6">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-[#FF4D00]" />
            <h2 className="font-display text-2xl uppercase text-[#0E0E0E]">
              2. Roster Building, Synergy &amp; Minutes
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-[#27272A]">
            Winning the auction is only half the battle. HoopDuel&apos;s possession simulator rewards balanced basketball construction over simply stacking the highest-rated scorers:
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[#27272A]">
            <li>
              <strong>5–10 Man Rosters:</strong> Play classic starting fives or add deep benches (6th man through 10th man) that absorb minutes and keep your stars fresh in longer playoff series.
            </li>
            <li>
              <strong>Lineup Slots (PG–C vs. Flex):</strong> Choose strict PG, SG, SF, PF, and C positions or Flex G/G/F/F/C lineups. Playing someone far outside their natural spot can trigger out-of-position penalties when enabled.
            </li>
            <li>
              <strong>Archetype Synergy:</strong> Pairing a true Floor General with off-ball shooters, vertical lob threats, and switchable defenders generates real chemistry bonuses in the simulation.
            </li>
            <li>
              <strong>240-Minute Rotations &amp; Closing Five:</strong> On 6–10 man rosters, allocate exact game minutes across your rotation before tip-off and pick your Closing Five for crunch time. Use <em>Auto-Set</em> to optimize lineup, minutes, or both.
            </li>
            <li>
              <strong>Fatigue, Durability &amp; Pure Ball Knowledge:</strong> Optional injury simulation checks player durability when minutes spike. Turn off tiers, OVR, and stats in Pure Ball Knowledge Mode to draft purely from basketball memory.
            </li>
          </ul>
        </section>

        <section className="space-y-3 border-t-2 border-[#0E0E0E] pt-6">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-[#FF4D00]" />
            <h2 className="font-display text-2xl uppercase text-[#0E0E0E]">
              3. Daily Solo Modes
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="border-2 border-[#0E0E0E] bg-[#FAF7F0] p-4">
              <div className="mb-1 font-mono-num text-[10px] font-bold uppercase text-[#FF4D00]">
                Open-Recall Trivia
              </div>
              <h3 className="font-display text-xl uppercase">Deep Cut 7</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#3F3F46]">
                Answer 7 daily prompts across more than 5,200 NBA players — with zero autocomplete dropdown. Fuzzy spelling tolerance catches minor typos, while wrong answers explain why the player missed the criteria.
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[#3F3F46]">
                Superstars score small points (<strong>Star: 12–37 pts</strong>), while forgotten role players multiply your score and rarity odds massively (<strong>Solid: 38–61</strong>, <strong>Deep Cut: 62–85</strong>, <strong>Mythic: 86–100</strong>).
              </p>
            </div>
            <div className="border-2 border-[#0E0E0E] bg-[#FAF7F0] p-4">
              <div className="mb-1 font-mono-num text-[10px] font-bold uppercase text-[#15803D]">
                Cap-Management Run
              </div>
              <h3 className="font-display text-xl uppercase">$15 Endless Dynasty</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-[#3F3F46]">
                Build a PG–C starting five from a balanced daily board while staying at or under $15. Simulate a playoff series against a rival lineup to claim your first championship ring.
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[#3F3F46]">
                Every ring you win unlocks <strong>+$1 in cap space</strong> and an upgrade draft round. Push your team chemistry, defend your title against tougher boards, and climb the daily leaderboard.
              </p>
            </div>
          </div>
        </section>

        <section className="space-y-2 border-t-2 border-[#0E0E0E] pt-6">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[#FF4D00]" />
            <h2 className="font-display text-2xl uppercase text-[#0E0E0E]">
              4. Friend Leagues &amp; Match Recaps
            </h2>
          </div>
          <p className="text-sm leading-relaxed text-[#27272A]">
            Add a Friend Group Code on any daily leaderboard to track bragging rights with your own group chat, or enter a League Code inside multiplayer lobbies to record persistent win/title standings across sessions. After any playoff simulation, click <strong>Share Link</strong> to generate a permanent match recap URL where friends can inspect box scores and vote on who drafted the better team.
          </p>
        </section>

        <div className="flex flex-wrap gap-2.5 border-t-2 border-[#0E0E0E] pt-5">
          <button
            type="button"
            onClick={onBack}
            className="zine-btn bg-[#FF4D00] px-5 py-2.5 font-mono-num text-xs font-bold uppercase text-white"
          >
            Host or Join Live Draft
          </button>
          <button
            type="button"
            onClick={onOpenDeepCut}
            className="zine-btn bg-[#0E0E0E] px-5 py-2.5 font-mono-num text-xs font-bold uppercase text-[#FACC15]"
          >
            Play Deep Cut 7
          </button>
          <button
            type="button"
            onClick={onOpenDailyCap}
            className="zine-btn bg-[#16A34A] px-5 py-2.5 font-mono-num text-xs font-bold uppercase text-white"
          >
            Play $15 Dynasty
          </button>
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
    <main className="mx-auto max-w-3xl px-4 py-8 pb-20 text-[#0E0E0E] sm:py-10">
      <button
        type="button"
        onClick={onBack}
        className="zine-btn mb-6 inline-flex min-h-[38px] items-center gap-1.5 bg-[#FFFFFF] px-3.5 py-2 font-mono-num text-xs font-bold uppercase text-[#0E0E0E]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back
      </button>

      <article className="space-y-6 border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#0E0E0E] sm:p-8">
        <header className="border-b-2 border-[#0E0E0E] pb-4">
          <div className="mb-2 inline-flex items-center gap-1.5 border-2 border-[#0E0E0E] bg-[#0E0E0E] px-2.5 py-0.5 font-mono-num text-[10px] font-bold uppercase text-[#FACC15]">
            <ShieldCheck className="h-3 w-3" /> About HoopDuel
          </div>
          <h1 className="font-display text-3xl uppercase text-[#0E0E0E] sm:text-4xl">
            Built for Real Hoops Debates
          </h1>
        </header>

        <div className="space-y-4 text-sm leading-relaxed text-[#27272A]">
          <p>
            HoopDuel started with a simple goal: turn classic basketball group-chat arguments into fast, playable browser games you can run with friends in under 10 minutes — no logins, downloads, or spreadsheets required.
          </p>
          <p>
            Behind the streetball zine interface sits a custom simulation engine that evaluates archetype synergy, floor spacing, positional defense, rotation minutes, fatigue, and crunch-time lineups across single games and best-of-three, five, or seven playoff series. Play-by-play speed scales from relaxed 1x commentary up to 8x fast-forward.
          </p>
          <p>
            For daily solo play, our trivia index spans over 5,200 historical and active basketball players with rarity scoring designed to reward deep basketball memory instead of just naming household superstars.
          </p>
          <div className="border-2 border-[#0E0E0E] bg-[#FAF7F0] p-4">
            <h2 className="font-display text-lg uppercase text-[#0E0E0E]">
              Original Visuals &amp; Independence
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#3F3F46]">
              HoopDuel displays original, code-generated custom SVG basketball jerseys by default rather than third-party league imagery or team logos. Player names and historical statistics are factual sports records referenced for trivia and simulation gameplay. HoopDuel is an independent fan-built game and is not affiliated with, sponsored by, or endorsed by the NBA, NBPA, or any professional basketball franchise.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5 border-t-2 border-[#0E0E0E] pt-4">
          <button
            type="button"
            onClick={onOpenContact}
            className="zine-btn bg-[#FACC15] px-4 py-2 font-mono-num text-xs font-bold uppercase text-[#0E0E0E]"
          >
            Contact Us
          </button>
          <button
            type="button"
            onClick={onOpenPrivacy}
            className="zine-btn bg-[#FFFFFF] px-4 py-2 font-mono-num text-xs font-bold uppercase text-[#0E0E0E]"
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

  const handleCopy = () => {
    if (!contactEmail) return;
    navigator.clipboard?.writeText(contactEmail).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 pb-20 text-[#0E0E0E] sm:py-10">
      <button
        type="button"
        onClick={onBack}
        className="zine-btn mb-6 inline-flex min-h-[38px] items-center gap-1.5 bg-[#FFFFFF] px-3.5 py-2 font-mono-num text-xs font-bold uppercase text-[#0E0E0E]"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back
      </button>

      <article className="space-y-6 border-2 border-[#0E0E0E] bg-[#FFFFFF] p-5 shadow-[4px_4px_0_#0E0E0E] sm:p-8">
        <header className="border-b-2 border-[#0E0E0E] pb-4">
          <div className="mb-2 inline-flex items-center gap-1.5 border-2 border-[#0E0E0E] bg-[#FACC15] px-2.5 py-0.5 font-mono-num text-[10px] font-bold uppercase">
            <Mail className="h-3 w-3" /> Contact &amp; Feedback
          </div>
          <h1 className="font-display text-3xl uppercase text-[#0E0E0E] sm:text-4xl">
            Get in Touch
          </h1>
          <p className="mt-1.5 text-sm text-[#3F3F46]">
            Spot a wrong player stat, want a nickname updated, hit a bug during a draft, or want to reach out about partnerships and advertising? Let us know.
          </p>
        </header>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="border-2 border-[#0E0E0E] bg-[#FAF7F0] p-4">
            <h2 className="font-display text-lg uppercase text-[#0E0E0E]">
              Bug Reports &amp; Stat Fixes
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#3F3F46]">
              Open an issue on our public tracker with the mode name, room code (if applicable), and player name so we can reproduce and fix it quickly.
            </p>
            <a
              href={GITHUB_ISSUES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="zine-btn mt-4 inline-flex min-h-[38px] items-center gap-1.5 bg-[#0E0E0E] px-3.5 py-2 font-mono-num text-xs font-bold uppercase text-[#FACC15]"
            >
              Open GitHub Issues <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>

          <div className="border-2 border-[#0E0E0E] bg-[#FAF7F0] p-4">
            <h2 className="font-display text-lg uppercase text-[#0E0E0E]">
              Direct Email
            </h2>
            {contactEmail ? (
              <>
                <p className="mt-1.5 text-xs leading-relaxed text-[#3F3F46]">
                  For advertising, press, privacy requests, or general inquiries:
                </p>
                <div className="mt-3 break-all border-2 border-[#0E0E0E] bg-[#FFFFFF] px-3 py-2 font-mono-num text-xs font-bold text-[#0E0E0E]">
                  {contactEmail}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <a
                    href={`mailto:${contactEmail}`}
                    className="zine-btn inline-flex min-h-[36px] items-center gap-1.5 bg-[#FF4D00] px-3 py-1.5 font-mono-num text-[11px] font-bold uppercase text-white"
                  >
                    <Mail className="h-3.5 w-3.5" /> Email Us
                  </a>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="zine-btn inline-flex min-h-[36px] items-center gap-1.5 bg-[#FFFFFF] px-3 py-1.5 font-mono-num text-[11px] font-bold uppercase text-[#0E0E0E]"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-[#15803D]" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copied' : 'Copy Email'}
                  </button>
                </div>
              </>
            ) : (
              <p className="mt-1.5 text-xs leading-relaxed text-[#3F3F46]">
                A direct support email will appear here once configured for this deployment. In the meantime, please reach out via GitHub Issues for the fastest response.
              </p>
            )}
          </div>
        </div>
      </article>
    </main>
  );
}
