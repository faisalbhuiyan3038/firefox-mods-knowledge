// A failing feature and a later error from any kit show up as problems: red dot, list, copy report.
const { Loader } = ChromeUtils.importESModule("chrome://fmk/content/boot.sys.mjs");
const { Scope } = ChromeUtils.importESModule("chrome://fmk/content/scope.sys.mjs");
const doctor = ChromeUtils.importESModule("chrome://vivaldifox/content/features/diagnostics.doctor/main.sys.mjs");
const H = Loader.health;
const D = await waitFor(() => win.vfxDoctor, "doctor ready");
const fake = { status: () => [{ id: "brokenThing", enabled: true, running: false, error: "API missing: gBrowser.fooBar\nstack" }] };
const scope = new Scope("doctor-test");
try {
  H.kits.set("fakekit", fake);
  // A listener that throws later, caught by the loader's Scope wrapper.
  scope.listen(win, "vfx-doctor-test", () => { throw new Error("boom from a listener"); });
  win.dispatchEvent(new win.CustomEvent("vfx-doctor-test"));
  const problems = doctor.collect();
  assert(problems.some(p => p.mod === "fakekit: brokenThing" && p.text.includes("API missing")), "failed feature listed");
  assert(problems.some(p => p.mod === "doctor-test" && p.text.includes("boom from a listener")), "late error listed");
  D.refresh();
  const dot = await waitFor(() => { const b = $("#vfx-doctor"); return b && !b.hidden && b; }, "red dot shown");
  D.open();
  const panel = await waitFor(() => { const p = $("#vfx-doctor-panel"); return p?.state === "open" && p; }, "problem list open");
  assert(panel.textContent.includes("fakekit: brokenThing"), "list shows the problem");
  const rep = doctor.report(problems);
  assert(rep.includes("Firefox ") && rep.includes("- fakekit: brokenThing"), "report has version and problems");
  panel.hidePopup();
} finally {
  scope.dispose();
  H.kits.delete("fakekit");
  for (let i = H.errors.length - 1; i >= 0; i--) if (H.errors[i].tag === "doctor-test") H.errors.splice(i, 1);
}
win.vfxDoctor.refresh();
await waitFor(() => $("#vfx-doctor")?.hidden !== false || !doctor.collect().length, "dot hides when problems are gone");
return "failed feature and late error listed; red dot, panel and report";
