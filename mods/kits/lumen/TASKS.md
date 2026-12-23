# Lumen task list

Legend: `[x]` done and tested in real Firefox · `[!]` done with a limitation recorded in the README · `[ ]` open

## Phases 1–3
- [x] Surface map (`docs/01`), feature ideas (`docs/02`), five concepts (`docs/03`); Islands and Prism chosen

## Phase 4 – Implementation (round 1)
- [x] Foundation, settings page, installers, 17 modules

## Round 2 – fixes from user testing (`docs/04-fix-plan.md`)
- [x] Test tooling: incognifox `press_key` hold/auto-repeat and OS input, `click` modifiers/long-press/OS click, `screen_capture` (real pixels, native menus)
- [x] Harness installs Lumen through the shared loader (`FX_KIT`), like a real install
- [x] 1:1 concept spec and side-by-side captures — `docs/05-concept-spec.md`, `docs/results/`
- [x] #1 Site tint: Firefox's `<body>` gradient removed; OKLCH clamping; stale reports ignored; Islands tints with the accent by default
- [x] #2 Overview shortcut: Windows sends Space as `" "`, so shortcuts now match by physical key; toolbar button added
- [x] #3 Reading ring anchored to the 16px favicon (0.00 px off centre); pinned-home dot too
- [x] #4 Key hints survive auto-repeat; badges no longer overlap
- [x] #5 Sites list is a multi-line textarea
- [x] #6 Expand-on-hover: page no longer jumps; clip reveal; auto-hide parks hover-expand and restores it
- [x] #7 Settings: one background for page and canvas token (no slab)
- [x] #8 Islands/Prism rebuilt to the artboards (pinned grid, section headers, centred address bar, round buttons, menu rows/tiles)
- [x] #9 Prism tabs: glass pills, compact group chips, readable labels in both schemes
- [x] #10 Fonts module: UI + mono pickers, 10 bundled faces (Sora, IBM Plex Mono, Fragment Mono added)
- [x] #11 Peek promotes natively (real tab, no reload, scroll kept); Split; long-press release no longer closes it
- [!] Glass: no blur over web content (Firefox limit); in-window surfaces are opaque
- [x] Regression: `test/unit.test.mjs` and 24 browser cases pass on Firefox 160.0.1 and Nightly 163.0a1

## Open
- [ ] Automated cases for now-playing's buttons and click-to-jump (its layout is covered), download toasts (needs a download), auto-archive sweep (needs idle tabs; snooze and wake are covered)
- [ ] Coexistence run with VivaldiFox + PiP Plus enabled
