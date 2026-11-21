/* MPL-2.0. Frame script: modifier-click or long-press a link → ask chrome to peek it.
 * Runs before page handlers (frame-script listeners capture first), so the
 * page never sees the click we take over. */
(() => {
  let mod = "alt", longPress = true, press = null, swallow = false;
  const linkOf = e => {
    const a = e.composedTarget?.closest?.("a[href]") || e.target?.closest?.("a[href]");
    return a && /^https?:/.test(a.href) ? a : null;
  };
  const wanted = e => e.button === 0 && (
    mod === "alt" ? e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey :
    mod === "shift" ? e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey :
    e.ctrlKey && e.altKey && !e.shiftKey && !e.metaKey);
  const open = (a, e) => sendAsyncMessage("lumen:peek:open", { url: a.href, x: e.screenX, y: e.screenY });
  const stop = e => { e.preventDefault(); e.stopImmediatePropagation(); };

  const onDown = e => {
    if (e.button !== 0) return;
    const a = linkOf(e);
    if (!a) return;
    if (wanted(e)) return stop(e);
    if (!longPress) return;
    press = { a, x: e.screenX, y: e.screenY, t: content.setTimeout(() => { swallow = true; open(a, e); press = null; }, 480) };
  };
  const cancel = () => { if (press) { content.clearTimeout(press.t); press = null; } };
  const onMove = e => { if (press && Math.hypot(e.screenX - press.x, e.screenY - press.y) > 6) cancel(); };
  const onClick = e => {
    if (swallow) { swallow = false; return stop(e); }
    const a = linkOf(e);
    if (a && wanted(e)) { stop(e); open(a, e); }
  };
  const ev = [["mousedown", onDown], ["mousemove", onMove], ["mouseup", cancel], ["dragstart", cancel], ["click", onClick], ["auxclick", onClick]];
  for (const [t, f] of ev) addEventListener(t, f, true);
  addMessageListener("lumen:peek:config", m => { mod = m.data.mod; longPress = m.data.longPress; });
  addMessageListener("lumen:peek:unload", function off() {
    for (const [t, f] of ev) removeEventListener(t, f, true);
    removeMessageListener("lumen:peek:unload", off);
  });
  sendAsyncMessage("lumen:peek:hello");
})();
