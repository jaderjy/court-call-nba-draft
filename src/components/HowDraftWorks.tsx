import type { CSSProperties, MouseEventHandler } from 'react';
import { HOME_BOARD } from '../utils/homeBoard';

const STAR = HOME_BOARD[0];
const STAR_PRICE = 11;

// An example that adds up: $20 spent, five positions filled.
const BIDS = [
  { who: 'You', amount: STAR_PRICE },
  { who: 'Friend', amount: 10 },
  { who: 'CPU', amount: 8 },
];
const FIVE = [
  { pos: 'PG', name: 'Holiday', jersey: '4', color: '#007A33', price: 3 },
  { pos: 'SG', name: 'Thompson', jersey: '11', color: '#1D428A', price: 2 },
  { pos: 'SF', name: 'James', jersey: STAR.jersey, color: STAR.color, price: STAR_PRICE },
  { pos: 'PF', name: 'Green', jersey: '23', color: '#1D428A', price: 2 },
  { pos: 'C', name: 'Gobert', jersey: '27', color: '#0C2340', price: 2 },
];
const GAMES = [[108, 101], [97, 104], [112, 99], [105, 103], [118, 107]];

/** Explains a draft in three pictures. Only the buttons are controls, so nothing else may look like one. */
export function HowDraftWorks({
  onPlay,
  onWarm,
  onFullRules,
  onSeeFormats,
}: {
  onPlay: () => void;
  onWarm: () => void;
  onFullRules: MouseEventHandler<HTMLAnchorElement>;
  onSeeFormats: () => void;
}) {
  return (
    <section id="how-a-draft-works" className="hd-how" aria-labelledby="how-heading">
      <div className="hd-how-head">
        <h2 id="how-heading" className="eb-display">How a draft works</h2>
        <div className="hd-how-actions">
          <a className="eb-btn eb-btn-secondary" href="/how-to-play" onClick={onFullRules}>
            Full rules
          </a>
          <button type="button" className="eb-btn eb-btn-secondary" onClick={onSeeFormats}>
            Choose a format
          </button>
          <button
            type="button"
            className="eb-btn eb-btn-primary hd-tactile-btn"
            onPointerEnter={onWarm}
            onFocus={onWarm}
            onTouchStart={onWarm}
            onClick={onPlay}
          >
            Play vs CPU
          </button>
        </div>
      </div>

      <ol className="hd-how-steps">
        <li>
          <div className="hd-how-art hd-how-bid" aria-hidden="true">
            <img src={`/caricatures/${STAR.id}.jpg`} alt="" width={120} height={120} loading="lazy" />
            <div>
              <strong>{STAR.name}</strong>
              {BIDS.map(b => <span key={b.who}><i>{b.who}</i><b>${b.amount}</b></span>)}
            </div>
          </div>
          <h3><b>1</b> Outbid the room</h3>
          <p>A player comes up. The highest bid gets them.</p>
        </li>
        <li>
          <div className="hd-how-art hd-how-five" aria-hidden="true">
            {FIVE.map(p => (
              <div key={p.pos} style={{ '--team': p.color } as CSSProperties}>
                <i>{p.pos}</i>
                <strong>{p.jersey}</strong>
                <span>{p.name}</span>
                <b>${p.price}</b>
              </div>
            ))}
          </div>
          <h3><b>2</b> Fill your roster spots using your budget</h3>
          <p>Pay up for a star, then find bargains that fit.</p>
        </li>
        <li>
          <div className="hd-how-art hd-how-series" aria-hidden="true">
            <div><i /><i>You</i><i>Friend</i></div>
            {GAMES.map(([you, them], i) => (
              <div key={i}>
                <i>G{i + 1}</i>
                <span className={you > them ? 'is-win' : undefined}>{you}</span>
                <span className={them > you ? 'is-win' : undefined}>{them}</span>
              </div>
            ))}
            <div className="hd-how-total"><i>Wins</i><span>4</span><span>1</span></div>
          </div>
          <h3><b>3</b> Best team wins</h3>
          <ul><li>Team fit matters</li></ul>
        </li>
      </ol>
    </section>
  );
}
