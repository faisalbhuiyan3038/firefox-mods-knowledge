/* MPL-2.0. Mod doctor (ported from the Vivaldi mod mod-doctor): tells you
 * when a mod broke, usually after a Firefox update, instead of letting it fail
 * silently. Covers everything the shared loader runs, not only VivaldiFox:
 *   - kits that failed to boot                         (Loader.kits, Health boot reports)
 *   - kit features/modules that failed to start        (each kit's status())
 *   - uc.js scripts that failed to load                (loader scripts)
 *   - errors thrown later in listeners, timers, prefs  (Health.errors)
 *   - uncaught errors from a kit's or script's files   (Browser Console)
 * When something is wrong: a toast, and a red dot (in the status bar when that
 * feature is on, otherwise the navigation bar) that opens the list with
 * Copy report and Re-check. With nothing wrong the dot stays hidden.
 */
import { h } from "../../core/ui.sys.mjs";
import { toast } from "../../core/toast.sys.mjs";

const CHECK_AFTER_MS = 5000;
const loader = () => ChromeUtils.importESModule("chrome://fmk/content/boot.sys.mjs").Loader;
const loaderScripts = () => {
  try { return ChromeUtils.importESModule("chrome://fmk/content/scripts.sys.mjs").scripts; } catch { return []; }
};
const firstLine = s => String(s || "").split("\n")[0].slice(0, 300);

/** Uncaught errors seen in the Browser Console that belong to a mod. */
const consoleErrors = [];

/** Every current problem: [{ mod, text }], one entry per mod and kind. */
export function collect() {
  const L = loader(), out = [];
  const health = L.health;
  for (const kit of L.kits) if (kit.error) out.push({ mod: kit.name, text: "failed to load: " + firstLine(kit.error) });
  for (const [tag, api] of health?.kits || []) {
    let list = [];
    try { list = api.status(); } catch (e) { out.push({ mod: tag, text: "status unavailable: " + firstLine(e.message) }); }
    for (const st of list) if (st.enabled && st.error) out.push({ mod: `${tag}: ${st.id}`, text: "failed to start: " + firstLine(st.error) });
  }
  if (!L.fxAutoconfig) {
    for (const s of loaderScripts()) if (s.injectionFailed || s.error) out.push({ mod: s.filename, text: "failed to load: " + firstLine(s.error) });
  }
  const byTag = new Map();
  for (const e of [...(health?.errors || []), ...consoleErrors]) {
    const g = byTag.get(e.tag) || { n: 0, last: e };
    g.n++;
    g.last = e;
    byTag.set(e.tag, g);
  }
  for (const [tag, g] of byTag) out.push({ mod: tag, text: `${g.n} error${g.n > 1 ? "s" : ""} since start, last: ${firstLine(g.last.message)}` });
  return out;
}

export function report(problems) {
  const L = loader();
  const lines = [
    `Firefox ${Services.appinfo.version} (${Services.appinfo.appBuildID}) on ${Services.appinfo.OS}`,
    `Loader ${L.version}${L.fxAutoconfig ? ", uc.js run by fx-autoconfig (not checked)" : ""}`,
    `Kits: ${L.kits.map(k => k.name + (k.error ? " (failed)" : "")).join(", ") || "none"}`,
    "",
    problems.length ? `${problems.length} problem${problems.length > 1 ? "s" : ""}:` : "No problems found.",
    ...problems.map(p => `- ${p.mod}: ${p.text}`),
  ];
  return lines.join("\n");
}

/** Which mod a console error's source file belongs to, or null. */
function modOfSource(src) {
  const m = /^chrome:\/\/([^/]+)\/content\/(.*)$/.exec(src || "");
  if (!m) return null;
  if (m[1] === "userscripts") return m[2].split(/[?#]/)[0];
  return loader().kits.some(k => k.name === m[1]) ? m[1] : null;
}

export default {
  start(scope, ctx) {
    const health = loader().health;
    let lastCount = 0, timer = null;
    const refreshAll = () => { for (const w of Services.wm.getEnumerator("navigator:browser")) w.vfxDoctor?.refresh(); };

    // Announce new problems once things have settled (debounced).
    const check = () => {
      const problems = collect();
      refreshAll();
      if (problems.length > lastCount) {
        const win = Services.wm.getMostRecentWindow("navigator:browser");
        if (win) toast(win, `${problems.length} mod${problems.length > 1 ? "s have" : " has"} problems — click the red dot for details`, 6000);
      }
      lastCount = problems.length;
    };
    const later = ms => {
      timer?.cancel();
      timer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
      timer.initWithCallback({ notify: check }, ms, Ci.nsITimer.TYPE_ONE_SHOT);
    };
    scope.add(() => timer?.cancel());
    later(CHECK_AFTER_MS);
    if (health) scope.add(health.onError(() => later(1000)));

    const listener = {
      observe(msg) {
        try {
          if (!(msg instanceof Ci.nsIScriptError) || (msg.flags & Ci.nsIScriptError.warningFlag)) return;
          const tag = modOfSource(msg.sourceName);
          if (!tag) return;
          // Already recorded by the loader's own catch blocks.
          if (health?.errors.some(e => msg.errorMessage.includes(e.message.split(": ").pop()))) return;
          consoleErrors.push({ tag, message: msg.errorMessage, time: Date.now() });
          if (consoleErrors.length > 100) consoleErrors.shift();
          later(1000);
        } catch {}
      },
    };
    Services.console.registerListener(listener);
    scope.add(() => Services.console.unregisterListener(listener));

    ctx.Commands.register(scope, { id: "doctor.open", label: "Mod doctor: show problems", run: w => w.vfxDoctor?.open() });

    ctx.widget(scope, {
      id: "vfx-doctor", label: "Mod Doctor", tooltip: "Some mods have problems",
      area: ctx.isRunning("statusbar") ? "vfx-statusbar" : ctx.CustomizableUI.AREA_NAVBAR,
      onCreated: (node, win) => { node.hidden = true; win.setTimeout(() => win.vfxDoctor?.refresh(), 0); },
      onCommand: (_e, win) => win.vfxDoctor?.open(),
    });
  },

  window(win, scope) {
    const doc = win.document;
    const list = h(doc, "html:ul", { class: "vfx-doctor-list" });
    const copy = h(doc, "html:button", { id: "vfx-doctor-copy", text: "Copy Report" });
    const recheck = h(doc, "html:button", { id: "vfx-doctor-recheck", text: "Re-check" });
    const panel = scope.node(h(doc, "panel", { id: "vfx-doctor-panel", type: "arrow", role: "dialog", "aria-label": "Mod problems" }, [
      h(doc, "html:div", { class: "vfx-doctor-body" }, [
        h(doc, "html:h1", { text: "Mod Doctor" }),
        list,
        h(doc, "html:div", { class: "vfx-doctor-actions" }, [recheck, copy]),
      ]),
    ]));
    doc.getElementById("mainPopupSet").append(panel);

    let problems = [];
    function refresh() {
      problems = collect();
      const btn = doc.getElementById("vfx-doctor");
      if (btn) {
        btn.hidden = !problems.length;
        btn.setAttribute("tooltiptext", problems.length ? `${problems.length} mod problem${problems.length > 1 ? "s" : ""}` : "No mod problems");
      }
      list.replaceChildren(...(problems.length ? problems : [{ mod: "All good", text: "no problems found" }]).map(p =>
        h(doc, "html:li", {}, [h(doc, "html:strong", { text: p.mod }), h(doc, "html:span", { text: p.text })])));
    }
    copy.addEventListener("click", () => {
      Cc["@mozilla.org/widget/clipboardhelper;1"].getService(Ci.nsIClipboardHelper).copyString(report(problems));
      copy.textContent = "Copied";
      win.setTimeout(() => { copy.textContent = "Copy Report"; }, 1500);
    });
    recheck.addEventListener("click", refresh);

    win.vfxDoctor = {
      refresh,
      open() {
        refresh();
        const anchor = doc.getElementById("vfx-doctor");
        if (anchor && !anchor.hidden && anchor.checkVisibility?.()) panel.openPopup(anchor, "bottomright topright");
        else panel.openPopup(doc.getElementById("nav-bar"), "after_end");
      },
    };
    scope.add(() => delete win.vfxDoctor);
    refresh();
  },
};
