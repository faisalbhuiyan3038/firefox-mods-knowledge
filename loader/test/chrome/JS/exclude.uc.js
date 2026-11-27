// ==UserScript==
// @name  Everything but main
// @include *
// @exclude main
// ==/UserScript==
Services.prefs.setStringPref("fmktest.log", Services.prefs.getStringPref("fmktest.log", "") + "|" + "exclude:" + location.pathname.split("/").pop());
