/* Part-name callouts for the project models: hover or tap near the particles of a part, or focus the panel
 * and step through the parts with the arrow keys. Escape hides the label.
 * Listeners go through the caller's `listen`, so they are removed with the rest of the stage. */

import { clamp } from '../utils/device.js';
import { CAMERA_Z } from './scene-constants.js';

export function createPartLabels({
  built,
  positions,
  particleCount,
  host,
  camera,
  uniforms,
  reducedMotion,
  listen,
  isReady,
  hasFailed,
  draw,
  modelName,
}) {
  const html = document.documentElement;

  /* Interactive part-name callouts */
  const LABELS = built.labels || {};
  const GID = built.ids || [];
  const named = [];
  for (let i = 0; i < particleCount; i++) {
    const g = built.groups[i];
    if (g && LABELS[GID[g - 1]]) named.push(i);
  }
  const HN = named.length;
  const hx = new Float32Array(HN);
  const hy = new Float32Array(HN);
  const hz = new Float32Array(HN);
  const hg = new Uint8Array(HN);
  for (let k = 0; k < HN; k++) {
    const i = named[k];
    hx[k] = positions[i * 3];
    hy[k] = positions[i * 3 + 1];
    hz[k] = positions[i * 3 + 2];
    hg[k] = built.groups[i];
  }
  const BACK = new Uint8Array(GID.length + 1);
  for (const n of built.back || []) {
    const g = GID.indexOf(n) + 1;
    if (g) BACK[g] = 1;
  }
  const REACH = { mouse: 24, pen: 28, touch: 40 };
  const KEEP = 64;
  const STICK = 8;
  const BACK_GAP = 8;
  const GAP = 46;
  const TAP_MS = 2600;
  const LEAVE_MS = 140;

  let tip = null;
  let tipBox = null;
  let tipName = null;
  let tipNote = null;
  let tipDot = null;
  let tipLine = null;
  if (HN) {
    const make = (cls, parent) => {
      const e = document.createElement('span');
      e.className = cls;
      parent.appendChild(e);
      return e;
    };
    tip = document.createElement('div');
    tip.className = 'pp-tip';
    tip.setAttribute('aria-hidden', 'true');
    tip.setAttribute('data-on', '0');
    host.appendChild(tip);
    tipLine = make('pp-tip-line', tip);
    tipDot = make('pp-tip-dot', tip);
    tipBox = make('pp-tip-box', tip);
    tipName = make('pp-tip-name', tipBox);
    tipNote = make('pp-tip-note', tipBox);
  }

  const ptr = { on: false, x: 0, y: 0, type: 'mouse' };
  const spot = { x: 0, y: 0 };
  const place = { x: 0, y: 0 };
  const P = { c1: 1, s1: 0, c2: 1, s2: 0, k: 1, p0: 1, p5: 1, w: 1, h: 1 };
  let shown = null;
  let hotE = 0;
  let leaveAt = 0;
  let tapTimer = 0;
  let leaveTimer = 0;
  let tapDown = null;
  let boxW = 0;
  let boxH = 0;
  let drawnKey = '';
  let snap = true;

  const setProj = () => {
    const e = camera.projectionMatrix.elements;
    P.c1 = Math.cos(uniforms.uRot.value.x);
    P.s1 = Math.sin(uniforms.uRot.value.x);
    P.c2 = Math.cos(uniforms.uRot.value.y);
    P.s2 = Math.sin(uniforms.uRot.value.y);
    P.k = uniforms.uK.value;
    P.p0 = e[0];
    P.p5 = e[5];
    P.w = host.clientWidth;
    P.h = host.clientHeight;
  };
  const project = (k, out) => {
    const x1 = P.c1 * hx[k] + P.s1 * hz[k];
    const z1 = -P.s1 * hx[k] + P.c1 * hz[k];
    const y2 = P.c2 * hy[k] - P.s2 * z1;
    const z2 = P.s2 * hy[k] + P.c2 * z1;
    const f = (0.5 * P.k) / (CAMERA_Z - z2 * P.k);
    out.x = (0.5 + x1 * f * P.p0) * P.w;
    out.y = (0.5 - y2 * f * P.p5) * P.h;
  };
  const hitTest = (mx, my, reach, sg) => {
    setProj();
    const r2 = reach * reach;
    let bestF = r2;
    let fk = -1;
    let bestB = r2;
    let bk = -1;
    let bestS = r2;
    let sk = -1;
    for (let k = 0; k < HN; k++) {
      const x1 = P.c1 * hx[k] + P.s1 * hz[k];
      const z1 = -P.s1 * hx[k] + P.c1 * hz[k];
      const y2 = P.c2 * hy[k] - P.s2 * z1;
      const z2 = P.s2 * hy[k] + P.c2 * z1;
      const f = (0.5 * P.k) / (CAMERA_Z - z2 * P.k);
      const dx = (0.5 + x1 * f * P.p0) * P.w - mx;
      const dy = (0.5 - y2 * f * P.p5) * P.h - my;
      const d2 = dx * dx + dy * dy;
      if (BACK[hg[k]]) {
        if (d2 < bestB) {
          bestB = d2;
          bk = k;
        }
      } else if (d2 < bestF) {
        bestF = d2;
        fk = k;
      }
      if (d2 < bestS && hg[k] === sg) {
        bestS = d2;
        sk = k;
      }
    }
    const behind = bk >= 0 && (fk < 0 || Math.sqrt(bestB) + BACK_GAP < Math.sqrt(bestF));
    const w = behind ? bk : fk;
    return w < 0
      ? null
      : {
          k: w,
          g: hg[w],
          d: Math.sqrt(behind ? bestB : bestF),
          sk,
          sd: sk < 0 ? Infinity : Math.sqrt(bestS),
        };
  };

  /* Keyboard: the labelled parts in the order the model lists them. */
  const order = Object.keys(LABELS)
    .map((key) => GID.indexOf(key) + 1)
    .filter((g) => g && hg.includes(g));
  let keyAt = -1;
  let live = null;
  if (tip && order.length) {
    live = document.createElement('span');
    live.className = 'pp-live';
    live.setAttribute('role', 'status');
    host.appendChild(live);
    host.removeAttribute('aria-hidden');
    host.setAttribute('role', 'group');
    host.setAttribute('tabindex', '0');
    host.setAttribute('aria-label', `${modelName}, 3D model. Use the arrow keys to name its parts.`);
  }
  /* The particle of a part that sits closest to the middle of that part on screen. */
  const middleOf = (g) => {
    setProj();
    const q = { x: 0, y: 0 };
    const own = [];
    let cx = 0;
    let cy = 0;
    for (let k = 0; k < HN; k++) {
      if (hg[k] !== g) continue;
      project(k, q);
      own.push([k, q.x, q.y]);
      cx += q.x;
      cy += q.y;
    }
    cx /= own.length;
    cy /= own.length;
    const far = ([, x, y]) => (x - cx) ** 2 + (y - cy) ** 2;
    return own.reduce((best, p) => (far(p) < far(best) ? p : best))[0];
  };

  const setShown = (g, k, src) => {
    const swap = !shown || shown.g !== g;
    if (!shown) snap = true;
    shown = { g, k, src };
    if (swap) {
      const text = LABELS[GID[g - 1]];
      tipName.textContent = text[0];
      tipNote.textContent = text[1] || '';
      tipNote.style.display = text[1] ? '' : 'none';
      boxW = tipBox.offsetWidth;
      boxH = tipBox.offsetHeight;
      uniforms.uHot.value = g;
    }
    tip.setAttribute('data-on', '1');
  };
  const clearShown = () => {
    clearTimeout(tapTimer);
    clearTimeout(leaveTimer);
    leaveAt = 0;
    if (shown) {
      shown = null;
      tip.setAttribute('data-on', '0');
    }
  };
  const placeTip = (dt) => {
    setProj();
    project(shown.k, spot);
    if (snap || !(dt > 0)) {
      place.x = spot.x;
      place.y = spot.y;
      snap = false;
    } else {
      const f = Math.min(1, dt * 14);
      place.x += (spot.x - place.x) * f;
      place.y += (spot.y - place.y) * f;
    }
    const x = place.x;
    const y = place.y;
    let dx = x - P.w / 2;
    let dy = y - P.h / 2;
    let dl = Math.hypot(dx, dy);
    if (dl < 40) {
      dx = 0.62;
      dy = -0.78;
      dl = 1;
    }
    const ux = dx / dl;
    const uy = dy / dl;
    const sx = ux >= 0 ? 1 : -1;
    const sy = uy >= 0 ? 1 : -1;
    const beside = (s) => [s > 0 ? x + GAP : x - GAP - boxW, y + uy * GAP * 0.5 - boxH / 2];
    const above = (s) => [x - boxW / 2 + ux * GAP * 0.5, s > 0 ? y + GAP : y - GAP - boxH];
    const order =
      Math.abs(ux) >= Math.abs(uy) * 0.7
        ? [beside(sx), above(sy), beside(-sx), above(-sy)]
        : [above(sy), beside(sx), above(-sy), beside(-sx)];
    const clear = (c) =>
      c[0] >= 6 &&
      c[1] >= 6 &&
      c[0] + boxW <= P.w - 6 &&
      c[1] + boxH <= P.h - 6 &&
      Math.hypot(clamp(x, c[0], c[0] + boxW) - x, clamp(y, c[1], c[1] + boxH) - y) >= 14;
    const pick = order.find(clear) || order[0];
    const bx = clamp(pick[0], 6, P.w - boxW - 6);
    const by = clamp(pick[1], 6, P.h - boxH - 6);
    const lx = clamp(x, bx, bx + boxW) - x;
    const ly = clamp(y, by, by + boxH) - y;
    const at = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
    tipDot.style.transform = at;
    tipLine.style.width = `${Math.hypot(lx, ly).toFixed(1)}px`;
    tipLine.style.transform = `${at} rotate(${Math.atan2(ly, lx).toFixed(4)}rad)`;
    tipBox.style.transform = `translate3d(${bx.toFixed(1)}px,${by.toFixed(1)}px,0)`;
  };
  const hover = (now) => {
    const r = host.getBoundingClientRect();
    const mx = ptr.x - r.left;
    const my = ptr.y - r.top;
    const hit =
      mx >= 0 && my >= 0 && mx <= r.width && my <= r.height
        ? hitTest(mx, my, REACH[ptr.type] || REACH.mouse, shown ? shown.g : 0)
        : null;
    if (hit) {
      leaveAt = 0;
      const same = shown && hit.sk >= 0 && (hit.g === shown.g || hit.sd <= hit.d + STICK);
      if (!same) setShown(hit.g, hit.k, 'hover');
      else {
        project(shown.k, spot);
        if (Math.hypot(spot.x - mx, spot.y - my) > KEEP) shown.k = hit.sk;
      }
    } else if (shown) {
      if (!leaveAt) {
        leaveAt = now + LEAVE_MS;
        if (reducedMotion) leaveTimer = setTimeout(syncStatic, LEAVE_MS + 30);
      }
      if (now >= leaveAt) clearShown();
    }
  };
  const step = (dt) => {
    if (!tip) return;
    if (!isReady()) clearShown();
    else if (ptr.on && !(shown && shown.src !== 'hover')) hover(performance.now());
    if (shown) placeTip(dt);
    const goal = shown ? 1 : 0;
    hotE = reducedMotion ? goal : hotE + (goal - hotE) * Math.min(1, dt * 10);
    if (Math.abs(goal - hotE) < 0.002) hotE = goal;
    uniforms.uHotE.value = hotE;
  };
  const syncStatic = () => {
    if (!reducedMotion || !tip || hasFailed()) return;
    step(0);
    const key = `${uniforms.uHot.value}:${hotE}`;
    if (key !== drawnKey) {
      drawnKey = key;
      draw();
    }
  };
  const tapAt = (cx, cy) => {
    if (!tip || !isReady()) return;
    const r = host.getBoundingClientRect();
    const mx = cx - r.left;
    const my = cy - r.top;
    const hit =
      mx >= 0 && my >= 0 && mx <= r.width && my <= r.height ? hitTest(mx, my, REACH.touch) : null;
    clearTimeout(tapTimer);
    if (!hit) {
      clearShown();
      syncStatic();
      return;
    }
    setShown(hit.g, hit.k, 'tap');
    tapTimer = setTimeout(() => {
      if (shown && shown.src === 'tap') {
        clearShown();
        syncStatic();
      }
    }, TAP_MS);
    placeTip(0);
    syncStatic();
  };
  if (tip) {
    const track = (e) => {
      ptr.on = true;
      ptr.x = e.clientX;
      ptr.y = e.clientY;
      ptr.type = e.pointerType || 'mouse';
      if (shown && shown.src === 'key') shown.src = 'hover';
    };
    const showPart = (at) => {
      keyAt = (at + order.length) % order.length;
      const g = order[keyAt];
      clearTimeout(tapTimer);
      clearTimeout(leaveTimer);
      leaveAt = 0;
      setShown(g, middleOf(g), 'key');
      const [name, note] = LABELS[GID[g - 1]];
      live.textContent = `${name}${note ? `: ${note}` : ''}. Part ${keyAt + 1} of ${order.length}.`;
      syncStatic();
    };
    if (live) {
      listen(host, 'keydown', (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey || !isReady()) return;
        const at = shown && shown.src === 'key' ? keyAt : -1;
        const to = {
          ArrowRight: at + 1,
          ArrowDown: at + 1,
          ArrowLeft: at < 0 ? -1 : at - 1,
          ArrowUp: at < 0 ? -1 : at - 1,
          Home: 0,
          End: -1,
        }[e.key];
        if (to === undefined) return;
        e.preventDefault();
        showPart(to);
      });
      listen(host, 'blur', () => {
        if (!shown || shown.src !== 'key') return;
        clearShown();
        syncStatic();
      });
    }
    listen(window, 'keydown', (e) => {
      if (e.key !== 'Escape' || !shown) return;
      ptr.on = false; // stays hidden until the pointer moves again
      clearShown();
      syncStatic();
    });
    listen(
      window,
      'pointermove',
      (e) => {
        if (e.pointerType === 'touch') return;
        track(e);
        syncStatic();
      },
      { passive: true }
    );
    listen(
      window,
      'pointerdown',
      (e) => {
        if (e.pointerType === 'touch') {
          if (e.isPrimary) {
            tapDown = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
          }
          return;
        }
        track(e);
        syncStatic();
      },
      { passive: true }
    );
    listen(
      window,
      'pointerup',
      (e) => {
        if (e.pointerType !== 'touch' || !tapDown || tapDown.id !== e.pointerId) return;
        const d = tapDown;
        tapDown = null;
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 10 && e.timeStamp - d.t <= 500) {
          tapAt(e.clientX, e.clientY);
        }
      },
      { passive: true }
    );
    listen(
      window,
      'pointercancel',
      () => {
        tapDown = null;
      },
      { passive: true }
    );
    listen(
      window,
      'scroll',
      () => {
        if (shown && shown.src === 'tap') clearShown();
        syncStatic();
      },
      { passive: true }
    );
    listen(html, 'pointerleave', () => {
      ptr.on = false;
      if (shown && shown.src === 'hover') clearShown();
      syncStatic();
    });
    listen(window, 'blur', () => {
      ptr.on = false;
      clearShown();
      syncStatic();
    });
    listen(window, 'pagehide', () => {
      ptr.on = false;
      clearShown();
    });
    listen(document, 'visibilitychange', () => {
      if (document.hidden) {
        ptr.on = false;
        clearShown();
        syncStatic();
      }
    });
  }

  const api = {
    step,
    clear: clearShown,
    clearTimers() {
      clearTimeout(tapTimer);
      clearTimeout(leaveTimer);
    },
    remove() {
      if (tip && tip.parentNode) tip.parentNode.removeChild(tip);
      if (live) {
        live.remove();
        for (const name of ['role', 'tabindex', 'aria-label']) host.removeAttribute(name);
        host.setAttribute('aria-hidden', 'true');
      }
    },
  };

  if (import.meta.env.DEV) {
    api.dev = {
      state: () => ({
        named: HN,
        hot: +hotE.toFixed(3),
        tip: shown ? { id: GID[shown.g - 1], src: shown.src } : null,
      }),
      hitAt: (x, y, touch) => {
        if (!tip || !isReady()) return null;
        const r = host.getBoundingClientRect();
        const h = hitTest(x - r.left, y - r.top, touch ? REACH.touch : REACH.mouse);
        return h ? { id: GID[h.g - 1], d: +h.d.toFixed(1) } : null;
      },
      partIds: () => GID.filter((g) => LABELS[g]),
      partPoint: (partId, at) => {
        const g = GID.indexOf(partId) + 1;
        if (!tip || !g || !isReady()) return null;
        setProj();
        const q = { x: 0, y: 0 };
        const xs = [];
        const ys = [];
        let cx = 0;
        let cy = 0;
        for (let k = 0; k < HN; k++) {
          if (hg[k] === g) {
            project(k, q);
            xs.push(q.x);
            ys.push(q.y);
            cx += q.x;
            cy += q.y;
          }
        }
        if (!xs.length) return null;
        cx /= xs.length;
        cy /= xs.length;
        const order = xs
          .map((_, j) => j)
          .sort((a, b) => Math.hypot(xs[a] - cx, ys[a] - cy) - Math.hypot(xs[b] - cx, ys[b] - cy));
        const r = host.getBoundingClientRect();
        for (
          let n = Math.floor(clamp(at || 0, 0, 1) * (order.length - 1));
          n < order.length;
          n++
        ) {
          const j = order[n];
          const h = hitTest(xs[j], ys[j], REACH.touch);
          if (h && h.g === g) {
            return { x: +(r.left + xs[j]).toFixed(1), y: +(r.top + ys[j]).toFixed(1) };
          }
        }
        return null;
      },
    };
  }

  return api;
}
