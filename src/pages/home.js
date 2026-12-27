import '../styles/fonts.css';
import '../styles/base.css';
import '../styles/projects-carousel.css';
import '../styles/contact.css';
import '../styles/theme-switcher.css';
import '../styles/page-transition.css';
import '../components/compass-cursor.js';
import { initCinematicEntry, signalPageReady } from '../components/page-transition.js';
import { mountThemeSwitcher } from '../components/theme-switcher.js';
import { initProjectCarousel } from '../components/carousel.js';
import { initPortfolioScene } from '../scene/portfolio-scene.js';

initCinematicEntry();
mountThemeSwitcher();
initProjectCarousel();

// When arriving on a hash link (e.g. Back to projects -> #project-kg), land immediately
// on the exact target after carousel sizing finishes, then restore smooth scrolling for nav clicks.
const isHashJump = document.documentElement.classList.contains('hash-jump');
const snapToHashTarget = () => {
  if (!location.hash) return;
  let target;
  try {
    target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  } catch {
    return;
  }
  if (target) target.scrollIntoView({ behavior: 'instant', block: 'start' });
};
if (isHashJump) {
  snapToHashTarget();
  requestAnimationFrame(() => {
    snapToHashTarget();
    requestAnimationFrame(() => {
      document.documentElement.classList.remove('hash-jump');
    });
  });
}

initPortfolioScene(signalPageReady);
