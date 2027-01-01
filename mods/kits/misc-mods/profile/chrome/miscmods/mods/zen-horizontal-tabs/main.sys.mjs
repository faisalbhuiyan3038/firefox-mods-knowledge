/**
 * Zen Horizontal Tabs: Zen's own tab strip, laid out as a bar above or below the address bar.
 *
 * Zen's tabs, Spaces, Essentials and folders stay the elements they are; style.css turns them into a row.
 * This tells Zen's code about it, per window: which layout to build, and that "before" now means "left of".
 * Nothing is saved to Zen's prefs, so switching the mod off (or a crash) leaves the user's own layout as it was.
 */
import { Health } from "chrome://fmk/content/health.sys.mjs";

const ATTR = "uc-zen-htabs";

/** Replace a property of one of Zen's objects for the life of the scope. */
function override(scope, obj, name, desc) {
  if (!obj || !(name in obj)) throw new Error(`Zen has changed: ${name} is missing`);
  const old = Object.getOwnPropertyDescriptor(obj, name);
  Object.defineProperty(obj, name, { configurable: true, enumerable: true, ...desc });
  scope.add(() => (old ? Object.defineProperty(obj, name, old) : delete obj[name]));
}

function makeBar(win, scope, opt) {
  const doc = win.document, root = doc.documentElement, { tabContainer } = win.gBrowser;
  const layout = win.gZenVerticalTabsManager, compact = win.gZenCompactModeManager, pins = win.gZenPinnedTabManager;
  const method = (obj, name, value) => override(scope, obj, name, { writable: true, value });
  const strip = doc.getElementById("tabbrowser-arrowscrollbox"); // holds all Spaces; tabContainer.arrowScrollbox is the current one's

  const orient = value => {
    for (const el of [tabContainer, ...strip.querySelectorAll(".workspace-arrowscrollbox")]) el.setAttribute("orient", value);
  };

  // Runs last, with everything below undone: Zen builds its own layout again.
  scope.add(() => {
    root.removeAttribute(ATTR);
    orient("vertical");
    if (!win.closed) layout._updateEvent();
  });

  // ---- Layout: several toolbars, an expanded sidebar on the left. The style sheet makes a bar of that.
  for (const [name, value] of [["_prefsUseSingleToolbar", false], ["_prefsSidebarExpanded", true], ["_prefsRightSide", false]]) override(scope, layout, name, { get: () => value });
  const build = layout._updateEvent;
  method(layout, "_updateEvent", function (options = {}) {
    // While the toolbars are being customised, Zen's own layout is back.
    const on = !options.forCustomizableMode;
    if (on) root.setAttribute(ATTR, opt("position"));
    else root.removeAttribute(ATTR);
    build.call(this, options);
    orient(on ? "horizontal" : "vertical");
    if (on && opt("position") === "above") doc.getElementById("TabsToolbar")[this.isWindowsStyledButtons ? "append" : "prepend"](this.actualWindowButtons);
  });

  // A new Space brings its own scroll box.
  const spaces = new win.MutationObserver(() => { if (root.hasAttribute(ATTR)) orient("horizontal"); });
  spaces.observe(strip, { childList: true });
  scope.add(() => spaces.disconnect());

  // The wheel scrolls a row through this event, which Zen always swallows. That is only needed when it switches tabs.
  method(tabContainer, "on_wheel", function (event) { if (this.switchByScrolling) event.stopImmediatePropagation(); });

  // ---- Dragging tabs: left and right of a tab instead of above and below.
  const drag = tabContainer.tabDragAndDrop;
  let target = null;
  method(drag, "_dropsBefore", (event, rect) => {
    const before = event.clientX < rect.left + rect.width / 2;
    target = { rect, before: before !== win.RTL_UI };
    return target.before;
  });
  method(drag, "_placeDropIndicator", ({ parent }) => {
    const line = pins.dragIndicator;
    if (parent && line.parentNode !== parent) parent.append(line);
    if (!target) return line;
    const { rect, before } = target;
    line.setAttribute("orientation", "vertical");
    line.style.left = Math.round(before !== win.RTL_UI ? rect.left : rect.right) - 1 + "px";
    line.style.setProperty("--indicator-top", rect.top + "px");
    line.style.setProperty("--indicator-height", rect.height + "px");
    return line;
  });
  // Zen colours the folder a tab will drop into by its height alone, across the whole sidebar.
  const mark = win.gZenFolders.highlightGroupOnDragOver;
  method(win.gZenFolders, "highlightGroupOnDragOver", function (folder, ...args) {
    if (folder?.isZenFolder) {
      const rect = folder.labelContainerElement.getBoundingClientRect();
      win.gNavToolbox.style.setProperty("--uc-htabs-over-left", rect.left + "px");
      win.gNavToolbox.style.setProperty("--uc-htabs-over-width", rect.width + "px");
    }
    return mark.call(this, folder, ...args);
  });
  scope.add(() => { for (const edge of ["left", "width"]) win.gNavToolbox.style.removeProperty("--uc-htabs-over-" + edge); });
  // Zen slides the tabs up and down into their new places. Here they are simply there.
  method(drag, "handle_drop_transition", () => {});

  // ---- Compact Mode: the bar hides at the top edge, and doesn't slide out sideways.
  const hoverable = Object.getOwnPropertyDescriptor(compact, "hoverableElements")?.get;
  override(scope, compact, "hoverableElements", {
    get() { return hoverable.call(this).map(e => (e.element === this.sidebar ? { ...e, screenEdge: "top" } : e)); },
  });
  const animate = compact.animateCompactMode;
  method(compact, "animateCompactMode", function (...args) {
    this._preventAnimateCollapse = true;
    return animate.apply(this, args);
  });
  // With the address bar hidden too, both share the top edge, so they come and go together.
  const expand = compact._setElementExpandAttribute;
  method(compact, "_setElementExpandAttribute", function (el, value, attr = "zen-has-hover") {
    const pair = [this.sidebar, doc.getElementById("zen-appcontent-navbar-wrapper")];
    if (!pair.includes(el) || !this.preference || !this.canHideToolbar || !this.canHideSidebar) return expand.call(this, el, value, attr);
    if (!value && attr === "zen-has-hover" && pair.some(e => e.matches(":hover"))) return;
    for (const e of pair) expand.call(this, e, value, attr);
  });

  layout._updateEvent();
}

export default {
  window(win, scope, { opt }) {
    const layout = win.gZenVerticalTabsManager;
    if (layout.hidesTabsToolbar) return; // popups and Zen's little windows have no tab strip
    if ("_prefsUseSingleToolbar" in layout) return makeBar(win, scope, opt);
    // Firefox can call a new window ready before Zen has set it up.
    win.gZenStartup.promiseInitialized.then(() => { if (!scope.disposed) makeBar(win, scope, opt); })
      .catch(e => { scope.dispose(); Health.report(scope.tag, e); });
  },
};
