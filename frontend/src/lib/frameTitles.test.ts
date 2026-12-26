// A frame of its own on a single plot and a cell of a panel window, and the title looks on the top X axis, a small-multiples grid, a polar
// plot and the background windows (plan item 54): what the screen draws and what the export request carries, from the same fields. The
// backend half is `tests/test_export_frame_titles.py`.
import type uPlot from "uplot";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { axisDraft, axisPatch } from "./axisDialogModel";
import { axisTitleLookWire, axisTitleWire } from "./exportAxisTitles";
import { viewOverrides } from "./figureViewOverrides";
import { cellPlotView } from "./panelCells";
import { frameDraftOf } from "./panelFrameEdit";
import { commitPlotFrame, currentPlotFrame } from "./panelFrameEdit";
import { frameReadyHook as plotFrameReady } from "./plotFrameDraw";
import { defaultPlotView } from "./plotview";
import { sanitizePlotView } from "./plotviewRead";
import { polarLegendWire } from "./polarLegendWire";
import { headTitle, laidTitle, textPlan, titleLine, titleSpot } from "./polarText";
import { staticTitleEdit } from "./staticTitleEdit";
import { styleTopTitle } from "./uplotTitleLook";
import { buildOpts } from "./uplotOpts";
import type { PlotPayload } from "./plotdata";
import { useApp } from "../store/useApp";

beforeAll(() => {
  // jsdom has no canvas: a measuring context of 8 px per character.
  HTMLCanvasElement.prototype.getContext = (() => ({ font: "", save() {}, restore() {}, measureText: (t: string) => ({ width: t.length * 8 }) })) as never;
});

const view = defaultPlotView();

describe("a frame on a single plot", () => {
  beforeEach(() => useApp.setState({ ...useApp.getInitialState(), history: [], future: [] }, true));

  it("is read valid or not at all from a saved file", () => {
    expect(sanitizePlotView({ plotFrame: { color: "#1F3A93", width: 2 } }).plotFrame).toEqual({ color: "#1f3a93", width: 2 });
    expect(sanitizePlotView({ plotFrame: { color: "red", width: 99 } }).plotFrame).toEqual({});
    expect(sanitizePlotView({ plotFrame: "x" }).plotFrame).toBeUndefined();
    expect(sanitizePlotView({}).plotFrame).toBeUndefined();
  });

  it("the popup draft writes it as one undo step, and unticking it takes it away", () => {
    expect(commitPlotFrame(frameDraftOf(undefined))).toBe(false); // nothing changed: no undo entry
    expect(commitPlotFrame({ on: true, color: "#1f3a93", width: "2" })).toBe(true);
    expect(currentPlotFrame()).toEqual({ color: "#1f3a93", width: 2 });
    expect(useApp.getState().history.length).toBe(1);
    expect(commitPlotFrame({ on: true, color: "#1f3a93", width: "2" })).toBe(false);
    expect(commitPlotFrame({ on: true, color: "blue", width: "" })).toBe(false); // refused, never clamped
    expect(currentPlotFrame()).toEqual({ color: "#1f3a93", width: 2 });
    useApp.getState().undo();
    expect(currentPlotFrame()).toBeUndefined();
    commitPlotFrame({ on: true, color: "", width: "" });
    expect(currentPlotFrame()).toEqual({});
    commitPlotFrame({ on: false, color: "", width: "" });
    expect(currentPlotFrame()).toBeUndefined();
  });

  it("the export request carries the box in points: the colour when set, the width or one point", () => {
    expect(viewOverrides({ ...view, plotFrame: { color: "#1f3a93", width: 2.5 } })?.frame).toEqual({ color: "#1f3a93", width_pt: 2.5 });
    expect(viewOverrides({ ...view, plotFrame: {} })?.frame).toEqual({ width_pt: 1 });
    expect(viewOverrides(view)?.frame).toBeUndefined();
  });

  it("the canvas draws the same box: an outline of the plot area, its width in px (a point is 96/72 px), centred on the edge", () => {
    const over = document.createElement("div");
    plotFrameReady({ color: "#1f3a93", width: 3 })({ over } as unknown as uPlot);
    expect(over.style.outline).toBe("4px solid rgb(31, 58, 147)"); // jsdom normalises the colour
    expect(over.style.outlineOffset).toBe("-2px");
    const plain = document.createElement("div");
    plotFrameReady({})({ over: plain } as unknown as uPlot);
    expect(plain.style.outline).toContain("solid var(--text)");
  });

  it("a cell of a panel window draws and exports the frame it was given", () => {
    const panel = { datasetId: "d", xKey: null, yKeys: [0], xLim: [NaN, NaN], yLim: [NaN, NaN], xLog: false, yLog: false, row: 0, col: 0, sourceFigureIds: [], pageRect: { left: 0, top: 0, width: 1, height: 1 }, pageAspect: 1, frame: { color: "#aa0000", width: 2 } };
    const cell = cellPlotView(panel as never);
    expect(cell.plotFrame).toEqual({ color: "#aa0000", width: 2 });
    expect(viewOverrides(cell)?.frame).toEqual({ color: "#aa0000", width_pt: 2 });
    expect(cellPlotView({ ...panel, frame: undefined } as never).plotFrame).toBeUndefined();
  });
});

describe("the top X title's colour and angle", () => {
  const top = (st: object) => axisPatch({ ...view, axisLabelStyles: st } as never, "x", { ...axisDraft(view, "x"), topTitleColor: "#AA00AA", topTitleRotate: "20" });

  it("the popup writes them into the top title's look, beside its family, bold and italic", () => {
    expect(top({}).axisLabelStyles?.top?.look).toEqual({ color: "#aa00aa", rot: 20 });
    const back = axisDraft({ ...view, axisLabelStyles: { top: { bold: true, look: { color: "#aa00aa", rot: 20 } } } }, "x");
    expect([back.topTitleColor, back.topTitleRotate, back.topBold]).toEqual(["#aa00aa", "20", true]);
    const cleared = axisPatch({ ...view, axisLabelStyles: { top: { look: { color: "#aa00aa", rot: 20 } } } }, "x", { ...back, topBold: false, topTitleColor: "", topTitleRotate: "" });
    expect(cleared.axisLabelStyles?.top).toBeUndefined();
  });

  it("an angle past a turn or a colour that is not #rrggbb is refused", async () => {
    const { axisDraftErrors } = await import("./axisDialogModel");
    expect(axisDraftErrors({ ...axisDraft(view, "x"), topTitleRotate: "400" }, "x")).toContain("Top title rotation must be between -360 and 360 degrees.");
    expect(axisDraftErrors({ ...axisDraft(view, "x"), topTitleColor: "pink" }, "x").join()).toContain("Top title color");
  });

  it("the canvas hands a coloured or turned title to its own drawing and widens its band by the turned box", () => {
    const plain = { axes: [{ side: 0, label: "Energy (eV)", labelSize: 30 }] } as unknown as uPlot.Options;
    expect(styleTopTitle(plain, { bold: true }, "sans-serif", 14)).toBeNull(); // only the font: uPlot's own draw
    expect(plain.axes![0].label).toBe("Energy (eV)");
    const coloured = { axes: [{ side: 0, label: "Energy (eV)", labelSize: 30 }] } as unknown as uPlot.Options;
    expect(styleTopTitle(coloured, { look: { color: "#aa00aa" } }, "sans-serif", 14)).toBe("Energy (eV)");
    expect(coloured.axes![0].label).toBe(""); // blanked, the band kept
    expect(coloured.axes![0].labelSize).toBe(30);
    const turned = { axes: [{ side: 0, label: "x".repeat(20), labelSize: 30 }] } as unknown as uPlot.Options;
    styleTopTitle(turned, { look: { rot: 90 } }, "sans-serif", 14);
    expect(turned.axes![0].labelSize).toBe(30 + 160 - 14); // 20 characters x 8 px stand upright
  });

  it("the export request carries the top title's look under `top`, and nothing when there is none", () => {
    const st = { axisLabelOffsets: {}, legendFont: undefined, titleFont: undefined, legendLook: undefined };
    expect(axisTitleWire({ ...st, axisLabelStyles: { top: { bold: true, look: { color: "#aa00aa", rot: 20 } } } }).axis_label_styles?.top).toEqual({ color: "#aa00aa", rotation: 20, bold: true });
    expect(axisTitleWire({ ...st, axisLabelStyles: {} }).axis_label_styles).toBeUndefined();
  });
});

describe("title looks on a grid, a stack, a background window and a polar plot", () => {
  it("a grid or a stack builds its panels with the look (one bridge per styles object, none for no look), and no drag", () => {
    const styles = { x: { look: { color: "#cc0000" } } };
    const a = staticTitleEdit(styles);
    expect(a).not.toBeNull();
    expect(staticTitleEdit(styles)).toBe(a); // the viewport's rebuild deps stay still
    expect(a?.interactive).toBe(false);
    expect(staticTitleEdit({})).toBeNull();
    expect(staticTitleEdit(undefined)).toBeNull();
  });

  it("the grid's export request carries the look and no drag", () => {
    const wire = axisTitleLookWire({ axisLabelStyles: { x: { size: 16, look: { color: "#cc0000", family: "DejaVu Serif" } }, y: { italic: true, look: { rot: 0 } } } });
    expect(wire.axis_label_styles).toEqual({ x: { color: "#cc0000", family: "DejaVu Serif", size: 12 }, y: { rotation: 0, italic: true } });
    expect(axisTitleLookWire({ axisLabelStyles: {} })).toEqual({});
  });

  it("the polar plot's title and caption take the look: font, colour, size, place; no title takes no room", () => {
    const font = { size: 20, bold: true, look: { color: "#118833", family: "DejaVu Serif", al: "l" as const, dx: 4, dy: 2 } };
    const plan = textPlan(font, 14, "#fff");
    expect(plan.color).toBe("#118833");
    expect(plan.font).toMatch(/^bold 20px "DejaVu Serif"/);
    expect(textPlan(undefined, 14, "#fff")).toMatchObject({ color: "#fff", px: 14 });
    expect(titleSpot(font, 600)).toEqual({ x: 12, align: "left", dx: 4, dy: 2 });
    expect(titleSpot({ look: { al: "r" } }, 600)).toMatchObject({ x: 588, align: "right" });
    expect(titleSpot(undefined, 600)).toMatchObject({ x: 300, align: "center" });
    expect(titleLine({ title: "Anisotropy", titleFont: font }, 14)).toBe(31);
    expect(titleLine({ title: "" }, 14)).toBe(0);
    expect(titleLine({ title: " " }, 14)).toBe(0); // the hidden mark
    expect(titleLine(undefined, 14)).toBe(0);
  });
  it("a polar title takes the lines it needs: its own breaks, wrapped at the canvas' width, smaller past half its height", () => {
    const ctx = { font: "", measureText(this: { font: string }, t: string) { return { width: t.length * parseFloat(/([\d.]+)px/.exec(this.font)![1]) * 0.5 }; } } as unknown as CanvasRenderingContext2D;
    expect(laidTitle(ctx, { title: "One\ntwo" }, 20, 600, 600)).toEqual({ lines: ["One", "two"], px: 20, band: 56 });
    expect(laidTitle(ctx, { title: "aaaa bbbb cccc dddd" }, 20, 124, 600).lines).toEqual(["aaaa bbbb", "cccc dddd"]);
    const small = laidTitle(ctx, { title: "aaaa bbbb cccc dddd eeee ffff" }, 20, 124, 120);
    expect(small.px).toBeLessThan(20);
    expect(small.band).toBeLessThanOrEqual(60);
    expect(laidTitle(ctx, { title: "" }, 20, 600, 600).band).toBe(0);
  });

  it("a smith or radar title is one line as before, or its typed lines", () => {
    const ctx = { font: "", measureText: (t: string) => ({ width: t.length * 7 }) } as unknown as CanvasRenderingContext2D;
    expect(headTitle(ctx, "One", 14, 600, 600)).toEqual({ lines: ["One"], px: 14, band: 20 });
    expect(headTitle(ctx, "One\ntwo", 14, 600, 600).lines).toEqual(["One", "two"]);
    expect(headTitle(ctx, "One\ntwo", 14, 600, 600).band).toBeGreaterThan(30);
  });

  it("the polar export carries the plot title's font whether or not the legend is shown", () => {
    const titleFont = { size: 20, look: { color: "#118833" } };
    const on = polarLegendWire({ ...view, showLegend: true, titleFont, plotTitle: "A" }, [0]);
    const off = polarLegendWire({ ...view, showLegend: false, titleFont, plotTitle: "A" }, [0]);
    expect(on.text_fonts?.title).toMatchObject({ color: "#118833", size: 15 });
    expect(off.text_fonts?.title).toMatchObject({ color: "#118833", size: 15 });
    expect(off.legend).toEqual({ show: false });
    expect(polarLegendWire({ ...view, showLegend: false }, [0]).text_fonts).toBeUndefined();
  });
});

describe("buildOpts takes the frame and the look of every plot it builds", () => {
  const payload: PlotPayload = { data: [[0, 1, 2], [10, 20, 30]], series: [{ label: "M", unit: "emu" }], xLabel: "Field", xUnit: "Oe" };
  const base = { width: 600, height: 400, xScale: "linear" as const, yScale: "linear" as const, tool: "zoom" as const, onReadout: () => {} };

  it("a plot with a frame gets the ready hook that outlines its plot area; one without gets none", () => {
    expect(buildOpts(payload, { ...base, plotFrame: { color: "#1f3a93" } }).hooks?.ready).toHaveLength(1);
    expect(buildOpts(payload, base).hooks?.ready).toBeUndefined();
  });

  it("a panel built with the static bridge draws a coloured Y title itself (uPlot's own is blanked), and the look needs no drag", () => {
    const styles = { y: { look: { color: "#0044cc" } } };
    const plain = buildOpts(payload, base);
    const looked = buildOpts(payload, { ...base, axisLabelEdit: staticTitleEdit(styles) });
    expect(plain.axes?.[1]?.label).not.toBe("");
    expect(looked.axes?.[1]?.label).toBe(""); // the plugin draws it, in its colour
    expect(looked.plugins?.length).toBe(1);
  });
});
