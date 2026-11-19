# Choppy animations

**Symptom:** CSS or uc.js animations stutter.

- Check that hardware acceleration is on: *Settings → General → Performance*, and the *Compositing* line in `about:support` should say WebRender, not WebRender (Software).
- In `about:config`, try `gfx.webrender.all` = `true` and `layers.acceleration.force-enabled` = `true`.
- Turn off other animation mods one at a time. Two mods animating the same element fight each other.
