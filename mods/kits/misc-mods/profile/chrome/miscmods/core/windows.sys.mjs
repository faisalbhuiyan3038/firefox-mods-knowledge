/** fn(win, scope) for every browser-owned window (Library, bookmark dialogs…), existing and future.
 *  Alerts and prompts are left out. */
export function everyWindow(scope, fn) {
  const isReady = win => win.location.href !== "about:blank" && win.document.readyState !== "loading";
  const attach = win => {
    if (!/^chrome:(?!\/\/global\/content\/(commonDialog|alerts\/alert)\.xhtml)/.test(win.location.href)) return;
    const own = scope.child();
    own.listen(win, "unload", () => own.dispose(), { once: true });
    fn(win, own);
  };
  const wait = win => {
    const waiting = scope.child();
    waiting.listen(win, "DOMContentLoaded", ev => {
      // A new window's first document is about:blank; the real one comes after it.
      if (ev.originalTarget !== win.document || win.location.href === "about:blank") return;
      waiting.dispose();
      attach(win);
    }, true);
  };
  scope.observe("domwindowopened", wait);
  for (const win of Services.wm.getEnumerator(null)) (isReady(win) ? attach : wait)(win);
}
