// ==UserScript==
// @name           Back and Forward Button Icon Animation
// @description    Pressing Back or Forward squeezes its arrow, then bounces it back to size.
// @author         faisalbhuiyan3038
// @version        1.4
// @include        main
// ==/UserScript==

(function () {
  // Back's arrow is anchored on its right edge, Forward's on its left, so each squeezes toward the other button.
  const style = document.createElementNS("http://www.w3.org/1999/xhtml", "style");
  style.textContent = `
    @keyframes fmk-nav-squeeze {
      0%   { transform: scaleX(1); }
      30%  { transform: scaleX(0.7); }
      60%  { transform: scaleX(1.1); }
      80%  { transform: scaleX(0.98); }
      100% { transform: scaleX(1); }
    }
    @media (prefers-reduced-motion: no-preference) {
      #back-button.fmk-nav-press > .toolbarbutton-icon,
      #forward-button.fmk-nav-press > .toolbarbutton-icon {
        animation: fmk-nav-squeeze 0.5s cubic-bezier(0.55, 0.55, 0, 1);
      }
    }
    #back-button > .toolbarbutton-icon { transform-origin: right center; }
    #forward-button > .toolbarbutton-icon { transform-origin: left center; }
  `;
  document.documentElement.appendChild(style);

  for (const id of ["back-button", "forward-button"]) {
    const button = document.getElementById(id);
    if (!button) {
      console.error(`back-forward-button.uc.js: #${id} not found (removed from the toolbar?)`);
      continue;
    }
    button.addEventListener("mousedown", e => {
      if (e.button !== 0 || button.hasAttribute("disabled")) return;
      button.classList.remove("fmk-nav-press");
      void button.offsetWidth; // restart the animation on a quick second press
      button.classList.add("fmk-nav-press");
    });
    button.addEventListener("animationend", () => button.classList.remove("fmk-nav-press"));
  }
})();
