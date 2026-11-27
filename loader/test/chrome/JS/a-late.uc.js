// ==UserScript==
// @name  Late
// @loadOrder 20
// ==/UserScript==
Services.prefs.setStringPref("fmktest.log", Services.prefs.getStringPref("fmktest.log", "") + "|" + "late");
