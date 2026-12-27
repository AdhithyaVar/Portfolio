/* Shared math, DOM geometry, and device capability helpers. */

export const TAU = 6.2831853;

export const clamp = (v, min = 0, max = 1) => Math.min(max, Math.max(min, v));

export const smoothstep = (v) => {
  const t = clamp(v, 0, 1);
  return t * t * (3 - 2 * t);
};

export const lerp = (a, b, t) => a + (b - a) * t;

export const damp = (lambda, delta) => 1.0 - Math.exp(-lambda * Math.min(delta, 0.1));

export const wrapTurn = (angle) => angle - Math.round(angle / TAU) * TAU;

export function getPageTop(el) {
  let top = 0;
  let curr = el;
  while (curr) {
    top += curr.offsetTop;
    curr = curr.offsetParent;
  }
  return top;
}

export function isLowEndDevice() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const conn = navigator.connection;
  const lowMem = typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 2;
  const lowCpu =
    typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency <= 4;
  return window.innerWidth < 768 || lowMem || lowCpu || Boolean(conn && conn.saveData);
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

export const makeRandomHelpers = () => {
  const rn = Math.random;
  const R2 = () => rn() * 2 - 1;
  return { rn, R2 };
};
