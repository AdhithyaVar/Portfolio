/* Vector maths and sampling primitives used to draw each project model as particles. */

export const TAU = Math.PI * 2;
export const X = [1, 0, 0];
export const Y = [0, 1, 0];
export const Z = [0, 0, 1];

export const V = {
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

export const basisOf = (d) => {
  const n = V.norm(d);
  const h = Math.abs(n[1]) < 0.9 ? Y : X;
  const u = V.norm(V.cross(n, h));
  return [u, V.cross(n, u)];
};

export const rotX = (p, a) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c];
};
export const rotY = (p, a) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
};
export const rotZ = (p, a) => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]];
};

export const makeKit = (rnd) => {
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

export const page = (K, c, w, h, yaw, weight) => {
  const u = [Math.cos(yaw), 0, -Math.sin(yaw)];
  K.line(K.rectEdge(c, w, h, u, Y), weight);
  [0.18, 0, -0.18].forEach((f, i) => {
    const a = V.add(c, V.add(V.mul(u, -w * 0.3), V.mul(Y, h * f)));
    const b = V.add(c, V.add(V.mul(u, w * (i === 2 ? 0.05 : 0.3)), V.mul(Y, h * f)));
    K.line(K.seg(a, b), weight * 0.55);
  });
};
