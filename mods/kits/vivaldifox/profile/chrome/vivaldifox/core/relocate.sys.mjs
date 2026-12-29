/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */

/**
 * Moving Firefox's own toolbars below the page, and putting them back.
 *
 * Several independent features relocate a toolbar (tab bar at the bottom,
 * address bar at the bottom). Each must be undoable on its own, in any
 * order, so "remember my next sibling" is not good enough: that sibling may
 * itself have been moved or removed by another feature in the meantime.
 * Instead the toolbox's original child order is recorded once per window,
 * before any feature runs, and a node is always restored relative to that
 * recorded order.
 */
const original = new WeakMap(); // win -> string[] of toolbox child ids

/** Record the pristine toolbox order. Called by boot before features attach. */
export function captureLayout(win) {
  if (original.has(win)) return;
  const toolbox = win.document.getElementById("navigator-toolbox");
  if (toolbox) original.set(win, [...toolbox.children].map(c => c.id).filter(Boolean));
}

function move(parent, node, ref) {
  // moveBefore() relocates without disconnecting the subtree (no custom
  // element teardown, no lost focus); insertBefore() is the fallback.
  if (typeof parent.moveBefore === "function") {
    try { return parent.moveBefore(node, ref); } catch {}
  }
  parent.insertBefore(node, ref);
}

/**
 * The element spanning the window that bars go below: #browser, or in Zen Browser the
 * row around it (Zen keeps the toolbox inside #browser, beside the page).
 */
export const pageArea = doc => doc.getElementById("zen-main-app-wrapper") || doc.getElementById("browser");

/**
 * Move a toolbox child directly below the page area for the lifetime of
 * `scope`. Vertical stacking among relocated bars is done with CSS `order`
 * by the features themselves, so DOM order below the page does not matter.
 */
export function moveBelowPage(scope, win, node) {
  const doc = win.document;
  const area = pageArea(doc), toolbox = doc.getElementById("navigator-toolbox");
  if (!area?.parentNode || !toolbox) throw new Error("#browser or #navigator-toolbox not found");
  captureLayout(win);
  let home = node.parentNode;
  move(area.parentNode, node, area.nextSibling);
  if (area.id !== "browser") {
    // Zen puts its toolbars back in place whenever its layout changes (one toolbar or two,
    // tabs left or right): note where it wants the bar now, and move the bar down again.
    const mo = new win.MutationObserver(() => {
      if (!node.parentNode || node.parentNode === area.parentNode) return;
      home = node.parentNode;
      move(area.parentNode, node, area.nextSibling);
    });
    mo.observe(area.parentNode, { childList: true });
    scope.add(() => mo.disconnect());
  }
  scope.add(() => {
    if (!toolbox.isConnected) return;
    // Zen with a separate toolbar keeps the bar above the page, first in its own container.
    if (home !== toolbox && home.isConnected) return move(home, node, home.firstChild);
    const order = original.get(win) || [];
    const i = order.indexOf(node.id);
    // The first originally-later sibling that is still in the toolbox.
    let ref = null;
    for (const id of i >= 0 ? order.slice(i + 1) : []) {
      const el = doc.getElementById(id);
      if (el?.parentNode === toolbox) { ref = el; break; }
    }
    // Unknown node: put it first rather than after the bookmarks toolbar.
    if (i < 0) ref = toolbox.firstElementChild;
    move(toolbox, node, ref);
  });
}
