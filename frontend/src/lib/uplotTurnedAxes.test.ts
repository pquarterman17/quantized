// A turned plot (X and Y exchanged, horizontal bars): each axis stands on the other's side, so its band, its title,
// its tick boxes and its top axis have to be worked out for THAT side. The drawing itself is uPlot's; these pin what
// it is handed.
vi.hoisted(() => {
  const mq = { matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} };
  window.matchMedia ??= (() => mq) as unknown as typeof window.matchMedia;
});

import { beforeAll, describe, expect, it, vi } from "vitest";
import uPlot from "uplot";

import { loadAxisExtras } from "./axisExtrasHook";
import { planAxisTitles } from "./axisTitleFit";
import { rememberTicks, ticksOf } from "./noteFace";
import type { PlotPayload } from "./plotdata";
import { richLabelsSettled } from "./richLabelsLoader";
import { buildOpts, type BuildOptsArgs } from "./uplotOpts";
import { orientArgs, orientTurnSettled } from "./uplotOrient";
import { styleTopTitle } from "./uplotTitleLook";

beforeAll(async () => {
  // a measurer for the title fitter (jsdom has no canvas): 7 px a character
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ font: "", save() {}, restore() {}, measureText: (s: string) => ({ width: 7 * s.length }) } as never);
  await Promise.all([loadAxisExtras(), orientTurnSettled, richLabelsSettled]);
});

const payload: PlotPayload = { data: [[0, 500, 1000], [2, 6, 4]] as PlotPayload["data"], series: [{ label: "Alpha", unit: "V" }], xLabel: "Position", xUnit: "nm" };
const build = (args: Partial<BuildOptsArgs>): uPlot.Options =>
  buildOpts(payload, { width: 420, height: 300, xScale: "linear", yScale: "linear", tool: "zoom", onReadout: vi.fn(), linearPaths: uPlot.paths.linear!(), ...args } as BuildOptsArgs);
const measured = (size: uPlot.Axis["size"], text: string): number =>
  (size as (u: unknown, v: string[], i: number, c: number) => number)({ ctx: { font: "", measureText: (s: string) => ({ width: 7 * s.length }) }, axes: [], pxRatio: 1 }, [text], 0, 1);

const long = "Position of the sample stage along the beam direction";

describe("a turned plot's axes are sized and titled for the side they stand on", () => {
  it("measures the X band from its own numbers at the left, and gives Y the fixed band below", () => {
    const up = build({});
    const turned = build({ exchangeXY: true });
    expect(measured(turned.axes![0].size, "Annealed in oxygen")).toBeGreaterThan(126);
    expect(turned.axes![1].size).toBe(up.axes![0].size);
    expect(typeof up.axes![1].size).toBe("function"); // upright: as it was
  });

  it("does not give the X names the narrow band of hidden Y numbers", () => {
    const axes = build({ exchangeXY: true, yFmt: { mode: "auto", digits: 2, lines: { labels: { show: false } } } as never }).axes!;
    expect(measured(axes[0].size, "Annealed in oxygen")).toBeGreaterThan(126);
    expect(measured(axes[1].size, "500")).toBeLessThan(30);
  });

  it("gives the mirrored X numbers on the right the same measured band", () => {
    const fmt = { mode: "auto", digits: 2, lines: { opposite: { line: true, ticks: true, labels: true } } } as const;
    const axes = build({ exchangeXY: true, xFmt: fmt as never }).axes!;
    const mirror = axes.find((a, i) => i > 1 && a.scale === "x")!;
    expect(mirror.side).toBe(1);
    expect(measured(mirror.size, "Annealed in oxygen")).toBeGreaterThan(126);
  });

  it("measures the top X axis' band where it stands, at the right of horizontal bars", () => {
    const top = { mode: "auto", digits: 2, top: { kind: "linear", factor: 1000, title: "Top" } } as const;
    const axis = build({ seriesStyles: [{ bars: "horizontal" }], xFmt: top as never }).axes!.find((a) => a.label === "Top")!;
    expect(axis.side).toBe(1);
    expect(measured(axis.size, "1000000")).toBeGreaterThan(48);
  });

  it("wraps a long title for the side it is on: X runs up the left, its first line outermost", () => {
    const x = build({ exchangeXY: true, xAxisLabel: long }).axes![0] as uPlot.Axis & { _qzLines?: string[]; _qzRoom?: number };
    expect(x._qzRoom).toBeLessThan(300); // the plot's height, not its width
    expect(long.endsWith(String(x.label))).toBe(true); // the line nearest the numbers is the last
    const y = build({ exchangeXY: true, yAxisLabel: `${long}, ${long}` }).axes![1] as uPlot.Axis & { _qzLines?: string[] };
    expect(long.startsWith(String(y.label).replace(/,$/, ""))).toBe(true); // below the plot the first line is nearest
    expect(y._qzLines!.length).toBeGreaterThan(0);
  });

  it("leaves the upright top X axis' title as it was", () => {
    const axes: uPlot.Axis[] = [{}, {}, { scale: "x", side: 0, label: long, labelFont: "14px x" }];
    planAxisTitles(axes, 900, 260, []);
    expect((axes[2] as { _qzRoom?: number })._qzRoom).toBeLessThan(260);
  });

  it("keeps the titles' look, not the move given for the upright plot, and drags nothing", () => {
    const edit = { offsets: { x: [80, 0] }, styles: { x: { size: 22 } }, interactive: true };
    const out = orientArgs({ exchangeXY: true, tool: "pointer" as const, axisLabelEdit: edit });
    expect(out.axisLabelEdit).toEqual({ offsets: {}, styles: edit.styles, interactive: false });
    expect(edit.offsets).toEqual({ x: [80, 0] }); // kept for when the plot is turned back
    expect(orientArgs({ tool: "pointer" as const, axisLabelEdit: edit }).axisLabelEdit).toBe(edit);
  });

  it("styles the top X axis' title where it stands, never the Y2 title at the top", () => {
    const o = { axes: [{ scale: "x", side: 3 }, { side: 2 }, { scale: "y2", side: 0, label: "Y2" }, { scale: "x", side: 1, label: "Top" }] } as unknown as uPlot.Options;
    styleTopTitle(o, { italic: true }, "sans-serif", 14);
    expect(o.axes![2].labelFont).toBeUndefined();
    expect(String(o.axes![3].labelFont)).toContain("italic");
  });
});

describe("the tick marks remembered for notes and reference line labels", () => {
  const bbox = { left: 50, top: 20, width: 300, height: 200 };
  const mark = { left: 50, top: 100, width: 6, height: 1 }; // an inward tick of the left axis, canvas px

  it("are kept in the upright view's coordinates on a turned plot, where those overlays draw", () => {
    const u = { bbox, scales: { x: { ori: 1 } } } as unknown as uPlot;
    rememberTicks(u, "x:in", [mark]);
    // view (vx, vy) -> canvas (top + left + width - vy, left + top + height - vx)
    expect(ticksOf(u)).toEqual([{ left: 270 - 101, top: 370 - 56, width: 1, height: 6 }]);
  });

  it("are kept as they are on an upright plot", () => {
    const u = { bbox, scales: { x: { ori: 0 } } } as unknown as uPlot;
    rememberTicks(u, "x:in", [mark]);
    expect(ticksOf(u)).toEqual([mark]);
  });
});
