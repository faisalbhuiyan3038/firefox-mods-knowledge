# Incognifox: test mods with AI agents

Incognifox is an MCP server that gives AI agents a real Firefox without automation mode. Use it to test CSS mods, uc.js mods and kits from this repo. This page is both its README and a guide you can hand to an agent; agents also follow [AGENTS.md](AGENTS.md).

## It stays out of your way

By default the agent's Firefox runs on a **hidden Windows desktop**: no window, no taskbar icon, and it can't take focus from you while you work. The agent still clicks, types and takes screenshots; it just does so where you can't see it. Without a desktop session (SSH, CI) it runs headless instead.

| Mode | What you see | Use it for |
|---|---|---|
| `hidden` (default on a Windows desktop) | Nothing | Everything. Real GPU, so sites see an ordinary desktop Firefox |
| `headless` (default without a desktop, e.g. SSH) | Nothing | Everything except native menus and true translucency in screenshots |
| `offscreen` | A taskbar entry; the window sits off every monitor and takes focus once while starting | When hidden mode misbehaves |
| `visible` | A normal Firefox window | Only when you want to watch, sign in, or solve a site check yourself. Required for `screen_capture` and `os: true` input |

Firefox quits after 10 minutes without a tool call (not in visible mode) and the next call starts it again; the profile keeps cookies and logins. If the server dies, a small reaper process closes its Firefox.

## Sites with bot checks (Cloudflare)

Incognifox drives Firefox over the DevTools debugger protocol, not Marionette or WebDriver, so `navigator.webdriver` stays `false` and there are no automation globals. `node tools/incognifox/test-incognifox.mjs` checks this on a probe page ([detect.html](detect.html)) and can try a real Cloudflare page with `--cloudflare=<url>`. On 2026-12-10 it passed `https://nowsecure.nl/` even in headless mode (Firefox 161).

- Prefer `hidden` (real GPU) for such sites; `headless` worked in that test but is easier to fingerprint.
- Keep the same profile: a passed check leaves a clearance cookie, so later visits skip it.
- If a site still shows an interactive challenge, stop and ask the user. With their OK, `browser_restart` with `mode: "visible"` lets *them* solve it in the window; don't try to solve or bypass it.

## Pick the tool

| Task | Use |
|---|---|
| Anything in Firefox: sites, extensions, popups, browser UI, `about:` pages, CSS and chrome JS mods, Cloudflare-protected sites | **`incognifox`** (default) |
| Performance profiles, logpoints, response bodies, Firefox for Android | `firefox-devtools` |
| Chrome or Chromium behaviour | `chrome-devtools` |

`firefox-devtools` runs in automation mode (`navigator.webdriver` is true). Sites using Cloudflare Turnstile, such as goplay.su, hang under it. Never use it for those sites. The kit test harnesses (`mods/kits/*/test/fx.mjs`) use Marionette, which is automation mode too: fine for kit tests, not for those sites.

If a site still blocks `incognifox`, stop and tell the user. Do not try to solve or bypass the challenge.

## Test like a user

Synthetic shortcuts hide real bugs. Use these when a feature depends on how input or pixels really arrive:

- **Held keys:** `press_key` with `hold_ms` holds a key and sends Windows-style auto-repeat keydowns (`repeat: true`, first after 500 ms, then every 33 ms). Use it for "hold Ctrl" features.
- **Modifier clicks and long-press:** `click` with `modifiers: ["Alt"]` or `hold_ms: 600`.

The next three take over the user's screen, keyboard or mouse, so they only work in **visible** mode. Ask the user before switching to it (`browser_restart` with `mode: "visible"`), and switch back afterwards:

- **OS input:** `press_key` with `os: true` sends real Windows input to the Firefox window, which catches shortcuts that Windows or other apps take first (for example Ctrl+Shift or Ctrl+Space switching keyboard layouts). It brings Firefox to the front and moves real keyboard state. Injected OS keys don't auto-repeat.
- **Context menus:** a synthesized right-click doesn't open the page menu on Windows (it comes from a separate `contextmenu` event). Use `click` with `button: "right", os: true`, then `screen_capture` to see the native menu.
- **Real pixels:** `screen_capture` captures the window from the screen, including native context menus and panels, Mica and backdrop blur. `screenshot` can't show these. It brings Firefox to the front.

## Save tokens

Use the cheapest tool that answers the question:

1. `eval_page` or `eval_chrome`: return only the values you need, and batch several reads into one call.
2. `page_text` with `query` to find text, or with `selector` and a low `max_chars`.
3. `snapshot` with `query` or `selector`. Take a new one only after the page changes.
4. `with_page: true` on `navigate`, `click`, `type` or `press_key`: get the resulting page in the same call instead of a separate `snapshot` and `page_text`. Add `query` to narrow it.
5. `screenshot`: only for visual checks. It returns a file path, so open the image only when you need to see it. Avoid `inline`.

- Read logs narrowly: `console_logs` with `level: "error"`, `network_log` with `filter`, and a small `limit`.
- Pass `clear: true` once logs are read, so the next read shows only new entries.
- Use `wait_for` instead of repeated polling.
- Never dump `document.documentElement.outerHTML` or full preference lists.
- Close tabs you no longer need.

## Workflows

**Web page:** `navigate` with `with_page: true` → `click` or `type` with refs and `with_page: true` → `console_logs` with `level: "error"`.

**Extension:**
1. `ext_install` with the absolute folder or `.xpi` path. It returns `id` and `host`.
2. Background: `ext_eval` with `id` and `code`.
3. Popup: `ext_open_popup`, then `ext_eval` with `page: "popup"`, then `screenshot` with `target: "popup"` if the look matters.
4. Options or other pages: `navigate` to `moz-extension://<host>/options.html`, then use the normal page tools.
5. After editing files: `ext_reload`.

**CSS mod:**
1. Preview with `chrome_css` and `css`. Verify with `eval_chrome` using `getComputedStyle`.
2. Write the result to `<chromeDir>/userChrome.css`. `browser_status` gives `chromeDir`.
3. Apply with `chrome_css` and `reload_disk: true`. Removed rules stay active until `browser_restart`.

**Chrome JS mod:**
1. Prototype with `eval_chrome` (`Services`, `gBrowser` and `document` are the live browser window).
2. Inspect the UI with `snapshot` and `scope: "browser"`. Click it with `click` and `scope: "browser"`.
3. Save the script to `<chromeDir>/JS/name.uc.js`, then call `browser_restart`.

**fx-autoconfig setup:** it needs `config.js` and `defaults/pref/config-prefs.js` beside `firefox.exe`. Do not change the installed Firefox. Use a private copy and point `INCOGNIFOX_BINARY` at it, then copy the loader's `profile/chrome/utils` into `chromeDir`.

## Good to know

- The striped address bar is Firefox's remote-control indicator. It is browser UI only and pages cannot see it. Ignore it when judging CSS mods.
- Temporary extensions are reinstalled after `browser_restart`.
- `click` and `type` work in the top-level document. For iframes, use `x` and `y` coordinates.
- Each running server needs its own profile. For parallel agents, give each one a different `INCOGNIFOX_PROFILE`.
- Never point `INCOGNIFOX_PROFILE` at a personal Firefox profile. The agent has full control of that browser.

## Setup

Requires Node 20+ and has no dependencies. Register this stdio command with your MCP client (for Claude Code, put it in a `.mcp.json`):

```
node <path-to-repo>/tools/incognifox/server.mjs
```

Codex: `codex mcp add incognifox -- node <path-to-repo>/tools/incognifox/server.mjs`

| Variable | Purpose | Default |
|---|---|---|
| `INCOGNIFOX_BROWSER` | `zen` drives [Zen Browser](https://zen-browser.app/) instead of Firefox: its installed program and a separate `~/.incognifox/zen-profile`, unless the next two say otherwise | Firefox |
| `INCOGNIFOX_BINARY` | Firefox executable | Installed Firefox |
| `INCOGNIFOX_PROFILE` | Dedicated profile folder | `~/.incognifox/profile` |
| `INCOGNIFOX_MODE` | `hidden`, `headless`, `offscreen` or `visible` (see above). An unusable choice, such as `hidden` over SSH, falls back to headless with a note on stderr | `hidden` on a Windows desktop, else `headless` |
| `INCOGNIFOX_IDLE_MIN` | Minutes without a tool call before Firefox quits; `0` never | `10` |
| `INCOGNIFOX_HEADLESS` | Old switch: `1` = `INCOGNIFOX_MODE=headless` | Off |

## Testing incognifox itself

```sh
node tools/incognifox/test-incognifox.mjs                      # default mode for this session
node tools/incognifox/test-incognifox.mjs --mode=hidden        # from a terminal on your Windows desktop
node tools/incognifox/test-incognifox.mjs --cloudflare=https://nowsecure.nl/
```

- **What it checks:** it drives the server over MCP the way an agent does: launch without a window on your desktop or a change of focus, the detection probe, trusted clicks and typing, screenshots, the visible-only guard, idle shutdown and the reaper.
- **Isolated:** it uses a throwaway profile and, when it exists, the private Firefox copy of the kit tests (`mods/kits/vivaldifox/.test/fx-stable`), so your Firefox and incognifox profile are never touched.
- **Hidden mode** needs your logged-in desktop session: run it from a terminal there, not over SSH.

`desktop.ps1` and `launch.mjs` hold the launcher, shared with the kit test harnesses (`mods/kits/*/test/fx.mjs`, which take `FX_MODE` and `FX_IDLE_MIN`).
