// ==UserScript==
// @name           Main only
// @description    Default @include: the browser window.
// ==/UserScript==
Services.prefs.setStringPref("fmktest.log", Services.prefs.getStringPref("fmktest.log", "") + "|" + "main:" + typeof gBrowser);
