/* GLSL shaders for the 6-stage morph particle cloud. */

export const VSM = `attribute vec3 t1, t2, t3, t4, t5, aN;
attribute float aS, aE, aL, aPart, aMonRole;
uniform vec4 uW, uR;
uniform float uT, uK, uPR, uAsp, uB, uAl, uScreenMix, uSceneMix, uPS, uLight, uChain23, uChain34;
uniform float uHeadOpen, uRobotDrop, uRobotAlpha, uShellAlpha;
uniform vec3 uHeadPivot, uHeadCenter, uHeadRight, uHeadFwd;
uniform vec2 uM;
varying float vA, vH, vSide, vLum, vEm, vRobW, vKbW;

vec3 ry(vec3 v, float a) {
  float c = cos(a), s = sin(a);
  return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
}

vec3 rx(vec3 v, float a) {
  float c = cos(a), s = sin(a);
  return vec3(v.x, c * v.y - s * v.z, s * v.y + c * v.z);
}

vec3 rotAxis(vec3 v, vec3 k, float a) {
  float c = cos(a), s = sin(a);
  return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c);
}

void main() {
  // Robot clamshell split: left (aPart=-1) & right (aPart=+1) skull halves open outward around uHeadPivot;
  // body (aPart=0) drops smoothly downward as the brain rises out of the open head.
  vec3 rp = position;
  vec3 rn = aN;
  float partAbs = abs(aPart);
  float seamGlow = 0.0;
  float partAlpha = 1.0;

  if (uW.x > 0.001) {
    if (partAbs > 0.5) {
      float side = sign(aPart);
      float tiltAngle = -side * uHeadOpen * 0.36;
      vec3 rel = rp - uHeadPivot;
      // Subtle seam energy pulse right along the vertical split line as the skull cracks open
      float seamDist = abs(dot(rp - uHeadCenter, uHeadRight));
      seamGlow = exp(-seamDist * seamDist / 0.009) * smoothstep(0.02, 0.25, uHeadOpen) * (1.0 - smoothstep(0.75, 1.0, uHeadOpen));
      rp = uHeadPivot + rotAxis(rel, uHeadFwd, tiltAngle) + uHeadRight * (side * uHeadOpen * 1.02) + vec3(0.0, uHeadOpen * 0.12, 0.0);
      rn = rotAxis(rn, uHeadFwd, tiltAngle);
      partAlpha = uShellAlpha;
    } else {
      rp.y -= uRobotDrop * 2.15;
      partAlpha = uRobotAlpha;
    }
  }

  // Connected chain stages:
  //   uChain23 in [0, 1] : Neural Network (t2) shrinks into the Monitor glass; clean bezel/stand forms around it
  //   uChain34 in [0, 1] : Monitor hinges back to match the keyboard desk tilt -> cascades rows into Keyboard (t4)
  //   uSceneMix in [0, 1]: Keyboard -> Contact Handshake (t5)
  float chainGlow = 0.0;
  vec3 screenCenter = vec3(-0.033, 0.320, 0.147);
  float isStand = smoothstep(0.25, 0.45, aMonRole);

  vec3 netMonPos = t3;
  if (uChain23 < 0.999) {
    float c23 = clamp(uChain23, 0.0, 1.0);
    float pull = smoothstep(0.0, 0.78, c23);
    vec3 netSrc = mix(ry(t2, uR.z), screenCenter + (ry(t2, -0.22) * 0.52), pull);

    float roleDelay = isStand * 0.18;
    float m23 = smoothstep(0.0, 1.0, clamp((c23 - roleDelay - aS * 0.12) / 0.52, 0.0, 1.0));
    float arc = sin(3.14159265 * m23) * (0.18 + aS * 0.16);
    vec3 midFlow = normalize(t3 - screenCenter + vec3(0.0001, 0.0001, 0.0)) * arc;
    netMonPos = mix(netSrc, t3, m23) + midFlow;

    // Subtle crisp vertical boot scanline sweeping across the monitor frame as it locks around the network
    float scanY = mix(-1.9, 1.9, clamp((c23 - 0.14) / 0.68, 0.0, 1.0));
    float scanD = (t3.y - scanY) * 2.6;
    chainGlow += exp(-(scanD * scanD)) * sin(3.14159265 * c23) * 0.72;
  }

  vec3 monKbPos = netMonPos;
  if (uChain34 > 0.001) {
    float c34 = clamp(uChain34, 0.0, 1.0);
    // Stage A: hinge the clean monitor backward around its desk base so its face matches the keyboard tilt
    float foldT = smoothstep(0.04, 0.62, c34);
    vec3 hingePivot = vec3(0.02, -1.62, -0.05);
    vec3 foldedMon = hingePivot + rx(t3 - hingePivot, -0.88 * foldT) * mix(1.0, 0.88, foldT);
    foldedMon.y += foldT * 0.24;

    // Stage B: cascade rows smoothly from the folded display into crisp keyboard keycap rows, then unlock 360 spin
    float keyOrder = clamp((t4.x + 3.8) / 7.6 * 0.30 + (t4.z + 1.1) / 2.6 * 0.70, 0.0, 1.0);
    float m34 = smoothstep(0.0, 1.0, clamp((c34 - 0.14 - keyOrder * 0.28) / 0.42, 0.0, 1.0));
    vec3 kbSpin = ry(t4, uR.w);
    monKbPos = mix(foldedMon, kbSpin, m34);

    float rowD = m34 - 0.5;
    float rowPulse = exp(-(rowD * rowD) / 0.035) * sin(3.14159265 * c34);
    chainGlow += rowPulse * 0.75;
  }

  vec3 finalStage = mix(monKbPos, t5, uSceneMix);
  vec3 p = ry(rp, uR.x) * uW.x +
           ry(t1, uR.y) * uW.y +
           ry(t2, uR.z) * uW.z +
           finalStage * uW.w;

  p += uK * vec3(
    sin(p.y * 2.3 + uT * 1.7 + aS * 20.0),
    sin(p.z * 2.1 + uT * 1.3 + aS * 11.0),
    sin(p.x * 2.7 + uT * 1.9 + aS * 7.0)
  ) * 0.6;
  p += 0.011 * vec3(
    sin(uT * 1.1 + aS * 50.0),
    sin(uT * 1.3 + aS * 40.0),
    sin(uT * 1.7 + aS * 30.0)
  );

  vec4 wp = modelMatrix * vec4(p, 1.0);
  vec4 cp = projectionMatrix * viewMatrix * wp;
  vec2 d = (cp.xy / cp.w - uM) * vec2(uAsp, 1.0);
  float w = exp(-dot(d, d) / 0.04);
  vec4 mv = viewMatrix * wp;
  mv.xy += normalize(d + vec2(0.0001)) * (w * 0.45 + uB * exp(-dot(d, d) / 0.5) * 0.3) * (-mv.z / 17.55);
  gl_Position = projectionMatrix * mv;

  // View-space normal occlusion applies only to grafted head particles (length(aN) > 0.1).
  // Original body particles keep aN = (0, 0, 0) so they render 100% untouched.
  float hasN = step(0.1, length(rn));
  vec3 vn = hasN > 0.5 ? normalize((viewMatrix * modelMatrix * vec4(ry(rn, uR.x), 0.0)).xyz) : vec3(0.0, 0.0, 1.0);
  float isFeature = smoothstep(0.75, 0.90, aE);
  float featureVis = smoothstep(-0.14, 0.20, vn.z);
  float shellVisDark = 0.28 + 0.72 * smoothstep(-0.55, 0.25, vn.z);
  float shellVisLight = 0.22 + 0.78 * smoothstep(-0.28, 0.28, vn.z);
  float shellVis = mix(shellVisDark, shellVisLight, uLight * clamp(uW.x, 0.0, 1.0));
  float robotVis = mix(shellVis, featureVis, isFeature);
  float visMul = mix(1.0, robotVis, clamp(uW.x, 0.0, 1.0) * hasN);
  float robotPartFade = mix(1.0, partAlpha, clamp(uW.x, 0.0, 1.0));

  float keyboardBlend = clamp(uScreenMix, 0.0, 1.0);
  float monWeight = uW.w * smoothstep(0.0, 1.0, uChain23);
  float glowSum = seamGlow + chainGlow;
  float referenceSize = 1.02 + aS * 0.76 + w * 1.35 + aE * uW.x * 1.25 + glowSum * 1.2;
  float monitorSize = 1.04 + aS * 0.72 + w * 1.35 + aE * uW.x * 1.25 + monWeight * 0.12 + chainGlow * 1.05;
  float sideFlag = smoothstep(0.08, 0.14, t5.x);
  float sideSize = mix(0.94, 1.12, sideFlag);
  float sceneSize = (1.02 + aL * 0.76 + w * 1.2) * sideSize * uPS;
  float monoLight = uLight * (1.0 - uSceneMix);
  float robW = clamp(uW.x, 0.0, 1.0);
  float kbW = clamp(uW.w, 0.0, 1.0) * keyboardBlend;
  float sizeScaleLight = mix(1.06, mix(0.98, 0.92, isFeature), robW);
  sizeScaleLight = mix(sizeScaleLight, 0.90, kbW);
  gl_PointSize = mix(mix(monitorSize, referenceSize, keyboardBlend), sceneSize, uSceneMix) * mix(1.0, sizeScaleLight, monoLight) * uPR * (17.55 / -mv.z);

  float referenceOpacity = 0.45 + aS * 0.45 + w * 0.4 + aE * uW.x * 0.6 + glowSum * 0.62;
  float sceneOpacity = 0.16 + 0.74 * pow(max(aL, 0.0), 0.76) + w * 0.25;
  float alphaScaleLight = mix(1.16, mix(0.78, 0.88, smoothstep(0.05, 0.72, aE)), robW);
  alphaScaleLight = mix(alphaScaleLight, 0.98, kbW);
  vH = uSceneMix;
  vSide = sideFlag;
  vLum = clamp(aL, 0.0, 1.0);
  vEm = aE;
  vRobW = robW;
  vKbW = kbW;
  vA = clamp(mix(referenceOpacity + monWeight * 0.22 * (1.0 - keyboardBlend), sceneOpacity, uSceneMix) * uAl * visMul * robotPartFade * mix(1.0, alphaScaleLight, monoLight), 0.0, 1.0);
}`;

export const FSM = `uniform float uLight;
varying float vA, vH, vSide, vLum, vEm, vRobW, vKbW;
void main() {
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float aRobot = 1.0 - smoothstep(0.24, 0.46, d);
  float aHuman = smoothstep(0.48, 0.12, d);
  float monoLight = uLight * (1.0 - vH);
  float crispDot = mix(smoothstep(0.48, 0.26, d), smoothstep(0.48, 0.22, d), clamp(vRobW + vKbW, 0.0, 1.0));
  float aMono = mix(smoothstep(0.48, 0.24, d), crispDot, monoLight);
  float a = mix(aMono, mix(aRobot, aHuman, vSide), vH);
  vec3 robotColDark = mix(vec3(0.58, 0.80, 1.0), vec3(0.93, 0.98, 1.0), vLum);
  vec3 humanColDark = mix(vec3(0.98, 0.82, 0.64), vec3(1.0, 0.95, 0.88), vLum);
  vec3 monoDark = vec3(0.93, 0.91, 0.88);
  vec3 robColLight = vec3(0.0, 0.0, 0.0);
  vec3 kbColLight = vec3(0.18, 0.18, 0.18);
  vec3 monoLightCol = vec3(0.02, 0.02, 0.02);
  monoLightCol = mix(monoLightCol, robColLight, vRobW);
  monoLightCol = mix(monoLightCol, kbColLight, vKbW);
  vec3 robotColLight = mix(vec3(0.28, 0.42, 0.60), vec3(0.05, 0.14, 0.28), vLum);
  vec3 humanColLight = mix(vec3(0.56, 0.39, 0.26), vec3(0.18, 0.10, 0.06), vLum);
  vec3 colDark = mix(monoDark, mix(robotColDark, humanColDark, vSide), vH);
  vec3 colLight = mix(monoLightCol, mix(robotColLight, humanColLight, vSide), vH);
  vec3 finalCol = mix(colDark, colLight, uLight);
  float monoAlphaLight = mix(1.18, 0.95, vRobW);
  monoAlphaLight = mix(monoAlphaLight, 1.04, vKbW);
  float lightAlphaMul = mix(monoAlphaLight, 0.86, vH);
  gl_FragColor = vec4(finalCol, clamp(a * vA * mix(1.0, lightAlphaMul, uLight), 0.0, 1.0));
}`;
