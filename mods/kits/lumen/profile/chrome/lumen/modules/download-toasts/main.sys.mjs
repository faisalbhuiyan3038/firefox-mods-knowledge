/* MPL-2.0. Download toasts: finished (or failed) downloads show a toast with
 * actions; the downloads panel no longer pops open (native pref while on). */
import { toast } from "../../core/ui.sys.mjs";

const { Downloads } = ChromeUtils.importESModule("resource://gre/modules/Downloads.sys.mjs");

export default {
  async start(scope) {
    const list = await Downloads.getList(Downloads.ALL);
    const known = new WeakSet();
    const win = () => Services.wm.getMostRecentWindow("navigator:browser");
    const name = d => PathUtils.filename(d.target.path || "") || "Download";
    const view = {
      onDownloadAdded(d) { if (d.stopped) known.add(d); }, // finished before we started: no toast
      onDownloadChanged(d) {
        const w = win();
        if (!w || known.has(d) || !d.stopped) return;
        if (d.succeeded) {
          known.add(d);
          const icon = `moz-icon://${PathUtils.toFileURI(d.target.path)}?size=16`;
          toast(w, `Downloaded ${name(d)}`, {
            icon, ms: 6000,
            actions: [
              { label: "Open", run: () => d.launch().catch(console.error) },
              { label: "Show in folder", run: () => d.showContainingDirectory().catch(console.error) },
            ],
          });
        } else if (d.error && !d.canceled) {
          known.add(d);
          toast(w, `Download failed: ${name(d)}`, { ms: 8000, actions: [{ label: "Retry", run: () => { known.delete(d); d.start().catch(console.error); } }] });
        }
      },
    };
    await list.addView(view);
    scope.add(() => list.removeView(view));
  },
};
