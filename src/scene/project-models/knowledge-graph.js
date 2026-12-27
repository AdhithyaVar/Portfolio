/* Domain-specific research assistant: a knowledge-graph constellation. */

import { TAU, X, Y, V, page } from './kit.js';

export const buildKg = (K) => {
  const { rnd, r2 } = K;
  const centres = [
    [-1.7, 0.95, -0.3, 7],
    [1.6, 1.1, 0.35, 6],
    [0.2, -1.65, 0.15, 7],
  ];
  const hub = [0, 0.05, 0.1];
  const nodes = [];
  centres.forEach((cl, ci) => {
    for (let i = 0; i < cl[3]; i++) {
      const a = rnd() * TAU;
      const z = r2();
      const q = Math.sqrt(1 - z * z);
      const rr = 0.4 + 0.5 * rnd();
      nodes.push({
        ci,
        p: [cl[0] + q * Math.cos(a) * rr * 1.25, cl[1] + z * rr, cl[2] + q * Math.sin(a) * rr],
      });
    }
  });
  const dist = (i, j) => V.len(V.sub(nodes[i].p, nodes[j].p));
  const edges = new Set();
  const link = (i, j) => {
    if (i !== j) edges.add(i < j ? `${i}:${j}` : `${j}:${i}`);
  };
  nodes.forEach((n, i) => {
    nodes
      .map((m, j) => j)
      .filter((j) => j !== i && nodes[j].ci === n.ci)
      .sort((a, b) => dist(i, a) - dist(i, b))
      .slice(0, 2)
      .forEach((j) => link(i, j));
  });
  for (let a = 0; a < 3; a++) {
    for (let b = a + 1; b < 3; b++) {
      let best = [0, 0, 1e9];
      nodes.forEach((n, i) => {
        if (n.ci === a) {
          nodes.forEach((m, j) => {
            if (m.ci === b && dist(i, j) < best[2]) best = [i, j, dist(i, j)];
          });
        }
      });
      link(best[0], best[1]);
    }
  }
  K.group('graph', () => {
    edges.forEach((k) => {
      const e = k.split(':').map(Number);
      K.line(K.seg(nodes[e[0]].p, nodes[e[1]].p), 1.0);
    });
    for (let c = 0; c < 3; c++) {
      let bi = -1;
      let bd = 1e9;
      nodes.forEach((n, i) => {
        const d = V.len(V.sub(n.p, hub));
        if (n.ci === c && d < bd) {
          bd = d;
          bi = i;
        }
      });
      K.line(K.seg(hub, nodes[bi].p), 1.2);
    }
  });
  nodes.forEach((n, i) => {
    if (i % 3 === 0) K.group('papers', () => page(K, n.p, 0.34, 0.44, (rnd() - 0.5) * 0.9, 2.2));
    else K.group('graph', () => K.dots(K.sphere(n.p, 0.085), 0.9));
  });
  K.group('hub', () => {
    K.dots(K.sphere(hub, 0.2), 3.2);
    K.line(K.ring(hub, 0.42, X, Y), 1.6);
    K.line(K.ring(hub, 0.62, [0.8, 0, 0.6], [0, 0.9, -0.2]), 1.2);
    K.line(K.ring(hub, 0.82, [0.8, 0, -0.6], [0, 0.3, 0.95]), 0.9);
  });
};
