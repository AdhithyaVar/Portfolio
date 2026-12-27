/* Model 6 detail: delicate breathing spark floating inside the robot/human fingertip gap. */

import * as THREE from 'three';

export function createGapSpark({ G, MP, dot }) {
    const pos = new Float32Array([
      0.11, 0.0502, 0.0251, // center glow
      0.095, 0.018, 0.023, // orbiting micro-spark toward robot fingertip
      0.125, 0.082, 0.027, // orbiting micro-spark toward human fingertip
    ]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      map: dot,
      color: 0xe6f2ff,
      size: 0.22,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.scale.setScalar(MP.scale.x);
    pts.visible = false;
    G.add(pts);
    const update = (t, alpha) => {
      pts.visible = alpha > 0.01;
      if (!pts.visible) return;
      const pulse = 0.72 + 0.28 * Math.sin(t * 2.8);
      mat.opacity = alpha * pulse * 0.92;
      mat.size = 0.19 + 0.05 * pulse;
      const A = geo.attributes.position.array;
      const wob = t > 0 ? Math.sin(t * 2.1) * 0.018 : 0;
      const wob2 = t > 0 ? Math.cos(t * 2.6) * 0.016 : 0;
      A[3] = 0.095 + wob;
      A[4] = 0.018 + wob2;
      A[6] = 0.125 - wob;
      A[7] = 0.082 - wob2;
      geo.attributes.position.needsUpdate = true;
    };
    return { update, mat };
  };
