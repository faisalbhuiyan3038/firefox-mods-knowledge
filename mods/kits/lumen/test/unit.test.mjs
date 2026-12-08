// Node self-checks for Lumen's pure helpers: node mods/kits/lumen/test/unit.test.mjs
import assert from "node:assert/strict";
import { comboOf, normalizeCombo, frameTint, rgbToOklch } from "../profile/chrome/lumen/core/ui.sys.mjs";
import { cleanUrl } from "../profile/chrome/lumen/modules/little-things/main.sys.mjs";
import { laterToday, tomorrowMorning, nextWeek } from "../profile/chrome/lumen/modules/auto-archive/main.sys.mjs";

const ev = (key, code, m = {}) => ({ key, code, ctrlKey: !!m.c, altKey: !!m.a, shiftKey: !!m.s, metaKey: false });
// Windows delivers Space as " " (the bug behind "Ctrl+Shift+Space does nothing").
assert.equal(comboOf(ev(" ", "Space", { c: 1, s: 1 })), "Ctrl+Shift+Space");
assert.equal(comboOf(ev("H", "KeyH", { c: 1, a: 1 })), "Ctrl+Alt+H");
assert.equal(comboOf(ev("!", "Digit1", { a: 1, s: 1 })), "Alt+Shift+1");   // Shift+digit gives a symbol in e.key
assert.equal(comboOf(ev("ф", "KeyA", { c: 1 })), "Ctrl+A");                // non-Latin layout
assert.equal(comboOf(ev("Escape", "Escape")), "Escape");
assert.equal(normalizeCombo("shift+ctrl+space"), "Ctrl+Shift+Space");
assert.equal(normalizeCombo("Ctrl+Shift+Space"), comboOf(ev(" ", "Space", { c: 1, s: 1 })));

// Tints: readable lightness/chroma, greys fall back (null).
assert.equal(frameTint([30, 35, 39]), null);                 // GitHub-dark grey
const [L] = rgbToOklch([29, 185, 84]);                        // Spotify green is light...
assert.ok(L > 0.62);
assert.match(frameTint([29, 185, 84]), /^oklch\(0\.620 /);   // ...and gets clamped for white text
assert.match(frameTint([10, 20, 120]), /^oklch\(0\.460 /);   // too dark → lifted

assert.equal(cleanUrl("https://x.com/p?id=3&utm_source=a&fbclid=b"), "https://x.com/p?id=3");
assert.equal(cleanUrl("https://x.com/p?utm_medium=a"), "https://x.com/p");
// Snooze times: later today +3 h; tomorrow 9:00; next Monday 9:00 (from a Monday, the Monday after).
const wed = new Date(2026, 11, 9, 14, 30).getTime();           // Wednesday 14:30
assert.equal(laterToday(wed), wed + 3 * 3600e3);
assert.equal(new Date(tomorrowMorning(wed)).toString(), new Date(2026, 11, 10, 9, 0).toString());
assert.equal(new Date(nextWeek(wed)).toString(), new Date(2026, 11, 14, 9, 0).toString());
const mon = new Date(2026, 11, 14, 8, 0).getTime();            // Monday 08:00
assert.equal(new Date(nextWeek(mon)).toString(), new Date(2026, 11, 21, 9, 0).toString());
const sun = new Date(2026, 11, 13, 23, 0).getTime();           // Sunday 23:00
assert.equal(new Date(nextWeek(sun)).toString(), new Date(2026, 11, 14, 9, 0).toString());
console.log("unit: all passed");
