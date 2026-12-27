/* Bottom-to-top cinematic logo curtain transition — prevents even 1 frame of raw/partial HTML
 * during navigation between index.html and projects/*.html in both dark and light modes.
 * Zero external dependencies, zero innerHTML.
 */

const NAV_FLAG = 'uav-nav';
const NAV_TIME = 'uav-nav-t';
const EXIT_MS = 580;
const HOLD_MIN_MS = 140;
const BF_HOLD_MS = 160;
const REVEAL_MS = 740;
const MAX_WAIT_MS = 1400;
const FONT_WAIT_MS = 240;
const COMPOSITOR_SETTLE_MS = 32;

let veil = null;
let entering = false;
let exiting = false;
let revealed = false;
let safetyTimer = 0;
let exitTimer = 0;
let holdTimer = 0;
let revealTimer = 0;
let hasSignaledReady = false;

const prefersReduced = () =>
  Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

function clearNavFlags() {
  try {
    sessionStorage.removeItem(NAV_FLAG);
    sessionStorage.removeItem(NAV_TIME);
  } catch {
    /* ignore storage restrictions */
  }
}

function setNavFlags() {
  try {
    sessionStorage.setItem(NAV_FLAG, '1');
    sessionStorage.setItem(NAV_TIME, String(Date.now()));
  } catch {
    /* ignore storage restrictions */
  }
}

function readElapsedSinceNav() {
  try {
    const raw = Number(sessionStorage.getItem(NAV_TIME));
    return Number.isFinite(raw) && raw > 0 ? Math.max(0, Date.now() - raw) : HOLD_MIN_MS;
  } catch {
    return HOLD_MIN_MS;
  }
}

function resolveLogoSrc() {
  const headerLogo = document.querySelector('img.brand-logo');
  if (headerLogo && (headerLogo.currentSrc || headerLogo.src)) {
    return headerLogo.currentSrc || headerLogo.src;
  }
  return window.location.pathname.includes('/projects/') ? '../logo-mark.png' : './logo-mark.png';
}

function ensureVeil() {
  if (veil && veil.isConnected) return veil;
  const host = document.createElement('div');
  host.id = 'pt-veil';
  host.className = 'pt-veil';
  host.setAttribute('aria-hidden', 'true');

  const logo = document.createElement('img');
  logo.className = 'pt-logo';
  logo.src = resolveLogoSrc();
  logo.alt = '';
  logo.width = 76;
  logo.height = 76;
  logo.decoding = 'sync';
  logo.loading = 'eager';

  host.appendChild(logo);
  (document.body || document.documentElement).appendChild(host);
  veil = host;
  return host;
}

function clearTimers() {
  clearTimeout(safetyTimer);
  clearTimeout(exitTimer);
  clearTimeout(holdTimer);
  clearTimeout(revealTimer);
  safetyTimer = 0;
  exitTimer = 0;
  holdTimer = 0;
  revealTimer = 0;
}

function cleanupVeil() {
  clearTimers();
  document.documentElement.classList.remove('pt-curtain-on', 'pt-exiting', 'pt-revealing');
  if (veil) {
    veil.remove();
    veil = null;
  }
  entering = false;
  exiting = false;
  revealed = false;
  hasSignaledReady = false;
}

function replayOnBfcache() {
  clearTimers();
  clearNavFlags();
  const html = document.documentElement;
  html.classList.remove('pt-curtain-on', 'pt-exiting', 'pt-revealing');
  exiting = false;
  if (prefersReduced()) {
    cleanupVeil();
    return;
  }
  const v = ensureVeil();
  v.classList.remove('is-opening', 'is-closing');
  v.classList.add('is-closed');
  entering = true;
  revealed = false;
  hasSignaledReady = true;
  safetyTimer = setTimeout(startReveal, MAX_WAIT_MS);
  holdTimer = setTimeout(startReveal, BF_HOLD_MS);
}

function startReveal() {
  if (!entering || revealed) return;
  revealed = true;
  clearTimeout(safetyTimer);
  safetyTimer = 0;
  clearNavFlags();

  const html = document.documentElement;
  // Reveal <body> behind the still-100%-opaque curtain, and skip staggered opacity:0 delays
  // so every heading, card, diagram, and 3D canvas is completely finished as the curtain lifts away.
  html.classList.add('pt-settled');
  html.classList.remove('pt-curtain-on');

  if (!veil) {
    entering = false;
    return;
  }
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      // Brief pause after first paint lets GPU uploads finish before the off-main-thread sweep starts
      revealTimer = setTimeout(() => {
        if (!veil) return;
        html.classList.add('pt-revealing');
        veil.classList.add('is-opening');
        revealTimer = setTimeout(() => {
          html.classList.remove('pt-revealing');
          if (veil) {
            veil.remove();
            veil = null;
          }
          entering = false;
          revealed = false;
          hasSignaledReady = false;
        }, REVEAL_MS + 40);
      }, COMPOSITOR_SETTLE_MS);
    });
  });
}

function openCurtainWithHold() {
  if (!entering || revealed) return;
  const remaining = Math.max(0, HOLD_MIN_MS - readElapsedSinceNav());
  clearTimeout(holdTimer);
  if (remaining > 0) {
    holdTimer = setTimeout(startReveal, remaining);
  } else {
    startReveal();
  }
}

export function initCinematicEntry() {
  const html = document.documentElement;
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) replayOnBfcache();
  });

  if (!html.classList.contains('pt-curtain-on')) return;
  if (prefersReduced()) {
    clearNavFlags();
    html.classList.remove('pt-curtain-on');
    return;
  }
  // The inline failsafe may already have shown the page on a very slow load; do not cover it again.
  if (getComputedStyle(document.body).visibility === 'visible') {
    clearNavFlags();
    html.classList.remove('pt-curtain-on');
    return;
  }

  entering = true;
  revealed = false;
  hasSignaledReady = false;
  const v = ensureVeil();
  v.classList.add('is-closed');

  safetyTimer = setTimeout(() => {
    startReveal();
  }, MAX_WAIT_MS);
}

export function signalPageReady() {
  if (!entering || hasSignaledReady) return;
  hasSignaledReady = true;

  if (document.fonts && document.fonts.ready) {
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      openCurtainWithHold();
    };
    const cap = setTimeout(go, FONT_WAIT_MS);
    document.fonts.ready
      .then(() => {
        clearTimeout(cap);
        go();
      })
      .catch(() => {
        clearTimeout(cap);
        go();
      });
    return;
  }
  openCurtainWithHold();
}

export function navigateCinematic(href) {
  if (exiting) return;
  if (prefersReduced()) {
    window.location.href = href;
    return;
  }

  exiting = true;
  document.documentElement.classList.add('pt-exiting');
  const v = ensureVeil();
  v.classList.remove('is-opening', 'is-closed');
  // Force reflow so the bottom-to-top rise always starts cleanly below the feathered apron
  void v.offsetWidth;
  v.classList.add('is-closing');

  exitTimer = setTimeout(() => {
    setNavFlags();
    window.location.href = href;
  }, EXIT_MS);
}
