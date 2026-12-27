/* Multi-agent research assistant: five agents in orbit. */

import { X, Y, Z, V, rotX, rotZ } from './kit.js';

export const buildAgents = (K) => {
  const phi = (1 + Math.sqrt(5)) / 2;
  const R = 0.58;
  const iv = [];
  [-1, 1].forEach((a) =>
    [-phi, phi].forEach((b) => {
      iv.push([0, a, b], [a, b, 0], [b, 0, a]);
    })
  );
  const ico = iv.map((p) => V.mul(V.norm(p), R));
  K.group('manager', () => {
    for (let i = 0; i < ico.length; i++) {
      for (let j = i + 1; j < ico.length; j++) {
        if (V.len(V.sub(ico[i], ico[j])) < R * 1.12) K.line(K.seg(ico[i], ico[j]), 2.6);
      }
    }
    K.dots(K.sphere([0, 0, 0], 0.16), 3.4);
  });
  const orbits = [
    [1.55, 0.35, 0.0, 0.2],
    [1.95, -0.55, 0.45, 2.3],
    [2.3, 0.85, -0.55, 4.3],
    [2.15, -0.15, 1.15, 5.5],
  ];
  const sat = [];
  orbits.forEach((o, i) => {
    const tilt = (p) => rotZ(rotX(p, o[1]), o[2]);
    const u = tilt(X);
    const v = tilt(Z);
    K.line(K.ring([0, 0, 0], o[0], u, v), 0.55);
    const a = o[3];
    const p = V.add(V.mul(u, Math.cos(a) * o[0]), V.mul(v, Math.sin(a) * o[0]));
    sat.push(p);
    K.line(K.seg([0, 0, 0], p), 0.55);
    const s = 0.27;
    K.group(['searcher', 'summarizer', 'critic', 'writer'][i], () => {
      if (i === 0) {
        const t = [
          [1, 1, 1],
          [1, -1, -1],
          [-1, 1, -1],
          [-1, -1, 1],
        ].map((q) => V.add(p, V.mul(q, s * 0.62)));
        for (let m = 0; m < 4; m++) {
          for (let n = m + 1; n < 4; n++) K.line(K.seg(t[m], t[n]), 3.6);
        }
      } else if (i === 1) {
        K.line(K.boxEdges(p, s * 1.15, s * 1.15, s * 1.15), 3.2);
      } else if (i === 2) {
        const t = [
          [1, 0, 0],
          [-1, 0, 0],
          [0, 1, 0],
          [0, -1, 0],
          [0, 0, 1],
          [0, 0, -1],
        ].map((q) => V.add(p, V.mul(q, s * 0.85)));
        for (let m = 0; m < 6; m++) {
          for (let n = m + 1; n < 6; n++) {
            if (V.len(V.sub(t[m], t[n])) < s * 1.3) K.line(K.seg(t[m], t[n]), 3.6);
          }
        }
      } else {
        K.line(K.ring(p, s * 0.8, X, Y), 3.6);
        K.line(K.ring(p, s * 0.8, X, Z), 3.0);
      }
      K.dots(K.sphere(p, s * 0.28), 0.8);
    });
  });
  for (let i = 0; i < 4; i++) {
    K.line(K.bez(sat[i], V.mul(V.add(sat[i], sat[(i + 1) % 4]), 0.62), sat[(i + 1) % 4]), 0.45);
  }
};
