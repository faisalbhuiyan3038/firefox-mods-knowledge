/* Smooth Download Progress, by Lockframe. */
const CATCH_UP = 183; // ms for the ring to reach a new value
// The canvas fills Firefox's 20px progress box (which clips anything larger) and is drawn at
// twice that size, so the units below are 1/40 of the box: 20 is its centre-to-edge distance.
const SIZE = 40, CENTRE = SIZE / 2;

export default {
  window(win, scope, { opt }) {
    const doc = win.document, root = doc.documentElement;
    const [radius, width, hole] = ["ring-radius", "ring-width", "inner-radius"].map(opt);
    let shown = 0;    // what the ring shows right now
    let target = 0;
    let frame = 0;
    let ring = null;  // { scope, canvas, stock }: the ring, and Firefox's own indicator it stands in for

    // Theme colours, with the names the ring looks for first.
    const themeColour = (...names) => {
      const style = win.getComputedStyle(root);
      return names.map(n => style.getPropertyValue(n).trim()).find(Boolean);
    };
    function trackColour() {
      const custom = themeColour("--progressRing-bg");
      if (custom) return custom;
      let dark = win.matchMedia("(prefers-color-scheme: dark)").matches;
      const toolbar = themeColour("--toolbar-bgcolor");
      if (toolbar) { // resolve it into rgb() on an element nobody sees
        ring.canvas.style.color = toolbar;
        const m = win.getComputedStyle(ring.canvas).color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (m) dark = (0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3]) / 255 < 0.5;
      }
      return dark ? "rgba(255,255,255,.06047)" : "rgba(0,0,0,.06063)";
    }

    function draw(percent) {
      shown = percent;
      const g = ring.canvas.getContext("2d");
      const arc = (r, end, colour) => {
        g.beginPath();
        g.arc(CENTRE, CENTRE, r, -Math.PI / 2, end - Math.PI / 2);
        g.strokeStyle = colour;
        g.stroke();
      };
      g.clearRect(0, 0, SIZE, SIZE);
      g.lineWidth = width;
      arc(radius, Math.PI * 2, trackColour());
      arc(radius, percent / 100 * Math.PI * 2, themeColour("--accentAuto", "--progressRing", "--toolbarbutton-icon-fill-attention") || "#ff0000");
      g.beginPath();
      g.arc(CENTRE, CENTRE, hole, 0, Math.PI * 2);
      g.globalCompositeOperation = "destination-out"; // removes as much as the fill covers
      g.fill();
      g.globalCompositeOperation = "source-over";
    }

    function glideTo(percent) {
      // Continue from what is on screen, so a value arriving mid-animation doesn't jump back.
      const from = shown;
      let start = 0;
      target = percent;
      const step = now => {
        start ||= now;
        const done = Math.min((now - start) / CATCH_UP, 1);
        draw(from + (target - from) * done);
        if (done < 1) frame = win.requestAnimationFrame(step);
      };
      win.cancelAnimationFrame(frame);
      frame = win.requestAnimationFrame(step);
    }

    function read(button) {
      if (button.getAttribute("progress") !== "true") {
        if (target) glideTo(0);
        return;
      }
      const percent = parseFloat(ring.stock.style.getPropertyValue("--download-progress-pcent"));
      if (Math.abs(percent - target) > 0.5) glideTo(percent);
    }

    function build() {
      const button = doc.getElementById("downloads-button"), stock = doc.getElementById("downloads-indicator-progress-inner");
      if (!button || !stock) return false;
      const own = scope.child(), canvas = own.node(doc.createElementNS("http://www.w3.org/1999/xhtml", "canvas"));
      ring = { scope: own, canvas, stock };
      canvas.id = "download-progress-canvas";
      canvas.width = canvas.height = SIZE;
      canvas.style.cssText = `width: 100% !important; height: 100% !important; flex: none !important; position: relative !important;
        transform: scale(${opt("scale") / 100}) !important; left: ${opt("offset-x")}px !important; top: ${opt("offset-y")}px !important;`;
      stock.style.display = "none";
      own.add(() => { stock.style.display = ""; });
      stock.parentElement.append(canvas);

      // Firefox sets `progress` on the button and --download-progress-pcent on its hidden indicator.
      const repaint = () => draw(shown);
      const progress = new win.MutationObserver(() => read(button)), theme = new win.MutationObserver(() => win.setTimeout(() => { if (!own.disposed) repaint(); }, 50));
      progress.observe(button, { attributes: true, attributeFilter: ["progress"] });
      progress.observe(stock, { attributes: true, attributeFilter: ["style"] });
      theme.observe(root, { attributes: true, attributeFilter: ["style", "class", "lwtheme", "lwtheme-brighttext", "data-theme"] });
      own.add(() => { progress.disconnect(); theme.disconnect(); win.cancelAnimationFrame(frame); });
      own.listen(win.matchMedia("(prefers-color-scheme: dark)"), "change", repaint);
      draw(0);
      read(button);
      return true;
    }

    // The downloads button builds its indicator lazily: try until it's there.
    function buildSoon() {
      if (build()) return;
      const retry = scope.child();
      retry.interval(win, () => { if (build()) retry.dispose(); }, 500);
    }
    buildSoon();
    // Customize mode can rebuild the downloads button: put the ring back afterwards.
    scope.listen(win, "aftercustomization", () => {
      if (!ring || ring.canvas.isConnected) return;
      ring.scope.dispose();
      ring = null;
      target = 0;
      buildSoon();
    });
  },
};
