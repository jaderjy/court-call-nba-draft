export interface ScoreCurveProps {
  score: number;
  beats: number;
  histogram: number[];
  subline?: string | null;
}

export function ScoreCurve({ score, beats, histogram, subline = null }: ScoreCurveProps) {
  const safeHist = histogram.length === 20 ? histogram : Array(20).fill(0);
  const maxVal = Math.max(1, ...safeHist);
  const activeBucket = Math.max(0, Math.min(19, Math.floor(score / 5)));

  return (
    <div className="f24d-score-block" data-final-part="score">
      <div className="f24d-score-top">
        <div className="f24d-score-num" aria-label={`Score ${score}`}>
          {score}
        </div>
        <div className="f24d-score-caption">
          <p className="f24d-beats">
            Better than {beats}% of today’s possible plays
          </p>
          {subline && <p className="f24d-score-subline">{subline}</p>}
        </div>
      </div>

      <div
        className="f24d-curve-wrap"
        role="img"
        aria-label={`Score distribution curve. Your score of ${score} is better than ${beats}% of today's possible plays.`}
      >
        <div className="f24d-curve-bars">
          {safeHist.map((count, idx) => {
            const pct = Math.max(6, Math.round((count / maxVal) * 100));
            const isYou = idx === activeBucket;
            return (
              <div key={idx} className={`f24d-curve-col${isYou ? ' is-you' : ''}`}>
                {isYou && <span className="f24d-curve-you">You</span>}
                <div
                  className="f24d-curve-bar"
                  style={{ height: `${pct}%` }}
                />
              </div>
            );
          })}
        </div>
        <div className="f24d-curve-axis" aria-hidden="true">
          <span>0</span>
          <span>50</span>
          <span>100</span>
        </div>
      </div>
    </div>
  );
}
