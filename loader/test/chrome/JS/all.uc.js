// ==UserScript==
// @name  Every chrome window
// @include *
// ==/UserScript==
Services.prefs.setStringPref("fmktest.log", Services.prefs.getStringPref("fmktest.log", "") + "|" + "all:" + location.pathname.split("/").pop());
