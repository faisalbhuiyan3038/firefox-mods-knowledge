# Install mods, step by step

You paste one line into a terminal once. A page opens in your web browser; there you switch mods on, press **Apply** and restart Firefox. You need no coding, no Git and no Python setup.

- [Windows](#windows) · [macOS](#macos) · [Linux](#linux)
- [Using the page](#using-the-page)
- [Switch on a kit's features](#switch-on-a-kits-features)
- [Switch other mods on and off](#switch-other-mods-on-and-off)
- [Change a mod's settings](#change-a-mods-settings)
- [The permission prompt](#the-permission-prompt)
- [Update your mods](#update-your-mods)
- [After a Firefox update](#after-a-firefox-update)
- [Portable Firefox, other profiles](#portable-firefox-other-profiles)
- [Remove everything](#remove-everything)
- [If something goes wrong](#if-something-goes-wrong)
- [What the installer connects to](#what-the-installer-connects-to)

## Windows

1. Open the **Start** menu, type `PowerShell` and press **Enter**. A blue or black window opens.
2. Copy this line, right-click inside the window to paste it, and press **Enter**:

   ```powershell
   irm https://raw.githubusercontent.com/faisalbhuiyan3038/firefox-mods-knowledge/main/install.ps1 | iex
   ```

3. It downloads the mods into `%LOCALAPPDATA%\firefox-mods`. If you don't have Python, it also downloads Python's official no-install version from python.org into that folder. Nothing is installed system-wide.
4. It asks **Add "Firefox Mods" to your Start menu?** Press **Enter** for yes. Next time, open **Firefox Mods** from the Start menu instead of pasting the line.
5. The Firefox Mods page opens in your browser. Leave the PowerShell window open while you use it; it closes when you close the page.

## macOS

1. Open **Terminal**: press **⌘ Space**, type `Terminal`, press **Enter**.
2. Paste this line and press **Enter**:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/faisalbhuiyan3038/firefox-mods-knowledge/main/install.sh | sh
   ```

3. It downloads the mods into `~/Library/Application Support/firefox-mods`. If your Mac has no working Python, it downloads a private copy into that folder (about 20 MB) instead of asking you to install developer tools.
4. It asks whether to put a **Firefox Mods** icon on your Desktop. Press **Enter** for yes. Next time, double-click that icon instead of pasting the line.
5. The Firefox Mods page opens in your browser. Leave Terminal open while you use it.

## Linux

1. Open a terminal (often **Ctrl+Alt+T**).
2. Paste this line and press **Enter**:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/faisalbhuiyan3038/firefox-mods-knowledge/main/install.sh | sh
   ```

3. It downloads the mods into `~/.local/share/firefox-mods`, uses your system's Python 3 (or downloads a private copy if there is none), and offers to add **Firefox Mods** to your applications menu.

**Snap and Flatpak:** Firefox's program folder is read-only in those packages. CSS mods work, because they live in your profile. Script mods and kits need the loader in the program folder, so the page doesn't let you switch them on there. For those, use the Firefox from [mozilla.org](https://www.mozilla.org/firefox/) or your distribution's regular package.

## Using the page

![The Firefox Mods page](../images/installer-page.png)

- **At the top right** are the Firefox it found and the profile the mods go into. Press one to pick another, or to add a folder. The page starts with the profile Firefox opens by default (marked *This Firefox's own*). Mods are per profile: another profile stays untouched.
- **On the left** are the categories. **Switched on** lists what you have, and the search box finds mods by name, description or setting. **Kits** are bigger packages, such as Lumen and VivaldiFox.
- **Tick a mod** to turn it on. Click its name to see a picture, its settings, what it was checked on and its description. Where there's a slider under the picture, drag it to compare Firefox without and with the mod.
- A mod with several looks (Tab Throbbers, DevTools Refined…) has a **Style** list.
- Two mods that change the same parts of Firefox (DevTools Refined and Halo DevTools) can't be on together. Turning one on turns the other off, and the bar at the bottom says so.
- **Nothing changes until you press Apply.** **Review** shows your mods now beside your mods after a restart. **Undo** puts your choices back.

![Review: now beside after a restart](../images/installer-review.png)

- Press **Apply**. When it says **Your mods are in**, restart Firefox: close every Firefox window, then open it again. Firefox can stay open while you apply.

![Done](../images/installer-done.png)

- **Mods you installed by hand** from this collection show up switched on. **Apply** takes them over and updates them; turning one off removes its files. Either way, a copy of any file that differs goes into `chrome/firefox-mods-backup` in your profile.
- **Your own files stay yours.** The page writes its `@import` lines in a marked block at the top of `userChrome.css` and `userContent.css`, and remembers every file it adds. Your own rules, your other scripts in `chrome/JS` and your settings are never touched, and removing mods gives your files back exactly as they were.

## Switch on a kit's features

Lumen and VivaldiFox install with every feature off, so Firefox looks the same at first. After the restart:

1. In Firefox, open the menu (☰) and choose **Settings**.
2. Click **Lumen** or **VivaldiFox** near the bottom of the sidebar.
3. Switch on what you want. Changes take effect right away.

PiP Plus and Halo DevTools are on as soon as Firefox restarts. They have their own entries in the same sidebar.

## Switch other mods on and off

CSS and script mods share one page: in Firefox, open **Settings** and click **Misc Mods** near the bottom of the sidebar. They are all on at first.

- **Styles** change right away.
- **Scripts** change after a restart. A **Restart…** button appears when one is needed. Scripts you put in `chrome/JS` yourself are listed too.

The page comes with the loader, so you have it once a script mod or a kit is installed. With only CSS mods there is no such page; switch those on and off in the installer. If you installed your mods before this page existed, press **Apply** once and restart Firefox.

A mod you switch off here stays installed, so the installer still shows it switched on. If you use the real fx-autoconfig, it runs the scripts and only styles are listed.

## Change a mod's settings

![A mod's settings](../images/installer-details.png)

Some mods have a **Settings** section in their details: the tab height, the lockout time, the style of a transition. Change a value, press **Apply** and restart Firefox. Your values are kept when you apply again or a mod is updated. **Default** puts the original value back.

- A value you set for a script mod is set again each time Firefox starts, so change it on this page from then on, not in `about:config`. Settings you never touch here stay free.
- Kits are set up in Firefox itself: open **Settings** and click the kit's name in the sidebar.
- You don't need to edit a mod's files any more. If you do, the mod shows **Edited by you**, and the next Apply moves your version into `chrome/firefox-mods-backup` in your profile before it puts the original back.

## The permission prompt

Script mods and kits run on this repo's [loader](../../loader/README.md), which needs a small hook in Firefox's program folder. Firefox usually lives in a folder that belongs to the system, so the **first** time you apply one of them, your computer asks for permission:

- **Windows:** a **"Do you want to allow this app to make changes?"** prompt. Press **Yes**.
- **macOS:** your password. If macOS says **"Terminal was prevented from modifying apps on your Mac"**, open **System Settings → Privacy & Security → App Management**, switch on **Terminal** (or the terminal app you use), then press **Apply** again.
- **Linux:** a system password dialog. Without one, the page shows the exact `sudo` command to run instead.

CSS mods never ask: they only change your profile. Neither does a second script mod or kit, as long as the hook is still in place.

## Update your mods

1. Open **Firefox Mods** again (or paste the line again). It downloads the newest version of the mods, or says nothing is new and skips the download.
2. When a mod you have on has changed, a bar at the top names it. Press **Apply**, then restart Firefox.

Your settings are kept, and you don't need to switch anything off and on again.

## After a Firefox update

Your mods live in your profile, so updates keep them. If an update or a reinstall replaces Firefox's program folder, the loader's hook can go with it, and script mods and kits stop. Then:

1. Open **Firefox Mods** (Start menu, Desktop icon or apps menu), or paste the line again.
2. The page says **"The loader that runs some of your mods is missing from this Firefox"**. Press **Re-apply**.
3. Restart Firefox.

Opening the page again also downloads the newest version of the mods, with any fixes.

## Portable Firefox, other profiles

- **A Firefox somewhere unusual** (portable, or an extra copy): press the Firefox at the top right, then **Add a Firefox folder**, and paste the folder that holds `firefox.exe` (Windows), the app (macOS, e.g. `/Applications/Firefox Nightly.app`) or the folder with the `firefox` program (Linux, e.g. `/opt/firefox`).
- **A profile the page didn't list:** in that Firefox, open `about:support`, copy the path under **Profile Folder**, then press the profile at the top right, **Add a profile folder**, and paste it.

The page remembers both next time. The **✕** beside a folder you added takes it off the list; nothing in the folder changes.

## Remove everything

1. On the page, open **Options → Remove all mods** (for each profile you modded). Your own CSS, scripts and settings are untouched. The loader's hook leaves Firefox's folder too, unless another profile still uses it.
2. Delete the Firefox Mods folder:
   - Windows: `%LOCALAPPDATA%\firefox-mods` (paste that into File Explorer's address bar)
   - macOS: `~/Library/Application Support/firefox-mods`
   - Linux: `~/.local/share/firefox-mods`
3. Delete the shortcut: **Firefox Mods** in the Start menu, `Firefox Mods.command` on the Mac Desktop, or `~/.local/share/applications/firefox-mods.desktop` on Linux.

## If something goes wrong

| What you see | What to do |
|---|---|
| The page didn't open | Copy the address printed in the terminal window into your browser. |
| "The page lost its connection" | The terminal window was closed. Open Firefox Mods again. |
| "We couldn't find Firefox" | Paste its folder there (see above). |
| The wrong profile is picked | Press the profile at the top right and pick another. `about:profiles` in Firefox shows which one it's using. |
| A mod doesn't show up after Apply | Restart Firefox fully: close every window, and check no Firefox is left in the task manager. |
| You installed Lumen or VivaldiFox and nothing changed | Their features start switched off. See [Switch on a kit's features](#switch-on-a-kits-features). |
| A mod breaks Firefox or looks wrong | Switch it off and Apply, or **Remove all mods**. To get in while it's broken, start Firefox in [troubleshoot mode](https://support.mozilla.org/kb/diagnose-firefox-issues-using-troubleshoot-mode): no mods run there. Then [open an issue](https://github.com/faisalbhuiyan3038/firefox-mods-knowledge/issues/new/choose) and paste what **Show details** shows after Apply. |
| "Admin permission was refused" | You pressed No on the permission prompt. CSS mods are installed anyway; press **Re-apply** and allow it for script mods and kits. On a Mac, see [the permission prompt](#the-permission-prompt). |
| Windows: "running scripts is disabled" | That happens only if you saved the script and ran it as a file. Use the one-line command as written; it doesn't need that setting. |

## What the installer connects to

- **Downloads** come only from GitHub (this project, and a standalone Python if needed) and python.org (Python on Windows).
- **The page** runs on your own computer at `127.0.0.1`, with a private key in its address so no website can control it.
