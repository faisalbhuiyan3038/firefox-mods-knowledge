/* Status Panel Under Cursor, by Lockframe. */
export default {
  window(win, scope, { opt }) {
    const doc = win.document, panel = doc.getElementById("statuspanel");
    if (!panel) return;
    let x = 0, y = 0;

    function place() {
      if (panel.hidden || scope.disposed) return;
      const { width, height } = panel.getBoundingClientRect(), { clientWidth, clientHeight } = doc.documentElement;
      // Centred above the pointer, and always inside the window.
      panel.style.left = Math.max(5, Math.min(x - width / 2, clientWidth - width - 5)) + "px";
      panel.style.top = Math.max(5, Math.min(y - height - opt("offset"), clientHeight - height - 5)) + "px";
    }

    scope.listen(doc, "mousemove", e => {
      x = e.clientX;
      y = e.clientY;
      if (!panel.hidden) win.requestAnimationFrame(place);
    });
    const shown = new win.MutationObserver(() => {
      if (panel.hidden) return;
      win.requestAnimationFrame(place);
      win.setTimeout(place, 50); // the text can still change the size
    });
    shown.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    scope.add(() => shown.disconnect());
    scope.listen(panel, "transitionend", () => { if (panel.hidden) panel.style.left = panel.style.top = "-9999px"; });
    scope.add(() => { panel.style.left = panel.style.top = ""; });
  },
};
