/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */
// Shared by every kit: chrome://fmk/content/health.sys.mjs

/**
 * Where the loader keeps what went wrong, so a doctor can show it.
 *   errors  late errors caught by Scope wrappers and kit boot failures,
 *           newest last, capped at MAX: { tag, message, stack, time }
 *   kits    tag -> kit api (status() lists features that failed to start)
 * Nothing here changes behaviour: report() still logs to the Browser Console.
 */
const MAX = 100;
const listeners = new Set();

export const Health = {
  errors: [],
  kits: new Map(),

  report(tag, e, note = "") {
    console.error(`[${tag}]${note ? " " + note : ""}`, e);
    const entry = {
      tag,
      message: (note ? note + ": " : "") + String(e?.message || e),
      stack: String(e?.stack || "").split("\n").slice(0, 4).join("\n"),
      time: Date.now(),
    };
    this.errors.push(entry);
    if (this.errors.length > MAX) this.errors.splice(0, this.errors.length - MAX);
    for (const fn of listeners) {
      try { fn(entry); } catch {}
    }
  },

  /** fn(entry) on every new error; returns the unsubscribe function. */
  onError(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
