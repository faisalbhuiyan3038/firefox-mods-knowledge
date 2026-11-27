// ==UserScript==
// @name  UC_API global
// @onlyonce
// ==/UserScript==
Services.prefs.setStringPref("fmktest.log", Services.prefs.getStringPref("fmktest.log", "") + "|" + "api:" + [UC_API.Windows.getAll().length > 0, UC_API.Prefs.get("userChromeJS.scriptsDisabled").value, UC_API.Scripts.getScriptData("main.uc.js").name, typeof UC_API.Runtime.restart].join(","));
