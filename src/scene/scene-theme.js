/* Dark/light theme: eased blend of the background, blending mode and every themed material. */

import * as THREE from 'three';
import { damp, lerp } from '../utils/device.js';
import { BG_LIGHT_RGB, IVORY } from './scene-constants.js';

export function createSceneTheme(renderer) {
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
  renderer.setClearColor(bgCol, 1);
  let sync = () => {};

  return {
    get mix() {
      return lightMix;
    },
    /** Hand over the materials once every layer exists, then apply the current theme. */
    bind({ particles, uniforms, network, brain, hands, sky, spark }) {
      // Pre-allocated theme colors for zero per-frame allocations during dark <-> light blending
      const C_DARK_IV = new THREE.Color(IVORY);
      const C_DARK_WHITE = new THREE.Color(0xffffff);
      const C_DARK_SPARK = new THREE.Color(0xe6f2ff);
      const C_LIGHT_INK = new THREE.Color(0x000000);
      const C_LIGHT_CHARCOAL = new THREE.Color(0x11100f);
      const C_LIGHT_SPARK = new THREE.Color(0x0e63b8);
      const C_HAND_STIPPLE_LIGHT = new THREE.Color(0x141414);

      const themedMaterials = [
        particles.material,
        network.lm,
        network.pm,
        network.smat,
        brain.fm,
        brain.nm,
        brain.hm,
        brain.am,
        brain.sm,
        hands.boneMat,
        hands.jointMat,
        hands.tipMat,
        hands.stippleMat,
        hands.keyRingMat,
        sky.starMat,
        sky.trailMat,
        sky.headMat,
        ...(spark ? [spark.mat] : []),
      ];

      sync = (mix) => {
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
        renderer.setClearColor(bgCol, 1);
        uniforms.uLight.value = mix;
        sky.starUni.uLight.value = mix;
        sky.trailUni.uLight.value = mix;
        sky.headUni.uLight.value = mix;

        network.lm.color.copy(C_DARK_IV).lerp(C_LIGHT_CHARCOAL, mix);
        network.pm.color.copy(C_DARK_IV).lerp(C_LIGHT_INK, mix);
        network.smat.color.copy(C_DARK_IV).lerp(C_LIGHT_INK, mix);

        brain.fm.color.copy(C_DARK_WHITE).lerp(C_LIGHT_INK, mix);
        brain.nm.color.copy(C_DARK_WHITE).lerp(C_LIGHT_INK, mix);
        brain.hm.color.copy(C_DARK_WHITE).lerp(C_LIGHT_INK, mix);
        brain.am.color.copy(C_DARK_WHITE).lerp(C_LIGHT_INK, mix);
        brain.sm.color.copy(C_DARK_WHITE).lerp(C_LIGHT_INK, mix);
        brain.fm.size = lerp(0.02, 0.044, mix);
        brain.nm.size = lerp(0.055, 0.088, mix);
        brain.hm.size = lerp(0.083, 0.115, mix);
        brain.am.size = lerp(0.135, 0.168, mix);
        brain.sm.size = lerp(0.075, 0.13, mix);

        hands.boneMat.color.copy(C_DARK_IV).lerp(C_LIGHT_INK, mix);
        hands.jointMat.color.copy(C_DARK_IV).lerp(C_LIGHT_INK, mix);
        hands.tipMat.color.copy(C_DARK_WHITE).lerp(C_LIGHT_INK, mix);
        hands.stippleMat.color.copy(C_DARK_IV).lerp(C_HAND_STIPPLE_LIGHT, mix);
        hands.keyRingMat.color.copy(C_DARK_WHITE).lerp(C_LIGHT_INK, mix);
        hands.jointMat.size = lerp(0.12, 0.15, mix);
        hands.tipMat.size = lerp(0.2, 0.27, mix);

        if (spark) spark.mat.color.copy(C_DARK_SPARK).lerp(C_LIGHT_SPARK, mix);
      };
      sync(lightMix);
    },
    update(rawDt, k) {
      if (k === 0) {
        if (lightMix !== themeTarget) {
          lightMix = themeTarget;
          sync(lightMix);
        }
      } else if (Math.abs(themeTarget - lightMix) > 0.001) {
        lightMix += (themeTarget - lightMix) * damp(6.2, rawDt);
        if (Math.abs(themeTarget - lightMix) <= 0.001) lightMix = themeTarget;
        sync(lightMix);
      }
    },
    destroy() {
      window.removeEventListener('uav-theme-change', onThemeChange);
    },
  };
}
