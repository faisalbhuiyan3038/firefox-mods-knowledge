/* MPL-2.0. Frame script: modifier-click, long-press (left and/or middle) or an auto-open rule
 * on a link → ask chrome to peek it. Runs before page handlers (frame-script listeners
 * capture first), so the page never sees the click we take over. */
(() => {
  let mod = "alt", longPress = true, button = "both", pinned = false, auto = [], press = null, swallow = false;
  const linkOf = e => {
    const a = e.composedTarget?.closest?.("a[href]") || e.target?.closest?.("a[href]");
    return a && /^https?:/.test(a.href) ? a : null;
  };
  const noMods = e => !e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey;
  const wanted = e => e.button === 0 && (
    mod === "alt" ? e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey :
    mod === "shift" ? e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey :
    e.ctrlKey && e.altKey && !e.shiftKey && !e.metaKey);
  // Auto-open: in a pinned tab (rule "pin") or on a listed site, plain clicks on links to
  // OTHER sites peek; links within the same site navigate as usual.
  const autoOpen = a => {
    if (a.hasAttribute("download")) return false;
    const strip = h => h.replace(/^www\./, "");
    const page = strip(content.location.hostname), host = strip(new URL(a.href).hostname);
    if (!page || host === page) return false;
    return pinned || auto.some(p => page === p || page.endsWith("." + p));
  };
  // shortcut: the rect is in page CSS px placed by mozInnerScreen*; off when the page is zoomed, fine for an animation origin.
  const open = (a, e) => {
    const r = a.getBoundingClientRect();
    sendAsyncMessage("lumen:peek:open", { url: a.href, x: e.screenX, y: e.screenY, rect: { left: r.left + content.mozInnerScreenX, top: r.top + content.mozInnerScreenY, width: r.width, height: r.height } });
  };
  const stop = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  const holds = b => longPress && (b === 0 ? button !== "middle" : b === 1 && button !== "left");

  const cancel = () => {
    if (!press) return;
    content.clearTimeout(press.t);
    content.clearTimeout(press.d);
    try { press.dip?.cancel(); } catch {}
    press = null;
  };
  const onDown = e => {
    swallow = false;
    if (e.button !== 0 && e.button !== 1) return;
    const a = linkOf(e);
    if (!a) return;
    if (wanted(e)) return stop(e);
    if (!holds(e.button)) return;
    const ms = e.button === 1 ? 400 : 480;
    const p = press = { a, x: e.screenX, y: e.screenY };
    p.t = content.setTimeout(() => { swallow = true; cancel(); open(a, e); }, ms);
    // The link dips while you hold, so you can tell a peek is coming.
    p.d = content.setTimeout(() => { try { p.dip = a.animate({ opacity: [1, 0.55] }, { duration: ms - 200, easing: "ease-out", fill: "forwards" }); } catch {} }, 200);
  };
  const onMove = e => { if (press && Math.hypot(e.screenX - press.x, e.screenY - press.y) > 6) cancel(); };
  const onClick = e => {
    if (swallow) return stop(e); // a middle release sends both click (chrome-only) and auxclick: eat both
    const a = linkOf(e);
    if (!a) return;
    if (wanted(e) || (e.type === "click" && e.button === 0 && noMods(e) && autoOpen(a))) { stop(e); open(a, e); }
  };
  const ev = [["mousedown", onDown], ["mousemove", onMove], ["mouseup", cancel], ["dragstart", cancel], ["click", onClick], ["auxclick", onClick]];
  for (const [t, f] of ev) addEventListener(t, f, true);
  addMessageListener("lumen:peek:config", m => ({ mod, longPress, button, pinned, auto } = m.data));
  addMessageListener("lumen:peek:unload", function off() {
    for (const [t, f] of ev) removeEventListener(t, f, true);
    removeMessageListener("lumen:peek:unload", off);
  });
  sendAsyncMessage("lumen:peek:hello");
})();
