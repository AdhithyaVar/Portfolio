/* Scroll progress -> which two models are on screen, and how every layer is posed between them.
 * morph runs 0..5: robot, brain, neural net, monitor, keyboard, contact hands. */

import { HEAD_META } from '../loaders/robot-model.js';
import { clamp, damp, lerp, smoothstep, TAU, wrapTurn } from '../utils/device.js';
import {
  MODEL_INDICES,
  MON_NET_SCALE,
  MON_SCREEN_GX,
  MON_SCREEN_GY,
  MON_SCREEN_GZ,
  SCENE_ALPHA,
} from './scene-constants.js';

/** Fill `out` with the target morph value and the pair of sections around `progress`. */
export function resolveStage(progress, anchors, still, out) {
  out.value = MODEL_INDICES[MODEL_INDICES.length - 1];
  out.active = 0;
  out.from = 0;
  out.to = 0;
  out.t = 0;
  for (let j = 0; j < MODEL_INDICES.length - 1; j++) {
    if (progress <= anchors[j + 1]) {
      const d = anchors[j + 1] - anchors[j];
      out.t = d > 1e-4 ? clamp((progress - anchors[j]) / d, 0, 1) : 1;
      if (still) out.t = out.t < 0.5 ? 0 : 1; // swap models at the midpoint, no scroll-linked morph
      out.value =
        MODEL_INDICES[j] +
        (MODEL_INDICES[j + 1] - MODEL_INDICES[j]) * smoothstep(clamp((out.t - 0.2) / 0.6, 0, 1));
      out.active = still && out.t === 1 ? j + 1 : j;
      out.from = j;
      out.to = j + 1;
      break;
    }
  }
  if (progress > anchors[anchors.length - 1]) {
    out.from = out.to = anchors.length - 1;
    out.active = anchors.length - 1;
  }
  return out;
}

/** Set the particle uniforms for `morph` and fill `pose` with what the other layers need. */
export function applyStagePose(morph, { uniforms, particles, lightMix, hasContact, brainOrigin }, pose) {
  const t01 = clamp(morph, 0, 1);
  const t12 = clamp(morph - 1, 0, 1);
  const t23 = clamp(morph - 2, 0, 1);
  const t34 = clamp(morph - 3, 0, 1);
  const isChainStage = morph < 1.98;
  const mScene = hasContact && morph >= 4.0 ? smoothstep(clamp(morph - 4, 0, 1)) : 0;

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

  if (morph < 1.0) {
    const headOpen = smoothstep(clamp(t01 / 0.56, 0, 1));
    const shellAlpha = 1.0 - smoothstep(clamp((t01 - 0.42) / 0.36, 0, 1));
    const robotDrop = smoothstep(clamp((t01 - 0.20) / 0.65, 0, 1));
    const robotAlpha = 1.0 - smoothstep(clamp((t01 - 0.18) / 0.48, 0, 1));
    const brainRise = smoothstep(clamp((t01 - 0.16) / 0.60, 0, 1));
    const brainFadeIn = smoothstep(clamp((t01 - 0.08) / 0.26, 0, 1));

    uniforms.uW.value.set(1, 0, 0, 0);
    uniforms.uScreenMix.value = 0;
    uniforms.uChain23.value = 0;
    uniforms.uChain34.value = 0;
    uniforms.uSceneMix.value = 0;
    uniforms.uHeadOpen.value = headOpen;
    uniforms.uRobotDrop.value = robotDrop;
    uniforms.uRobotAlpha.value = robotAlpha;
    uniforms.uShellAlpha.value = shellAlpha;
    mpAlpha = 1.0;
    particles.scale.setScalar(1.2);

    brainOpacity = brainFadeIn;
    brainLocalScale = lerp(0.19, 1.0, brainRise);
    brainPosX = lerp(brainOrigin.x, 0, brainRise);
    brainPosY = lerp(brainOrigin.y + 0.08, 0, brainRise);
    brainPosZ = lerp(brainOrigin.z, 0, brainRise);
    netAlpha = 0;
    netScale = 0.16;
    turb = 0;
  } else if (morph < 2.0) {
    const diveT = smoothstep(clamp(t12 / 0.80, 0, 1));
    const diveEase = Math.pow(diveT, 1.35);
    const brainFadeOut = 1.0 - smoothstep(clamp((t12 - 0.36) / 0.46, 0, 1));
    const netGrow = smoothstep(clamp((t12 - 0.24) / 0.62, 0, 1));
    const netFadeIn = smoothstep(clamp((t12 - 0.22) / 0.44, 0, 1));

    uniforms.uHeadOpen.value = 0;
    uniforms.uRobotDrop.value = 0;
    uniforms.uRobotAlpha.value = 1;
    uniforms.uShellAlpha.value = 1;
    uniforms.uW.value.set(0, 0, 1, 0);
    uniforms.uScreenMix.value = 0;
    uniforms.uChain23.value = 0;
    uniforms.uChain34.value = 0;
    uniforms.uSceneMix.value = 0;

    brainOpacity = brainFadeOut;
    brainLocalScale = lerp(1.0, 3.6, diveEase);
    brainPosZ = lerp(0, 4.5, diveEase);

    netAlpha = netFadeIn;
    netScale = lerp(0.16, 1.0, netGrow);
    mpAlpha = netFadeIn;
    particles.scale.setScalar(1.2 * netScale);
    turb = 0;
  } else if (morph < 3.0) {
    const pull = smoothstep(clamp(t23 / 0.82, 0, 1));
    uniforms.uHeadOpen.value = 0;
    uniforms.uRobotDrop.value = 0;
    uniforms.uRobotAlpha.value = 1;
    uniforms.uShellAlpha.value = 1;
    uniforms.uW.value.set(0, 0, 0, 1);
    uniforms.uScreenMix.value = 0;
    uniforms.uChain23.value = t23;
    uniforms.uChain34.value = 0;
    uniforms.uSceneMix.value = 0;
    particles.scale.setScalar(1.2);

    netScale = lerp(1.0, MON_NET_SCALE, pull);
    netPosX = lerp(0, MON_SCREEN_GX, pull);
    netPosY = lerp(0, MON_SCREEN_GY, pull);
    netPosZ = lerp(0, MON_SCREEN_GZ, pull);
    netAlignT = pull;
    netAlpha = 1.0;
    netCharge = Math.sin(Math.PI * clamp(t23 / 0.78, 0, 1)) * 0.22;
    mpAlpha = 1.0;
    turb = 0;
  } else if (morph < 4.0) {
    const down = smoothstep(clamp(t34 / 0.42, 0, 1));
    uniforms.uHeadOpen.value = 0;
    uniforms.uRobotDrop.value = 0;
    uniforms.uRobotAlpha.value = 1;
    uniforms.uShellAlpha.value = 1;
    uniforms.uW.value.set(0, 0, 0, 1);
    uniforms.uScreenMix.value = smoothstep(t34);
    uniforms.uChain23.value = 1;
    uniforms.uChain34.value = t34;
    uniforms.uSceneMix.value = 0;
    particles.scale.setScalar(1.2);

    netScale = lerp(MON_NET_SCALE, 0.16, down);
    netPosX = MON_SCREEN_GX;
    netPosY = MON_SCREEN_GY - down * 0.3;
    netPosZ = MON_SCREEN_GZ;
    netAlignT = 1.0;
    netAlpha = 1.0 - smoothstep(clamp((t34 - 0.1) / 0.28, 0, 1));
    mpAlpha = lerp(1.0 - 0.6 * smoothstep(t34), 1.0 - 0.32 * smoothstep(t34), lightMix);
    turb = 0;
  } else {
    uniforms.uHeadOpen.value = 0;
    uniforms.uRobotDrop.value = 0;
    uniforms.uRobotAlpha.value = 1;
    uniforms.uShellAlpha.value = 1;
    uniforms.uW.value.set(0, 0, 0, 1);
    uniforms.uScreenMix.value = 1;
    uniforms.uChain23.value = 1;
    uniforms.uChain34.value = 1;
    uniforms.uSceneMix.value = mScene;
    particles.scale.setScalar(1.2);

    netAlpha = 0;
    netScale = 1.0;
    turb = Math.sin(Math.PI * mScene) * 0.4;
    mpAlpha =
      lerp(lerp(0.4, 0.68, lightMix), SCENE_ALPHA, mScene) *
      (hasContact ? 1 : 1 - smoothstep(clamp(morph - 4, 0, 1)));
  }

  uniforms.uK.value = turb;

  pose.t01 = t01;
  pose.t12 = t12;
  pose.t34 = t34;
  pose.isChainStage = isChainStage;
  pose.mScene = mScene;
  pose.mpAlpha = mpAlpha;
  pose.brainOpacity = brainOpacity;
  pose.brainLocalScale = brainLocalScale;
  pose.brainPosX = brainPosX;
  pose.brainPosY = brainPosY;
  pose.brainPosZ = brainPosZ;
  pose.netAlpha = netAlpha;
  pose.netScale = netScale;
  pose.netPosX = netPosX;
  pose.netPosY = netPosY;
  pose.netPosZ = netPosZ;
  pose.netAlignT = netAlignT;
  pose.netCharge = netCharge;
  return pose;
}

/** Visibility of the typing hands around the keyboard stage. */
export function handsAlphaFor(morph, { t34, mScene }) {
  const handsAlpha =
    morph >= 3.0 && morph < 4.0
      ? smoothstep(clamp((t34 - 0.72) / 0.24, 0, 1))
      : morph >= 4.0
        ? 1.0 - smoothstep(clamp(mScene / 0.35, 0, 1))
        : 0;
  return handsAlpha;
}

/** Brain rotation: accumulates from the robot head's yaw so idle time on the hero never whips it. */
export function createBrainSpin() {
  let brainSpinAngle = HEAD_META.yaw;
  return (morph, t01, cx, dt) => {
    const brainSpinMix = smoothstep(clamp((t01 - 0.35) / 0.45, 0, 1));
    const brainSpeedMix = morph < 1 ? brainSpinMix : 1;
    brainSpinAngle += (TAU / 18) * brainSpeedMix * dt;
    if (morph < 1 && brainSpinMix < 0.05) {
      brainSpinAngle += wrapTurn(HEAD_META.yaw - brainSpinAngle) * damp(10, dt);
    }
    const brainAngle = brainSpinAngle + clamp(cx * 0.22, -0.11, 0.11) * brainSpeedMix;
    return brainAngle;
  };
}
