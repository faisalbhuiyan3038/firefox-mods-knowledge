// ==UserScript==
// @name  Window module
// @onlyonce
// ==/UserScript==
import { Windows } from "chrome://userchromejs/content/uc_api.sys.mjs";
Services.prefs.setStringPref("fmktest.log", Services.prefs.getStringPref("fmktest.log", "") + "|" + "module:" + typeof gBrowser + "," + Windows.isBrowserWindow(window));
