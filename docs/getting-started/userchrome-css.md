# Find your profile and enable userChrome.css

This repo's mods don't need this page: the [installer](install-mods.md) sets them up. Follow it to write your own CSS or to add someone else's.

1. **Find the profile folder:** open `about:support`, then *Profile Folder* → **Open Folder**.
2. **Create `chrome/`** inside it if it doesn't exist.
3. **Enable custom stylesheets:** in `about:config`, set `toolkit.legacyUserProfileCustomizations.stylesheets` to `true`.
4. Put browser-UI CSS in `chrome/userChrome.css` and CSS for web pages and internal pages (DevTools, `about:` pages) in `chrome/userContent.css`.
5. Restart Firefox. CSS is read only at startup.

**Keep each style in its own folder** and pull them in with `@import` at the very top of the file:

```css
@import url("./my-tabs/my-tabs.css");
```

`@import` must come before every other rule, or Firefox ignores it.
