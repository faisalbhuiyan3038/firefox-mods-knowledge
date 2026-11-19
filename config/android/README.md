# Firefox for Android prefs

Each file is one topic. Pick the ones you want.

| File | Topic |
|---|---|
| `browser-cache-and-storage-optimization.js` | Cache and storage |
| `desktop-style-smooth-scrolling.js` | Desktop-like smooth scrolling |
| `touch-gesture-physics-scrolling.js` | Fling and touch physics |
| `hardware-acceleration-and-rendering.js` | GPU and rendering |
| `video-decoding-media-buffer-optimization.js` | Video decoding and media buffers |
| `network-and-security.js` | Network and TLS |

## Applying a user.js on Android

Paste the wrapper below into a privileged console, such as the main-process console of the phone's Firefox opened from desktop `about:debugging` over USB. Then paste your `user_pref(...)` lines under it and run it. The `var user_pref = pref;` line makes plain `user.js` lines work unchanged.

```js
var locked = "ignore";
var sticky = "ignore";
var pref = function(pref, val, locked, sticky) {
  try {
    if (typeof val == "string") {
      Services.prefs.setStringPref(pref, val);
    } else if (typeof val == "number") {
      Services.prefs.setIntPref(pref, val);
    } else if (typeof val == "boolean") {
      Services.prefs.setBoolPref(pref, val);
    }
  } catch (e) {
    console.log("pref:" + pref + " val:" + val + " e:" + e);
  }
}
var user_pref = pref;

// Paste the contents of user.js below:
```

Nightly and Beta also let you set prefs one by one in `about:config`.
