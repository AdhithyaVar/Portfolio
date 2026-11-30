/* Project 3D models: procedural particle clouds, one distinct model per project slide.
 *
 * Every builder returns a Float32Array(N * 3) of points that is centred on the origin and scaled so
 * its widest screen extent (x or y) is RADIUS. The shapes are drawn from simple primitives (segments,
 * rings, boxes, spheres, Bezier arcs), so nothing here depends on geometry-data.js and no mesh file is
 * needed. A seeded random generator makes every model identical on each load.
 *
 * To add a model: write a builder function below, register it in REGISTRY, then set model="<id>" on the
 * project in src/build/projects_data.py (index/work.html is generated from that file by the build).
 *
 * Part names: a builder may wrap what it draws in K.group('<part id>', () => { ... }). REGISTRY[id].labels then
 * gives each part id a [name, note] pair, which project-page.js shows when the pointer touches or comes close to
 * that part. Grouping changes nothing that is drawn, nor the order it is drawn in, and a part that has no entry in
 * labels is simply not named. REGISTRY[id].back lists parts that sit behind the others (the faint earlier hands of the
 * hand model): project-page.js finds them only where they are clearly nearer than any other part. The names and notes
 * repeat what the project's own page says; the finger names and landmark numbers are MediaPipe's standard hand numbering.
 */
(function (root) {
  'use strict';

  const TAU = Math.PI * 2;
  const RADIUS = 2.5;          // every model fits a RADIUS x RADIUS screen box (world units at z = 0)
  const CAMERA_Z = 17.55;      // same camera distance as app.js (DZ)
  const POINTER_YAW = 0.15;    // extra yaw the pointer may add
  const POINTER_TILT = 0.1;    // extra tilt the pointer may add
  const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];

  const hashSeed = str => {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return h >>> 0;
  };
  const mulberry32 = seed => () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const V = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    len: a => Math.hypot(a[0], a[1], a[2]),
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  };
  // Two unit vectors perpendicular to direction d (a frame for rings drawn around a bone or axis).
  const basisOf = d => {
    const n = V.norm(d), h = Math.abs(n[1]) < 0.9 ? Y : X;
    const u = V.norm(V.cross(n, h));
    return [u, V.cross(n, u)];
  };
  const rotX = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c]; };
  const rotY = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c]; };
  const rotZ = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c, p[2]]; };

  /* The drawing kit. A "primitive" is { m, s }: m is its size (length or area), s() returns one random
     point on it. line(prim, density) and area(prim, density) turn a primitive into a weighted part;
     dots(prim, weight) gives a fixed particle weight to a small thing such as a node. */
  const makeKit = rnd => {
    const r2 = () => rnd() * 2 - 1;
    const parts = [];

    const seg = (a, b) => ({ m: V.len(V.sub(b, a)), s: () => V.lerp(a, b, rnd()) });
    const merge = list => {
      const cum = []; let acc = 0;
      list.forEach(p => { acc += p.m; cum.push(acc); });
      return {
        m: acc,
        s: () => {
          const r = rnd() * acc;
          let i = 0;
          while (i < cum.length - 1 && cum[i] < r) i++;
          return list[i].s();
        }
      };
    };
    const poly = (pts, closed) => {
      const list = [];
      for (let i = 0; i < (closed ? pts.length : pts.length - 1); i++) list.push(seg(pts[i], pts[(i + 1) % pts.length]));
      return merge(list);
    };
    const ring = (c, r, u, v, a0 = 0, a1 = TAU) => ({
      m: r * Math.abs(a1 - a0),
      s: () => {
        const a = a0 + (a1 - a0) * rnd(), ca = Math.cos(a) * r, sa = Math.sin(a) * r;
        return [c[0] + u[0] * ca + v[0] * sa, c[1] + u[1] * ca + v[1] * sa, c[2] + u[2] * ca + v[2] * sa];
      }
    });
    const rectPts = (c, w, h, u, v) => [[-1, -1], [1, -1], [1, 1], [-1, 1]]
      .map(q => V.add(c, V.add(V.mul(u, q[0] * w / 2), V.mul(v, q[1] * h / 2))));
    const rectEdge = (c, w, h, u, v) => poly(rectPts(c, w, h, u, v), true);
    const rectFill = (c, w, h, u, v) => ({
      m: w * h,
      s: () => V.add(c, V.add(V.mul(u, r2() * w / 2), V.mul(v, r2() * h / 2)))
    });
    const disc = (c, r, u, v) => ({
      m: Math.PI * r * r,
      s: () => { const a = rnd() * TAU, d = r * Math.sqrt(rnd()); return V.add(c, V.add(V.mul(u, Math.cos(a) * d), V.mul(v, Math.sin(a) * d))); }
    });
    const sphere = (c, r) => ({
      m: 4 * Math.PI * r * r,
      s: () => { const z = r2(), a = rnd() * TAU, q = Math.sqrt(1 - z * z); return [c[0] + r * q * Math.cos(a), c[1] + r * z, c[2] + r * q * Math.sin(a)]; }
    });
    const ball = (c, r) => ({
      m: 4 / 3 * Math.PI * r * r * r,
      s: () => {
        for (;;) {
          const p = [r2(), r2(), r2()];
          if (p[0] * p[0] + p[1] * p[1] + p[2] * p[2] <= 1) return [c[0] + p[0] * r, c[1] + p[1] * r, c[2] + p[2] * r];
        }
      }
    });
    const bez = (p0, p1, p2) => ({
      m: (V.len(V.sub(p1, p0)) + V.len(V.sub(p2, p1)) + V.len(V.sub(p2, p0))) / 2,
      s: () => {
        const t = rnd(), a = 1 - t;
        return [a * a * p0[0] + 2 * a * t * p1[0] + t * t * p2[0], a * a * p0[1] + 2 * a * t * p1[1] + t * t * p2[1], a * a * p0[2] + 2 * a * t * p1[2] + t * t * p2[2]];
      }
    });
    const boxEdges = (c, sx, sy, sz) => {
      const h = [sx / 2, sy / 2, sz / 2], P = [];
      for (let i = 0; i < 8; i++) P.push([c[0] + (i & 1 ? h[0] : -h[0]), c[1] + (i & 2 ? h[1] : -h[1]), c[2] + (i & 4 ? h[2] : -h[2])]);
      const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
      return merge(E.map(e => seg(P[e[0]], P[e[1]])));
    };
    const boxFaces = (c, sx, sy, sz) => merge([
      rectFill(V.add(c, [0, 0, sz / 2]), sx, sy, X, Y), rectFill(V.add(c, [0, 0, -sz / 2]), sx, sy, X, Y),
      rectFill(V.add(c, [sx / 2, 0, 0]), sz, sy, Z, Y), rectFill(V.add(c, [-sx / 2, 0, 0]), sz, sy, Z, Y),
      rectFill(V.add(c, [0, sy / 2, 0]), sx, sz, X, Z), rectFill(V.add(c, [0, -sy / 2, 0]), sx, sz, X, Z)
    ]);
    const latlon = (c, r, nLat, nLon) => {
      const list = [];
      for (let i = 1; i <= nLat; i++) { const th = Math.PI * i / (nLat + 1); list.push(ring(V.add(c, [0, r * Math.cos(th), 0]), r * Math.sin(th), X, Z)); }
      for (let j = 0; j < nLon; j++) { const ph = Math.PI * j / nLon; list.push(ring(c, r, [Math.cos(ph), 0, Math.sin(ph)], Y)); }
      return merge(list);
    };
    // Points picked from a fixed list of positions (dotted lanes, scattered noise).
    const pick = pts => ({ m: pts.length, s: () => pts[Math.floor(rnd() * pts.length)] });
    const xf = (prim, f) => ({ m: prim.m, s: () => f(prim.s()) });

    // Part groups: whatever is added inside group(id, fn) belongs to the named part `id`. Every particle later
    // remembers its group number (1 = the first id used), which is how a part is found again on screen.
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

    const add = (prim, weight) => { if (weight > 0) parts.push({ w: weight, s: prim.s, g: current }); };
    const line = (prim, density = 1) => add(prim, prim.m * density);
    const area = (prim, density = 0.15) => add(prim, prim.m * density);
    const dots = (prim, weight) => add(prim, weight);

    return { rnd, r2, parts, V, TAU, X, Y, Z, basisOf, rotX, rotY, rotZ, seg, merge, poly, ring, rectPts, rectEdge, rectFill, disc, sphere, ball, bez, boxEdges, boxFaces, latlon, pick, xf, add, line, area, dots, group, groupIds };
  };

  /* A page (document) icon facing the camera, turned by yaw. */
  const page = (K, c, w, h, yaw, weight) => {
    const u = [Math.cos(yaw), 0, -Math.sin(yaw)];
    K.line(K.rectEdge(c, w, h, u, Y), weight);
    [0.18, 0, -0.18].forEach((f, i) => {
      const a = V.add(c, V.add(V.mul(u, -w * 0.3), V.mul(Y, h * f))), b = V.add(c, V.add(V.mul(u, w * (i === 2 ? 0.05 : 0.3)), V.mul(Y, h * f)));
      K.line(K.seg(a, b), weight * 0.55);
    });
  };

  /* ---------------------------------------------------------------------------------------------
     1. kg: knowledge graph. Three clusters of linked paper cards joined to a central query hub.
        Clusters, not layers, so it does not read as the neural network model used for Skills. */
  const buildKg = K => {
    const { rnd, r2 } = K;
    const centres = [[-1.7, 0.95, -0.3, 7], [1.6, 1.1, 0.35, 6], [0.2, -1.65, 0.15, 7]];
    const hub = [0, 0.05, 0.1];
    const nodes = [];
    centres.forEach((cl, ci) => {
      for (let i = 0; i < cl[3]; i++) {
        const a = rnd() * TAU, z = r2(), q = Math.sqrt(1 - z * z), rr = 0.4 + 0.5 * rnd();
        nodes.push({ ci, p: [cl[0] + q * Math.cos(a) * rr * 1.25, cl[1] + z * rr, cl[2] + q * Math.sin(a) * rr] });
      }
    });
    const dist = (i, j) => V.len(V.sub(nodes[i].p, nodes[j].p));
    const edges = new Set();
    const link = (i, j) => { if (i !== j) edges.add(i < j ? i + ':' + j : j + ':' + i); };
    nodes.forEach((n, i) => {
      nodes.map((m, j) => j).filter(j => j !== i && nodes[j].ci === n.ci).sort((a, b) => dist(i, a) - dist(i, b)).slice(0, 2).forEach(j => link(i, j));
    });
    for (let a = 0; a < 3; a++) {
      for (let b = a + 1; b < 3; b++) {
        let best = [0, 0, 1e9];
        nodes.forEach((n, i) => { if (n.ci === a) nodes.forEach((m, j) => { if (m.ci === b && dist(i, j) < best[2]) best = [i, j, dist(i, j)]; }); });
        link(best[0], best[1]);
      }
    }
    // Named parts: papers (the page cards), graph (the dots and every link) and hub (the ringed core).
    K.group('graph', () => {
      edges.forEach(k => { const e = k.split(':').map(Number); K.line(K.seg(nodes[e[0]].p, nodes[e[1]].p), 1.0); });
      for (let c = 0; c < 3; c++) {
        let bi = -1, bd = 1e9;
        nodes.forEach((n, i) => { const d = V.len(V.sub(n.p, hub)); if (n.ci === c && d < bd) { bd = d; bi = i; } });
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

  /* 2. agents: Manager core (icosahedron) with a four-stage agent cycle on tilted orbits. */
  const buildAgents = K => {
    const { rnd } = K;
    const phi = (1 + Math.sqrt(5)) / 2, R = 0.58;
    const iv = [];
    [-1, 1].forEach(a => [-phi, phi].forEach(b => { iv.push([0, a, b], [a, b, 0], [b, 0, a]); }));
    const ico = iv.map(p => V.mul(V.norm(p), R));
    // Named parts: the Manager core and the four agents on the orbits. Orbit rings, spokes and arcs are not named.
    K.group('manager', () => {
      for (let i = 0; i < ico.length; i++) for (let j = i + 1; j < ico.length; j++) if (V.len(V.sub(ico[i], ico[j])) < R * 1.12) K.line(K.seg(ico[i], ico[j]), 2.6);
      K.dots(K.sphere([0, 0, 0], 0.16), 3.4);
    });
    const orbits = [[1.55, 0.35, 0.0, 0.2], [1.95, -0.55, 0.45, 2.3], [2.3, 0.85, -0.55, 4.3], [2.15, -0.15, 1.15, 5.5]];
    const sat = [];
    orbits.forEach((o, i) => {
      const tilt = p => rotZ(rotX(p, o[1]), o[2]);
      const u = tilt(X), v = tilt(Z);
      K.line(K.ring([0, 0, 0], o[0], u, v), 0.55);
      const a = o[3], p = V.add(V.mul(u, Math.cos(a) * o[0]), V.mul(v, Math.sin(a) * o[0]));
      sat.push(p);
      K.line(K.seg([0, 0, 0], p), 0.55);
      const s = 0.27;
      K.group(['searcher', 'summarizer', 'critic', 'writer'][i], () => {
        if (i === 0) { // tetrahedron: Searcher
          const t = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(q => V.add(p, V.mul(q, s * 0.62)));
          for (let m = 0; m < 4; m++) for (let n = m + 1; n < 4; n++) K.line(K.seg(t[m], t[n]), 3.6);
        } else if (i === 1) { // cube: Summarizer
          K.line(K.boxEdges(p, s * 1.15, s * 1.15, s * 1.15), 3.2);
        } else if (i === 2) { // octahedron: Critic
          const t = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].map(q => V.add(p, V.mul(q, s * 0.85)));
          for (let m = 0; m < 6; m++) for (let n = m + 1; n < 6; n++) if (V.len(V.sub(t[m], t[n])) < s * 1.3) K.line(K.seg(t[m], t[n]), 3.6);
        } else { // ring: Writer
          K.line(K.ring(p, s * 0.8, X, Y), 3.6);
          K.line(K.ring(p, s * 0.8, X, Z), 3.0);
        }
        K.dots(K.sphere(p, s * 0.28), 0.8);
      });
    });
    for (let i = 0; i < 4; i++) K.line(K.bez(sat[i], V.mul(V.add(sat[i], sat[(i + 1) % 4]), 0.62), sat[(i + 1) % 4]), 0.45);
    void rnd;
  };

  /* 3. hand: 21 hand landmarks as MediaPipe draws them, with faint earlier frames behind it
        (the 30-frame window the classifier reads). */
  const buildHand = K => {
    const L = [
      [0, -2.05, 0],
      [-0.55, -1.45, 0.08], [-1.0, -0.85, 0.2], [-1.35, -0.3, 0.3], [-1.6, 0.18, 0.35],
      [-0.62, -0.05, 0], [-0.7, 0.72, 0.05], [-0.74, 1.22, 0.08], [-0.76, 1.62, 0.1],
      [-0.12, 0.05, 0], [-0.12, 0.95, 0.05], [-0.12, 1.5, 0.08], [-0.12, 1.95, 0.1],
      [0.38, -0.02, 0], [0.45, 0.78, 0.05], [0.48, 1.28, 0.08], [0.5, 1.68, 0.1],
      [0.82, -0.2, 0], [0.95, 0.45, 0.05], [1.02, 0.85, 0.08], [1.07, 1.2, 0.1]
    ];
    const bones = [[0, 1], [1, 2], [2, 3], [3, 4], [5, 6], [6, 7], [7, 8], [9, 10], [10, 11], [11, 12], [13, 14], [14, 15], [15, 16], [17, 18], [18, 19], [19, 20], [0, 5], [5, 9], [9, 13], [13, 17], [0, 17]];
    // Named parts: a finger each (landmarks 1-4 thumb, 5-8 index, 9-12 middle, 13-16 ring, 17-20 pinky), the wrist
    // (landmark 0) and the palm on the front hand; the three faint copies behind it are one part, "trail".
    const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'];
    const PALM = [[0, 5], [5, 9], [9, 13], [13, 17], [0, 17]];
    const boneGroup = b => PALM.some(q => q[0] === b[0] && q[1] === b[1]) ? 'palm' : FINGERS[Math.floor((b[1] - 1) / 4)];
    const pointGroup = i => i === 0 ? 'wrist' : FINGERS[Math.floor((i - 1) / 4)];
    const draw = (shift, scale, w, front) => {
      const G = name => front ? name : 'trail';
      const P = L.map(p => V.add(V.mul(p, scale), shift));
      bones.forEach(b => K.group(G(boneGroup(b)), () => {
        K.line(K.seg(P[b[0]], P[b[1]]), 1.5 * w);
        const d = V.sub(P[b[1]], P[b[0]]), bs = basisOf(d), len = V.len(d);
        if (len > 0.5 && !(b[0] === 0 || (b[0] >= 5 && b[0] % 4 === 1 && b[1] === b[0] + 4))) {
          [0.3, 0.7].forEach(t => K.line(K.ring(V.lerp(P[b[0]], P[b[1]], t), 0.12 * scale, bs[0], bs[1]), 0.55 * w));
        }
      }));
      P.forEach((p, i) => K.group(G(pointGroup(i)), () => K.dots(K.sphere(p, i % 4 === 0 && i > 0 ? 0.075 : 0.06), (i === 0 ? 1.8 : 1.3) * w)));
      K.area(K.xf(K.merge([K.rectFill([0, 0, 0], 1, 1, X, Y)]), () => [0, 0, 0]), 0);
      // palm surface: fan of triangles wrist -> knuckles
      const tri = [[0, 5, 9], [0, 9, 13], [0, 13, 17]];
      tri.forEach(t => K.group(G('palm'), () => {
        const a = P[t[0]], b = P[t[1]], c = P[t[2]], area = V.len(V.cross(V.sub(b, a), V.sub(c, a))) / 2;
        K.add({ s: () => { let u = K.rnd(), v = K.rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } return V.add(a, V.add(V.mul(V.sub(b, a), u), V.mul(V.sub(c, a), v))); } }, area * 0.5 * w);
      }));
    };
    draw([0, 0, 0], 1, 1, true);
    draw([0.34, -0.2, -0.55], 0.97, 0.28, false);
    draw([0.68, -0.4, -1.1], 0.94, 0.16, false);
    draw([1.02, -0.6, -1.65], 0.91, 0.09, false);
  };

  /* 4. shield: shield outline with a technique-matrix grid inside (threat intelligence -> ATT&CK). */
  const buildShield = K => {
    const { rnd } = K;
    const half = [];
    const P0 = [1.55, 0.35], C = [1.45, -1.55], P2 = [0, -2.4];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14, a = 1 - t;
      half.push([a * a * P0[0] + 2 * a * t * C[0] + t * t * P2[0], a * a * P0[1] + 2 * a * t * C[1] + t * t * P2[1]]);
    }
    const outline = [[-1.55, 2.05], [1.55, 2.05]].concat(half, half.slice(0, -1).reverse().map(p => [-p[0], p[1]]));
    const at = (c, z) => [c[0], c[1], z];
    const front = outline.map(p => at(p, 0.17)), back = outline.map(p => at(p, -0.17));
    K.line(K.poly(front, true), 1.5);
    K.line(K.poly(back, true), 0.8);
    outline.forEach((p, i) => { if (i % 2 === 0) K.line(K.seg(front[i], back[i]), 0.9); });
    const inset = outline.map(p => [p[0] * 0.84, (p[1] - 0.1) * 0.84 + 0.1]);
    K.line(K.poly(inset.map(p => at(p, 0.17)), true), 0.9);
    const inside = (x, y) => {
      let c = false;
      for (let i = 0, j = inset.length - 1; i < inset.length; j = i++) {
        const a = inset[i], b = inset[j];
        if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
      }
      return c;
    };
    const cw = 0.36, ch = 0.3, cells = [];
    for (let col = -3; col <= 3; col++) for (let row = 0; row < 7; row++) {
      const cx = col * cw, cy = 1.5 - row * ch, hw = cw * 0.4, hh = ch * 0.38;
      if ([[-1, -1], [1, -1], [1, 1], [-1, 1]].every(q => inside(cx + q[0] * hw, cy + q[1] * hh))) cells.push([cx, cy, hw * 2, hh * 2]);
    }
    const lit = new Set();
    while (lit.size < Math.min(8, cells.length >> 2)) lit.add(Math.floor(rnd() * cells.length));
    cells.forEach((c, i) => {
      K.line(K.rectEdge([c[0], c[1], 0.17], c[2], c[3], X, Y), 1.1);
      if (lit.has(i)) K.area(K.rectFill([c[0], c[1], 0.17], c[2], c[3], X, Y), 7);
    });
    // Ranked results: five bars of falling length (the five techniques the retriever returns).
    [1.4, 1.2, 1.0, 0.82, 0.62].forEach((w, i) => {
      const y = -0.6 - i * 0.26, hh = 0.085;
      let ww = w;
      while (ww > 0.2 && !([[-1, -1], [1, -1], [1, 1], [-1, 1]].every(q => inside(q[0] * ww / 2, y + q[1] * hh)))) ww -= 0.05;
      K.line(K.rectEdge([0, y, 0.17], ww, hh * 2, X, Y), 1.1);
      K.area(K.rectFill([0, y, 0.17], ww, hh * 2, X, Y), 2.6 - i * 0.3);
    });
  };

  /* 5. chip: a CPU package with a stopwatch dial over the die and a token stream below. */
  const buildChip = K => {
    const zc = -0.15;
    K.line(K.rectEdge([0, 0, zc], 2.9, 2.9, X, Y), 1.5);
    K.line(K.rectEdge([0, 0, zc - 0.25], 2.9, 2.9, X, Y), 0.8);
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(q => K.line(K.seg([q[0] * 1.45, q[1] * 1.45, zc], [q[0] * 1.45, q[1] * 1.45, zc - 0.25]), 1));
    K.line(K.rectEdge([0, 0, zc], 1.6, 1.6, X, Y), 1.2);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      K.line(K.rectEdge([i * 0.5, j * 0.5, zc], 0.38, 0.38, X, Y), 1.1);
      if ((i + 2 * j + 4) % 3 === 0) K.area(K.rectFill([i * 0.5, j * 0.5, zc], 0.38, 0.38, X, Y), 5);
    }
    for (let k = 0; k < 9; k++) {
      const o = -1.2 + k * 0.3;
      K.line(K.seg([o, 1.45, zc - 0.12], [o, 1.86, zc - 0.12]), 1.2);
      K.line(K.seg([o, -1.45, zc - 0.12], [o, -1.86, zc - 0.12]), 1.2);
      K.line(K.seg([1.45, o, zc - 0.12], [1.86, o, zc - 0.12]), 1.2);
      K.line(K.seg([-1.45, o, zc - 0.12], [-1.86, o, zc - 0.12]), 1.2);
    }
    const dc = [0, 0, 0.55], rD = 1.2;
    K.line(K.ring(dc, rD, X, Y), 1.7);
    K.line(K.ring(dc, rD * 1.08, X, Y), 0.5);
    for (let t = 0; t < 60; t++) {
      const a = t / 60 * TAU, major = t % 5 === 0, r0 = major ? rD - 0.2 : rD - 0.09;
      K.line(K.seg([dc[0] + Math.sin(a) * r0, dc[1] + Math.cos(a) * r0, dc[2]], [dc[0] + Math.sin(a) * rD, dc[1] + Math.cos(a) * rD, dc[2]]), major ? 1.8 : 1.1);
    }
    const ha = 0.95;
    K.line(K.seg(dc, [dc[0] + Math.sin(ha) * 0.95, dc[1] + Math.cos(ha) * 0.95, dc[2]]), 2.4);
    K.line(K.seg(dc, [dc[0] - Math.sin(ha) * 0.25, dc[1] - Math.cos(ha) * 0.25, dc[2]]), 2.0);
    K.dots(K.sphere(dc, 0.09), 1.6);
    K.line(K.rectEdge([0, rD + 0.2, 0.55], 0.3, 0.16, X, Y), 1.2);
    K.line(K.seg([0, rD, 0.55], [0, rD + 0.12, 0.55]), 1.2);
    for (let i = 0; i < 7; i++) {
      const s = 0.3 - i * 0.032;
      K.line(K.rectEdge([-1.45 + i * 0.5, -2.3, zc], s, s, X, Y), 1.3);
      K.area(K.rectFill([-1.45 + i * 0.5, -2.3, zc], s, s, X, Y), 3);
    }
  };

  /* 6. copilot: pages fall into a funnel (retrieve + rerank) and one verified answer card comes out. */
  const buildCopilot = K => {
    const topY = 1.15, botY = -0.75, rT = 1.55, rB = 0.32;
    for (let i = 0; i <= 5; i++) {
      const t = i / 5, y = topY + (botY - topY) * t, r = rT + (rB - rT) * t;
      K.line(K.ring([0, y, 0], r, X, Z), 1.0);
    }
    for (let j = 0; j < 14; j++) {
      const a = j / 14 * TAU;
      K.line(K.seg([Math.cos(a) * rT, topY, Math.sin(a) * rT], [Math.cos(a) * rB, botY, Math.sin(a) * rB]), 0.8);
    }
    [[-1.35, 2.0, 0.2, 0.5], [-0.45, 2.3, -0.2, 0.15], [0.55, 2.05, 0.15, -0.2], [1.4, 1.95, -0.1, -0.5]].forEach(p => page(K, [p[0], p[1], p[2]], 0.72, 0.92, p[3], 2.1));
    [[-0.5, 1.5], [0.6, 1.55], [0, 1.4]].forEach(p => K.dots(K.sphere([p[0], p[1], 0.1], 0.04), 0.5));
    const cy = -1.7, w = 2.3, h = 0.95;
    K.line(K.rectEdge([0, cy, 0], w, h, X, Y), 1.6);
    K.line(K.poly([[-0.18, cy + h / 2, 0], [0, cy + h / 2 + 0.22, 0], [0.18, cy + h / 2, 0]], false), 1.4);
    [[0.15, 0.5], [0, 0.95], [-0.15, 0.7]].forEach(l => K.line(K.seg([-0.38, cy + l[0], 0], [-0.38 + l[1], cy + l[0], 0]), 1.2));
    K.line(K.poly([[-0.98, cy + 0.02, 0], [-0.84, cy - 0.16, 0], [-0.58, cy + 0.2, 0]], false), 2.2);
    [-0.4, 0.15].forEach(x => K.line(K.rectEdge([0.85 + x * 0.6, cy + h / 2 + 0.18, 0], 0.2, 0.14, X, Y), 1.0));
  };

  /* 7. gate: unordered particles enter a policy gate and leave in aligned lanes. */
  const buildGate = K => {
    const { rnd } = K;
    K.line(K.boxEdges([-1.25, -0.2, 0], 0.4, 3.4, 0.5), 1.3);
    K.line(K.boxEdges([1.25, -0.2, 0], 0.4, 3.4, 0.5), 1.3);
    K.line(K.boxEdges([0, 1.72, 0], 3.0, 0.46, 0.58), 1.3);
    K.area(K.boxFaces([0, 1.72, 0], 3.0, 0.46, 0.58), 0.3);
    for (let i = 0; i <= 6; i++) K.line(K.seg([-1.05 + i * 0.35, -1.9, 0], [-1.05 + i * 0.35, 1.5, 0]), 0.3);
    for (let j = 0; j <= 7; j++) K.line(K.seg([-1.05, -1.9 + j * 0.486, 0], [1.05, -1.9 + j * 0.486, 0]), 0.3);
    K.line(K.poly([[-0.3, 1.72, 0.32], [-0.1, 1.55, 0.32], [0.32, 1.92, 0.32]], false), 2.4);
    const noise = [];
    for (let i = 0; i < 170; i++) noise.push([-1.7 - Math.pow(rnd(), 0.8) * 0.95, -1.5 + rnd() * 2.7, (rnd() - 0.5) * 1.0]);
    K.dots(K.pick(noise), 7.5);
    const lanes = [];
    for (let l = 0; l < 5; l++) for (let k = 0; k < 7; k++) lanes.push([1.7 + k * 0.14, -1.15 + l * 0.55, 0]);
    K.dots(K.pick(lanes), 6);
    [-1.15, -0.05, 1.05].forEach(y => K.line(K.seg([-1.65, y, 0], [-1.45, y, 0]), 0.4));
  };

  /* 8. hub: one router hub with three MCP servers (files, database, GitHub) on cables with plugs. */
  const buildHub = K => {
    const hub = [0, 0.1, 0], hr = 0.78;
    const hexPts = y => Array.from({ length: 6 }, (_, i) => [hub[0] + Math.cos(i / 6 * TAU) * hr, y, hub[2] + Math.sin(i / 6 * TAU) * hr]);
    const top = hexPts(hub[1] + 0.25), bot = hexPts(hub[1] - 0.25);
    K.line(K.poly(top, true), 1.7);
    K.line(K.poly(bot, true), 1.2);
    top.forEach((p, i) => K.line(K.seg(p, bot[i]), 1.1));
    K.area(K.disc([hub[0], hub[1] + 0.25, hub[2]], hr * 0.9, X, Z), 1.4);
    K.dots(K.sphere(hub, 0.2), 2.4);
    K.line(K.ring(hub, 1.12, rotX(X, 0), rotX(Z, 0.9)), 0.6);
    const files = [-1.95, 1.15, 0], db = [1.95, 1.15, 0], gh = [0, -1.95, 0];
    // files: box with a folder tab
    K.line(K.boxEdges(files, 0.8, 0.62, 0.5), 2.2);
    K.line(K.poly([[files[0] - 0.4, files[1] + 0.31, 0.25], [files[0] - 0.4, files[1] + 0.44, 0.25], [files[0] - 0.08, files[1] + 0.44, 0.25], [files[0] + 0.02, files[1] + 0.31, 0.25]], false), 1.6);
    // database: three stacked discs
    for (let i = 0; i < 3; i++) {
      const y = db[1] - 0.32 + i * 0.3;
      K.line(K.ring([db[0], y, 0], 0.4, X, Z), 1.6);
      K.line(K.seg([db[0] - 0.4, y, 0], [db[0] - 0.4, y + 0.3, 0]), 0.9);
      K.line(K.seg([db[0] + 0.4, y, 0], [db[0] + 0.4, y + 0.3, 0]), 0.9);
    }
    K.line(K.ring([db[0], db[1] + 0.58, 0], 0.4, X, Z), 1.6);
    K.area(K.disc([db[0], db[1] + 0.58, 0], 0.38, X, Z), 3);
    // GitHub: rounded square with a branch graph
    K.line(K.rectEdge(gh, 1.05, 1.05, X, Y), 1.8);
    const n1 = [gh[0] - 0.14, gh[1] + 0.26, 0], n2 = [gh[0] - 0.14, gh[1] - 0.26, 0], n3 = [gh[0] + 0.2, gh[1] + 0.02, 0];
    K.line(K.seg(n1, n2), 1.6);
    K.line(K.bez(n1, [gh[0] + 0.2, gh[1] + 0.2, 0], n3), 1.6);
    [n1, n2, n3].forEach(p => { K.line(K.ring(p, 0.075, X, Y), 1.4); K.dots(K.sphere(p, 0.03), 0.3); });
    // cables with plug heads
    [[[-0.66, 0.35, 0], [-1.45, 0.25, 0], [-1.52, 0.95, 0], [-1.5, 0.78, 0]], [[0.66, 0.35, 0], [1.45, 0.25, 0], [1.52, 0.95, 0], [1.5, 0.78, 0]], [[0, -0.45, 0], [0.1, -1.15, 0], [0, -1.45, 0], [0, -1.35, 0]]].forEach(c => {
      K.line(K.bez(c[0], c[1], c[2]), 1.5);
      const dir = V.norm(V.sub(c[2], c[1])), side = [-dir[1], dir[0], 0];
      K.line(K.rectEdge(V.add(c[2], V.mul(dir, -0.02)), 0.2, 0.14, side, dir), 1.8);
      K.dots(K.sphere(c[0], 0.045), 0.3);
    });
  };

  /* 9. cage: a wireframe sandbox with an agent core inside and a padlock on its front face. */
  const buildCage = K => {
    const s = 3.1, c = [0, 0, 0];
    K.line(K.boxEdges(c, s, s, s), 1.6);
    [-1, 1].forEach(z => {
      for (let i = 1; i <= 3; i++) {
        const o = -s / 2 + i * s / 4;
        K.line(K.seg([o, -s / 2, z * s / 2], [o, s / 2, z * s / 2]), 0.28);
        K.line(K.seg([-s / 2, o, z * s / 2], [s / 2, o, z * s / 2]), 0.28);
      }
    });
    const inner = (p) => rotY(rotX(p, 0.4), 0.6);
    const ic = [0, 0.1, 0], ih = 0.46;
    const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const P = Array.from({ length: 8 }, (_, i) => inner([(i & 1 ? ih : -ih), (i & 2 ? ih : -ih), (i & 4 ? ih : -ih)]).map((v, k) => v + ic[k]));
    E.forEach(e => K.line(K.seg(P[e[0]], P[e[1]]), 2.8));
    K.dots(K.sphere(ic, 0.14), 2.2);
    const lc = [0.95, -0.95, 1.72];
    K.line(K.rectEdge(lc, 0.86, 0.66, X, Y), 2.2);
    K.area(K.rectFill(lc, 0.86, 0.66, X, Y), 4);
    K.line(K.ring([lc[0], lc[1] + 0.33, lc[2]], 0.28, X, Y, 0, Math.PI), 2.0);
    K.line(K.seg([lc[0] - 0.28, lc[1] + 0.33, lc[2]], [lc[0] - 0.28, lc[1] + 0.2, lc[2]]), 0.8);
    K.line(K.seg([lc[0] + 0.28, lc[1] + 0.33, lc[2]], [lc[0] + 0.28, lc[1] + 0.2, lc[2]]), 0.8);
    K.line(K.ring([lc[0], lc[1] + 0.05, lc[2] + 0.01], 0.07, X, Y), 0.6);
    K.line(K.seg([lc[0], lc[1] - 0.02, lc[2] + 0.01], [lc[0], lc[1] - 0.18, lc[2] + 0.01]), 0.5);
  };

  /* 10. bars: a 3D bar chart with a trend line and a magnifier (analysis you can check). */
  const buildBars = K => {
    const heights = [[0.6, 0.9, 0.7, 1.1], [0.8, 1.2, 1.0, 1.4], [0.9, 1.5, 1.3, 1.7], [1.2, 1.7, 1.6, 2.0], [1.4, 1.9, 2.1, 2.3]];
    const gx = 0.62, gz = 0.52, base = -1.6, bw = 0.4;
    K.line(K.rectEdge([0, base, 0], 3.5, 2.4, X, Z), 1.0);
    const tops = [];
    heights.forEach((col, i) => col.forEach((h0, j) => {
      const h = h0 * 1.3, c = [(i - 2) * gx, base + h / 2, (j - 1.5) * gz];
      K.line(K.boxEdges(c, bw, h, bw), 1.5);
      K.area(K.rectFill([c[0], base + h, c[2]], bw, bw, X, Z), 1.6);
      if (j === 3) tops.push([c[0], base + h + 0.05, c[2]]);
    }));
    K.line(K.poly(tops, false), 2.2);
    tops.forEach(p => K.dots(K.sphere(p, 0.07), 1.1));
    const mc = [-1.45, 1.75, 0.9], mr = 0.72;
    K.line(K.ring(mc, mr, X, Y), 2.4);
    K.line(K.ring(mc, mr * 0.9, X, Y), 1.4);
    const hd = V.norm([1, -1, 0]), h0 = V.add(mc, V.mul(hd, mr)), h1 = V.add(mc, V.mul(hd, mr + 0.95));
    K.line(K.seg(h0, h1), 2.4);
    const sd = [-hd[1], hd[0], 0];
    K.line(K.seg(V.add(h0, V.mul(sd, 0.06)), V.add(h1, V.mul(sd, 0.06))), 1.2);
    K.line(K.seg(V.add(h0, V.mul(sd, -0.06)), V.add(h1, V.mul(sd, -0.06))), 1.2);
    K.dots(K.sphere(V.add(mc, [-0.25, 0.25, 0]), 0.05), 0.5);
  };

  const REGISTRY = {
    kg: {
      name: 'Knowledge-graph constellation', pose: [0.1, 0.3], sway: 0.6, build: buildKg,
      labels: {
        papers: ['PDF papers', 'uploaded by the user'],
        graph: ['Knowledge graph', 'NetworkX + PyVis'],
        hub: ['Hybrid retrieval', 'ChromaDB + BM25, merged by Reciprocal Rank Fusion']
      }
    },
    agents: {
      name: 'Five-agent orbit', pose: [0.35, 0.0], sway: 0.75, build: buildAgents,
      labels: {
        manager: ['Manager', 'LLaMA-3.3-70B · plans 3 queries'],
        searcher: ['Searcher', 'Semantic Scholar × 3 · rerank'],
        summarizer: ['Summarizer', 'LLaMA-3.1-8B · 3 at a time'],
        critic: ['Critic', 'LLaMA-3.3-70B · gaps, trends'],
        writer: ['Writer', 'LLaMA-3.3-70B · review + citations']
      }
    },
    hand: {
      name: 'Hand-landmark skeleton', pose: [0.0, -0.22], sway: 0.55, build: buildHand,
      back: ['trail'],                 // a third of the particles, right behind the live hand: found only where clearly nearer
      labels: {
        thumb: ['Thumb', 'landmarks 1–4'],
        index: ['Index finger', 'landmarks 5–8'],
        middle: ['Middle finger', 'landmarks 9–12'],
        ring: ['Ring finger', 'landmarks 13–16'],
        pinky: ['Pinky', 'landmarks 17–20'],
        palm: ['Palm', 'knuckle landmarks 5, 9, 13, 17'],
        wrist: ['Wrist', 'landmark 0 · the others are measured from it'],
        trail: ['Earlier frames', 'the 30-frame window the classifier reads']
      }
    },
    copilot: { name: 'Retrieve, rerank, cite', pose: [0.08, 0.35], sway: 0.55, build: buildCopilot },
    gate: { name: 'Policy gate', pose: [0.05, 0.45], sway: 0.5, build: buildGate },
    hub: { name: 'MCP hub', pose: [0.22, 0.25], sway: 0.6, build: buildHub },
    cage: { name: 'Permissioned sandbox', pose: [0.38, -0.55], sway: 0.5, build: buildCage },
    bars: { name: 'Analyst chart', pose: [0.32, -0.5], sway: 0.5, build: buildBars },
    shield: { name: 'ATT&CK shield', pose: [0.0, 0.0], sway: 0.5, build: buildShield },
    chip: { name: 'CPU-second', pose: [0.18, 0.4], sway: 0.5, build: buildChip }
  };

  /* Build model `id` with N particles. Deterministic for a given id and N. Returns the particles (xyz triples),
     the group number of every particle (0 = not in a named part; see makeKit's group), the group ids in number
     order, the model's labels, and which parts sit behind the others. */
  const buildModel = (id, N) => {
    const def = REGISTRY[id];
    if (!def) throw new Error('Unknown project model: ' + id);
    const rnd = mulberry32(hashSeed(id));
    const K = makeKit(rnd);
    def.build(K);
    const total = K.parts.reduce((s, p) => s + p.w, 0);
    const out = new Float32Array(N * 3);
    const grp = new Uint8Array(N);
    let written = 0, carry = 0;
    K.parts.forEach((part, pi) => {
      const exact = N * part.w / total + carry;
      let n = pi === K.parts.length - 1 ? N - written : Math.round(exact);
      n = Math.max(0, Math.min(n, N - written));
      carry = exact - n;
      for (let i = 0; i < n; i++) {
        let p = part.s();
        p = rotX(rotY(p, def.pose[1]), def.pose[0]);
        const o = (written + i) * 3;
        out[o] = p[0]; out[o + 1] = p[1]; out[o + 2] = p[2];
        grp[written + i] = part.g;
      }
      written += n;
    });
    for (let i = written; i < N; i++) { // rounding leftovers: repeat earlier particles
      const o = i * 3, q = ((i * 7919) % Math.max(1, written)) * 3;
      out[o] = out[q]; out[o + 1] = out[q + 1]; out[o + 2] = out[q + 2];
      grp[i] = grp[q / 3];
    }
    // Centre the bounding box on the origin.
    let minX = 1e9, minY = 1e9, minZ = 1e9, maxX = -1e9, maxY = -1e9, maxZ = -1e9;
    for (let i = 0; i < N; i++) {
      const o = i * 3;
      if (out[o] < minX) minX = out[o]; if (out[o] > maxX) maxX = out[o];
      if (out[o + 1] < minY) minY = out[o + 1]; if (out[o + 1] > maxY) maxY = out[o + 1];
      if (out[o + 2] < minZ) minZ = out[o + 2]; if (out[o + 2] > maxZ) maxZ = out[o + 2];
    }
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
    for (let i = 0; i < N; i++) {
      const o = i * 3;
      out[o] -= cx; out[o + 1] -= cy; out[o + 2] -= cz;
    }
    // Scale so the model never leaves a RADIUS x RADIUS screen box while it sways (yaw) and tilts,
    // measured with the same perspective camera the page uses. Two passes: scaling changes the
    // perspective factor slightly.
    const yawMax = def.sway + POINTER_YAW;
    let k = 1;
    for (let pass = 0; pass < 2; pass++) {
      const ext = swayExtent(out, N, yawMax, POINTER_TILT);
      k *= RADIUS / Math.max(ext, 1e-6);
      for (let i = 0; i < N * 3; i++) out[i] *= RADIUS / Math.max(ext, 1e-6);
    }
    // Tiny jitter so line-built shapes do not look machine-straight, then a seeded shuffle so a
    // morph between two models pairs particles at random (a dissolve) instead of by drawing order.
    const J = 0.012 * k;
    for (let i = 0; i < N * 3; i++) out[i] += (rnd() * 2 - 1) * J;
    for (let i = N - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1)), a = i * 3, b = j * 3;
      for (let c = 0; c < 3; c++) { const t = out[a + c]; out[a + c] = out[b + c]; out[b + c] = t; }
      const tg = grp[i]; grp[i] = grp[j]; grp[j] = tg;
    }
    return { points: out, groups: grp, ids: K.groupIds.slice(), labels: def.labels || {}, back: def.back || [] };
  };
  const build = (id, N) => buildModel(id, N).points;

  /* Largest screen-space half-extent (x or y) over the whole sway and tilt range, perspective included. */
  const swayExtent = (pts, N, yawMax, tiltMax) => {
    let ext = 0;
    const yaws = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map(f => f * yawMax);
    const tilts = [-tiltMax, 0, tiltMax];
    for (let yi = 0; yi < yaws.length; yi++) {
      const cy = Math.cos(yaws[yi]), sy = Math.sin(yaws[yi]);
      for (let ti = 0; ti < tilts.length; ti++) {
        const ct = Math.cos(tilts[ti]), st = Math.sin(tilts[ti]);
        for (let i = 0; i < N; i++) {
          const o = i * 3, x = pts[o], y = pts[o + 1], z = pts[o + 2];
          const x1 = x * cy + z * sy, z1 = -x * sy + z * cy;
          const y2 = y * ct - z1 * st, z2 = y * st + z1 * ct;
          const f = CAMERA_Z / (CAMERA_Z - z2);
          const ax = Math.abs(x1 * f), ay = Math.abs(y2 * f);
          if (ax > ext) ext = ax;
          if (ay > ext) ext = ay;
        }
      }
    }
    return ext;
  };

  const api = {
    RADIUS,
    POINTER_YAW,
    POINTER_TILT,
    ids: Object.keys(REGISTRY),
    has: id => Object.prototype.hasOwnProperty.call(REGISTRY, id),
    meta: id => ({ name: REGISTRY[id].name, sway: REGISTRY[id].sway }),
    build,
    buildModel
  };
  root.ProjectModels = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
