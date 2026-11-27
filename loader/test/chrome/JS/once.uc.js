// ==UserScript==
// @name  Once
// @onlyonce
// ==/UserScript==
Services.prefs.setStringPref("fmktest.log", Services.prefs.getStringPref("fmktest.log", "") + "|" + "once");
