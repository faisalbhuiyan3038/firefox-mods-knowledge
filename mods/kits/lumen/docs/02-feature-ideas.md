# Phase 2 — Feature ideas

Filtered against what already exists so nothing is built twice:

- **Native in Firefox 160:** split view, tab groups (+ smart groups), vertical tabs with expand-on-hover, tab unload, hover previews, Mini Window, tab notes, reader view, PiP speed.
- **Already in this repo:** VivaldiFox (workspaces, tiling, panels, two-level tabs, sessions, notes, reading list, quick commands, gestures, hibernate, tab trash, status bar, accent from favicon, autohide, start page, capture, QR), PiP Plus, page transitions, slide-down menus, smooth download progress.

Every idea below is a **separate, independent mod** (own switch, own folder, works without the others).

## From other browsers

| # | Mod | Source | What it does | Effort |
|---|---|---|---|---|
| 1 | **Peek** | Arc Peek, Zen Glance | Modifier-click (default Alt) or long-press a link → page opens in a floating card over the current tab. `Esc`/click outside closes; buttons promote it to a tab, a split, or Mini Window. Background dims and blurs. | L |
| 2 | **Tab Overview** | Safari, Exposé | One shortcut shows every tab as a thumbnail grid, grouped by tab group, type-to-filter, arrows + Enter to jump, middle-click to close. | M |
| 3 | **Tab Islands** | Opera | Tabs opened from a page auto-join a native tab group with their opener; the island collapses when you leave it. | M |
| 4 | **Auto-archive** | Arc | Unpinned tabs idle for N hours close into a searchable archive (title, URL, favicon, time). Restore with one click. | M |
| 5 | **Pinned home** | Arc | A pinned tab remembers its URL; a button (or double-click) brings it back home after you've wandered off. | S |
| 6 | **Boosts** | Arc | Per-site custom CSS (and optional "zap element") with a live editor in a panel; saved per domain. | M |
| 7 | **Now Playing** | Arc, Edge | Toolbar pill showing the tab playing media with play/pause, next, mute, jump-to-tab. | S |
| 8 | **Little Things** | Arc | `Ctrl+Shift+C` copies the clean URL with a toast; "copied link? open it" chip; copy as Markdown. | S |

## Mine

| # | Mod | What it does | Effort |
|---|---|---|---|
| 9 | **Reading Ring** | A thin progress ring around each tab's favicon shows how far you've scrolled that page. Cheap: content script reports a fraction, CSS conic-gradient draws it. | S |
| 10 | **Undo Toast** | Closing a tab (or a group) shows a small toast with *Undo* for 5 s, instead of hunting through history. | S |
| 11 | **Key Hints** | Hold `Ctrl` for 600 ms → shortcut badges appear on toolbar buttons and a cheat sheet of common shortcuts fades in. | S |
| 12 | **Download Toasts** | Finished downloads appear as a toast with *Open*, *Show in folder*, and a thumbnail for images; the downloads panel stays shut. | S |
| 13 | **Focus Session** | Start a 25/50-min session: hides tabs that aren't in the current group, blocks a user list of distracting sites with a calm interstitial, shows a timer ring on the toolbar. | M |
| 14 | **Smart Throbber** | Loading indicator that tells the truth: indeterminate ring while connecting, a filling ring with real progress while loading, a quick burst on done, a red notch on error. | S |

## Recommended first batch

1, 2, 9, 10, 14 (high value, low risk), then 7, 12, 11, 5. 3, 4, 6, 13 last (they touch more of the browser).

## Skipped on purpose

Built-in AI side panels (Firefox has its own), ad blocking, sync, mail/calendar, Easels, AI tab tidying (native smart groups exist).
