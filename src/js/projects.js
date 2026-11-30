/* Project slides: the carousel. No dependencies.
 *
 * One slide visible at a time (the others are inert), previous/next buttons, numbered dots, Arrow/Home/End
 * keys, swipe on touch screens, and a status line for screen readers. Each change fires `projectchange` on
 * document with { index, id, model } (nothing on the main page listens to it now; the 3D model beside the slides
 * is the neural-network model that app.js draws, and the project models live on the project pages).
 * A link such as /#project-hub opens that slide on load.
 *
 * The Details button on each slide is a plain link to projects/<name>.html (see project_render.py), so it
 * needs no script. The project pages link back to /#project-<id>. Browsers with cross-document view
 * transitions fade between the two pages by themselves (projects.css); in the others the click handler at the
 * bottom of this file fades the portfolio out first, then follows the link.
 * The slide on show is also kept in the address (#project-<id>, no extra history entry). That is what lets the
 * browser's Back button, from a project page opened in the same tab, return to the slide you left.
 */
(function () {
  'use strict';

  const root = document.getElementById('project-carousel');
  if (!root) return;
  const slides = Array.from(root.querySelectorAll('.project-slide'));
  const n = slides.length;
  if (!n) return;

  const prevBtn = root.querySelector('[data-pc="prev"]');
  const nextBtn = root.querySelector('[data-pc="next"]');
  const count = root.querySelector('.pc-count');
  const dotsBox = root.querySelector('.pc-dots');
  const status = root.querySelector('.pc-status');
  const viewport = root.querySelector('.pc-viewport');
  const two = v => (v < 10 ? '0' : '') + v;
  const headingOf = s => { const h = s.querySelector('h3'); return h ? h.textContent.trim() : ''; };

  let index = Math.max(0, slides.findIndex(s => s.classList.contains('is-active')));

  // ---- dots -------------------------------------------------------------------------------
  const dots = slides.map((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pc-dot';
    b.setAttribute('aria-label', 'Project ' + (i + 1) + ': ' + headingOf(s));
    b.addEventListener('click', () => show(i));
    dotsBox.appendChild(b);
    return b;
  });

  // ---- keep the slide in the address -----------------------------------------------------------
  // replaceState: no new history entry, no scrolling, no hashchange event. Skipped silently where the address
  // cannot be changed.
  function rememberInUrl(id) {
    try {
      if (location.hash !== '#' + id) history.replaceState(history.state, '', '#' + id);
    } catch (e) { /* ignore */ }
  }

  // ---- show a slide -----------------------------------------------------------------------
  const FOCUSABLE = 'a[href], button';
  function show(i, announce) {
    const next = (i + n) % n;
    const changed = next !== index || !root.__shown;
    // If focus sits on a control of the slide that is about to be hidden (it becomes inert), carry it to the
    // same control of the new slide, so keyboard users keep their place and the arrow keys keep working.
    const old = slides[index], ae = document.activeElement;
    const carry = changed && root.__shown && old && ae && old !== slides[next] && old.contains(ae)
      ? Array.from(old.querySelectorAll(FOCUSABLE)).indexOf(ae) : null;
    const wasShown = !!root.__shown;
    index = next;
    root.__shown = true;
    slides.forEach((s, k) => {
      const on = k === index;
      s.classList.toggle('is-active', on);
      if ('inert' in s) s.inert = !on;
      if (on) s.removeAttribute('aria-hidden'); else s.setAttribute('aria-hidden', 'true');
    });
    dots.forEach((d, k) => { if (k === index) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
    if (carry !== null) {
      const items = slides[index].querySelectorAll(FOCUSABLE);
      const target = items[carry] || items[0];
      if (target) target.focus({ preventScroll: true });
    }
    count.textContent = two(index + 1) + ' / ' + two(n);
    if (announce !== false) status.textContent = 'Project ' + (index + 1) + ' of ' + n + ': ' + headingOf(slides[index]);
    if (changed) {
      if (wasShown) rememberInUrl(slides[index].id);
      document.dispatchEvent(new CustomEvent('projectchange', {
        detail: { index: index, id: slides[index].id.replace(/^project-/, ''), model: slides[index].getAttribute('data-model') }
      }));
    }
  }

  prevBtn.addEventListener('click', () => show(index - 1));
  nextBtn.addEventListener('click', () => show(index + 1));

  // ---- keyboard: arrows, Home and End work while focus is anywhere inside the carousel -------
  root.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    let to = null;
    if (e.key === 'ArrowRight') to = index + 1;
    else if (e.key === 'ArrowLeft') to = index - 1;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = n - 1;
    if (to === null) return;
    e.preventDefault();
    show(to);
  });

  // ---- swipe (touch and pen only, so mouse text selection is untouched) ----------------------
  let startX = 0, startY = 0, tracking = false;
  viewport.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    tracking = true; startX = e.clientX; startY = e.clientY;
  });
  const endSwipe = e => {
    if (!tracking) return;
    tracking = false;
    const dx = e.clientX - startX, dy = e.clientY - startY;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) show(dx < 0 ? index + 1 : index - 1);
  };
  viewport.addEventListener('pointerup', endSwipe);
  viewport.addEventListener('pointercancel', () => { tracking = false; });

  // ---- deep link: #project-hub shows that slide first ----------------------------------------
  const fromHash = () => {
    const id = (location.hash || '').replace(/^#/, '');
    const k = slides.findIndex(s => s.id === id);
    return k;
  };
  const start = fromHash();
  if (start >= 0) index = start;
  show(index, false);
  window.addEventListener('hashchange', () => { const k = fromHash(); if (k >= 0) show(k); });

  // ---- Details: fade out, then follow the link (only where view transitions are missing) ---------
  if (!('CSSViewTransitionRule' in window)) {
    const html = document.documentElement;
    const reduce = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.addEventListener('click', e => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || reduce()) return;
      const a = e.target && e.target.closest ? e.target.closest('a.ps-details') : null;
      if (!a || a.target) return;
      e.preventDefault();
      html.classList.add('pc-leaving');
      setTimeout(() => { window.location.href = a.href; }, 300);
    });
    // Back through the browser's history can restore this page as it was left, faded out.
    window.addEventListener('pageshow', e => { if (e.persisted) html.classList.remove('pc-leaving'); });
  }

  window.ProjectSlides = { show: show, current: () => index, count: n };
})();
