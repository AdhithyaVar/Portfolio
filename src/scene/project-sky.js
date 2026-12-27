/* Lightweight 2D Canvas night sky (twinkling stars + shooting stars) for project detail pages.
 * Shares the main page's monochrome warm-ivory aesthetic without opening a second WebGL context.
 */

import { isLowEndDevice } from '../utils/device.js';

export function initProjectSky() {
  if (typeof document === 'undefined' || !document.body) return;
  const reduceQuery = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : { matches: false, addEventListener: null, removeEventListener: null };

  const lowEnd = isLowEndDevice();

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'pp-sky';
  canvas.style.cssText =
    'position:fixed;inset:0;width:100%;height:100%;z-index:0;pointer-events:none;';
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  document.body.insertBefore(canvas, document.body.firstChild);

  let seed = 0x7f4a7c15;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const STAR_COUNT = lowEnd ? 320 : 760;
  const stars = Array.from({ length: STAR_COUNT }, () => {
    const tier = rand();
    return {
      u: rand(),
      v: rand(),
      r: tier > 0.91 ? 1.15 + rand() * 0.95 : 0.45 + rand() * 0.65,
      a: tier > 0.91 ? 0.68 + rand() * 0.28 : 0.2 + rand() * 0.44,
      p: rand() * Math.PI * 2,
      s: 0.55 + rand() * 1.45,
      d: 0.25 + rand() * 0.75,
    };
  });

  const meteors = [
    { active: false, wait: 0.5, age: 0, dur: 0.85, x: 0, y: 0, dx: 1, dy: 0.4, spd: 520, len: 140 },
    { active: false, wait: 1.5, age: 0, dur: 0.78, x: 0, y: 0, dx: 1, dy: 0.36, spd: 580, len: 160 },
    { active: false, wait: 2.7, age: 0, dur: 0.9, x: 0, y: 0, dx: 1, dy: 0.42, spd: 500, len: 135 },
    { active: false, wait: 3.8, age: 0, dur: 0.82, x: 0, y: 0, dx: 1, dy: 0.38, spd: 600, len: 170 },
  ];

  let W = 0;
  let H = 0;
  let px = 0;
  let py = 0;
  let sx = 0;
  let sy = 0;
  let rafId = 0;
  let resizeRaf = 0;
  let disposed = false;
  const startMs = performance.now();
  let lastMs = startMs;

  const resize = () => {
    W = window.innerWidth;
    H = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, lowEnd ? 1.5 : 2);
    canvas.width = Math.max(1, Math.round(W * dpr));
    canvas.height = Math.max(1, Math.round(H * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (reduceQuery.matches) drawFrame(0, 0);
  };

  const onResize = () => {
    if (disposed || resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      if (!disposed) resize();
    });
  };

  const spawn = (m) => {
    const goRight = rand() > 0.25;
    const angle = goRight ? 0.28 + rand() * 0.26 : Math.PI - (0.28 + rand() * 0.26);
    m.dx = Math.cos(angle);
    m.dy = Math.sin(angle);
    m.x = goRight ? rand() * W * 0.78 : W * (0.22 + rand() * 0.78);
    m.y = rand() * H * 0.58;
    m.spd = Math.max(380, W * (0.38 + rand() * 0.22));
    m.dur = 0.65 + rand() * 0.45;
    m.len = Math.max(95, W * (0.09 + rand() * 0.08));
    m.age = 0;
    m.active = true;
  };

  let isLight = document.documentElement.dataset.theme === 'light';

  const drawFrame = (t, dt) => {
    ctx.clearRect(0, 0, W, H);
    const scrollOff = (window.scrollY || 0) * 0.08;
    const starRgb = isLight ? '0,0,0' : '236,232,225';
    const starMul = isLight ? 0.95 : 1;
    const starRMul = isLight ? 1.25 : 1;

    if (!isLight) {
      for (let i = 0; i < STAR_COUNT; i++) {
        const st = stars[i];
        const tw = dt > 0 ? 0.64 + 0.36 * Math.sin(t * st.s + st.p) : 0.85;
        let x = st.u * W - sx * st.d * 18;
        let y = (st.v * H - scrollOff * st.d - sy * st.d * 14) % H;
        if (x < 0) x += W;
        else if (x >= W) x -= W;
        if (y < 0) y += H;

        ctx.fillStyle = `rgba(${starRgb},${Math.min(1, st.a * tw * starMul).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, st.r * starRMul, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (dt <= 0) return;

    ctx.lineCap = 'round';
    for (let i = 0; i < meteors.length; i++) {
      const m = meteors[i];
      if (!m.active) {
        m.wait -= dt;
        if (m.wait <= 0) spawn(m);
        continue;
      }
      m.age += dt;
      const u = m.age / m.dur;
      if (u >= 1) {
        m.active = false;
        m.wait = 0.8 + rand() * 2.2;
        continue;
      }
      const env = Math.sin(Math.PI * u);
      const hx = m.x + m.dx * m.spd * m.age;
      const hy = m.y + m.dy * m.spd * m.age;
      const tailLen = m.len * (0.45 + 0.55 * env);
      const tx = hx - m.dx * tailLen;
      const ty = hy - m.dy * tailLen;

      const grad = ctx.createLinearGradient(hx, hy, tx, ty);
      if (isLight) {
        grad.addColorStop(0, `rgba(0,0,0,${Math.min(1, env * 0.88).toFixed(3)})`);
        grad.addColorStop(0.32, `rgba(20,20,20,${Math.min(1, env * 0.45).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(20,20,20,0)');
      } else {
        grad.addColorStop(0, `rgba(250,247,240,${(env * 0.9).toFixed(3)})`);
        grad.addColorStop(0.3, `rgba(236,232,225,${(env * 0.42).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(236,232,225,0)');
      }
      ctx.strokeStyle = grad;
      ctx.lineWidth = isLight ? 1.65 : 1.4;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(tx, ty);
      ctx.stroke();

      ctx.fillStyle = isLight
        ? `rgba(0,0,0,${Math.min(1, env * 0.95).toFixed(3)})`
        : `rgba(255,252,246,${(env * 0.95).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(hx, hy, isLight ? 2.3 : 1.9, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  const tick = (now) => {
    rafId = 0;
    if (disposed || document.hidden || reduceQuery.matches) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - lastMs) / 1000));
    lastMs = now;
    const t = (now - startMs) / 1000;
    sx += (px - sx) * Math.min(1, dt * 4);
    sy += (py - sy) * Math.min(1, dt * 4);
    drawFrame(t, dt);
    rafId = requestAnimationFrame(tick);
  };

  const startLoop = () => {
    if (disposed || document.hidden || reduceQuery.matches || rafId) return;
    lastMs = performance.now();
    rafId = requestAnimationFrame(tick);
  };

  const stopLoop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const onMove = (e) => {
    if (e.pointerType === 'touch') return;
    px = e.clientX / Math.max(1, W) - 0.5;
    py = e.clientY / Math.max(1, H) - 0.5;
  };
  const onLeave = () => {
    px = 0;
    py = 0;
  };
  const onVis = () => {
    if (document.hidden) stopLoop();
    else startLoop();
  };
  const onMotion = () => {
    if (reduceQuery.matches) {
      stopLoop();
      drawFrame(0, 0);
    } else {
      startLoop();
    }
  };
  const onTheme = (e) => {
    isLight = (e.detail ? e.detail.theme : document.documentElement.dataset.theme) === 'light';
    if (reduceQuery.matches) drawFrame(0, 0);
  };
  const onPageHide = (e) => {
    if (e.persisted) {
      stopLoop();
    } else {
      dispose();
    }
  };
  const onPageShow = (e) => {
    if (e.persisted && !disposed) {
      if (reduceQuery.matches) drawFrame(0, 0);
      else startLoop();
    }
  };

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    stopLoop();
    if (resizeRaf) {
      cancelAnimationFrame(resizeRaf);
      resizeRaf = 0;
    }
    window.removeEventListener('resize', onResize);
    window.removeEventListener('pointermove', onMove);
    document.documentElement.removeEventListener('pointerleave', onLeave);
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('uav-theme-change', onTheme);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('pageshow', onPageShow);
    if (reduceQuery.removeEventListener) reduceQuery.removeEventListener('change', onMotion);
    canvas.remove();
  };

  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('uav-theme-change', onTheme);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);
  if (reduceQuery.addEventListener) reduceQuery.addEventListener('change', onMotion);

  resize();
  if (reduceQuery.matches) drawFrame(0, 0);
  else startLoop();
}
