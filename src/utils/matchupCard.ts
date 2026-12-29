import { RoomState } from '../types';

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
      ctx.fillText(`${ovr} OVR`, x + w - 69, y + 40);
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
  ctx.fillStyle = '#070B0C';
  ctx.fillRect(0, 0, 960, 480);
  ctx.fillStyle = '#FFF6E7';
  ctx.font = 'bold 28px "IBM Plex Mono", monospace';
  ctx.fillText(opts.mode === 'daily' ? `HOOPDUEL   SHOTCLOCK #${opts.challengeNum}` : 'HOOPDUEL   ENDLESS SHOTCLOCK', 54, 72);
  ctx.font = 'bold 100px "Barlow Condensed", sans-serif';
  ctx.fillText(`${opts.totalPoints} pts`, 50, 188);
  ctx.font = 'bold 28px "Inter", sans-serif';
  ctx.fillText(`${opts.hits} of ${opts.totalRounds} correct`, 54, 246);
  opts.results.forEach((result, index) => {
    const x = 54 + index * 120;
    ctx.fillStyle = result.valid ? '#55F5C4' : '#273532';
    ctx.fillRect(x, 278, 105, 65);
    ctx.textAlign = 'center';
    ctx.fillStyle = result.valid ? '#070B0C' : '#FFF6E7';
    ctx.font = 'bold 29px "IBM Plex Mono", monospace';
    ctx.fillText(result.valid ? `+${result.points}` : '·', x + 52, 320);
  });
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFF6E7';
  ctx.font = '22px "IBM Plex Mono", monospace';
  ctx.fillText(`${window.location.host}/shotclock`, 54, 421, 852);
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
  squadByPos: Record<string, { name?: string; capCost?: number } | null>;
}) {
  const posList = ['PG', 'SG', 'SF', 'PF', 'C'];
  const H = 640;
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#070B0C';
  ctx.fillRect(0, 0, 960, H);
  ctx.strokeStyle = '#606a64';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, 924, H - 36);

  ctx.fillStyle = '#101516';
  ctx.fillRect(18, 18, 924, 54);
  ctx.fillStyle = '#FFB65F';
  ctx.font = 'bold 20px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    opts.mode === 'daily'
      ? `HOOPDUEL // $15 ENDLESS DYNASTY #${opts.challengeNum}`
      : 'HOOPDUEL // $15 ENDLESS DYNASTY (RANDOM)',
    44,
    52
  );

  ctx.fillStyle = '#FFF6E7';
  ctx.font = 'bold 56px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${opts.rings} ${opts.rings === 1 ? 'SERIES WIN' : 'SERIES WINS'}`, 480, 148);

  ctx.fillStyle = '#55F5C4';
  ctx.font = 'bold 20px "IBM Plex Mono", monospace';
  ctx.fillText(`RECORD ${opts.totalWins}-${opts.totalLosses}`, 480, 190);

  posList.forEach((pos, idx) => {
    const y = 230 + idx * 64;
    const p = opts.squadByPos[pos];
    ctx.fillStyle = '#101516';
    ctx.fillRect(86, y + 6, 796, 52);
    ctx.fillStyle = '#141A1B';
    ctx.fillRect(80, y, 796, 52);
    ctx.strokeStyle = '#606a64';
    ctx.lineWidth = 3;
    ctx.strokeRect(80, y, 796, 52);

    ctx.fillStyle = '#FFB65F';
    ctx.fillRect(80, y, 72, 52);
    ctx.strokeRect(80, y, 72, 52);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#070B0C';
    ctx.font = 'bold 18px "IBM Plex Mono", monospace';
    ctx.fillText(pos, 116, y + 33);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFF6E7';
    ctx.font = 'bold 22px "Inter", sans-serif';
    ctx.fillText(p ? 'Selected' : 'Open', 172, y + 34, 480);

    ctx.textAlign = 'right';
    ctx.font = 'bold 18px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#55F5C4';
    ctx.fillText(p ? `$${p.capCost ?? 0}` : '', 768, y + 33);
  });

  ctx.fillStyle = '#FFF6E7';
  ctx.font = 'bold 14px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${window.location.host}/daily`, 480, H - 36, 852);

  const link = document.createElement('a');
  link.download = `hoopduel-dynasty-${opts.mode === 'daily' ? opts.challengeNum : 'random'}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
