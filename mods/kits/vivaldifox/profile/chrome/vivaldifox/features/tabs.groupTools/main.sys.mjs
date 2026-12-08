/* MPL-2.0. Tab group tools (ported from the Vivaldi mod stack-tools; Vivaldi
 * stacks are Firefox's native tab groups here):
 *  - "Open All in Tab Group" on a bookmark folder's context menu
 *  - pasting two or more links into the address bar offers to open them as a group
 *  - with Workspaces on: "Move to Group in Workspace" lists the groups of every
 *    workspace (Firefox's own "Move tab to group" only sees the shown ones)
 * Link parsing is a pure function with a self-check, ported from StackTools.js.
 */
import { h, addToPopup, onPopupShowing, contextTab } from "../../core/ui.sys.mjs";
import { Fx } from "../../core/fx.sys.mjs";

const ASK_ABOVE = 25; // opening more tabs than this asks first
// A bare line like "README.md" looks like a domain; it counts only with a path,
// "www." or one of these TLDs. shortcut: misses rarer TLDs on bare lines; add them here if that bites.
const BARE_TLDS = /\.(com|org|net|io|dev|app|co|ai|edu|gov|me|info|uk|de|fr|ca|au|in|jp|nl|eu|tv|gg|so|xyz)$/i;

/** http(s) URLs in pasted text: full URLs anywhere, markdown links, bare domains on their own line. */
export function extractUrls(text) {
  const out = [];
  const add = u => {
    u = u.replace(/[.,;:!?'"’”>\]]+$/, "");
    if (u.endsWith(")") && !u.includes("(")) u = u.slice(0, -1);
    try {
      const url = new URL(/^[a-z][\w+.-]*:\/\//i.test(u) ? u : "https://" + u);
      if (/^https?:$/.test(url.protocol) && !out.includes(url.href)) out.push(url.href);
    } catch {}
  };
  for (const m of text.matchAll(/\bhttps?:\/\/[^\s<>"'`]+/gi)) add(m[0]);
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim().replace(/^([-*•]|\d+[.)])\s+/, "");
    const m = t.match(/^(?!https?:)((?:[a-z0-9-]+\.)+[a-z]{2,24})(:\d+)?(\/\S*)?$/i);
    if (m && (m[3] || /^www\./i.test(m[1]) || BARE_TLDS.test(m[1]))) add(t);
  }
  return out;
}

for (const [input, want] of [
  ["see https://a.com/x, and https://b.org/y.", ["https://a.com/x", "https://b.org/y"]],
  ["[docs](https://c.dev/p) (https://d.io/q)", ["https://c.dev/p", "https://d.io/q"]],
  ["- example.com\n- news.ycombinator.com/item?id=1\nnode.js is great", ["https://example.com/", "https://news.ycombinator.com/item?id=1"]],
  ["https://a.com https://a.com", ["https://a.com/"]],
  ["just words, e.g. this", []],
  ["README.md\nfile.txt\nsite.xyz/page", ["https://site.xyz/page"]],
]) {
  if (JSON.stringify(extractUrls(input)) !== JSON.stringify(want)) throw new Error("tabs.groupTools: extractUrls self-check failed: " + input);
}

const hostTitle = urls => {
  const hosts = [...new Set(urls.map(u => new URL(u).hostname.replace(/^www\./, "")))];
  return hosts.length === 1 ? hosts[0] : `${urls.length} links`;
};

/** Open urls as one new tab group named `label`; the first tab is selected. */
export function openAsGroup(win, urls, label) {
  if (!urls.length) return null;
  if (urls.length > ASK_ABOVE && !Services.prompt.confirm(win, "Open Tabs", `Open ${urls.length} tabs as a tab group?`)) return null;
  const gB = win.gBrowser;
  // Same trust as typing the address yourself; extractUrls only yields http(s).
  const tabs = urls.map(url => gB.addTrustedTab(url, { inBackground: true }));
  const group = gB.addTabGroup(tabs, { label, insertBefore: tabs[0] });
  gB.selectedTab = tabs[0];
  return group;
}

const groupsOf = win => {
  try { if (win.gBrowser.tabGroups) return [...win.gBrowser.tabGroups]; } catch {}
  return [...win.gBrowser.tabContainer.querySelectorAll("tab-group")];
};

export default {
  start(scope) {
    scope.nativePref("browser.tabs.groups.enabled", true);
  },

  window(win, scope, ctx) {
    const doc = win.document, gB = win.gBrowser;
    if (typeof gB.addTabGroup !== "function") throw new Error("native tab groups are not available in this Firefox");

    // 1. Bookmark folder -> tab group.
    const places = doc.getElementById("placesContext");
    if (places) {
      const item = addToPopup(scope, win, "placesContext", h(doc, "menuitem", { id: "vfx-groups-folder", hidden: true, oncommand: () => {
        const { urls, title } = item.vfxFolder || {};
        if (urls?.length) openAsGroup(win, urls, title);
      } }), "placesContext_openContainer:tabs");
      onPopupShowing(scope, win, "placesContext", (_e, popup) => {
        item.hidden = true;
        let node = null;
        try { node = win.PlacesUIUtils.getViewForNode(popup.triggerNode)?.selectedNode; } catch {}
        if (!node || !Fx.PlacesUtils.nodeIsFolderOrShortcut(node)) return;
        let urls = [];
        try { urls = Fx.PlacesUtils.getURLsForContainerNode(node).map(u => u.uri).filter(u => /^https?:/i.test(u)); } catch {}
        if (!urls.length) return;
        item.vfxFolder = { urls, title: node.title || "Bookmarks" };
        item.setAttribute("label", `Open All in Tab Group (${urls.length})`);
        item.hidden = false;
      });
    }

    // 2. Paste several links into the address bar -> offer a tab group.
    const input = win.gURLBar?.inputField;
    if (input) {
      const menu = scope.node(h(doc, "menupopup", { id: "vfx-groups-paste" }));
      doc.getElementById("mainPopupSet").append(menu);
      scope.listen(input, "paste", e => {
        const text = e.clipboardData?.getData("text/plain") || "";
        const urls = extractUrls(text);
        if (urls.length < 2) return;
        e.preventDefault();
        e.stopPropagation();
        const title = hostTitle(urls);
        menu.replaceChildren(
          h(doc, "menuitem", { id: "vfx-groups-paste-open", label: `Open ${urls.length} Links as a Tab Group`, description: title, oncommand: () => { win.gURLBar.handleRevert?.(); openAsGroup(win, urls, title); } }),
          h(doc, "menuitem", { id: "vfx-groups-paste-text", label: "Paste as Text", oncommand: () => { input.focus(); doc.execCommand("insertText", false, text); } }),
        );
        menu.openPopup(win.gURLBar.textbox || input, "after_start");
      }, true);
    }

    // 3. Move to a group in another workspace (only with Workspaces running).
    const sub = h(doc, "menupopup");
    const move = addToPopup(scope, win, "tabContextMenu", h(doc, "menu", { id: "vfx-groups-move", label: "Move to Group in Workspace", hidden: true }, sub), "context_moveTabOptions");
    if (move) {
      onPopupShowing(scope, win, "tabContextMenu", () => {
        const W = win.vfxWorkspaces, tab = contextTab(win);
        move.hidden = true;
        if (!ctx.isRunning("tabs.workspaces") || !W || tab.pinned) return;
        const here = W.active();
        const byWs = new Map();
        for (const g of groupsOf(win)) {
          const first = (g.tabs ? [...g.tabs] : [])[0];
          if (!first || g === tab.group) continue;
          const ws = W.wsOf(first);
          if (ws === here) continue; // Firefox's own menu covers these
          if (!byWs.has(ws)) byWs.set(ws, []);
          byWs.get(ws).push(g);
        }
        if (!byWs.size) return;
        const kids = [];
        for (const ws of W.list()) {
          const list = byWs.get(ws.id);
          if (!list) continue;
          kids.push(h(doc, "menuitem", { label: ws.name, disabled: true, class: "vfx-menu-header" }));
          for (const g of list) {
            // Joining the group makes the tab adopt the group's workspace (tabs.workspaces).
            kids.push(h(doc, "menuitem", { label: g.label || "Unnamed group", oncommand: () => g.addTabs(tab.multiselected ? gB.selectedTabs : [tab]) }));
          }
        }
        sub.replaceChildren(...kids);
        move.hidden = false;
      });
    }
  },
};
