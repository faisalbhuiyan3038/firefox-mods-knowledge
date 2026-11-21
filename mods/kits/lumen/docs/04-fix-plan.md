# Lumen fix plan (round 2)

Goal: everything you reported is fixed, Islands and Prism match their concepts, and every fix is proven with **real input and real screen captures**, not synthetic shortcuts.

## Root causes found so far (checked in your test window)

| # | Symptom | Cause |
|---|---|---|
| 1 | Site tint not working | The site colour *is* computed (teal on the Cleveland Clinic page), but Firefox's `<body>` paints its own Nova gradient over the root, so neither theme's frame tint was ever visible. The same thing hid Islands' accent tint. |
| 2 | Ctrl+Shift+Space does nothing | My test used incognifox `press_key`, which injects keys straight into chrome. Real keys go through Windows first, and Ctrl+Shift / Ctrl+Space are Windows input-language hotkeys. **Needs proof with native input.** |
| 3 | Ring overlaps the favicon | The ring is centred on `.tab-icon-stack`, which is 21.5 px wide (it reserves room for overlays), not on the 16 px favicon. |
| 4 | Holding Ctrl shows nothing | Windows key-repeat sends more `Control` keydowns (`repeat: true`); my handler treated them as "another key" and cancelled the timer. My test sent one keydown, so it passed. |
| 5 | Sites list is a one-line field | Every string option renders as `<input type=text>`. |
| 6 | Expand-on-hover breaks things | Lumen adds width transitions to `#sidebar-container` / `sidebar-main`, `overflow: clip`, and auto-hide recomputes its negative margin from a live width. All three fight Firefox's own expand animation. |
| 7 | Settings broken with Prism | The page body got a gradient, while Settings' sticky search header paints `--background-color-canvas`, which leaves a black slab. Button radius 9999px also distorts some controls. |
| 8 | Looks unlike the concepts | Built from intent, never compared side by side with the artboards. |
| 9 | Prism tabs look odd | Full pills at full tab height, Islands-sized group chips turned into huge purple pills, and the selected glow sits outside the tab. |
| 11 | Peek reloads on promote | Peek uses its own `<browser>`; promoting opens the URL again. |

## Step 0 — Better test tool (incognifox), only what we need

Add to `tools/incognifox/server.mjs` (small, reusing its existing chrome bridge):

1. **`press_key`**: new `hold_ms` (sends auto-repeat keydowns with `repeat: true` every 33 ms, like Windows) and a `native` flag that uses `windowUtils.sendNativeKeyEvent`, so keys take the OS path (Windows virtual-key codes; catches layout and hotkey conflicts).
2. **`click`**: `modifiers` (Alt/Shift/Ctrl) and `hold_ms` (long-press), through `window.synthesizeMouseEvent`, which the tool already uses.
3. **`screen_capture`**: an OS-level capture of the Firefox window, through PowerShell `CopyFromScreen`. It includes native popups (context menus, panels), real backdrop blur and Mica, which `drawWindow` screenshots can't show.

These replace the shortcuts in my earlier testing that hid bugs 2, 4 and 11.

## Step 1 — Concept spec and 1:1 comparison

- Open the Claude Design canvas in the built-in browser and capture each concept artboard (Islands, Prism) at 1440 px.
- Write `docs/05-concept-spec.md`: for each concept, every measurable value taken from the artboard source (sizes, radii, gaps, colours, fonts, tab height, address-bar width and height, menu row height, icon-row tiles, group headers, pinned grid, button shapes).
- Add `test/spec-check.js`, a chrome-context script that reads computed styles and rects and reports pass/fail against the spec for each layout.
- Make side-by-side images (concept left, real `screen_capture` right) for top, left and right, and review every difference. Fix until the remaining differences are only ones Firefox can't do, and list those.

Concept items currently missing that this pass adds:
- **Islands:** a pinned-tab icon grid at the top of vertical tabs (style Firefox's native pinned grid). Tab groups as small-caps section headers in vertical mode. Address bar centred (max 620 px, 40 px, radius 12) with a muted path and a bold host. A context-menu top row of tiles (style Firefox's existing back/reload/bookmark `menugroup`). Selected tab: accent fill plus a 1 px accent line. A darker, deeper frame gradient.
- **Prism:** much stronger site-colour radial wash. Round 40 px back and menu buttons. Glass pill tabs at 34 px with inset highlight. Now Playing pill placed at the end of the address bar. Context menu with a 4-tile action row (Peek, Copy link, Split, Save). Menus bloom from the pointer.

## Step 2 — Fixes

1. **Site tint**: make Firefox's `body` background transparent under the theme. Pick the site colour from `theme-color`, otherwise the favicon. Normalise it in OKLCH: clamp lightness and chroma so frames never go muddy or neon, and keep text contrast at 4.5:1 or better. Cross-fade on tab switch. Stale colours are ignored (each page reports with its own load id). Islands defaults to the accent tint, with site tint optional; Prism defaults to site tint.
2. **Overview shortcut**: verify with native keys. If Windows or another app captures the key, change the default to **Ctrl+Alt+Space** (with a conflict check against Firefox's own `<key>`s). Also add a toolbar button and a Tab context-menu entry so the overview never depends on one shortcut.
3. **Reading ring**: anchor it to the favicon box (`inset-inline-start`, 22×22 around the 16 px icon) and verify centring by measurement (ring centre minus icon centre at most 0.5 px) in both orientations, at every density.
4. **Key hints**: ignore `repeat` keydowns. Cancel only on a different key, a mouse press or a blur. Verify with `press_key hold_ms: 900`.
5. **Sites list**: a multi-line textarea, one site per line (commas still accepted), with validation hints. Any option marked `multiline` renders as a textarea.
6. **Expand-on-hover**: remove all Lumen width transitions on the sidebar and leave Firefox's animation alone. The island styles the collapsed strip; the expanded overlay becomes a floating island (radius, shadow, glass) with no layout shift. Auto-hide measures the collapsed width only. **Your choice: auto-hide wins.** While auto-hide is on, Lumen turns off expand-on-hover for that time (restored afterwards), and the edge reveals the full-width sidebar.
7. **Settings with Prism**: a single background colour shared by `body` and `--background-color-canvas`, so headers match. Remove the 9999px button radius. Run a visual pass over every Settings section, Add-ons, New Tab and Downloads in both concepts and both colour schemes.
8. **Prism tabs**: rebuilt to the concept spec (height, inset glass pill, compact group chips, glow inside the tab, close button fits the pill), horizontal and vertical.
9. **Peek, native**: Peek opens a **real background tab**, hidden from the tab strip. Its page is shown in the floating card (Lumen keeps it rendering while hidden, the way Zen's Glance does). **Open in tab** just unhides and selects it: same page, same scroll position, no reload. **Split** puts that tab into a split view. **Close** removes it. Back and forward history comes along.
10. **Fonts, independent of the theme** (your choices): a new **Fonts** module with two pickers.
    - **UI font**: System, Geist, Instrument Sans, Manrope, Sora, Figtree.
    - **Mono font**: System, Geist Mono, IBM Plex Mono, JetBrains Mono, DM Mono, Fragment Mono.
    - **Applies to**: browser UI and Firefox's own pages; websites are untouched.
    - **Font files**: Sora, IBM Plex Mono and Fragment Mono are downloaded from Google Fonts' GitHub repo (OFL) with their licence files; the rest are already in the repo.
    - The theme's "Use concept fonts" option becomes the default only.

## Step 3 — Proof (what "done" means)

For each item: reproduce first with the new tool, then fix, then prove with real input and a `screen_capture`.

- A test matrix run on **Firefox 160 and Nightly 163**: Islands and Prism × top, left and right × light and dark × expand-on-hover on and off × auto-hide on and off. Each cell gets a spec-check plus a capture.
- Regression cases in `mods/kits/lumen/test/` (VivaldiFox harness style), one per item above, run on both browsers.
- Side-by-side concept-versus-real images saved to `docs/results/` and reviewed by me before I report back.
- The test window is left on Islands, top, with a clean state.

## Out of scope

The Ledger, Keel and Quiet concepts; Boosts; changes to VivaldiFox or PiP Plus.
