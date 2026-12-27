/* The 3D particle model panel of a project page: intro, parallax, theme, resize and teardown. */

import * as THREE from 'three';
import { signalPageReady } from '../components/page-transition.js';
import { clamp, prefersReducedMotion } from '../utils/device.js';
import { mulberry32 } from '../utils/random.js';
import { createPartLabels } from './part-labels.js';
import PM from './project-models/index.js';
import { FRAGMENT_SHADER, VERTEX_SHADER } from './project-shaders.js';
import { CAMERA_Z } from './scene-constants.js';

const easeOut = (x) => 1 - Math.pow(1 - clamp(x, 0, 1), 3);

const FIT = 0.42;
const FOV = 24;
const VIEW_H = 2 * CAMERA_Z * Math.tan((FOV * Math.PI) / 360);
const DELAY = 0.3;
const DUR = 3.0;
const POINTER_EASE = 3;

export function mountProjectStage(host) {
  const html = document.documentElement;
  const reduce = prefersReducedMotion();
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

  const canvas = document.createElement('canvas');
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

  const SMALL = window.innerWidth < 768;
  const particleCount = SMALL ? 14000 : 22000;

  const built = PM.buildModel(id, particleCount);
  const positions = built.points;
  const sway = PM.meta(id).sway;
  const rnd = mulberry32(20261121);
  const start = new Float32Array(particleCount * 3);
  const seed = new Float32Array(particleCount);
  for (let i = 0; i < particleCount; i++) {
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
  geo.setAttribute('tTo', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aS', new THREE.BufferAttribute(seed, 1));
  geo.setAttribute('aG', new THREE.BufferAttribute(Float32Array.from(built.groups), 1));

  const initLight = html.dataset.theme === 'light' ? 1 : 0;
  const uniforms = {
    uT: { value: 0 },
    uPR: { value: 1 },
    uAsp: { value: 1 },
    uMix: { value: 0 },
    uK: { value: 1 },
    uAl: { value: 0 },
    uHot: { value: 0 },
    uHotE: { value: 0 },
    uLight: { value: initLight },
    uDens: { value: 1 },
    uM: { value: new THREE.Vector2(9, 9) },
    uRot: { value: new THREE.Vector2() },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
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
    uniforms.uLight.value = light ? 1 : 0;
    material.blendDst = light ? THREE.OneMinusSrcAlphaFactor : THREE.OneFactor;
  };
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(points);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
  camera.position.set(0, 0, CAMERA_Z);

  let baseK = 1;
  let sized = false;
  const resize = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (failed || !w || !h) return false;
    const dpr = Math.min(window.devicePixelRatio || 1, SMALL ? 1.5 : 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    baseK = (FIT * Math.min(w, h) * (VIEW_H / h)) / PM.RADIUS;
    uniforms.uAsp.value = w / h;
    uniforms.uPR.value = dpr;
    uniforms.uDens.value = clamp(Math.min(w, h) / 520, 0.62, 1.0);
    sized = true;
    labels.clear();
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
    window,
    'pointermove',
    (e) => {
      if (e.pointerType === 'touch') return;
      px = e.clientX / window.innerWidth - 0.5;
      py = e.clientY / window.innerHeight - 0.5;
      const r = host.getBoundingClientRect();
      if (r.width && r.height && !reduce) {
        uniforms.uM.value.set(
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
    uniforms.uM.value.set(9, 9);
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
    labels.clearTimers();
    if (onStageTheme) {
      window.removeEventListener('uav-theme-change', onStageTheme);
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
    labels.remove();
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

  const ready = () => sized && !failed && introU >= 0.985;
  const labels = createPartLabels({
    built,
    positions,
    particleCount,
    host,
    camera,
    uniforms,
    reducedMotion: reduce,
    listen,
    isReady: ready,
    hasFailed: () => failed,
    draw,
    modelName: PM.meta(id).name,
  });

  const pose = (now, dt) => {
    if (reduce) {
      introU = 1;
      uniforms.uMix.value = 1;
      uniforms.uAl.value = 1;
      uniforms.uK.value = baseK;
      uniforms.uRot.value.set(0, 0);
      return;
    }
    const t = now / 1000;
    if (tStart === null) tStart = now;
    const u = hold !== null ? hold : clamp(((now - tStart) / 1000 - DELAY) / DUR, 0, 1);
    introU = u;
    const e = easeOut(u);
    pxs += (px - pxs) * Math.min(1, dt * POINTER_EASE);
    pys += (py - pys) * Math.min(1, dt * POINTER_EASE);
    uniforms.uT.value = t;
    uniforms.uMix.value = 1 - Math.pow(1 - u, 2);
    uniforms.uAl.value = easeOut(u * 3);
    uniforms.uK.value = baseK * (0.86 + 0.14 * e);
    uniforms.uRot.value.set(
      sway * Math.sin(t * 0.42) * e + pxs * 2 * PM.POINTER_YAW - 0.6 * (1 - e),
      pys * 2 * PM.POINTER_TILT
    );
  };

  let signaledReady = false;
  const fromCurtain = html.classList.contains('pt-curtain-on');
  const frame = (now) => {
    if (!running) return;
    raf = window.requestAnimationFrame(frame);
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    if (!sized && !resize()) return;
    if (warm > 0) {
      warm--;
      uniforms.uAl.value = 0;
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
    labels.step(dt);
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
    raf = window.requestAnimationFrame(frame);
  };
  const halt = () => {
    running = false;
    if (raf) window.cancelAnimationFrame(raf);
    raf = 0;
  };

  if (window.ResizeObserver) {
    resizeObs = new ResizeObserver(() => {
      if (resize() && reduce) {
        pose(0, 0);
        draw();
      }
    });
    resizeObs.observe(host);
  } else {
    listen(window, 'resize', () => {
      if (resize() && reduce) {
        pose(0, 0);
        draw();
      }
    });
  }
  if (window.IntersectionObserver) {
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
  window.addEventListener('uav-theme-change', onStageTheme);
  listen(document, 'visibilitychange', () => {
    if (document.hidden) halt();
    else run();
  });
  listen(window, 'pagehide', (e) => {
    if (e.persisted) halt();
    else disposeResources();
  });
  listen(window, 'pageshow', (e) => {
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
    window.__ppStage = {
      debug: () => ({
        model: id,
        particles: particleCount,
        intro: +introU.toFixed(3),
        running,
        reduced: reduce,
        sized,
        failed,
        programs: renderer.info && renderer.info.programs ? renderer.info.programs.length : -1,
        w: host.clientWidth,
        h: host.clientHeight,
        dpr: uniforms.uPR.value,
        yaw: +uniforms.uRot.value.x.toFixed(3),
        tilt: +uniforms.uRot.value.y.toFixed(3),
        px: +pxs.toFixed(3),
        py: +pys.toFixed(3),
        ...labels.dev.state(),
      }),
      hitAt: labels.dev.hitAt,
      partIds: labels.dev.partIds,
      partPoint: labels.dev.partPoint,
      seek: (u) => {
        hold = null;
        tStart = performance.now() - (DELAY + clamp(u, 0, 1) * DUR) * 1000;
        warm = 0;
        return window.__ppStage.debug();
      },
      freeze: (u) => {
        hold = u === null ? null : clamp(u, 0, 1);
        warm = 0;
        return window.__ppStage.debug();
      },
    };
  }
}
