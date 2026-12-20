# Extensions on Extension Pages

Extensions also work on other extensions' pages (`moz-extension://…`), such as a video player, reader or PDF viewer that another extension opens in a tab. Audio effects, dark modes, translators and other page tools then work there as they do on websites.

| | |
|---|---|
| **Type** | uc.js |
| **Category** | Pages and media |
| **Tested on** | Firefox 162.0.1, Windows 11 (live, with test extensions: content scripts run in the page, its iframes and toolbar popups; `runtime.sendMessage`, `storage`, `tabs.sendMessage` and Web Audio on the page's `<audio>` work; `tabs.executeScript` and `insertCSS` work; an extension without access to all sites is still refused; background pages are left alone) |

## Why it's needed

Firefox keeps each extension off every other extension's pages. Content scripts are never matched against `moz-extension://` addresses, and `tabs.executeScript`, `insertCSS` and `scripting.executeScript` fail with "Missing host permission for the tab". So on extension A's `video-player.html`, extension B does nothing. Mozilla is tightening this further, so there is no setting for it ([MDN](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/content_scripts), [Firefox 149–152 changes](https://blog.mozilla.org/addons/2026/04/23/webextensions-api-changes-firefox-149-152/)).

## What it does

In each content process, the mod watches new extension pages. It runs the other extensions' content scripts through Firefox's own content-script code, so they get the usual sandbox, `run_at` timing and `browser.*` APIs. It also lets `executeScript`, `insertCSS` and `removeCSS` through on those pages.

An extension is let in only where it could already run on any website:

- its content script would run on `https://example.com/` (this includes the host permission check for Manifest V3), or
- for `executeScript` and `insertCSS`: it has access to all sites, or you clicked its button on that tab (`activeTab`).

Scripts for specific sites (say, only YouTube) don't run on extension pages. An extension's own pages are left to Firefox, and so are background pages. Private windows follow each extension's "Run in Private Windows" setting.

## Install

The [installer](../../../docs/getting-started/install-mods.md) does all of this for you: switch the mod on and press **Apply**. By hand:

1. Set up the repo's [shared loader](../../../loader/README.md) once (it runs uc.js scripts; fx-autoconfig works too).
2. Copy `extensionsOnExtensionPages.sys.mjs` into `<profile>/chrome/JS/`.
3. Restart Firefox. Extension pages that were already open need a reload.

## Leave extensions out

A page tool that runs on another extension's page can read that page. That includes a password manager's vault or a wallet. To keep extensions out, set this pref in `about:config` (String) to a comma-separated list of extension IDs:

`uc.extensions-on-extension-pages.exclude`

A listed extension's pages get no other extensions, and a listed extension runs on no extension page. The change applies from the next page load. Extension IDs are listed in `about:debugging#/runtime/this-firefox`.

## Known issues

- [Lumen](../../kits/lumen/README.md) has the same feature as its *Extensions on extension pages* module, which you can switch on and off live. Use one of the two.
- It relies on Firefox internals (`ExtensionContent`'s content-script class). A Firefox update can break it. The Browser Console then shows `[extensionsOnExtensionPages]` errors, and extension pages go back to Firefox's normal behaviour.
- It only helps extensions that work through content scripts or `executeScript`, which is how page tools (audio effects included) work in Firefox.
