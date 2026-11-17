// PiP Plus loader (first line of an autoconfig file must be a comment).
// >>> pipplus-begin
// Registers <profile>/chrome/pipplus/chrome.manifest and imports the boot
// module. Same pattern as fx-autoconfig (MPL-2.0), reduced to the minimum.
// Everything else lives in the profile, so this block never needs updating.
if (!Services.appinfo.inSafeMode) {
  try {
    const m = Services.dirsvc.get("UChrm", Ci.nsIFile);
    m.append("pipplus");
    m.append("chrome.manifest");
    if (m.exists()) {
      Components.manager.QueryInterface(Ci.nsIComponentRegistrar).autoRegister(m);
      ChromeUtils.importESModule("chrome://pipplus/content/boot.sys.mjs");
    }
  } catch (e) {
    Cu.reportError(e);
  }
}
// <<< pipplus-end
