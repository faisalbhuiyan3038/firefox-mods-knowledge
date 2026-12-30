// Body of the "start" suite (run.mjs). The first start: no password yet, so the lock asks for one.
await waitFor(() => win.gBrowserInit?.delayedStartupFinished);
await sleep(800);
const $ = id => doc.getElementById("ff-lock-" + id), overlay = () => $("overlay");
const paints = P.getStringPref("miscmodstest.paints", "");
check(paints.length && !paints.includes("-"), "the lock is there from the first paint", paints);
check(doc.elementFromPoint(5, 5) && overlay()?.contains(doc.elementFromPoint(200, 300)), "it covers the page");
check($("confirm"), "the first time it asks for a new password");

const key = (k, more) => $("input").dispatchEvent(new win.KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true, ...more }));
check(!key("t", { ctrlKey: true }) && key("a") && key("v", { ctrlKey: true }), "typing and pasting work, browser shortcuts don't");
check(!doc.getElementById("back-button").dispatchEvent(new win.MouseEvent("mousedown", { bubbles: true, cancelable: true })), "the toolbar can't be clicked");

$("input").value = "abc"; $("btn").click(); await sleep(100);
check(/4 characters/.test($("msg").textContent) && !P.prefHasUserValue("uc.firefox-lock.password-hash"), "a short password is refused");
$("input").value = "open sesame"; $("confirm").value = "open sesam"; $("btn").click(); await sleep(100);
check(/don't match/.test($("msg").textContent), "two different ones are refused");
$("confirm").value = "open sesame"; $("btn").click();
check(await waitFor(() => !overlay()), "a password unlocks");
check(/^[0-9a-f]{32}\$[0-9a-f]{64}$/.test(P.getStringPref("uc.firefox-lock.password-hash", "")), "only a salted hash is stored");
check(doc.getElementById("back-button").dispatchEvent(new win.MouseEvent("mousedown", { bubbles: true, cancelable: true })), "the toolbar works again");

const second = async () => { const w = win.OpenBrowserWindow(); await waitFor(() => w.gBrowserInit?.delayedStartupFinished); await sleep(300); return w; };
let w2 = await second();
check(!w2.document.getElementById("ff-lock-overlay"), "a window opened later is unlocked");

// Off and on again: every window locks, right away, and now asks for that password.
P.setBoolPref("miscmods.firefox-lock.enabled", false); await sleep(200);
P.setBoolPref("miscmods.firefox-lock.enabled", true); await sleep(300);
check(overlay() && w2.document.getElementById("ff-lock-overlay") && !$("confirm"), "switching it on locks all windows and asks for the password");
const w3 = await second();
check(w3.document.getElementById("ff-lock-overlay"), "a window opened while locked is locked");
$("input").value = "wrong"; $("btn").click(); await sleep(200);
check(/\(1\/2\)/.test($("msg").textContent), "a wrong password is counted", $("msg").textContent);
$("input").value = "wrong"; $("btn").click(); await sleep(200);
check(/wait 2s/.test($("msg").textContent), "too many cause a pause", $("msg").textContent);
$("input").value = "open sesame"; $("btn").click(); await sleep(200);
check(overlay(), "during which the right one doesn't work");
await sleep(2000); $("btn").click();
check(await waitFor(() => [win, w2, w3].every(w => !w.document.getElementById("ff-lock-overlay"))), "afterwards it unlocks every window");

P.setBoolPref("miscmods.enabled", false); await sleep(200); P.clearUserPref("miscmods.enabled"); await sleep(200);
check(overlay(), "the kit's main switch locks again too");
P.setBoolPref("miscmods.firefox-lock.enabled", false); await sleep(200);
check([win, w2, w3].every(w => !w.document.querySelector('[id^="ff-lock"]')), "switched off, it is gone from every window");
w2.close(); w3.close();
same(Health.errors.map(e => e.message), [], "no errors reported");
