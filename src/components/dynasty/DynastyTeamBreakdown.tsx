import type { BreakdownTeam, SeriesBreakdown } from './types';

const BARS: [keyof BreakdownTeam['bars'], string][] = [
  ['offense', 'Offense'],
  ['defense', 'Defense'],
  ['playmaking', 'Playmaking'],
  ['rebounding', 'Rebounding'],
  ['clutch', 'Clutch'],
];

// Same 55-100 scale the live draft uses for its rating bars.
const width = (value: number) => `${Math.max(4, Math.min(100, ((value - 55) / 45) * 100))}%`;
const signed = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)}`;

export function DynastyTeamBreakdown({ breakdown }: { breakdown: SeriesBreakdown }) {
  const { you, opponent, takeaway } = breakdown;
  return (
    <section className="dv-breakdown" aria-label="Team breakdown">
      <p className="dv-breakdown-takeaway">{takeaway}</p>
      <div className="dv-breakdown-body">
        <div className="dv-breakdown-ovr">
          <div>
            <strong>{you.teamOvr.toFixed(1)}</strong>
            <span>Your Team OVR</span>
          </div>
          <div data-side="opponent">
            <strong>{opponent.teamOvr.toFixed(1)}</strong>
            <span>Opponent</span>
          </div>
        </div>
        <ul className="dv-breakdown-bars">
          {BARS.map(([key, label]) => (
            <li key={key} aria-label={`${label}: you ${you.bars[key]}, opponent ${opponent.bars[key]}`}>
              <span>{label}</span>
              <div className="dv-breakdown-track" aria-hidden="true">
                <i style={{ width: width(you.bars[key]) }} data-ahead={you.bars[key] >= opponent.bars[key]} />
                <b style={{ left: width(opponent.bars[key]) }} />
              </div>
              <strong>{you.bars[key]}</strong>
              <small>vs {opponent.bars[key]}</small>
            </li>
          ))}
        </ul>
      </div>
      <div className="dv-breakdown-tags">
        <span className="dv-meta">{you.fitLabel} {signed(you.fitBonus)}</span>
        {you.tags.map((tag) => (
          <span key={tag.label} className="dv-stat-chip" data-tone={tag.delta > 0 ? 'gain' : 'cost'}>
            {tag.label} {signed(tag.delta)}
          </span>
        ))}
        {you.oopCount > 0 && (
          <span className="dv-stat-chip" data-tone="cost">{you.oopCount} out of position</span>
        )}
      </div>
      {!!you.usage?.length && (
        <div className="dv-usage">
          <h4>Usage <small>share of your shots, free-throw trips and turnovers</small></h4>
          <ul>
            {you.usage.map((p) => (
              <li key={p.id}>
                <span>{p.name}</span>
                <div className="dv-breakdown-track" aria-hidden="true"><i data-usage="true" style={{ width: `${Math.min(100, p.usage * 2)}%` }} /></div>
                <strong>{Math.round(p.usage)}%</strong>
                <small>{p.ppg.toFixed(1)} PPG · {p.ts}% TS</small>
              </li>
            ))}
          </ul>
          {opponent.usage?.[0] && (
            <p>Their top option: {opponent.usage[0].name}, {Math.round(opponent.usage[0].usage)}% usage, {opponent.usage[0].ppg.toFixed(1)} PPG.</p>
          )}
        </div>
      )}
    </section>
  );
}
