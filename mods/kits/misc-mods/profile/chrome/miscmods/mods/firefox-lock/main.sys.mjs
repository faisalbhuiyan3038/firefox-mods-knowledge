/* Firefox Lock, by faisalbhuiyan3038. */

/**
 * A password overlay over every browser window, from the start until someone unlocks one of them.
 *
 * - The password is kept only as a salted SHA-256 hash, in the pref uc.firefox-lock.password-hash (the
 *   name it always had, so the password survives updates). Reset it to choose a new one.
 * - "Unlocked" lives in memory only: the next start locks again, and so does closing the last window.
 * - boot.sys.mjs calls cover() before a new window shows; the kit takes over once the window is loaded.
 */
import { Scope } from "chrome://fmk/content/scope.sys.mjs";
import { loadSheet } from "chrome://fmk/content/kit.sys.mjs";

const HASH_PREF = "uc.firefox-lock.password-hash";
const OPTIONS = "miscmods.firefox-lock.";
const STYLE = "chrome://miscmods/content/mods/firefox-lock/style.css";
const HTML = "http://www.w3.org/1999/xhtml";
const POINTER = ["mousedown", "mouseup", "click", "contextmenu", "wheel", "dragstart"];
// Editing shortcuts that stay usable in the password field.
const FIELD_SHORTCUTS = new Set(["a", "c", "v", "x", "z", "y"]);

const covers = new Map(); // window -> { scope, overlay }
let unlocked = false, fails = 0, pausedUntil = 0;

const hex = bytes => [...bytes].map(b => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (win, text) => hex(new Uint8Array(await win.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))));
const storedHash = () => Services.prefs.getStringPref(HASH_PREF, "");

async function savePassword(win, password) {
  const salt = hex(win.crypto.getRandomValues(new Uint8Array(16)));
  Services.prefs.setStringPref(HASH_PREF, `${salt}$${await sha256(win, salt + password)}`);
}
async function matches(win, password) {
  const [salt, hash] = storedHash().split("$");
  return !!salt && await sha256(win, salt + password) === hash;
}

function unlock() {
  unlocked = true;
  fails = 0;
  for (const [win, { scope, overlay }] of [...covers]) {
    scope.dispose();
    // The overlay and its style outlive the lock only for this fade.
    const removeStyle = loadSheet(win, STYLE);
    overlay.style.pointerEvents = "none";
    overlay.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: "forwards" }).finished.catch(() => {}).finally(() => { overlay.remove(); removeStyle(); });
  }
}

/** Lock this window, unless somebody unlocked the browser already. */
export function cover(win) {
  if (unlocked || covers.has(win)) return;
  const doc = win.document, scope = new Scope("miscmods:firefox-lock");
  const setup = !storedHash(); // the first time: choose a password, typed twice
  const make = (tag, id, props = {}) => {
    const el = Object.assign(doc.createElementNS(HTML, tag), props);
    el.id = "ff-lock-" + id;
    return el;
  };
  const field = (id, label) => {
    const el = make("input", id, { type: "password", placeholder: label, autocomplete: "off", spellcheck: false });
    el.setAttribute("aria-label", label);
    return el;
  };

  const overlay = make("div", "overlay"), card = make("div", "card");
  card.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#4f9cf9"
    stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>`;
  const input = field("input", setup ? "New password" : "Enter Password");
  const confirm = setup && field("confirm", "Repeat the password");
  const button = make("button", "btn", { textContent: setup ? "Set password" : "Unlock Session" });
  const message = make("div", "msg", { role: "alert" });
  card.append(
    make("div", "title", { textContent: setup ? "Choose a password" : "Secure Browser" }),
    make("div", "subtitle", { textContent: setup ? `${Services.appinfo.name} will ask for it every time it starts.` : "Session Locked" }),
    ...[input, confirm, button, message].filter(Boolean));
  overlay.append(card);

  async function choose() {
    if (input.value.length < 4) { message.textContent = "Use at least 4 characters."; input.focus(); return; }
    if (input.value !== confirm.value) { message.textContent = "The two passwords don't match."; confirm.value = ""; confirm.focus(); return; }
    await savePassword(win, input.value);
    unlock();
  }
  async function check() {
    if (setup) return choose();
    if (Date.now() < pausedUntil) { message.textContent = "Locked out — please wait."; return; }
    const right = await matches(win, input.value);
    if (scope.disposed) return;
    if (right) return unlock();
    const max = Services.prefs.getIntPref(OPTIONS + "max-tries", 5), pause = Services.prefs.getIntPref(OPTIONS + "lockout-seconds", 30);
    fails++;
    input.value = "";
    card.style.animation = "none";
    void card.offsetHeight; // so a second wrong try shakes again
    card.style.animation = "ff-lock-shake 0.4s ease";
    if (fails >= max) {
      pausedUntil = Date.now() + pause * 1000;
      message.textContent = `Too many attempts — wait ${pause}s.`;
    } else {
      message.textContent = `Incorrect password (${fails}/${max})`;
    }
    input.focus();
  }
  scope.listen(button, "click", check);
  scope.listen(overlay, "keydown", e => {
    if (e.key !== "Enter" || e.target === button) return;
    if (setup && e.target === input) confirm.focus();
    else check();
  });

  // Nothing but the card can be used while the window is locked.
  for (const type of POINTER) {
    scope.listen(win, type, e => {
      if (overlay.contains(e.target)) return;
      e.stopPropagation();
      e.preventDefault();
    }, { capture: true, passive: false });
  }
  scope.listen(win, "keydown", e => {
    // DevTools stay reachable, so a broken lock can be debugged.
    if (e.key === "F12" || (e.ctrlKey && e.shiftKey && (e.key === "I" || e.key === "J"))) return;
    if (overlay.contains(e.target)) {
      // Typing in the field is fine, but browser shortcuts (Ctrl+T, Ctrl+L, Alt+Home, F5…)
      // must not reach the browser just because the field has focus.
      const modified = e.ctrlKey || e.metaKey || e.altKey;
      if (!modified && !/^F\d+$/.test(e.key)) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && FIELD_SHORTCUTS.has(e.key.toLowerCase())) return;
    }
    e.stopImmediatePropagation();
    e.preventDefault();
  }, true);

  covers.set(win, { scope, overlay });
  scope.add(() => covers.delete(win));
  scope.listen(win, "unload", () => scope.dispose(), { once: true });
  scope.add(loadSheet(win, STYLE, "miscmods:firefox-lock"));
  (doc.getElementById("browser") || doc.documentElement).append(overlay);
  // The browser moves the focus while it starts.
  for (const ms of [0, 150, 500]) win.setTimeout(() => { if (!scope.disposed && !overlay.contains(doc.activeElement)) input.focus(); }, ms);
}

function uncover(win) {
  const c = covers.get(win);
  c?.scope.dispose();
  c?.overlay.remove();
}

export default {
  start(scope) {
    // Switched off, and later on again: lock again.
    scope.add(() => { unlocked = false; fails = 0; pausedUntil = 0; });
  },
  window(win, scope) {
    cover(win);
    scope.add(() => {
      uncover(win);
      // The last window went away but the browser runs on (macOS): the next window asks again.
      if (![...Services.wm.getEnumerator("navigator:browser")].some(w => w !== win && !w.closed)) unlocked = false;
    });
  },
};
