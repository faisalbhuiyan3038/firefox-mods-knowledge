# Force dark or light theme

Firefox follows your system theme. To override it, create or set `ui.systemUsesDarkTheme` (Number) in `about:config`:

| Value | Result |
|---|---|
| `1` | Always dark |
| `0` | Always light |
| *(delete the pref)* | Follow the system |

This also switches DevTools themes that use `:root.theme-dark` / `:root.theme-light`.
