/* Cached page geometry, plus the screen-space maths that keeps each model clear of the text. */

import { clamp, getPageTop } from '../utils/device.js';
import { MODEL_EXTENTS, SECTION_IDS } from './scene-constants.js';

export function createSceneLayout(sections) {
  const modelSlots = SECTION_IDS.map((id) => document.querySelector(`#${id} .model-slot`));
  const contactBody = document.querySelector('#contact .contact-body');
  const layout = {
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    maxScroll: 1,
    contactTop: 0,
    sectionBounds: [],
    sectionCenters: [],
    slotGeometry: [],
    visibleWidth: 7.4607,
    visibleHeight: 7.4607,
  };

  const updateGeometryCache = () => {
    layout.innerWidth = window.innerWidth;
    layout.innerHeight = window.innerHeight;
    layout.maxScroll = Math.max(1, document.documentElement.scrollHeight - layout.innerHeight);
    layout.contactTop = contactBody ? getPageTop(contactBody) - layout.maxScroll : layout.innerHeight * 0.6;

    layout.sectionBounds = sections.map((s) => ({
      top: getPageTop(s),
      height: s ? s.offsetHeight : layout.innerHeight,
    }));
    layout.sectionCenters = layout.sectionBounds.map((b) =>
      clamp((b.top + b.height / 2 - layout.innerHeight / 2) / layout.maxScroll, 0, 1)
    );
    layout.slotGeometry = modelSlots.map((slot) => {
      if (!slot) {
        return {
          cx: layout.innerWidth * 0.75,
          cy: layout.innerHeight * 0.5,
          w: layout.innerWidth * 0.4,
          h: layout.innerHeight * 0.65,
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

  /** Re-read the page and camera sizes. Call after any resize, font load or layout change. */
  layout.measure = (camera) => {
    const fovRad = (camera.fov * Math.PI) / 180;
    layout.visibleHeight = 2 * camera.position.z * Math.tan(fovRad / 2);
    layout.visibleWidth = layout.visibleHeight * camera.aspect;
    updateGeometryCache();
  };

  /** Where the two hands sit behind the contact card, or null without the contact model. */
  layout.contactLayout = (contactScene) => {
    if (!contactScene) return null;
    const W = layout.innerWidth || window.innerWidth;
    const H = layout.innerHeight || window.innerHeight;
    const top = W >= 1024 ? 54 : 66;
    const bottom = Math.max(top + 140, layout.contactTop + 6);
    const bandH = bottom - top;
    const handsW = (contactScene.box.x1 - contactScene.box.x0) * 1.2;
    const scale = (1.03 * layout.visibleWidth) / handsW;
    const cyPx = top + bandH * 0.52;
    return {
      x: 0,
      y: (1 - (cyPx / H) * 2) * (layout.visibleHeight / 2),
      scale,
    };
  };

  /** Move/shrink a model so it does not cover the section's text or leave the screen. */
  layout.fitToContent = (camera, centerWorld, targetScale, stageIdx, activeSecIdx) => {
    const W = layout.innerWidth || window.innerWidth;
    const H = layout.innerHeight || window.innerHeight;
    const isDesktop = W >= 1024 && camera.aspect >= 1.02;
    const ext = MODEL_EXTENTS[stageIdx] || [2.7, 2.7];
    const halfW = ext[0];
    const halfH = ext[1];

    const ndcX = centerWorld.x / (layout.visibleWidth / 2);
    const ndcY = centerWorld.y / (layout.visibleHeight / 2);
    let screenX = ((ndcX + 1) / 2) * W;
    let screenY = ((1 - ndcY) / 2) * H;

    let halfWPx = ((halfW * targetScale) / layout.visibleWidth) * W;
    let halfHPx = ((halfH * targetScale) / layout.visibleHeight) * H;
    const pad = Math.max(18, W * 0.015);
    const headerSafeBottom = 68;

    const sec = sections[activeSecIdx] || sections[0];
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
            finalScale = clamp(((maxHalfWPx / W) * layout.visibleWidth) / halfW, 0.34, targetScale);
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
          finalScale = clamp(((maxHalfHPx / H) * layout.visibleHeight) / halfH, 0.32, targetScale);
          screenY = headerSafeBottom + pad + maxHalfHPx;
        }
      }
    }

    halfWPx = ((halfW * finalScale) / layout.visibleWidth) * W;
    halfHPx = ((halfH * finalScale) / layout.visibleHeight) * H;
    screenX = clamp(screenX, halfWPx + pad, W - halfWPx - pad);
    screenY = clamp(screenY, headerSafeBottom + halfHPx + pad, H - halfHPx - pad);

    return {
      x: ((screenX / W) * 2 - 1) * (layout.visibleWidth / 2),
      y: -((screenY / H) * 2 - 1) * (layout.visibleHeight / 2),
      scale: finalScale,
    };
  };

  return layout;
}
