# AGENTS.md: incognifox and the test browsers

Rules for agents that use or change incognifox (`server.mjs`) or the kit test harnesses that share its launcher (`launch.mjs`, `desktop.ps1`, `mods/kits/*/test/fx.mjs`). `README.md` has the tools, modes and setup.

## The person at the keyboard comes first

- **Never put a browser in front of the user.** Leave the mode at its default: `hidden` on a Windows desktop, `headless` without one. Use `offscreen` only if hidden fails; it takes focus once while starting. Use `visible` only when the user asks, for example to sign in or to solve a site check themselves, and switch back afterwards.
- **No OS-level input or screen capture unless visible.** `screen_capture`, and `click` / `press_key` with `os: true`, move the user's real cursor and keyboard and bring Firefox to the front. They refuse to run outside visible mode; don't work around that. Plain `click`, `type`, `press_key` and `screenshot` work in every mode.
- **Never touch the user's own Firefox or profile.** Don't point `INCOGNIFOX_PROFILE` at a personal profile, and don't kill `firefox.exe` by name: the user's browser runs alongside. Only the process tree whose PID `browser_status` (or the harness's `.test/state.json`) reports belongs to you.
- **Clean up when done.** Close the MCP session or run `node test/fx.mjs stop`. The backstops (idle shutdown after `INCOGNIFOX_IDLE_MIN` / `FX_IDLE_MIN` minutes, and the reaper when the server dies) don't replace stopping it yourself. Check afterwards that no test Firefox is left.
- **One big suite at a time.** The kit suites share Marionette ports and the private Firefox copy.

## Sites with bot checks

- Use incognifox for any site that may check for automation (Cloudflare, Turnstile). It runs Firefox over the DevTools debugger protocol, so `navigator.webdriver` stays `false`. The kit harnesses use Marionette (automation mode): never use them, or `firefox-devtools`, for such sites.
- Don't add Marionette, WebDriver BiDi (`--remote-debugging-port`) or automation prefs to incognifox. `test-incognifox.mjs` checks the probe page for automation signals; keep it passing.
- If a site still shows a challenge, stop and tell the user. Don't try to solve or bypass it.

## Changing it

- `launch.mjs` is the one launcher (modes, reaper, process-tree kill). `desktop.ps1` holds the Win32 parts. Both front ends (incognifox and `fx.mjs`) use them; don't fork the logic.
- **The hidden launch is fragile.** `desktop.ps1 -Launch` copies the user's desktop DACL and integrity label onto the new desktop, and holds the desktop open until a Firefox window exists on it (Firefox starts through a launcher process). Without either, Firefox dies at startup.
- Hidden mode needs the user's interactive session. Over SSH or in a service there is no desktop and no GPU: `hasDesktop()` sees that and the default becomes headless.
- **Prove a change** with `node tools/incognifox/test-incognifox.mjs` (add `--cloudflare=https://nowsecure.nl/` when touching anything a site can see), and run one kit suite through `fx.mjs`. Hidden mode can only be proven from the user's desktop; say so if you couldn't run it.
- Zero dependencies: Node 20+ built-ins and PowerShell `Add-Type`.
