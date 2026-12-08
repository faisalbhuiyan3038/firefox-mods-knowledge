/* MPL-2.0. Frame script for page.easyFiles: catch clicks on file inputs and
 * let the browser offer recent downloads and the clipboard first. */
/* global content, addEventListener, removeEventListener, addMessageListener, removeMessageListener, sendAsyncMessage */
(function () {
  const pending = new Map(); // request id -> input
  const skip = new WeakSet(); // inputs whose next click goes to the native picker
  let seq = 0;

  function onClick(e) {
    const input = e.target;
    if (input?.localName !== "input" || input.type !== "file" || input.disabled) return;
    if (skip.has(input)) { skip.delete(input); return; }
    if (input.hasAttribute("webkitdirectory")) return;
    const win = input.ownerDocument.defaultView;
    if (!/^https?:$/.test(win?.location?.protocol || "")) return;
    // Sites often open the picker with input.click() from their own button; like
    // the native picker, only honour that while the user is actually interacting.
    if (!e.isTrusted && !win.navigator.userActivation?.isActive) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const id = ++seq;
    pending.set(id, input);
    const r = input.getBoundingClientRect();
    // Screen position of the input's bottom-left corner, for the popup.
    const x = win.mozInnerScreenX + r.left, y = win.mozInnerScreenY + r.bottom;
    sendAsyncMessage("vfx:ef:pick", { id, accept: input.accept || "", multiple: input.multiple, x, y });
  }

  function onResult(msg) {
    const { id, action, file } = msg.data || {};
    const input = pending.get(id);
    pending.delete(id);
    if (!input || !input.isConnected) return;
    if (action === "native") {
      skip.add(input);
      try { input.showPicker(); } catch { input.click(); }
      return;
    }
    if (action !== "file" || !file) return;
    const win = input.ownerDocument.defaultView;
    const f = new win.File([file.bytes], file.name, { type: file.type || "", lastModified: file.lastModified || Date.now() });
    try {
      input.mozSetFileArray([f]);
    } catch {
      const dt = new win.DataTransfer();
      dt.items.add(f);
      input.files = dt.files;
    }
    input.dispatchEvent(new win.Event("input", { bubbles: true, composed: true }));
    input.dispatchEvent(new win.Event("change", { bubbles: true }));
  }

  function onUnload() {
    removeEventListener("click", onClick, true);
    removeMessageListener("vfx:ef:result", onResult);
    removeMessageListener("vfx:page.easyFiles:unload", onUnload);
    pending.clear();
  }
  addEventListener("click", onClick, true);
  addMessageListener("vfx:ef:result", onResult);
  addMessageListener("vfx:page.easyFiles:unload", onUnload);
})();
