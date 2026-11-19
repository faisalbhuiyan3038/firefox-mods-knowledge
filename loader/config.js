// firefox-mods-knowledge loader (the first line of an autoconfig file must be a comment).
// >>> fmk-loader-begin
// One loader for every kit and for fx-autoconfig. For each <profile>/chrome/<dir>/chrome.manifest:
// register it, then import chrome://<package>/content/boot.sys.mjs (package = folder name;
// fx-autoconfig's "utils" folder registers the "userchromejs" package, so uc.js scripts load too).
// Pattern adapted from MrOtherGuy/fx-autoconfig (MPL-2.0). Nothing here changes between mod versions.
if (!Services.appinfo.inSafeMode) {
  const registrar = Components.manager.QueryInterface(Ci.nsIComponentRegistrar);
  const entries = Services.dirsvc.get("UChrm", Ci.nsIFile).directoryEntries;
  while (entries.hasMoreElements()) {
    const dir = entries.nextFile;
    try {
      const manifest = dir.clone();
      manifest.append("chrome.manifest");
      if (!dir.isDirectory() || !manifest.exists()) continue;
      registrar.autoRegister(manifest);
      const pkg = dir.leafName === "utils" ? "userchromejs" : dir.leafName;
      ChromeUtils.importESModule(`chrome://${pkg}/content/boot.sys.mjs`);
    } catch (e) {
      console.error(`fmk-loader: ${dir.leafName}:`, e);
    }
  }
}
// <<< fmk-loader-end
