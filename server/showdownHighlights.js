// Derive the broadcast from the official possession stream. Indexes and any
// comparisons with the rest of the game remain on the server until the cut airs.
export function selectShowdownHighlights(game) {
  const plays = game.plays;
  if (!plays.length) return [];
  const close = Math.abs(game.scoreA - game.scoreB) <= 5;
  const margin = play => play.scoreA - play.scoreB;
  const winningSide = Math.sign(margin(plays.at(-1)));
  let goAhead = -1;
  if (winningSide) {
    for (let index = plays.length - 1; index >= 0; index--) {
      if (Math.sign(margin(plays[index])) !== winningSide) {
        goAhead = index + 1;
        break;
      }
    }
  }
  let runSide = 0;
  let runPoints = 0;
  let lastLeader = 0;
  let biggestLead = 0;
  let biggestDeficit = 0;
  const comebacks = new Set();
  const playerPoints = new Map();
  const moments = plays.map((play, index) => {
    const before = index > 0 ? margin(plays[index - 1]) : 0;
    const difference = margin(play);
    const scoringSide = Math.sign(difference - before);
    const leader = Math.sign(difference);
    const leadChange = leader && lastLeader && leader !== lastLeader;
    const tied = !leader && before !== 0;
    const late = play.quarter.startsWith('OT') || (play.quarter === 'Q4' && Number(play.clock.split(':')[0]) < 3);
    const playerKey = `${play.teamId}:${play.playerId || play.playerName}`;
    const priorPoints = playerPoints.get(playerKey) || 0;
    const points = priorPoints + play.points;
    playerPoints.set(playerKey, points);
    if (scoringSide) {
      runPoints = (scoringSide === runSide ? runPoints : 0) + play.points;
      runSide = scoringSide;
    }
    const recovered = scoringSide === 1 ? -biggestDeficit : biggestLead;
    const comeback = scoringSide && recovered >= 10 && (tied || leadChange) && !comebacks.has(scoringSide);
    if (comeback) comebacks.add(scoringSide);
    biggestLead = Math.max(biggestLead, difference);
    biggestDeficit = Math.min(biggestDeficit, difference);
    if (leader) lastLeader = leader;
    const milestone = [40, 30, 20].find(total => priorPoints < total && points >= total);
    let label = play.points ? 'Scoring play' : 'Defensive stop';
    let context = play.points ? `${points} PTS in the game` : '';
    let weight = play.points ? play.points + 3 : (play.blkDelta || play.stlDelta ? 4 : 0);
    if (scoringSide && runPoints >= 8) {
      label = 'Scoring run';
      context = `${play.teamName} scored ${runPoints} straight`;
      weight = 15 + Math.min(runPoints, 18);
    }
    if (scoringSide && (tied || leadChange)) {
      label = tied ? 'Game tied' : 'Lead change';
      context = tied ? `${difference === 0 ? play.scoreA : 0} apiece` : `${play.teamName} moves ahead`;
      weight = late ? 48 : 24;
    }
    if (milestone) {
      label = 'Scoring milestone';
      context = `${play.playerName} reaches ${points} points`;
      weight = Math.max(weight, 28 + milestone / 2);
    }
    if (comeback) {
      label = 'Comeback';
      context = `${play.teamName} erased a ${recovered}-point deficit`;
      weight = 59;
    }
    if (late && play.points && Math.abs(before) <= 3) {
      weight += 20;
      if (label === 'Scoring play') label = 'Clutch points';
    }
    if (index === goAhead && late && play.points && (close || game.overtime)) {
      label = 'Go-ahead basket';
      if (play.shotKind?.startsWith('ft')) label = 'Go-ahead free throws';
      context = `${play.teamName} goes up by ${Math.abs(difference)}`;
      weight = 110;
    }
    if (index === plays.length - 1) {
      label = 'Final buzzer';
      context = '';
      weight = 120;
    }
    return { index, play, label, context, weight };
  });

  const selected = new Set();
  const opening = moments.find(moment => moment.play.points > 0);
  if (opening && opening.index < plays.length - 1) {
    opening.label = 'First points';
    selected.add(opening.index);
  }
  selected.add(plays.length - 1);
  const periods = [...new Set(plays.map(play => play.quarter))];
  for (const period of periods) {
    const best = moments.filter(moment => moment.play.quarter === period && !selected.has(moment.index))
      .sort((a, b) => b.weight - a.weight)[0];
    if (best) selected.add(best.index);
  }
  const ranked = [...moments].sort((a, b) => b.weight - a.weight);
  const target = game.overtime ? 13 : close ? 11 : 8;
  const lateCuts = game.overtime ? 3 : close ? 2 : 0;
  for (const moment of ranked.filter(entry => entry.play.quarter === periods.at(-1) && !selected.has(entry.index)).slice(0, lateCuts)) {
    selected.add(moment.index);
  }
  for (const moment of ranked) {
    if (selected.size >= target) break;
    if (moment.weight < 35 && [...selected].some(index => Math.abs(index - moment.index) < 5)) continue;
    selected.add(moment.index);
  }
  return moments.filter(moment => selected.has(moment.index)).map(({ play, label, context }) => ({
    // The live reel uses the play and running score. Detailed box-score deltas
    // stay in the full broadcast, which is released once the series is official.
    play: {
      id: play.id, quarter: play.quarter, clock: play.clock, teamId: play.teamId, teamName: play.teamName,
      playerId: play.playerId, playerName: play.playerName, playerNbaId: play.playerNbaId,
      teamColor: play.teamColor, jersey: play.jersey, type: play.type, points: play.points,
      shotKind: play.shotKind, text: play.text, scoreA: play.scoreA, scoreB: play.scoreB,
    },
    label, context,
  }));
}
