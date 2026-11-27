/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. */
// Runs inside a chrome window (loadSubScript) so that import() resolves
// *.uc.mjs scripts in that window's global. See scripts.sys.mjs.
{
  const { takeModules } = ChromeUtils.importESModule("chrome://fmk/content/scripts.sys.mjs");
  for (const m of takeModules(window)) {
    import(m.url).then(m.done, m.failed);
  }
}
