/* Model 3 overlay: live Neural Network lines, nodes, and travelling signal pulses. */

import * as THREE from 'three';
import { clamp, lerp, smoothstep, wrapTurn } from '../utils/device.js';
import { MON_YAW } from './scene-constants.js';

export function createNeuralNetworkOverlay({ G, BG, LM, V, IV, dot, rn, TAU }) {
    const Ls = [4, 6, 6, 3];
    const P = [];
    const E = [];
    const st = [];
    const la = [];
    Ls.forEach((n, l) => {
      st.push(P.length);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + l;
        const r = 0.5 + n * 0.16;
        P.push(V((l - 1.5) * 1.7, Math.sin(a) * r, Math.cos(a) * r));
      }
    });
    Ls.forEach((n, l) => {
      if (l < Ls.length - 1) {
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < Ls[l + 1]; j++) {
            E.push([st[l] + i, st[l + 1] + j]);
            la.push(...P[st[l] + i].toArray(), ...P[st[l + 1] + j].toArray());
          }
        }
      }
    });
    const pa = new Float32Array(P.length * 3);
    P.forEach((p, i) => p.toArray(pa, i * 3));
    const lm = LM(0);
    const pm = new THREE.PointsMaterial({
      map: dot,
      color: IV,
      size: 0.27,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    lm.depthWrite = false;
    lm.blending = THREE.AdditiveBlending;
    const lines = new THREE.LineSegments(BG(la), lm);
    const nodes = new THREE.Points(BG(pa), pm);
    lines.frustumCulled = nodes.frustumCulled = false;
    const group = new THREE.Group();
    group.add(lines, nodes);

    const out = P.map(() => []);
    E.forEach((e, i) => out[e[0]].push(i));
    const SN = 36;
    const spos = new Float32Array(SN * 3);
    const state = [];
    for (let i = 0; i < SN; i++) {
      state.push({ e: Math.floor(rn() * E.length), u: rn(), v: 0.4 + rn() * 0.4 });
    }
    const smat = new THREE.PointsMaterial({
      map: dot,
      color: IV,
      size: 0.14,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const signals = new THREE.Points(BG(spos), smat);
    signals.frustumCulled = false;
    group.add(signals);
    group.scale.setScalar(1.18);
    G.add(group);
    /** Place, fade and animate the overlay for this frame. */
    const update = ({ pose, stage, swirlZ, lightMix, dt }) => {
      const { netAlpha, netScale, netPosX, netPosY, netPosZ, netAlignT, netCharge } = pose;
      const { t: tt, from: j0, to: j1 } = stage;
      const blendPreview = smoothstep(clamp((tt - 0.15) / 0.7, 0, 1));
      const workWeightPreview = (j0 === 2 ? 1 - blendPreview : 0) + (j1 === 2 ? blendPreview : 0);
      group.visible = netAlpha > 0.008;
      group.scale.setScalar(1.18 * netScale);
      group.position.set(netPosX, netPosY, netPosZ);
      lm.opacity = Math.min(
        1,
        (lerp(0.16, 0.24, workWeightPreview) + netCharge * 0.18) *
          netAlpha *
          lerp(1.0, 1.55, lightMix)
      );
      pm.opacity = Math.min(1, 0.98 + netCharge * 0.02) * netAlpha;
      smat.opacity = Math.min(1, 0.95 + netCharge * 0.05) * netAlpha;
      group.rotation.y = MON_YAW + wrapTurn(swirlZ - MON_YAW) * (1 - netAlignT);
      if (netAlpha > 0.01) {
        const a = signals.geometry.attributes.position.array;
        for (let i = 0; i < state.length; i++) {
          const s = state[i];
          s.u += s.v * dt;
          if (s.u >= 1) {
            const next = out[E[s.e][1]];
            s.e = next.length ? next[Math.floor(rn() * next.length)] : Math.floor(rn() * E.length);
            s.u = 0;
          }
          const A0 = P[E[s.e][0]];
          const B0 = P[E[s.e][1]];
          a[i * 3] = A0.x + (B0.x - A0.x) * s.u;
          a[i * 3 + 1] = A0.y + (B0.y - A0.y) * s.u;
          a[i * 3 + 2] = A0.z + (B0.z - A0.z) * s.u;
        }
        signals.geometry.attributes.position.needsUpdate = true;
      }
    };
    return { group, lm, pm, smat, signals, update };
  };
