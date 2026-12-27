/* Compass Field cursor
   A grid of thin needles that all swing to face the pointer. The few nearest it light up in the signal colour;
   the rest around them stay quiet white and fade out with distance. The design is "Compass Field" from HorizonX
   Cursors (horizonx.so/cursors/magnet-lines); this file is a separate, dependency-free implementation written for
   this site.

   - Desktop only: it starts only while the main pointer is fine and can hover (a mouse or a trackpad) and it reads
     mouse events only, so phones and tablets never get the canvas, a listener or a frame. It follows that media
     query live: a 2-in-1 that switches to touch drops the field, and the mouse brings it back.
   - The field is one full-window canvas with pointer-events: none, laid over the whole page (z-index 60, above the
     header at 50), so it shows over the glass cards too and every link and button stays clickable. Near the pointer
     the needles can cross a line of text; set z to 1 in CFG to put the field behind the content instead (it is then
     hidden under the cards).
   - Only the area around the pointer is drawn: a needle farther than CFG.reach from the pointer is not drawn at all,
     and the ones inside it fade out towards that edge, so the rest of the page stays clean.
   - The field is only there while the mouse moves: it fades in when the mouse starts to move and fades away again
     once the mouse has been still for CFG.idle ms, or as soon as the pointer leaves the window. A page that scrolls
     under a resting mouse does not bring it back. Set idle to 0 to keep the field on screen all the time.
   - prefers-reduced-motion: only needles inside REACH follow the pointer; every other needle stays at rest.
   - Frames run only while something moves; once the field has settled the loop sleeps until the next input.
   - CompassCursor.destroy() removes the canvas, every listener and the animation frame; CompassCursor.start()
     brings the field back.
   Tune it in CFG. To remove the cursor from the site, delete this file and run the build again. */
(() => {
  'use strict';

  const CFG = {
    gap: 32,            // px between needles
    reach: 200,         // px around the pointer: the field is drawn only inside it, brighter and longer towards the pointer
    len: 12,            // px, length of a quiet needle (both ends together)
    ease: 0.12,         // share of the remaining turn a needle covers per 60 Hz frame (0.01 to 1)
    lit: 3,             // signal needles: how many of the nearest needles light up (0 to 9)
    color: '#FFFFFF',   // the field
    signal: '#1F9EFF',  // the signal needles
    idle: 900,          // ms the mouse may stay still before the field fades away (0 = it never goes away)
    z: 60               // stacking: over the whole page (the header is 50); 1 = behind the content, under the cards
  };

  const LEVELS = 12;          // brightness steps: the field is stroked as 2 x LEVELS paths, not one per needle
  const MAX_NEEDLES = 9000;   // on very large screens the gap grows to stay under this
  const MAX_LIT = 9;
  const REST = Math.PI / 4;   // bearing of every needle while the pointer is away
  const TAIL = 0.42;          // the south half has this share of the north half's opacity
  const TAU = Math.PI * 2;
  const FINE = '(pointer: fine) and (hover: hover)';
  const REDUCE = '(prefers-reduced-motion: reduce)';

  if (window.CompassCursor) return;
  if (typeof matchMedia !== 'function' || typeof AbortController !== 'function' || typeof Path2D !== 'function') return;

  const GAP = Math.max(4, +CFG.gap || 32);
  const REACH = Math.max(1, +CFG.reach || 200), REACH2 = REACH * REACH;
  const HALF = Math.max(1, +CFG.len || 12) / 2;
  const EASE = Math.min(Math.max(+CFG.ease || 0.12, 0.01), 1);
  const LIT_N = Math.min(Math.max(Math.round(CFG.lit == null ? 3 : +CFG.lit) || 0, 0), MAX_LIT);
  const IDLE = CFG.idle == null || isNaN(+CFG.idle) ? 900 : Math.max(0, +CFG.idle);

  const rgb = (hex) => {
    let h = String(hex).replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    const v = parseInt(h.slice(0, 6), 16);
    return isNaN(v) ? [255, 255, 255] : [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  };
  const rgba = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a.toFixed(3) + ')';
  const DARK_FIELD = rgb(CFG.color), DARK_SIGNAL = rgb(CFG.signal);
  const LIGHT_FIELD = [24, 22, 19], LIGHT_SIGNAL = [10, 108, 214];
  let FIELD = DARK_FIELD, SIGNAL = DARK_SIGNAL;
  const syncThemeColors = () => {
    const light = document.documentElement.dataset.theme === 'light';
    FIELD = light ? LIGHT_FIELD : DARK_FIELD;
    SIGNAL = light ? LIGHT_SIGNAL : DARK_SIGNAL;
  };
  syncThemeColors();

  // One mounted field. Returns the function that removes it again.
  function mount() {
    const cv = document.createElement('canvas');
    const ctx = cv.getContext('2d');
    if (!ctx) return () => {};
    cv.setAttribute('aria-hidden', 'true');
    cv.setAttribute('data-compass-cursor', '');
    cv.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:' + CFG.z;
    document.body.appendChild(cv);

    const ac = new AbortController();
    const on = (target, type, fn) => target.addEventListener(type, fn, { passive: true, signal: ac.signal });
    const motion = matchMedia(REDUCE);

    let reduced = motion.matches;
    let W = 0, H = 0, g = GAP, cols = 0, rows = 0, ox = 0, oy = 0, n = 0;
    let xs = null, ys = null, ang = null, mark = null;       // per needle: position, bearing, "signal needle" flag
    const lit = new Int32Array(MAX_LIT), litD = new Float32Array(MAX_LIT);
    let nLit = 0;
    const P = { x: 0, y: 0, seen: false, inside: false };    // the mouse
    let gx = 0, gy = 0;                                      // the pointer as the field smooths it
    let vis = 0, pres = 0;                                   // how much of the field shows; presence of the pointer
    let awake = false, lastMove = 0, idleT = 0;              // the mouse is moving (so the field shows); idle timer
    let raf = 0, last = 0, lastDt = 1 / 60, dirty = true, relayout = true, dead = false;

    function wake() {
      if (raf || dead) return;
      last = 0;                       // the first frame after a sleep reuses the last measured frame time
      raf = requestAnimationFrame(tick);
    }

    function layout() {
      relayout = false;
      const root = document.documentElement;
      W = root.clientWidth || innerWidth;
      H = root.clientHeight || innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.style.width = W + 'px';              // the canvas box is exactly the space the pointer coordinates live in
      cv.style.height = H + 'px';
      cv.width = Math.max(1, Math.round(W * dpr));
      cv.height = Math.max(1, Math.round(H * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      g = GAP;
      cols = Math.floor(W / g) + 1;
      rows = Math.floor(H / g) + 1;
      while (cols * rows > MAX_NEEDLES) {
        g *= 1.05;
        cols = Math.floor(W / g) + 1;
        rows = Math.floor(H / g) + 1;
      }
      ox = (W - (cols - 1) * g) / 2;
      oy = (H - (rows - 1) * g) / 2;
      n = cols * rows;
      xs = new Float32Array(n);
      ys = new Float32Array(n);
      ang = new Float32Array(n);
      mark = new Uint8Array(n);
      for (let r = 0, i = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++, i++) {
          xs[i] = ox + c * g;
          ys[i] = oy + r * g;
          ang[i] = P.inside ? Math.atan2(P.y - ys[i], P.x - xs[i]) : REST;
        }
      }
      dirty = true;
    }

    // The k needles nearest to (x, y), nearest first. Only the 5 x 5 block of grid cells around it can hold
    // them, so this is at most 25 distance checks.
    function nearest(x, y, k) {
      nLit = 0;
      if (k <= 0 || !n) return;
      const c0 = Math.round((x - ox) / g), r0 = Math.round((y - oy) / g);
      for (let r = r0 - 2; r <= r0 + 2; r++) {
        if (r < 0 || r >= rows) continue;
        for (let c = c0 - 2; c <= c0 + 2; c++) {
          if (c < 0 || c >= cols) continue;
          const i = r * cols + c, dx = xs[i] - x, dy = ys[i] - y, d = dx * dx + dy * dy;
          let j;
          if (nLit < k) j = nLit++;
          else if (d < litD[k - 1]) j = k - 1;
          else continue;
          lit[j] = i;
          litD[j] = d;
          for (; j > 0 && litD[j] < litD[j - 1]; j--) {
            const ti = lit[j]; lit[j] = lit[j - 1]; lit[j - 1] = ti;
            const td = litD[j]; litD[j] = litD[j - 1]; litD[j - 1] = td;
          }
        }
      }
    }

    function paint() {
      if (vis <= 0) { ctx.clearRect(0, 0, W, H); return; }       // the field is away: leave the canvas empty
      if (pres > 0.02) nearest(gx, gy, LIT_N); else nLit = 0;

      // Bucket the quiet needles by brightness: the whole field is 2 x LEVELS strokes.
      const heads = new Array(LEVELS), tails = new Array(LEVELS);
      for (let q = 0; q < nLit; q++) mark[lit[q]] = 1;
      for (let i = 0; i < n; i++) {
        if (mark[i]) continue;
        const x = xs[i], y = ys[i];
        let near = 0;
        if (pres > 0) {
          const ex = gx - x, ey = gy - y, dd = ex * ex + ey * ey;
          if (dd < REACH2) {
            const f = 1 - Math.sqrt(dd) / REACH;
            near = f * f * (3 - 2 * f) * pres;
          }
        }
        const lv = Math.round(near * (LEVELS - 1));
        if (!lv) continue;                       // outside the spot around the pointer: not drawn at all
        const hl = HALF * (1 + 0.5 * lv / (LEVELS - 1));
        const cx = Math.cos(ang[i]) * hl, cy = Math.sin(ang[i]) * hl;
        const hp = heads[lv] || (heads[lv] = new Path2D());
        const tp = tails[lv] || (tails[lv] = new Path2D());
        hp.moveTo(x, y); hp.lineTo(x + cx, y + cy);
        tp.moveTo(x - cx, y - cy); tp.lineTo(x, y);
      }
      for (let q = 0; q < nLit; q++) mark[lit[q]] = 0;

      ctx.clearRect(0, 0, W, H);
      ctx.lineCap = 'butt';
      ctx.lineWidth = 1;
      for (let m = 0; m < LEVELS; m++) {
        if (!heads[m]) continue;
        const t = m / (LEVELS - 1), a = t * t * (3 - 2 * t) * vis;
        ctx.strokeStyle = rgba(FIELD, a);
        ctx.stroke(heads[m]);
        ctx.strokeStyle = rgba(FIELD, a * TAIL);
        ctx.stroke(tails[m]);
      }

      if (nLit) {
        // The nearest needles: full length, north half in the signal colour with a pivot dot, south half quiet.
        const sp = new Path2D(), st = new Path2D(), pv = new Path2D(), fl = HALF * 1.5;
        for (let s = 0; s < nLit; s++) {
          const li = lit[s], lx = xs[li], ly = ys[li];
          const ux = Math.cos(ang[li]) * fl, uy = Math.sin(ang[li]) * fl;
          sp.moveTo(lx, ly); sp.lineTo(lx + ux, ly + uy);
          st.moveTo(lx - ux, ly - uy); st.lineTo(lx, ly);
          pv.moveTo(lx + 1.5, ly); pv.arc(lx, ly, 1.5, 0, TAU);
        }
        ctx.strokeStyle = rgba(FIELD, 0.5 * pres * vis);
        ctx.stroke(st);
        ctx.globalAlpha = pres * vis;
        ctx.strokeStyle = rgba(SIGNAL, 1);
        ctx.lineWidth = 1.5;
        ctx.stroke(sp);
        ctx.fillStyle = rgba(SIGNAL, 1);
        ctx.fill(pv);
        ctx.globalAlpha = 1;
        ctx.lineWidth = 1;
      }
    }

    function tick(now) {
      raf = 0;
      if (dead) return;
      const dt = last ? Math.min((now - last) / 1000, 0.05) : lastDt;
      if (last) lastDt = dt;
      last = now;
      if (relayout) layout();
      if (!P.seen || !n) return;                 // nothing is drawn until the mouse has moved once

      const k60 = (k) => 1 - Math.pow(1 - k, dt * 60);       // frame-rate independent smoothing
      const vis0 = vis, pres0 = pres, gx0 = gx, gy0 = gy, inside = P.inside;
      const show = awake ? 1 : 0;
      vis += (show - vis) * k60(awake ? 0.25 : 0.1);         // quick in, slower out
      if (Math.abs(show - vis) < 0.001) vis = show;
      pres += ((inside ? 1 : 0) - pres) * k60(inside ? 0.12 : 0.06);
      if (Math.abs(pres - (inside ? 1 : 0)) < 0.001) pres = inside ? 1 : 0;
      if (inside) {
        const s = k60(0.35);
        gx += (P.x - gx) * s;
        gy += (P.y - gy) * s;
        if (Math.abs(P.x - gx) < 0.01 && Math.abs(P.y - gy) < 0.01) { gx = P.x; gy = P.y; }
      }

      // Swing every needle toward the pointer (or back to rest). A needle has a north end, so it takes the
      // shortest way round the full circle. With reduced motion only needles inside REACH follow the pointer.
      const e = k60(EASE);
      let moved = 0;
      for (let i = 0; i < n; i++) {
        let target = REST;
        if (inside) {
          const dx = P.x - xs[i], dy = P.y - ys[i], d2 = dx * dx + dy * dy;
          if (d2 < 4) target = ang[i];                       // right under the pointer: hold still
          else if (!reduced || d2 < REACH2) target = Math.atan2(dy, dx);
        }
        let d = target - ang[i];
        d -= TAU * Math.round(d / TAU);
        if (d > 1e-4 || d < -1e-4) {
          let a = ang[i] + d * e;
          if (a > Math.PI || a < -Math.PI) a -= TAU * Math.round(a / TAU);
          ang[i] = a;
          const m = d < 0 ? -d : d;
          if (m > moved) moved = m;
        } else if (d !== 0) {
          ang[i] = target;
        }
      }

      const rest = moved === 0 && vis === vis0 && pres === pres0 && gx === gx0 && gy === gy0;
      if (!rest || dirty) { dirty = false; paint(); }
      if (!rest) raf = requestAnimationFrame(tick);          // settled: nothing changes until new input
    }

    // The mouse has been still for IDLE ms (a move since the timer was set pushes the deadline back): the field goes.
    function hide() {
      idleT = 0;
      const left = IDLE - (performance.now() - lastMove);
      if (left > 30) { idleT = setTimeout(hide, left); return; }
      awake = false;
      wake();
    }

    on(window, 'pointermove', (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;   // touch and pen never drive the field
      if (P.seen && P.inside && e.clientX === P.x && e.clientY === P.y) return;   // same spot again (a scroll can report it): not a move
      P.x = e.clientX;
      P.y = e.clientY;
      if (!P.seen) { P.seen = true; gx = P.x; gy = P.y; }
      else if (vis < 0.02) { gx = P.x; gy = P.y; }              // coming back: the lit needles start at the pointer
      P.inside = true;
      awake = true;
      if (IDLE) {
        lastMove = performance.now();
        if (!idleT) idleT = setTimeout(hide, IDLE);
      }
      wake();
    });
    on(document, 'pointerout', (e) => {
      if (e.relatedTarget || (e.pointerType && e.pointerType !== 'mouse') || !P.inside) return;
      P.inside = false;                                         // the mouse left the window
      if (IDLE) awake = false;                                  // and the field goes with it
      wake();
    });
    on(window, 'resize', () => { relayout = true; wake(); });
    on(window, 'uav-theme-change', () => { syncThemeColors(); dirty = true; wake(); });
    if (motion.addEventListener) on(motion, 'change', () => { reduced = motion.matches; dirty = true; wake(); });
    // "resize" does not fire when a scrollbar appears or goes; the width of the root element does change then.
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { relayout = true; wake(); }) : null;
    if (ro) ro.observe(document.documentElement);

    return function unmount() {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (idleT) clearTimeout(idleT);
      idleT = 0;
      if (ro) ro.disconnect();
      ac.abort();
      cv.remove();
    };
  }

  let life = null, unmount = null;

  function start() {
    if (life) return;
    life = new AbortController();
    const signal = life.signal;
    const begin = () => {
      if (signal.aborted) return;
      const fine = matchMedia(FINE);
      const sync = () => {
        if (fine.matches) { if (!unmount) unmount = mount(); }
        else if (unmount) { unmount(); unmount = null; }
      };
      if (fine.addEventListener) fine.addEventListener('change', sync, { signal });
      sync();
    };
    if (document.body) begin();
    else document.addEventListener('DOMContentLoaded', begin, { once: true, signal });
  }

  function destroy() {
    if (life) life.abort();
    life = null;
    if (unmount) unmount();
    unmount = null;
  }

  window.CompassCursor = { start, destroy };
  start();
})();
