// Canvas PNG Share Card generator for Final 24 (legacy + card draft).
// Kept free of shared/final24Engine imports so the new Final 24 bundle stays lightweight.

export type Final24Outcome = 'win' | 'loss' | 'ot-win' | 'ot-loss';

export interface Final24CardInput {
  challengeNumber: number;
  defenseName: string;
  scenarioLabel: string;
  playName: string;
  winProb: number;
  multiplierDisplay: string;
  score: number;
  status?: 'CLEARED' | 'SHORT';
  triesUsed: number;
  made: boolean;
  outcome?: Final24Outcome;
  clockLeft: number;
  forfeitedScore?: number | null;
}

export interface Final24DraftCardInput {
  challengeNumber: number | null;
  defenseName: string;
  score: number;
  beats: number;
  triesUsed: number;
  histogram?: number[];
}

function legacyResultLabel(data: { made: boolean; outcome?: Final24Outcome; clockLeft?: number }): string {
  if (data.outcome === 'win') return 'WIN';
  if (data.outcome === 'ot-win') return 'WIN IN OT';
  if (data.outcome === 'ot-loss') return 'LOSS IN OT';
  if (data.outcome === 'loss') return 'LOSS';
  return data.made ? `✓ MADE · ${Number(data.clockLeft ?? 0.4).toFixed(1)}s` : '✕ MISS';
}

/**
 * Shared phrasing for Final 24 score comparison.
 * At 100, never claim "Better than 100%". Below 100, cap at 99%.
 */
export function formatFinal24Beats(
  score: number,
  beats: number,
  options?: { short?: boolean; lower?: boolean }
): string {
  if (Math.round(score) >= 100) {
    return options?.lower ? 'the best play there is today' : 'The best play there is today';
  }
  const pct = Math.max(0, Math.min(99, Math.round(beats)));
  const noun = options?.short ? 'plays' : 'today’s possible plays';
  return options?.lower ? `better than ${pct}% of ${noun}` : `Better than ${pct}% of ${noun}`;
}

/**
 * Exact share text for the card draft Final 24.
 * No player names, no shooter, no call.
 */
export function buildFinal24DraftShareText(data: Final24DraftCardInput): string {
  const num = data.challengeNumber != null ? ` #${data.challengeNumber}` : '';
  const tries = data.triesUsed === 1 ? '1 try' : `${data.triesUsed} tries`;
  const url = typeof window !== 'undefined' ? `${window.location.origin}/final-24` : 'https://hoopduel.app/final-24';
  const beatsText = formatFinal24Beats(data.score, data.beats, { short: true, lower: true });
  return `Final 24${num} · vs. ${data.defenseName} · ${Math.round(data.score)} · ${beatsText} · ${tries}\n${url}`;
}

export async function downloadFinal24DraftCard(data: Final24DraftCardInput) {
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 600;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const score = Math.round(data.score);
  const beatsLabel = formatFinal24Beats(data.score, data.beats, { short: true });
  const tries = data.triesUsed === 1 ? '1 try' : `${data.triesUsed} tries`;
  const numLabel = data.challengeNumber != null ? ` #${data.challengeNumber}` : '';

  // Backboard navy, white, and red share card — no player names, shooter, or call
  ctx.fillStyle = '#080C15';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  };

  // Outer metal frame with soft red backboard glow
  ctx.save();
  ctx.shadowColor = 'rgba(255, 49, 63, 0.42)';
  ctx.shadowBlur = 26;
  const metal = ctx.createLinearGradient(36, 36, 924, 564);
  metal.addColorStop(0, '#F3F7FF');
  metal.addColorStop(0.38, '#8D9CBE');
  metal.addColorStop(0.62, '#D5DEF0');
  metal.addColorStop(1, '#66769E');
  ctx.fillStyle = metal;
  roundRect(36, 36, 888, 528, 18);
  ctx.fill();
  ctx.restore();

  // Red LED strip
  const redStrip = ctx.createLinearGradient(0, 42, 0, 558);
  redStrip.addColorStop(0, '#FF4552');
  redStrip.addColorStop(1, '#E3222F');
  ctx.fillStyle = redStrip;
  roundRect(42, 42, 876, 516, 13);
  ctx.fill();

  // Inner white frame
  ctx.fillStyle = '#F4F7FD';
  roundRect(49, 49, 862, 502, 8);
  ctx.fill();

  // Navy glass panel with faint diagonal shines
  ctx.save();
  roundRect(54, 54, 852, 492, 5);
  ctx.clip();
  const glass = ctx.createLinearGradient(0, 54, 0, 546);
  glass.addColorStop(0, '#1E3D86');
  glass.addColorStop(1, '#0C1A42');
  ctx.fillStyle = glass;
  ctx.fillRect(54, 54, 852, 492);
  ctx.fillStyle = 'rgba(214, 228, 255, 0.12)';
  ctx.beginPath();
  ctx.moveTo(220, 54);
  ctx.lineTo(360, 54);
  ctx.lineTo(160, 546);
  ctx.lineTo(20, 546);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(214, 228, 255, 0.07)';
  ctx.beginPath();
  ctx.moveTo(410, 54);
  ctx.lineTo(475, 54);
  ctx.lineTo(275, 546);
  ctx.lineTo(210, 546);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const text = (str: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left', maxWidth?: number) => {
    ctx.fillStyle = color;
    ctx.font = font;
    ctx.textAlign = align;
    if (maxWidth) ctx.fillText(str, x, y, maxWidth);
    else ctx.fillText(str, x, y);
  };

  text(`HOOPDUEL · FINAL 24${numLabel}`, 88, 108, '600 22px IBM Plex Mono, monospace', '#FF7681');
  text(`VS. ${data.defenseName.toUpperCase()}`, 872, 108, '600 22px IBM Plex Mono, monospace', '#D0DCF4', 'right');

  // Big whole-number score
  text(String(score), 88, 254, '800 148px Barlow Condensed, sans-serif', '#FFFFFF');
  text(beatsLabel, 282, 206, '600 30px Inter, sans-serif', '#FFFFFF');
  text(tries, 282, 246, '600 22px IBM Plex Mono, monospace', '#D0DCF4');

  // 20-bar distribution curve (white up to score, #2B4079 after, red line marked YOU)
  const hist = Array.isArray(data.histogram) && data.histogram.length === 20
    ? data.histogram
    : Array(20).fill(1);
  const maxVal = Math.max(1, ...hist);
  const activeBucket = Math.max(0, Math.min(19, Math.floor(score / 5)));
  const chartX = 88;
  const chartY = 308;
  const chartW = 784;
  const chartH = 144;
  const barGap = 8;
  const barW = (chartW - barGap * 19) / 20;

  hist.forEach((count, idx) => {
    const h = Math.max(10, Math.round((count / maxVal) * chartH));
    const bx = chartX + idx * (barW + barGap);
    const by = chartY + chartH - h;
    ctx.fillStyle = idx <= activeBucket ? '#FFFFFF' : '#2B4079';
    ctx.fillRect(bx, by, barW, h);
  });

  const youX = chartX + (Math.max(0, Math.min(100, score)) / 100) * chartW;
  ctx.strokeStyle = '#F0313F';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(youX, chartY - 6);
  ctx.lineTo(youX, chartY + chartH);
  ctx.stroke();
  text(
    'YOU',
    youX > chartX + chartW - 56 ? youX - 10 : youX + 10,
    chartY + 14,
    '800 18px Barlow Condensed, sans-serif',
    '#FFFFFF',
    youX > chartX + chartW - 56 ? 'right' : 'left'
  );

  text('0', chartX, chartY + chartH + 24, '500 16px IBM Plex Mono, monospace', '#D0DCF4');
  text('50', chartX + chartW / 2, chartY + chartH + 24, '500 16px IBM Plex Mono, monospace', '#D0DCF4', 'center');
  text('100', chartX + chartW, chartY + chartH + 24, '500 16px IBM Plex Mono, monospace', '#D0DCF4', 'right');

  // Footer
  text('Down 2 · 24 seconds left', 88, 514, '500 20px Inter, sans-serif', '#D0DCF4');
  text('hoopduel.app/final-24', 872, 514, '600 20px IBM Plex Mono, monospace', '#FFFFFF', 'right');

  const filename = `hoopduel-final-24-${data.challengeNumber ?? 'daily'}.png`;
  const shareText = buildFinal24DraftShareText(data);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File === 'function') {
    const file = new File([blob], filename, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          text: shareText,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
  }

  const link = document.createElement('a');
  link.download = filename;
  link.href = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png');
  link.click();
  if (blob) window.setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}

export async function downloadFinal24Card(data: Final24CardInput) {
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 600;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Background
  ctx.fillStyle = '#0E1015';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Card panel
  ctx.fillStyle = '#161922';
  ctx.fillRect(36, 36, 888, 528);
  ctx.strokeStyle = '#272C3A';
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, 888, 528);

  // Top orange rule
  ctx.fillStyle = '#E85D22';
  ctx.fillRect(36, 36, 888, 7);

  const text = (str: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left', maxWidth?: number) => {
    ctx.fillStyle = color;
    ctx.font = font;
    ctx.textAlign = align;
    if (maxWidth) ctx.fillText(str, x, y, maxWidth);
    else ctx.fillText(str, x, y);
  };

  // Header row
  text(`HOOPDUEL · FINAL 24 #${data.challengeNumber}`, 76, 98, '600 22px IBM Plex Mono, monospace', '#E85D22');
  text(`${data.scenarioLabel.toUpperCase()} · VS. ${data.defenseName.toUpperCase()}`, 884, 98, '600 22px IBM Plex Mono, monospace', '#E5A93C', 'right');

  // Big score (1 decimal, NO / 100)
  text(data.score.toFixed(1), 76, 244, '800 132px Barlow Condensed, sans-serif', '#F0F2F5');

  // Right status badges (neutral score-first wording — no CLEARED/SHORT cliff)
  const badgeText = `Try ${data.triesUsed}/3`;
  text(badgeText, 884, 174, '600 24px IBM Plex Mono, monospace', '#E5B54F', 'right');
  text(data.playName, 884, 214, '600 28px Inter, sans-serif', '#F5F1EA', 'right');
  if (data.forfeitedScore != null) {
    text(`forfeited ${data.forfeitedScore.toFixed(1)}`, 884, 246, '500 20px IBM Plex Mono, monospace', '#958D81', 'right');
  }

  // Divider
  ctx.strokeStyle = '#272C3A';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(76, 286);
  ctx.lineTo(884, 286);
  ctx.stroke();

  // 3 stat boxes
  const boxY = 324;
  const boxH = 136;
  const gap = 20;
  const boxW = (808 - gap * 2) / 3;
  const boxes = [
    { label: 'WIN CHANCE', value: `${data.winProb}%`, color: data.winProb >= 75 ? '#34D399' : '#F5F1EA' },
    { label: 'UNDERDOG', value: `${data.multiplierDisplay}×`, color: '#E5B54F' },
    {
      label: 'RESULT',
      value: legacyResultLabel(data),
      color: (data.outcome ? data.outcome.endsWith('win') : data.made) ? '#34D399' : '#EF4444',
    },
  ];
  boxes.forEach((b, idx) => {
    const bx = 76 + idx * (boxW + gap);
    ctx.fillStyle = '#0E1015';
    ctx.fillRect(bx, boxY, boxW, boxH);
    ctx.strokeStyle = '#272C3A';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, boxY, boxW, boxH);
    text(b.label, bx + boxW / 2, boxY + 46, '600 18px IBM Plex Mono, monospace', '#8993A4', 'center');
    text(b.value, bx + boxW / 2, boxY + 98, '700 32px IBM Plex Mono, monospace', b.color, 'center', boxW - 24);
  });

  // Footer
  text('No names spoiled · Can you beat this score?', 76, 518, '500 20px Inter, sans-serif', '#958D81');
  text('hoopduel.app/final-24', 884, 518, '600 20px IBM Plex Mono, monospace', '#9BA3B0', 'right');

  const filename = `hoopduel-final-24-${data.challengeNumber}.png`;
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File === 'function') {
    const file = new File([blob], filename, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          text: `HoopDuel Final 24 #${data.challengeNumber}: ${data.score.toFixed(1)} pts (${data.winProb}% · ${data.multiplierDisplay}×)`,
          url: `${window.location.origin}/final-24`,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
  }

  const link = document.createElement('a');
  link.download = filename;
  link.href = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png');
  link.click();
  if (blob) window.setTimeout(() => URL.revokeObjectURL(link.href), 2000);
}
