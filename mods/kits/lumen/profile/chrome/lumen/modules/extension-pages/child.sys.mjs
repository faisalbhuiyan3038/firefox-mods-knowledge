/* MPL-2.0. Content-process half of Extension pages (see main.sys.mjs). One copy per process.
 *
 * Runs other extensions' content scripts in extension pages through Firefox's own
 * content-script code (ExtensionContent), so they get the usual sandbox, run_at timing
 * and browser.* APIs, and lets executeScript/insertCSS/removeCSS reach those pages.
 * An extension is let in only where it could already run on any website: its content
 * script matches https://example.com/ (MV3 host permission included), or, for
 * executeScript, it has access to all sites or activeTab on that tab. */
const { ExtensionContent } = ChromeUtils.importESModule("resource://gre/modules/ExtensionContent.sys.mjs");

const KEY = "lumen:extension-pages";
const PROBE = Services.io.newURI("https://example.com/");

/** The module's settings, or null while it is off. */
const settings = () => {
  const s = Services.cpmm.sharedData.get(KEY);
  return s ? { exclude: new Set(s.exclude) } : null;
};

/** The owning extension's ID if `win` shows an extension page in a tab, popup or sidebar, else "". */
function pageOwner(win) {
  const owner = win.document.nodePrincipal.addonId;
  // Background pages live in a windowless browser without remote tabs. Leave them alone.
  if (!owner || !win.browsingContext.top.useRemoteTabs) return "";
  return owner;
}

/** executeScript / insertCSS / removeCSS check each frame with Script.matchesWindowGlobal. */
function allowExecute(matcher, windowGlobal) {
  const s = settings();
  if (!s) return false;
  const win = windowGlobal.browsingContext?.window;
  const owner = win && pageOwner(win);
  const policy = matcher.extension;
  if (!owner || !policy || owner === policy.id || s.exclude.has(owner) || s.exclude.has(policy.id)) return false;
  return matcher.hasActiveTabPermission || policy.canAccessURI(PROBE);
}

// The Script class isn't exported: patch its prototype through the first instance made.
const scripts = ExtensionContent.contentScripts;
let patched = false;
function patchScriptClass(script) {
  if (patched || !script) return;
  let proto = Object.getPrototypeOf(script);
  while (proto && !Object.hasOwn(proto, "matchesWindowGlobal")) proto = Object.getPrototypeOf(proto);
  if (!proto) throw new Error("ExtensionContent Script.matchesWindowGlobal is not available");
  patched = true;
  const original = proto.matchesWindowGlobal;
  proto.matchesWindowGlobal = function (windowGlobal, ignorePermissions) {
    if (original.call(this, windowGlobal, ignorePermissions)) return true;
    try {
      return allowExecute(this.matcher, windowGlobal);
    } catch (e) {
      console.error("[lumen:extension-pages]", e);
      return false;
    }
  };
}
const get = scripts.get;
scripts.get = function (matcher) {
  const script = get.call(this, matcher);
  try {
    patchScriptClass(script);
  } catch (e) {
    console.error("[lumen:extension-pages]", e);
  }
  return script;
};

/** Run every other extension's declared content scripts that would run on any website. */
function injectDeclared(win) {
  const s = settings();
  const owner = s && pageOwner(win);
  if (!owner || s.exclude.has(owner)) return;
  const bc = win.browsingContext;
  const isTop = bc === bc.top;
  for (const policy of WebExtensionPolicy.getActiveExtensions()) {
    if (policy.id === owner || s.exclude.has(policy.id)) continue;
    if (bc.usePrivateBrowsing && !policy.privateBrowsingAllowed) continue;
    for (const cs of policy.contentScripts) {
      if ((!isTop && !cs.allFrames) || !cs.matchesURI(PROBE)) continue;
      try {
        // injectInto waits for the script's run_at and never runs a script twice in one document.
        scripts.get(cs).injectInto(win).catch(e => console.error("[lumen:extension-pages]", policy.id, e));
      } catch (e) {
        console.error("[lumen:extension-pages]", policy.id, e);
      }
    }
  }
}

export class LumenExtensionPagesChild extends JSProcessActorChild {
  observe(doc) {
    const win = doc.defaultView;
    if (!win || !doc.nodePrincipal.addonId) return;
    try {
      injectDeclared(win);
    } catch (e) {
      console.error("[lumen:extension-pages]", e);
    }
  }
}
