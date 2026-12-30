const sss = Cc["@mozilla.org/content/style-sheet-service;1"].getService(Ci.nsIStyleSheetService);

/** A stylesheet for every document, web pages included, while the scope lives. type: "AGENT_SHEET" or "USER_SHEET". */
export function globalSheet(scope, url, type) {
  const uri = Services.io.newURI(url);
  sss.loadAndRegisterSheet(uri, sss[type]);
  scope.add(() => sss.unregisterSheet(uri, sss[type]));
}
