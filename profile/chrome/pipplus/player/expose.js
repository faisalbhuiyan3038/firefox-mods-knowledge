/* Runs in the PiP player window global (loadSubScript) so it can see the
 * player.js lexical binding `Player`, which is not a window property. */
window.__pipplusPlayer = typeof Player === "object" ? Player : null;
