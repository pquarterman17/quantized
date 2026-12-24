// The audit matrix: one entry per feature (or a combination users make).
const n = 40;
const xs = Array.from({ length: n }, (_, i) => 1 + i * 0.5);
const wave = (i) => Math.sin(i / 5) * 10 + 20;
const ds = (cols, labels, units, x = xs, meta = {}) => ({
  time: x,
  values: x.map((v, i) => cols.map((f) => f(i, v))),
  labels,
  units,
  metadata: { x_column_name: "Field", x_column_unit: "Oe", ...meta },
});
const two = ds([wave, (i) => i * 1.5 + 3], ["Moment", "Temp"], ["emu", "K"]);
const errs = ds([wave, () => 2, () => 1], ["Moment", "dM", "dX"], ["emu", "emu", "Oe"]);
const decades = ds([(i) => 10 ** (i / 8), (i) => 3 * 10 ** (i / 10)], ["Counts", "Bg"], ["cps", "cps"]);
const tiny = ds([(i) => (i + 1) * 1e-12], ["M"], ["emu"]);
const huge = ds([(i) => (i + 1) * 1e12], ["M"], ["Pa"], xs.map((v) => v * 1e6));
const gaps = ds([(i) => (i > 10 && i < 15 ? null : wave(i))], ["Moment"], ["emu"]);
const c = (name, data, state = {}, act) => ({ name, data, state, act });

export const CASES = [
  c("plain", two),
  c("logy", decades, { yScale: "log" }),
  c("logx-logy", decades, { xScale: "log", yScale: "log" }),
  c("reciprocal", decades, { xScale: "reciprocal", yScale: "log" }),
  c("reciprocal-y", two, { yScale: "reciprocal" }),
  c("reciprocal-desc", ds([wave], ["Moment"], ["emu"], [...xs].reverse()), { xScale: "reciprocal" }),
  c("log2-markers", decades, { xScale: "log", xFmt: { mode: "auto", digits: 2, base: "2" } }),
  c("probability", ds([(i) => (i + 0.5) / 41], ["P"], [""]), { yFmt: { mode: "auto", digits: 2, prob: "fraction" } }),
  c("limits", two, { xLim: [3, 15], yLim: [5, 40] }),
  c("reversed", two, { xReversed: true, yFmt: { reverse: true } }),
  c("steps", two, { xLim: [0, 20], xStep: 2.5, yStep: 7 }),
  c("fmt-sci", two, { yFmt: { mode: "sci", digits: 2 }, xFmt: { mode: "fixed", digits: 3 } }),
  c("fmt-eng", huge, { yFmt: { mode: "eng", digits: 1 } }),
  c("tiny", tiny),
  c("huge", huge),
  c("titles", two, { plotTitle: "H\\-(c) at 5\\+(2) K \\g(q)", xAxisLabel: "$\\mu_0 H$ (T)", yAxisLabel: "M\\-(s) (\\g(m)\\-(B))" }),
  c("fonts", two, { titleFont: { size: 22, family: "Times New Roman" }, axisLabelStyles: { x: { size: 18 }, y: { size: 18 } }, plotTitle: "Title" }),
  c("y2", two, { y2Keys: [1], y2AxisLabel: "T right", y2Lim: [0, 100] }),
  c("y2-log", decades, { y2Keys: [1], y2Scale: "log" }),
  c("multi-y", ds([wave, (i) => i, (i) => i * i], ["a", "b", "c"], ["u", "v", "w"]), { y2Keys: [1], yAxisOf: { 2: 3 }, yAxes: [{ axis: 3, label: "third" }] }),
  c("styles", two, { seriesStyles: { 0: { color: "#ff8800", width: 3, dash: "dashed" }, 1: { color: "#008844", marker: "square", markerSize: 9, plotType: "scatter" } }, seriesLabels: { 0: "Renamed" } }),
  c("step", two, { seriesStyles: { 0: { plotType: "step" }, 1: { plotType: "line+markers", marker: "triangle" } } }),
  c("bars", two, { seriesStyles: { 0: { plotType: "bar" }, 1: { plotType: "bar" } } }),
  c("fill", two, { seriesStyles: { 0: { fill: true, fillAlpha: 0.4 }, 1: { alpha: 0.4 } } }),
  c("order-hidden", two, { seriesOrder: [1, 0], hiddenChannels: [] }),
  c("hidden", two, { hiddenChannels: [0] }),
  c("errors", errs, { yKeys: [0], errKeys: { 0: 1 } }),
  c("legend", two, { legendPos: "bottom-left", legendTitle: "Sample", seriesLabels: { 1: "Temperature" } }),
  c("legend-off", two, { showLegend: false, showGrid: false }),
  c("annot", two, { annotations: [{ id: "n1", x: 5, y: 25, text: "peak \\+(2)" }], refLines: [{ id: "r1", axis: "x", value: 8 }, { id: "r2", axis: "y", value: 15 }] }),
  c("shades", two, { regionShades: [{ id: "s1", x1: 4, x2: 7, y1: null, y2: null, full_height: true, color: "#cc0000", alpha: 0.2 }] }),
  c("shapes", two, { shapes: [{ id: "p1", kind: "rect", x1: 3, y1: 12, x2: 9, y2: 25, stroke: "#0000cc" }, { id: "p2", kind: "arrow", x1: 10, y1: 30, x2: 15, y2: 22, stroke: "#aa00aa" }] }),
  c("waterfall", two, { waterfall: 0.3 }),
  c("stack", two, { stackMode: true }),
  c("gaps", gaps),
  c("onepoint", ds([() => 5], ["M"], ["emu"], [2])),
  c("twopoint", ds([(i) => i], ["M"], ["emu"], [2, 3])),
  c("constant", ds([() => 5], ["M"], ["emu"])),
  c("big", ds([(i) => Math.sin(i / 5000)], ["M"], ["emu"], Array.from({ length: 200000 }, (_, i) => i))),
  c("loop", ds([(i) => wave(i)], ["M"], ["emu"], xs.map((v, i) => Math.cos(i / 6) * 10))),
  c("descending", ds([wave], ["M"], ["emu"], [...xs].reverse())),
  c("ticks-out", two, { plotTemplate: "nature", showAxisBox: true }),
  c("custom-ticks", two, { xFmt: { custom: { at: [2, 5, 11], labels: ["a", "b", "c"] } } }),
  c("cross", two, { yFmt: { cross: 10 } }),
];
