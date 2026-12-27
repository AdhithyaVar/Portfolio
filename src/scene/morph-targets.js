/* Builds the 6 morph target clouds (robot, brain, network, monitor, keyboard, contact hands). */

import * as THREE from 'three';
import { HEAD_META } from '../loaders/robot-model.js';

export function buildMorphTargets({ robotData, brainData, contactScene: SCN, rn, R2, TAU }) {
    const N = 26000;
    const T = [0, 1, 2, 3, 4, 5].map(() => new Float32Array(N * 3));
    const sd = new Float32Array(N);
    const em = new Float32Array(N);
    const fl = new Float32Array(N);
    const monRole = new Float32Array(N);
    const SC_NN = 1.3;
    const sph = () => {
      const u = R2();
      const a = rn() * TAU;
      const r = Math.sqrt(1 - u * u);
      return [Math.cos(a) * r, u, Math.sin(a) * r];
    };
    const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

    // Model 1: Original robot body with seamless grafted 360-degree head (split halves tagged via parts)
    if (!robotData || !robotData.positions) throw new Error('Robot model data was not loaded.');
    const nrP = robotData.positions;
    const nrN = robotData.normals;
    const nrPart = robotData.parts;
    const nrE = robotData.emissive;

    // Model 3: Neural Network graph sampler
    const graph = (nodes, edges, nf, nr, jt = 0.012) => {
      const cum = [];
      let tot = 0;
      edges.forEach((e) => {
        tot += dist(nodes[e[0]], nodes[e[1]]);
        cum.push(tot);
      });
      return () => {
        if (rn() < nf) {
          const n = nodes[Math.floor(rn() * nodes.length)];
          const s = sph();
          return [
            (n[0] + s[0] * nr) * SC_NN,
            (n[1] + s[1] * nr) * SC_NN,
            (n[2] + s[2] * nr) * SC_NN,
          ];
        }
        const r = rn() * tot;
        let lo = 0;
        let hi = cum.length - 1;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (cum[m] < r) lo = m + 1;
          else hi = m;
        }
        const a = nodes[edges[lo][0]];
        const b = nodes[edges[lo][1]];
        const t = rn();
        return [
          (a[0] + (b[0] - a[0]) * t + R2() * jt) * SC_NN,
          (a[1] + (b[1] - a[1]) * t + R2() * jt) * SC_NN,
          (a[2] + (b[2] - a[2]) * t + R2() * jt) * SC_NN,
        ];
      };
    };

    const Ls = [4, 6, 6, 3];
    const NN = [];
    const L0 = [];
    Ls.forEach((n, l) => {
      L0.push(NN.length);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + l;
        const r = 0.5 + n * 0.16;
        NN.push([(l - 1.5) * 1.7, Math.sin(a) * r, Math.cos(a) * r]);
      }
    });
    const NE = [];
    Ls.forEach((n, l) => {
      if (l < Ls.length - 1) {
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < Ls[l + 1]; j++) {
            NE.push([L0[l] + i, L0[l + 1] + j]);
          }
        }
      }
    });

    // Model 5: Keyboard data
    const KR = [];
    [
      [14, 0],
      [14, 1],
      [14, 2],
      [13, 3],
    ].forEach((a) => {
      for (let i = 0; i < a[0]; i++) {
        KR.push([(i - (a[0] - 1) / 2) * 0.56, (a[1] - 2) * 0.62, 0.5, 0.5]);
      }
    });
    [0, 1, 2].forEach((j) => {
      const x = 1.81 + 0.56 * j;
      KR.push([-x, 1.24, 0.5, 0.5], [x, 1.24, 0.5, 0.5]);
    });
    KR.push([0, 1.24, 3, 0.5]);

    const kct = Math.cos(0.62);
    const ksn = Math.sin(0.62);
    const SC = 0.86;
    const keyW = (x, y, z) => [x * SC, y * SC - 1.85 + -z * ksn * SC, z * kct * SC + 0.55];
    const edge2 = (w, h) => {
      const p = rn() * 2 * (w + h);
      if (p < w) return [p - w / 2, h / 2];
      if (p < w + h) return [w / 2, h / 2 - (p - w)];
      if (p < 2 * w + h) return [w / 2 - (p - w - h), -h / 2];
      return [-w / 2, -h / 2 + (p - 2 * w - h)];
    };

    // Model 4: Clean standalone 3D widescreen Desktop Monitor (no floating side cards/clutter)
    const MON_YAW = -0.22;
    const MON_SC = 0.94;
    const monCos = Math.cos(MON_YAW);
    const monSin = Math.sin(MON_YAW);
    const monPose = (q) => [
      (q[0] * monCos + q[2] * monSin) * MON_SC,
      q[1] * MON_SC,
      (-q[0] * monSin + q[2] * monCos) * MON_SC,
    ];
    const monitor = () => {
      const w = 5.12;
      const h = 2.86;
      const wIn = 4.74;
      const hIn = 2.48;
      const cy = 0.34;
      const frontZ = 0.18;
      const rearZ = -0.26;
      const rectPoint = (width, height, cY, z) => {
        const p = edge2(width, height);
        return [p[0], p[1] + cY, z];
      };
      const boxPoint = (x0, x1, y0, y1, z0, z1) => {
        const side = rn();
        let x = x0 + rn() * (x1 - x0);
        let y = y0 + rn() * (y1 - y0);
        let z = z0 + rn() * (z1 - z0);
        if (side < 0.28) z = z1;
        else if (side < 0.54) z = z0;
        else if (side < 0.66) x = x0;
        else if (side < 0.80) x = x1;
        else if (side < 0.90) y = y0;
        else y = y1;
        return [x, y, z];
      };
      const pick = rn();
      let p;
      let role = 0.5;
      if (pick < 0.36) {
        // Outer front bezel
        p = rectPoint(w, h, cy, frontZ);
        p[2] += R2() * 0.005;
        role = 0.0;
      } else if (pick < 0.54) {
        // Crisp inner screen aperture frame (interior left completely empty for HNET)
        p = rectPoint(wIn, hIn, cy, frontZ + 0.02);
        role = 0.0;
      } else if (pick < 0.64) {
        // Rear chassis outer perimeter outline only (no fill behind screen aperture)
        p = rectPoint(w - 0.14, h - 0.14, cy, rearZ);
      } else if (pick < 0.72) {
        // Slim side walls connecting front and rear chassis
        const q = rectPoint(w, h, cy, frontZ);
        p = [q[0], q[1], rearZ + rn() * (frontZ - rearZ)];
      } else if (pick < 0.85) {
        // Stand neck column
        p = boxPoint(-0.34, 0.34, -1.72, -1.09, -0.22, -0.02);
      } else if (pick < 0.985) {
        // Weighted rectangular desk base
        p = boxPoint(-1.18, 1.18, -1.86, -1.72, -0.68, 0.54);
      } else {
        // Minimal bottom-bezel power LED bar
        p = [(rn() - 0.5) * 0.44, -1.01 + R2() * 0.005, frontZ + 0.03];
        role = 0.0;
      }
      return { pos: monPose(p), role };
    };

    // Model 5: Keyboard
    const keyboard = () => {
      const pick = rn();
      let x;
      let z;
      if (pick < 0.88) {
        const q = rn() < 0.14 ? KR[KR.length - 1] : KR[Math.floor(rn() * KR.length)];
        if (rn() < 0.82) {
          const e = Math.floor(rn() * 4);
          const s = rn();
          x = q[0] + (e < 2 ? (s - 0.5) * q[2] : (e === 2 ? -1 : 1) * (q[2] / 2));
          z = q[1] + (e < 2 ? (e === 0 ? -1 : 1) * (q[3] / 2) : (s - 0.5) * q[3]);
        } else {
          x = q[0] + (rn() - 0.5) * q[2];
          z = q[1] + (rn() - 0.5) * q[3];
        }
        const p = keyW(x, rn() < 0.3 ? 0.08 : 0.02, z);
        return [p[0], p[1] + 1.5, p[2]];
      }
      x = (rn() - 0.5) * 5.2;
      z = (rn() - 0.5) * 2.4;
      const p = keyW(x, 0.015, z + 0.1);
      return [p[0], p[1] + 1.5, p[2]];
    };

    const gn = graph(NN, NE, 0.32, 0.09, 0.004);

    // Model 2: Anatomical Brain sampled from mesh
    if (!brainData || !brainData.positions || !brainData.edges) {
      throw new Error('Brain geometry missing.');
    }
    const bp = brainData.positions;
    const be = brainData.edges;
    const nEdges = be.length / 2;
    const edgeCDF = new Float32Array(nEdges);
    let edgeTotal = 0;
    for (let e = 0; e < nEdges; e++) {
      const a = be[2 * e] * 3;
      const b = be[2 * e + 1] * 3;
      const dx = bp[a] - bp[b];
      const dy = bp[a + 1] - bp[b + 1];
      const dz = bp[a + 2] - bp[b + 2];
      edgeTotal += Math.hypot(dx, dy, dz);
      edgeCDF[e] = edgeTotal;
    }
    const brainSample = () => {
      let x;
      let y;
      let z;
      if (rn() < 0.23) {
        const p = Math.floor(rn() * (bp.length / 3)) * 3;
        x = bp[p];
        y = bp[p + 1];
        z = bp[p + 2];
      } else {
        const r = rn() * edgeTotal;
        let lo = 0;
        let hi = nEdges - 1;
        while (lo < hi) {
          const m = (lo + hi) >> 1;
          if (edgeCDF[m] < r) lo = m + 1;
          else hi = m;
        }
        const a = be[lo * 2] * 3;
        const b = be[lo * 2 + 1] * 3;
        const t = rn();
        x = bp[a] + (bp[b] - bp[a]) * t;
        y = bp[a + 1] + (bp[b + 1] - bp[a + 1]) * t;
        z = bp[a + 2] + (bp[b + 2] - bp[a + 2]) * t;
      }
      return [x * 2.5, y * 2.5, z * 2.5];
    };

    for (let i = 0; i < N; i++) {
      sd[i] = rn();
      T[0][i * 3] = nrP[i * 3];
      T[0][i * 3 + 1] = nrP[i * 3 + 1];
      T[0][i * 3 + 2] = nrP[i * 3 + 2];
      em[i] = nrE[i] / 255.0;
      T[1].set(brainSample(), i * 3);
      T[2].set(gn(), i * 3);
      const mon = monitor();
      T[3].set(mon.pos, i * 3);
      monRole[i] = mon.role;
      T[4].set(keyboard(), i * 3);
    }

    // Model 6: Contact handshake cloud (one particle per point of the owner's PLY)
    if (SCN) {
      for (let i = 0; i < N; i++) {
        const j = i < SCN.n ? i : Math.floor(rn() * SCN.n);
        const jitter = i < SCN.n ? 0 : 0.004;
        T[5][i * 3] = SCN.pos[j * 3] + R2() * jitter;
        T[5][i * 3 + 1] = SCN.pos[j * 3 + 1] + R2() * jitter;
        T[5][i * 3 + 2] = SCN.pos[j * 3 + 2] + R2() * jitter;
        fl[i] = SCN.lum[j];
      }
    }

    // Preserve robot's balanced scale and framing
    let minX = 1e9;
    let minY = 1e9;
    let minZ = 1e9;
    let maxX = -1e9;
    let maxY = -1e9;
    let maxZ = -1e9;
    for (let i = 0; i < N; i++) {
      const j = i * 3;
      const x = T[0][j];
      const y = T[0][j + 1];
      const z = T[0][j + 2];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
    const rcx = (minX + maxX) * 0.5;
    const rcy = (minY + maxY) * 0.5;
    const rcz = (minZ + maxZ) * 0.5;
    const robotScale = 1.14;
    const robotOffsetX = -0.1;
    const robotOffsetY = 0.06;
    const robotOffsetZ = 0;
    for (let i = 0; i < N; i++) {
      const j = i * 3;
      T[0][j] = (T[0][j] - rcx) * robotScale + rcx + robotOffsetX;
      T[0][j + 1] = (T[0][j + 1] - rcy) * robotScale + rcy + robotOffsetY;
      T[0][j + 2] = (T[0][j + 2] - rcz) * robotScale + rcz + robotOffsetZ;
    }

    // Exact head pivot & center inside MP local space (matches T[0] transform above)
    const headPivot = new THREE.Vector3(
      (HEAD_META.cx - rcx) * robotScale + rcx + robotOffsetX,
      (HEAD_META.cutY - rcy) * robotScale + rcy + robotOffsetY,
      (HEAD_META.cz - rcz) * robotScale + rcz + robotOffsetZ
    );
    const headCenter = new THREE.Vector3(
      (HEAD_META.cx - rcx) * robotScale + rcx + robotOffsetX,
      (HEAD_META.cy - rcy) * robotScale + rcy + robotOffsetY,
      (HEAD_META.cz - rcz) * robotScale + rcz + robotOffsetZ
    );

    const bodyTx = { rcx, rcy, rcz, robotScale, robotOffsetX, robotOffsetY, robotOffsetZ };
    return { T, sd, em, fl, monRole, nrN, nrPart, headPivot, headCenter, bodyTx };
}
