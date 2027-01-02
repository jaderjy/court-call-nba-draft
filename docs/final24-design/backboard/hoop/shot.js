// Final 24 shot: physics, timing and drawing. Everything is a pure function of (t, ending).
// Scene units are metres. Rim centre (0, 0, RZ); glass at z = 0; camera at (0, CY, CZ).
export const RZ = .381, RR = .236, BR = .119;
const G = 9.8, CY = .62, CZ = 3.2, TUBE = .0195, NET = .41;
const cl = v => Math.max(0, Math.min(1, v)), L = (a, b, t) => a + (b - a) * t;
const sm = (a, b, v) => { const t = cl((v - a) / (b - a)); return t * t * t * (t * (6 * t - 15) + 10); };
const DT = .001;
const X0 = -.35, Y0 = -.9, Z0 = 5.6, TOP = 1.3, VY = Math.sqrt(2 * G * (TOP - Y0)), UP = VY / G; // one launch for every ending: a jump shot from distance, behind the camera
const fallTo = y => UP + Math.sqrt(2 * (TOP - y) / G);
const aim = (x, y, z) => { const t = fallTo(y); return { t, vx: (x - X0) / t, vz: (z - Z0) / t }; };

// Each ending is the same throw, a touch longer or shorter.
const PH = 75 * Math.PI / 180, MN = [.6 * Math.cos(PH), .8, .6 * Math.sin(PH)], K = BR + TUBE;
const AIM = {
  miss: aim(RR * Math.cos(PH) + K * MN[0], K * MN[1], RZ + RR * Math.sin(PH) + K * MN[2]),
  bank: aim(0, .4, BR + .007),
  roll: aim(.2 * Math.cos(.5), .134, RZ + .2 * Math.sin(.5)), // catches the side of the rim, then whips round it
  swish: aim(0, 0, RZ),
};

function simulate(kind) {
  const A = AIM[kind], P = [], ROLL = 1.2;
  let x = X0, y = Y0, z = Z0, vx = A.vx, vy = VY, vz = A.vz, spin = 0, hit = 0, exit = null, on = null, netOut = null;
  for (let s = 0; s < 4.2; s += DT) {
    P.push([x, y, z, spin]);
    spin += DT * (s < A.t ? 1.35 : kind === 'miss' ? -.9 : .5);
    if (kind === 'roll' && s >= A.t && s < A.t + ROLL) {
      // The ball rides the rim: its height follows from how far in it sits.
      const u = s - A.t, p = u / ROLL, th = .5 - (9 * u - 2.2 * u * u), rho = L(.2, .1, p * p * (3 - 2 * p) * .6 + p * p * .4);
      const h = Math.sqrt(Math.max(0, K * K - (RR - rho) ** 2)), hop = u < .15 ? .034 * 4 * (u / .15) * (1 - u / .15) : u < .25 ? .009 * 4 * ((u - .15) / .1) * (1 - (u - .15) / .1) : 0;
      const nx = rho * Math.cos(th), nz = RZ + rho * Math.sin(th), ny = h + hop;
      vx = (nx - x) / DT; vz = (nz - z) / DT; vy = -.25; x = nx; y = ny; z = nz; continue;
    }
    if (!hit && s >= A.t) {
      hit = 1;
      if (kind === 'miss') { const j = -1.42 * (vx * MN[0] + vy * MN[1] + vz * MN[2]); vx += j * MN[0]; vy += j * MN[1]; vz += j * MN[2]; on = s + .34; }
      if (kind === 'bank') { vy = -1.6; vz = 1.54; vx = 0; } // off the glass on the way down, and still going down
    }
    vy -= G * DT;
    if (kind !== 'miss' && y < 0 && Math.hypot(x, z - RZ) < RR) {
      if (on === null) on = s + .05;
      if (y > -NET - .06) { // the net slows it and centres it
        if (vy < -1.7) vy += (-1.7 - vy) * 16 * DT;
        vx += (-90 * x - 40 * vx) * DT; vz += (-90 * (z - RZ) - 40 * vz) * DT;
      } else if (netOut === null) netOut = s;
    }
    x += vx * DT; y += vy * DT; z += vz * DT;
    if (exit === null && y < -1.9) exit = s;
  }
  return { P, sc: A.t, on, netOut: netOut ?? 9, exit, roll: ROLL };
}

// Time eases into slow motion and back out. It never changes speed in one step.
function speed(k, S, s) {
  const c = S.sc, slow = .17, down = sm(c - .4, c - .05, s);
  if (k === 'roll') { const e = c + S.roll; return L(L(L(1, slow, down), .85, sm(c + .03, c + .45, s)), 1, sm(e + .1, e + .4, s)) * (1 - .45 * sm(e - .3, e, s) * (1 - sm(e + .02, e + .3, s))); }
  if (k === 'bank') return L(L(1, slow, down), 1, sm(c + .012, c + .2, s)); // the slow motion lets go as it hits the glass
  const hold = { miss: .03, swish: .05 }[k];
  return L(L(1, slow, down), 1, sm(c + hold, c + hold + .26, s));
}
const SIM = {};
for (const k of Object.keys(AIM)) {
  const S = simulate(k), T = [];
  let s = .42; // the ball is already in the air, out of sight, when the shot starts
  while (s < 4.1 && T.length < 9000) { T.push(s); s += DT * speed(k, S, s); } // one entry per real millisecond
  S.T = T; S.onT = T.findIndex(v => v >= S.on); S.scT = T.findIndex(v => v >= S.sc); S.exitT = T.findIndex(v => v >= S.exit);
  SIM[k] = S;
}
export const timing = k => ({ contact: SIM[k].scT, lights: SIM[k].onT, score: Math.max(SIM[k].onT + 350, SIM[k].exitT) }); // the score waits until the ball has left the screen

export function shotFrame(t, k) {
  const S = SIM[k], i = Math.max(0, Math.min(S.T.length - 1, t)), i0 = Math.floor(i), s = L(S.T[i0], S.T[Math.min(i0 + 1, S.T.length - 1)], i - i0);
  const f = s / DT, n = Math.min(S.P.length - 2, Math.floor(f)), a = S.P[n], b = S.P[n + 1], q = f - n, g = j => L(a[j], b[j], q);
  const back = sm(0, 420, t - S.onT); // the arena lights come back up
  return { s, x: g(0), y: g(1), z: g(2), spin: g(3), tension: sm(S.sc - .6, S.sc - .05, s) * (1 - back), lights: cl((t - S.onT) / 170), sinceNet: s - S.netOut, sinceHit: s - S.sc, kind: k };
}

// ---- drawing ----
const IMG = { x: -.81, y: .98, w: 1.62, h: 1.7 };
const pr = (x, y, z) => { const q = CZ / (CZ - z); return [x * q, CY + (y - CY) * q, q]; };

function netNodes(f) {
  const ROWS = 6, N = 12, out = [], inside = f.y < .1 && f.y > -.62 && Math.hypot(f.x, f.z - RZ) < RR;
  const tau = Math.max(0, f.sinceNet), whip = f.sinceNet > 0 ? (f.kind === 'bank' ? 1.35 : 1) * Math.exp(-4.2 * tau) * Math.sin(13 * tau) : 0;
  const pull = f.kind !== 'miss' ? sm(.06, -.25, f.y) * (1 - cl((f.sinceNet + .03) / .08)) : 0;
  const hitT = Math.max(0, f.sinceHit), sway = f.kind === 'miss' || f.kind === 'roll' ? Math.exp(-3 * hitT) * Math.sin(15 * hitT) * .014 : 0;
  for (let r = 0; r <= ROWS; r++) {
    const t = r / ROWS, y = -.03 - NET * t * (1 + .1 * pull - .34 * whip), rest = L(RR - .006, .118, 1 - (1 - t) ** 1.7) + .05 * whip * t * t, row = [];
    let rad = rest;
    if (inside) { const d = y - f.y, w = BR + .012; if (Math.abs(d) < w * 1.5) { const need = Math.sqrt(Math.max(0, w * w - d * d)), e = Math.max(0, need - rest); rad = rest + e; } else if (d > 0) rad = rest * (1 - .12 * pull * t); }
    const ox = sway * t + (inside ? f.x * .5 * t : 0), oz = inside ? (f.z - RZ) * .5 * t : 0;
    for (let i = 0; i < N; i++) { const a = (i + .5 + (r % 2) * .5) / N * 2 * Math.PI; row.push([ox + Math.cos(a) * rad, y, RZ + oz + Math.sin(a) * rad, Math.sin(a)]); }
    out.push(row);
  }
  return out;
}

export function drawShot(ctx, f, im, view) {
  // view: { w, h } in CSS pixels, rimY = where the rim sits, ppu = pixels per metre at the glass
  const { w, h, ppu } = view, hitT = Math.max(0, f.sinceHit), bank = f.kind === 'bank' && f.sinceHit >= 0;
  const punch = bank ? Math.exp(-11 * hitT) * Math.cos(26 * hitT) : 0; // the board is knocked back, then springs forward
  const zoom = (1 + .13 * f.tension) * (1 - .05 * punch), u = ppu * zoom, rimY = view.rimY;
  const shake = f.sinceHit > 0 && (f.kind === 'miss' || f.kind === 'bank') ? Math.exp(-9 * f.sinceHit) * Math.sin(52 * f.sinceHit) * (bank ? 8 : 3) : 0;
  const sx = X => w / 2 + X * u, sy = Y => rimY - Y * u + shake, P = (x, y, z) => { const p = pr(x, y, z); return [sx(p[0]), sy(p[1]), p[2]]; };
  const image = (i, a = 1) => { if (a <= 0) return; ctx.globalAlpha = a; ctx.drawImage(i, sx(IMG.x), sy(IMG.y), IMG.w * u, IMG.h * u); ctx.globalAlpha = 1; };
  ctx.clearRect(0, 0, w, h);
  if (f.tension > 0) { ctx.fillStyle = `rgba(2,4,12,${.72 * f.tension})`; ctx.fillRect(0, 0, w, h); }
  image(im.off); image(im.on, f.lights);
  const near = cl(1 - f.z / .8);
  // shadow and reflection on the glass
  ctx.save(); ctx.beginPath(); ctx.rect(sx(-.64), sy(.74), 1.28 * u, .83 * u); ctx.clip();
  if (near > 0 && f.y > -.2) { const c = P(f.x + .02, f.y - .07, 0), r = BR * (1.25 + f.z * .8) * u, g = ctx.createRadialGradient(c[0], c[1], r * .2, c[0], c[1], r); g.addColorStop(0, `rgba(1,4,16,${.5 * near})`); g.addColorStop(1, 'rgba(1,4,16,0)'); ctx.fillStyle = g; ctx.fillRect(c[0] - r, c[1] - r, r * 2, r * 2); }
  if (bank && hitT < .3) { // the glass catches the light where the ball hit, then it spreads and fades
    const c = P(0, .4, 0), p = hitT / .3, r = (.2 + .5 * (1 - (1 - p) ** 2)) * u, g = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], r), a = .5 * (1 - p) ** 2;
    g.addColorStop(0, `rgba(222,233,255,${a})`); g.addColorStop(.45, `rgba(170,196,255,${a * .5})`); g.addColorStop(1, 'rgba(150,180,255,0)'); ctx.fillStyle = g; ctx.fillRect(c[0] - r, c[1] - r, r * 2, r * 2);
  }
  const press = f.kind === 'bank' ? Math.exp(-((f.sinceHit / .022) ** 2)) : 0;
  const ball = (x, y, z, a) => {
    if (z > 2.4) return; // still behind or beside the camera
    const c = P(x, y, z), d = BR * 2.04 * c[2] * u * (1 + .09 * press), n = 48, j = ((Math.round(-f.spin * n) % n) + n) % n, sz = im.ball.width / 8;
    ctx.globalAlpha = a; ctx.drawImage(im.ball, (j % 8) * sz, Math.floor(j / 8) * sz, sz, sz, c[0] - d / 2, c[1] - d / 2, d, d);
    ctx.globalAlpha = 1;
  };
  if (f.y > -.3 && f.z > 0) ball(f.x, f.y, -f.z, .16 * cl(1.3 - f.z));
  ctx.restore();
  // net, ball and front rim in depth order
  const nodes = netNodes(f), rope = front => {
    const seg = [];
    for (let r = 0; r < nodes.length - 1; r++) for (let i = 0; i < 12; i++) for (const o of r % 2 ? [0, 1] : [0, -1]) { const a = nodes[r][i], b = nodes[r + 1][(i + o + 12) % 12]; if (((a[3] + b[3]) / 2 >= 0) === front) seg.push([P(...a), P(...b)]); }
    ctx.lineCap = 'round';
    const draw = (lw, c, dy) => { ctx.lineWidth = lw * u; ctx.strokeStyle = c; ctx.beginPath(); for (const [a, b] of seg) { ctx.moveTo(a[0], a[1] + dy * u); ctx.lineTo(b[0], b[1] + dy * u); } ctx.stroke(); };
    if (front) { draw(.0165, 'rgba(8,16,44,.55)', .004); draw(.0125, '#B9C5DF', 0); draw(.0075, '#FFFFFF', -.002); ctx.fillStyle = '#F4F7FD'; for (const r of nodes.slice(1)) for (const p of r) if (p[3] >= 0) { const c = P(p[0], p[1], p[2]); ctx.beginPath(); ctx.ellipse(c[0], c[1], .0095 * u, .0115 * u, 0, 0, 7); ctx.fill(); } }
    else { draw(.0115, 'rgba(8,16,44,.4)', .003); draw(.0085, '#7F90BC', 0); }
  };
  const over = f.z > RZ + RR * .9 || f.kind === 'miss' && f.sinceHit > 0;
  rope(false); if (!over) ball(f.x, f.y, f.z, 1); rope(true); image(im.front); if (over) ball(f.x, f.y, f.z, 1);
  if (f.tension > 0) { const g = ctx.createRadialGradient(w / 2, rimY - .1 * u, .34 * u, w / 2, rimY - .1 * u, 1.15 * u); g.addColorStop(0, 'rgba(2,4,12,0)'); g.addColorStop(1, `rgba(2,4,12,${.62 * f.tension})`); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); }
}
