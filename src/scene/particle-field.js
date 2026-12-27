/* The one morphing point cloud shared by all six models, and its shader uniforms. */

import * as THREE from 'three';
import { HEAD_META } from '../loaders/robot-model.js';
import { FSM, VSM } from './shaders.js';

export function createParticleField(targets, lightMix) {
  const uniforms = {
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
    uHeadPivot: { value: targets.headPivot.clone() },
    uHeadCenter: { value: targets.headCenter.clone() },
    uHeadRight: { value: new THREE.Vector3(...HEAD_META.right).normalize() },
    uHeadFwd: { value: new THREE.Vector3(...HEAD_META.fwd).normalize() },
    uM: { value: new THREE.Vector2(9, 9) },
  };

  const mgeo = new THREE.BufferGeometry();
  mgeo.setAttribute('position', new THREE.BufferAttribute(targets.T[0], 3));
  [1, 2, 3, 4, 5].forEach((q) => mgeo.setAttribute(`t${q}`, new THREE.BufferAttribute(targets.T[q], 3)));
  mgeo.setAttribute('aS', new THREE.BufferAttribute(targets.sd, 1));
  mgeo.setAttribute('aE', new THREE.BufferAttribute(targets.em, 1));
  mgeo.setAttribute('aL', new THREE.BufferAttribute(targets.fl, 1));
  mgeo.setAttribute('aMonRole', new THREE.BufferAttribute(targets.monRole, 1));
  mgeo.setAttribute('aN', new THREE.BufferAttribute(targets.nrN, 3));
  mgeo.setAttribute('aPart', new THREE.BufferAttribute(targets.nrPart, 1));

  const particles = new THREE.Points(
    mgeo,
    new THREE.ShaderMaterial({
      uniforms: uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: VSM,
      fragmentShader: FSM,
    })
  );
  particles.frustumCulled = false;
  particles.scale.setScalar(1.2);

  return { uniforms, particles };
}
