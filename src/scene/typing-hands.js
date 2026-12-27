/* Model 5 overlay: articulated monochrome particle hands typing live on the unrotated keyboard. */

import * as THREE from 'three';

export function createTypingHands({ G, MP, IV, dot, rn, R2, cl, lerp }) {
    const kct = Math.cos(0.62);
    const ksn = Math.sin(0.62);
    const SC = 0.86;
    const toMP = (x, y, z, out, idx) => {
      out[idx] = x * SC;
      out[idx + 1] = y * SC - 0.35 + -z * ksn * SC;
      out[idx + 2] = z * kct * SC + 0.55;
    };

    const group = new THREE.Group();
    group.visible = false;
    group.scale.setScalar(MP.scale.x);
    G.add(group);

    // 2 hands x 5 fingers (left pinky..thumb, right thumb..pinky) in keyboard-local coords (x, y, z)
    const WRISTS = [
      [-1.72, 0.34, 2.38],
      [1.72, 0.34, 2.38],
    ];
    const MCPS = [
      [-2.62, 0.52, 1.38], // L pinky
      [-2.10, 0.59, 1.24], // L ring
      [-1.56, 0.62, 1.18], // L middle
      [-1.02, 0.58, 1.26], // L index
      [-0.82, 0.39, 1.72], // L thumb
      [0.82, 0.39, 1.72], // R thumb
      [1.02, 0.58, 1.26], // R index
      [1.56, 0.62, 1.18], // R middle
      [2.10, 0.59, 1.24], // R ring
      [2.62, 0.52, 1.38], // R pinky
    ];
    const HOMES = [
      [-2.52, 0.0], // L pinky
      [-1.96, 0.0], // L ring
      [-1.40, 0.0], // L middle
      [-0.84, 0.0], // L index
      [-0.56, 1.24], // L thumb (space)
      [0.56, 1.24], // R thumb (space)
      [0.84, 0.0], // R index
      [1.40, 0.0], // R middle
      [1.96, 0.0], // R ring
      [2.52, 0.0], // R pinky
    ];

    // Natural touch-typing sequence (exact KR key coordinates, w=0.5 or spacebar w=3.0)
    const SEQ = [
      { f: 3, x: -0.84, z: -0.62 }, // R
      { f: 7, x: 1.40, z: -0.62 }, // I
      { f: 2, x: -1.40, z: -0.62 }, // E
      { f: 6, x: 0.84, z: 0.0 }, // J
      { f: 4, x: -0.56, z: 1.24, sp: 1 }, // SPACE
      { f: 1, x: -1.96, z: 0.0 }, // S
      { f: 8, x: 1.96, z: -0.62 }, // O
      { f: 3, x: -0.28, z: -0.62 }, // T
      { f: 6, x: 0.28, z: 0.0 }, // H
      { f: 0, x: -2.52, z: 0.0 }, // A
      { f: 7, x: 1.12, z: 0.62 }, // M
      { f: 5, x: 0.56, z: 1.24, sp: 1 }, // SPACE
      { f: 2, x: -1.40, z: 0.0 }, // D
      { f: 9, x: 2.52, z: -0.62 }, // P
      { f: 3, x: -0.84, z: 0.0 }, // F
      { f: 6, x: 0.84, z: -0.62 }, // U
      { f: 1, x: -1.96, z: -0.62 }, // W
      { f: 8, x: 1.96, z: 0.0 }, // L
      { f: 3, x: -0.56, z: 0.62 }, // B
      { f: 6, x: 0.28, z: -0.62 }, // Y
      { f: 2, x: -1.68, z: 0.62 }, // X
      { f: 7, x: 1.40, z: 0.0 }, // K
      { f: 4, x: -0.56, z: 1.24, sp: 1 }, // SPACE
      { f: 0, x: -2.52, z: -0.62 }, // Q
      { f: 6, x: 0.56, z: 0.62 }, // N
      { f: 3, x: -1.12, z: 0.62 }, // C
      { f: 8, x: 1.68, z: 0.62 }, // ,
      { f: 1, x: -1.96, z: -1.24 }, // 3
      { f: 7, x: 1.40, z: -1.24 }, // 8
    ];

    // 48 bone segments (2 hands x [5 metacarpals + 4 knuckle-bridge + 5x3 phalanges])
    const SEG_COUNT = 2 * (5 + 4 + 15);
    const bonePos = new Float32Array(SEG_COUNT * 6);
    const boneGeo = new THREE.BufferGeometry();
    boneGeo.setAttribute('position', new THREE.BufferAttribute(bonePos, 3));
    const boneMat = new THREE.LineBasicMaterial({
      color: IV,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const bones = new THREE.LineSegments(boneGeo, boneMat);
    bones.frustumCulled = false;
    group.add(bones);

    // 42 joints + wrists
    const jointPos = new Float32Array((2 + 10 * 3) * 3);
    const jointGeo = new THREE.BufferGeometry();
    jointGeo.setAttribute('position', new THREE.BufferAttribute(jointPos, 3));
    const jointMat = new THREE.PointsMaterial({
      map: dot,
      color: IV,
      size: 0.12,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const joints = new THREE.Points(jointGeo, jointMat);
    joints.frustumCulled = false;
    group.add(joints);

    // 10 glowing fingertips
    const tipPos = new Float32Array(10 * 3);
    const tipGeo = new THREE.BufferGeometry();
    tipGeo.setAttribute('position', new THREE.BufferAttribute(tipPos, 3));
    const tipMat = new THREE.PointsMaterial({
      map: dot,
      color: 0xffffff,
      size: 0.2,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const tips = new THREE.Points(tipGeo, tipMat);
    tips.frustumCulled = false;
    group.add(tips);

    // Subtle skin-contour particle stipple along all 48 bone segments (10 dots per segment)
    const DOTS_PER_SEG = 10;
    const stipplePos = new Float32Array(SEG_COUNT * DOTS_PER_SEG * 3);
    const stippleSeeds = new Float32Array(SEG_COUNT * DOTS_PER_SEG * 4);
    for (let i = 0; i < SEG_COUNT * DOTS_PER_SEG; i++) {
      stippleSeeds[i * 4] = rn();
      stippleSeeds[i * 4 + 1] = R2() * 0.045;
      stippleSeeds[i * 4 + 2] = R2() * 0.045;
      stippleSeeds[i * 4 + 3] = R2() * 0.045;
    }
    const stippleGeo = new THREE.BufferGeometry();
    stippleGeo.setAttribute('position', new THREE.BufferAttribute(stipplePos, 3));
    const stippleMat = new THREE.PointsMaterial({
      map: dot,
      color: IV,
      size: 0.072,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const stipple = new THREE.Points(stippleGeo, stippleMat);
    stipple.frustumCulled = false;
    group.add(stipple);

    // Glowing pressed-key outline frame (4 edges = 8 verts)
    const keyRingPos = new Float32Array(8 * 3);
    const keyRingGeo = new THREE.BufferGeometry();
    keyRingGeo.setAttribute('position', new THREE.BufferAttribute(keyRingPos, 3));
    const keyRingMat = new THREE.LineBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const keyRing = new THREE.LineSegments(keyRingGeo, keyRingMat);
    keyRing.frustumCulled = false;
    group.add(keyRing);

    // Pre-allocated scratch arrays for zero per-frame allocations
    const fState = Array.from({ length: 10 }, (_, i) => ({
      x: HOMES[i][0],
      z: HOMES[i][1],
      press: 0,
    }));
    const handShift = [0, 0];
    const tmpA = [0, 0, 0];
    const tmpB = [0, 0, 0];
    const STEP_DUR = 0.24;

    const writeSeg = (si, ax, ay, az, bx, by, bz) => {
      toMP(ax, ay, az, tmpA, 0);
      toMP(bx, by, bz, tmpB, 0);
      const bi = si * 6;
      bonePos[bi] = tmpA[0];
      bonePos[bi + 1] = tmpA[1];
      bonePos[bi + 2] = tmpA[2];
      bonePos[bi + 3] = tmpB[0];
      bonePos[bi + 4] = tmpB[1];
      bonePos[bi + 5] = tmpB[2];

      const base = si * DOTS_PER_SEG;
      for (let d = 0; d < DOTS_PER_SEG; d++) {
        const s = (base + d) * 4;
        const u = stippleSeeds[s];
        const o = (base + d) * 3;
        stipplePos[o] = tmpA[0] + (tmpB[0] - tmpA[0]) * u + stippleSeeds[s + 1];
        stipplePos[o + 1] = tmpA[1] + (tmpB[1] - tmpA[1]) * u + stippleSeeds[s + 2];
        stipplePos[o + 2] = tmpA[2] + (tmpB[2] - tmpA[2]) * u + stippleSeeds[s + 3];
      }
    };

    const update = (t, alpha, lm = 0) => {
      const visible = alpha > 0.008;
      group.visible = visible;
      if (!visible) return;

      boneMat.opacity = lerp(0.42, 0.95, lm) * alpha;
      jointMat.opacity = lerp(0.72, 1.0, lm) * alpha;
      tipMat.opacity = Math.min(1, lerp(0.96, 1.0, lm) * alpha);
      stippleMat.opacity = lerp(0.36, 0.52, lm) * alpha;

      // Active keystroke timeline (zero motion when reduced-motion holds t === 0)
      const activeIdx = t > 0 ? Math.floor(t / STEP_DUR) % SEQ.length : 0;
      const phase = t > 0 ? (t % STEP_DUR) / STEP_DUR : 0;
      const cur = SEQ[activeIdx];
      const strike = t > 0 ? Math.sin(Math.PI * cl(phase / 0.78, 0, 1)) : 0;
      const strikeEase = strike * strike;

      for (let i = 0; i < 10; i++) {
        const s = fState[i];
        const gx = i === cur.f ? cur.x : HOMES[i][0];
        const gz = i === cur.f ? cur.z : HOMES[i][1];
        const gp = i === cur.f ? strikeEase : 0;
        s.x += (gx - s.x) * (t > 0 ? 0.24 : 1);
        s.z += (gz - s.z) * (t > 0 ? 0.24 : 1);
        s.press += (gp - s.press) * (t > 0 ? 0.45 : 1);
      }

      handShift[0] += ((cur.f < 5 ? (cur.x - HOMES[cur.f][0]) * 0.26 : 0) - handShift[0]) * 0.14;
      handShift[1] += ((cur.f >= 5 ? (cur.x - HOMES[cur.f][0]) * 0.26 : 0) - handShift[1]) * 0.14;

      let si = 0;
      let ji = 0;
      for (let h = 0; h < 2; h++) {
        const wx = WRISTS[h][0] + handShift[h];
        const wy = WRISTS[h][1];
        const wz = WRISTS[h][2];
        toMP(wx, wy, wz, jointPos, ji * 3);
        ji++;

        for (let k = 0; k < 5; k++) {
          const fi = h * 5 + k;
          const mx0 = MCPS[fi][0] + handShift[h];
          const my0 = MCPS[fi][1];
          const mz0 = MCPS[fi][2];
          writeSeg(si++, wx, wy, wz, mx0, my0, mz0);

          if (k < 4) {
            const nxt = h * 5 + k + 1;
            writeSeg(
              si++,
              mx0,
              my0,
              mz0,
              MCPS[nxt][0] + handShift[h],
              MCPS[nxt][1],
              MCPS[nxt][2]
            );
          }

          const s = fState[fi];
          const tx = s.x;
          const tz = s.z;
          const isThumb = fi === 4 || fi === 5;
          const ty = 0.34 - s.press * (isThumb ? 0.24 : 0.28);
          const arch = isThumb ? 0.12 : 0.34 - s.press * 0.10;

          const p1x = mx0 + (tx - mx0) * 0.42;
          const p1y = my0 + (ty - my0) * 0.42 + arch;
          const p1z = mz0 + (tz - mz0) * 0.42;

          const p2x = mx0 + (tx - mx0) * 0.76;
          const p2y = my0 + (ty - my0) * 0.76 + arch * 0.58;
          const p2z = mz0 + (tz - mz0) * 0.76;

          writeSeg(si++, mx0, my0, mz0, p1x, p1y, p1z);
          writeSeg(si++, p1x, p1y, p1z, p2x, p2y, p2z);
          writeSeg(si++, p2x, p2y, p2z, tx, ty, tz);

          toMP(mx0, my0, mz0, jointPos, ji * 3);
          ji++;
          toMP(p1x, p1y, p1z, jointPos, ji * 3);
          ji++;
          toMP(p2x, p2y, p2z, jointPos, ji * 3);
          ji++;
          toMP(tx, ty, tz, tipPos, fi * 3);
        }
      }

      // Highlight the actively struck keycap outline (spacebar is centered at x = 0)
      const kw = cur.sp ? 1.5 : 0.25;
      const kd = 0.25;
      const ky = 0.095;
      const kx = cur.sp ? 0 : cur.x;
      const kz = cur.z;
      const c0 = [kx - kw, ky, kz - kd];
      const c1 = [kx + kw, ky, kz - kd];
      const c2 = [kx + kw, ky, kz + kd];
      const c3 = [kx - kw, ky, kz + kd];
      const corners = [c0, c1, c1, c2, c2, c3, c3, c0];
      for (let c = 0; c < 8; c++) {
        toMP(corners[c][0], corners[c][1], corners[c][2], keyRingPos, c * 3);
      }
      keyRingMat.opacity = strikeEase * lerp(0.95, 1.0, lm) * alpha;

      boneGeo.attributes.position.needsUpdate = true;
      jointGeo.attributes.position.needsUpdate = true;
      tipGeo.attributes.position.needsUpdate = true;
      stippleGeo.attributes.position.needsUpdate = true;
      keyRingGeo.attributes.position.needsUpdate = true;
    };

    return { group, update, boneMat, jointMat, tipMat, stippleMat, keyRingMat };
  };
