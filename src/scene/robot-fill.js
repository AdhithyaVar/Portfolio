/* Light-mode-only pure-black Robot body/shell density fill & lower-belly cylinder patch. */

import * as THREE from 'three';

export function createRobotLightFill({ MT, UM, G, lowEnd, rn, R2 }) {
    const srcCount = MT.em.length;
    const cdf = new Float32Array(srcCount);
    let totalW = 0;
    for (let i = 0; i < srcCount; i++) {
      const px = MT.T[0][i * 3];
      const py = MT.T[0][i * 3 + 1];
      const part = MT.nrPart[i];
      const e = MT.em[i];
      let w = 0.75;
      if (Math.abs(part) < 0.5) {
        if (e > 0.5) {
          w = 0.22;
        } else if (py < -0.55 && px > -0.78 && px < 1.15) {
          // Targeted fill for the sparse lower-belly / waist / lower-right flank gap
          w = 7.5;
        } else {
          w = px > 0.55 ? 3.2 : px < -0.55 ? 1.2 : 2.0;
        }
      } else if (e >= 0.45) {
        w = 0.12;
      }
      totalW += w;
      cdf[i] = totalW;
    }
    const extraN = lowEnd ? 10000 : 20000;
    const bellyN = lowEnd ? 2200 : 4800;
    const totalN = extraN + bellyN;
    const pos = new Float32Array(totalN * 3);
    const nrm = new Float32Array(totalN * 3);
    const part = new Float32Array(totalN);
    const sd = new Float32Array(totalN);
    const em = new Float32Array(totalN);
    for (let k = 0; k < extraN; k++) {
      const r = rn() * totalW;
      let lo = 0;
      let hi = srcCount - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cdf[mid] < r) lo = mid + 1;
        else hi = mid;
      }
      const pVal = MT.nrPart[lo];
      const sx0 = MT.T[0][lo * 3];
      const sy0 = MT.T[0][lo * 3 + 1];
      const isBelly = Math.abs(pVal) < 0.5 && sy0 < -0.55 && sx0 > -0.78 && sx0 < 1.15 && MT.em[lo] <= 0.5;
      const jit = isBelly ? 0.036 : Math.abs(pVal) < 0.5 ? 0.018 : 0.009;
      const jitZ = isBelly ? 0.014 : Math.abs(pVal) < 0.5 ? 0.01 : 0.008;
      pos[k * 3] = sx0 + R2() * jit;
      pos[k * 3 + 1] = sy0 + R2() * jit;
      pos[k * 3 + 2] = MT.T[0][lo * 3 + 2] + R2() * jitZ;
      nrm[k * 3] = MT.nrN[lo * 3];
      nrm[k * 3 + 1] = MT.nrN[lo * 3 + 1];
      nrm[k * 3 + 2] = MT.nrN[lo * 3 + 2];
      part[k] = pVal;
      sd[k] = rn();
      em[k] = MT.em[lo];
    }
    // Procedural surface patch along the measured curved front belly cylinder to close the hollow lower-torso gap
    const { rcx, rcy, rcz, robotScale, robotOffsetX, robotOffsetY, robotOffsetZ } = MT.bodyTx;
    let added = 0;
    while (added < bellyN) {
      const fx = rn();
      const fy = rn();
      // Feather softly into surrounding torso stippling so there are no hard box seams
      const edgeX = Math.min(fx, 1 - fx) * 4.5;
      const edgeTop = (1 - fy) * 3.8;
      const keep = Math.min(1, edgeX) * Math.min(1, edgeTop);
      if (rn() > 0.25 + 0.75 * keep) continue;
      const rx = -0.84 + fx * 1.46; // raw torso span [-0.84, +0.62]
      const ry = -2.05 + fy * 1.1;  // raw lower belly [-2.05, -0.95]
      const u = Math.max(-0.98, Math.min(0.98, (rx + 0.04) / 0.88));
      const rz = 0.28 + 0.4 * Math.sqrt(1 - u * u) + R2() * 0.025;
      const k = extraN + added;
      pos[k * 3] = (rx - rcx) * robotScale + rcx + robotOffsetX;
      pos[k * 3 + 1] = (ry - rcy) * robotScale + rcy + robotOffsetY;
      pos[k * 3 + 2] = (rz - rcz) * robotScale + rcz + robotOffsetZ;
      part[k] = 0;
      sd[k] = rn();
      em[k] = 0.14;
      added++;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aN', new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute('aPart', new THREE.BufferAttribute(part, 1));
    geo.setAttribute('aS', new THREE.BufferAttribute(sd, 1));
    geo.setAttribute('aE', new THREE.BufferAttribute(em, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: UM,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      vertexShader: `attribute vec3 aN;
attribute float aPart, aS, aE;
uniform vec4 uR;
uniform float uT, uPR, uAsp, uB, uLight, uHeadOpen, uRobotDrop, uRobotAlpha, uShellAlpha;
uniform vec3 uHeadPivot, uHeadCenter, uHeadRight, uHeadFwd;
uniform vec2 uM;
varying float vA;
vec3 ry(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z); }
vec3 rotAxis(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
void main() {
  vec3 rp = position;
  vec3 rn = aN;
  float partAlpha = 1.0;
  if (abs(aPart) > 0.5) {
    float side = sign(aPart);
    float tiltAngle = -side * uHeadOpen * 0.36;
    rp = uHeadPivot + rotAxis(rp - uHeadPivot, uHeadFwd, tiltAngle) + uHeadRight * (side * uHeadOpen * 1.02) + vec3(0.0, uHeadOpen * 0.12, 0.0);
    rn = rotAxis(rn, uHeadFwd, tiltAngle);
    partAlpha = uShellAlpha;
  } else {
    rp.y -= uRobotDrop * 2.15;
    partAlpha = uRobotAlpha;
  }
  vec3 p = ry(rp, uR.x);
  p += 0.018 * vec3(sin(uT * 1.1 + aS * 50.0), sin(uT * 1.3 + aS * 40.0), sin(uT * 1.7 + aS * 30.0));
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vec4 cp = projectionMatrix * viewMatrix * wp;
  vec2 d = (cp.xy / cp.w - uM) * vec2(uAsp, 1.0);
  float w = exp(-dot(d, d) / 0.04);
  vec4 mv = viewMatrix * wp;
  mv.xy += normalize(d + vec2(0.0001)) * (w * 0.45 + uB * exp(-dot(d, d) / 0.5) * 0.3) * (-mv.z / 17.55);
  gl_Position = projectionMatrix * mv;
  float hasN = step(0.1, length(rn));
  vec3 vn = hasN > 0.5 ? normalize((viewMatrix * modelMatrix * vec4(ry(rn, uR.x), 0.0)).xyz) : vec3(0.0, 0.0, 1.0);
  float shellVis = 0.22 + 0.78 * smoothstep(-0.28, 0.28, vn.z);
  float visMul = mix(1.0, shellVis, hasN);
  gl_PointSize = (0.94 + aS * 0.56 + w * 0.8) * uPR * (17.55 / -mv.z);
  vA = clamp((0.46 + aS * 0.22) * partAlpha * visMul * uLight, 0.0, 1.0);
}`,
      fragmentShader: `varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float a = smoothstep(0.48, 0.22, d) * vA;
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}`,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.scale.setScalar(1.2);
    pts.renderOrder = -1;
    pts.visible = false;
    G.add(pts);
    return pts;
  };
