/* MPL-2.0. Lazy media: off-screen video/audio/img below the fold load when scrolled to.
 *
 * Replaces a "lazy load" WebExtension that ran in every frame and also deferred
 * iframes: login checks (hCaptcha on claude.ai parks its challenge iframe at
 * top:-9999px) never scrolled into view, so they never loaded ("couldn't verify
 * this browser"). Here the frame script sees only the top document, never
 * touches iframes, and skips anything parked above/left of the page or hidden.
 * The exclude list goes through sharedData so the first paint already has it.
 */
import { contentScript } from "../../core/ui.sys.mjs";

const KEY = "lumen:lazy-media";

export default {
  start(scope, ctx) {
    const exclude = ctx.opt("exclude").split(/[\s,]+/).map(s => s.trim().toLowerCase().replace(/^www\./, "")).filter(Boolean);
    Services.ppmm.sharedData.set(KEY, { exclude });
    Services.ppmm.sharedData.flush();
    scope.add(() => { Services.ppmm.sharedData.delete(KEY); Services.ppmm.sharedData.flush(); });
  },
  window(win, scope, ctx) {
    contentScript(scope, win, ctx.id);
  },
};
