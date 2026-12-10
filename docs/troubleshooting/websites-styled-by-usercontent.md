# Websites lost their focus outline or changed look

**Symptom:** after adding a DevTools or `about:` page theme, ordinary websites change too: links and buttons show no outline when you tab to them, scrollbars turn thin, animations stop, or colours shift.

**Cause:** `userContent.css` applies to **every** document Firefox shows, web pages included, not only to DevTools and `about:` pages. A rule written for DevTools, such as `* { scrollbar-width: thin }` or `*:focus-visible { outline: 2px solid var(--theme-highlight-blue) }`, hits every site. Where the variable only exists in DevTools, the declaration becomes invalid on the site and resets the property, so `outline` ends up as `none`.

**Fix:** wrap each such file in `@-moz-document`, so it only applies where it was meant to:

```css
@-moz-document url-prefix("chrome://devtools/"), url-prefix("about:devtools") {
  /* DevTools rules */
}
```

Use `url-prefix("about:preferences")`, `url("about:newtab")` and so on for other internal pages. `@import` lines can't go inside the block, so wrap the imported files themselves.

To check: open a page with a button, press <kbd>Tab</kbd> until it has focus, and compare with the theme switched off. Checked on Firefox 161.
