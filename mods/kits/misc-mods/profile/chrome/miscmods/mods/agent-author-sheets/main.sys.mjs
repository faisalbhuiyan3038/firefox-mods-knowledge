/* Agent & Author Sheets, after MrOtherGuy's scripts for fx-autoconfig. */
import { loadSheet } from "chrome://fmk/content/kit.sys.mjs";
import { globalSheet } from "../../core/sheets.sys.mjs";
import { everyWindow } from "../../core/windows.sys.mjs";

/** chrome:// address of a file in <profile>/chrome/resources/, or null when it isn't there. */
function resource(name) {
  const file = Services.dirsvc.get("UChrm", Ci.nsIFile);
  file.append("resources");
  file.append(name);
  return file.exists() ? "chrome://userchrome/content/" + name : null;
}

export default {
  start(scope) {
    const agent = resource("userChrome.ag.css"), author = resource("userChrome.au.css");
    if (agent) globalSheet(scope, agent, "AGENT_SHEET");
    if (author) everyWindow(scope, (win, own) => own.add(loadSheet(win, author, "miscmods:agent-author-sheets")));
  },
};
