/* Project 3D models: deterministic procedural particle clouds, one distinct model per project. */

import { mulberry32 } from '../../utils/random.js';
import { CAMERA_Z } from '../scene-constants.js';
import { buildAgents } from './agents.js';
import { buildHand } from './hand.js';
import { makeKit, rotX, rotY } from './kit.js';
import { buildKg } from './knowledge-graph.js';

const RADIUS = 2.5;
const POINTER_YAW = 0.15;
const POINTER_TILT = 0.1;

const hashSeed = (str) => {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return h >>> 0;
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
