/* Lighter Pages, frame script: on the chosen sites, wheel handlers on the whole page are never added,
 * so Firefox can scroll without waiting for the page. Handlers on single elements (maps, players) are.
 * Runs before the page's own scripts, for the tab's top document. */
/* global content, addEventListener, removeEventListener, addMessageListener, removeMessageListener */
(() => {
  const SHARED = "miscmods:lighter-pages", WHEEL = new Set(["wheel", "mousewheel", "DOMMouseScroll"]);

  const chosen = host => {
    const wanted = Services.cpmm.sharedData.get(SHARED);
    return !!wanted && wanted.list.some(s => host === s || host.endsWith("." + s)) !== wanted.everywhere;
  };

  const onWindow = ({ target: doc }) => {
    const win = doc.defaultView;
    if (win !== content || !/^https?:$/.test(win.location.protocol) || !chosen(win.location.hostname)) return;
    const proto = win.wrappedJSObject.EventTarget.prototype, add = proto.addEventListener;
    const wholePage = t => t === win || t === doc || t === doc.documentElement || t === doc.body;
    Cu.exportFunction(function (type, ...rest) {
      // A bare addEventListener(…) call has no `this`: it means the window.
      const target = this ?? win;
      if (WHEEL.has(type) && wholePage(Cu.unwaiveXrays(target))) return;
      Reflect.apply(add, target, [type, ...rest]);
    }, proto, { defineAs: "addEventListener" });
  };

  addEventListener("DOMWindowCreated", onWindow);
  addMessageListener(SHARED + ":unload", function off() {
    removeEventListener("DOMWindowCreated", onWindow);
    removeMessageListener(SHARED + ":unload", off);
  });
})();
