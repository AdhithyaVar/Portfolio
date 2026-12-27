/* Frame loop: pauses while hidden, resumes from the back/forward cache and after a lost
 * WebGL context, and releases everything exactly once. */

export function createSceneLoop({ canvas, renderFrame, onRestore, release }) {
  let rafId = 0;
  let disposed = false;
  let isPageVisible = !document.hidden;
  const startMs = performance.now();
  let prevMs = startMs;

  function loop() {
    rafId = 0;
    if (disposed || !isPageVisible) return;
    if (import.meta.env.DEV && window.__sceneHold) {
      rafId = requestAnimationFrame(loop);
      return;
    }

    const nowMs = performance.now();
    const rawDt = Math.min((nowMs - prevMs) / 1000, 0.05);
    prevMs = nowMs;
    if (renderFrame(rawDt, (nowMs - startMs) / 1000) !== false && !disposed) {
      rafId = requestAnimationFrame(loop);
    }
  }

  const schedule = () => {
    if (disposed || !isPageVisible || rafId) return;
    prevMs = performance.now();
    rafId = requestAnimationFrame(loop);
  };

  const stop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const onContextLost = (e) => {
    e.preventDefault();
    stop();
    if (import.meta.env.DEV) console.warn('WebGL context lost. Attempting recovery...');
  };
  const onContextRestored = () => {
    if (import.meta.env.DEV) console.info('WebGL context restored.');
    onRestore();
    schedule();
  };

  const onVisibilityChange = () => {
    isPageVisible = !document.hidden;
    if (isPageVisible) schedule();
    else stop();
  };
  const onPageHide = (e) => {
    if (e.persisted) {
      stop();
    } else {
      dispose();
    }
  };
  const onPageShow = (e) => {
    if (e.persisted && !disposed) {
      isPageVisible = !document.hidden;
      schedule();
    }
  };

  function dispose({ removeCanvas = false } = {}) {
    if (disposed) return;
    disposed = true;
    stop();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('pageshow', onPageShow);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);
    release({ removeCanvas });
  }

  canvas.addEventListener('webglcontextlost', onContextLost, false);
  canvas.addEventListener('webglcontextrestored', onContextRestored, false);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);

  return { schedule, dispose };
}
