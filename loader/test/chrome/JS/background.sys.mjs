// ==UserScript==
// @name  Background module
// ==/UserScript==
Services.prefs.setStringPref("fmktest.log", Services.prefs.getStringPref("fmktest.log", "") + "|" + "background");
