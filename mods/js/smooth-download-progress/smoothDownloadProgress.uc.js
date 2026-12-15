// ==UserScript==
// @name           Smooth Download Progress
// @description    Replaces the toolbar download progress indicator with a smoothly animated ring
// @author         Lockframe
// @version        1.1
// @include        main
// ==/UserScript==

(function() {
  'use strict';

  // Configuration
  const ANIMATION_DURATION = 183; // ms for the ring to catch up with a new value
  // The canvas fills Firefox's 20px progress box (which clips anything larger) and is drawn at
  // twice that size, so the units below are 1/40 of the box: 20 is its centre-to-edge distance.
  const CANVAS_SIZE = 40;

  // ===== ADJUSTABLE PARAMETERS =====
  // Settings: change them on the installer page or in about:config (see the README), then restart.
  const RING_RADIUS = Services.prefs.getIntPref("uc.smooth-download-progress.ring-radius", 12); // Radius of the ring's centre line (Firefox's own outline sits at about 17-19)
  const RING_WIDTH = Services.prefs.getIntPref("uc.smooth-download-progress.ring-width", 6); // Width of the progress ring
  const INNER_RADIUS = Services.prefs.getIntPref("uc.smooth-download-progress.inner-radius", 2); // Inner radius of the mask (a hole in the middle)
  const CANVAS_SCALE = Services.prefs.getIntPref("uc.smooth-download-progress.scale", 100) / 100; // Scale of the whole drawing (above 1 gets cut off at the box's edge)
  const POSITION_OFFSET_X = Services.prefs.getIntPref("uc.smooth-download-progress.offset-x", 0); // Horizontal position adjustment (negative moves left)
  const POSITION_OFFSET_Y = Services.prefs.getIntPref("uc.smooth-download-progress.offset-y", 0); // Vertical position adjustment (negative moves up)
  // ===================================

  // Fallback colors for progress ring (accent colors)
  const FALLBACK_PROGRESS_COLOR = '#ff0000';
  // Background ring colors for light and dark themes
  const LIGHT_THEME_BG_COLOR = 'rgba(0,0,0,.06063)';
  const DARK_THEME_BG_COLOR = 'rgba(255,255,255,.06047)';

  let originalProgressElement = null;
  let canvasElement = null;
  let currentProgress = 0;   // where the running animation started
  let shownProgress = 0;     // what the ring shows right now
  let targetProgress = 0;
  let animationStartTime = 0;
  let animationFrame = null;
  const observers = [];

  // Progress colour: a theme's --accentAuto or --progressRing, else Firefox's attention colour.
  function getProgressColor() {
    const style = window.getComputedStyle(document.documentElement);
    for (const name of ['--accentAuto', '--progressRing', '--toolbarbutton-icon-fill-attention']) {
      const value = style.getPropertyValue(name).trim();
      if (value) return value;
    }
    return FALLBACK_PROGRESS_COLOR;
  }

  // One hidden element, reused, to resolve the toolbar colour into rgb().
  let colorProbe = null;
  function isDarkTheme() {
    const toolbarColor = window.getComputedStyle(document.documentElement).getPropertyValue('--toolbar-bgcolor').trim();
    if (toolbarColor) {
      if (!colorProbe) {
        colorProbe = document.createElement('div');
        colorProbe.hidden = true;
        document.documentElement.appendChild(colorProbe);
      }
      colorProbe.style.color = toolbarColor;
      const m = window.getComputedStyle(colorProbe).color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m) return (0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3]) / 255 < 0.5;
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  function getBackgroundRingColor() {
    const custom = window.getComputedStyle(document.documentElement).getPropertyValue('--progressRing-bg').trim();
    return custom || (isDarkTheme() ? DARK_THEME_BG_COLOR : LIGHT_THEME_BG_COLOR);
  }

  // Create and inject the canvas element to replace the progress indicator
  function createProgressCanvas() {
    originalProgressElement = document.getElementById('downloads-indicator-progress-inner');
    // The downloads button builds its indicator lazily; try again shortly.
    if (!document.getElementById('downloads-button') || !originalProgressElement) {
      setTimeout(createProgressCanvas, 500);
      return;
    }

    canvasElement = document.createElement('canvas');
    canvasElement.width = CANVAS_SIZE;
    canvasElement.height = CANVAS_SIZE;
    canvasElement.id = 'download-progress-canvas';
    canvasElement.style.cssText = `
      width: 100% !important;
      height: 100% !important;
      flex: none !important;
      position: relative !important;
      transform: scale(${CANVAS_SCALE}) !important;
      left: ${POSITION_OFFSET_X}px !important;
      top: ${POSITION_OFFSET_Y}px !important;
    `;
    originalProgressElement.style.display = 'none';
    originalProgressElement.parentElement.appendChild(canvasElement);

    watch();
    drawProgressRing(0);
    readProgress();
  }

  // Event-driven: Firefox sets the `progress` attribute on the button and the
  // --download-progress-pcent variable on the hidden element; theme changes repaint.
  function watch() {
    unwatch();
    const button = document.getElementById('downloads-button');
    const progressObserver = new MutationObserver(readProgress);
    progressObserver.observe(button, { attributes: true, attributeFilter: ['progress'] });
    progressObserver.observe(originalProgressElement, { attributes: true, attributeFilter: ['style'] });
    const themeObserver = new MutationObserver(() => setTimeout(() => drawProgressRing(shownProgress), 50));
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'lwtheme', 'lwtheme-brighttext', 'data-theme'] });
    observers.push(progressObserver, themeObserver);
    const darkModeQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const onScheme = () => drawProgressRing(shownProgress);
    darkModeQuery.addEventListener('change', onScheme);
    observers.push({ disconnect: () => darkModeQuery.removeEventListener('change', onScheme) });
  }

  function unwatch() {
    while (observers.length) observers.pop().disconnect();
  }

  function readProgress() {
    if (!originalProgressElement) return;
    const button = document.getElementById('downloads-button');
    if (button?.getAttribute('progress') !== 'true') {
      if (targetProgress !== 0) setProgress(0);
      return;
    }
    const match = originalProgressElement.style.getPropertyValue('--download-progress-pcent').match(/(\d+(\.\d+)?)%/);
    if (!match) return;
    const newProgress = parseFloat(match[1]);
    // Only animate if there's a significant change
    if (Math.abs(newProgress - targetProgress) > 0.5) setProgress(newProgress);
  }

  // Draw the progress ring on the canvas
  function drawProgressRing(progressPercent) {
    if (!canvasElement) return;
    shownProgress = progressPercent;

    const ctx = canvasElement.getContext('2d');
    const centerX = CANVAS_SIZE / 2;
    const centerY = CANVAS_SIZE / 2;
    const radius = RING_RADIUS;

    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

    // Background ring (full circle)
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
    ctx.strokeStyle = getBackgroundRingColor();
    ctx.lineWidth = RING_WIDTH;
    ctx.stroke();

    // Progress arc
    const progressRadians = (progressPercent / 100) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(centerX, centerY, radius, -Math.PI / 2, progressRadians - Math.PI / 2);
    ctx.strokeStyle = getProgressColor();
    ctx.lineWidth = RING_WIDTH;
    ctx.stroke();

    // Clear inner circle to match the mask
    ctx.beginPath();
    ctx.arc(centerX, centerY, INNER_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = '#000'; // opaque: destination-out removes as much as the fill covers
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  // Animate progress changes
  function animateProgress(timestamp) {
    if (!animationStartTime) animationStartTime = timestamp;
    const progress = Math.min((timestamp - animationStartTime) / ANIMATION_DURATION, 1);
    drawProgressRing(currentProgress + (targetProgress - currentProgress) * progress);
    if (progress < 1) {
      animationFrame = requestAnimationFrame(animateProgress);
    } else {
      currentProgress = targetProgress;
      animationFrame = null;
    }
  }

  // Set a new target progress and animate to it
  function setProgress(newProgress) {
    // Continue from what is on screen, so a value arriving mid-animation doesn't jump back.
    currentProgress = isNaN(shownProgress) ? 0 : shownProgress;
    targetProgress = newProgress;
    animationStartTime = 0;
    if (animationFrame) cancelAnimationFrame(animationFrame);
    animationFrame = requestAnimationFrame(animateProgress);
  }

  // Customize mode can rebuild the downloads button: put the ring back afterwards.
  window.addEventListener('aftercustomization', () => {
    if (canvasElement && !canvasElement.isConnected) {
      canvasElement = null;
      createProgressCanvas();
    }
  });

  if (document.readyState === 'complete') {
    createProgressCanvas();
  } else {
    window.addEventListener('load', createProgressCanvas, { once: true });
  }

  window.addEventListener('unload', () => {
    if (animationFrame) cancelAnimationFrame(animationFrame);
    unwatch();
  }, { once: true });
})();
