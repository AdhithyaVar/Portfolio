/* Plays the shutter transition before following a same-origin link (no white flash). */

import { navigateCinematic } from './page-transition.js';

export function initCinematicLinks() {
  document.addEventListener('click', (e) => {
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey
    ) {
      return;
    }
    const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || a.target || a.hasAttribute('download')) return;
    let u;
    try {
      u = new URL(a.href, window.location.href);
    } catch {
      return;
    }
    if (
      u.origin !== window.location.origin ||
      (u.pathname === window.location.pathname && u.search === window.location.search)
    ) {
      return;
    }
    e.preventDefault();
    navigateCinematic(u.href);
  });
}
