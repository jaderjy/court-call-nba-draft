import { useState } from 'react';
import { Copy, Download, Trophy } from 'lucide-react';
import { copyText } from '../../utils/copyText';
import { downloadDynastyV22Card } from '../../utils/dynastyCard';
import { DynastyRoundStrip } from './DynastySeries';
import type { Attempt, Board, DynastyPlayer, Mode } from './types';

export type Result = Pick<Attempt,'version'|'rings'|'round'|'roundResults'|'totalWins'|'totalLosses'|'report'>;

const labels = ['R1', 'R2', 'R3', 'Finals', 'Ring #1', 'R5+'];
const percent = (value: number) => Math.round(value * 100);

function Distribution({ report }: { report: NonNullable<Result['report']> }) {
  const max = Math.max(.2, ...report.distribution) * 1.13;
  const top = 20, bottom = 133;
  const coordinates = report.distribution.map((p, i) => [40 + i * 96, bottom - p / max * (bottom - top)]);
  const curve = coordinates.slice(1).reduce((path, [x,y], index) => {
    const [previousX, previousY] = coordinates[index];
    const mid = (previousX + x) / 2;
    return `${path} C ${mid} ${previousY}, ${mid} ${y}, ${x} ${y}`;
  }, `M ${coordinates[0].join(' ')}`);
  const [x,y] = coordinates[report.band];
  const maxLabel = Math.ceil(max * 100);
  return <section className="dv-distribution" aria-labelledby="dv-performance">
    <div className="dv-section-head">
      <h2 id="dv-performance">{percent(report.percentile)}th percentile</h2>
      <p>{report.source}{report.measured ? ` · ${report.measured} posted finishes` : ` · ${report.sample} sampled opening builds`}</p>
    </div>
    <svg className="dv-chart" viewBox="0 0 560 147" role="img" aria-label={`Progress distribution. Your finish at ${labels[report.band]}. Ties get half weight in the percentile.`}>
      <path className="dv-chart-axis" d="M40 18V133H520" />
      <text x="33" y="24" textAnchor="end">{maxLabel}%</text>
      <text x="33" y="133" textAnchor="end">0</text>
      <path className="dv-chart-fill" d={`${curve} L 520 133 L 40 133 Z`} />
      <path className="dv-chart-line" d={curve} />
      <path className="dv-chart-marker" d={`M ${x} ${y} V133`} />
      <circle className="dv-chart-dot" cx={x} cy={y} r="5" />
      <text className="dv-chart-you" x={x + (report.band === 0 ? 9 : report.band === 5 ? -9 : 0)}
        y={Math.max(14, y - 11)} textAnchor={report.band === 0 ? 'start' : report.band === 5 ? 'end' : 'middle'}>YOU</text>
    </svg>
    <div className="dv-chart-labels">{labels.map(label => <span key={label}>{label}</span>)}</div>
  </section>;
}

export function DynastyResults({ result, board, mode, stamp, shareLink, countdown, onPractice }: {
  result: Result;
  board: Board;
  mode: Mode;
  stamp: string;
  shareLink: string;
  countdown: string;
  onPractice: (players?: DynastyPlayer[]) => void;
}) {
  const [notice, setNotice] = useState('');
  const report = result.report;
  const record = `${result.totalWins}–${result.totalLosses}`;
  const round = result.roundResults.at(-1);
  const rounds = result.roundResults.filter(r => r.round <= 4).map(r => `R${r.round} ${r.wins}–${r.losses}`);
  const share = {
    stamp, archetype: board.archetype.name, rule: board.rule.name, signature: board.signature?.name ?? '',
    rounds, record, cap: report?.capShape.map(n => '$'+n).join(' · ') || '', style: report?.style ?? '',
    percentile: report ? percent(report.percentile) : null,
    draftIq: report ? percent(report.draftIq) : null, rings: result.rings, source: report?.source ?? '',
  };
  const text = [
    `HOOPDUEL · $15 DYNASTY · ${stamp}`, `${share.archetype} · ${share.rule}`,
    `${result.rings} ${result.rings === 1 ? 'ring' : 'rings'} · ${record} overall`, rounds.join('  /  '),
    share.cap && `${share.cap} · ${share.style}`, share.signature && `Finals · ${share.signature}`,
    report && `${share.percentile}th percentile (${share.source}) · Draft IQ ${share.draftIq}th percentile`,
    shareLink,
  ].filter(Boolean).join('\n');
  async function copy(message: string, confirmation: string) {
    if (await copyText(message)) setNotice(confirmation);
    else setNotice('Copy was unavailable. You can download the card.');
  }
  return <section className="dv-results">
    <header className="dv-result-heading">
      {result.rings > 0 && <Trophy size={28} aria-hidden="true"/>}
      <p className="dv-meta">{stamp} · {mode === 'daily' ? 'Official run' : 'Unranked run'}</p>
      <h2>{result.rings > 0 ? `${result.rings} ${result.rings === 1 ? 'ring' : 'rings'}` : round?.stage || 'Playoff result'}</h2>
      <p>{record} overall{round?.stage && result.rings > 0 ? ` · ${round.stage}` : ''}</p>
      <div className="dv-actions">
        <button type="button" className="dv-primary" onClick={() => void copy(text, 'Score copied.')}><Copy size={16}/> Copy score</button>
        <button type="button" className="dv-secondary" onClick={() => downloadDynastyV22Card(share)}><Download size={16}/> Download card</button>
        <button type="button" className="dv-secondary" onClick={() => void copy(shareLink, 'Challenge link copied.')}>Copy challenge link</button>
      </div>
      {!!notice && <p role="status">{notice}</p>}
    </header>
    {report && <Distribution report={report} />}
    <DynastyRoundStrip rounds={result.roundResults} />
    {report && <details className="dv-lab">
      <summary>GM Lab <span>Draft IQ, fit and an alternate five</span></summary>
      <div className="dv-lab-grid">
        <section><h3>Draft IQ vs. series luck</h3><p>Opening five · <strong>{percent(report.draftIq)}th percentile</strong> of modeled legal builds.</p>
          <p>Expected {report.expectedWins.toFixed(1)} wins in the games played. Your five won {report.playedWins}.</p></section>
        <section><h3>Fit autopsy</h3><p>{report.fit.strength}</p>
          {report.fit.issues.map(issue => <p key={issue.label}><strong>{issue.label}</strong> · {issue.copy}</p>)}
          {report.turningPoint && <p>{report.turningPoint}</p>}</section>
      </div>
      <ul className="dv-lab-roster">
        {report.fit.roster.map(player => <li key={player.id}><strong>{player.name}</strong><span>{player.overall} OVR · {player.strengths.join(' / ')}</span></li>)}
      </ul>
      {report.alternate && <details className="dv-alternate"><summary>Reveal an alternate five</summary>
        <p>{percent(report.alternate.chance)}% estimated championship chance.</p>
        <p>{report.alternate.players.map(p => p.name).join(' · ')}</p>
        <button type="button" className="dv-secondary" onClick={() => onPractice(report.alternate?.players)}>Run it back in practice</button>
      </details>}
      <button type="button" className="dv-secondary" onClick={() => void copy(
        `${text}\n\n${report.fit.roster.map(p => `${p.name} (${p.overall} OVR)`).join(' · ')}\n${report.fit.issues.map(issue => issue.copy).join(' ')}`,
        'Full debrief copied.'
      )}>Copy full debrief</button>
    </details>}
    {report?.tomorrow && mode === 'daily' && <section className="dv-next">
      <div><p className="dv-meta">Tomorrow · {countdown}</p><h2>{report.tomorrow.board}</h2></div>
      <p>{report.tomorrow.rule} · Finals: {report.tomorrow.modifier}</p>
    </section>}
    <button type="button" className="dv-secondary" onClick={() => onPractice()}>Play in practice</button>
  </section>;
}
