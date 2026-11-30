/* Project page script (projects/<slug>.html): the cinematic hand-over between pages and the 3D model that
 * sits beside the write-up. build.py inlines it at the end of every project page, after three.js (r128, from
 * the CDN) and project-models.js. It shares nothing with app.js and never touches the main page's 3D scene.
 *
 * 1. Leaving the page. Browsers that support cross-document view transitions (Chrome, Edge, Safari 18.2+)
 *    cross-fade between the pages by themselves (see project-page.css). Everywhere else, a plain click on a
 *    link to another page of the site first fades this page out, then follows the link.
 * 2. The model. One particle cloud, built from project-models.js, in the panel `.pp-stage`: it condenses out of
 *    a swirl into the project's shape while the page text rises in, then sways slowly and leans toward the
 *    pointer. It is decorative (aria-hidden) and has no controls.
 *      - Part names: project-models.js tags every particle with the part of the model it belongs to and names the
 *        parts. When the mouse or pen comes close to a part, or a finger taps it, a small label with the part's
 *        name appears beside it, joined to the spot by a thin line and set outward so it does not sit on the part.
 *        The named part glows, the rest dims and the push-away effect eases off while it is named. When the pointer
 *        leaves (or about 2.6 s after a tap) the label fades out. It is an extra: nothing depends on it, it is not
 *        reachable by keyboard, and the page text already says the same things.
 *      - No three.js, no WebGL, or an unknown model id: the panel is removed (html.pp-3d-off) and the page
 *        keeps its single-column layout. The text never depends on the model.
 *      - prefers-reduced-motion: the finished model is drawn once, with no intro and no sway.
 *      - The animation loop runs only while the panel is on screen and the tab is visible.
 */
(function (root) {
  'use strict';

  const doc = document, html = doc.documentElement;
  const reduce = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)').matches : false;

  /* ------------------------------------------------------------ 1. leaving the page */
  if (!('CSSViewTransitionRule' in root)) {
    doc.addEventListener('click', e => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || reduce) return;
      const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a || a.target || a.hasAttribute('download')) return;
      let u;
      try { u = new URL(a.href, root.location.href); } catch (err) { return; }
      if (u.origin !== root.location.origin || (u.pathname === root.location.pathname && u.search === root.location.search)) return;
      e.preventDefault();
      html.classList.add('pp-leaving');
      setTimeout(() => { root.location.href = u.href; }, 300);
    });
    // Coming back through the browser's history may restore this page as it was left, faded out.
    root.addEventListener('pageshow', e => { if (e.persisted) html.classList.remove('pp-leaving'); });
  }

  /* ------------------------------------------------------------ 2. the 3D model */
  const host = doc.querySelector('[data-pp-stage]');
  if (!host) return;
  const off = why => { html.classList.add('pp-3d-off'); host.setAttribute('data-state', why); };

  const THREE = root.THREE, PM = root.ProjectModels;
  const id = host.getAttribute('data-model');
  if (!THREE || !PM || !PM.has(id)) { off('unavailable'); return; }

  const canvas = doc.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, alpha: true, antialias: false, premultipliedAlpha: true });
  } catch (err) { off('no-webgl'); return; }
  renderer.setClearColor(0x000000, 0);
  host.appendChild(canvas);

  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const easeOut = x => 1 - Math.pow(1 - clamp(x, 0, 1), 3);
  const mulberry32 = seed => () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const SMALL = root.innerWidth < 768;
  const N = SMALL ? 14000 : 22000;      // same particle counts as the main page's models
  const FIT = 0.42;                     // model half-extent as a share of the panel's shorter side
  const FOV = 24, CAM_Z = 17.55;        // the camera project-models.js fits every model for
  const VIEW_H = 2 * CAM_Z * Math.tan(FOV * Math.PI / 360);   // world units visible at z = 0
  const DELAY = 0.3, DUR = 3.0;         // seconds: wait for the page text to start rising, then assemble
  const POINTER_EASE = 3;

  const built = PM.buildModel ? PM.buildModel(id, N) : { points: PM.build(id, N), groups: new Uint8Array(N), ids: [], labels: {} };
  const target = built.points;
  const sway = PM.meta(id).sway;
  const rnd = mulberry32(20261121);
  const start = new Float32Array(N * 3), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    // start: a loose, slightly flattened cloud, denser toward the middle, around the finished shape
    const u = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = PM.RADIUS * (0.4 + 1.6 * Math.pow(rnd(), 1.5)), q = Math.sqrt(1 - u * u);
    start[i * 3] = r * q * Math.cos(a);
    start[i * 3 + 1] = r * u * 0.85;
    start[i * 3 + 2] = r * q * Math.sin(a) * 0.7;
    seed[i] = rnd();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(start, 3));
  geo.setAttribute('tTo', new THREE.BufferAttribute(target, 3));
  geo.setAttribute('aS', new THREE.BufferAttribute(seed, 1));
  geo.setAttribute('aG', new THREE.BufferAttribute(Float32Array.from(built.groups), 1));   // which named part a particle belongs to (0 = none)

  const VERT = [
    'attribute vec3 tTo;',
    'attribute float aS, aG;',
    'uniform float uT, uPR, uAsp, uMix, uK, uAl, uHot, uHotE;',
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
    '  p = ry(p, (1.0 - m) * (1.4 + aS * 1.4));',                                  // spiral in while condensing
    '  p += 0.014 * vec3(sin(uT * 1.1 + aS * 50.0), sin(uT * 1.3 + aS * 40.0), sin(uT * 1.7 + aS * 30.0));',
    '  p = rx(ry(p, uRot.x), uRot.y) * uK;',
    '  vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);',
    '  vec4 cp = projectionMatrix * mv;',
    '  vec2 d = (cp.xy / cp.w - uM) * vec2(uAsp, 1.0);',
    '  float w = exp(-dot(d, d) / 0.04) * (1.0 - uHotE);',                          // no push-away while a part is being named
    '  mv.xy += normalize(d + vec2(0.0001)) * (w * 0.36 * uK) * (-mv.z / 17.55);',  // the pointer nudges nearby particles
    '  gl_Position = projectionMatrix * mv;',
    '  float on = (uHot > 0.5 && abs(aG - uHot) < 0.5) ? uHotE : 0.0;',             // the named part glows, the rest recedes
    '  gl_PointSize = (1.3 + aS * 0.95 + w * 1.5 + on * 1.1) * uPR * (17.55 / -mv.z);',
    '  vA = (0.5 + aS * 0.45 + w * 0.4 + on * 0.5) * uAl * (1.0 - 0.5 * (uHotE - on));',
    '}'
  ].join('\n');
  // Premultiplied output with ONE/ONE blending: additive glow that is also a valid premultiplied canvas colour.
  const FRAG = [
    'varying float vA;',
    'void main() {',
    '  float d = length(gl_PointCoord - 0.5);',
    '  if (d > 0.5) discard;',
    '  float a = smoothstep(0.5, 0.1, d) * vA;',
    '  gl_FragColor = vec4(vec3(0.93, 0.91, 0.88) * a, a);',
    '}'
  ].join('\n');

  const U = {
    uT: { value: 0 }, uPR: { value: 1 }, uAsp: { value: 1 }, uMix: { value: 0 }, uK: { value: 1 }, uAl: { value: 0 },
    uHot: { value: 0 }, uHotE: { value: 0 },
    uM: { value: new THREE.Vector2(9, 9) }, uRot: { value: new THREE.Vector2() }
  };
  const material = new THREE.ShaderMaterial({
    uniforms: U, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, depthTest: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor
  });
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(points);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
  camera.position.set(0, 0, CAM_Z);

  /* ---- size ---- */
  let baseK = 1, sized = false;
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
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
    clearShown();                                                // the label's position was worked out for the old size
    return true;
  };

  /* ---- pointer: leans the model a little; the page's own scroll is never touched ---- */
  let px = 0, py = 0, pxs = 0, pys = 0;
  root.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    px = e.clientX / root.innerWidth - 0.5;
    py = e.clientY / root.innerHeight - 0.5;
    const r = host.getBoundingClientRect();
    if (r.width && r.height && !reduce) {                                       // reduced motion: the still model is never pushed about
      U.uM.value.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    }
  }, { passive: true });
  html.addEventListener('pointerleave', () => { px = 0; py = 0; U.uM.value.set(9, 9); });

  /* ---- frame ---- */
  let tStart = null, warm = 2, raf = 0, running = false, onScreen = true, last = 0, failed = false;
  let introU = 0, hold = null;                                   // hold: a fixed intro position, for tests
  // If drawing throws, or the shader did not compile or link on this GPU, the panel is given up and the page
  // goes back to its plain single column (the same as with no WebGL at all). The text never depended on it.
  const fail = why => {
    if (failed) return;
    failed = true;
    halt();
    try { renderer.dispose(); } catch (err) { /* nothing to free */ }
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    if (tip && tip.parentNode) tip.parentNode.removeChild(tip);
    off(why);
  };
  const shaderOk = () => {
    const programs = renderer.info && renderer.info.programs;
    return !(programs && programs.some(p => p && p.diagnostics && p.diagnostics.runnable === false));
  };
  const draw = () => {
    if (failed) return false;
    try {
      renderer.render(scene, camera);
    } catch (err) {
      fail('render-error');
      return false;
    }
    return true;
  };

  /* ---- part names: touch a part, or bring the pointer close to it, and its name appears beside it ---- */
  const LABELS = built.labels || {}, GID = built.ids || [];
  const named = [];                                                  // the particles that belong to a named part
  for (let i = 0; i < N; i++) { const g = built.groups[i]; if (g && LABELS[GID[g - 1]]) named.push(i); }
  const HN = named.length;
  const hx = new Float32Array(HN), hy = new Float32Array(HN), hz = new Float32Array(HN), hg = new Uint8Array(HN);
  for (let k = 0; k < HN; k++) {
    const i = named[k];
    hx[k] = target[i * 3]; hy[k] = target[i * 3 + 1]; hz[k] = target[i * 3 + 2]; hg[k] = built.groups[i];
  }
  // A part listed in `back` sits behind the others: the faint earlier hands of the SignBridge model are a third of its
  // particles and lie right behind the live fingers, so on nearest-particle alone they took the name away from the finger
  // being touched (in a simulation, about 1 touch in 10 beside a live part on a desktop window and up to 1 in 3 on a phone).
  // They are found only where they are BACK_GAP px nearer than the nearest particle of any other part.
  const BACK = new Uint8Array(GID.length + 1);
  for (const n of built.back || []) { const g = GID.indexOf(n) + 1; if (g) BACK[g] = 1; }
  const REACH = { mouse: 24, pen: 28, touch: 40 };                   // CSS px: how near counts as touching a part
  const KEEP = 64;                                                   // px: further than this along one long part, the label moves to the pointer
  const STICK = 8;                                                   // px: the named part stays named unless another part's particle is this much nearer
  const BACK_GAP = 8;                                                // px: a part behind the others is found only where it is this much nearer than any other part
  const GAP = 46;                                                    // px: the line from the touched spot to the label
  const TAP_MS = 2600, LEAVE_MS = 140;                               // a tapped label stays this long; a pointer must be away this long
  let tip = null, tipBox = null, tipName = null, tipNote = null, tipDot = null, tipLine = null;
  if (HN) {
    const make = (cls, parent) => { const e = doc.createElement('span'); e.className = cls; parent.appendChild(e); return e; };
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
  const ptr = { on: false, x: 0, y: 0, type: 'mouse' };              // the mouse or pen, in window pixels
  const spot = { x: 0, y: 0 }, place = { x: 0, y: 0 };               // the touched spot now; and as drawn (it glides when the label moves on)
  const P = { c1: 1, s1: 0, c2: 1, s2: 0, k: 1, p0: 1, p5: 1, w: 1, h: 1 };
  let shown = null;                                                  // { g: part number, k: the particle the label hangs from, src: 'hover' | 'tap' }
  let hotE = 0, leaveAt = 0, tapTimer = 0, leaveTimer = 0, tapDown = null, boxW = 0, boxH = 0, drawnKey = '', snap = true;

  // The model's pose as the vertex shader has it (yaw, tilt, scale, then the camera), so a particle's place on
  // screen can be worked out here without reading anything back from the GPU.
  const setProj = () => {
    const e = camera.projectionMatrix.elements;
    P.c1 = Math.cos(U.uRot.value.x); P.s1 = Math.sin(U.uRot.value.x);
    P.c2 = Math.cos(U.uRot.value.y); P.s2 = Math.sin(U.uRot.value.y);
    P.k = U.uK.value; P.p0 = e[0]; P.p5 = e[5]; P.w = host.clientWidth; P.h = host.clientHeight;
  };
  // Where named particle k is in the panel now (CSS px from its top left corner). Call setProj() first.
  const project = (k, out) => {
    const x1 = P.c1 * hx[k] + P.s1 * hz[k], z1 = -P.s1 * hx[k] + P.c1 * hz[k];
    const y2 = P.c2 * hy[k] - P.s2 * z1, z2 = P.s2 * hy[k] + P.c2 * z1;
    const f = 0.5 * P.k / (CAM_Z - z2 * P.k);
    out.x = (0.5 + x1 * f * P.p0) * P.w;
    out.y = (0.5 - y2 * f * P.p5) * P.h;
  };
  // The named particle nearest to (mx, my), in panel pixels, if one is within `reach` px: { k, g, d } or null. A part
  // listed in `back` counts only where it is BACK_GAP px nearer than the nearest particle of any other part. It also
  // reports the nearest particle of part `sg` (the part now shown, if any) as sk and sd, so hover can stay on it.
  const hitTest = (mx, my, reach, sg) => {
    setProj();
    const r2 = reach * reach;
    let bestF = r2, fk = -1, bestB = r2, bk = -1, bestS = r2, sk = -1;       // nearest in front, nearest behind, nearest of part sg
    for (let k = 0; k < HN; k++) {
      const x1 = P.c1 * hx[k] + P.s1 * hz[k], z1 = -P.s1 * hx[k] + P.c1 * hz[k];
      const y2 = P.c2 * hy[k] - P.s2 * z1, z2 = P.s2 * hy[k] + P.c2 * z1;
      const f = 0.5 * P.k / (CAM_Z - z2 * P.k);
      const dx = (0.5 + x1 * f * P.p0) * P.w - mx, dy = (0.5 - y2 * f * P.p5) * P.h - my, d2 = dx * dx + dy * dy;
      if (BACK[hg[k]]) { if (d2 < bestB) { bestB = d2; bk = k; } }
      else if (d2 < bestF) { bestF = d2; fk = k; }
      if (d2 < bestS && hg[k] === sg) { bestS = d2; sk = k; }
    }
    const behind = bk >= 0 && (fk < 0 || Math.sqrt(bestB) + BACK_GAP < Math.sqrt(bestF)), w = behind ? bk : fk;
    return w < 0 ? null : { k: w, g: hg[w], d: Math.sqrt(behind ? bestB : bestF), sk: sk, sd: sk < 0 ? Infinity : Math.sqrt(bestS) };
  };
  const ready = () => sized && !failed && introU >= 0.985;           // not while the model is still assembling

  const setShown = (g, k, src) => {
    const swap = !shown || shown.g !== g;
    if (!shown) snap = true;                                         // a label that was not showing starts at its spot; one that is showing glides
    shown = { g: g, k: k, src: src };
    if (swap) {
      const text = LABELS[GID[g - 1]];
      tipName.textContent = text[0];
      tipNote.textContent = text[1] || '';
      tipNote.style.display = text[1] ? '' : 'none';
      boxW = tipBox.offsetWidth; boxH = tipBox.offsetHeight;
      U.uHot.value = g;
    }
    tip.setAttribute('data-on', '1');
  };
  const clearShown = () => {
    clearTimeout(tapTimer); clearTimeout(leaveTimer);
    leaveAt = 0;
    if (shown) { shown = null; tip.setAttribute('data-on', '0'); }
  };
  // Where the label goes. It sits outward from the middle of the model, past the touched spot, so it is beside the
  // part and not on it. Of four places (beside, above or below, the other side, the other end) the first that keeps
  // the whole label inside the panel and clear of the spot is used. A thin line joins it to the spot.
  const placeTip = dt => {
    setProj();
    project(shown.k, spot);
    if (snap || !(dt > 0)) { place.x = spot.x; place.y = spot.y; snap = false; }
    else { const f = Math.min(1, dt * 14); place.x += (spot.x - place.x) * f; place.y += (spot.y - place.y) * f; }
    const x = place.x, y = place.y;
    let dx = x - P.w / 2, dy = y - P.h / 2, dl = Math.hypot(dx, dy);
    if (dl < 40) { dx = 0.62; dy = -0.78; dl = 1; }                  // a spot near the middle: label up and to the right
    const ux = dx / dl, uy = dy / dl, sx = ux >= 0 ? 1 : -1, sy = uy >= 0 ? 1 : -1;
    const beside = s => [s > 0 ? x + GAP : x - GAP - boxW, y + uy * GAP * 0.5 - boxH / 2];
    const above = s => [x - boxW / 2 + ux * GAP * 0.5, s > 0 ? y + GAP : y - GAP - boxH];
    const order = Math.abs(ux) >= Math.abs(uy) * 0.7 ? [beside(sx), above(sy), beside(-sx), above(-sy)] : [above(sy), beside(sx), above(-sy), beside(-sx)];
    const clear = c => c[0] >= 6 && c[1] >= 6 && c[0] + boxW <= P.w - 6 && c[1] + boxH <= P.h - 6
      && Math.hypot(clamp(x, c[0], c[0] + boxW) - x, clamp(y, c[1], c[1] + boxH) - y) >= 14;
    const pick = order.find(clear) || order[0];
    const bx = clamp(pick[0], 6, P.w - boxW - 6), by = clamp(pick[1], 6, P.h - boxH - 6);
    const lx = clamp(x, bx, bx + boxW) - x, ly = clamp(y, by, by + boxH) - y;                      // the line: spot to the box
    const at = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)';
    tipDot.style.transform = at;
    tipLine.style.width = Math.hypot(lx, ly).toFixed(1) + 'px';
    tipLine.style.transform = at + ' rotate(' + Math.atan2(ly, lx).toFixed(4) + 'rad)';
    tipBox.style.transform = 'translate3d(' + bx.toFixed(1) + 'px,' + by.toFixed(1) + 'px,0)';
  };
  // Mouse or pen: the part nearest to the pointer, if close enough. Leaving a part lets its label go after a moment.
  const hover = now => {
    const r = host.getBoundingClientRect(), mx = ptr.x - r.left, my = ptr.y - r.top;
    const hit = mx >= 0 && my >= 0 && mx <= r.width && my <= r.height ? hitTest(mx, my, REACH[ptr.type] || REACH.mouse, shown ? shown.g : 0) : null;
    if (hit) {
      leaveAt = 0;
      // The part already named stays named while the pointer is still near it, unless another part is clearly nearer;
      // the model sways and parts overlap, so the nearest particle alone would make the label flicker between them.
      const same = shown && hit.sk >= 0 && (hit.g === shown.g || hit.sd <= hit.d + STICK);
      if (!same) setShown(hit.g, hit.k, 'hover');
      else {                                                         // the label stays put, unless the pointer has gone far along the part
        project(shown.k, spot);
        if (Math.hypot(spot.x - mx, spot.y - my) > KEEP) shown.k = hit.sk;
      }
    } else if (shown) {
      if (!leaveAt) { leaveAt = now + LEAVE_MS; if (reduce) leaveTimer = setTimeout(syncStatic, LEAVE_MS + 30); }
      if (now >= leaveAt) clearShown();
    }
  };
  // Once per frame, after the pose: find the part under the pointer, follow it as the model sways, ease the glow.
  const step = dt => {
    if (!tip) return;
    if (!ready()) clearShown();
    else if (ptr.on && !(shown && shown.src === 'tap')) hover(performance.now());
    if (shown) placeTip(dt);
    const goal = shown ? 1 : 0;
    hotE = reduce ? goal : hotE + (goal - hotE) * Math.min(1, dt * 10);
    if (Math.abs(goal - hotE) < 0.002) hotE = goal;
    U.uHotE.value = hotE;
  };
  // Reduced motion has no frame loop: after each pointer event, work out the label and redraw the still model if
  // the glow changed.
  const syncStatic = () => {
    if (!reduce || !tip || failed) return;
    step(0);
    const key = U.uHot.value + ':' + hotE;
    if (key !== drawnKey) { drawnKey = key; draw(); }
  };
  // Touch: a short tap on a part names it for a moment; a tap anywhere else puts the label away.
  const tapAt = (cx, cy) => {
    if (!tip || !ready()) return;
    const r = host.getBoundingClientRect(), mx = cx - r.left, my = cy - r.top;
    const hit = mx >= 0 && my >= 0 && mx <= r.width && my <= r.height ? hitTest(mx, my, REACH.touch) : null;
    clearTimeout(tapTimer);
    if (!hit) { clearShown(); syncStatic(); return; }
    setShown(hit.g, hit.k, 'tap');
    tapTimer = setTimeout(() => { if (shown && shown.src === 'tap') { clearShown(); syncStatic(); } }, TAP_MS);
    placeTip(0);
    syncStatic();
  };
  if (tip) {
    const track = e => { ptr.on = true; ptr.x = e.clientX; ptr.y = e.clientY; ptr.type = e.pointerType || 'mouse'; };
    root.addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; track(e); syncStatic(); }, { passive: true });
    root.addEventListener('pointerdown', e => {                      // a click counts as coming close; a touch waits to see if it is a tap
      if (e.pointerType === 'touch') { if (e.isPrimary) tapDown = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp }; return; }
      track(e); syncStatic();
    }, { passive: true });
    root.addEventListener('pointerup', e => {
      if (e.pointerType !== 'touch' || !tapDown || tapDown.id !== e.pointerId) return;
      const d = tapDown;
      tapDown = null;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 10 && e.timeStamp - d.t <= 500) tapAt(e.clientX, e.clientY);
    }, { passive: true });
    root.addEventListener('pointercancel', () => { tapDown = null; }, { passive: true });  // the touch became a scroll
    root.addEventListener('scroll', () => { if (shown && shown.src === 'tap') clearShown(); syncStatic(); }, { passive: true });
    html.addEventListener('pointerleave', () => { ptr.on = false; if (shown && shown.src !== 'tap') clearShown(); syncStatic(); });
    root.addEventListener('blur', () => { ptr.on = false; clearShown(); syncStatic(); });
    root.addEventListener('pagehide', () => { ptr.on = false; clearShown(); });
    doc.addEventListener('visibilitychange', () => { if (doc.hidden) { ptr.on = false; clearShown(); syncStatic(); } });
  }

  const pose = (now, dt) => {
    if (reduce) {
      introU = 1;
      U.uMix.value = 1; U.uAl.value = 1; U.uK.value = baseK; U.uRot.value.set(0, 0);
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
    U.uMix.value = 1 - Math.pow(1 - u, 2);                       // fast start, gentle settle
    U.uAl.value = easeOut(u * 3);                                // fades in over the first third
    U.uK.value = baseK * (0.86 + 0.14 * e);                      // slow push-in
    U.uRot.value.set(
      sway * Math.sin(t * 0.42) * e + pxs * 2 * PM.POINTER_YAW - 0.6 * (1 - e),   // sweep into place, then sway
      pys * 2 * PM.POINTER_TILT
    );
  };

  const frame = now => {
    if (!running) return;
    raf = root.requestAnimationFrame(frame);
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    if (!sized && !resize()) return;
    if (warm > 0) {                                              // compile and upload once, invisibly, before the intro clock starts
      warm--; U.uAl.value = 0; tStart = null;
      if (draw() && !shaderOk()) fail('shader-error');
      return;
    }
    pose(now, dt);
    step(dt);
    draw();
  };
  const run = () => {
    if (running || reduce || document.hidden || !onScreen || failed) return;
    running = true; last = 0; raf = root.requestAnimationFrame(frame);
  };
  const halt = () => { running = false; if (raf) root.cancelAnimationFrame(raf); raf = 0; };

  if (root.ResizeObserver) {
    new ResizeObserver(() => { if (resize() && reduce) { pose(0, 0); draw(); } }).observe(host);
  } else {
    root.addEventListener('resize', () => { if (resize() && reduce) { pose(0, 0); draw(); } });
  }
  if (root.IntersectionObserver) {
    new IntersectionObserver(entries => {
      onScreen = entries[entries.length - 1].isIntersecting;
      if (onScreen) run(); else halt();
    }).observe(host);
  }
  doc.addEventListener('visibilitychange', () => { if (document.hidden) halt(); else run(); });
  root.addEventListener('pagehide', halt);
  root.addEventListener('pageshow', e => { if (e.persisted) run(); });
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());

  if (reduce) { if (resize()) { pose(0, 0); if (draw() && !shaderOk()) fail('shader-error'); } } else run();

  // State for tests and debugging. seek(u) jumps the intro to u (0..1) and lets it run on; freeze(u) holds it there.
  root.__ppStage = {
    debug: () => ({ model: id, particles: N, intro: +introU.toFixed(3), running: running, reduced: reduce, sized: sized, failed: failed,
                    programs: renderer.info && renderer.info.programs ? renderer.info.programs.length : -1,
                    w: host.clientWidth, h: host.clientHeight, dpr: U.uPR.value, yaw: +U.uRot.value.x.toFixed(3), tilt: +U.uRot.value.y.toFixed(3),
                    px: +pxs.toFixed(3), py: +pys.toFixed(3),
                    named: HN, hot: +hotE.toFixed(3), tip: shown ? { id: GID[shown.g - 1], src: shown.src } : null }),
    // Which named part a point of the window is on, as the pointer (or, with touch, a finger) would find it.
    hitAt: (x, y, touch) => {
      if (!tip || !ready()) return null;
      const r = host.getBoundingClientRect(), h = hitTest(x - r.left, y - r.top, touch ? REACH.touch : REACH.mouse);
      return h ? { id: GID[h.g - 1], d: +h.d.toFixed(1) } : null;
    },
    partIds: () => GID.filter(g => LABELS[g]),
    // A window point on part `id` that the pointer would find as that part right now (the model sways, so ask just before moving).
    // `at` (0 to 1) starts the search that far along the part's particles, counted outward from its middle, so tests can sample the whole part.
    partPoint: (id, at) => {
      const g = GID.indexOf(id) + 1;
      if (!tip || !g || !ready()) return null;
      setProj();
      const q = { x: 0, y: 0 }, xs = [], ys = [];
      let cx = 0, cy = 0;
      for (let k = 0; k < HN; k++) if (hg[k] === g) { project(k, q); xs.push(q.x); ys.push(q.y); cx += q.x; cy += q.y; }
      if (!xs.length) return null;
      cx /= xs.length; cy /= xs.length;
      const order = xs.map((v, j) => j).sort((a, b) => Math.hypot(xs[a] - cx, ys[a] - cy) - Math.hypot(xs[b] - cx, ys[b] - cy));
      const r = host.getBoundingClientRect();
      for (let n = Math.floor(clamp(at || 0, 0, 1) * (order.length - 1)); n < order.length; n++) {
        const j = order[n], h = hitTest(xs[j], ys[j], REACH.touch);        // the widest reach: a part behind the others must win with every part in front counted
        if (h && h.g === g) return { x: +(r.left + xs[j]).toFixed(1), y: +(r.top + ys[j]).toFixed(1) };
      }
      return null;
    },
    seek: u => { hold = null; tStart = performance.now() - (DELAY + clamp(u, 0, 1) * DUR) * 1000; warm = 0; return root.__ppStage.debug(); },
    freeze: u => { hold = u === null ? null : clamp(u, 0, 1); warm = 0; return root.__ppStage.debug(); }
  };
})(window);
