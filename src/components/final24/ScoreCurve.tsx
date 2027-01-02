import { useId } from 'react';
import { formatFinal24Beats } from '../../utils/final24Card';

export interface ScoreCurveProps {
  score: number;
  beats: number;
  histogram: number[];
  subline?: string | null;
  className?: string;
}

export function buildCurvePath(histogram: number[]): string {
  const safeHist = histogram.length === 20 ? histogram : Array(20).fill(0);
  const mx = Math.max(1, ...safeHist);
  const pts: Array<[number, number]> = safeHist.map((v, i) => {
    const prev = i > 0 ? safeHist[i - 1] : v * 0.6;
    const next = i < safeHist.length - 1 ? safeHist[i + 1] : v * 0.4;
    const a = prev + 2 * v + next;
    return [i * 23 + 11.5, 92 - (a / 4 / mx) * 78];
  });

  let d = `M0 92L0 ${pts[0][1] + 3}`;
  pts.forEach((p, i) => {
    const r = i > 0 ? pts[i - 1] : [0, p[1] + 3];
    const midX = (r[0] + p[0]) / 2;
    d += `C${midX} ${r[1]} ${midX} ${p[1]} ${p[0]} ${p[1]}`;
  });
  d += 'L460 92Z';
  return d;
}

export function ScoreCurve({ score, beats, histogram, className = '' }: ScoreCurveProps) {
  const clipId = `f24d-cv-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const clamped = Math.max(0, Math.min(100, score));
  const pathD = buildCurvePath(histogram);
  const x = (clamped / 100) * 460;
  const lineX = Math.max(1.5, Math.min(458.5, x));
  const labelRight = clamped < 88;
  const labelX = labelRight ? lineX + 7 : lineX - 7;
  const labelAnchor = labelRight ? 'start' : 'end';

  return (
    <svg
      className={`f24d-cv${className ? ` ${className}` : ''}`}
      viewBox="0 0 460 112"
      role="img"
      aria-label={`Score distribution curve. Your score of ${clamped} is ${formatFinal24Beats(clamped, beats, { lower: true })}.`}
    >
      <defs>
        <clipPath id={clipId}>
          <rect x={0} y={0} width={x} height={112} />
        </clipPath>
      </defs>
      <path d={pathD} fill="#2B4079" />
      <path d={pathD} fill="#FFFFFF" clipPath={`url(#${clipId})`} />
      <path d={`M${lineX} 4V92`} stroke="#F0313F" strokeWidth={3.5} />
      <text
        x={labelX}
        y={18}
        textAnchor={labelAnchor}
        fill="#FFFFFF"
        className="f24d-cv-you"
      >
        You
      </text>
      <path d="M0 92H460" stroke="#3B528C" strokeWidth={1} />
      <g fill="#D0DCF4" className="f24d-cv-axis">
        <text x={0} y={109} textAnchor="start">0</text>
        <text x={230} y={109} textAnchor="middle">50</text>
        <text x={460} y={109} textAnchor="end">100</text>
      </g>
    </svg>
  );
}
