# Phase 3 — Five design concepts

Canvas (Claude Design, private until shared): https://claude.ai/artifact/Jn13gNCAUYTNkcVyPxRS4w

Each artboard shows the window, a context menu, the loading indicator, a settings sample, type and motion. Every concept is buildable with the Phase 1 hooks; the "build notes" say how.

| # | Concept | Idea | Type | Loading indicator | Build notes / risk |
|---|---|---|---|---|---|
| 1 | **Islands** | Vertical tabs, toolbar and page float as rounded islands over a tinted Mica frame. Page is a card. | Geist + Geist Mono | Favicon becomes a progress ring; done = one pop | Native vertical tabs + `sidebar-main` vars, `#tabbrowser-tabbox` margin/radius, Mica pref. **Low risk.** |
| 2 | **Ledger** | One row: the active tab *is* the address bar; text-first, breadcrumb URLs, ruled settings. | Instrument Sans + IBM Plex Mono | Active tab's underline is the progress bar | Urlbar moved into tab strip with `CustomizableUI`, active tab label hidden behind it. **Medium risk** (urlbar breakout sizing). |
| 3 | **Keel** | All chrome in a bottom dock; menus are searchable (type to filter); every action shows its key. | Manrope + JetBrains Mono | Full-width rule above dock + bar meter | Toolbox moved below `#browser` (VivaldiFox `nav.bottom` already does this); menu filter = JS on `popupshowing`. **Medium risk.** |
| 4 | **Prism** | Chrome takes each site's colour through glass; liquid pill tabs. | Sora + DM Mono | Prismatic ring; tab pill washes with light | Colour from `theme-color`/favicon (VivaldiFox `look.accent`), `backdrop-filter`, transparent popups. **Medium risk, GPU cost.** |
| 5 | **Quiet** | No chrome at rest; one summoned surface for tabs, address and actions. | Figtree + Fragment Mono | Top hairline fills, nothing spins | Toolbox collapsed + reveal (VivaldiFox `look.autohide`), custom summon panel. **Highest risk** (replaces urlbar UX). |

Mixing is fine: e.g. Islands layout with Keel's searchable menus and Prism's site colour as an option.

## Decision

Built: **Islands** and **Prism**, each for every layout (top, left, right) and with full auto-hide. Prism uses Manrope instead of Sora (Manrope was already bundled in this repo under the OFL). Ledger, Keel and Quiet stay as concepts.
