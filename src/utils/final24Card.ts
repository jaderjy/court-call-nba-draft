// Canvas PNG Share Card generator for Final 24 (Editorial Broadcast dark card)
// Strictly matches locked spec: NO "/ 100", status + tries, optional forfeited tag,
// 3 stat boxes (WIN PROB, UNDERDOG, RESULT), zero player names spoiled.

import { getFinal24ResultLabel, type Final24Outcome } from '../../shared/final24Engine';

export interface Final24CardInput {
  challengeNumber: number;
  defenseName: string;
  scenarioLabel: string;
  targetWinProb: number;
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
    { label: data.targetWinProb === 50 ? 'WIN CHANCE' : `WIN CHANCE · PAR ${data.targetWinProb}%`, value: `${data.winProb}%`, color: data.winProb >= data.targetWinProb * 1.5 ? '#34D399' : '#F5F1EA' },
    { label: 'UNDERDOG', value: `${data.multiplierDisplay}×`, color: '#E5B54F' },
    {
      label: 'RESULT',
      value: getFinal24ResultLabel(data),
      color: data.outcome === 'overtime' ? '#E5B54F' : data.made ? '#34D399' : '#EF4444',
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
