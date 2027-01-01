import { RoomState } from '../types';
import { formatTeamOvr } from './formatOvr';

export function downloadMatchupCard(room: RoomState) {
  const sim = room.simulation;
  if (!sim) return;

  const teamA = room.managers.find((m) => m.id === sim.series.teamA.id);
  const teamB = room.managers.find((m) => m.id === sim.series.teamB.id);
  const maxRosterLen = Math.max(5, teamA?.roster.length || 5, teamB?.roster.length || 5);

  const cardY = 186;
  const rowH = maxRosterLen > 7 ? 42 : maxRosterLen > 5 ? 46 : 58;
  const headerH = 66;
  const cardH = headerH + 22 + maxRosterLen * rowH + 14;
  const footerSpace = 68;

  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = cardY + cardH + footerSpace;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const H = canvas.height;

  // Night Court sports-poster canvas
  ctx.fillStyle = '#070B0C';
  ctx.fillRect(0, 0, 1200, H);

  // Night Court frame
  ctx.strokeStyle = '#606a64';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, 1164, H - 36);

  // Top ink banner
  ctx.fillStyle = '#101516';
  ctx.fillRect(18, 18, 1164, 52);

  ctx.fillStyle = '#FFB65F';
  ctx.font = 'bold 20px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`HOOPDUEL  //  ${sim.formatLabel.toUpperCase()}`, 44, 51);

  ctx.fillStyle = '#FFF6E7';
  ctx.textAlign = 'right';
  ctx.fillText(`ROOM ${room.code}`, 1156, 51);

  // Champion headline
  ctx.fillStyle = '#FFF6E7';
  ctx.font = 'bold 46px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${sim.championName.toUpperCase()} WINS (${sim.series.seriesScore})`, 600, 124);

  if (sim.mvp) {
    ctx.fillStyle = '#FF7900';
    ctx.font = 'bold 17px "IBM Plex Mono", monospace';
    ctx.fillText(`FINALS MVP: ${sim.mvp.name.toUpperCase()}  •  ${sim.mvp.statLine}`, 600, 158);
  }

  const showRatings = room.settings.showRatings !== false;

  const drawTeamCard = (mgr: typeof teamA, x: number, isChamp: boolean, ovr: number) => {
    if (!mgr) return;
    const w = 504;
    const y = cardY;

    // Hard offset shadow
    ctx.fillStyle = '#101516';
    ctx.fillRect(x + 8, y + 8, w, cardH);

    // Card surface
    ctx.fillStyle = '#141A1B';
    ctx.fillRect(x, y, w, cardH);
    ctx.strokeStyle = '#606a64';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, w, cardH);

    // Header strip
    ctx.fillStyle = isChamp ? '#FFB65F' : '#202A28';
    ctx.fillRect(x, y, w, headerH);
    ctx.beginPath();
    ctx.moveTo(x, y + headerH);
    ctx.lineTo(x + w, y + headerH);
    ctx.strokeStyle = '#606a64';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = isChamp ? '#070B0C' : '#FFF6E7';
    ctx.font = 'bold 26px "Barlow Condensed", sans-serif';
    ctx.fillText(
      `${isChamp ? 'CHAMP • ' : ''}${mgr.name.toUpperCase()}`,
      x + 18,
      y + 42,
      showRatings ? w - 150 : w - 36
    );

    if (showRatings) {
      ctx.fillStyle = '#101516';
      ctx.fillRect(x + w - 122, y + 14, 106, 38);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFB65F';
      ctx.font = 'bold 20px "IBM Plex Mono", monospace';
      ctx.fillText(`${formatTeamOvr(ovr)} OVR`, x + w - 69, y + 40);
    }

    // Players list (dynamically sized for 5–10 player rosters)
    const rowStart = y + headerH + 16;
    mgr.roster.forEach((slot, i) => {
      const ry = rowStart + i * rowH;
      const boxH = rowH - 8;

      ctx.fillStyle = slot.isBench ? '#25302D' : '#202A28';
      ctx.fillRect(x + 14, ry, w - 28, boxH);
      ctx.strokeStyle = '#606a64';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 14, ry, w - 28, boxH);

      const textY = ry + boxH / 2 + 6;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFF6E7';
      ctx.font = 'bold 14px "IBM Plex Mono", monospace';
      ctx.fillText(slot.slotType, x + 26, textY);

      if (slot.pick?.player) {
        ctx.fillStyle = '#FFF6E7';
        ctx.font = 'bold 16px "Inter", sans-serif';
        ctx.fillText(
          slot.pick.player.name || 'Player',
          x + 78,
          textY,
          showRatings ? w - 210 : w - 165
        );

        ctx.textAlign = 'right';
        if (showRatings && slot.pick.player.ovr !== undefined) {
          ctx.fillStyle = '#FFF6E7';
          ctx.font = 'bold 15px "IBM Plex Mono", monospace';
          ctx.fillText(`${slot.pick.player.ovr}`, x + w - 82, textY);
        }

        ctx.fillStyle = slot.pick.source === 'forced' ? '#FF958A' : '#55F5C4';
        ctx.font = 'bold 14px "IBM Plex Mono", monospace';
        const priceLabel =
          slot.pick.source === 'forced'
            ? 'FORCE'
            : slot.pick.source === 'snake'
            ? 'PICK'
            : `$${slot.pick.pricePaid}`;
        ctx.fillText(priceLabel, x + w - 24, textY);
      }
    });
  };

  drawTeamCard(teamA, 56, sim.championId === sim.series.teamA.id, sim.series.teamA.ovr);
  drawTeamCard(teamB, 640, sim.championId === sim.series.teamB.id, sim.series.teamB.ovr);

  // Center VS stamp
  const vsY = cardY + cardH / 2;
  ctx.fillStyle = '#101516';
  ctx.fillRect(574, vsY - 24 + 4, 52, 48);
  ctx.fillStyle = '#FF7900';
  ctx.fillRect(574, vsY - 24, 52, 48);
  ctx.strokeStyle = '#606a64';
  ctx.lineWidth = 3;
  ctx.strokeRect(574, vsY - 24, 52, 48);
  ctx.fillStyle = '#070B0C';
  ctx.font = 'bold 20px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('VS', 600, vsY + 7);

  // Footer
  ctx.fillStyle = '#FFF6E7';
  ctx.font = 'bold 14px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(
    `HOOPDUEL  •  ${room.settings.rosterSize}-PLAYER ROSTER  •  ${room.settings.poolPreset.toUpperCase()} POOL`,
    600,
    H - 34
  );

  // Trigger download
  const link = document.createElement('a');
  link.download = `hoopduel-${room.code.toLowerCase()}-matchup.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export function downloadDeepCutCard(opts: {
  mode: 'daily' | 'endless';
  challengeNum: number;
  totalPoints: number;
  hits: number;
  totalRounds: number;
  results: { valid: boolean; points: number }[];
}) {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Editorial Broadcast Arena Slate card
  ctx.fillStyle = '#0E1015';
  ctx.fillRect(0, 0, 960, 480);

  ctx.fillStyle = '#161922';
  ctx.fillRect(28, 28, 904, 424);
  ctx.strokeStyle = '#272C3A';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, 904, 424);

  ctx.fillStyle = '#E85D22';
  ctx.fillRect(28, 28, 904, 6);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#E5A93C';
  ctx.font = '600 20px "IBM Plex Mono", monospace';
  ctx.fillText(
    opts.mode === 'daily'
      ? `HOOPDUEL  ·  SHOTCLOCK #${opts.challengeNum}`
      : 'HOOPDUEL  ·  ENDLESS SHOTCLOCK',
    56,
    78
  );

  ctx.fillStyle = '#F0F2F5';
  ctx.font = '800 96px "Barlow Condensed", sans-serif';
  ctx.fillText(`${opts.totalPoints} pts`, 54, 184);

  ctx.fillStyle = '#9BA3B0';
  ctx.font = '500 24px "Inter", sans-serif';
  ctx.fillText(`${opts.hits} of ${opts.totalRounds} correct`, 56, 228);

  opts.results.forEach((result, index) => {
    const x = 56 + index * 122;
    const isMythic = result.valid && result.points >= 90;
    const isDeepCut = result.valid && result.points >= 70 && result.points < 90;
    const isSolid = result.valid && result.points >= 40 && result.points < 70;
    const fill = !result.valid
      ? '#1E222E'
      : isMythic
      ? '#8B5CF6'
      : isDeepCut
      ? '#34D399'
      : isSolid
      ? '#E85D22'
      : '#E5A93C';
    const textColor = !result.valid ? '#788292' : isMythic ? '#FFFFFF' : '#0E1015';

    ctx.fillStyle = fill;
    ctx.fillRect(x, 268, 108, 70);
    if (!result.valid) {
      ctx.strokeStyle = '#272C3A';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, 268, 108, 70);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = textColor;
    ctx.font = '700 28px "IBM Plex Mono", monospace';
    ctx.fillText(result.valid ? `+${result.points}` : '·', x + 54, 313);
  });

  ctx.textAlign = 'left';
  ctx.fillStyle = '#788292';
  ctx.font = '500 18px "IBM Plex Mono", monospace';
  ctx.fillText(`${window.location.host}/shotclock`, 56, 408, 848);

  const link = document.createElement('a');
  link.download = `hoopduel-shotclock-${opts.mode === 'daily' ? opts.challengeNum : 'endless'}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export function downloadDynastyCard(opts: {
  mode: 'daily' | 'random';
  challengeNum: number;
  rings: number;
  totalWins: number;
  totalLosses: number;
  furthestRound?: number;
  stageLabel?: string;
  roundResults?: { round: number; userWins: number; bossWins: number; won: boolean }[];
  perkIcons?: string[];
  houseRuleName?: string;
  squadByPos?: Record<string, { name?: string; capCost?: number } | null>;
}) {
  const rounds = (opts.roundResults || []).slice(0, 12);
  const furthest = opts.furthestRound ?? Math.max(1, rounds.length);
  const H = 640;
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Editorial Broadcast dark slate canvas (zero pure #000000)
  ctx.fillStyle = '#0E1015';
  ctx.fillRect(0, 0, 960, H);

  ctx.fillStyle = '#161922';
  ctx.fillRect(28, 28, 904, H - 56);
  ctx.strokeStyle = '#272C3A';
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, 904, H - 56);

  // Top bar
  ctx.fillStyle = '#E85D22';
  ctx.fillRect(28, 28, 904, 6);

  ctx.fillStyle = '#E5A93C';
  ctx.font = '600 18px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    opts.mode === 'daily'
      ? `HOOPDUEL  ·  $15 DYNASTY #${opts.challengeNum}`
      : 'HOOPDUEL  ·  $15 DYNASTY (RANDOM)',
    56,
    78
  );

  if (opts.houseRuleName) {
    ctx.fillStyle = '#9BA3B0';
    ctx.font = '400 16px "Inter", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(opts.houseRuleName, 904, 78);
  }

  // Headline
  ctx.textAlign = 'center';
  ctx.fillStyle = '#F0F2F5';
  ctx.font = '800 72px "Barlow Condensed", sans-serif';
  const headline = opts.rings > 0
    ? `${opts.rings} ${opts.rings === 1 ? 'RING' : 'RINGS'}`
    : (opts.stageLabel || `ROUND ${furthest}`).toUpperCase();
  ctx.fillText(headline, 480, 178);

  ctx.fillStyle = '#34D399';
  ctx.font = '600 22px "IBM Plex Mono", monospace';
  ctx.fillText(
    opts.rings > 0
      ? `R${furthest}  ·  ${opts.totalWins}–${opts.totalLosses} GAMES`
      : `RECORD ${opts.totalWins}–${opts.totalLosses} GAMES`,
    480,
    224
  );

  // Spoiler-free Act I + Act II round tiles (no player names!)
  const tileW = 128;
  const tileH = 82;
  const gap = 14;
  const maxPerRow = 6;
  const displayRounds = rounds.length > 0 ? rounds : [{ round: 1, userWins: opts.totalWins, bossWins: opts.totalLosses, won: false }];
  const startY = 278;

  displayRounds.forEach((res, idx) => {
    const row = Math.floor(idx / maxPerRow);
    const col = idx % maxPerRow;
    const itemsInRow = Math.min(maxPerRow, displayRounds.length - row * maxPerRow);
    const rowWidth = itemsInRow * tileW + (itemsInRow - 1) * gap;
    const x = (960 - rowWidth) / 2 + col * (tileW + gap);
    const y = startY + row * (tileH + gap);

    ctx.fillStyle = res.won
      ? (res.round >= 4 ? 'rgba(229,169,60,0.16)' : 'rgba(52,211,153,0.14)')
      : 'rgba(239,68,68,0.14)';
    ctx.fillRect(x, y, tileW, tileH);
    ctx.strokeStyle = res.won
      ? (res.round >= 4 ? '#E5A93C' : '#34D399')
      : '#EF4444';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, tileW, tileH);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#9BA3B0';
    ctx.font = '600 13px "IBM Plex Mono", monospace';
    ctx.fillText(res.round === 4 ? 'FINALS' : `R${res.round}`, x + tileW / 2, y + 28);

    ctx.fillStyle = '#F0F2F5';
    ctx.font = '600 26px "IBM Plex Mono", monospace';
    ctx.fillText(`${res.won ? 'W' : 'L'} ${res.userWins}–${res.bossWins}`, x + tileW / 2, y + 60);
  });

  // Perk icons strip (spoiler-free)
  if (opts.perkIcons && opts.perkIcons.length > 0) {
    ctx.fillStyle = '#9BA3B0';
    ctx.font = '600 14px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('PERKS & SCHEME', 480, 500);
    ctx.fillStyle = '#F0F2F5';
    ctx.font = '32px "Inter", sans-serif';
    ctx.fillText(opts.perkIcons.join('   '), 480, 540);
  }

  // Footer
  ctx.fillStyle = '#788292';
  ctx.font = '400 15px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('SPOILER-FREE  ·  HOOPDUEL.APP/DAILY', 480, H - 52);

  const link = document.createElement('a');
  link.download = `hoopduel-dynasty-${opts.mode === 'daily' ? opts.challengeNum : 'random'}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
