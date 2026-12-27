/* Scroll-linked fade and slide of each section's text.
 * Text stays fully visible under reduced motion, or if the 3D scene cannot start. */

import { clamp, damp, getPageTop, smoothstep } from '../utils/device.js';

export function createSectionReveal({ sections, still, layout }) {
  const items = sections.map((section) =>
    section
      ? Array.from(
          section.querySelectorAll(
            'h1, h2, p, .eyebrow, .hero-actions, .card, .skills, .background-block, .links, .project-carousel'
          )
        )
          .filter((el) => el.classList.contains('project-carousel') || !el.closest('.project-carousel'))
          .map((el, index) => {
            el.classList.add('scene-animated');
            return { el, index };
          })
      : []
  );

  let cinemaY = window.scrollY;

  const update = (dt = 0.016) => {
    if (still) return;
    cinemaY += (window.scrollY - cinemaY) * damp(7.5, dt);
    const height = layout.innerHeight || window.innerHeight;
    const bounds = layout.sectionBounds.length
      ? layout.sectionBounds
      : sections.map((s) => ({ top: getPageTop(s), height: s ? s.offsetHeight : height }));

    sections.forEach((section, s) => {
      if (!section) return;
      const b = bounds[s] || { top: getPageTop(section), height: section.offsetHeight };
      const top = b.top - cinemaY;
      const bottom = top + b.height;
      items[s].forEach(({ el, index }) => {
        const entering =
          s === 0 ? 1 : smoothstep((height * 0.9 - top - index * 12) / (height * 0.65));
        const exiting = smoothstep((height * 0.4 - bottom + index * 8) / (height * 0.58));
        const alpha = clamp(entering * (1 - exiting), 0, 1);
        const y = (1 - entering) * 18 - exiting * 16;
        el.style.setProperty('--scene-opacity', alpha.toFixed(4));
        el.style.setProperty('--scene-y', y.toFixed(2) + 'px');
        el.style.setProperty('--scene-x', '0px');
        el.style.setProperty('--scene-blur', ((1 - alpha) * 2).toFixed(2) + 'px');
        el.style.setProperty('--scene-scale', '1');
      });
    });
  };

  if (!still) {
    document.body.classList.add('cinema-ready');
  }

  return {
    update,
    /** Land on the current scroll position without easing (hash return, reload). */
    snap() {
      cinemaY = window.scrollY;
    },
  };
}
