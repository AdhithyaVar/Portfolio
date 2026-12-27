/* Rotates the model group and fits it into its section slot, clear of the text. */

import { clamp, lerp, smoothstep } from '../utils/device.js';
import { MODEL_EXTENTS, MODEL_INDICES } from './scene-constants.js';

export function placeModel({ group, camera, layout, contactScene, uniforms, pose, stage, morph, cx, cy, follow }) {
  const { t01, t12, mScene } = pose;
  const { from: j0, to: j1, t: tt, active: activeSecIdx } = stage;

  const brainLock =
    morph < 1
      ? smoothstep(clamp((t01 - 0.15) / 0.55, 0, 1))
      : morph < 2
        ? 1.0 - smoothstep(clamp((t12 - 0.45) / 0.45, 0, 1))
        : 0;
  const laptopLock = smoothstep(clamp(uniforms.uW.value.w * 1.2, 0, 1));
  const flat = 1 - mScene;
  group.rotation.y = cx * 0.38 * (1 - brainLock) * (1 - laptopLock) * flat - cx * 0.16 * mScene;
  group.rotation.x = (0.06 + cy * 0.32) * (1 - brainLock) * (1 - laptopLock * 0.8) * flat - cy * 0.09 * mScene;
  group.rotation.z = 0;

  const isDesktop = layout.innerWidth >= 1024 && camera.aspect >= 1.02;
  const geom0 = layout.slotGeometry[j0] || {
    cx: layout.innerWidth * 0.75,
    cy: layout.innerHeight * 0.5,
    w: 300,
    h: 400,
  };
  const geom1 = layout.slotGeometry[j1] || geom0;
  const blendT = smoothstep(clamp((tt - 0.15) / 0.7, 0, 1));
  const centerWeight = (j0 === 2 ? 1 - blendT : 0) + (j1 === 2 ? blendT : 0);

  const slotW = lerp(geom0.w, geom1.w, blendT);
  const slotH = lerp(geom0.h, geom1.h, blendT);
  const slotScreenX = lerp(geom0.cx, geom1.cx, blendT);
  const slotScreenY =
    (isDesktop ? lerp(0.5, 0.53, centerWeight) : lerp(0.24, 0.54, centerWeight)) *
    layout.innerHeight;

  const rawTargetX = ((slotScreenX / layout.innerWidth) * 2 - 1) * (layout.visibleWidth / 2);
  const rawTargetY = -((slotScreenY / layout.innerHeight) * 2 - 1) * (layout.visibleHeight / 2);

  const ext0 = MODEL_EXTENTS[MODEL_INDICES[j0]] || [2.7, 2.7];
  const ext1 = MODEL_EXTENTS[MODEL_INDICES[j1]] || [2.7, 2.7];
  const curHalfW = lerp(ext0[0], ext1[0], blendT);
  const curHalfH = lerp(ext0[1], ext1[1], blendT);
  const slotWorldWidth = (slotW / layout.innerWidth) * layout.visibleWidth;
  const slotWorldHeight = (slotH / layout.innerHeight) * layout.visibleHeight;
  const fitScale = Math.min(
    (slotWorldWidth * 0.88) / (curHalfW * 2),
    (slotWorldHeight * 0.88) / (curHalfH * 2)
  );
  const maxScale = isDesktop ? lerp(1.08, 1.32, centerWeight) : lerp(0.52, 0.88, centerWeight);
  const minScale = isDesktop ? lerp(0.42, 0.88, centerWeight) : lerp(0.32, 0.58, centerWeight);
  const rawTargetScale = clamp(fitScale * lerp(1.0, 1.18, centerWeight), minScale, maxScale);

  const collisionSecIdx = activeSecIdx === 2 ? 3 : activeSecIdx;
  const sideCollided = layout.fitToContent(
      camera,
    { x: rawTargetX, y: rawTargetY },
    rawTargetScale,
    Math.round(morph),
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
  const L5 = mScene > 0.001 ? layout.contactLayout(contactScene) : null;
  const collided = L5
    ? {
        x: lerp(placed.x, L5.x, mScene),
        y: lerp(placed.y, L5.y, mScene),
        scale: lerp(placed.scale, L5.scale, mScene),
      }
    : placed;

  if (group.position.x === 0 && group.position.y === 0 && !group.userData.placed) {
    group.position.set(collided.x, collided.y, 0);
    group.scale.setScalar(collided.scale);
    group.userData.placed = true;
  } else {
    group.position.x += (collided.x - group.position.x) * follow(8.8);
    group.position.y += (collided.y - group.position.y) * follow(8.8);
    group.position.z = 0;
    const currentScale = group.scale.x || collided.scale;
    group.scale.setScalar(currentScale + (collided.scale - currentScale) * follow(8.8));
  }
}
