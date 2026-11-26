"""Real-browser test harness for Halo DevTools.

Builds a throwaway Firefox profile from this repo, launches Firefox through
geckodriver, switches WebDriver into chrome context, opens DevTools panels and
takes screenshots / evaluates privileged JS against the live devtools DOM.

Stdlib only.  Usage:
    python -I test/harness.py [--preset halo,glass] [--skip-shared] [--geckodriver PATH]
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class WebDriver:
    def __init__(self, gecko: str, firefox: str, profile: Path, prefs: dict | None = None):
        self.port = free_port()
        self.proc = subprocess.Popen(
            [gecko, "--port", str(self.port), "--log", "error"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            env={**os.environ, "MOZ_REMOTE_ALLOW_SYSTEM_ACCESS": "1"},
        )
        self.base = f"http://127.0.0.1:{self.port}"
        for _ in range(100):
            try:
                urllib.request.urlopen(self.base + "/status", timeout=1)
                break
            except Exception:
                time.sleep(0.1)
        caps = {
            "capabilities": {
                "alwaysMatch": {
                    "browserName": "firefox",
                    "moz:firefoxOptions": {
                        "binary": firefox,
                        "args": ["-profile", str(profile), "-no-remote"],
                        "prefs": prefs or {},
                    },
                }
            }
        }
        self.sid = None
        try:
            self.sid = self._req("POST", "/session", caps)["sessionId"]
            self._setup()
        except Exception:
            self.quit()
            raise

    def _setup(self):
        self._req("POST", f"/session/{self.sid}/moz/context", {"context": "chrome"})
        self._req("POST", f"/session/{self.sid}/window/rect", {"x": 20, "y": 20, "width": 1500, "height": 950})

    def _req(self, method, path, body=None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.base + path, data=data, method=method,
                                     headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.loads(r.read())["value"]
        except urllib.error.HTTPError as e:
            raise RuntimeError(e.read().decode()) from None

    def js(self, script: str, *args, asynchronous: bool = False):
        ep = "execute/async" if asynchronous else "execute/sync"
        return self._req("POST", f"/session/{self.sid}/{ep}", {"script": script, "args": list(args)})

    def screenshot(self, path: Path):
        png = self._req("GET", f"/session/{self.sid}/screenshot")
        path.write_bytes(base64.b64decode(png))
        return path

    def quit(self):
        try:
            if self.sid:
                self._req("DELETE", f"/session/{self.sid}")
        except Exception:
            pass
        finally:
            self.proc.terminate()


def build_profile(dest: Path) -> Path:
    """Copy chrome/ + user.js into a fresh profile.

    Halo boots through the repo's shared loader (loader/config.js), which must be
    installed in the Firefox under test: it imports chrome/halo/boot.sys.mjs."""
    shutil.copytree(REPO / "chrome", dest / "chrome")
    shutil.copy(REPO / "user.js", dest / "user.js")
    return dest


OPEN_TOOL = """
const [tool, done] = [arguments[0], arguments[arguments.length - 1]];
(async () => {
  const { require } = ChromeUtils.importESModule("resource://devtools/shared/loader/Loader.sys.mjs");
  const { gDevTools } = require("devtools/client/framework/devtools");
  const win = Services.wm.getMostRecentWindow("navigator:browser");
  const tb = await gDevTools.showToolboxForTab(win.gBrowser.selectedTab, { toolId: tool, hostType: "bottom" });
  await new Promise(r => win.setTimeout(r, 1200));
  done(String(tb.currentToolId));
})().catch(e => done("ERR " + e + "\\n" + e.stack));
"""

LOAD_URL = """
const [url, done] = [arguments[0], arguments[arguments.length - 1]];
const win = Services.wm.getMostRecentWindow("navigator:browser");
const b = win.gBrowser.selectedBrowser;
win.gBrowser.loadURI(Services.io.newURI(url), { triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal() });
win.setTimeout(() => done(b.currentURI.spec), 2500);
"""

SPLIT_CONSOLE = """
const [open, done] = [arguments[0], arguments[arguments.length - 1]];
(async () => {
  const { require } = ChromeUtils.importESModule("resource://devtools/shared/loader/Loader.sys.mjs");
  const { gDevTools } = require("devtools/client/framework/devtools");
  const win = Services.wm.getMostRecentWindow("navigator:browser");
  const tb = gDevTools.getToolboxForTab(win.gBrowser.selectedTab);
  await (open ? tb.openSplitConsole() : tb.closeSplitConsole());
  await new Promise(r => win.setTimeout(r, 900));
  done("ok");
})().catch(e => done("ERR " + e));
"""

SET_PREF = """
const [name, value] = arguments;
if (typeof value === "boolean") Services.prefs.setBoolPref(name, value);
else if (typeof value === "number") Services.prefs.setIntPref(name, value);
else Services.prefs.setStringPref(name, value);
"""

# Run a function body inside a devtools document (toolbox or panel iframe).
IN_DOC = """
const [match] = arguments;
const win = Services.wm.getMostRecentWindow("navigator:browser");
const docs = [];
(function walk(d) {
  docs.push(d);
  for (const f of d.querySelectorAll("iframe, browser")) {
    try { if (f.contentDocument) walk(f.contentDocument); } catch (e) {}
  }
})(win.document);
const doc = docs.find(d => d.documentURI.includes(match));
if (!doc) return "NO DOC " + match + " :: " + docs.map(d => d.documentURI).join(" | ");
const win2 = doc.defaultView;
return ((doc, win) => { /*BODY*/ })(doc, win2);
"""


def in_doc(wd, match, body):
    """Evaluate `body` (JS using `doc`/`win`) inside the first devtools document whose URI contains `match`."""
    return wd.js(IN_DOC.replace("/*BODY*/", body), match)


TEST_PREFS = {
    "devtools.theme": "dark",
    "devtools.toolbox.footer.height": 560,
    "devtools.everOpened": True,
}

TOOLS = ("webconsole", "inspector", "jsdebugger", "netmonitor", "styleeditor")

# Per-preset expectations. "modes" = the devtools.theme values the preset is
# designed for (dark-only presets force dark even when DevTools is light).
# "checks" = (label, doc-match, JS body, expected substring of the result).
PRESET_SPECS = {
    "halo": {
        "modes": ("dark", "light"),
        "ui_font": "Halo Geist",
        "mono_font": "Halo Geist Mono",
        "checks": [
            ("tab strip uses Halo graphite", "toolbox",
             "return win.getComputedStyle(doc.querySelector('.devtools-tabbar')).backgroundColor", "rgb(8, 9, 12)"),
            ("error count is a red pill", "toolbox",
             "const e = doc.querySelector('.toolbox-error'); return e ? win.getComputedStyle(e).borderTopLeftRadius : 'no badge'", "999px"),
        ],
    },
    "glass": {
        "modes": ("dark",),
        "ui_font": "Halo Manrope",
        "split_gap": 8,
        "mono_font": "Halo Fira Code",
        "checks": [
            ("aurora painted behind the toolbox", "toolbox",
             "return win.getComputedStyle(doc.querySelector('#toolbox-container')).backgroundImage", "radial-gradient"),
            ("panes are rounded floating frames", "toolbox",
             "const f = doc.querySelector('#toolbox-panel-webconsole[expanded] iframe, .toolbox-panel[selected] iframe'); return f ? win.getComputedStyle(f).borderTopLeftRadius : 'no iframe'", "14px"),
            ("panes sit inside 8px gutters", "toolbox",
             "const p = doc.querySelector('#toolbox-panel-webconsole[expanded], .toolbox-panel[selected]').getBoundingClientRect(); return String(Math.round(p.left)) + ',' + String(Math.round(doc.documentElement.clientWidth - p.right))", "8,8"),
            ("tab capsule hugs its tabs", "toolbox",
             "const t = doc.querySelector('.toolbox-tabs').getBoundingClientRect(), w = doc.querySelector('.toolbox-tabs-wrapper').getBoundingClientRect(); return t.width < w.width - 20 ? 'hugs' : t.width + ' vs ' + w.width", "hugs"),
        ],
    },
    "ember": {
        "modes": ("dark",),
        "ui_font": "Halo Instrument Sans",
        "mono_font": "Halo Martian Mono",
        "checks": [
            ("editor tabs: square indicator with copper-gold top line", "toolbox",
             "const i = doc.querySelector('.halo-tab-indicator'); if (!i) return 'none'; const a = win.getComputedStyle(i, '::after'); return win.getComputedStyle(i).borderTopLeftRadius + ' ' + a.top + ' ' + a.backgroundImage.slice(0, 15)", "0px 0px linear-gradient"),
            ("warm tab strip", "toolbox",
             "return win.getComputedStyle(doc.querySelector('.devtools-tabbar')).backgroundColor", "rgb(16, 13, 11)"),
            ("breadcrumbs styled as status bar", "inspector/index",
             "const b = doc.querySelector('#inspector-breadcrumbs-toolbar'); return b ? win.getComputedStyle(b).backgroundColor : 'none'", "rgb(16, 13, 11)"),
            ("rules are a flat list, not cards", "inspector/index",
             "const r = doc.querySelector('.ruleview-rule'); return r ? win.getComputedStyle(r).borderTopLeftRadius + ' ' + win.getComputedStyle(r).marginLeft : 'none'", "0px 0px"),
            ("markup indent guides", "markup",
             "const c = doc.querySelector('#root-wrapper .children'); return c ? win.getComputedStyle(c).borderLeftWidth : 'none'", "1px"),
        ],
    },
    "terminal": {
        "modes": ("dark",),
        "ui_font": "Halo JetBrains Mono",
        "mono_font": "Halo JetBrains Mono",
        "checks": [
            ("[ bracket ] tab labels", "toolbox",
             "const l = doc.querySelector('.devtools-tab-label'); return win.getComputedStyle(l, '::before').content + win.getComputedStyle(l, '::after').content", '"[ "" ]"'),
            ("selected tab is an inverted phosphor block", "toolbox",
             "return win.getComputedStyle(doc.querySelector('.halo-tab-indicator')).backgroundColor + ' / ' + win.getComputedStyle(doc.querySelector('.devtools-tab.selected')).color", "rgb(108, 255, 160) / rgb(5, 8, 6)"),
            ("scanline overlay present and click-through", "webconsole",
             "const a = win.getComputedStyle(doc.documentElement, '::after'); return a.position + ' ' + a.pointerEvents + ' ' + a.backgroundImage.slice(0, 25)", "fixed none repeating-linear-gradient"),
            ("square corners", "toolbox",
             "return win.getComputedStyle(doc.querySelector('.devtools-tab')).borderTopLeftRadius", "0px"),
        ],
        "extra": "terminal",
    },
    "daylight": {
        "modes": ("light", "dark"),
        "ui_font": "Halo Figtree",
        "mono_font": "Halo DM Mono",
        "split_gap": 8,
        "checks": [
            ("light canvas behind floating panes", "toolbox",
             "return win.getComputedStyle(doc.querySelector('#toolbox-container')).backgroundColor", "rgb(238, 241, 246)"),
            ("cobalt pill for the selected tab", "toolbox",
             "const i = doc.querySelector('.halo-tab-indicator'); return win.getComputedStyle(i).borderTopLeftRadius + ' ' + win.getComputedStyle(i).backgroundColor", "999px rgb(47, 91, 255)"),
            ("panes sit inside 8px gutters", "toolbox",
             "const p = doc.querySelector('#toolbox-panel-webconsole[expanded], .toolbox-panel[selected]').getBoundingClientRect(); return String(Math.round(p.left)) + ',' + String(Math.round(doc.documentElement.clientWidth - p.right))", "8,8"),
            ("white panes", "webconsole",
             "return win.getComputedStyle(doc.documentElement).getPropertyValue('--theme-body-background').trim()", "light-dark(#ffffff, #161a22)"),
        ],
        "extra": "daylight",
    },
}

MEASURE_FONTS = r"""
    const m = f => {
      const s = doc.createElement('span');
      s.textContent = 'Wwmmiill Inspector 0123';
      s.style.cssText = 'position:fixed;font:20px ' + f;
      doc.documentElement.appendChild(s);
      const w = s.getBoundingClientRect().width;
      s.remove();
      return w;
    };
    return [m('serif'), m('"%UI%", serif'), m('"%MONO%", serif')];"""

INDICATOR_CHECK = r"""
    const i = doc.querySelector('.halo-tab-indicator');
    const s = doc.querySelector('.devtools-tab.selected');
    if (!i || !s) return 'missing';
    const a = i.getBoundingClientRect(), b = s.getBoundingClientRect();
    return Math.abs(a.left - b.left) < 3 && Math.abs(a.width - b.width) < 3 ? 'ok' : `${a.left},${a.width} vs ${b.left},${b.width}`;"""

COPY_CHECK = r"""
    const msg = doc.querySelector('.webconsole-output .message.error');
    if (!msg) return 'no message';
    msg.querySelector('.message-body').dispatchEvent(new win.PointerEvent('pointerover', {bubbles: true}));
    const btn = doc.querySelector('.halo-copy-btn');
    if (!btn || !btn.hasAttribute('halo-visible')) return 'button not shown';
    btn.click();
    return btn.textContent;"""

READ_CLIPBOARD = r"""
    const t = Cc['@mozilla.org/widget/transferable;1'].createInstance(Ci.nsITransferable);
    t.init(null); t.addDataFlavor('text/plain');
    Services.clipboard.getData(t, Ci.nsIClipboard.kGlobalClipboard);
    const o = {}; t.getTransferData('text/plain', o);
    return o.value.QueryInterface(Ci.nsISupportsString).data;"""

# Async body with the selected tab's toolbox: tb, bwin, sleep(), cdoc (console
# document), palette(query, promptValue?) and arg (the first script argument).
TB = r"""
const done = arguments[arguments.length - 1];
const arg = arguments[0];
(async () => {
  const { require } = ChromeUtils.importESModule("resource://devtools/shared/loader/Loader.sys.mjs");
  const { gDevTools } = require("devtools/client/framework/devtools");
  const bwin = Services.wm.getMostRecentWindow("navigator:browser");
  const tb = gDevTools.getToolboxForTab(bwin.gBrowser.selectedTab);
  const sleep = ms => new Promise(r => bwin.setTimeout(r, ms));
  const cdoc = tb.doc.getElementById("toolbox-panel-iframe-webconsole")?.contentDocument;
  const store = name => IOUtils.readJSON(PathUtils.join(PathUtils.profileDir, "halo", name));
  const eval_ = async code => (await tb.commands.scriptCommand.execute(code)).result;
  const ctrlShiftP = w => w.dispatchEvent(new w.KeyboardEvent("keydown", { code: "KeyP", key: "P", ctrlKey: true, shiftKey: true, bubbles: true }));
  const palette = async (query, promptValue) => {
    ctrlShiftP(tb.win);
    await sleep(500);
    const input = tb.doc.querySelector(".halo-palette-input");
    if (!input) return "no palette";
    input.value = query;
    input.dispatchEvent(new tb.win.Event("input"));
    const label = tb.doc.querySelector(".halo-palette-item[aria-selected]")?.textContent;
    const enter = () => input.dispatchEvent(new tb.win.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    enter();
    if (promptValue != null) { input.value = promptValue; enter(); }
    await sleep(700);
    return label;
  };
  /*BODY*/
})().then(done, e => done("ERR " + e + "\n" + e.stack));
"""


def tb_js(wd, body, arg=None):
    return wd.js(TB.replace("/*BODY*/", body), arg, asynchronous=True)


LIVE_CHECK = r"""
const bar = cdoc.querySelector(".halo-live");
if (!bar) return "no bar";
if (!bar.nextElementSibling?.classList.contains("jsterm-input-container")) return "misplaced";
bar.querySelector(".halo-live-add").click();
const row = bar.querySelector(".halo-live-row:last-child");
const input = row.querySelector(".halo-live-expr");
input.value = "document.title.length + 1";
if (cdoc.activeElement === input) input.blur(); else input.dispatchEvent(new cdoc.defaultView.Event("blur"));
await sleep(1000);
const out = row.querySelector(".halo-live-value").textContent;
const saved = await store("live-expressions.json");
row.querySelector(".halo-live-del").click();
await sleep(300);
const after = await store("live-expressions.json");
return [out, JSON.stringify(saved), JSON.stringify(after)].join("|");
"""

SNIPPETS_CHECK = r"""
const btn = cdoc.querySelector(".webconsole-filterbar-primary .halo-snip-btn");
if (!btn) return "no button";
btn.click();
await sleep(400);
const names = [...cdoc.querySelectorAll(".halo-pop .halo-pop-name")];
names.find(b => b.textContent === "Toggle designMode").click();
await sleep(1500);
const mode = await eval_("document.designMode");
await eval_("document.designMode = 'off'");
btn.click();
await sleep(400);
const byText = t => [...cdoc.querySelectorAll(".halo-pop .halo-pop-btn")].find(b => b.textContent === t);
byText("New snippet").click();
cdoc.querySelector(".halo-pop-input").value = "Halo test";
cdoc.querySelector(".halo-pop-code").value = "40 + 2";
byText("Save").click();
await sleep(400);
const saved = await store("snippets.json");
btn.click();
return [names.length, mode, saved.length, saved.at(-1).name].join("|");
"""

# Select `arg` (a selector, or "shadow" for the first <p> in #shadow-host's
# shadow root), open the markup context menu and run one of its menuitems.
INSPECTOR_COPY = r"""
const [what, itemId] = arg;
await tb.selectTool("inspector");
const inspector = tb.getPanel("inspector");
const walker = inspector.walker;
let node;
if (what === "shadow") {
  const host = await walker.querySelector(walker.rootNode, "#shadow-host");
  const shadow = (await walker.children(host)).nodes.find(n => n.isShadowRoot);
  node = (await walker.children(shadow)).nodes.filter(n => n.nodeType === 1)[1];
} else {
  node = await walker.querySelector(walker.rootNode, what);
}
await inspector.selection.setNodeFront(node, { reason: "test" });
await sleep(500);
inspector.markup.contextMenu.openMenu({ screenX: 200, screenY: 200, target: inspector.markup.doc.body });
await sleep(500);
const item = tb.topDoc.getElementById(itemId);
const label = item?.getAttribute("label");
item?.doCommand();
tb.topDoc.getElementById("markup-context-menu")?.hidePopup();
await sleep(800);
return label || "no menuitem";
"""

PALETTE_CHECK = r"""
ctrlShiftP(cdoc.defaultView); // from inside a panel document
await sleep(500);
const opened = !!tb.doc.querySelector(".halo-palette");
const count = tb.doc.querySelectorAll(".halo-palette-item").length;
tb.doc.querySelector(".halo-palette-input").dispatchEvent(new tb.win.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
await sleep(200);
const closed = !tb.doc.querySelector(".halo-palette");
const label = await palette("disable http cache");
const cache = Services.prefs.getBoolPref("devtools.cache.disabled");
Services.prefs.setBoolPref("devtools.cache.disabled", false);
await palette("emulate dark");
const dark = tb.commands.targetConfigurationCommand.configuration.colorSchemeSimulation;
const mq = await eval_("matchMedia('(prefers-color-scheme: dark)').matches");
await palette("stop emulating");
const none = tb.commands.targetConfigurationCommand.configuration.colorSchemeSimulation;
return [opened, count, closed, label, cache, dark, mq, none ?? "null"].join("|");
"""

CSS_OVERVIEW_CHECK = r"""
const label = await palette("css overview");
await sleep(1500);
const text = cdoc.querySelector(".webconsole-output")?.textContent || "";
return label + "|" + ["CSS overview", "Text colours", "Media queries", "max-width: 700px"].map(t => text.includes(t)).join(",");
"""

GEO_CHECK = r"""
const url = "geo.provider.network.url";
const before = Services.prefs.getStringPref(url, "");
await palette("geolocation override", "48.8584, 2.2945");
const set = Services.prefs.getStringPref(url, "").includes("48.8584");
const principal = bwin.gBrowser.selectedBrowser.contentPrincipal;
Services.perms.addFromPrincipal(principal, "geo", Services.perms.ALLOW_ACTION);
await eval_("window.__geo = ''; navigator.geolocation.getCurrentPosition(p => window.__geo = p.coords.latitude + ',' + p.coords.longitude, e => window.__geo = 'ERR ' + e.message)");
let geo = "";
for (let i = 0; i < 30 && !geo; i++) { await sleep(300); geo = await eval_("window.__geo"); }
await palette("stop overriding");
const restored = Services.prefs.getStringPref(url, "") === before && !Services.prefs.prefHasUserValue("halo.devtools.geo.saved");
return [set, geo, restored].join("|");
"""

TIMESTAMPS_CHECK = r"""
// The console reads devtools.webconsole.timestampMessages once; flip its own UI state too.
tb.getPanel("webconsole").hud.ui.wrapper.getStore().dispatch({ type: "TIMESTAMPS_TOGGLE", visible: true });
await sleep(2500);
const spans = [...cdoc.querySelectorAll(".message .timestamp")];
const rel = spans.map(s => s.getAttribute("halo-rel")).filter(Boolean);
return spans.length + "|" + (rel[0] || "none") + "|" + cdoc.defaultView.getComputedStyle(spans[0] || cdoc.body, "::before").content;
"""

POPUP_CHECK = r"""
const tab = bwin.gBrowser.selectedTab;
await eval_("window.open(location.href, '_blank')");
let n = 1;
for (let i = 0; i < 30 && n < 2; i++) { await sleep(300); n = gDevTools.getToolboxes().length; }
for (const t of [...bwin.gBrowser.tabs]) if (t !== tab) bwin.gBrowser.removeTab(t);
bwin.gBrowser.selectedTab = tab;
await sleep(800);
return n;
"""

RIPPLE_CHECK = r"""
    const t = doc.querySelector('.devtools-tab:not(.selected)');
    const r = t.getBoundingClientRect();
    t.dispatchEvent(new win.PointerEvent('pointerdown', {bubbles: true, button: 0, clientX: r.left + 10, clientY: r.top + 10}));
    return !!doc.querySelector('.halo-ripple-host .halo-ripple');"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(REPO / "test" / "screenshots"))
    ap.add_argument("--geckodriver", default=shutil.which("geckodriver.exe")
                    or str(Path(tempfile.gettempdir()) / "geckodriver-0.37.1.exe"))
    ap.add_argument("--firefox", default=r"C:\Program Files\Mozilla Firefox\firefox.exe")
    ap.add_argument("--preset", default=",".join(PRESET_SPECS),
                    help="comma-separated presets to test (default: all implemented)")
    ap.add_argument("--skip-shared", action="store_true", help="only run the per-preset checks")
    ap.add_argument("--keep", action="store_true", help="leave the browser open")
    ns = ap.parse_args()
    out = Path(ns.out)
    presets = [p for p in ns.preset.split(",") if p]

    tmp = Path(tempfile.mkdtemp(prefix="halo-profile-"))
    build_profile(tmp)
    page = (REPO / "test" / "fixture.html").as_uri()
    wd = WebDriver(ns.geckodriver, ns.firefox, tmp, TEST_PREFS)
    failures = []

    def check(name, cond, detail=""):
        print(("PASS " if cond else "FAIL ") + name + (f"  [{detail}]" if detail else ""))
        if not cond:
            failures.append(name)

    def css_var(match, name):
        return str(in_doc(wd, match, f"return win.getComputedStyle(doc.documentElement).getPropertyValue('{name}').trim()"))

    def hotkey(code):
        in_doc(wd, "toolbox", f"win.dispatchEvent(new win.KeyboardEvent('keydown', {{code: '{code}', ctrlKey: true, altKey: true, shiftKey: true, bubbles: true}}));")

    try:
        wd.js(LOAD_URL, page, asynchronous=True)
        loaded = wd.js("return typeof ChromeUtils.importESModule('chrome://halo/content/js/halo.sys.mjs').Halo")
        check("JS module booted at startup", loaded == "object", loaded)

        # ------------------------------------------------ per-preset pass
        for preset in presets:
            spec = PRESET_SPECS[preset]
            pdir = out / preset
            pdir.mkdir(parents=True, exist_ok=True)
            wd.js(SET_PREF, "halo.devtools.preset", preset)
            print(f"\n== preset: {preset}")
            for theme in ("dark", "light"):
                wd.js(SET_PREF, "devtools.theme", theme)
                for tool in TOOLS:
                    r = wd.js(OPEN_TOOL, tool, asynchronous=True)
                    check(f"[{preset}] open {tool} ({theme})", not str(r).startswith("ERR"), r)
                    if tool == "netmonitor":
                        wd.js("Services.wm.getMostRecentWindow('navigator:browser').gBrowser.selectedBrowser.reload()")
                        time.sleep(2.5)
                    wd.screenshot(pdir / f"{theme}-{tool}.png")
                if theme not in spec["modes"]:
                    scheme = in_doc(wd, "toolbox", "return win.getComputedStyle(doc.documentElement).colorScheme")
                    check(f"[{preset}] forces its own scheme under devtools.theme={theme}",
                          spec["modes"][0] in str(scheme), scheme)

            wd.js(SET_PREF, "devtools.theme", spec["modes"][0])
            wd.js(OPEN_TOOL, "webconsole", asynchronous=True)
            marker = css_var("toolbox", "--halo-preset")
            check(f"[{preset}] preset stylesheet active", marker == preset, marker)
            font = in_doc(wd, "toolbox", "return win.getComputedStyle(doc.querySelector('.devtools-tab')).fontFamily")
            check(f"[{preset}] UI font", spec["ui_font"] in str(font), font)
            mono = in_doc(wd, "webconsole", "return win.getComputedStyle(doc.querySelector('.message-body, .jsterm-input-container') || doc.body).fontFamily")
            check(f"[{preset}] code font", spec["mono_font"] in str(mono), mono)
            widths = in_doc(wd, "toolbox", MEASURE_FONTS.replace("%UI%", spec["ui_font"]).replace("%MONO%", spec["mono_font"]))
            check(f"[{preset}] font files render",
                  isinstance(widths, list) and widths[0] not in widths[1:], widths)  # each font renders != the serif fallback
            for label, match, body, expect in spec["checks"]:
                # inspector-side checks need the inspector to be the selected tool
                tool = "inspector" if match in ("inspector/index", "markup") else "webconsole"
                wd.js(OPEN_TOOL, tool, asynchronous=True)
                got = in_doc(wd, match, body)
                check(f"[{preset}] {label}", expect in str(got), got)
            if spec.get("extra") == "daylight":
                wd.js(SET_PREF, "devtools.theme", "dark")
                wd.js(OPEN_TOOL, "webconsole", asynchronous=True)
                canvas = in_doc(wd, "toolbox", "return win.getComputedStyle(doc.querySelector('#toolbox-container')).backgroundColor")
                check("[daylight] dark variant canvas", canvas == "rgb(13, 16, 22)", canvas)
                pill = in_doc(wd, "toolbox", "return win.getComputedStyle(doc.querySelector('.halo-tab-indicator')).backgroundColor + ' / ' + win.getComputedStyle(doc.querySelector('.devtools-tab.selected')).color")
                check("[daylight] dark variant: periwinkle pill, dark label", pill == "rgb(123, 151, 255) / rgb(11, 18, 48)", pill)
                wd.js(SET_PREF, "devtools.theme", "light")
                wd.js(OPEN_TOOL, "webconsole", asynchronous=True)
            if spec.get("extra") == "terminal":
                wd.js(OPEN_TOOL, "webconsole", asynchronous=True)
                wd.js(SET_PREF, "halo.devtools.terminal.scanlines", False)
                time.sleep(0.3)
                off = in_doc(wd, "webconsole", "return win.getComputedStyle(doc.documentElement, '::after').content")
                check("[terminal] scanlines pref turns the overlay off", off in ("none", "normal"), off)
                wd.js(SET_PREF, "halo.devtools.terminal.scanlines", True)
                wd.js(SET_PREF, "halo.devtools.accent", "amber")
                time.sleep(0.3)
                tint = in_doc(wd, "webconsole", "return win.getComputedStyle(doc.querySelector('.message:not(.warn):not(.error) .message-body')).color")
                check("[terminal] accent re-tints the phosphor text", "108, 255, 160" not in str(tint), tint)
                wd.screenshot(pdir / "amber-phosphor.png")
                wd.js(SET_PREF, "halo.devtools.accent", "")
            wd.js(SET_PREF, "halo.devtools.accent", "#22c55e")
            time.sleep(0.3)
            wd.screenshot(pdir / "accent-override.png")
            acc = css_var("webconsole", "--halo-accent")
            check(f"[{preset}] accent override applies", "22c55e" in acc.lower(), acc)
            wd.js(SET_PREF, "halo.devtools.accent", "")
            time.sleep(0.3)
            inline = in_doc(wd, "webconsole", "return doc.documentElement.style.getPropertyValue('--halo-accent')")
            check(f"[{preset}] empty accent falls back to the preset's own", inline == "", inline)

            # Compact density must still fit the preset's tab strip
            wd.js(SET_PREF, "halo.devtools.compact", True)
            time.sleep(0.4)
            fit = in_doc(wd, "toolbox", "const b = doc.querySelector('.devtools-tabbar').getBoundingClientRect(), t = doc.querySelector('.devtools-tab.selected').getBoundingClientRect(), c = doc.querySelector('.toolbox-tabs').getBoundingClientRect(); return (t.top >= b.top && t.bottom <= b.bottom && t.top >= c.top - 0.5 && t.bottom <= c.bottom + 0.5) ? 'fits ' + Math.round(b.height) : `strip ${b.top}-${b.bottom} capsule ${c.top}-${c.bottom} tab ${t.top}-${t.bottom}`")
            check(f"[{preset}] compact: tabs fit the strip", str(fit).startswith("fits"), fit)
            wd.screenshot(pdir / "compact.png")
            wd.js(SET_PREF, "halo.devtools.compact", False)

            # Inspector + split console (Esc) — a layout the per-tool pass never hits
            wd.js(OPEN_TOOL, "inspector", asynchronous=True)
            wd.js(SPLIT_CONSOLE, True, asynchronous=True)
            wd.screenshot(pdir / "split-console.png")
            gap = in_doc(wd, "toolbox", "const d = doc.querySelector('#toolbox-deck').getBoundingClientRect(), c = doc.querySelector('#toolbox-panel-webconsole').getBoundingClientRect(); return Math.round(c.top - d.bottom)")
            want = spec.get("split_gap")
            check(f"[{preset}] split console layout", isinstance(gap, (int, float)) and (want is None or gap == want), gap)
            wd.js(SPLIT_CONSOLE, False, asynchronous=True)

        if ns.skip_shared:
            raise SystemExit

        # ------------------------------------------------ shared behaviour
        print("\n== shared behaviour")
        out.mkdir(parents=True, exist_ok=True)
        wd.js(SET_PREF, "halo.devtools.preset", presets[0])
        wd.js(SET_PREF, "devtools.theme", "dark")
        wd.js(OPEN_TOOL, "webconsole", asynchronous=True)

        # live preset switching, and an unknown name falling back to the base tokens
        if len(PRESET_SPECS) > 1:
            other = next(p for p in PRESET_SPECS if p != presets[0])
            wd.js(SET_PREF, "halo.devtools.preset", other)
            time.sleep(0.4)
            got = css_var("toolbox", "--halo-preset")
            check("preset switches live", got == other, got)
        wd.js(SET_PREF, "halo.devtools.preset", "no-such-preset")
        time.sleep(0.4)
        bg = css_var("toolbox", "--halo-bg-1")
        mk = css_var("toolbox", "--halo-preset")
        check("unknown preset falls back to base tokens", mk == "" and "#0f1116" in bg, f"{mk!r} {bg}")
        wd.js(SET_PREF, "halo.devtools.preset", presets[0])
        time.sleep(0.4)

        ind = in_doc(wd, "toolbox", INDICATOR_CHECK)
        check("tab indicator tracks selected tab", ind == "ok", ind)

        # master switch: everything off -> stock look
        bg_on = css_var("toolbox", "--theme-body-background")
        wd.js(SET_PREF, "halo.devtools.enabled", False)
        time.sleep(0.6)
        bg_off = css_var("toolbox", "--theme-body-background")
        ind_off = in_doc(wd, "toolbox", "return !!doc.querySelector('.halo-tab-indicator')")
        check("master pref disables CSS live", bg_on != bg_off, f"{bg_on} -> {bg_off}")
        check("master pref removes JS mods live", ind_off is False)
        wd.screenshot(out / "disabled.png")
        wd.js(SET_PREF, "halo.devtools.enabled", True)
        time.sleep(0.6)

        # individual module toggle
        wd.js(SET_PREF, "halo.devtools.font", False)
        time.sleep(0.4)
        font_off = in_doc(wd, "toolbox", "return win.getComputedStyle(doc.querySelector('.devtools-tab')).fontFamily")
        check("font pref toggles live", "Halo " not in str(font_off), font_off)
        wd.js(SET_PREF, "halo.devtools.font", True)

        wd.js(SET_PREF, "halo.devtools.code-font-size", 14)
        time.sleep(0.4)
        cfs = css_var("webconsole", "--theme-code-font-size")
        check("code-font-size pref applies live", "14" in cfs, cfs)
        toast = in_doc(wd, "toolbox", "return doc.querySelector('.halo-toast')?.textContent || ''")
        check("pref change shows toast", "font" in toast.lower(), toast)
        wd.js(SET_PREF, "halo.devtools.code-font-size", 12)

        wd.js(SET_PREF, "halo.devtools.compact", True)
        time.sleep(0.4)
        wd.screenshot(out / "compact.png")
        h = in_doc(wd, "toolbox", "return doc.querySelector('.devtools-tabbar').getBoundingClientRect().height")
        check("compact mode shrinks tab bar", float(h) <= 30, h)
        wd.js(SET_PREF, "halo.devtools.compact", False)

        # --- JS mod interactions ------------------------------------------
        wd.js(OPEN_TOOL, "webconsole", asynchronous=True)
        copy = in_doc(wd, "webconsole", COPY_CHECK)
        check("console copy button appears and copies", copy == "Copied", copy)
        clip = wd.js(READ_CLIPBOARD)
        check("clipboard holds the message text", "TypeError" in str(clip), str(clip)[:60])
        ripple = in_doc(wd, "toolbox", RIPPLE_CHECK)
        check("ripple spawns on pointerdown", ripple is True, ripple)

        before = wd.js("return Services.prefs.getBoolPref('halo.devtools.compact')")
        hotkey("KeyD")
        after = wd.js("return Services.prefs.getBoolPref('halo.devtools.compact')")
        check("hotkey Ctrl+Alt+Shift+D toggles compact", before != after, f"{before} -> {after}")
        wd.js(SET_PREF, "halo.devtools.compact", False)

        order = list(PRESET_SPECS)
        hotkey("KeyP")
        cycled = wd.js("return Services.prefs.getStringPref('halo.devtools.preset')")
        expected = order[(order.index(presets[0]) + 1) % len(order)]
        check("hotkey Ctrl+Alt+Shift+P cycles presets", cycled == expected, cycled)
        wd.js(SET_PREF, "halo.devtools.preset", presets[0])

        # --- DevTools tools (live expressions, snippets, copy items, palette, extras)
        wd.js(OPEN_TOOL, "webconsole", asynchronous=True)
        live = tb_js(wd, LIVE_CHECK)
        check("live expression evaluates, saves and removes", live == '13|["document.title.length + 1"]|[]', live)
        snip = tb_js(wd, SNIPPETS_CHECK)
        check("snippets: built-in pack runs, new snippet saves", snip == "6|on|7|Halo test", snip)

        r = tb_js(wd, INSPECTOR_COPY, ["shadow", "halo-copy-jspath"])
        clip = wd.js(READ_CLIPBOARD)
        check("inspector Copy JS Path (shadow root hop)",
              clip == 'document.querySelector("#shadow-host").shadowRoot.querySelector("p:nth-of-type(2)")', f"{r} -> {clip}")
        r = tb_js(wd, INSPECTOR_COPY, [".card.is-active", "halo-copy-styles"])
        clip = str(wd.js(READ_CLIPBOARD))
        check("inspector Copy Styles", clip.startswith("article.card.is-active {") and "outline: 2px solid var(--brand);" in clip
              and "border-radius: 12px;" in clip, f"{r} -> {clip[:200]!r}")

        wd.js(OPEN_TOOL, "webconsole", asynchronous=True)
        pal = tb_js(wd, PALETTE_CHECK)
        parts = str(pal).split("|")
        check("command palette: opens from a panel, closes, runs toggles",
              len(parts) == 8 and parts[0] == "true" and int(parts[1]) >= 15 and parts[2:] == ["true", "Disable HTTP cache", "true", "dark", "true", "null"], pal)
        css = tb_js(wd, CSS_OVERVIEW_CHECK)
        check("palette: CSS overview prints to the console", str(css).endswith("true,true,true,true"), css)
        geo = tb_js(wd, GEO_CHECK)
        check("palette: geolocation override applies and restores", geo == "true|48.8584,2.2945|true", geo)

        wd.js(SET_PREF, "devtools.webconsole.timestampMessages", True)
        wd.js(SET_PREF, "halo.devtools.js.relative-timestamps", True)
        wd.js("Services.wm.getMostRecentWindow('navigator:browser').gBrowser.selectedBrowser.reload()")
        ts = str(tb_js(wd, TIMESTAMPS_CHECK))
        check("relative console timestamps", ts.split("|")[1].startswith("+") and '"+' in ts, ts)
        wd.js(SET_PREF, "halo.devtools.js.relative-timestamps", False)
        wd.js(SET_PREF, "devtools.webconsole.timestampMessages", False)

        wd.js(SET_PREF, "dom.disable_open_during_load", False)
        wd.js(SET_PREF, "halo.devtools.js.auto-open-popups", True)
        n = tb_js(wd, POPUP_CHECK)
        check("auto-open DevTools for a popup", n == 2, n)
        wd.js(SET_PREF, "halo.devtools.js.auto-open-popups", False)

        for p, sel, doc in (("js.live-expressions", ".halo-live", "webconsole"), ("js.snippets", ".halo-snip-btn", "webconsole")):
            wd.js(SET_PREF, "halo.devtools." + p, False)
            time.sleep(0.3)
            gone = in_doc(wd, doc, f"return !doc.querySelector('{sel}')")
            wd.js(SET_PREF, "halo.devtools." + p, True)
            check(f"{p}=false removes it live", gone is True, gone)
        wd.js(SET_PREF, "halo.devtools.js.command-palette", False)
        off = tb_js(wd, "ctrlShiftP(tb.win); await sleep(400); return !tb.doc.querySelector('.halo-palette');")
        wd.js(SET_PREF, "halo.devtools.js.command-palette", True)
        check("js.command-palette=false disables Ctrl+Shift+P", off is True, off)
        wd.screenshot(out / "tools.png")

        # JS master off: CSS stays, injected UI goes
        wd.js(SET_PREF, "halo.devtools.js.enabled", False)
        time.sleep(0.4)
        state = in_doc(wd, "toolbox", "return [!!doc.querySelector('.halo-tab-indicator'), doc.documentElement.style.getPropertyValue('--halo-code-font-size'), win.getComputedStyle(doc.querySelector('.devtools-tab')).fontFamily].join('|')")
        check("js.enabled=false removes JS UI but keeps CSS", str(state).startswith("false||") and "Halo " in str(state), state)
        wd.screenshot(out / "css-only.png")
        wd.js(SET_PREF, "halo.devtools.js.enabled", True)
    except SystemExit:
        pass
    finally:
        try:
            errs = wd.js("return ChromeUtils.importESModule('chrome://halo/content/js/halo.sys.mjs').Halo.errors.join('\\n')")
            check("no Halo runtime errors", not errs, errs)
        except Exception as e:
            check("no Halo runtime errors", False, e)
        if not ns.keep:
            wd.quit()
            shutil.rmtree(tmp, ignore_errors=True)

    print(f"\n{len(failures)} failure(s). Screenshots in {out}")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
