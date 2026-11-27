/* MPL-2.0. Frame script for extensions.stickyPopups: tell the window when the
 * page is clicked, so a sticky extension popup closes like any click outside it. */
/* global addEventListener, removeEventListener, addMessageListener, removeMessageListener, sendAsyncMessage */
(function () {
  const onDown = e => {
    if (e.isTrusted) sendAsyncMessage("vfx:extensions.stickyPopups:mousedown");
  };
  const onUnload = () => {
    removeEventListener("mousedown", onDown, true);
    removeMessageListener("vfx:extensions.stickyPopups:unload", onUnload);
  };
  addEventListener("mousedown", onDown, true);
  addMessageListener("vfx:extensions.stickyPopups:unload", onUnload);
})();
