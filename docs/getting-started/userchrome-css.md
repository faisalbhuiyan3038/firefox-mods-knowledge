# Find your profile and enable userChrome.css

The [installer](install-mods.md) does all of this for you. Follow this page to install CSS mods by hand or to write your own CSS.

1. **Find the profile folder:** open `about:support`, then *Profile Folder* → **Open Folder**.
2. **Create `chrome/`** inside it if it doesn't exist.
3. **Enable custom stylesheets:** in `about:config`, set `toolkit.legacyUserProfileCustomizations.stylesheets` to `true`.
4. Put browser-UI CSS in `chrome/userChrome.css` and CSS for web pages and internal pages (DevTools, `about:` pages) in `chrome/userContent.css`.
5. Restart Firefox. CSS is read only at startup.

**Keep mods in their own folders** and pull them in with `@import` at the very top of the file:

```css
@import url("./compact-tabs/default_tabs_reduce_height.css");
```

`@import` must come before every other rule, or Firefox ignores it.
