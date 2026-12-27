/* Small Three.js building blocks shared by the scene layers. */

import * as THREE from 'three';
import { IVORY } from './scene-constants.js';

export const vec3 = (x, y, z) => new THREE.Vector3(x, y, z);

export const pointsGeometry = (a) =>
  new THREE.BufferGeometry().setAttribute(
    'position',
    new THREE.BufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), 3)
  );

export const lineMaterial = (o) => new THREE.LineBasicMaterial({ color: IVORY, transparent: true, opacity: o });

/** Soft round sprite used by every particle material. */
export function createDotTexture() {
  const c2 = document.createElement('canvas');
  c2.width = c2.height = 64;
  const x2 = c2.getContext('2d');
  const gr = x2.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.42, 'rgba(255,255,255,0.92)');
  gr.addColorStop(0.68, 'rgba(255,255,255,0.28)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x2.fillStyle = gr;
  x2.fillRect(0, 0, 64, 64);
  const dot = new THREE.CanvasTexture(c2);
  return dot;
}

/** Release every geometry and material under `root`. */
export function disposeObjects(root) {
  root.traverse((obj) => {
    if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
    if (obj.material) {
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m && typeof m.dispose === 'function' && m.dispose());
      } else if (typeof obj.material.dispose === 'function') {
        obj.material.dispose();
      }
    }
  });
}
