/* Ambient monochrome starfield and occasional tapered shooting stars (dark/light mode aware). */

import * as THREE from 'three';

export function createNightSky({ S, uPR, lightMix, lowEnd, rn, TAU }) {
    let seed = 0x9e3779b9;
    const srand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let u = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      u = (u + Math.imul(u ^ (u >>> 7), 61 | u)) ^ u;
      return ((u ^ (u >>> 14)) >>> 0) / 4294967296;
    };

    const starCount = lowEnd ? 480 : 1200;
    const starPos = new Float32Array(starCount * 3);
    const starSize = new Float32Array(starCount);
    const starBright = new Float32Array(starCount);
    const starPhase = new Float32Array(starCount);
    const starSpeed = new Float32Array(starCount);
    for (let i = 0; i < starCount; i++) {
      starPos[i * 3] = (srand() * 2 - 1) * 26;
      starPos[i * 3 + 1] = (srand() * 2 - 1) * 11.5;
      starPos[i * 3 + 2] = -18 - srand() * 16;
      const tier = srand();
      starSize[i] = tier > 0.90 ? 2.6 + srand() * 1.7 : 1.05 + srand() * 1.45;
      starBright[i] = tier > 0.90 ? 0.72 + srand() * 0.26 : 0.28 + srand() * 0.48;
      starPhase[i] = srand() * TAU;
      starSpeed[i] = 0.55 + srand() * 1.55;
    }

    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSize, 1));
    starGeo.setAttribute('aBright', new THREE.BufferAttribute(starBright, 1));
    starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhase, 1));
    starGeo.setAttribute('aSpeed', new THREE.BufferAttribute(starSpeed, 1));

    const starUni = {
      uT: { value: 0 },
      uPR,
      uOp: { value: 1 },
      uLight: { value: lightMix },
      uPar: { value: new THREE.Vector2(0, 0) },
    };
    const starMat = new THREE.ShaderMaterial({
      uniforms: starUni,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aSize, aBright, aPhase, aSpeed;
uniform float uT, uPR, uOp, uLight;
uniform vec2 uPar;
varying float vA;
void main() {
  float depthK = clamp((-position.z - 18.0) / 16.0, 0.0, 1.0);
  vec3 p = position;
  p.xy -= uPar * (0.35 + (1.0 - depthK) * 0.95);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  float tw = 0.64 + 0.36 * sin(uT * aSpeed + aPhase);
  gl_PointSize = aSize * mix(1.0, 1.32, uLight) * uPR * (0.85 + tw * 0.22);
  vA = aBright * tw * uOp;
}`,
      fragmentShader: `uniform float uLight;
varying float vA;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float glow = smoothstep(0.5, 0.04, d);
  vec3 col = mix(vec3(0.93, 0.91, 0.88), vec3(0.0, 0.0, 0.0), uLight);
  gl_FragColor = vec4(col, clamp(glow * vA * (1.0 - uLight), 0.0, 1.0));
}`,
    });
    const stars = new THREE.Points(starGeo, starMat);
    stars.frustumCulled = false;
    stars.renderOrder = -10;
    S.add(stars);

    // 5 shooting stars with tapered glowing trails and pinpoint heads (ivory dark / slate ink light)
    const SLOTS = 5;
    const SEGS = 12;
    const trailPos = new Float32Array(SLOTS * SEGS * 2 * 3);
    const trailAlpha = new Float32Array(SLOTS * SEGS * 2);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
    trailGeo.setAttribute('aFade', new THREE.BufferAttribute(trailAlpha, 1));
    const trailUni = { uOp: { value: 1 }, uLight: { value: lightMix } };
    const trailMat = new THREE.ShaderMaterial({
      uniforms: trailUni,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aFade;
varying float vF;
void main() {
  vF = aFade;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
      fragmentShader: `uniform float uOp, uLight;
varying float vF;
void main() {
  vec3 col = mix(vec3(0.96, 0.94, 0.90), vec3(0.0, 0.0, 0.0), uLight);
  gl_FragColor = vec4(col, clamp(vF * uOp * mix(1.0, 0.92, uLight), 0.0, 1.0));
}`,
    });
    const trails = new THREE.LineSegments(trailGeo, trailMat);
    trails.frustumCulled = false;
    trails.renderOrder = -9;
    S.add(trails);

    const headPos = new Float32Array(SLOTS * 3);
    const headAlpha = new Float32Array(SLOTS);
    const headGeo = new THREE.BufferGeometry();
    headGeo.setAttribute('position', new THREE.BufferAttribute(headPos, 3));
    headGeo.setAttribute('aFade', new THREE.BufferAttribute(headAlpha, 1));
    const headUni = { uPR, uOp: { value: 1 }, uLight: { value: lightMix } };
    const headMat = new THREE.ShaderMaterial({
      uniforms: headUni,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `attribute float aFade;
uniform float uPR, uLight;
varying float vF;
void main() {
  vF = aFade;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = (aFade > 0.01 ? mix(6.4, 8.0, uLight) : 0.0) * uPR;
}`,
      fragmentShader: `uniform float uOp, uLight;
varying float vF;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float a = mix(smoothstep(0.5, 0.0, d), smoothstep(0.5, 0.16, d), uLight);
  vec3 col = mix(vec3(0.99, 0.98, 0.95), vec3(0.0, 0.0, 0.0), uLight);
  gl_FragColor = vec4(col, clamp(mix(a * a, a, uLight) * vF * uOp * mix(1.0, 1.0, uLight), 0.0, 1.0));
}`,
    });
    const heads = new THREE.Points(headGeo, headMat);
    heads.frustumCulled = false;
    heads.renderOrder = -9;
    S.add(heads);

    const meteors = [
      { active: false, wait: 0.4, age: 0, dur: 0.8, x: 0, y: 0, z: -20, dx: 1, dy: -0.45, spd: 20, len: 5.0 },
      { active: false, wait: 1.1, age: 0, dur: 0.85, x: 0, y: 0, z: -21, dx: 1, dy: -0.4, spd: 19, len: 4.8 },
      { active: false, wait: 2.0, age: 0, dur: 0.78, x: 0, y: 0, z: -22, dx: 1, dy: -0.42, spd: 21, len: 5.4 },
      { active: false, wait: 3.1, age: 0, dur: 0.9, x: 0, y: 0, z: -20, dx: 1, dy: -0.38, spd: 18, len: 4.6 },
      { active: false, wait: 4.2, age: 0, dur: 0.82, x: 0, y: 0, z: -23, dx: 1, dy: -0.44, spd: 22, len: 5.8 },
    ];

    const spawn = (m) => {
      const goRight = rn() > 0.25;
      const angle = goRight ? -(0.3 + rn() * 0.28) : -(Math.PI - (0.3 + rn() * 0.28));
      m.dx = Math.cos(angle);
      m.dy = Math.sin(angle);
      m.x = goRight ? -20 + rn() * 24 : -4 + rn() * 24;
      m.y = -0.5 + rn() * 8.8;
      m.z = -19 - rn() * 6;
      m.spd = 17 + rn() * 9;
      m.dur = 0.65 + rn() * 0.45;
      m.len = 4.0 + rn() * 3.2;
      m.age = 0;
      m.active = true;
    };

    const update = (t, dt, parX, parY, op) => {
      starUni.uT.value = t;
      starUni.uOp.value = op;
      starUni.uPar.value.set(parX, parY);
      trailUni.uOp.value = op;
      headUni.uOp.value = op;

      const allowMeteors = dt > 0 && op > 0.08;
      let anyActive = false;
      for (let i = 0; i < SLOTS; i++) {
        const m = meteors[i];
        const segBase = i * SEGS;
        if (!allowMeteors) {
          m.active = false;
          headAlpha[i] = 0;
          for (let s = 0; s < SEGS; s++) {
            const aIdx = (segBase + s) * 2;
            trailAlpha[aIdx] = 0;
            trailAlpha[aIdx + 1] = 0;
          }
          continue;
        }
        if (!m.active) {
          m.wait -= dt;
          if (m.wait <= 0) spawn(m);
        }
        if (m.active) {
          m.age += dt;
          const u = m.age / m.dur;
          if (u >= 1) {
            m.active = false;
            m.wait = 0.75 + rn() * 2.2;
            headAlpha[i] = 0;
            for (let s = 0; s < SEGS; s++) {
              const aIdx = (segBase + s) * 2;
              trailAlpha[aIdx] = 0;
              trailAlpha[aIdx + 1] = 0;
            }
            continue;
          }
          anyActive = true;
          const env = Math.sin(Math.PI * u);
          const hx = m.x + m.dx * m.spd * m.age;
          const hy = m.y + m.dy * m.spd * m.age;
          const tailLen = m.len * (0.45 + 0.55 * env);

          headPos[i * 3] = hx;
          headPos[i * 3 + 1] = hy;
          headPos[i * 3 + 2] = m.z;
          headAlpha[i] = env * 0.95;

          for (let s = 0; s < SEGS; s++) {
            const f0 = s / SEGS;
            const f1 = (s + 1) / SEGS;
            const aIdx = (segBase + s) * 2;
            const pIdx = aIdx * 3;
            trailPos[pIdx] = hx - m.dx * tailLen * f0;
            trailPos[pIdx + 1] = hy - m.dy * tailLen * f0;
            trailPos[pIdx + 2] = m.z;
            trailPos[pIdx + 3] = hx - m.dx * tailLen * f1;
            trailPos[pIdx + 4] = hy - m.dy * tailLen * f1;
            trailPos[pIdx + 5] = m.z;
            trailAlpha[aIdx] = (1 - f0) * (1 - f0) * env * 0.86;
            trailAlpha[aIdx + 1] = (1 - f1) * (1 - f1) * env * 0.86;
          }
        } else {
          headAlpha[i] = 0;
          for (let s = 0; s < SEGS; s++) {
            const aIdx = (segBase + s) * 2;
            trailAlpha[aIdx] = 0;
            trailAlpha[aIdx + 1] = 0;
          }
        }
      }
      stars.visible = starUni.uLight.value < 0.995;
      trails.visible = anyActive;
      heads.visible = anyActive;
      if (anyActive) {
        trailGeo.attributes.position.needsUpdate = true;
        trailGeo.attributes.aFade.needsUpdate = true;
        headGeo.attributes.position.needsUpdate = true;
        headGeo.attributes.aFade.needsUpdate = true;
      }
    };

    return { update, starMat, trailMat, headMat, starUni, trailUni, headUni };
  };
