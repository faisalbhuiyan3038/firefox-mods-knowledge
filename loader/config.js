// firefox-mods-knowledge loader (the first line of an autoconfig file must be a comment).
// >>> fmk-loader-begin
// One loader for every kit and for fx-autoconfig. For each <profile>/chrome/<dir> with a
// chrome.manifest and a boot.sys.mjs: register it, then import chrome://<package>/content/boot.sys.mjs
// (package = folder name; fx-autoconfig's "utils" folder registers "userchromejs", so uc.js loads too).
// Pattern adapted from MrOtherGuy/fx-autoconfig (MPL-2.0). Nothing here changes between mod versions.
// Any uncaught error here makes Firefox refuse to start ("Failed to read the configuration file"),
// so everything is inside try, and errors go to Cu.reportError (`console` is not defined here).
if (!Services.appinfo.inSafeMode) {
  try {
    const chromeDir = Services.dirsvc.get("UChrm", Ci.nsIFile);
    const entries = chromeDir.exists() ? chromeDir.directoryEntries : null;
    const registrar = Components.manager.QueryInterface(Ci.nsIComponentRegistrar);
    while (entries?.hasMoreElements()) {
      const dir = entries.nextFile;
      try {
        const manifest = dir.clone();
        manifest.append("chrome.manifest");
        const boot = dir.clone();
        boot.append("boot.sys.mjs");
        if (!dir.isDirectory() || !manifest.exists() || !boot.exists()) continue;
        registrar.autoRegister(manifest);
        const pkg = dir.leafName === "utils" ? "userchromejs" : dir.leafName;
        ChromeUtils.importESModule(`chrome://${pkg}/content/boot.sys.mjs`);
      } catch (e) {
        Cu.reportError(e);
      }
    }
  } catch (e) {
    Cu.reportError(e);
  }
}
// <<< fmk-loader-end
