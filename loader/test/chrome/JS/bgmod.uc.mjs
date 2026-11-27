// ==UserScript==
// @name  Background uc.mjs
// @backgroundmodule
// ==/UserScript==
Services.prefs.setStringPref("fmktest.log", Services.prefs.getStringPref("fmktest.log", "") + "|" + "bgmod:" + typeof window);
