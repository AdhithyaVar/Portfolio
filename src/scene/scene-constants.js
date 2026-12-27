/* Fixed values shared by the portfolio scene modules. */

export const BG_LIGHT_RGB = [246 / 255, 244 / 255, 240 / 255]; // #f6f4f0 warm gallery ivory
export const IVORY = 0xece8e1;
export const CAMERA_Z = 17.55;
export const SCENE_ALPHA = 0.96;
export const MON_YAW = -0.22;
export const MON_NET_SCALE = 0.6;
export const MON_SCREEN_GX = -0.0394;
export const MON_SCREEN_GY = 0.3835;
export const MON_SCREEN_GZ = 0.1762;
export const SECTION_IDS = ['top', 'about', 'work', 'skills', 'education', 'contact'];
export const MODEL_INDICES = [0, 1, 2, 3, 4, 5]; // Robot, Brain, Neural Net, Monitor, Keyboard, Contact hands

// Bounding half-extents [halfWidth, halfHeight] in G local space (includes perspective allowance)
export const MODEL_EXTENTS = [
  [2.35, 2.35], // 0: Robot
  [2.75, 2.75], // 1: Brain
  [2.5, 2.5],   // 2: Neural Net (centered behind #work carousel)
  [3.12, 2.2],  // 3: Monitor (raw halfW ~2.99, front z +1.22)
  [4.35, 1.55], // 4: Keyboard (raw halfW ~4.015, front z +1.91)
  [3.3, 3.3],   // 5: Contact hands
];
