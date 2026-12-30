/* Back/Forward Button Animation, by faisalbhuiyan3038. The animation itself is in style.css. */
export default {
  window(win, scope) {
    for (const id of ["back-button", "forward-button"]) {
      const button = win.document.getElementById(id);
      if (!button) continue; // removed from the toolbar
      const reset = () => button.classList.remove("fmk-nav-press");
      scope.listen(button, "mousedown", e => {
        if (e.button !== 0 || button.hasAttribute("disabled")) return;
        reset();
        void button.offsetWidth; // restart the animation on a quick second press
        button.classList.add("fmk-nav-press");
      });
      scope.listen(button, "animationend", reset);
      scope.add(reset);
    }
  },
};
