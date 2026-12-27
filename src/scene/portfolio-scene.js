/* Main portfolio 3D scene: builds the layers and drives them from the scroll position.
 *
 * stage-choreography.js  scroll -> which models, and each layer's pose
 * model-placement.js     keeps the model in its slot, clear of the text
 * scene-layout.js        cached page geometry
 * scene-theme.js         dark/light blending
 * scene-loop.js          frame loop, visibility, context loss, disposal
 */

import * as THREE from 'three';
import { initCardTilt } from '../components/card-tilt.js';
import { createNavHighlight } from '../components/nav-highlight.js';
import { createSectionReveal } from '../components/section-reveal.js';
import { loadContactScene } from '../loaders/contact-scene.js';
import { loadModelAssets } from '../loaders/model-assets.js';
import { graftRobotHead } from '../loaders/robot-model.js';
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
} from '../utils/device.js';
import { createBrainLayer } from './brain-layer.js';
import { createGapSpark } from './gap-spark.js';
import { placeModel } from './model-placement.js';
import { buildMorphTargets } from './morph-targets.js';
import { createNeuralNetworkOverlay } from './network-overlay.js';
import { createNightSky } from './night-sky.js';
import { createParticleField } from './particle-field.js';
import { createPointerTracker } from './pointer-tracker.js';
import { createDotTexture, disposeObjects, lineMaterial, pointsGeometry, vec3 } from './primitives.js';
import { createRobotLightFill } from './robot-fill.js';
import { CAMERA_Z, IVORY, SECTION_IDS } from './scene-constants.js';
import { createSceneLayout } from './scene-layout.js';
import { createSceneLoop } from './scene-loop.js';
import { createSceneTheme } from './scene-theme.js';
import { applyStagePose, createBrainSpin, handsAlphaFor, resolveStage } from './stage-choreography.js';
import { createTypingHands } from './typing-hands.js';

export async function initPortfolioScene(onReady) {
  const still = prefersReducedMotion();
  const k = still ? 0 : 1;
  let notifiedReady = false;
  const notifyReady = () => {
    if (notifiedReady) return;
    notifiedReady = true;
    if (typeof onReady === 'function') onReady();
  };

  // DOM behaviour that must work with or without WebGL.
  initCardTilt(still);
  const sections = SECTION_IDS.map((id) => document.getElementById(id));
  const layout = createSceneLayout(sections);
  const reveal = createSectionReveal({ sections, still, layout });
  const nav = createNavHighlight({ sections, layout });

  const lowEnd = isLowEndDevice();

  // WebGL Renderer Setup
  const canvas = document.getElementById('bg');
  if (!canvas) {
    notifyReady();
    return;
  }
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
  } catch (e) {
    if (import.meta.env.DEV) console.error('WebGL init failed:', e);
    canvas.remove();
    notifyReady();
    return;
  }

  const theme = createSceneTheme(renderer);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200);
  camera.position.z = CAMERA_Z;
  const dot = createDotTexture();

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
    renderer.dispose();
    canvas.remove();
    notifyReady();
    return;
  }

  const { rn, R2 } = makeRandomHelpers();
  const targets = buildMorphTargets({ robotData, brainData, contactScene, rn, R2, TAU });
  const { uniforms, particles } = createParticleField(targets, theme.mix);
  const modelGroup = new THREE.Group();
  scene.add(modelGroup);
  modelGroup.add(particles);

  // Build modular 3D layers
  const robotFill = createRobotLightFill({ MT: targets, UM: uniforms, G: modelGroup, lowEnd, rn, R2 });
  const network = createNeuralNetworkOverlay({ G: modelGroup, BG: pointsGeometry, LM: lineMaterial, V: vec3, IV: IVORY, dot, rn, TAU });
  const brain = createBrainLayer({ brainData, G: modelGroup, BG: pointsGeometry, dot, lowEnd, rn });
  const hands = createTypingHands({ G: modelGroup, MP: particles, IV: IVORY, dot, rn, R2, cl: clamp, lerp });
  const spark = contactScene ? createGapSpark({ G: modelGroup, MP: particles, dot }) : null;
  const sky = createNightSky({ S: scene, uPR: uniforms.uPR, lightMix: theme.mix, lowEnd, rn, TAU });
  theme.bind({ particles, uniforms, network, brain, hands, sky, spark });

  let morph = 0; // eased model index: 0 robot .. 5 contact hands
  let scrollProgress = 0; // eased 0..1
  const stage = {};
  const pointer = createPointerTracker({
    still,
    onPress: () => {
      uniforms.uB.value = 1;
    },
  });

  let disposed = false;
  let resizeRaf = 0;
  const resize = () => {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, lowEnd ? 1.5 : 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    uniforms.uPR.value = dpr;
    uniforms.uAsp.value = W / H;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    layout.measure(camera);
    nav.update();
  };
  const onResize = () => {
    if (disposed || resizeRaf) return;
    resizeRaf = requestAnimationFrame(() => {
      resizeRaf = 0;
      if (!disposed) resize();
    });
  };
  window.addEventListener('resize', onResize, { passive: true });
  resize();

  const onWindowLoad = () => {
    if (!disposed) resize();
  };
  window.addEventListener('load', onWindowLoad, { once: true });
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready
      .then(() => {
        if (!disposed) resize();
      })
      .catch(() => {});
  }

  // Land directly on the current scroll position (no hero -> projects morph on hash return).
  const initP = layout.maxScroll > 0 ? clamp(window.scrollY / layout.maxScroll, 0, 1) : 0;
  scrollProgress = initP;
  reveal.snap();
  if (layout.sectionCenters.length === sections.length && initP > 0.001) {
    morph = resolveStage(initP, layout.sectionCenters, false, stage).value;
  }
  reveal.update(0);

  const brainSpin = createBrainSpin();
  const pose = {};
  const poseInput = {
    uniforms,
    particles,
    lightMix: theme.mix,
    hasContact: Boolean(contactScene),
    brainOrigin: targets.headCenter.clone().multiplyScalar(1.2),
  };

  let checkedShader = false;
  /** Draw one frame. Returns false after giving up on WebGL. */
  const draw = () => {
    try {
      renderer.render(scene, camera);
    } catch (err) {
      if (import.meta.env.DEV) console.error('WebGL render failed:', err);
      sceneLoop.dispose({ removeCanvas: true });
      notifyReady();
      return false;
    }

    if (!checkedShader) {
      checkedShader = true;
      const programs = renderer.info && renderer.info.programs;
      if (
        programs &&
        programs.some((pr) => pr && pr.diagnostics && pr.diagnostics.runnable === false)
      ) {
        if (import.meta.env.DEV) console.error('WebGL shader failed to compile.');
        sceneLoop.dispose({ removeCanvas: true });
        notifyReady();
        return false;
      }
      notifyReady();
    }
    return true;
  };

  const renderFrame = (rawDt, elapsed) => {
    const dt = rawDt * k;
    const t = elapsed * k;
    theme.update(rawDt, k);
    const lightMix = theme.mix;
    reveal.update(dt);

    const max = layout.maxScroll || Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const p = max > 0 ? window.scrollY / max : 0;

    // Reduced motion: no easing, state jumps straight to its target (dt is 0, so damp() would freeze it).
    const follow = (lambda) => (still ? 1 : damp(lambda, dt));
    scrollProgress += (p - scrollProgress) * follow(5.2);
    pointer.ease(dt);

    const anchors =
      layout.sectionCenters.length === sections.length
        ? layout.sectionCenters
        : sections.map((e) =>
            clamp((getPageTop(e) + e.offsetHeight / 2 - window.innerHeight / 2) / Math.max(1, max), 0, 1)
          );
    resolveStage(scrollProgress, anchors, still, stage);
    morph += (stage.value - morph) * follow(6.5);

    poseInput.lightMix = lightMix;
    applyStagePose(morph, poseInput, pose);
    hands.update(t, handsAlphaFor(morph, pose), lightMix);

    const brainAngle = brainSpin(morph, pose.t01, pointer.cx, dt);
    uniforms.uR.value.set(-TAU * anchors[0], brainAngle, (-TAU * (anchors[2] + anchors[3])) / 2 + t * 0.35, 0);
    network.update({ pose, stage, swirlZ: uniforms.uR.value.z, lightMix, dt });
    brain.update(pose, brainAngle, lightMix, dt);
    placeModel({
      group: modelGroup,
      camera,
      layout,
      contactScene,
      uniforms,
      pose,
      stage,
      morph,
      cx: pointer.cx,
      cy: pointer.cy,
      follow,
    });

    modelGroup.updateMatrixWorld(true);
    uniforms.uT.value = t;
    uniforms.uM.value.set(pointer.sx, pointer.sy);
    uniforms.uB.value = uniforms.uB.value * 0.95;
    uniforms.uAl.value = pose.mpAlpha;
    particles.visible =
      morph < 1 ? Math.max(uniforms.uRobotAlpha.value, uniforms.uShellAlpha.value) > 0.006 : pose.mpAlpha > 0.006;
    robotFill.visible =
      lightMix > 0.01 &&
      morph < 1 &&
      Math.max(uniforms.uRobotAlpha.value, uniforms.uShellAlpha.value) > 0.006;

    sky.update(t, dt, pointer.cx * 0.9, -pointer.cy * 0.55 + scrollProgress * 1.1 * k, 1.0);
    if (spark) spark.update(t, smoothstep(clamp((pose.mScene - 0.68) / 0.3, 0, 1)));
    uniforms.uPS.value = lerp(
      1,
      clamp((modelGroup.scale.x * particles.scale.x * layout.innerHeight) / layout.visibleHeight / 118, 0.85, 2.0),
      pose.mScene
    );
    return draw();
  };

  const release = ({ removeCanvas }) => {
    disposed = true;
    if (resizeRaf) {
      cancelAnimationFrame(resizeRaf);
      resizeRaf = 0;
    }
    nav.destroy();
    window.removeEventListener('resize', onResize);
    window.removeEventListener('load', onWindowLoad);
    pointer.destroy();
    theme.destroy();
    disposeObjects(scene);
    dot.dispose();
    renderer.dispose();
    if (removeCanvas) canvas.remove();
  };

  const sceneLoop = createSceneLoop({ canvas, renderFrame, onRestore: resize, release });

  if (import.meta.env.DEV) {
    window.__debugInfo = () => ({
      Sm: morph.toFixed(2),
      activeSec: (sections[stage.active] || sections[0])?.id ?? 'unknown',
      stageWeights: ['x', 'y', 'z', 'w'].map((axis) => uniforms.uW.value[axis].toFixed(2)),
      chain23: uniforms.uChain23.value.toFixed(2),
      chain34: uniforms.uChain34.value.toFixed(2),
      screenMix: uniforms.uScreenMix.value.toFixed(2),
      sceneMix: (pose.mScene ?? 0).toFixed(2),
      contactTop: Math.round(layout.contactTop),
      pos: { x: modelGroup.position.x.toFixed(2), y: modelGroup.position.y.toFixed(2) },
      scale: modelGroup.scale.x.toFixed(2),
      alpha: uniforms.uAl.value.toFixed(2),
    });
  }

  sceneLoop.schedule();
}
