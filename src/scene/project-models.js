/* Project 3D models: deterministic procedural particle clouds, one distinct model per project. */

const TAU = Math.PI * 2;
const RADIUS = 2.5;
const CAMERA_Z = 17.55;
const POINTER_YAW = 0.15;
const POINTER_TILT = 0.1;
const X = [1, 0, 0];
const Y = [0, 1, 0];
const Z = [0, 0, 1];

const hashSeed = (str) => {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
};

const mulberry32 = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
  cross: (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  norm: (a) => {
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  },
};

const basisOf = (d) => {
  const n = V.norm(d);
  const h = Math.abs(n[1]) < 0.9 ? Y : X;
  const u = V.norm(V.cross(n, h));
  return [u, V.cross(n, u)];
};

const rotX = (p, a) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c];
};
const rotY = (p, a) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
};
const rotZ = (p, a) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
};

const makeKit = (rnd) => {
  const r2 = () => rnd() * 2 - 1;
  const parts = [];

  const seg = (a, b) => ({ m: V.len(V.sub(b, a)), s: () => V.lerp(a, b, rnd()) });
  const merge = (list) => {
    const cum = [];
    let acc = 0;
    list.forEach((p) => {
      acc += p.m;
      cum.push(acc);
    });
    return {
      m: acc,
      s: () => {
        const r = rnd() * acc;
        let i = 0;
        while (i < cum.length - 1 && cum[i] < r) i++;
        return list[i].s();
      },
    };
  };
  const poly = (pts, closed) => {
    const list = [];
    for (let i = 0; i < (closed ? pts.length : pts.length - 1); i++) {
      list.push(seg(pts[i], pts[(i + 1) % pts.length]));
    }
    return merge(list);
  };
  const ring = (c, r, u, v, a0 = 0, a1 = TAU) => ({
    m: r * Math.abs(a1 - a0),
    s: () => {
      const a = a0 + (a1 - a0) * rnd();
      const ca = Math.cos(a) * r;
      const sa = Math.sin(a) * r;
      return [
        c[0] + u[0] * ca + v[0] * sa,
        c[1] + u[1] * ca + v[1] * sa,
        c[2] + u[2] * ca + v[2] * sa,
      ];
    },
  });
  const rectPts = (c, w, h, u, v) =>
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map((q) => V.add(c, V.add(V.mul(u, (q[0] * w) / 2), V.mul(v, (q[1] * h) / 2))));
  const rectEdge = (c, w, h, u, v) => poly(rectPts(c, w, h, u, v), true);
  const rectFill = (c, w, h, u, v) => ({
    m: w * h,
    s: () => V.add(c, V.add(V.mul(u, (r2() * w) / 2), V.mul(v, (r2() * h) / 2))),
  });
  const disc = (c, r, u, v) => ({
    m: Math.PI * r * r,
    s: () => {
      const a = rnd() * TAU;
      const d = r * Math.sqrt(rnd());
      return V.add(c, V.add(V.mul(u, Math.cos(a) * d), V.mul(v, Math.sin(a) * d)));
    },
  });
  const sphere = (c, r) => ({
    m: 4 * Math.PI * r * r,
    s: () => {
      const z = r2();
      const a = rnd() * TAU;
      const q = Math.sqrt(1 - z * z);
      return [c[0] + r * q * Math.cos(a), c[1] + r * z, c[2] + r * q * Math.sin(a)];
    },
  });
  const ball = (c, r) => ({
    m: (4 / 3) * Math.PI * r * r * r,
    s: () => {
      for (;;) {
        const p = [r2(), r2(), r2()];
        if (p[0] * p[0] + p[1] * p[1] + p[2] * p[2] <= 1) {
          return [c[0] + p[0] * r, c[1] + p[1] * r, c[2] + p[2] * r];
        }
      }
    },
  });
  const bez = (p0, p1, p2) => ({
    m: (V.len(V.sub(p1, p0)) + V.len(V.sub(p2, p1)) + V.len(V.sub(p2, p0))) / 2,
    s: () => {
      const t = rnd();
      const a = 1 - t;
      return [
        a * a * p0[0] + 2 * a * t * p1[0] + t * t * p2[0],
        a * a * p0[1] + 2 * a * t * p1[1] + t * t * p2[1],
        a * a * p0[2] + 2 * a * t * p1[2] + t * t * p2[2],
      ];
    },
  });
  const boxEdges = (c, sx, sy, sz) => {
    const h = [sx / 2, sy / 2, sz / 2];
    const P = [];
    for (let i = 0; i < 8; i++) {
      P.push([
        c[0] + (i & 1 ? h[0] : -h[0]),
        c[1] + (i & 2 ? h[1] : -h[1]),
        c[2] + (i & 4 ? h[2] : -h[2]),
      ]);
    }
    const E = [
      [0, 1],
      [2, 3],
      [4, 5],
      [6, 7],
      [0, 2],
      [1, 3],
      [4, 6],
      [5, 7],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ];
    return merge(E.map((e) => seg(P[e[0]], P[e[1]])));
  };
  const boxFaces = (c, sx, sy, sz) =>
    merge([
      rectFill(V.add(c, [0, 0, sz / 2]), sx, sy, X, Y),
      rectFill(V.add(c, [0, 0, -sz / 2]), sx, sy, X, Y),
      rectFill(V.add(c, [sx / 2, 0, 0]), sz, sy, Z, Y),
      rectFill(V.add(c, [-sx / 2, 0, 0]), sz, sy, Z, Y),
      rectFill(V.add(c, [0, sy / 2, 0]), sx, sz, X, Z),
      rectFill(V.add(c, [0, -sy / 2, 0]), sx, sz, X, Z),
    ]);
  const latlon = (c, r, nLat, nLon) => {
    const list = [];
    for (let i = 1; i <= nLat; i++) {
      const th = (Math.PI * i) / (nLat + 1);
      list.push(ring(V.add(c, [0, r * Math.cos(th), 0]), r * Math.sin(th), X, Z));
    }
    for (let j = 0; j < nLon; j++) {
      const ph = (Math.PI * j) / nLon;
      list.push(ring(c, r, [Math.cos(ph), 0, Math.sin(ph)], Y));
    }
    return merge(list);
  };
  const pick = (pts) => ({ m: pts.length, s: () => pts[Math.floor(rnd() * pts.length)] });
  const xf = (prim, f) => ({ m: prim.m, s: () => f(prim.s()) });

  const groupIds = [];
  let current = 0;
  const group = (id, fn) => {
    let n = groupIds.indexOf(id) + 1;
    if (!n) n = groupIds.push(id);
    const outer = current;
    current = n;
    fn();
    current = outer;
  };

  const add = (prim, weight) => {
    if (weight > 0) parts.push({ w: weight, s: prim.s, g: current });
  };
  const line = (prim, density = 1) => add(prim, prim.m * density);
  const area = (prim, density = 0.15) => add(prim, prim.m * density);
  const dots = (prim, weight) => add(prim, weight);

  return {
    rnd,
    r2,
    parts,
    V,
    TAU,
    X,
    Y,
    Z,
    basisOf,
    rotX,
    rotY,
    rotZ,
    seg,
    merge,
    poly,
    ring,
    rectPts,
    rectEdge,
    rectFill,
    disc,
    sphere,
    ball,
    bez,
    boxEdges,
    boxFaces,
    latlon,
    pick,
    xf,
    add,
    line,
    area,
    dots,
    group,
    groupIds,
  };
};

const page = (K, c, w, h, yaw, weight) => {
  const u = [Math.cos(yaw), 0, -Math.sin(yaw)];
  K.line(K.rectEdge(c, w, h, u, Y), weight);
  [0.18, 0, -0.18].forEach((f, i) => {
    const a = V.add(c, V.add(V.mul(u, -w * 0.3), V.mul(Y, h * f)));
    const b = V.add(c, V.add(V.mul(u, w * (i === 2 ? 0.05 : 0.3)), V.mul(Y, h * f)));
    K.line(K.seg(a, b), weight * 0.55);
  });
};

const buildKg = (K) => {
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

const buildAgents = (K) => {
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

const buildHand = (K) => {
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

const REGISTRY = {
  kg: {
    name: 'Knowledge-graph constellation',
    pose: [0.1, 0.3],
    sway: 0.6,
    build: buildKg,
    labels: {
      papers: ['PDF papers', 'uploaded by the user'],
      graph: ['Knowledge graph', 'NetworkX + PyVis'],
      hub: ['Hybrid retrieval', 'ChromaDB + BM25, merged by Reciprocal Rank Fusion'],
    },
  },
  agents: {
    name: 'Five-agent orbit',
    pose: [0.35, 0.0],
    sway: 0.75,
    build: buildAgents,
    labels: {
      manager: ['Manager', 'LLaMA-3.3-70B · plans 3 queries'],
      searcher: ['Searcher', 'Semantic Scholar × 3 · rerank'],
      summarizer: ['Summarizer', 'LLaMA-3.1-8B · 3 at a time'],
      critic: ['Critic', 'LLaMA-3.3-70B · gaps, trends'],
      writer: ['Writer', 'LLaMA-3.3-70B · review + citations'],
    },
  },
  hand: {
    name: 'Hand-landmark skeleton',
    pose: [0.0, -0.22],
    sway: 0.55,
    build: buildHand,
    back: ['trail'],
    labels: {
      thumb: ['Thumb', 'landmarks 1–4'],
      index: ['Index finger', 'landmarks 5–8'],
      middle: ['Middle finger', 'landmarks 9–12'],
      ring: ['Ring finger', 'landmarks 13–16'],
      pinky: ['Pinky', 'landmarks 17–20'],
      palm: ['Palm', 'knuckle landmarks 5, 9, 13, 17'],
      wrist: ['Wrist', 'landmark 0 · the others are measured from it'],
      trail: ['Earlier frames', 'the 30-frame window the classifier reads'],
    },
  },
};

const swayExtent = (pts, N, yawMax, tiltMax) => {
  let ext = 0;
  const yaws = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((f) => f * yawMax);
  const tilts = [-tiltMax, 0, tiltMax];
  for (let yi = 0; yi < yaws.length; yi++) {
    const cy = Math.cos(yaws[yi]);
    const sy = Math.sin(yaws[yi]);
    for (let ti = 0; ti < tilts.length; ti++) {
      const ct = Math.cos(tilts[ti]);
      const st = Math.sin(tilts[ti]);
      for (let i = 0; i < N; i++) {
        const o = i * 3;
        const x = pts[o];
        const y = pts[o + 1];
        const z = pts[o + 2];
        const x1 = x * cy + z * sy;
        const z1 = -x * sy + z * cy;
        const y2 = y * ct - z1 * st;
        const z2 = y * st + z1 * ct;
        const f = CAMERA_Z / (CAMERA_Z - z2);
        const ax = Math.abs(x1 * f);
        const ay = Math.abs(y2 * f);
        if (ax > ext) ext = ax;
        if (ay > ext) ext = ay;
      }
    }
  }
  return ext;
};

const buildModel = (id, N) => {
  const def = REGISTRY[id];
  if (!def) throw new Error(`Unknown project model: ${id}`);
  const rnd = mulberry32(hashSeed(id));
  const K = makeKit(rnd);
  def.build(K);
  const total = K.parts.reduce((s, p) => s + p.w, 0);
  const out = new Float32Array(N * 3);
  const grp = new Uint8Array(N);
  let written = 0;
  let carry = 0;
  K.parts.forEach((part, pi) => {
    const exact = (N * part.w) / total + carry;
    let n = pi === K.parts.length - 1 ? N - written : Math.round(exact);
    n = Math.max(0, Math.min(n, N - written));
    carry = exact - n;
    for (let i = 0; i < n; i++) {
      let p = part.s();
      p = rotX(rotY(p, def.pose[1]), def.pose[0]);
      const o = (written + i) * 3;
      out[o] = p[0];
      out[o + 1] = p[1];
      out[o + 2] = p[2];
      grp[written + i] = part.g;
    }
    written += n;
  });
  for (let i = written; i < N; i++) {
    const o = i * 3;
    const q = ((i * 7919) % Math.max(1, written)) * 3;
    out[o] = out[q];
    out[o + 1] = out[q + 1];
    out[o + 2] = out[q + 2];
    grp[i] = grp[q / 3];
  }
  let minX = 1e9;
  let minY = 1e9;
  let minZ = 1e9;
  let maxX = -1e9;
  let maxY = -1e9;
  let maxZ = -1e9;
  for (let i = 0; i < N; i++) {
    const o = i * 3;
    if (out[o] < minX) minX = out[o];
    if (out[o] > maxX) maxX = out[o];
    if (out[o + 1] < minY) minY = out[o + 1];
    if (out[o + 1] > maxY) maxY = out[o + 1];
    if (out[o + 2] < minZ) minZ = out[o + 2];
    if (out[o + 2] > maxZ) maxZ = out[o + 2];
  }
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const cz = (minZ + maxZ) / 2;
  for (let i = 0; i < N; i++) {
    const o = i * 3;
    out[o] -= cx;
    out[o + 1] -= cy;
    out[o + 2] -= cz;
  }
  const yawMax = def.sway + POINTER_YAW;
  let k = 1;
  for (let pass = 0; pass < 2; pass++) {
    const ext = swayExtent(out, N, yawMax, POINTER_TILT);
    k *= RADIUS / Math.max(ext, 1e-6);
    for (let i = 0; i < N * 3; i++) out[i] *= RADIUS / Math.max(ext, 1e-6);
  }
  const J = 0.012 * k;
  for (let i = 0; i < N * 3; i++) out[i] += (rnd() * 2 - 1) * J;
  for (let i = N - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const a = i * 3;
    const b = j * 3;
    for (let c = 0; c < 3; c++) {
      const t = out[a + c];
      out[a + c] = out[b + c];
      out[b + c] = t;
    }
    const tg = grp[i];
    grp[i] = grp[j];
    grp[j] = tg;
  }
  return {
    points: out,
    groups: grp,
    ids: K.groupIds.slice(),
    labels: def.labels || {},
    back: def.back || [],
  };
};

const ProjectModels = {
  RADIUS,
  POINTER_YAW,
  POINTER_TILT,
  ids: Object.keys(REGISTRY),
  has: (id) => Object.prototype.hasOwnProperty.call(REGISTRY, id),
  meta: (id) => ({ name: REGISTRY[id].name, sway: REGISTRY[id].sway }),
  build: (id, N) => buildModel(id, N).points,
  buildModel,
};

export default ProjectModels;
