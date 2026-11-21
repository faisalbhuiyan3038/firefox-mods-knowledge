# Concept spec and 1:1 comparison

Values are taken from the concept artboards' source (`Main.dc.html` = Islands, `Prism.dc.html` = Prism) and implemented in `modules/theme/style.css`. Side-by-side images, with the concept on the left and a real screen capture of Firefox 160 on the right, are in `results/compare-islands.png` and `results/compare-prism.png`. The full matrix is in `results/` (`islands-top/left/right`, `prism-top/left`, `prism-top-light`).

## Islands

| Element | Concept | Lumen |
|---|---|---|
| Frame | 135° gradient, accent-tinted `#1a1630 → #101624 → #0f1d22` | same, tint = accent (or site colour) |
| Gap around islands | 10 px | `--lumen-gap` 10 px (option) |
| Sidebar island | 232 px, radius 16, `rgb(255 255 255 / .04)`, 1 px `/ .06` border | native sidebar width, radius r+2, same fill and border |
| Pinned tabs | 36 px tiles, radius 10, `/ .06` fill, grid | Firefox's pinned grid, 44 px cells with 36 px tiles, radius 10 |
| Section headers | 11 px uppercase, `.08em`, weight 600, `#8b8ea8` | tab-group labels in vertical mode, same type, plus a group-colour dot |
| Tab | 36 px, radius 10, 13 px, `#c9cbe0` | same (`--lumen-tab-h` follows density) |
| Selected tab | accent 20% fill + 1 px accent 40% inset line, white text | same |
| Toolbar buttons | 32 px, radius 9 | same |
| Address bar | centred, max 620 px, 40 px, radius 12, `/ .07` fill, `/ .08` border, 14 px | same; "Ctrl L" hint from Firefox's own key, hidden while typing |
| Page | radius 14, shadow `0 20px 50px / .45` | same |
| Context menu | radius 14, `rgb(28 28 40)` surface, padding 6, 32 px rows radius 8, mono 11 px shortcuts | same; translucent at .93 when "Translucent menus" is on |
| Menu icon row | back / reload / bookmark tiles, 32 px, radius 9 | Firefox's own navigation row styled as tiles |
| Link rows | Peek link (Alt Click), Open in split view, Copy clean link | same, plus Bookmark link; they run Firefox's own commands and hide the native duplicates while open |
| Font | Geist / Geist Mono | Fonts module, "concept" = Geist / Geist Mono |

## Prism

| Element | Concept | Lumen |
|---|---|---|
| Frame | radial at 20% 0: site colour → `#151030` → `#0b0b10` | same, with the site colour clamped in OKLCH (L 0.46–0.62, C 0.08–0.17) so white text stays readable; greys fall back to the accent |
| Tabs | 34 px pills, radius 17, `/ .08` fill, selected `/ .22` + inset top highlight | same, horizontal and vertical |
| Group label | — | compact 22 px chip, radius 11 |
| Navigation buttons | 40 px round, `/ .1` bubble | 40 px round, `/ .12` bubble (back, forward, reload, sidebar, menu) |
| Address bar | 42 px, radius 21, `/ .12` fill, inset top highlight | same |
| Page | radius 16 | radius r+2 |
| Context menu | radius 18, site-tinted glass, padding 8 | radius 18, site-tinted surface, padding 8 |
| Link tiles | Peek / Copy / Split / Save, 58 px, radius 12, icon + 11 px label | same order as Firefox's own commands: Peek / Split / Copy / Save |
| Font | Sora / DM Mono | Fonts module, "concept" = Sora / DM Mono |

## Differences that remain, and why

- **Host in bold, path muted, in the address bar.** Firefox draws the URL as one text field and only allows de-emphasising, not a different weight. Firefox 160 already raises the domain's contrast.
- **Now Playing inside the address bar (Prism).** The address bar can't host toolbar widgets. The pill sits in the toolbar next to it.
- **Glass blur.** `backdrop-filter` doesn't blur web content (verified on real screen captures), so surfaces inside the window are opaque. Native menus can be translucent, without blur.
- **Concept-only content** (the "Today" section, "Send to Mini Window" in the menu) comes from the mockup's sample data. The real menus show what Firefox offers on that page.
