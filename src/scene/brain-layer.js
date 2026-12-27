/* Model 2 overlay: anatomical Brain cortical fibres, nodes, highlights, anchors, and sparks. */

import * as THREE from 'three';
import { lerp } from '../utils/device.js';

export function createBrainLayer({ brainData, G, BG, dot, lowEnd, rn }) {
    const P = brainData.positions;
    const E = brainData.edges;
    const edgeCount = E.length / 2;
    const group = new THREE.Group();
    group.visible = false;
    G.add(group);

    const eCDF = new Float32Array(edgeCount);
    let total = 0;
    for (let e = 0; e < edgeCount; e++) {
      const a = E[e * 2] * 3;
      const b = E[e * 2 + 1] * 3;
      total += Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
      eCDF[e] = total;
    }
    const randomEdge = () => {
      const d = rn() * total;
      let lo = 0;
      let hi = edgeCount - 1;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (eCDF[m] < d) lo = m + 1;
        else hi = m;
      }
      return lo;
    };

    const count = lowEnd ? 16000 : 45000;
    const fibrePositions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const e = randomEdge();
      const a = E[e * 2] * 3;
      const b = E[e * 2 + 1] * 3;
      const t = rn();
      fibrePositions[i * 3] = P[a] + (P[b] - P[a]) * t;
      fibrePositions[i * 3 + 1] = P[a + 1] + (P[b + 1] - P[a + 1]) * t;
      fibrePositions[i * 3 + 2] = P[a + 2] + (P[b + 2] - P[a + 2]) * t;
    }
    const fm = new THREE.PointsMaterial({
      map: dot,
      color: 0xf8f7f4,
      size: 0.02,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const fibres = new THREE.Points(BG(fibrePositions), fm);
    fibres.frustumCulled = false;
    group.add(fibres);

    const nodeCount = lowEnd ? 1200 : 2400;
    const nodes = new Float32Array(nodeCount * 3);
    for (let i = 0; i < nodeCount; i++) {
      const a = Math.floor(rn() * (P.length / 3)) * 3;
      nodes.set(P.subarray(a, a + 3), i * 3);
    }
    const nm = new THREE.PointsMaterial({
      map: dot,
      color: 0xffffff,
      size: 0.055,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const nodePts = new THREE.Points(BG(nodes), nm);
    nodePts.frustumCulled = false;
    group.add(nodePts);

    const degree = new Uint16Array(P.length / 3);
    for (let e = 0; e < edgeCount; e++) {
      degree[E[e * 2]]++;
      degree[E[e * 2 + 1]]++;
    }
    const regions = [
      [0, 10580, 11],
      [10580, 22589, 29],
      [22589, 22726, 3],
      [22726, 36856, 25],
      [36856, 39396, 11],
    ];
    const accents = [];
    const anchors = [];
    const usedCells = new Set();
    const cellSize = 0.17;
    for (const [start, end, stride] of regions) {
      for (let i = start; i < Math.min(end, degree.length); i += stride) {
        if (degree[i] < 3) continue;
        const x = P[3 * i];
        const y = P[3 * i + 1];
        const z = P[3 * i + 2];
        accents.push(x, y, z);
        if (degree[i] < 4 || (i - start) % 7 !== 0) continue;
        const key = `${Math.floor(x / cellSize)}:${Math.floor(y / cellSize)}:${Math.floor(z / cellSize)}`;
        if (usedCells.has(key) || anchors.length >= 780) continue;
        usedCells.add(key);
        anchors.push(x, y, z);
      }
    }
    const hm = new THREE.PointsMaterial({
      map: dot,
      color: 0xffffff,
      size: 0.083,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const highlight = new THREE.Points(BG(accents), hm);
    highlight.frustumCulled = false;
    group.add(highlight);

    const am = new THREE.PointsMaterial({
      map: dot,
      color: 0xffffff,
      size: 0.135,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const anchorsPts = new THREE.Points(BG(anchors), am);
    anchorsPts.frustumCulled = false;
    group.add(anchorsPts);

    const pulseCount = 44;
    const positions = new Float32Array(pulseCount * 3);
    const geo = BG(positions);
    const sm = new THREE.PointsMaterial({
      map: dot,
      color: 0xffffff,
      size: 0.075,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sparks = new THREE.Points(geo, sm);
    sparks.frustumCulled = false;
    group.add(sparks);

    const paths = Array.from({ length: pulseCount }, () => ({
      edge: randomEdge(),
      u: rn(),
      v: 0.23 + rn() * 0.43,
    }));
    const step = (dt) => {
      const A = geo.attributes.position.array;
      for (let i = 0; i < pulseCount; i++) {
        const p = paths[i];
        p.u += p.v * dt;
        if (p.u >= 1) {
          p.edge = randomEdge();
          p.u = 0;
        }
        const a = E[p.edge * 2] * 3;
        const b = E[p.edge * 2 + 1] * 3;
        A[i * 3] = P[a] + (P[b] - P[a]) * p.u;
        A[i * 3 + 1] = P[a + 1] + (P[b + 1] - P[a + 1]) * p.u;
        A[i * 3 + 2] = P[a + 2] + (P[b + 2] - P[a + 2]) * p.u;
      }
      geo.attributes.position.needsUpdate = true;
    };
    group.scale.setScalar(3);
    /** Place, fade and animate the brain for this frame. */
    const update = (pose, brainAngle, lightMix, dt) => {
      const { isChainStage, brainOpacity, brainLocalScale, brainPosX, brainPosY, brainPosZ } = pose;
      group.visible = isChainStage && brainOpacity > 0.008;
      group.scale.setScalar(3 * brainLocalScale);
      group.position.set(brainPosX, brainPosY, brainPosZ);
      fm.opacity = lerp(0.56, 0.9, lightMix) * brainOpacity;
      nm.opacity = lerp(0.88, 1.0, lightMix) * brainOpacity;
      hm.opacity = brainOpacity;
      am.opacity = brainOpacity;
      sm.opacity = lerp(0.96, 1.0, lightMix) * brainOpacity;
      if (group.visible) step(dt);
      group.rotation.y = brainAngle;
      group.rotation.x = 0;
      group.rotation.z = 0;
    };
    return { group, fm, nm, hm, am, sm, update };
  };
