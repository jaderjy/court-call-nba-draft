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

  // Option C: Streetball Brutalist / 90s Hoops Zine cream canvas
  ctx.fillStyle = '#F2EDE2';
  ctx.fillRect(0, 0, 1200, H);

  // Outer thick ink frame
  ctx.strokeStyle = '#0E0E0E';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, 1164, H - 36);

  // Top ink banner
  ctx.fillStyle = '#0E0E0E';
  ctx.fillRect(18, 18, 1164, 52);

  ctx.fillStyle = '#FACC15';
  ctx.font = 'bold 20px "Space Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`HOOPDUEL  //  ${sim.formatLabel.toUpperCase()}`, 44, 51);

  ctx.fillStyle = '#F2EDE2';
  ctx.textAlign = 'right';
  ctx.fillText(`ROOM ${room.code}`, 1156, 51);

  // Champion headline
  ctx.fillStyle = '#0E0E0E';
  ctx.font = 'bold 46px "Archivo Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${sim.championName.toUpperCase()} WINS (${sim.series.seriesScore})`, 600, 124);

  if (sim.mvp) {
    ctx.fillStyle = '#FF4D00';
    ctx.font = 'bold 17px "Space Mono", monospace';
    ctx.fillText(`FINALS MVP: ${sim.mvp.name.toUpperCase()}  •  ${sim.mvp.statLine}`, 600, 158);
  }

  const showRatings = room.settings.showRatings !== false;

  const drawTeamCard = (mgr: typeof teamA, x: number, isChamp: boolean, ovr: number) => {
    if (!mgr) return;
    const w = 504;
    const y = cardY;

    // Hard offset shadow
    ctx.fillStyle = '#0E0E0E';
    ctx.fillRect(x + 8, y + 8, w, cardH);

    // Card surface
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x, y, w, cardH);
    ctx.strokeStyle = '#0E0E0E';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, w, cardH);

    // Header strip
    ctx.fillStyle = isChamp ? '#FACC15' : '#FAF7F0';
    ctx.fillRect(x, y, w, headerH);
    ctx.beginPath();
    ctx.moveTo(x, y + headerH);
    ctx.lineTo(x + w, y + headerH);
    ctx.strokeStyle = '#0E0E0E';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0E0E0E';
    ctx.font = 'bold 26px "Archivo Black", sans-serif';
    ctx.fillText(
      `${isChamp ? 'CHAMP • ' : ''}${mgr.name.toUpperCase()}`,
      x + 18,
      y + 42,
      showRatings ? w - 150 : w - 36
    );

    if (showRatings) {
      ctx.fillStyle = '#0E0E0E';
      ctx.fillRect(x + w - 122, y + 14, 106, 38);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FACC15';
      ctx.font = 'bold 20px "Space Mono", monospace';
      ctx.fillText(`${ovr} OVR`, x + w - 69, y + 40);
    }

    // Players list (dynamically sized for 5–10 player rosters)
    const rowStart = y + headerH + 16;
    mgr.roster.forEach((slot, i) => {
      const ry = rowStart + i * rowH;
      const boxH = rowH - 8;

      ctx.fillStyle = slot.isBench ? '#E7E0D0' : '#FAF7F0';
      ctx.fillRect(x + 14, ry, w - 28, boxH);
      ctx.strokeStyle = '#0E0E0E';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 14, ry, w - 28, boxH);

      const textY = ry + boxH / 2 + 6;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#0E0E0E';
      ctx.font = 'bold 14px "Space Mono", monospace';
      ctx.fillText(slot.slotType, x + 26, textY);

      if (slot.pick?.player) {
        ctx.fillStyle = '#0E0E0E';
        ctx.font = 'bold 16px "Space Grotesk", sans-serif';
        ctx.fillText(
          slot.pick.player.name || 'Player',
          x + 78,
          textY,
          showRatings ? w - 210 : w - 165
        );

        ctx.textAlign = 'right';
        if (showRatings && slot.pick.player.ovr !== undefined) {
          ctx.fillStyle = '#0E0E0E';
          ctx.font = 'bold 15px "Space Mono", monospace';
          ctx.fillText(`${slot.pick.player.ovr}`, x + w - 82, textY);
        }

        ctx.fillStyle = slot.pick.source === 'forced' ? '#B91C1C' : '#15803D';
        ctx.font = 'bold 14px "Space Mono", monospace';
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

  // Center brutalist VS stamp
  const vsY = cardY + cardH / 2;
  ctx.fillStyle = '#0E0E0E';
  ctx.fillRect(574, vsY - 24 + 4, 52, 48);
  ctx.fillStyle = '#FF4D00';
  ctx.fillRect(574, vsY - 24, 52, 48);
  ctx.strokeStyle = '#0E0E0E';
  ctx.lineWidth = 3;
  ctx.strokeRect(574, vsY - 24, 52, 48);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 20px "Archivo Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('VS', 600, vsY + 7);

  // Footer
  ctx.fillStyle = '#0E0E0E';
  ctx.font = 'bold 14px "Space Mono", monospace';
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
