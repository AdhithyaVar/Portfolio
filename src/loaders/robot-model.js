/* Grafts a seamless 360-degree 3D head onto the original #NIWWRD robot body.
 * Keeps every body particle (neck base, collar, torso, chest X, shoulders, arms)
 * verbatim from robot-positions.dat / robot-emissive.dat, replacing only the
 * broken head (y > CUT_Y) where the single-photo 2.5D projection had a gap and
 * flat z=0 seam.
 *
 * Returns { positions, normals, emissive, count } with identical count (26,000).
 * Original body particles keep normal (0, 0, 0) so the shader leaves them 100%
 * untouched; new head particles carry unit surface normals so far-side temple
 * LEDs and eyes fade cleanly instead of bleeding through the skull.
 */

const TAU = Math.PI * 2;
const CUT_Y = 0.65;

const mulberry32 = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const spow = (x, p) => Math.sign(x) * Math.pow(Math.abs(x), p);

/* Head pose matched to the original robot body's exact 3/4 orientation */
const HEAD_CX = -0.02;
const HEAD_CY = 1.22;
const HEAD_CZ = 0.08;
const HEAD_YAW = -0.34; // body faces ~19.5 deg left (-X) so viewer sees right cheek/LED
const HEAD_RX = 0.96;
const HEAD_RY = 0.56;
const HEAD_RZ = 0.85;

const VISOR_RX = 0.66;
const VISOR_RY = 0.37;
const VISOR_CY_LOCAL = -0.06; // relative to HEAD_CY
const VISOR_EXP = 3.1;

const COS_Y = Math.cos(HEAD_YAW);
const SIN_Y = Math.sin(HEAD_YAW);

const toWorld = (lx, ly, lz, nx, ny, nz) => ({
  x: HEAD_CX + lx * COS_Y + lz * SIN_Y,
  y: HEAD_CY + ly,
  z: HEAD_CZ - lx * SIN_Y + lz * COS_Y,
  nx: nx * COS_Y + nz * SIN_Y,
  ny,
  nz: -nx * SIN_Y + nz * COS_Y,
});

function headSurfaceLocal(u, v) {
  const sy = spow(u, 0.86);
  const cosLat = Math.sqrt(Math.max(0, 1 - u * u));
  const rLat = Math.pow(cosLat, 0.8);
  const sx = rLat * Math.sin(v);
  const sz = rLat * Math.cos(v);

  const cheekTaper = 1.0 + 0.045 * sy - 0.065 * Math.max(0, -sy) * Math.max(0, -sy);
  const crownFlat = sy > 0 ? 1.0 - 0.04 * Math.pow(sy, 2.2) : 1.0 - 0.015 * Math.pow(-sy, 2.0);
  const zScale = sz >= 0 ? HEAD_RZ : HEAD_RZ * 0.95;

  const lx = sx * HEAD_RX * cheekTaper;
  const ly = sy * HEAD_RY * crownFlat;
  const lz = sz * zScale;

  let nx = sx / (HEAD_RX * cheekTaper);
  let ny = sy / (HEAD_RY * crownFlat);
  let nz = sz / zScale;
  const nl = Math.hypot(nx, ny, nz) || 1;
  return { lx, ly, lz, nx: nx / nl, ny: ny / nl, nz: nz / nl, sz };
}

function solveHeadUForLocalY(targetLy) {
  let lo = -0.999;
  let hi = 0.999;
  for (let iter = 0; iter < 14; iter++) {
    const mid = (lo + hi) * 0.5;
    const sy = spow(mid, 0.86);
    const crownFlat = sy > 0 ? 1.0 - 0.04 * Math.pow(sy, 2.2) : 1.0 - 0.015 * Math.pow(-sy, 2.0);
    const ly = sy * HEAD_RY * crownFlat;
    if (ly < targetLy) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

function headFrontLocal(lx, ly) {
  const u = solveHeadUForLocalY(ly);
  const sy = spow(u, 0.86);
  const cheekTaper = 1.0 + 0.045 * sy - 0.065 * Math.max(0, -sy) * Math.max(0, -sy);
  const cosLat = Math.sqrt(Math.max(0, 1 - u * u));
  const rLat = Math.pow(cosLat, 0.8);
  const sinV = clamp(rLat > 1e-4 ? lx / (HEAD_RX * cheekTaper * rLat) : 0, -0.999, 0.999);
  return headSurfaceLocal(u, Math.asin(sinV));
}

function headSideLocal(sideSign, ly, lzTarget) {
  const u = solveHeadUForLocalY(ly);
  const cosLat = Math.sqrt(Math.max(0, 1 - u * u));
  const rLat = Math.pow(cosLat, 0.8);
  const zScale = lzTarget >= 0 ? HEAD_RZ : HEAD_RZ * 0.95;
  const cosV = clamp(lzTarget / Math.max(rLat * zScale, 1e-4), -0.96, 0.96);
  const sinV = sideSign * Math.sqrt(Math.max(0, 1 - cosV * cosV));
  return headSurfaceLocal(u, Math.atan2(sinV, cosV));
}

function visorMetricLocal(lx, ly) {
  const ax = Math.abs(lx) / VISOR_RX;
  const ay = Math.abs(ly - VISOR_CY_LOCAL) / VISOR_RY;
  return Math.pow(Math.pow(ax, VISOR_EXP) + Math.pow(ay, VISOR_EXP), 1 / VISOR_EXP);
}

export const HEAD_META = {
  cx: HEAD_CX,
  cy: HEAD_CY,
  cz: HEAD_CZ,
  cutY: CUT_Y,
  yaw: HEAD_YAW,
  right: [COS_Y, 0, -SIN_Y],
  fwd: [SIN_Y, 0, COS_Y],
};

export function graftRobotHead(originalRobotData) {
  const srcP = originalRobotData.positions;
  const srcE = originalRobotData.emissive;
  const N = srcE.length;

  const positions = new Float32Array(N * 3);
  const normals = new Float32Array(N * 3);
  const emissive = new Uint8Array(N);
  // part: 0 = body/neck/torso/arms, -1 = left skull half, +1 = right skull half
  const parts = new Float32Array(N);

  // 1. Copy every original body particle (y <= CUT_Y) verbatim
  let bodyCount = 0;
  for (let i = 0; i < N; i++) {
    const py = srcP[i * 3 + 1];
    if (py <= CUT_Y) {
      positions[bodyCount * 3] = srcP[i * 3];
      positions[bodyCount * 3 + 1] = py;
      positions[bodyCount * 3 + 2] = srcP[i * 3 + 2];
      emissive[bodyCount] = srcE[i];
      parts[bodyCount] = 0;
      // Normal left as (0, 0, 0) => shader keeps original body particle 100% unchanged
      bodyCount++;
    }
  }

  const headBudget = N - bodyCount;
  const rnd = mulberry32(20261219);
  const r2 = () => rnd() * 2 - 1;
  let idx = bodyCount;

  const pushHead = (local, e, offset = 0) => {
    if (idx >= N) return;
    const w = toWorld(
      local.lx + local.nx * offset,
      local.ly + local.ny * offset,
      local.lz + local.nz * offset,
      local.nx,
      local.ny,
      local.nz
    );
    positions[idx * 3] = w.x;
    positions[idx * 3 + 1] = w.y;
    positions[idx * 3 + 2] = w.z;
    const nl = Math.hypot(w.nx, w.ny, w.nz) || 1;
    normals[idx * 3] = w.nx / nl;
    normals[idx * 3 + 1] = w.ny / nl;
    normals[idx * 3 + 2] = w.nz / nl;
    emissive[idx] = Math.round(clamp(e, 0, 255));
    parts[idx] = local.lx < 0 ? -1 : 1;
    idx++;
  };

  // Scale feature budgets proportionally to exact head slot (~8,105 particles)
  const shellTarget = Math.round(headBudget * 0.56);
  const crownTarget = Math.round(headBudget * 0.06);
  const bezelTarget = Math.round(headBudget * 0.13);
  const glassTarget = Math.round(headBudget * 0.025);
  const eyesTarget = Math.round(headBudget * 0.135);
  const templeTarget = Math.round(headBudget * 0.085);

  /* 2a. Watertight 360-degree helmet shell */
  {
    let added = 0;
    while (added < shellTarget) {
      const u = r2();
      const v = r2() * Math.PI;
      const p = headSurfaceLocal(u, v);
      if (p.lz > 0.25 && visorMetricLocal(p.lx, p.ly) < 0.992) continue;

      const topKey = Math.max(0, p.ny * 0.84 + p.nz * 0.42 + 0.14);
      const rimX = Math.pow(Math.abs(p.nx), 1.65);
      const sideWrap = Math.pow(Math.max(0, 1 - Math.abs(p.nz)), 1.35);
      const backFill = p.nz < 0 ? 0.16 * -p.nz : 0;
      const w = clamp(0.36 + 0.4 * topKey + 0.46 * rimX + 0.18 * sideWrap + backFill, 0, 1);
      const topSpec = p.ny > 0.65 ? 0.26 * ((p.ny - 0.65) / 0.35) : 0;
      const cheekRim =
        p.lz > 0.15 ? Math.exp(-Math.pow((visorMetricLocal(p.lx, p.ly) - 1.05) / 0.08, 2)) * 0.36 : 0;
      if (rnd() > clamp(w + topSpec + cheekRim, 0.28, 1.0)) continue;

      const e = clamp(24 + topSpec * 200 + cheekRim * 115 + Math.pow(Math.abs(p.nx), 2.1) * 58, 0, 138);
      pushHead(p, e);
      added++;
    }
  }

  /* 2b. Overhead crown sheen & subtle side/rear parting seam */
  {
    const topHalf = Math.round(crownTarget * 0.62);
    for (let i = 0; i < crownTarget; i++) {
      if (i < topHalf) {
        const p = headSurfaceLocal(0.72 + rnd() * 0.25, r2() * Math.PI);
        pushHead(p, (p.sz > 0 ? 102 : 52) + rnd() * 32, 0.002);
      } else {
        const v = (rnd() < 0.5 ? 1 : -1) * (1.1 + rnd() * (Math.PI - 1.1));
        const p = headSurfaceLocal(r2() * 0.05, v);
        pushHead(p, 34 + rnd() * 30);
      }
    }
  }

  /* 2c. Flush visor bezel rim */
  {
    for (let i = 0; i < bezelTarget; i++) {
      const a = rnd() * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const norm =
        Math.pow(Math.pow(Math.abs(ca), VISOR_EXP) + Math.pow(Math.abs(sa), VISOR_EXP), 1 / VISOR_EXP) ||
        1;
      const band = 0.992 + rnd() * 0.04;
      const lx = (ca / norm) * VISOR_RX * band;
      const ly = VISOR_CY_LOCAL + (sa / norm) * VISOR_RY * band;
      const p = headFrontLocal(lx, ly);
      const lipGlow = 0.28 + 0.58 * Math.max(0, sa * 0.9 + 0.15) + 0.22 * Math.abs(ca);
      pushHead(p, 52 + lipGlow * 86, 0.003);
    }
  }

  /* 2d. Dark visor glass subtle dust */
  {
    let added = 0;
    while (added < glassTarget) {
      const a = rnd() * TAU;
      const r = Math.pow(rnd(), 0.35) * 0.95;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const norm =
        Math.pow(Math.pow(Math.abs(ca), VISOR_EXP) + Math.pow(Math.abs(sa), VISOR_EXP), 1 / VISOR_EXP) ||
        1;
      const lx = (ca / norm) * VISOR_RX * r;
      const ly = VISOR_CY_LOCAL + (sa / norm) * VISOR_RY * r;
      if (r < 0.76 && rnd() < 0.75) continue;
      const p = headFrontLocal(lx, ly);
      pushHead(p, 10 + rnd() * 18, -0.002);
      added++;
    }
  }

  /* 2e. Glowing vertical pill eyes flush on the curved visor */
  {
    const perEye = Math.round(eyesTarget * 0.5);
    const eyeHalfW = 0.05;
    const eyeHalfH = 0.185;
    const eyeCapR = eyeHalfW;
    const rectHalfH = eyeHalfH - eyeCapR;
    for (const side of [-1, 1]) {
      const ex = side * 0.245;
      for (let i = 0; i < perEye; i++) {
        let dx;
        let dy;
        for (;;) {
          dx = r2() * eyeHalfW;
          dy = r2() * eyeHalfH;
          if (Math.abs(dy) <= rectHalfH) break;
          const cy = Math.sign(dy) * rectHalfH;
          if (dx * dx + (dy - cy) * (dy - cy) <= eyeCapR * eyeCapR) break;
        }
        const p = headFrontLocal(ex + dx, VISOR_CY_LOCAL + dy);
        pushHead(p, 244 + rnd() * 11, 0.006);
      }
    }
  }

  /* 2f. Mirror-symmetric temple LED bars on both left & right sides */
  {
    const perSide = Math.round(templeTarget * 0.5);
    for (const side of [-1, 1]) {
      for (let i = 0; i < perSide; i++) {
        const s = r2();
        const t = r2();
        const endCap = Math.sqrt(Math.max(0.08, 1 - Math.pow(s, 8)));
        const lzTarget = -0.14 + s * 0.2;
        const lyTarget = -0.02 + t * 0.024 * endCap;
        const p = headSideLocal(side, lyTarget, lzTarget);
        pushHead(p, 236 + rnd() * 19, 0.006);
      }
    }
  }

  /* 2g. Fill any remainder symmetrically on the helmet dome */
  while (idx < N) {
    const p = headSurfaceLocal(r2(), r2() * Math.PI);
    if (p.lz > 0.25 && visorMetricLocal(p.lx, p.ly) < 1.0) continue;
    pushHead(p, 38 + rnd() * 28);
  }

  /* 3. Deterministic Fisher-Yates shuffle so morphing dissolves organically */
  for (let i = N - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const a = i * 3;
    const b = j * 3;
    for (let c = 0; c < 3; c++) {
      const tmpP = positions[a + c];
      positions[a + c] = positions[b + c];
      positions[b + c] = tmpP;
      const tmpN = normals[a + c];
      normals[a + c] = normals[b + c];
      normals[b + c] = tmpN;
    }
    const te = emissive[i];
    emissive[i] = emissive[j];
    emissive[j] = te;
    const tp = parts[i];
    parts[i] = parts[j];
    parts[j] = tp;
  }

  return { positions, normals, emissive, parts, count: N };
}
