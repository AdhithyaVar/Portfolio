/* Eased pointer position for parallax, particle ripple and press effects.
 * Movement is ignored under reduced motion. */

import { damp } from '../utils/device.js';

export function createPointerTracker({ still, onPress }) {
  let mx = 0;
  let my = 0;
  let cx = 0;
  let cy = 0;
  let px = 9;
  let py = 9;
  let sx = 9;
  let sy = 9;

  const mv = (e) => {
    if (still) return;
    mx = e.clientX / window.innerWidth - 0.5;
    my = e.clientY / window.innerHeight - 0.5;
    px = mx * 2;
    py = -my * 2;
    if (sx > 5) {
      sx = px;
      sy = py;
    }
  };
  const onPointerDown = (e) => {
    mv(e);
    if (!still) onPress();
  };
  const onPointerLeave = () => {
    px = 9;
    py = 9;
  };
  window.addEventListener('pointermove', mv, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  document.documentElement.addEventListener('pointerleave', onPointerLeave);

  return {
    get cx() {
      return cx;
    },
    get cy() {
      return cy;
    },
    get sx() {
      return sx;
    },
    get sy() {
      return sy;
    },
    ease(dt) {
      cx += (mx - cx) * damp(5.2, dt);
      cy += (my - cy) * damp(5.2, dt);
      sx += (px - sx) * damp(13.5, dt);
      sy += (py - sy) * damp(13.5, dt);
    },
    destroy() {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerdown', onPointerDown);
      document.documentElement.removeEventListener('pointerleave', onPointerLeave);
    },
  };
}
