/* Contact scene: robot hand reaching toward human hand particle relief cloud
 * packed into public/models/contact-hands-pos.dat and contact-hands-lum.dat.
 */

import { gunzipFetch } from '../utils/fetch-binary.js';

const HANDS_META = {
  count: 26000,
  min: [-3.801453, -1.184702, -0.198819],
  max: [3.796835, 1.184702, 0.327323],
};

let cachedPromise = null;

export function loadContactScene() {
  if (cachedPromise) return cachedPromise;
  const base = `${import.meta.env.BASE_URL}models/`;
  cachedPromise = (async () => {
    try {
      const [posBuf, lumBuf] = await Promise.all([
        gunzipFetch(`${base}contact-hands-pos.dat`),
        gunzipFetch(`${base}contact-hands-lum.dat`),
      ]);
      const n = HANDS_META.count;
      if (posBuf.byteLength !== n * 6 || lumBuf.byteLength !== n) {
        throw new Error('Contact hands data has an unexpected size.');
      }
      const q = new Uint16Array(posBuf);
      const lum8 = new Uint8Array(lumBuf);
      const pos = new Float32Array(n * 3);
      const lum = new Float32Array(n);
      const mn = HANDS_META.min;
      const mx = HANDS_META.max;

      // Deterministic scatter so particles morph evenly from the keyboard into both hands
      const order = new Uint32Array(n);
      for (let i = 0; i < n; i++) order[i] = i;
      let seed = 0x517cc1b7;
      for (let i = n - 1; i > 0; i--) {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        const j = ((t ^ (t >>> 14)) >>> 0) % (i + 1);
        const tmp = order[i];
        order[i] = order[j];
        order[j] = tmp;
      }

      for (let dst = 0; dst < n; dst++) {
        const src = order[dst];
        pos[dst * 3] = mn[0] + (q[src] * (mx[0] - mn[0])) / 65535;
        pos[dst * 3 + 1] = mn[1] + (q[n + src] * (mx[1] - mn[1])) / 65535;
        pos[dst * 3 + 2] = mn[2] + (q[2 * n + src] * (mx[2] - mn[2])) / 65535;
        lum[dst] = lum8[src] / 255;
      }

      return {
        n,
        pos,
        lum,
        box: { x0: mn[0], x1: mx[0], y0: mn[1], y1: mx[1] },
      };
    } catch (err) {
      if (import.meta.env.DEV) {
        console.warn('Contact scene unavailable:', err);
      }
      cachedPromise = null;
      return null;
    }
  })();
  return cachedPromise;
}
