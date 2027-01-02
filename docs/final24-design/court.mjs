// Reference drawing of the Final 24 court. Coordinates are in a 500-wide viewBox.
// Port this to a React component; don't import it into the site.
export const SPOTS = {            // where your five stand
  ball: [250, 328], wing: [58, 150], post: [214, 140], corner: [446, 138], slot: [420, 290],
};
// defense.players is ordered guard to center: index 0 guards the ball, index 4 is the big.
export const DEFENDERS = {
  blitz:  [[203, 278], [297, 278], [368, 224], [138, 120], [292, 100]], // two on the ball
  drop:   [[250, 276], [366, 250], [392, 100], [112, 112], [268, 84]],  // the big waits at the rim
  switch: [[250, 276], [366, 250], [392, 100], [112, 112], [312, 184]], // the big comes up to swap
};
export const courtHeight = (wide) => (wide ? 440 : 360);
const shiftY = (y, wide) => (wide && y > 240 ? y + 24 : y);
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');

// "Michael Porter Jr." -> "Porter Jr.", "Gary Payton II" -> "Payton II"
export function surname(name) {
  if (name === 'Yao Ming') return name; // family name comes first
  const parts = name.split(' ');
  return parts.length < 2 ? name : parts.slice(1).join(' ');
}
// Two players with the same surname get an initial: "R. Wallace", "B. Wallace".
export function courtNames(names) {
  const last = names.map(surname);
  return names.map((n, i) => (last.filter((l) => l === last[i]).length > 1 ? `${n[0]}. ${last[i]}` : last[i]));
}
const labelSize = (t) => (t.length > 12 ? 15 : 18);
export const labelWidth = (t) => t.length * labelSize(t) * 0.48 + 14;
function label(t, x, y, fill, ink) {
  const w = labelWidth(t);
  const cx = Math.max(w / 2 + 4, Math.min(496 - w / 2, x)); // never leave the court
  return `<g transform="translate(${cx} ${y})"><rect x="${-w / 2}" y="-11" width="${w}" height="21" rx="3" fill="${fill}"/><text y="6" text-anchor="middle" font-size="${labelSize(t)}" fill="${ink}">${esc(t)}</text></g>`;
}
// team: color. players: [{name, pos, spot}]. open: spot names still empty.
export function drawCourt({ team, coverage, defenders, players = [], open = [], shooting = false, wide = false, quiet = false }) {
  const H = courtHeight(wide);
  const line = 'fill="none" stroke="#FBF3E3" stroke-width="3"';
  let s = '';
  for (let i = 0; i < 25; i++) s += `<rect x="${i * 20}" y="0" width="20" height="${H}" fill="${['#C08A52', '#B98249', '#C5915A', '#B47D45'][(i * 7) % 4]}"/>`;
  s += `<rect x="170" y="0" width="160" height="178" fill="${team}"/><rect x="170" y="0" width="160" height="178" ${line}/><circle cx="250" cy="178" r="58" ${line}/><path d="M34 0V82A226 226 0 0 0 466 82V0" ${line}/><path d="M220 24H280" stroke="#FBF3E3" stroke-width="5"/><circle cx="250" cy="36" r="9" ${line}/>`;
  const by = shiftY(SPOTS.ball[1], wide);
  if (shooting) s += `<path d="M250 ${by - 24}V48" stroke="#fff" stroke-width="4" stroke-dasharray="3 9" stroke-linecap="round"/><circle cx="250" cy="${by}" r="28" fill="none" stroke="#fff" stroke-width="4"/>`;
  s += `<g opacity="${quiet ? 0.45 : 1}">`;
  const shown = courtNames([...defenders, ...players.map((p) => p.name)]);
  defenders.forEach((n, i) => {
    const [x, y0] = DEFENDERS[coverage][i], y = shiftY(y0, wide);
    s += `<circle cx="${x}" cy="${y}" r="16" fill="#1B1613" stroke="#fff" stroke-width="3"/>${label(shown[i], x, y - 26, '#1B1613', '#fff')}`;
  });
  s += '</g>';
  for (const spot of open) { const [x, y] = SPOTS[spot]; s += `<circle cx="${x}" cy="${shiftY(y, wide)}" r="21" fill="rgba(27,22,19,.28)" stroke="#fff" stroke-width="3" stroke-dasharray="6 5"/>`; }
  players.forEach(({ pos, spot }, i) => {
    const [x, y0] = SPOTS[spot], y = shiftY(y0, wide), t = shown[defenders.length + i];
    s += `<circle cx="${x}" cy="${y}" r="21" fill="#F3ECDD" stroke="#1B1613" stroke-width="2.5"/><text x="${x}" y="${y + 8}" text-anchor="middle" font-size="24" fill="#1B1613">${pos[0]}</text>`;
    s += spot === 'ball' ? label(t, x - 27 - labelWidth(t) / 2, y, '#F3ECDD', '#1B1613') : label(t, x, y + 33, '#F3ECDD', '#1B1613');
  });
  return `<svg viewBox="0 0 500 ${H}" font-family="Barlow Condensed" font-weight="700">${s}</svg>`;
}
