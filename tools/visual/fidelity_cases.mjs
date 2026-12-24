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
const c = (name, data, state = {}, act, dataset = {}) => ({ name, data, state, act, dataset });

export const CASES = [
  c("plain", two),
  c("logy", decades, { yScale: "log" }),
  c("logx-logy", decades, { xScale: "log", yScale: "log" }),
  c("reciprocal", decades, { xScale: "reciprocal", yScale: "log" }),
  c("reciprocal-y", two, { yScale: "reciprocal" }),
  c("reciprocal-desc", ds([wave], ["Moment"], ["emu"], [...xs].reverse()), { xScale: "reciprocal" }),
  c("reciprocal-markers", two, { xScale: "reciprocal", seriesStyles: { 0: { marker: true, markerSize: 14, line: "none" }, 1: { marker: true, markerSize: 14, line: "none" } } }),
  c("reciprocal-flat", ds([() => 3], ["M"], ["emu"]), { yScale: "reciprocal" }),
  c("log2-markers", decades, { xScale: "log", xFmt: { mode: "auto", digits: 2, base: "2" } }),
  c("probability", ds([(i) => (i + 0.5) / 41], ["P"], [""]), { yFmt: { mode: "auto", digits: 2, prob: "fraction" } }),
  c("limits", two, { xLim: [3, 15], yLim: [5, 40] }),
  c("reversed", two, { xReversed: true, yFmt: { mode: "auto", digits: 2, reverse: true } }),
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
  c("styles", two, { seriesStyles: { 0: { color: "#ff8800", width: 3, line: "dashed" }, 1: { color: "#008844", marker: true, markerShape: "square", markerSize: 9, line: "none" } }, seriesLabels: { 0: "Renamed" } }),
  c("step", two, { seriesStyles: { 0: { step: "post" }, 1: { marker: true, markerShape: "triangle" } } }),
  c("bars", two, { seriesStyles: { 0: { bars: true }, 1: { bars: true } } }),
  c("fill", two, { seriesStyles: { 0: { fill: "under", fillAlpha: 0.4 }, 1: { fill: { vs: 0 } } } }),
  c("order-hidden", two, { seriesOrder: [1, 0], hiddenChannels: [] }),
  c("hidden", two, { hiddenChannels: [0] }),
  c("errors", errs, { yKeys: [0], errKeys: { 0: 1 } }),
  c("legend", two, { legendPos: "sw", legendTitle: "Sample", seriesLabels: { 1: "Temperature" } }),
  c("legend-off", two, { showLegend: false, showGrid: false }),
  c("annot", two, { annotations: [{ id: "n1", x: 5, y: 25, text: "peak \\+(2)" }], refLines: [{ id: "r1", axis: "x", value: 8 }, { id: "r2", axis: "y", value: 15 }] }),
  c("shades", two, { regionShades: [{ id: "s1", x1: 4, x2: 7, y1: 0, y2: 1, fullHeight: true, fill: "#cc0000", alpha: 0.2 }] }),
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
  c("custom-ticks", two, { xFmt: { mode: "auto", digits: 2, custom: { at: [2, 5, 11], labels: ["a", "b", "c"] } } }),
  c("cross", two, { yFmt: { mode: "auto", digits: 2, cross: 10 } }),
  c("err-asym-x", ds([wave, () => 3, () => 1, () => 0.8], ["Moment", "plus", "minus", "dX"], ["emu", "emu", "emu", "Oe"]), {}, undefined, {
    errorRoles: [{ channel: 1, target: 0, axis: "y", side: "+" }, { channel: 2, target: 0, axis: "y", side: "-" }, { channel: 3, target: 0, axis: "x", side: "both" }],
  }),
  c("err-band", errs, { seriesStyles: { 0: { errorBar: { band: true } } } }, undefined, { errorRoles: [{ channel: 1, target: 0, axis: "y", side: "both" }] }),
  c("err-log", ds([(i) => 10 ** (i / 10), (i) => 0.9 * 10 ** (i / 10)], ["I", "dI"], ["c", "c"]), { yScale: "log" }, undefined, { errorRoles: [{ channel: 1, target: 0, axis: "y", side: "both" }] }),
  c("date-x", ds([wave], ["T"], ["K"], xs.map((v, i) => 1700000000 + i * 86400), { x_column_name: "Date", x_column_unit: "", time_is_datetime: true })),
  c("clock-x", ds([wave], ["T"], ["K"], xs.map((v, i) => 3600 + i * 600), { x_column_name: "Time", x_column_unit: "", time_is_clock: true })),
  c("colormap", two, { seriesStyles: { 0: { line: "none", marker: true, colorBy: 1 } }, yKeys: [0] }),
  c("sizemap", two, { seriesStyles: { 0: { marker: true, sizeBy: 1 } }, yKeys: [0] }),
  c("area", two, { seriesStyles: { 0: { fill: "under" } } }),
  c("droplines", two, { seriesStyles: { 0: { dropLines: "x", marker: true }, 1: { line: "dotted" } } }),
  c("log-offset", decades, { yScale: "log", seriesStyles: { 1: { logOffset: 2 } } }),
  c("excluded", two, {}, undefined, { excludedRows: [5, 6, 7, 20] }),
  c("inset", two, { insetMode: true }),
  c("page", two, { pageSetup: { width: 8.6, height: 12, unit: "cm", margins: { top: 0.2, right: 0.2, bottom: 0.2, left: 0.2 }, aspectDerived: false } }),
  c("grey", two, {}),
  c("no-box", two, { showAxisBox: false }),
  c("legend-xy", two, { legendXY: [0.5, 0.5] }),
  c("neg-log", ds([(i) => i - 10], ["M"], ["emu"]), { yScale: "log" }),
  c("x-breaks", two, { xFmt: { mode: "auto", digits: 2, breaks: [[8, 12]] } }),
  c("y-breaks", two, { yFmt: { mode: "auto", digits: 2, breaks: [[30, 40]] } }),
  c("divide", huge, { yFmt: { mode: "auto", digits: 2, divide: 1e12 }, xFmt: { mode: "auto", digits: 2, divide: 1e6, suffix: " u" } }),
  c("minor-in", two, { xFmt: { mode: "auto", digits: 2, minor: 4, ticks: "in" }, yFmt: { mode: "auto", digits: 2, ticks: "both", size: 16 } }),
  c("include-zero-bar", ds([(i) => 50 + i], ["M"], ["emu"]), { seriesStyles: { 0: { bars: true } } }),
  // Date spans from seconds to years, one across the US 2024-03-10 daylight-saving change.
  ...Object.entries({ sec: [1700000000, 0.5], min: [1700000000, 90], hour: [1700000000, 3600], month: [1700000000, 7 * 86400], year: [1500000000, 90 * 86400], dst: [1709942400, 2700] })
    .map(([k, [t0, dt]]) => c(`date-${k}`, ds([wave], ["T"], ["K"], xs.map((_, i) => t0 + i * dt), { x_column_name: "Date", x_column_unit: "", time_is_datetime: true }))),
  c("date-y", { ...ds([(i) => i, () => 0], ["n", "when"], ["", ""]), values: xs.map((_, i) => [i, 1700000000 + i * 86400]), metadata: { x_column_name: "Field", x_column_unit: "Oe", time_columns: { when: "datetime" } } }, { yKeys: [1] }),
  c("reciprocal-wide", ds([wave], ["M"], ["emu"], xs.map((_, i) => 820 ** (i / (n - 1)))), { xScale: "reciprocal", seriesStyles: { 0: { marker: true, markerSize: 8, line: "none" } } }),
  c("neg-log-xy", ds([(i) => i - 10], ["M"], ["emu"], xs.map((v) => v - 3)), { xScale: "log", yScale: "log" }),
  c("fill-between", two, { seriesStyles: { 0: { fill: { vs: 1, above: "#cc000080", below: "#0000cc80" } } } }),
  c("categorical-x", { ...ds([() => 0, (i) => i % 4 + 1], ["Sample", "M"], ["", "emu"], [0, 1, 2, 3]), cat_levels: { 0: ["Alpha", "Beta", "Gamma", "Delta"] }, values: [[0, 3], [1, 5], [2, 2], [3, 4]] }, { xKey: 0, yKeys: [1], seriesStyles: { 1: { bars: true } } }),
];
