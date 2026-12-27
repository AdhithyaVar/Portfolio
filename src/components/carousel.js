import { navigateCinematic } from './page-transition.js';

/* Stacked-card fanned carousel with carousel-07 drag, velocity inertia, and spring physics.
 * Pure GPU-composited transform/opacity updates; zero external animation library required.
 */

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const interp = (val, inputs, outputs) => {
  if (val <= inputs[0]) return outputs[0];
  const last = inputs.length - 1;
  if (val >= inputs[last]) return outputs[last];
  for (let i = 0; i < last; i++) {
    if (val >= inputs[i] && val <= inputs[i + 1]) {
      const span = inputs[i + 1] - inputs[i];
      const t = span > 1e-6 ? (val - inputs[i]) / span : 0;
      return outputs[i] + (outputs[i + 1] - outputs[i]) * t;
    }
  }
  return outputs[last];
};

const getBaseConfig = (width) => {
  if (width < 640) {
    return {
      distanceDivisor: 120,
      velocityDivisor: 500,
      sensitivity: 180,
      xMultiplier: 95,
      yMultiplier: 22,
      rotationMultiplier: 8,
      scaleReduction: 0.06,
    };
  }
  if (width < 1024) {
    return {
      distanceDivisor: 160,
      velocityDivisor: 650,
      sensitivity: 220,
      xMultiplier: 165,
      yMultiplier: 34,
      rotationMultiplier: 10,
      scaleReduction: 0.09,
    };
  }
  return {
    distanceDivisor: 200,
    velocityDivisor: 800,
    sensitivity: 250,
    xMultiplier: 245,
    yMultiplier: 44,
    rotationMultiplier: 11,
    scaleReduction: 0.12,
  };
};

// Spring constants matching carousel-07.tsx
const SPRING_STIFFNESS = 200;
const SPRING_DAMPING = 30;
const SPRING_MASS = 1;

export function initProjectCarousel() {
  const root = document.getElementById('project-carousel');
  if (!root) return;
  const slides = Array.from(root.querySelectorAll('.project-slide'));
  const n = slides.length;
  if (!n) return;

  const prevBtn = root.querySelector('[data-pc="prev"]');
  const nextBtn = root.querySelector('[data-pc="next"]');
  const count = root.querySelector('.pc-count');
  const dotsBox = root.querySelector('.pc-dots');
  const status = root.querySelector('.pc-status');
  const viewport = root.querySelector('.pc-viewport');

  const dims = slides.map((s) => s.querySelector('.pc-dim'));
  const heads = slides.map((s) => s.querySelector('.ps-head'));
  const bodies = slides.map((s) => s.querySelector('.ps-body'));
  const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const fineHoverQuery = window.matchMedia('(hover: hover) and (pointer: fine)');
  const two = (v) => (v < 10 ? '0' : '') + v;
  const headingOf = (s) => {
    const h = s.querySelector('h3');
    return h ? h.textContent.trim() : '';
  };
  const wrapIndex = (i) => ((i % n) + n) % n;

  // Build pagination dots
  const dots = slides.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pc-dot';
    b.setAttribute('aria-label', `Project ${i + 1}: ${headingOf(s)}`);
    b.addEventListener('click', () => goToSlide(i));
    dotsBox.appendChild(b);
    return b;
  });

  function rememberInUrl(id) {
    try {
      if (location.hash !== `#${id}`) history.replaceState(history.state, '', `#${id}`);
    } catch {
      /* ignore */
    }
  }

  // Responsive layout config (clamps xMultiplier cleanly inside .work-content on desktop)
  let config = getBaseConfig(window.innerWidth);
  let lastTotalH = 0;
  const measureStage = () => {
    const base = getBaseConfig(window.innerWidth);
    const vpW = viewport.clientWidth || window.innerWidth;
    const cardW = slides[0] ? slides[0].offsetWidth : 520;
    // Fan wide across the centered stage while keeping tilted side cards inside the viewport
    const fittedX = Math.min(base.xMultiplier, Math.max(66, vpW * 0.5 - cardW * 0.48));
    config = { ...base, xMultiplier: fittedX };

    // Size viewport height to tallest card + vertical arc drop & tilt corner clearance
    let maxCardH = 0;
    for (const s of slides) {
      if (s.offsetHeight > maxCardH) maxCardH = s.offsetHeight;
    }
    const rotRad = (base.rotationMultiplier * Math.PI) / 180;
    const cornerExtra = Math.sin(rotRad) * (cardW * 0.35);
    const totalH = Math.ceil(maxCardH + base.yMultiplier * 1.35 + cornerExtra + 28);
    if (totalH !== lastTotalH) {
      lastTotalH = totalH;
      viewport.style.setProperty('--pc-h', `${totalH}px`);
    }
  };

  // Continuous motion state (matches carousel-07 scrollProgress MotionValue)
  let index = Math.max(0, slides.findIndex((s) => s.classList.contains('is-active')));
  const fromHash = () => {
    const id = (location.hash || '').replace(/^#/, '');
    return slides.findIndex((s) => s.id === id);
  };
  const hashStart = fromHash();
  if (hashStart >= 0) index = hashStart;

  let progress = index;
  let target = index;
  let velocity = 0;
  let rafId = 0;
  let lastMs = 0;
  let dragging = false;
  // Subtle peek state for hovered inactive side cards (mouse/fine pointer only)
  let hoveredIndex = -1;
  const hoverVals = slides.map(() => 0);

  const renderCards = () => {
    const reduce = reduceQuery.matches;
    const half = n / 2;

    for (let i = 0; i < n; i++) {
      const s = slides[i];
      let o = (i - progress) % n;
      if (o > half) o -= n;
      if (o < -half) o += n;
      const absO = Math.abs(o);

      if (reduce) {
        const on = i === index;
        s.style.transform = 'translate3d(-50%, -50%, 0)';
        s.style.opacity = on ? '1' : '0';
        s.style.zIndex = on ? '100' : '1';
        s.style.visibility = on ? 'visible' : 'hidden';
        if (dims[i]) dims[i].style.opacity = '0';
        if (heads[i]) heads[i].style.opacity = on ? '1' : '0';
        if (bodies[i]) bodies[i].style.opacity = on ? '1' : '0';
        continue;
      }

      // Scale hover peek by how far off-center the card sits so active center card never shifts
      const sideFactor = clamp((absO - 0.15) / 0.65, 0, 1);
      const h = hoverVals[i] * sideFactor;

      const x = o * config.xMultiplier + (o >= 0 ? h * 14 : -h * 14);
      const baseRotate = absO < 0.05 ? 0 : o * config.rotationMultiplier;
      const rotate = baseRotate * (1 - h * 0.28);
      const baseY = absO < 0.05 ? 0 : absO * config.yMultiplier;
      const y = baseY - h * 26;
      const scale = 1 - absO * config.scaleReduction + h * 0.038;
      const opacity = interp(o, [-half, -half + 0.5, 0, half - 0.5, half], [0, 1, 1, 1, 0]);
      // Keep hovered side card tucked behind the active center card (94 < 100)
      const zIndex = Math.round(100 - absO * 10) + (h > 0.05 ? 4 : 0);

      s.style.transform = `translate3d(-50%, -50%, 0) translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) rotate(${rotate.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
      s.style.opacity = opacity.toFixed(3);
      s.style.zIndex = String(Math.min(zIndex, i === index ? 100 : 96));
      s.style.visibility = opacity < 0.01 ? 'hidden' : 'visible';

      if (dims[i]) {
        const baseDim = interp(o, [-2, -0.5, 0, 0.5, 2], [0.48, 0.16, 0, 0.16, 0.48]);
        const dimOpacity = baseDim * (1 - h * 0.55);
        dims[i].style.opacity = dimOpacity.toFixed(3);
      }
      if (heads[i]) {
        // Keep title subtly visible on side cards, gently brighter on peek, crisp 1.0 on center card
        const baseHeadOp = interp(o, [-1.1, -0.5, 0, 0.5, 1.1], [0.35, 0.55, 1, 0.55, 0.35]);
        const headOp = baseHeadOp + (0.86 - baseHeadOp) * h;
        heads[i].style.opacity = clamp(headOp, 0, 1).toFixed(3);
      }
      if (bodies[i]) {
        // Matches carousel-07 description reveal: [-0.5, 0, 0.5] -> [0, 1, 0]
        const bodyOp = interp(o, [-0.5, 0, 0.5], [0, 1, 0]);
        bodies[i].style.opacity = bodyOp.toFixed(3);
      }
    }
  };

  const stopAnim = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const ensureLoop = () => {
    if (reduceQuery.matches) return;
    if (!rafId) {
      lastMs = performance.now();
      rafId = requestAnimationFrame(stepSpring);
    }
  };

  const stepSpring = (nowMs) => {
    const rawDt = lastMs ? (nowMs - lastMs) / 1000 : 1 / 60;
    lastMs = nowMs;
    const clampedDt = Math.min(rawDt, 0.05);

    if (!dragging) {
      // Substepped semi-implicit Euler for rock-solid spring parity across 30Hz–240Hz
      const substeps = Math.max(1, Math.ceil(clampedDt / (1 / 240)));
      const h = clampedDt / substeps;
      for (let s = 0; s < substeps; s++) {
        const disp = progress - target;
        const accel = (-SPRING_STIFFNESS * disp - SPRING_DAMPING * velocity) / SPRING_MASS;
        velocity += accel * h;
        progress += velocity * h;
      }
    }

    // Smoothly ease per-card hover peek (snappy ~180ms exponential response)
    const hoverAlpha = 1 - Math.exp(-14 * clampedDt);
    let hoverSettled = true;
    for (let i = 0; i < n; i++) {
      const goal = !dragging && fineHoverQuery.matches && i === hoveredIndex && i !== index ? 1 : 0;
      const diff = goal - hoverVals[i];
      if (Math.abs(diff) > 0.002) {
        hoverVals[i] += diff * hoverAlpha;
        hoverSettled = false;
      } else {
        hoverVals[i] = goal;
      }
    }

    const springSettled =
      dragging || (Math.abs(target - progress) < 0.0005 && Math.abs(velocity) < 0.001);
    if (!dragging && Math.abs(target - progress) < 0.0005 && Math.abs(velocity) < 0.001) {
      progress = target;
      velocity = 0;
    }

    renderCards();
    if (springSettled && hoverSettled && !dragging) {
      rafId = 0;
      return;
    }
    rafId = requestAnimationFrame(stepSpring);
  };

  const startSpring = (newTarget, initialVelocity = null) => {
    target = newTarget;
    if (initialVelocity !== null) velocity = initialVelocity;
    if (reduceQuery.matches) {
      stopAnim();
      progress = target;
      velocity = 0;
      for (let i = 0; i < n; i++) hoverVals[i] = 0;
      renderCards();
      return;
    }
    ensureLoop();
  };

  const FOCUSABLE = 'a[href], button';
  function commitActive(rawTarget, announce) {
    const next = wrapIndex(Math.round(rawTarget));
    const changed = next !== index || !root.__shown;
    const old = slides[index];
    const ae = document.activeElement;
    const carry =
      changed && root.__shown && old && ae && old !== slides[next] && old.contains(ae)
        ? Array.from(old.querySelectorAll(FOCUSABLE)).indexOf(ae)
        : null;
    const wasShown = !!root.__shown;
    index = next;
    root.__shown = true;

    slides.forEach((s, k) => {
      const on = k === index;
      s.classList.toggle('is-active', on);
      // Keep inactive card shell clickable so users can click a peeking side card to focus it,
      // while making its inner links/body inert and unfocusable for keyboard/AT safety.
      if (bodies[k] && 'inert' in bodies[k]) bodies[k].inert = !on;
      s.querySelectorAll(FOCUSABLE).forEach((el) => {
        el.tabIndex = on ? 0 : -1;
      });
      if (on) s.removeAttribute('aria-hidden');
      else s.setAttribute('aria-hidden', 'true');
    });
    dots.forEach((d, k) => {
      if (k === index) d.setAttribute('aria-current', 'true');
      else d.removeAttribute('aria-current');
    });
    if (carry !== null) {
      const items = slides[index].querySelectorAll(FOCUSABLE);
      const focusTarget = items[carry] || items[0];
      if (focusTarget) focusTarget.focus({ preventScroll: true });
    }
    count.textContent = `${two(index + 1)} / ${two(n)}`;
    if (announce !== false) {
      status.textContent = `Project ${index + 1} of ${n}: ${headingOf(slides[index])}`;
    }
    if (changed) {
      if (hoveredIndex === index) hoveredIndex = -1;
      if (wasShown) rememberInUrl(slides[index].id);
      document.dispatchEvent(
        new CustomEvent('projectchange', {
          detail: {
            index,
            id: slides[index].id.replace(/^project-/, ''),
            model: slides[index].getAttribute('data-model'),
          },
        })
      );
    }
  }

  // Hover peek listeners on each card (fine pointer only; clears during drag)
  slides.forEach((s, i) => {
    s.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch' || !fineHoverQuery.matches || reduceQuery.matches || dragging) {
        return;
      }
      if (i === index) {
        if (hoveredIndex !== -1) {
          hoveredIndex = -1;
          ensureLoop();
        }
        return;
      }
      hoveredIndex = i;
      ensureLoop();
    });
    s.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'touch') return;
      if (hoveredIndex === i) {
        hoveredIndex = -1;
        ensureLoop();
      }
    });
  });

  // Shortest wrapped shift to slide `i`
  const goToSlide = (i, announce = true) => {
    const desired = wrapIndex(i);
    const curBase = Math.round(target);
    const curWrapped = wrapIndex(curBase);
    let delta = desired - curWrapped;
    if (delta > n / 2) delta -= n;
    if (delta < -n / 2) delta += n;
    const nextTarget = curBase + delta;
    commitActive(nextTarget, announce);
    startSpring(nextTarget);
  };

  const stepBy = (delta) => {
    const nextTarget = Math.round(target) + delta;
    commitActive(nextTarget, true);
    startSpring(nextTarget);
  };

  prevBtn.addEventListener('click', () => stepBy(-1));
  nextBtn.addEventListener('click', () => stepBy(1));

  // Keyboard navigation (arrows, Home, End)
  root.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      stepBy(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepBy(-1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      goToSlide(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      goToSlide(n - 1);
    }
  });

  // Pointer drag gesture with momentum velocity & click-on-side-card support
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastT = 0;
  let startProgress = 0;
  let vxPxPerSec = 0;
  let isHorizontalDrag = false;
  let suppressClick = false;
  let pressedSlideIndex = -1;

  viewport.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // Allow direct clicks on links/buttons in the active card without capturing drag
    if (e.target.closest('a, button')) return;
    if (reduceQuery.matches) return;

    const card = e.target.closest('.project-slide');
    pressedSlideIndex = card ? slides.indexOf(card) : -1;

    pointerId = e.pointerId;
    startX = lastX = e.clientX;
    startY = e.clientY;
    lastT = performance.now();
    vxPxPerSec = 0;
    isHorizontalDrag = false;
    startProgress = progress;
    stopAnim();
  });

  viewport.addEventListener('pointermove', (e) => {
    if (pointerId === null || e.pointerId !== pointerId) return;
    const dxTotal = e.clientX - startX;
    const dyTotal = e.clientY - startY;

    if (!isHorizontalDrag) {
      if (Math.abs(dxTotal) < 5 && Math.abs(dyTotal) < 5) return;
      // Let vertical touch scrolling win if gesture is mainly vertical
      if (e.pointerType !== 'mouse' && Math.abs(dyTotal) > Math.abs(dxTotal) * 1.1) {
        pointerId = null;
        startSpring(target);
        return;
      }
      isHorizontalDrag = true;
      dragging = true;
      hoveredIndex = -1;
      viewport.classList.add('is-dragging');
      ensureLoop();
      try {
        viewport.setPointerCapture(pointerId);
      } catch {
        /* ignore */
      }
    }

    const now = performance.now();
    const dx = e.clientX - lastX;
    const dt = Math.max(0.001, (now - lastT) / 1000);
    const instantVx = dx / dt;
    vxPxPerSec = vxPxPerSec * 0.55 + instantVx * 0.45;
    lastX = e.clientX;
    lastT = now;

    // 1:1 follow matching carousel-07: delta = -info.delta.x / config.sensitivity
    progress += -dx / config.sensitivity;
    renderCards();
  });

  const finishDrag = (e) => {
    if (pointerId === null || e.pointerId !== pointerId) return;
    const wasDragged = isHorizontalDrag;
    const dragDistance = e.clientX - startX;
    const sideCard = pressedSlideIndex;
    const stalePointer = performance.now() - lastT > 100;

    if (viewport.hasPointerCapture && viewport.hasPointerCapture(pointerId)) {
      try {
        viewport.releasePointerCapture(pointerId);
      } catch {
        /* ignore */
      }
    }
    pointerId = null;
    dragging = false;
    isHorizontalDrag = false;
    viewport.classList.remove('is-dragging');

    if (wasDragged) {
      suppressClick = true;
      setTimeout(() => {
        suppressClick = false;
      }, 60);

      // Exact carousel-07 release shift formula (zero velocity if user paused before releasing)
      const releaseVx = stalePointer ? 0 : vxPxPerSec;
      const distanceShift = -dragDistance / config.distanceDivisor;
      const velocityShift = -releaseVx / config.velocityDivisor;
      let totalShift = Math.round(distanceShift + velocityShift);
      totalShift = clamp(totalShift, -3, 3);

      const nextTarget = Math.round(startProgress) + totalShift;
      commitActive(nextTarget, true);
      startSpring(nextTarget, (-releaseVx / config.sensitivity) * 0.35);
    } else if (sideCard >= 0 && sideCard !== index) {
      // Clicking a peeking side card fans it smoothly into center focus
      goToSlide(sideCard, true);
    } else if (Math.abs(progress - target) > 0.0005) {
      startSpring(target);
    }
  };

  viewport.addEventListener('pointerup', finishDrag);
  viewport.addEventListener('pointercancel', finishDrag);

  // Prevent accidental link activation right after a drag gesture
  viewport.addEventListener(
    'click',
    (e) => {
      if (suppressClick) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );

  // Sync deep-link hash changes
  window.addEventListener('hashchange', () => {
    const k = fromHash();
    if (k >= 0) goToSlide(k, true);
  });

  // Cinematic shutter transition before opening a project details page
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
    const a = e.target && e.target.closest ? e.target.closest('a.ps-details') : null;
    if (!a || a.target) return;
    e.preventDefault();
    navigateCinematic(a.href);
  });

  // Initial measure + render + resize observers
  commitActive(index, false);
  measureStage();
  renderCards();

  let resizeRaf = 0;
  const scheduleMeasure = () => {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      measureStage();
      renderCards();
    });
  };
  window.addEventListener('resize', scheduleMeasure, { passive: true });
  let ro = null;
  if (window.ResizeObserver) {
    ro = new ResizeObserver(scheduleMeasure);
    ro.observe(viewport);
  }
  window.addEventListener('pagehide', (e) => {
    if (e.persisted) return;
    stopAnim();
    if (resizeRaf) cancelAnimationFrame(resizeRaf);
    window.removeEventListener('resize', scheduleMeasure);
    if (ro) ro.disconnect();
  });
  reduceQuery.addEventListener('change', () => {
    stopAnim();
    progress = target;
    velocity = 0;
    hoveredIndex = -1;
    for (let i = 0; i < n; i++) hoverVals[i] = 0;
    renderCards();
  });

  window.ProjectSlides = {
    show: (i, announce) => goToSlide(i, announce !== false),
    current: () => index,
    count: n,
  };
}
