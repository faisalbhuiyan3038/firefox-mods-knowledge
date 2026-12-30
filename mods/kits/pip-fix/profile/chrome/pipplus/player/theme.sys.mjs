/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/** Theme Match: the accent colour of the browser window PiP was opened from. */
export const FALLBACK_ACCENT = "#8b7cff";

// Zen sets the first one per workspace; Firefox has the second.
const SOURCE = "var(--zen-primary-color, var(--color-accent-primary, AccentColor))";
const DARK = [16, 16, 22]; // the panels' colour, --pp-glass

function luminance(rgb) {
  const [r, g, b] = rgb.map(v => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Lighten a colour until it reads on PiP Plus's dark panels (WCAG 4.5:1). */
export function readable(rgb) {
  let out = rgb;
  for (let mix = 0; contrast(out, DARK) < 4.5; mix += 0.05) out = rgb.map(v => Math.round(v + (255 - v) * mix));
  return out;
}

export const toRGB = (win, css) => {
  const c = win.InspectorUtils.colorToRGBA(css);
  return c && [c.r, c.g, c.b].map(Math.round);
};

/** Text colour for content on top of the accent. */
export const onColor = rgb => (contrast(rgb, [255, 255, 255]) >= contrast(rgb, DARK) ? "#ffffff" : "#101016");

/** The browser window's accent as [r, g, b], or null. */
export function browserAccent(browserWin) {
  const { document: doc } = browserWin;
  const probe = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
  probe.style.cssText = `display: none; color: ${SOURCE}`;
  doc.documentElement.append(probe);
  const rgb = toRGB(browserWin, browserWin.getComputedStyle(probe).color);
  probe.remove();
  return rgb && readable(rgb);
}
