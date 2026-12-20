// ==UserScript==
// @name           Extensions on Extension Pages
// @description    Lets extensions run on other extensions' pages (moz-extension://), as they do on web pages
// @version        1.0
// ==/UserScript==

/* Firefox never matches content scripts against moz-extension:// documents, and
 * tabs.executeScript / insertCSS / scripting.executeScript refuse them too, so an extension
 * does nothing on another extension's page (a video player, a reader, an options tab).
 *
 * This file is both halves of a process actor. Imported at startup (parent process), it
 * registers the actor. In each content process (extension pages live in the "extension"
 * process) the actor's child watches new documents and runs other extensions' content
 * scripts through Firefox's own content-script code (ExtensionContent), so they get the
 * same sandbox and browser.* APIs as on a web page.
 *
 * An extension is let in only where it could already run on any website: its content
 * script matches https://example.com/ (MV3 host permission included), or, for
 * executeScript, it has access to all sites or the user granted it activeTab on the tab. */

const ACTOR = "ExtensionsOnExtensionPages";
const SELF = "chrome://userscripts/content/extensionsOnExtensionPages.sys.mjs";
// Comma-separated extension IDs. Not an installer setting: those can't hold "@", "{" or ",".
const EXCLUDE_PREF = "uc.extensions-on-extension-pages.exclude";
const TAG = "[extensionsOnExtensionPages]";

if (Services.appinfo.processType === Services.appinfo.PROCESS_TYPE_DEFAULT) {
  try {
    ChromeUtils.registerProcessActor(ACTOR, {
      child: { esModuleURI: SELF, observers: ["document-element-inserted"] },
      includeParent: false,
    });
  } catch (e) {
    // Already registered: the module was imported twice.
    if (e.name !== "NotSupportedError") throw e;
  }
}

let content = null;
/** Content-process state, made once per process on first use. */
function contentSide() {
  if (content) return content;
  const { ExtensionContent } = ChromeUtils.importESModule("resource://gre/modules/ExtensionContent.sys.mjs");
  const PROBE = Services.io.newURI("https://example.com/");

  /** Extension IDs left out both ways: their pages get no other extensions, and they run on no extension page. */
  const excluded = () => new Set(Services.prefs.getStringPref(EXCLUDE_PREF, "").split(",").map(s => s.trim()).filter(Boolean));

  /** The owning extension's ID if `win` shows an extension page in a tab, popup or sidebar, else "". */
  const pageOwner = win => {
    const owner = win.document.nodePrincipal.addonId;
    // Background pages live in a windowless browser without remote tabs. Leave them alone.
    if (!owner || !win.browsingContext.top.useRemoteTabs) return "";
    return owner;
  };

  /** executeScript / insertCSS / removeCSS check each frame with Script.matchesWindowGlobal. */
  const allowExecute = (matcher, windowGlobal) => {
    const win = windowGlobal.browsingContext?.window;
    const owner = win && pageOwner(win);
    const policy = matcher.extension;
    if (!owner || !policy || owner === policy.id) return false;
    const skip = excluded();
    if (skip.has(owner) || skip.has(policy.id)) return false;
    return matcher.hasActiveTabPermission || policy.canAccessURI(PROBE);
  };

  // The Script class isn't exported: patch its prototype through the first instance.
  let patched = false;
  const patchScriptClass = script => {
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
        console.error(TAG, e);
        return false;
      }
    };
  };
  const scripts = ExtensionContent.contentScripts;
  const get = scripts.get;
  scripts.get = function (matcher) {
    const script = get.call(this, matcher);
    try {
      patchScriptClass(script);
    } catch (e) {
      console.error(TAG, e);
    }
    return script;
  };

  /** Run every other extension's declared content scripts that would run on any website. */
  const injectDeclared = win => {
    const owner = pageOwner(win);
    if (!owner) return;
    const skip = excluded();
    if (skip.has(owner)) return;
    const bc = win.browsingContext;
    const isTop = bc === bc.top;
    for (const policy of WebExtensionPolicy.getActiveExtensions()) {
      if (policy.id === owner || skip.has(policy.id)) continue;
      if (bc.usePrivateBrowsing && !policy.privateBrowsingAllowed) continue;
      for (const cs of policy.contentScripts) {
        if ((!isTop && !cs.allFrames) || !cs.matchesURI(PROBE)) continue;
        try {
          // injectInto waits for the script's run_at and never runs a script twice in one document.
          scripts.get(cs).injectInto(win).catch(e => console.error(TAG, policy.id, e));
        } catch (e) {
          console.error(TAG, policy.id, e);
        }
      }
    }
  };

  content = { injectDeclared };
  return content;
}

export class ExtensionsOnExtensionPagesChild extends JSProcessActorChild {
  observe(doc) {
    const win = doc.defaultView;
    if (!win || !doc.nodePrincipal.addonId) return;
    try {
      contentSide().injectDeclared(win);
    } catch (e) {
      console.error(TAG, e);
    }
  }
}
