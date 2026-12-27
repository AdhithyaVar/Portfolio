import '../styles/base.css';
import '../styles/project-page.css';
import '../styles/theme-switcher.css';
import '../styles/page-transition.css';
import * as THREE from 'three';
import PM from '../scene/project-models.js';
import '../components/compass-cursor.js';
import { initCinematicEntry, navigateCinematic, signalPageReady } from '../components/page-transition.js';
import { mountThemeSwitcher } from '../components/theme-switcher.js';
import { initProjectSky } from '../scene/project-sky.js';

initCinematicEntry();
mountThemeSwitcher();
initProjectSky();

(function (root) {
  'use strict';

  const doc = document;
  const html = doc.documentElement;
  const reduce = root.matchMedia
    ? root.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;

  /* 1. Cinematic shutter transition before following same-origin links (zero HTML flash). */
  doc.addEventListener('click', (e) => {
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
      u = new URL(a.href, root.location.href);
    } catch {
      return;
    }
    if (
      u.origin !== root.location.origin ||
      (u.pathname === root.location.pathname && u.search === root.location.search)
    ) {
      return;
    }
    e.preventDefault();
    navigateCinematic(u.href);
  });

  /* 2. The 3D particle model panel */
  const host = doc.querySelector('[data-pp-stage]');
  if (!host) {
    signalPageReady();
    return;
  }
  const off = (why) => {
    html.classList.add('pp-3d-off');
    host.setAttribute('data-state', why);
    signalPageReady();
  };

  const id = host.getAttribute('data-model');
  if (!PM.has(id)) {
    off('unavailable');
    return;
  }

  const canvas = doc.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      premultipliedAlpha: true,
    });
  } catch {
    off('no-webgl');
    return;
  }
  renderer.setClearColor(0x000000, 0);
  host.appendChild(canvas);

  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const easeOut = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const mulberry32 = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const SMALL = root.innerWidth < 768;
  const N = SMALL ? 14000 : 22000;
  const FIT = 0.42;
  const FOV = 24;
  const CAM_Z = 17.55;
  const VIEW_H = 2 * CAM_Z * Math.tan((FOV * Math.PI) / 360);
  const DELAY = 0.3;
  const DUR = 3.0;
  const POINTER_EASE = 3;

  const built = PM.buildModel(id, N);
  const target = built.points;
  const sway = PM.meta(id).sway;
  const rnd = mulberry32(20261121);
  const start = new Float32Array(N * 3);
  const seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const u = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const r = PM.RADIUS * (0.4 + 1.6 * Math.pow(rnd(), 1.5));
    const q = Math.sqrt(1 - u * u);
    start[i * 3] = r * q * Math.cos(a);
    start[i * 3 + 1] = r * u * 0.85;
    start[i * 3 + 2] = r * q * Math.sin(a) * 0.7;
    seed[i] = rnd();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(start, 3));
  geo.setAttribute('tTo', new THREE.BufferAttribute(target, 3));
  geo.setAttribute('aS', new THREE.BufferAttribute(seed, 1));
  geo.setAttribute('aG', new THREE.BufferAttribute(Float32Array.from(built.groups), 1));

  const VERT = [
    'attribute vec3 tTo;',
    'attribute float aS, aG;',
    'uniform float uT, uPR, uAsp, uMix, uK, uAl, uHot, uHotE, uLight;',
    'uniform vec2 uM, uRot;',
    'varying float vA;',
    'vec3 ry(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z); }',
    'vec3 rx(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z); }',
    'void main() {',
    '  float m = clamp((uMix - aS * 0.35) / 0.65, 0.0, 1.0);',
    '  m = m * m * (3.0 - 2.0 * m);',
    '  vec3 p = mix(position, tTo, m);',
    '  float turb = sin(3.14159265 * m) * 0.42;',
    '  p += turb * vec3(sin(p.y * 2.3 + uT * 1.7 + aS * 20.0), sin(p.z * 2.1 + uT * 1.3 + aS * 11.0), sin(p.x * 2.7 + uT * 1.9 + aS * 7.0));',
    '  p = ry(p, (1.0 - m) * (1.4 + aS * 1.4));',
    '  p += 0.014 * vec3(sin(uT * 1.1 + aS * 50.0), sin(uT * 1.3 + aS * 40.0), sin(uT * 1.7 + aS * 30.0));',
    '  p = rx(ry(p, uRot.x), uRot.y) * uK;',
    '  vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);',
    '  vec4 cp = projectionMatrix * mv;',
    '  vec2 d = (cp.xy / cp.w - uM) * vec2(uAsp, 1.0);',
    '  float w = exp(-dot(d, d) / 0.04) * (1.0 - uHotE);',
    '  mv.xy += normalize(d + vec2(0.0001)) * (w * 0.36 * uK) * (-mv.z / 17.55);',
    '  gl_Position = projectionMatrix * mv;',
    '  float on = (uHot > 0.5 && abs(aG - uHot) < 0.5) ? uHotE : 0.0;',
    '  gl_PointSize = (1.3 + aS * 0.95 + w * 1.5 + on * 1.1) * mix(1.0, 1.26, uLight) * uPR * (17.55 / -mv.z);',
    '  vA = (0.5 + aS * 0.45 + w * 0.4 + on * 0.5) * uAl * (1.0 - 0.5 * (uHotE - on));',
    '}',
  ].join('\n');

  const FRAG = [
    'uniform float uLight;',
    'varying float vA;',
    'void main() {',
    '  float d = length(gl_PointCoord - 0.5);',
    '  if (d > 0.5) discard;',
    '  float dotA = mix(smoothstep(0.5, 0.1, d), smoothstep(0.5, 0.24, d), uLight);',
    '  float a = clamp(dotA * vA * mix(1.0, 1.12, uLight), 0.0, 1.0);',
    '  vec3 col = mix(vec3(0.93, 0.91, 0.88), vec3(0.02, 0.02, 0.02), uLight);',
    '  gl_FragColor = vec4(col * a, a);',
    '}',
  ].join('\n');

  const initLight = html.dataset.theme === 'light' ? 1 : 0;
  const U = {
    uT: { value: 0 },
    uPR: { value: 1 },
    uAsp: { value: 1 },
    uMix: { value: 0 },
    uK: { value: 1 },
    uAl: { value: 0 },
    uHot: { value: 0 },
    uHotE: { value: 0 },
    uLight: { value: initLight },
    uM: { value: new THREE.Vector2(9, 9) },
    uRot: { value: new THREE.Vector2() },
  };
  const material = new THREE.ShaderMaterial({
    uniforms: U,
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendEquationAlpha: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: initLight ? THREE.OneMinusSrcAlphaFactor : THREE.OneFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  const applyStageTheme = (light) => {
    U.uLight.value = light ? 1 : 0;
    material.blendDst = light ? THREE.OneMinusSrcAlphaFactor : THREE.OneFactor;
  };
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(points);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
  camera.position.set(0, 0, CAM_Z);

  let baseK = 1;
  let sized = false;
  const resize = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (failed || !w || !h) return false;
    const dpr = Math.min(root.devicePixelRatio || 1, SMALL ? 1.5 : 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    baseK = (FIT * Math.min(w, h) * (VIEW_H / h)) / PM.RADIUS;
    U.uAsp.value = w / h;
    U.uPR.value = dpr;
    sized = true;
    clearShown();
    return true;
  };

  const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const listen = (target, type, fn, opts) => {
    const o = ac
      ? opts && typeof opts === 'object'
        ? { ...opts, signal: ac.signal }
        : { capture: Boolean(opts), signal: ac.signal }
      : opts;
    target.addEventListener(type, fn, o);
  };

  let px = 0;
  let py = 0;
  let pxs = 0;
  let pys = 0;
  listen(
    root,
    'pointermove',
    (e) => {
      if (e.pointerType === 'touch') return;
      px = e.clientX / root.innerWidth - 0.5;
      py = e.clientY / root.innerHeight - 0.5;
      const r = host.getBoundingClientRect();
      if (r.width && r.height && !reduce) {
        U.uM.value.set(
          ((e.clientX - r.left) / r.width) * 2 - 1,
          -(((e.clientY - r.top) / r.height) * 2 - 1)
        );
      }
    },
    { passive: true }
  );
  listen(html, 'pointerleave', () => {
    px = 0;
    py = 0;
    U.uM.value.set(9, 9);
  });

  let tStart = null;
  let warm = 2;
  let raf = 0;
  let running = false;
  let onScreen = true;
  let last = 0;
  let failed = false;
  let introU = 0;
  let hold = null;

  let resizeObs = null;
  let intersectObs = null;
  let resourcesDisposed = false;
  let onStageTheme = null;
  const disposeResources = () => {
    if (resourcesDisposed) return;
    resourcesDisposed = true;
    halt();
    clearTimeout(tapTimer);
    clearTimeout(leaveTimer);
    if (onStageTheme) {
      root.removeEventListener('uav-theme-change', onStageTheme);
      onStageTheme = null;
    }
    if (ac) ac.abort();
    if (resizeObs) {
      resizeObs.disconnect();
      resizeObs = null;
    }
    if (intersectObs) {
      intersectObs.disconnect();
      intersectObs = null;
    }
    try {
      geo.dispose();
      material.dispose();
      renderer.dispose();
    } catch {
      /* nothing to free */
    }
  };

  const fail = (why) => {
    if (failed) return;
    failed = true;
    disposeResources();
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    if (tip && tip.parentNode) tip.parentNode.removeChild(tip);
    off(why);
  };
  const shaderOk = () => {
    const programs = renderer.info && renderer.info.programs;
    return !(
      programs && programs.some((p) => p && p.diagnostics && p.diagnostics.runnable === false)
    );
  };
  const draw = () => {
    if (failed) return false;
    try {
      renderer.render(scene, camera);
    } catch {
      fail('render-error');
      return false;
    }
    return true;
  };

  /* Interactive part-name callouts */
  const LABELS = built.labels || {};
  const GID = built.ids || [];
  const named = [];
  for (let i = 0; i < N; i++) {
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
    hx[k] = target[i * 3];
    hy[k] = target[i * 3 + 1];
    hz[k] = target[i * 3 + 2];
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
      const e = doc.createElement('span');
      e.className = cls;
      parent.appendChild(e);
      return e;
    };
    tip = doc.createElement('div');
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
    P.c1 = Math.cos(U.uRot.value.x);
    P.s1 = Math.sin(U.uRot.value.x);
    P.c2 = Math.cos(U.uRot.value.y);
    P.s2 = Math.sin(U.uRot.value.y);
    P.k = U.uK.value;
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
    const f = (0.5 * P.k) / (CAM_Z - z2 * P.k);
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
      const f = (0.5 * P.k) / (CAM_Z - z2 * P.k);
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
  const ready = () => sized && !failed && introU >= 0.985;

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
      U.uHot.value = g;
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
        if (reduce) leaveTimer = setTimeout(syncStatic, LEAVE_MS + 30);
      }
      if (now >= leaveAt) clearShown();
    }
  };
  const step = (dt) => {
    if (!tip) return;
    if (!ready()) clearShown();
    else if (ptr.on && !(shown && shown.src === 'tap')) hover(performance.now());
    if (shown) placeTip(dt);
    const goal = shown ? 1 : 0;
    hotE = reduce ? goal : hotE + (goal - hotE) * Math.min(1, dt * 10);
    if (Math.abs(goal - hotE) < 0.002) hotE = goal;
    U.uHotE.value = hotE;
  };
  const syncStatic = () => {
    if (!reduce || !tip || failed) return;
    step(0);
    const key = `${U.uHot.value}:${hotE}`;
    if (key !== drawnKey) {
      drawnKey = key;
      draw();
    }
  };
  const tapAt = (cx, cy) => {
    if (!tip || !ready()) return;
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
    };
    listen(
      root,
      'pointermove',
      (e) => {
        if (e.pointerType === 'touch') return;
        track(e);
        syncStatic();
      },
      { passive: true }
    );
    listen(
      root,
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
      root,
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
      root,
      'pointercancel',
      () => {
        tapDown = null;
      },
      { passive: true }
    );
    listen(
      root,
      'scroll',
      () => {
        if (shown && shown.src === 'tap') clearShown();
        syncStatic();
      },
      { passive: true }
    );
    listen(html, 'pointerleave', () => {
      ptr.on = false;
      if (shown && shown.src !== 'tap') clearShown();
      syncStatic();
    });
    listen(root, 'blur', () => {
      ptr.on = false;
      clearShown();
      syncStatic();
    });
    listen(root, 'pagehide', () => {
      ptr.on = false;
      clearShown();
    });
    listen(doc, 'visibilitychange', () => {
      if (doc.hidden) {
        ptr.on = false;
        clearShown();
        syncStatic();
      }
    });
  }

  const pose = (now, dt) => {
    if (reduce) {
      introU = 1;
      U.uMix.value = 1;
      U.uAl.value = 1;
      U.uK.value = baseK;
      U.uRot.value.set(0, 0);
      return;
    }
    const t = now / 1000;
    if (tStart === null) tStart = now;
    const u = hold !== null ? hold : clamp(((now - tStart) / 1000 - DELAY) / DUR, 0, 1);
    introU = u;
    const e = easeOut(u);
    pxs += (px - pxs) * Math.min(1, dt * POINTER_EASE);
    pys += (py - pys) * Math.min(1, dt * POINTER_EASE);
    U.uT.value = t;
    U.uMix.value = 1 - Math.pow(1 - u, 2);
    U.uAl.value = easeOut(u * 3);
    U.uK.value = baseK * (0.86 + 0.14 * e);
    U.uRot.value.set(
      sway * Math.sin(t * 0.42) * e + pxs * 2 * PM.POINTER_YAW - 0.6 * (1 - e),
      pys * 2 * PM.POINTER_TILT
    );
  };

  let signaledReady = false;
  const fromCurtain = html.classList.contains('pt-curtain-on');
  const frame = (now) => {
    if (!running) return;
    raf = root.requestAnimationFrame(frame);
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    if (!sized && !resize()) return;
    if (warm > 0) {
      warm--;
      U.uAl.value = 0;
      tStart = null;
      if (draw() && !shaderOk()) {
        fail('shader-error');
        signalPageReady();
      }
      return;
    }
    if (fromCurtain && tStart === null) {
      // Pre-advance the intro slightly behind the closed shutter so the model is already formed on reveal
      tStart = now - (DELAY + 0.9) * 1000;
    }
    pose(now, dt);
    step(dt);
    draw();
    if (!signaledReady) {
      signaledReady = true;
      signalPageReady();
    }
  };
  const run = () => {
    if (running || reduce || document.hidden || !onScreen || failed) return;
    running = true;
    last = 0;
    raf = root.requestAnimationFrame(frame);
  };
  const halt = () => {
    running = false;
    if (raf) root.cancelAnimationFrame(raf);
    raf = 0;
  };

  if (root.ResizeObserver) {
    resizeObs = new ResizeObserver(() => {
      if (resize() && reduce) {
        pose(0, 0);
        draw();
      }
    });
    resizeObs.observe(host);
  } else {
    listen(root, 'resize', () => {
      if (resize() && reduce) {
        pose(0, 0);
        draw();
      }
    });
  }
  if (root.IntersectionObserver) {
    intersectObs = new IntersectionObserver((entries) => {
      onScreen = entries[entries.length - 1].isIntersecting;
      if (onScreen) run();
      else halt();
    });
    intersectObs.observe(host);
  }
  onStageTheme = (e) => {
    const light = (e.detail ? e.detail.theme : html.dataset.theme) === 'light';
    applyStageTheme(light);
    if (reduce && sized && !failed) draw();
  };
  root.addEventListener('uav-theme-change', onStageTheme);
  listen(doc, 'visibilitychange', () => {
    if (document.hidden) halt();
    else run();
  });
  listen(root, 'pagehide', (e) => {
    if (e.persisted) halt();
    else disposeResources();
  });
  listen(root, 'pageshow', (e) => {
    if (e.persisted && !resourcesDisposed) run();
  });
  listen(canvas, 'webglcontextlost', (e) => {
    e.preventDefault();
    halt();
  });
  listen(canvas, 'webglcontextrestored', () => {
    if (resourcesDisposed || failed) return;
    sized = false;
    if (resize()) {
      if (reduce) {
        pose(0, 0);
        draw();
      } else {
        run();
      }
    }
  });

  if (reduce) {
    if (resize()) {
      pose(0, 0);
      if (draw() && !shaderOk()) fail('shader-error');
    }
  } else {
    run();
  }

  if (import.meta.env.DEV) {
    root.__ppStage = {
    debug: () => ({
      model: id,
      particles: N,
      intro: +introU.toFixed(3),
      running,
      reduced: reduce,
      sized,
      failed,
      programs: renderer.info && renderer.info.programs ? renderer.info.programs.length : -1,
      w: host.clientWidth,
      h: host.clientHeight,
      dpr: U.uPR.value,
      yaw: +U.uRot.value.x.toFixed(3),
      tilt: +U.uRot.value.y.toFixed(3),
      px: +pxs.toFixed(3),
      py: +pys.toFixed(3),
      named: HN,
      hot: +hotE.toFixed(3),
      tip: shown ? { id: GID[shown.g - 1], src: shown.src } : null,
    }),
    hitAt: (x, y, touch) => {
      if (!tip || !ready()) return null;
      const r = host.getBoundingClientRect();
      const h = hitTest(x - r.left, y - r.top, touch ? REACH.touch : REACH.mouse);
      return h ? { id: GID[h.g - 1], d: +h.d.toFixed(1) } : null;
    },
    partIds: () => GID.filter((g) => LABELS[g]),
    partPoint: (partId, at) => {
      const g = GID.indexOf(partId) + 1;
      if (!tip || !g || !ready()) return null;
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
    seek: (u) => {
      hold = null;
      tStart = performance.now() - (DELAY + clamp(u, 0, 1) * DUR) * 1000;
      warm = 0;
      return root.__ppStage.debug();
    },
    freeze: (u) => {
      hold = u === null ? null : clamp(u, 0, 1);
      warm = 0;
      return root.__ppStage.debug();
    },
    };
  }
})(window);
