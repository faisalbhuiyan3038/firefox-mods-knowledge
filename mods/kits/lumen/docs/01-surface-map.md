# Phase 1 — What can be changed, and how to keep it working

Probed live on **Firefox 160.0.1** (incognifox, Windows 11, Mica on) and **Nightly 163.0a1** (Marionette harness, clean profile). Chrome anatomy, element ids and the tab's inner structure are identical in both, so selectors below are safe for at least the next release train.

## Compatibility rules (learned by testing, not assumed)

| Rule | Why |
|---|---|
| **Theme through design tokens first.** `chrome://global/skin/design-system/tokens-shared.css` defines 538 `--*` tokens (space, radius, font, button, panel, popup, sidebar, toolbar, card, input, focus…). Overriding a token restyles every surface that uses it, and token names survive refactors far better than selectors. | Nova (since Fx 152) moved almost all chrome and in-content styling onto these tokens. |
| **userChrome.css is a *user* sheet — normal rules lose to Firefox's own author sheets.** Use `!important` for property overrides; plain declarations are enough only for custom properties nobody else sets. | `getMatchingCSSRules` on a menuitem: our rule sat *before* `menu.css` in cascade order. |
| **`::part()` from userChrome.css does not reach popups.** `menupopup::part(content)` never matched. Style popups through `--panel-*` variables on `menupopup`/`panel` instead. | Tested on `#contentAreaContextMenu`. `--panel-border-radius` worked; `::part` outline did not. |
| **Context-menu items are not all direct children** (the back/forward/reload row is a `menugroup`). Use descendant selectors. | |
| **Popups are native widgets** — not in `drawWindow` screenshots. Verify popups with `getComputedStyle`, or an OS-level capture. | |
| **Prefer attributes and custom elements over class chains.** `[busy]`, `[selected]`, `[pending]`, `tab-group`, `sidebar-main`, `tab-split-view-wrapper` are public-ish contracts; deep `.class > .class` chains churn. | |
| **JS: never patch Firefox functions; observe.** Use events (`TabOpen`, `TabAttrModified`, `popupshowing`), `MutationObserver`, `CustomizableUI` listeners and prefs. VivaldiFox's `Scope` teardown pattern already does this. | Zero monkey-patching = survives refactors; features fail alone. |

## Modern CSS available in chrome (all verified `true` on 160)

`:has()`, nesting, `@scope`, container queries, `@starting-style`, `transition-behavior: allow-discrete`, `@property`, anchor positioning + `position-try-fallbacks`, `document.startViewTransition`, scroll-driven animations (`animation-timeline`), `color-mix()`, relative colours (`oklch(from …)`), `light-dark()`, `backdrop-filter`, `linear()` easing, `text-wrap: balance`, `field-sizing`.
Not available: `interpolate-size`, `calc-size()` (animate heights with grid `0fr→1fr` instead).

## Surface inventory

Each line: **surface** — hook — method — risk (L/M/H).

### Window frame and toolbars
- **Title bar / tab strip** — `#TabsToolbar`, `[customtitlebar]`, `[windowsmica]`, `[sizemode]` — CSS — L
- **Mica / translucency** — `widget.windows.mica` (window), `widget.windows.mica.popups` (popups, currently 2=auto), `browser.tabs.allow_transparent_browser` — prefs + CSS transparent backgrounds — M (Windows-only)
- **Nav bar** — `#nav-bar`, `#nav-bar-customization-target > *` — CSS; add/move widgets via `CustomizableUI` — L
- **Toolbar buttons** — `--toolbarbutton-*` tokens, `toolbarbutton-icon` — CSS — L
- **Bookmarks bar** — `#PersonalToolbar`, `browser.toolbars.bookmarks.visibility` — CSS — L
- **Menu bar** — `#toolbar-menubar` — CSS — L
- **Compact density** — `browser.uidensity`, `browser.compactmode.show`, `browser.compactmode.auto.threshold` — prefs — L

### Tabs
- **Tab anatomy (same in 160 and 163):** `.tab-stack > .tab-background, .tab-context-line, .tab-loading-burst, .tab-group-line, .tab-content > (.tab-icon-stack > .tab-throbber, .tab-icon-pending, .tab-icon-image, overlays) , moz-button.tab-audio-button, .tab-label-container, .tab-note-icon, .tab-close-button` — CSS — L/M
- **Throbber / loading indicator** — `.tab-throbber[busy]`, `[progress]`, `.tab-loading-burst[bursting]` — CSS keyframes (tested: replaced with a ring spinner) or JS progress (`nav.progress` in VivaldiFox) — L
- **Tab groups** — `tab-group`, `.tab-group-line`, `tab-group[collapsed]` — CSS + `gBrowser.addTabGroup` — M
- **Split view** — `tab-split-view-wrapper`, `browser.tabs.splitView.enabled` — CSS — M (new, moving)
- **Vertical tabs / sidebar** — `sidebar-main` (custom element), `sidebar.revamp`, `sidebar.verticalTabs`, `sidebar.visibility` — CSS + prefs — M
- **Tab hover preview** — `#tab-preview-panel`, `browser.tabs.hoverPreview.*` — CSS — M
- **Tab notes** (new) — `#tabNotePanel`, `#tab-note-preview-panel`, `.tab-note-icon` — CSS — H (very new)

### Address bar
- **Urlbar** — `#urlbar`, `.urlbar-background`, `.urlbar-input-container`, `[breakout-extend]`, `[focused]` — CSS — M
- **Unified search button** — `moz-button.searchmode-switcher` — CSS — M
- **Identity / trust panel** — `.identity-box-button`, `browser.urlbar.trustPanel.featureGate` — CSS — M
- **Results view** — `.urlbarView`, `.urlbarView-row`, `.search-one-offs` — CSS — M
- **Domain highlight** — 160 raised domain contrast natively; style via `#urlbar-input` selection colors — L

### Menus and panels
- **85–87 named popups** (context menus, tab menu, places, app menu, downloads, extensions, etc.) — tokens `--panel-*`, `--popup-*`, `--panel-menuitem-*` on `menupopup`/`panel` — L
- **Context menu entry animation** — `menupopup[open]`, `@starting-style`, existing `context-menu-slide-down` in Misc Mods — L/M
- **App menu** — `#appMenu-popup` > `panelmultiview` > `panelview` — tokens + CSS — L
- **Panel sub-view slide** — `panelmultiview` transitions — CSS — M
- **Native menu look on Windows** — popup host has `appearance: auto`; set `appearance: none !important` to own it — M

### Sidebar and side surfaces
- **Sidebar launcher** — `sidebar-main` — CSS custom props on host (shadow root closed to selectors) — M
- **AI chat window** — `#ai-window-box`, `#ai-window-splitter`, `#ai-window-toggle`, `browser.ml.chat.*` — CSS/prefs (hide or restyle) — M
- **Mini Window** (new in 160) — new feature, early; theme via tokens only — H

### In-content pages (userContent.css with `@-moz-document`)
- **Settings** — fully `moz-*` components: `setting-pane`, `setting-group`, `setting-control`, `moz-card`, `moz-box-item`, `moz-box-group`, `moz-toggle`, `moz-page-nav` — restyle by tokens (`--card-*`, `--button-*`, `--input-*`, `--border-radius-*`, `--font-*`) — L
- **New tab / home** — about:newtab (activity stream; wallpapers enabled) — CSS or a replacement start page (VivaldiFox `startpage`) — M
- **Add-ons manager** — about:addons, `browser.aboutaddons.novaThemesPickerEnabled` — tokens — L
- **Downloads, history (Library), about:privatebrowsing, error pages, reader view, PDF.js (`pdfjs.enableNova`)** — tokens — L/M
- **DevTools** — already covered by Halo / devtools-refined — L

### Typography
- `--font-family-*`, `--font-size-*`, `--font-weight-*` tokens; `font.name.*` prefs for page defaults; `@font-face` from `chrome://<kit>/content/fonts/` (Halo already bundles fonts this way) — L

### Motion
- Page transitions (existing uc.js), view transitions inside chrome (`document.startViewTransition` works), `@starting-style` for popups/panels, `prefers-reduced-motion` must gate everything — L

### Behaviour (JS)
- Commands, keys, gestures, panels, workspaces, sessions, tiling — already in VivaldiFox's core (`Commands`, `Panels`, `Scope`, `Store`, `toast`). New mods reuse its loader pattern instead of inventing another one.

## Gaps you didn't list (worth deciding on)

1. **Accessibility & reduced motion** — every animation needs a `prefers-reduced-motion` fallback and focus rings must stay visible.
2. **Light/dark + user theme colours** — use `light-dark()` and keep `lwtheme` (installed themes) working rather than hard-coding colours.
3. **High-contrast mode** — `@media (forced-colors: active)` must fall back to system colours.
4. **RTL** — use logical properties (`margin-inline`, `inset-inline`).
5. **Private windows / containers** — distinct accent so the user knows where they are.
6. **Compatibility with VivaldiFox & PiP Plus** — they share the loader; the rework must not collide (prefix everything `lumen-`).
7. **Update canary** — a startup self-check that reports missing hooks (VivaldiFox already marks failed features; reuse it).
8. **Performance** — `backdrop-filter` on large surfaces costs GPU; make blur optional.
9. **Popup capture in tests** — native popups need OS screenshots for visual review.
