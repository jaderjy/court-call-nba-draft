// Shared NBA Draft Game Engine: Roster Schemas, Slot Fit & OOP Penalties,
// Team Ratings, Draft Awards, and Matchup/Tournament Simulator.

const POS_INDEX = { PG: 0, SG: 1, SF: 2, PF: 3, C: 4 };

export function getRosterSlots(rosterSize = 5, positionMode = 'strict') {
  const starters =
    positionMode === 'flex'
      ? ['G', 'G', 'F', 'F', 'C']
      : ['PG', 'SG', 'SF', 'PF', 'C'];

  if (Number(rosterSize) === 7) {
    return [...starters, '6TH', 'BN'];
  }
  return starters;
}

export function createEmptyRoster(rosterSize = 5, positionMode = 'strict') {
  return getRosterSlots(rosterSize, positionMode).map((slotType, index) => ({
    slotIndex: index,
    slotType,
    isBench: slotType === '6TH' || slotType === 'BN',
    pick: null, // { pickId, player, pricePaid, revealed, clueShown, source, oopPenalty }
  }));
}

export function evaluateSlotFit(player, slotType, oopPenaltyEnabled = true) {
  if (!player) {
    return { fit: 'empty', penalty: 0, label: 'Empty' };
  }
  // Bench spots accept any position with zero penalty
  if (slotType === '6TH' || slotType === 'BN') {
    return { fit: 'natural', penalty: 0, label: slotType === '6TH' ? '6th Man' : 'Bench' };
  }

  const eligible = Array.isArray(player.eligiblePos) && player.eligiblePos.length > 0
    ? player.eligiblePos
    : [player.primaryPos];

  // Flexible bucket checks
  if (slotType === 'G') {
    if (eligible.includes('PG') || eligible.includes('SG')) {
      return { fit: 'natural', penalty: 0, label: 'Natural G' };
    }
    const minDist = Math.min(...eligible.map((pos) => Math.min(Math.abs(POS_INDEX[pos] - 0), Math.abs(POS_INDEX[pos] - 1))));
    const pen = oopPenaltyEnabled ? (minDist === 1 ? -1 : -3) : 0;
    return { fit: minDist === 1 ? 'stretch' : 'oop', penalty: pen, label: minDist === 1 ? 'Stretch G' : 'OOP' };
  }
  if (slotType === 'F') {
    if (eligible.includes('SF') || eligible.includes('PF')) {
      return { fit: 'natural', penalty: 0, label: 'Natural F' };
    }
    const minDist = Math.min(...eligible.map((pos) => Math.min(Math.abs(POS_INDEX[pos] - 2), Math.abs(POS_INDEX[pos] - 3))));
    const pen = oopPenaltyEnabled ? (minDist === 1 ? -1 : -3) : 0;
    return { fit: minDist === 1 ? 'stretch' : 'oop', penalty: pen, label: minDist === 1 ? 'Stretch F' : 'OOP' };
  }

  // Strict slot checks (PG, SG, SF, PF, C)
  if (player.primaryPos === slotType || eligible.includes(slotType)) {
    return { fit: 'natural', penalty: 0, label: 'Natural Fit' };
  }

  const targetIdx = POS_INDEX[slotType] ?? 2;
  const distances = eligible.map((pos) => Math.abs((POS_INDEX[pos] ?? 2) - targetIdx));
  const minDist = Math.min(...distances);
  const penalty = oopPenaltyEnabled ? (minDist === 1 ? -1 : -3) : 0;
  return {
    fit: minDist === 1 ? 'stretch' : 'oop',
    penalty,
    label: minDist === 1 ? 'Off-Pos' : 'Heavy OOP',
  };
}

export function findBestSlotIndex(roster, player) {
  const openIndices = roster
    .map((slot, idx) => ({ slot, idx }))
    .filter(({ slot }) => !slot.pick);

  if (openIndices.length === 0) return -1;

  // For blind picks where we don't want to leak position via slot placement,
  // caller can pass a separate blind placement strategy. When player info IS used:
  // 1. Prefer natural starter slot
  const naturalStarter = openIndices.find(
    ({ slot }) => !slot.isBench && evaluateSlotFit(player, slot.slotType, true).fit === 'natural'
  );
  if (naturalStarter) return naturalStarter.idx;

  // 2. Prefer stretch starter slot (1 pos off)
  const stretchStarter = openIndices.find(
    ({ slot }) => !slot.isBench && evaluateSlotFit(player, slot.slotType, true).fit === 'stretch'
  );
  if (stretchStarter) return stretchStarter.idx;

  // 3. Prefer 6TH / BN bench slot
  const benchSlot = openIndices.find(({ slot }) => slot.isBench);
  if (benchSlot) return benchSlot.idx;

  // 4. Fallback to first available starter slot
  return openIndices[0].idx;
}

export function findBlindSlotIndex(roster) {
  // Simply fills slots in order (PG->SG->SF->PF->C->6TH->BN) so the user's slot
  // doesn't give away the mystery player's real position before reveal!
  return roster.findIndex((slot) => !slot.pick);
}

export function countOpenSlots(roster) {
  return roster.filter((s) => !s.pick).length;
}

export function isRosterFull(roster) {
  return countOpenSlots(roster) === 0;
}

export function getMaxLegalBid(manager, budgetRule = 'shorts-zero') {
  const open = countOpenSlots(manager.roster);
  if (open <= 0) return 0;
  if (budgetRule === 'reserve-one') {
    // Must keep $1 for each OTHER open slot
    return Math.max(0, manager.budget - Math.max(0, open - 1));
  }
  return Math.max(0, manager.budget);
}

export function calculateTeamMetrics(roster, oopPenaltyEnabled = true) {
  const starterSlots = roster.filter((s) => !s.isBench);
  const benchSlots = roster.filter((s) => s.isBench);

  const filledStarters = starterSlots.filter((s) => s.pick && s.pick.player);
  const filledBench = benchSlots.filter((s) => s.pick && s.pick.player);
  const allFilled = [...filledStarters, ...filledBench];

  if (allFilled.length === 0) {
    return {
      teamOvr: 0,
      starterOvr: 0,
      benchOvr: 0,
      benchBonus: 0,
      totalPenalty: 0,
      oopCount: 0,
      offense: 0,
      defense: 0,
      playmaking: 0,
      rebounding: 0,
      clutch: 0,
      chemistry: 0,
      hasBench: benchSlots.length > 0,
    };
  }

  let totalPenalty = 0;
  let oopCount = 0;
  const starterOvrs = filledStarters.map((s) => {
    const fit = evaluateSlotFit(s.pick.player, s.slotType, oopPenaltyEnabled);
    totalPenalty += fit.penalty;
    if (fit.penalty < 0) oopCount += 1;
    return Math.max(55, s.pick.player.ovr + fit.penalty);
  });

  const starterOvr = starterOvrs.length
    ? starterOvrs.reduce((a, b) => a + b, 0) / starterOvrs.length
    : 0;

  const benchOvr = filledBench.length
    ? filledBench.reduce((a, s) => a + s.pick.player.ovr, 0) / filledBench.length
    : 0;

  // In 7-player Bench Mode, a strong bench adds a meaningful depth boost (roughly -1.2 to +2.8 OVR)
  const benchBonus = benchSlots.length > 0 && filledBench.length > 0
    ? Number((((benchOvr - 80) * 0.16)).toFixed(2))
    : 0;

  const avgStat = (key, arr) =>
    arr.length ? Math.round(arr.reduce((sum, s) => sum + (s.pick.player.ratings?.[key] ?? 75), 0) / arr.length) : 0;

  const baseForStats = filledStarters.length ? filledStarters : allFilled;
  const offense = avgStat('offense', baseForStats);
  const defense = avgStat('defense', baseForStats);
  const playmaking = avgStat('playmaking', baseForStats);
  const rebounding = avgStat('rebounding', baseForStats);
  const clutch = avgStat('clutch', baseForStats);

  // Small chemistry bump for balanced playmaking + defense
  const chemistry = Math.min(99, Math.max(60, Math.round(
    (playmaking * 0.35 + defense * 0.35 + (oopCount === 0 ? 100 : Math.max(65, 92 - oopCount * 8)) * 0.30)
  )));

  const rawTeamOvr = starterOvr + benchBonus + (chemistry - 82) * 0.05;
  const teamOvr = Number(Math.min(99.9, Math.max(60, rawTeamOvr)).toFixed(1));

  return {
    teamOvr,
    starterOvr: Number(starterOvr.toFixed(1)),
    benchOvr: Number(benchOvr.toFixed(1)),
    benchBonus,
    totalPenalty,
    oopCount,
    offense,
    defense,
    playmaking,
    rebounding,
    clutch,
    chemistry,
    hasBench: benchSlots.length > 0,
  };
}

export function gradePickValue(player, pricePaid) {
  if (!player) return { tag: 'UNKNOWN', tone: 'slate', score: 0 };
  // Expected rough value in a $20/5-slot auction
  const expectedPrice =
    player.ovr >= 96 ? 10 :
    player.ovr >= 93 ? 7 :
    player.ovr >= 90 ? 5 :
    player.ovr >= 86 ? 3 :
    player.ovr >= 82 ? 2 : 1;

  const diff = expectedPrice - pricePaid;
  if (player.tier === 'C' && pricePaid >= 4) {
    return { tag: 'TRAP PICK!', tone: 'red', score: diff };
  }
  if (diff >= 3 || (player.tier === 'S' && pricePaid <= 3)) {
    return { tag: 'ALL-TIME STEAL', tone: 'emerald', score: diff };
  }
  if (diff >= 1) {
    return { tag: 'STEAL', tone: 'emerald', score: diff };
  }
  if (diff <= -4) {
    return { tag: 'MASSIVE OVERPAY', tone: 'red', score: diff };
  }
  if (diff <= -2) {
    return { tag: 'OVERPAY', tone: 'amber', score: diff };
  }
  return { tag: 'FAIR VALUE', tone: 'blue', score: diff };
}

export function computeDraftAwards(managers, oopPenaltyEnabled = true) {
  const awards = [];
  let bestSteal = null;
  let worstOverpay = null;
  let bestBench = null;
  let topStar = null;

  for (const m of managers) {
    const metrics = calculateTeamMetrics(m.roster, oopPenaltyEnabled);
    if (metrics.hasBench && metrics.benchOvr > 0) {
      if (!bestBench || metrics.benchOvr > bestBench.value) {
        bestBench = { managerId: m.id, managerName: m.name, value: metrics.benchOvr };
      }
    }

    for (const slot of m.roster) {
      if (!slot.pick?.player) continue;
      const p = slot.pick.player;
      const price = slot.pick.pricePaid ?? 0;
      const valueRatio = p.ovr / Math.max(0.75, price);
      const grade = gradePickValue(p, price);

      if (!bestSteal || valueRatio > bestSteal.valueRatio || (valueRatio === bestSteal.valueRatio && p.ovr > bestSteal.player.ovr)) {
        bestSteal = { managerId: m.id, managerName: m.name, player: p, pricePaid: price, valueRatio };
      }

      const overpayScore = price - (p.ovr - 74) * 0.42;
      if (price >= 3 && (!worstOverpay || overpayScore > worstOverpay.overpayScore)) {
        worstOverpay = { managerId: m.id, managerName: m.name, player: p, pricePaid: price, overpayScore, tag: grade.tag };
      }

      if (!topStar || p.ovr > topStar.player.ovr || (p.ovr === topStar.player.ovr && price < topStar.pricePaid)) {
        topStar = { managerId: m.id, managerName: m.name, player: p, pricePaid: price };
      }
    }
  }

  if (bestSteal) {
    awards.push({
      id: 'steal',
      title: 'Steal of the Draft',
      managerId: bestSteal.managerId,
      managerName: bestSteal.managerName,
      playerName: bestSteal.player.name,
      detail: `$${bestSteal.pricePaid} for ${bestSteal.player.ovr} OVR`,
      tone: 'emerald',
    });
  }
  if (worstOverpay) {
    awards.push({
      id: 'overpay',
      title: 'Biggest Overpay',
      managerId: worstOverpay.managerId,
      managerName: worstOverpay.managerName,
      playerName: worstOverpay.player.name,
      detail: `Paid $${worstOverpay.pricePaid} (${worstOverpay.player.ovr} OVR)`,
      tone: 'red',
    });
  }
  if (bestBench) {
    awards.push({
      id: 'bench',
      title: 'Best Bench Mob',
      managerId: bestBench.managerId,
      managerName: bestBench.managerName,
      playerName: `${bestBench.value.toFixed(1)} Bench OVR`,
      detail: '6th Man & Bench Depth Edge',
      tone: 'amber',
    });
  }
  if (topStar) {
    awards.push({
      id: 'star',
      title: 'Best Overall Player',
      managerId: topStar.managerId,
      managerName: topStar.managerName,
      playerName: topStar.player.name,
      detail: `${topStar.player.ovr} OVR • $${topStar.pricePaid}`,
      tone: 'blue',
    });
  }

  return awards;
}

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

function pickSeriesMvp(roster) {
  const filled = roster.filter((s) => s.pick?.player).map((s) => s.pick.player);
  if (filled.length === 0) return null;
  const sorted = [...filled].sort((a, b) => (b.ovr + b.ratings.clutch * 0.2) - (a.ovr + a.ratings.clutch * 0.2));
  const mvp = sorted[0];
  const ppg = (mvp.stats.ppg * randRange(0.95, 1.18)).toFixed(1);
  const rpg = (mvp.stats.rpg * randRange(0.92, 1.15)).toFixed(1);
  const apg = (mvp.stats.apg * randRange(0.92, 1.15)).toFixed(1);
  return {
    playerId: mvp.id,
    name: mvp.name,
    nbaId: mvp.nbaId,
    teamColor: mvp.teamColor,
    jersey: mvp.jersey,
    statLine: `${ppg} PPG • ${rpg} RPG • ${apg} APG`,
  };
}

function simulateSingleGame(teamA, teamB, gameNum) {
  const ratingA = teamA.metrics.teamOvr;
  const ratingB = teamB.metrics.teamOvr;
  const diff = ratingA - ratingB;

  const baseA = 108 + (teamA.metrics.offense - 84) * 0.55 - (teamB.metrics.defense - 82) * 0.32 + diff * 0.7;
  const baseB = 108 + (teamB.metrics.offense - 84) * 0.55 - (teamA.metrics.defense - 82) * 0.32 - diff * 0.7;

  // Clutch edge for close games
  let scoreA = Math.round(baseA + randRange(-11, 11));
  let scoreB = Math.round(baseB + randRange(-11, 11));

  let overtime = false;
  if (scoreA === scoreB) {
    overtime = true;
    const clutchEdge = (teamA.metrics.clutch - teamB.metrics.clutch) * 0.25 + randRange(-5, 5);
    if (clutchEdge >= 0) scoreA += Math.round(randRange(2, 7));
    else scoreB += Math.round(randRange(2, 7));
  }

  const winnerId = scoreA > scoreB ? teamA.id : teamB.id;
  const winnerName = scoreA > scoreB ? teamA.name : teamB.name;
  const margin = Math.abs(scoreA - scoreB);
  const note = overtime
    ? `${winnerName} survives in OT!`
    : margin <= 3
    ? `Buzzer-beater thriller for ${winnerName}`
    : margin >= 18
    ? `Statement blowout by ${winnerName}`
    : `Solid win for ${winnerName}`;

  return { game: gameNum, scoreA, scoreB, winnerId, overtime, note };
}

function getSeriesFormatLabel(bestOf) {
  if (bestOf === 1) return 'Single Game';
  return `Best of ${bestOf}`;
}

function simulateBestOfSeries(teamA, teamB, bestOf = 7) {
  const validBestOf = [1, 3, 5, 7].includes(Number(bestOf)) ? Number(bestOf) : 7;
  const winsNeeded = Math.ceil(validBestOf / 2);
  let winsA = 0;
  let winsB = 0;
  const games = [];
  let g = 1;
  while (winsA < winsNeeded && winsB < winsNeeded && g <= validBestOf) {
    const res = simulateSingleGame(teamA, teamB, g);
    games.push(res);
    if (res.winnerId === teamA.id) winsA += 1;
    else winsB += 1;
    g += 1;
  }
  const winner = winsA > winsB ? teamA : teamB;
  const loser = winsA > winsB ? teamB : teamA;
  const seriesScore =
    validBestOf === 1
      ? `${Math.max(games[0].scoreA, games[0].scoreB)}-${Math.min(games[0].scoreA, games[0].scoreB)}`
      : `${Math.max(winsA, winsB)}-${Math.min(winsA, winsB)}`;

  return {
    type: 'series',
    bestOf: validBestOf,
    formatLabel: getSeriesFormatLabel(validBestOf),
    teamA: { id: teamA.id, name: teamA.name, ovr: teamA.metrics.teamOvr },
    teamB: { id: teamB.id, name: teamB.name, ovr: teamB.metrics.teamOvr },
    winsA,
    winsB,
    winnerId: winner.id,
    winnerName: winner.name,
    loserName: loser.name,
    seriesScore,
    games,
    mvp: pickSeriesMvp(winner.roster),
  };
}

export function simulateShowdown(managers, oopPenaltyEnabled = true, seriesLength = 7) {
  const bestOf = [1, 3, 5, 7].includes(Number(seriesLength)) ? Number(seriesLength) : 7;
  const formatLabel = getSeriesFormatLabel(bestOf);
  const teams = managers.map((m) => ({
    id: m.id,
    name: m.name,
    roster: m.roster,
    metrics: calculateTeamMetrics(m.roster, oopPenaltyEnabled),
  }));

  const awards = computeDraftAwards(managers, oopPenaltyEnabled);

  if (teams.length === 2) {
    const series = simulateBestOfSeries(teams[0], teams[1], bestOf);
    return {
      format: bestOf === 1 ? 'single-game' : `best-of-${bestOf}`,
      seriesLength: bestOf,
      formatLabel,
      championId: series.winnerId,
      championName: series.winnerName,
      mvp: series.mvp,
      series,
      standings: teams
        .map((t) => ({
          id: t.id,
          name: t.name,
          wins: t.id === teams[0].id ? series.winsA : series.winsB,
          losses: t.id === teams[0].id ? series.winsB : series.winsA,
          ovr: t.metrics.teamOvr,
          pointsFor: series.games.reduce((s, gm) => s + (t.id === teams[0].id ? gm.scoreA : gm.scoreB), 0),
        }))
        .sort((a, b) => b.wins - a.wins || b.ovr - a.ovr),
      awards,
      simulatedAt: Date.now(),
    };
  }

  // 3–6 managers: Round-Robin + Championship Finals (using selected seriesLength)
  const record = new Map();
  for (const t of teams) {
    record.set(t.id, { id: t.id, name: t.name, wins: 0, losses: 0, ovr: t.metrics.teamOvr, pointsFor: 0, pointsAgainst: 0 });
  }

  const matchups = [];
  let gameCounter = 1;
  for (let i = 0; i < teams.length; i++) {
    for (let j = i + 1; j < teams.length; j++) {
      const gm = simulateSingleGame(teams[i], teams[j], gameCounter++);
      matchups.push({
        teamAId: teams[i].id,
        teamAName: teams[i].name,
        teamBId: teams[j].id,
        teamBName: teams[j].name,
        ...gm,
      });
      const recA = record.get(teams[i].id);
      const recB = record.get(teams[j].id);
      recA.pointsFor += gm.scoreA;
      recA.pointsAgainst += gm.scoreB;
      recB.pointsFor += gm.scoreB;
      recB.pointsAgainst += gm.scoreA;
      if (gm.winnerId === teams[i].id) {
        recA.wins += 1;
        recB.losses += 1;
      } else {
        recB.wins += 1;
        recA.losses += 1;
      }
    }
  }

  const standings = Array.from(record.values()).sort(
    (a, b) => b.wins - a.wins || (b.pointsFor - b.pointsAgainst) - (a.pointsFor - a.pointsAgainst) || b.ovr - a.ovr
  );

  const finalistA = teams.find((t) => t.id === standings[0].id);
  const finalistB = teams.find((t) => t.id === standings[1].id);
  const finals = simulateBestOfSeries(finalistA, finalistB, bestOf);

  return {
    format: 'tournament',
    seriesLength: bestOf,
    formatLabel,
    championId: finals.winnerId,
    championName: finals.winnerName,
    mvp: finals.mvp,
    series: finals,
    matchups,
    standings,
    awards,
    simulatedAt: Date.now(),
  };
}
