// uPlot 1.6.32 keeps ONE module-wide pixel ratio (`let pxRatio`, read from the main window's `devicePixelRatio`). A plot in a
// desktop window of its own (plans/MULTI_WINDOW_PLAN.md step 5b) can sit on a monitor with another scaling: drawn with the main
// window's ratio it is blurry (ratio 1 on a 2x monitor) or too large, and its cursor lands off the point it is over.
//
// This plugin gives each plot its own ratio, by a source transform of uPlot's ESM build (no patch-package, no node_modules edit,
// so a clean `npm ci` still gets it): `opts.pxRatio` (default: the main window's) is kept as `self.pxRatio`, and the module
// variable is set to it at every entry that draws or hit-tests (constructor, commit, mouse move, posToVal: the press and release read the position mouse move cached). A plot may
// change it later: `u.pxRatio = r; u.setSize({ width: u.width, height: u.height })`.
//
// Every replacement must match exactly once, or the build fails: a uPlot upgrade that moved any of these lines is found at
// build time, not as a blurry plot on someone's second monitor.

const FILE = /[\\/]uplot[\\/]dist[\\/]uPlot\.(?:esm|cjs)\.js$/;

/** [needle, replacement] pairs, each needle present exactly once in uPlot 1.6.32. */
const EDITS = [
  // the main window's own ratio, kept apart from whichever plot drew last
  ["let pxRatio;", "let pxRatio;\nlet mainPxRatio;\n// the plot's own ratio is the one in force while it runs (and the ambient one for code that draws for it: lib/plotRatio)\nfunction useRatio(p) { pxRatio = p.pxRatio || mainPxRatio; uPlot.pxRatio = globalThis.__qzPlotPx = pxRatio; }"],
  ["\tif (pxRatio != _pxRatio) {\n\t\tpxRatio = _pxRatio;", "\tif (mainPxRatio != _pxRatio) {\n\t\tmainPxRatio = pxRatio = _pxRatio;"],
  ["function uPlot(opts, data, then) {\n\tconst self = {", "function uPlot(opts, data, then) {\n\tuseRatio(opts);\n\tconst self = {\n\t\tpxRatio: pxRatio,"],
  ["\tfunction _commit() {", "\tfunction _commit() {\n\t\tuseRatio(self);"],
  ["\tfunction calcSize(width, height) {", "\tfunction calcSize(width, height) {\n\t\tuseRatio(self);"],
  ["\tfunction initAxis(axis, i) {", "\tfunction initAxis(axis, i) {\n\t\tuseRatio(self);"],
  // a dash pattern is CSS px like a width, but uPlot hands it to the canvas as it is (widths it multiplies): a dotted line thinned out on a denser screen
  ["\t\t\tctx.setLineDash(ctxDash = dash);", "\t\t\tctx.setLineDash((ctxDash = dash).map((d) => d * pxRatio));"],
  // uPlot's own answer to a ratio change (fonts again, size forced), run at THIS plot's ratio, and reachable: `u.syncPxRatio()`
  ["\ton(dppxchange, win, syncPxRatio);", "\tself.syncPxRatio = () => { useRatio(self); syncPxRatio(); };\n\ton(dppxchange, win, self.syncPxRatio);"],
  // destroy() must remove the listener ADDED above; removing the old name kept every destroyed plot (and its DOM) alive
  ["\t\toff(dppxchange, win, syncPxRatio);", "\t\toff(dppxchange, win, self.syncPxRatio);"],
  ["\tfunction mouseMove(e, src, _l, _t, _w, _h, _i) {", "\tfunction mouseMove(e, src, _l, _t, _w, _h, _i) {\n\t\tuseRatio(self);"],
  ["\tfunction posToVal(pos, scale, can) {", "\tfunction posToVal(pos, scale, can) {\n\t\tuseRatio(self);"],
];

/** Apply the edits to uPlot's source; throws unless every one matched exactly once. */
export function patchUplot(src) {
  let out = src;
  for (const [needle, repl] of EDITS) {
    const at = out.indexOf(needle);
    if (at < 0 || out.indexOf(needle, at + 1) >= 0) {
      throw new Error(`uplotPerWindowRatio: expected exactly one match of ${JSON.stringify(needle.slice(0, 60))}; uPlot changed, re-derive the edits`);
    }
    out = out.slice(0, at) + repl + out.slice(at + needle.length);
  }
  return out;
}

export function uplotPerWindowRatio() {
  return {
    name: "uplot-per-window-ratio",
    enforce: "pre",
    transform(code, id) {
      return FILE.test(id.split("?")[0]) ? { code: patchUplot(code), map: null } : null;
    },
  };
}
