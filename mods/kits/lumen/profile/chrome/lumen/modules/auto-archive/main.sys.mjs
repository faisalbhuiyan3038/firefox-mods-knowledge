/* MPL-2.0. Auto-archive (after Arc): unpinned tabs untouched for N hours close
 * into an archive kept in <profile>/lumen/archive.json. A toolbar button opens
 * it: filter, click to restore, ✕ to forget. Pinned, playing, grouped,
 * selected and multiselected tabs are never archived. */
import { animate, h, Store, systemPrincipal, toast } from "../../core/ui.sys.mjs";

const MAX = 500;
let archive = [];
const save = () => Store.write("archive", archive);

function sweep(win, hours) {
  const gB = win.gBrowser, cutoff = Date.now() - hours * 3600e3;
  const old = [...gB.tabs].filter(t => !t.pinned && !t.hidden && !t.selected && !t.multiselected && !t.group && !t.hasAttribute("soundplaying")
    && !t.closing && t.lastAccessed && t.lastAccessed < cutoff
    && !/^about:(blank|newtab|home)$/.test(t.linkedBrowser?.currentURI?.spec || "about:blank"));
  if (!old.length) return;
  for (const t of old) {
    archive.unshift({ url: t.linkedBrowser.currentURI.spec, title: t.label, icon: t.getAttribute("image") || "", time: Date.now() });
    t.setAttribute("lumen-archiving", ""); // tells undo-toast to stay quiet
    gB.removeTab(t, { animate: true });
  }
  archive = archive.slice(0, MAX);
  save();
  toast(win, `Archived ${old.length} idle tab${old.length > 1 ? "s" : ""}`, { ms: 4000 });
}

export default {
  async start(scope, ctx) {
    archive = await Store.read("archive", []);
    if (!Array.isArray(archive)) archive = [];
    ctx.widget(scope, {
      id: "lumen-archive-button",
      label: "Tab archive",
      tooltip: "Archived tabs",
      onCommand: (ev, win) => win.document.getElementById("lumen-archive-panel")?.openPopup(ev.target, "bottomright topright"),
    });
  },
  window(win, scope, ctx) {
    const doc = win.document, gB = win.gBrowser;
    // Check every 10 minutes, and once shortly after the window opens.
    scope.interval(win, () => sweep(win, Math.max(1, ctx.opt("hours"))), 10 * 60e3);
    const first = win.setTimeout(() => sweep(win, Math.max(1, ctx.opt("hours"))), 60e3);
    scope.add(() => win.clearTimeout(first));

    const panel = doc.createXULElement("panel");
    panel.id = "lumen-archive-panel";
    panel.setAttribute("type", "arrow");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Archived tabs");
    const input = h(doc, "input", { class: "lumen-ar-filter", type: "search", placeholder: "Search archive…", "aria-label": "Search archive" });
    const list = h(doc, "div", { class: "lumen-ar-list", role: "list" });
    const empty = h(doc, "div", { class: "lumen-ar-empty", text: "Nothing archived yet. Tabs you leave alone will gather here." });
    panel.append(h(doc, "div", { class: "lumen-ar" }, [input, list, empty]));
    doc.getElementById("mainPopupSet").append(panel);
    scope.node(panel);

    const ago = t => {
      const m = Math.round((Date.now() - t) / 60e3);
      return m < 60 ? `${m} min` : m < 1440 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`;
    };
    const render = () => {
      const q = input.value.trim().toLowerCase();
      const items = archive.filter(a => !q || `${a.title} ${a.url}`.toLowerCase().includes(q)).slice(0, 200);
      list.replaceChildren(...items.map(a => h(doc, "div", { class: "lumen-ar-item", role: "listitem" }, [
        h(doc, "button", {
          class: "lumen-ar-open", title: a.url,
          onclick: () => {
            archive = archive.filter(x => x !== a);
            save();
            gB.selectedTab = gB.addTab(a.url, { triggeringPrincipal: systemPrincipal() });
            panel.hidePopup();
          },
        }, [
          a.icon ? h(doc, "img", { src: a.icon, alt: "" }) : h(doc, "span", { class: "lumen-ar-noicon" }),
          h(doc, "span", { class: "lumen-ar-title", text: a.title || a.url }),
          h(doc, "span", { class: "lumen-ar-time", text: ago(a.time) }),
        ]),
        h(doc, "button", { class: "lumen-ar-forget", "aria-label": `Forget ${a.title}`, text: "✕", onclick: e => {
          const row = e.target.closest(".lumen-ar-item");
          archive = archive.filter(x => x !== a);
          save();
          const anim = animate(row, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateX(20px)" }], { duration: 160 });
          anim ? (anim.onfinish = render) : render();
        } }),
      ])));
      empty.hidden = archive.length > 0;
    };
    input.addEventListener("input", render);
    scope.listen(panel, "popupshowing", () => { input.value = ""; render(); });
    scope.listen(panel, "popupshown", () => input.focus());
  },
};
