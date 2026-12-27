/* Cinematic Theme Switcher + session-scoped light/dark theme manager.
 * Starts in dark mode for each new browser tab/session and preserves the user's toggle
 * choice across project pages, refreshes, and back/forward navigation until the tab closes.
 * Zero-dependency vanilla port of cinematic-theme-switcher.tsx (spring physics, grainy bursts,
 * neomorphic pill chrome, and accessible switch semantics).
 */

const SESSION_STORAGE_KEY = 'uav-theme';
const LEGACY_STORAGE_KEY = 'uav-theme';
const THEME_COLORS = { dark: '#000000', light: '#f6f4f0' };

function readSessionTheme() {
  try {
    return sessionStorage.getItem(SESSION_STORAGE_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

const svgEl = (tag, attrs = {}) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

const makeSunSvg = () => {
  const svg = svgEl('svg', {
    class: 'ts-ic-sun',
    viewBox: '0 0 24 24',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.append(
    svgEl('circle', { cx: '12', cy: '12', r: '4' }),
    svgEl('path', {
      d: 'M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41',
    })
  );
  return svg;
};

const makeMoonSvg = () => {
  const svg = svgEl('svg', {
    class: 'ts-ic-moon',
    viewBox: '0 0 24 24',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  svg.appendChild(svgEl('path', { d: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z' }));
  return svg;
};

const makeGrainFilter = (id, slope) => {
  const filter = svgEl('filter', { id });
  const transfer = svgEl('feComponentTransfer', { in: 'dn', result: 'grain' });
  transfer.appendChild(svgEl('feFuncA', { type: 'linear', slope: String(slope) }));
  filter.append(
    svgEl('feTurbulence', {
      type: 'fractalNoise',
      baseFrequency: '0.9',
      numOctaves: '4',
      result: 'noise',
    }),
    svgEl('feColorMatrix', { in: 'noise', type: 'saturate', values: '0', result: 'dn' }),
    transfer,
    svgEl('feBlend', { in: 'SourceGraphic', in2: 'grain', mode: 'overlay' })
  );
  return filter;
};

export function getTheme() {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

export function isLightTheme() {
  return getTheme() === 'light';
}

function updateThemeMeta(theme) {
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', THEME_COLORS[theme] || THEME_COLORS.dark);
}

let animTimer = 0;
export function applyTheme(theme, { animate = false, persist = false } = {}) {
  const next = theme === 'light' ? 'light' : 'dark';
  if (persist) {
    try {
      sessionStorage.setItem(SESSION_STORAGE_KEY, next);
    } catch {
      /* ignore storage restrictions */
    }
  }
  const root = document.documentElement;
  if (animate) {
    root.classList.add('theme-animating');
    clearTimeout(animTimer);
    animTimer = setTimeout(() => root.classList.remove('theme-animating'), 620);
  }
  root.dataset.theme = next;
  root.style.colorScheme = next;
  updateThemeMeta(next);
  window.dispatchEvent(new CustomEvent('uav-theme-change', { detail: { theme: next } }));
  return next;
}

export function mountThemeSwitcher() {
  const header = document.querySelector('header');
  if (!header || header.querySelector('.ts-wrap')) return;

  const nav = header.querySelector('nav');
  let actions = header.querySelector('.header-actions');
  if (!actions) {
    actions = document.createElement('div');
    actions.className = 'header-actions';
    if (nav) {
      header.insertBefore(actions, nav);
      actions.appendChild(nav);
    } else {
      header.appendChild(actions);
    }
  }

  const wrap = document.createElement('div');
  wrap.className = 'ts-wrap';

  // Hidden SVG film-grain filter definitions matching cinematic-theme-switcher.tsx
  const defsSvg = svgEl('svg', {
    class: 'ts-svg-defs',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  const defs = svgEl('defs');
  defs.append(makeGrainFilter('ts-grain-light', 0.3), makeGrainFilter('ts-grain-dark', 0.5));
  defsSvg.appendChild(defs);
  wrap.appendChild(defsSvg);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ts-btn';
  btn.setAttribute('role', 'switch');
  btn.setAttribute('aria-label', 'Dark mode');

  const groove = document.createElement('span');
  groove.className = 'ts-groove';
  groove.setAttribute('aria-hidden', 'true');

  const gloss = document.createElement('span');
  gloss.className = 'ts-gloss';
  gloss.setAttribute('aria-hidden', 'true');

  const ao = document.createElement('span');
  ao.className = 'ts-ao';
  ao.setAttribute('aria-hidden', 'true');

  const icons = document.createElement('span');
  icons.className = 'ts-icons';
  icons.setAttribute('aria-hidden', 'true');
  icons.append(makeSunSvg(), makeMoonSvg());

  const thumb = document.createElement('span');
  thumb.className = 'ts-thumb';
  thumb.setAttribute('aria-hidden', 'true');

  const thumbShine = document.createElement('span');
  thumbShine.className = 'ts-thumb-shine';

  const burstHost = document.createElement('span');
  burstHost.className = 'ts-burst';

  const thumbIcon = document.createElement('span');
  thumbIcon.className = 'ts-thumb-icon';
  thumbIcon.append(makeSunSvg(), makeMoonSvg());

  thumb.append(thumbShine, burstHost, thumbIcon);
  btn.append(groove, gloss, ao, icons, thumb);
  wrap.appendChild(btn);
  actions.appendChild(wrap);

  const reduceQuery = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false };

  // Measure travel distance cleanly (adapts automatically on mobile vs desktop resize)
  const getTravel = () => {
    const bw = btn.clientWidth;
    const tw = thumb.offsetWidth;
    const cs = getComputedStyle(btn);
    const padL = parseFloat(cs.paddingLeft) || 0;
    const padR = parseFloat(cs.paddingRight) || 0;
    return Math.max(0, bw - padL - padR - tw);
  };

  // Damped harmonic spring physics matching Framer Motion { stiffness: 300, damping: 20, mass: 1 }
  let x = 0;
  let v = 0;
  let targetX = 0;
  let springRaf = 0;
  let lastTs = 0;
  let burstTimer = 0;

  const applyThumbX = (val) => {
    thumb.style.transform = `translate3d(${val.toFixed(2)}px, 0, 0)`;
  };

  const stepSpring = (now) => {
    springRaf = 0;
    const dt = lastTs ? Math.min(0.032, (now - lastTs) / 1000) : 1 / 60;
    lastTs = now;
    const stiffness = 300;
    const damping = 20;
    const accel = stiffness * (targetX - x) - damping * v;
    v += accel * dt;
    x += v * dt;
    if (Math.abs(targetX - x) < 0.08 && Math.abs(v) < 0.25) {
      x = targetX;
      v = 0;
      applyThumbX(x);
      return;
    }
    applyThumbX(x);
    springRaf = requestAnimationFrame(stepSpring);
  };

  const syncVisual = (theme, { immediate = false } = {}) => {
    const dark = theme === 'dark';
    btn.setAttribute('aria-checked', String(dark));
    targetX = dark ? getTravel() : 0;
    if (immediate || reduceQuery.matches) {
      if (springRaf) {
        cancelAnimationFrame(springRaf);
        springRaf = 0;
      }
      x = targetX;
      v = 0;
      applyThumbX(x);
    } else if (!springRaf) {
      lastTs = 0;
      springRaf = requestAnimationFrame(stepSpring);
    }
  };

  const triggerParticles = (isDark) => {
    if (reduceQuery.matches) return;
    clearTimeout(burstTimer);
    burstHost.textContent = '';
    for (let i = 0; i < 3; i++) {
      const p = document.createElement('span');
      p.className = 'ts-particle';
      p.style.setProperty('--ts-del', `${(i * 0.1).toFixed(2)}s`);
      p.style.setProperty('--ts-dur', isDark ? '0.50s' : `${(0.6 + i * 0.1).toFixed(2)}s`);
      burstHost.appendChild(p);
    }
    burstTimer = setTimeout(() => {
      burstHost.textContent = '';
    }, 1050);
  };

  btn.addEventListener('click', () => {
    const next = getTheme() === 'dark' ? 'light' : 'dark';
    applyTheme(next, { animate: true, persist: true });
    triggerParticles(next === 'dark');
    syncVisual(next);
  });

  window.addEventListener('uav-theme-change', (e) => {
    const next = e.detail && e.detail.theme ? e.detail.theme : getTheme();
    syncVisual(next);
  });

  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    const saved = readSessionTheme();
    if (saved !== getTheme()) {
      applyTheme(saved, { animate: false, persist: false });
      syncVisual(saved, { immediate: true });
    }
  });

  window.addEventListener('resize', () => {
    syncVisual(getTheme(), { immediate: true });
  }, { passive: true });

  // Clear legacy localStorage so closing the tab always resets to dark mode,
  // while keeping the user's choice in sessionStorage while the portfolio stays open.
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    /* ignore storage restrictions */
  }
  const initialTheme = readSessionTheme();
  applyTheme(initialTheme, { animate: false, persist: false });
  syncVisual(initialTheme, { immediate: true });
}
