// ==UserScript==
// @name  Early
// @loadOrder 5
// ==/UserScript==
Services.prefs.setStringPref("fmktest.log", Services.prefs.getStringPref("fmktest.log", "") + "|" + "early");
