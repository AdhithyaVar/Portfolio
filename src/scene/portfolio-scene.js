/* Main portfolio 3D scene orchestrator.
 * Connects scroll choreography, text reveals, nav tracking, responsive collision bounds,
 * WebGL lifecycle/disposal, and the 6 modular particle layers under src/scene/.
 */

import * as THREE from 'three';
import { loadModelAssets } from '../loaders/model-assets.js';
import { loadContactScene } from '../loaders/contact-scene.js';
import { graftRobotHead, HEAD_META } from '../loaders/robot-model.js';
import {
  clamp,
  damp,
  getPageTop,
  isLowEndDevice,
  lerp,
  makeRandomHelpers,
  prefersReducedMotion,
  smoothstep,
  TAU,
  wrapTurn,
} from '../utils/device.js';
import { VSM, FSM } from './shaders.js';
import { buildMorphTargets } from './morph-targets.js';
import { createRobotLightFill } from './robot-fill.js';
import { createNeuralNetworkOverlay } from './network-overlay.js';
import { createBrainLayer } from './brain-layer.js';
import { createTypingHands } from './typing-hands.js';
import { createGapSpark } from './gap-spark.js';
import { createNightSky } from './night-sky.js';

const BG_LIGHT_RGB = [246 / 255, 244 / 255, 240 / 255]; // #f6f4f0 warm gallery ivory
const IVORY = 0xece8e1;
const CAMERA_Z = 17.55;
const SCENE_ALPHA = 0.96;
const MON_YAW = -0.22;
const MON_NET_SCALE = 0.6;
const MON_SCREEN_GX = -0.0394;
const MON_SCREEN_GY = 0.3835;
const MON_SCREEN_GZ = 0.1762;
const SECTION_IDS = ['top', 'about', 'work', 'skills', 'education', 'contact'];
const MODEL_INDICES = [0, 1, 2, 3, 4, 5]; // Robot, Brain, Neural Net, Monitor, Keyboard, Contact hands

// Bounding half-extents [halfWidth, halfHeight] in G local space (includes perspective allowance)
const MODEL_EXTENTS = [
  [2.35, 2.35], // 0: Robot
  [2.75, 2.75], // 1: Brain
  [2.5, 2.5],   // 2: Neural Net (centered behind #work carousel)
  [3.12, 2.2],  // 3: Monitor (raw halfW ~2.99, front z +1.22)
  [4.35, 1.55], // 4: Keyboard (raw halfW ~4.015, front z +1.91)
  [3.3, 3.3],   // 5: Contact hands
];

export async function initPortfolioScene(onReady) {
  const still = prefersReducedMotion();
  const k = still ? 0 : 1;
  let notifiedReady = false;
  const notifyReady = () => {
    if (notifiedReady) return;
    notifiedReady = true;
    if (typeof onReady === 'function') onReady();
  };

  // Subtle 3D tilt on hover cards (desktop fine pointer only)
  document.querySelectorAll('.card').forEach((el) => {
    el.addEventListener('pointermove', (e) => {
      if (still || window.innerWidth < 1024) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--ry', ((e.clientX - r.left) / r.width - 0.5) * 8 + 'deg');
      el.style.setProperty('--rx', (0.5 - (e.clientY - r.top) / r.height) * 8 + 'deg');
    });
    el.addEventListener('pointerleave', () => {
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
    });
  });

  // Geometry cache for zero-overhead per-frame updates
  let sectionBounds = [];
  let sectionCenters = [];
  let slotGeometry = [];
  let cachedInnerWidth = window.innerWidth;
  let cachedInnerHeight = window.innerHeight;
  let maxScroll = 1;

  const sceneSections = SECTION_IDS.map((id) => document.getElementById(id));
  const sceneItems = sceneSections.map((section) =>
    section
      ? Array.from(
          section.querySelectorAll(
            'h1, h2, p, .eyebrow, .hero-actions, .card, .skills, .background-block, .links, .project-carousel'
          )
        )
          .filter((el) => el.classList.contains('project-carousel') || !el.closest('.project-carousel'))
          .map((el, index) => {
            el.classList.add('scene-animated');
            return { el, index };
          })
      : []
  );

  let cinemaY = window.scrollY;

  const updateSceneText = (dt = 0.016) => {
    if (still) return;
    cinemaY += (window.scrollY - cinemaY) * damp(7.5, dt);
    const height = cachedInnerHeight || window.innerHeight;
    const bounds = sectionBounds.length
      ? sectionBounds
      : sceneSections.map((s) => ({ top: getPageTop(s), height: s ? s.offsetHeight : height }));

    sceneSections.forEach((section, s) => {
      if (!section) return;
      const b = bounds[s] || { top: getPageTop(section), height: section.offsetHeight };
      const top = b.top - cinemaY;
      const bottom = top + b.height;
      sceneItems[s].forEach(({ el, index }) => {
        const entering =
          s === 0 ? 1 : smoothstep((height * 0.9 - top - index * 12) / (height * 0.65));
        const exiting = smoothstep((height * 0.4 - bottom + index * 8) / (height * 0.58));
        const alpha = clamp(entering * (1 - exiting), 0, 1);
        const y = (1 - entering) * 18 - exiting * 16;
        el.style.setProperty('--scene-opacity', alpha.toFixed(4));
        el.style.setProperty('--scene-y', y.toFixed(2) + 'px');
        el.style.setProperty('--scene-x', '0px');
        el.style.setProperty('--scene-blur', ((1 - alpha) * 2).toFixed(2) + 'px');
        el.style.setProperty('--scene-scale', '1');
      });
    });
  };

  if (!still) {
    document.body.classList.add('cinema-ready');
  }

  // Active navbar indicator on scroll
  const navLinks = Array.from(document.querySelectorAll('nav a.nav-link'));
  let lastActiveId = '';
  const updateNavActive = () => {
    const scrollMid = window.scrollY + (cachedInnerHeight || window.innerHeight) * 0.35;
    let currentId = 'top';
    sceneSections.forEach((sec) => {
      if (sec && getPageTop(sec) <= scrollMid) currentId = sec.id;
    });
    const expEl = document.getElementById('experience');
    if (expEl && getPageTop(expEl) <= scrollMid && currentId === 'about') {
      currentId = 'experience';
    }
    if (currentId !== lastActiveId) {
      lastActiveId = currentId;
      navLinks.forEach((link) => {
        const href = link.getAttribute('href').replace('#', '');
        if (href === currentId) {
          link.classList.add('active');
          link.setAttribute('aria-current', 'true');
          if ((cachedInnerWidth || window.innerWidth) < 768 && link.scrollIntoView) {
            link.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
          }
        } else {
          link.classList.remove('active');
          link.removeAttribute('aria-current');
        }
      });
    }
  };
  window.addEventListener('scroll', updateNavActive, { passive: true });
  updateNavActive();

  const lowEnd = isLowEndDevice();

  // WebGL Renderer Setup
  const cv = document.getElementById('bg');
  if (!cv) {
    notifyReady();
    return;
  }
  let R;
  try {
    R = new THREE.WebGLRenderer({
      canvas: cv,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
  } catch (e) {
    if (import.meta.env.DEV) console.error('WebGL init failed:', e);
    cv.remove();
    notifyReady();
    return;
  }

  const bgCol = new THREE.Color();
  let themeTarget = document.documentElement.dataset.theme === 'light' ? 1 : 0;
  let lightMix = themeTarget;
  let curUseLightBlend = null;
  const onThemeChange = (e) => {
    themeTarget =
      (e.detail ? e.detail.theme : document.documentElement.dataset.theme) === 'light' ? 1 : 0;
  };
  window.addEventListener('uav-theme-change', onThemeChange);
  bgCol.setRGB(
    BG_LIGHT_RGB[0] * lightMix,
    BG_LIGHT_RGB[1] * lightMix,
    BG_LIGHT_RGB[2] * lightMix,
    THREE.SRGBColorSpace
  );
  R.setClearColor(bgCol, 1);

  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const S = new THREE.Scene();
  const C = new THREE.PerspectiveCamera(24, 1, 0.1, 200);
  C.position.z = CAMERA_Z;

  // Radial particle sprite texture
  const c2 = document.createElement('canvas');
  c2.width = c2.height = 64;
  const x2 = c2.getContext('2d');
  const gr = x2.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.3, 'rgba(255,255,255,0.8)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x2.fillStyle = gr;
  x2.fillRect(0, 0, 64, 64);
  const dot = new THREE.CanvasTexture(c2);

  const BG = (a) =>
    new THREE.BufferGeometry().setAttribute(
      'position',
      new THREE.BufferAttribute(a instanceof Float32Array ? a : new Float32Array(a), 3)
    );
  const LM = (o) => new THREE.LineBasicMaterial({ color: IVORY, transparent: true, opacity: o });

  // Fetch packed brain, robot & contact hands binaries in parallel
  let brainData;
  let robotData;
  let contactScene = null;
  try {
    const [assets, loadedContact] = await Promise.all([loadModelAssets(), loadContactScene()]);
    brainData = assets.brainData;
    robotData = graftRobotHead(assets.robotData);
    contactScene = loadedContact;
    if (import.meta.env.DEV) {
      window.NiwwrdRobotData = robotData;
    }
  } catch (err) {
    if (import.meta.env.DEV) console.error('Could not initialize 3D assets:', err);
    dot.dispose();
    R.dispose();
    cv.remove();
    notifyReady();
    return;
  }

  const { rn, R2 } = makeRandomHelpers();
  const MT = buildMorphTargets({ robotData, brainData, contactScene, rn, R2, TAU });

  const UM = {
    uW: { value: new THREE.Vector4(1, 0, 0, 0) },
    uR: { value: new THREE.Vector4() },
    uT: { value: 0 },
    uK: { value: 0 },
    uPR: { value: 1 },
    uAsp: { value: 1 },
    uB: { value: 0 },
    uAl: { value: 0.55 },
    uScreenMix: { value: 0 },
    uChain23: { value: 0 },
    uChain34: { value: 0 },
    uSceneMix: { value: 0 },
    uPS: { value: 1 },
    uLight: { value: lightMix },
    uHeadOpen: { value: 0 },
    uRobotDrop: { value: 0 },
    uRobotAlpha: { value: 1 },
    uShellAlpha: { value: 1 },
    uHeadPivot: { value: MT.headPivot.clone() },
    uHeadCenter: { value: MT.headCenter.clone() },
    uHeadRight: { value: new THREE.Vector3(...HEAD_META.right).normalize() },
    uHeadFwd: { value: new THREE.Vector3(...HEAD_META.fwd).normalize() },
    uM: { value: new THREE.Vector2(9, 9) },
  };

  const mgeo = new THREE.BufferGeometry();
  mgeo.setAttribute('position', new THREE.BufferAttribute(MT.T[0], 3));
  [1, 2, 3, 4, 5].forEach((q) => mgeo.setAttribute(`t${q}`, new THREE.BufferAttribute(MT.T[q], 3)));
  mgeo.setAttribute('aS', new THREE.BufferAttribute(MT.sd, 1));
  mgeo.setAttribute('aE', new THREE.BufferAttribute(MT.em, 1));
  mgeo.setAttribute('aL', new THREE.BufferAttribute(MT.fl, 1));
  mgeo.setAttribute('aMonRole', new THREE.BufferAttribute(MT.monRole, 1));
  mgeo.setAttribute('aN', new THREE.BufferAttribute(MT.nrN, 3));
  mgeo.setAttribute('aPart', new THREE.BufferAttribute(MT.nrPart, 1));

  const G = new THREE.Group();
  S.add(G);

  const MP = new THREE.Points(
    mgeo,
    new THREE.ShaderMaterial({
      uniforms: UM,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: VSM,
      fragmentShader: FSM,
    })
  );
  MP.frustumCulled = false;
  MP.scale.setScalar(1.2);
  G.add(MP);

  // Build modular 3D layers
  const ROB_EXTRA = createRobotLightFill({ MT, UM, G, lowEnd, rn, R2 });
  const HNET = createNeuralNetworkOverlay({ G, BG, LM, V, IV: IVORY, dot, rn, TAU });
  const BR = createBrainLayer({ brainData, G, BG, dot, lowEnd, rn });
  const HANDS = createTypingHands({ G, MP, IV: IVORY, dot, rn, R2, cl: clamp, lerp });
  const SPARK = contactScene ? createGapSpark({ G, MP, dot }) : null;
  const SKY = createNightSky({ S, uPR: UM.uPR, lightMix, lowEnd, rn, TAU });

  // Pre-allocated theme colors for zero per-frame allocations during dark <-> light blending
  const C_DARK_IV = new THREE.Color(IVORY);
  const C_DARK_WHITE = new THREE.Color(0xffffff);
  const C_DARK_SPARK = new THREE.Color(0xe6f2ff);
  const C_LIGHT_INK = new THREE.Color(0x000000);
  const C_LIGHT_CHARCOAL = new THREE.Color(0x11100f);
  const C_LIGHT_SPARK = new THREE.Color(0x0e63b8);
  const C_HAND_STIPPLE_LIGHT = new THREE.Color(0x141414);

  const themedMaterials = [
    MP.material,
    HNET.lm,
    HNET.pm,
    HNET.smat,
    BR.fm,
    BR.nm,
    BR.hm,
    BR.am,
    BR.sm,
    HANDS.boneMat,
    HANDS.jointMat,
    HANDS.tipMat,
    HANDS.stippleMat,
    HANDS.keyRingMat,
    SKY.starMat,
    SKY.trailMat,
    SKY.headMat,
    ...(SPARK ? [SPARK.mat] : []),
  ];

  const syncSceneTheme = (mix) => {
    const useLightBlend = mix >= 0.25;
    if (useLightBlend !== curUseLightBlend) {
      curUseLightBlend = useLightBlend;
      const blend = useLightBlend ? THREE.NormalBlending : THREE.AdditiveBlending;
      for (let i = 0; i < themedMaterials.length; i++) themedMaterials[i].blending = blend;
    }
    bgCol.setRGB(
      BG_LIGHT_RGB[0] * mix,
      BG_LIGHT_RGB[1] * mix,
      BG_LIGHT_RGB[2] * mix,
      THREE.SRGBColorSpace
    );
    R.setClearColor(bgCol, 1);
    UM.uLight.value = mix;
    SKY.starUni.uLight.value = mix;
    SKY.trailUni.uLight.value = mix;
    SKY.headUni.uLight.value = mix;

    HNET.lm.color.copy(C_DARK_IV).lerp(C_LIGHT_CHARCOAL, mix);
    HNET.pm.color.copy(C_DARK_IV).lerp(C_LIGHT_INK, mix);
    HNET.smat.color.copy(C_DARK_IV).lerp(C_LIGHT_INK, mix);

    BR.fm.color.copy(C_DARK_WHITE).lerp(C_LIGHT_INK, mix);
    BR.nm.color.copy(C_DARK_WHITE).lerp(C_LIGHT_INK, mix);
    BR.hm.color.copy(C_DARK_WHITE).lerp(C_LIGHT_INK, mix);
    BR.am.color.copy(C_DARK_WHITE).lerp(C_LIGHT_INK, mix);
    BR.sm.color.copy(C_DARK_WHITE).lerp(C_LIGHT_INK, mix);
    BR.fm.size = lerp(0.02, 0.044, mix);
    BR.nm.size = lerp(0.055, 0.088, mix);
    BR.hm.size = lerp(0.083, 0.115, mix);
    BR.am.size = lerp(0.135, 0.168, mix);
    BR.sm.size = lerp(0.075, 0.13, mix);

    HANDS.boneMat.color.copy(C_DARK_IV).lerp(C_LIGHT_INK, mix);
    HANDS.jointMat.color.copy(C_DARK_IV).lerp(C_LIGHT_INK, mix);
    HANDS.tipMat.color.copy(C_DARK_WHITE).lerp(C_LIGHT_INK, mix);
    HANDS.stippleMat.color.copy(C_DARK_IV).lerp(C_HAND_STIPPLE_LIGHT, mix);
    HANDS.keyRingMat.color.copy(C_DARK_WHITE).lerp(C_LIGHT_INK, mix);
    HANDS.jointMat.size = lerp(0.12, 0.15, mix);
    HANDS.tipMat.size = lerp(0.2, 0.27, mix);

    if (SPARK) SPARK.mat.color.copy(C_DARK_SPARK).lerp(C_LIGHT_SPARK, mix);
  };
  syncSceneTheme(lightMix);

  let Sm = 0;
  let sp = 0;
  let mx = 0;
  let my = 0;
  let cx = 0;
  let cy = 0;
  let px = 9;
  let py = 9;
  let sx = 9;
  let sy = 9;

  const modelSlots = SECTION_IDS.map((id) => document.querySelector(`#${id} .model-slot`));
  const contactBody = document.querySelector('#contact .contact-body');
  let contactTop = 0;

  const updateGeometryCache = () => {
    cachedInnerWidth = window.innerWidth;
    cachedInnerHeight = window.innerHeight;
    maxScroll = Math.max(1, document.documentElement.scrollHeight - cachedInnerHeight);
    contactTop = contactBody ? getPageTop(contactBody) - maxScroll : cachedInnerHeight * 0.6;

    sectionBounds = sceneSections.map((s) => ({
      top: getPageTop(s),
      height: s ? s.offsetHeight : cachedInnerHeight,
    }));
    sectionCenters = sectionBounds.map((b) =>
      clamp((b.top + b.height / 2 - cachedInnerHeight / 2) / maxScroll, 0, 1)
    );
    slotGeometry = modelSlots.map((slot) => {
      if (!slot) {
        return {
          cx: cachedInnerWidth * 0.75,
          cy: cachedInnerHeight * 0.5,
          w: cachedInnerWidth * 0.4,
          h: cachedInnerHeight * 0.65,
        };
      }
      const r = slot.getBoundingClientRect();
      return {
        cx: r.left + r.width / 2,
        cy: r.top + r.height / 2,
        w: r.width,
        h: r.height,
        left: r.left,
        right: r.right,
      };
    });
  };

  let visibleHeight = 7.4607;
  let visibleWidth = 7.4607;
  const rs = () => {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, lowEnd ? 1.5 : 2);
    R.setPixelRatio(dpr);
    R.setSize(W, H, false);
    C.aspect = W / H;
    UM.uPR.value = dpr;
    UM.uAsp.value = W / H;
    C.updateProjectionMatrix();
    C.updateMatrixWorld();

    const fovRad = (C.fov * Math.PI) / 180;
    visibleHeight = 2 * C.position.z * Math.tan(fovRad / 2);
    visibleWidth = visibleHeight * C.aspect;

    updateGeometryCache();
    updateNavActive();
  };

  let disposed = false;
  let rsRaf = 0;
  const onResize = () => {
    if (disposed || rsRaf) return;
    rsRaf = requestAnimationFrame(() => {
      rsRaf = 0;
      if (!disposed) rs();
    });
  };
  window.addEventListener('resize', onResize, { passive: true });
  rs();

  const onWindowLoad = () => {
    if (!disposed) rs();
  };
  window.addEventListener('load', onWindowLoad, { once: true });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready
      .then(() => {
        if (!disposed) rs();
      })
      .catch(() => {});
  }

  // Snap scroll/morph state directly to landed position (prevents Hero->Projects morph on hash return)
  const initP = maxScroll > 0 ? clamp(window.scrollY / maxScroll, 0, 1) : 0;
  sp = initP;
  cinemaY = window.scrollY;
  if (sectionCenters.length === sceneSections.length && initP > 0.001) {
    let initSv = MODEL_INDICES[MODEL_INDICES.length - 1];
    for (let j = 0; j < MODEL_INDICES.length - 1; j++) {
      if (initP <= sectionCenters[j + 1]) {
        const d = sectionCenters[j + 1] - sectionCenters[j];
        const initTt = d > 1e-4 ? clamp((initP - sectionCenters[j]) / d, 0, 1) : 1;
        initSv =
          MODEL_INDICES[j] +
          (MODEL_INDICES[j + 1] - MODEL_INDICES[j]) * smoothstep(clamp((initTt - 0.2) / 0.6, 0, 1));
        break;
      }
    }
    Sm = initSv;
  }
  updateSceneText(0);

  const contactLayout = () => {
    if (!contactScene) return null;
    const W = cachedInnerWidth || window.innerWidth;
    const H = cachedInnerHeight || window.innerHeight;
    const top = W >= 1024 ? 54 : 66;
    const bottom = Math.max(top + 140, contactTop + 6);
    const bandH = bottom - top;
    const handsW = (contactScene.box.x1 - contactScene.box.x0) * 1.2;
    const scale = (1.03 * visibleWidth) / handsW;
    const cyPx = top + bandH * 0.52;
    return {
      x: 0,
      y: (1 - (cyPx / H) * 2) * (visibleHeight / 2),
      scale,
    };
  };

  const mv = (e) => {
    if (still) return;
    mx = e.clientX / window.innerWidth - 0.5;
    my = e.clientY / window.innerHeight - 0.5;
    px = mx * 2;
    py = -my * 2;
    if (sx > 5) {
      sx = px;
      sy = py;
    }
  };
  const onPointerDown = (e) => {
    mv(e);
    if (!still) UM.uB.value = 1;
  };
  const onPointerLeave = () => {
    px = 9;
    py = 9;
  };
  window.addEventListener('pointermove', mv, { passive: true });
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  document.documentElement.addEventListener('pointerleave', onPointerLeave);

  const checkCollision = (centerWorld, targetScale, stageIdx, activeSecIdx) => {
    const W = cachedInnerWidth || window.innerWidth;
    const H = cachedInnerHeight || window.innerHeight;
    const isDesktop = W >= 1024 && C.aspect >= 1.02;
    const ext = MODEL_EXTENTS[stageIdx] || [2.7, 2.7];
    const halfW = ext[0];
    const halfH = ext[1];

    const ndcX = centerWorld.x / (visibleWidth / 2);
    const ndcY = centerWorld.y / (visibleHeight / 2);
    let screenX = ((ndcX + 1) / 2) * W;
    let screenY = ((1 - ndcY) / 2) * H;

    let halfWPx = ((halfW * targetScale) / visibleWidth) * W;
    let halfHPx = ((halfH * targetScale) / visibleHeight) * H;
    const pad = Math.max(18, W * 0.015);
    const headerSafeBottom = 68;

    const sec = sceneSections[activeSecIdx] || sceneSections[0];
    const contentEl = sec
      ? sec.querySelector('.section-content') || sec.querySelector('.work-intro')
      : null;
    let finalScale = targetScale;

    if (contentEl) {
      const cRect = contentEl.getBoundingClientRect();
      if (isDesktop) {
        const minAllowedX = cRect.right + halfWPx + pad;
        const maxAllowedX = W - halfWPx - pad;
        if (screenX < minAllowedX || screenX > maxAllowedX) {
          const availableWidth = W - pad - (cRect.right + pad);
          if (availableWidth >= halfWPx * 2) {
            screenX = clamp(screenX, minAllowedX, maxAllowedX);
          } else {
            const maxHalfWPx = Math.max(60, availableWidth / 2);
            finalScale = clamp(((maxHalfWPx / W) * visibleWidth) / halfW, 0.34, targetScale);
            screenX = cRect.right + pad + maxHalfWPx;
          }
        }
      } else {
        const maxAllowedY = cRect.top - halfHPx - pad;
        if (screenY > maxAllowedY && maxAllowedY > headerSafeBottom + halfHPx) {
          screenY = maxAllowedY;
        } else if (screenY + halfHPx > cRect.top) {
          const availableHeight = Math.max(120, cRect.top - (headerSafeBottom + pad * 2));
          const maxHalfHPx = availableHeight / 2;
          finalScale = clamp(((maxHalfHPx / H) * visibleHeight) / halfH, 0.32, targetScale);
          screenY = headerSafeBottom + pad + maxHalfHPx;
        }
      }
    }

    halfWPx = ((halfW * finalScale) / visibleWidth) * W;
    halfHPx = ((halfH * finalScale) / visibleHeight) * H;
    screenX = clamp(screenX, halfWPx + pad, W - halfWPx - pad);
    screenY = clamp(screenY, headerSafeBottom + halfHPx + pad, H - halfHPx - pad);

    return {
      x: ((screenX / W) * 2 - 1) * (visibleWidth / 2),
      y: -((screenY / H) * 2 - 1) * (visibleHeight / 2),
      scale: finalScale,
    };
  };

  let rafId = 0;
  let checkedShader = false;
  let isPageVisible = !document.hidden;
  const brainOrigin = MT.headCenter.clone().multiplyScalar(1.2);
  const startMs = performance.now();
  let prevMs = startMs;
  let brainSpinAngle = HEAD_META.yaw;

  const onContextLost = (e) => {
    e.preventDefault();
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (import.meta.env.DEV) console.warn('WebGL context lost. Attempting recovery...');
  };
  const onContextRestored = () => {
    if (import.meta.env.DEV) console.info('WebGL context restored.');
    rs();
    scheduleLoop();
  };
  cv.addEventListener('webglcontextlost', onContextLost, false);
  cv.addEventListener('webglcontextrestored', onContextRestored, false);

  const disposeScene = ({ removeCanvas = false } = {}) => {
    if (disposed) return;
    disposed = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (rsRaf) {
      cancelAnimationFrame(rsRaf);
      rsRaf = 0;
    }
    window.removeEventListener('scroll', updateNavActive);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('load', onWindowLoad);
    window.removeEventListener('pointermove', mv);
    window.removeEventListener('pointerdown', onPointerDown);
    document.documentElement.removeEventListener('pointerleave', onPointerLeave);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('uav-theme-change', onThemeChange);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('pageshow', onPageShow);
    cv.removeEventListener('webglcontextlost', onContextLost);
    cv.removeEventListener('webglcontextrestored', onContextRestored);

    S.traverse((obj) => {
      if (obj.geometry && typeof obj.geometry.dispose === 'function') obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => m && typeof m.dispose === 'function' && m.dispose());
        } else if (typeof obj.material.dispose === 'function') {
          obj.material.dispose();
        }
      }
    });
    dot.dispose();
    R.dispose();
    if (removeCanvas) cv.remove();
  };

  const scheduleLoop = () => {
    if (disposed || !isPageVisible || rafId) return;
    prevMs = performance.now();
    rafId = requestAnimationFrame(loop);
  };

  const onVisibilityChange = () => {
    isPageVisible = !document.hidden;
    if (isPageVisible) scheduleLoop();
    else if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };
  const onPageHide = (e) => {
    if (e.persisted) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    } else {
      disposeScene({ removeCanvas: false });
    }
  };
  const onPageShow = (e) => {
    if (e.persisted && !disposed) {
      isPageVisible = !document.hidden;
      scheduleLoop();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);

  function loop() {
    rafId = 0;
    if (disposed || !isPageVisible) return;
    if (import.meta.env.DEV && window.__sceneHold) {
      rafId = requestAnimationFrame(loop);
      return;
    }

    const nowMs = performance.now();
    const rawDt = Math.min((nowMs - prevMs) / 1000, 0.05);
    const dt = rawDt * k;
    prevMs = nowMs;
    const t = ((nowMs - startMs) / 1000) * k;

    if (k === 0) {
      if (lightMix !== themeTarget) {
        lightMix = themeTarget;
        syncSceneTheme(lightMix);
      }
    } else if (Math.abs(themeTarget - lightMix) > 0.001) {
      lightMix += (themeTarget - lightMix) * damp(6.2, rawDt);
      if (Math.abs(themeTarget - lightMix) <= 0.001) lightMix = themeTarget;
      syncSceneTheme(lightMix);
    }

    updateSceneText(dt);

    const max = maxScroll || Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const p = max > 0 ? window.scrollY / max : 0;

    // Reduced motion: no easing, state jumps straight to its target (dt is 0, so damp() would freeze it).
    const follow = (lambda) => (still ? 1 : damp(lambda, dt));

    sp += (p - sp) * follow(5.2);
    cx += (mx - cx) * damp(5.2, dt);
    cy += (my - cy) * damp(5.2, dt);
    sx += (px - sx) * damp(13.5, dt);
    sy += (py - sy) * damp(13.5, dt);

    const A =
      sectionCenters.length === sceneSections.length
        ? sectionCenters
        : sceneSections.map((e) =>
            clamp((getPageTop(e) + e.offsetHeight / 2 - window.innerHeight / 2) / Math.max(1, max), 0, 1)
          );
    let sv = MODEL_INDICES[MODEL_INDICES.length - 1];
    let activeSecIdx = 0;
    let j0 = 0;
    let j1 = 0;
    let tt = 0;
    for (let j = 0; j < MODEL_INDICES.length - 1; j++) {
      if (sp <= A[j + 1]) {
        const d = A[j + 1] - A[j];
        tt = d > 1e-4 ? clamp((sp - A[j]) / d, 0, 1) : 1;
        if (still) tt = tt < 0.5 ? 0 : 1; // swap models at the midpoint, no scroll-linked morph
        sv =
          MODEL_INDICES[j] +
          (MODEL_INDICES[j + 1] - MODEL_INDICES[j]) * smoothstep(clamp((tt - 0.2) / 0.6, 0, 1));
        activeSecIdx = still && tt === 1 ? j + 1 : j;
        j0 = j;
        j1 = j + 1;
        break;
      }
    }
    if (sp > A[A.length - 1]) {
      j0 = j1 = A.length - 1;
      activeSecIdx = A.length - 1;
    }

    Sm += (sv - Sm) * follow(6.5);

    const t01 = clamp(Sm, 0, 1);
    const t12 = clamp(Sm - 1, 0, 1);
    const t23 = clamp(Sm - 2, 0, 1);
    const t34 = clamp(Sm - 3, 0, 1);
    const isChainStage = Sm < 1.98;
    const mScene = contactScene && Sm >= 4.0 ? smoothstep(clamp(Sm - 4, 0, 1)) : 0;

    let mpAlpha;
    let brainOpacity = 0;
    let brainLocalScale = 1;
    let brainPosX = 0;
    let brainPosY = 0;
    let brainPosZ = 0;
    let netAlpha;
    let netScale;
    let netPosX = 0;
    let netPosY = 0;
    let netPosZ = 0;
    let netAlignT = 0;
    let netCharge = 0;
    let turb;

    if (Sm < 1.0) {
      const headOpen = smoothstep(clamp(t01 / 0.56, 0, 1));
      const shellAlpha = 1.0 - smoothstep(clamp((t01 - 0.42) / 0.36, 0, 1));
      const robotDrop = smoothstep(clamp((t01 - 0.20) / 0.65, 0, 1));
      const robotAlpha = 1.0 - smoothstep(clamp((t01 - 0.18) / 0.48, 0, 1));
      const brainRise = smoothstep(clamp((t01 - 0.16) / 0.60, 0, 1));
      const brainFadeIn = smoothstep(clamp((t01 - 0.08) / 0.26, 0, 1));

      UM.uW.value.set(1, 0, 0, 0);
      UM.uScreenMix.value = 0;
      UM.uChain23.value = 0;
      UM.uChain34.value = 0;
      UM.uSceneMix.value = 0;
      UM.uHeadOpen.value = headOpen;
      UM.uRobotDrop.value = robotDrop;
      UM.uRobotAlpha.value = robotAlpha;
      UM.uShellAlpha.value = shellAlpha;
      mpAlpha = 1.0;
      MP.scale.setScalar(1.2);

      brainOpacity = brainFadeIn;
      brainLocalScale = lerp(0.19, 1.0, brainRise);
      brainPosX = lerp(brainOrigin.x, 0, brainRise);
      brainPosY = lerp(brainOrigin.y + 0.08, 0, brainRise);
      brainPosZ = lerp(brainOrigin.z, 0, brainRise);
      netAlpha = 0;
      netScale = 0.16;
      turb = 0;
    } else if (Sm < 2.0) {
      const diveT = smoothstep(clamp(t12 / 0.80, 0, 1));
      const diveEase = Math.pow(diveT, 1.35);
      const brainFadeOut = 1.0 - smoothstep(clamp((t12 - 0.36) / 0.46, 0, 1));
      const netGrow = smoothstep(clamp((t12 - 0.24) / 0.62, 0, 1));
      const netFadeIn = smoothstep(clamp((t12 - 0.22) / 0.44, 0, 1));

      UM.uHeadOpen.value = 0;
      UM.uRobotDrop.value = 0;
      UM.uRobotAlpha.value = 1;
      UM.uShellAlpha.value = 1;
      UM.uW.value.set(0, 0, 1, 0);
      UM.uScreenMix.value = 0;
      UM.uChain23.value = 0;
      UM.uChain34.value = 0;
      UM.uSceneMix.value = 0;

      brainOpacity = brainFadeOut;
      brainLocalScale = lerp(1.0, 3.6, diveEase);
      brainPosZ = lerp(0, 4.5, diveEase);

      netAlpha = netFadeIn;
      netScale = lerp(0.16, 1.0, netGrow);
      mpAlpha = netFadeIn;
      MP.scale.setScalar(1.2 * netScale);
      turb = 0;
    } else if (Sm < 3.0) {
      const pull = smoothstep(clamp(t23 / 0.82, 0, 1));
      UM.uHeadOpen.value = 0;
      UM.uRobotDrop.value = 0;
      UM.uRobotAlpha.value = 1;
      UM.uShellAlpha.value = 1;
      UM.uW.value.set(0, 0, 0, 1);
      UM.uScreenMix.value = 0;
      UM.uChain23.value = t23;
      UM.uChain34.value = 0;
      UM.uSceneMix.value = 0;
      MP.scale.setScalar(1.2);

      netScale = lerp(1.0, MON_NET_SCALE, pull);
      netPosX = lerp(0, MON_SCREEN_GX, pull);
      netPosY = lerp(0, MON_SCREEN_GY, pull);
      netPosZ = lerp(0, MON_SCREEN_GZ, pull);
      netAlignT = pull;
      netAlpha = 1.0;
      netCharge = Math.sin(Math.PI * clamp(t23 / 0.78, 0, 1)) * 0.22;
      mpAlpha = 1.0;
      turb = 0;
    } else if (Sm < 4.0) {
      const down = smoothstep(clamp(t34 / 0.42, 0, 1));
      UM.uHeadOpen.value = 0;
      UM.uRobotDrop.value = 0;
      UM.uRobotAlpha.value = 1;
      UM.uShellAlpha.value = 1;
      UM.uW.value.set(0, 0, 0, 1);
      UM.uScreenMix.value = smoothstep(t34);
      UM.uChain23.value = 1;
      UM.uChain34.value = t34;
      UM.uSceneMix.value = 0;
      MP.scale.setScalar(1.2);

      netScale = lerp(MON_NET_SCALE, 0.16, down);
      netPosX = MON_SCREEN_GX;
      netPosY = MON_SCREEN_GY - down * 0.3;
      netPosZ = MON_SCREEN_GZ;
      netAlignT = 1.0;
      netAlpha = 1.0 - smoothstep(clamp((t34 - 0.1) / 0.28, 0, 1));
      mpAlpha = lerp(1.0 - 0.6 * smoothstep(t34), 1.0 - 0.32 * smoothstep(t34), lightMix);
      turb = 0;
    } else {
      UM.uHeadOpen.value = 0;
      UM.uRobotDrop.value = 0;
      UM.uRobotAlpha.value = 1;
      UM.uShellAlpha.value = 1;
      UM.uW.value.set(0, 0, 0, 1);
      UM.uScreenMix.value = 1;
      UM.uChain23.value = 1;
      UM.uChain34.value = 1;
      UM.uSceneMix.value = mScene;
      MP.scale.setScalar(1.2);

      netAlpha = 0;
      netScale = 1.0;
      turb = Math.sin(Math.PI * mScene) * 0.4;
      mpAlpha =
        lerp(lerp(0.4, 0.68, lightMix), SCENE_ALPHA, mScene) *
        (contactScene ? 1 : 1 - smoothstep(clamp(Sm - 4, 0, 1)));
    }

    const keyboardAngle = 0;
    UM.uK.value = turb;

    const handsAlpha =
      Sm >= 3.0 && Sm < 4.0
        ? smoothstep(clamp((t34 - 0.72) / 0.24, 0, 1))
        : Sm >= 4.0
          ? 1.0 - smoothstep(clamp(mScene / 0.35, 0, 1))
          : 0;
    HANDS.update(t, handsAlpha, lightMix);

    // Smoothly accumulate brain yaw from HEAD_META.yaw so Hero idle time never whips rotation
    const brainSpinMix = smoothstep(clamp((t01 - 0.35) / 0.45, 0, 1));
    const brainSpeedMix = Sm < 1 ? brainSpinMix : 1;
    brainSpinAngle += (TAU / 18) * brainSpeedMix * dt;
    if (Sm < 1 && brainSpinMix < 0.05) {
      brainSpinAngle += wrapTurn(HEAD_META.yaw - brainSpinAngle) * damp(10, dt);
    }
    const brainAngle = brainSpinAngle + clamp(cx * 0.22, -0.11, 0.11) * brainSpeedMix;
    UM.uR.value.set(-TAU * A[0], brainAngle, (-TAU * (A[2] + A[3])) / 2 + t * 0.35, keyboardAngle);

    // Neural Network Overlay (HNET)
    const blendPreview = smoothstep(clamp((tt - 0.15) / 0.7, 0, 1));
    const workWeightPreview = (j0 === 2 ? 1 - blendPreview : 0) + (j1 === 2 ? blendPreview : 0);
    HNET.group.visible = netAlpha > 0.008;
    HNET.group.scale.setScalar(1.18 * netScale);
    HNET.group.position.set(netPosX, netPosY, netPosZ);
    HNET.lm.opacity = Math.min(
      1,
      (lerp(0.16, 0.24, workWeightPreview) + netCharge * 0.18) *
        netAlpha *
        lerp(1.0, 1.55, lightMix)
    );
    HNET.pm.opacity = Math.min(1, 0.98 + netCharge * 0.02) * netAlpha;
    HNET.smat.opacity = Math.min(1, 0.95 + netCharge * 0.05) * netAlpha;
    HNET.group.rotation.y = MON_YAW + wrapTurn(UM.uR.value.z - MON_YAW) * (1 - netAlignT);
    if (netAlpha > 0.01) {
      const a = HNET.signals.geometry.attributes.position.array;
      for (let i = 0; i < HNET.state.length; i++) {
        const s = HNET.state[i];
        s.u += s.v * dt;
        if (s.u >= 1) {
          const next = HNET.out[HNET.E[s.e][1]];
          s.e = next.length ? next[Math.floor(rn() * next.length)] : Math.floor(rn() * HNET.E.length);
          s.u = 0;
        }
        const A0 = HNET.P[HNET.E[s.e][0]];
        const B0 = HNET.P[HNET.E[s.e][1]];
        a[i * 3] = A0.x + (B0.x - A0.x) * s.u;
        a[i * 3 + 1] = A0.y + (B0.y - A0.y) * s.u;
        a[i * 3 + 2] = A0.z + (B0.z - A0.z) * s.u;
      }
      HNET.signals.geometry.attributes.position.needsUpdate = true;
    }

    // Anatomical Brain Layer (BR)
    BR.group.visible = isChainStage && brainOpacity > 0.008;
    BR.group.scale.setScalar(3 * brainLocalScale);
    BR.group.position.set(brainPosX, brainPosY, brainPosZ);
    BR.fm.opacity = lerp(0.56, 0.9, lightMix) * brainOpacity;
    BR.nm.opacity = lerp(0.88, 1.0, lightMix) * brainOpacity;
    BR.hm.opacity = brainOpacity;
    BR.am.opacity = brainOpacity;
    BR.sm.opacity = lerp(0.96, 1.0, lightMix) * brainOpacity;
    if (BR.group.visible) BR.step(dt);
    BR.group.rotation.y = brainAngle;
    BR.group.rotation.x = 0;
    BR.group.rotation.z = 0;

    // Group Rotation Locks
    const brainLock =
      Sm < 1
        ? smoothstep(clamp((t01 - 0.15) / 0.55, 0, 1))
        : Sm < 2
          ? 1.0 - smoothstep(clamp((t12 - 0.45) / 0.45, 0, 1))
          : 0;
    const laptopLock = smoothstep(clamp(UM.uW.value.w * 1.2, 0, 1));
    const flat = 1 - mScene;
    G.rotation.y = cx * 0.38 * (1 - brainLock) * (1 - laptopLock) * flat - cx * 0.16 * mScene;
    G.rotation.x = (0.06 + cy * 0.32) * (1 - brainLock) * (1 - laptopLock * 0.8) * flat - cy * 0.09 * mScene;
    G.rotation.z = 0;

    const isDesktop = cachedInnerWidth >= 1024 && C.aspect >= 1.02;
    const geom0 = slotGeometry[j0] || {
      cx: cachedInnerWidth * 0.75,
      cy: cachedInnerHeight * 0.5,
      w: 300,
      h: 400,
    };
    const geom1 = slotGeometry[j1] || geom0;
    const blendT = smoothstep(clamp((tt - 0.15) / 0.7, 0, 1));
    const centerWeight = (j0 === 2 ? 1 - blendT : 0) + (j1 === 2 ? blendT : 0);

    const slotW = lerp(geom0.w, geom1.w, blendT);
    const slotH = lerp(geom0.h, geom1.h, blendT);
    const slotScreenX = lerp(geom0.cx, geom1.cx, blendT);
    const slotScreenY =
      (isDesktop ? lerp(0.5, 0.53, centerWeight) : lerp(0.24, 0.54, centerWeight)) *
      cachedInnerHeight;

    const rawTargetX = ((slotScreenX / cachedInnerWidth) * 2 - 1) * (visibleWidth / 2);
    const rawTargetY = -((slotScreenY / cachedInnerHeight) * 2 - 1) * (visibleHeight / 2);

    const ext0 = MODEL_EXTENTS[MODEL_INDICES[j0]] || [2.7, 2.7];
    const ext1 = MODEL_EXTENTS[MODEL_INDICES[j1]] || [2.7, 2.7];
    const curHalfW = lerp(ext0[0], ext1[0], blendT);
    const curHalfH = lerp(ext0[1], ext1[1], blendT);
    const slotWorldWidth = (slotW / cachedInnerWidth) * visibleWidth;
    const slotWorldHeight = (slotH / cachedInnerHeight) * visibleHeight;
    const fitScale = Math.min(
      (slotWorldWidth * 0.88) / (curHalfW * 2),
      (slotWorldHeight * 0.88) / (curHalfH * 2)
    );
    const maxScale = isDesktop ? lerp(1.08, 1.32, centerWeight) : lerp(0.52, 0.88, centerWeight);
    const minScale = isDesktop ? lerp(0.42, 0.88, centerWeight) : lerp(0.32, 0.58, centerWeight);
    const rawTargetScale = clamp(fitScale * lerp(1.0, 1.18, centerWeight), minScale, maxScale);

    const collisionSecIdx = activeSecIdx === 2 ? 3 : activeSecIdx;
    const sideCollided = checkCollision(
      { x: rawTargetX, y: rawTargetY },
      rawTargetScale,
      Math.round(Sm),
      collisionSecIdx
    );
    const placed =
      centerWeight > 0.001
        ? {
            x: lerp(sideCollided.x, rawTargetX, centerWeight),
            y: lerp(sideCollided.y, rawTargetY, centerWeight),
            scale: lerp(sideCollided.scale, rawTargetScale, centerWeight),
          }
        : sideCollided;
    const L5 = mScene > 0.001 ? contactLayout() : null;
    const collided = L5
      ? {
          x: lerp(placed.x, L5.x, mScene),
          y: lerp(placed.y, L5.y, mScene),
          scale: lerp(placed.scale, L5.scale, mScene),
        }
      : placed;

    if (G.position.x === 0 && G.position.y === 0 && !G.__initPos) {
      G.position.set(collided.x, collided.y, 0);
      G.scale.setScalar(collided.scale);
      G.__initPos = true;
    } else {
      G.position.x += (collided.x - G.position.x) * follow(8.8);
      G.position.y += (collided.y - G.position.y) * follow(8.8);
      G.position.z = 0;
      const currentScale = G.scale.x || collided.scale;
      G.scale.setScalar(currentScale + (collided.scale - currentScale) * follow(8.8));
    }

    G.updateMatrixWorld(true);
    UM.uT.value = t;
    UM.uM.value.set(sx, sy);
    UM.uB.value = UM.uB.value * 0.95;
    UM.uAl.value = mpAlpha;
    MP.visible =
      Sm < 1 ? Math.max(UM.uRobotAlpha.value, UM.uShellAlpha.value) > 0.006 : mpAlpha > 0.006;
    ROB_EXTRA.visible =
      lightMix > 0.01 &&
      Sm < 1 &&
      Math.max(UM.uRobotAlpha.value, UM.uShellAlpha.value) > 0.006;

    SKY.update(t, dt, cx * 0.9, -cy * 0.55 + sp * 1.1 * k, 1.0);
    if (SPARK) SPARK.update(t, smoothstep(clamp((mScene - 0.68) / 0.3, 0, 1)));
    UM.uPS.value = lerp(
      1,
      clamp((G.scale.x * MP.scale.x * cachedInnerHeight) / visibleHeight / 118, 0.85, 2.0),
      mScene
    );

    if (import.meta.env.DEV) {
      const activeSection = sceneSections[activeSecIdx] || sceneSections[0];
      window.__debugInfo = () => ({
        Sm: Sm.toFixed(2),
        activeSec: activeSection ? activeSection.id : 'unknown',
        stageWeights: [
          UM.uW.value.x.toFixed(2),
          UM.uW.value.y.toFixed(2),
          UM.uW.value.z.toFixed(2),
          UM.uW.value.w.toFixed(2),
        ],
        chain23: UM.uChain23.value.toFixed(2),
        chain34: UM.uChain34.value.toFixed(2),
        screenMix: UM.uScreenMix.value.toFixed(2),
        sceneMix: mScene.toFixed(2),
        contactTop: Math.round(contactTop),
        pos: { x: G.position.x.toFixed(2), y: G.position.y.toFixed(2) },
        scale: G.scale.x.toFixed(2),
        alpha: UM.uAl.value.toFixed(2),
      });
    }

    try {
      R.render(S, C);
    } catch (err) {
      if (import.meta.env.DEV) console.error('WebGL render failed:', err);
      disposeScene({ removeCanvas: true });
      notifyReady();
      return;
    }

    if (!checkedShader) {
      checkedShader = true;
      const programs = R.info && R.info.programs;
      if (
        programs &&
        programs.some((pr) => pr && pr.diagnostics && pr.diagnostics.runnable === false)
      ) {
        if (import.meta.env.DEV) console.error('WebGL shader failed to compile.');
        disposeScene({ removeCanvas: true });
        notifyReady();
        return;
      }
      notifyReady();
    }

    rafId = requestAnimationFrame(loop);
  }

  scheduleLoop();
}
