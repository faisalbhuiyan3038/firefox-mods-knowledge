# Smart Window for Zen

Brings Firefox's Smart Window (an AI assistant beside your tabs) to Zen Browser. Zen ships all of its code but keeps it switched off and hides its button; this kit turns it on and fits it into Zen.

| | |
|---|---|
| **Type** | kit (privileged JS + CSS, on the [shared loader](../../../loader/README.md)) |
| **Category** | Kits |
| **Zen** | Only |
| **Tested on** | Zen 1.28b (Firefox 162.0.2), Windows 11: automated checks in `loader/test/zen.mjs` on 2027-01-01, and by hand with Mozilla's service on 2026-12-30 (chat, page reading, web search, memories, form fill, tab grouping) |
| **Author** | [faisalbhuiyan3038](https://github.com/faisalbhuiyan3038) |

![Zen with the Smart Window assistant beside a page](screenshot.png)

## What you get

- **A switcher** at the bottom of Zen's sidebar, which turns a window into a Smart Window and back. The app menu has the same choice for new windows.
- **New Tab opens the chat page** in a Smart Window. Other windows keep Zen's floating address bar.
- **The assistant beside a page**, as a rounded panel you can resize. It can read the page and your open tabs when you ask about them.
- **Organize Tabs**, which suggests tab groups and closes duplicates.
- **Your spaces' colours** behind the chat pages.
- **Shared spaces and tabs.** A chat keeps its messages when you open it from another Zen window, or close the window it was in.
- **Settings → AI controls**, where you choose the model, manage memories, or block AI features.
- **"Use Smart Window by default"** in those settings works in Zen: if no window came back as a Smart Window, the first one becomes one.

## Privacy

Smart Window is Mozilla's service, and Mozilla asks you to sign in and accept its terms the first time. The kit adds no servers and no tracking of its own.

- Your messages, and the pages and tabs the assistant reads to answer them, go to Mozilla's service, or to the server you set under **AI controls → Smart Window settings → Custom**.
- Organize Tabs sorts tabs on your computer, but sends their titles to that service to name the groups.
- While the assistant is open, it also sends the titles and addresses of tabs to suggest questions.
- To stop all of it, block it under **AI controls** or remove the kit.

## Install

Use the [installer](../../../docs/getting-started/install-mods.md): choose Zen at the top right, switch on **Smart Window for Zen** and press **Apply**. By hand, close Zen first.

Windows, from an **Administrator** PowerShell:

```powershell
.\install\install.ps1 -ListProfiles
.\install\install.ps1 -ProfileDir "$env:APPDATA\zen\Profiles\<your profile>"
```

Linux and macOS:

```sh
install/install.sh --zen <Zen folder that contains defaults/> --profile <your profile folder>
```

`-Uninstall` / `--uninstall` removes the kit and keeps your chats and memories. To switch it off without removing it, use **Settings → Smart Window for Zen**.

## Known issues

- **Monitors** (the assistant watching a page for you) only appear where Mozilla offers them: the US, and Canada and the UK in English. They haven't been tested in Zen.
- Mozilla doesn't save **memories** in a chat that has read a web page. Ask in a new chat.
- **Form fill** is offered in the list under a field (press ↓ if it doesn't open), on `https` pages with at least four fields, and not in France.
- **Tab groups** made in one window don't show as groups in your other Zen windows. The tabs do.
- An **empty** chat page becomes a normal new tab when you view it from a window that isn't a Smart Window. Chats with messages stay.
- It relies on some of Zen's internals. If a Zen update changes one, that part stops and the rest keeps working; the loader records the error.

## How it works

[`boot.sys.mjs`](profile/chrome/zensmartwindow/boot.sys.mjs) copies and patches nothing of Mozilla's. It sets three default prefs, undoes the places where Zen gets in the way (each is described above its function), and restores Zen when switched off. `node loader/test/zen.mjs` checks it without an account.

## Changes

- **2027-01-01:** switching quickly between two Zen windows could leave a chat blank, and closing one of them then lost it. Chats now move with you every time, and keep their messages.

License: [MPL-2.0](LICENSE).
