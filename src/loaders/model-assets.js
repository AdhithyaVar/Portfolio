/* Loads and caches packed brain and robot 3D model binaries from public/models/. */

import { gunzipFetch, unpack16 } from '../utils/fetch-binary.js';

let cachedPromise = null;

export function loadModelAssets() {
  if (cachedPromise) return cachedPromise;
  const base = `${import.meta.env.BASE_URL}models/`;
  cachedPromise = (async () => {
    const [positions, edgeBuffer, robotPositions, emissiveBuffer] = await Promise.all([
      unpack16(
        `${base}brain-vertices.dat`,
        [-1.0, -0.8760273456573486, -0.8309541940689087],
        [1.0, 0.8760273456573486, 0.8309541940689087]
      ),
      gunzipFetch(`${base}brain-edges.dat`),
      unpack16(
        `${base}robot-positions.dat`,
        [-1.65310537815094, -2.1054885387420654, -0.9248257279396057],
        [1.8923417329788208, 1.8328325748443604, 1.0713826417922974]
      ),
      gunzipFetch(`${base}robot-emissive.dat`),
    ]);
    const edges = new Uint16Array(edgeBuffer);
    const brainData = {
      vertexCount: 39396,
      edgeCount: 78367,
      positions,
      edges,
      bounds: {
        min: [-148.138947, -123.158958, -117.071419],
        max: [134.442993, 124.390541, 117.741226],
        center: [-6.847977, 0.6157915, 0.3349035],
      },
    };
    const robotData = {
      positions: robotPositions,
      emissive: new Uint8Array(emissiveBuffer),
      count: 26000,
    };
    if (import.meta.env.DEV) {
      window.BrainModelData = brainData;
      window.NiwwrdRobotData = robotData;
    }
    return { brainData, robotData };
  })().catch((err) => {
    cachedPromise = null;
    throw err;
  });
  if (import.meta.env.DEV) {
    window.__modelAssetsReady = cachedPromise;
  }
  return cachedPromise;
}
