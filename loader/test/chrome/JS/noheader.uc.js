// A script without a ==UserScript== block runs in the browser window.
Services.prefs.setStringPref("fmktest.log", Services.prefs.getStringPref("fmktest.log", "") + "|" + "noheader");
