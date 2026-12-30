/* What the two transitions share. */
export const DURATION = 400, EASING = "cubic-bezier(0.1, 0.9, 0.2, 1)";

/** Snapshot of a page as it is now: Promise<ImageBitmap | null>. */
export const snapshot = (win, windowGlobal) => windowGlobal.drawSnapshot(null, win.devicePixelRatio, "white").catch(() => null);

/** A snapshot that isn't ready almost at once would show up late: null instead. */
export const inTime = (win, shot) => Promise.race([shot, new Promise(r => win.setTimeout(r, 120, null))]);

/** Lay the old page's picture over `browser` and slide it away by [x, y]. Returns the picture. */
export function slideOut(browser, bitmap, className, [x, y]) {
  const doc = browser.ownerDocument, r = browser.getBoundingClientRect();
  const canvas = doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas");
  canvas.className = className;
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0);
  bitmap.close();
  Object.assign(canvas.style, {
    position: "fixed", left: r.x + "px", top: r.y + "px", width: r.width + "px", height: r.height + "px",
    pointerEvents: "none", zIndex: 10,
  });
  doc.documentElement.append(canvas);
  canvas.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translate(${x}px, ${y}px)` }],
    { duration: DURATION / 2, easing: EASING, fill: "forwards" })
    .finished.catch(() => {}).finally(() => canvas.remove());
  return canvas;
}

/** Slide the new page in from [x, y]. Returns the animation. */
export const slideIn = (browser, [x, y]) => browser.animate(
  [{ opacity: 0, transform: `translate(${x}px, ${y}px)` }, { opacity: 1, transform: "none" }],
  { duration: DURATION, easing: EASING });
