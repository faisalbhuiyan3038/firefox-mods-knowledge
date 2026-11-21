# Lumen task list

Legend: `[x]` done and tested in real Firefox · `[!]` done with a limitation recorded in the README · `[ ]` open

## Phase 1 – Surface map
- [x] Research and live probes on Firefox 160.0.1 and Nightly 163.0a1 — `docs/01-surface-map.md`

## Phase 2 – Feature ideas
- [x] 14 ideas proposed — `docs/02-feature-ideas.md`; all built except Boosts (dropped by request)

## Phase 3 – Design concepts
- [x] Five concepts on the Claude Design canvas — `docs/03-design-concepts.md`
- [x] Chosen: **Islands** and **Prism**, each for every layout, each with full auto-hide

## Phase 4 – Implementation
### Foundation
- [x] Package on the shared loader (`chrome.manifest`, `boot.sys.mjs`), Scope teardown, live toggling, failure isolation, late-import start
- [x] Settings page (`chrome://lumen/content/options/options.html`, Tools menu)
- [x] Installers (`install.ps1`, `install.sh`): merge with an existing loader, uninstall; merge logic self-checked

### Look
- [x] `theme` — Islands / Prism × top / left / right, scheme, accent, density, gap, radius, glass, bundled fonts, private-window tint, forced-colors fallback
- [x] `theme` in-content pages — Settings, Add-ons, New Tab and other about: pages via a scoped global sheet
- [x] `autohide` — toolbox + sidebar (either edge, RTL-aware), reveal on edge / focus / own menus, pin shortcut, peek on switch
- [x] `motion` — tab switch (direction-aware), tab open/close, menus/panels/subviews, toolbar action gestures, star, downloads, urlbar, groups
- [x] `throbber` — connecting / progress / done / error

### Features
- [!] `peek` — chrome side and split promotion tested; modifier detection in content not testable with synthetic events here; promote reloads
- [x] `overview` · `reading-ring` · `undo-toast` · `tab-islands` · `pinned-home` · `little-things` · `key-hints` · `focus-session`
- [x] `auto-archive` — panel and storage tested; sweep needs idle tabs (logic only)
- [!] `now-playing` — widget wiring tested in idle state; playback controls need a playing page (untested)
- [x] `download-toasts` — loads and registers its view; toast path untested without a real download

### Verification
- [x] Firefox 160.0.1: every module started and checked live (incognifox)
- [x] Nightly 163.0a1: all 16 modules running; 6 concept × layout combinations with auto-hide measured
- [ ] Automated regression cases in the VivaldiFox harness style
- [ ] Coexistence run with VivaldiFox + PiP Plus enabled
