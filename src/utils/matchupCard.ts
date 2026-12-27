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
  ctx.fillStyle = '#F7F6F2';
  ctx.fillRect(0, 0, 1200, H);

  // Outer thick ink frame
  ctx.strokeStyle = '#141413';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, 1164, H - 36);

  // Top ink banner
  ctx.fillStyle = '#141413';
  ctx.fillRect(18, 18, 1164, 52);

  ctx.fillStyle = '#FEF3C7';
  ctx.font = 'bold 20px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`HOOPDUEL  //  ${sim.formatLabel.toUpperCase()}`, 44, 51);

  ctx.fillStyle = '#F7F6F2';
  ctx.textAlign = 'right';
  ctx.fillText(`ROOM ${room.code}`, 1156, 51);

  // Champion headline
  ctx.fillStyle = '#141413';
  ctx.font = 'bold 46px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${sim.championName.toUpperCase()} WINS (${sim.series.seriesScore})`, 600, 124);

  if (sim.mvp) {
    ctx.fillStyle = '#D9480F';
    ctx.font = 'bold 17px "IBM Plex Mono", monospace';
    ctx.fillText(`FINALS MVP: ${sim.mvp.name.toUpperCase()}  •  ${sim.mvp.statLine}`, 600, 158);
  }

  const showRatings = room.settings.showRatings !== false;

  const drawTeamCard = (mgr: typeof teamA, x: number, isChamp: boolean, ovr: number) => {
    if (!mgr) return;
    const w = 504;
    const y = cardY;

    // Hard offset shadow
    ctx.fillStyle = '#141413';
    ctx.fillRect(x + 8, y + 8, w, cardH);

    // Card surface
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x, y, w, cardH);
    ctx.strokeStyle = '#141413';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, w, cardH);

    // Header strip
    ctx.fillStyle = isChamp ? '#FEF3C7' : '#F4F3EE';
    ctx.fillRect(x, y, w, headerH);
    ctx.beginPath();
    ctx.moveTo(x, y + headerH);
    ctx.lineTo(x + w, y + headerH);
    ctx.strokeStyle = '#141413';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#141413';
    ctx.font = 'bold 26px "Barlow Condensed", sans-serif';
    ctx.fillText(
      `${isChamp ? 'CHAMP • ' : ''}${mgr.name.toUpperCase()}`,
      x + 18,
      y + 42,
      showRatings ? w - 150 : w - 36
    );

    if (showRatings) {
      ctx.fillStyle = '#141413';
      ctx.fillRect(x + w - 122, y + 14, 106, 38);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FEF3C7';
      ctx.font = 'bold 20px "IBM Plex Mono", monospace';
      ctx.fillText(`${ovr} OVR`, x + w - 69, y + 40);
    }

    // Players list (dynamically sized for 5–10 player rosters)
    const rowStart = y + headerH + 16;
    mgr.roster.forEach((slot, i) => {
      const ry = rowStart + i * rowH;
      const boxH = rowH - 8;

      ctx.fillStyle = slot.isBench ? '#E8E6DF' : '#F4F3EE';
      ctx.fillRect(x + 14, ry, w - 28, boxH);
      ctx.strokeStyle = '#141413';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 14, ry, w - 28, boxH);

      const textY = ry + boxH / 2 + 6;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#141413';
      ctx.font = 'bold 14px "IBM Plex Mono", monospace';
      ctx.fillText(slot.slotType, x + 26, textY);

      if (slot.pick?.player) {
        ctx.fillStyle = '#141413';
        ctx.font = 'bold 16px "Inter", sans-serif';
        ctx.fillText(
          slot.pick.player.name || 'Player',
          x + 78,
          textY,
          showRatings ? w - 210 : w - 165
        );

        ctx.textAlign = 'right';
        if (showRatings && slot.pick.player.ovr !== undefined) {
          ctx.fillStyle = '#141413';
          ctx.font = 'bold 15px "IBM Plex Mono", monospace';
          ctx.fillText(`${slot.pick.player.ovr}`, x + w - 82, textY);
        }

        ctx.fillStyle = slot.pick.source === 'forced' ? '#B91C1C' : '#15803D';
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

  // Center brutalist VS stamp
  const vsY = cardY + cardH / 2;
  ctx.fillStyle = '#141413';
  ctx.fillRect(574, vsY - 24 + 4, 52, 48);
  ctx.fillStyle = '#D9480F';
  ctx.fillRect(574, vsY - 24, 52, 48);
  ctx.strokeStyle = '#141413';
  ctx.lineWidth = 3;
  ctx.strokeRect(574, vsY - 24, 52, 48);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 20px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('VS', 600, vsY + 7);

  // Footer
  ctx.fillStyle = '#141413';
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
  comboOddsText: string;
  results: { prompt: { title: string }; valid: boolean; points: number; player?: { name: string } | null; multiplier?: number }[];
}) {
  const rowH = 54;
  const H = 260 + opts.results.length * rowH + 64;
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#F7F6F2';
  ctx.fillRect(0, 0, 960, H);
  ctx.strokeStyle = '#141413';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, 924, H - 36);

  ctx.fillStyle = '#141413';
  ctx.fillRect(18, 18, 924, 54);
  ctx.fillStyle = '#FEF3C7';
  ctx.font = 'bold 20px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    opts.mode === 'daily' ? `HOOPDUEL // DEEP CUT 7 #${opts.challengeNum}` : 'HOOPDUEL // DEEP CUT 7 (ENDLESS)',
    44,
    52
  );

  ctx.fillStyle = '#141413';
  ctx.font = 'bold 54px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${opts.totalPoints} / 700 PTS`, 480, 140);

  ctx.fillStyle = '#D9480F';
  ctx.font = 'bold 20px "IBM Plex Mono", monospace';
  ctx.fillText(`${opts.hits}/${opts.totalRounds} HIT  •  ODDS: ${opts.comboOddsText}`, 480, 182);

  opts.results.forEach((r, idx) => {
    const y = 216 + idx * rowH;
    ctx.fillStyle = r.valid ? '#DCFCE7' : '#FEE2E2';
    ctx.fillRect(52, y, 856, rowH - 10);
    ctx.strokeStyle = '#141413';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(52, y, 856, rowH - 10);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#141413';
    ctx.font = 'bold 15px "IBM Plex Mono", monospace';
    ctx.fillText(`${idx + 1}. ${r.prompt.title.toUpperCase()}`, 70, y + 27, 420);

    ctx.textAlign = 'right';
    ctx.fillStyle = r.valid ? '#15803D' : '#B91C1C';
    ctx.font = 'bold 16px "Inter", sans-serif';
    ctx.fillText(
      r.valid && r.player ? `${r.player.name} (${r.multiplier}x)  +${r.points}` : 'MISSED  0',
      888,
      y + 27,
      360
    );
  });

  ctx.fillStyle = '#141413';
  ctx.font = 'bold 14px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PLAY AT HOOPDUEL', 480, H - 36);

  const link = document.createElement('a');
  link.download = `hoopduel-deepcut-${opts.mode === 'daily' ? opts.challengeNum : 'endless'}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export function downloadDynastyCard(opts: {
  mode: 'daily' | 'random';
  challengeNum: number;
  rings: number;
  totalWins: number;
  totalLosses: number;
  finalOvr: number;
  squadByPos: Record<string, { name?: string; ovr?: number; capCost?: number } | null>;
}) {
  const posList = ['PG', 'SG', 'SF', 'PF', 'C'];
  const H = 640;
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#F7F6F2';
  ctx.fillRect(0, 0, 960, H);
  ctx.strokeStyle = '#141413';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, 924, H - 36);

  ctx.fillStyle = '#141413';
  ctx.fillRect(18, 18, 924, 54);
  ctx.fillStyle = '#FEF3C7';
  ctx.font = 'bold 20px "IBM Plex Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    opts.mode === 'daily'
      ? `HOOPDUEL // $15 ENDLESS DYNASTY #${opts.challengeNum}`
      : 'HOOPDUEL // $15 ENDLESS DYNASTY (RANDOM)',
    44,
    52
  );

  ctx.fillStyle = '#141413';
  ctx.font = 'bold 56px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${opts.rings} ${opts.rings === 1 ? 'RING' : 'RINGS'}`, 480, 148);

  ctx.fillStyle = '#15803D';
  ctx.font = 'bold 20px "IBM Plex Mono", monospace';
  ctx.fillText(`RECORD ${opts.totalWins}-${opts.totalLosses}  •  FINAL ${opts.finalOvr} OVR`, 480, 190);

  posList.forEach((pos, idx) => {
    const y = 230 + idx * 64;
    const p = opts.squadByPos[pos];
    ctx.fillStyle = '#141413';
    ctx.fillRect(86, y + 6, 796, 52);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(80, y, 796, 52);
    ctx.strokeStyle = '#141413';
    ctx.lineWidth = 3;
    ctx.strokeRect(80, y, 796, 52);

    ctx.fillStyle = '#FEF3C7';
    ctx.fillRect(80, y, 72, 52);
    ctx.strokeRect(80, y, 72, 52);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#141413';
    ctx.font = 'bold 18px "IBM Plex Mono", monospace';
    ctx.fillText(pos, 116, y + 33);

    ctx.textAlign = 'left';
    ctx.font = 'bold 22px "Inter", sans-serif';
    ctx.fillText(p?.name || '—', 172, y + 34, 480);

    ctx.textAlign = 'right';
    ctx.font = 'bold 18px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#15803D';
    ctx.fillText(p ? `$${p.capCost ?? 0}` : '', 768, y + 33);
    ctx.fillStyle = '#141413';
    ctx.fillText(p?.ovr !== undefined ? `${p.ovr} OVR` : '', 856, y + 33);
  });

  ctx.fillStyle = '#141413';
  ctx.font = 'bold 14px "IBM Plex Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PLAY AT HOOPDUEL', 480, H - 36);

  const link = document.createElement('a');
  link.download = `hoopduel-dynasty-${opts.mode === 'daily' ? opts.challengeNum : 'random'}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
