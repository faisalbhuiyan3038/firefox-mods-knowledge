// firefox-mods-knowledge loader (the first line of an autoconfig file must be a comment).
// >>> fmk-loader-begin
// Imports the shared loader from <profile>/chrome/fmk (kits + uc.js scripts; see loader/README.md).
// Everything else lives in the profile, so this block never changes between versions.
// Pattern adapted from MrOtherGuy/fx-autoconfig (MPL-2.0).
// Any uncaught error here makes Firefox refuse to start ("Failed to read the configuration file"),
// so everything is inside try, and errors go to Cu.reportError (`console` is not defined here).
if (!Services.appinfo.inSafeMode) {
  try {
    const manifest = Services.dirsvc.get("UChrm", Ci.nsIFile);
    manifest.append("fmk");
    manifest.append("chrome.manifest");
    if (manifest.exists()) {
      Components.manager.QueryInterface(Ci.nsIComponentRegistrar).autoRegister(manifest);
      ChromeUtils.importESModule("chrome://fmk/content/boot.sys.mjs");
    }
  } catch (e) {
    Cu.reportError(e);
  }
}
// <<< fmk-loader-end
