// Final 24 shot: physics, timing and drawing. Everything is a pure function of (t, ending).
// Scene units are metres. Rim centre (0, 0, RZ); glass at z = 0; the camera is fixed beside the court, like a TV camera.
// The arena, the hoop and the ball all use this one camera, so the background always lines up.
export const RZ = .381, RR = .236, BR = .119;
const G = 9.8, CAM = [-3.6, .75, 3.4], FX = .848, FZ = -.53, TUBE = .0195, NET = .41;
const cl = v => Math.max(0, Math.min(1, v)), L = (a, b, t) => a + (b - a) * t;
const sm = (a, b, v) => { const t = cl((v - a) / (b - a)); return t * t * t * (t * (6 * t - 15) + 10); };
const DT = .001;
const X0 = 1.3, Y0 = -.9, Z0 = 5.6, TOP = 1.3, VY = Math.sqrt(2 * G * (TOP - Y0)), UP = VY / G; // one launch for every ending: a jump shot from distance, behind the camera
const fallTo = y => UP + Math.sqrt(2 * (TOP - y) / G);
const HIT = .25; // how high above the rim a bank shot meets the glass
// Every shot flies the same path until SPLIT, then drifts gently to its own spot. T0 is the earliest contact.
const T0 = fallTo(HIT), SPLIT = UP + .19, VX = (.1 - X0) / T0, VZ = (.38 - Z0) / T0;
const aim = (x, y, z) => { const t = fallTo(y); return { t, dx: x - (X0 + VX * t), dz: z - (Z0 + VZ * t) }; };

const PH = 112 * Math.PI / 180, MN = [.6 * Math.cos(PH), .8, .6 * Math.sin(PH)], K = BR + TUBE;
const AIM = {
  miss: aim(RR * Math.cos(PH) + K * MN[0], K * MN[1], RZ + RR * Math.sin(PH) + K * MN[2]),
  bank: aim(.2, HIT, BR + .007),
  roll: aim(.2 * Math.cos(.5), .134, RZ + .2 * Math.sin(.5)), // catches the side of the rim, then whips round it
  swish: aim(0, 0, RZ),
};

function simulate(kind) {
  const A = AIM[kind], P = [], ROLL = 1.2;
  let x = X0, y = Y0, z = Z0, vx = VX, vy = VY, vz = VZ, spin = 0, hit = 0, exit = null, on = null, netOut = null;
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
      if (kind === 'bank') { vy = -.9; vz = 1.68; vx = -1.3; } // off the glass on the way down, and still going down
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
    if (!hit) { const q = s + DT, d = sm(SPLIT, A.t, q); x = X0 + VX * q + A.dx * d; z = Z0 + VZ * q + A.dz * d; }
    if (exit === null && y < -1.9) exit = s;
  }
  return { P, sc: A.t, on, netOut: netOut ?? 9, exit, roll: ROLL };
}

// Time eases into slow motion and back out. It never changes speed in one step.
function speed(k, S, s) {
  const c = S.sc, open = .42, slow = .11, down = sm(T0 - .5, T0 - .04, s), v = L(open, slow, down);
  if (k === 'roll') { const e = c + S.roll; return L(L(v, .74, sm(c + .03, c + .36, s)), 1, sm(e + .1, e + .4, s)) * (1 - .55 * sm(e - .3, e, s) * (1 - sm(e + .02, e + .3, s))); }
  if (k === 'bank') return L(L(v, .3, sm(c + .01, c + .08, s)), .8, sm(c + .2, c + .5, s)); // it lets go as the ball hits the glass
  const hold = { miss: .05, swish: .09 }[k];
  return L(v, 1, sm(c + hold, c + hold + .3, s));
}
const SIM = {};
for (const k of Object.keys(AIM)) {
  const S = simulate(k), T = [];
  let s = .5; // the ball is already in the air when the shot starts
  while (s < 4.1 && T.length < 9000) { T.push(s); s += DT * speed(k, S, s); } // one entry per real millisecond
  S.T = T; S.onT = T.findIndex(v => v >= S.on); S.scT = T.findIndex(v => v >= S.sc); S.exitT = T.findIndex(v => v >= S.exit);
  SIM[k] = S;
}
export const timing = k => ({ contact: SIM[k].scT, lights: SIM[k].onT, score: Math.max(SIM[k].onT + 350, SIM[k].exitT) }); // the score waits until the ball has left the screen

export function shotFrame(t, k) {
  const S = SIM[k], i = Math.max(0, Math.min(S.T.length - 1, t)), i0 = Math.floor(i), s = L(S.T[i0], S.T[Math.min(i0 + 1, S.T.length - 1)], i - i0);
  const f = s / DT, n = Math.min(S.P.length - 2, Math.floor(f)), a = S.P[n], b = S.P[n + 1], q = f - n, g = j => L(a[j], b[j], q);
  const back = sm(0, 420, t - S.onT); // the arena lights come back up
  return { s, x: g(0), y: g(1), z: g(2), spin: g(3), tension: sm(T0 - .5, T0 - .05, s) * (1 - back), zoom: sm(T0 - .47, T0 - .03, s), lights: cl((t - S.onT) / 170), sinceNet: s - S.netOut, sinceHit: s - S.sc, kind: k };
}

// ---- drawing ----
// Image areas in camera units (left, right, bottom, top).
const PLATE = [-.6, .8, -.95, .75], HOOP = [-.42, -.03, -.29, .09];
const pr = (x, y, z) => { const a = x - CAM[0], b = z - CAM[2], d = a * FX + b * FZ; return [(-a * FZ + b * FX) / d, (y - CAM[1]) / d, 1 / d]; };
const NEAR = (() => { const a = CAM[0], b = CAM[2] - RZ, l = Math.hypot(a, b); return [a / l, b / l]; })(); // from the rim towards the camera
const FOCUS = pr(0, 0, RZ); // the rim
const WIDE = { u: .12, half: .46, rim: .53 }, CLOSE = { u: -.145, half: .155, rim: .33 }; // framing at the start and at the rim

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
    for (let i = 0; i < N; i++) { const a = (i + .5 + (r % 2) * .5) / N * 2 * Math.PI; row.push([ox + Math.cos(a) * rad, y, RZ + oz + Math.sin(a) * rad, Math.cos(a) * NEAR[0] + Math.sin(a) * NEAR[1]]); }
    out.push(row);
  }
  return out;
}

export function drawShot(ctx, f, im, view) {
  // view: { w, h } in CSS pixels
  const { w, h } = view, size = Math.min(w, h * .62), kw = Math.max(size / 2 / WIDE.half, w / 1.36, h / 1.7), kc = Math.max(Math.min(w, h * .54) / 2 / CLOSE.half, kw * 1.6); // never show past the edge of the arena picture
  const hitT = Math.max(0, f.sinceHit), bank = f.kind === 'bank' && f.sinceHit >= 0;
  const k = kw * (kc / kw) ** f.zoom, e = (1 - kw / k) / (1 - kw / kc);
  const cu = L(WIDE.u, CLOSE.u, e), rimY = h * L(WIDE.rim, CLOSE.rim, e);
  const sx = u => w / 2 + (u - cu) * k, sy = v => rimY - (v - FOCUS[1]) * k;
  // the board is knocked back from the ball, then springs forward; the arena doesn't move
  const knock = bank ? Math.exp(-10 * hitT) * Math.cos(30 * hitT) * sm(0, .012, hitT) : 0;
  const rattle = f.kind === 'miss' && f.sinceHit > 0 ? Math.exp(-9 * hitT) * Math.sin(52 * hitT) : 0;
  const bx = -.0075 * knock * k, by = (.003 * knock + .0035 * rattle) * k;
  const P = (x, y, z) => { const p = pr(x, y, z); return [sx(p[0]), sy(p[1]), p[2] * k]; }, B = (x, y, z) => { const p = P(x, y, z); return [p[0] + bx, p[1] + by, p[2]]; };
  const image = (i, r, a, dx = 0, dy = 0) => { if (a <= 0) return; ctx.globalAlpha = a; ctx.drawImage(i, sx(r[0]) + dx, sy(r[3]) + dy, (r[1] - r[0]) * k, (r[3] - r[2]) * k); ctx.globalAlpha = 1; };
  ctx.fillStyle = '#071029'; ctx.fillRect(0, 0, w, h);
  image(im.arena, PLATE, 1); image(im.soft, PLATE, sm(.1, .9, f.zoom)); // the crowd drops out of focus as the view closes in
  if (f.tension > 0) { ctx.fillStyle = `rgba(2,4,12,${.66 * f.tension})`; ctx.fillRect(0, 0, w, h); }
  image(im.off, HOOP, 1, bx, by); image(im.on, HOOP, f.lights, bx, by);
  // what the glass shows: the ball's shadow and reflection, and light spreading from a hit
  const near = cl(1 - f.z / .8), glass = () => { ctx.beginPath(); [[-.66, .76], [.66, .76], [.66, -.11], [-.66, -.11]].forEach(([x, y], i) => { const p = B(x, y, 0); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }); ctx.closePath(); };
  const spot = (c, r, stops) => { const g = ctx.createRadialGradient(c[0], c[1], 0, c[0], c[1], r); for (const [o, s] of stops) g.addColorStop(o, s); ctx.fillStyle = g; ctx.fillRect(c[0] - r, c[1] - r, r * 2, r * 2); };
  const press = f.kind === 'bank' ? Math.exp(-((f.sinceHit / .018) ** 2)) : 0;
  const ball = (x, y, z, a) => {
    const c = P(x, y, z), d = BR * 2.04 * c[2], n = 48, j = ((Math.round(-f.spin * n) % n) + n) % n, sz = im.ball.width / 8;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(c[0] + bx * press, c[1]); ctx.scale(1 - .1 * press, 1 + .06 * press); ctx.drawImage(im.ball, (j % 8) * sz, Math.floor(j / 8) * sz, sz, sz, -d / 2, -d / 2, d, d); ctx.restore();
  };
  ctx.save(); glass(); ctx.clip();
  if (near > 0 && f.y > -.2 && f.y < 1) spot(B(f.x + .04, f.y - .08, 0), BR * (1.3 + f.z) * P(0, 0, 0)[2], [[0, `rgba(1,4,16,${.55 * near})`], [1, 'rgba(1,4,16,0)']]);
  if (bank && hitT < .3) { const p = hitT / .3, a = .55 * (1 - p) ** 2; spot(B(.2, HIT, 0), (.18 + .5 * (1 - (1 - p) ** 2)) * P(0, 0, 0)[2], [[0, `rgba(222,233,255,${a})`], [.45, `rgba(170,196,255,${a * .5})`], [1, 'rgba(150,180,255,0)']]); }
  if (f.z > 0 && f.z < 1.2) ball(f.x, f.y, -f.z, .2 * cl(1.3 - f.z));
  ctx.restore();
  // net, ball and the near half of the rim, in depth order
  const nodes = netNodes(f), u = 1 / 4.65 * k, rope = front => {
    const seg = [];
    for (let r = 0; r < nodes.length - 1; r++) for (let i = 0; i < 12; i++) for (const o of r % 2 ? [0, 1] : [0, -1]) { const a = nodes[r][i], b = nodes[r + 1][(i + o + 12) % 12]; if (((a[3] + b[3]) / 2 >= 0) === front) seg.push([B(...a), B(...b)]); }
    ctx.lineCap = 'round';
    const draw = (lw, c, dy) => { ctx.lineWidth = lw * u; ctx.strokeStyle = c; ctx.beginPath(); for (const [a, b] of seg) { ctx.moveTo(a[0], a[1] + dy * u); ctx.lineTo(b[0], b[1] + dy * u); } ctx.stroke(); };
    if (front) { draw(.0165, 'rgba(8,16,44,.55)', .004); draw(.0125, '#B9C5DF', 0); draw(.0075, '#FFFFFF', -.002); ctx.fillStyle = '#F4F7FD'; for (const r of nodes.slice(1)) for (const p of r) if (p[3] >= 0) { const c = B(p[0], p[1], p[2]); ctx.beginPath(); ctx.ellipse(c[0], c[1], .0095 * u, .0115 * u, 0, 0, 7); ctx.fill(); } }
    else { draw(.0115, 'rgba(8,16,44,.4)', .003); draw(.0085, '#8E9EC6', 0); }
  };
  const over = (f.x * NEAR[0] + (f.z - RZ) * NEAR[1]) > RR * .9 || f.kind === 'miss' && f.sinceHit > 0;
  rope(false); if (!over) ball(f.x, f.y, f.z, 1); rope(true); image(im.front, HOOP, 1, bx, by); if (over) ball(f.x, f.y, f.z, 1);
  if (f.tension > 0) { const c = P(0, .1, RZ), g = ctx.createRadialGradient(c[0], c[1], .3 * u, c[0], c[1], 1.3 * u); g.addColorStop(0, 'rgba(2,4,12,0)'); g.addColorStop(1, `rgba(2,4,12,${.55 * f.tension})`); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); }
  const g = ctx.createLinearGradient(0, h * .5, 0, h * .9); g.addColorStop(0, 'rgba(8,12,21,0)'); g.addColorStop(1, 'rgba(8,12,21,.94)'); ctx.fillStyle = g; ctx.fillRect(0, h * .5, w, h * .5);
}
