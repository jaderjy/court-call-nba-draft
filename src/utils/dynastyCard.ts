import { ordinal } from './dynastyShare';

interface ShareResult {
  stamp: string;
  archetype: string;
  rule: string;
  signature: string;
  rounds: string[];
  record: string;
  cap: string;
  style: string;
  percentile: number | null;
  draftIq: number | null;
  rings: number;
  source: string;
}

export async function downloadDynastyV22Card(share: ShareResult) {
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#0E1015';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#161922';
  ctx.fillRect(35, 35, 890, 570);
  ctx.fillStyle = '#E85D22';
  ctx.fillRect(35, 35, 890, 7);
  const line = (value: string, x: number, y: number, font: string, color: string, max = 830) => {
    ctx.fillStyle = color;
    ctx.font = font;
    ctx.fillText(value, x, y, max);
  };

  line('HOOPDUEL    /    $15 DYNASTY', 70, 92, '600 22px IBM Plex Mono, monospace', '#E5A93C');
  line(share.stamp, 70, 143, '700 43px Barlow Condensed, sans-serif', '#F0F2F5');
  line(`${share.rings} ${share.rings === 1 ? 'RING' : 'RINGS'}`, 70, 259, '800 112px Barlow Condensed, sans-serif', '#F0F2F5', 550);
  line(share.record + ' OVERALL', 620, 243, '600 24px IBM Plex Mono, monospace', '#E5A93C', 245);
  ctx.strokeStyle = '#272C3A';
  ctx.beginPath();
  ctx.moveTo(70, 282);
  ctx.lineTo(888, 282);
  ctx.stroke();
  line(`${share.archetype}  ·  ${share.rule}`, 70, 330, '600 28px Inter, sans-serif', '#F0F2F5');
  if (share.rounds.length) line(share.rounds.join('   /   '), 70, 384, '400 22px IBM Plex Mono, monospace', '#F0F2F5', 820);
  if (share.cap) line(`${share.cap}   ·   ${share.style}`, 70, 435, '400 24px IBM Plex Mono, monospace', '#9BA3B0');
  if (share.signature) line(`Finals · ${share.signature}`, 70, 480, '500 24px Inter, sans-serif', '#9BA3B0');
  if (share.percentile != null) {
    line(`${ordinal(share.percentile)} percentile   ·   Draft IQ ${share.draftIq}/100`, 70, 536, '600 25px Inter, sans-serif', '#E5A93C');
    line(share.source, 70, 568, '400 17px IBM Plex Mono, monospace', '#9BA3B0');
  }

  const filename = 'hoopduel-dynasty.png';
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File === 'function') {
    const file = new File([blob], filename, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          text: `HoopDuel $15 Dynasty ${share.stamp}: ${share.rings} ${share.rings === 1 ? 'ring' : 'rings'} (${share.record})`,
          url: `${window.location.origin}/15-dollar-dynasty`,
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
