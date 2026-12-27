/* SignBridge: a hand-landmark skeleton with the frames before it. */

import { V, basisOf } from './kit.js';

export const buildHand = (K) => {
  const L = [
    [0, -2.05, 0],
    [-0.55, -1.45, 0.08],
    [-1.0, -0.85, 0.2],
    [-1.35, -0.3, 0.3],
    [-1.6, 0.18, 0.35],
    [-0.62, -0.05, 0],
    [-0.7, 0.72, 0.05],
    [-0.74, 1.22, 0.08],
    [-0.76, 1.62, 0.1],
    [-0.12, 0.05, 0],
    [-0.12, 0.95, 0.05],
    [-0.12, 1.5, 0.08],
    [-0.12, 1.95, 0.1],
    [0.38, -0.02, 0],
    [0.45, 0.78, 0.05],
    [0.48, 1.28, 0.08],
    [0.5, 1.68, 0.1],
    [0.82, -0.2, 0],
    [0.95, 0.45, 0.05],
    [1.02, 0.85, 0.08],
    [1.07, 1.2, 0.1],
  ];
  const bones = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 4],
    [5, 6],
    [6, 7],
    [7, 8],
    [9, 10],
    [10, 11],
    [11, 12],
    [13, 14],
    [14, 15],
    [15, 16],
    [17, 18],
    [18, 19],
    [19, 20],
    [0, 5],
    [5, 9],
    [9, 13],
    [13, 17],
    [0, 17],
  ];
  const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'];
  const PALM = [
    [0, 5],
    [5, 9],
    [9, 13],
    [13, 17],
    [0, 17],
  ];
  const boneGroup = (b) =>
    PALM.some((q) => q[0] === b[0] && q[1] === b[1]) ? 'palm' : FINGERS[Math.floor((b[1] - 1) / 4)];
  const pointGroup = (i) => (i === 0 ? 'wrist' : FINGERS[Math.floor((i - 1) / 4)]);
  const draw = (shift, scale, w, front) => {
    const G = (name) => (front ? name : 'trail');
    const P = L.map((p) => V.add(V.mul(p, scale), shift));
    bones.forEach((b) =>
      K.group(G(boneGroup(b)), () => {
        K.line(K.seg(P[b[0]], P[b[1]]), 1.5 * w);
        const d = V.sub(P[b[1]], P[b[0]]);
        const bs = basisOf(d);
        const len = V.len(d);
        if (len > 0.5 && !(b[0] === 0 || (b[0] >= 5 && b[0] % 4 === 1 && b[1] === b[0] + 4))) {
          [0.3, 0.7].forEach((t) =>
            K.line(K.ring(V.lerp(P[b[0]], P[b[1]], t), 0.12 * scale, bs[0], bs[1]), 0.55 * w)
          );
        }
      })
    );
    P.forEach((p, i) =>
      K.group(G(pointGroup(i)), () =>
        K.dots(K.sphere(p, i % 4 === 0 && i > 0 ? 0.075 : 0.06), (i === 0 ? 1.8 : 1.3) * w)
      )
    );
    const tri = [
      [0, 5, 9],
      [0, 9, 13],
      [0, 13, 17],
    ];
    tri.forEach((t) =>
      K.group(G('palm'), () => {
        const a = P[t[0]];
        const b = P[t[1]];
        const c = P[t[2]];
        const area = V.len(V.cross(V.sub(b, a), V.sub(c, a))) / 2;
        K.add(
          {
            s: () => {
              let u = K.rnd();
              let v = K.rnd();
              if (u + v > 1) {
                u = 1 - u;
                v = 1 - v;
              }
              return V.add(a, V.add(V.mul(V.sub(b, a), u), V.mul(V.sub(c, a), v)));
            },
          },
          area * 0.5 * w
        );
      })
    );
  };
  draw([0, 0, 0], 1, 1, true);
  draw([0.34, -0.2, -0.55], 0.97, 0.28, false);
  draw([0.68, -0.4, -1.1], 0.94, 0.16, false);
  draw([1.02, -0.6, -1.65], 0.91, 0.09, false);
};
