/* DevTools Refined, by faisalbhuiyan3038. Each sheet limits itself to DevTools documents. */
import { globalSheet } from "../../core/sheets.sys.mjs";

const PX = ["space-xs", "space-sm", "radius-sm", "radius-md"], MS = ["duration-fast", "duration-normal"];

export default {
  start(scope, { base, opt }) {
    globalSheet(scope, `${base}themes/theme-${opt("theme")}.css`, "USER_SHEET");
    if (!opt("animations")) return;
    globalSheet(scope, base + "devtools-refined.css", "USER_SHEET");
    const vars = [...PX.map(k => [k, opt(k) + "px"]), ...MS.map(k => [k, opt(k) + "ms"])];
    // The font is free text: only a plain name may reach the stylesheet.
    if (/^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u.test(opt("font"))) vars.push(["font", `"${opt("font")}"`]);
    const css = `@-moz-document url-prefix("chrome://devtools/"), url-prefix("about:devtools") { :root { ${vars.map(([k, v]) => `--uc-devtools-refined-${k}: ${v};`).join(" ")} } }`;
    globalSheet(scope, "data:text/css;charset=UTF-8," + encodeURIComponent(css), "USER_SHEET");
  },
};
