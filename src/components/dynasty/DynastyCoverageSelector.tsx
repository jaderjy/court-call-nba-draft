import { Check } from 'lucide-react';
import { COVERAGES_V3 } from '../../../shared/dynastyV3Catalog.js';
import type { Boss, CoverageOption, DynastyPlayer, PostG2Analysis } from './types';

function lastName(player?: DynastyPlayer | null): string {
  if (!player?.name) return 'Opponent';
  const parts = player.name.trim().split(/\s+/);
  return parts[parts.length - 1] || player.name;
}

function isBig(player: DynastyPlayer): boolean {
  const pos = String(player.slot || player.boardPos || player.primaryPos || '').toUpperCase();
  if (pos === 'C' || pos === 'PF') return true;
  if (Array.isArray(player.eligiblePos) && (player.eligiblePos.includes('C') || player.eligiblePos.includes('PF'))) {
    return true;
  }
  return false;
}

function isPerimeter(player: DynastyPlayer): boolean {
  const pos = String(player.slot || player.boardPos || player.primaryPos || '').toUpperCase();
  return pos === 'PG' || pos === 'SG' || pos === 'SF';
}

function hasTrait(player: DynastyPlayer, match: RegExp): boolean {
  return Boolean((player.traits || []).some((t) => match.test(t)));
}

export function buildCoverageHints({
  boss,
  analysis,
}: {
  boss?: Boss | null;
  analysis?: PostG2Analysis | null;
}): Record<'drop' | 'switch' | 'blitz', string> {
  const squad = boss?.squad || [];
  const styleLabel = String(boss?.styleLabel || '').trim();

  if (analysis && squad.length > 0) {
    const chips = analysis.theirChips || {};
    const withStats = squad.map((p) => ({
      player: p,
      chip: chips[p.id],
      last: lastName(p),
    }));

    const hotPerim = withStats
      .filter((x) => x.chip && (x.chip.state === 'HOT' || /3PT/.test(x.chip.statLine)) && isPerimeter(x.player))
      .sort((a, b) => (b.chip?.ppg || 0) - (a.chip?.ppg || 0))[0];

    const topScorer = [...withStats]
      .sort((a, b) => (b.chip?.ppg || 0) - (a.chip?.ppg || 0))[0];

    const highTsBig = withStats
      .filter((x) => isBig(x.player) && x.chip && x.chip.ts >= 0.60)
      .sort((a, b) => (b.chip?.ts || 0) - (a.chip?.ts || 0))[0];

    const anyBig = withStats.find((x) => isBig(x.player));
    const paint = analysis.zones?.their?.paint;
    const three = analysis.zones?.their?.three;
    const paintPct = paint && paint.a > 0 ? Math.round((paint.m / paint.a) * 100) : null;
    const threePct = three && three.a > 0 ? Math.round((three.m / three.a) * 100) : null;

    const dropHint = hotPerim?.chip
      ? `${hotPerim.last} (${hotPerim.chip.statLine}): Drop leaves open pull-up looks.`
      : threePct !== null && threePct >= 38
        ? `They hit ${threePct}% from 3PT so far; Drop leaves pull-ups open.`
        : paintPct !== null && paintPct >= 55
          ? `They hit ${paintPct}% in the paint; Drop packs defenders near the rim.`
          : 'Based on visible box scores, Drop prioritizes rim protection over pull-up 3s.';

    const switchHint = highTsBig?.chip
      ? `${highTsBig.last} ${Math.round(highTsBig.chip.ts * 100)}% TS inside: Switch puts smaller defenders on him.`
      : anyBig
        ? `Watch ${anyBig.last} on mismatches when guards switch onto the post.`
        : threePct !== null
          ? `They hit ${threePct}% from 3PT; Switch stays closer to shooters.`
          : 'Switch stays attached on the arc but creates size mismatches.';

    const blitzHint = topScorer?.chip
      ? `Trapping ${topScorer.last} (${topScorer.chip.ppg.toFixed(0)} PPG) forces passes${anyBig ? `, risking rolls for ${anyBig.last}` : ''}.`
      : 'Trapping the ball-handler forces turnovers but leaves passes open.';

    return {
      drop: dropHint,
      switch: switchHint,
      blitz: blitzHint,
    };
  }

  // Pre-tip hints derived strictly from visible squad stats, traits, and styleLabel
  const topPpg = [...squad].sort((a, b) => (b.statLine?.points ?? 0) - (a.statLine?.points ?? 0))[0];
  const shooter = squad.find((p) => hasTrait(p, /shoot|spac|pull|3pt/i)) || squad.find((p) => isPerimeter(p) && (p.statLine?.points ?? 0) >= 18);
  const big = squad.find((p) => isBig(p) && hasTrait(p, /post|rim|paint|big|glass|anchor|roll/i))
    || [...squad].filter(isBig).sort((a, b) => (b.statLine?.rebounds ?? 0) - (a.statLine?.rebounds ?? 0))[0];
  const passer = squad.find((p) => (p.statLine?.assists ?? 0) >= 6) || topPpg;

  const dropHint = styleLabel === 'Double Bigs'
    ? `Matches up against ${styleLabel}${big ? ` (${lastName(big)})` : ''} at the rim.`
    : shooter && shooter.statLine?.points != null
      ? `${lastName(shooter)} (${shooter.statLine.points.toFixed(1)} PPG) can look for open pull-ups vs Drop.`
      : 'Packs the paint when facing downhill drivers.';

  const switchHint = big && big.statLine?.rebounds != null
    ? `${lastName(big)} (${big.statLine.rebounds.toFixed(1)} RPG) can test smaller defenders inside.`
    : styleLabel === '5-Out'
      ? `Keeps defenders closer to the arc vs ${styleLabel}.`
      : 'Limits clean threes but opens size mismatches inside.';

  const blitzHint = topPpg && topPpg.statLine?.points != null
    ? `Sends two at ${lastName(topPpg)} (${topPpg.statLine.points.toFixed(1)} PPG)${passer && passer.id !== topPpg.id && passer.statLine?.assists != null ? `; ${lastName(passer)} averages ${passer.statLine.assists.toFixed(1)} APG` : ''}.`
    : 'Forces quick passes off the ball-handler.';

  return {
    drop: dropHint,
    switch: switchHint,
    blitz: blitzHint,
  };
}

export function buildGameReadCoverageNote(analysis: PostG2Analysis): string {
  const cov = analysis.adaptation?.coverage;
  const paint = analysis.channels?.paint ?? 0;
  const three = analysis.channels?.three ?? 0;
  if (cov === 'blitz') {
    return 'Opponent Blitz targets your #1 ball-handler for turnovers, trading away open rolls and kick-out threes.';
  }
  if (cov === 'drop') {
    return paint >= 6
      ? 'Opponent Drop protects the paint you attacked, trading away open pull-up threes and mid-range looks.'
      : 'Opponent Drop protects the rim, trading away pull-up threes and mid-range looks.';
  }
  if (three >= 6) {
    return 'Opponent Switch guards your perimeter shooting closely, trading away post and size mismatches inside.';
  }
  return 'Opponent Switch limits clean threes and screen actions, trading away size mismatches inside.';
}

export function normalizeCoverageOptions(options?: CoverageOption[]): CoverageOption[] {
  const byId = new Map(COVERAGES_V3.map((c) => [c.id, c]));
  const src = options && options.length === 3 ? options : [...COVERAGES_V3];
  return src.map((opt) => {
    const base = byId.get(opt.id);
    return {
      id: opt.id,
      label: opt.label || base?.label || opt.id.toUpperCase(),
      stops: opt.stops || base?.stops || '',
      givesUp: opt.givesUp || base?.givesUp || '',
      subtitle: opt.subtitle || base?.subtitle || '',
    };
  });
}

export function DynastyCoverageSelector({
  coverage,
  options,
  boss,
  analysis,
  onChange,
}: {
  coverage: 'drop' | 'switch' | 'blitz';
  options?: CoverageOption[];
  boss?: Boss | null;
  analysis?: PostG2Analysis | null;
  onChange: (next: 'drop' | 'switch' | 'blitz') => void;
}) {
  const coverages = normalizeCoverageOptions(options);
  const hints = buildCoverageHints({ boss, analysis });

  return (
    <div className="dv-cov-block">
      <div className="dv-cov-label-row">
        <span className="dv-meta">Defensive coverage</span>
        <span className="dv-cov-note">Every choice trades one strength for one opening.</span>
      </div>
      <div className="dv-cov-grid" role="group" aria-label="Defensive coverage">
        {coverages.map((c) => {
          const selected = coverage === c.id;
          const hint = hints[c.id];
          return (
            <button
              key={c.id}
              type="button"
              className="dv-cov-card"
              aria-pressed={selected}
              onClick={() => onChange(c.id)}
            >
              <div className="dv-cov-card-head">
                <strong className="dv-cov-card-title">{c.label}</strong>
                {selected && (
                  <span className="dv-cov-selected">
                    <Check size={13} aria-hidden="true" />
                    Selected
                  </span>
                )}
              </div>
              <span className="dv-cov-tradeoff">
                <em>Stops:</em> {c.stops}
              </span>
              <span className="dv-cov-tradeoff is-givesup">
                <em>Gives up:</em> {c.givesUp}
              </span>
              {hint && <span className="dv-cov-hint">{hint}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
