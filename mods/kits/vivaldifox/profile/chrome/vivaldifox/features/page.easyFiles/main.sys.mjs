/* MPL-2.0. Easy files (ported from the Vivaldi mod easy-files): clicking a
 * file upload button on a web page first offers your recent downloads and an
 * image on the clipboard, in a popup at the button. "Browse…" opens the
 * normal file dialog, which also opens straight away when there is nothing to
 * offer.
 *
 * - The page side (content.js) cancels the click and asks; the chosen file is
 *   read here with IOUtils and handed to the input as a real File.
 * - Downloads come from Firefox's public Downloads API: finished, still on
 *   disk, at most 5 MB, newest first, matching the input's `accept`, never
 *   executables. Private windows also see private downloads; normal windows don't.
 * - Only http(s) pages; folder pickers and cross-site iframes are left alone.
 */
import { h } from "../../core/ui.sys.mjs";
import { Fx } from "../../core/fx.sys.mjs";
import { contentScript, listen } from "../../core/content.sys.mjs";

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_ITEMS = 12;
const EXECUTABLE = /\.(exe|msi|msix|bat|cmd|com|scr|ps1|vbs|js|jar|sh|app|dmg|pkg|deb|rpm|appimage|lnk)$/i;

const extOf = name => (/\.([^.\\/]+)$/.exec(name)?.[1] || "").toLowerCase();
function mimeOf(name) {
  const ext = extOf(name);
  if (!ext) return "";
  try { return Cc["@mozilla.org/mime;1"].getService(Ci.nsIMIMEService).getTypeFromExtension(ext); } catch { return ""; }
}

/** Does a file (name + mime) satisfy an <input accept="..."> list? */
export function accepts(accept, name, mime) {
  const tokens = String(accept || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  if (!tokens.length) return true;
  const ext = "." + extOf(name);
  mime = (mime || "").toLowerCase();
  return tokens.some(t => (t.startsWith(".") ? t === ext : t.endsWith("/*") ? mime.startsWith(t.slice(0, -1)) : t === mime));
}
if (!accepts("image/*", "a.PNG", "image/png") || accepts(".pdf", "a.png", "image/png") || !accepts("", "x", "") || !accepts(".pdf, .doc", "b.doc", "")) {
  throw new Error("page.easyFiles: accepts() self-check failed");
}

export async function recentDownloads(win, accept) {
  const D = Fx.Downloads;
  const priv = Fx.PrivateBrowsingUtils.isWindowPrivate(win);
  const list = await (await D.getList(priv ? D.ALL : D.PUBLIC)).getAll();
  const out = [];
  for (const d of list.filter(d => d.succeeded && d.target?.path).sort((a, b) => b.startTime - a.startTime)) {
    const path = d.target.path, name = PathUtils.filename(path);
    if (EXECUTABLE.test(name)) continue;
    const mime = d.contentType || mimeOf(name);
    if (!accepts(accept, name, mime)) continue;
    let size;
    try { size = (await IOUtils.stat(path)).size; } catch { continue; } // gone from disk
    if (size > MAX_BYTES || out.some(o => o.path === path)) continue;
    out.push({ kind: "download", path, name, mime, size });
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}

/** A PNG on the clipboard, as { kind, name, mime, bytes }, or null. */
export function clipboardImage(accept) {
  try {
    const cb = Services.clipboard;
    if (!cb.hasDataMatchingFlavors(["image/png"], cb.kGlobalClipboard)) return null;
    const trans = Cc["@mozilla.org/widget/transferable;1"].createInstance(Ci.nsITransferable);
    trans.init(null);
    trans.addDataFlavor("image/png");
    cb.getData(trans, cb.kGlobalClipboard);
    const data = {};
    trans.getTransferData("image/png", data);
    const stream = data.value.QueryInterface(Ci.nsIInputStream);
    const bin = Cc["@mozilla.org/binaryinputstream;1"].createInstance(Ci.nsIBinaryInputStream);
    bin.setInputStream(stream);
    const bytes = new Uint8Array(bin.readByteArray(bin.available()));
    const d = new Date(), p = n => String(n).padStart(2, "0");
    const name = `image_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.png`;
    if (!bytes.length || bytes.length > MAX_BYTES || !accepts(accept, name, "image/png")) return null;
    return { kind: "clipboard", name, mime: "image/png", bytes, size: bytes.length };
  } catch {
    return null;
  }
}

const fmtSize = n => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

export default {
  window(win, scope) {
    const doc = win.document;
    contentScript(scope, win, "page.easyFiles");
    const panel = scope.node(h(doc, "panel", { id: "vfx-easyfiles", type: "arrow", role: "dialog", "aria-label": "Choose a file", noautofocus: "true" }));
    doc.getElementById("mainPopupSet").append(panel);

    let current = null; // { browser, id, done }
    let blobs = [];
    const reply = (browser, id, action, file) => {
      try { browser.messageManager?.sendAsyncMessage("vfx:ef:result", { id, action, file }); } catch {}
    };
    scope.listen(panel, "popuphidden", () => {
      if (current && !current.done) reply(current.browser, current.id, "cancel");
      current = null;
      blobs.forEach(u => URL.revokeObjectURL(u));
      blobs = [];
    });

    async function choose(item) {
      if (!current || current.done) return;
      const req = current;
      req.done = true;
      panel.hidePopup();
      try {
        const bytes = item.bytes || await IOUtils.read(item.path);
        reply(req.browser, req.id, "file", { name: item.name, type: item.mime, bytes, lastModified: Date.now() });
      } catch (e) {
        console.error("[vivaldifox:page.easyFiles]", e);
        reply(req.browser, req.id, "native");
      }
    }

    function row(item) {
      const isImage = /^image\//.test(item.mime);
      const src = item.kind === "clipboard"
        ? (blobs[blobs.length] = URL.createObjectURL(new win.Blob([item.bytes], { type: item.mime })))
        : isImage ? PathUtils.toFileURI(item.path) : `moz-icon://.${extOf(item.name) || "bin"}?size=32`;
      const btn = h(doc, "html:button", { class: "vfx-ef-item", title: item.path || item.name, onclick: () => choose(item) }, [
        h(doc, "html:img", { class: isImage ? "vfx-ef-thumb" : "vfx-ef-icon", src, alt: "" }),
        h(doc, "html:span", { class: "vfx-ef-name", text: item.name }),
        h(doc, "html:span", { class: "vfx-ef-size", text: fmtSize(item.size) }),
      ]);
      return btn;
    }

    listen(scope, win, "vfx:ef:pick", async (data, browser) => {
      if (browser !== win.gBrowser.selectedBrowser) return reply(browser, data.id, "cancel");
      if (current && !current.done) { current.done = true; reply(current.browser, current.id, "cancel"); }
      const req = current = { browser, id: data.id, done: false };
      const clip = clipboardImage(data.accept);
      let downloads = [];
      try { downloads = await recentDownloads(win, data.accept); } catch (e) { console.error("[vivaldifox:page.easyFiles]", e); }
      if (req !== current) return;
      if (!clip && !downloads.length) {
        req.done = true;
        current = null;
        return reply(browser, data.id, "native");
      }
      const section = (title, items) => items.length && h(doc, "html:section", { class: "vfx-ef-section" }, [
        h(doc, "html:h2", { text: title }), ...items.map(row),
      ]);
      panel.replaceChildren(h(doc, "html:div", { class: "vfx-ef-body" }, [
        h(doc, "html:h1", { text: "Choose a File" }),
        section("Clipboard", clip ? [clip] : []),
        section("Recent downloads", downloads),
        h(doc, "html:button", { id: "vfx-ef-browse", class: "vfx-ef-browse", text: "Browse…", onclick: () => {
          if (req.done) return;
          req.done = true;
          panel.hidePopup();
          reply(browser, req.id, "native");
        } }),
      ]));
      if (Number.isFinite(data.x) && Number.isFinite(data.y)) panel.openPopupAtScreen(data.x, data.y, false);
      else panel.openPopup(browser, "overlap");
      win.setTimeout(() => panel.querySelector(".vfx-ef-item")?.focus(), 0);
    });
    scope.add(() => { if (current && !current.done) reply(current.browser, current.id, "native"); });
  },
};
