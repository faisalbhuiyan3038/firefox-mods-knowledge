/* Animate Context Menus, by Lockframe (with Gemini). The animation itself is in style.css. */
import { loadSheet } from "chrome://fmk/content/kit.sys.mjs";
import { everyWindow } from "../../core/windows.sys.mjs";

/** Menus only: arrow panels, dropdown lists and menus with a fixed place keep Firefox's own animation. */
const isMenu = p => p.localName === "menupopup" && !p.hasAttribute("position") && p.getAttribute("type") !== "arrow" && p.parentElement?.localName !== "menulist";

function attach(win, scope, sheet) {
  const pageMenu = win.document.getElementById("contentAreaContextMenu");
  const slide = up => {
    for (const [name, value] of [["clip-initial", "inset(0 0 75% 0)"], ["transform-initial", "translateY(75%)"], ["origin", "bottom"]]) {
      if (up) pageMenu.style.setProperty("--animate-" + name, value);
      else pageMenu.style.removeProperty("--animate-" + name);
    }
  };
  scope.add(loadSheet(win, sheet, "miscmods:context-menu-slide-down"));
  scope.attr(win.document.documentElement, "animate-menupopups", "true");
  if (pageMenu) {
    // Opened low in the window, the page's menu slides up.
    const aim = e => { if (e.type === "contextmenu" || e.button === 2) slide(e.clientY > win.innerHeight * 0.6); };
    scope.listen(win, "contextmenu", aim, true);
    scope.listen(win, "mousedown", aim, true);
    scope.add(() => slide(false));
  }
  scope.listen(win, "popupshowing", ({ target }) => {
    if (!isMenu(target) || target.getAttribute("animate") === "false") return;
    target.setAttribute("animate", "open");
    target.setAttribute("animating", "true");
  });
  scope.listen(win, "popupshown", ({ target }) => { if (isMenu(target)) target.removeAttribute("animating"); });
  scope.listen(win, "popuphidden", ({ target }) => {
    if (!isMenu(target) || target.getAttribute("animate") === "false") return;
    target.removeAttribute("animate");
    if (target === pageMenu) slide(false);
  });
}

export default {
  start(scope, { base }) {
    everyWindow(scope, (win, own) => attach(win, own, base + "style.css"));
  },
};
