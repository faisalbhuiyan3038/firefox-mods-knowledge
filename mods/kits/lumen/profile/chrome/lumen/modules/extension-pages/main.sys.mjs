/* MPL-2.0. Extension pages: extensions also work on other extensions' pages (moz-extension://).
 *
 * Firefox never matches content scripts against another extension's pages and refuses
 * executeScript/insertCSS there, so on extension A's video player extension B (an audio
 * effect, a dark mode) does nothing. The work happens in the content process that hosts
 * extension pages, in child.sys.mjs, run by a process actor that watches new documents.
 * The settings go through sharedData; while the module is off the key is gone and the
 * child does nothing (its patch of Firefox's content-script class stays, inert).
 */
export const KEY = "lumen:extension-pages";
const ACTOR = "LumenExtensionPages";

export default {
  start(scope, ctx) {
    const exclude = ctx.opt("exclude").split(/[\s,]+/).map(s => s.trim()).filter(Boolean);
    Services.ppmm.sharedData.set(KEY, { exclude });
    Services.ppmm.sharedData.flush();
    ChromeUtils.registerProcessActor(ACTOR, {
      child: { esModuleURI: "chrome://lumen/content/modules/extension-pages/child.sys.mjs", observers: ["document-element-inserted"] },
      includeParent: false,
    });
    scope.add(() => {
      ChromeUtils.unregisterProcessActor(ACTOR);
      Services.ppmm.sharedData.delete(KEY);
      Services.ppmm.sharedData.flush();
    });
  },
};
