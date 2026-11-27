// ==UserScript==
// @name  Disabled through userChromeJS.scriptsDisabled
// ==/UserScript==
Services.prefs.setStringPref("fmktest.log", Services.prefs.getStringPref("fmktest.log", "") + "|" + "disabled");
