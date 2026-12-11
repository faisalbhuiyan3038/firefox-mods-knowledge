# Install mods, step by step

You paste one line into a terminal once. A page opens in your web browser; there you switch mods on, press **Apply** and restart Firefox. You need no coding, no Git and no Python setup.

- [Windows](#windows) · [macOS](#macos) · [Linux](#linux)
- [Using the page](#using-the-page)
- [The permission prompt](#the-permission-prompt)
- [Update your mods](#update-your-mods)
- [After a Firefox update](#after-a-firefox-update)
- [Portable Firefox, other profiles](#portable-firefox-other-profiles)
- [Remove everything](#remove-everything)
- [If something goes wrong](#if-something-goes-wrong)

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

**Snap and Flatpak:** Firefox's program folder is read-only in those packages. **Look tweaks** (CSS) work, because they live in your profile. **Features** and **Kits** need the loader in the program folder, so the page switches them off there. For those, use the Firefox from [mozilla.org](https://www.mozilla.org/firefox/) or your distribution's regular package.

## Using the page

![The Firefox Mods page](../images/installer-page.png)

- **Your Firefox** at the top shows the Firefox it found. If you have more than one (say, Firefox and Nightly), pick one from the list.
- **Profile** is the Firefox profile the mods go into. The page picks the one that Firefox opens by default (marked *this Firefox's own*). Mods are per profile: another profile stays untouched.
- **Features** are uc.js mods that add things to Firefox. **Kits** are bigger packages, such as Lumen and VivaldiFox. **Look tweaks** are small visual changes in CSS, the safest kind.
- Flip a switch to turn a mod on. A mod with several styles (Tab Throbbers, DevTools Refined…) has a **Style** list on its card.
- Two mods that change the same parts of Firefox (DevTools Refined and Halo DevTools) can't be on together. The page asks which one you want.
- **Read more** opens the mod's full description, with its settings and known issues.

![A mod's details](../images/installer-details.png)

- Press **Apply** in the bar at the bottom. When it says **Done!**, restart Firefox: close every Firefox window, then open it again. Firefox can stay open while you apply.

![Done](../images/installer-done.png)

If you installed mods from this collection by hand before, the page finds them in the profile and shows them switched on. **Apply** takes them over and updates them.

**Your own files stay yours.** The page writes its `@import` lines in a marked block at the top of `userChrome.css` and `userContent.css`, and remembers every file it adds. Your own rules, your other scripts in `chrome/JS`, and your settings are never touched, and removing mods gives your files back exactly as they were.

## The permission prompt

Features and Kits run on this repo's [loader](../../loader/README.md), which needs a small hook in Firefox's program folder. Firefox usually lives in a folder that belongs to the system, so the **first** time you apply a Feature or Kit, your computer asks for permission:

- **Windows:** a **"Do you want to allow this app to make changes?"** prompt. Press **Yes**.
- **macOS:** your password. If macOS says **"Terminal was prevented from modifying apps on your Mac"**, open **System Settings → Privacy & Security → App Management**, switch on **Terminal** (or the terminal app you use), then press **Apply** again.
- **Linux:** a system password dialog. Without one, the page shows the exact `sudo` command to run instead.

Look tweaks never ask: they only change your profile. Neither does a second Feature, as long as the hook is still in place.

## Update your mods

Open **Firefox Mods** again (or paste the line again): it downloads the newest version of the mods. When a mod you have on has changed, the page says **"Updates are ready"**, names the mods, and the bar shows **N to update**. Press **Update** (or **Apply**), then restart Firefox. Your mods' settings are kept. You don't need to switch anything off and on again.

## After a Firefox update

Your look tweaks, features and kits live in your profile, so updates keep them. If an update or a reinstall replaces Firefox's program folder, the loader's hook can go with it, and Features and Kits stop. Then:

1. Open **Firefox Mods** (Start menu, Desktop icon or apps menu), or paste the line again.
2. The page says **"The loader that runs your Features and Kits is missing from this Firefox"**. Press **Re-apply**.
3. Restart Firefox.

Opening the page again also downloads the newest version of the mods, with any fixes.

## Portable Firefox, other profiles

- **A Firefox somewhere unusual** (portable, or an extra copy): press **Not the right one? Add a Firefox folder** and paste the folder that holds `firefox.exe` (Windows), the app (macOS, e.g. `/Applications/Firefox Nightly.app`) or the folder with the `firefox` program (Linux, e.g. `/opt/firefox`).
- **A profile the page didn't list:** in that Firefox, open `about:support`, copy the path under **Profile Folder**, then press **Add a profile folder** and paste it.

The page remembers both next time.

## Remove everything

1. On the page, press **Remove all mods from this profile** at the bottom (for each profile you modded). Your own CSS, scripts and settings are untouched. The loader's hook leaves Firefox's folder too, unless another profile still uses it.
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
| "We couldn't find Firefox" | Use **Add a Firefox folder** (see above). |
| The wrong profile is picked | Pick it in the **Profile** list. `about:profiles` in Firefox shows which one it's using. |
| A mod doesn't show up after Apply | Restart Firefox fully: close every window, and check no Firefox is left in the task manager. |
| A mod breaks Firefox or looks wrong | Switch it off and Apply, or **Remove all mods**. To get in while it's broken, start Firefox in [troubleshoot mode](https://support.mozilla.org/kb/diagnose-firefox-issues-using-troubleshoot-mode): no mods run there. Then [open an issue](https://github.com/faisalbhuiyan3038/firefox-mods-knowledge/issues/new/choose) and paste what **Details** shows after Apply. |
| "Admin permission was refused" | You pressed No on the permission prompt. Look tweaks are installed anyway; press Apply again and allow it for Features and Kits. On a Mac, see [the permission prompt](#the-permission-prompt). |
| Windows: "running scripts is disabled" | That happens only if you saved the script and ran it as a file. Use the one-line command as written; it doesn't need that setting. |

The installer only downloads from GitHub (this project, and a standalone Python if needed) and python.org (Python on Windows). The page runs on your own computer at `127.0.0.1`, with a private key in its address so no website can control it.
