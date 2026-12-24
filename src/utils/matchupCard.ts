import { RoomState } from '../types';

export function downloadMatchupCard(room: RoomState) {
  const sim = room.simulation;
  if (!sim) return;

  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 675;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Broadcast dark arena background
  const bg = ctx.createLinearGradient(0, 0, 1200, 675);
  bg.addColorStop(0, '#0B0F1A');
  bg.addColorStop(0.5, '#131A2D');
  bg.addColorStop(1, '#090C14');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1200, 675);

  // Subtle top gold glow
  const glow = ctx.createRadialGradient(600, 0, 30, 600, 0, 520);
  glow.addColorStop(0, 'rgba(245, 158, 11, 0.25)');
  glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 1200, 400);

  // Outer border
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, 1164, 639);

  // Header brand + format
  ctx.fillStyle = '#F59E0B';
  ctx.font = 'bold 22px Oswald, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`COURT CALL  •  ${sim.formatLabel.toUpperCase()}  •  ROOM ${room.code}`, 600, 64);

  // Champion headline
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 46px Oswald, sans-serif';
  ctx.fillText(`${sim.championName.toUpperCase()} WINS (${sim.series.seriesScore})`, 600, 118);

  if (sim.mvp) {
    ctx.fillStyle = '#FCD34D';
    ctx.font = '600 18px Inter, sans-serif';
    ctx.fillText(`FINALS MVP: ${sim.mvp.name}  •  ${sim.mvp.statLine}`, 600, 150);
  }

  // Two Finalist Rosters
  const teamA = room.managers.find((m) => m.id === sim.series.teamA.id);
  const teamB = room.managers.find((m) => m.id === sim.series.teamB.id);

  const showRatings = room.settings.showRatings !== false;

  const drawTeamCard = (mgr: typeof teamA, x: number, isChamp: boolean, ovr: number) => {
    if (!mgr) return;
    const w = 500;
    const h = 420;
    const y = 180;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = isChamp ? '#F59E0B' : '#334155';
    ctx.lineWidth = isChamp ? 3 : 2;
    ctx.strokeRect(x, y, w, h);

    // Header strip
    ctx.fillStyle = isChamp ? 'rgba(245, 158, 11, 0.16)' : 'rgba(30, 41, 59, 0.65)';
    ctx.fillRect(x, y, w, 64);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 30px Oswald, sans-serif';
    ctx.fillText(
      `${isChamp ? 'CHAMP • ' : ''}${mgr.name.toUpperCase()}`,
      x + 20,
      y + 42,
      showRatings ? w - 155 : w - 40
    );

    if (showRatings) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#F59E0B';
      ctx.font = 'bold 28px monospace';
      ctx.fillText(`${ovr} OVR`, x + w - 20, y + 42);
    }

    // Players list
    const rowStart = mgr.roster.length > 5 ? y + 76 : y + 84;
    const rowH = mgr.roster.length > 5 ? 46 : 62;
    mgr.roster.forEach((slot, i) => {
      const ry = rowStart + i * rowH;
      ctx.fillStyle = slot.isBench ? 'rgba(99, 102, 241, 0.15)' : 'rgba(30, 41, 59, 0.48)';
      ctx.fillRect(x + 16, ry, w - 32, rowH - 8);

      ctx.textAlign = 'left';
      ctx.fillStyle = slot.isBench ? '#A5B4FC' : '#94A3B8';
      ctx.font = 'bold 16px Oswald, sans-serif';
      ctx.fillText(slot.slotType, x + 28, ry + (rowH - 8) / 2 + 6);

      if (slot.pick?.player) {
        ctx.fillStyle = '#F8FAFC';
        ctx.font = 'bold 18px Inter, sans-serif';
        ctx.fillText(
          slot.pick.player.name || 'Player',
          x + 84,
          ry + (rowH - 8) / 2 + 6,
          showRatings ? w - 220 : w - 175
        );

        ctx.textAlign = 'right';
        if (showRatings && slot.pick.player.ovr !== undefined) {
          ctx.fillStyle = '#FBBF24';
          ctx.font = 'bold 17px monospace';
          ctx.fillText(`${slot.pick.player.ovr}`, x + w - 82, ry + (rowH - 8) / 2 + 6);
        }

        ctx.fillStyle = '#34D399';
        ctx.font = 'bold 15px monospace';
        const priceLabel =
          slot.pick.source === 'forced'
            ? 'FORCE'
            : slot.pick.source === 'snake'
            ? 'PICK'
            : `$${slot.pick.pricePaid}`;
        ctx.fillText(priceLabel, x + w - 26, ry + (rowH - 8) / 2 + 6);
      }
    });
  };

  drawTeamCard(teamA, 60, sim.championId === sim.series.teamA.id, sim.series.teamA.ovr);
  drawTeamCard(teamB, 640, sim.championId === sim.series.teamB.id, sim.series.teamB.ovr);

  // Center VS badge
  ctx.fillStyle = '#F59E0B';
  ctx.beginPath();
  ctx.arc(600, 390, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0B0F1A';
  ctx.font = 'bold 22px Oswald, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('VS', 600, 398);

  // Footer
  ctx.fillStyle = '#64748B';
  ctx.font = '600 14px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    `court-call-nba-draft.onrender.com  •  ${room.settings.rosterSize}-Player Roster  •  ${room.settings.poolPreset.toUpperCase()} POOL`,
    600,
    636
  );

  // Trigger download
  const link = document.createElement('a');
  link.download = `court-call-${room.code.toLowerCase()}-matchup.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
