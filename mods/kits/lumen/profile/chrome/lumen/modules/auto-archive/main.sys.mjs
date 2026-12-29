/* MPL-2.0. Auto-archive (after Arc) with snooze (ported from the Vivaldi mod
 * tab-shelf).
 * - Unpinned tabs untouched for N hours close into an archive kept in
 *   <profile>/lumen/archive.json. Pinned, playing, grouped, selected and
 *   multiselected tabs are never archived. Switch archiving off and snoozing
 *   still works.
 * - "Snooze ▸" in the tab menu closes the tab (or selection) until later today,
 *   tomorrow 9:00, next Monday 9:00, or (with VivaldiFox workspaces) the next
 *   time you open a workspace. Snoozed tabs wake in the background.
 * - The toolbar button's panel lists Snoozed and Archived tabs: filter, click
 *   to reopen (Ctrl/Shift/middle click: in the background), ✕ to forget,
 *   Reopen all from the last 24 h, and Clear (asks for a second click).
 * - A reopened tab rejoins its tab group if it still exists, or one rebuilt
 *   from the same lost group, and its VivaldiFox workspace if that still exists.
 * Turning archiving on, or shortening the time, restarts the clock, so no tab
 * closes at once. */
import { animate, h, isPlainGroup, plainGroupOf, Store, systemPrincipal, toast } from "../../core/ui.sys.mjs";

const MAX = 500;           // archived entries kept; snoozed ones are never dropped
const CONFIRM_OVER = 10;   // "Reopen all" asks first above this many
let archive = [];
let meta = { since: 0 };
const save = () => Store.write("archive", archive);
const saveMeta = () => Store.write("archive-meta", meta);
const isSnoozed = a => a.wakeAt || a.wakeOn;

// ── Snooze times (pure, unit-tested) ─────────────────────────────────────────
const at9 = d => { d.setHours(9, 0, 0, 0); return d.getTime(); };
export const laterToday = now => now + 3 * 3600e3;
export const tomorrowMorning = now => { const d = new Date(now); d.setDate(d.getDate() + 1); return at9(d); };
/** 9:00 next Monday; from a Monday, the Monday after. */
export const nextWeek = now => { const d = new Date(now); d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7)); return at9(d); };

const wsApi = win => (win.vfxWorkspaces && typeof win.vfxWorkspaces.list === "function" ? win.vfxWorkspaces : null);

function entryOf(win, t) {
  const W = wsApi(win), group = plainGroupOf(t);
  return {
    url: t.linkedBrowser.currentURI.spec, title: t.label, icon: t.getAttribute("image") || "", time: Date.now(),
    group: group ? { id: group.id, label: group.label || "", color: group.color || "" } : null,
    ws: W ? W.wsOf(t) : null,
  };
}

/**
 * Reopen entries in `win`. Tabs rejoin their group if it still exists; tabs of
 * one lost group are grouped again together (`rebuilt` maps old group id → new group).
 */
function reopen(win, entries, { background = false } = {}) {
  const gB = win.gBrowser, W = wsApi(win), rebuilt = new Map();
  const groups = () => { try { return [...(gB.tabGroups || [])].filter(isPlainGroup); } catch { return []; } };
  let first = null;
  for (const a of entries) {
    const tab = gB.addTab(a.url, { triggeringPrincipal: systemPrincipal(), inBackground: true });
    first ||= tab;
    if (a.ws && W?.list().some(w => w.id === a.ws)) W.moveTab(tab, a.ws);
    if (a.group && typeof gB.addTabGroup === "function") {
      try {
        const live = groups().find(g => g.id === a.group.id) || rebuilt.get(a.group.id)
          || groups().find(g => g.label === a.group.label && g.color === a.group.color && a.group.label);
        if (live) live.addTabs([tab]);
        else rebuilt.set(a.group.id, gB.addTabGroup([tab], { label: a.group.label, color: a.group.color || undefined, insertBefore: tab }));
      } catch (e) { console.error("[lumen:auto-archive] regroup", e); }
    }
  }
  if (first && !background) gB.selectedTab = first;
}

/** Take entries out of storage before opening them, and put back any that fail. */
function take(win, entries, opts) {
  const set = new Set(entries);
  archive = archive.filter(a => !set.has(a));
  save();
  try {
    reopen(win, entries, opts);
  } catch (e) {
    console.error("[lumen:auto-archive]", e);
    archive.unshift(...entries);
    save();
  }
}

function sweep(win, hours) {
  const gB = win.gBrowser, cutoff = Date.now() - hours * 3600e3;
  const old = [...gB.tabs].filter(t => !t.pinned && !t.hidden && !t.selected && !t.multiselected && !t.group && !t.hasAttribute("soundplaying")
    && !t.closing && t.lastAccessed && Math.max(t.lastAccessed, meta.since) < cutoff
    && !/^about:(blank|newtab|home)$/.test(t.linkedBrowser?.currentURI?.spec || "about:blank"));
  if (!old.length) return;
  for (const t of old) {
    archive.unshift(entryOf(win, t));
    t.setAttribute("lumen-archiving", ""); // tells undo-toast to stay quiet
    gB.removeTab(t, { animate: true });
  }
  const snoozed = archive.filter(isSnoozed), rest = archive.filter(a => !isSnoozed(a));
  archive = [...snoozed, ...rest.slice(0, MAX)];
  save();
  toast(win, `Archived ${old.length} idle tab${old.length > 1 ? "s" : ""}`, { ms: 4000 });
}

function snooze(win, tabs, when) {
  const gB = win.gBrowser;
  const list = tabs.filter(t => !t.pinned && !t.closing);
  if (!list.length) return;
  for (const t of list) {
    archive.unshift({ ...entryOf(win, t), ...when });
    t.setAttribute("lumen-archiving", "");
  }
  save();
  gB.removeTabs(list, { animate: true });
  toast(win, `Snoozed ${list.length} tab${list.length > 1 ? "s" : ""}`, { ms: 3000 });
}

/** Wake timed snoozes that are due, in the most recent window, in the background. */
function wakeDue() {
  const due = archive.filter(a => a.wakeAt && a.wakeAt <= Date.now());
  const win = Services.wm.getMostRecentWindow("navigator:browser");
  if (!due.length || !win?.gBrowser) return;
  take(win, due, { background: true });
  toast(win, `${due.length} snoozed tab${due.length > 1 ? "s" : ""} back`, { ms: 4000 });
}

const fmtWake = ms => new Date(ms).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

export default {
  async start(scope, ctx) {
    archive = await Store.read("archive", []);
    if (!Array.isArray(archive)) archive = [];
    meta = await Store.read("archive-meta", { since: 0 });
    if (!meta || typeof meta !== "object") meta = { since: 0 };
    if (scope.disposed) return;

    // Turning archiving on, or shortening the time, restarts the clock.
    let hours = ctx.opt("hours"), on = ctx.opt("autoArchive");
    const restartClock = () => { meta.since = Date.now(); saveMeta(); };
    scope.pref("lumen.auto-archive.hours", () => { const n = ctx.opt("hours"); if (n < hours) restartClock(); hours = n; });
    scope.pref("lumen.auto-archive.autoArchive", () => { const n = ctx.opt("autoArchive"); if (n && !on) restartClock(); on = n; });

    // One wake timer for all windows, so a snooze never opens twice.
    const timer = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
    timer.initWithCallback({ notify: () => { try { wakeDue(); } catch (e) { console.error("[lumen:auto-archive]", e); } } }, 60e3, Ci.nsITimer.TYPE_REPEATING_SLACK);
    const first = Cc["@mozilla.org/timer;1"].createInstance(Ci.nsITimer);
    first.initWithCallback({ notify: () => { try { wakeDue(); } catch {} } }, 5000, Ci.nsITimer.TYPE_ONE_SHOT);
    scope.add(() => { timer.cancel(); first.cancel(); });

    ctx.widget(scope, {
      id: "lumen-archive-button",
      label: "Tab archive",
      tooltip: "Snoozed and archived tabs",
      onCommand: (ev, win) => win.document.getElementById("lumen-archive-panel")?.openPopup(ev.target, "bottomright topright"),
    });
  },

  window(win, scope, ctx) {
    const doc = win.document, gB = win.gBrowser;
    // Check every 10 minutes, and once shortly after the window opens.
    const maybeSweep = () => { if (ctx.opt("autoArchive")) sweep(win, Math.max(1, ctx.opt("hours"))); };
    scope.interval(win, maybeSweep, 10 * 60e3);
    const firstSweep = win.setTimeout(maybeSweep, 60e3);
    scope.add(() => win.clearTimeout(firstSweep));

    // Snoozed "until I open workspace X" wake when this window switches there.
    scope.listen(win, "VfxWorkspaceSwitch", e => {
      const due = archive.filter(a => a.wakeOn && a.wakeOn === e.detail?.to);
      if (due.length) take(win, due, { background: true });
    });

    // ── Snooze ▸ in the tab context menu ──
    const tabMenu = doc.getElementById("tabContextMenu");
    if (tabMenu) {
      const sub = doc.createXULElement("menupopup");
      const menu = doc.createXULElement("menu");
      menu.id = "lumen-snooze-menu";
      menu.setAttribute("label", "Snooze");
      menu.append(sub);
      tabMenu.insertBefore(menu, doc.getElementById("context_closeTab") || null);
      scope.node(menu);
      const item = (label, fn) => {
        const mi = doc.createXULElement("menuitem");
        mi.setAttribute("label", label);
        mi.addEventListener("command", fn);
        return mi;
      };
      scope.listen(sub, "popupshowing", e => {
        if (e.target !== sub) return;
        const ctxTab = win.TabContextMenu?.contextTab || gB.selectedTab;
        const tabs = ctxTab.multiselected ? gB.selectedTabs : [ctxTab];
        const now = Date.now();
        const go = when => () => snooze(win, tabs, when);
        const kids = [
          item(`Later Today (${fmtWake(laterToday(now))})`, go({ wakeAt: laterToday(now) })),
          item(`Tomorrow (${fmtWake(tomorrowMorning(now))})`, go({ wakeAt: tomorrowMorning(now) })),
          item(`Next Week (${fmtWake(nextWeek(now))})`, go({ wakeAt: nextWeek(now) })),
        ];
        const W = wsApi(win);
        const others = W ? W.list().filter(w => w.id !== W.active()) : [];
        if (others.length) {
          const wsSub = doc.createXULElement("menupopup");
          for (const w of others) wsSub.append(item(w.name, go({ wakeOn: w.id })));
          const wsMenu = doc.createXULElement("menu");
          wsMenu.setAttribute("label", "Next Time I Open");
          wsMenu.append(wsSub);
          kids.push(doc.createXULElement("menuseparator"), wsMenu);
        }
        sub.replaceChildren(...kids);
      });
      scope.listen(tabMenu, "popupshowing", e => {
        if (e.target !== tabMenu) return;
        const t = win.TabContextMenu?.contextTab || gB.selectedTab;
        menu.disabled = t.pinned;
      });
    }

    // ── The panel ──
    const panel = doc.createXULElement("panel");
    panel.id = "lumen-archive-panel";
    panel.setAttribute("type", "arrow");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Snoozed and archived tabs");
    const input = h(doc, "input", { class: "lumen-ar-filter", type: "search", placeholder: "Search archive…", "aria-label": "Search archive" });
    const list = h(doc, "div", { class: "lumen-ar-list", role: "list" });
    const empty = h(doc, "div", { class: "lumen-ar-empty", text: "Nothing archived yet. Tabs you leave alone will gather here." });
    const reopenAll = h(doc, "button", { class: "lumen-ar-cmd", id: "lumen-ar-reopen-all" });
    const clear = h(doc, "button", { class: "lumen-ar-cmd", id: "lumen-ar-clear", text: "Clear" });
    const actions = h(doc, "div", { class: "lumen-ar-actions" }, [reopenAll, clear]);
    panel.append(h(doc, "div", { class: "lumen-ar" }, [input, list, empty, actions]));
    doc.getElementById("mainPopupSet").append(panel);
    scope.node(panel);

    const ago = t => {
      const m = Math.round((Date.now() - t) / 60e3);
      return m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`;
    };
    const wsName = id => wsApi(win)?.list().find(w => w.id === id)?.name || "a workspace";
    const recent = () => archive.filter(a => !isSnoozed(a) && Date.now() - a.time < 24 * 3600e3);

    const row = a => h(doc, "div", { class: "lumen-ar-item", role: "listitem" }, [
      h(doc, "button", {
        class: "lumen-ar-open", title: a.url,
        onclick: e => { take(win, [a], { background: e.ctrlKey || e.shiftKey || e.metaKey }); panel.hidePopup(); },
        onauxclick: e => { if (e.button === 1) { take(win, [a], { background: true }); render(); } },
      }, [
        a.icon ? h(doc, "img", { src: a.icon, alt: "" }) : h(doc, "span", { class: "lumen-ar-noicon" }),
        h(doc, "span", { class: "lumen-ar-title", text: a.title || a.url }),
        h(doc, "span", { class: "lumen-ar-time", text: a.wakeAt ? fmtWake(a.wakeAt) : a.wakeOn ? `on ${wsName(a.wakeOn)}` : ago(a.time) }),
      ]),
      h(doc, "button", { class: "lumen-ar-forget", "aria-label": `Forget ${a.title}`, text: "✕", onclick: e => {
        const el = e.target.closest(".lumen-ar-item");
        archive = archive.filter(x => x !== a);
        save();
        const anim = animate(el, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(20px)" }], { duration: 160 });
        anim ? (anim.onfinish = render) : render();
      } }),
    ]);

    function render() {
      const q = input.value.trim().toLowerCase();
      const match = a => !q || `${a.title} ${a.url}`.toLowerCase().includes(q);
      const snoozed = archive.filter(a => isSnoozed(a) && match(a)).sort((x, y) => (x.wakeAt || Infinity) - (y.wakeAt || Infinity));
      const archived = archive.filter(a => !isSnoozed(a) && match(a)).slice(0, 200);
      const kids = [];
      if (snoozed.length) kids.push(h(doc, "div", { class: "lumen-ar-head", text: "Snoozed" }), ...snoozed.map(row));
      if (archived.length) kids.push(h(doc, "div", { class: "lumen-ar-head", text: "Archived" }), ...archived.map(row));
      list.replaceChildren(...kids);
      empty.hidden = archive.length > 0;
      const n = recent().length;
      reopenAll.textContent = `Reopen All from the Last 24 h (${n})`;
      reopenAll.disabled = !n;
      clear.disabled = !archive.some(a => !isSnoozed(a));
      actions.hidden = !archive.length;
    }

    reopenAll.addEventListener("click", () => {
      const items = recent();
      if (!items.length) return;
      if (items.length > CONFIRM_OVER && !Services.prompt.confirm(win, "Reopen Tabs", `Reopen ${items.length} tabs?`)) return;
      take(win, items.reverse(), { background: true });
      panel.hidePopup();
    });
    // Clear asks for a second click within 4 s; snoozed tabs are kept.
    let armed = 0;
    clear.addEventListener("click", () => {
      if (Date.now() - armed > 4000) {
        armed = Date.now();
        clear.textContent = "Click Again to Clear";
        win.setTimeout(() => { if (clear.isConnected) clear.textContent = "Clear"; }, 4000);
        return;
      }
      armed = 0;
      archive = archive.filter(isSnoozed);
      save();
      clear.textContent = "Clear";
      render();
    });
    input.addEventListener("input", render);
    scope.listen(panel, "popupshowing", () => { input.value = ""; armed = 0; clear.textContent = "Clear"; render(); });
    scope.listen(panel, "popupshown", () => input.focus());
  },
};

/** For tests: the live archive. */
export const _test = { archive: () => archive, wakeDue, snooze };
