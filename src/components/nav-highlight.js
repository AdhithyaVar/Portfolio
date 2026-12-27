/* Marks the nav link of the section currently on screen. */

import { getPageTop } from '../utils/device.js';

export function createNavHighlight({ sections, layout }) {
  const navLinks = Array.from(document.querySelectorAll('nav a.nav-link'));
  let lastActiveId = '';
  const update = () => {
    const scrollMid = window.scrollY + (layout.innerHeight || window.innerHeight) * 0.35;
    let currentId = 'top';
    sections.forEach((sec) => {
      if (sec && getPageTop(sec) <= scrollMid) currentId = sec.id;
    });
    const expEl = document.getElementById('experience');
    if (expEl && getPageTop(expEl) <= scrollMid && currentId === 'about') {
      currentId = 'experience';
    }
    if (currentId !== lastActiveId) {
      lastActiveId = currentId;
      navLinks.forEach((link) => {
        const href = link.getAttribute('href').replace('#', '');
        if (href === currentId) {
          link.classList.add('active');
          link.setAttribute('aria-current', 'true');
          if ((layout.innerWidth || window.innerWidth) < 768 && link.scrollIntoView) {
            link.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
          }
        } else {
          link.classList.remove('active');
          link.removeAttribute('aria-current');
        }
      });
    }
  };
  window.addEventListener('scroll', update, { passive: true });
  update();

  return {
    update,
    destroy: () => window.removeEventListener('scroll', update),
  };
}
